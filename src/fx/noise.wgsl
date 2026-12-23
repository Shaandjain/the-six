// Tiling 3D noise, made once at start: r = billowing density 0..1 (round lumps with wisps between them), gba = its
// slope, so that one sample gives both
// the shape of a puff and the direction its surface faces. STEP 1 halves the texture for the next mip.
@group(1) @binding(0) var dst: texture_storage_3d<rgba8unorm, write>;
#if STEP == 1
@group(1) @binding(1) var src: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  var s = vec4f(0.);
  for (var i = 0u; i < 8u; i++) {
    s += textureLoad(src, g * 2u + vec3u(i & 1u, (i >> 1u) & 1u, i >> 2u), 0);
  }
  textureStore(dst, g, s / 8.);
}
#else
#include <common/hash>
fn cellHash(c: vec3i, n: i32, seed: u32) -> u32 {
  let q = vec3u(((c % n) + n) % n);
  return hash2U(q.x + q.y * 64u + q.z * 4096u, seed);
}
fn grad(h: u32, d: vec3f) -> f32 {
  let v = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 511.5 - 1.;
  return dot(v, d);
}
fn perlin(p: vec3f, n: i32, seed: u32) -> f32 {
  let q = p * f32(n);
  let i = vec3i(floor(q));
  let f = fract(q);
  let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    v[k] = grad(cellHash(i + o, n, seed), f - vec3f(o));
  }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y),
    mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z);
}
fn lumps(p: vec3f, n: i32, seed: u32) -> f32 {
  let q = p * f32(n);
  let i = vec3i(floor(q));
  let f = fract(q);
  var m = 9.;
  for (var k = 0; k < 27; k++) {
    let o = vec3i(k % 3, (k / 3) % 3, k / 9) - 1;
    let h = cellHash(i + o, n, seed);
    let c = vec3f(o) + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023. - f;
    m = min(m, dot(c, c));
  }
  return 1. - min(sqrt(m), 1.);
}
// a slight warp breaks the grid of the cells
fn density(p: vec3f) -> f32 {
  let w = perlin(p + .5, 3, 5u) * vec3f(.05, -.04, .045);
  let q = p + w;
  let b = lumps(q, 4, 11u) * .55 + lumps(q, 8, 23u) * .28 + lumps(q, 16, 37u) * .17;
  let s = perlin(p, 4, 41u) + .5 * perlin(p, 8, 43u) + .25 * perlin(p, 16, 47u);
  return clamp(b * 1.15 + s * .42 - .06, 0., 1.);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(NOISE_N);
  let p = (vec3f(g) + .5) / n;
  let e = 1. / n;
  let d = vec2f(e, 0.);
  let s = vec3f(density(p + d.xyy) - density(p - d.xyy), density(p + d.yxy) - density(p - d.yxy),
    density(p + d.yyx) - density(p - d.yyx)) / (2. * e);
  textureStore(dst, g, vec4f(density(p), clamp(s / 9., vec3f(-1.), vec3f(1.)) * .5 + .5));
}
#endif
