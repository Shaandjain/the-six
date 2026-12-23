// ---- walls with punched openings: shared by every family except the curtain walls
// bay, floor (-1 ground), position from the bay centre and the floor line, u of the bay centre, v of the floor line,
// share of bays here that have their opening, bay width
struct Cell { i: f32, k: f32, x: f32, y: f32, c: f32, v0: f32, o: Open, id: u32, on: f32, w: f32 }
// What a family leaves to the shared tail: the rest of the wall with one opening in it. Every wall pixel goes through
// the same copy of that code, which keeps the shader small.
struct Job {
  kind: u32,
  c: Cell,
  d: vec2f,
  rise: f32,
  drip: f32,
  inside: u32,
  deep: f32,
  fill: Look,
  room: Room
}
var<private> J: Job;

fn cellOf(g: Grid) -> Cell {
  var c: Cell;
  c.w = g.w;
  c.i = floor((W.u - g.m) / g.w);
  c.k = select(floor((W.v - g.g) / BB.dims.z), -1., W.v < g.g);
  c.c = g.m + (c.i + .5) * g.w;
  c.v0 = select(g.g + c.k * BB.dims.z, 0., c.k < 0.);
  c.x = W.u - c.c;
  c.y = W.v - c.v0;
  c.o = openRect(BB, g, W.kind, c.i, c.k, XX.grid.x, W.door);
  c.id = hash2U(W.seed ^ (W.id * 7919u), u32(i32(c.i)) * 8192u + u32(i32(c.k) + 1));
  let share = bayShare(BB.ids.x, W.kind);
  c.on = select(mix(f32(layRand(BB, W.id, c.i) < share), share, smoothstep(.5, 1.5, W.f.x / g.w)), 0.,
    c.o.kind == OPEN_NONE);
  return c;
}
// coverage of an interval that repeats with every bay or floor, x and y counted from the bay centre and the floor line
fn inX(c: Cell, x: f32, a: f32, b: f32) -> f32 {
  return covRep(x + .5 * c.w, c.w, .5 * c.w + a, .5 * c.w + b, W.f.x);
}
fn inY(c: Cell, y: f32, a: f32, b: f32) -> f32 {
  if (c.k < 0.) { return cov(y, a, b, W.f.y); }
  return covRep(y, BB.dims.z, a, b, W.f.y);
}
fn archTop(x: f32, o: Open, rise: f32) -> f32 {
  if (rise <= .001) { return o.y1; }
  let t = min(abs(x), o.hw);
  if (has(FLAG_POINTED)) { return o.y1 - rise * pow(t / o.hw, 1.45); }
  let R = (o.hw * o.hw + rise * rise) / (2. * rise);
  return o.y1 - R + sqrt(max(R * R - t * t, 0.));
}
fn openShare(c: Cell, p: vec2f, rise: f32) -> f32 {
  return inX(c, p.x, -c.o.hw, c.o.hw) * inY(c, p.y, c.o.y0, archTop(p.x, c.o, rise));
}
fn endless(c: Cell) -> bool { return c.o.hw > .499 * c.w; }  // ribbon windows have no side reveals
// Rooms do not know about windows: homes have one per bay or two, offices are cut up or open for many bays, flats are
// about four metres wide.
fn roomOf(g: Grid, c: Cell, kind: u32, span: f32) -> Room {
  let fl = u32(i32(c.k) + 1);
  let bays = max(1., floor(span / g.w + .5));
  let j = floor(c.i / bays);
  let id = hash2U(W.seed ^ (W.id * 97u), u32(i32(j)) * 1024u + fl);
  let h = select(BB.dims.z, g.g, c.k < 0.) - select(.32, .7, kind == INSIDE_OFFICE);
  // who switches together: a floor of offices, a household, a flat of two rooms, one hotel room
  var block = hash2U(W.seed, fl);
  let use_ = BB.ids.z;
  if (use_ == USE_HOUSE) {
    block = W.seed;
  } else if (use_ < USE_HOUSE || use_ == USE_HOTEL) {
    block = hash2U(W.seed ^ (W.id * 71u), u32(i32(floor(j * select(.5, 1., use_ == USE_HOTEL)))) * 1024u + fl);
  }
  return Room(g.m + j * bays * g.w + .05, g.m + min((j + 1.) * bays, max(g.n, 1.)) * g.w - .05, h,
    XX.inside.w * (.65 + .5 * rnd(id, 8u)), id, block);
}
fn homeSpan(g: Grid) -> f32 { return select(1., 2., g.w < 2.2) * g.w; }
// cellular floors, tenants, open plan
fn officeSpan(c: Cell) -> f32 {
  return 4.5 * exp2(floor(rnd(hash2U(W.seed, u32(i32(c.k) + 4)), 2u) * 3.));
}
fn bayJob(g: Grid, c: Cell, d: vec2f, rise: f32, drip: f32, inside: u32) {
  J.kind = JOB_BAY;
  J.c = c;
  J.d = d;
  J.rise = rise;
  J.drip = drip;
  J.inside = inside;
  J.deep = BB.bay.w;
  J.room = roomOf(g, c, inside, select(homeSpan(g), officeSpan(c), inside == INSIDE_OFFICE));
}

// coverage of frame and bars, position inside the pane -1..1, pane number
struct Sash { bar: f32, pane: vec2f, id: u32 }
fn sashAt(q: vec2f, o: Open, rise: f32, nx: f32, ny: f32, bar: f32, border: f32) -> Sash {
  let s = vec2f(2. * o.hw / nx, (o.y1 - o.y0) / ny);
  let e = q - vec2f(-o.hw, o.y0);
  let top = archTop(q.x, o, rise);
  var b = 1. - cov(q.x, -o.hw + border, o.hw - border, W.f.x) * cov(q.y, o.y0 + border * 1.25, top - border, W.f.y);
  let post = select(bar, bar + .075, u32(XX.sash.w) == SASH_HUNG && nx < 3.);  // paired sashes meet on a box mullion
  if (nx > 1.) { b = max(b, covRep(e.x + .5 * post, s.x, 0., post, W.f.x)); }
  if (ny > 1.) { b = max(b, covRep(e.y + .5 * bar, s.y, 0., bar, W.f.y)); }
  let c = clamp(floor(e / s), vec2f(0.), vec2f(nx, ny) - 1.);
  return Sash(b, (e / s - c) * 2. - 1., u32(c.x + c.y * 16.));
}
// What is seen through an opening. p = position on the plane it is cut into, deep = depth of the glass behind that
// plane, lit0 = sun that reaches the plane. Covers the rest of the pixel.
fn window(c: Cell, p: vec2f, deep: f32, lit0: f32, rise: f32, room: Room, inside: u32) {
  let o = c.o;
  let a = W.a;
  let r = deep;
  let q = p + a * r;
  let hw = select(o.hw, 1e3, endless(c));
  let sideTop = archTop(p.x, o, rise);
  let y0 = o.y0 + max(0., -a.y * r);
  let y1 = min(sideTop, archTop(q.x, o, rise) - a.y * r);
  var back = inY(c, p.y, y0, y1);
  if (!endless(c)) { back *= inX(c, p.x, -hw + max(0., -a.x * r), hw - max(0., a.x * r)); }
  back = min(back / max(openShare(c, p, rise), 1e-3), 1.);
  let s2 = q + W.sun * r;
  let soft = W.f + W.soft * r;
  var lit = lit0 * f32(W.sunN > 0.) * cov(s2.y, o.y0, archTop(s2.x, o, rise), soft.y);
  if (!endless(c)) { lit *= cov(s2.x, -hw, hw, soft.x); }
  if (back > 0.) {
    let s = sashAt(p + a * max(r - .035, 0.), o, rise, XX.sash.x, XX.sash.y, XX.sash.z, XX.frame.w);
    var l = frameLook();
    l.col *= .9 + .2 * rnd(c.id, 61u);
    paint(back * s.bar, l, q, FACE, .85, lit, 9.);
    if (open()) {
      let mirror = q + a * r;
      let sky = mix(.35, 1., cov(mirror.y, o.y0, sideTop, soft.y + .2) *
        select(cov(mirror.x, -hw, hw, soft.x + .2), 1., endless(c)));
      glaze(back, vec2f(c.c + q.x, q.y), vec4f(c.c - o.hw, c.c + o.hw, o.y0, o.y1), room, inside, c.id,
        c.id ^ (s.id * 131u + 1u), s.pane, lit, sky);
    }
  }
  if (!open() || r < .01) { return; }
  // reveal: which side did the ray run into, and how deep?
  let e = vec2f(select(-hw, hw, a.x > 0.), select(o.y0, sideTop, a.y > 0.)) - p;
  let t = e / a;
  let d = clamp(min(t.x, t.y), 0., r);
  let h = p + a * d;
  let sd = h + W.sun * d;
  var l = wallLook();
  var at = vec2f(c.c + hw + d, c.v0 + h.y);
  var n = vec3f(-sign(a.x), 0., 0.);
  var ao = 1. - .5 * d / r;
  var sun = lit0 * cov(sd.y, o.y0, sideTop, soft.y);
  if (t.x >= t.y) {
    at = vec2f(c.c + h.x, c.v0 + o.y1 + d);
    n = vec3f(0., -1., 0.);
    ao = .55;
    sun = 0.;
    if (a.y < 0.) {
      l = either(dressLook(), SNOW, frame.weather.z > .25);
      n.y = 1.;
      ao = .75;
      sun = lit0 * cov(sd.x, -hw, hw, soft.x);
    }
  }
  paint(1., l, at, n, ao, sun, 9.);
}
// A house, flat or side door in its opening: painted leaf with panels, some glazing, a transom light above. Overhead
// doors of garages use the same reveal.
fn door(c: Cell, p: vec2f, deep: f32, lit0: f32, room: Room, inside: u32) {
  let o = c.o;
  let a = W.a;
  let q = p + a * deep;
  let h = hash2f(W.seed ^ (W.id * 77u), 63u);
  let f = W.f;
  let garage = o.kind == OPEN_GARAGE;
  let leaf = select(min(o.y1, o.y0 + 2.08), o.y1 + 9., garage);
  let bw = .07;
  let back = min(inX(c, p.x, -o.hw + max(0., -a.x * deep), o.hw - max(0., a.x * deep)) *
    inY(c, p.y, o.y0, o.y1 - max(0., a.y * deep)) / max(openShare(c, p, 0.), 1e-3), 1.);
  let lit = lit0 * cov(q.x + W.sun.x * deep, -o.hw, o.hw, f.x + .02) *
    cov(q.y + W.sun.y * deep, o.y0, o.y1, f.y + .02) * f32(W.sunN > 0.);
  let border = max(1. - cov2(q, vec2f(-o.hw + bw, o.y0), vec2f(o.hw - bw, o.y1 - .06), f),
    cov(q.y, leaf, leaf + .07, f.y));
  paint(back * border, frameLook(), q, FACE, .85, lit, 9.);
  let y = q.y - o.y0;
  var l = Look(SKIN_PLAIN, vec3f(0.), .42, 0.);
  var n = FACE;
  var ao = 1.;
  if (garage) {  // panels, sometimes ribbed steel
    let row = .53;
    let j = covRep(y, row, 0., .018, f.y);
    let id = c.id;
    l.col = XX.accent.rgb * (.9 + .2 * rnd(id, 5u)) * (.8 + .3 * noise(q + 3.3, vec2f(.3, .2)).x) *
      mix(1., .72, sat(1. - y * 1.6));
    l.rough = .5;
    if (has(FLAG_GRAFFITI)) {
      let g = graffiti(vec2f(W.u, y), W.seed ^ W.id, .7);
      l.col = mix(l.col, g.rgb, g.a);
    }
    if (rnd(id, 6u) > .5) {
      let k = covRep(y, .085, 0., .03, f.y);
      l.col *= 1. - .3 * k;
      n = vec3f(0., (k - .5) * .3, 1.);
    } else {
      let px = covRep(q.x + o.hw, o.hw * .5, .1, o.hw * .5 - .1, f.x);
      let py = covRep(y, row, .09, row - .08, f.y);
      l.col *= 1. - .16 * (1. - px * py) - .4 * j;
    }
    paint(back, l, q, n, ao, lit, 9.);
  } else {
    l.col = mix(mix(vec3f(.05, .052, .06), vec3f(.27, .035, .03), f32(h.x > .45)),
      mix(vec3f(.05, .11, .085), vec3f(.16, .085, .045), f32(h.y > .5)), f32(h.x > .68));
    let x = q.x / (o.hw - bw);
    let col = abs(abs(x) - .5) * (o.hw - bw);
    let lower = cov(y, .22, .85, f.y);
    let upper = cov(y, 1., 1.92, f.y);
    let pan = sat((.5 * (o.hw - bw) - .09 - col) / f.x + .5);
    ao = 1. - .14 * (1. - pan) * (lower + upper);
    l.col *= 1. - .3 * pan * lower * covRep(y, .63, 0., .03, f.y);
    let knob = cov2(q - vec2f(o.hw - .17, o.y0 + 1.), vec2f(-.025, -.06), vec2f(.025, .06), f);
    l.col = mix(l.col, vec3f(.45, .36, .2), knob);
    l.rough = mix(l.rough, .25, knob);
    let pane = max(cov(q.y, leaf + .07, o.y1 - .06, f.y), pan * upper * f32(h.y > .38) * f32(q.y < leaf));
    paint(back * (1. - pane), l, q, n, ao, lit, 9.);
    if (open()) {
      glaze(back, vec2f(c.c + q.x, q.y), vec4f(c.c - o.hw, c.c + o.hw, o.y0, o.y1), room, inside, c.id, c.id,
        vec2f(x, 0.), lit, .8);
    }
  }
  paint(1., wallLook(), vec2f(c.c + o.hw + abs(q.x), W.v), vec3f(-sign(a.x), 0., 0.), .55, lit0 * .4, 9.);
}
// Sill and hood mould: the parts of a window's dressing that stand proud of the wall.
fn dressing(c: Cell) {
  let o = c.o;
  let sh = XX.arch.y;
  let lh = XX.arch.z;
  let ov = XX.arch.w;
  if (c.on < .5 || o.kind != OPEN_WINDOW || W.fp > .4) { return; }
  let p = XX.shape.x;
  let s = dressLook();
  if (sh > 0.) { trim(c.x, c.y, -o.hw - ov, o.hw + ov, o.y0 - sh, o.y0, p, s); }
  if (W.side) { return; }
  if (lh > 0. && has(FLAG_HOOD) && c.k >= 0.) {
    let l = trimLook();
    trim(c.x, c.y, -o.hw - ov, o.hw + ov, o.y1 + lh * .6, o.y1 + lh, p * 1.8, l);
    trim(c.x, c.y, -o.hw - ov * .4, o.hw + ov * .4, o.y1 + lh * .3, o.y1 + lh * .6, p, l);
  }
  if (has(FLAG_KEYSTONE) && c.k >= 0. && W.fp < .1) {
    let hw = .11 + .035 * (c.y - o.y1) / max(lh, .1);
    trim(c.x, c.y, -hw, hw, o.y1 - .03, o.y1 + lh * 1.12, p * 1.4, s);
  }
}
// The wall around the openings, with lintels, soldier courses or arches. p = position on the wall plane being drawn,
// op = share of the pixel that is opening
fn wallAround(c: Cell, p: vec2f, rise: f32, op: f32, drip: f32) {
  // also where somebody stood on the neighbour's roof
  if (op >= .996) { return; }
  let o = c.o;
  let at = vec2f(c.c, c.v0) + p;
  let foot = select(0., W.bot, W.bot > 2.);
  if (W.side && W.v < foot + 2.6 && has(FLAG_GRAFFITI)) {
    let g = graffiti(at - vec2f(0., foot), W.seed ^ W.id, .45);
    paint(g.a * (1. - op), Look(SKIN_PLAIN, g.rgb, .5, 0.), at, FACE, 1., W.shade, 9.);
  }
  let lh = XX.arch.z;
  var ring = 0.;
  let top = archTop(p.x, o, rise);
  let ov = select(XX.arch.w, .02, rise > .001 || W.side);
  if (c.on > 0. && lh > 0. && o.kind == OPEN_WINDOW && (W.side || !has(FLAG_HOOD)) && !endless(c)) {
    ring = inX(c, p.x, -o.hw - ov, o.hw + ov) * inY(c, p.y, top - .5 * W.f.y, top + lh) * c.on;
  }
  let below = select(9., o.y0 - XX.arch.y - p.y,
    c.on > .5 && o.kind == OPEN_WINDOW && p.y < o.y0 && abs(p.x) < o.hw + .2);
  let wl = wallLook();
  if (ring > .004) {
    var l = dressLook();
    var q = at;
    let bricks = wl.skin <= SKIN_BRICK_PAINTED;
    let two = has(FLAG_CONTRAST_ARCH) && !W.side;
    // voussoirs: bricks on end
    if (W.side && !bricks) {
      l = wl;
    } else if (bricks && (rise > .001 || two || W.side) && !has(FLAG_KEYSTONE)) {
      q = vec2f((p.y - top) + .002, p.x * (1. + (p.y - top) * .8));
      l = Look(wl.skin, select(wl.col * .95, XX.accent.rgb, two), .8, 0.);
    }
    else if (has(FLAG_ROUGH_LINTEL)) {
      l.skin = SKIN_ROCK;
    }
    let k = (1. - op) * ring;
    paint(k, l, q, FACE, 1., W.shade, 9.);
    if (k < .996) {
      paint((1. - op) * (1. - ring) / (1. - k), wl, at, FACE, 1., W.shade, min(drip, below));
    }
  } else {
    paint(1. - op, wl, at, FACE, 1., W.shade, min(drip, below));
  }
}
// Bays recessed between piers: draws the pier fronts and flanks, leaves the panel ds behind the wall for the caller.
// Returns the shift of the view on the panel plane.
fn slot(c: Cell, sw: f32, ds: f32, vb: f32, vt: f32, l: Look, drip: f32) -> vec2f {
  let d = W.a * ds;
  let at = vec2f(W.u, W.v);
  let in0 = inX(c, c.x, -sw, sw) * cov(W.v, vb, vt, W.f.y);
  paint(1. - in0, l, at, FACE, 1., W.shade, drip);
  if (!open()) { return d; }
  let thru = min(inX(c, c.x, -sw + max(0., -d.x), sw - max(0., d.x)) *
    cov(W.v, vb + max(0., -d.y), vt - max(0., d.y), W.f.y) / max(in0, 1e-3), 1.);
  if (thru < 1.) {
    let up = W.v + d.y > vt;
    paint(1. - thru, l, at, select(vec3f(-sign(d.x), 0., 0.), vec3f(0., -1., 0.), up), .7, W.shade * f32(!up), 9.);
  }
  let q = vec2f(c.x, W.v) + d + W.sun * ds;
  let soft = W.f + W.soft * ds;
  W.shade *= inX(c, q.x, -sw, sw) * cov(q.y, vb, vt, soft.y);
  return d;
}
// Projecting crown of a wall: fascia, brackets or corbelling, coping.
fn cornice(y0: f32, h: f32) {
  if (has(FLAG_KIT_CORNICE) && W.kind == KIND_STREET) { return; }
  let pc = XX.shape.y;
  let reach = pc * max(abs(W.a.y), abs(W.sun.y)) + W.f.y + .1;
  if (h <= 0. || pc <= 0. || W.v < y0 - reach) { return; }
  let v = W.v;
  var l = trimLook();
  let f = W.fp;
  ledge(v, y0 + h * .74, y0 + h * .97, pc, l);
  ledge(v, y0 + h * .58, y0 + h * .74, pc * .62, l);
  if (f < .3 && has(FLAG_BRACKET | FLAG_CORBEL)) {
    let bracket = has(FLAG_BRACKET);
    let s = select(.42, .7, bracket);
    let bw = select(.105, .085, bracket);
    let x = (fract(W.u / s) - .5) * s;
    if (!bracket) {
      l = wallLook();
      l.col *= .92;
    }
    // a carved bracket: the head carries the ledge, the foot runs back into the wall
    trim(x, v, -bw, bw, y0 + h * .36, y0 + h * .58, pc * select(.4, .84, bracket), l);
    if (bracket) { trim(x, v, -bw * .8, bw * .8, y0 + h * .06, y0 + h * .36, pc * .42, l); }
  } else {
    W.shade *= mix(1., .8, cov(v, y0 + h * .1, y0 + h * .58, W.f.y));
  }
  if (has(FLAG_BANDS)) { ledge(v, y0, y0 + .09, pc * .3, l); }
}
// Gable triangle above the eaves (kind 0): W.bot = eaves, W.top = apex. Shingles or brick, attic window, bargeboards
// along the rake.
fn gable() {
  // distance from the rake
  let h = max(W.top - W.bot, .3);
  let y = W.v - W.bot;
  let half = .5 * W.len;
  let x = W.u - half;
  let slope = h / half;
  let edge = (half * (1. - y / h) - abs(x)) * slope / sqrt(1. + slope * slope);
  let deco = has(FLAG_GABLE_TRIM) && !W.side;
  var l = trimLook();
  if (deco) {
    paint(cov(edge, -1., .24, W.f.y), l, vec2f(edge, W.u), FACE, 1., 1., 9.);
    W.shade *= mix(1., .35, cov(edge, .24, .24 + .16 * max(W.sun.y, 0.), W.f.y + .03));
    l.col *= .85;
    ledge(y, 0., .16, .1, l);
  }
  if (!open()) { return; }
  let wy0 = h * .22 + .15;
  let whw = min(.42, half * .24);
  let wy1 = min(wy0 + 1.15, h * (1. - (whw + .28) / half));
  let fits = wy1 > wy0 + .45 && W.len > 2.4 && (!W.side || rnd(W.seed, 98u) < .35);
  let rise = select(0., whw * .8, has(FLAG_ARCH_GROUND | FLAG_ARCH_UPPER));
  let o = Open(select(OPEN_NONE, OPEN_WINDOW, fits), whw, wy0, wy1);
  let op = f32(fits) * cov(x, -whw, whw, W.f.x) * cov(y, wy0, archTop(x, o, rise), W.f.y);
  let casing = f32(fits) * cov(x, -whw - .09, whw + .09, W.f.x) * cov(y, wy0 - .09, archTop(x, o, rise) + .1, W.f.y);
  paint(casing * (1. - op), l, vec2f(x, y), FACE, 1., W.shade, 9.);
  var c: Cell;
  c.o = o;
  c.w = W.len;
  c.c = half;
  c.v0 = W.bot;
  c.k = -1.;
  c.x = x;
  c.y = y;
  c.id = hash2U(W.seed, 4242u);
  c.on = f32(fits);
  J.kind = JOB_PANEL;
  J.c = c;
  J.rise = rise;
  J.inside = INSIDE_HOME;
  J.deep = .1;
  J.fill = wallLook();
  J.room = Room(half - 1.6, half + 1.6, h * .8, 3.5, hash2U(W.seed, 99u), 0u);
  if (deco && XX.ids.y <= SKIN_BRICK_PAINTED) {
    J.fill = Look(SKIN_SHINGLE, mix(XX.accent.rgb * .7, BB.trimTint.rgb * .8, .5), .85, 0.);
  }
}
fn tail(g: Grid) {
  if (J.kind == JOB_LOBBY && open()) { lobby(g, J.c); }  // may turn into a plain bay on side walls
  if (J.kind < JOB_BAY || J.kind > JOB_PANEL || !open()) { return; }
  let c = J.c;
  let p = vec2f(c.x, c.y) + J.d;
  if (J.kind == JOB_BAY && all(J.d == vec2f(0.))) { dressing(c); }
  let op = openShare(c, p, J.rise) * c.on;
  if (J.kind == JOB_BAY) {
    wallAround(c, p, J.rise, op, J.drip);
  } else {
    paint(1. - op, J.fill, vec2f(c.c, c.v0) + p, FACE, .92, W.shade, J.drip);
  }
  if (op <= .004 || !open()) { return; }
  // bricked up long ago
  if (W.side && c.o.kind == OPEN_WINDOW && has(FLAG_OLD_GLASS) && rnd(c.id, 73u) < .22) {
    var l = wallLook();
    l.col *= mix(vec3f(.78, .8, .84), vec3f(1.2, 1.06, .94), rnd(c.id, 74u));
    paint(1., l, vec2f(c.c, c.v0 + .031) + p, FACE, .85, W.shade, max(c.o.y1 - p.y, 0.));
    return;
  }
  if (c.o.kind == OPEN_DOOR || c.o.kind == OPEN_GARAGE) {
    door(c, p, select(BB.bay.w + .12, .16, c.o.kind == OPEN_GARAGE), W.shade, J.room, J.inside);
  } else {
    window(c, p, J.deep, W.shade, J.rise, J.room, J.inside);
  }
}
