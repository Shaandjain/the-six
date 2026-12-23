#include <common/material>
// Rain, puddles and snow, shared by ground, facades, props, landmarks and cars so that everything in the picture has
// seen the same weather.
//   one call:   weatherize(&s, worldPos, porosity, shelter)      shelter 0 open sky .. 1 under a roof
//   or pieces:  soak(), ripples(), snowCoat()
// frame.weather = wetness, rain rate, snow cover, fog | frame.weather2.x = puddle level

/** Water in the pores: darker and more saturated by porosity, glossier, bumps half drowned. On level ground it stays
 *  as a film and mirrors, walls shed it. nG = geometric normal. */
fn soak(s: ptr<function, Surface>, wet: f32, porous: f32, nG: vec3f) {
  if (wet <= 0.) { return; }
  (*s).albedo = pow(max((*s).albedo, vec3f(1e-3)), vec3f(1. + .5 * porous * wet));
  let r = (*s).rough;
  (*s).rough = mix(r, min(r, mix(clamp(r * .62, .10, .55), clamp(r * .27, .05, .23), smoothstep(.3, .95, nG.y))),
    wet * (1. - (*s).metal * .6));
  (*s).normal = normalize(mix((*s).normal, nG, wet * .5));
}
/** Slope of rings from falling drops on a water film (metres), four staggered grids, one drop each. Fades out before
 *  it can alias. */
fn ripples(p: vec2f, fw: f32) -> vec2f {
  let rain = frame.weather.y;
  let vis = 1. - smoothstep(.006, .022, fw);
  if (rain * vis <= 0.) { return vec2f(0.); }
  var o = vec2f(0.);
  for (var k = 0u; k < 4u; k++) {
    if (f32(k) >= rain * 4. + .5) { break; }
    let c = .31 + .07 * f32(k);
    let q = p / c + vec2f(.37, .61) * f32(k);
    let id = vec2i(floor(q));
    let h = hash2f(hashI2(id, k), 5u);
    let t = frame.time.x * (1.5 + .2 * f32(k)) + h.x;
    let age = fract(t);
    let j = hash2f(hashI2(id, k + 9u), u32(floor(t)) & 1023u);
    let v = (fract(q) - (.32 + .36 * j)) * c;
    let r = length(v) + 1e-4;
    let R = age * .115;
    let x = (r - R) / .011;
    o += v / r * sin(x * 2.4) * exp(-x * x * .55) * (1. - age) * (1. - age);
  }
  return o * .55 * vis;
}
/** Fresh or settled snow over whatever is there, k = cover 0..1 of this pixel. */
fn snowCoat(s: ptr<function, Surface>, k: f32, nSnow: vec3f, dirt: f32) {
  if (k <= 0.) { return; }
  let c = mix(vec3f(.80, .82, .85), vec3f(.20, .175, .15), sat(dirt));
  (*s).albedo = mix((*s).albedo, c, k);
  (*s).rough = mix((*s).rough, mix(.62, .38, dirt), k);
  (*s).metal *= 1. - k;
  (*s).ao = mix((*s).ao, 1., k * .7);
  (*s).normal = normalize(mix((*s).normal, nSnow, k));
  (*s).emissive *= 1. - k;
  (*s).aux *= 1. - k;
}
/** The whole programme for simple surfaces: rain soaks what it can reach, walls get drip streaks, snow lies on what
 *  faces up. */
fn weatherize(s: ptr<function, Surface>, p: vec3f, porous: f32, shelter: f32) {
  let w = frame.weather;
  if (w.x + w.z <= 0. || shelter >= 1.) { return; }
  let n = (*s).normal;
  let up = n.y;
  let side = abs(n.x) > abs(n.z);
  let q = select(vec2f(p.x, -p.y), vec2f(p.z, -p.y), side);
  let uv = select(q, p.xz, up > .6) / vec2f(32.);
  let M = textureSampleLevel(weatherMask, sampRepeat, uv,
    clamp(log2(max(distance(p, frame.camPos.xyz) * frame.camFwd.w * frame.renderSize.w * 64., 1e-3)), 0., 9.));
  let reach = mix(.25 + .75 * M.g * 2., 1., smoothstep(-.1, .5, up)) * (1. - shelter);
  soak(s, sat(w.x * 1.5 * reach - (1. - w.x) * M.b * .6), porous, n);
  if (w.z > 0.) {
    let k = smoothstep(.0, .22, w.z * 1.25 - (1. - smoothstep(.25, .8, up)) * 1.5 - (M.b * .35 + (1. - M.r) * .2) *
      (1.15 - w.z)) * (1. - shelter);
    snowCoat(s, k, normalize(mix(n, vec3f(0., 1., 0.), .5)), 0.);
  }
}
