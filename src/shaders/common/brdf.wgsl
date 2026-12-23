#include <common/math>
// Cook-Torrance GGX. roughness is perceptual; alpha = roughness^2.
fn D_GGX(NoH: f32, a: f32) -> f32 {
  let a2 = a * a;
  let d = (NoH * a2 - NoH) * NoH + 1.;
  return a2 / max(PI * d * d, 1e-9);
}
fn V_Smith(NoV: f32, NoL: f32, a: f32) -> f32 {
  let a2 = a * a;
  return .5 / max(NoL * sqrt(NoV * NoV * (1. - a2) + a2) + NoV * sqrt(NoL * NoL * (1. - a2) + a2), 1e-6);
}
fn F_Schlick(f0: vec3f, VoH: f32) -> vec3f {
  let f = pow5(1. - VoH);
  return f0 + (vec3f(sat(50. * f0.g)) - f0) * f;
}
fn F_Schlick1(f0: f32, VoH: f32) -> f32 { return f0 + (1. - f0) * pow5(1. - VoH); }
fn specGGX(N: vec3f, V: vec3f, L: vec3f, f0: vec3f, rough: f32) -> vec3f {
  let H = normalize(V + L);
  let NoV = abs(dot(N, V)) + 1e-4;
  let NoL = sat(dot(N, L));
  let NoH = sat(dot(N, H));
  let VoH = sat(dot(V, H));
  let a = max(rough * rough, .002);
  return D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * F_Schlick(f0, VoH);
}
// Karis' analytic environment BRDF (no LUT needed)
fn envBRDF(f0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let r = rough * vec4f(-1., -.0275, -.572, .022) + vec4f(1., .0425, 1.04, -.04);
  let a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + sat(50. * f0.g) * ab.y;
}
// Visible-normal GGX sampling (Dupuy & Benyoub 2023 spherical caps). Returns the half vector in the frame of N.
fn sampleVNDF(u: vec2f, Vt: vec3f, a: f32) -> vec3f {
  let Vh = normalize(vec3f(a * Vt.xy, Vt.z));
  let phi = TAU * u.x;
  let z = (1. - u.y) * (1. + Vh.z) - Vh.z;
  let s = sqrt(sat(1. - z * z));
  let c = vec3f(s * cos(phi), s * sin(phi), z);
  let Nh = c + Vh;
  return normalize(vec3f(a * Nh.xy, max(0., Nh.z)));
}
// Horizon and AO based specular occlusion
fn specOcclusion(NoV: f32, ao: f32, rough: f32) -> f32 {
  return sat(pow(NoV + ao, exp2(-16. * rough - 1.)) - 1. + ao);
}
