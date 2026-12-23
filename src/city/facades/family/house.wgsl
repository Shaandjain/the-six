// Houses: raised foundation, bands, arches in a second brick, wooden eaves, decorated gables.
fn famHouse(g: Grid) {
  if (W.kind == KIND_PLAIN) {
    gable();
    return;
  }
  let front = W.kind == KIND_STREET;
  let c = cellOf(g);
  let lift = XX.grid.x;
  let eave = XX.shape.y;
  let t = trimLook();
  if (front && eave > .2) {
    cornice(W.top - .5, .5);
  } else {
    ledge(W.v, W.top - .2, W.top, .05, t);
  }
  if (lift > .3 && open()) {
    ledge(W.v, lift - .1, lift, .04, t);
    foundation(c, lift - .1, Look(select(SKIN_RUBBLE, SKIN_STUCCO, rnd(W.seed, 14u) > .6), vec3f(.27, .245, .21), .9,
      0.));
  }
  if (front && has(FLAG_BANDS) && open() && c.k >= 0.) {
    ledge(c.y, -.13, .07, .02, either(dressLook(), Look(SKIN_BRICK, XX.accent.rgb, .8, 0.), XX.ids.y == SKIN_BRICK));
  }
  let grand = c.k < 0. && has(FLAG_ARCH_GROUND) && c.o.kind == OPEN_WINDOW;
  let arched = grand || (c.k >= 0. && (has(FLAG_ARCH_UPPER) || (has(FLAG_ARCH_TOP) && c.k == g.nf - 1.)));
  bayJob(g, c, vec2f(0.), select(0., c.o.hw * min(XX.arch.x, 1.), arched), W.top - W.v, u32(XX.inside.x));
}
