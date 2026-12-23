// Brick-and-beam warehouses and factories: bays between piers with corbelled heads or segmental arches, big steel sash.
fn famWarehouse(g: Grid) {
  let P = BB.misc.y;
  let c = cellOf(g);
  let at = vec2f(W.u, W.v);
  let lift = XX.grid.x;
  let t = trimLook();
  let w = wallLook();
  ledge(W.v, W.top - .16, W.top, .07, t);
  if (has(FLAG_CORBEL) && open() && W.fp < .25) {
    let l = Look(w.skin, w.col * .95, .8, 0.);
    let x = (fract(W.u / .47) - .5) * .47;
    trim(x, W.v, -.12, .12, W.top - .52, W.top - .32, .05, l);
    ledge(W.v, W.top - .32, W.top - .16, .06, l);
  }
  if (lift > .3 && open()) {
    ledge(W.v, lift - .16, lift, .05, t);
    foundation(c, lift - .16, Look(SKIN_ASHLAR, vec3f(.3, .285, .26), .8, 0.));
  }
  if (!open()) { return; }
  let inside = u32(XX.inside.x);
  let rise = select(0., c.o.hw * XX.arch.x, has(FLAG_ARCH_UPPER));
  bayJob(g, c, vec2f(0.), rise, W.top - W.v, inside);
  if (has(FLAG_PIERS) && g.n > 0.) {
    let sw = .5 * (g.w - XX.shape.w);
    let ds = XX.shape.z;
    let vt = W.top - max(P * .7, .6);
    J.d = slot(c, sw, ds, lift, vt, w, W.top - W.v);
    J.drip = 9.;
    let q = at + J.d;
    let x = c.x + J.d.x;
    // corbel table: the panel steps back out to the pier plane in three courses under its head
    if (open() && W.fp < .3 && q.y > vt - .7) {
      let r = x > 0.;
      trim(x, q.y, -sw, sw, vt - .16, vt, ds * .75, w);
      trim(x, q.y, -sw, sw, vt - .3, vt - .16, ds * .45, w);
      if (sw - abs(x) < .62) {
        trim(select(x + sw, x - sw, r), q.y, select(-.05, -.3, r), select(.3, .05, r), vt - .5, vt - .3, ds * .45, w);
      }
    }
  }
}
