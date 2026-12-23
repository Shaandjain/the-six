#include <common/material>
#include <common/probes>
#include <common/shadow>
#include <common/heightfield>
#include <common/hours>
#include <gen/stage>
#include </src/city/facades/layout.wgsl>
// tiling, mipped: r soft clouds, g vertical streaks, b fine grain, a patches
@group(3) @binding(1) var facadeNoise: texture_2d<f32>;
@group(3) @binding(2) var<storage, read> shops: array<Shop>;
// painted strips of furniture, goods and people, see stage.ts
@group(3) @binding(3) var facadeStage: texture_2d_array<f32>;
// ---- how a wall is drawn --------------------------------------------------------------------------------------
// Wall space: x along the wall (u), y up (v), depth measured INTO the wall from the mesh plane. A view ray that enters
// at (u,v) is at (u,v) + a*d at depth d;
// a point at depth d sees the sun through (u,v) + sun*d on the mesh plane. Every feature is a rectangle at some depth,
// so visible parts, side faces and
// shadows are all rectangles too, and their share of a pixel has a closed form (box filter). Nothing is point-sampled,
// nothing marches, nothing flickers.
// Features are drawn front to back, each takes its share of whatever part of the pixel is still open (rem). To keep
// the shader small, geometry only notes WHAT is
// seen: all masonry of a pixel is textured once (Solid), all glass is looked through once (Pane), each at the spot
// that covers most of the pixel. See resolve().
#if CUT_F32
alias H = f32;
alias H2 = vec2f;
alias H3 = vec3f;
#else
enable f16;
// whatever is carried through the whole shader is stored in halves: registers are what it runs out of first
alias H = f16;
alias H2 = vec2h;
alias H3 = vec3h;
#endif
// dice = noise per pixel and frame for the few places where one version of a wall takes over from another: the
// temporal pass blends them
struct Wall {
  u: f32,
  v: f32,
  len: f32,
  top: f32,
  bot: f32,
  kind: u32,
  id: u32,
  shop: u32,
  slot: u32,
  door: bool,
  side: bool,
  lod: bool,
  b: u32,
  seed: u32,
  a: vec2f,
  sun: vec2f,
  sunN: f32,
  soft: f32,
  f: vec2f,
  fp: f32,
  V: vec3f,
  shade: f32,
  p: vec3f,
  dice: f32
}
// SKIN_PLAIN = flat colour without texture, then rough and metal count
struct Look { skin: u32, col: vec3f, rough: f32, metal: f32 }
// n in wall space, sun = share of direct sun that reaches it past the relief (above 1 for a sun patch deep inside a
// dim room)
struct Mat { alb: vec3f, rough: f32, n: vec3f, metal: f32, emi: vec3f, ao: f32, f0: f32, sun: f32 }
// the pixel so far; lit = albedo that the sun reaches
struct Sum { alb: H3, rough: H, lit: H3, metal: H, n: H3, ao: H, emi: H3, f0: H }
struct Solid { p: vec2f, skin: u32, w: H, best: H, col: H3, ao: H, lit: H3, drip: H, n: H3 }
// extent along the wall, ceiling above the floor line, depth, random ids of the room and of the floor block that is
// switched together
struct Room { x0: f32, x1: f32, h: f32, d: f32, id: u32, block: u32 }
// q = point on the glass (metres along the wall, above the floor line), rect = window x0,x1,y0,y1, ids of window and
// pane, place inside the pane -1..1, sun on the glass, share of the mirrored view that leaves the reveal
struct Pane {
  q: vec2f,
  rect: vec4f,
  room: Room,
  kind: u32,
  wid: u32,
  pid: u32,
  pane: H2,
  w: H,
  best: H,
  lit: H,
  sky: H
}
#if CUT_COPY
var<private> B: Building;
var<private> X: FacadeX;
#define BB B
#define XX X
#else
#define BB buildings[W.b]   // both records of the building are read where they are needed: carrying them along costs more than the loads
#define XX facadeX[W.b]
#endif
var<private> W: Wall;
var<private> sum: Sum;
var<private> rem: f32;
var<private> S: Solid;
var<private> G: Pane;

fn matte(alb: vec3f, rough: f32) -> Mat {
  return Mat(alb, rough, vec3f(0., 0., 1.), 0., vec3f(0.), 1., .04, 1.);
}
fn add(k: f32, m: Mat) {
  let a = m.alb * k;
  sum.alb += H3(a);
  sum.lit += H3(a * m.sun);
  sum.rough += H(m.rough * k);
  sum.n += H3(m.n * k);
  sum.metal += H(m.metal * k);
  sum.emi += H3(m.emi * k);
  sum.ao += H(m.ao * k);
  sum.f0 += H(m.f0 * k);
}
fn lay(c: f32, m: Mat) {
  let k = rem * sat(c);
  rem -= k;
  add(k, m);
}
fn open() -> bool { return rem > .004; }
fn has(flag: u32) -> bool { return (XX.ids.x & flag) != 0u; }
fn rnd(id: u32, k: u32) -> f32 { return hash1b(id, k); }
// slopes of the view and sun ray: never 0, so everybody may divide by them
fn away0(a: vec2f) -> vec2f {
  return select(a, select(vec2f(-1e-3), vec2f(1e-3), a >= vec2f(0.)), abs(a) < vec2f(1e-3));
}
const FACE = vec3f(0., 0., 1.);
const SNOW = Look(SKIN_PLAIN, vec3f(.8, .82, .85), .7, 0.);
// p = where to take the texture (metres along the wall, above the base), drip = metres below the nearest ledge that
// throws water on the wall (9 = none)
fn paint(c: f32, l: Look, p: vec2f, n0: vec3f, ao: f32, sun0: f32, drip: f32) {
  let k = rem * sat(c);
  if (k <= 0.) { return; }
  rem -= k;
  var n = n0;
  var sun = sun0;
  // Side faces of the relief: the bounce light would look into the building with their true normal, so it gets one
  // turned outwards, and the sun share makes up for the difference.
  if (n.z < .5) {
    let L = vec3f(W.sun * max(W.sunN, .03), W.sunN);
    n = normalize(n0 + vec3f(0., 0., 1.2));
    sun = sun0 * clamp(dot(n0, L) / max(dot(n, L), .05), 0., 3.);
  }
  let c_ = H3(l.col * k);
  let s_ = H3(l.col * (sun * k));
  let n_ = H3(n * k);
  let a_ = H(ao * k);
  let h = H(k);
  if (l.skin == SKIN_PLAIN) {
    sum.alb += c_;
    sum.lit += s_;
    sum.rough += H(l.rough) * h;
    sum.metal += H(l.metal) * h;
    sum.n += n_;
    sum.ao += a_;
    sum.f0 += H(.04) * h;
    return;
  }
  S.w += h;
  S.col += c_;
  S.lit += s_;
  S.n += n_;
  S.ao += a_;
  if (h > S.best) {
    S.best = h;
    S.skin = l.skin;
    S.p = p;
    S.drip = H(min(drip, 99.));
  }
}
fn glaze(c: f32, q: vec2f, rect: vec4f, room: Room, kind: u32, wid: u32, pid: u32, pane: vec2f, lit: f32, sky: f32) {
  let k = rem * sat(c);
  if (k <= 0.) { return; }
  rem -= k;
  let h = H(k);
  let w = G.w + h;
  if (h > G.best) {
    G = Pane(q, rect, room, kind, wid, pid, H2(pane), w, h, H(lit), H(sky));
  } else {
    G.w = w;
  }
}
// the wall itself: another material on the base storeys, cheaper brick on the sides
fn wallLook() -> Look {
  if (W.side && any(XX.side.rgb != BB.wallTint.rgb)) {
    return Look(u32(XX.side.w), XX.side.rgb, .85, 0.);
  }
  let condo = BB.ids.x == FAM_CONDO;
  let low = XX.ids.z != XX.ids.y && W.v < select(BB.dims.w, max(XX.grid.w, BB.dims.w), condo);
  return Look(select(XX.ids.y, XX.ids.z, low), select(BB.wallTint.rgb, XX.accent.rgb, low && !condo), .8, 0.);
}
fn dressLook() -> Look { return Look(u32(XX.dress.w), XX.dress.rgb, .75, 0.); }  // sills, lintels, belts
// painted wood and metal: cornices, brackets, bargeboards
fn trimLook() -> Look { return Look(SKIN_TRIM, BB.trimTint.rgb, .6, 0.); }
fn either(a: Look, b: Look, second: bool) -> Look {
  if (second) { return b; }
  return a;
}
fn frameLook() -> Look { return Look(SKIN_PLAIN, XX.frame.rgb, .45, 0.); }

// share of a pixel of width f, centred on x, that the interval a..b covers
fn cov(x: f32, a: f32, b: f32, f: f32) -> f32 {
  return sat((min(x + .5 * f, b) - max(x - .5 * f, a)) / f);
}
fn cov2(p: vec2f, a: vec2f, b: vec2f, f: vec2f) -> f32 {
  return cov(p.x, a.x, b.x, f.x) * cov(p.y, a.y, b.y, f.y);
}
// the same for an interval that repeats: exact while the pattern is resolved, the plain average (b - a) / period
// before it could beat against the pixel grid
fn covRep(x: f32, period: f32, a: f32, b: f32, f: f32) -> f32 {
  let e = clamp(b - a, 0., period);
  let mean = e / period;
  let blur = smoothstep(.4, .85, f / period);
  if (blur >= 1.) { return mean; }
  let q = vec2f(x - .5 * f, x + .5 * f) - a;
  let c = floor(q / period);
  let s = c * e + clamp(q - c * period, vec2f(0.), vec2f(e));
  return mix(sat((s.y - s.x) / f), mean, blur);
}
// q in metres, scale = tiles per metre (x, y separately so that streaks can be stretched)
fn noise(q: vec2f, scale: vec2f) -> vec4f {
  return textureSampleLevel(facadeNoise, sampRepeat, q * scale,
    log2(max(max(W.f.x * scale.x, W.f.y * scale.y) * 256., .5)));
}

// share of sun left at wall point (x,y), depth d, behind a box x0..x1, y0..y1 that stands from depth -p to d
fn boxShade(x: f32, y: f32, x0: f32, x1: f32, y0: f32, y1: f32, p: f32, d: f32) -> f32 {
  let s = W.sun;
  let q = vec2f(x, y);
  let hi = s > vec2f(0.);
  let t0 = (select(vec2f(x1, y1), vec2f(x0, y0), hi) - q) / s;
  let t1 = (select(vec2f(x0, y0), vec2f(x1, y1), hi) - q) / s;
  let a = max(max(t0.x, t0.y), 0.);
  let b = min(min(t1.x, t1.y), p + d);
  let len = max(abs(s.x), abs(s.y));
  return 1. - sat((b - a) * len / (W.fp + W.soft * (p + d)) + .5) * f32(b > a - .02);
}
// A box standing p metres proud of the wall: front face, then the side, top or underside the eye sees, and its shadow
// on the wall (W.shade).
fn trim(x: f32, y: f32, x0: f32, x1: f32, y0: f32, y1: f32, p: f32, l: Look) {
  let reach = p * max(abs(W.a), abs(W.sun)) + W.f;
  if (rem < .004 || x < x0 - reach.x || x > x1 + reach.x || y < y0 - reach.y || y > y1 + reach.y) {
    return;
  }
  let q = vec2f(x, y);
  let c0 = vec2f(x0, y0);
  let c1 = vec2f(x1, y1);
  let fr = q - W.a * p;
  let at = vec2f(W.u, W.v) - W.a * p;
  let sun = W.shade;
  paint(cov2(fr, c0, c1, W.f), l, at, FACE, 1., sun, 9.);
  let below = fr.y < y0;
  let above = fr.y > y1;
  var n = vec3f(select(1., -1., fr.x < x0), 0., 0.);
  var ao = .72;
  if (below || above) {
    n = vec3f(0., select(1., -1., below), 0.);
    ao = select(.72, .54, below);
  }
  paint(cov2(q, c0, c1, W.f), either(l, SNOW, above && frame.weather.z > .25), at, n, ao, sun, 9.);
  if (W.sunN > 0.) { W.shade *= boxShade(x, y, x0, x1, y0, y1, p, 0.); }
}
// Something w wide at both ends of the wall (piers, quoins): x and its limits for trim(). The far end counts from the
// far corner, so that shadows and flanks fall the right way.
fn ends(w: f32) -> vec3f {
  if (W.u > .5 * W.len) { return vec3f(W.u - W.len, -w, 9.); }
  return vec3f(W.u, -9., w);
}
// A ledge along the whole wall.
fn ledge(y: f32, y0: f32, y1: f32, p: f32, l: Look) { trim(0., y, -1e3, 1e3, y0, y1, p, l); }

// ---- finish ---------------------------------------------------------------------------------------------------
// is the mesh itself in the sun here? one tap: only used to weigh relief shadows
fn wallSun(p: vec3f, n: vec3f, vz: f32) -> f32 {
  let c = cascadeFor(vz);
  if (c > i32(frame.hfInfo.w) - 1) { return sunHeightVisibility(p + n * .4); }
  let tx = frame.cascadeTexel[c];
  let q = p + n * tx * (1.2 + 2.2 * (1. - sat(dot(n, frame.sunDir.xyz)))) + frame.sunDir.xyz * tx * .5;
  let s = frame.cascades[c] * vec4f(q, 1.);
  let uv = vec2f(s.x * .5 + .5, .5 - s.y * .5);
  if (any(uv < vec2f(.002)) || any(uv > vec2f(.998))) { return 1.; }
  return textureSampleCompareLevel(shadowMap, sampShadow, uv, c, s.z);
}
// Ambient light on the wall, one probe texture instead of six: its level from the green grid, its colour from the sky.
// Good enough to weigh a shadow with.
fn ambient(p: vec3f, n: vec3f) -> vec3f {
  let sky = frame.skyAvg.rgb;
  let c = probeCascade(p);
  if (c < 0) { return sky * (.5 + .5 * n.y); }
  let w = vec4f(max(n.x, 0.), max(-n.x, 0.), max(n.z, 0.), max(-n.z, 0.)) + 1e-4;
  return sky * (dot(textureSampleLevel(probeG, sampClamp, probeUVW(p + n * .4, c), 0.), w) /
    ((w.x + w.y + w.z + w.w) * max(sky.g, 1e-4)));
}
// The G-buffer has no channel for sun lost inside the relief, so it goes into the albedo: with I ambient and D sun on
// the mesh plane,
// albedo * (I + share * D) / (I + D) gives exactly the right sum once the lighting pass multiplies by I + D.
fn finish(T: vec3f, N: vec3f, vz: f32) -> Surface {
  let k = 1. / max(1. - rem, 1e-3);
  var s = defaultSurface();
  let n = normalize(vec3f(sum.n) + vec3f(0., 0., 1e-4));
  s.normal = normalize(T * n.x + vec3f(0., 1., 0.) * n.y + N * n.z);
  s.rough = clamp(f32(sum.rough) * k, .025, 1.);
  s.metal = sat(f32(sum.metal) * k);
  s.ao = sat(f32(sum.ao) * k);
  s.emissive = vec3f(sum.emi) * k;
  let f0 = f32(sum.f0) * k;
  if (f0 > .043) {
    s.model = M_GLASS;
    s.aux = sat((f0 - .04) / .26);
  }
  s.albedo = vec3f(sum.alb) * k;
  let sunny = vec3f(sum.lit) * k;
  let nl = dot(s.normal, frame.sunDir.xyz);
#if CUT_FINISH
  if (nl > 9.) {
#else
    if (nl > 0. && any(abs(sunny - s.albedo) > s.albedo * .015)) {
#endif
      let vis = wallSun(W.p, N, vz) * cloudSun(W.p);
      let D = frame.sunColor.rgb * (INV_PI * nl * vis);
      let I = ambient(W.p, s.normal) * s.ao + vec3f(1e-4);
      s.albedo = (s.albedo * I + sunny * D) / (I + D);
    }
    s.albedo = min(s.albedo, vec3f(.85));
    return s;
  }
