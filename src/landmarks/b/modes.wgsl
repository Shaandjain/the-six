// Special finishes of landmark group B (style kind 32 to 47): group_mode(33, wall_finish, ...) in Python, a branch
// here. Free to use everything in /src/landmarks/lib.wgsl.
fn lmModesB(kind: u32, c: LmCtx) -> Surface {
  switch (kind) {
    case 33u: { return rockFace(c); }
    case 34u: { return clockDial(c); }
    default: { return lmSolid(c); }
  }
}

// ---- 33: rock-faced ashlar. Blocks of unequal length bulge out of their joints, every one with its own broken face,
// tone and hue. grid = mean length and course height (repeat the height in block=(0, h)), reveal = bulge in metres
fn rockFace(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = lmWall(c, c.uv);
  let g = (*S).grid.xy;
  let row = floor(c.uv.y / g.y);
  let ri = u32(i32(row)) ^ (*S).ids.w;
  let near = lmFade(g.y, max(c.fw.x, c.fw.y));
  if (near <= 0.) { return s; }
  let a = c.uv.x / g.x + hash1(ri) * 9.;
  var k = floor(a);
  if (a < k + rockJoint(k, ri)) {
    k -= 1.;
  } else if (a > k + 1. + rockJoint(k + 1., ri)) {
    k += 1.;
  }
  let x0 = k + rockJoint(k, ri);
  let x1 = k + 1. + rockJoint(k + 1., ri);
  let half_ = vec2f((x1 - x0) * g.x, g.y) * .5;
  let p = vec2f((a - x0) * g.x, (c.uv.y / g.y - row) * g.y) / half_ - 1.;
  let h = hash2f(u32(i32(k)) + 7u, ri);
  let h2 = hash2f(u32(i32(k)) + 91u, ri);
  let q = c.uv * 3.1 + h * 40.;
  let e = .22;
  let n = vec2f(vnoise(q + vec2f(e, 0.), 3u) - vnoise(q - vec2f(e, 0.), 3u),
    vnoise(q + vec2f(0., e), 3u) - vnoise(q - vec2f(0., e), 3u));
  let D = (*S).win.z;
  let sl = (vec2f(p.x * abs(p.x * p.x), p.y * abs(p.y)) * 2.6 * D / half_ + (h2 - .5) * .28 - n * .75) * near;
  s.normal = normalize(s.normal + c.t * sl.x + c.b * sl.y);
  let ex = min(a - x0, x1 - a) * g.x;
  let jw = max((*S).joint.z, .01);
  let line = sat((jw * .5 + c.fw.x * .5 - ex) / max(c.fw.x, .004)) * min(1., jw / c.fw.x);
  s.albedo *= 1. - (*S).joint.w * line * near;
  s.ao *= 1. - .4 * near * smoothstep(.7, 1., max(abs(p.x), abs(p.y)));
  s.albedo *= mix(vec3f(1.), (1. + (h.x - .5) * 2. * (*S).joint2.x) *
    mix(vec3f(1.), mix(vec3f(1.1, .95, .84), vec3f(.94, 1.02, 1.1), h.y), (*S).joint2.w), near);
  return s;
}
fn rockJoint(i: f32, row: u32) -> f32 { return (hash1b(u32(i32(i)) + 3u, row) - .5) * .56; }

// ---- 34: clock dial. uv = metres from its centre, grid.x = its radius, lmState.show[10] = turns of the hour and the
// minute hand, glass = panes (lit from behind by the channel), frame = numerals, hands and ring, flags 1 = strokes
// instead of Roman numerals
// two bits per sign from the left: 1 I, 2 V, 3 X
const DIAL = array<u32, 12>(0x17u, 0x1u, 0x5u, 0x15u, 0x55u, 0x2u, 0x6u, 0x16u, 0x56u, 0xdu, 0x3u, 0x7u);
fn dialHand(p: vec2f, turn: f32, len: f32, w: f32, fw: f32) -> f32 {
  let d = vec2f(sin(turn * TAU), cos(turn * TAU));
  let q = vec2f(p.x * d.y - p.y * d.x, dot(p, d));
  let half_ = w * mix(1., .45, sat(q.y / len));
  return sat((half_ - abs(q.x)) / fw + .5) * sat((q.y + len * .22) / fw + .5) * sat((len - q.y) / fw + .5);
}
fn clockDial(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = defaultSurface();
  let R = (*S).grid.x;
  let p = c.uv / R;
  let fw = max(c.fw.x, c.fw.y) / R;
  let r = length(p);
  let hour = round(atan2(p.x, p.y) / TAU * 12.);
  let A = hour / 12. * TAU;
  let q = vec2f(p.x * cos(A) - p.y * sin(A), p.x * sin(A) + p.y * cos(A));
  var ink = 0.;
  if (((*S).ids.z & 1u) == 0u) {
    let code = DIAL[(u32(i32(hour) + 12)) % 12u];
    var W = 0.;
    for (var i = 0u; i < 4u; i++) {
      let g = (code >> (2u * i)) & 3u;
      W += select(select(0., .135, g > 1u), .062, g == 1u);
    }
    var x = -W * .5;
    let y = (q.y - .745) / .13;
    for (var i = 0u; i < 4u; i++) {
      let g = (code >> (2u * i)) & 3u;
      if (g == 0u) { break; }
      let w = select(.135, .062, g == 1u);
      let l = abs(q.x - x - w * .5);
      let at = select(select(0., (y + 1.) * .025, g == 2u), abs(y) * .05, g == 3u);
      ink = max(ink, sat((.0125 - abs(l - at)) / fw + .5));
      x += w;
    }
    ink *= sat((1. - abs(y)) * .13 / fw + .5);
  }
  else {
    ink = sat((.03 - abs(q.x)) / fw + .5) * sat((.12 - abs(q.y - .78)) / fw + .5);
  }
  // minutes
  let m = abs(fract(atan2(p.x, p.y) / TAU * 60. + .5) - .5) / 60. * TAU * r;
  ink = max(ink, sat((.008 - m) / fw + .5) * sat((.035 - abs(r - .925)) / fw + .5));
  let bars = max(sat((.007 - abs(q.x)) / fw + .5) * step(r, .6),
    max(sat((.008 - abs(r - .6)) / fw + .5), sat((.007 - abs(r - .895)) / fw + .5)));
  let T = lmState.show[10];
  ink = max(max(ink, bars * .8), max(sat((r - .955) / fw + .5),
    max(dialHand(p, T.x, .54, .05, fw), max(dialHand(p, T.y, .86, .036, fw), sat((.06 - r) / fw + .5)))));
  s.albedo = mix((*S).glass.rgb * (.9 + .2 * lmFbm(p * 5., fw * 5., 3u)), (*S).frame.rgb, ink);
  s.rough = mix(.25, .5, ink);
  s.normal = c.n;
  s.emissive = lmChannel(c.st).rgb * mix(1., .7, smoothstep(.2, 1.1, r)) * (1. - ink);
  return s;
}
