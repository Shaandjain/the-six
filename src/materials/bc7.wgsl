// BC7 encoder for one mip level, written from the format specification. Per 4 x 4 block it tries
//   mode 6: rgba on one line with 16 steps (good when height follows brightness, as in most stone), and
//   mode 5: rgb on a line with 4 steps, alpha on its own 4 steps (good when it does not)
// and keeps whichever comes closer. A quarter of the memory of rgba8 and faster to sample.
@group(0) @binding(0) var src: texture_2d<f32>;  // colour bytes as stored, not decoded from sRGB
// blocks, rows padded to 256 bytes for copyBufferToTexture
@group(0) @binding(1) var<storage, read_write> dst: array<vec4u>;
const W = vec4f(1., 1., 1., .6);  // the eye judges colour, height only steers blending
var<private> px: array<vec4f, 16>;
var<private> bits: vec4u;
var<private> at: u32;

fn put(v: u32, n: u32) {
  let i = at >> 5u;
  let s = at & 31u;
  bits[i] |= v << s;
  if (s + n > 32u) { bits[i + 1u] |= v >> (32u - s); }
  at += n;
}
// the format's tables: 64 i / last, rounded
fn weight(i: u32, last: u32) -> f32 { return f32((i * 128u + last) / (2u * last)); }
fn lerp6(a: vec4f, b: vec4f, w: f32) -> vec4f { return floor((a * (64. - w) + b * w + 32.) / 64.); }

struct Ends { a: vec4f, b: vec4f }
/** Line of best fit through the block, seen through `mask` (channels that take part) */
fn fit(mask: vec4f) -> Ends {
  var m = vec4f(0.);
  for (var k = 0; k < 16; k++) { m += px[k]; }
  m /= 16.;
  var C = mat4x4f();
  var lo = vec4f(255.);
  var hi = vec4f(0.);
  for (var k = 0; k < 16; k++) {
    let d = (px[k] - m) * mask;
    C += mat4x4f(d * d.x, d * d.y, d * d.z, d * d.w);
    lo = min(lo, px[k]);
    hi = max(hi, px[k]);
  }
  var v = (hi - lo) * mask + 1e-4;
  for (var k = 0; k < 6; k++) {
    let u = C * v;
    let l = length(u);
    if (l < 1e-4) { break; }
    v = u / l;
  }
  if (dot(v, v) < 1e-6) { return Ends(m, m); }
  v = normalize(v);
  var t0 = 0.;
  var t1 = 0.;
  for (var k = 0; k < 16; k++) {
    let t = dot((px[k] - m) * mask, v);
    t0 = min(t0, t);
    t1 = max(t1, t);
  }
  let q = v / max(mask, vec4f(1e-3)) * step(vec4f(1e-3), mask);
  return Ends(clamp(m + q * t0, vec4f(0.), vec4f(255.)), clamp(m + q * t1, vec4f(0.), vec4f(255.)));
}
/** Least squares: the ends that suit the chosen steps best */
fn refine(e: Ends, idx: ptr<function, array<u32, 16>>, last: u32) -> Ends {
  var aa = 0.;
  var ab = 0.;
  var bb = 0.;
  var x = vec4f(0.);
  var y = vec4f(0.);
  for (var k = 0; k < 16; k++) {
    let w = weight((*idx)[k], last) / 64.;
    aa += (1. - w) * (1. - w);
    ab += w * (1. - w);
    bb += w * w;
    x += (1. - w) * px[k];
    y += w * px[k];
  }
  let det = aa * bb - ab * ab;
  if (abs(det) < 1e-3) { return e; }
  return Ends(clamp((x * bb - y * ab) / det, vec4f(0.), vec4f(255.)),
    clamp((y * aa - x * ab) / det, vec4f(0.), vec4f(255.)));
}
/** Nearest step for every texel; returns the squared error */
fn steps(e: Ends, mask: vec4f, last: u32, idx: ptr<function, array<u32, 16>>) -> f32 {
  let d = (e.b - e.a) * mask;
  let l = max(dot(d, d), 1e-4);
  var err = 0.;
  for (var k = 0; k < 16; k++) {
    let i = u32(clamp(dot((px[k] - e.a) * mask, d) / l, 0., 1.) * f32(last) + .5);
    (*idx)[k] = i;
    let r = (lerp6(e.a, e.b, weight(i, last)) - px[k]) * mask;
    err += dot(r, r);
  }
  return err;
}
/** 7 bits per channel plus one shared lowest bit; w of the result of pbit() is that bit */
fn snap(v: vec4f) -> vec4f {
  let q0 = clamp(round(v / 2.), vec4f(0.), vec4f(127.)) * 2.;
  let q1 = clamp(round((v - 1.) / 2.), vec4f(0.), vec4f(127.)) * 2. + 1.;
  let d0 = (q0 - v) * W;
  let d1 = (q1 - v) * W;
  return select(q1, q0, dot(d0, d0) <= dot(d1, d1));
}
fn snap5(v: vec4f) -> vec4f {
  let q = vec4u(clamp(round(v * 127. / 255.), vec4f(0.), vec4f(127.)));
  return vec4f((q << vec4u(1u)) | (q >> vec4u(6u)));
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(src);
  let n = max((size + 3u) / 4u, vec2u(1u));
  if (any(id.xy >= n)) { return; }
  for (var k = 0u; k < 16u; k++) {
    px[k] = round(textureLoad(src, min(id.xy * 4u + vec2u(k & 3u, k >> 2u), size - 1u), 0) * 255.);
  }
  var i6: array<u32, 16>;
  var e6 = fit(W);
  e6 = Ends(snap(e6.a), snap(e6.b));
  var err6 = steps(e6, W, 15u, &i6);
  for (var r = 0; r < 2; r++) {
    var j: array<u32, 16>;
    let q = refine(e6, &i6, 15u);
    let e = Ends(snap(q.a), snap(q.b));
    let x = steps(e, W, 15u, &j);
    if (x < err6) {
      err6 = x;
      e6 = e;
      i6 = j;
    }
  }
  let RGB = vec4f(1., 1., 1., 0.);
  let A = vec4f(0., 0., 0., W.w);
  var i5: array<u32, 16>;
  var a5: array<u32, 16>;
  var e5 = fit(RGB);
  e5 = Ends(snap5(e5.a), snap5(e5.b));
  var err5 = steps(e5, RGB, 3u, &i5);
  {
    var j: array<u32, 16>;
    let q = refine(e5, &i5, 3u);
    let e = Ends(snap5(q.a), snap5(q.b));
    let x = steps(e, RGB, 3u, &j);
    if (x < err5) {
      err5 = x;
      e5 = e;
      i5 = j;
    }
  }
  var f = fit(A);
  f = Ends(round(f.a), round(f.b));
  var erra = steps(f, A, 3u, &a5);
  {
    var j: array<u32, 16>;
    let q = refine(f, &a5, 3u);
    let e = Ends(round(q.a), round(q.b));
    let x = steps(e, A, 3u, &j);
    if (x < erra) {
      erra = x;
      f = e;
      a5 = j;
    }
  }
  // ---- write: the first texel's index loses its top bit, so the ends are ordered to make that bit 0
  if (err6 <= err5 + erra) {
    let flip = i6[0] > 7u;
    let a = vec4u(select(e6.a, e6.b, flip));
    let b = vec4u(select(e6.b, e6.a, flip));
    put(64u, 7u);
    for (var c = 0; c < 4; c++) { put(a[c] >> 1u, 7u); put(b[c] >> 1u, 7u); }
    put(a.x & 1u, 1u);
    put(b.x & 1u, 1u);
    for (var k = 0; k < 16; k++) { put(select(i6[k], 15u - i6[k], flip), select(4u, 3u, k == 0)); }
  } else {
    let flip = i5[0] > 1u;
    let a = vec4u(select(e5.a, e5.b, flip));
    let b = vec4u(select(e5.b, e5.a, flip));
    let fa = a5[0] > 1u;
    put(32u, 6u);
    put(0u, 2u);
    for (var c = 0; c < 3; c++) { put(a[c] >> 1u, 7u); put(b[c] >> 1u, 7u); }
    put(u32(select(f.a.w, f.b.w, fa)), 8u);
    put(u32(select(f.b.w, f.a.w, fa)), 8u);
    for (var k = 0; k < 16; k++) { put(select(i5[k], 3u - i5[k], flip), select(2u, 1u, k == 0)); }
    for (var k = 0; k < 16; k++) { put(select(a5[k], 3u - a5[k], fa), select(2u, 1u, k == 0)); }
  }
  dst[id.y * ((n.x + 15u) / 16u * 16u) + id.x] = bits;
}
