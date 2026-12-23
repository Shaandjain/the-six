// ---- ground floors that are not shops: lobbies of towers, service walls, basement windows
// a cell that is n bays wide (n is adjusted so that whole cells fill the wall), with its own opening
fn wide(g: Grid, c: Cell, n: f32, o: Open) -> Cell {
  var L = c;
  let m = max(1., floor(g.n / max(n, 1.) + .5));
  L.w = g.n * g.w / m;
  L.i = floor((W.u - g.m) / L.w);
  L.c = g.m + (L.i + .5) * L.w;
  L.x = W.u - L.c;
  L.o = o;
  L.on = f32(L.i >= 0. && L.i < m && o.kind != OPEN_NONE);
  L.id = hash2U(W.seed ^ (W.id * 5119u), u32(i32(L.i)) * 8192u + u32(i32(c.k) + 1));
  return L;
}
// side and rear of big buildings: concrete or brick, steel doors, louvres, loading docks
fn serviceWall(g: Grid, c: Cell) {
  var q = wide(g, c, ceil(4.6 / max(g.w, .1)), Open(OPEN_WINDOW, min(1.5, .3 * g.n * g.w), .3, min(2.7, g.g - .7)));
  let t = rnd(q.id, 81u);
  J.d = vec2f(0.);
  J.rise = 0.;
  J.drip = g.g - W.v;
  J.inside = INSIDE_DARK;
  J.kind = JOB_BAY;
  if (t > .55 || q.on < .5 || g.n < 1.) {
    q.on = 0.;
  } else if (t < .18) {
    q.o = Open(OPEN_GARAGE, min(q.o.hw, 1.7), 0., min(3.4, g.g - .5));
  } else if (t < .32) {
    q.o = Open(OPEN_DOOR, .5, 0., 2.1);
  }
  else {
    let k = covRep(W.v, .1, 0., .05, W.f.y);
    let op = openShare(q, vec2f(q.x, W.v), 0.);
    paint(op, Look(SKIN_PLAIN, (XX.frame.rgb * 1.1 + .02) * (1. - .55 * k), .55, 0.), vec2f(0.),
      vec3f(0., .5 * (1. - k), 1.), .8, W.shade, 9.);
    q.o.kind = OPEN_NONE;
    q.on = 0.;
  }
  J.c = q;
  J.room.d = 0.;
}
// Lobby of a tower or office: columns in the wall plane, tall glass set back behind them, doors in the middle bay, a
// lit room.
fn lobby(g: Grid, c: Cell) {
  let G = g.g;
  if (W.kind != KIND_STREET || g.n < 1. || G < 2.6) {
    serviceWall(g, c);
    return;
  }
  let deep = select(.32, 1.7, rnd(W.seed, 31u) < .4 && G > 5.);
  let span = select(5.4, 7.2, G > 6.);
  var L = wide(g, c, max(1., floor(span / g.w + .5)), Open(OPEN_LOBBY, 0., 0., 0.));
  let col = min(.42, .1 * L.w);
  let head = G - .75;
  L.o = Open(OPEN_LOBBY, .5 * L.w - col, 0., head);
  var l = wallLook();
  if (BB.ids.x == FAM_CURTAIN) {
    l = Look(SKIN_STONE_PANEL, mix(XX.frame.rgb, vec3f(.2, .19, .18), .5), .35, .3);
  }
  // canopy line above the entrance
  ledge(W.v, head + .12, head + .3, .12, Look(SKIN_PLAIN, XX.frame.rgb, .4, 0.));
  if (!open()) { return; }
  let d = slot(L, L.o.hw, deep, -2., head, l, 9.);
  if (!open()) { return; }
  let p = vec2f(L.x, W.v) + d;
  let nx = max(1., floor(2. * L.o.hw / 1.55 + .5));
  let entry = L.i == floor(floor(g.n * g.w / L.w + .5) * .5);
  let bar = .055;
  let s = 2. * L.o.hw / nx;
  let e = p.x + L.o.hw;
  let tr = 2.45;
  var fr = max(max(covRep(e + .5 * bar, s, 0., bar, W.f.x), cov(p.y, tr, tr + bar, W.f.y)),
    max(cov(p.y, -2., .12, W.f.y), cov(p.y, head - .06, head + 1., W.f.y)));
  if (entry && p.y < tr) {
    let j = floor(e / s);
    if (abs(j + .5 - nx * .5) < 1.6) {
      let x = e - (j + .5) * s;
      fr = max(fr, max(cov(abs(x), 0., .035, W.f.x), cov(p.y, .95, 1.03, W.f.y) * .9));
    }
  }
  paint(fr, metalMat(XX.frame.rgb * 1.1, .35), p, FACE, .9, W.shade, 9.);
  if (!open()) { return; }
  let id = hash2U(W.seed, 313u);
  let pid = hash2U(id, u32(i32(floor(e / s) + L.i * 32.)));
  glaze(1., vec2f(L.c + p.x, p.y), vec4f(L.c - L.o.hw, L.c + L.o.hw, 0., head),
    Room(-2., W.len + 2., head, 10., id, 1u), INSIDE_LOBBY, pid, pid, vec2f(fract(e / s) * 2. - 1., (p.y - 1.4) / 1.4),
    W.shade, .85);
}
// Foundation of a house or warehouse, with the little windows of the basement in it. top = where the wall above starts
fn foundation(c: Cell, top: f32, l: Look) {
  if (W.v > top + W.f.y) { return; }
  let at = vec2f(W.u, W.v);
  let k0 = cov(W.v, -2., top, W.f.y);
  if (top > .42 && W.fp < .06 && c.on > .5 && c.o.kind != OPEN_DOOR && c.o.kind != OPEN_GARAGE) {
    let hw = min(.36, c.o.hw);
    let y0 = max(.08, top - .42);
    let y1 = top - .06;
    let k = cov2(vec2f(c.x, W.v), vec2f(-hw, y0), vec2f(hw, y1), W.f);
    let in_ = cov2(vec2f(c.x, W.v), vec2f(-hw + .05, y0 + .05), vec2f(hw - .05, y1 - .05), W.f) *
      (1. - cov(c.x, -.02, .02, W.f.x));
    paint(k * (1. - in_), frameLook(), at, FACE, .85, W.shade, 9.);
    if (k > 0.) {
      var m = matte(vec3f(.02), .08);
      m.f0 = .06;
      lay(k, m);
    }
  }
  paint(k0, l, at, FACE, 1., W.shade, 9.);
}
