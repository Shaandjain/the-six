#include <common/view>
#include <common/hash>
#include <gen/fx>
#use sampRepeat
// What all passes of the effects module share: its uniform block, the noise volume, the records that travel between
// simulation and drawing.
@group(1) @binding(0) var<uniform> fx: Fx;
@group(1) @binding(1) var fxNoise: texture_3d<f32>;

/** One order of the CPU: `count` particles born this frame anywhere between p0 and p1. Meaning of a, b, heat, grip by
 *  kind: src/fx/pool.ts */
struct Emit {
  p0: vec3f,
  first: u32,
  p1: vec3f,
  count: u32,
  vel: vec3f,
  spread: f32,
  dir: vec3f,
  speed: f32,
  cone: f32,
  radius: f32,
  size: f32,
  vary: f32,
  life: f32,
  a: f32,
  b: f32,
  heat: f32,
  ground: f32,
  kind: u32,
  col: u32,
  col2: u32,
  seed: u32,
  span: f32,
  grip: f32,
  spare: f32
}
/** A soft sphere of smoke, steam, spray, dust. mass = optical depth through the middle times size squared, which stays
 *  the same while it spreads */
struct Puff {
  pos: vec3f,
  age: f32,
  vel: vec3f,
  life: f32,
  size: f32,
  grow: f32,
  mass: f32,
  heat: f32,
  ground: f32,
  col: u32,
  kind: u32,
  seed: u32
}
/** the same as the eye sees it: light from above, below, sun, lamps and the haze in front of it; tau = optical depth
 *  through the middle */
struct Lit {
  pos: vec3f,
  r: f32,
  up: vec3f,
  tau: f32,
  down: vec3f,
  seed: f32,
  sun: vec3f,
  erode: f32,
  lamp: vec3f,
  near: f32,
  ldir: vec3f,
  age: f32,
  col: vec3f,
  lod: f32,
  haze: vec3f,
  spare: f32
}
/** Sparks, drops, chips, leaves */
struct Bit { pos: vec3f, age: f32, vel: vec3f, life: f32, size: f32, turn: f32, kind: u32, col: u32 }
/** Anything small on screen: a capsule from a to b, `w` metres wide, that covers `alpha` of what is behind it. kind 0
 *  streak, 1 flake, 2 splash (+ age) */
struct Quad { a: vec3f, w: f32, b: vec3f, alpha: f32, col: vec3f, kind: f32 }
/** A thin solid piece: two half axes, light on the side that is seen */
struct Chip {
  pos: vec3f,
  kind: f32,
  ax: vec3f,
  seed: f32,
  ay: vec3f,
  alpha: f32,
  col: vec3f,
  gloss: f32
}

fn rnd(h: u32, k: u32) -> f32 { return hash1b(h, k); }
// evenly filled unit ball
fn ball(h: u32) -> vec3f {
  let u = hash2f(h, 101u);
  let v = hash2f(h, 102u);
  let z = u.x * 2. - 1.;
  let a = TAU * u.y;
  let r = sqrt(max(1. - z * z, 0.));
  return vec3f(r * cos(a), z, r * sin(a)) * pow(v.x, .3333);
}
fn slope(p: vec3f, lod: f32) -> vec3f {
  return textureSampleLevel(fxNoise, sampRepeat, p, lod).yzw * 2. - 1.;
}
/** Turbulence without sources or sinks (cross product of two gradients), about unit size, for eddies `m` metres
 *  across */
fn eddies(p: vec3f, m: f32, t: f32) -> vec3f {
  let q = p / (m * 3.);
  return cross(slope(q + vec3f(0., -t, t * .4), 1.), slope(q.zxy * .83 + vec3f(t * .7, .31, .67), 1.)) * 5.;
}
// world to car: x right, z back
fn carFrame(yaw: f32, d: vec3f) -> vec3f {
  let s = sin(yaw);
  let c = cos(yaw);
  return vec3f(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
}
fn carWorld(yaw: f32, d: vec3f) -> vec3f {
  let s = sin(yaw);
  let c = cos(yaw);
  return vec3f(d.x * c + d.z * s, d.y, -d.x * s + d.z * c);
}

/** Air speed at a point: wind with gusts, and what the cars drag along behind them and push aside in front. k = how
 *  much of the turbulence to take part in */
fn airflow(p: vec3f, k: f32) -> vec3f {
  let t = frame.time.x;
  var v = fx.air.xyz;
  if (k > 0.) {
    v += eddies(p, 7., t * .021) * (fx.air.w * k) + eddies(p + 31., 1.6, t * .06) * (fx.air.w * k * .45);
  }
  for (var i = 0u; i < fx.count.x; i++) {
    let m0 = fx.movers[i * 4u];
    let m1 = fx.movers[i * 4u + 1u];
    if (m1.w < 1.5) { continue; }
    let d = p - m0.xyz;
    if (dot(d, d) > 900.) { continue; }
    let h = fx.movers[i * 4u + 2u].xyz;
    let q = carFrame(m0.w, d);
    let back = q.z - h.z;
    let low = q.y + h.y;
    // wake: a tongue of dragged air that widens and fades with distance, rolling inward at the ground and up in the
    // middle
    let w = h.x + .13 * max(back, 0.);
    let tall = 1.84 * h.y + .11 * max(back, 0.);
    let tongue = smoothstep(w + .5, w - .35, abs(q.x)) * smoothstep(tall + .45, tall - .35, low);
    let drag = tongue * exp(-max(back, 0.) / 6.5) * select(.12, .62, back > 0.) *
      smoothstep(-h.z * 2. - .3, -h.z * 2. + 1.2, back);
    let roll = tongue * exp(-max(back, 0.) / 9.) * smoothstep(-.4, .6, back) * m1.w * .15;
    let u = clamp(q.x / w, -1., 1.);
    v = mix(v, m1.xyz, drag) + carWorld(m0.w,
      vec3f(-u * (1. - 2. * sat(low / tall)) * 1.3, cos(u * PI) * .9 + .25, 0.)) * roll;
    if (k > 0. && tongue > .01) {
      v += eddies(p - m1.xyz * t * .5, .9, t * .3) * (tongue * m1.w * .11 * exp(-max(back, 0.) / 8.));
    }
    // in front and above: air that flows round the body, not through it
    let e = q / (h * vec3f(1.12, 1.25, 1.06));
    let r = length(e);
    if (r < 2.) {
      let n = carWorld(m0.w, normalize(e / h));
      let rel = v - m1.xyz;
      v -= n * min(dot(rel, n), 0.) * smoothstep(1.9, 1.02, r);
    }
  }
  return v;
}
/** inside the body of a car: no weather there */
fn insideCar(p: vec3f) -> bool {
  for (var i = 0u; i < fx.count.x; i++) {
    let m = fx.movers[i * 4u];
    let q = abs(carFrame(m.w, p - m.xyz)) / fx.movers[i * 4u + 2u].xyz;
    if (all(q < vec3f(.97))) { return true; }
  }
  return false;
}
