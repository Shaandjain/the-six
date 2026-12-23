#include <common/brdf>
#include <common/gbuffer>
#use frame, lights, clusters
// Light struct: src/render/structs.ts (type 0 point/sphere, 1 spot, 2 tube; intensity in candela/100)
const CL_X = 16u;
const CL_Y = 9u;
const CL_Z = 24u;
const CL_MAX = 32u;
fn clusterZ(z: f32) -> u32 {
  return u32(clamp(log2(max(z, .5) / .5) * (f32(CL_Z) / log2(800.)), 0., f32(CL_Z) - 1.));
}
fn clusterIndex(uv: vec2f, z: f32) -> u32 {
  let c = vec3u(vec2u(clamp(uv, vec2f(0.), vec2f(.9999)) * vec2f(f32(CL_X), f32(CL_Y))), clusterZ(z));
  return (c.x + c.y * CL_X + c.z * CL_X * CL_Y) * (CL_MAX + 1u);
}
fn lightFalloff(d2: f32, R: f32) -> f32 {
  let x = d2 / (R * R);
  return sq(sat(1. - x * x)) / max(d2, .01);
}
fn evalLight(l: Light, p: vec3f, N: vec3f, V: vec3f, s: Surface, f0: vec3f) -> vec3f {
  var L = l.posR.xyz - p;
  let ty = u32(l.dirType.w);
  if (ty == 2u) {
    let ax = l.dirType.xyz * l.cone.w;
    let t = clamp(dot(-L, l.dirType.xyz) / max(l.cone.w, .01), -1., 1.);
    L = l.posR.xyz + ax * t - p;
  }
  let d2 = dot(L, L);
  if (d2 > l.posR.w * l.posR.w) { return vec3f(0.); }
  let Ld = L / sqrt(max(d2, 1e-6));
  let NoL = dot(N, Ld);
  var a = lightFalloff(d2, l.posR.w);
  if (ty == 1u) { a *= sq(smoothstep(l.cone.y, l.cone.x, dot(-Ld, l.dirType.xyz))); }
  if (a <= 0.) { return vec3f(0.); }
  let wrapd = select(sat(NoL), sat((NoL + .5) / 1.5), s.model == M_FOLIAGE);
  // widen the lobe for sphere sources
  let r = max(s.rough, sat(l.color.w / sqrt(max(d2, .01))) * .5 + .02);
  return l.color.rgb * a * (surfaceDiffuse(s) * INV_PI * wrapd + specGGX(N, V, Ld, f0, r) * sat(NoL));
}
fn clusteredLights(p: vec3f, uv: vec2f, viewZ: f32, N: vec3f, V: vec3f, s: Surface, f0: vec3f) -> vec3f {
  let ci = clusterIndex(uv, viewZ);
  let n = min(clusters[ci], CL_MAX);
  var o = vec3f(0.);
  for (var i = 0u; i < n; i++) { o += evalLight(lights[clusters[ci + 1u + i]], p, N, V, s, f0); }
  return o;
}
