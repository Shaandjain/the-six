#include <common/math>
// The look: exposed scene light in, display light out. One curve family for every display: `peak` is the brightest the
// screen can go relative to paper
// white (1 = SDR). Below the shoulder all members are the same function, so an SDR and an HDR screen agree on
// everything up to about half white.
const CONTRAST = 1.2;
const TOE = .0035;
const KNEE = 2.4;
const SLANT = .4;
fn curve(x: vec3f, peak: f32) -> vec3f {
  // mid contrast around the grey card, blacks that go down
  let c = .18 * pow(x / .18, vec3f(CONTRAST)) * x * ((.18 + TOE) / .18) / (x + TOE);
  return c * pow(1. + pow(c / peak, vec3f(KNEE)), vec3f(-1. / KNEE));  // film shoulder
}
// The curve runs per channel in a space with slightly pulled-in primaries. Bright colours therefore drift toward white
// the way film and sensors do it, instead of
// clipping to neon. How far each primary is pulled in, and its small turn, is what keeps bright blue from going purple
// and orange from going yellow.
// columns: where pure red, green and blue go. display() divides by the row sums, so greys stay grey
const INSET = mat3x3f(.866, .080, .054, .098, .846, .056, .040, .124, .836);
fn inv3(m: mat3x3f) -> mat3x3f {
  let a = cross(m[1], m[2]);
  let b = cross(m[2], m[0]);
  let c = cross(m[0], m[1]);
  return transpose(mat3x3f(a, b, c)) * (1. / dot(m[0], a));
}

fn toLab(c: vec3f) -> vec3f {  // Oklab (Ottosson 2020), a space in which hue lines are straight
  let l = pow(max(vec3f(dot(c, vec3f(.4122214708, .5363325363, .0514459929)),
    dot(c, vec3f(.2119034982, .6806995451, .1073969566)), dot(c, vec3f(.0883024619, .2817188376, .6299787005))),
    vec3f(0.)), vec3f(1. / 3.));
  return vec3f(dot(l, vec3f(.2104542553, .7936177850, -.0040720468)),
    dot(l, vec3f(1.9779984951, -2.4285922050, .4505937099)), dot(l, vec3f(.0259040371, .7827717662, -.8086757660)));
}
fn fromLab(o: vec3f) -> vec3f {
  let l = vec3f(o.x + .3963377774 * o.y + .2158037573 * o.z, o.x - .1055613458 * o.y - .0638541728 * o.z,
    o.x - .0894841775 * o.y - 1.2914855480 * o.z);
  let k = l * l * l;
  return vec3f(dot(k, vec3f(4.0767416621, -3.3077115913, .2309699292)),
    dot(k, vec3f(-1.2684380046, 2.6097574011, -.3413193965)), dot(k, vec3f(-.0041960863, -.7034186147, 1.7076147010)));
}
fn toP3(c: vec3f) -> vec3f {
  return vec3f(dot(c, vec3f(.8224621, .1775380, 0.)), dot(c, vec3f(.0331941, .9668058, 0.)),
    dot(c, vec3f(.0170827, .0723974, .9105199)));
}

/** exposed linear Rec.709 -> linear display light in the screen's own primaries, 0..peak */
fn display(scene: vec3f, peak: f32, p3: bool) -> vec3f {
  let x = max(scene, vec3f(0.));
  let white = INSET * vec3f(1.);
  let i = max(INSET * x / white, vec3f(0.));
  let o = inv3(INSET) * (curve(i, peak) * white);
  // turn the hue back toward the one that came in, as far as the colour still has one
  let a = toLab(x);
  let b = toLab(max(o, vec3f(0.)));
  let ca = length(a.yz);
  let cb = length(b.yz);
  var lab = b;
  if (ca > 1e-4 && cb > 1e-4) {
    let t = safeNorm3(mix(b.yz / cb, a.yz / ca, .7));
    lab = vec3f(b.x, t * cb);
  }
  // into the gamut: give up colourfulness and a little lightness, never hue. Without the lightness part a bright
  // sunset or a yellow cab would bleach one stop too early
  let top = min(lab.x, pow(peak, 1. / 3.));
  let dark = SLANT * length(lab.yz);
  var lo = 0.;
  var hi = 1.;
  if (inside(vec3f(top, lab.yz), peak, p3)) {
    lo = 1.;
  } else {
    for (var k = 0; k < 14; k++) {
      let m = (lo + hi) * .5;
      if (inside(vec3f(top - dark * (1. - m), lab.yz * m), peak, p3)) {
        lo = m;
      } else {
        hi = m;
      }
    }
  }
  let c = fromLab(vec3f(top - dark * (1. - lo), lab.yz * lo));
  return clamp(prim(c, p3), vec3f(0.), vec3f(peak));
}
fn prim(c: vec3f, p3: bool) -> vec3f {
  if (p3) { return toP3(c); }
  return c;
}
fn inside(lab: vec3f, peak: f32, p3: bool) -> bool {
  let c = prim(fromLab(lab), p3);
  return all(c >= vec3f(-.0005)) && all(c <= vec3f(peak * 1.0005));
}
fn safeNorm3(v: vec2f) -> vec2f { return v / max(length(v), 1e-6); }
// sRGB transfer curve, also valid above 1 (that is what an extended-range canvas expects)
fn encode(c: vec3f) -> vec3f { return linearToSrgb(c); }

// LUT axes: linear near black, logarithmic above, 0..LUT_MAX
const LUT_MAX = 64.;
const LUT_K = 2048.;
fn lutCoord(x: vec3f) -> vec3f {
  return log2(1. + clamp(x, vec3f(0.), vec3f(LUT_MAX)) * LUT_K) / log2(1. + LUT_MAX * LUT_K);
}
fn lutValue(u: vec3f) -> vec3f { return (exp2(u * log2(1. + LUT_MAX * LUT_K)) - 1.) / LUT_K; }
