#include <common/sky>
// Haze and fog in front of a mirrored thing t metres down the ray (the froxel volume only holds what lies in front of
// the camera).
fn throughAir(L: vec3f, d: vec3f, t: f32) -> vec3f {
  let T = exp(-(sky.haze.rgb + sky.fogA.x) * t);
  if (T.g > .985) { return L; }
  return mix(skyRadiance(normalize(vec3f(d.x, .03, d.z)), 2.), L, T);
}
