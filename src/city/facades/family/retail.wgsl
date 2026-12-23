// Main-street rows: two to four storeys of brick over a shop, bracketed or corbelled cornice, tall narrow windows.
// Also walk-ups and theatres.
fn famRetail(g: Grid) {
  let front = W.kind == KIND_STREET;
  let P = select(.25, BB.misc.y, front);
  let c = cellOf(g);
  let topFloor = c.k == g.nf - 1.;
  let t = trimLook();
  if (front) {
    // the cornice sits at the roof line, a plain parapet stands above it
    let high = P > .75 && rnd(W.seed ^ 3u, 9u) < .45;
    if (high) {
      cornice(W.top - P - .15, P * .55);
      ledge(W.v, W.top - .1, W.top, .04, t);
    } else {
      cornice(W.top - P, P);
    }
    if (has(FLAG_PIERS) && open()) {
      let e = ends(XX.shape.w);
      trim(e.x, W.v, e.y, e.z, 0., W.top - P, XX.shape.x + .04, wallLook());
    }
    if (has(FLAG_BANDS) && open() && c.k >= 0.) {
      ledge(c.y, -.07, .07, XX.shape.x * .7, dressLook());
    }
  } else {
    ledge(W.v, W.top - .1, W.top, .04, t);
  }
  let arched = c.k >= 0. && (has(FLAG_ARCH_UPPER) || (has(FLAG_ARCH_TOP) && topFloor));
  bayJob(g, c, vec2f(0.), select(0., c.o.hw * XX.arch.x, arched), W.top - P - W.v, u32(XX.inside.x));
}
