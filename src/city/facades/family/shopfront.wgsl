// Shop fronts: pilasters, sign band with lettering, transoms, display windows over a bulkhead, recessed doors,
// roll-down shutters, papered windows of empty shops.
// Everything comes from one Shop record that src/city/facades/shops.ts laid out; the wall piece is exactly one shop
// wide.
#include </src/city/facades/signs.wgsl>
// Lettering on the plane p metres in front of the wall. Returns ink coverage and distance to the letters in metres
// (positive inside)
fn lettering(q: vec2f) -> vec2f {
  if (SH.ids.x > 255u || SH.size.x <= 0.) { return vec2f(0., -9.); }
  let h = SH.size.x;
  let uv = vec2f((q.x - SH.size.z) / SH.size.y + .5, .5 - (q.y - SH.size.w) / h);
  let f = W.fp / h;
  if (abs(uv.x - .5) > .5 + .3 / max(SH.size.y, .3) || abs(uv.y - .5) > 1.) {
    return vec2f(0., -9.);
  }
  let d = signDistance(SH.text, SH.ids.x, uv, f);
  let in_ = all(abs(uv - .5) <= vec2f(.5));
  return vec2f(signInk(d, f, in_), d * h);
}
fn signBand() {
  let z0 = SH.front.z;
  let z1 = SH.front.w;
  let style = u32(SH.band.w);
  let on = frame.night.z * signOn() * f32(style != SIGN_UNLIT);
  let box = style == SIGN_BOX;
  let x0 = select(0., SH.door.w * .5, box);
  let x1 = W.len - x0;
  let p = select(.06, .17, box);
  let reach = p * max(abs(W.a.y), abs(W.sun.y)) + W.f.y + .3;
  if (W.v < z0 - reach - .4 || W.v > z1 + reach) { return; }
  let raised = select(0., .07, style == SIGN_LETTERS || style == SIGN_HALO);
  let q = vec2f(W.u, W.v) - W.a * p;
  let ql = q - W.a * raised;
  let face = cov2(q, vec2f(x0, z0), vec2f(x1, z1), W.f);
  let ink = SH.ink.rgb;
  let glow = SH.ink.w * on;
  let hue_ = ink / max(luma(ink), .08);
  let fall = 8. / max(SH.size.x, .1);
  if (face > 0. || raised > 0.) {
    let t = lettering(ql);
    var l = matte(ink, .45);
    l.sun = W.shade;
    var b = matte(SH.band.rgb, select(.5, .28, box));
    b.sun = W.shade;
    let n = noise(q, vec2f(.5, .23));
    b.alb *= 1. - .22 * XX.pane.w * n.y;
    let frameLine = 1. - cov2(q, vec2f(x0 + .035, z0 + .035), vec2f(x1 - .035, z1 - .035), W.f);
    if (raised > 0. && W.sunN > 0.) {
      b.sun *= 1. - .85 * lettering(ql + (W.a + W.sun) * raised).x;
    }
    if (box) {
      let tubes = .86 + .14 * cos((q.y - z0) * 21.);
      b.emi = SH.band.rgb * (glow * 1.1 * tubes);
      l.emi = ink * glow * 1.1;
      b.alb = mix(b.alb, vec3f(.1), frameLine);
      b.emi *= 1. - frameLine;
    }
    else if (style == SIGN_LETTERS) {
      l.emi = hue_ * glow;
      b.emi = hue_ * (SH.band.rgb + .03) * glow * .12 * sq(sat(1. + t.y * fall));
    }
    else if (style == SIGN_HALO) {
      l = matte(vec3f(.11), .4);
      l.sun = W.shade;
      b.emi = (SH.band.rgb + .08) * lampTone(3200.) * glow * 4. * sq(sat(1. + t.y * fall));
    }
    else if (style == SIGN_NEON) {
      let tube = sat((.011 - abs(t.y - .012)) / W.fp + .5) * min(.022 / W.fp, 1.);
      l.alb = SH.band.rgb;
      l.emi = hue_ * glow * (tube + .02);
      b.emi = hue_ * glow * (tube + .05 * sq(sat(1. - abs(t.y) * fall)));
    }
    else if (style == SIGN_SPOTS) {
      let s = 1.25;
      let x = (fract((q.x - .5 * W.len) / s + .5) - .5) * s;
      let y = (z1 + .05 - q.y);
      let pool = lampTone(2900.) * on * .95 * exp(-sq(x / (.24 + .55 * max(y, 0.)))) / (1. + 2.2 * max(y, 0.));
      b.emi = SH.band.rgb * pool;
      l.emi = ink * pool;
    }
    if (style != SIGN_NEON || on < .1) {
      lay(t.x * select(face, max(face, cov2(ql, vec2f(x0, z0), vec2f(x1, z1), W.f)), raised > 0.), l);
    }
    lay(face, b);
  }
  let side = Look(SKIN_PLAIN, SH.band.rgb * .55, .5, 0.);
  trim(W.u, W.v, x0, x1, z0, z1, p, side);
}
fn closedFront(q: vec2f, y0: f32, y1: f32) -> bool {  // steel shutter or lattice gate while the shop sleeps
  if ((SH.ids.w & SHOPBIT_SHUTTER) == 0u || shopOpen() > .5) { return false; }
  let c = cov2(q, vec2f(SH.door.w, y0 - 2.), vec2f(W.len - SH.door.w, y1), W.f);
  if (rnd(SH.ids.z, 3u) < .4) {
    let a = covRep(q.x + q.y * .55, .13, 0., .012, W.fp);
    let b = covRep(q.x - q.y * .55 + 90., .13, 0., .012, W.fp);
    paint(c * max(max(a, b), covRep(q.x, .13, 0., .014, W.f.x)), Look(SKIN_PLAIN, vec3f(.16), .45, .5), q, FACE, 1.,
      W.shade, 9.);
    return false;
  }
  let k = 1. - smoothstep(.02, .06, W.f.y);
  let w = sin(q.y * TAU / .075);
  var col = mix(vec3f(.3, .3, .29), SH.wood.rgb + .08, f32(rnd(SH.ids.z, 4u) > .6));
  let tag = graffiti(q, SH.ids.z, .5);
  col = mix(col, tag.rgb, tag.a);
  paint(c, Look(SKIN_PLAIN, col * (1. + .16 * w * k), .5, .1), q, vec3f(0., .4 * k * cos(q.y * TAU / .075), 1.), 1.,
    W.shade, 9.);
  return true;
}
fn shopfront() {
  if (W.shop == 14u) {
    var c: Cell;
    c.w = W.len;
    c.c = .5 * W.len;
    c.x = W.u - c.c;
    c.y = W.v;
    c.k = -1.;
    c.on = 1.;
    c.id = W.seed;
    c.o = Open(OPEN_GARAGE, max(.5 * W.len - .25, .3), 0., max(W.top - .7, 2.));
    J.kind = JOB_BAY;
    J.c = c;
    J.drip = 9.;
    J.inside = INSIDE_DARK;
    return;
  }
  if (W.shop == 11u) {
    let g = wallGrid(BB, KIND_STREET, W.len, W.top, 0.);
    J.kind = JOB_LOBBY;
    J.c = cellOf(g);
    return;
  }
  // nobody registered this shop: a generic one, as if seen from far away
  if (W.slot == 0u) {
    farShop(W.u, W.len, vec4f(.5, W.top - 1.05, W.top - 1., W.top - .3), SH.band.rgb, SH.wood.rgb, shopLight(),
      vec3f(0.), vec4f(0.));
    return;
  }
  let pave = SH.wood.w;
  if (W.fp * (.8 + .4 * W.dice) > .22) {
    let on = frame.night.z * signOn() * f32(u32(SH.band.w) != SIGN_UNLIT);
    var cover = vec4f(0.);
    if ((SH.ids.w & SHOPBIT_PAPERED) != 0u) {
      cover = vec4f(.38, .29, .19, 1.);
    } else if ((SH.ids.w & SHOPBIT_SHUTTER) != 0u && rnd(SH.ids.z, 3u) >= .4 && shopOpen() < .5) {
      cover = vec4f(vec3f(.27), 1.);
    }
    farShop(W.u, W.len, SH.front, SH.band.rgb, SH.wood.rgb, shopLight(),
      (SH.band.rgb * select(.03, SH.ink.w * .8, u32(SH.band.w) == SIGN_BOX) + SH.ink.rgb * (min(SH.ink.w, 3.) * .07)) *
      on, cover);
    return;
  }
  var c: Cell;
  c.w = W.len;
  c.c = .5 * W.len;
  c.x = W.u - c.c;
  c.y = W.v;
  c.k = -1.;
  c.on = 1.;
  c.id = SH.ids.z;
  let bits = SH.ids.w;
  let wood = Look(SKIN_PLAIN, SH.wood.rgb * (.9 + .2 * noise(vec2f(W.u, W.v), vec2f(.9, .2)).y), .5, 0.);
  if (W.shop == 13u) {
    c.o = Open(OPEN_DOOR, min(.5, .5 * W.len - .1), pave, min(pave + 2.6, W.top - .3));
    J.kind = JOB_BAY;
    J.c = c;
    J.drip = 9.;
    J.inside = INSIDE_HOME;
    J.room = Room(0., W.len, 2.8, 5., SH.ids.z, 0u);
    return;
  }
  // cornice of the shop front, the band, then everything that lies back between the pilasters. In a tall storey the
  // front ends below the ceiling and the wall goes on above it.
  let modern = (bits & SHOPBIT_MODERN) != 0u;
  let top = min(W.top, SH.front.w + select(.42, 0., modern));
  if (!modern) {
    ledge(W.v, top - .09, top, .15, wood);
    ledge(W.v, top - .16, top - .09, .08, wood);
  }
  signBand();
  if (!open()) { return; }
  let pw = SH.door.w;
  let z0 = SH.front.z;
  let pl = either(wood, wallLook(), (bits & SHOPBIT_PIER_BRICK) != 0u);
  if (!modern) {
    let e = ends(pw + .03);
    trim(e.x, W.v, e.y, e.z, pave, pave + .28, .035, pl);
    trim(e.x, W.v, e.y, e.z, z0 - .16, z0, .035, pl);
  }
  if (W.v > z0) {
    paint(1., either(pl, wallLook(), W.v > top), vec2f(W.u, W.v), FACE, 1., W.shade, 9.);
    return;
  }
  let ds = .1;
  let d = slot(c, .5 * W.len - pw, ds, -9., z0, pl, 9.);
  if (!open()) { return; }
  let q = vec2f(W.u, W.v) + d;
  if (closedFront(q, pave, z0)) { return; }
  if (!open()) { return; }
  let yg = SH.front.y;
  let yb = SH.front.x;
  let tr = select(yg, pave + 2.32, (bits & SHOPBIT_TRANSOM) != 0u);
  let f = W.f;
  let dx = q.x - SH.door.x;
  let hw = SH.door.y;
  let bar = select(.075, .05, modern);
  let inDoor = cov(dx, -hw, hw, f.x) * cov(q.y, -9., tr, f.y);
  let rid = SH.ids.z;
  let room = Room(0., W.len, max(yg - pave + .25, 2.4), 5.5 + 4. * rnd(rid, 8u), rid, 0u);
  let ql = vec2f(q.x, q.y - pave);
  // glass panes: display windows left and right of the door, transom lights above. Old transoms have small lights of
  // their own, modern mullions run through from top to bottom
  let left = q.x < SH.door.x;
  let up = q.y > tr;
  let lights = up && !modern;
  let lintel = up && modern && abs(dx) < hw;
  var u0 = select(select(SH.door.x + hw, pw, left), SH.door.x - hw, lintel);
  var u1 = select(select(W.len - pw, SH.door.x - hw, left), SH.door.x + hw, lintel);
  if (lights) {
    u0 = pw;
    u1 = W.len - pw;
  }
  let n = max(1., floor((u1 - u0) / select(select(1.7, 2.6, modern), select(.62, 1.25, yg - tr > .8), lights) + .5));
  let s = max((u1 - u0) / n, .05);
  let grid = max(covRep(q.x - u0 + .5 * bar, s, 0., bar, f.x),
    max(max(cov(q.y, tr - bar, tr + bar * .5, f.y) * f32(yg - tr > .1), cov(q.y, yg - bar, yg + 9., f.y)),
    cov(q.y, yb - .06, yb + .03, f.y)));
  let j = floor((q.x - u0) / s);
  let wood2 = Look(SKIN_PLAIN, wood.col, .42, select(0., .5, modern && rnd(rid, 9u) > .5));
  if (inDoor < 1.) {
    let k = (1. - inDoor);
    paint(k * grid, wood2, q, FACE, .92, W.shade, 9.);
    // bulkhead: panels, tiles or metal
    let below = cov(q.y, -9., yb - .06, f.y) * k;
    if (below > 0. && open()) {
      let px = abs(fract((q.x - u0) / s) - .5) * s;
      let pan = cov(px, -1., .5 * s - .14, f.x) * cov(q.y, pave + .1, yb - .16, f.y);
      var l = wood;
      l.col *= 1. - .22 * pan;
      if ((bits & SHOPBIT_TILED) != 0u) { l = Look(SKIN_TILE, SH.wood.rgb * .6 + .04, .2, 0.); }
      paint(below / max(1. - k * grid, .02), l, q, FACE, .8, W.shade, .6 + yb - q.y);
    }
    if (open()) {  // light inside spills through; an empty shop shows brown paper
      if ((bits & SHOPBIT_PAPERED) != 0u) {
        let h = hash2f(rid, u32(i32(j)) + 21u);
        let sheet = noise(q, vec2f(.6));
        let tape = covRep(q.x + q.y * .02, .9, 0., .03, f.x);
        let e = vec2f(q.x - u0 - (j + .5) * s, q.y - yb - .75 - .4 * h.x);
        var m = matte(mix(vec3f(.36, .26, .16), vec3f(.5, .48, .43), f32(rnd(rid, 22u) > .55)) * (.8 + .4 * sheet.x) *
          (1. + .15 * tape), .3);
        if (h.y > .45 && !up && all(abs(e) < vec2f(.5, .37))) {
          let t = prop(STAGE_PAPER.x, .5 + floor(rnd(rid, 23u) * 7.99) + e.x, .53 + e.y);
          m.alb = m.alb * (1. - t.a) + t.rgb;
        }
        m.f0 = .045;
        m.sun = W.shade * .8;
        m.n = paneNormal(rid ^ u32(i32(j)), vec2f(0.), q);
        lay(k, m);
      }
      else {
        let glassTop = select(tr, yg, up);
        let r = vec4f(u0 + j * s, u0 + (j + 1.) * s, select(yb, tr, up) - pave, glassTop - pave);
        openNeon(q, u0, u1, yb, tr, rid, bits);
        let share = select(k, 1., inDoor <= 0.);
        glaze(share, ql, r, room, INSIDE_SHOP, hash2U(rid, u32(i32(j)) + select(0u, 40u, up)),
          hash2U(rid, u32(i32(j)) + 60u), vec2f(fract((q.x - u0) / s) * 2. - 1., .3), W.shade, 1.);
      }
    }
    if (inDoor <= 0. || !open()) { return; }
  }
  // the doorway, flush or in a recess with glazed sides, tiled floor and a lamp above
  let D = SH.door.z;
  let a = W.a;
  var h = vec2f(dx, q.y) + a * D;
  var side = 0.;
  if (D > .05) {
    let t = vec3f((select(-hw, hw, a.x > 0.) - dx) / a.x, (select(pave, tr - .05, a.y > 0.) - q.y) / a.y, D);
    let tm = min(min(t.x, t.y), D);
    h = vec2f(dx, q.y) + a * tm;
    let s2 = h + W.sun * tm;
    let lit = W.shade * cov(s2.x, -hw, hw, f.x + .02) * cov(s2.y, -9., tr, f.y + .02);
    if (tm < D) {
      // small mosaic tiles, filtered with the footprint on the floor
      if (t.y <= t.x) {
        let down = a.y < 0.;
        let ti = floor(vec2f(h.x, tm) / .1);
        let far = smoothstep(.3, .9, max(f.x, f.y / abs(a.y)) / .1);
        var m = matte(select(wood.col, vec3f(mix(select(.33, .12,
          hash1b(u32(i32(ti.x)) * 57u + u32(i32(ti.y)), 3u) > .7), .27, far)) * vec3f(1.03, 1., .92), down), .5);
        m.n = vec3f(0., select(-1., 1., down), 0.);
        m.ao = select(.45, .7, down);
        m.sun = select(0., lit, down);
        let porch = signOn() * frame.night.x;
        m.emi = m.alb * lampTone(SH.room.x) * (1.1 * porch) + f32(!down) * lampTone(3000.) * 14. * porch *
          sat((.06 - length(vec2f(h.x, tm - .5 * D))) / W.fp + .5);
        lay(1., m);
        return;
      }
      side = 1.;
      let post = max(max(cov(tm, -1., .07, W.fp), cov(tm, D - .07, D + 1., W.fp)),
        max(cov(h.y, -9., yb, f.y), cov(h.y, tr - .12, tr + 1., f.y)));
      paint(post, wood2, vec2f(tm, h.y), vec3f(-sign(a.x), 0., 0.), .65, lit, 9.);
      glaze(1., vec2f(q.x, h.y - pave), vec4f(pw, W.len - pw, yb - pave, tr - pave), room, INSIDE_SHOP, rid ^ 77u,
        rid ^ 78u, vec2f(0.), lit, .4);
      return;
    }
    W.shade = lit;
  }
  let leaf = pave + 2.12;
  let twin = hw > .8;
  let x = select(h.x, abs(h.x) - .5 * hw, twin);
  let lw = select(hw, .5 * hw, twin);
  let rail = select(.09, .06, modern);
  let kick = pave + select(.32, .12, modern);
  let door_ = max(max(1. - cov(x, -lw + rail, lw - rail, f.x), cov(h.y, leaf - rail, leaf + .08, f.y)),
    max(cov(h.y, -9., kick, f.y), cov(h.y, pave + 1., pave + 1.05, f.y) * .8));
  var dl = wood2;
  if (!modern && rnd(rid, 12u) > .5) {
    dl.col = mix(vec3f(.2, .1, .05), vec3f(.3, .03, .025), f32(rnd(rid, 13u) > .5));
  }
  paint(door_, dl, h, FACE, .9, W.shade, 9.);
  if (open()) {
    glaze(1., vec2f(q.x, h.y - pave), vec4f(SH.door.x - hw, SH.door.x + hw, 0., tr - pave), room, INSIDE_SHOP,
      rid ^ 79u, rid ^ 80u, vec2f(x / lw, 0.), W.shade, .7);
  }
}
// The same front from far away: band, window, bulkhead, piers, each as its average (measured against the near
// version). front = bulkhead, glass, band bottom and top; cover = paper or a shutter in front of the glass
fn farShop(u: f32, w: f32, front: vec4f, band: vec3f, wood: vec3f, lamp: vec3f, sign: vec3f, cover: vec4f) {
  let v = W.v;
  let f = W.f;
  let b = cov(v, front.z, front.w, f.y);
  if (b > 0.) {
    var m = matte(band, .5);
    m.emi = sign;
    m.sun = W.shade;
    lay(b, m);
  }
  // panes: lamps under the ceiling, dark goods below, no two alike
  let s = 1.6;
  let id = hash2U(W.seed ^ SH.ids.z, u32(i32(floor(u / s))));
  let up_ = sat((v - front.x) / max(front.y - front.x, .1));
  let g = cov(v, front.x, front.y, f.y) * cov(u, .3, w - .3, f.x) * (1. - covRep(u, s, 0., .17, f.x));
  if (g > 0. && open()) {
    var m = matte(mix(vec3f(.05, .048, .044), cover.rgb, cover.a), .1 + .4 * cover.a);
    m.emi = lamp * ((1. - cover.a) * mix(.1, .3, up_) * (.7 + .6 * rnd(id, 5u)));
    m.f0 = mix(.079, .04, cover.a);
    m.n = paneNormal(id, vec2f(0.), vec2f(u, v));
    lay(g / max(rem, .01), m);
  }
  let up = v > front.w || v > front.y + .6;
  paint(1., either(Look(SKIN_PLAIN, wood, .5, 0.), wallLook(), up), vec2f(W.u, v), FACE, 1., W.shade, 9.);
}
// Distant tiles do not know their shops: fronts of about six metres with the usual colours, trading by the same clock.
fn farShops(g: Grid) {
  let n = max(1., floor(W.len / 5.8 + .5));
  let w = W.len / n;
  let i = floor(W.u / w);
  let id = hash2U(W.seed ^ (W.id * 31u), u32(i32(i)) + 500u);
  let h = hash2f(id, 1u);
  let k = hash2f(id, 2u);
  let top = g.g;
  let band = select(select(vec3f(.02), vec3f(.62, .6, .56), h.x > .55), dye(k.x), h.x > .7);
  let bar = h.y < .3;
  let use_ = select(USE_SHOP, USE_BAR, bar);
  let r = hash1(id);
  let lamp = lampTone(select(3000. + 1600. * k.y, 2600., bar)) * select(2.4, .35, bar) *
    max(litOne(use_, r), .22 * litOne(USE_DISPLAY, k.x));
  farShop(W.u - i * w, w, vec4f(.5, top - 1.15, top - 1.1, top - .35), band, vec3f(.09), lamp,
    mix(band, vec3f(.5, .42, .33), .5) *
    (frame.night.z * max(litOne(USE_SIGN, r), litOne(use_, r)) * select(.1, .9, k.y > .7)), vec4f(0.));
}
// A small OPEN sign hanging in the window: red letters, blue ring. Light only, so it adds up with whatever is behind
// it.
fn openNeon(q: vec2f, u0: f32, u1: f32, yb: f32, tr: f32, id: u32, bits: u32) {
  if ((bits & SHOPBIT_NEON_OPEN) == 0u || u1 - u0 < 1.1 || W.fp > .3) { return; }
  let at = vec2f(u0 + .5 + (u1 - u0 - 1.) * rnd(id, 31u), tr - .34);
  let T = shops[0];
  let h = .17;
  let w = h * T.text.z / max(T.text.w, 1e-5);
  let p = q + W.a * .06 - at;
  if (abs(p.x) > w || abs(p.y) > .35) { return; }
  let d = signDistance(T.text, T.ids.x & 255u, vec2f(p.x / w + .5, .5 - p.y / h), W.fp / h) * h;
  let on = shopOpen() * mix(.7, 1., frame.night.z);
  let tube = max(.009, .5 * W.fp);
  let ring = abs(length(max(abs(p) - vec2f(w * .5 - .03, .02), vec2f(0.))) - .14);
  sum.emi += H3(rem * on * (vec3f(7., .55, .28) *
    (sat((tube - abs(d - .006)) / W.fp + .5) * .009 / tube + .02 * exp(-abs(d) * 26.)) + vec3f(.3, .9, 6.) *
    (sat((tube - ring) / W.fp + .5) * .009 / tube * .7 + .015 * exp(-ring * 26.))));
}
