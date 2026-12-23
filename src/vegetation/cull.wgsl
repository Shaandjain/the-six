#include </src/vegetation/plant.wgsl>
// One thread per plant: choose the level of detail, then append its visible leaf and wood clusters (or its impostor)
// to the draw lists of every view.
// info.x = furthest distance, y = kind: 0 main, 1 cascade with leaf cards, 2 cascade with pictures of the crowns, 4
// surroundings of the car (pictures), 5 off
struct CullView { planes: array<vec4f, 6>, info: vec4f }
// regions[view * SLOTS + slot] = first entry, capacity; lod.x = impostor distance scale, y = distance up to which
// crowns keep all their cards, z = 1 when no leaf card casts a shadow
struct CullParams { views: array<CullView, 6>, regions: array<vec4u, 6 * SLOTS>, lod: vec4f }
@group(1) @binding(0) var<storage, read> insts: array<VegInst>;
@group(1) @binding(1) var<storage, read> types: array<VegType>;
@group(1) @binding(2) var<storage, read> cclu: array<VegCluster>;
@group(1) @binding(3) var<storage, read> wclu: array<VegCluster>;
@group(1) @binding(4) var<storage, read_write> visible: array<VegDraw>;
@group(1) @binding(5) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(6) var<uniform> P: CullParams;
// first plant; number of plants, +256 where they stand close like a wood
@group(1) @binding(7) var<storage, read> jobs: array<vec2u>;
@group(1) @binding(8) var<storage, read> species: array<VegSpecies>;
// Slots: 0-7 leaves, 8-11 wood with 18, 8, 4 and 3 sides, 12 pictures. Leaves are drawn from near to far (shadows:
// from the sunny side down), so that most hidden ones fail the depth test: that is half of their cost.
const WOOD = 8u;
const PICTURE = 12u;
const NEAR = array<f32, 7>(4., 7., 11., 16., 24., 36., 52.);
const SHADOW_SET = 1u;  // the near cascade draws half of the cards
// up to here cascades without leaf cards get real trunks and limbs besides the picture of the crown
const TRUNKS = 70.;
// beyond this a wood is drawn with fewer and wider trees, down to a quarter of them: the canopy stays closed, a valley
// of 100 000 trees stays cheap
const FOREST = 220.;
fn emit(view: u32, slot: u32, e: VegDraw) {
  let k = view * SLOTS + slot;
  let r = P.regions[k];
  let c = atomicAdd(&args[k * 5u + 1u], 1u);
  if (c >= r.y) {
    atomicMin(&args[k * 5u + 1u], r.y);
    return;
  }
  visible[r.x + c] = e;
}
/** Is this ball seen by view v? For a cascade: can its shadow fall on anything in the picture? A cascade covers
 *  several times more ground than the camera sees of it. The shadow is the ball pushed away from the sun until it is
 *  below the ground. */
fn inside(v: u32, c: vec3f, r: f32, foot: f32) -> bool {
  for (var k = 0u; k < 6u; k++) {
    let q = P.views[v].planes[k];
    if (dot(q.xyz, c) + q.w < -r) { return false; }
  }
  if (v == 0u || v > 4u) { return true; }
  let L = frame.sunDir.xyz;
  let e = c - L * min((c.y + r - foot) / max(L.y, .04), 300.);
  let z = vec2f(dot(frame.camFwd.xyz, c - frame.camPos.xyz), dot(frame.camFwd.xyz, e - frame.camPos.xyz));
  let S = frame.cascadeSplit;
  let near = vec4f(-1e9, S.xyz * .9);
  if (max(z.x, z.y) + r < near[v - 1u] || min(z.x, z.y) - r > S[v - 1u]) { return false; }
  for (var k = 0u; k < 4u; k++) {
    let q = P.views[0].planes[k];
    if (max(dot(q.xyz, c), dot(q.xyz, e)) + q.w < -r) { return false; }
  }
  return true;
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = jobs[wg.x];
  if (li >= (j.y & 255u)) { return; }
  let ii = j.x + li;
  let I = insts[ii];
  if (I.sh <= 0.) { return; }
  let forest = (j.y & 256u) != 0u;
  let T = types[I.typ & 0xffffu];
  let sc = vec2f(sin(I.yaw), cos(I.yaw));
  let S3 = vec3f(I.sr, I.sh, I.sr);
  let grow = max(I.sr, I.sh);
  let sp = T.info.x;
  let foot = min(I.pos.y, frame.camPos.y) - 10.;
  let L = frame.sunDir.xyz;
  // trees in a wood hide each other: they thin out and hand over to pictures earlier than a tree that stands by itself
  let c = I.pos + yawRot(T.sphere.xyz * S3, sc);
  let R = T.sphere.w * grow * 1.06 + .3;
  let d = vegDist(I, T);
  let di = impostorAt(I, T) * P.lod.x * select(1., .85, forest);
  let ss = season(species[sp].days, species[sp].days2, species[sp].misc.w, species[sp].fallB.w, I.seed);
  let Z = pack4x8unorm(ss);
  let on = min(ss.x, ss.z) + ss.w;
  let bare = on < .014;
  // a bare crown does with fewer cards, the grown branches show its shape
  let f = lodKeep(d, P.lod.y * select(1., .6, forest)) * mix(.7, 1., smoothstep(0., .3, on));
  let set0 = lodSet(f);
  let W = pack2x16float(vec2f(f, gustField(I.pos.xz, frame.time.x)));
  // flat: only the picture of this crown casts a shadow, not its leaf cards
  let fade = u32(sat((d / di - 1.) / (2. * IMP_BAND) + .5) * 255. + .5);
  let flat = forest || P.lod.z > .5;
  let share = select(1., clamp(pow(FOREST * pixelScale() / max(d, 1.), 1.2), .25, 1.), forest);
  let there = sat((share * 1.08 - hash1(I.seed ^ 113u)) / .08);
  let wide = pack2x16float(vec2f(inverseSqrt(share), f32(forest)));
  for (var v = 0u; v < 6u; v++) {
    let V = P.views[v];
    let kind = u32(V.info.y);
    if (kind == 5u || d > V.info.x || !inside(v, c, R, foot)) { continue; }
    let camera = kind == 0u;
    let cards = camera || (kind == 1u && !flat && d <= di);
    if (camera) {
      let shown = u32(f32(fade) * there);
      if (shown > 0u) { emit(v, PICTURE, VegDraw(ii, shown << 24u, Z, wide)); }
      if (fade == 255u) { continue; }
    }
    else if (!cards) {
      let trunk = kind < 4u && v <= 2u && d < TRUNKS;
      emit(v, PICTURE, VegDraw(ii, (255u << 24u) | u32(trunk), Z, pack2x16float(vec2f(1., 0.))));
      if (!trunk) { continue; }
    }
    let near = d < 45. && T.sphere.w * grow > 1.5;
    let Fd = select(0u, fade << 24u, camera);
    if (cards) {
      let cs = T.cards[select(max(set0, SHADOW_SET), set0, camera)];
      for (var k = 0u; k < cs.y; k++) {
        let q = cclu[cs.x + k];
        let m = I.pos + yawRot(q.sphere.xyz * S3, sc);
        if (near && !inside(v, m, q.sphere.w * grow * 1.35 + .35, foot)) { continue; }
        var slot = 0u;
        if (camera) {
          let a = distance(m, frame.camPos.xyz);
          while (slot < 7u && a > NEAR[slot]) { slot++; }
        }
        // the far side of a full crown stands in the shade of the near side
        else {
          let a = (m - c) / R;
          let t = dot(a, L);
          if (on > .9 && t < -.3 && length(a - L * t) < .7) { continue; }
          slot = u32(clamp((.6 - t) * 2.5, 0., 3.));
        }
        emit(v, slot, VegDraw(ii, (cs.x + k) | (u32(flat) << 20u) | Fd, Z, W));
      }
    }
    // wood: 18, 8, 4 or 3 sides by thickness and distance; the thinnest set only from close by, set 1 in the first
    // cascade, set 2 in the second
    let wl = select(min(v, 2u), select(select(2u, 1u, d < select(62., 100., bare)), 0u, d < select(24., 45., bare)),
      camera);
    let ws = T.wood[wl];
    for (var k = 0u; k < ws.y; k++) {
      let q = wclu[ws.x + k];
      if (near && !inside(v, I.pos + yawRot(q.sphere.xyz * S3, sc), q.sphere.w * grow + .3, foot)) {
        continue;
      }
      let s = min(3u, q.bin + wl);
      emit(v, WOOD + s, VegDraw(ii, (ws.x + k) | (s << 20u) | (u32(flat) << 22u) | Fd, Z, W));
    }
  }
}
