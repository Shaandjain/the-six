#include <common/brdf>
#include <common/gbuffer>
#use frame
// Shared by the reflection passes. Rays are traced at half resolution, for one pixel of each 2x2 quad, another one
// every frame (quadPixel).
struct Rf {
  size: vec4u,  // half-resolution size, frame counter, 1 = no usable history
  // xy pixel of the quad traced this frame, z roughest surface that gets rays, w where the hand-over to the GI lobe
  // begins
  off: vec4f,
  // view ray with unit depth along the camera axis = cam0 + uv.x * camX + uv.y * camY. cam0.w: samples in the
  // reference image so far, camX.w: rougher than this, every second ray rests
  cam0: vec4f,
  camX: vec4f,
  camY: vec4f,
  lim: vec4f,  // history length: x mirror, y glossy; z longest screen trace in steps, w rays reach this far (m)
  glow: vec4f,  // x limit for tame(), y number of lamps, zw rays gathered by a settled and by a fresh pixel
}
@group(1) @binding(0) var<uniform> U: Rf;
const COAT = .02;  // roughness of the clear coat on car paint
const SKY_T = 6e4;  // hit distance that stands for the sky
fn rayAt(uv: vec2f) -> vec3f { return U.cam0.xyz + uv.x * U.camX.xyz + uv.y * U.camY.xyz; }
fn uvOf(px: vec2u) -> vec2f { return (vec2f(px) + .5) * frame.renderSize.zw; }
fn quadPixel(h: vec2u) -> vec2u {
  return min(h * 2u + vec2u(U.off.xy), vec2u(frame.renderSize.xy) - 1u);
}
// Where the surface is rough only one quad of 2x2 gets a ray: this is the one near h that has it now.
fn awake(h: vec2i) -> vec2i {
  let k =(U.size.z + (U.size.z >> 2u)) & 3u;
  return (h & vec2i(-2)) + vec2i(i32(k == 1u || k == 2u), i32(k == 1u || k == 3u));
}
fn rests(h: vec2i) -> bool { return any(awake(h) != h); }
fn bright(c: vec3f) -> f32 { return dot(c, vec3f(.25, .5, .25)); }
// view depth of a point as the last frame saw it
fn wasDeep(X: vec3f) -> f32 {
  let m = frame.prevViewProj;
  return m[0].w * X.x + m[1].w * X.y + m[2].w * X.z + m[3].w;
}
// A normal map can tilt a normal away from the viewer: bring it back to just facing.
fn facing(n: vec3f, v: vec3f) -> vec3f {
  let c = dot(n, v);
  if (c > .01) { return n; }
  return normalize(n + v * (.01 - c));
}
// density of sampleVNDF per solid angle of the reflected ray
fn pdfVNDF(NoH: f32, NoV: f32, a: f32) -> f32 {
  let a2 = a * a;
  let d = (NoH * a2 - NoH) * NoH + 1.;
  return a2 / (PI * d * d) * .5 / (NoV + sqrt(a2 + (1. - a2) * NoV * NoV));
}
// BRDF times cosine without the constant in front: what a ray toward L is worth to a pixel
fn lobe(N: vec3f, V: vec3f, L: vec3f, NoV: f32, a: f32) -> f32 {
  let NoL = dot(N, L);
  if (NoL <= 0.) { return 0.; }
  let H = normalize(V + L);
  let NoH = sat(dot(N, H));
  let a2 = a * a;
  let d = (NoH * a2 - NoH) * NoH + 1.;
  let g = 2. * NoL / (NoL * sqrt(NoV * NoV * (1. - a2) + a2) + NoV * sqrt(NoL * NoL * (1. - a2) + a2));
  return a2 / (PI * d * d) * .25 * g * F_Schlick1(.04, sat(dot(V, H)));
}
