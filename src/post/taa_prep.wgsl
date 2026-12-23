#include </src/post/work.wgsl>
#include <common/view>
#include <gen/post>
// TAAU step 1, render resolution. For every rendered pixel: velocity of the closest surface in 3x3, was this surface
// hidden last frame, and
// the colour distribution history is allowed to stay inside. The distribution is itself accumulated along the motion,
// so a wire or a lane
// dash that the jitter hits only every few frames stays "expected", while a real change (a shadow edge, a lamp
// switching on) resets it at once.
// Also writes what motion blur needs: every pixel's own streak, and the longest and shortest streak of each 8x8 block.
@group(1) @binding(0) var tHdr: texture_2d<f32>;
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tVel: texture_2d<f32>;
@group(1) @binding(3) var tMat: texture_2d<f32>;
@group(1) @binding(4) var pMean: texture_2d<f32>;
@group(1) @binding(5) var pDev: texture_2d<f32>;
@group(1) @binding(6) var pGeo: texture_2d<f32>;
@group(1) @binding(7) var oMean: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var oDev: texture_storage_2d<rg11b10ufloat, write>;
@group(1) @binding(9) var oGeo: texture_storage_2d<rgba16float, write>;
@group(1) @binding(10) var oStreak: texture_storage_2d<rgba8snorm, write>;
@group(1) @binding(11) var oBlock: texture_storage_2d<rgba16float, write>;
@group(1) @binding(12) var<uniform> P: Post;

var<workgroup> G: array<vec4h, 100>;  // working colour, w = how much rain, smoke or glass covers the pixel
var<workgroup> D: array<f32, 100>;  // depth
var<workgroup> longest: atomic<u32>;  // streak length and which invocation has it
var<workgroup> shortest: atomic<u32>;

struct Move { v: vec2f, expect: f32, world: vec3f }
/** where the camera alone moves this pixel: uv delta, last frame's device depth. Homogeneous, so it works for the sky
 *  too (depth 0 = a direction) */
fn camera(uv: vec2f, d: f32, jit: vec2f) -> Move {
  let h = frame.invViewProj * vec4f(uvToNdc(uv), d, 1.);
  let c = frame.prevViewProj * h;
  return Move(uv - jit - ndcToUv(c.xy / c.w), frame.camPos.w * h.w / c.w, h.xyz / max(h.w, 1e-9));
}
/** motion of a point that is bolted to the player's car */
fn carried(w: vec3f, uv: vec2f) -> vec2f {
  let s = sin(-P.carMove.w);
  let c = cos(-P.carMove.w);
  let l = w - frame.carPos.xyz;
  let q = frame.prevViewProj * vec4f(frame.carPos.xyz - P.carMove.xyz +
    vec3f(l.x * c + l.z * s, l.y, l.z * c - l.x * s), 1.);
  return uv - ndcToUv(q.xy / q.w);
}
fn inCar(w: vec3f) -> bool {
  let s = sin(frame.carPos.w);
  let c = cos(frame.carPos.w);
  let l = w - frame.carPos.xyz;
  return all(abs(vec3f(l.x * c - l.z * s, l.y - P.car.y, l.x * s + l.z * c)) < P.car.xyz);
}

@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u,
  @builtin(local_invocation_index) ii: u32) {
  let rs = vec2i(frame.renderSize.xy);
  let org = vec2i(wg.xy) * 8 - 1;
  for (var k = ii; k < 100u; k += 64u) {
    let q = clamp(org + vec2i(i32(k % 10u), i32(k / 10u)), vec2i(0), rs - 1);
    let c = textureLoad(tHdr, q, 0);
    G[k] = vec4h(toWork(c.rgb), 1.h - f16(c.a));
    D[k] = textureLoad(tDepth, q, 0);
  }
  workgroupBarrier();
  let p = vec2i(wg.xy * 8u + li.xy);  // may lie outside at the right and bottom edge: those writes are dropped
  let at = (i32(li.y) + 1) * 10 + i32(li.x) + 1;
  let own = D[at];
  let mid = G[at];
  var m1 = vec4h(0.h);
  var m2 = vec3h(0.h);
  var near = -1.;
  var far = 2.;
  var no = vec2i(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      // relative to the centre: f16 has no digits to waste
      let gi = at + y * 10 + x;
      let g = G[gi] - mid;
      let w = f16((2 - abs(x)) * (2 - abs(y))) / 16.h;
      m1 += g * w;
      m2 += g.xyz * g.xyz * w;
      let d = D[gi];
      far = min(far, d);
      if (d > near) {
        near = d;
        no = vec2i(x, y);
      }
    }
  }
  // Take the motion of a closer neighbour only across a real silhouette. Device depth is linear on a plane, so a
  // neighbour that is as much closer as
  // the opposite one is farther lies on the same surface: borrowing its motion there would drag history a fraction of
  // a pixel, every frame.
  if (near - own <= 2. * max(own - D[at - no.y * 10 - no.x], 0.) + .02 * own) {
    near = own;
    no = vec2i(0);
  }
  let jit = vec2f(frame.jitter.x, -frame.jitter.y) * .5;
  let q = clamp(p + no, vec2i(0), rs - 1);
  let uvo = (vec2f(p) + .5) * frame.renderSize.zw;
  let uv = uvo - jit;
  let os = frame.outputSize.xy;
  let cam = camera((vec2f(q) + .5) * frame.renderSize.zw, near, jit);
  var v = cam.v;
  if (near > 0.) { v = textureLoad(tVel, q, 0).xy; }
  let puv = uv - v + vec2f(frame.jitter.z, -frame.jitter.w) * .5;
  let expect = cam.expect;
  // hidden last frame: even the farthest surface around the old position was clearly closer than this one
  let obj = length((v - cam.v) * frame.renderSize.xy);
  let pf = textureGather(2, pGeo, sampClamp, puv);
  let gap = (min(min(pf.x, pf.y), min(pf.z, pf.w)) - expect) / max(expect, 1e-6);
  let tol = select(.04, .3, obj > .5);
  var valid = 1. - smoothstep(tol, tol * 2., gap);
  if (any(puv < vec2f(0.)) || any(puv > vec2f(1.)) || frame.frameIdx.w != 0u) { valid = 0.; }
  // Reflections slide over paint and glass with a motion of their own, rain and smoke have no motion vectors at all:
  // keep both on the current frame's statistics.
  let speed = length(v * os);
  let moving = smoothstep(0., .25, speed);
  let slide = smoothstep(.05, .5, max(speed, length(cam.v * os)));
  let model = u32(textureLoad(tMat, p, 0).b * 255. + .5);
  let cover = sat(f32(m1.w + mid.w) * 2.);
  let react = max(select(0., slide, own > 0. && (model == 2u || model == 3u)), cover);
  let c = vec3f(mid.xyz + m1.xyz);
  var m = c;
  var s2 = max(vec3f(m2 - m1.xyz * m1.xyz), vec3f(0.));
  // a closer surface with another motion was here: its colours must not be inherited by what it uncovers
  let pg = textureLoad(pGeo, clamp(vec2i(puv * frame.renderSize.xy), vec2i(0), rs - 1), 0);
  let passed = pg.w > expect * (1. + tol) + 1e-6 && length((pg.xy - v) * os) > .75;
  if (valid > .5 && !passed) {
    let m0 = textureSampleLevel(pMean, sampClamp, puv, 0.).xyz;
    let s0 = textureSampleLevel(pDev, sampClamp, puv, 0.).xyz;
    let keep = mix(1., P.hist.w, smoothstep(1., 4., speed)) * (1. - smoothstep(.2, .8, obj)) * (1. - react);
    let z = abs(c.x - m0.x) / (s0.x + .5 * sqrt(s2.x) + .004);
    let a = mix(1., P.taa.w, (1. - smoothstep(1., 2., z)) * keep);
    // mean and variance of the two distributions mixed
    m = mix(m0, c, a);
    s2 = mix(s0 * s0, s2, a) + a * (1. - a) * (c - m0) * (c - m0);
  }
  // How much history to trust (0 = none). Every resampling softens it, and when the camera approaches a surface the
  // old frames also showed it smaller, so with less detail.
  let grow = select(max(near / max(expect, 1e-9) - 1., 0.), 0., near == 0. || obj > .5);
  let trust = max(mix(P.taa.x, P.hist.y / (1. + P.hist.z * grow), moving) * (1. - .7 * cover), .6) * valid;
  textureStore(oMean, p, vec4f(m, trust));
  textureStore(oDev, p, vec4f(sqrt(s2), 1.));
  textureStore(oGeo, p, vec4f(v, far, near));

  // The streak: motion of the closest surface here while the shutter is open. A pixel beside a pole already holds some
  // of the pole's colour: with the motion of the background it
  // would stay sharp next to the blurred pole, a hollow dotted outline. The player's car rides with the camera: only
  // what moves against the body (wheels) is blurred, and the
  // road beside its outline keeps its own motion, or a rim of sharp road would frame the car.
  if (P.blur.x <= 0.) { return; }
  var vo = v;
  var zo = near;
  var wo = cam.world;
  var uo = (vec2f(q) + .5) * frame.renderSize.zw - jit;
  let close = P.car.w > 0. && linearDepth(near) < 14.;
  if (close && (no.x != 0 || no.y != 0) && inCar(wo)) {
    zo = own;
    uo = uv;
    let c = camera(uvo, own, jit);
    wo = c.world;
    vo = c.v;
    if (own > 0.) { vo = textureLoad(tVel, p, 0).xy; }
  }
  if (close && inCar(wo)) { vo -= carried(wo, uo); }
  let z = min(linearDepth(zo), 6e4);
  if (P.pan.w > 0.) {
    let w = camera(uvo, own, jit).world;
    vo = vec2f(0.);
    if (own > 0. && !(P.car.w > 0. && inCar(w))) {
      let c = frame.prevViewProj * vec4f(w + P.pan.xyz, 1.);
      vo = uv - ndcToUv(c.xy / max(c.w, .05));
    }
  }
  var s = vo * P.blur.xy;
  let len = length(s);
  s *= min(1., P.blur.z / max(len, 1e-3));
  textureStore(oStreak, p, packStreak(s, P.blur.z, z));
  let steps = u32(min(len, P.blur.z) * 512.);
  atomicMax(&longest, (steps << 6u) | ii);
  atomicMax(&shortest, 0xffffu - steps);
  workgroupBarrier();
  if ((atomicLoad(&longest) & 63u) == ii) {
    textureStore(oBlock, wg.xy, vec4f(s, f32(0xffffu - atomicLoad(&shortest)) / 512., 0.));
  }
}
