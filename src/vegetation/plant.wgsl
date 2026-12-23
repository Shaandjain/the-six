#include <common/math>
#include <common/hash>
#use frame
// Shared by every plant shader: data layouts, level of detail, seasons, leaf colour and wind. Layouts are written by
// src/vegetation/plants.ts and tools/vegetation/grow.ts.
// sh, sr: height and crown scale against the grown model
struct VegInst { pos: vec3f, sh: f32, sr: f32, yaw: f32, typ: u32, seed: u32 }
// dims: height, crown radius, crown base, trunk radius; info: species, impostor layer + reach to the side << 8 +
// lowest leaf << 16 (unorm8 of sphere radius and height)
struct VegType { sphere: vec4f, dims: vec4f, cards: array<vec2u, 4>, wood: array<vec2u, 3>, info: vec2u }
struct VegCluster { sphere: vec4f, first: u32, count: u32, bin: u32, pad: u32 }
struct VegCard { pos: vec3f, t: u32, n: u32, bent: u32, size: u32, bits: u32 }
struct VegNode { pos: vec3f, r: f32, axis: u32, xdir: u32, bits: u32, v: f32 }
struct VegSpecies {
  leafA: vec4f,  // rgb bright leaf, a = translucency
  leafB: vec4f,  // rgb dark leaf, a = roughness
  // two autumn colours leaves choose between; fallA.a = how patchy the turn is, fallB.a = share of leaves that stay on
  // all winter
  fallA: vec4f,
  fallB: vec4f,
  bloom: vec4f,  // rgb petals, a = atlas layer of the blossom twig, -1 = tint the leaves, -2 = none
  wood: vec4f,  // rgb bark, a = pattern: 0 ridged, 1 birch, 2 smooth with bands
  twig: vec4f,  // rgb twig colour, a = flutter
  days: vec4f,  // leaf out start, full leaf, colour start, colour peak (day of year)
  days2: vec4f,  // leaf fall start, end, blossom start, end
  misc: vec4f,  // leaf atlas layer, bark repeat height (m), bark depth, evergreen
  // shrub, petals in mixed colours, extra mip bias for needles, atlas layer of the winter twigs (0 = evergreen)
  misc2: vec4f,
  hull: array<vec4f, 16>,  // tight octagon of each of the four twigs, (u, v) pairs
}
/** One entry of a draw list, filled by cull.wgsl: x instance, y cluster | sides << 20 (leaves: bit 20 = no card
 *  shadows; wood: bit 22) | impostor fade << 24, z season (4 x unorm8), w lod keep and gust (pictures: extra width, 1
 *  in a wood) as 2 x f16 */
alias VegDraw = vec4u;
fn u8f(x: u32, s: u32) -> f32 { return f32((x >> s) & 255u) / 255.; }
fn octU(x: u32) -> vec3f { return octDecode(unpack2x16snorm(x)); }
fn oct8U(x: u32) -> vec3f { return octDecode(unpack4x8snorm(x).xy); }
// sc = (sin, cos), same sense as quat.fromYaw
fn yawRot(v: vec3f, sc: vec2f) -> vec3f {
  return vec3f(v.x * sc.y + v.z * sc.x, v.y, v.z * sc.y - v.x * sc.x);
}

// ---- level of detail. Cards are ranked; at distance d the first lodKeep(d) of them are drawn, a little larger, so
// trees thin out without a visible step. full = distance up to which nothing is dropped.
fn vegDist(I: VegInst, T: VegType) -> f32 {
  let c = I.pos + vec3f(0., T.sphere.y * I.sh, 0.);
  return max(0., distance(c, frame.camPos.xyz) - .5 * T.sphere.w * I.sr);
}
// 1 at 880 lines and a 59 degree lens
fn pixelScale() -> f32 { return frame.renderSize.y / (2. * frame.camFwd.w) / 780.; }
fn lodKeep(d: f32, full: f32) -> f32 {
  return clamp(pow(full * pixelScale() / max(d, .01), 1.2), .125, 1.);
}
fn lodSet(f: f32) -> u32 {
  return select(select(select(0u, 1u, f <= .5), 2u, f <= .25), 3u, f <= .1251);
}
fn cardGrow(rank: f32, f: f32) -> f32 { return sat((f - rank) / (f * .16)) * pow(1. / f, .4); }
/** distance where cards hand over to the impostor, half width of the dithered band */
fn impostorAt(I: VegInst, T: VegType) -> f32 {
  return clamp(T.dims.x * I.sh * 8.6 * pixelScale(), 26., 150.);
}
const IMP_BAND = .09;
fn ditherAt(p: vec2f) -> f32 {
  return fract(ign(floor(p)) + f32(frame.frameIdx.x & 63u) * .61803399 * f32((frame.frameIdx.y >> 6u) & 1u));
}

// ---- seasons: leaf-out 0..1, autumn colour 0..1, share of leaves still on the tree, blossom 0..1. Each tree runs a
// few days early or late.
fn season(days: vec4f, days2: vec4f, evergreen: f32, stay: f32, seed: u32) -> vec4f {
  let d = frame.time.w + (hash1(seed ^ 77u) - .5) * 9.;
  let bloom = sat((d - days2.z) / 5.) * sat((days2.w - d) / 6.);
  if (evergreen > .5) { return vec4f(1., 0., 1., bloom); }
  // dead oak leaves hang on until spring
  if (d < days.x) {
    let w = stay * smoothstep(118., 88., d);
    return vec4f(w, 1., w, bloom);
  }
  return vec4f(smoothstep(days.x, days.y, d), smoothstep(days.z, days.w, d),
    1. - (1. - stay) * smoothstep(days2.x, days2.y, d), bloom);
}
/** how much a crown shades itself: 1 in full leaf, bare branches still take a little light from each other */
fn leafed(ss: vec4f) -> f32 { return mix(.25, 1., min(1., min(ss.x, ss.z) + ss.w * .5)); }
/** How often a twig that covers the share c of a pixel is let through by the dither: more than it covers, because the
 *  temporal resolve loses part of a line that comes and goes, and because the eye follows thin dark lines */
fn thinLine(c: f32) -> f32 { return 1. - pow(1. - clamp(c, 0., .98), 2.4); }
/** Colour of one leaf. id and hue are random per leaf and per twig, tree per plant; ss = season state; sun = how
 *  exposed the twig is */
struct LeafLook { leafA: vec4f, leafB: vec4f, fallA: vec4f, fallB: vec4f }
fn leafColor(S: LeafLook, id: f32, hue: f32, tree: f32, ss: vec4f, sun: f32) -> vec3f {
  // young green leaves are light and yellowish
  let k = sat(.45 + (id - .5) * 1.05 + (hue - .5) * .2 + (tree - .5) * .35);
  var c = mix(S.leafB.rgb, S.leafA.rgb, k);
  c = mix(mix(c, S.leafA.rgb, .6) * mix(vec3f(1.), vec3f(1.45, 1.3, 1.), smoothstep(.5, 1.2, c.g / c.r)), c,
    smoothstep(.3, 1., ss.x));
  let order = mix(.5, fract(id * 7.13 + hue * .6), .35 + .5 * S.fallA.a) * .7 + (1. - sun) * .3;
  let turn = smoothstep(order - .14, order + .14, ss.y * 1.28 - .14);
  // the last leaves on the tree are dead and brown
  var f = mix(S.fallA.rgb, S.fallB.rgb, sat((tree - .5) * 1.5 + .5 + (id - .5) * .7 + (hue - .5) * .4)) *
    (.72 + .5 * id);
  f = mix(f, vec3f(.17, .105, .058) * (.6 + .7 * id), sat((.4 - ss.z) * 4.) * ss.y);
  let mid = mix(c * vec3f(1.9, 1.35, .8), f, .5);
  return select(mix(mid, f, turn * 2. - 1.), mix(c, mid, turn * 2.), turn < .5);
}

/** petals: planted flowers and hydrangeas come in the colours people buy */
fn petals(S: vec4f, mixed: f32, tree: f32) -> vec3f {
  let P = array<vec3f, 7>(vec3f(.46, .04, .05), vec3f(.42, .11, .22), vec3f(.62, .60, .54), vec3f(.60, .35, .05),
    vec3f(.22, .10, .33), vec3f(.52, .15, .05), vec3f(.55, .32, .38));
  return select(S.rgb, P[u32(tree * 6.999)], mixed > .5);
}

/** how much crown the sun has to cross to reach a point (p = offset from the foot in world directions), in crown
 *  radii */
fn sunPath(p: vec3f, T: VegType, S3: vec3f) -> f32 {
  let mid = (T.dims.x + T.dims.z) * .5;
  let rad = vec3f(T.dims.y, T.dims.x - mid, T.dims.y) * S3;
  let x = (p - vec3f(0., mid * S3.y, 0.)) / rad;
  let L = frame.sunDir.xyz / rad;
  let a = dot(L, L);
  let b = dot(x, L);
  return max(0., (sqrt(max(0., b * b - a * (dot(x, x) - 1.))) - b) / a) / rad.x;
}

// ---- wind. One travelling gust field for the whole city, then trunk, limb and leaf motion on top of it.
fn gustField(p: vec2f, t: f32) -> f32 {
  let W = frame.wind;
  let along = dot(p, W.xy);
  let across = dot(p, vec2f(-W.y, W.x));
  let q = vec2f((along - t * (W.z * 1.25 + .6)) / 24., across / 34.);
  // about 0 .. 1.4
  return vnoise(q + 40., 5u) * 1.15 + vnoise(q * 2.7 + 9., 6u) * .45 - .12;
}
fn windAmp() -> f32 { return pow(max(frame.wind.z, 0.), 1.25); }
/** how much wind a crown catches: bare branches hardly move */
fn sail(ss: vec4f) -> f32 { return mix(.3, 1., min(ss.x, ss.z)); }
/** displacement of a point of the tree: hold = sail(season), p relative to the root in world orientation, flex =
 *  metres of thin wood between it and the trunk */
fn sway(hold: f32, gust: f32, phase: f32, p: vec3f, H: f32, flex: f32, limb: f32, t: f32) -> vec3f {
  let A = windAmp() * hold;
  let W = frame.wind.xy;
  let dirW = vec3f(W.x, 0., W.y);
  let side = vec3f(-W.y, 0., W.x);
  let h = sat(p.y / H);
  let f0 = 2.2 * sqrt(11. / max(H, 1.));
  let lean = H * .0016 * A * h * h * (.35 + gust * (1. + .45 * sin(f0 * t + phase)));
  let cr = H * .0005 * A * h * h * sin(f0 * .83 * t + phase * 1.7);
  let ph = limb * 2.39 + phase;
  let a = flex * .0125 * A * (.25 + gust);
  let w1 = sin(t * 2.7 + ph);
  let w2 = sin(t * 4.3 + ph * 1.9 + p.x * .4);
  let w3 = sin(t * 3.4 + ph * 2.7 + p.z * .4);
  return dirW * (lean + a * (.5 + .55 * w1)) + side * (cr + a * .5 * w2) + vec3f(0., a * .6 * w3 - lean * h * .18, 0.);
}
/** extra push on low leaves next to the player car at speed */
fn carWake(p: vec3f) -> f32 {
  let v = frame.carVel.xyz;
  let sp = length(v.xz);
  if (sp < 4.) { return 0.; }
  let rel = p.xz - frame.carPos.xz;
  let f = v.xz / sp;
  let along = dot(rel, f);
  let across = abs(dot(rel, vec2f(-f.y, f.x)));
  return sat((sp - 4.) / 25.) * smoothstep(6., 1.5, across) * smoothstep(-26., -4., along) *
    smoothstep(5., 1., along) * smoothstep(5.5, 1., p.y - frame.carPos.y);
}
