#include </src/fx/light.wgsl>
@group(1) @binding(2) var tDepth: texture_depth_2d;
@group(1) @binding(3) var tNormal: texture_2d<f32>;
@group(1) @binding(4) var<storage, read_write> quads: array<Quad>;
@group(1) @binding(5) var<storage, read_write> draws: array<atomic<u32>>;
fn put(q: Quad) {
  let n = atomicAdd(&draws[5], 1u);
  if (n < arrayLength(&quads)) { quads[n] = q; }
}
#if STEP == 0
// Rain and snow. Every drop is a real one: sizes follow Marshall and Palmer for the given mm/h, cut off where a box
// runs out of particles, so the far
// boxes hold only the largest. They live in three boxes that travel with the camera; whoever leaves on one side comes
// in on the other.
@group(1) @binding(6) var<storage, read_write> drops: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= arrayLength(&drops)) { return; }
  let lv = i % 3u;
  let cell = fx.cell[lv];
  let S = cell.w;
  let h = hash2U(i, 77u);
  let u = f32(h & 0xffffu) / 65536. + 1e-5;
  let v = f32(h >> 16u) / 65536.;
  var p = drops[i].xyz;
  if (drops[i].w == 0.) {
    let q = hash2f(h, 3u);
    p = cell.xyz + (vec3f(q, hash1b(h, 4u)) - .5) * S;
  }
  let snow = select(fx.fall.y > 0., v * (fx.fall.x * .05 + fx.fall.y) < fx.fall.y, fx.fall.x > 0.);
  var vel: vec3f;
  var size: f32;
  let dt = fx.spin.w;
  if (snow) {
    size = fx.size[lv].z * (1. - .45 * log(u)) * .001;
    vel = airflow(p, 1.) + vec3f(0., -.75 - 60. * size - .35 * v, 0.);
    let t = frame.time.x * (1.5 + 2. * v) + v * 40.;
    vel += vec3f(sin(t), 0., cos(t * .83)) * .22;
  }
  else {
    let d = min(fx.size[lv].x - log(u) / fx.size[lv].y, 5.8);
    size = d * .001;
    vel = fx.air.xyz * (.8 + .3 * v) + eddies(p, 9., frame.time.x * .03) * fx.air.w * .5 -
      vec3f(0., max(9.65 - 10.3 * exp(-.6 * d), .5), 0.);
  }
  p += vel * dt;
  let rel = p - cell.xyz;
  p -= S * floor(rel / S + .5);
  drops[i] = vec4f(p, 1.);
  if (snow && fx.fall.y < v * .9) { return; }

  let c = frame.viewProjNJ * vec4f(p, 1.);
  if (c.w < .22 || any(abs(c.xy) > c.ww * 1.08)) { return; }
  let uv = clamp(ndcToUv(c.xy / c.w), vec2f(0.), vec2f(.9999));
  if (c.z < c.w * textureLoad(tDepth, vec2i(uv * frame.renderSize.xy), 0) * .998) { return; }
  let e = abs(p - cell.xyz) / S;
  let edge = 1. - smoothstep(.38, .5, max(e.x, max(e.y, e.z)));
  let eye = p - frame.camPos.xyz;
  let D = length(eye);
  let close = smoothstep(.3, select(.9, .7, snow), D);
  if (edge * close <= .01 || roofed(p, vec3f(-vel.x, 0., -vel.z) / max(-vel.y, .3) + vec3f(0., 1., 0.)) ||
    insideCar(p)) {
    return;
  }
  // where it was when the shutter opened, as the camera saw it
  let V = -eye / D;
  let tail = p - (vel - fx.cam.xyz - cross(fx.spin.xyz, eye)) * fx.cam.w;
  var q = Quad(p, size, tail, edge * close, vec3f(0.), 0.);
  if (snow) {
    let spin = abs(sin(frame.time.x * (3. + 5. * v) + v * 60.));
    q.col = speckLight(p, uv, c.w, V) * (.78 + .3 * spin);
    q.alpha *= .55 + .45 * spin;
    q.kind = 1.;
  } else {
    q.col = dropLight(p, uv, c.w, V);
    q.alpha *= fx.fall.z;
  }
  q.col = applyFog(q.col, p, uv, c.w);
  put(q);
}
#endif
#if STEP == 1
// Splashes: every free slot tries one random pixel per frame and is accepted by the area of ground that this pixel
// stands for. So they land on whatever is
// seen and faces up, cars included, as many per square metre as the rain really brings.
struct Splash { pos: vec3f, age: f32, col: vec3f, size: f32 }
@group(1) @binding(6) var<storage, read_write> splashes: array<Splash>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= arrayLength(&splashes)) { return; }
  var s = splashes[i];
  let dt = fx.spin.w;
  s.age += dt;
  let h = hash2U(i, fx.count.w);
  let life = .07 + 1.6 * s.size;
  if (s.size == 0. || s.age > life) {
    s.size = 0.;
    splashes[i].size = 0.;
    let uv = hash2f(h, 1u);
    let px = vec2i(uv * frame.renderSize.xy);
    let d = textureLoad(tDepth, px, 0);
    if (d <= 0. || dt <= 0. || fx.fall.x <= 0.) { return; }
    let z = linearDepth(d);
    if (z > 45.) { return; }
    let n = octDecode(textureLoad(tNormal, px, 0).xy);
    if (n.y < .6) { return; }
    let p = worldFromDepth(uv, d);
    let V = normalize(frame.camPos.xyz - p);
    let side = z * 2. * frame.camFwd.w * frame.renderSize.w;
    let area = side * side / max(dot(n, V), .02);
    if (hash1b(h, 2u) > fx.size[0].w * dt * area * frame.renderSize.x * frame.renderSize.y /
      f32(arrayLength(&splashes)) * 1.6 ||
      roofed(p + vec3f(0., .25, 0.), vec3f(-fx.air.x * .13, 1., -fx.air.z * .13))) {
      return;
    }
    let r = hash2f(h, 5u);
    s.pos = p;
    s.size = (.018 + .03 * r.x * r.x) * (.8 + .02 * fx.fall.x);
    s.age = dt * r.y;
    let q = p + vec3f(0., .03, 0.);
    s.col = applyFog(mix(dropLight(q, uv, z, V), speckLight(q, uv, z, V), .45), q, uv, z);
  }
  splashes[i] = s;
  let u = s.age / (.07 + 1.6 * s.size);
  if (u >= 1.) { return; }
  let D = distance(s.pos, frame.camPos.xyz);
  if (D < .5) { return; }
  put(Quad(s.pos, s.size * 1.6, s.pos + vec3f(0., s.size * 1.7, 0.), .62 * smoothstep(45., 25., D), s.col,
    2. + min(u, .999)));
}
#endif
