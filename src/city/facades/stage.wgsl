// Everything that stands, hangs or sits behind the windows of the city, painted once at start into strips of 8 x 2.25
// metres. stage.ts lists what stands where, this file knows how each thing looks.
// Seen through glass from a car, so silhouettes and colours count. Colour is premultiplied by coverage; whatever is
// brighter than .74 shines by itself (lamps), see prop() in interior.wgsl.
#include <common/fullscreen>
#include <common/math>
#include <common/hash>
#include <gen/stage>
#include </src/city/facades/dye.wgsl>
#include </src/city/facades/signs.wgsl>
// at = x and y of its foot, width, height in metres; b = THING, seed, variant, colour 0xrrggbb
struct Item { at: vec4f, b: vec4f }
@group(1) @binding(0) var<storage, read> items: array<Item>;
// two per word: place in the sign atlas; its layer and width / height
@group(1) @binding(1) var<storage, read> words: array<vec4f>;
@group(1) @binding(2) var<uniform> strip: vec4u;  // first item, number of items
const DOT = .5 * STAGE_SIZE.x / STAGE_PX.x;  // four samples per texel
var<private> C: vec3f;
var<private> A: f32;

fn put(c: vec3f, k: f32) {
  C = C * (1. - k) + min(c, vec3f(.72)) * k;
  A += (1. - A) * k;
}
fn glow(e: f32, k: f32) {
  C = C * (1. - k) + vec3f(1., .885, .7) * ((.76 + .24 * sat(e)) * k);
  A += (1. - A) * k;
}
// distances are positive inside
fn cover(d: f32) -> f32 { return sat(d / DOT + .5); }
fn slab(p: vec2f, h: vec2f, r: f32) -> f32 {
  let q = abs(p) - h + r;
  return r - length(max(q, vec2f(0.))) - min(max(q.x, q.y), 0.);
}
fn rod(p: vec2f, a: vec2f, b: vec2f, r0: f32, r1: f32) -> f32 {
  let e = b - a;
  let t = sat(dot(p - a, e) / dot(e, e));
  return mix(r0, r1, t) - length(p - a - e * t);
}
fn lines(x: f32, period: f32, w: f32) -> f32 {
  return cover(.5 * w - abs(fract(x / period + .5) - .5) * period);
}
fn many(id: u32, k: f32) -> vec2f { return hash2f(id, u32(i32(k)) + 11u); }

// what most people wear: black, jeans, charcoal, beige, navy
const PLAIN = array<vec3f, 5>(vec3f(.026, .027, .03), vec3f(.075, .115, .19), vec3f(.13, .13, .135),
  vec3f(.36, .3, .215), vec3f(.032, .045, .085));
fn trousers(id: u32) -> vec3f { return PLAIN[u32(fract(hash2f(id, 192u).x * 7.) * 4.99)]; }
// feet at 0, weight on one leg. doll = a mannequin: one pale or black material, often without a head
fn person(p: vec2f, id: u32, doll: bool) -> vec4f {
  let h = hash2f(id, 191u);
  let g = hash2f(id, 192u);
  let k = hash2f(id, 193u);
  let tall = 1.58 + .26 * h.x;
  let f = DOT / tall;
  let y = p.y / tall;
  if (abs(p.x) > .42 || y < -.01 || y > 1.) { return vec4f(0.); }
  let q = vec2f(p.x / tall * select(-1., 1., k.x > .5) - .016 * sin(y * 5.2 - .4), y);
  let x = abs(q.x);
  let bent = k.y > .55;
  let elbow = select(vec2f(.117, .635), vec2f(.143, .665), bent);
  let hand = select(vec2f(.11, .475), vec2f(.05, .59), bent);
  let left = vec2f(-q.x, y);
  // a coat, dress or skirt below the hips
  let w = mix(mix(mix(.08, .069, smoothstep(.47, .6, y)), .091, smoothstep(.6, .75, y)), .026, smoothstep(.77, .85, y));
  let coat = min(.088 + .06 * (.5 - y) - x, min(y - select(.33, .2, g.y > .85), .52 - y)) - f32(g.y < .55);
  let arm = max(max(rod(q, vec2f(.08, .785), elbow, .029, .022), rod(q, elbow, hand, .022, .014)),
    max(rod(left, vec2f(.08, .785), vec2f(.115, .635), .029, .022),
    rod(left, vec2f(.115, .635), vec2f(.11, .475), .022, .014)));
  let leg = max(rod(q, vec2f(.04, .48), vec2f(.05 + .012 * h.y, .025), .043, .021),
    rod(left, vec2f(.04, .48), vec2f(.048 + .035 * h.y, .025), .043, .021));
  let body = max(min(w - x, min(y - .46, .9 - y)), max(coat, arm));
  let head = .056 - length(vec2f(x * 1.32, y - .932)) - f32(doll && h.y > .35);
  let flesh = select(mix(mix(vec3f(.44, .28, .2), vec3f(.28, .16, .1), min(h.y * 2., 1.)), vec3f(.1, .055, .035),
    max(h.y * 2. - 1., 0.)), select(vec3f(.58, .56, .53), vec3f(.035), g.x > .55), doll);
  let fold = 1. + .16 * sin(q.x * 150. + y * 31.) * sat(.75 - y);
  // an open coat shows the shirt
  let top = select(dye(g.y), PLAIN[u32(g.y * 4.99)] * 1.15, !doll && h.y > .4);
  var c = mix(trousers(id), top * (.8 + .4 * k.x) * fold, sat(body / f + .5));
  c = mix(c, mix(dye(k.y), vec3f(.55, .53, .5), .5),
    cover((.018 + .06 * max(y - .7, 0.) - x) * tall) * cover((min(y - .52, .84 - y)) * tall) * f32(g.y > .7));
  c = mix(c, flesh, max(cover((y - .838) * tall),
    sat((.02 - min(length(q - hand), length(left - vec2f(.11, .475)))) / f + .5)));
  if (!doll) {
    c = mix(c, vec3f(.025, .018, .013) * (1. + 9. * sq(g.x)),
      cover(min(y - .95 + .075 * smoothstep(.018, .04, x) * (1. + f32(k.x > .4)), .05 - x) * tall));
  }
  return vec4f(c * (.72 + .28 * sat(.5 + q.x * 7.)), sat(max(head, max(body, leg)) / f + .5));
}
// clothes on hangers along a bar
fn rail(q: vec2f, w: f32, h: f32, id: u32) {
  // neighbours overlap
  let s = .085;
  let i = floor(q.x / s);
  for (var j = 0; j < 5; j++) {
    let c = i + f32((j * 7 + 14) % 5 - 2);
    let g = many(id, c);
    let r = many(id + 1u, c);
    let x = q.x - (c + .5) * s;
    if (abs((c + .5) * s) > .5 * w - .05 || r.x < .1) { continue; }
    let y = h - .06 - q.y;
    let long_ = min(.5 + .6 * g.x, h - .1);
    let d = min(.04 + .03 * r.y + .025 * y - abs(x), min(y - abs(x) * .8, long_ - y));
    put(dye(g.y) * (.62 + .15 * sin(x * 120. + g.x * 40.) + .38 * sat(.5 + x * 11.)), cover(d));
    put(vec3f(.4), cover(rod(q, vec2f((c + .5) * s, h), vec2f((c + .5) * s, h - .07), .004, .004)));
  }
  put(vec3f(.32), cover(max(slab(q - vec2f(0., h), vec2f(.5 * w, .013), .01),
    max(rod(vec2f(abs(q.x), q.y), vec2f(.5 * w, 0.), vec2f(.5 * w, h), .012, .012),
    rod(vec2f(abs(q.x), q.y), vec2f(.5 * w - .2, .02), vec2f(.5 * w + .15, .02), .012, .012)))));
}
// one row of goods on a board: p from its left end and above the board, t = room up to the next one. kind: 0 shoes, 1
// books, 2 bottles, 3 boxes, 4 pots, 5 folded clothes, 6 toys
fn stock(p: vec2f, t: f32, id: u32, kind: u32) {
  let s = array<f32, 7>(.3, .038, .085, .15, .25, .34, .2)[min(kind, 6u)];
  let i = floor(p.x / s);
  let x = p.x - (i + .5) * s;
  let run = many(id, floor(i / (2. + floor(5. * hash1(id)))));
  let g = many(id + 5u, i);
  let own = kind == 1u || kind == 4u || kind == 6u;
  if (g.x < select(.05, .16, own)) { return; }
  var c = dye(select(run.x, g.y, own)) * (.8 + .4 * run.y);
  if (kind == 2u || kind == 3u) { c = mix(c, vec3f(.6), .25); }
  var d = -1.;
  let y = p.y;
  let tall = t * (.62 + .33 * select(run.y, g.x, own));
  switch (kind) {
    case 0u: {
      let up = mix(.045, .13, smoothstep(-.03, .09, x));
      d = min(min(.125 - abs(x), y), up - y + .02 * cos(x * 26.));
      c = mix(c, vec3f(.55, .53, .5), cover(.022 - y));
    }
    case 1u: {
      d = min(.5 * s - .002 - abs(x), min(tall - y, y));
      c *= 1. - .5 * lines(y - tall * .7, 9., .02);
    }
    case 2u: {
      let neck = smoothstep(.62, .76, y / tall);
      d = min(mix(.034, .012, neck) - abs(x), min(tall - y, y));
      c = mix(c, vec3f(.58, .56, .5), cover(min(y - .28 * tall, .52 * tall - y)) * .8);
      c *= .75 + .5 * sat(.5 + x * 18.);
    }
    case 3u: {
      d = min(.5 * s - .006 - abs(x), min(tall - y, y));
      c = mix(c, vec3f(.6, .58, .54), cover(min(y - tall * .3, tall * .62 - y)) * f32(run.x > .35));
      c = mix(c, c * .3, cover(.006 - abs(y - tall * .46)) * cover(.3 * s - abs(x)));
    }
    case 4u: {
      let r = .1 * (.7 + .5 * g.x);
      let v = y / (r * 1.7);
      d = min(r * (.72 + .28 * sin(v * 2.6)) - abs(x), min(y, r * 1.7 - y));
      c = mix(c, vec3f(.5, .48, .44), .35) * (.7 + .6 * sat(.5 + x / r * .5));
    }
    case 5u: {
      let l = floor(y / .042);
      let e = many(id + 77u, l + i * 13.);
      d = min(.145 + .012 * e.x - abs(x), min(tall - y, y));
      c = dye(e.y) * (.7 + .5 * sat(fract(y / .042) * 1.6));
    }
    // a ball or a bear
    default: {
      let r = .055 + .04 * g.x;
      if (g.y > .55) {
        d = r - length(vec2f(x, y - r));
        c = mix(c, vec3f(.5, .06, .04), f32(run.y > .6)) * (.6 + .7 * sat(.5 + (x + y - r) / r * .4));
      } else {
        d = max(r * .9 - length(vec2f(x, y - r * .9)),
          max(r * .7 - length(vec2f(x, y - r * 2.2)), .3 * r - length(vec2f(abs(x) - r * .55, y - r * 2.8))));
        c = mix(vec3f(.3, .17, .08), c, .4);
      }
    }
  }
  put(c * (.6 + .4 * sat(y / .12)), cover(d));
}
fn shelf(q: vec2f, w: f32, h: f32, id: u32, m: f32, c: vec3f) {  // m = kind of goods + 10 x number of boards
  let n = floor(m / 10.);
  let s = h / n;
  let d = slab(q - vec2f(0., .5 * h), vec2f(.5 * w, .5 * h), .004);
  if (d < -.03) { return; }
  put(c * .3, cover(d));
  let row = floor(q.y / s);
  if (row >= 0. && row < n && d > .01) {
    stock(vec2f(q.x + .5 * w, q.y - row * s - .018), s - .05, hash2U(id, u32(row)), u32(m - n * 10.));
  }
  put(c * (.8 + .4 * f32(fract(q.y / s) < .5)),
    cover(max(.014 - abs(q.y - round(q.y / s) * s), .014 - abs(abs(q.x) - .5 * w + .014))) * cover(d + .01));
}
fn bouquet(q: vec2f, w: f32, h: f32, id: u32) {
  let b = .34 * h;
  let r = hash2f(id, 1u);
  let o = (q - vec2f(0., b + .3 * h)) / vec2f(.5 * w, .37 * h);
  put(vec3f(.05, .095, .03) * (.45 + 1.1 * vnoise(q * 55., id)),
    cover((1. - length(o) + .5 * (vnoise(q * 24., id + 3u) - .5)) * .3 * w));
  let a = array<vec3f, 6>(vec3f(.55, .05, .06), vec3f(.62, .28, .35), vec3f(.66, .64, .58), vec3f(.66, .4, .04),
    vec3f(.3, .12, .42), vec3f(.62, .17, .05));
  let c0 = a[u32(r.x * 5.99)];
  let c1 = a[u32(fract(r.x * 7.) * 5.99)];
  for (var k = 0u; k < 30u; k++) {
    let g = hash2f(id, 20u + k);
    let z = vec2f(cos(g.x * 6.283), sin(g.x * 6.283)) * sqrt(g.y) * vec2f(.47 * w, .34 * h) + vec2f(0., b + .33 * h);
    let e = q - z;
    let s = .017 + .024 * hash1b(id, 60u + k);
    if (dot(e, e) > 4. * s * s) { continue; }
    let l = length(e);
    put(mix(c0, c1, f32(hash1b(id, 90u + k) > .6)) * (.62 + .5 * sat(.5 + e.y / s)) * mix(.55, 1., sat(l / s * 1.6)),
      cover(s * (1. + .2 * sin(atan2(e.y, e.x) * 5. + g.x * 9.)) - l));
  }
  put(select(vec3f(.32, .33, .33), vec3f(.05, .07, .06), r.y > .5) * (.7 + .6 * sat(.5 + q.x / w)),
    cover(min(.5 * w * mix(.44, .56, sat(q.y / b)) - abs(q.x), min(q.y, b - q.y))));
}
// fruit in a tilted box, a card with the price. m = 1 + which fruit, 0 = any, 8 = loaves
fn crate_(q: vec2f, w: f32, h: f32, id: u32, m: f32) {
  let r = hash2f(id, 1u);
  let a = array<vec3f, 8>(vec3f(.62, .26, .025), vec3f(.46, .03, .025), vec3f(.2, .33, .05), vec3f(.6, .42, .05),
    vec3f(.42, .03, .03), vec3f(.1, .2, .04), vec3f(.13, .03, .1), vec3f(.36, .2, .09));
  let c = a[select(u32(r.x * 7.99), u32(max(m, 1.)) - 1u, m > .5)];
  let s = select(.082, .056, r.y > .6) * (1. + f32(m > 7.));
  let y = q.y - .3 * h;
  let row = floor(y / (s * .78));
  let x = q.x + .5 * s * f32(i32(row) & 1);
  let e = vec2f((fract(x / s) - .5) * s, (fract(y / (s * .78)) - .5) * s * .78);
  let g = many(id + u32(i32(row)) * 17u, floor(x / s));
  let room = cover(min(.47 * w - abs(q.x), min(y, h - q.y)));
  put(c * .2, room);
  put(mix(c, c * vec3f(1.25, 1.1, .7), g.x) * (.5 + .75 * sat(.5 + (e.y + .4 * e.x) / s)),
    room * cover(.56 * s - length(e)));
  put(select(vec3f(.36, .24, .13), vec3f(.07, .16, .09), r.y < .3) * (1. - .3 * lines(q.y, .1, .006)),
    cover(slab(q - vec2f(0., .17 * h), vec2f(.49 * w, .17 * h), .006)));
  let t = q - vec2f((r.x - .5) * .5 * w, h + .07);
  if (r.y > .35) {
    put(vec3f(.66, .64, .52), cover(slab(t, vec2f(.085, .055), .004)));
    put(vec3f(.4, .03, .02), cover(slab(t + vec2f(.0, .004), vec2f(.055, .018), .004)) *
      (1. - .5 * lines(t.x, .03, .008)));
  }
}
fn bike(q0: vec2f, id: u32, c: vec3f) {
  let q = vec2f(q0.x * select(-1., 1., hash1(id) > .5), q0.y);
  let bb = vec2f(-.08, .29);
  let seat = vec2f(-.21, .8);
  let head = vec2f(.35, .82);
  let l = length(vec2f(abs(q.x) - .52, q.y - .34));
  put(vec3f(.02), cover(.02 - abs(l - .325)));
  put(vec3f(.45), .45 * cover(.004 - abs(l - .29)) + .16 * cover(.3 - l) *
    lines(atan2(q.y - .34, abs(q.x) - .52) * .3, .06, .008));
  let t = .015;
  put(c, cover(max(max(max(rod(q, bb, seat, t, t), rod(q, seat, head, t, t)),
    max(rod(q, bb, head, t, t), rod(q, bb, vec2f(-.52, .34), .01, .01))),
    max(rod(q, seat, vec2f(-.52, .34), .009, .009), rod(q, head, vec2f(.52, .34), .013, .009)))));
  put(vec3f(.03), cover(max(max(rod(q, vec2f(-.33, .92), vec2f(-.1, .9), .028, .018),
    rod(q, seat, vec2f(-.23, .92), .01, .01)),
    max(rod(q, head, vec2f(.38, .95), .012, .012), rod(q, vec2f(.38, .96), vec2f(.52, .9), .014, .014)))));
  put(vec3f(.3), cover(.075 - length(q - bb)) * .7);
}
// 0 dining chair with its back on the right, 1 armchair, 2 office chair, 3 stool as high as h, 4 dining chair with its
// back on the left
fn chair(q0: vec2f, w: f32, h: f32, id: u32, m: f32, c: vec3f) {
  let q = vec2f(q0.x * select(1., -1., m > 3.5), q0.y);
  if (m < .5 || m > 3.5) {
    put(c, cover(max(max(slab(q - vec2f(0., .45), vec2f(.2, .022), .01),
      rod(q, vec2f(.19, .45), vec2f(.24, .88), .018, .014)),
      max(max(rod(q, vec2f(-.18, .44), vec2f(-.2, .01), .016, .013),
      rod(q, vec2f(.18, .44), vec2f(.23, .01), .016, .013)), slab(q - vec2f(.22, .8), vec2f(.02, .09), .01)))));
  }
  else if (m < 1.5) {
    put(c * .8, cover(slab(q - vec2f(0., .62), vec2f(.36, .28), .1)));
    put(c * (1. + .15 * f32(q.y > .4)),
      cover(max(slab(q - vec2f(0., .33), vec2f(.42, .14), .05),
      slab(vec2f(abs(q.x) - .38, q.y - .4), vec2f(.07, .2), .06))));
    put(vec3f(.05, .03, .02), cover(rod(vec2f(abs(q.x), q.y), vec2f(.36, .2), vec2f(.38, 0.), .02, .014)));
  }
  else if (m < 2.5) {
    put(vec3f(.04), cover(max(rod(q, vec2f(0., .1), vec2f(0., .5), .025, .025),
      rod(vec2f(abs(q.x), q.y), vec2f(0., .1), vec2f(.28, .04), .022, .02))));
    put(c, cover(max(slab(q - vec2f(0., .49), vec2f(.23, .04), .03), slab(q - vec2f(0., .84), vec2f(.21, .26), .07))));
    put(vec3f(.03), cover(max(slab(vec2f(abs(q.x) - .27, q.y - .68), vec2f(.025, .015), .01),
      rod(vec2f(abs(q.x), q.y), vec2f(.27, .67), vec2f(.22, .5), .012, .012))));
  }
  else {
    put(vec3f(.05), cover(max(rod(vec2f(abs(q.x), q.y), vec2f(.1, h), vec2f(.18, 0.), .011, .011),
      slab(q - vec2f(0., .3 * h), vec2f(.16, .008), .004))));
    put(c, cover(slab(q - vec2f(0., h), vec2f(.17, .028), .02)));
  }
}
// 0 globe on a cord, 1 metal shade on a cord, 2 lamp on a stem. The cord runs up to the top of the strip
fn lamp(q: vec2f, w: f32, h: f32, id: u32, m: f32, c: vec3f) {
  if (m < 1.5) { put(vec3f(.03), cover(min(.005 - abs(q.x), q.y - .5 * w))); }
  if (m < .5) {
    let r = length(q - vec2f(0., .5 * w));
    glow(.8 - .5 * sat(2. * r / w - .4), cover(.5 * w - r));
  }
  else if (m < 1.5) {
    let e = q.y / (.62 * w);
    put(c * (.7 + .6 * sat(.5 + q.x / w)),
      cover(min(.5 * w * sqrt(max(1. - sq(sat(e)), 0.)) - abs(q.x), min(q.y, .62 * w - q.y))));
    glow(1., cover(slab(q, vec2f(.44 * w, .02), .015)));
  }
  else {
    let s = h - .3 * max(w, .3);
    put(select(vec3f(.3, .22, .1), vec3f(.04), hash1(id) > .5),
      cover(max(rod(q, vec2f(0., 0.), vec2f(0., s), .012, .012),
      slab(q - vec2f(0., .012), vec2f(.35 * w, .014), .01))));
    let e = sat((q.y - s) / (h - s));
    glow(.12 + .3 * (1. - 2. * abs(q.x) / w) * (1. - .5 * e),
      cover(min(mix(.5, .34, e) * w - abs(q.x), min(q.y - s, h - q.y))));
  }
}
// a pot with a round bush, or with upright blades
fn plant(q0: vec2f, h0: f32, id: u32) {
  let k = h0 / .95;
  let p = q0 / k;
  let h = hash2f(id, 5u);
  if (abs(p.x) > .5 || p.y < 0. || p.y > 1.1) { return; }
  let bush = h.y > .4;
  let o = p - vec2f(0., select(.15, .36 + .1 * h.x, bush));
  let a = atan2(o.x, o.y);
  let rag = vnoise(p * 26., id);
  let r = select((.5 + .3 * h.x) * (.35 + .65 * abs(cos(a * 5.5 + h.x * 9.))) * (1. - smoothstep(.35, .7, abs(a))),
    (.2 + .07 * h.x) * (1. + .22 * sin(a * 7. + h.x * 40.) + .2 * sin(a * 17. + h.y * 40.)) + .07 * (rag - .5), bush);
  let leaf = r - length(o);
  put(vec3f(.05, .1, .028) * (.4 + .8 * abs(sin(a * 5.5 + h.y * 30.)) + .8 * (rag - .3)), cover(leaf * k));
  put(select(vec3f(.42, .4, .37), vec3f(.32, .14, .075), h.x > .5) * (.7 + .6 * sat(.5 + p.x * 4.)),
    cover(min(.09 + .16 * p.y - abs(p.x), min(p.y, .17 - p.y)) * k));
}
fn ink(e: vec2f, word: f32, w: f32, most: f32) -> f32 {
  let i = 2u * u32(word);
  let t = words[i];
  let l = words[i + 1u];
  let h = min(w / l.y, most);
  let u = vec2f(e.x / (h * l.y) + .5, .5 - e.y / h);
  if (any(abs(u - .5) > vec2f(.56, .8))) { return 0.; }
  return cover(signDistance(t, u32(l.x), u, DOT / h) * h);
}
// picture without a subject: colour fields, land and sky, blocks
fn art(u: vec2f, id: u32) -> vec3f {
  let h = hash2f(id, 171u);
  let g = hash2f(id, 172u);
  let n = fbm2(u * (1.5 + 3. * h.x) + 7. * g, 3, id);
  let a = dye(h.y);
  let b = dye(g.x);
  let c = dye(g.y);
  if (h.x < .45) {
    return mix(mix(a, b, smoothstep(.35, .5, n)), c, smoothstep(.55, .62, n + .15 * u.y));
  }
  if (h.x < .7) {
    let line = .1 * (n - .5) + .1 * sin(u.x * 3. + h.y * 9.);
    return mix(mix(vec3f(.42, .5, .58), vec3f(.62, .52, .4), sat(-u.y * 1.4 + .6)),
      mix(vec3f(.07, .1, .05), a * .6, sat(-u.y)), smoothstep(.0, .06, line - u.y));
  }
  let q = floor((u + 1.) * vec2f(1.6, 1.2) + n * .15 + g * 3.);
  return mix(dye(hash2f(id, u32(i32(q.x * 7. + q.y * 31.))).x), vec3f(.6), .15);
}
// A sheet of paper: headline, picture, small print; every third one just shouts in big letters. e from its centre, s =
// half its size, m = first of eight words (+ 100: only shouts)
fn poster(e: vec2f, s: vec2f, id: u32, m: f32) {
  let h = hash2f(id, 181u);
  let g = hash2f(id, 182u);
  let u = e / s;
  let shout = m > 99.;
  let first = m - 100. * f32(shout);
  let loud = shout || h.x > .62;
  let sheet = array<vec3f, 6>(vec3f(.64, .63, .6), vec3f(.44, .03, .025), vec3f(.64, .46, .035), vec3f(.03, .07, .2),
    vec3f(.62, .62, .61), vec3f(.025, .15, .075));
  let paper = sheet[select(0u, u32(h.y * select(2.99, 5.99, shout)), loud)];
  let dark = select(select(vec3f(.03), sheet[1], g.x > .6), vec3f(.68, .66, .62), paper.g < .2);
  var c = paper;
  if (loud) {
    c = mix(c, dark, ink(e - vec2f(0., s.y * .3), first + floor(g.y * 7.99), s.x * 1.74, s.y * .75));
    if (!shout) {
      c = mix(c, dark, ink(e + vec2f(0., s.y * .3), first + floor(g.x * 7.99), s.x * 1.5, s.y * .4));
    }
  }
  else {
    let full = h.y > .6;
    c = mix(c, art(u * vec2f(1., s.y / s.x), id + 9u) * 1.15,
      cover((min(1. - .06 / s.x * .25 - abs(u.x), min(u.y + select(.34, .8, full), select(.62, .96, full) - u.y))) *
      s.x));
    let over_ = select(dark, vec3f(.66), full);
    c = mix(c, over_, ink(e - vec2f(0., s.y * .79), first + floor(g.y * 7.99), s.x * 1.7, s.y * .26));
  }
  let row = floor(e.y / .03);
  c = mix(c, dark, .7 * lines(e.y, .03, .011) * cover((min(u.y + .93, select(-.5, -.62, loud) - u.y)) * s.y) *
    cover(s.x * (.2 + .7 * many(id, row).x) - e.x - .1 * s.x) * cover(e.x + s.x * .86));
  put(c, cover(slab(e, s, .002)));
}
fn draw(t: Item, p: vec2f) {
  var q = p - t.at.xy;
  q.x -= STAGE_SIZE.x * round(q.x / STAGE_SIZE.x);
  let w = t.at.z;
  let h = t.at.w;
  if (abs(q.x) > .5 * w + .3 || q.y < -.12 || q.y > h + .3) { return; }
  let id = u32(t.b.y);
  let m = t.b.z;
  let c = hexc(u32(t.b.w));
  let mid = q - vec2f(0., .5 * h);
  let half = .5 * vec2f(w, h);
  switch (u32(t.b.x)) {
    case THING_BLOCK: {
      var k = c * (.86 + .14 * sat(q.y / h));
      if (m > .5) {
        k *= 1. - .4 * max(lines(q.y - .02, h / floor(m), .009),
          lines(q.x + .5 * w, w / max(1., round(w / .55)), .009));
      }
      put(k, cover(slab(mid, half, .008)));
      put(min(c * 1.4 + .02, vec3f(.7)), cover(slab(q - vec2f(0., h - .014), vec2f(.5 * w + .01, .014), .004)));
    }
    case THING_PERSON: {
      let r = person(q, id, m > .5);
      if (m > .5) {
        put(vec3f(.4), cover(max(.006 - abs(q.x), slab(q - vec2f(0., .008), vec2f(.16, .009), .006))) *
          f32(q.y < .5 && q.y > 0.));
      }
      put(r.rgb, r.a);
    }
    // legs from the side; m = 1 looks to the left
    case THING_SITTER: {
      let r = person(q + vec2f(0., .43), id, false);
      put(r.rgb, r.a * cover(q.y - .42));
      let k = vec2f(q.x * select(1., -1., m > .5), q.y);
      let c1 = trousers(id);
      put(c1 * (.75 + .5 * sat((q.y - .4) * 4.)),
        cover(max(rod(k, vec2f(-.03, .51), vec2f(.36, .53), .085, .07),
        rod(k, vec2f(.36, .53), vec2f(.33, .06), .062, .042))));
      put(vec3f(.03), cover(slab(k - vec2f(.38, .035), vec2f(.11, .035), .03)));
    }
    case THING_RAIL: { rail(q, w, h, id); }
    case THING_SHELF: { shelf(q, w, h, id, m, c); }
    case THING_BOUQUET: { bouquet(q, w, h, id); }
    case THING_CRATE: { crate_(q, w, h, id, m); }
    case THING_BIKE: { bike(q, id, c); }
    case THING_CHAIR: { chair(q, w, h, id, m, c); }
    case THING_LAMP: { lamp(q, w, h, id, m, c); }
    case THING_PLANT: { plant(q, h, id); }
    case THING_POSTER: { poster(mid, half, id, m); }
    case THING_PAINTING: {
      put(c, cover(slab(mid, half, .004)));
      let in_ = half - .035;
      put(vec3f(.62), cover(slab(mid, in_, .002)) * f32(m > .5));
      let a = in_ - .08 * f32(m > .5);
      put(art(mid / a.x, id), cover(slab(mid, a, .002)));
    }
    // ducks on hooks under a bar
    case THING_ROAST: {
      let s = .25;
      let g = many(id, floor(q.x / s));
      let x = (fract(q.x / s) - .5) * s;
      let y = h - .05 * g.x - q.y;
      let in_ = f32(abs(q.x) < .5 * w);
      put(vec3f(.45), in_ * cover(max(.012 - abs(q.y - h), min(.004 - abs(x), min(y, .1 - y)))));
      put(vec3f(.34, .1, .028) * (.5 + .8 * sat(.6 + x * 7. - (y - .2) * .8)),
        in_ * cover(max((.085 - length(vec2f(x, (y - .33) * .5))) ,
        rod(vec2f(x, y), vec2f(0., .06), vec2f(0., .2), .016, .03))) * f32(g.y > .16));
    }
    case THING_SCREEN: {
      put(vec3f(.02), cover(slab(mid, half, .008)));
      let u = mid / half;
      put(mix(vec3f(.2, .3, .42), art(u * 1.4, id), .5) * (.7 + .3 * lines(mid.y, .035, .012)),
        cover(slab(mid, half - .014, .002)));
      if (w < .9) {
        put(vec3f(.05), cover(max(slab(q + vec2f(0., .05), vec2f(.02, .06), .004),
          slab(q + vec2f(0., .1), vec2f(.1, .008), .004))));
      }
    }
    case THING_SOFA: {
      put(c * .78, cover(slab(q - vec2f(0., .62 * h), vec2f(.46 * w, .36 * h), .07)));
      put(c * (1. - .4 * lines(q.x + .46 * w, .46 * w, .014)),
        cover(max(slab(q - vec2f(0., .42 * h), vec2f(.45 * w, .13 * h), .05),
        slab(q - vec2f(0., .22 * h), vec2f(.47 * w, .14 * h), .03))));
      put(c * .92, cover(slab(vec2f(abs(q.x) - .47 * w, q.y - .4 * h), vec2f(.08, .32 * h), .06)));
      let g = hash2f(id, 3u);
      put(dye(g.x), cover(slab(rot2(.3 * (g.y - .5)) * (q - vec2f((g.x - .5) * .6 * w, .66 * h)), vec2f(.2, .17),
        .05)));
    }
    case THING_VASE: {
      let g = hash2f(id, 3u);
      let v = sat(q.y / h);
      let r = .5 * w * mix(.35 + .65 * sin(3.1 * pow(v, .5 + g.x)), .45 + .4 * g.x * cos(v * 9.), f32(g.y > .7));
      if (m > .5) {
        for (var k = 0u; k < 7u; k++) {
          let e = hash2f(id, 40u + k);
          let z = vec2f((e.x - .5) * 1.5 * w, h * (1.3 + .5 * e.y));
          put(vec3f(.07, .09, .035), cover(rod(q, vec2f(0., h * .9), z, .004, .003)));
          put(mix(vec3f(.55, .5, .42), dye(g.x), .5), cover(.02 - length(q - z)));
        }
      }
      put(c * (.55 + .75 * sat(.5 + q.x / w)), cover(min(r - abs(q.x), min(q.y, h - q.y))));
    }
    case THING_CURTAIN: {
      put(c * (.78 + .22 * sin(q.x * 34. + 2. * sin(q.x * 9.)) + .1 * sat(q.y / h)), cover(slab(mid, half, .002)));
      put(vec3f(.3, .22, .1), cover(.012 - abs(q.y - h) - f32(abs(q.x) > .5 * w + .05)));
    }
    case THING_TABLE: {
      let leg = select(rod(vec2f(abs(q.x), q.y), vec2f(.42 * w, h), vec2f(.45 * w, 0.), .018, .014),
        max(rod(q, vec2f(0., 0.), vec2f(0., h), .03, .025), slab(q - vec2f(0., .012), vec2f(.2, .014), .01)), m > .5);
      put(vec3f(.06, .045, .035), cover(leg));
      put(c, cover(slab(q - vec2f(0., h - .018), vec2f(.5 * w, .02), .008)));
      let i = floor(q.x / .19);
      let e = many(id, i);
      let x = q.x - (i + .5) * .19;
      if (abs(q.x) < .5 * w - .06 && e.x > .4) {
        let y = q.y - h;
        let cup = min(.036 - abs(x), min(y, .085 - y));
        let bottle = min(mix(.032, .012, smoothstep(.14, .19, y)) - abs(x), min(y, .26 - y));
        let dish = slab(vec2f(x, y - .012), vec2f(.085, .012), .008);
        put(select(select(vec3f(.6), vec3f(.05, .1, .05), e.y > .75), vec3f(.55, .53, .5), e.y < .4),
          cover(select(select(cup, bottle, e.y > .75), dish, e.y < .4)));
      }
    }
    case THING_CAT: {
      let b = max(.085 - length((q - vec2f(0., .1)) * vec2f(1., .72)), .06 - length(q - vec2f(.03, .25)));
      let ear = min(.3 + .035 - q.y - 1.6 * abs(abs(q.x - .03) - .035), q.y - .27);
      put(c, cover(max(max(b, ear), rod(q, vec2f(-.06, .02), vec2f(-.2, .05), .018, .012))));
    }
    default: {  // guitars, m = 1 electric
      let u = q / h;
      let body = max(max(.19 - length(u - vec2f(0., .19)),
        .14 - length((u - vec2f(.02 * m, .42)) * vec2f(1., 1. - .25 * m))),
        slab(u - vec2f(0., .31), vec2f(.11, .1), .03));
      put(c * (.55 + .8 * sat(1. - length(u - vec2f(0., .3)) * 2.6)), cover(body * h));
      put(vec3f(.02), cover((.048 - length(u - vec2f(0., .34))) * h) * (1. - m));
      put(vec3f(.6), cover(slab(u - vec2f(.05, .27), vec2f(.05, .09), .03) * h) * .8 * m);
      put(vec3f(.07, .045, .03), cover(max(slab(u - vec2f(0., .66), vec2f(.022, .24), .004),
        slab(u - vec2f(0., .95), vec2f(.036, .05), .012)) * h));
    }
  }
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  var o = vec4f(0.);
  for (var s = 0u; s < 4u; s++) {
    let t = at.xy + vec2f(f32(s & 1u), f32(s >> 1u)) * .5 - .25;
    let p = vec2f(t.x / STAGE_PX.x, 1. - t.y / STAGE_PX.y) * STAGE_SIZE;
    C = vec3f(0.);
    A = 0.;
    for (var k = strip.x; k < strip.x + strip.y; k++) { draw(items[k], p); }
    // lamps hang above, the floor of a display lies in the shade
    o += vec4f(C * (.68 + .32 * smoothstep(0., 1.2, p.y)), A);
  }
  return o * .25;
}
