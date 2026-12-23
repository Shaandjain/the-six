#include <common/heightfield>
#use hfHeight, hfDeck
// Ray tracing against the height clipmap: a quadtree walk over the max-height pyramid, moving to coarser levels with
// distance.
//   let h = hfTrace(hfStart(p, n), direction, maxDistance, 128., 0);   // then hfShade() in /src/gi/hit.wgsl for the
//   light it sends back
// Decks (Gardiner, bridges) are slabs with open air below.
const HF_MISS = 0u;
const HF_TOP = 1u;
const HF_WALL = 2u;
const HF_DECK = 3u;
// cell, lvl: texel that was hit; top: height of that column
struct HfHit { t: f32, kind: u32, lvl: i32, cell: vec2i, n: vec3f, top: f32 }
#if !defined(HF_STEPS)
#define HF_STEPS 64
#endif
#if HF_COUNT
var<private> hfCount: f32 = 0.;
#endif
fn hfTexel(p: vec3f) -> f32 {
  let l = hfLevelFor(p.xz);
  return select(1., frame.hfLevel[max(l, 0)].z, l >= 0);
}
// Walls are only known to half a texel, floors to a few centimetres: step off a wall by most of a texel, off a floor
// by a little.
fn hfStart(p: vec3f, n: vec3f) -> vec3f {
  let s = hfTexel(p);
  return p + n * vec3f(.7 * s, .06 + .03 * s, .7 * s);
}
fn hfColumn(l: i32, xz: vec2f) -> f32 {
  return textureLoad(hfHeight, vec2i(hfUV(l, xz) * frame.hfInfo.x), l, 0).r;
}
// A shop front, window reveal or arcade wall set back below the storeys above lies inside their column, where every
// ray would end at once. Its light comes
// from the nearest open air, straight ahead or to either side: xyz start point out there, w share of the light that
// reaches a wall this deep inside.
fn hfOpen(o: vec3f, n: vec3f) -> vec4f {
  let l = hfLevelFor(o.xz);
  if (l < 0 || l > 1 || abs(n.y) > .5 || hfColumn(l, o.xz) < o.y + .5) { return vec4f(o, 1.); }
  for (var r = .5; r < 9.; r = r * 1.5 + .5) {
    for (var k = 0; k < 3; k++) {
      let q = o.xz + r * select(vec2f(-n.z, n.x) * f32(2 * k - 3), n.xz, k == 0);
      if (hfColumn(l, q) < o.y + .5) {
        return vec4f(q.x, o.y, q.y, 2. * inverseSqrt(sq(max(r - 1.25, 0.)) + 4.));
      }
    }
  }
  return vec4f(o, 1.);
}

// lod: number of texels a ray may travel in one level before it switches to the next coarser one. first: finest level
// to use.
fn hfTrace(o: vec3f, dir: vec3f, tmax: f32, lod: f32, first: i32) -> HfHit {
  var h = HfHit(tmax, HF_MISS, 0, vec2i(0), vec3f(0., 1., 0.), 0.);
  var l = hfLevelFor(o.xz);
  if (l < 0) { return h; }
  l = max(l, first);
  let N = frame.hfInfo.x;
  let L = i32(frame.hfInfo.y);
  let topMip = i32(firstLeadingBit(u32(N))) - 1;
  let decks = hfHasDecks();
  let d = select(dir.xz, vec2f(1e-6), abs(dir.xz) < vec2f(1e-6));
  let fw = step(vec2f(0.), d);
  let nudge = fw * .002 - .001;
  // above the highest roof only sky is left
  let tend = min(tmax, select(1e9, (frame.hfInfo.z - o.y) / max(dir.y, 1e-6), dir.y > 0.));
  // the ray in texels of the current level
  var a: vec2f;
  var b: vec2f;
  var ib: vec2f;
  var stop: f32;
  var free: f32;
  var q: vec2f;
  var t = 0.;
  var y = o.y;
  var m = 0;
  var size = 1.;
  var isize = 1.;
  var alongX = abs(d.x) > abs(d.y);
  var enter = true;
  for (var i = 0; i < HF_STEPS; i++) {
#if HF_COUNT
    hfCount += 1.;
#endif
    if (enter) {  // (re)start in level l. A ray may leave the column it starts in, however solid that column is.
      enter = false;
      let lv = frame.hfLevel[l];
      let s = 1. / lv.z;
      a = (o.xz - lv.xy) * s;
      b = d * s;
      ib = 1. / b;
      let e = (fw * N - a) * ib;
      stop = min(min(e.x, e.y) - 1e-3 * lv.z, tend);
      if (l + 1 < L) { stop = min(stop, t + lod * lv.z); }
      free = t + 1.5 * lv.z;
      q = a + b * t;
      m = min(l, 1);
      size = f32(1 << u32(m));
      isize = 1. / size;
    }
    let cell = floor(q * isize);
    let te = ((cell + fw) * size - a) * ib;
    let t1 = min(te.x, te.y);
    let y1 = o.y + dir.y * t1;
    let lo = min(y, y1);
    let H = textureLoad(hfHeight, vec2i(cell), l, m).r;
    var hit = lo < H;
    var slab = vec2f(1e4, -1e4);
    if (decks) {
      slab = vec2f(textureLoad(hfDeck, vec2i(cell), 2 * l, m).r, textureLoad(hfDeck, vec2i(cell), 2 * l + 1, m).r);
      hit = hit || (max(y, y1) > slab.x && lo < slab.y);
    }
    if (hit) {
      if (m > 0) {
        m--;
        size *= .5;
        isize *= 2.;
        continue;
      }
      if (t >= free) {
        h.lvl = l;
        h.cell = vec2i(cell);
        h.top = H;
        let side = select(vec3f(0., 0., 1. - 2. * fw.y), vec3f(1. - 2. * fw.x, 0., 0.), alongX);
        if (lo < H) {
          if (y < H) {
            h.t = t;
            h.kind = HF_WALL;
            h.n = side;
          } else {
            h.t = (H - o.y) / dir.y;
            h.kind = HF_TOP;
          }
        }
        else {
          h.kind = HF_DECK;
          h.top = slab.y;
          if (y <= slab.x) {
            h.t = (slab.x - o.y) / dir.y;
            h.n = vec3f(0., -1., 0.);
          } else if (y >= slab.y) {
            h.t = (slab.y - o.y) / dir.y;
          } else {
            h.t = t;
            h.n = side;
          }
        }
        if (h.t >= tmax) {
          h.t = tmax;
          h.kind = HF_MISS;
          h.top = 0.;
        }
        return h;
      }
    }
    if (t1 >= stop) {
      if (stop >= tend) { return h; }
      l++;
      if (l >= L) { return h; }
      t = max(t, stop);
      y = o.y + dir.y * t;
      enter = true;
      continue;
    }
    // Step into the neighbour. Climb only when that enters a new parent: the old parent is already known to be
    // occupied.
    alongX = te.x < te.y;
    let odd = cell - 2. * floor(cell * .5);
    if (select(odd.y == fw.y, odd.x == fw.x, alongX) && m < topMip) {
      m++;
      size *= 2.;
      isize *= .5;
    }
    t = t1;
    y = y1;
    q = a + b * t1 + nudge;
  }
  // out of steps, mostly from grazing along a wall: counts as a miss, but top > 0 tells how far the ray got
  h.top = t;
  return h;
}
