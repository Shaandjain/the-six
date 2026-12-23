#include <common/math>
// Screen probes: one light probe per tile of SP x SP pixels, sitting on the surface seen at a pixel that moves around
// the tile from frame to frame.
struct SpU {
  grid: vec4u,  // probes x y, tile size, frame
  jit: vec4f,  // probe offset inside the tile in pixels, now and last frame
  k: vec4f,  // frames of history a probe may gather, 1 = show the world probes instead, 1 = forget history, tile size
  k2: vec4f,  // occlusion: radius in m (0 = off), steps per direction, frames of history, 1 = boxes occlude
  box: vec4f,  // box map: world x z of its corner, cell size, 1 = flat ambient light on the left half of the screen
  more: vec4f,  // x: frames after which a probe traces only half its rays
}
@group(1) @binding(0) var<uniform> U: SpU;
struct SpGeo { p: vec3f, n: vec3f, age: f32, ok: bool }
fn spPack(p: vec3f, n: vec3f, age: f32) -> vec4u {
  let e = vec2u(round(sat3(vec3f(octEncode(n) * .5 + .5, 0.)).xy * 4095.));
  return vec4u(bitcast<vec3u>(p), e.x | (e.y << 12u) | (u32(min(age, 127.)) << 24u) | 0x80000000u);
}
fn spUnpack(v: vec4u) -> SpGeo {
  return SpGeo(bitcast<vec3f>(v.xyz), octDecode(vec2f(f32(v.w & 4095u), f32((v.w >> 12u) & 4095u)) / 4095. * 2. - 1.),
    f32((v.w >> 24u) & 127u), v.w >= 0x80000000u);
}
// Settled probes trace every other direction, in turns like the squares of a chessboard.
fn spHalf(age: f32, k: vec2u) -> bool {
  return age >= U.more.x && ((k.x ^ k.y ^ U.grid.w) & 1u) == 0u;
}
// How well light gathered at q serves a surface point p with normal n, z = view distance: same plane within a
// tolerance that grows with distance, similar orientation.
fn spWeight(p: vec3f, n: vec3f, z: f32, q: SpGeo) -> f32 {
  if (!q.ok) { return 0.; }
  let d = p - q.p;
  let e = max(abs(dot(d, n)), abs(dot(d, q.n))) / (.015 + .006 * z);
  return exp2(-e * e) * pow5(sat(dot(n, q.n) * 1.05));
}
// Incoming light of a probe in 5 layers. 0: rgb mean radiance, a..: the 5 quadratic moments of its brightness, 1-3:
// rgb first moments, 4: x correction that makes the brightness exact for the probe's own normal, y share of its view
// not blocked nearby
struct Sh { a: vec4f, x: vec4f, y: vec4f, z: vec4f, e: vec4f }
fn shScale(s: Sh, k: f32) -> Sh { return Sh(s.a * k, s.x * k, s.y * k, s.z * k, s.e * k); }
fn shAdd(s: Sh, t: Sh, k: f32) -> Sh {
  return Sh(s.a + t.a * k, s.x + t.x * k, s.y + t.y * k, s.z + t.z * k, s.e + t.e * k);
}
fn shQuad(s: Sh, n: vec3f) -> f32 {
  return 3.75 * (s.a.w * n.x * n.y + s.x.w * n.y * n.z + s.y.w * n.x * n.z) + .9375 * s.z.w * (n.x * n.x - n.z * n.z) +
    .3125 * s.e.w * (3. * n.y * n.y - 1.);
}
// colour c made brighter by k, same hue
fn shLift(c: vec3f, k: f32, s: Sh) -> vec3f {
  return max(c, vec3f(0.)) * max(1. + k / max(luma(c), .2 * luma(s.a.rgb) + 1e-9), 0.);
}
// irradiance / PI for normal n. fix: share of the probe's correction term to apply, 1 for its own normal
fn shIrr(s: Sh, n: vec3f, fix: f32) -> vec3f {
  return shLift(s.a.rgb + 2. * (s.x.rgb * n.x + s.y.rgb * n.y + s.z.rgb * n.z), shQuad(s, n) + s.e.x * fix, s);
}
// blurred radiance arriving from direction d
fn shRadiance(s: Sh, d: vec3f) -> vec3f {
  return max(shLift(s.a.rgb + 3. * (s.x.rgb * d.x + s.y.rgb * d.y + s.z.rgb * d.z), 4. * shQuad(s, d), s),
    s.a.rgb * .05);
}
