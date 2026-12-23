// Offices, hotels, hospitals of 1935-2000: precast piers, ribbon windows, punched panels. Low modern shops too.
fn famOffice(g: Grid) {
  let c = cellOf(g);
  let at = vec2f(W.u, W.v);
  let inside = u32(XX.inside.x);
  ledge(W.v, W.top - .14, W.top, .03, trimLook());
  if (!open()) { return; }
  if (c.k < 0. && g.k0 < 0.) {
    J.kind = JOB_LOBBY;
    J.c = c;
    return;
  }
  bayJob(g, c, vec2f(0.), 0., 9., inside);
  if (inside != INSIDE_OFFICE) { J.room = roomOf(g, c, inside, 3.7); }
  if (has(FLAG_PIERS) && g.n > 0.) {
    let ds = XX.shape.z;
    J.d = slot(c, .5 * min(BB.bay.y * BB.bay.x, g.w - .24), ds, max(g.g, W.bot), g.g + g.nf * BB.dims.z, wallLook(),
      9.);
    J.kind = JOB_PANEL;
    J.deep = max(BB.bay.w - ds, .06);
    J.fill = Look(select(SKIN_PLAIN, SKIN_METAL_PANEL, XX.accent.w < .7), XX.accent.rgb * (.94 + .12 * rnd(c.id, 5u)),
      XX.accent.w, 0.);
  }
}
