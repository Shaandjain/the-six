// Packs two channels of two source textures into BC5 blocks (one byte per texel for two channels). Runs once per mip
// level while loading and when impostors are baked.
// ch 0..3 = A.rgba, 4..7 = B.rgba; first, stride in words
struct Job {
  ch: vec2u,
  level: i32,
  first: u32,
  stride: u32,
  w: u32,
  h: u32,
  pad: u32,
  gain: vec2f,
  pad2: vec2f
}
@group(1) @binding(0) var A: texture_2d<f32>;
@group(1) @binding(1) var B: texture_2d<f32>;
@group(1) @binding(2) var<uniform> J: Job;
@group(1) @binding(3) var<storage, read_write> dst: array<u32>;
fn bc4(v: array<f32, 16>) -> vec2u {
  var lo = 1.;
  var hi = 0.;
  for (var i = 0; i < 16; i++) {
    lo = min(lo, v[i]);
    hi = max(hi, v[i]);
  }
  let e0 = u32(hi * 255. + .5);
  let e1 = u32(lo * 255. + .5);
  if (e0 == e1) { return vec2u(e0 | (e1 << 8u), 0u); }
  let a = f32(e0) / 255.;
  let s = 7. * 255. / f32(e0 - e1);
  var b0 = 0u;
  var b1 = 0u;
  for (var i = 0u; i < 16u; i++) {
    let k = u32(clamp((a - v[i]) * s + .5, 0., 7.));
    let c = select(select(k + 1u, 1u, k == 7u), 0u, k == 0u);
    let p = i * 3u;
    if (p < 32u) {
      b0 |= c << p;
      if (p > 29u) { b1 |= c >> (32u - p); }
    } else {
      b1 |= c << (p - 32u);
    }
  }
  return vec2u(e0 | (e1 << 8u) | (b0 << 16u), (b0 >> 16u) | (b1 << 16u));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= J.w || g.y >= J.h) { return; }
  var r: array<f32, 16>;
  var q: array<f32, 16>;
  let hi = vec2i(textureDimensions(A, J.level)) - 1;
  for (var i = 0; i < 16; i++) {
    let p = min(vec2i(g.xy) * 4 + vec2i(i & 3, i >> 2u), hi);
    let a = textureLoad(A, p, J.level);
    let b = textureLoad(B, p, J.level);
    r[i] = clamp(select(a, b, J.ch.x > 3u)[J.ch.x & 3u] * J.gain.x, 0., 1.);
    q[i] = clamp(select(a, b, J.ch.y > 3u)[J.ch.y & 3u] * J.gain.y, 0., 1.);
  }
  let o = J.first + g.y * J.stride + g.x * 4u;
  let R = bc4(r);
  let Q = bc4(q);
  dst[o] = R.x;
  dst[o + 1u] = R.y;
  dst[o + 2u] = Q.x;
  dst[o + 3u] = Q.y;
}
