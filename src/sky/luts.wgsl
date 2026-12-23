// Precomputed tables: transmittance, multiple scattering and sky view, after Hillaire 2020, with four wavelengths
// instead of RGB.
#if STEP == 0
#define NO_TRANS 1
#endif
#include <sky/atmosphere>
const kN = vec2f(256., 64.);
#if STEP == 0
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = vec2f(g.xy) / (kN - 1.);
  let H = sqrt(kRt * kRt - kRg * kRg);
  let rho = H * q.y;
  let r = sqrt(rho * rho + kRg * kRg);
  let a = kRt - r;
  let d = a + q.x * (rho + H - a);
  let mu = select((H * H - rho * rho - d * d) / (2. * r * d), 1., d < 1.);
  var od = vec3f(0.);
  for (var k = 0; k < 40; k++) {
    let u = (f32(k) + .5) / 40.;
    let t = d * u * u;
    od += airDensity(max(sqrt(r * r + t * t + 2. * r * mu * t) - kRg, 0.)) * (2. * d * u / 40.);
  }
  textureStore(dst, g.xy, exp(-airExtinction(od)));
}
#else
struct March { rad: vec4f, haze: vec4f, back: vec4f, trans: vec4f, ground: f32 }
fn altOf(p: vec3f) -> f32 { return max(length(p) - kRg, 0.); }
#if STEP == 1
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
fn psi(h: f32, mu: f32) -> vec4f { return vec4f(0.); }
#else
@group(1) @binding(0) var dst: texture_storage_2d_array<rgba16float, write>;
@group(1) @binding(1) var multi: texture_2d<f32>;
fn psi(h: f32, mu: f32) -> vec4f {
  let q = sat2(vec2f(.5 + .5 * sign(mu) * sqrt(abs(mu)), sqrt(h / 100000.)));
  return textureSampleLevel(multi, sampClamp, (q * 31. + .5) / 32., 0.);
}
#endif
// single scattering of one directional light along a ray through the air. haze = its haze part without the phase
// function, back = isotropic return used for the higher orders
fn march(h0: f32, v: vec3f, l: vec3f, n: i32, iso: bool) -> March {
  let r0 = kRg + h0;
  let b = r0 * v.y;
  let q = b * b - r0 * r0 + kRg * kRg;
  let hit = v.y < 0. && q > 0.;
  let d = select(-b + sqrt(max(b * b - r0 * r0 + kRt * kRt, 0.)), -b - sqrt(max(q, 0.)), hit);
  let pr = select(phaseAir(dot(v, l)), .0795775, iso);
  var m = March(vec4f(0.), vec4f(0.), vec4f(0.), vec4f(1.), 0.);
  let o = vec3f(0., r0, 0.);
  for (var k = 0; k < n; k++) {
    let u0 = f32(k) / f32(n);
    let u1 = f32(k + 1) / f32(n);
    let t0 = d * u0 * u0;
    let t1 = d * u1 * u1;
    let p = o + v * (t0 + t1) * .5;
    let h = altOf(p);
    let mu = dot(p, l) / length(p);
    let den = airDensity(h);
    let s = sunTrans(h, mu);
    let sr = den.x * sky.betaR;
    let sm = den.y * sky.betaMs;
    // what haze scatters almost straight ahead is not lost to the view ray (delta scaling)
    let e = airExtinction(den) - select(.45, 0., iso) * sm;
    let a = exp(-e * (t1 - t0));
    let w = m.trans * (1. - a) / max(e, vec4f(1e-12));
    if (iso) {
      m.rad += w * s * (sr + sm) * pr;
    } else {
      m.rad += w * (s * sr * pr + (sr + sm) * psi(h, mu));
      m.haze += w * s * sm;
    }
    m.back += w * (sr + sm);
    m.trans *= a;
  }
  if (hit) {
    let p = o + v * d;
    let mu = dot(p, l) / length(p);
    m.rad += m.trans * sunTrans(0., mu) * max(mu, 0.) * sky.atmo.y * INV_PI;
    m.ground = 1.;
  }
  return m;
}
#if STEP == 1
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = vec2f(g.xy) / 31.;
  let c = q.x * 2. - 1.;
  let mu = sign(c) * c * c;
  let l = vec3f(sqrt(max(0., 1. - mu * mu)), mu, 0.);
  let h = clamp(q.y * q.y * 100000., 10., 99900.);
  var L = vec4f(0.);
  var f = vec4f(0.);
  for (var i = 0; i < 64; i++) {
    let y = 1. - (f32(i) + .5) / 32.;
    let a = f32(i) * 2.399963;
    let s = sqrt(max(0., 1. - y * y));
    let m = march(h, vec3f(s * cos(a), y, s * sin(a)), l, 20, true);
    L += m.rad;
    f += m.back;
  }
  textureStore(dst, g.xy, (L / 64.) / (1. - f / 64.));
}
#else
// see atmosphere.ts
fn vivid(v: vec4f) -> vec3f {
  let c = vec3f(dot(sky.toR, v), dot(sky.toG, v), dot(sky.toB, v));
  let d = c - luma(c);
  return max(c - d + d * vec3f(select(sky.vivid.z, sky.vivid.x, d.r < 0.), 1.,
    select(sky.vivid.w, sky.vivid.y, d.b > 0.)), vec3f(0.));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {  // LIGHT 0 = sun, 1 = moon
  let size = vec2f(textureDimensions(dst));
  let q = vec2f(g.xy) / (size - 1.);
  let dip = horizonDip(sky.atmo.z);
  let s = q.y * 2. - 1.;
  let el = -dip + sign(s) * s * s * (PI * .5 + select(-dip, dip, s > 0.));
  let ph = PI * q.x;
  let v = vec3f(cos(el) * cos(ph), sin(el), cos(el) * sin(ph));
  let li = select(sky.sun, sky.moon, LIGHT == 1);
  let k = select(1., sky.moon.w, LIGHT == 1);
  let m = march(sky.atmo.z, v, vec3f(sqrt(max(0., 1. - li.y * li.y)), li.y, 0.), 32, false);
  let base = LIGHT * 2;
  textureStore(dst, g.xy, base, vec4f(vivid(m.rad) * k, dot(m.trans, vec4f(.02, .5, .4, .08))));
  textureStore(dst, g.xy, base + 1, vec4f(vivid(m.haze) * k, m.ground));
}
#endif
#endif
