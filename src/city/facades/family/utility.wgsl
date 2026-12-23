// Laneway garages, parking decks, substations.
fn famUtility(g: Grid) {
  if (W.kind == KIND_PLAIN) {
    gable();
    return;
  }
  let c = cellOf(g);
  let at = vec2f(W.u, W.v);
  ledge(W.v, W.top - .14, W.top, .05, trimLook());
  if (!open()) { return; }
  // parking structure: a concrete spandrel per deck, dark slot between, columns behind, tube lights on the soffit
  if (has(FLAG_OPEN) && g.n > 0.) {
    let F = BB.dims.z;
    let k = floor(W.v / F);
    let y = W.v - k * F;
    let up = W.a.y * .4;
    let band = 1.05;
    let head = F - .35;
    let slotY = covRep(W.v, F, band, head, W.f.y) * f32(W.v < W.top - 1.1);
    let l = wallLook();
    let j = covRep(W.u, 7.4, 0., .03, W.f.x);
    paint(1. - slotY, Look(l.skin, l.col * (1. - .5 * j), .8, 0.), at, FACE, 1., W.shade, .3 + max(band - y, 0.));
    if (!open()) { return; }
    let h = y + up;
    if (h > head) { paint(cov(h, head, F * 2., W.f.y), l, at, vec3f(0., -1., 0.), .5, 0., 9.); }
    if (h < band) { paint(cov(h, -F, band, W.f.y), l, at, vec3f(0., 1., 0.), .8, W.shade, 9.); }
    let col = covRep(W.u + W.a.x * 1.2, 5.6, 0., .55, W.f.x);
    var d = matte(vec3f(.03), .9);
    let far = y + W.a.y * 6.;
    d.emi = kelvin(4000.) * (.05 + .5 * covRep(W.u + W.a.x * 6., 4.6, 0., 1.2, W.f.x) * f32(far > head));
    lay(1. - col, d);
    paint(1., l, at * .7, FACE, .35, 0., 9.);
    return;
  }
  bayJob(g, c, vec2f(0.), 0., 9., INSIDE_DARK);
}
