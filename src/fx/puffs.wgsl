#include </src/fx/light.wgsl>
// Soft spheres. STEP 0: birth and flight. STEP 1: light, size on screen, depth bin. STEP 2 and 3: counting sort,
// farthest first.
const kPuffs = CAP_PUFFS;
const kBins = CAP_BINS;
#if STEP == 0
@group(1) @binding(2) var<storage, read> emits: array<Emit>;
@group(1) @binding(3) var<storage, read_write> puffs: array<Puff>;
// by kind:                       tyre  dust  spray snow  steam vapour flame
const kDrag = array<f32, 8>(2.6, 2.2, 1.7, 1.9, 2.4, 3.0, 7.0, 2.0);
const kSink = array<f32, 8>(0., .12, .5, .45, 0., 0., 0., 0.);  // terminal speed, m/s downward
fn born(k: u32) -> Puff {
  var lo = 0u;
  var hi = fx.count.y;
  while (hi - lo > 1u) {
    let m = (lo + hi) / 2u;
    if (emits[m].first <= k) {
      lo = m;
    } else {
      hi = m;
    }
  }
  let e = emits[lo];
  let h = hash2U(e.seed, k);
  let s = rnd(h, 1u);
  var p: Puff;
  let v = 1. + e.vary * (rnd(h, 2u) * 2. - 1.);
  let c = normalize(e.dir + ball(h ^ 77u) * e.cone + vec3f(0., 1e-4, 0.));
  p.pos = mix(e.p0, e.p1, s) + ball(h ^ 11u) * e.radius;
  p.vel = e.vel + ball(h ^ 33u) * e.spread + c * (e.speed * (.55 + .45 * rnd(h, 3u)));
  p.age = (1. - s) * e.span;
  p.life = e.life * (.75 + .5 * rnd(h, 4u));
  p.size = e.size * v;
  p.grow = e.b * (.8 + .4 * rnd(h, 5u));
  p.mass = e.a * p.size * p.size * (.7 + .6 * rnd(h, 6u));
  p.heat = e.heat;
  p.ground = e.ground;
  p.col = select(e.col, e.col2, rnd(h, 7u) > .5);
  p.kind = e.kind;
  p.seed = h;
  return p;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = fx.live.y;
  if (g.x >= n) { return; }
  let i = (fx.live.x + g.x) % kPuffs;
  let old = n - fx.born.y;
  var dt = fx.spin.w;
  var p: Puff;
  if (g.x >= old) {
    p = born(g.x - old);
    dt = p.age;
  } else {
    p = puffs[i];
    if (p.age > p.life) { return; }
    p.age += dt;
  }
  if (dt <= 0.) {
    puffs[i] = p;
    return;
  }
  let kind = min(p.kind, 7u);
  let air = airflow(p.pos, 1.);
  let rel = length(air - p.vel);
  let k = kDrag[kind] * (.35 + .16 * rel / max(p.size, .15));
  p.vel += (air - p.vel) * (1. - exp(-k * dt));
  p.vel.y += (p.heat * dt - kSink[kind] * (1. - exp(-2. * dt)));
  p.heat *= exp(-dt * .9);
  // young smoke spreads fast, and fast air tears it wider
  p.pos += p.vel * dt;
  p.size += p.grow * dt / (1. + p.age * .9) + rel * .05 * dt;
  let low = p.ground + p.size * .42;
  if (p.pos.y < low) {
    p.pos.y += (low - p.pos.y) * (1. - exp(-14. * dt));
    p.vel.y = max(p.vel.y, 0.);
  }
  puffs[i] = p;
}
#endif
#if STEP == 1
@group(1) @binding(2) var<storage, read> puffs: array<Puff>;
@group(1) @binding(3) var<storage, read_write> lit: array<Lit>;
@group(1) @binding(4) var<storage, read_write> keys: array<u32>;
@group(1) @binding(5) var<storage, read_write> bins: array<atomic<u32>>;
@group(1) @binding(6) var<storage, read_write> draws: array<atomic<u32>>;
const kErode = array<f32, 8>(.75, .9, .5, .7, .85, .8, .6, .8);
fn thick(p: Puff) -> f32 {
  let a = p.age / p.life;
  return p.mass / (p.size * p.size) * smoothstep(0., .04, a) * sq(1. - smoothstep(.35, 1., a));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = fx.live.y;
  if (g.x >= n) { return; }
  let me = (fx.live.x + g.x) % kPuffs;
  let p = puffs[me];
  if (p.age > p.life || p.life <= 0.) { return; }
  let tau = thick(p);
  if (tau < .004) { return; }
  let c = frame.viewProjNJ * vec4f(p.pos, 1.);
  let T = frame.camFwd.w;
  let R = p.size;
  if (c.w < -R) { return; }
  let ry = R / (max(c.w, .05) * T);
  let rx = ry * frame.renderSize.y * frame.renderSize.z;
  if (c.w > R && (abs(c.x) > c.w * (1. + rx) || abs(c.y) > c.w * (1. + ry))) { return; }
  let D = distance(p.pos, frame.camPos.xyz);
  let vz = max(c.w, .3);
  let uv = clamp(ndcToUv(c.xy / vz), vec2f(.002), vec2f(.998));
  let V = (frame.camPos.xyz - p.pos) / max(D, 1e-3);
  var o: Lit;
  o.pos = p.pos;
  o.r = R;
  o.tau = tau;
  o.seed = f32(p.seed & 0xffffu) / 65536.;
  o.age = p.age;
  o.erode = kErode[min(p.kind, 7u)] * smoothstep(-.35, .5, p.age / p.life);
  o.col = unpackColor(p.col).rgb;
  // noise texels per half-resolution pixel
  o.near = smoothstep(.25, 1., D / (R + .4));
  if (o.near * tau < .004) { return; }
  o.lod = max(log2(.36 * 64. * 2. * T * vz * 2. * frame.renderSize.w / R), 0.);
  // what the rest of the cloud keeps away: a ray to the sun and one to the sky through a sample of the other puffs
  var ts = 0.;
  var tu = 0.;
  let step = max(1u, n / 384u);
  let S = frame.sunDir.xyz;
  for (var j = (g.x % step); j < n; j += step) {
    let q = puffs[(fx.live.x + j) % kPuffs];
    if (j == g.x || q.age > q.life || q.life <= 0.) { continue; }
    let d = q.pos - p.pos;
    let r2 = q.size * q.size;
    let d2 = dot(d, d);
    if (d2 > 400.) { continue; }
    let tq = thick(q);
    let a = dot(d, S);
    let h = 1. - (d2 - a * a) / r2;
    if (h > 0. && a > -.3 * q.size) { ts += tq * h * h * smoothstep(-.3 * q.size, .6 * q.size, a); }
    let b = d.y;
    let u = 1. - (d2 - b * b) / (r2 * 2.2);
    if (u > 0. && b > -.3 * q.size) {
      tu += tq * u * u * .6 * smoothstep(-.3 * q.size, .8 * q.size, b);
    }
  }
  let ks = exp(-ts * f32(step) * .55);
  let ku = .28 + .72 * exp(-tu * f32(step) * .4);
  let clear = applyFog(vec3f(1.), p.pos, uv, vz);
  o.haze = applyFog(vec3f(0.), p.pos, uv, vz);
  let t = max(clear - o.haze, vec3f(0.));
  o.up = probeIrradiance(p.pos + vec3f(0., .3, 0.), vec3f(0., 1., 0.)) * ku * t;
  o.down = probeIrradiance(p.pos, vec3f(0., -1., 0.)) * t;
  o.sun = frame.sunColor.rgb * sunAt(p.pos + vec3f(0., .15, 0.), vz) * ks * t;
  var e = vec3f(0.);
  var dir = vec3f(0.);
  let ci = clusterIndex(uv, vz);
  let nl = min(clusters[ci], CL_MAX);
  for (var i = 0u; i < nl; i++) {
    let l = lights[clusters[ci + 1u + i]];
    let a = lampAt(l, p.pos);
    let c1 = l.color.rgb * a.w;
    e += c1;
    dir += a.xyz * luma(c1);
  }
  for (var i = 0u; i < fx.count.x; i++) {  // tail lamps shine into what the car leaves behind
    let m2 = fx.movers[i * 4u + 2u];
    let m3 = fx.movers[i * 4u + 3u];
    let I = m3.x * .07 + m2.w * .8;
    if (I <= 0.) { continue; }
    let m0 = fx.movers[i * 4u];
    let q = carFrame(m0.w, p.pos - m0.xyz) - vec3f(0., .1 * m2.y, m2.z);
    if (q.z < -.3 || dot(q, q) > 160.) { continue; }
    let sx = clamp(q.x, -m2.x * .75, m2.x * .75);
    let L = vec3f(sx, 0., 0.) - q;
    let d2 = dot(L, L) + .12;
    let c1 = vec3f(1., .045, .02) * (I / d2 * smoothstep(-.3, .5, q.z));
    e += c1;
    dir += carWorld(m0.w, L / sqrt(d2)) * luma(c1);
  }
  o.lamp = e * t;
  o.ldir = dir / max(luma(e), 1e-9);
  // burning gas: blue at the root, orange as it cools
  if (p.kind == 6u) {
    let a = p.age / p.life;
    o.up = vec3f(0.);
    o.down = o.up;
    o.sun = o.up;
    o.lamp = o.up;
    o.haze += o.col * mix(vec3f(26., 30., 60.), vec3f(90., 26., 4.), smoothstep(.05, .55, a)) * sq(1. - a);
  }
  let slot = atomicAdd(&draws[1], 1u);
  if (slot >= arrayLength(&lit)) { return; }
  lit[slot] = o;
  let bin = kBins - 1u - u32(clamp(log2(max(D, .25) / .25) / 11.5, 0., .9999) * f32(kBins));
  keys[slot] = bin;
  atomicAdd(&bins[bin], 1u);
}
#endif
#if STEP == 2
@group(1) @binding(2) var<storage, read_write> bins: array<u32>;
@compute @workgroup_size(1) fn main() {
  var s = 0u;
  for (var i = 0u; i < kBins; i++) {
    let c = bins[i];
    bins[i] = s;
    s += c;
  }
}
#endif
#if STEP == 3
@group(1) @binding(2) var<storage, read> keys: array<u32>;
@group(1) @binding(3) var<storage, read_write> bins: array<atomic<u32>>;
@group(1) @binding(4) var<storage, read_write> order: array<u32>;
@group(1) @binding(5) var<storage, read_write> draws: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = min(draws[1], arrayLength(&order));
  if (g.x >= n) { return; }
  order[atomicAdd(&bins[keys[g.x]], 1u)] = g.x;
}
#endif
