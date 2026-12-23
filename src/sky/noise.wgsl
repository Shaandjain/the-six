// Tiling noise for the clouds, generated once at start-up. KIND 0: 3D body shape, 1: 3D detail, 2: 2D weather field,
// 3: 2D high clouds, 4 and 5: mip levels.
#include <common/math>
fn h33(p: vec3u) -> vec3f {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3f(v & vec3u(0xffffffu)) / 16777216.;
}
fn cell(i: vec3i, per: vec3i, s: u32) -> vec3f {
  let q = ((i % per) + per) % per;
  return h33(vec3u(q) + s * vec3u(131u, 57u, 97u));
}
// Every noise takes p in 0..1 and a whole number of cells per axis, so that it repeats exactly at 1.
fn gradient(p01: vec3f, per: vec3i, s: u32) -> f32 {
  let p = p01 * vec3f(per);
  let i = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  var r = 0.;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let g = cell(i + o, per, s) * 2. - 1.;
    let w = mix(1. - u, u, vec3f(o));
    r += w.x * w.y * w.z * dot(normalize(g + 1e-4), f - vec3f(o));
  }
  // about -1..1
  return r * 1.2;
}
fn worley(p01: vec3f, per: vec3i, s: u32) -> f32 {  // 1 at the feature points, 0 far away
  let p = p01 * vec3f(per);
  let i = vec3i(floor(p));
  let f = fract(p);
  var d = 9.;
  for (var z = -1; z < 2; z++) {
    for (var y = -1; y < 2; y++) {
      for (var x = -1; x < 2; x++) {
        let o = vec3i(x, y, z);
        let q = vec3f(o) + cell(i + o, per, s) - f;
        d = min(d, dot(q, q));
      }
    }
  }
  return 1. - min(sqrt(d), 1.);
}
fn fbmG(p: vec3f, per: vec3i, oct: i32, s: u32) -> f32 {
  var a = 1.;
  var r = 0.;
  var n = 0.;
  for (var k = 0; k < oct; k++) {
    r += a * gradient(p, per << vec3u(u32(k)), s + u32(k));
    n += a;
    a *= .5;
  }
  return r / n;
}
fn fbmW(p: vec3f, per: vec3i, oct: i32, s: u32) -> f32 {
  var a = 1.;
  var r = 0.;
  var n = 0.;
  for (var k = 0; k < oct; k++) {
    r += a * worley(p, per << vec3u(u32(k)), s + u32(k));
    n += a;
    a *= .5;
  }
  return r / n;
}
#if KIND == 0
@group(1) @binding(0) var dst: texture_storage_3d<r8unorm, write>;
// Perlin-Worley: connected like Perlin, bulging like Worley
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = (vec3f(g) + .5) / vec3f(textureDimensions(dst));
  let b = fbmG(p, vec3i(4), 5, 1u) * .5 + .5;
  let w = fbmW(p, vec3i(5), 4, 21u);
  textureStore(dst, g, vec4f(sat((remap(b, .22, .86, 0., 1.) * .5 + w * .78 - .3) * 1.6)));
}
#elif KIND == 1
@group(1) @binding(0) var dst: texture_storage_3d<rg8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {  // r billows, g wisps
  let p = (vec3f(g) + .5) / vec3f(textureDimensions(dst));
  let q = p + .035 * vec3f(gradient(p, vec3i(4), 5u), gradient(p, vec3i(4), 6u), gradient(p, vec3i(4), 7u));
  textureStore(dst, g, vec4f(sat(fbmW(p, vec3i(5), 3, 51u) * 1.5 - .15),
    sat(.95 - 1.9 * abs(fbmG(q, vec3i(5), 4, 71u))), 0., 0.));
}
#elif KIND == 2
@group(1) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
// r cumulus cells, g closed cells of a stratocumulus sheet, b large-scale variation, a rolls
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec3f((vec2f(g.xy) + .5) / vec2f(textureDimensions(dst)), .37);
  let w = p + .012 * vec3f(gradient(p, vec3i(9), 3u), gradient(p, vec3i(9), 4u), 0.);
  let big = fbmG(p, vec3i(3), 4, 9u) * .5 + .5;
  let cu = fbmW(w, vec3i(16), 3, 11u) * .8 + (fbmG(w, vec3i(20), 4, 12u) * .5 + .5) * .45;
  let sc = fbmW(w, vec3i(30), 2, 31u) * .6 + (fbmG(w, vec3i(10), 5, 32u) * .5 + .5) * .6;
  textureStore(dst, g.xy, vec4f(sat(cu - .1), sat(sc - .08), sat(big * 1.5 - .25),
    sat(.5 + .8 * fbmG(w, vec3i(20, 12, 5), 3, 41u))));
}
#elif KIND == 3
@group(1) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
// cirrus: fibres combed along x, bent by a slow flow; altocumulus: rows of small cells
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec3f((vec2f(g.xy) + .5) / vec2f(textureDimensions(dst)), .61);
  let bend = vec3f(gradient(p, vec3i(3), 3u) + .5 * gradient(p, vec3i(6), 4u),
    gradient(p, vec3i(3), 5u) + .5 * gradient(p, vec3i(6), 6u), 0.);
  let q = p + bend * vec3f(.09, .075, 0.);
  let comb = fbmG(q, vec3i(6, 48, 5), 5, 13u) * .5 + .5;
  let puff = fbmG(q, vec3i(7), 6, 17u) * .5 + .5;
  let fine = fbmG(q, vec3i(24, 120, 5), 3, 19u) * .5 + .5;
  let ci = sat(remap(puff * .62 + comb * .5, .42, .92, 0., 1.)) * (.55 + .75 * fine);
  let r = p + bend * .02;
  let row = .5 + .5 * sin((r.y * 34. + bend.x * 2.4 + r.x * 6.) * TAU);
  let c = fbmW(r, vec3i(62), 2, 23u);
  let ac = sat(remap(c * .9 + row * .2, .42, .86, 0., 1.));
  textureStore(dst, g.xy, vec4f(sat(ci), ac, sat((fbmG(p, vec3i(4), 4, 29u) * .5 + .5) * 1.7 - .35), 1.));
}
#elif KIND == 4
@group(1) @binding(0) var dst: texture_storage_3d<FMT, write>;
@group(1) @binding(1) var src: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  var s = vec4f(0.);
  for (var k = 0u; k < 8u; k++) {
    s += textureLoad(src, g * 2u + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u), 0);
  }
  textureStore(dst, g, s / 8.);
}
#else
@group(1) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(1) @binding(1) var src: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  var s = vec4f(0.);
  for (var k = 0u; k < 4u; k++) { s += textureLoad(src, g.xy * 2u + vec2u(k & 1u, k >> 1u), 0); }
  textureStore(dst, g.xy, s / 4.);
}
#endif
