// Building blocks for landmark finishes. Style fields are documented next to their Python names in
// tools/landmarks/common.py (FIELDS).
#include <common/material>
#include <common/hours>
#include </src/landmarks/state.wgsl>
struct LmStyle {
  ids: vec4u,
  color: vec4f,
  surf: vec4f,
  weather: vec4f,
  joint: vec4f,
  joint2: vec4f,
  rib: vec4f,
  grid: vec4f,
  win: vec4f,
  mull: vec4f,
  glass: vec4f,
  frame: vec4f,
  room: vec4f,
  lamp: vec4f,
  span: vec4f,
  misc: vec4f
}
@group(3) @binding(0) var<storage, read> lmStyles: array<LmStyle>;
@group(3) @binding(1) var<uniform> lmState: LmState;
// Everything a finish needs to know about the pixel. v = direction to the eye in (tangent, bitangent, normal) space,
// fw = pixel footprint in uv metres.
struct LmCtx {
  p: vec3f,
  uv: vec2f,
  n: vec3f,
  t: vec3f,
  b: vec3f,
  v: vec3f,
  dx: vec2f,
  dy: vec2f,
  fw: vec2f,
  st: u32,
  mat: u32,
  lm: u32,
  tint: vec3f,
  ao: f32,
  flood: f32
}

// ---- analytic filtering: every pattern returns its average over the pixel, so nothing shimmers and nothing has to be
// switched off
// share of [x - w/2, x + w/2] covered by [a, b] + k * period
fn lmPulse(x: f32, period: f32, a: f32, b: f32, w: f32) -> f32 {
  let q = vec2f(x - w * .5, x + w * .5) / period;
  let k = floor(q);
  let r = (q - k) * period;
  let s = k * (b - a) + clamp(r - a, vec2f(0.), vec2f(b - a));
  return sat((s.y - s.x) / w);
}
// lines centred on multiples of period
fn lmLine(x: f32, period: f32, width: f32, w: f32) -> f32 {
  return lmPulse(x + width * .5, period, 0., width, w);
}
fn lmFade(size: f32, w: f32) -> f32 { return sat(1.6 - 2.2 * w / size); }  // 1 while a feature of this size is resolved
// value noise, 4 octaves, base period 1, octaves smaller than the pixel fade to their mean
fn lmFbm(p: vec2f, w: f32, seed: u32) -> f32 {
  var q = p;
  var a = .5;
  var s = 0.;
  var f = w;
  for (var o = 0u; o < 4u; o++) {
    let k = lmFade(1., f);
    s += a * select(.5, mix(.5, vnoise(q, seed + o), k), k > 0.);
    q = q * 2.03 + 17.3;
    f *= 2.03;
    a *= .5;
  }
  return s * 1.0667;
}

// ---- plain walls: table material brought to the requested average colour, blocks or panels, ribs, weathering
fn lmBaseColor(c: LmCtx, tex: vec3f) -> vec3f {
  let st = &lmStyles[c.st];
  let col = (*st).color.rgb;
  if (col.r < 0.) { return tex * c.tint; }
  let m = materials[c.mat];
  let avg = max(textureSampleLevel(matAlbedo, sampRepeat, vec2f(.5), i32(m.ids.x), 14.).rgb * m.tint.rgb, vec3f(.004));
  return col * c.tint * mix(vec3f(1.), clamp(tex / avg, vec3f(.25), vec3f(2.5)), (*st).surf.x);
}
fn lmSolid(c: LmCtx) -> Surface { return lmWall(c, c.uv); }
fn lmWall(c: LmCtx, uv: vec2f) -> Surface {
  let st = &lmStyles[c.st];
  let m = materials[c.mat];
  let t = sampleMaterialGrad(m, uv, c.dx, c.dy);
  var s = defaultSurface();
  let sf = (*st).surf;
  let w = (*st).weather;
  let seed = (*st).ids.w;
  s.albedo = lmBaseColor(c, t.albedo);
  s.rough = select((*st).color.w, t.rough, (*st).color.w < 0.);
  s.metal = select(sf.z, m.scale.z, sf.z < 0.);
  s.ao = t.ao;
  if (sf.w > 0.) {
    s.model = M_GLASS;
    s.aux = sf.w;
  }
  var slope = t.nrm.xy / max(t.nrm.z, .2) * sf.y;
  // blocks, panels, pour lines
  let j = (*st).joint;
  if (j.y > 0.) {
    let j2 = (*st).joint2;
    let row = floor(uv.y / j.y);
    let u = uv.x + select(0., j2.y * j.x * f32(i32(row) & 1), j.x > 0.);
    let col = select(0., floor(u / max(j.x, .01)), j.x > 0.);
    let h = vec2f(hash1b(u32(i32(row)) ^ seed, u32(i32(col))), hash1b(u32(i32(col)) + 77u, u32(i32(row)) ^ seed));
    let near = lmFade(select(j.y, min(j.x, j.y), j.x > 0.), max(c.fw.x * f32(j.x > 0.), c.fw.y));
    let k = (h.x - .5) * 2. * j2.x * near;
    s.albedo *= (1. + k) * mix(vec3f(1.), vec3f(1. + .05 * (h.y - .5), 1., 1. - .08 * (h.y - .5)), j2.w * near);
    s.rough = sat(s.rough + (h.y - .5) * .06 * near);
    var line = lmLine(uv.y, j.y, j.z, c.fw.y);
    if (j.x > 0.) { line = max(line, lmLine(u, j.x, j.z, c.fw.x)); }
    s.albedo *= 1. - j.w * line;
    s.rough = mix(s.rough, .85, line * .6);
    let be = j.z * 1.4 + .004;
    let dv = (fract(uv.y / j.y + .5) - .5) * j.y;
    let du = select(9., (fract(u / max(j.x, .01) + .5) - .5) * j.x, j.x > 0.);
    let res = lmFade(be * 3., max(c.fw.x, c.fw.y)) * j2.z;
    slope += vec2f(-sign(du) * sat(1.5 - abs(du) / be), -sign(dv) * sat(1.5 - abs(dv) / be)) * res * .7;
  }
  // corrugation, seams, flutes
  let r = (*st).rib;
  if (r.x > 0.) {
    let x = select(uv.x, uv.y, r.w > .5) / r.x;
    let fw = select(c.fw.x, c.fw.y, r.w > .5) / r.x;
    let f = fract(x);
    let k = sat(1.4 - 2.2 * fw);
    var d = 0.;
    var shade = 1.;
    if (r.z < .5) {
      d = cos(f * TAU);
      shade = .82 + .18 * sin(f * TAU);
    } else if (r.z < 1.5) {
      d = smoothstep(.0, .06, f) * smoothstep(.22, .16, f) - smoothstep(.5, .56, f) * smoothstep(.72, .66, f);
      shade = select(.8, 1., f > .1 && f < .62);
    }
    else if (r.z < 2.5) {
      let q = abs(f - .5) * 2.;
      d = sign(f - .5) * smoothstep(.86, .93, q) * smoothstep(1., .96, q);
      shade = 1. - .35 * smoothstep(.9, 1., q);
    } else {
      d = 1. - 2. * f;
      shade = 1. - min(.45, r.y * 1.2) * pow(abs(d), 8.);
    }
    let g = d * r.y * k;
    slope += select(vec2f(-g, 0.), vec2f(0., -g), r.w > .5);
    s.albedo *= mix(select(.9, .97, r.z > 1.5), shade, k);
    s.rough = sat(s.rough + (1. - k) * r.y * select(.22, .05, r.z > 1.5));
  }
  // weathering: large tone changes, rain streaks, dirt where rain does not reach
  let mw = max(c.fw.x, c.fw.y);
  if (w.z > 0.) { s.albedo *= 1. + (lmFbm(uv / w.w + 3.7, mw / w.w, seed) - .5) * 2. * w.z; }
  if (w.x > 0. && abs(c.n.y) < .8) {
    let k = smoothstep(.42, .8, lmFbm(vec2f(uv.x * 1.7, uv.y * .06), max(c.fw.x * 1.7, c.fw.y * .06), seed + 9u)) *
      smoothstep(.3, .7, lmFbm(vec2f(uv.x * .4, uv.y * .09) + 31., max(c.fw.x * .4, c.fw.y * .09), seed + 5u));
    s.albedo *= 1. - w.x * k * .75;
    s.rough = sat(s.rough + .08 * k * w.x);
  }
  s.albedo *= 1. - w.y * .5 * sq(1. - c.ao);
  lmWeather(c, m.scale.w, &s, &slope);
  s.normal = normalize(c.n + c.t * slope.x + c.b * slope.y);
  return s;
}
// rain darkens porous walls and shines on ledges, snow settles on whatever faces up
fn lmWeather(c: LmCtx, porous: f32, s: ptr<function, Surface>, slope: ptr<function, vec2f>) {
  let wet = frame.weather.x * mix(.55, 1., sat(c.n.y * 2.)) * smoothstep(.2, .6, c.ao);
  (*s).albedo *= mix(1., mix(.96, .58, porous), wet);
  (*s).rough = mix((*s).rough, min((*s).rough, mix(.35, .12, sat(c.n.y))), wet * .8);
  let snow = frame.weather.z * smoothstep(.45, .8, c.n.y) * smoothstep(.25, .6, c.ao);
  if (snow > 0.) {
    (*s).albedo = mix((*s).albedo, vec3f(.8, .82, .86), snow);
    (*s).rough = mix((*s).rough, .75, snow);
    (*s).metal *= 1. - snow;
    (*s).aux *= 1. - snow;
    *slope *= 1. - snow * .8;
  }
}

// ---- glass: rooms behind it by ray-box intersection, bars, per-pane tilt
struct LmRoom { color: vec3f, glow: vec3f }
// Lobby or concourse: open for its whole length, floor slabs end a few metres behind the glass, columns, lamps in
// every ceiling, people near the front. Always lit as one. Flag 1 = a single storey whose ceiling starts at the glass.
fn lmHall(c: LmCtx, uv: vec2f, st: u32) -> LmRoom {
  let S = &lmStyles[st];
  let g = max((*S).grid.xy, vec2f(.01));
  let H = select(g.y * max(1., round(4.4 / g.y)), (*S).room.w, (*S).room.w >= 2.);
  let D = (*S).room.y;
  let W = max(g.x * (*S).room.x, 4.5);
  let lit = sat(lmLit(3u) * (*S).room.z);
  let seed = (*S).ids.w;
  let lamp = (*S).lamp.rgb * (*S).lamp.w;
  let mean = lamp * lit * .5;
  let k = lmFade(H * .7, max(c.fw.x, c.fw.y));
  if (k <= 0.) { return LmRoom(vec3f(.045), mean); }
  let d = vec3f(-c.v.x, -c.v.y, c.v.z) / c.v.z;
  let one = ((*S).ids.z & 1u) == 1u;
  let zs = select(min(D * .3, 3.2), 0., one);
  let ps = select(.4, 1.3, one);
  let a = vec2f(uv.x - (*S).win.x, uv.y);
  let e = a + d.xy * zs;
  let fl = floor(e.y / H);
  let y = e.y - fl * H;
  let edge = step(y, .1) + step(H - .5, y);
  var col = vec3f(.6, .58, .54);
  var l = .42;
  var z = zs;
  if (edge < .5) {
    let tb = D - zs;
    let ty = select(y - .1, H - .5 - y, d.y > 0.) / max(abs(d.y), 1e-4);
    let t = min(tb, ty);
    z = zs + t;
    let q = vec3f(e.x + d.x * t, y + d.y * t, z);
    let h = hash2f(u32(i32(floor(q.x / W))) ^ seed, u32(i32(fl)));
    if (t == tb) {
      let door = step(abs(fract(q.x / W + h.x * .4) - .5), .22) * step(q.y, H * .62);
      col = mix(mix(vec3f(.66, .6, .5), vec3f(.45, .36, .27), step(.6, h.y)), vec3f(.1), door * .8);
      l = mix(.62, .3, door) * mix(.8, 1.15, sat(q.y / H));
    }
    else if (d.y > 0.) {
      let r = vec2f(fract(q.x / 2.1), fract(z / 2.1)) - .5;
      col = vec3f(.72);
      l = mix(.5, 5., smoothstep(.12, .07, length(r)));
    } else {
      col = vec3f(.2, .18, .16);
      l = .34;
    }
    let cx = e.x + d.x * .9;
    let m = abs(fract(cx / W) - .5) * W;
    if (m > W * .5 - .32) {
      col = vec3f(.62, .6, .57);
      l = .36 + .2 * sq((m - W * .5 + .32) / .32);
      z = zs + .9;
    }
    let pz = zs + ps;
    let p = vec2f(e.x + d.x * ps, y + d.y * ps - .1);
    let id = floor(p.x / .85);
    let ph = hash2f(u32(i32(id)) + seed, u32(i32(fl)) + 7u);
    if (ph.x < .34 && p.y > 0.) {
      let o = p - vec2f((id + .3 + .4 * ph.y) * .85, 0.);
      let tall = 1.52 + .28 * ph.y;
      if (max(abs(o.x) - mix(.13, .23, sat(o.y / 1.2)), o.y - tall + .24) < 0. ||
        length(o - vec2f(0., tall - .1)) < .11) {
        col = mix(vec3f(.05), vec3f(.3, .12, .1), step(.8, fract(ph.y * 9.)));
        l = .1;
        z = pz;
      }
    }
  }
  let f = exp(-z * .05);
  return LmRoom(mix(vec3f(.045), col * .2 * f, k), mix(mean, lamp * lit * l * f, k));
}
// share of rooms with the light on at this hour (src/render/hours.ts)
fn lmLit(kind: u32) -> f32 {
  switch kind {
    case 1u: { return litShare(USE_OFFICE_OLD); }
    case 2u: { return litShare(USE_HOTEL); }
    case 3u: { return .9; }
    default: { return frame.night.y; }
  }
}
// Offices light up by tenant: some floors completely, some not at all, the rest in runs of a few rooms
// (docs/research/facades.md 9.2).
// one random pair per run of 1 to 2n-1 neighbours
fn lmRun(i: f32, n: f32, seed: u32, row: u32) -> vec2f {
  let b = floor(i / n);
  let j = floor(hash1b(u32(i32(b)) ^ seed, row) * n);
  return hash2f(u32(i32(select(b, b - 1., i - b * n < j))) + seed * 3u, row + 71u);
}
fn lmOffice(room: f32, lit: f32, seed: u32, row: u32) -> f32 {
  let f = hash1b(seed + 5u, row);
  let full = lit * lit * .9;
  let dark = sq(1. - lit) * .8;
  if (f < full) { return 1.; }
  if (f > 1. - dark) { return 0.; }
  return step(lmRun(room, 3., seed, row).x, (lit - full) / max(1. - full - dark, .05));
}
fn lmRoom(c: LmCtx, uv: vec2f, st: u32) -> LmRoom {
  let S = &lmStyles[st];
  let kind = u32((*S).mull.w + .5);
  let bay = select(3., (*S).grid.x, (*S).grid.x > 0.);
  let fl = select(3.8, (*S).grid.y, (*S).grid.y > 0.);
  let W = bay * max((*S).room.x, .2);
  let D = (*S).room.y;
  let lit = lmLit(kind) * (*S).room.z;
  let seed = (*S).ids.w;
  let lamp = (*S).lamp.rgb * (*S).lamp.w;
  if (kind == 0u) { return LmRoom(vec3f(.015), vec3f(0.)); }
  if (kind == 4u) { return LmRoom(vec3f(.03), lamp * sat(lit * 1.2)); }
  if (kind == 3u) { return lmHall(c, uv, st); }
  let u = uv.x - (*S).win.x;
  let cell = vec2f(floor(u / W), floor(uv.y / fl));
  let f = vec2f(u - cell.x * W, uv.y - cell.y * fl);
  let h = hash2f(u32(i32(cell.x)) ^ seed, u32(i32(cell.y)));
  let hf = hash1b(seed + 5u, u32(i32(cell.y)));
  let row = u32(i32(cell.y));
  let office = kind == 1u;
  let on = select(smoothstep(0., .04, lit - (h.x * .62 + hf * .38) * .98), lmOffice(cell.x, sat(lit), seed, row),
    office);
  let tone = mix(.75, 1.25, select(h.y, hf, office)) *
    select(vec3f(1.), mix(vec3f(1., .92, .78), vec3f(.96, 1., 1.12), fract(hf * 13.7)), office);
  let mean = lamp * sat(lit) * select(.5, .62, office);
  let k = lmFade(min(W, fl), max(c.fw.x, c.fw.y));
  if (k <= 0.) { return LmRoom(vec3f(.05), mean); }
  // eye ray going into the room: x along the wall, y up, z inward
  let d = vec3f(-c.v.x, -c.v.y, c.v.z);
  let tx = select(f.x / max(-d.x, 1e-4), (W - f.x) / max(d.x, 1e-4), d.x > 0.);
  let ty = select(f.y / max(-d.y, 1e-4), (fl - f.y) / max(d.y, 1e-4), d.y > 0.);
  let tz = D / d.z;
  let t = min(tz, min(tx, ty));
  let q = vec3f(f, 0.) + d * t;
  let wall = mix(vec3f(.62, .6, .56), vec3f(.5, .42, .33), step(.72, fract(h.y * 7.3)));
  var col = wall;
  var e = .55;
  let fade = exp(-q.z * .09);
  if (t == ty) {
    if (d.y > 0.) {
      let g = vec2f(fract(q.x / 2.4), fract(q.z / 2.4));
      col = vec3f(.7);
      e = mix(.6, 5.5, step(length(g - .5), .09));
      if (office) {
        e = .5 + 26. * lmPulse(q.x, 1.5, .15, 1.35, c.fw.x) *
          lmPulse(q.z, 3., 1.42, 1.57, c.fw.y * d.z / max(d.y, .02));
      }
    } else {
      col = vec3f(.16, .14, .13);
      e = .28;
    }
  }
  else if (t == tz) {
    e = .62;
    let pic = step(.35, fract(q.x / 2.1 + h.x)) * step(1., q.y) * step(q.y, 2.1);
    col = mix(col, vec3f(.25, .22, .2) + .3 * h.x, pic * .6);
  }
  // desks, chairs, people as silhouettes
  let tf = D * (.25 + .3 * h.y) / d.z;
  if (tf < t) {
    let qf = f + d.xy * tf;
    let ph = hashCell(vec2f(qf.x / .8 + h.x * 40., cell.y), seed + 3u);
    if (qf.y < .72 + .5 * step(.55, ph) * ph) {
      col = vec3f(.08, .07, .065) + .1 * ph;
      e = .16;
    }
  }
  var r = LmRoom(col * .22 * fade, lamp * tone * on * e * fade);
  let bl = (*S).room.w;
  if (bl > 0.) {
    let ib = floor(u / bay);
    let hb = select(hash2f(u32(i32(ib)) + 311u, row ^ seed),
      lmRun(ib, 5., seed + 40u, row) + vec2f(step(.6, hash1b(seed + 9u, row)) * 9., 0.), office);
    let drop = select(0., mix(.15, 1., hb.y), hb.x < bl * select(1., 1.6, office));
    let y = 1. - f.y / fl;
    if (y < drop) {
      let sl = .85 + .15 * mix(0., cos(uv.y * TAU / .05), lmFade(.05, c.fw.y));
      r = LmRoom(vec3f(.42, .4, .36) * sl, lamp * tone * on * .42 * sl);
    }
  }
  return LmRoom(mix(vec3f(.05), r.color, k), mix(mean, r.glow, k));
}
// frame and mullion share of a window rectangle repeated with `bay`
fn lmBars(uv: vec2f, x0: f32, y0: f32, ww: f32, wh: f32, st: u32, fw: vec2f, bay: vec2f) -> f32 {
  let S = &lmStyles[st];
  let n = max((*S).mull.xy, vec2f(1.));
  let mw = (*S).mull.z;
  let e = (*S).win.w;
  var a = 0.;
  if (e > 0.) {
    a = max(lmPulse(uv.x - x0, bay.x, 0., e, fw.x) + lmPulse(uv.x - x0, bay.x, ww - e, ww, fw.x),
      lmPulse(uv.y - y0, bay.y, 0., e, fw.y) + lmPulse(uv.y - y0, bay.y, wh - e, wh, fw.y));
  }
  if (n.x > 1.) { a = max(a, lmLine(uv.x - x0, ww / n.x, mw, fw.x)); }
  if (n.y > 1.) { a = max(a, lmLine(uv.y - y0, wh / n.y, mw, fw.y)); }
  return sat(a);
}
fn lmGlassNormal(c: LmCtx, cell: vec2f, st: u32) -> vec3f {
  let S = &lmStyles[st];
  let h = hash2f(u32(i32(cell.x)) ^ (*S).ids.w, u32(i32(cell.y)) + 19u) - .5;
  let a = (*S).misc.x * .0349;
  let w = vec2f(vnoise(c.uv * .9, 5u), vnoise(c.uv * .9 + 7., 6u)) - .5;
  let g = (h * 1.4 + w * .9) * a;
  return normalize(c.n + c.t * g.x + c.b * g.y);
}
// glass, opaque spandrel glass and bars, already weighted
fn lmGlassSurface(c: LmCtx, uv: vec2f, cell: vec2f, bars: f32, spand: f32) -> Surface {
  let S = &lmStyles[c.st];
  var s = defaultSurface();
  let rm = lmRoom(c, uv, c.st);
  let g = 1. - bars;
  let metal = max((*S).surf.z, 0.);
  let tint = (*S).glass.rgb * c.tint;
  s.model = M_GLASS;
  // daylight passes the pane twice, lamp light only once: same level, half the tint
  let once = sqrt(tint);
  let dye = once * (dot(tint, vec3f(.2126, .7152, .0722)) / max(dot(once, vec3f(.2126, .7152, .0722)), 1e-4));
  let inside = mix(rm.color * tint, tint, metal);
  s.albedo = mix(mix(inside, (*S).span.rgb, spand), (*S).frame.rgb, bars);
  s.emissive = rm.glow * dye * (g * (1. - spand));
  s.rough = mix(mix(.035, (*S).span.w, spand), (*S).frame.w, bars);
  s.metal = metal * g;
  s.aux = g * mix((*S).glass.w, (*S).misc.z, spand);
  s.normal = normalize(mix(lmGlassNormal(c, cell, c.st), c.n, bars));
  s.rough = sat(s.rough + .05 * (1. - lmFade((*S).grid.x + .5, max(c.fw.x, c.fw.y))));
  return s;
}
// the whole polygon is glass; grid (if any) places bars, spandrel_h an opaque band above each floor line
fn lmGlass(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  let g = (*S).grid;
  let bay = select(vec2f(1e4), g.xy, g.xy > vec2f(0.));
  let uv = c.uv - vec2f((*S).win.x, 0.);
  var bars = select(0., lmBars(uv, 0., 0., bay.x, bay.y, c.st, c.fw, bay), g.x > 0. || g.y > 0.);
  let sh = (*S).misc.y;
  let sp = select(0., lmPulse(uv.y, bay.y, 0., sh, c.fw.y), sh > 0.);
  // transom between spandrel and window
  if (sh > 0.) { bars = max(bars, lmLine(uv.y - sh, bay.y, (*S).mull.z, c.fw.y)); }
  var s = lmGlassSurface(c, c.uv, floor(uv / bay), bars, sp);
  var z = vec2f(0.);
  lmWeather(c, 0., &s, &z);
  return s;
}
fn lmWindows(c: LmCtx) -> Surface {  // regular windows cut into a wall by the shader
  let S = &lmStyles[c.st];
  let bay = (*S).grid.xy;
  let ww = (*S).grid.z;
  let wh = (*S).grid.w;
  let x0 = (bay.x - ww) * .5;
  let y0 = (*S).win.y;
  let uv = c.uv - vec2f((*S).win.x, 0.);
  let near = lmFade(min(ww, wh), max(c.fw.x, c.fw.y));
  let cov = lmPulse(uv.x, bay.x, x0, x0 + ww, c.fw.x) * lmPulse(uv.y, bay.y, y0, y0 + wh, c.fw.y);
  var w = lmWall(c, c.uv);
  if (cov <= .002) { return w; }
  // glass sits back in the wall: move the lookup along the eye ray, what falls outside the opening is the reveal
  let par = -c.v.xy / c.v.z * (*S).win.z * near;
  let q = uv + clamp(par, -vec2f(ww, wh) * .9, vec2f(ww, wh) * .9);
  let cell = floor(uv / bay);
  let l = q - cell * bay - vec2f(x0, y0);
  let inx = smoothstep(-c.fw.x, c.fw.x, l.x) * smoothstep(-c.fw.x, c.fw.x, ww - l.x);
  let iny = smoothstep(-c.fw.y, c.fw.y, l.y) * smoothstep(-c.fw.y, c.fw.y, wh - l.y);
  let open = mix(1., inx * iny, near);
  let bars = lmBars(q, x0, y0, ww, wh, c.st, c.fw, bay);
  let sh = (*S).misc.y;
  let sp = select(0., lmPulse(q.y - y0, bay.y, 0., sh, c.fw.y), sh > 0.);
  var g = lmGlassSurface(c, q + vec2f((*S).win.x, 0.),
    cell * 7. + floor(l / vec2f(ww, wh) * max((*S).mull.xy, vec2f(1.))), bars, sp);
  let shade = 1. - .35 * near * smoothstep(.35, 0., (wh - l.y) / max((*S).win.z * 2.5, .05));
  g.albedo *= shade;
  let k = cov * open;
  let rv = cov * (1. - open);
  w.albedo *= 1. - rv * .45;
  w.emissive = g.emissive * k;
  w.albedo = mix(w.albedo, g.albedo, k);
  w.rough = mix(w.rough, g.rough, k);
  w.metal = mix(w.metal, g.metal, k);
  w.aux = mix(w.aux, g.aux, k);
  w.normal = normalize(mix(w.normal, g.normal, k));
  w.model = M_GLASS;
  w.ao = mix(w.ao, 1., k);
  return w;
}
fn lmOpacity(c: LmCtx, a: f32) -> f32 {
  let S = &lmStyles[c.st];
  let g = (*S).grid;
  if ((*S).ids.x != 2u) { return a; }
  let bay = select(vec2f(1e4), g.xy, g.xy > vec2f(0.));
  let b = select(0., lmBars(c.uv - vec2f((*S).win.x, 0.), 0., 0., bay.x, bay.y, c.st, c.fw, bay), g.x > 0. || g.y > 0.);
  return mix((*S).misc.w, 1., b);
}

// ---- light
fn lmChannel(st: u32) -> vec4f { return lmState.ch[lmStyles[st].ids.y & 0xffffu]; }
fn lmLed(c: LmCtx) -> Surface {
  var s = lmWall(c, c.uv);
  s.emissive = lmChannel(c.st).rgb * lmStyles[c.st].misc.w * c.tint;
  s.rough = .35;
  return s;
}
fn lmSign(c: LmCtx) -> Surface {
  var s = lmWall(c, c.uv);
  let ch = lmChannel(c.st);
  s.emissive = ch.rgb * lmStyles[c.st].misc.w * (.86 + .14 * lmFbm(c.uv * 3., max(c.fw.x, c.fw.y) * 3., 3u));
  return s;
}
// video wall with slow abstract adverts: big shapes, gradients, bars. grid = content cell size in metres, joint x =
// LED pitch
fn lmScreen(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = defaultSurface();
  s.albedo = vec3f(.012);
  s.rough = .3;
  let sz = select(vec2f(12., 7.), (*S).grid.xy, (*S).grid.x > 0.);
  let cell = floor(c.uv / sz);
  let q = c.uv / sz - cell;
  let id = hash2U(u32(i32(cell.x)) + (*S).ids.w, u32(i32(cell.y)));
  let T = frame.time.x / 9. + hash1(id) * 9.;
  let n = u32(floor(T));
  let f = fract(T);
  let a = lmAdvert(q, sz, id + n, frame.time.x);
  let b = lmAdvert(q, sz, id + n + 1u, frame.time.x);
  let wipe = smoothstep(.93, 1., f);
  var col = mix(a, b, step(q.x, wipe * 1.001));
  let pitch = max((*S).joint.x, .012);
  let led = lmFade(pitch * 2., max(c.fw.x, c.fw.y));
  let g = abs(fract(c.uv / pitch) - .5);
  col *= mix(1., 1.9 * step(max(g.x, g.y), .37), led);
  s.emissive = col * lmChannel(c.st).rgb * (*S).misc.w;
  return s;
}
fn lmHue(h: f32) -> vec3f {
  return clamp(abs(fract(h + vec3f(0., .667, .333)) * 6. - 3.) - 1., vec3f(0.), vec3f(1.));
}
// our own abstract posters: no brands, no text. Colours in display space, squared at the end
fn lmAdvert(q: vec2f, sz: vec2f, id: u32, t: f32) -> vec3f {
  let h = hash2f(id, 3u);
  let k = hash2f(id, 9u);
  let dark = step(.45, k.y);
  let A = mix(mix(vec3f(1.), lmHue(h.x), .82), vec3f(.05, .055, .08) + .1 * lmHue(h.x), dark);
  let B = mix(vec3f(1.), lmHue(h.x + .33 + .34 * k.x), .85) * mix(.75, 1., dark);
  let ink = mix(vec3f(.06, .06, .09), vec3f(.96), dark);
  let p = (q - .5) * vec2f(sz.x / sz.y, 1.);
  let kind = hashU(id) % 6u;
  var c = A * mix(.78, 1.05, q.y);
  if (kind == 0u) {
    let o = vec2f(-.36, sin(t * .5) * .015);
    let r = length(p - o);
    c = mix(c, B, smoothstep(.31, .305, r));
    c = mix(c, ink, smoothstep(.2, .195, r) * smoothstep(.13, .135, r));
    c = lmLines(c, ink, p - vec2f(.38, 0.), .42);
  }
  else if (kind == 1u) {
    let a = p.x * .8 + p.y * .6 + t * .03;
    c = mix(c, B, step(.62, fract(a * 1.7)));
    c = mix(c, A, step(abs(p.y), .2));
    c = lmLines(c, ink, p, .62);
  }
  else if (kind == 2u) {
    let w = sin(p.x * 4. + t * .4) * .08 + sin(p.x * 9. - t * .3) * .03;
    c = mix(c, mix(vec3f(1., .8, .3), B, .3), smoothstep(.16, .155, length(p - vec2f(.3, .16))));
    c = mix(c, B * .75, smoothstep(.004, -.004, p.y + .05 - w));
    c = mix(c, B * .45, smoothstep(.004, -.004, p.y + .24 - w * .6 + .05 * cos(p.x * 3.)));
  }
  else if (kind == 3u) {
    let g = floor(q * vec2f(8., 5.));
    let r = hash1b(id, u32(g.x + g.y * 11.) + u32(t * .5) * 53u);
    c = mix(c, mix(B, ink, step(.86, r)), step(.55, r));
  }
  else if (kind == 4u) {
    c = mix(c, B * mix(.6, 1.1, q.y), step(q.x, .46));
    let r = abs(p - vec2f(-.44, -.02));
    c = mix(c, ink, step(max(r.x * 1.5, r.y), .24) * .92);
    c = lmLines(c, ink, p - vec2f(.42, .02), .36);
  }
  else {
    let r = length(p + vec2f(0., .75));
    c = mix(c, B, smoothstep(.0, .02, sin(r * 26. - t * 1.2)) * step(r, .95));
    c = mix(c, A, smoothstep(.36, .355, r));
    c = lmLines(c, ink, p - vec2f(0., .32), .5);
  }
  return c * c;
}
// stands for a headline and two lines of text
fn lmLines(c: vec3f, ink: vec3f, p: vec2f, w: f32) -> vec3f {
  let a = step(abs(p.y - .1), .065) * step(abs(p.x), w * .5) + step(abs(p.y + .03), .02) *
    step(abs(p.x + w * .06), w * .44) + step(abs(p.y + .1), .02) * step(abs(p.x + w * .15), w * .35);
  return mix(c, ink, sat(a) * .92);
}
fn lmWater(c: LmCtx) -> Surface {  // ponds and fountain basins: thin ripples over a dark bottom
  var s = defaultSurface();
  let t = frame.time.x;
  var g = vec2f(0.);
  var a = .05;
  var f = 1.1;
  for (var i = 0u; i < 4u; i++) {
    let d = vec2f(cos(f32(i) * 1.9 + .4), sin(f32(i) * 1.9 + .4));
    g += d * cos(dot(c.p.xz, d) * f * 3. + t * (1.2 + f * .6)) * a * lmFade(1.5 / f, max(c.fw.x, c.fw.y));
    f *= 1.83;
    a *= .72;
  }
  let base = lmStyles[c.st].color.rgb;
  s.albedo = select(vec3f(.03, .06, .065), base, base.r >= 0.);
  s.rough = .04;
  s.model = M_GLASS;
  s.normal = normalize(c.n + vec3f(g.x, 0., g.y));
  return s;
}
// Average diffuse colour for the GI height clipmap
fn lmAverage(c: LmCtx) -> vec3f {
  let S = &lmStyles[c.st];
  var a = (*S).color.rgb;
  if (a.r < 0.) {
    let m = materials[c.mat];
    a = textureSampleLevel(matAlbedo, sampRepeat, vec2f(.5), i32(m.ids.x), 14.).rgb * m.tint.rgb;
  }
  a *= c.tint;
  let g = (*S).grid;
  if ((*S).ids.x == 1u) {
    a = mix(a, vec3f(.06), sat(g.z * g.w / max(g.x * g.y, .01)));
  } else if ((*S).ids.x == 2u) {
    a = vec3f(.06);
  }
  return a;
}
