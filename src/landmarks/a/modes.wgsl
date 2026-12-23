// Special finishes of landmark group A (style kind 16 to 31): group_mode(16, wall_finish, ...) in Python, a branch
// here. Free to use everything in /src/landmarks/lib.wgsl.
fn lmModesA(kind: u32, c: LmCtx) -> Surface {
  switch (kind) {
    case 16u: { return cnLift(c); }
    case 17u: { return cnConcrete(c); }
    case 18u: { return carved(c); }
    case 19u: { return panels(c); }
    default: { return lmSolid(c); }
  }
}

// ---- Cladding in two tones: a random share (`lit`) of the panels (`block`) takes the colour `spandrel`
fn panels(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = lmWall(c, c.uv);
  let j = max((*S).joint.xy, vec2f(.05));
  let row = floor(c.uv.y / j.y);
  let col = floor((c.uv.x + (*S).joint2.y * j.x * f32(i32(row) & 1)) / j.x);
  let share = (*S).room.z;
  let pick = step(hash1b(u32(i32(col)) * 31u + 5u, u32(i32(row)) ^ (*S).ids.w), share);
  s.albedo *= mix(vec3f(1.), (*S).span.rgb / max((*S).color.rgb, vec3f(.02)),
    mix(share, pick, lmFade(j.y, max(c.fw.x * j.y / j.x, c.fw.y))));
  return s;
}

// ---- Carved stone. grid = size of one motif in metres, flags = motif: 0 Greek key, 1 rosettes in coffers, 2
// scrolling leaves, 3 upright leaves or egg-and-dart, 4 figures and rays. joint_depth = depth of the carving
const KEY = array<u32, 8>(255u, 1u, 125u, 69u, 85u, 117u, 5u, 253u);
fn carvedHeight(p: vec2f, motif: u32, seed: u32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let q = f - .5;
  switch (motif) {
    case 0u: {
      let g = f * 8.;
      let k = vec2u(clamp(g, vec2f(0.), vec2f(7.99)));
      return f32((KEY[7u - k.y] >> k.x) & 1u);
    }
    case 1u: {
      let e = max(abs(q.x), abs(q.y));
      let r = length(q);
      let a = atan2(q.y, q.x);
      return max(smoothstep(.43, .46, e),
        smoothstep(.02, 0., r - .26 - .06 * cos(a * 8.)) * (.55 + .45 * cos(r * 24.)));
    }
    case 2u: {
      let w = p.x * TAU * .5;
      let y = q.y - .16 * sin(w);
      let stem = smoothstep(.07, .03, abs(y));
      let c = vec2f(f.x - .5, q.y + .2 * sin((i.x + .5) * TAU * .5));
      let r = length(c);
      let a = atan2(c.y, c.x) + 7. * r;
      let leaf = smoothstep(.3, .24, r) * (.45 + .55 * smoothstep(-.2, .5, cos(a * 3.)));
      return max(max(stem, leaf), smoothstep(.45, .47, abs(q.y)));
    }
    case 3u: {
      let y = f.y;
      let w = .46 * sqrt(max(0., 1. - pow(y, 2.4))) ;
      let d = w - abs(q.x);
      return smoothstep(0., .1, d) * (.65 + .35 * smoothstep(.02, .08, abs(q.x)));
    }
    default: {
      let r = length(q + vec2f(0., .42));
      let a = atan2(q.x, q.y + .42);
      let ray = .35 * step(.0, sin(a * 22.)) * smoothstep(.35, .4, r);
      let h = hash1b(u32(i32(i.x)) ^ seed, u32(i32(i.y))) - .5;
      let head = smoothstep(.02, 0., length(q - vec2f(h * .12, .17)) - .075);
      let body = smoothstep(.02, 0., max(abs(q.x + h * .1 * (q.y - .1)) - mix(.2, .11, sat(q.y * 2. + .8)),
        abs(q.y + .17) - .25));
      let folds = .75 + .25 * cos(q.x * 60. + q.y * 9.);
      return max(max(ray, max(head, body * folds)), smoothstep(.47, .485, max(abs(q.x), abs(q.y))));
    }
  }
}
fn carved(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = lmWall(c, c.uv);
  let g = max((*S).grid.xy, vec2f(.01));
  let motif = (*S).ids.z;
  let seed = (*S).ids.w;
  let p = c.uv / g;
  let fw = max(c.fw.x / g.x, c.fw.y / g.y);
  let cells = select(1., .125, motif == 0u);
  let k = lmFade(cells * .8, fw);
  let e = max(fw * .7, cells * .1);
  let h = carvedHeight(p, motif, seed);
  let hx = carvedHeight(p + vec2f(e, 0.), motif, seed) - carvedHeight(p - vec2f(e, 0.), motif, seed);
  let hy = carvedHeight(p + vec2f(0., e), motif, seed) - carvedHeight(p - vec2f(0., e), motif, seed);
  let d = (*S).joint2.z * .1;
  let sl = vec2f(hx / g.x, hy / g.y) * d / (2. * e);
  s.normal = normalize(s.normal - (c.t * sl.x + c.b * sl.y) * k);
  s.albedo *= mix(.8, mix(.6, 1.02, h), k);
  s.ao *= mix(.85, mix(.55, 1., h), k);
  return s;
}

// ---- CN Tower. World axis x, z and level from which its heights count
const CN = vec3f(-731.85, -3., 921.15);
// Glazed lift shaft behind concrete-coloured beams that stand a hand's breadth in front of the glass. uv = metres from
// its middle, height above CN.y.
// Show parameters: 0 lower colour, 1 upper colour + split height, 2 pulse (place, width, strength, twinkle), 3 heights
// of the three lifts
fn cnLift(c: LmCtx) -> Surface {
  let P = 1.09;
  let H = .21;
  let out = .3;
  let y = c.uv.y;
  let fw = c.fw;
  let near = lmFade(1.1, max(fw.x, fw.y));
  let par = -c.v.xy / c.v.z;
  let rise = clamp(par.y * out, H - P, P - H);
  let post = lmPulse(c.uv.x + 1.62, 3.24, 0., .1, fw.x) + lmPulse(c.uv.x + 1.62, 3.24, 3.14, 3.24, fw.x);
  let bar = sat(lmPulse(y, P, 0., H, fw.y) + post);
  let under = (1. - bar) * select(lmPulse(y, P, H, H - rise, fw.y), lmPulse(y, P, P - rise, P, fw.y), rise > 0.);
  let g = sat(1. - bar - under);
  // guide rails, then the back wall
  let q = c.uv + clamp(par * .75, vec2f(-4.), vec2f(4.));
  let w = c.uv + clamp(par * 1.7, vec2f(-7.), vec2f(7.));
  let rail = lmLine(q.x, .81, .08, fw.x) * step(abs(q.x), 1.5);
  var s = lmWall(c, c.uv);
  let sunny = sat(dot(c.n, frame.sunDir.xyz)) * smoothstep(-.2, .5, w.x * sign(dot(c.t, frame.sunDir.xyz)) * -1. + .6);
  let back = mix(vec3f(.045, .055, .05), vec3f(.16, .17, .15), sunny) * (1. - .5 * lmLine(w.y, 3.3, .4, fw.y));
  let wall = s.albedo;
  s.albedo = wall * (bar + under * .8) + mix(back, vec3f(.13), rail) * g;
  s.model = M_GLASS;
  s.metal = 0.;
  s.rough = mix(.55, .07, g);
  s.aux = .12 * g;
  s.ao *= 1. - .55 * under - .15 * g;
  s.normal = normalize(c.n * (bar + g + .02) - c.b * under * sign(rise) + (hash1(u32(i32(floor(y / P))) + c.lm) - .5) *
    .02 * c.t * g);
  let night = lmChannel(c.st).w;
  let lo = lmState.show[0];
  let hi = lmState.show[1];
  let pu = lmState.show[2];
  let t = y / 335.;
  var led = mix(lo.rgb, hi.rgb, smoothstep(hi.w - .012, hi.w + .012, t));
  let d = fract(t - pu.x + .5) - .5;
  led = mix(led, vec3f(luma(led)) + 3., pu.z * exp(-sq(d / max(pu.y, .001))));
  // two columns of lamps between the rails
  let tw = hash1b(u32(i32(floor(y / P))), u32(frame.time.x * 6.) + u32(c.uv.x > 0.));
  led *= 1. - pu.w * .8 * step(.45, tw);
  let col = exp(-sq((abs(q.x) - .8) / .34)) + .25;
  let dots = mix(1., .5 + sq(cos(PI * q.y / P)), near * .7);
  s.emissive = led * night * (col * dots * g * .34 + .05 * under + .02 * bar);
  // the lift itself
  let id = select(select(2u, 1u, c.n.x < -.2), 0u, c.n.x > .2);
  let cy = q.y - lmState.show[3][id];
  let cab = sat((1.35 - abs(q.x)) / max(fw.x, .02)) * sat(cy / max(fw.y, .02)) * sat((3.4 - cy) / max(fw.y, .02)) * g;
  s.albedo = mix(s.albedo, vec3f(.5, .48, .44), cab);
  s.emissive = mix(s.emissive, vec3f(1.5, 1.35, 1.1) * mix(.15, 1., frame.skyAvg.w) * (.45 + .55 * step(2.1, cy)),
    cab * .9);
  return s;
}
// Slip-formed concrete: fine casting lines, tone changes from one lift to the next, dark joints with lighter repairs,
// rust runs; and the shadow of the pod, which is out of reach of the shadow maps
fn cnConcrete(c: LmCtx) -> Surface {
  var s = lmWall(c, c.uv);
  let h = c.p.y - CN.y;
  let fw = c.fw;
  let u = c.uv.x;
  let face = u32(i32(c.n.x * 3.) + 9) * 977u + u32(i32(c.n.z * 3.) + 9) * 61u;
  let fine = lmFbm(vec2f(u * .11, h * 2.6), max(fw.x * .11, fw.y * 2.6), 21u) - .5;
  let day = lmFbm(vec2f(u * .01 + 5., h * .27), max(fw.x * .01, fw.y * .27), 23u) - .5;
  let form = lmFbm(vec2f(u * 1.9, h * .035), max(fw.x * 1.9, fw.y * .035), 25u) - .5;
  let board = lmFbm(vec2f(u * .04, h * 7.), max(fw.x * .04, fw.y * 7.), 35u) - .5;
  var k = 1. + fine * .26 + board * .14 + day * .3 + form * .045;
  let J = 11.3;
  let row = floor(h / J);
  let jy = h - (row + .5) * J;
  let on = step(.3, hash1(u32(row) + 40u));
  k *= 1. - on * (.16 * exp(-sq(jy / .1)) + .1 * exp(-sq(jy / .55)) *
    (.4 + 1.2 * lmFbm(vec2f(u * .3, h * .4), max(fw.x * .3, fw.y * .4), 33u)));
  // a few patches of new mortar
  let cell = vec2f(1.7, .62);
  let g = vec2f(u, jy) / cell;
  let ci = floor(g);
  let id = u32(i32(ci.x)) + u32(row) * 131u + face;
  let r = hash2f(id, u32(i32(ci.y)) + 7u);
  let z = hash2f(id, u32(i32(ci.y)) + 91u);
  let f = fract(g) - .5;
  let share = exp(-sq(jy / .8)) * .13 + .002;
  let mend = step(r.x, share) * smoothstep(0., .05, mix(.12, .46, r.y) - abs(f.x)) *
    smoothstep(0., .1, mix(.2, .44, z.x) - abs(f.y)) * lmFade(.6, max(fw.x, fw.y));
  s.albedo *= mix(vec3f(k), k * mix(vec3f(1.05, 1.05, 1.06), vec3f(1.2, 1.215, 1.24), z.y), mend);
  let run = smoothstep(.6, .78, lmFbm(vec2f(u * .8, h * .025 + 9.), max(fw.x * .8, fw.y * .025), 27u)) *
    smoothstep(.45, .75, lmFbm(vec2f(u * .3, h * .02), max(fw.x * .3, fw.y * .02), 29u));
  s.albedo *= mix(vec3f(1.), vec3f(.86, .77, .66), run * .3);
  s.rough = sat(s.rough + .05);
  s.albedo *= 1. - cnPodShade(c);
  return s;
}
// share of the lit colour that the pod (a stack of discs) takes away from the direct sun
fn cnPodShade(c: LmCtx) -> f32 {
  let L = frame.sunDir.xyz;
  let h = c.p.y - CN.y;
  if (h > 341. || L.y < .02) { return 0.; }
  let q = c.p.xz - CN.xz;
  var cover = 0.;
  var disc = array<vec2f, 4>(vec2f(337., 21.), vec2f(347., 22.), vec2f(354., 22.7), vec2f(366., 16.5));
  for (var i = 0u; i < 4u; i++) {
    let t = (disc[i].x - h) / L.y;
    let pen = t * .005 + .05;
    cover = max(cover, smoothstep(disc[i].y + pen, disc[i].y - pen, length(q + L.xz * t)));
  }
  let sun = luma(frame.sunColor.rgb) * sat(dot(c.n, L));
  let sky = luma(frame.skyAvg.rgb) * PI * .5 + luma(frame.sunColor.rgb) * .04;
  return cover * sun / max(sun + sky, 1e-4);
}
