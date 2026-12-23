#include </src/fx/fx.wgsl>
#include <common/fullscreen>
// Full-resolution part: smoke laid over the scene, streaks, flakes, splashes, chips.
#if PART == 0
@group(1) @binding(2) var tDepth: texture_depth_2d;
@group(1) @binding(3) var tHalf: texture_depth_2d;
@group(1) @binding(4) var tSmoke: texture_2d<f32>;
// of the four half-resolution pixels around, those at the same depth count
@fragment fn fs(i: FS) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let q = (vec2f(p) + .5) * .5 - .5;
  let b = vec2i(floor(q));
  let f = q - floor(q);
  let m = vec2i(textureDimensions(tHalf)) - 1;
  let z = 1. / linearDepth(textureLoad(tDepth, p, 0));
  var s = vec4f(0.);
  var w = 0.;
  var best = vec4f(0., 0., 0., 1.);
  var far = 1e9;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let c = clamp(b + o, vec2i(0), m);
    let t = textureLoad(tSmoke, c, 0);
    let e = abs(1. / linearDepth(textureLoad(tHalf, c, 0)) - z) / max(z, .002);
    let v = select(1. - f, f, o == vec2i(1));
    let wk = v.x * v.y * exp(-e * 14.) + 1e-5;
    s += t * wk;
    w += wk;
    if (e < far) {
      far = e;
      best = t;
    }
  }
  s = select(s / w, best, w < .02);
  if (s.a > .9985) { discard; }
  return vec4f(s.rgb, 1. - s.a);
}
#endif
#if PART == 1
@group(1) @binding(2) var<storage, read> quads: array<Quad>;
// q in pixels from the middle, box = half length, radius, kind, age
struct V {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(flat) col: vec4f,
  @location(1) q: vec2f,
  @location(2) @interpolate(flat) box: vec4f
}
@vertex fn vsQuad(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let Q = quads[ii];
  let c = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  var a = frame.viewProj * vec4f(Q.a, 1.);
  var b = frame.viewProj * vec4f(Q.b, 1.);
  var o: V;
  let e = .16;
  if (a.w < e && b.w < e) {
    o.clip = vec4f(2., 2., 0., 1.);
    return o;
  }
  if (a.w < e) { a = mix(a, b, (e - a.w) / (b.w - a.w)); }
  if (b.w < e) { b = mix(b, a, (e - b.w) / (a.w - b.w)); }
  let half = frame.renderSize.xy * .5;
  let sa = a.xy / a.w * half;
  let sb = b.xy / b.w * half;
  let d = sb - sa;
  let len = length(d);
  let x = select(vec2f(0., 1.), d / max(len, 1e-4), len > .01);
  let y = vec2f(-x.y, x.x);
  // never thinner than a pixel: it only gets fainter
  let w = mix(a, b, .5);
  let real = Q.w * .5 * half.y / (frame.camFwd.w * w.w);
  let kind = floor(Q.kind);
  let r = max(real, .55);
  let L = len * .5;
  let pad = r + .75;
  let q = vec2f(c.x * (L + pad), c.y * pad);
  let s = (sa + sb) * .5 + x * q.x + y * q.y;
  // the disc of the thing itself, spread over the area it passes while the shutter is open
  let share = select(PI * real * real / (PI * r * r + 2. * r * len), 1., kind == 2.);
  o.q = q;
  o.box = vec4f(L, r, kind, fract(Q.kind));
  o.col = vec4f(Q.col, sat(Q.alpha * share));
  o.clip = vec4f(s / half * w.w, w.z, w.w);
  return o;
}
@fragment fn fsQuad(i: V) -> @location(0) vec4f {
  let q = i.q;
  let r = i.box.y;
  var a = i.col.a;
  // splash: a crown at the foot, drops thrown up in arcs. The quad stands on the ground, x runs up
  if (i.box.z == 2.) {
    let t = i.box.w;
    let R = i.box.x + r;
    let u = vec2f(q.y, q.x + i.box.x) / (2. * i.box.x + .01);
    var s = 0.;
    let px = .8 / (2. * i.box.x + .01);
    for (var k = 0u; k < 6u; k++) {
      let h = hash2f(k * 7u + u32(i.col.g * 1e5), k);
      let v = vec2f((h.x - .5) * 1.5, 1.5 + 1.5 * h.y);
      let c = vec2f(v.x * t, v.y * t - 2.9 * t * t);
      let e = distance(u, c);
      s += smoothstep(px + .055, px * .2, e) * step(0., c.y);
    }
    let w = .1 + .34 * sqrt(t);
    s += smoothstep(.09 + px, 0., abs(length(vec2f(u.x, u.y * 2.6)) - w)) * (1. - t) * .7;
    a *= sat(s) * sq(1. - t);
    if (a < .003) { discard; }
    return vec4f(i.col.rgb * a, a);
  }
  // long streaks taper, as anything does that moves on while the shutter is open
  let d = length(vec2f(max(abs(q.x) - i.box.x, 0.), q.y));
  let ends = 1. - smoothstep(.35, 1., abs(q.x) / (i.box.x + r)) * smoothstep(1., 4., i.box.x / r);
  a *= smoothstep(r + .6, max(r - .6, 0.), d) * ends;
  if (a < .002) { discard; }
  return vec4f(i.col.rgb * a, a);
}
#endif
#if PART == 2
@group(1) @binding(2) var<storage, read> chips: array<Chip>;
struct V { @builtin(position) clip: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) id: u32 }
@vertex fn vsChip(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let c = chips[ii];
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  return V(frame.viewProj * vec4f(c.pos + c.ax * q.x + c.ay * q.y, 1.), q, ii);
}
@fragment fn fsChip(i: V) -> @location(0) vec4f {
  let c = chips[i.id];
  let q = i.q;
  let fw = max(fwidth(q.x) + fwidth(q.y), .01) * .6;
  var d = 0.;
  var col = c.col;
  if (c.kind == 6.) {  // leaf: maple-like lobes, a vein, darker toward the stalk
    let a = atan2(q.x, q.y);
    let r = length(q);
    let e = .5 + .3 * abs(cos(a * 2.5)) + .14 * cos(a * 7.5 + c.seed * 3.) * step(abs(a), 2.6) - .22 *
      smoothstep(2.3, 3.1, abs(a));
    d = min(e - r, 1.);
    d = max(d, min(.035 - abs(q.x), min(-q.y, 1. + q.y)));
    col *= .8 + .3 * r + .25 * smoothstep(.05, .0, abs(q.x)) ;
  }
  // paper, half of it printed
  else if (c.kind == 7.) {
    d = min(1. - abs(q.x), 1. - abs(q.y));
    col *= mix(1., .62 + .38 * smoothstep(.12, .3, abs(fract(q.y * 5. + .5) - .5) + step(.82, abs(q.x))),
      step(.5, fract(c.seed * 17.)));
  }
  // shard: an irregular polygon
  else {
    let n = 3. + floor(c.seed * 3.);
    let a = atan2(q.y, q.x) + c.seed * 9.;
    let w = TAU / n;
    d = (.72 - .25 * fract(c.seed * 31.)) - cos(floor(.5 + a / w) * w - a) * length(q);
  }
  let a = smoothstep(-fw, fw, d) * c.alpha;
  if (a < .01) { discard; }
  return vec4f(col * a, a);
}
#endif
