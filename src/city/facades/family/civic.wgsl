// Banks, colleges, schools, churches: stone or brick with stone dressing, quoins, pilasters, tall windows, strong
// cornices.
fn famCivic(g: Grid) {
  if (W.kind == KIND_PLAIN) {
    gable();
    return;
  }
  let front = W.kind == KIND_STREET;
  let P = BB.misc.y;
  let c = cellOf(g);
  let lift = XX.grid.x;
  let t = trimLook();
  let pointed = has(FLAG_POINTED);
  if ((front || W.kind == KIND_FLANK) && P > .3) {
    let h = min(P * .75, 1.3);
    cornice(W.top - h - max(P - h, 0.), h);
    ledge(W.v, W.top - .12, W.top, .06, t);
  } else {
    ledge(W.v, W.top - .22, W.top, XX.shape.y, t);
  }
  if (!open()) { return; }
  let s = dressLook();
  if (lift > .3) {
    ledge(W.v, lift - .18, lift, .07, s);
    foundation(c, lift - .18, Look(SKIN_ASHLAR, s.col * .82, .8, 0.));
  }
  if (has(FLAG_QUOINS) && open() && W.fp < .4) {
    let r = floor(W.v / .42);
    let e = ends(select(.34, .56, (i32(r) & 1) == 0));
    trim(e.x, W.v - r * .42, e.y, e.z, .012, .408, .02, s);
  }
  if (has(FLAG_BANDS) && open()) { ledge(c.y, -.16, .1, select(.05, .12, abs(W.v - g.g) < 1.), s); }
  if (has(FLAG_PIERS) && open() && g.n > 0.) {  // pilasters, or buttresses with a sloped top on churches
    let pw = min(XX.shape.w, g.w - 2. * c.o.hw - .1);
    let x = fract((W.u - g.m) / g.w + .5) * g.w - .5 * g.w;
    let top = select(W.top - P - .02, W.top * .82, pointed);
    let y0 = select(g.g, lift, pointed);
    let p = max(XX.shape.x, .08);
    if (!pointed) {
      ledge(W.v, y0 - .24, y0, p + .07, s);
      trim(x, W.v, -.5 * pw - .05, .5 * pw + .05, top - .34, top, p + .05, s);
      trim(x, W.v, -.5 * pw - .05, .5 * pw + .05, y0, y0 + .28, p + .04, s);
    }
    trim(x, W.v, -.5 * pw, .5 * pw, y0, top, p, wallLook());
  }
  let ground = c.k < 0.;
  let arched = select(has(FLAG_ARCH_UPPER) || (has(FLAG_ARCH_TOP) && c.k == g.nf - 1.),
    has(FLAG_ARCH_GROUND) && c.o.kind == OPEN_WINDOW, ground);
  bayJob(g, c, vec2f(0.), select(0., c.o.hw * XX.arch.x, arched), 9., u32(XX.inside.x));
}
