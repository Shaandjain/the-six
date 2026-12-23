#include <common/brdf>
#include <common/gbuffer>
#include <common/view>
#include <common/sky>
#include <common/probes>
#include <common/shadow>
#include <common/lights>
#include <common/heightfield>
#include <common/hash>
#include </src/reflections/env.wgsl>
// Lamp light on the ground or a wall, irradiance / PI, from the top-down maps of the GI module (hfLamps in
// /src/gi/hit.wgsl).
fn streetLight(p: vec3f, n: vec3f) -> vec3f {
  if (frame.probeInfo.z <= 0. || n.y < -.5) { return vec3f(0.); }
  let wall = n.y < .5;
  let q = p.xz + n.xz * .8;
  let e = abs(hfUV(1, q) - .5);
  let l = select(1, 2, max(e.x, e.y) > .49);
  let uv = hfUV(l, q);
  if (any(uv < vec2f(0.)) || any(uv > vec2f(1.))) { return vec3f(0.); }
  let t = textureSampleLevel(hfSun, sampClamp, uv, 2 * i32(frame.hfInfo.y) + 2 * (l - 1) + i32(wall), 0.);
  return t.rgb * smoothstep(12., 5., p.y - t.a);
}
// Cheap forward shading used for the env cube and other secondary views: sun via the height-shadow map, lamps from
// above, probes, also for what the surface mirrors: open sky would be wrong in a street.
fn shadeSimple(p: vec3f, V: vec3f, s: Surface) -> vec3f {
  let f0 = surfaceF0(s);
  let NoV = sat(dot(s.normal, V)) + 1e-3;
  let NoL = sat(dot(s.normal, frame.sunDir.xyz));
  var c = s.emissive + surfaceDiffuse(s) * (probeIrradiance(p, s.normal) + streetLight(p, s.normal)) * s.ao;
  if (NoL > 0.) {
    let vis = sunHeightVisibility(p + s.normal * .3) * cloudSun(p);
    c += frame.sunColor.rgb * vis * NoL *
      (surfaceDiffuse(s) * INV_PI + specGGX(s.normal, V, frame.sunDir.xyz, f0, max(s.rough, .15)));
  }
  return c + envBRDF(f0, s.rough, NoV) * probeIrradiance(p, reflect(-V, s.normal)) * s.ao;
}
// Full forward shading for transparent surfaces. Output is premultiplied: specular stays at full strength over alpha.
fn shadeForward(p: vec3f, clip: vec4f, s: Surface) -> vec4f {
  let V = normalize(frame.camPos.xyz - p);
  let uv = clip.xy * frame.renderSize.zw;
  let vz = linearDepth(clip.z);
  var N = s.normal;
  if (dot(N, V) < 0.) { N = -N; }
  let f0 = surfaceF0(s);
  let NoV = sat(dot(N, V)) + 1e-3;
  let NoL = sat(dot(N, frame.sunDir.xyz));
  let vis = sunShadow(p, N, vz, vec2f(ign(clip.xy), .37)) * cloudSun(p);
  let spec = specGGX(N, V, frame.sunDir.xyz, f0, max(s.rough, .06)) * frame.sunColor.rgb * NoL * vis;
  let refl = envReflect(p, reflect(-V, N), s.rough);
  let F = envBRDF(f0, s.rough, NoV);
  let diff = surfaceDiffuse(s) * (probeIrradiance(p, N) + frame.sunColor.rgb * NoL * vis * INV_PI) + s.emissive;
  let li = clusteredLights(p, uv, vz, N, V, s, f0);
  let a = max(s.alpha, maxc(F));
  return vec4f(diff * s.alpha + spec + refl * F + li * s.alpha, a);
}
