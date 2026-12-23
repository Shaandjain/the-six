// Condos and apartment slabs: window wall between exposed slab edges, or brick with sliding doors, balconies in front,
// masonry podium below.
const FLAT = 3.8;  // width of a room; two of them make a flat
fn windowWall(g: Grid, c: Cell) {
  let F = BB.dims.z;
  let y = c.y;
  let f = W.f;
  let at = vec2f(W.u, W.v);
  let edge = XX.balcony.w;
  ledge(y, F - edge, F, .03, trimLook());
  if (!open()) { return; }
  // the plan repeats on every floor, so panel types run up the tower in columns
  let col = hash2U(W.seed ^ (W.id * 389u), u32(i32(c.i)));
  let t = rnd(col, 3u);
  let mw = XX.frame.w;
  let x = c.x;
  let solid = t > .92;
  let low = t < .22 * XX.balcony.z;
  let vent = t > .3 && t < .56;
  let y0 = .06;
  let y1 = F - edge - .05;
  let sill = select(y0, .82, low || vent);
  // end of the wall between two flats
  let unit = 2. * max(1., floor(FLAT / g.w + .5)) * g.w;
  paint(covRep(W.u - g.m + .15, unit, 0., .3, f.x), Look(SKIN_PLAIN, XX.accent.rgb, .4, .2), at, FACE, 1., W.shade, 9.);
  if (!open()) { return; }
  let yr = max(max(cov(y, -1., y0, f.y), cov(y, y1, F, f.y)), cov(y, sill - .03, sill + .03, f.y) * f32(sill > .5));
  paint(max(covRep(x + .5 * c.w + .5 * mw, c.w, 0., mw, f.x), yr), frameLook(), at, FACE, 1., W.shade, 9.);
  if (!open()) { return; }
  let opaque = sat(select(0., 1. - cov(y, sill, F, f.y), low) + f32(solid));
  if (opaque > 0.) {
    var q = matte(XX.accent.rgb * (.92 + .16 * rnd(col, 5u)), XX.accent.w);
    q.f0 = .08;
    q.n = paneNormal(col ^ 3u, vec2f(0.), at);
    q.sun = W.shade;
    lay(opaque, q);
    if (!open()) { return; }
  }
  if (vent && y < sill) {
    paint(1. - cov2(vec2f(x, y), vec2f(-.5 * c.w + mw, y0 + .05), vec2f(.5 * c.w - mw, sill - .08), f), frameLook(),
      at, FACE, 1., W.shade, 9.);
  }
  glaze(1., vec2f(W.u, y), vec4f(c.c - .5 * c.w, c.c + .5 * c.w, y0, y1), roomOf(g, c, INSIDE_HOME, FLAT), INSIDE_HOME,
    c.id, hash2U(c.id, u32(y > sill)), vec2f(x / (.5 * c.w), (y - 1.4) / 1.3), W.shade, 1.);
}
fn famCondo(g: Grid) {
  let c = cellOf(g);
  let F = BB.dims.z;
  let pod = XX.grid.w;
  let podium = pod > 0. && (W.v < pod || W.top < pod + 4.);
  let at = vec2f(W.u, W.v);
  let topv = g.g + g.nf * F;
  if (!podium && W.kind != KIND_PARTY) { balconies(g); }
  if (!open()) { return; }
  if (g.n < 1.) {
    paint(1., wallLook(), at, FACE, 1., W.shade, W.top - W.v);
    return;
  }
  if (W.v > topv) {  // roof screen: glazed or metal, lit at night on many towers
    let s = covRep(W.u - g.m, 1.5, 0., .06, W.f.x);
    var m = matte(mix(XX.accent.rgb, XX.frame.rgb, s), .3);
    m.f0 = .08;
    m.sun = W.shade;
    if (has(FLAG_CROWN) && !podium) {
      m.emi = kelvin(5200.) * (.8 * (1. - s) * (1.25 - .6 * sat((W.v - topv) / max(W.top - topv, .5))) *
        frame.night.z * litOne(USE_SIGN, rnd(W.seed, 71u)));
    }
    lay(1., m);
    return;
  }
  if (c.k < 0. && g.k0 < 0.) {
    J.kind = JOB_LOBBY;
    J.c = c;
    return;
  }
  J.room = roomOf(g, c, INSIDE_HOME, FLAT);
  J.inside = INSIDE_HOME;
  J.drip = 9.;
  J.rise = 0.;
  J.d = vec2f(0.);
  J.c = c;
  if (podium) {  // brick or stone boxes with wide windows, one opening for about three metres of wall
    var L = wide(g, c, max(1., floor(3.4 / g.w + .5)), Open(OPEN_WINDOW, 0., .5, F - .55));
    L.o.hw = .5 * L.w - .5 * XX.shape.w;
    J.d = slot(L, L.o.hw + .12, .09, max(W.bot, g.g + .1), min(pod, topv) - .35, wallLook(), 9.);
    J.kind = JOB_PANEL;
    J.fill = wallLook();
    J.deep = .14;
    J.c = L;
    return;
  }
  if (has(FLAG_WINDOW_WALL)) {
    windowWall(g, c);
    return;
  }
  if (has(FLAG_FRAME_GRID)) {  // a light grid of frames two storeys high, dark glazing set back inside
    let F2 = F * 2.;
    let k2 = floor((W.v - g.g) / F2);
    var L = c;
    L.o.hw = .5 * c.w - .2;
    J.d = slot(L, L.o.hw, .3, max(W.bot, g.g + k2 * F2 + .15), min(g.g + (k2 + 1.) * F2 - .15, W.top - .3), wallLook(),
      9.);
    L.o.y0 = .06;
    L.o.y1 = F - .3;
    J.kind = JOB_PANEL;
    J.fill = Look(SKIN_PLAIN, XX.accent.rgb, .4, 0.);
    J.deep = .06;
    J.c = L;
    return;
  }
  // masonry slab: windows, and a full-height sliding door behind every balcony
  var L = c;
  let s = balconyAt(BB, g, W.kind, W.id, c.i, XX.grid.z, has(FLAG_LONG_BALCONY));
  if (s.y > s.x && c.k >= 1. && (i32(c.i - s.x) % 2) == 0) { L.o.y0 = .08; }
  J.kind = JOB_BAY;
  J.c = L;
  J.deep = BB.bay.w;
  let op = openShare(L, vec2f(c.x, c.y), 0.) * L.on;
  paint((1. - op) * covRep(c.y, F, F - XX.balcony.w, F, W.f.y) * .8, trimLook(), at, FACE, 1., W.shade, 9.);
}
