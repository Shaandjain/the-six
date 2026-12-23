// same constants as src/core/rng.ts
fn hashU(x0: u32) -> u32 {
  var x = x0;
  x = (x ^ (x >> 16u)) * 0x7feb352du;
  x = (x ^ (x >> 15u)) * 0x846ca68bu;
  return x ^ (x >> 16u);
}
fn hash2U(a: u32, b: u32) -> u32 { return hashU(hashU(a) ^ (b * 0x9e3779b1u)); }
fn hash1(a: u32) -> f32 { return f32(hashU(a)) / 4294967296.; }
fn hash1b(a: u32, b: u32) -> f32 { return f32(hash2U(a, b)) / 4294967296.; }
fn hash2f(a: u32, b: u32) -> vec2f {
  let h = hash2U(a, b);
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.;
}
fn hashI2(p: vec2i, seed: u32) -> u32 { return hash2U(u32(p.x) ^ (seed * 0x27d4eb2du), u32(p.y)); }
fn hashCell(p: vec2f, seed: u32) -> f32 { return f32(hashI2(vec2i(floor(p)), seed)) / 4294967296.; }
// value noise + fbm in 2D
fn vnoise(p: vec2f, seed: u32) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  let a = f32(hashI2(i, seed));
  let b = f32(hashI2(i + vec2i(1, 0), seed));
  let c = f32(hashI2(i + vec2i(0, 1), seed));
  let d = f32(hashI2(i + vec2i(1, 1), seed));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) / 4294967296.;
}
fn fbm2(p0: vec2f, oct: i32, seed: u32) -> f32 {
  var p = p0;
  var a = .5;
  var s = 0.;
  for (var i = 0; i < oct; i++) {
    s += a * vnoise(p, seed + u32(i));
    p = p * 2.03 + 17.3;
    a *= .5;
  }
  return s;
}
// interleaved gradient noise
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
