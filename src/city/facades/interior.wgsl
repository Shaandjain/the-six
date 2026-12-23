// ---- rooms behind the glass: a box per room, one strip of furniture and people (stage.ts), in shops another one with
// the display, blinds or curtains right behind the pane.
// Colours returned here are what a white-balanced eye sees through open air; glass tint and Fresnel come later.
#include </src/city/facades/dye.wgsl>
// albedo, own light, share of outdoor light that gets there, direct sun factor
struct Seen { c: vec3f, e: vec3f, day: f32, sun: f32 }
var<private> LAMP: vec3f;  // radiance of a white wall under the lamps of the room we look into (0 = off)
#define SH shops[W.slot]

// How many lamps burn comes from common/hours, how they are grouped from here (docs/research/facades.md 9.2): shops
// one by one, offices by floor and tenant, homes by flat and then by room.
fn shopOpen() -> f32 { return litOne(u32(SH.room.z), SH.room.w); }
// the blade signs of the kit draw the same number
fn signOn() -> f32 { return max(shopOpen(), litOne(USE_SIGN, hash1(SH.ids.z))); }
// a camera at night is balanced for about 5000 K: lamps look warm in the picture, not orange
fn lampTone(k: f32) -> vec3f { return kelvin(1. / (1. / k - 5e-5)); }
fn homeKelvin(r: f32) -> f32 {
  if (r < .47) { return 2700.; }
  if (r < .7) { return 3000.; }
  if (r < .8) { return 3500.; }
  if (r < .94) { return 4000.; }
  return 5600.;
}
fn homeLight(R: Room, blur: f32) -> vec3f {
  let u = BB.ids.z;
  let two = u < USE_HOUSE;
  let bright = litShare(u) * select(.62, 1., two) * BB.misc.z;
  let dim = select(litShare(u) * .38, litShare(select(u, u + 1u, two)), two) * BB.misc.z;
  let T = min(bright + dim, 1.);
  let mean = lampTone(3000.) * (XX.inside.z * (bright * .95 + dim * .2));
  if (blur >= 1. || T <= 0.) { return mean; }
  // is anybody home and awake, then which rooms: living rooms twice as often as bedrooms
  let home = min(1., T * 1.7);
  let p = T / home * select(.75, 1.25, rnd(R.id, 9u) < .5);
  var own = vec3f(0.);
  if (rnd(R.block, 12u) < home && rnd(R.id, 11u) < p) {
    let c = rnd(R.id, 13u);
    let k = rnd(R.id, 15u);
    if (rnd(R.id, 14u) * T < bright) {
      own = lampTone(homeKelvin(c)) * (XX.inside.z * (.7 + .6 * k));
      if (c > .97) { own = mix(vec3f(.5, .12, .75), vec3f(.1, .28, 1.), k) * .3; }
    }
    // only the TV
    else if (k < .5) {
      let t = frame.time.x * 1.7 + c * 90.;
      let f = mix(rnd(R.id, u32(t)), rnd(R.id, u32(t) + 1u), smoothstep(.3, .7, fract(t)));
      own = vec3f(.45, .75, 1.35) * (.03 + .13 * f);
    }
    else {
      own = lampTone(2700.) * XX.inside.z * .24;
    }
  }
  return mix(own, mean, blur);
}
// some floors are lit from end to end, some dark, on the others every tenant decides
fn workLight(R: Room, blur: f32) -> vec3f {
  let s = sat(litShare(BB.ids.z) * BB.misc.z);
  let whole = .12 * sat(2. * s);
  let dark = .3 * sat(1.6 * (1. - s));
  let f = rnd(R.block, 3u);
  let on = f < whole || (f < 1. - dark && rnd(R.id, 11u) * (1. - whole - dark) < s - whole);
  let c = rnd(R.block, 4u);
  var K = select(3500., 4000., c > .45);
  if (c > .95) { K = 5000.; }
  if (BB.ids.z == USE_LOFT) { K = mix(2800., 3700., c); }
  return lampTone(K) * (XX.inside.z * (.8 + .4 * rnd(R.block, 5u)) * (.92 + .16 * rnd(R.id, 15u)) *
    mix(f32(on), s, blur));
}
// closed shops often leave the light in the window on
fn shopLight() -> vec3f {
  return lampTone(SH.room.x) * SH.room.y * max(shopOpen(), .22 * litOne(USE_DISPLAY, fract(SH.room.w * 7.31)));
}
// Radiance of a white wall in the room. Rooms smaller than a pixel turn into their average.
fn roomLight(kind: u32, R: Room) -> vec3f {
  switch (kind) {
    case INSIDE_SHOP: { return shopLight(); }
    case INSIDE_LOBBY: {
      return lampTone(mix(3000., 4000., rnd(W.seed, 18u))) * (.9 + .8 * rnd(W.seed, 17u));
    }
    case INSIDE_DARK: { return vec3f(0.); }
    default: {
      let blur = smoothstep(.35, 1.1, W.fp / max(R.x1 - R.x0, 1.));
      if (kind == INSIDE_HOME) { return homeLight(R, blur); }
      return workLight(R, blur);
    }
  }
}
fn daylight(t: f32) -> f32 { return .3 / (1. + sq(t * .62)) + .012; }
// Strip `layer` of the stage, x metres along it and y above its foot: colour times coverage, coverage
fn prop(layer: u32, x: f32, y: f32) -> vec4f {
  let v = 1. - y / STAGE_SIZE.y;
  if (v <= 0. || v >= 1.) { return vec4f(0.); }
  let f = W.f / STAGE_SIZE;
  let e = max(.5 / STAGE_PX.y, .5 * min(f.y, .9));
  return textureSampleGrad(facadeStage, sampRepeat, vec2f(x / STAGE_SIZE.x, clamp(v, e, 1. - e)), layer,
    vec2f(f.x, 0.), vec2f(0., f.y));
}
// Puts it in front of what is seen so far. lamp = how well it is lit from inside; whatever is brighter than .74 on the
// strip is itself a lamp
fn place(s: ptr<function, Seen>, t: vec4f, lamp: f32, day: f32, sun: f32) {
  let k = 1. - t.a;
  let bulb = sat((maxc(t.rgb) / max(t.a, .02) - .74) * 4.);
  (*s).c = (*s).c * k + t.rgb;
  (*s).e = (*s).e * k + t.rgb * LAMP * (lamp + 15. * bulb);
  (*s).day = mix((*s).day, day, t.a);
  (*s).sun = mix((*s).sun, sun, t.a);
}

fn roomRay(q: vec2f, r: Room, rect: vec4f, kind: u32) -> Seen {
  let a = W.a;
  let edge = vec2f(select(r.x0, r.x1, a.x > 0.), select(0., r.h, a.y > 0.));
  let tt = (edge - q) / a;
  let t = clamp(min(min(tt.x, tt.y), r.d), 0., r.d);
  let h = q + a * t;
  let zf = t / r.d;
  var s: Seen;
  let tint = rnd(r.id, 21u);
  let f = W.fp * (1. + t * .2);
  let sp = h + W.sun * t;
  let patch_ = cov(sp.x, rect.x, rect.y, .05 + t * .02) * cov(sp.y, rect.z, rect.w, .05 + t * .02) * f32(W.sunN > 0.);
  let shop = kind == INSIDE_SHOP;
  s.day = daylight(t);
  var lamp = .8;
  var wall = mix(vec3f(.72, .7, .66), mix(vec3f(.5, .56, .6), vec3f(.66, .5, .36), rnd(r.id, 22u)),
    f32(tint > .72) * .8);
  if (shop && (SH.ids.y & 255u) == 3u) { wall *= .3; }
  if (tt.y <= tt.x && tt.y < r.d) {
    if (a.y > 0.) {  // ceiling
      s.c = vec3f(.74);
      lamp = .42;
      s.day *= .55;
      let ft = f / max(a.y, .1);
      if (kind == INSIDE_OFFICE || (shop && SH.room.x > 3600.)) {  // recessed troffers or linear lights in a tile grid
        let long = rnd(r.id, 23u) > .45;
        let px = covRep(h.x + tint, select(2.4, 1.8, long), 0., select(.6, .14, long), f);
        let pz = covRep(t + .4, select(2.4, 3.2, long), 0., select(1.2, 2.9, long), ft);
        s.e = LAMP * px * pz * select(15., 24., long);
        s.c *= 1. - .3 * covRep(h.x + tint, .6, 0., .025, f) * (1. - smoothstep(.02, .1, f));
      } else if (kind == INSIDE_LOFT || shop) {
        s.c = select(vec3f(.32, .2, .12) * (.7 + .5 * covRep(t, .6, .0, .5, ft)), vec3f(.2, .19, .18), shop);
        s.e = LAMP * 14. * covRep(h.x, 1.7, .8, .92, f) * covRep(t, 1.5, .6, .72, ft);
      }
      else if (kind != INSIDE_HOME) {
        s.e = LAMP * 14. * covRep(h.x, 1.8, .8, .98, f) * covRep(t, 1.8, .8, .98, ft);
      }
      else {
        let c = vec2f(h.x - .5 * (r.x0 + r.x1), t - .45 * r.d);
        let R = length(c);
        s.e = LAMP * 16. * sat((.19 - R) / (f + .02) + .5) * f32(rnd(r.id, 24u) > .4);
        lamp = .35 + .8 * exp(-R * 1.4);
      }
    } else {
      s.c = select(vec3f(.2, .13, .08), vec3f(.17, .18, .2), kind == INSIDE_OFFICE || kind == INSIDE_HALL);
      s.c = select(s.c, vec3f(.4, .38, .35), kind == INSIDE_LOBBY || (shop && tint > .5));
      s.day *= 1.15;
      s.sun = patch_ * max(W.sun.y, 0.);
    }
  } else {  // walls: side or back
    let side = tt.x < r.d;
    let x = select(h.x - r.x0, t, side);
    s.c = wall;
    s.day *= select(1., .8, side);
    lamp = .88 - .32 * abs(h.y / r.h - .72);
    s.sun = patch_ * select(1., abs(W.sun.x), side);
    let shelves = SH.ids.y >> 24u;
    if (shop && shelves < 255u) {
      let g = prop(shelves, x + 3.3 * f32(side) + 8. * tint, h.y);
      s.c = s.c * (1. - g.a) + g.rgb;
    }
    else if (kind == INSIDE_LOBBY) {  // stone and wood panelling, a long desk, a lit wall of art
      let bay_ = floor(x / 4.2);
      let k = rnd(r.id ^ u32(i32(bay_)), 27u);
      let slat = covRep(x, .14, 0., .05, f);
      s.c = mix(vec3f(.42, .39, .34), vec3f(.2, .115, .06) * (1. - .6 * slat), f32(k > .45))*
        (1. - .4 * covRep(x, 4.2, 0., .06, f));
      let art = cov(x - (bay_ + .5) * 4.2, -1.1, 1.1, f) * cov(h.y, 1.1, 2.9, f) * f32(k > .74);
      s.c = mix(s.c, .5 * dye(fract(k * 9.)) + .3 * noise(vec2f(x, h.y), vec2f(.21)).w, art);
      s.e += LAMP * s.c * art;
      s.c = mix(s.c, vec3f(.1, .09, .08),
        cov(x - (bay_ + .5) * 4.2, -1.5, 1.5, f) * cov(h.y, 0., 1.05, f) * f32(k < .3));
    } else if (!side) {  // doors, pictures
      let dx = .6 + rnd(r.id, 25u) * max(r.x1 - r.x0 - 1.8, 0.);
      s.c = mix(s.c, vec3f(.22, .15, .1), cov(x, dx, dx + .92, f) * cov(h.y, 0., 2.1, f));
      let cell = floor(x / 1.7);
      let k = rnd(r.id ^ u32(cell), 26u);
      let art = cov(fract(x / 1.7) * 1.7, .3, .7 + k * .7, f) * cov(h.y, 1.25, 1.55 + k * .55, f) * f32(k > .4);
      s.c = mix(s.c, dye(fract(k * 7.3)), art);
    }
  }
  // darker toward corners
  let cx = min(h.x - r.x0, r.x1 - h.x);
  let ao = (1. - .45 * exp(-max(cx, 0.) * 2.6)) * (1. - .4 * exp(-max(min(h.y, r.h - h.y), 0.) * 2.6));
  s.day *= ao;
  s.e += s.c * LAMP * lamp * ao * (1. - .35 * zf);
  return s;
}
fn over(s: ptr<function, Seen>, c: f32, k: Seen) {
  (*s).c = mix((*s).c, k.c, c);
  (*s).e = mix((*s).e, k.e, c);
  (*s).day = mix((*s).day, k.day, c);
  (*s).sun = mix((*s).sun, k.sun, c);
}
// Furniture and people z metres behind the glass. Nobody is left in a shop that is closed.
fn furniture(q0: vec2f, r: Room, kind: u32, s: ptr<function, Seen>) {
  var g = STAGE_HOME;
  var z = .55 + .9 * rnd(r.id, 31u);
  if (kind == INSIDE_HALL) {
    g = STAGE_HALL;
  } else if (kind == INSIDE_OFFICE || kind == INSIDE_LOFT) {
    g = STAGE_OFFICE;
  }
  var layer = g.x + u32(rnd(r.id, 33u) * (f32(g.y) - .01));
  if (kind == INSIDE_SHOP) {
    layer = (SH.ids.y >> 16u) & 255u;
    z = 1.9;
    if (shopOpen() < .5) { return; }
  }
  let q = q0 + W.a * z;
  if (q.x < r.x0 || q.x > r.x1) { return; }
  place(s, prop(layer, q.x - r.x0 + STAGE_SIZE.x * rnd(r.id, 32u), q.y), .6, daylight(z) * .9, .4 * f32(W.sunN > 0.));
}
// What stands in a shop window, half a metre behind the glass on the board above the bulkhead: the transom shows its
// upper end, doors nothing of it. After closing time cafes and bars show plants on the sill.
fn windowDisplay(q0: vec2f, rect: vec4f, s: ptr<function, Seen>) {
  let q = q0 + W.a * .5;
  if (rect.z < .05 || q.x < rect.x - .3 || q.x > rect.y + .3) { return; }
  var layer = (SH.ids.y >> 8u) & 255u;
  if ((SH.ids.w & SHOPBIT_PEOPLE) != 0u && shopOpen() < .5) { layer = STAGE_SILL.x; }
  place(s, prop(layer, q.x + STAGE_SIZE.x * rnd(SH.ids.z, 83u), q.y - (SH.front.x - SH.wood.w)), 1.35, daylight(.5),
    .7 * f32(W.sunN > 0.));
}
// ---- blinds and curtains right behind the glass (5.3): one state per flat in towers, every window its own in old
// houses, the same height along a tenant's front in offices
struct Cover { c: f32, col: vec3f, thru: f32 }  // coverage, colour, share of the room light that comes through
// by row of common/hours: share of the coverings that are closed, half way
const CLOSED = array<vec2f, 16>(vec2f(.5, .25), vec2f(.5, .25), vec2f(.55, .2), vec2f(.55, .2), vec2f(.33, .27),
  vec2f(.45, .25), vec2f(.12, .5), vec2f(.15, .6), vec2f(.1, .6), vec2f(.1, .3), vec2f(0.), vec2f(0.), vec2f(0.),
  vec2f(.4, .3), vec2f(.2, .5), vec2f(.5, .2));
fn covering(q: vec2f, rect: vec4f, R: Room, id: u32) -> Cover {
  // a flat buys one kind of blind, every room hangs it at its own height
  let u = BB.ids.z;
  let tower = u <= USE_CONDO_DIM || u == USE_HOTEL;
  let work = u >= USE_OFFICE_OLD && !tower;
  let room = select(id, R.id, tower || work);
  let unit = select(room, R.block, tower);
  let h = hash2f(room, 41u);
  let g = hash2f(unit, 42u);
  let k = rnd(room, 44u);
  var o = Cover(0., mix(vec3f(.7, .69, .66), vec3f(.62, .56, .46), g.x * select(1., .6, tower)) *
    select(.84 + .3 * g.y, .5 + .55 * sqrt(g.y), tower), .42);
  if (h.x >= XX.inside.y || (u == USE_OFFICE_NEW && rnd(R.block, 46u) > .6)) { return o; }
  let s = CLOSED[u];
  let closed = h.y < s.x;
  let half_ = h.y < s.x + s.y;
  let ww = rect.y - rect.x;
  let hh = rect.w - rect.z;
  let f = W.f;
  let look = rnd(unit, 43u);
  let drape = !work && look < select(.6, .4, tower);
  let slat = !drape && look > select(.72, .86, tower || work);
  if (drape) {  // panels drawn to the sides, or across the window. Sheers let the room show through
    let part = select(select(.13 + .08 * k, .3 + .2 * k, half_), .52, closed);
    let one = half_ && !closed && fract(k * 7.) > .5;
    let e = select(min(q.x - rect.x, rect.y - q.x), (q.x - rect.x) * .55, one);
    let fold = sin(q.x * 38. + 2.4 * sin(q.x * 7. + 40. * k)) * (1. - smoothstep(.02, .08, f.x));
    let sheer = tower && look < .28;
    let dyed = !tower && rnd(unit, 47u) < .24;
    if (dyed) { o.col = mix(dye(rnd(unit, 48u)), vec3f(.5, .47, .42), .3); }
    o.c = sat((part * ww - e) / f.x + .5) * select(1., .66 - .16 * fold, sheer);
    o.thru = select(.6, .3, dyed);
    o.col *= 1. + .2 * fold;
    return o;
  }
  // cardboard, foil or a board where the pane was
  if (!work && !tower && look > .93) {
    o.c = 1.;
    o.col = mix(vec3f(.3, .22, .13), vec3f(.5, .5, .48), f32(g.x > .5));
    o.thru = .02;
    return o;
  }
  let drop = select(select(.05, .25 + .5 * k, half_), 1., closed);
  o.c = cov(q.y, rect.w - drop * hh, rect.w + .1, f.y);
  if (work) { o.col *= mix(1., .55, f32(g.y < .5)); o.thru = .24; }
  // shutters often close only the lower half
  if (slat) {
    o.col *= 1. - .4 * covRep(q.y, .05, 0., .014, f.y);
    o.thru = .26;
    if (u == USE_HOUSE && g.x < .4) {
      o.c = cov(q.y, rect.z, rect.z + hh * select(1., .52, half_), f.y);
    }
  }
  return o;
}
// Sheets of paper taped to the inside of shop windows, and frosted film up to the chest on salons and clinics
fn stickers(q: vec2f, rect: vec4f, id: u32) -> Cover {
  let ty = SH.ids.y & 255u;
  var o = Cover(0., vec3f(.6), .22);
  let i = floor(q.x / .56);
  let one = id ^ u32(i32(i) * 31);
  let k = hash2f(one, 43u);
  let e = q - vec2f((i + .5) * .56, 1.5 + .22 * (k.y - .5));
  let share = select(select(.12, .3, ty == 2u || ty == 8u), .55, ty == 5u) * f32(rnd(SH.ids.z, 45u) < .65);
  // which sheet: by theme (shop, food, market, services), four of each in two rows
  if (k.x < share && all(abs(e) < vec2f(.25, .28)) && q.x - e.x - .22 > rect.x && q.x - e.x + .22 < rect.y &&
    1.5 < rect.w && W.fp < .15) {
    let theme = select(select(select(0., 1., ty >= 2u && ty <= 4u), 2., ty == 5u), 3., ty == 7u || ty == 8u);
    let t = prop(STAGE_PAPER.x, .25 + .5 * (theme + 4. * floor(rnd(one, 44u) * 3.99)) + e.x,
      1.406 + .5625 * f32(rnd(one, 46u) > .5) + e.y);
    o.c = t.a;
    o.col = t.rgb / max(t.a, .01);
  }
  if (ty == 8u && rnd(SH.ids.z, 44u) < .55) {
    let film = cov(q.y, -1., SH.front.x - SH.wood.w + 1.25, W.f.y) * .8 * (1. - o.c);
    o.col = mix(vec3f(.62), o.col, o.c / max(o.c + film, 1e-3));
    o.c += film;
    o.thru = .5;
  }
  return o;
}
// Everything behind one window. q = point on the glass (metres along the wall, above the floor line), rect = window
// edges x0,x1,y0,y1, id = window.
fn insideLook(q: vec2f, rect: vec4f, r: Room, kind: u32, id: u32, lit: f32) -> Mat {
  var m = matte(vec3f(0.), 1.);
  let near = 1. - smoothstep(.22, .5, W.fp);
  var o = Cover(0., vec3f(.6), .4);
  let shop = kind == INSIDE_SHOP;
  let empty = shop && (SH.ids.y & 255u) == 10u;
  let qb = q + W.a * .06;
  if (shop) {
    if (!empty) { o = stickers(q, rect, id); }
  } else if (kind != INSIDE_LOBBY && kind != INSIDE_DARK) {
    o = covering(qb, rect, r, id);
  }
  var s = Seen(vec3f(.4), vec3f(.4) * LAMP * 1.3, .05, .2);
#if !CUT_ROOMS
  if (near > 0. && o.c < .99 && kind != INSIDE_DARK) {
    var d = roomRay(q, r, rect, kind);
    if (!empty && kind != INSIDE_LOBBY) {
      furniture(q, r, kind, &d);
      if (shop) { windowDisplay(q, rect, &d); }
    }
    over(&s, near, d);
  }
#endif
  // a drawn curtain shows where the lamp hangs or stands behind it
  let lamp = qb - vec2f(mix(r.x0, r.x1, .3 + .4 * rnd(r.id, 28u)), select(2., 1.15, rnd(r.id, 29u) < .4));
  let pool = select(.42 + 1.15 * exp(-.6 * dot(lamp, lamp)), 1., shop);
  m.alb = mix(s.c * s.day, o.col * .72, o.c);
  m.emi = mix(s.e, LAMP * o.col * (o.thru * pool), o.c);
  let sunny = mix(s.c * (s.sun + .05 * f32(W.sunN > 0.)), o.col * .72, o.c) * lit;
  m.sun = luma(sunny) / max(luma(m.alb), 1e-4);
  return m;
}
