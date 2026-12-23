#include <common/material>
#include <common/weather>
#include <common/heightfield>
#include <common/hours>
#include </src/city/facades/signs.wgsl>
#use buildings
// Pieces that fit every size: vertex = share * instance size + metres (src/city/kit/format.ts). Compiled twice: `kit`
// (solid) and `kit_cut` (ALPHA_TEST: pickets, lattice, gratings, lace, leaves).
// atlas rect | rgb, light of the lit face | rgb, light of the letters | stripe rgb, stripe width m | text height m,
// centre x and y as shares, height of the valance text or of the second line m | layer + layer of the second line <<
// 16, layout (0 line, 1 turned, 2 stacked) + letters << 4 + use of its shop << 16 (0 none) + how soon that closes <<
// 20, building, seed | atlas rect of the second line, w 0 = there is none
struct KitSign {
  strip: vec4f,
  ground: vec4f,
  ink: vec4f,
  second: vec4f,
  text: vec4f,
  ids: vec4u,
  strip2: vec4f
}
@group(3) @binding(0) var<storage, read> kitSigns: array<KitSign>;
struct VIn {
  @location(0) share: vec3f,
  @location(1) nrm: vec2f,
  @location(2) oxy: vec2f,
  @location(3) oza: vec2f,
  @location(4) col: vec4f,
  @location(5) word: u32,
  @builtin(instance_index) ii: u32
}
const SLOT_PAINT = 1u;
const SLOT_TRIM = 2u;
const SLOT_WALL = 3u;
const SLOT_ACCENT = 4u;
const SLOT_SIGN = 5u;
const FX_LAMP = 1u;
const FX_SIGN = 2u;
const FX_CLOTH = 3u;
const FX_VALANCE = 4u;
const FX_GLASS = 5u;
const FX_LATTICE = 6u;
const FX_GRATE = 7u;
const FX_PICKETS = 8u;
const FX_LEAF = 9u;
const FX_FAN = 10u;
const FX_LOUVRE = 11u;
const FX_SCREEN = 12u;
const FX_STRIPES = 13u;
const FX_IRON = 14u;
const FX_FLOWERS = 15u;
const FX_GUARD = 16u;
const FX_BRICK = 17u;
const FX_FABRIC = 18u;
const FX_GRAIN = 19u;
const FX_TIMBER = 20u;
const FX_BULB = 21u;
const FX_SOFFIT = 22u;
const FX_BUSH = 23u;

fn surfaceVertex(v: VIn) -> VS {
  let id = visibleIds[v.ii];
  let n = instances[id];
  let w = v.word;
  let O = instOrigin(n);
  let group = (w >> 22u) & 15u;
  let rep = (w >> 13u) & 7u;
  let k = (w >> 16u) & 63u;
  let N = max((n.tint >> 24u) & 63u, 1u);
  // not wanted here: no area
  if ((group != 0u && ((n.seed >> (17u + group)) & 1u) == 0u) || (rep != 0u && k >= N)) {
    return VS(O, O, vec3f(0., 1., 0.), vec4f(0.), vec2f(0.), vec4f(0.), vec4u(0u));
  }
  let cx = vec3f(n.m0.x, n.m1.x, n.m2.x);
  let cy = vec3f(n.m0.y, n.m1.y, n.m2.y);
  let cz = vec3f(n.m0.z, n.m1.z, n.m2.z);
  let S = vec3f(length(cx), length(cy), length(cz));
  let X = cx / S.x;
  let Y = cy / S.y;
  let Z = cz / S.z;
  let ends = floor(v.share.x / 64. + .5);
  let way = floor(v.share.y / 64. + .5);
  let own = v.share - 64. * vec3f(ends, way, 0.);
  let each = vec3f(f32(rep & 1u), f32((rep >> 1u) & 1u), f32(rep >> 2u));
  let share = mix(own, (own + f32(k)) / f32(N), each);
  var l = share * S + vec3f(v.oxy * 4., v.oza.x);
  // near the end of its range the piece goes the way LEAVE says (distances as in the culling: long lenses bring things
  // near)
  if (ends > 0.) {
    let gone = 1. - sat((ends * 9.8 - distance(O, frame.camPos.xyz) * clamp(frame.camFwd.w / .4663, .2, 1.)) /
      (ends * 1.25));
    l = mix(l, vec3f(0., select(0., S.y, way == 3.), 0.),
      gone * vec3f(f32(way == 2.), f32(way == 0. || way == 3.), f32(way == 1. || way == 3.)));
  }
  if ((w >> 31u) != 0u) {
    let t = frame.time.x;
    let gust = min(frame.wind.z, 14.) / 14.;
    let f = v.oza.y;
    let ph = dot(O.xz, vec2f(.7, 1.3));
    l.z += f * (sin(l.x * 5. - t * (3. + 5. * gust) + ph) * (.006 + .05 * gust) + .05 * gust * sin(t * 1.3 + ph));
  }
  let rel = X * l.x + Y * l.y + Z * l.z;
  let p = O + rel;
  let q = octDecode(v.nrm);
  let nrm = normalize(q.x * cross(Y, Z) + q.y * cross(Z, X) + q.z * cross(X, Y));
  let axis = (w >> 9u) & 3u;
  var uv = select(select(vec2f(l.x, -l.y), vec2f(l.x, l.z), axis == 1u), vec2f(l.z, -l.y), axis == 0u);
  if ((w & 0x800u) != 0u) { uv = uv.yx; }
  return VS(p, p, nrm, vec4f(rel, v.oza.y), uv, vec4f(srgbToLinear(v.col.rgb), v.col.a), vec4u(w, id, k, 0u));
}
struct Piece { inst: Instance, S: vec3f, l: vec3f, w: u32, fx: u32 }
fn pieceOf(i: V2F) -> Piece {
  let n = instances[i.ids.y];
  let cx = vec3f(n.m0.x, n.m1.x, n.m2.x);
  let cy = vec3f(n.m0.y, n.m1.y, n.m2.y);
  let cz = vec3f(n.m0.z, n.m1.z, n.m2.z);
  let S = vec3f(length(cx), length(cy), length(cz));
  let rel = i.tan.xyz;
  return Piece(n, S, vec3f(dot(rel, cx) / S.x, dot(rel, cy) / S.y, dot(rel, cz) / S.z), i.ids.x,
    (i.ids.x >> 26u) & 31u);
}
// share of a pixel of width f covered by bars of width b that repeat every p metres (settles at b / p when they get
// too thin to see)
fn bars(x: f32, p: f32, b: f32, f: f32) -> f32 {
  let q = abs(fract(x / p) - .5) * p;
  return mix(sat((.5 * b - q) / max(f, 1e-5) + .5), b / p, smoothstep(.35, .8, f / p));
}

// balcony guard after the options of the piece: 0 clear glass, 1 frosted glass, 2 pickets, 3 solid panel. aux 3 =
// glass whatever the options say (canopies)
fn guardKind(seed: u32, aux: f32) -> u32 {
  let o = seed >> 18u;
  if ((o & 1u) != 0u || aux > 2.) { return 0u; }
  if ((o & 2u) != 0u) { return 1u; }
  return select(3u, 2u, (o & 4u) != 0u);
}

#if ALPHA_TEST
// How much of the pixel is there. Compared with noise that changes every frame, so that far railings melt into their
// average instead of flickering.
fn surfaceAlpha(i: V2F) -> f32 {
  let P = pieceOf(i);
  let a = i.tan.w;
  let f = max(length(dpdx(i.tan.xyz)), length(dpdy(i.tan.xyz)));
  let fa = max(abs(dpdx(a)), abs(dpdy(a))) * P.S.x;
  let run = P.l.x + P.l.z;
  let fr = max(abs(dpdx(run)), abs(dpdy(run)));
  var c = 1.;
  switch (P.fx) {
    case FX_PICKETS: {
      let n = f32(max((P.inst.tint >> 24u) & 63u, 1u));
      let pitch = P.S.x / n;
      c = bars(a * P.S.x, pitch, f32(i.ids.z) * .002, fa);
    }
    case FX_LATTICE: {
      let q = i.uv;
      let e = vec2f(q.x + q.y, q.x - q.y) * .7071;
      c = 1. - (1. - bars(e.x, .085, .034, f)) * (1. - bars(e.y, .085, .034, f));
    }
    case FX_GRATE: {
      c = 1. - (1. - bars(i.uv.x, .034, .006, f)) * (1. - bars(i.uv.y, .1, .008, f));
    }
    case FX_IRON: {
      let y = i.uv.y / .23;
      let s = select(-1., 1., (i32(floor(y)) & 1) == 0);
      let t = fract(y) * 2. - 1.;
      let x = a * s;
      let d1 = abs(length(vec2f(x - .1, t)) - .62);
      let d2 = abs(length(vec2f(x + .42, t * 1.1)) - .24);
      let edge = 1. - abs(a);
      let d = min(min(d1, d2) * .125, min(edge * .125, .02 + abs(abs(t) - 1.) * .11));
      c = mix(sat((.008 - d) / f + .5), .38, smoothstep(.02, .06, f));
    }
    case FX_SCREEN: { c = .82; }
    case FX_GUARD: {
      let k = guardKind(P.inst.seed, a);
      let V = normalize(frame.camPos.xyz - i.wpos);
      let graze = 1. - abs(dot(V, normalize(i.nrm)));
      if (k == 0u) {
        c = .22 + .7 * pow(graze, 5.);
      } else if (k == 1u) {
        c = .84;
      } else if (k == 2u) {
        c = bars(run, .115, .017, fr);
      }
#if PASS_SHADOW
      if (k == 0u) { c = .12; }
#endif
    }
    default: {}
  }
#if PASS_SHADOW
  return c + .5 - ign(i.clip.xy);
#else
  return c + .5 - ign(i.clip.xy + 5.588238 * f32(frame.frameIdx.x & 63u));
#endif
}
#endif

fn accentOf(b: u32) -> vec3f {  // porch floors, steps and doors: grey, green, oxblood, brown
  let h = hash1b(b, 77u);
  let c = array<vec3f, 6>(vec3f(.17, .175, .18), vec3f(.26, .26, .25), vec3f(.05, .085, .06), vec3f(.16, .05, .04),
    vec3f(.15, .095, .06), vec3f(.30, .28, .24));
  return c[u32(h * 5.999)];
}
// The bricks of the facade shader (skin.wgsl): 72 mm courses, every sixth one of headers, soot on every fourth brick,
// `wall` = the colour of the whole wall. a = share of joint
fn bricks(p: vec2f, wall: vec3f, seed: u32, f: f32) -> vec4f {
  let row = floor(p.y / .072);
  let w = select(.219, .109, (i32(row) % 6) == 0);
  let x = p.x + .5 * w * f32(i32(row) & 1);
  let h = hash2U(u32(i32(floor(x / w))) ^ seed, u32(i32(row)));
  let r = (vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535. - .5) * (1. - smoothstep(.35, 1.1, f / .072));
  let joint = 1. - (1. - bars(p.y + .036, .072, .0075, f)) * (1. - bars(x + .5 * w, w, .0075, f));
  let mortar = select(vec3f(.3, .25, .21), vec3f(.1, .098, .095), luma(wall) < .08);
  var c = max((wall - .16 * mortar) / .84, wall * .5) * (1.04 + r.x * .62) * (1. - .5 * smoothstep(.2, .3, r.y));
  c = mix(c, c * vec3f(1.4, 1.2, .95), .8 * smoothstep(.43, .45, -r.y));
  return vec4f(mix(c, mortar, joint), joint);
}
fn stripes(x: f32, wide: f32, f: f32) -> f32 { return bars(x, wide * 2., wide, f); }
// Both wood pictures show a wall of planks. A single board or moulding keeps to one plank of them, folded back and
// forth, so that no joint runs over it. no = number of the board in its piece
fn oneBoard(uv: vec2f, no: u32, bare: bool) -> vec2f {
  let t = array<vec2f, 8>(vec2f(.364, .057), vec2f(.58, .058), vec2f(.654, .057), vec2f(.438, .054), vec2f(.133, .098),
    vec2f(.251, .089), vec2f(.36, .089), vec2f(.673, .092));
  let q = t[(no & 3u) + select(0u, 4u, bare)];
  return vec2f(q.x + q.y * abs(fract(uv.x / (2. * q.y)) * 2. - 1.), uv.y + f32(no) * .377);
}
// One pointed leaf per unit square, turned and shifted at random: three random numbers, w > 0 inside of it
fn drawnLeaf(p: vec2f, seed: u32) -> vec4f {
  let h = hash2U(u32(i32(floor(p.x))) ^ seed, u32(i32(floor(p.y))));
  let r = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.;
  let t = r.z * 6.2832;
  let d = fract(p) - .5 - (r.xy - .5) * .3;
  let x = d.x * cos(t) + d.y * sin(t);
  return vec4f(r, .3 * (1. - x * x / .3) - abs(d.y * cos(t) - d.x * sin(t)));
}
// Does a sign burn? With all signs of the city, or longer: as long as its own shop is open (same numbers as signOn()
// in the facade shader)
fn burning(K: KitSign) -> f32 {
  let use_ = (K.ids.y >> 16u) & 15u;
  let a = litOne(USE_SIGN, hash1(K.ids.w));
  if (use_ == 0u) { return a; }
  return max(a, litOne(use_, f32(K.ids.y >> 20u) / 4096.));
}

fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let P = pieceOf(i);
  let w = P.w;
  let fx = P.fx;
  let slot = (w >> 6u) & 7u;
  let rel = i.tan.xyz;
  let dx = dpdx(rel);
  let dy = dpdy(rel);
  let V = normalize(frame.camPos.xyz - i.wpos);
  let f = max(length(dx), length(dy));
  var g = safeNorm(cross(dx, dy));
  g *= sign(dot(g, V) + 1e-9);
  var N = normalize(i.nrm);
  if ((w & 0x1000u) != 0u) { N = g; }
  if (dot(N, g) < 0.) { N = -N; }
  let low = P.inst.seed & 0x3ffffu;
  let signed_ = slot == SLOT_SIGN || fx == FX_SIGN || fx == FX_CLOTH || fx == FX_VALANCE;
  var K: KitSign;
  if (signed_) { K = kitSigns[low]; }
  let own = i.data.rgb;
  let paint = srgbToLinear(unpackColor(P.inst.tint).rgb);
  let plain = (P.inst.tint >> 30u) & 1u;
  let ao = i.data.a;
  let id = hash2U(low, u32(i32(floor((P.inst.m0.w + P.inst.m2.w) * 8.))));
  var c = own;
  if (slot == SLOT_PAINT) {
    c *= paint;
  } else if (slot == SLOT_TRIM) {
    c *= buildings[low].trimTint.rgb;
  } else if (slot == SLOT_WALL) {
    c *= buildings[low].wallTint.rgb;
  } else if (slot == SLOT_ACCENT) {
    c *= accentOf(low);
  } else if (slot == SLOT_SIGN) {
    c *= K.ground.rgb;
  }
  // ---- grain of the material, relative to its own average so that the colours above stay what they are
  let m = materials[w & 63u];
  let axis = (w >> 9u) & 3u;
  var tn = vec3f(0., 0., 1.);
  var rough = .55;
  var metal = m.scale.z;
  let L = i32(m.ids.x);
  let shift = vec2f(f32(id & 255u), f32((id >> 8u) & 255u)) * .071;
  var uv = (i.uv + select(shift, vec2f(shift.x, 0.), slot == SLOT_WALL)) * m.scale.x;
  let board = fx == FX_GRAIN || fx == FX_TIMBER;
  if (board) { uv = oneBoard(uv, u32(i.tan.w + .5), fx == FX_TIMBER); }
  let ux = dpdx(i.uv) * m.scale.x;
  let uy = dpdy(i.uv) * m.scale.x;
  if (axis != 3u) {
    let a = textureSampleGrad(matAlbedo, sampRepeat, uv, L, ux, uy);
    let mean = textureSampleLevel(matAlbedo, sampRepeat, uv, L, 12.).rgb;
    let t = textureSampleGrad(matNormal, sampRepeat, uv, L, ux, uy);
    c *= mix(clamp(a.rgb / max(mean, vec3f(.01)), vec3f(.3), vec3f(2.4)), vec3f(1.),
      max(f32(plain) * .75 * f32(slot == SLOT_WALL), f32(fx == FX_BRICK)));
    rough = sat(t.z * m.rough.x + m.rough.y);
    let q = (t.xy * 2. - 1.) * m.scale.y;
    tn = vec3f(q, sqrt(max(.05, 1. - dot(q, q))));
    let T = select(vec3f(P.inst.m0.x, P.inst.m1.x, P.inst.m2.x), vec3f(P.inst.m0.z, P.inst.m1.z, P.inst.m2.z),
      axis == 0u);
    let t0 = safeNorm(T - N * dot(N, T));
    let b0 = cross(N, t0) * select(1., -1., (w & 0x800u) != 0u);
    N = normalize(t0 * tn.x + b0 * tn.y + N * tn.z);
  }
  s.model = M_STANDARD;
  s.ao = ao;
  var emit = vec3f(0.);
  var porous = m.scale.w;
  // ---- special parts
  switch (fx) {
    case FX_LAMP: {
      emit = own * 26. * frame.night.x * select(1., litOne(USE_SIGN, hash1(low)), (P.inst.tint >> 31u) == 1u);
      if (slot == SLOT_SIGN) {
        emit = K.ink.rgb * 14. * burning(K);
        c = mix(vec3f(.5), K.ink.rgb, .5);
      } else {
        c = vec3f(.62);
      }
      rough = .3;
      metal = 0.;
      porous = 0.;
    }
    // the paint colour, or red, green, amber, blue, pink in turn when that is black. The last LOD is one long strip in
    // the mean colour
    case FX_BULB: {
      let p = array<vec3f, 5>(vec3f(1., .05, .02), vec3f(.05, .8, .1), vec3f(1., .42, .05), vec3f(.06, .16, 1.),
        vec3f(.9, .1, .45));
      let strip = own.r < .5;
      let mixed = select(p[(i.ids.z + low) % 5u], vec3f(.6, .3, .32), strip);
      let q = select(paint, mixed, luma(paint) < .003);
      emit = q * own.r * 20. * frame.night.x * litOne(USE_SIGN, hash1(low));
      c = q * .5 + .08;
      rough = .25;
      metal = 0.;
      porous = 0.;
    }
    // ceiling of the balcony below: bright near the glass where the room is lit, round its own lamp (aux 2) where that
    // burns. Shares as in balconies() of the facade shader
    case FX_SOFFIT: {
      let home = hash2U(id, u32(i32(floor(P.inst.m1.w * 2.))));
      let share = litShare(buildings[low].ids.z);
      let lamp = frame.night.x * f32(((P.inst.seed >> 25u) & 1u) == 1u && hash1(home ^ 11u) < .1 + .8 * share);
      let room = frame.night.x * f32(hash1(home ^ 7u) < .03 + .14 * share);
      if (i.tan.w > 1.5) {
        emit = own * 26. * lamp;
        c = vec3f(.62);
        rough = .3;
        metal = 0.;
        porous = 0.;
      }
      else {
        let r = length(vec2f(P.l.x - .5 * P.S.x, P.l.z - .4 * P.S.z));
        let z = 1. - sat(P.l.z / P.S.z);
        emit = c * kelvin(2800.) * (room * (.03 + .3 * z * z * z * z) + lamp * .3 / (1. + 5. * r * r));
      }
    }
    case FX_SIGN: {
      let face = i.tan.w;
      var q = vec2f(P.l.x / P.S.x, P.l.y / P.S.y);
      if (face < 0.) { q.x = 1. - q.x; }
      c = K.ground.rgb;
      rough = .38;
      metal = 0.;
      porous = 0.;
      let mode = K.ids.y & 15u;
      let letters = f32(max((K.ids.y >> 4u) & 4095u, 1u));
      let size = P.S.xy;
      var p = (q - vec2f(K.text.y, K.text.z)) * size;
      var h = K.text.x;
      var tuv = vec2f(-1.);
      var strip = K.strip;
      var layer = K.ids.x & 0xffffu;
      if (K.strip2.z > 0.) {
        if (p.y < .45 * (K.text.w - h)) {
          p.y += .45 * h;
          h = K.text.w;
          strip = K.strip2;
          layer = K.ids.x >> 16u;
        } else {
          p.y -= .45 * K.text.w;
        }
      }
      let asp = strip.z / max(strip.w, 1e-5);
      if (mode == 1u) {
        tuv = vec2f(.5 - p.y / (h * asp), .5 - p.x / h);
      } else if (mode == 2u) {
        let y = letters * .5 - p.y / h;
        let j = clamp(floor(y), 0., letters - 1.);
        strip = vec4f(K.strip.x + K.strip.z * j / letters, K.strip.y, K.strip.z / letters, K.strip.w);
        tuv = vec2f(.5 + p.x / h * (letters / asp), y - j);
      } else {
        tuv = vec2f(.5 + p.x / (h * asp), .5 - p.y / h);
      }
      var ink = 0.;
      if (K.strip.z > 0. && all(tuv > vec2f(-.02)) && all(tuv < vec2f(1.02))) {
        let fh = f / h;
        ink = signInk(signDistance(strip, layer, tuv, fh), fh, true);
      }
      let e = min(min(q.x, 1. - q.x) * size.x, min(q.y, 1. - q.y) * size.y);
      let line = K.second.w;
      if (line > 0.) {
        let r = sat((line * .5 - abs(e - line * 1.7)) / f + .5);
        c = mix(c, K.second.rgb, r);
      }
      c = mix(c, K.ink.rgb, ink);
      let flicker = .92 + .16 * hash1(id);
      emit = (K.ground.rgb * K.ground.w * (.72 + .28 * smoothstep(0., .12, e)) * (1. - ink) + K.ink.rgb * K.ink.w *
        ink) * burning(K) * flicker;
    }
    case FX_CLOTH, FX_VALANCE: {
      let x = select(P.l.x, P.l.z, axis == 0u);
      let k = stripes(x + .5 * K.second.w, max(K.second.w, .01), f) * f32(K.second.w > 0.);
      c = mix(c, K.second.rgb * own, k);
      let old = hash1(id ^ 91u);
      c = mix(c, vec3f(luma(c)) * 1.15 + .02, .22 * old);
      rough = .85;
      metal = 0.;
      if (fx == FX_VALANCE && K.strip.z > 0. && K.text.w > 0. && i.tan.w >= 0.) {
        let h = K.text.w;
        let asp = K.strip.z / K.strip.w;
        let wide = h * asp;
        let room = P.S.x * .9;
        let hh = min(h, room / asp);
        let rowsOf = max(floor(P.S.x / (hh * asp + 1.6)), 1.);
        let cell = P.S.x / rowsOf;
        let px = (fract(P.l.x / cell) - .5) * cell;
        let tuv = vec2f(.5 + px / (hh * asp), .5 + (P.l.y + .13) / hh * -1.);
        if (abs(N.y) < .6 && all(tuv > vec2f(0.)) && all(tuv < vec2f(1.)) && axis == 2u) {
          let fh = f / hh;
          let ink = signInk(signDistance(K.strip, K.ids.x & 0xffffu, tuv, fh), fh, true);
          c = mix(c, K.ink.rgb, ink * .95);
        }
      }
      s.model = M_CLOTH;
      s.aux = .18;
      let grime = vnoise(vec2f(P.l.x * 1.7, P.l.z * 5. - P.l.y * 3.) + shift, 5u);
      c *= .8 + .28 * grime;
      let back = sat(dot(-N, frame.sunDir.xyz));
      if (back > 0.) {
        emit = c * frame.sunColor.rgb * (back * .26 * INV_PI * sunHeightVisibility(i.wpos - N * .5));
      }
      porous = .8;
    }
    case FX_GLASS: {
      let q = i.tan.w;
      let lit = litOne(USE_HOUSE, hash1(id ^ 5u));
      let curtain = smoothstep(.35, .5,
        abs(fract(P.l.x * .9 + hash1(id)) - .5) + .12 * vnoise(vec2f(P.l.x * 34., 1.), 3u));
      let blind = f32(q > .55 + .4 * hash1(id ^ 9u));
      let warm = kelvin(2500. + 900. * hash1(id ^ 3u));
      c = mix(vec3f(.012, .013, .014), vec3f(.24, .22, .19), max(curtain, blind) * .55) * own;
      emit = warm * lit * mix(.55, 1.5, max(curtain, blind)) * (.6 + .5 * q);
      rough = .035;
      metal = 0.;
      s.model = M_GLASS;
      s.aux = .12;
      porous = 0.;
      s.ao = 1.;
    }
    case FX_LOUVRE: {
      let v = bars(i.uv.y, .026, .012, f);
      c *= mix(1.6, .35, v);
      rough = .5;
    }
    case FX_FAN: {
      let r = i.tan.w;
      let a = atan2(P.l.z - P.S.z * .5, P.l.x - P.S.x * .5);
      let blade = bars(a, 1.2566, .5, f * 3.);
      let ring = bars(r, .11, .02, f * 2.);
      c = mix(vec3f(.012), vec3f(.12), max(blade * .5, ring));
      rough = .5;
    }
    case FX_STRIPES: {
      let k = floor(select(P.l.x, P.l.z, axis == 0u) / P.S.x * 18.);
      let other = (i32(k) & 1) == 1;
      c = select(own * paint, vec3f(.68, .67, .63), other);
      rough = .42;
      metal = 0.;
    }
    case FX_SCREEN: {
      let k = bars(i.uv.x, 1.8, .03, f) + bars(i.uv.y, 2., .03, f);
      c = paint * (.8 + .3 * vnoise(i.uv * 1.3, 4u)) * (1. - .3 * sat(k));
      rough = .8;
      metal = 0.;
      s.model = M_CLOTH;
      s.aux = .1;
      let back = sat(dot(-N, frame.sunDir.xyz));
      emit = c * frame.sunColor.rgb * (back * .3 * INV_PI * sunHeightVisibility(i.wpos - N * .5));
    }
    case FX_FABRIC: {
      c = own * paint * (.84 + .24 * vnoise(P.l.xz * 2.1 + shift, 5u));
      rough = .85;
      metal = 0.;
      porous = .8;
      s.model = M_CLOTH;
      s.aux = .2;
      let back = sat(dot(-N, frame.sunDir.xyz));
      emit = c * frame.sunColor.rgb * (back * .3 * INV_PI * sunHeightVisibility(i.wpos - N * .5));
    }
    case FX_LEAF: {
      s.model = M_FOLIAGE;
      s.aux = .35;
      rough = .55;
      metal = 0.;
    }
    // clear glass: a quarter of the pixels carry all of its reflection, the others show what is behind
    case FX_GUARD: {
      let k = guardKind(P.inst.seed, i.tan.w);
      metal = 0.;
      porous = 0.;
      rough = .5;
      c = paint;
      let pane = hash2f(id, u32(i32(floor((P.l.x + P.l.z) / 1.2))) + 3u) - .5;
      if (k == 0u) {
        c = vec3f(.02, .03, .029);
        s.model = M_GLASS;
        s.aux = .85;
        rough = .035;
        N = normalize(N + vec3f(pane.x, pane.y * .4, pane.x) * .012);
      } else if (k == 1u) {
        c = vec3f(.4, .47, .47);
        s.model = M_GLASS;
        s.aux = .06;
        rough = .42;
      }
    }
    case FX_BRICK: {
      let q = bricks(vec2f(i.uv.x, -i.uv.y), c, id, f);
      c = mix(q.rgb, c * (.95 + .1 * vnoise(i.uv * 2., 8u)) * (1. - .1 * q.a), f32(plain));
      s.ao *= 1. - .22 * q.a;
      rough = .88;
    }
    case FX_BUSH: {  // two layers of drawn leaves with dark gaps between them; far away only their average
      let X = vec3f(P.inst.m0.x, P.inst.m1.x, P.inst.m2.x) / P.S.x;
      let Z = vec3f(P.inst.m0.z, P.inst.m1.z, P.inst.m2.z) / P.S.z;
      let a = abs(vec3f(dot(N, X), N.y, dot(N, Z)));
      let p = select(select(P.l.xy, P.l.zy, a.x > a.z), P.l.xz, a.y > max(a.x, a.z)) / .058;
      var q = drawnLeaf(p, id);
      if (q.w < 0.) { q = drawnLeaf(p * 1.13 + 17.4, id ^ 5u) * vec4f(.7, 1., 1., 1.); }
      let near = 1. - smoothstep(.3, 1., f / .058);
      c *= mix(1., select(.28, .75 + 1.25 * q.x, q.w > 0.), near);
      N = normalize(N + (q.xyz - .5) * near);
      s.model = M_FOLIAGE;
      s.aux = .2;
      rough = .6;
      metal = 0.;
    }
    case FX_FLOWERS: {
      let h = fract(hash1(id) + floor(i.tan.w * 3.) * .13);
      let p = array<vec3f, 6>(vec3f(.55, .02, .03), vec3f(.6, .08, .25), vec3f(.75, .7, .66), vec3f(.62, .3, .02),
        vec3f(.28, .06, .4), vec3f(.7, .45, .05));
      c = p[u32(h * 5.99)] * (.7 + .5 * fract(i.tan.w * 7.));
      s.model = M_FOLIAGE;
      s.aux = .3;
      rough = .6;
      metal = 0.;
    }
    default: {}
  }
  // ---- age: paint wears at raised edges and lies greyer in the corners, soot runs down from ledges
  if (fx == 0u || board || fx == FX_BRICK || fx == FX_SOFFIT) {
    let q = vnoise(i.uv * vec2f(9., 1.6) + shift, 21u);
    let big = vnoise(i.uv * .7 + shift, 22u);
    let grime = (1. - ao) * .55 + .22 * smoothstep(.45, .9, q) * (1. - abs(N.y));
    c = mix(c, luma(c) * vec3f(.34, .31, .27), sat(grime * (.55 + .7 * big)));
    c *= .92 + .16 * big;
    rough = mix(rough, .85, grime * .5);
  }
  s.albedo = min(c, vec3f(.85));
  s.rough = clamp(rough, .04, 1.);
  s.metal = metal;
  s.normal = N;
  s.emissive = emit;
  if (fx != FX_GLASS) {
    weatherize(&s, i.wpos, porous, sat(select(0., .85, N.y < -.4) + (1. - ao) * .6));
  }
  return s;
}
