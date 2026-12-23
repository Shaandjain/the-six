#include <common/hash>
#include <common/math>
// World probes: a toroidal store of six-axis irradiance probes in three nested grids. A list of probes is refreshed
// each frame.
// PUBLISH: copy the store into probeR/G/B, filling holes. PLACE: move probes out of walls. TRACE: 64 rays each. BLEND:
// into the running average.
// org: cell of the grid corner, first slot | dim: cells x y z, z offset in the textures | s: spacing horizontal,
// vertical, blend weight, first clipmap level
struct Casc { org: vec4i, dim: vec4i, s: vec4f }
// grids: one bit per grid that is published this frame | epoch: goes up when everything the probes know is void
struct U { c: array<Casc, 3>, n: u32, seed: u32, grids: u32, epoch: u32 }
// e: irradiance / PI toward +x -x +y -y +z -z, key: cell and epoch the data belongs to, n: refreshes so far, ok: 0 =
// no open air near this cell
struct Probe { pos: vec3f, key: u32, e: array<vec4f, 6>, n: f32, ok: f32, spare: vec2f }
@group(1) @binding(0) var<uniform> G: U;
fn slotOf(cell: vec3i, c: i32) -> i32 {
  let K = G.c[c];
  let m = ((cell % K.dim.xyz) + K.dim.xyz) % K.dim.xyz;
  return K.org.w + m.x + K.dim.x * (m.z + K.dim.z * m.y);
}
fn keyOf(q: vec3i) -> u32 {
  return ((u32(q.x + 2048) & 0xfffu) | ((u32(q.z + 2048) & 0xfffu) << 12u) | (u32(q.y + 128) << 24u)) ^ (G.epoch *
    0x9e3779b1u);
}
fn cellOf(slot: i32) -> vec4i {
  var c = 0;
  while (c < 2 && slot >= G.c[c + 1].org.w) { c++; }
  let K = G.c[c];
  let i = slot - K.org.w;
  let m = vec3i(i % K.dim.x, i / (K.dim.x * K.dim.z), (i / K.dim.x) % K.dim.z);
  let d = K.dim.xyz;
  return vec4i(K.org.xyz + (((m - K.org.xyz) % d) + d) % d, c);
}
fn nominal(q: vec4i) -> vec3f { return vec3f(q.xyz) * G.c[q.w].s.xyx; }

#use frame
#if PUBLISH
@group(1) @binding(1) var<storage, read> store: array<Probe>;
@group(1) @binding(2) var oR: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var oG: texture_storage_3d<rgba16float, write>;
@group(1) @binding(4) var oB: texture_storage_3d<rgba16float, write>;
const FACE = array<vec3f, 6>(vec3f(1., 0., 0.), vec3f(-1., 0., 0.), vec3f(0., 1., 0.), vec3f(0., -1., 0.),
  vec3f(0., 0., 1.), vec3f(0., 0., -1.));
// Trust in probe t for surfaces that face D: full if it sits where the grid wants it, good if it had to leave a
// building toward D, next to none if it left the other way.
fn trust(t: i32, q: vec4i, D: vec3f) -> f32 {
  if (store[t].key != keyOf(q.xyz) || store[t].ok < 1.) { return 0.; }
  let m = (store[t].pos - nominal(q)).xz;
  if (dot(m, m) < 1e-4) { return 1.; }
  return select(.04, .7, dot(m, D.xz) > 0.);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  var c = 0;
  while (c < 2 && i32(g.z) >= G.c[c + 1].dim.w) { c++; }
  let K = G.c[c];
  let i = vec3i(g) - vec3i(0, 0, K.dim.w);
  if (any(i >= K.dim.xyz) || (G.grids & (1u << u32(c))) == 0u) { return; }
  let q = K.org.xyz + i;
  let s = slotOf(q, c);
  var e = array<vec3f, 6>();
  var m = vec3f(0.);
  for (var k = 0; k < 6; k++) {
    // A wall facing D has its open air on the D side. Where this cell is solid, D's value therefore comes from the
    // cells on that side: no light leaks through from behind.
    let D = FACE[k];
    var w = trust(s, vec4i(q, c), D);
    if (w > 0.) { e[k] = w * store[s].e[k].rgb; }
    if (w < 1.) {
      for (var n = 0; n < 27; n++) {
        let o = vec3i(n % 3, (n / 3) % 3, n / 9) - 1;
        let j = i + o;
        if (n == 13 || any(j < vec3i(0)) || any(j >= K.dim.xyz)) { continue; }
        let t = slotOf(q + o, c);
        let u = vec3f(o);
        let a = (max(dot(u, D), 0.) + .01) / (dot(u, u) * dot(u, u)) * trust(t, vec4i(q + o, c), D);
        if (a > 0.) {
          w += a;
          e[k] += a * store[t].e[k].rgb;
        }
      }
    }
    // no light here yet: ask the coarser grid
    for (var v = c + 1; v < 3 && w == 0.; v++) {
      let j = vec3i(round(nominal(vec4i(q, c)) / G.c[v].s.xyx));
      let t = slotOf(j, v);
      if (store[t].key == keyOf(j) && store[t].ok >= 1.) {
        w = 1.;
        e[k] = store[t].e[k].rgb;
      }
    }
#if FURNACE
    e[k] /= max(w, 1e-3);
#else
    if (w == 0.) {
      w = 1.;
      e[k] = frame.skyAvg.rgb * (.3 + .2 * D.y);
    }
    e[k] /= w;
#endif
    m += e[k] / 6.;
  }
  let up = g + vec3u(0, 0, textureDimensions(oR).z / 2u);
  textureStore(oR, g, vec4f(e[0].r, e[1].r, e[4].r, e[5].r));
  textureStore(oG, g, vec4f(e[0].g, e[1].g, e[4].g, e[5].g));
  textureStore(oB, g, vec4f(e[0].b, e[1].b, e[4].b, e[5].b));
  textureStore(oR, up, vec4f(e[2].r, e[3].r, m.r, 0.));
  textureStore(oG, up, vec4f(e[2].g, e[3].g, m.g, 0.));
  textureStore(oB, up, vec4f(e[2].b, e[3].b, m.b, 0.));
}
#else
@group(1) @binding(1) var<storage, read> list: array<u32>;
@group(1) @binding(2) var<storage, read_write> store: array<Probe>;
#endif

#if PLACE
#include <common/heightfield>
#use hfHeight, hfDeck, hfId
fn column(xz: vec2f, want: f32) -> vec2f {
  let l = hfLevelFor(xz);
  if (l < 0) { return vec2f(-1e3, 0.); }
  let s = frame.hfLevel[l].z;
  let m = i32(clamp(round(log2(want / s)), 0., 4.));
  let q = vec2i(hfUV(l, xz) * frame.hfInfo.x);
  return vec2f(textureLoad(hfHeight, q >> vec2u(u32(m)), l, m).r, f32(textureLoad(hfId, q, l, 0).r));
}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= G.n) { return; }
  let slot = i32(list[g.x]);
  let q = cellOf(slot);
  let K = G.c[q.w];
  var p = nominal(q);
  var ok = 1.;
  let clear = K.s.x * .1;
  let h = column(p.xz, clear);
  if (p.y < h.x + .4) {
    if (h.y == 0. && h.x - p.y < K.s.y) { p.y = h.x + min(1.5, .25 * K.s.y); }  // under the road: lift it out
    else {
      ok = 0.;
      var best = 1e9;
      for (var k = 0; k < 49; k++) {
        let e = (vec2f(f32(k % 7), f32(k / 7)) - 3.) * .16;
        let d = dot(e, e);
        if (d < best && column(p.xz + e * K.s.x, clear).x < p.y - .4) { best = d; }
      }
      if (best < 1e8) {
        ok = 1.;
        for (var k = 0; k < 49; k++) {
          let e = (vec2f(f32(k % 7), f32(k / 7)) - 3.) * .16;
          if (dot(e, e) == best && column(p.xz + e * K.s.x, clear).x < p.y - .4) {
            p = p + vec3f(e.x, 0., e.y) * K.s.x;
            break;
          }
        }
      }
    }
  }
  if (hfHasDecks()) {
    let l = hfLevelFor(p.xz);
    if (l >= 0) {
      let t = vec2i(hfUV(l, p.xz) * frame.hfInfo.x);
      let lo = textureLoad(hfDeck, t, 2 * l, 0).r;
      if (p.y > lo - .3 && p.y < textureLoad(hfDeck, t, 2 * l + 1, 0).r + .3) { p.y = lo - .6; }
    }
  }
  // .5 = placed but no light yet
  if (store[slot].key != keyOf(q.xyz)) {
    store[slot].key = keyOf(q.xyz);
    store[slot].n = 0.;
  }
  store[slot].pos = p;
  store[slot].ok = ok * f32(store[slot].n > 0.) + ok * .5;
}
#endif

#if TRACE
#include </src/gi/hit.wgsl>
@group(1) @binding(3) var<storage, read_write> rays: array<vec2u>;
fn rayDir(k: u32, slot: u32) -> vec3f {
  return eqOctDir((vec2f(f32(k & 7u), f32(k >> 3u)) + hash2f(slot, G.seed + k * 0x9e37u)) / 8.);
}
// one direction per workgroup keeps the 32 rays of a SIMD group together
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= G.n) { return; }
  let slot = list[g.x];
  let i = g.x * 64u + g.y;
  if (store[slot].ok <= 0.) { return; }
  let d = rayDir(g.y, slot);
  let c = select(select(2, 1, i32(slot) < G.c[2].org.w), 0, i32(slot) < G.c[1].org.w);
  let o = store[slot].pos;
  let h = hfTrace(o, d, 3000., 96., i32(G.c[c].s.w));
  let L = min(hfGather(o, d, h), vec3f(6e4));
  rays[i] = vec2u(pack2x16float(L.rg), pack2x16float(vec2f(L.b, h.t)));
}
#endif

#if BLEND
#include </src/gi/dirs.wgsl>
@group(1) @binding(3) var<storage, read_write> rays: array<vec2u>;
fn rayDir(k: u32, slot: u32) -> vec3f {
  return eqOctDir((vec2f(f32(k & 7u), f32(k >> 3u)) + hash2f(slot, G.seed + k * 0x9e37u)) / 8.);
}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= G.n) { return; }
  let slot = list[g.x];
  if (store[slot].ok <= 0.) { return; }
  var e = array<vec4f, 6>();
  for (var k = 0u; k < 64u; k++) {
    let v = rays[g.x * 64u + k];
    let L = vec4f(unpack2x16float(v.x), unpack2x16float(v.y).x, 1.);
    let d = rayDir(k, slot);
    let a = max(d, vec3f(0.));
    let b = max(-d, vec3f(0.));
    e[0] += L * a.x;
    e[1] += L * b.x;
    e[2] += L * a.y;
    e[3] += L * b.y;
    e[4] += L * a.z;
    e[5] += L * b.z;
  }
  let n = store[slot].n;
  let q = cellOf(i32(slot));
  let a = max(1. / (n + 1.), G.c[q.w].s.z);
  for (var k = 0; k < 6; k++) {
    store[slot].e[k] = mix(store[slot].e[k], e[k] / max(e[k].w, 1e-3), a);
  }
  store[slot].n = min(n + 1., 255.);
  store[slot].ok = 1.;
}
#endif
