// What the road and the weather leave on the car: dust, salt, water, snow.
#include </src/car/car_common.wgsl>

/** How much road dirt collects at a point of the car, 0..1: low down, behind the front wheels, on the arches and all
 *  over the tail, where the air swirls it back. */
fn spray(p: vec3f, up: f32) -> f32 {
  let low = smoothstep(.95, .12, p.y);
  let front = exp(-sq((p.z + .52) / .42)) * smoothstep(.85, .20, p.y);
  let tail = smoothstep(1.55, 2.15, p.z) * smoothstep(1.15, .30, p.y);
  return .07 + .42 * low * low + .30 * front + .42 * tail + .08 * sat(up);
}
/** at: the point in car space (wheels: only roughly). holds: how readily the material keeps dirt, 0..1. shiny: water
 *  beads on it */
fn weathered(s: ptr<function, Surface>, k: Skin, at: vec3f, holds: f32, shiny: bool) {
  let N = (*s).normal;
  let wet = frame.weather.x;
  let q = vec2f(at.z + at.x * .7, at.y);
  let n = film(q * 1.9 + 7., 3);
  let fine = film(q * 23., 2);
  let where_ = spray(at, N.y) * (.35 + 1.1 * n) * (.75 + .5 * fine);
  // spray stays wet while it rains
  let dust = sat(car.dirt.x * where_ * (1. - .6 * wet));
  let salt = sat(car.dirt.z * where_ * 1.5 * (.6 + .8 * smoothstep(.35, .7, fine)) * (1. - .75 * wet));
  let mud = sat(car.dirt.w * where_ * (.5 + .9 * smoothstep(.4, .75, n)));
  let sum = dust + salt + mud;
  if (sum > .002) {
    let c = (vec3f(.200, .178, .150) * dust + vec3f(.46, .455, .44) * salt + vec3f(.060, .052, .043) * mud) / sum;
    let a = min(sum, .92) * holds;
    // under a thick film the lacquer mirrors nothing
    (*s).albedo = mix((*s).albedo, c, a);
    (*s).metal *= 1. - a;
    (*s).emissive *= 1. - a;
    (*s).rough = mix((*s).rough, mix(.85, .45, wet), a);
    if ((*s).model == M_CARPAINT && a > .45) { (*s).model = M_STANDARD; }
  }
  if (car.weather.x > .02 && shiny && k.px < .02) {
    let d = drops(k.q, car.weather.x * mix(.45, .85, sat(N.y * 1.4)), k.px, 91u);
    if (d.z > 0.) { (*s).normal = tilt(N, k, -d.xy * .55); }
  }
  if (wet > 0. && !shiny) {
    (*s).albedo *= 1. - .45 * wet * holds;
    (*s).rough = mix((*s).rough, .22, .6 * wet);
  }
  let snow = car.weather.y;
  if (snow > 0.) {
    let c = smoothstep(.40, .80, N.y + (n - .5) * .5) * sat(snow * 1.7 - .35 * fine);
    (*s).albedo = mix((*s).albedo, vec3f(.80, .83, .87), c);
    (*s).rough = mix((*s).rough, .7, c);
    (*s).metal *= 1. - c;
    (*s).emissive *= 1. - c;
    if (c > .5) {
      (*s).model = M_STANDARD;
      (*s).aux = 0.;
      (*s).normal = N;
    }
  }
}
