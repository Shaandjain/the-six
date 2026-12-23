// Curtain-wall towers: tinted glass, spandrels, mullion caps or fins that close up like a blind when seen along the
// street, structural piers, louvre floors, lit crowns.
const MECH = 15;  // floors from one plant floor to the next
// vertical bars of width w and depth p in front of the glass, repeating every s: front, the flank the eye runs into,
// their shadow
fn bars(u: f32, s: f32, w: f32, p: f32, l: Look) {
  let ax = W.a.x * p;
  paint(covRep(u - ax, s, 0., w, W.f.x), l, vec2f(W.u, W.v), FACE, 1., W.shade, 9.);
  if (!open()) { return; }
  paint(covRep(u, s, min(ax, 0.), w + max(ax, 0.), W.f.x), l, vec2f(W.u, W.v),
    vec3f(select(1., -1., W.a.x > 0.), 0., 0.), .7, W.shade, 9.);
  let sx = -W.sun.x * p;
  W.shade *= 1. - covRep(u, s, min(sx, 0.), w + max(sx, 0.), W.f.x + W.soft * p);
}
fn famCurtain(g: Grid) {
  let F = BB.dims.z;
  let c = cellOf(g);
  if (c.k < 0. && g.k0 < 0. && g.n > 0.) {
    J.kind = JOB_LOBBY;
    J.c = c;
    return;
  }
  let at = vec2f(W.u, W.v);
  let f = W.f;
  let y = c.y;
  let mw = XX.frame.w;
  let metal = metalMat(XX.frame.rgb, .38);
  let top = g.g + g.nf * F;
  let every = XX.grid.y;
  if (every > 0. && g.n > 0.) {
    let pw = .3 + mw * 2.5;
    let s = g.n * g.w / max(1., floor(g.n / every + .5));
    bars(W.u + .5 * pw, s, pw, XX.shape.z + .22, Look(SKIN_PLAIN, XX.frame.rgb, .42, .3));
    if (!open()) { return; }
  }
  if (g.n < 1. || W.v > top + .02) {  // blank walls and the screen that hides the roof plant
    let s = covRep(W.u, .3, 0., .1, f.x);
    let crown = has(FLAG_CROWN) && g.n > 0.;
    if (crown) {
      var m = matte(vec3f(.5), .3);
      let h = sat((W.v - top) / max(W.top - top, .5));
      m.emi = kelvin(4800.) * (.8 * (1. - .6 * s) * mix(1.3, .5, h) * frame.night.z *
        litOne(USE_SIGN, rnd(W.seed, 71u)));
      m.f0 = .06;
      lay(cov(W.v, top + .3, W.top - .4, f.y), m);
    }
    paint(1., Look(SKIN_PLAIN, XX.accent.rgb * (1. - .35 * s), XX.accent.w, .3), at, FACE, 1., W.shade, 9.);
    return;
  }
  bars(W.u + .5 * mw, g.w, mw, XX.shape.z, metal);
  if (!open()) { return; }
  let lit = W.shade;
  if (has(FLAG_LOUVRE) && (i32(c.k) % MECH) == MECH - 1 && c.k < g.nf - 1.) {
    let s = covRep(W.v, .16, 0., .07, f.y);
    paint(1., Look(SKIN_PLAIN, XX.frame.rgb * mix(1.1, .2, s) + .004, .5, .2), at, vec3f(0., (.5 - s) * .3, 1.), .8,
      lit * .6, 9.);
    return;
  }
  // transoms: at the floor line, the top and the bottom of the vision glass
  let y0 = BB.misc.x * F;
  let y1 = (BB.misc.x + BB.bay.z) * F;
  let bar = mw * .8;
  paint(max(max(cov(y, y0 - bar, y0, f.y), cov(y, y1, y1 + bar, f.y)), covRep(W.v - g.g + .5 * bar, F, 0., bar, f.y)),
    metal, at, FACE, 1., lit, 9.);
  if (!open()) { return; }
  let vision = inY(c, y, y0, y1);
  let pid = hash2U(W.seed ^ (W.id * 6151u), u32(i32(c.i)) * 1024u + u32(i32(c.k) + 1));
  let pane = vec2f(c.x / (.5 * g.w), (y - .5 * (y0 + y1)) / (.5 * (y1 - y0)));
  if (vision < 1.) {  // spandrel: opaque glass or panel with the same gloss as its neighbours
    var m = matte(XX.accent.rgb * (.94 + .12 * rnd(pid, 71u)), XX.accent.w);
    m.sun = lit;
    if (XX.accent.w < .2) {
      m.f0 = fresnel0(BB.glass.w);
      m.n = paneNormal(pid ^ 9u, vec2f(pane.x, 0.), at);
    }
    lay(1. - vision, m);
  }
  glaze(1., vec2f(W.u, y), vec4f(c.c - .5 * g.w, c.c + .5 * g.w, y0, y1), roomOf(g, c, INSIDE_OFFICE, officeSpan(c)),
    u32(XX.inside.x), pid, pid, pane, lit, 1.);
}
