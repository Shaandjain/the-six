#include <common/math>
// 8x8 strata of equal solid angle over the sphere (Clarberg's equal-area octahedral map), y up. u in [0,1)^2 over the
// whole sphere.
fn eqOctDir(u: vec2f) -> vec3f {
  let q = 2. * u - 1.;
  let a = abs(q);
  let sd = 1. - (a.x + a.y);
  let r = 1. - abs(sd);
  let phi = select((a.y - a.x) / max(r, 1e-6) + 1., 0., r < 1e-6) * (PI / 4.);
  let f = r * sqrt(max(2. - r * r, 0.));
  let y = select(-1., 1., sd >= 0.) * (1. - r * r);
  return vec3f(select(-1., 1., q.x >= 0.) * cos(phi) * f, y, select(-1., 1., q.y >= 0.) * sin(phi) * f);
}
