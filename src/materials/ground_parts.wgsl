diagnostic(off, derivative_uniformity);
// Building blocks of the ground surface: asphalt, streetcar slab, sidewalk, curb, gutter, soft ground, and what
// weather does to them.
// tools/tex/masks.py: fatigue cracks r distance (3 cm), g order of opening; utility cuts b distance (+-32 cm), a tone
@group(3) @binding(0) var roadTex: texture_2d_array<f32>;

struct Ground {
  // world x, z; f, fs: long and short side of the pixel footprint in metres
  p: vec2f,
  dx: vec2f,
  dy: vec2f,
  f: f32,
  fs: f32,
  // the street's own axes: x along the traffic, y across. straight: 1 where the lane follows a world axis
  st: vec2f,
  sx: vec2f,
  sy: vec2f,
  straight: f32,
  // hand: +1 where wheel grows with st.y, else -1
  lane: bool,
  wheel: f32,
  width: f32,
  hand: f32,
  edge: f32,
  cls: u32,
  fl: u32,
  // asphalt: finished tone of this street and its wear, 0 just paved .. 1 falling apart (table in
  // tools/city/net_sections.py)
  look: vec2f,
  // weatherMask at 32 m, 7.3 m and 520 m per repeat
  M: vec4f,
  K: vec4f,
  D: vec4f,
  // 1 in the wheel paths; long shallow troughs along the traffic, 0 deep .. 1
  rut: f32,
  flow: f32
}
// slope of the bumps along st; low: how much deeper than its surroundings (puddles)
struct Layer { albedo: vec3f, rough: f32, slope: vec2f, ao: f32, height: f32, low: f32 }

fn rotK(v: vec2f) -> vec2f { return vec2f(.8 * v.x - .6 * v.y, .6 * v.x + .8 * v.y); }
/** gradient in world x, z of a quantity whose screen derivatives are ax, ay */
fn worldGrad(ax: f32, ay: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let d = dx.x * dy.y - dx.y * dy.x;
  return vec2f(ax * dy.y - ay * dx.y, ay * dx.x - ax * dy.x) / select(d, 1e-12, abs(d) < 1e-12);
}
/** Share of the pixel covered by a line of width w at distance d, footprint f across it: thin lines fade instead of
 *  breaking up */
fn line(d: f32, w: f32, f: f32) -> f32 {
  return clamp((.5 * (w + f) - abs(d)) / f, 0., min(1., w / f));
}
/** Lines of width w every `period` metres; far away they become an even tone */
fn joints(x: f32, period: f32, w: f32, f: f32) -> f32 {
  return max(line((fract(x / period + .5) - .5) * period, w, f), min(1., w / period) * smoothstep(.35, 1., f / period));
}
fn toLayer(t: MatSample) -> Layer {
  return Layer(t.albedo, t.rough, t.nrm.xy / t.nrm.z, t.ao, t.height, 0.);
}
fn across(g: Ground) -> f32 { return max(length(vec2f(g.sx.y, g.sy.y)), .001); }
/** Another surface laid over the one below, k = coverage */
fn lay(L: ptr<function, Layer>, t: Layer, tone: f32, k: f32) {
  (*L).albedo = mix((*L).albedo, t.albedo * tone, k);
  (*L).slope = mix((*L).slope, t.slope, k);
  (*L).rough = mix((*L).rough, t.rough, k);
  (*L).ao = mix((*L).ao, t.ao, k);
  (*L).height = mix((*L).height, t.height, k);
}

/** Two randomly shifted copies of the texture, swapped along the contours of slow noise k and joined where their
 *  stones interlock: no repeat at any distance */
fn noTile(m: Material, p: vec2f, dx: vec2f, dy: vec2f, k: f32) -> MatSample {
  let l = k * 9.;
  let i = floor(l);
  let w = smoothstep(.32, .68, l - i);
  let ia = u32(i + 64.);
  if (w <= 0.) { return sampleMaterialGrad(m, p + hash2f(ia, 7u) * 19., dx, dy); }
  let b = sampleMaterialGrad(m, p + hash2f(ia + 1u, 7u) * 19., dx, dy);
  if (w >= 1.) { return b; }
  let a = sampleMaterialGrad(m, p + hash2f(ia, 7u) * 19., dx, dy);
  let x = sat((w * 1.6 - .3) + (b.height - a.height) * .9);
  return MatSample(mix(a.albedo, b.albedo, x), mix(a.height, b.height, x), mix(a.nrm, b.nrm, x),
    mix(a.rough, b.rough, x), mix(a.ao, b.ao, x));
}
fn noTileK(g: Ground) -> f32 { return g.M.a * .75 + g.K.a * .35 + g.K.r * .12; }

struct RoadTile { r: vec4f, h: u32 }
/** One tile of utility cuts: any of 8 variants in any of 4 flips. Authored for 12 m; other sizes blow the cuts up into
 *  larger repairs */
fn roadTile(g: Ground, size: f32, seed: u32) -> RoadTile {
  let h = hashI2(vec2i(floor(g.st / size)), seed);
  let q = select(vec2f(1.), vec2f(-1.), vec2<bool>((h & 8u) != 0u, (h & 16u) != 0u)) / size;
  return RoadTile(textureSampleGrad(roadTex, sampRepeat, g.st * q, i32(h & 7u), g.sx * q, g.sy * q), h);
}
/** One crack in every `period` metres of q.x, running along q.y. Path, width and gaps come from noise, so no two are alike and none blurs close up.
 along: pixel footprint along q.y; show: 0 no crack .. 1 every one of them; seal: share poured with tar; clean: 1 in concrete, whose edges do not crumble */
fn crack(L: ptr<function, Layer>, g: Ground, q: vec2f, along: f32, period: f32, seed: i32, show: f32, seal: f32,
  clean: f32) {
  let c = floor(q.x / period);
  let i = hashI2(vec2i(i32(c), seed), 91u);
  let h = vec4f(f32(i & 255u), f32((i >> 8u) & 255u), f32((i >> 16u) & 255u), f32(i >> 24u)) / 255.;
  let tar = h.z < seal;
  let a = textureSampleLevel(weatherMask, sampRepeat, vec2f(q.y / 32., h.x),
    max(log2(along * 32.), select(0., 5., tar)));
  let b = textureSampleLevel(weatherMask, sampRepeat, vec2f(q.y / 9.3, h.y),
    max(log2(along * 110.), select(0., 4., tar)));
  // an open crack jumps from stone to stone, the hand that pours the tar draws smooth bends
  let bend = sin(q.y * vec4f(.83, 2.1, 4.7, 9.3) + h * 40.) * vec4f(.27, .11, .035, .010);
  let path = select((a.a - .5) * 1.3 + (a.r - .5) * .5 + (b.b - .4) * .30, dot(bend, vec4f(1.)) + (a.a - .5) * .5, tar);
  let x = q.x - (c + .5 + .3 * (fract(h.z * 17.) - .5)) * period - path * min(1., period * .18);
  let F = clamp(abs(dpdx(x)) + abs(dpdy(x)), .7 * sqrt(g.f * g.fs), g.f);
  let alive = sat((show + (a.a - .5) * .9 - h.w) * 5.);
  if (alive <= 0.) { return; }
  // here and there it splits in two and joins again
  let d = min(abs(x), abs(x - max(0., b.a - select(.56, .70, tar)) * (.3 + 1.5 * b.r) * (1. - clean)));
  if (tar) {
    let k = line(d, smoothstep(.0, .4, alive) * (.042 + .04 * b.r) * (1. - .5 * clean), F);
    (*L).albedo = mix((*L).albedo, vec3f(.0225, .022, .0225) * (1. + g.K.b * .7), k * .95);
    (*L).rough = mix((*L).rough, .40 + .24 * g.K.b, k);
    (*L).slope *= 1. - .85 * k;
    return;
  }
  let gape = smoothstep(.12, .9, b.r);
  let wide = alive * (1. + 1.2 * sat(show - 1.));
  let grain = ((*L).height - .5) * (1. - smoothstep(.006, .02, g.f));
  let e = d + grain * .006;
  let rim = line(d + grain * .03, wide * (.012 + .05 * smoothstep(.5, .95, b.b)) * (1. - .6 * clean), F);
  let k = line(e, wide * mix(.0018 + .0095 * gape * gape, .0012 + .003 * gape, clean), F);
  (*L).albedo *= 1. - mix(.30, .15, clean) * rim;
  (*L).albedo = mix((*L).albedo, vec3f(.027, .024, .021), k * .92);
  (*L).ao *= 1. - .5 * k;
  (*L).low += .10 * k + .04 * rim;
}
/** Asphalt that gives way under the wheels, k 0..1: long cracks along the traffic first, then the links between them;
 *  in the worst spots the surface crumbles down to the dark grit */
fn fatigue(L: ptr<function, Layer>, g: Ground, k: f32) {
  if (k <= 0.) { return; }
  let t = textureSampleGrad(roadTex, sampRepeat, g.st / 5., i32(hashI2(vec2i(i32(floor(g.st.x / 40.)), 3), 17u) & 7u),
    g.sx / 5., g.sy / 5.);
  let d = t.r * .03;
  let F = clamp(abs(dpdx(d)) + abs(dpdy(d)), .7 * sqrt(g.f * g.fs), g.f);
  let grain = ((*L).height - .5) * (1. - smoothstep(.006, .02, g.f));
  let open = sat((k * 1.15 - t.g) * 4.);
  let w = .007 * open * (.35 + 1.2 * g.K.b);
  let c = mix(line(d + grain * .005, w, F), w * 12., smoothstep(.02, .06, F));
  let lost = smoothstep(.6, 1., k) * smoothstep(.54, .72, g.K.r * .45 + t.g * .30 + g.K.b * .25 + grain * .40);
  (*L).albedo *= (1. - .08 * k) * (1. - .32 * lost);
  (*L).albedo = mix((*L).albedo, vec3f(.030, .026, .022), c * .9);
  (*L).ao *= 1. - .5 * c;
  (*L).slope *= 1. + .8 * lost;
  (*L).low += .10 * c + .25 * lost;
}
/** Dirt, tyre rubber and dust drawn out along the traffic */
fn streaks(g: Ground) -> vec4f {
  let k = vec2f(1. / 70., .2);
  return mix(vec4f(.5), textureSampleGrad(weatherMask, sampRepeat, g.st * k, g.sx * k, g.sy * k), g.straight);
}

/** how much is lying around: next to nothing in summer, a lot from October to December */
fn leafFall() -> f32 {
  let d = frame.time.w;
  return .035 + .55 * smoothstep(270., 300., d) * (1. - smoothstep(335., 360., d)) + .1 * smoothstep(80., 100., d) *
    (1. - smoothstep(120., 150., d));
}
/** Fallen leaves and scraps, density 0..1. Two layers of jittered cells; turns into plain tint when a leaf is smaller
 *  than a pixel */
fn litter(L: ptr<function, Layer>, p: vec2f, density: f32, f: f32) {
  let near = 1. - smoothstep(.012, .035, f);
  let mean = vec3f(.105, .066, .03);
  (*L).albedo = mix((*L).albedo, mean, density * .30 * (1. - near));
  if (near <= 0. || density <= 0.) { return; }
  // out of season only last year's are left, bleached
  let stale = .85 - .85 * smoothstep(262., 285., frame.time.w) * (1. - smoothstep(330., 350., frame.time.w));
  for (var k = 0u; k < 2u; k++) {
    let c = .085 + .03 * f32(k);
    let q = p / c + f32(k) * 7.31;
    let h = hashI2(vec2i(floor(q)), 31u + k);
    if (f32(h & 1023u) / 1023. > density) { continue; }
    let r = vec3f(f32((h >> 10u) & 127u), f32((h >> 17u) & 127u), f32((h >> 24u) & 127u)) / 127.;
    let a = r.x * TAU;
    let v = (fract(q) - .5 - (r.yz - .5) * .3) * c;
    let u = vec2f(v.x * cos(a) + v.y * sin(a), v.y * cos(a) - v.x * sin(a)) / (.022 + .016 * r.y);
    let e = abs(u.y) - .52 * (1. - u.x * u.x) - .06 * sin(u.x * 11. + r.z * 9.);
    let on = (1. - smoothstep(-.12, .02 + f * 18., max(e, abs(u.x) - 1.))) * near;
    if (on <= 0.) { continue; }
    let col = mix(mix(mix(vec3f(.17, .085, .025), vec3f(.26, .17, .045), r.y), vec3f(.075, .046, .026), r.z * r.z),
      vec3f(.125, .095, .066) * (.6 + .8 * r.y), stale);
    (*L).albedo = mix((*L).albedo, col * (.8 + .5 * abs(u.y)), on);
    (*L).slope = mix((*L).slope, vec2f(r.y - .5, r.z - .5) * .5, on);
    (*L).rough = mix((*L).rough, .62, on);
  }
}

/** Marks sprayed by the utility locators before somebody digs: a dashed line with an arrow. Yellow gas, orange
 *  telecom, red hydro, blue water, green sewer, pink survey */
fn locates(L: ptr<function, Layer>, g: Ground) {
  let near = 1. - smoothstep(.03, .08, g.f);
  let c = 6.5;
  let q = g.st / c;
  let h = hashI2(vec2i(floor(q)), 41u);
  if (near <= 0. || (h & 31u) > 2u) { return; }
  let r = vec4f(f32((h >> 5u) & 63u), f32((h >> 11u) & 63u), f32((h >> 17u) & 63u), f32((h >> 23u) & 63u)) / 63.;
  let a = (r.x - .5) * .5 + select(0., 1.5708, r.w > .6);
  var v = (fract(q) - .5) * c;
  v = vec2f(v.x * cos(a) + v.y * sin(a), v.y * cos(a) - v.x * sin(a));
  v.y += .02 * sin(v.x * 5. + r.z * 9.);
  let len = mix(.35, 1.7, r.y);
  let dash = .14 - abs(fract(v.x / .74) - .5) * .74;
  let e = vec2f(len - v.x, abs(v.y));
  let d = min(max(max(abs(v.y), abs(v.x) - len), select(-1., dash, len > .8)), max(abs(e.x - e.y) * .7071, e.y - .13));
  let col = array<vec3f, 6>(vec3f(.62, .47, .05), vec3f(.62, .17, .03), vec3f(.55, .06, .05), vec3f(.05, .18, .52),
    vec3f(.07, .36, .13), vec3f(.68, .13, .26))[min(u32(r.z * 6.), 5u)];
  let k = smoothstep(.034 + g.f * .6, .008, d + ((*L).height - .5) * .02) * near * mix(.25, .85, r.w * r.w);
  (*L).albedo = mix((*L).albedo, col, k);
  (*L).rough = mix((*L).rough, .6, k * .5);
}

/** What tyres do to a lane: x the two wheel paths, y the oil line between them */
fn traffic(g: Ground) -> vec2f {
  let tc = abs(g.wheel - .5) * g.width;
  let o = (tc - .85) / .33;
  return vec2f(exp(-o * o), exp(-tc * tc / .12) * select(1., 1.5, (g.fl & 4u) != 0u));
}

fn asphalt(m: Material, mat: u32, g: ptr<function, Ground>) -> Layer {
  let G = *g;
  let M = G.M;
  let K = G.K;
  let f = G.f;
  let ft = across(G);
  let fast = G.cls <= 1u;
  var L = toLayer(noTile(m, G.st, G.sx, G.sy, noTileK(G)));
  var age = sat(G.look.y + (M.b - .5) * .3);
  // ---- tone: old streets are bleached by salt, their limestone chips worn bare, each to its own degree. 1.08 makes
  // up for the dirt that follows
  let scan = select(select(.157, .141, mat == MAT_ASPHALT_HIGHWAY), .085, mat == MAT_ASPHALT_NEW);
  L.albedo *= G.look.x * 1.08 / scan * mix(vec3f(.985, 1., 1.03), vec3f(1.01, 1., .98), sat(G.look.x * 9. - .7)) *
    mix(.87, 1.13, sat((M.a - .5) * .9 + (K.a - .5) * .5 + .5)) * (1. + (K.b - .5) * .16);
  // ---- larger repairs, some stretches milled and paved anew
  // no saw cut is quite straight
  var W = vec4f(.45);
  if (f < .05) {
    W = mix(textureSampleGrad(weatherMask, sampRepeat, G.st / 1.9, G.sx / 1.9, G.sy / 1.9), W,
      smoothstep(.015, .05, f));
  }
  let crook = (K.r - .5) * .05 + (W.b - .5) * .022;
  let B = roadTile(G, 48., 5u);
  let bd = (B.r.b - .5) * 2.56 + crook;
  let isBig = f32((B.h >> 16u) & 255u) / 255. < .10 + .75 * age;
  let big = select(0., smoothstep(f * .5 + .004, -f * .5 - .004, bd), isBig);
  let young = select(0., big, B.r.a < .35 && mat == MAT_ASPHALT);
  L.albedo *= 1. + .10 * (big - young);
  if (young > 0.) {
    lay(&L, toLayer(noTile(materials[MAT_ASPHALT_NEW], G.st, G.sx, G.sy, noTileK(G))), 1.2, young);
  }
  age *= 1. - .6 * young;
  // ---- utility cuts, patched with finer black mix
  let T = roadTile(G, 12., 3u);
  let hasCut = f32((T.h >> 8u) & 255u) / 255. < select(.10 + .75 * age, .06, fast);
  let cut = (T.r.b - .5) * .64 + crook;
  let inCut = select(0., smoothstep(f * .5 + .004, -f * .5 - .004, cut), hasCut);
  if (inCut > 0.) {
    lay(&L, toLayer(sampleMaterialGrad(materials[MAT_ASPHALT_PATCH], G.st + hash2f(T.h, 3u) * 5., G.sx, G.sy)),
      mix(1., 1.9, smoothstep(.3, 1., T.r.a)) * mix(.80, 1.24, sat(K.a * .8 + W.b * .5 - .15)), inCut);
  }
  // single stones and whole clusters have been torn out
  let old = age * (1. - inCut);
  let pit = smoothstep(.90, 1.02, W.b + (K.b - .5) * .22) * smoothstep(.35, .8, old) * smoothstep(.40, .75, K.r);
  L.albedo *= 1. - .34 * pit;
  L.ao *= 1. - .35 * pit;
  L.low += .10 * pit;
  // ---- traffic
  let S = streaks(G);
  var w = vec2f(0.);
  if (G.lane) {
    w = traffic(G);
    let busy = select(.6, 1., G.cls <= 4u);
    L.albedo *= 1. - (.13 * w.x + .24 * w.y * sat(.4 + 1.2 * (S.r - .3))) * busy;
    L.albedo *= 1. + (S.b - .5) * .34 * busy;
    L.rough = mix(L.rough, L.rough * .88, w.x * busy);
    L.slope *= 1. - .35 * w.x * busy;
    L.low += .10 * w.x * age - .05;
    // the seam between two paving lanes opens first; along some stretches somebody has poured tar over it
    let side = select(G.wheel, G.wheel - 1., G.wheel > .5) * G.width * G.hand + (K.r - .5) * .05;
    let tar = smoothstep(.56, .61, G.D.r * .5 + S.a * .5) * step(.3, age);
    let seam = line(side, mix(.001 + .014 * K.b * K.b, .034 + .03 * K.b, tar), ft) *
      max(tar, smoothstep(.45, .55, S.a * .5 + old * .6));
    L.albedo = mix(L.albedo, vec3f(.024), seam * mix(.85, .94, tar));
    L.rough = mix(L.rough, .40 + .24 * K.b, seam * tar);
    L.slope *= 1. - .85 * seam * tar;
    // a tenth of the wheel paths; on worn-out streets most of them and patches between
    if (G.cls > 1u) {
      fatigue(&L, G, smoothstep(.75, .90,
        S.a * .75 + w.x * .25 + (K.r - .5) * .10 + (old - .6) * .30 + .16 * smoothstep(.75, 1., old)) * (1. - inCut));
    }
  }
  (*g).rut = w.x;
  (*g).flow = S.r;
  // ---- frost cracks across the street every few metres, longer ones along it, sealed or open; and the tar bead
  // around repairs
  if (f < .8) {
    let seal = select(.28, .85, fast);
    let show = old * 1.5 + select(-.05, .25, fast);
    crack(&L, G, G.st, ft, 5.6, 1, show, seal, 0.);
    crack(&L, G, G.st.yx, max(length(vec2f(G.sx.x, G.sy.x)), .001), 2.9, 2, show * .6 - .15, seal * .5, 0.);
  }
  let hem = min(line(cut, mix(.020, .070, W.b), max(f, .003)) * f32(hasCut && (T.h & 0x30000u) != 0u) +
    line(bd, select(.014, mix(.030, .075, W.b), (B.h & 0x400u) != 0u), max(f, .003)) * f32(isBig), 1.) *
    mix(.2, 1., smoothstep(.27, .40, K.a));
  L.albedo = mix(L.albedo, vec3f(.0225, .022, .0225) * (1. + K.b * .7), hem * .94);
  L.rough = mix(L.rough, .40 + .24 * K.b, hem);
  L.slope *= 1. - .85 * hem;
  // ---- the side of the road: grit, leaves, drips under parked cars
  let near = 1. - smoothstep(.05, .9 + K.b, G.edge);
  let grit = near * smoothstep(.35, .8, K.b);
  L.albedo = mix(L.albedo, vec3f(.135, .121, .102) * (.7 + .6 * L.height), grit * .5);
  L.rough = mix(L.rough, .93, grit * .6);
  let spot = smoothstep(.74, .95, K.b * .7 + S.r * .3 + near * .05);
  L.albedo *= 1. - .30 * spot;
  L.rough -= .07 * spot;
  if (G.edge < 1.4) {
    litter(&L, G.p, leafFall() * smoothstep(1.3, .1, G.edge) * smoothstep(.35, .8, K.b + near * .2), f);
  }
  if (G.cls > 1u) { locates(&L, G); }
  L.low += .30 * exp(-G.edge / .35);
  return L;
}

/** Streetcar allowance: concrete bays cast between and beside the rails, joints straight across all of them, tyre
 *  rubber, rust along the steel */
fn track(m: Material, g: ptr<function, Ground>) -> Layer {
  // brushed across the lane
  let G = *g;
  let M = G.M;
  let K = G.K;
  let f = G.f;
  var L = toLayer(noTile(m, G.st.yx, G.sx.yx, G.sy.yx, noTileK(G)));
  let mean = m.tint.rgb * vec3f(.338, .317, .285);
  L.albedo = mix(mean, L.albedo, .55) * 1.12;
  L.slope = L.slope.yx * .45;
  L.albedo *= mix(.88, 1.07, M.a * .7 + K.a * .3) * (1. - .12 * smoothstep(.45, .95, K.b));
  // bays 3 m long; those between and beside the rails were cast one after the other, so each has its own tone. In a
  // junction there is no lane to follow and the bays lie on the grid
  let tc = (G.wheel - .5) * G.width;
  let row = u32(i32(select(floor(G.st.y / 3.05), sign(tc) * step(.7475, abs(tc)), G.lane)) + 4096);
  let sl = select(0., .05, G.lane);
  let x = G.st.x + sl * tc;
  let d = (.5 - abs(fract(x / 3.05) - .5)) * 3.05;
  let bay = hash2f(u32(i32(floor(x / 3.05)) + 65536), row);
  let fx = max(abs(G.sx.x + sl * G.sx.y) + abs(G.sy.x + sl * G.sy.y), .002);
  let jw = (.010 + .012 * K.r) * select(1.5, 1., G.lane);
  var j = line(d + (K.b - .5) * .010, jw, fx);
  if (!G.lane) { j = max(j, joints(G.st.y, 3.05, jw, f)); }
  j = max(j, .005 * smoothstep(1., 3., fx)) * mix(.35, 1., smoothstep(.36, .56, M.a));
  L.albedo *= mix(.90, 1.05, bay.x) * mix(1., 1.14, step(.92, bay.y)) * (1. - .16 * smoothstep(.12, .0, d));
  L.albedo = mix(L.albedo, vec3f(.036, .034, .031), j * .92);
  L.rough = mix(L.rough, .72, j);
  L.slope *= 1. - .8 * j;
  // crossings take the blows of two lines
  if (bay.y < select(.55, .22, G.lane)) {
    crack(&L, G, vec2f(x, G.st.y), across(G), 3.05, 7, .85, select(.5, .25, G.lane), 1.);
  }
  if (!G.lane) { return L; }
  let w = traffic(G);
  let S = streaks(G);
  (*g).rut = w.x;
  (*g).flow = S.r;
  L.albedo *= (1. - .12 * w.x - .18 * w.y) * (1. + (S.b - .5) * .30);
  L.rough -= .07 * w.x;
  // rust; soft, because the rails leave the middle of the lane where it narrows
  let r = abs(abs(tc) - .7475);
  L.albedo = mix(L.albedo, vec3f(.150, .108, .076), smoothstep(.12 + .16 * S.b, .04, r) * .32);
  L.low += .08 * smoothstep(.12, .05, r) - .10;
  return L;
}

/** The furnishing band behind the curb, laid stone by stone. Which stones: the City's paving style in the wheel byte,
 *  index into STYLES of tools/city/net_sections.py */
fn pavers(g: Ground, uv: vec2f, uvx: vec2f, uvy: vec2f, fu: f32, fv: f32) -> Layer {
  let grey = vec3f(.285, .272, .250);
  let coal = vec3f(.115, .113, .110);
  let red = vec3f(.172, .114, .093);
  let brown = vec3f(.138, .104, .086);
  let rose = vec3f(.300, .248, .228);
  let steel = vec3f(.240, .238, .232);
  let pale = vec3f(.325, .312, .290);
  let slate = vec3f(.140, .160, .140);
  let buff = vec3f(.330, .270, .185);
  let clay = vec3f(.250, .126, .088);
  // the two colours; w: share of the second, how it is laid (0 at random, 1 every fifth, 2 as a chessboard)
  let two = array<array<vec4f, 2>,
    20>( array(vec4f(grey, .3), vec4f(grey * .9, 0.)), array(vec4f(red, .4), vec4f(brown, 0.)),
    array(vec4f(red, .4), vec4f(brown, 0.)), array(vec4f(grey, .3), vec4f(grey * .9, 0.)),
    array(vec4f(red, .25), vec4f(coal, 0.)), array(vec4f(coal, .3), vec4f(coal * 1.3, 0.)),
    array(vec4f(rose, .3), vec4f(rose * .85, 0.)), array(vec4f(steel, .3), vec4f(steel * .85, 0.)),
    array(vec4f(pale, .4), vec4f(steel, 0.)), array(vec4f(grey, .3), vec4f(rose, 0.)),
    array(vec4f(grey, .2), vec4f(coal, 1.)), array(vec4f(buff, .5), vec4f(clay, 0.)),
    array(vec4f(buff, .5), vec4f(clay, 2.)), array(vec4f(slate, .3), vec4f(slate * .85, 0.)),
    array(vec4f(grey, .4), vec4f(coal, 0.)), array(vec4f(grey, .25), vec4f(coal, 0.)),
    array(vec4f(grey, .4), vec4f(slate, 0.)), array(vec4f(coal, .3), vec4f(grey, 0.)),
    array(vec4f(rose * .8, .4), vec4f(steel, 0.)), array(vec4f(red, .4), vec4f(steel, 0.)));
  let code = min(u32(g.wheel * 255. + .5), 19u);
  let c = two[code];
  let S = select(select(vec2f(.2), vec2f(1.29, .35), code == 8u), vec2f(.1), code == 18u);
  let granite = (code >= 5u && code <= 8u) || code == 18u;
  let near = 1. - smoothstep(.25, .8, max(fu, fv) / S.y);
  let q = uv / S;
  let id = vec2i(floor(q));
  let h = hashI2(id, 51u);
  let r = vec4f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u), f32(h >> 24u)) / 255.;
  let odd = select(select(r.x < c[0].w, ((id.x * 2 + id.y) % 5 + 5) % 5 == 0, c[1].w == 1.), ((id.x + id.y) & 1) == 0,
    c[1].w == 2.);
  var L = toLayer(sampleMaterialGrad(materials[select(MAT_CONCRETE_ROUGH, MAT_GRANITE, granite)], uv + r.yz * 3., uvx,
    uvy));
  let grain = luma(L.albedo) / select(.26, .295, granite);
  let K = g.K;
  L.albedo = mix(mix(c[0].rgb, c[1].rgb, c[0].w), select(c[0].rgb, c[1].rgb, odd) * mix(.90, 1.10, r.w), near) *
    mix(1., grain, .8) * mix(1.08, .74, sat(K.b * .8 + (g.M.b - .5) * .35));
  L.rough = max(L.rough, .55);
  L.slope += (r.yz - .5) * .035 * near;
  let j = max(joints(uv.x, S.x, .006, fu), joints(uv.y, S.y, .006, fv));
  L.albedo = mix(L.albedo, vec3f(.080, .073, .062), .8 * j);
  L.ao *= 1. - .4 * j;
  L.low += .08 * j;
  litter(&L, g.p, leafFall() * .5 * smoothstep(.5, .85, K.b), g.f);
  return L;
}

/** Concrete in the frame of the curb (uv: along it, away from the road): sidewalks, curb tops, aprons, paver strips */
fn sidewalk(m: Material, mat: u32, g: Ground, uv: vec2f, uvx: vec2f, uvy: vec2f) -> Layer {
  let f = g.f;
  let fu = max(length(vec2f(uvx.x, uvy.x)), .002);
  let fv = max(length(vec2f(uvx.y, uvy.y)), .002);
  let K = g.K;
  let M = g.M;
  if (mat == MAT_PAVER || mat == MAT_BRICK_DARK || mat == MAT_GRANITE) {
    return pavers(g, uv, uvx, uvy, fu, fv);
  }
  if (mat != MAT_SIDEWALK) {
    var L = toLayer(sampleMaterialGrad(m, uv, uvx, uvy));
    L.albedo *= mix(.88, 1.1, K.a) * (1. + (K.b - .5) * .2);
    if (mat == MAT_CURB || mat == MAT_CONCRETE) {
      let j = joints(uv.x + 1.5, 3., .008, fu);
      L.albedo *= 1. - .6 * j;
      L.ao *= 1. - .4 * j;
      if (mat == MAT_CURB) { scuff(&L, g, uv.x, uv.y); }
    }
    else {
      L.albedo *= 1. - .25 * smoothstep(.4, .9, K.b);
    }
    litter(&L, g.p, leafFall() * .5 * smoothstep(.5, .85, K.b), f);
    return L;
  }
  // slabs: 1.5 m bays along the street, rows of 1.8 m across; every bay was poured, finished and stained on its own day
  let S = vec2f(1.52, 1.83);
  let q = uv / S + vec2f(0., .06);
  let id = vec2i(floor(q));
  let e = (fract(q) - .5) * S;
  let h = hashI2(id, 11u);
  let r = vec4f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u), f32(h >> 24u)) / 255.;
  let du = .5 * S.x - abs(e.x);
  let dv = .5 * S.y - abs(e.y);
  let busy = mix(.4, 1., g.D.r);
  // broom strokes run across the walk: texture x = v
  // some finishers press harder
  var L = toLayer(sampleMaterialGrad(m, uv.yx + r.xy * 9., uvx.yx, uvy.yx));
  L.slope = L.slope.yx * mix(.45, .85, r.w);
  let fresh = step(.94, r.z);
  let grime = mix(.8, .3, fresh);
  L.albedo *= mix(vec3f(.92, .916, .906), vec3f(1.055), r.x) * mix(1., 1.09, fresh);
  L.albedo *= mix(1.06, .80, sat(K.b * grime + (M.b - .5) * .35)) * mix(.93, 1.07, M.a);
  // trowelled margin and tooled joint
  let near = 1. - smoothstep(.006, .03, f);
  let margin = (1. - smoothstep(.045, .055, min(du, dv))) * near;
  L.slope *= 1. - .8 * margin;
  L.rough -= .1 * margin;
  L.albedo *= 1. + .05 * margin;
  let j = max(joints(uv.x, S.x, .010, fu), joints(uv.y + .06 * S.y, S.y, .010, fv));
  L.albedo *= 1. - .68 * j;
  L.ao *= 1. - .5 * j;
  L.low += .10 * j;
  L.slope += near * vec2f(sign(e.x) * smoothstep(.016, .004, du), sign(e.y) * smoothstep(.016, .004, dv)) * .55 +
    (r.xy - .5) * .014;
  if (r.w > .84 && fresh < .5) {
    if (r.z < .6) {
      crack(&L, g, uv, fv, S.x, 11, .95, 0., 1.);
    } else {
      crack(&L, g, vec2f(uv.y + .06 * S.y, uv.x), fu, S.y, 12, .95, 0., 1.);
    }
  }
  if (near > 0.) {  // chewing gum and drink stains, thicker where people wait; now and then the year the bay was poured
    for (var k = 0u; k < 2u; k++) {
      let c = .17 + .11 * f32(k);
      let gq = uv / c + f32(k) * 3.7;
      let gh = hashI2(vec2i(floor(gq)), 21u + k);
      let gr = vec3f(f32(gh & 255u), f32((gh >> 8u) & 255u), f32((gh >> 16u) & 255u)) / 255.;
      if (gr.x > .34 * busy) { continue; }
      let gum = (1. - smoothstep(.007 + .008 * gr.x, .010 + .008 * gr.x + f,
        length((fract(gq) - .3 - .4 * gr.yz) * c))) * near;
      L.albedo *= 1. - gum * mix(.62, .25, gr.y);
      L.rough -= .12 * gum;
      L.slope *= 1. - .6 * gum;
    }
    if ((h & 31u) == 5u) {
      let hand = -sign((uvx.x * uvy.y - uvx.y * uvy.x) * (g.dx.x * g.dy.y - g.dx.y * g.dy.x));
      let s = stamp(vec2f(e.x * hand, e.y + .5 * S.y - .3), 1962u + (h >> 8u) % 63u);
      L.albedo *= 1. - .30 * s * near;
      L.ao *= 1. - .3 * s * near;
    }
  }
  // cars cross here
  if ((g.fl & 8u) != 0u) {
    L.albedo *= mix(vec3f(.90, .89, .88), vec3f(.70, .69, .68), smoothstep(.35, .8, K.b));
    L.rough -= .05;
  }
  locates(&L, g);
  L.albedo *= 1. - .035 * busy * (1. - near);
  L.albedo *= 1. - .20 * smoothstep(.80, .97, K.b * .70 + M.b * .30) * busy;
  litter(&L, g.p, leafFall() * .55 * smoothstep(.55, .9, K.b), f);
  return L;
}
/** The year pressed into wet concrete, digits 7 cm high, readable from the road side. 3 x 5 cells per digit, corners
 *  rounded by interpolation */
fn stamp(q: vec2f, year: u32) -> f32 {
  let c = vec2f(q.x / .055 + 2., .5 - q.y / .07);
  if (c.y < -.2 || c.y > 1.2 || c.x < 0. || c.x >= 4.) { return 0.; }
  let font = array<u32, 10>(0x7b6fu, 0x2492u, 0x73e7u, 0x73cfu, 0x5bc9u, 0x79cfu, 0x79efu, 0x7249u, 0x7befu, 0x7bcfu);
  var pow = array<u32, 4>(1000u, 100u, 10u, 1u);
  let bits = font[(year / pow[u32(c.x)]) % 10u];
  let g = vec2f(fract(c.x) * 4.4 - 1.2, c.y * 5. - .5);
  let i = vec2i(floor(g));
  let t = smoothstep(vec2f(0.), vec2f(1.), fract(g));
  var v = vec4f(0.);
  for (var k = 0; k < 4; k++) {
    let a = i + vec2i(k & 1, k >> 1u);
    if (a.x >= 0 && a.x < 3 && a.y >= 0 && a.y < 5) {
      v[k] = f32((bits >> u32(14 - a.y * 3 - a.x)) & 1u);
    }
  }
  return smoothstep(.35, .6, mix(mix(v.x, v.y, t.x), mix(v.z, v.w, t.x), t.y));
}
/** Black tyre rubber along the shoulder of a curb; d = distance from its edge */
fn scuff(L: ptr<function, Layer>, g: Ground, u: f32, d: f32) {
  let s = textureSampleLevel(weatherMask, sampRepeat, vec2f(u / 21., .37), clamp(log2(g.f * 48.), 0., 9.));
  let k = smoothstep(.52, .8, s.b) * smoothstep(.12, .01, d);
  (*L).albedo *= 1. - .55 * k;
  (*L).rough -= .15 * k;
}
/** The upright side of a curb, uv: along it, height above the road */
fn curbFace(m: Material, g: Ground, uv: vec2f, uvx: vec2f, uvy: vec2f) -> Layer {
  var L = toLayer(sampleMaterialGrad(m, uv, uvx, uvy));
  let s = textureSampleLevel(weatherMask, sampRepeat, uv / vec2f(17., 1.7), clamp(log2(g.f * 60.), 0., 8.));
  let j = joints(uv.x + 1.5, 3., .008, max(length(vec2f(uvx.x, uvy.x)), .002));
  L.albedo *= (.85 + .25 * s.a) * (1. - .6 * j) * (1. - .28 * smoothstep(.07, .0, uv.y) * (.4 + s.b));
  scuff(&L, g, uv.x, abs(uv.y - .10));
  return L;
}
/** Quay walls, retaining walls, ends of slabs: uv along and up */
fn wallFace(m: Material, g: Ground, uv: vec2f, uvx: vec2f, uvy: vec2f) -> Layer {
  var L = toLayer(sampleMaterialGrad(m, uv, uvx, uvy));
  let s = textureSampleGrad(weatherMask, sampRepeat, uv * vec2f(1., -1.) / 14., uvx / 14., uvy / 14.);
  L.albedo *= mix(.8, 1.08, s.a) * (1. - .45 * s.g) * (1. - .3 * smoothstep(.5, .9, s.b));
  return L;
}
/** Concrete gutter pan, uv.y = minus the distance from the curb: wet dirt hugs the curb, dust creeps in from the
 *  road */
fn pan(m: Material, g: Ground, uv: vec2f, uvx: vec2f, uvy: vec2f) -> Layer {
  var L = toLayer(noTile(m, uv, uvx, uvy, noTileK(g)));
  L.slope *= .6;
  let q = vec2f(1. / 23., .35);
  let s = textureSampleGrad(weatherMask, sampRepeat, uv * q, uvx * q, uvy * q);
  let d = -uv.y;
  let K = g.K;
  L.albedo *= mix(.72, .95, s.a) * (1. - .22 * smoothstep(.22, .42, d));
  let j = joints(uv.x + 1.5, 3., .008, max(length(vec2f(uvx.x, uvy.x)), .002));
  L.albedo *= 1. - .6 * j;
  let dirt = sat(smoothstep(.03 + .30 * s.b, 0., d) * 1.1 + .35 * smoothstep(.5, .9, s.b));
  L.albedo = mix(L.albedo, vec3f(.104, .094, .080) * (.7 + .6 * L.height), dirt * .8);
  L.rough = mix(L.rough, .93, dirt);
  L.low += .42;
  litter(&L, g.p, leafFall() * smoothstep(.40, .05, d) * smoothstep(.3, .7, s.b), g.f);
  return L;
}

fn grassSeason(a: f32) -> vec3f {
  let d = frame.time.w;
  let green = smoothstep(95., 135., d) * (1. - smoothstep(285., 330., d));
  return mix(vec3f(1.75, 1.08, 1.7) * mix(.9, 1.15, a),
    mix(vec3f(.92, 1., .9), vec3f(1.28, 1.08, 1.15), sat(a * 1.6 - .6)), green);
}
/** Everything without a street frame, on world axes: plazas, lots, lanes, parks, rail yards */
fn plain(m: Material, mat: u32, tag: u32, g: Ground) -> Layer {
  let M = g.M;
  let K = g.K;
  var L: Layer;
  let tone = M.a * .6 + K.a * .4;
  if (tag == TAG_COBBLE) {
    L = toLayer(sampleMaterialGrad(m, g.st, g.sx, g.sy));
    L.albedo *= mix(.80, 1.14, tone) * (1. + (K.b - .5) * .3);
    L.low += .12 * (1. - L.height);
    litter(&L, g.p, leafFall() * .4 * smoothstep(.55, .9, K.b), g.f);
    return L;
  }
  L = toLayer(noTile(m, g.st, g.sx, g.sy, noTileK(g)));
  // on a wide beach the blotches of the scan would line up
  if ((tag == TAG_DIRT || tag == TAG_GRAVEL) && g.f > .03) {
    L.albedo = mix(L.albedo, textureSampleLevel(matAlbedo, sampRepeat, vec2f(.5), i32(m.ids.x), 10.).rgb * m.tint.rgb,
      .85 * smoothstep(.03, .2, g.f));
  }
  L.albedo *= mix(.86, 1.12, tone) * (1. + (K.b - .5) * .2);
  if (tag == TAG_GRASS) {
    L.albedo *= grassSeason(sat(K.a * .6 + M.a * .7 - .15)) *
      mix(vec3f(.80, .86, .82), vec3f(1.32, 1.16, 1.25), sat(K.r * .6 + M.r * .7 - .15));
    let bare = smoothstep(.72, .95, K.b * .7 + M.b * .35 + .12 * smoothstep(.6, 0., g.edge));
    L.albedo = mix(L.albedo, vec3f(.095, .072, .052) * (.6 + .8 * L.height), bare * .8);
    litter(&L, g.p, leafFall() * .8 * smoothstep(.2, .8, K.b), g.f);
  // laneway bays 3.6 x 4.6 m: settled, cracked, oily down the middle
  } else if (mat == MAT_CONCRETE_ROUGH || mat == MAT_CONCRETE_ROAD) {
    let S = vec2f(4.6, 3.6);
    let id = vec2i(floor(g.st / S + .5));
    let h = hashI2(id, 13u);
    let j = max(joints(g.st.x + 2.3, S.x, .014, g.f), joints(g.st.y + 1.8, S.y, .014, g.f));
    L.albedo *= mix(.78, 1.08, f32(h & 255u) / 255.);
    crack(&L, g, g.st + vec2f(2.3, 0.), across(g), 4.6, 21, .8, .3, .6);
    crack(&L, g, vec2f(g.st.y + 1.8, g.st.x), max(length(vec2f(g.sx.x, g.sy.x)), .001), 3.6, 22, .55, .3, .6);
    L.albedo = mix(L.albedo, vec3f(.03), .7 * j) * (1. - .35 * smoothstep(.55, .9, K.b * .6 + M.b * .4));
    L.ao *= 1. - .5 * j;
    L.low += .15 * j;
  }
  return L;
}

/** Height of the ploughed bank along the curb, metres (vertex stage). Road side: a steep bank inside the gutter; land
 *  side: tapers off over the walk; the curb face (up = its height above the road) is buried between them */
fn windrow(edge: f32, cls: u32, fl: u32, p: vec2f, face: bool, up: f32) -> f32 {
  let c = frame.weather.z;
  let street = (fl & 64u) != 0u;
  if (c <= 0. || !street || (fl & (16u | 8u | 2u)) != 0u) { return 0.; }
  let bank = c * (.06 + .26 * vnoise(p * .45, 5u));
  let fill = min(1., c * 1.6);
  if (face) { return bank + max(0., .15 - up) * fill; }
  // the last 3 cm of the curb are its bevel
  return select(bank * smoothstep(.9, 0., edge) + max(0., .03 - edge) * fill,
    (bank + .15 * fill) * smoothstep(.41, .04, edge), (fl & 32u) != 0u);
}

fn groundWeather(s: ptr<function, Surface>, L: Layer, g: Ground, ng: vec3f, porous: f32, open: f32, steep: bool,
  walk: bool, tag: u32) {
  let w = frame.weather;
  let wet = w.x * open;
  let snow = w.z * open;
  if (wet + snow <= 0.) { return; }
  // ---- water: soaked stone, then a film where the level tops the ground, with single stones poking through at the
  // shore
  if (wet > 0.) {
    let h = g.M.r * .45 + g.K.r * .30 + g.flow * .25 + (L.height - .5) * .05 * (1. - smoothstep(.01, .05, g.f)) -
      L.low + select(0., .12, walk);
    let level = frame.weather2.x * open * .66;
    let depth = select(level - h, -1., steep || tag == TAG_GRASS);
    let film = smoothstep(0., .012 + g.f * .2, depth);
    let damp = smoothstep(-.12, 0., depth);
    let dry = (1. - wet) * (.6 * h + .35 * g.rut + .25);
    soak(s, max(sat(wet * 1.5 - dry * 1.4), damp * min(1., wet * 3.)), porous, ng);
    // drops burst on the bare wet stone too
    let r = select(ripples(g.p, g.f), vec2f(0.), steep);
    (*s).normal = normalize((*s).normal - vec3f(r.x, 0., r.y) * .4 * wet);
    if (film > 0.) {
      let far = smoothstep(4., 60., distance(g.p, frame.camPos.xz));
      let n = normalize(vec3f(-r.x, 1., -r.y));
      (*s).normal = normalize(mix((*s).normal, n, film));
      (*s).rough = mix((*s).rough, .035 + .05 * far + .10 * frame.weather.y * (.3 + .7 * far), film);
      (*s).albedo *= 1. - .35 * film * sat(depth * 5.);
      (*s).ao = mix((*s).ao, 1., film);
      (*s).aux = film;
    }
  }
  if (snow > 0.) { groundSnow(s, L, g, ng, snow, steep, walk, tag); }
}
/** Thickness and dirt by place: ploughed and salted main streets keep brown slush between bare wheel paths, side
 *  streets pack it down, banks of broken lumps line the curbs */
fn groundSnow(s: ptr<function, Surface>, L: Layer, g: Ground, ng: vec3f, c: f32, steep: bool, walk: bool,
  tag: u32) {
  let K = g.K;
  let M = g.M;
  let road = tag == TAG_ASPHALT || (g.fl & 34u) != 0u;
  let main = road && g.cls <= 4u;
  let curb = (g.fl & 64u) != 0u;
  // everything is drawn out along the traffic where wheels have rolled over it
  var n1 = K.b;
  if (g.lane) {
    let k = vec2f(1. / 34., 1. / 2.9);
    n1 = textureSampleGrad(weatherMask, sampRepeat, g.st * k, g.sx * k, g.sy * k).b;
  }
  let noise = n1 * .55 + M.r * .45 - .5;
  // bed: the thickness without noise, whose slope lights the banks
  var deep = .13;
  var dirt = .03;
  var bank = 0.;
  var bed = deep;
  if (road) {
    if (main) {
      deep = select(.004, mix(.022, -.045, g.rut), g.lane);
      dirt = .80;
    } else {
      deep = select(.05, mix(.055, .012, g.rut), g.lane);
      dirt = .25 + .38 * g.rut;
    }
    bank = smoothstep(.95, .30, g.edge + noise * .5) * select(1., 0., (g.fl & 9u) != 0u || g.cls > 5u);
    bed = mix(deep, .20, smoothstep(.95, .30, g.edge));
    deep = mix(deep, .20, bank);
    dirt = mix(dirt, .22 + .55 * smoothstep(.05, .7, g.edge), bank);
  } else if (walk) {
    bank = smoothstep(1., .35, g.edge) * f32(curb);
    deep = mix(.028, .12, bank);
    bed = deep;
    dirt = mix(.20, .10, bank);
  }
  // the scan: boot prints that point along the walk, stretched to tyre marks on the road
  let q = select(vec2f(1.), vec2f(.85, .20), g.lane);
  let t = noTile(materials[MAT_SNOW], g.st.yx * q, g.sx.yx * q, g.sy.yx * q, noTileK(g));
  var h = t.height - .5;
  var ao = t.ao;
  var sl = t.nrm.yx * q.yx / t.nrm.z;
  let lump = bank * smoothstep(.28, .62, K.b * .7 + M.b * .3);
  if (lump > .02) {
    let b = sampleMaterialGrad(materials[MAT_GRAVEL], g.st * .32, g.sx * .32, g.sy * .32);
    h = mix(h, b.height - .5, lump);
    ao = mix(ao, b.ao, lump);
    sl = mix(sl, b.nrm.xy / b.nrm.z * .9, lump);
  }
  let d = deep * c * 1.25 + noise * .055 * (1.2 - c * .4) + (K.r - .5) * .02 + h * .024 - (L.height - .5) * .010;
  let buried = steep && curb;
  let k = select(smoothstep(0., .012 + g.f * .15, d) * select(1., .5, steep), smoothstep(.3, .6, c), buried);
  soak(s, sat(c * 1.4) * select(.4, 1., main || dirt > .5), .7, ng);  // meltwater and salt under and beside it
  if (k <= 0.) { return; }
  let gd = clamp(worldGrad(dpdx(bed), dpdy(bed), g.dx, g.dy), vec2f(-.9), vec2f(.9)) * c * select(1., 0., steep);
  let u = worldGrad(g.sx.x, g.sy.x, g.dx, g.dy);
  let v = worldGrad(g.sx.y, g.sy.y, g.dx, g.dy);
  let w = select(u * sl.x + v * sl.y, vec2f(0.), steep);
  let n = normalize(select(ng, vec3f(ng.x * .1, 1., ng.z * .1), curb && ng.y < .95) + vec3f(w.x, 0., w.y) *
    (1.1 - .3 * dirt) - vec3f(gd.x, 0., gd.y));
  snowCoat(s, k, n, sat(dirt + noise * .75 + (K.r - .5) * .22 - h * .35));
  (*s).albedo *= mix(1., (.86 + .22 * h) * mix(.7, 1., ao), k);
  (*s).aux *= 1. - k;
}
