#include <common/math>
#use frame, sampClamp
// Picks the patches of grass and fallen leaves to draw. One thread per 4 m cell around the camera walks down a
// quadtree: the closer, the smaller and denser the patch.
struct CullView { planes: array<vec4f, 6>, info: vec4f }
@group(1) @binding(0) var<uniform> mainView: CullView;
@group(1) @binding(1) var<uniform> gInfo: VegGround;
@group(1) @binding(2) var gMap: texture_2d_array<f32>;
@group(1) @binding(3) var gLitter: texture_2d<f32>;
// cell x << 2 | ring, cell z; cells are as large as the patch
@group(1) @binding(4) var<storage, read_write> patches: array<vec2i>;
@group(1) @binding(5) var<storage, read_write> args: array<atomic<u32>>;
#include </src/vegetation/ground.wgsl>
const GRID = 29;
const ROOT = 4.;
const CAP = CAPACITY;
var<private> lo: vec2f;
var<private> y0: f32;
var<private> y1: f32;
fn emit(list: u32, cell: vec2i, ring: u32) {
  let c = atomicAdd(&args[list * 5u + 1u], 1u);
  if (c >= CAP[list]) {
    atomicMin(&args[list * 5u + 1u], CAP[list]);
    return;
  }
  var at = c;
  for (var k = 0u; k < list; k++) { at += CAP[k]; }
  patches[at] = vec2i((cell.x << 2u) | i32(ring), cell.y);
}
/** distance from the camera, or -1 when the box of this cell is off screen */
fn look(a: vec2f, s: f32) -> f32 {
  let c = vec3f(a.x + s * .5, (y0 + y1) * .5 + .2, a.y + s * .5);
  let h = vec3f(s * .5 + .3, (y1 - y0) * .5 + .4, s * .5 + .3);
  for (var k = 0u; k < 4u; k++) {
    let q = mainView.planes[k];
    if (dot(q.xyz, c) + q.w < -dot(abs(q.xyz), h)) { return -1.; }
  }
  return length(max(abs(frame.camPos.xyz - c) - h, vec3f(0.)));
}
/** any of the 8 x 8 probes inside the square of w probes at (x, y)? */
fn any8(m: vec2u, x: u32, y: u32, w: u32) -> bool {
  for (var j = y; j < y + w; j++) {
    if (extractBits(m[j >> 2u], (j & 3u) * 8u + x, w) != 0u) { return true; }
  }
  return false;
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let id = i32(wg.x * 64u + li);
  if (id >= GRID * GRID) { return; }
  let c = vec2i(floor(frame.camPos.xz / ROOT)) - GRID / 2 + vec2i(id % GRID, id / GRID);
  lo = vec2f(c) * ROOT;
  y0 = 1e9;
  y1 = -1e9;
  var grass = vec2u(0u);
  var leaf = vec2u(0u);
  let far = length(max(abs(frame.camPos.xz - lo - 2.) - 2., vec2f(0.)));
  if (far > 56.) { return; }
  let g0 = groundAt(lo + 2.);
  y0 = g0.x - 2.;
  y1 = g0.x + 2.;
  if (g0.x > -9e3 && look(lo, ROOT) < 0.) { return; }
  y0 = 1e9;
  y1 = -1e9;
  for (var i = 0u; i < 64u; i++) {
    let p = lo + (vec2f(f32(i & 7u), f32(i >> 3u)) + .5) * .5;
    let bit = 1u << ((i & 31u));
    var k = 0.;
    for (var t = 0u; t < 4u; t++) {
      let g = groundAt(p + (vec2f(f32(t & 1u), f32(t >> 1u)) - .5) * .25);
      if (g.x > -9e3) {
        y0 = min(y0, g.x);
        y1 = max(y1, g.x);
        k = max(k, g.y);
      }
    }
    if (k > .1) { grass[i >> 5u] |= bit; }
    let o = gInfo.level[0];
    if (textureSampleLevel(gLitter, sampClamp, (p - o.xy) * o.z, 0.).a > .02) {
      leaf[i >> 5u] |= bit;
    }
  }
  if (y0 > y1) { return; }
  let d = look(lo, ROOT);
  if (d < 0.) { return; }
  let G = gInfo.info.x;
  let Lf = gInfo.info.y;
  // grass: 4 m, 2 m, 1 m and 0.5 m patches of 512 blades
  if (any(grass != vec2u(0u)) && d < 46. && G > 0.) {
    if (d >= 24. * G) {
      emit(3u, c, 3u);
    } else {
      for (var a = 0u; a < 4u; a++) {
        let qa = vec2u(a & 1u, a >> 1u);
        if (!any8(grass, qa.x * 4u, qa.y * 4u, 4u)) { continue; }
        let pa = lo + vec2f(qa) * 2.;
        let da = look(pa, 2.);
        if (da < 0.) { continue; }
        let ca = c * 2 + vec2i(qa);
        if (da >= 12. * G) {
          emit(2u, ca, 2u);
          continue;
        }
        for (var b = 0u; b < 4u; b++) {
          let qb = vec2u(b & 1u, b >> 1u);
          let ob = qa * 4u + qb * 2u;
          if (!any8(grass, ob.x, ob.y, 2u)) { continue; }
          let pb = pa + vec2f(qb);
          let db = look(pb, 1.);
          if (db < 0.) { continue; }
          let cb = ca * 2 + vec2i(qb);
          if (db >= 6. * G) {
            emit(1u, cb, 1u);
            continue;
          }
          for (var e = 0u; e < 4u; e++) {
            let qe = vec2u(e & 1u, e >> 1u);
            let oe = ob + qe;
            if (any8(grass, oe.x, oe.y, 1u) && look(pb + vec2f(qe) * .5, .5) >= 0.) {
              emit(0u, cb * 2 + vec2i(qe), 0u);
            }
          }
        }
      }
    }
  }
  // fallen leaves: 4 m, 2 m and 1 m patches of 128
  if (any(leaf != vec2u(0u)) && d < 54. && Lf > 0.) {
    if (d >= 24.) {
      emit(6u, c, 2u);
    } else {
      for (var a = 0u; a < 4u; a++) {
        let qa = vec2u(a & 1u, a >> 1u);
        if (!any8(leaf, qa.x * 4u, qa.y * 4u, 4u)) { continue; }
        let pa = lo + vec2f(qa) * 2.;
        let da = look(pa, 2.);
        if (da < 0.) { continue; }
        let ca = c * 2 + vec2i(qa);
        if (da >= 9.) {
          emit(5u, ca, 1u);
          continue;
        }
        for (var b = 0u; b < 4u; b++) {
          let qb = vec2u(b & 1u, b >> 1u);
          let ob = qa * 4u + qb * 2u;
          if (any8(leaf, ob.x, ob.y, 2u) && look(pa + vec2f(qb), 1.) >= 0.) {
            emit(4u, ca * 2 + vec2i(qb), 0u);
          }
        }
      }
    }
  }
}
