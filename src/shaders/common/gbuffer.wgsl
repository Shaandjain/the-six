#include <common/math>
// Shading models
const M_STANDARD = 0u;  // aux: unused
const M_FOLIAGE = 1u;  // two-sided, aux = translucency
const M_CARPAINT = 2u;  // clearcoat over flakes, aux = flake strength; rough = base roughness, coat is mirror smooth
// facade window glass: albedo = lit interior seen through it, aux = extra reflectance (0..1 -> F0 .04...30)
const M_GLASS = 3u;
const M_CLOTH = 4u;  // people, awnings: aux = sheen
const M_WETROAD = 5u;  // ground that can carry a water film: aux = water film amount
const M_SKIN = 6u;

struct Surface {
  albedo: vec3f,
  rough: f32,
  normal: vec3f,
  metal: f32,
  emissive: vec3f,
  ao: f32,
  aux: f32,
  model: u32,
  alpha: f32
}
fn defaultSurface() -> Surface {
  return Surface(vec3f(.5), .6, vec3f(0., 1., 0.), 0., vec3f(0.), 1., 0., M_STANDARD, 1.);
}

// RT0 rgba8unorm-srgb albedo.rgb, ao | RT1 rg16snorm octahedral normal | RT2 rgba8unorm rough, metal, model, aux | RT3
// rg11b10 emissive | RT4 rg16f velocity (uv delta: current - previous)
struct GBufferOut {
  @location(0) albedo: vec4f,
  @location(1) normal: vec4f,
  @location(2) mat: vec4f,
  @location(3) emissive: vec4f,
  @location(4) vel: vec4f
}
fn encodeGBuffer(s: Surface, vel: vec2f) -> GBufferOut {
  return GBufferOut(vec4f(sat3(s.albedo), s.ao), vec4f(octEncode(normalize(s.normal)), 0., 0.),
    vec4f(s.rough, s.metal, f32(s.model) / 255., s.aux), vec4f(min(s.emissive, vec3f(60000.)), 1.), vec4f(vel, 0., 0.));
}
fn decodeGBuffer(g0: vec4f, g1: vec4f, g2: vec4f, g3: vec4f) -> Surface {
  return Surface(g0.rgb, max(g2.r, .02), octDecode(g1.rg), g2.g, g3.rgb, g0.a, g2.a, u32(g2.b * 255. + .5), 1.);
}
fn surfaceF0(s: Surface) -> vec3f {
  let d = select(.04, mix(.04, .3, s.aux), s.model == M_GLASS);
  return mix(vec3f(d), s.albedo, s.metal);
}
fn surfaceDiffuse(s: Surface) -> vec3f { return s.albedo * (1. - s.metal); }
