#include <common/fullscreen>
#include <common/brdf>
#include <common/gbuffer>
#include <common/view>
#include <common/noise>
#include <common/shadow>
#include <common/sky>
#include <common/lights>
#include <common/heightfield>
#include <common/probes>
#include <sky/background>
#include <sky/apply_fog>
#use envCube
@group(1) @binding(0) var tAlb: texture_2d<f32>;
@group(1) @binding(1) var tNrm: texture_2d<f32>;
@group(1) @binding(2) var tMat: texture_2d<f32>;
@group(1) @binding(3) var tEmi: texture_2d<f32>;
@group(1) @binding(4) var tDepth: texture_depth_2d;
@group(1) @binding(5) var tGiD: texture_2d<f32>;
@group(1) @binding(6) var tGiS: texture_2d<f32>;
@group(1) @binding(7) var tVel: texture_2d<f32>;

// metallic flakes: random facet normals in ~0.35 mm cells, faded with distance
fn sparkle(p: vec3f, n: vec3f, h: vec3f, k: f32) -> f32 {
  let q = floor(p * 900.);
  let s = fract(sin(vec3f(dot(q, vec3f(12.9, 78.2, 37.7)), dot(q, vec3f(39.3, 11.1, 83.1)),
    dot(q, vec3f(73.1, 52.2, 9.1)))) * 43758.5453) - .5;
  let fn_ = normalize(n + s * .55);
  return k * pow(sat(dot(fn_, h)), 260.) * 14.;
}

@fragment fn fs(i: FS) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let d = textureLoad(tDepth, px, 0);
  let ray = viewRay(i.uv);
  let dbg = frame.frameIdx.z;
  let tog = frame.frameIdx.y;
  if (d <= 0.) {
    let bg = applyFogSky(skyBackground(ray), i.uv);
    return vec4f(bg, 1.);
  }
  let p = worldFromDepth(i.uv, d);
  let vz = linearDepth(d);
  let s = decodeGBuffer(textureLoad(tAlb, px, 0), textureLoad(tNrm, px, 0), textureLoad(tMat, px, 0),
    textureLoad(tEmi, px, 0));
  let V = -ray;
  let N = s.normal;
  let L = frame.sunDir.xyz;
  let NoV = max(dot(N, V), 1e-3);
  let NoL = dot(N, L);
  let f0 = surfaceF0(s);
  let bn = blue4(vec2u(px), 1u);
  // ---- sun / moon
  var vis = 0.;
  let facing = select(NoL, NoL + .4, s.model == M_FOLIAGE);
  if (facing > 0.) {
    let hv = sunHeightVisibility(p + N * .4);
    if ((tog & 4u) == 0u) {
      vis = 1.;
    } else {
      vis = sunShadow(p, N, vz, bn.xy);
      let far = frame.cascadeSplit[i32(frame.hfInfo.w) - 1];
      vis = mix(vis, vis * hv, smoothstep(far * .55, far * .9, vz));
    }
  }
  var direct = vec3f(0.);
  if (vis > 0.) { vis *= cloudSun(p); }
  let E = frame.sunColor.rgb * vis;
  if (s.model == M_FOLIAGE) {
    let wrap = sat((NoL + .35) / 1.35);
    let trans = pow(sat(dot(V, -normalize(L + N * .3))), 3.) * s.aux * 2.2 + s.aux * .35 * sat(-NoL + .2);
    direct = E * (s.albedo * INV_PI * wrap + s.albedo * vec3f(1.05, 1.1, .45) * INV_PI * trans +
      specGGX(N, V, L, vec3f(.035), max(s.rough, .35)) * sat(NoL));
  }
  else if (s.model == M_CARPAINT) {
    let H = normalize(V + L);
    let nl = sat(NoL);
    let Fc = F_Schlick1(.04, sat(dot(V, H)));
    let base = surfaceDiffuse(s) * INV_PI + specGGX(N, V, L, mix(f0, s.albedo, .35 * s.aux), max(s.rough, .28)) +
      s.albedo * sparkle(p, N, H, s.aux) * sat(1.6 - vz * .12);
    direct = E * nl * (base * (1. - Fc) * (1. - Fc) + D_GGX(sat(dot(N, H)), max(frame.sunDir.w * 1.6, .0045)) *
      V_Smith(NoV, nl, .02) * Fc);
  }
  else {
    let nl = sat(NoL);
    var ss = vec3f(0.);
    if (s.model == M_SKIN || s.model == M_CLOTH) {
      ss = s.albedo * vec3f(.35, .16, .1) * f32(s.model == M_SKIN) * sat((NoL + .4) / 1.4) * (1. - nl) * INV_PI;
    }
    direct = E * ((surfaceDiffuse(s) * INV_PI + specGGX(N, V, L, f0, max(s.rough, frame.sunDir.w * 2.))) * nl + ss);
  }
  // ---- local lights
  if ((tog & 32u) != 0u) { direct += clusteredLights(p, i.uv, vz, N, V, s, f0); }
  // ---- indirect
  let gd = textureLoad(tGiD, px, 0);
  let gs4 = textureLoad(tGiS, px, 0);
  let gs = gs4.rgb;
  var ind = surfaceDiffuse(s) * gd.rgb * s.ao;
  if (s.model == M_FOLIAGE) { ind += s.albedo * gd.rgb * s.aux * .6; }
  var spec: vec3f;
  if (s.model == M_CARPAINT) {
    let Fc = F_Schlick1(.04, NoV);
    spec = gs * Fc + (1. - Fc) * envBRDF(mix(f0, s.albedo, .35 * s.aux), max(s.rough, .28), NoV) * mix(gs, gd.rgb, .6);
    ind *= 1. - Fc;
  } else {
    spec = gs * envBRDF(f0, s.rough, NoV);
  }
  // traced reflections have found the neighbours themselves: their alpha is 0
  spec *= specOcclusion(NoV, min(s.ao, mix(1., gd.a, gs4.a)), s.rough);
  var c = direct + ind + spec + s.emissive;
  if (dbg != 0u) {
    switch (dbg) {
      case 1u: { c = s.albedo; }
      case 2u: { c = N * .5 + .5; }
      case 3u: { c = vec3f(s.rough); }
      case 4u: { c = vec3f(s.metal); }
      case 5u: { c = s.emissive * frame.exposure.x; }
      case 6u: {
        let v = textureLoad(tVel, px, 0).xy * 40.;
        c = vec3f(abs(v), 0.);
      }
      case 7u: { c = vec3f(fract(log2(vz))); }
      case 8u: { c = gd.rgb * frame.exposure.x; }
      case 9u: { c = gs * frame.exposure.x; }
      case 10u: { c = vec3f(gd.a * s.ao); }
      case 11u: { c = vec3f(vis); }
      case 12u: { c = probeIrradiance(p, N) * frame.exposure.x; }
      case 14u: { c = vec3f(sunHeightVisibility(p + N * .4)); }
      case 15u: {
        c = mix(vec3f(0., 0., .1), vec3f(1., .3, 0.), f32(clusters[clusterIndex(i.uv, vz)]) / 12.);
      }
      case 17u: { return vec4f(direct + s.emissive, 1.); }
      case 18u: { c = fract(vec3f(f32(s.model) * .37, f32(s.model) * .61, f32(s.model) * .83)); }
      default: {}
    }
    if (dbg != 16u) { return vec4f(c * frame.exposure.y, 1.); }
  }
  return vec4f(min(applyFog(c, p, i.uv, vz), vec3f(60000.)), 1.);
}
