#include <common/math>
#include <common/hash>
#include <common/gbuffer>
#use frame, materials, matAlbedo, matNormal, sampRepeat, weatherMask
// Uses the generated struct `Material` (src/materials/table.ts)
struct MatSample { albedo: vec3f, height: f32, nrm: vec3f, rough: f32, ao: f32 }
fn sampleMaterialGrad(m: Material, uv: vec2f, dx: vec2f, dy: vec2f) -> MatSample {
  let s = m.scale.x;
  let L = i32(m.ids.x);
  let a = textureSampleGrad(matAlbedo, sampRepeat, uv * s, L, dx * s, dy * s);
  let n = textureSampleGrad(matNormal, sampRepeat, uv * s, L, dx * s, dy * s);
  let t = (n.xy * 2. - 1.) * m.scale.y;
  return MatSample(a.rgb * m.tint.rgb, a.a, vec3f(t, sqrt(max(0.05, 1. - dot(t, t)))),
    sat(n.z * m.rough.x + m.rough.y), mix(1., n.w, m.rough.z));
}
fn sampleMaterial(m: Material, uv: vec2f) -> MatSample {
  return sampleMaterialGrad(m, uv, dpdx(uv), dpdy(uv));
}
// World-planar UV for a mostly axis-aligned surface: walls and ground share texel density in metres.
fn planarUV(p: vec3f, n: vec3f) -> vec2f {
  let a = abs(n);
  if (a.y > a.x && a.y > a.z) { return p.xz; }
  if (a.x > a.z) { return vec2f(p.z * -sign(n.x), -p.y); }
  return vec2f(p.x * sign(n.z), -p.y);
}
fn planarTangent(n: vec3f) -> vec3f {
  let a = abs(n);
  if (a.y > a.x && a.y > a.z) { return vec3f(1., 0., 0.); }
  if (a.x > a.z) { return vec3f(0., 0., -sign(n.x)); }
  return vec3f(sign(n.z), 0., 0.);
}
fn applyNormal(n: vec3f, t0: vec3f, tn: vec3f) -> vec3f {
  let t = safeNorm(t0 - n * dot(n, t0));
  let b = cross(n, t);
  return normalize(t * tn.x - b * tn.y + n * tn.z);
}
