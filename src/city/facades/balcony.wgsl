// ---- balconies in front of the wall: slabs with a guard, XX.balcony = depth, GUARD type, pattern, slab thickness;
// XX.grid.z = bays per stack.
// The ray is followed from the front plane (depth -p) to the wall. Everything in between is a box, so the first hit is
// a comparison of a few distances.
const GUARD_H = 1.07;
fn stackAt(g: Grid, u: f32) -> vec2f {
  let i = floor((u - g.m) / g.w);
  let s = balconyAt(BB, g, W.kind, W.id, i, XX.grid.z, has(FLAG_LONG_BALCONY));
  return select(vec2f(0.), vec2f(g.m + s.x * g.w + .06, g.m + s.y * g.w - .06), s.y > s.x);
}
fn guardMat(x: f32, y: f32, id: u32) -> vec4f {  // rgb = albedo, a = coverage
  let f = W.f;
  let rail = max(cov(y, GUARD_H - .06, GUARD_H, f.y), cov(y, .05, .1, f.y));
  let post = covRep(x, 1.35, 0., .05, f.x);
  switch (u32(XX.balcony.y)) {
    case GUARD_SOLID: {
      let j = covRep(x, 2.7, 0., .02, f.x);
      return vec4f(XX.accent.rgb * (1. - .5 * j), 1.);
    }
    case GUARD_PICKET: {
      return vec4f(XX.frame.rgb, max(max(rail, post), covRep(x, .115, 0., .02, f.x)));
    }
    case GUARD_FROSTED: {
      return vec4f(mix(vec3f(.46, .53, .53), XX.frame.rgb, max(rail, post)), mix(.8, 1., max(rail, post)));
    }
    default: {
      return vec4f(mix(vec3f(.1, .13, .13), XX.frame.rgb, max(rail, post)), mix(.3, 1., max(rail, post)));
    }
  }
}
fn balconies(g: Grid) {
#if CUT_BALCONY
  if (W.v > -99.) { return; }
#endif
  let p = XX.balcony.x;
  let F = BB.dims.z;
  let slab = XX.balcony.w;
  if (p <= 0. || g.nf < 2. || has(FLAG_KIT_BALCONY)) { return; }
  let a = W.a;
  let q = vec2f(W.u, W.v) - a * p;
  let vMax = g.g + g.nf * F;
  if (W.v < g.g + F - slab - abs(a.y) * p - .5) { return; }
  // sun first: which part of the wall lies under a slab or behind a guard?
  if (W.sunN > 0.) {
    let sx = W.u + W.sun.x * p;
    var s = stackAt(g, W.u);
    if (s.y <= s.x) { s = stackAt(g, sx); }
    if (s.y > s.x) {
      let e = (s - W.u) / W.sun.x;
      let t0 = clamp(min(e.x, e.y), 0., p);
      let t1 = clamp(max(e.x, e.y), 0., p);
      let sy = max(W.sun.y, .02);
      let k = floor((W.v - g.g) / F);
      let y = W.v - g.g - k * F;
      let tc = (F - slab - y) / sy;
      let t = tc + max(ceil((t0 - tc) * sy / F), 0.) * F / sy;
      let under = sat((t1 - t) * sy / (W.f.y + .04) + .5) * f32(t1 > t0) *
        f32(W.v + sy * t < vMax && W.v + sy * t > g.g + F * .5);
      let yg = W.v + sy * p - g.g;
      let kg = floor(yg / F);
      let block = array<f32, 4>(.25, .7, .22, 1.)[u32(XX.balcony.y)];
      let behind = cov(yg - kg * F, 0., GUARD_H, W.f.y + .03) * f32(e.x < p && sx > s.x && sx < s.y) *
        f32(kg >= 1. && kg < g.nf) * block;
      W.shade *= (1. - under) * (1. - behind);
    }
  }
  var s = stackAt(g, q.x);
  let front = s.y > s.x && q.x >= s.x && q.x <= s.y;
  if (!front) { s = stackAt(g, W.u); }
  if (s.y <= s.x) { return; }
  let hull = cov(W.u, s.x + min(0., a.x * p), s.y + max(0., a.x * p), W.f.x);
  if (hull <= 0.) { return; }
  let te = select(clamp((select(s.y, s.x, a.x > 0.) - q.x) / a.x, 0., p), 0., front);
  let e = q + a * te;
  let k = floor((e.y - g.g) / F);
  let y = e.y - g.g - k * F;
  let here = f32(k >= 1. && k < g.nf && k >= g.k0);
  let above = f32(k + 1. >= 1. && k + 1. < g.nf && k + 1. >= g.k0);
  let n = select(vec3f(-sign(a.x), 0., 0.), vec3f(0., 0., 1.), front);
  let along = select(te + 40., e.x, front);
  let id = hash2U(W.seed ^ u32(i32(s.x * 7.)), u32(i32(k)));
  // slab edge, then the guard
  let sl = trimLook();
  paint(hull * cov(y, F - slab, F + 1., W.f.y) * above, sl, vec2f(along, e.y), n, 1., 1., .2);
  let gm = guardMat(along, y, id);
  let gc = cov(y, 0., GUARD_H, W.f.y) * here * hull;
  let ty = u32(XX.balcony.y);
  if (gc > 0.) {
    if (ty == GUARD_SOLID) {
      let run = noise(vec2f(along, e.y), vec2f(.31, .05)).y;
      paint(gc, Look(SKIN_PLAIN, gm.rgb * (1. - .16 * XX.pane.w * smoothstep(.4, .9, run) * (1. - y / GUARD_H * .6)),
        XX.accent.w, 0.), vec2f(0.), n, 1., 1., 9.);
    }
    else if (ty == GUARD_PICKET) {
      paint(gc * gm.a, Look(SKIN_PLAIN, gm.rgb, .5, 0.), vec2f(0.), n, 1., 1., 9.);
    }
    else {
      var m = matte(gm.rgb, .08);
      m.f0 = .09;
      m.n = normalize(n + vec3f((rnd(id, u32(along / 1.35)) - .5) * .012, 0., 0.));
      lay(gc * gm.a, m);
    }
  }
  if (!open()) { return; }
  // inside: clutter half way, ceiling, floor, far guard
  let tx = (select(s.x, s.y, a.x > 0.) - q.x) / a.x;
  let end = min(p, max(tx, te));
  if (here > 0. && W.fp < .2) {
    let tm = p * .55;
    if (tm > te && tm < end) {
      let m = q + a * tm;
      let ym = m.y - g.g - k * F;
      let cell = floor(m.x / 1.9);
      let r = hash2f(id, u32(i32(cell)) + 5u);
      let xm = m.x - (cell + .5) * 1.9 - (r.x - .5) * .7;
      let w = .16 + .3 * r.y;
      let ht = .35 + .75 * r.x;
      let round = sat((.34 - length(vec2f(xm, (ym - ht) * .8))) / W.fp + .5) * f32(r.y > .7);
      let c = max(cov2(vec2f(xm, ym), vec2f(-w, 0.), vec2f(w, ht), W.f), round) *
        f32(rnd(id, u32(i32(cell)) + 60u) > .42);
      paint(c * hull, Look(SKIN_PLAIN, mix(vec3f(.06 + .3 * r.x, .07 + .22 * r.y, .08), vec3f(.05, .1, .03), round),
        .8, 0.), m, FACE, .6, W.shade, 9.);
    }
  }
  let ye = y + a.y * (end - te);
  let in_ = vec2f(W.u, W.v * .3);
  // on some balconies the lit room shines on the ceiling, brightest next to the window
  if (above > 0. && a.y > 0.) {
    let c = cov(ye, F - slab, 1e3, W.f.y * .5 + .01) * hull;
    let l = f32(rnd(id, 7u) < .03 + .14 * litShare(BB.ids.z)) * frame.night.x;
    sum.emi += H3(lampTone(2800.) * sl.col * (l * (.03 + .3 * sq(sq(end / p))) * c * rem));
    paint(c, sl, in_, vec3f(0., -1., 0.), .55, 0., 9.);
  }
  if (here > 0. && a.y < 0.) {
    paint((1. - cov(ye, 0., 1e3, W.f.y * .5 + .01)) * hull, sl, in_, vec3f(0., 1., 0.), .7, .6, 9.);
  }
  if (here > 0. && tx < p && tx > te && open()) {
    let yx = y + a.y * (tx - te);
    let gx = guardMat(tx + 40., yx, id);
    paint(cov(yx, 0., GUARD_H, W.f.y) * gx.a * hull * f32((W.u - s.x) * (W.u - s.y) > 0.),
      Look(SKIN_PLAIN, gx.rgb * .8, .5, 0.), vec2f(0.), vec3f(-sign(a.x), 0., 0.), .7, .7, 9.);
  }
}
