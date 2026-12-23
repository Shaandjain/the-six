#include <common/math>
#use sky
// The air over Toronto: Rayleigh, haze and ozone at 450, 520, 580 and 640 nm. CPU twin: src/sky/atmosphere.ts.
// world y = 0 is 75 m above sea level
const kRg = 6371000.;
const kRt = 6471000.;
const kSea = 75.;
fn specRGB(v: vec4f) -> vec3f {
  return max(vec3f(dot(sky.toR, v), dot(sky.toG, v), dot(sky.toB, v)), vec3f(0.));
}
fn airDensity(h: f32) -> vec3f {
  return vec3f(exp(-h / 8000.), exp(-h / sky.atmo.x), max(0., 1. - abs(h - 25000.) / 15000.));
}
fn airExtinction(d: vec3f) -> vec4f { return d.x * sky.betaR + d.y * sky.betaMe + d.z * sky.betaO; }
fn lobeHG(c: f32, g: f32) -> f32 {
  return (1. - g * g) / (12.5663706 * pow(max(1. + g * g - 2. * g * c, 1e-5), 1.5));
}
fn phaseAir(c: f32) -> f32 { return .0596831 * (1. + c * c); }
// narrow aureole, broad forward lobe, faint back lobe
fn phaseHaze(c: f32) -> f32 {
  return .05 * lobeHG(c, .96) + .87 * lobeHG(c, .7) + .08 * lobeHG(c, -.35);
}
// transmittance table: x = path length to the top of the air, y = altitude (Bruneton's mapping), texel centres on the
// edges
fn transUV(r: f32, mu: f32) -> vec2f {
  let H = sqrt(kRt * kRt - kRg * kRg);
  let rho = sqrt(max(r * r - kRg * kRg, 0.));
  let d = max(-r * mu + sqrt(max(r * r * (mu * mu - 1.) + kRt * kRt, 0.)), 0.);
  let a = kRt - r;
  let q = vec2f((d - a) / max(rho + H - a, 1.), rho / H);
  return (sat2(q) * (vec2f(256., 64.) - 1.) + .5) / vec2f(256., 64.);
}
fn sat2(v: vec2f) -> vec2f { return clamp(v, vec2f(0.), vec2f(1.)); }
// angle of the geometric horizon below the horizontal
fn horizonDip(h: f32) -> f32 { return sqrt(2. * max(h, 1.) / kRg); }
// share of the solar disc above the horizon
fn discAbove(h: f32, mu: f32) -> f32 {
  let r = kRg + max(h, 0.);
  return smoothstep(-.00467, .00467, mu + sqrt(max(0., 1. - (kRg / r) * (kRg / r))));
}
// flight distance to the shell at altitude `top` for a ray starting at altitude h with elevation sine s
fn shellDist(h: f32, s: f32, top: f32) -> f32 {
  let r = kRg + h;
  let b = r * s;
  return -b + sqrt(max(b * b + (top - h) * (2. * kRg + top + h), 0.));
}
#ifndef NO_TRANS
#use transmittanceLut, sampClamp
fn sunTrans(h: f32, mu: f32) -> vec4f {
  return textureSampleLevel(transmittanceLut, sampClamp, transUV(kRg + clamp(h, 0., 99000.), mu), 0.) *
    discAbove(h, mu);
}
// direct sunlight (rgb, scene units) at altitude h for a light with elevation sine mu
fn sunLightAt(h: f32, mu: f32) -> vec3f { return specRGB(sunTrans(h, mu)); }
#endif
