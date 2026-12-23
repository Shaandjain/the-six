// Shared by the surfaces of the player's car. Slot numbers follow src/car/slots.ts, the uniform block src/car/state.ts.
#include <common/math>
#include <common/hash>
#include <common/noise>
#use frame, sampClamp
const K_PAINT = 0u;
const K_BLACK = 1u;
const K_CARBON = 2u;
const K_GLASS = 3u;
const K_GLASSDARK = 4u;
const K_CHROME = 5u;
const K_RUBBER = 6u;
const K_WALL = 7u;
const K_PLASTIC = 8u;
const K_MESH = 9u;
const K_METAL = 10u;
const K_BRIGHT = 11u;
const K_WHEEL = 12u;
const K_DISC = 13u;
const K_CALIPER = 14u;
const K_GAP = 15u;
const K_UNDER = 16u;
const K_DECAL = 17u;
const K_LENS = 18u;
const K_BOWL = 19u;
const K_DRL = 20u;
const K_LOW = 21u;
const K_TAIL = 22u;
const K_BRAKE = 23u;
const K_TURN = 24u;
const K_REVERSE = 25u;
const K_REFLECTOR = 26u;
const K_LEATHER = 27u;
const K_SUEDE = 28u;
const K_FABRIC = 29u;
const K_ICARBON = 30u;
const K_IMETAL = 31u;
const K_CAGE = 32u;
const K_SCREEN = 33u;
const K_BELT = 34u;
// made by the runtime: spokes that dissolve at speed, the ring one sees instead, number plate, rev counter, screens
// left and right of it, screen in the middle, stopwatch
const K_SPOKE = 40u;
const K_RING = 41u;
const K_PLATE = 42u;
const K_REV = 43u;
const K_LEFT = 44u;
const K_RIGHT = 45u;
const K_CENTRE = 46u;
const K_WATCH = 47u;
// instance seeds: 0-3 wheels, 4 body, 5 flap, 6 steering wheel, 8-11 calipers
const P_BODY = 4u;

struct Car {
  paint: vec4f,  // base colour, flake share
  edge: vec4f,  // second tint at grazing angles, 1 = disc faces come without holes
  wheel: vec4f,  // colour, metalness
  caliper: vec4f,  // colour, roughness of the wheels
  lampA: vec4f,  // daylight ring, low beam, high beam, tail
  lampB: vec4f,  // brake, left indicator, right indicator, reverse
  dirt: vec4f,  // dust, brake dust, salt, spray
  weather: vec4f,  // drops on the car, snow lying on it, frost on the glass, speed m/s
  disc: vec4f,  // disc temperature per wheel, degrees C
  omega: vec4f,  // how far the spokes have dissolved, 0..1 per wheel
  turn: vec4f,  // wheel rotation since the last frame about the mesh's own x axis
  quat: vec4f,  // attitude of the body
  dash: vec4f,  // rev counter 1/min, speed as shown, gear, shift lights 0..1 (2 = limiter)
  info: vec4f,  // coolant 0..1, fuel 0..1, brightness of the instruments, time the wind has pushed drops (m)
  // seconds into the wiper period, its length, 1 = the glass has been wiped, share of new drops falling on it
  wiper: vec4f,
  front: vec4f,  // direction of travel in world space, 1 = the model has pointers of its own
  ground: array<vec4f, 4>,  // road plane under each tyre: normal, distance
  axle: array<vec4f, 4>,  // attitude of each wheel's mesh, rotation included
}
@group(3) @binding(0) var<uniform> car: Car;
@group(3) @binding(1) var carAtlas: texture_2d<f32>;

fn rotX(p: vec3f, a: f32) -> vec3f {
  let s = sin(a);
  let c = cos(a);
  return vec3f(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
fn turnBy(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
fn toWorld(v: vec3f) -> vec3f { return turnBy(car.quat, v); }
fn toCar(v: vec3f) -> vec3f { return turnBy(vec4f(-car.quat.xyz, car.quat.w), v); }

struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
fn carVertex(v: VIn, shrink: f32) -> VS {
  // the ring casts no shadow
  let I = getInstance(v.ii);
  let n = octDecode(v.nrm);
  let slot = v.mat & 63u;
  let p = select(v.pos - n * shrink, vec3f(0.), shrink > 0. && slot == K_RING);
  var w = instPoint(I, p);
  var q = p;
  var lift = vec3f(0.);
  if (I.seed < 4u) {
    let k = I.seed;
    let turn = car.turn[k];
    // everything but the spokes looks the same all round: at speed it moves like a wheel that stands still
    if (slot != K_SPOKE && abs(turn) > .3) { q = rotX(p, turn); }
    // the tyre stands on the road instead of in it, its walls give way beside the contact patch
    if (slot == K_RUBBER || slot == K_WALL) {
      let g = car.ground[k];
      let h = dot(g.xyz, w) - g.w;
      let out = instDir(I, vec3f(sign(p.x), 0., 0.));
      lift = g.xyz * max(.0015 - h, 0.) + out * (.0065 * smoothstep(.075, .030, h) * smoothstep(-.004, .018, h));
      w += lift;
    }
  }
  return VS(w, instPrevPoint(I, q) + lift, instNormal(I, n), vec4f(instDir(I, octDecode(v.tan)), v.col.a), v.uv,
    vec4f(v.pos, 0.), vec4u(v.mat, I.tint, I.seed, pack4x8unorm(v.col)));
}

/** The skin under a pixel, flattened onto the main plane it faces: position in metres, the plane's axes in car space,
 *  metres per pixel. dx, dy: derivatives of the local position, taken before any branch. */
struct Skin { q: vec2f, u: vec3f, v: vec3f, px: f32 }
fn skinOf(p: vec3f, dx: vec3f, dy: vec3f) -> Skin {
  let g = cross(dx, dy);
  let a = abs(g);
  let px = sqrt(max(length(g), 1e-12));
  if (a.x >= a.y && a.x >= a.z) { return Skin(p.zy, vec3f(0., 0., 1.), vec3f(0., 1., 0.), px); }
  if (a.y >= a.z) { return Skin(p.zx, vec3f(0., 0., 1.), vec3f(1., 0., 0.), px); }
  return Skin(p.xy, vec3f(1., 0., 0.), vec3f(0., 1., 0.), px);
}
/** normal of a surface that rises by g per metre along the skin's axes */
fn tilt(N: vec3f, k: Skin, g: vec2f) -> vec3f {
  let G = toWorld(k.u * g.x + k.v * g.y);
  return normalize(N - (G - N * dot(N, G)));
}

/** 0 in summer, 1 when the streets are salted */
fn winterShare() -> f32 {
  let doy = frame.time.w;
  return max(smoothstep(325., 345., doy), 1. - smoothstep(80., 105., doy));
}
/** soft uneven film; every octave is turned so the lattice of the noise never shows */
fn film(p0: vec2f, oct: i32) -> f32 {
  var p = p0;
  var a = .5;
  var o = 0.;
  var t = 0.;
  for (var i = 0; i < oct; i++) {
    o += a * vnoise(p, 5u + u32(i));
    t += a;
    p = vec2f(p.x * 1.62 - p.y * 1.21, p.x * 1.21 + p.y * 1.62) + 11.7;
    a *= .5;
  }
  return o / t;
}

/** Water on the skin: resting drops of two sizes, and once the car is fast enough larger ones that the wind drags
 *  along +x. xy slope, z share of drop in the pixel */
fn drops(q: vec2f, amount: f32, px: f32, seed: u32) -> vec3f {
  var o = vec3f(0.);
  let v = car.weather.w;
  for (var k = 0u; k < 2u; k++) {
    let c = select(.0125, .0061, k == 1u);
    let g = q / c + f32(k) * 7.31;
    let id = vec2i(floor(g));
    let h = hash2f(hashI2(id, seed + k), 3u);
    let r = .10 + .28 * h.x * h.x;
    let d = (fract(g) - .5 - (h.yx - .5) * (1. - 2. * r)) / r;
    if (dot(d, d) < 1. && hash1b(hashI2(id, seed + 17u + k), 5u) < amount) {
      o = vec3f(d * .75, 1.);
    }
  }
  let run = smoothstep(4., 14., v) * amount;
  if (run > 0.) {  // each row has its own pace; a drop is round in front and drawn out behind
    let row = floor(q.y / .019);
    let hr = hash2f(hashI2(vec2i(i32(row), 7), seed), 9u);
    let g = vec2f((q.x - car.info.w * (.5 + .9 * hr.x)) / .13 + hr.y * 13., fract(q.y / .019) - .5);
    let id = floor(g.x);
    let h = hash2f(hashI2(vec2i(i32(id), i32(row)), seed + 5u), 2u);
    let x = (fract(g.x) - .82) * .13;
    let r = .0022 + .0028 * h.x;
    let tail = select(r, r * 9., x < 0.);
    let d = vec2f(x / tail, (g.y - (h.y - .5) * .5) * .019 / (r * select(1., 1. + x / tail * .7, x < 0.)));
    if (dot(d, d) < 1. && h.y < run) { o = vec3f(d * vec2f(.6, .8), 1.); }
  }
  return o * mix(1., .25, smoothstep(.0014, .005, px));
}
