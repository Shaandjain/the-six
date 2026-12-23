#include </src/post/work.wgsl>
#include <common/fullscreen>
#include <gen/post>
// TAAU step 2, output resolution. Each output pixel takes the one rendered sample that landed closest to it this
// frame, weighted by how close
// it landed, and adds it to the reprojected history. history.a counts the sample weight gathered so far.
@group(1) @binding(0) var tHdr: texture_2d<f32>;
@group(1) @binding(1) var tHist: texture_2d<f32>;
@group(1) @binding(2) var tMean: texture_2d<f32>;
@group(1) @binding(3) var tDev: texture_2d<f32>;
@group(1) @binding(4) var tGeo: texture_2d<f32>;
@group(1) @binding(5) var<uniform> P: Post;

struct Hist { c: vec3h, n: f32 }
fn tap(uv: vec2f) -> vec3h { return toWork(textureSampleLevel(tHist, sampClamp, uv, 0.).rgb); }
// Cubic (Catmull-Rom at sharpness .5) in 5 bilinear taps (the four corner taps carry under 1% and are dropped).
// Compressed before weighting, so lamps get no dark rings.
fn history(uv: vec2f) -> Hist {
  let s = frame.outputSize;
  let p = uv * s.xy;
  let c = floor(p - .5) + .5;
  let f = p - c;
  let C = P.hist.x;
  let w0 = C * f * (f * (2. - f) - 1.);
  let w1 = 1. + f * f * (C - 3. + (2. - C) * f);
  let w2 = f * (C + f * (3. - 2. * C + (C - 2.) * f));
  let w3 = C * f * f * (f - 1.);
  let wm = w1 + w2;
  let a = (c - 1.) * s.zw;
  let b = (c + w2 / wm) * s.zw;
  let d = (c + 2.) * s.zw;
  let mid = textureSampleLevel(tHist, sampClamp, b, 0.);
  let k = vec4h(vec4f(wm.x * w0.y, w0.x * wm.y, w3.x * wm.y, wm.x * w3.y));
  let km = f16(wm.x * wm.y);
  let t0 = toWork(mid.rgb);
  let t1 = tap(vec2f(b.x, a.y));
  let t2 = tap(vec2f(a.x, b.y));
  let t3 = tap(vec2f(d.x, b.y));
  let t4 = tap(vec2f(b.x, d.y));
  let o = t0 * km + t1 * k.x + t2 * k.y + t3 * k.z + t4 * k.w;
  // The negative lobes overshoot beside a lamp. Near the top of the compressed range a small overshoot expands to
  // thousands of times white, so stay within what was read.
  return Hist(clamp(o / (km + k.x + k.y + k.z + k.w), min(t0, min(min(t1, t2), min(t3, t4))),
    max(t0, max(max(t1, t2), max(t3, t4)))), mid.a);
}
@fragment fn fs(i: FS) -> @location(0) vec4f {
  let rs = frame.renderSize;
  let jit = vec2f(frame.jitter.x, -frame.jitter.y) * .5;
  let uj = i.uv + jit;
  let ip = clamp(vec2i(uj * rs.xy), vec2i(0), vec2i(rs.xy) - 1);
#if ACCUMULATE
  // reference mode for the lab: static camera, plain running average of every sample in reach, no rejection
  let hh = textureLoad(tHist, vec2i(i.pos.xy), 0);
  let W0 = select(hh.a, 0., frame.frameIdx.w != 0u);
  var acc = vec3f(toWork(hh.rgb)) * W0;
  var aw = W0;
  let rad = i32(ceil(1.4 * rs.x * frame.outputSize.z));
  for (var y = -rad; y <= rad; y++) {
    for (var x = -rad; x <= rad; x++) {
      let q = clamp(ip + vec2i(x, y), vec2i(0), vec2i(rs.xy) - 1);
      let e = ((vec2f(q) + .5) * rs.zw - uj) * frame.outputSize.xy;
      let k = exp(-2.3 * dot(e, e));
      acc += vec3f(toWork(textureLoad(tHdr, q, 0).rgb)) * k;
      aw += k;
    }
  }
  return vec4f(fromWork(vec3h(acc / aw)), aw);
#else
  let mean = textureSampleLevel(tMean, sampClamp, uj, 0.);
  let m = vec3h(mean.xyz);
  let trust = f32(f16(mean.a) * f16((frame.frameIdx.y >> 6u) & 1u));
  let d = ((vec2f(ip) + .5) * rs.zw - uj) * frame.outputSize.xy;
  let w = exp(-P.taa.z * dot(d, d));
  let cur = toWork(textureLoad(tHdr, ip, 0).rgb);
  var h = m;
  var W = .4;
  if (trust > 0.) {
    let vn = textureLoad(tGeo, ip, 0).xy;
    let vb = textureSampleLevel(tGeo, sampClamp, uj, 0.).xy;
    let v = select(vn, vb, length((vb - vn) * frame.outputSize.xy) < .5);
    let hs = history(i.uv - v);
    let e = vec3h(textureSampleLevel(tDev, sampClamp, uj, 0.).xyz * P.taa.y *
      mix(1.35, 1., sat(4. * length(v * frame.outputSize.xy)))) + .0015h;
    let o = hs.c - m;
    let r = abs(o) / e;
    let over = max(1.h, max(r.x, max(r.y, r.z)));
    h = m + o / over;
    W = min(hs.n, trust) / f32(over);
  }
  // no usable history yet: smooth upsample of this frame, replaced within a few frames
  if (trust < .5) {
    let k = f16(sat(trust * 2.));
    h = mix(mix(toWork(textureSampleLevel(tHdr, sampClamp, uj, 0.).rgb), m, .5h), h, k);
    W = mix(.4, W, f32(k));
  }
  return vec4f(fromWork(mix(h, cur, f16(w / (W + w)))), W + w);
#endif
}
