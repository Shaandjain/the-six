enable f16;
#include <common/math>
#use frame, sampClamp
// Working space for comparing and blending samples over time: exposed radiance, range-compressed, YCoCg.
// Compression starts late (half way at RANGE x white) so that a small headlight keeps most of its energy when it is
// averaged with the dark around it.
const RANGE = 6.;
fn toWork(c: vec3f) -> vec3h {
  let e = clamp(c, vec3f(0.), vec3f(6e4)) * frame.exposure.x;
  let t = vec3h(e / (1. + maxc(e) / RANGE));
  return vec3h(dot(t, vec3h(.25h, .5h, .25h)), .5h * (t.r - t.b), dot(t, vec3h(-.25h, .5h, -.25h)));
}
fn fromWork(w: vec3h) -> vec3f {
  let k = w.x - w.z;
  let t = clamp(vec3f(vec3h(k + w.y, w.x + w.z, k - w.y)), vec3f(0.), vec3f(RANGE * .9995));
  return t * (frame.exposure.y / (1. - maxc(t) / RANGE));
}
// Motion streak texel (rgba8snorm): xy = half streak / longest half streak, zw = logarithmic view depth, 14 bits, 0.1
// m .. 60 km
fn packStreak(s: vec2f, reach: f32, z: f32) -> vec4f {
  let d = floor(clamp(log2(max(z, .1) * 10.) / 19.2, 0., 1.) * 16383. + .5);
  let hi = floor(d / 128.);
  return vec4f(s / reach, hi / 127., (d - hi * 128.) / 127.);
}
fn streakDepth(t: vec4f) -> f32 { return .1 * exp2((t.z * 128. + t.w) * (127. / 16383. * 19.2)); }
