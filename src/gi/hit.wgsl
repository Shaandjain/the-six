#include </src/gi/trace.wgsl>
#include </src/gi/dirs.wgsl>
#include <common/probes>
#include <common/hash>
#include <common/sky>
#include </src/city/facades/facade_lite.wgsl>
#use hfId, hfAlbedo, cloudShadow
// What a ray through the height clipmap brings back. Needs nothing but globals, so reflections can use it too:
//   let h = hfTrace(o, d, tmax, 128., 0); let L = hfRadiance(o, d, h, hfSkyLod());
// Panorama mip for GI rays. Each stands for 1/64 of the sphere, but a mip that blurry smears a sunset over the roofs
// in front of it (+8% at dusk).
fn hfSkyLod() -> f32 { return 1.; }
// Buildings store how bright their shop fronts are (night.a) but no colour: warm white of some 3700 K with luma 1.
const HF_SHOP = vec3f(1.5, .9, .5);
struct HfSurf { p: vec3f, n: vec3f, albedo: vec3f, glass: f32, emissive: vec3f, refl: f32 }
fn hfSurface(o: vec3f, d: vec3f, h: HfHit) -> HfSurf {
  var s = HfSurf(o + d * h.t, h.n, vec3f(.3), 0., vec3f(0.), 0.);
  if (h.kind == HF_DECK) { return s; }
  let id = textureLoad(hfId, h.cell, h.lvl, 0).r;
  if (h.kind == HF_WALL && id > 0u) {
    let f = facadeLite(id - 1u, s.p, h.n, .05 * h.t);
    let B = buildings[id - 1u];
    s.albedo = f.albedo;
    s.emissive = f.emissive * select(vec3f(1.), HF_SHOP, s.p.y < B.dims.x + B.dims.w);
    s.glass = f.glass;
    s.refl = mix(.07, .32, B.glass.a);
    return s;
  }
  // rain darkens, snow turns every roof and half the street white
  s.albedo = textureLoad(hfAlbedo, h.cell, h.lvl, 0).rgb;
  if (h.kind == HF_TOP) {
    s.albedo = mix(s.albedo * (1. - .45 * frame.weather.x), vec3f(.78, .8, .84),
      frame.weather.z * select(.6, .95, id > 0u));
  }
  return s;
}
// Lamp light collected in top-down maps (lamps.ts), on flat ground or on a wall some 3 m up. rgb irradiance / PI, a
// ground height
fn hfLamps(p: vec3f, wall: bool) -> vec3f {
  let q = p.xz;
  var l = 1;
  {
    let u = abs(hfUV(1, q) - .5);
    if (max(u.x, u.y) > .49) { l = 2; }
  }
  let uv = hfUV(l, q);
  if (any(uv < vec2f(0.)) || any(uv > vec2f(1.))) { return vec3f(0.); }
  let t = textureSampleLevel(hfSun, sampClamp, uv, 2 * i32(frame.hfInfo.y) + 2 * (l - 1) + i32(wall), 0.);
  return t.rgb * smoothstep(12., 5., p.y - t.a);
}
// Tree crowns (crowns.ts): extinction per metre at p in full leaf, from the map on level l = 1 or 2
fn hfCrownAt(p: vec3f, l: i32) -> f32 {
  let t = textureSampleLevel(hfSun, sampClamp, hfUV(l, p.xz), 2 * i32(frame.hfInfo.y) + 3 + l, 0.).rgb;
  if (t.z < .02) { return 0.; }
  let h = max(t.y / t.z, .5);
  return t.z / (2. * h) * smoothstep(h + .6, h - .6, abs(p.y - t.x / t.z));
}
// share of leaves on the trees
fn hfLeaves() -> f32 {
  return smoothstep(118., 140., frame.time.w) * smoothstep(318., 288., frame.time.w);
}
// Optical depth of the crowns along a ray of length tmax, and where along it they are. Starting in a crown leaves its
// first metres out: plant shaders darken their own inside.
fn hfCrownDepth(o: vec3f, d: vec3f, tmax: f32) -> vec2f {
  let u = abs(hfUV(1, o.xz) - .5);
  let l = select(1, 2, max(u.x, u.y) > .42);
  let far = min(tmax, 48.);
  let skip = 4. * f32(hfCrownAt(o, l) > .02);
  let jit = hash1(bitcast<u32>(o.x) ^ (bitcast<u32>(d.x) * 31u) ^ bitcast<u32>(d.z));
  var s = vec2f(0.);
  for (var i = 0; i < 8; i++) {
    let a = (f32(i) + jit) / 8.;
    let t = far * a * a;
    if (t >= skip) {
      let k = hfCrownAt(o + d * t, l) * a * far * .25;
      s += vec2f(k, k * t);
    }
  }
  return vec2f(s.x * mix(.2, 1., hfLeaves()), s.y / max(s.x, 1e-5));
}
fn hfCrownShade(p: vec3f) -> f32 {
  if (frame.probeInfo.w == 0.) { return 1.; }
  return exp(-hfCrownDepth(p, frame.sunDir.xyz, 48.).x);
}
// rgb: glow of the leaves along a ray of length tmax, a: share of the light behind them that gets through
fn hfCrowns(o: vec3f, d: vec3f, tmax: f32) -> vec4f {
  if (frame.probeInfo.w == 0.) { return vec4f(0., 0., 0., 1.); }
  let s = hfCrownDepth(o, d, tmax);
  if (s.x < .01) { return vec4f(0., 0., 0., 1.); }
  let p = o + d * s.y;
  let a = exp(-s.x);
  var E = probeIrradiance(p, vec3f(0.));
  if (frame.sunColor.y > 0.) {
    let l = hfLevelFor(p.xz);
    if (l >= 0) { E += frame.sunColor.rgb * (.2 * INV_PI * hfSunLevel(p, l).x); }
  }
  return vec4f(E * mix(vec3f(.12, .1, .08), vec3f(.1, .19, .05), hfLeaves()) * (1. - a), a);
}
fn hfRadiance(o: vec3f, d: vec3f, h: HfHit, skyLod: f32) -> vec3f {
#if FURNACE
  if (h.kind == HF_MISS) { return vec3f(1.); }
  let q = o + d * h.t;
  return probeIrradiance(q, h.n);
#else
  let crowns = hfCrowns(o, d, h.t);
  if (h.kind == HF_MISS) { return skyRadiance(d, skyLod) * crowns.a + crowns.rgb; }
  let s = hfSurface(o, d, h);
  let tx = frame.hfLevel[h.lvl].z;
  let off = s.p + h.n * vec3f(.7 * tx, .1, .7 * tx);
  let around = probeIrradiance(s.p, h.n);
  var E = around;
  let nl = dot(h.n, frame.sunDir.xyz);
  if (nl > 0. && frame.sunColor.y > 0.) {
    var v = hfSunLevel(off, h.lvl).x * nl;
    if (v > 0.) {
      v *= hfCrownShade(off);
      if (frame.cloudMap.w > 0.) {
        let q = s.p.xz - frame.sunDir.xz * (s.p.y / max(frame.sunDir.y, .05));
        v *= mix(1., textureSampleLevel(cloudShadow, sampClamp, (q - frame.cloudMap.xy) * frame.cloudMap.z, 0.).r,
          frame.cloudMap.w);
      }
    }
    E += frame.sunColor.rgb * (v * INV_PI);
  }
  if (frame.probeInfo.z > 0.) { E += hfLamps(off, h.kind == HF_WALL); }
  var L = s.albedo * E + s.emissive;
  // windows mirror a blurred view of the street
  if (s.glass > 0.) {
    let m = probeIrradiance(s.p, vec3f(0.));
    L += s.glass * s.refl * max(m + 1.5 * (probeIrradiance(s.p, reflect(d, h.n)) - m), .1 * m);
  }
  return L * crowns.a + crowns.rgb;
#endif
}
// The same for gathering light. A ray that ran out of steps has not seen the sky: the world probes know what comes
// from beyond.
fn hfGather(o: vec3f, d: vec3f, h: HfHit) -> vec3f {
  if (h.kind == HF_MISS && h.top > 0.) { return probeIrradiance(o + d * h.top, d); }
  return hfRadiance(o, d, h, hfSkyLod());
}
