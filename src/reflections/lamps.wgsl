#include <common/brdf>
#use frame
// Lamps for streaks on wet ground, see lamps.ts.
// I radiance * m^2, outer and inner: cosines of the cone (-2 = shines everywhere), side: lampSide() of its place, lim:
// half width of its streak at most (below 0: new here), tail: how far out, in widths of the lobe, it is still bright
// enough to be seen (0: no lamp)
struct Lamp {
  pos: vec3f,
  R: f32,
  I: vec3f,
  size: f32,
  dir: vec3f,
  outer: f32,
  inner: f32,
  lim: f32,
  tail: f32,
  side: f32
}
// bins by distance from the viewer (STRETCH in lamps.ts) and direction: byte 0 count, then slots, strongest first
struct LampSet { fwd: vec2f, span: f32, top: u32, pad: vec4f, lamp: array<Lamp, 256>, bin: array<vec4u, 512> }
const PROBES = 16u;
// tangent of the horizontal angle to the view direction
fn lampSide(q: vec2f, fwd: vec2f) -> f32 {
  return (q.y * fwd.x - q.x * fwd.y) / max(dot(q, fwd), .05);
}
fn lampCone(l: Lamp, toLamp: vec3f) -> f32 {
  if (l.outer < -1.) { return 1.; }
  return sq(smoothstep(l.outer, l.inner, dot(-toLamp, l.dir)));
}
// Places along the streak are spread evenly in 1 / distance, which is evenly in the picture. 0 = under the lamp, 1 =
// at the viewer's feet
const NEARBY = 2.5;
fn lampAlong(q: f32, D: f32) -> f32 {
  return sat((1. / max(q, NEARBY) - 1. / D) / max(1. / NEARBY - 1. / D, 1e-4));
}
#if PROBE
#include </src/gi/trace.wgsl>
#include <common/hash>
#include </src/reflections/boxgrid.wgsl>
#include <common/view>
@group(1) @binding(0) var<storage, read> lampSet: LampSet;
// per slot: PROBES times how much of the lamp is seen, then 1 = the lamp itself is on screen
@group(1) @binding(1) var<storage, read_write> lampVis: array<f32>;
@group(1) @binding(2) var tDepth: texture_depth_2d;
@group(1) @binding(3) var<storage, read> boxGrid: BoxGrid;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = g.x / PROBES;
  let k = g.x % PROBES;
  if (s >= 256u) { return; }
  let l = lampSet.lamp[s];
  if (l.tail == 0.) { return; }
  let c = frame.camPos.xyz;
  let q = l.pos.xz - c.xz;
  let D = max(length(q), NEARBY + .5);
  let at = s * (PROBES + 1u);
  let u = (f32(k) + hash1b(g.x, frame.frameIdx.x)) / f32(PROBES);
  let r = 1. / mix(1. / D, 1. / NEARBY, u);
  var p = vec3f(c.x, 0., c.z) + vec3f(q.x, 0., q.y) * (r / D);
  let lv = max(hfLevelFor(p.xz), 0);
  let n = vec2i(i32(frame.hfInfo.x));
  let i = vec2i(hfUV(lv, p.xz) * frame.hfInfo.x);
  p.y = textureLoad(hfHeight, clamp(i, vec2i(0), n - 1), lv, 0).r + .12;
  let d = l.pos - p;
  let len = length(d);
  let dir = d / len;
  var v = 0.;
  // the last .8 m may be the pole or the bumper that carries the lamp
  if (p.y < c.y) {
    let h = hfTrace(p, dir, len - .8, 128., 0);
    if (h.kind == HF_MISS && boxTrace(p, dir, len - .8).i < 0) { v = 1.; }
  }
  lampVis[at + k] = mix(lampVis[at + k], v, select(.12, 1., l.lim < 0.));
  if (k == 0u) {
    let P = projectCur(l.pos);
    var seen = 0.;
    if (P.z > 0. && all(P.xy > vec2f(.005)) && all(P.xy < vec2f(.995))) {
      let w = linearDepth(textureLoad(tDepth, vec2u(P.xy * frame.renderSize.xy), 0));
      seen = f32(w > linearDepth(P.z) - .6);
    }
    lampVis[at + PROBES] = mix(lampVis[at + PROBES], seen, select(.12, 1., l.lim < 0.));
  }
}
#else
@group(1) @binding(14) var<storage, read> lampSet: LampSet;
@group(1) @binding(15) var<storage, read> lampVis: array<f32>;
// What lamps add to giSpecular on wet ground. Inside its radius a lamp gets its highlight from the clustered lighting,
// here comes what that fades out.
fn lampStreaks(p: vec3f, N: vec3f, V: vec3f, r: f32) -> vec3f {
  let c = frame.camPos.xyz;
  let q = p.xz - c.xz;
  let x0 = lampSide(q, lampSet.fwd);
  let far = length(q);
  let list = lampSet.bin[u32(clamp((x0 / lampSet.span + 1.) * 64., 0., 127.)) + 128u *
    (u32(far > 5.) + u32(far > 11.) + u32(far > 25.))];
  let n = list.x & 255u;
  if (n == 0u) { return vec3f(0.); }
  let NoV = max(dot(N, V), 1e-3);
  let own = smoothstep(.05, .12, r);
  var o = vec3f(0.);
  // half width of a streak: tilt + grow * tail
  let low = abs(c.y - p.y) / max(far, .1);
  let tilt = 2.5 * length(N.xz) * low + .01;
  let grow = 2. * r * r * low;
  for (var i = 1u; i <= n; i++) {
    let s = (list[i >> 2u] >> (8u * (i & 3u))) & 255u;
    let edge = abs(lampSet.lamp[s].side - x0) /
      ((1. + x0 * x0) * min(tilt + grow * lampSet.lamp[s].tail, abs(lampSet.lamp[s].lim)));
    if (edge > 1.) { continue; }
    let l = lampSet.lamp[s];
    let d = l.pos - p;
    let d2 = dot(d, d);
    let L = d * inverseSqrt(d2);
    let NoL = dot(N, L);
    let x = d2 / (l.R * l.R);
    let rest = 1. - sq(sat(1. - x * x));
    if (NoL <= 0. || rest < .01) { continue; }
    let H = normalize(V + L);
    let a = sq(max(r, sat(l.size * inverseSqrt(d2)) * .5 + .02));
    let k = D_GGX(sat(dot(N, H)), a) * V_Smith(NoV, NoL, a) * NoL * F_Schlick1(.04, sat(dot(V, H))) * rest *
      smoothstep(1., .7, edge) / d2;
    if (k * maxc(l.I) < 1e-4) { continue; }
    let u = clamp(lampAlong(far, length(l.pos.xz - c.xz)) * f32(PROBES) - .5, 0., f32(PROBES) - 1.);
    let j = min(u32(u), PROBES - 2u);
    let at = s * (PROBES + 1u);
    // mirror-like puddles already show a lamp that is on screen
    o += l.I * (k * lampCone(l, L) * mix(lampVis[at + j], lampVis[at + j + 1u], u - f32(j)) *
      mix(1. - lampVis[at + PROBES], 1., own));
  }
  return o / envBRDF(vec3f(.04), r, NoV).x;
}
#endif
