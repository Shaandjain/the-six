// ---- panes. Reflections are what sells a tower: every pane is hung a fraction of a degree off, bulges a little,
// tempered glass ripples and cylinder glass is wavy (5.2).
fn paneNormal(id: u32, q: vec2f /* -1..1 across the pane */, p: vec2f) -> vec3f {
  let h = hash2f(id, 51u) - .5;
  let g = hash2f(id, 52u);
  let k = 1. - smoothstep(.25, 1.2, W.fp);
  var tilt = XX.pane.x;
  var bow = XX.pane.y;
  var wave = XX.pane.z;
  // a quarter of the old sashes still have their first glass; one sealed unit in six is sucked in or blown up
  if (has(FLAG_OLD_GLASS) && rnd(id, 53u) < .25) {
    tilt = .01;
    bow = 0.;
    wave = .009;
  } else if (g.y < .16) {
    bow *= 2.4;
  }
  var s = h * (3.46 * tilt * (1. - smoothstep(1., 5., W.fp))) + q * (bow * (g.x * 1.5 - .4) * k);
  if (wave > 0.) {
    s += (noise(p + h * 9., vec2f(.55, .4)).xw - .5) * (wave * 3. * k);
  } else if (wave < 0.) {
    s.y -= sin(p.y * TAU / .29 + h.x * 19.) * wave * (1. - smoothstep(.04, .14, W.f.y));
  }
  return normalize(vec3f(s, 1.));
}
fn fresnel0(refl: f32) -> f32 { return mix(.04, .3, refl); }
fn metalMat(c: vec3f, rough: f32) -> Look { return Look(SKIN_PLAIN, c, rough, .75); }
// The pane that covers most of the pixel, with everything behind it
fn glassMat() -> Mat {
  // side doors know no room and get a plain one: a depth of 0 would end in 0 / 0
  if (G.room.d < 1.) { G.room = Room(G.rect.x - 1.5, G.rect.y + 1.5, 2.8, 4., G.wid, 0u); }
  let shop = G.kind == INSIDE_SHOP;
  let clear = shop || G.kind == INSIDE_LOBBY;
  LAMP = roomLight(G.kind, G.room);
  var m = insideLook(G.q, G.rect, G.room, G.kind, G.wid, f32(G.lit));
  let n = paneNormal(G.pid, vec2f(G.pane), G.q);
  let f0 = select(fresnel0(BB.glass.w), .079, clear);
  let F = f0 + (1. - f0) * pow5(1. - sat(dot(n, W.V)));
  let T = select(BB.glass.rgb, vec3f(.9, .91, .9), clear) * (1. - F);
  // daylight passes the pane twice; the tints of the style table are what white looks like behind one, so they colour
  // it only once
  m.alb *= T * luma(T);
  m.emi *= T;
  m.n = n;
  m.f0 = max(f0, .045);
  m.ao = f32(G.sky);
  let far = smoothstep(.4, 3., W.fp);
  let d = XX.pane.w;
  let dirt = noise(G.q, vec2f(.4, .17));
  m.rough = .03 + .05 * d * dirt.w + .07 * far;
  m.alb += vec3f(.05, .048, .044) * (d * smoothstep(.45, .8, dirt.w) * select(.14, .04, clear));
  return m;
}
// ---- everything the families asked for, textured once
fn resolve() {
  if (S.w > 0) {
    let sw = f32(S.w);
    let sc = vec3f(S.col);
    let col = sc / sw;
#if CUT_SKIN
    var m = matte(col, .8);
#else
    var m = skinMat(S.skin, S.p, col, W.seed);
#endif
#if !CUT_AGE
    age(&m, S.p, f32(S.drip));
#endif
    let t = m.alb / max(col, vec3f(1e-3));
    let face = max(f32(S.n.z), 0.);
    sum.alb += H3(t * sc);
    sum.lit += H3(t) * S.lit;
    sum.rough += H(m.rough) * S.w;
    sum.metal += H(m.metal) * S.w;
    sum.n += S.n + H3(vec3f(m.n.xy * face, 0.));
    sum.ao += S.ao * H(m.ao);
    sum.f0 += H(.04) * S.w;
  }
#if CUT_GLASS
  if (G.w > 0) { add(f32(G.w), matte(vec3f(.05), .1)); }
#else
  if (G.w > 0) {
    let m = glassMat();
    add(f32(G.w), m);
  }
#endif
}
