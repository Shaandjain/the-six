#include </src/gi/hit.wgsl>
#include </src/gi/boxes.wgsl>
#include <common/view>
// Ground truth for the real-time passes: plain path tracing over the same height clipmap and boxes, accumulated
// without any filtering or probes.
@group(1) @binding(0) var tDepth: texture_depth_2d;
@group(1) @binding(1) var tNrm: texture_2d<f32>;
@group(1) @binding(2) var prev: texture_2d<f32>;
@group(1) @binding(3) var next: texture_storage_2d<rgba32float, write>;
@group(1) @binding(4) var oD: texture_storage_2d<rgba16float, write>;
// samples so far, seed, boxes on, bounces (0: read the world probes at the first hit, to tell their error from that of
// the screen probes)
@group(1) @binding(5) var<uniform> R: vec4u;
var<private> rs: u32;
fn rnd() -> f32 {
  rs = rs * 747796405u + 2891336453u;
  let w = ((rs >> ((rs >> 28u) + 4u)) ^ rs) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.;
}
fn rnd2() -> vec2f {
  let a = rnd();
  return vec2f(a, rnd());
}
fn sunVis(p: vec3f) -> f32 {
  let r = sqrt(rnd()) * frame.sunDir.w;
  let a = rnd() * TAU;
  let B = basis(frame.sunDir.xyz);
  let d = normalize(frame.sunDir.xyz + r * (B[0] * cos(a) + B[1] * sin(a)));
  if (hfTrace(p, d, 4000., 1e6, 0).kind != HF_MISS) { return 0.; }
  return f32(R.z == 0u || boxTrace(p, d, 60.).i < 0);
}
fn cloud(p: vec3f) -> f32 {
  if (frame.cloudMap.w <= 0.) { return 1.; }
  let q = p.xz - frame.sunDir.xz * (p.y / max(frame.sunDir.y, .05));
  return mix(1., textureSampleLevel(cloudShadow, sampClamp, (q - frame.cloudMap.xy) * frame.cloudMap.z, 0.).r,
    frame.cloudMap.w);
}
fn path(o0: vec3f, d0: vec3f) -> vec3f {
  var o = o0;
  var d = d0;
  var w = vec3f(1.);
  var L = vec3f(0.);
  for (var k = 0u; k <= R.w; k++) {
    var h = hfTrace(o, d, 5000., 1e6, 0);
    var b = BoxHit(0., -1, vec3f(0.));
    if (R.z != 0u) { b = boxTrace(o, d, h.t); }
#if FURNACE
    if (h.kind == HF_MISS && b.i < 0) { return L + w; }
    var s = HfSurf(o + d * h.t, h.n, vec3f(1.), 0., vec3f(0.), 0.);
#else
    if (R.w == 0u && b.i < 0) { return hfRadiance(o, d, h, 1.); }
    let c = hfCrowns(o, d, select(h.t, b.t, b.i >= 0));
    L += w * c.rgb;
    w *= c.a;
    if (h.kind == HF_MISS && b.i < 0) { return L + w * skyRadiance(d, 1.); }
    var s = hfSurface(o, d, h);
#endif
    if (b.i >= 0) {
      s = HfSurf(o + d * b.t, b.n, boxes[b.i].color.rgb, 0., vec3f(boxes[b.i].color.w), 0.);
    }
    let tx = frame.hfLevel[h.lvl].z;
    let off = select(s.p + s.n * vec3f(.7 * tx, .1, .7 * tx), s.p + s.n * .02, b.i >= 0);
    L += w * s.emissive;
    // half the paths follow the mirror in the glass, the other half the diffuse wall
    if (s.glass > 0. && rnd() < .5) {
      w *= 2. * s.glass * s.refl;
      d = reflect(d, s.n);
      o = off;
      continue;
    }
    if (s.glass > 0.) { w *= 2.; }
    w *= s.albedo;
#if !FURNACE
    let nl = dot(s.n, frame.sunDir.xyz);
    if (nl > 0.) {
      L += w * frame.sunColor.rgb * (nl * INV_PI * sunVis(off) * cloud(s.p) * hfCrownShade(off));
    }
    if (frame.probeInfo.z > 0. && b.i < 0) { L += w * hfLamps(off, h.kind == HF_WALL); }
#endif
    d = cosineHemisphere(rnd2(), s.n);
    o = off;
    let m = maxc(w);
    if (k > 3u) {
      let q = min(m, .95);
      if (rnd() > q) { return L; }
      w /= q;
    }
  }
  return L;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy;
  if (any(px >= vec2u(frame.renderSize.xy))) { return; }
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) {
    textureStore(oD, px, vec4f(0., 0., 0., 1.));
    return;
  }
  rs = (px.x * 1973u + px.y * 9277u + R.y * 26699u) | 1u;
  rs = rs * 747796405u + 2891336453u;
  let p = worldFromDepth((vec2f(px) + .5) * frame.renderSize.zw, z);
  let n = octDecode(textureLoad(tNrm, px, 0).xy);
  let o = hfOpen(hfStart(p, n), n);
  var a = vec4f(0.);
  if (R.x > 0u) { a = textureLoad(prev, px, 0); }
  a += vec4f(path(o.xyz, cosineHemisphere(rnd2(), n)) * o.w, 1.);
  textureStore(next, px, a);
  textureStore(oD, px, vec4f(a.rgb / a.w, 1.));
}
