#include <common/material>
#use frame, materials
// Tables and artwork of the street kit (bind group 3). Layout is written by src/props/tables.ts.
@group(3) @binding(0) var propArt: texture_2d_array<f32>;  // sRGB artwork: signs, posters, labels
@group(3) @binding(1) var propText: texture_2d<f32>;  // r = distance field, g = coverage of composed lettering
// finishes (4 rows each), palettes (8 rows each), art regions (2 rows each)
@group(3) @binding(2) var<storage, read> propTab: array<vec4f>;
// live words of signals and signs, addressed by instance tint
@group(3) @binding(3) var<storage, read> propData: array<u32>;
struct Finish {
  color: vec3f,
  rough: f32,
  under: vec3f,
  metal: f32,
  mat: u32,
  tex: f32,
  nrm: f32,
  uv: f32,
  wear: f32,
  dirt: f32,
  rust: f32,
  pat: u32
}
fn getFinish(i: u32) -> Finish {
  let o = i * 4u;
  let a = propTab[o];
  let b = propTab[o + 1u];
  let c = propTab[o + 2u];
  let d = propTab[o + 3u];
  return Finish(a.rgb, a.w, b.rgb, b.w, u32(c.x), c.y, c.z, c.w, d.x, d.y, d.z, u32(d.w));
}
fn paletteColor(p: u32, seed: u32) -> vec3f {
  return propTab[PAL_OFF + p * 8u + (hashU(seed ^ (p * 0x51edu + 77u)) & 7u)].rgb;
}
// fixed random number of a lit sign, same rule in far.wgsl
fn signDice(seed: u32) -> f32 { return f32(hashU(seed ^ 0x51u) & 0xffffu) / 65536.; }
struct Region { rect: vec4f, layer: u32, count: u32, retro: f32 }
fn getRegion(i: u32) -> Region {
  let a = propTab[REG_OFF + i * 2u];
  let b = propTab[REG_OFF + i * 2u + 1u];
  return Region(a, u32(b.x), u32(b.y), b.z);
}
fn sampleArt(g: Region, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  let h = min((abs(dx) + abs(dy)) * .5 + .001, vec2f(.5));
  let q = clamp(uv, h, 1. - h);
  return textureSampleGrad(propArt, sampRepeat, g.rect.xy + q * g.rect.zw, i32(g.layer), dx * g.rect.zw,
    dy * g.rect.zw);
}
// Sheeting returns headlight light toward the driver. Low beams throw about 600 cd above their cut-off; the lobe is
// about 2.5 degrees wide.
fn retroLight(p: vec3f, n: vec3f) -> vec3f {
  let y = frame.carPos.w;
  let f = vec3f(-sin(y), 0., -cos(y));
  let L = frame.carPos.xyz + f * 1.9 + vec3f(0., .65, 0.) - p;
  let d2 = dot(L, L);
  if (frame.night.x < .02 || d2 > 22500. || d2 < 1.) { return vec3f(0.); }
  let l = L / sqrt(d2);
  let v = normalize(frame.camPos.xyz - p);
  let a = 1. - dot(l, v);
  let cone = smoothstep(.62, .97, dot(-l, f));
  return vec3f(1., .96, .88) * (600. * 1.4 * frame.night.x * cone / max(d2, 60.) * exp(-a * 520.) *
    sat(dot(n, l) * 1.6));
}
