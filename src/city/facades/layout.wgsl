#include <common/hash>
#include <gen/facades>
#use buildings
// Bay and floor grid of a wall. src/city/facades/layout.ts holds the same maths for the CPU (kit pieces, tests):
// change both together.
// u runs along the wall from its left end seen from outside, v is height above the building base, both in metres.
// bays (0 = blank wall), bay width, plain margin at both ends, whole upper floors under the wall top, height of the
// first upper floor, first whole floor above the wall's foot
struct Grid { n: f32, w: f32, m: f32, nf: f32, g: f32, k0: f32 }
// OPEN_*, half width around the bay centre, bottom and top above the floor line (ground floor: above grade)
struct Open { kind: u32, hw: f32, y0: f32, y1: f32 }

fn seed16(b: Building) -> u32 { return u32(b.misc.w * 65536.); }
fn layRand(b: Building, wall: u32, bay: f32) -> f32 {
  return hash1b(seed16(b) * 4099u + wall, u32(i32(bay)) + 7u);
}

fn wallGrid(b: Building, kind: u32, len: f32, top: f32, bottom: f32) -> Grid {
  let fam = b.ids.x;
  let W = b.bay.x;
  var g: Grid;
  g.g = min(b.dims.w, max(top - .3, .5));
  let m = select(0., min(.42, len * .08),
    fam == FAM_OFFICE || fam == FAM_RETAIL || fam == FAM_WAREHOUSE || fam == FAM_HOUSE || fam == FAM_CIVIC);
  // the entrance of a church or bank is in the middle
  let free = len - 2. * m;
  var n = floor(free / W + .5);
  if (n < 1. && free > .62 * W) { n = 1.; }
  if (fam == FAM_CIVIC && kind == KIND_STREET && n > 1. && (i32(n) & 1) == 0) { n -= 1.; }
  if (kind == KIND_PARTY || kind >= KIND_ROOF || kind == KIND_PLAIN) { n = 0.; }
  g.n = n;
  g.w = free / max(n, 1.);
  g.m = m;
  g.nf = max(0., floor((top - g.g - min(b.misc.y, .35)) / b.dims.z + .06));
  g.k0 = select(max(0., ceil((bottom - g.g) / b.dims.z - .12)), -1., bottom < .6);
  return g;
}
fn bayShare(fam: u32, kind: u32) -> f32 {
  if (kind != KIND_FLANK) { return 1.; }
  return select(select(1., .7, fam == FAM_WAREHOUSE || fam == FAM_UTILITY), .42, fam == FAM_RETAIL || fam == FAM_HOUSE);
}
fn doorBay(b: Building, g: Grid) -> f32 {
  let fam = b.ids.x;
  if (fam == FAM_HOUSE) { return select(0., g.n - 1., (seed16(b) & 1u) == 1u); }
  return floor(g.n * .5);
}

// The rectangle an opening would have in bay i of floor k (k = -1 is the ground floor, 0.. the upper floors). plinth =
// ground floor above the pavement, door = this wall holds the front door
fn openRect(b: Building, g: Grid, kind: u32, i: f32, k: f32, plinth: f32, door: bool) -> Open {
  let fam = b.ids.x;
  let F = b.dims.z;
  var o = Open(OPEN_NONE, 0., 0., 0.);
  if (g.n < 1. || i < 0. || i >= g.n || k >= g.nf || k < g.k0) { return o; }
  o.hw = min(.5 * min(b.bay.y * b.bay.x, g.w - .24 * f32(b.bay.y < .9)), .5 * g.w);
  if (k >= 0.) {
    o.kind = OPEN_WINDOW;
    o.y0 = b.misc.x * F;
    o.y1 = min(o.y0 + b.bay.z * F, F - .12);
    return o;
  }
  let G = g.g;
  let lift = min(plinth, max(0., G - 2.4));
  if (fam <= FAM_CONDO) {
    if (G >= 2.6) {
      o.kind = OPEN_LOBBY;
      o.hw = .5 * g.w;
      o.y0 = lift;
      o.y1 = G - .55;
    }
    return o;
  }
  if (fam == FAM_UTILITY) {
    if (kind != KIND_FLANK && G >= 2.1) {
      o.kind = OPEN_GARAGE;
      o.hw = min(.5 * g.w - .18, 2.6);
      o.y0 = 0.;
      o.y1 = min(G - .35, 3.6);
    }
    return o;
  }
  if (G < 2.2) { return o; }
  if (door && i == doorBay(b, g)) {
    o.kind = OPEN_DOOR;
    o.hw = min(o.hw, .62);
    o.y0 = lift;
    o.y1 = min(lift + 2.6, G - .3);
    return o;
  }
  o.kind = OPEN_WINDOW;
  o.y0 = lift + min(.62, b.misc.x * (G - lift));
  o.y1 = max(o.y0 + .8, min(G - .42, o.y0 + b.bay.z * (G - lift) * 1.04));
  return o;
}
// Balconies: bays [x, y) that share one stack, floors from 1 up; (0, 0) = none. per = bays in a stack (0 = none),
// long_ = one balcony along the whole wall
fn balconyAt(b: Building, g: Grid, kind: u32, wall: u32, i: f32, per: f32, long_: bool) -> vec2f {
  if (per < 1. || g.n < 2. || (kind != KIND_STREET && kind != KIND_FLANK) || i < 0. || i >= g.n) {
    return vec2f(0.);
  }
  if (long_) {
    let e = select(0., 1., g.n >= 6.);
    return select(vec2f(0.), vec2f(e, g.n - e), i >= e && i < g.n - e);
  }
  let P = per + 1. + floor(layRand(b, wall, 900.) * 3.);
  let m = floor((g.n + P - per) / P);
  if (m < 1.) { return vec2f(0.); }
  let first = floor((g.n - (m * P - (P - per))) * .5);
  let j = floor((i - first) / P);
  let a = first + j * P;
  if (j < 0. || j >= m || i >= a + per) { return vec2f(0.); }
  return select(vec2f(a, a + per), vec2f(0.), layRand(b, wall, 901. + j) < .12);
}
