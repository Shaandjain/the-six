// ---- wall skins at true scale. p = metres along the wall and above the building base. Colours are the albedo of the
// whole wall from 20 m, joints and all.
// one laid unit: running bond of size s with joints j wide. xy = the unit's two random numbers -.5..+.5 (faded out
// with distance), z = joint coverage, w = fade
fn bond(p: vec2f, s: vec2f, j: f32, shift: f32, seed: u32) -> vec4f {
  let row = floor(p.y / s.y);
  let x = p.x + shift * s.x * f32(i32(row) & 1);
  let col = floor(x / s.x);
  let h = hash2U(u32(i32(col)) ^ seed, u32(i32(row)));
  let jy = covRep(p.y, s.y, 0., j, W.f.y);
  let jx = covRep(x, s.x, 0., j, W.f.x);
  let fade = 1. - smoothstep(.35, 1.1, max(W.f.x / s.x, W.f.y / s.y));
  return vec4f((vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535. - .5) * fade, 1. - (1. - jx) * (1. - jy), fade);
}
// surface structure of a scanned material, relative to its own mean, so that the style library alone decides the colour
fn grain(m: ptr<function, Mat>, id: u32, p: vec2f, strength: f32) {
  let M = materials[id];
  let L = i32(M.ids.x);
  let s = M.scale.x;
  let g = vec2f(W.f.x, 0.) * s;
  let h = vec2f(0., W.f.y) * s;
  let uv = vec2f(p.x, -p.y) * s;
  let t = textureSampleGrad(matAlbedo, sampRepeat, uv, L, g, h).rgb;
  let mean = textureSampleLevel(matAlbedo, sampRepeat, uv, L, 12.).rgb;
  let nr = textureSampleGrad(matNormal, sampRepeat, uv, L, g, h);
  (*m).alb *= mix(vec3f(1.), clamp(t / max(mean, vec3f(.01)), vec3f(.3), vec3f(2.2)), strength);
  let q = (nr.xy * 2. - 1.) * M.scale.y * strength;
  (*m).n += vec3f(q.x, q.y, 0.);
  (*m).rough = mix((*m).rough, sat(nr.z * M.rough.x + M.rough.y), .6 * strength);
}
// Before 1930: 72 mm courses, every sixth one of headers, thin flush joints, soot on every fourth brick. After the
// war: smaller bricks in running bond with crisp grey joints.
fn brick(p: vec2f, wall: vec3f, seed: u32, painted: bool) -> Mat {
  let modern = has(FLAG_MODERN_BRICK);
  let ch = select(.072, .067, modern);
  let hdr = !modern && (i32(floor(p.y / ch)) % 6) == 0;
  let r = bond(p, vec2f(select(select(.219, .2, modern), .109, hdr), ch), select(.0075, .01, modern), .5, seed);
  let n = noise(p, vec2f(.9));
  let fine = noise(p, vec2f(3.1));
  var m = matte(wall, .88);
  if (painted) {  // paint fills the joints; on some fronts it comes off, brick by brick, where the wall was damp
    m.alb = wall * (1. + r.x * .1) * (.94 + .12 * n.x) * (1. - .13 * r.z);
    m.rough = .6;
    m.n = vec3f(r.x * .03, r.y * .03, 1.);
    m.ao = 1. - .2 * r.z;
    if (rnd(W.seed, 36u) < .22) {
      let loss = smoothstep(0., .1, noise(p, vec2f(.17)).w * .6 + r.x * .34 + (fine.z - .5) * .3 - .62) * (1. - r.z);
      m.alb = mix(m.alb, vec3f(.27, .14, .1) * (.9 + .2 * fine.z), loss * .7);
      m.rough = mix(m.rough, .85, loss);
    }
    return m;
  }
  let t = rnd(W.seed, 33u);
  var mortar = vec3f(.4, .385, .36);
  if (luma(wall) < .08) {
    mortar = vec3f(.1, .098, .095);
  } else if (!modern) {
    mortar = select(select(vec3f(.36, .285, .23), vec3f(.21, .175, .15), t > .45), vec3f(.44, .4, .345), t > .85);
  }
  // where somebody repaired the wall
  let new_ = f32(!modern && rnd(W.seed, 34u) < .3) * smoothstep(.71, .73, noise(p, vec2f(.12)).w) * .6;
  mortar = mix(mortar, vec3f(.44, .41, .36), new_) * (.9 + .2 * n.x);
  let unit = max((wall - .16 * mortar) / .84, wall * .5) * mix(vec3f(1.), vec3f(1.1, .96, .9), new_);
  let sooty = select(smoothstep(.26, .4, r.y) * (.3 + .7 * smoothstep(.35, .65, n.w)), 0., modern) * (1. - new_);
  let hot = smoothstep(.4, .46, -r.y);
  var c = unit * (1.03 + r.x * select(.36, .26, modern)) * (1. - .36 * sooty);
  c = mix(c, c * vec3f(1.22, 1.12, .98), hot);
  c *= .9 + .2 * fine.z;
  m.alb = mix(c, mortar, r.z);
  m.n = vec3f(r.x * .04, r.y * .04, 1.);
  m.ao = 1. - .22 * r.z;
  return m;
}
fn skinMat(skin: u32, p: vec2f, base: vec3f, seed: u32) -> Mat {
  if (skin <= SKIN_BRICK_PAINTED) { return brick(p, base, seed, skin == SKIN_BRICK_PAINTED); }
  // stones, panels and blocks differ only in numbers: unit size, joint, bond shift, how far unit colours spread, joint
  // colour as a share of the unit colour, roughness, grain of the scanned material
  let n = noise(p, vec2f(.9));
  var m = matte(base, .8);
  var size = vec2f(0.);
  var joint = .008;
  var shift = .5;
  var spread = .12;
  var dark = .5;
  var gr = .7;
  switch (skin) {
    case SKIN_ASHLAR: {
      size = vec2f(1.06, .5);
      joint = .007;
      spread = .07;
      dark = .55;
      gr = .8;
    }
    case SKIN_STONE_PANEL: {
      size = vec2f(1.22, .76);
      joint = .007;
      shift = 0.;
      spread = .07;
      dark = .45;
      m.rough = select(.55, .16, luma(base) < .13);
      gr = .5;
    }
    case SKIN_PRECAST: {
      size = vec2f(select(3., BB.bay.x, BB.bay.x > 1.2), BB.dims.z);
      joint = .016;
      shift = 0.;
      spread = .06;
      dark = .4;
      let below = BB.dims.z - fract(p.y / BB.dims.z) * BB.dims.z;
      m.alb *= 1. - .22 * XX.pane.w * exp(-below * 6.) * n.y;
    }
    case SKIN_CONCRETE: {
      size = vec2f(2.44, 1.22);
      joint = .006;
      shift = 0.;
      spread = .08;
      dark = .6;
      gr = .9;
    }
    // sheet metal oil-cans a little
    case SKIN_METAL_PANEL: {
      size = vec2f(1.5, .95);
      joint = .014;
      shift = 0.;
      spread = .05;
      dark = .22;
      m.rough = .38;
      gr = 0.;
      let k = 1. - smoothstep(.05, .3, W.fp);
      m.n = vec3f((n.xw - .5) * .012 * k, 1.);
    }
    case SKIN_BLOCK: {
      size = vec2f(.4, .2);
      joint = .01;
      dark = .75;
      m.rough = .93;
    }
    case SKIN_TILE: {
      size = vec2f(.3, .1);
      joint = .004;
      spread = .1;
      m.rough = .18;
      gr = 0.;
    }
    case SKIN_RUBBLE: {  // coursed split stone: every block bulges out of its joint
      let sz = vec2f(.42, .22);
      let r = bond(p, sz, .02, .37, seed);
      let row = floor(p.y / sz.y);
      let l = vec2f(fract(p.x / sz.x + .37 * f32(i32(row) & 1)), fract(p.y / sz.y)) - .5;
      let q = noise(p, vec2f(1.9));
      let e = l * l * l * 7.;
      m.alb = mix(base * (1.08 + r.x * .34 + (q.z - .5) * .3), base * .62, r.z);
      m.n = vec3f((e + (q.xw - .5) * .55) * r.w, 1.);
      m.rough = .92;
      m.ao = 1. - .35 * r.z;
      return m;
    }
    case SKIN_SHINGLE: {  // fish-scale and sawn shingles in gables, a shadow under every course
      let e = .14;
      let row = floor(p.y / e);
      let r = bond(p, vec2f(.15, e), .006, .5, seed);
      let y = fract(p.y / e) * e;
      let x = (fract(p.x / .15 + .5 * f32(i32(row) & 1)) - .5) * .15;
      let scale_ = select(.0, .055 * sq(x / .075), rnd(W.seed, 35u) < .5);
      let gap = mix(sat((scale_ + .012 - y) / W.fp + .5), .16, smoothstep(.05, .14, W.f.y));
      m.alb *= (1. + r.x * .22) * (1. - .5 * max(gap, r.z)) * (.92 + .16 * n.x);
      m.n = vec3f(r.x * .05, -.1 * r.w, 1.);
      m.rough = .75;
      return m;
    }
    case SKIN_STUCCO: {
      m.alb *= .94 + .12 * n.x;
      m.rough = .92;
      gr = .5;
    }
    case SKIN_CORRUGATED: {
      let k = 1. - smoothstep(.04, .14, W.f.x);
      let a = p.x * TAU / .2;
      m.alb *= 1. + .1 * sin(a) * k;
      m.n = vec3f(cos(a) * .55 * k, 0., 1.);
      m.rough = .5;
      m.metal = .1;
      return m;
    }
    case SKIN_CLAPBOARD: {
      let e = .115;
      let k = 1. - smoothstep(.3, 1., W.f.y / e);
      m.alb *= (.95 + .1 * n.x) * (1. - .5 * covRep(p.y, e, e * .9, e, W.f.y));
      m.n = vec3f(0., -.16 * k, 1.);
      m.rough = .6;
      return m;
    }
    case SKIN_ROCK: {
      let k = 1. - smoothstep(.02, .1, W.fp);
      let q = noise(p, vec2f(3.3));
      m.alb *= .9 + .12 * q.z + .1 * n.x;
      m.n = vec3f((q.xw - .5) * .22 * k, 1.);
      m.rough = .92;
      return m;
    }
    default: {
      let q = noise(p, vec2f(1.7));
      m.alb *= (.92 + .16 * q.x) * (1. - XX.pane.w * .25 * smoothstep(.45, .7, q.w));
      m.n = vec3f((q.z - .5) * .05, 0., 1.);
      m.rough = .65;
      return m;
    }
  }
  if (size.x > 0.) {
    let r = bond(p, size, joint, shift, seed);
    m.alb *= 1. + r.x * spread + r.y * spread * .4;
    m.alb = mix(m.alb, base * dark, r.z);
    m.n += vec3f(r.xy * .012, 0.);
    m.ao = 1. - .35 * r.z;
  }
  if (gr > 0.) { grain(&m, BB.ids.y, p, gr); }
  return m;
}
// Decades of weather: dirt hangs under ledges and in the splash zone, the rest of a wall is nearly clean. The level of
// a wall stays what the style library says.
fn age(m: ptr<function, Mat>, p: vec2f, drip: f32) {
  let d = XX.pane.w;
  let big = noise(p, vec2f(.061, .047));
  let st = noise(p + vec2f(big.x * .7, 0.), vec2f(.31, .029));
  let porous = select(.4, 1., (*m).rough > .55);
  let q = max(drip, 0.);
  var k = 1. - d * porous * ((big.x - .5) * .5 + (big.w - .5) * .25);
  // soot band and runs below ledges
  k *= 1. - d * (.3 * exp(-q * 2.2) * (.5 + st.x) + .42 * smoothstep(.42, .85, st.y * .65 + st.x * .35) * exp(-q * .7));
  // splash zone at the pavement
  k *= 1. - d * .34 * (1. - smoothstep(0., .8, p.y + (big.w - .5) * .7)) * f32(p.y < 1.4);
  (*m).alb *= clamp(k, .3, 1.25);
  (*m).alb = mix((*m).alb, (*m).alb * vec3f(.95, .99, .96), sat(d * (1. - k)));
  let salt = smoothstep(.62, .9, big.w * .55 + st.x * .3 + st.z * .15) * d * porous * (.35 + .65 * f32(p.y < 1.6));
  (*m).alb = mix((*m).alb, max((*m).alb, vec3f(.34, .32, .29)), salt * .4);
}
