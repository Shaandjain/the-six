#include </src/fx/light.wgsl>
// Small things that fly, bounce and come to rest: sparks, drops, dirt, snow, glass, plastic, leaves, paper, firework
// stars.
@group(1) @binding(2) var tDepth: texture_depth_2d;
@group(1) @binding(3) var tNormal: texture_2d<f32>;
@group(1) @binding(4) var<storage, read_write> quads: array<Quad>;
@group(1) @binding(5) var<storage, read_write> draws: array<atomic<u32>>;
@group(1) @binding(6) var<storage, read_write> bits: array<Bit>;
@group(1) @binding(7) var<storage, read> emits: array<Emit>;
@group(1) @binding(8) var<storage, read_write> chips: array<Chip>;
const kBits = CAP_BITS;
// by kind:                         spark drop  dirt  snow glass plast leaf  paper star  -
const kDrag = array<f32, 10>(.30, .45, .35, 2.4, .20, .55, 2.6, 3.4, 1.5, 1.);
const kFall = array<f32, 10>(9.81, 9.81, 9.81, 7., 9.81, 9.81, 4.2, 3.4, 1.6, 9.81);
// share of the speed that survives a bounce
const kLeap = array<f32, 10>(.48, 0., .22, 0., .34, .42, .05, .03, 0., 0.);
fn born(k: u32) -> Bit {
  var lo = 0u;
  var hi = fx.count.z;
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
  var p: Bit;
  let c = normalize(e.dir + ball(h ^ 77u) * e.cone + vec3f(0., 1e-4, 0.));
  p.pos = mix(e.p0, e.p1, s) + ball(h ^ 11u) * e.radius;
  p.vel = e.vel + ball(h ^ 33u) * e.spread + c * (e.speed * (.35 + .65 * rnd(h, 3u)));
  p.age = (1. - s) * e.span;
  p.life = e.life * (.6 + .8 * rnd(h, 4u));
  p.size = e.size * exp2(e.vary * (rnd(h, 2u) * 2. - 1.));
  p.turn = rnd(h, 5u) * TAU;
  p.kind = e.kind | (h & 0xffffff00u);
  p.col = select(e.col, e.col2, rnd(h, 7u) > .5);
  return p;
}
/** Highest ground right below or just above q, from the height maps: for everything the camera does not see */
fn floorAt(q: vec3f) -> f32 {
  let l = hfLevelFor(q.xz);
  if (l < 0) { return -1e4; }
  let t = vec2i(hfUV(l, q.xz) * frame.hfInfo.x);
  let y = textureLoad(hfHeight, t, l, 0).r;
  if (hfHasDecks()) {
    let top = textureLoad(hfDeck, t, 2 * l + 1, 0).r;
    if (top > y && q.y > top - 1.) { return top; }
  }
  return y;
}
/** light on a thin two-sided piece that shows its face N */
fn faceLight(p: vec3f, uv: vec2f, vz: f32, N: vec3f, through: f32) -> vec3f {
  var L = probeIrradiance(p, N);
  let c = dot(N, frame.sunDir.xyz);
  L += frame.sunColor.rgb * (sunAt(p, vz) * INV_PI * (max(c, 0.) + max(-c, 0.) * through));
  let ci = clusterIndex(uv, vz);
  let n = min(clusters[ci], CL_MAX);
  for (var i = 0u; i < n; i++) {
    let l = lights[clusters[ci + 1u + i]];
    let a = lampAt(l, p);
    if (a.w > 0.) {
      let d = dot(N, a.xyz);
      L += l.color.rgb * (a.w * INV_PI * (max(d, 0.) + max(-d, 0.) * through));
    }
  }
  return L;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = fx.live.w;
  if (g.x >= n) { return; }
  let i = (fx.live.z + g.x) % kBits;
  let old = n - fx.born.w;
  var dt = fx.spin.w;
  var p: Bit;
  let fresh = g.x >= old;
  if (fresh) {
    p = born(g.x - old);
    dt = p.age;
  } else {
    p = bits[i];
    if (p.age > p.life) { return; }
    p.age += dt;
  }
  let kind = p.kind & 255u;
  let seed = f32(p.kind >> 8u) / 16777216.;
  let light = kind == 6u || kind == 7u;
  let solid = kind >= 4u && kind <= 7u;
  var rest = !fresh && dot(p.vel, p.vel) == 0.;
  if (rest && light && dt > 0.) {
    let a = airflow(p.pos + vec3f(0., .15, 0.), 1.);
    let s = length(a.xz);
    if (s > 3.2 + 2.5 * seed) {
      p.vel = a * .55 + vec3f(0., min(s * .16, 2.4) * (.5 + seed), 0.);
      rest = false;
    }
  }
  if (!rest && dt > 0.) {
    var air = fx.air.xyz;
    if (light || kind == 3u) { air = airflow(p.pos, 1.); }
    let rel = air - p.vel;
    let k = kDrag[kind] * (.4 + .12 * length(rel));
    p.vel += rel * (1. - exp(-k * dt));
    p.vel.y -= kFall[kind] * dt;
    p.turn += dt * (select(9., 3.5, light) + length(rel) * select(3.2, 1.1, light)) * (.5 + seed);
    if (light) {
      p.vel += vec3f(cos(p.turn * 1.3 + seed * 9.), .35 * sin(p.turn * 2.1), sin(p.turn * .9 + seed * 5.)) * (3.2 * dt);
    }
    var q = p.pos + p.vel * dt;
    var N = vec3f(0., 1., 0.);
    var hit = false;
    let c = frame.viewProjNJ * vec4f(q, 1.);
    if (c.w > .3 && all(abs(c.xy) < c.ww)) {
      let uv = ndcToUv(c.xy / c.w);
      let px = vec2i(uv * frame.renderSize.xy);
      let d = textureLoad(tDepth, px, 0);
      let z = linearDepth(d);
      if (c.w > z && c.w < z + .3 + length(p.vel) * dt * 1.5) {
        hit = true;
        N = octDecode(textureLoad(tNormal, px, 0).xy);
        q = worldFromDepth(uv, d) + N * .006;
      }
    }
    if (!hit) {
      let y = floorAt(q);
      if (q.y < y && q.y > y - .8) {
        hit = true;
        q.y = y + .006;
      }
    }
    if (hit) {
      let vn = dot(p.vel, N);
      if (kind == 1u || kind == 3u) { p.age = p.life + 1.; }
      if (vn < 0.) {
        let e = kLeap[kind] * (.6 + .8 * fract(seed * 13. + p.age * 7.));
        p.vel -= N * (vn * (1. + e));
        p.vel *= select(.82, .45, light);
        if (solid && N.y > .7 && length(p.vel) < .55) { p.vel = vec3f(0.); }
        if (kind == 2u && length(p.vel) < .4) { p.age = p.life + 1.; }
      }
    }
    p.pos = q;
  }
  bits[i] = p;
  let x = p.age / p.life;
  if (x >= 1.) { return; }

  let c = frame.viewProjNJ * vec4f(p.pos, 1.);
  if (c.w < .2 || any(abs(c.xy) > c.ww * 1.1)) { return; }
  let uv = clamp(ndcToUv(c.xy / c.w), vec2f(0.), vec2f(.9999));
  let eye = p.pos - frame.camPos.xyz;
  let D = length(eye);
  let V = -eye / D;
  let col = unpackColor(p.col);
  var L = vec3f(0.);
  let end = 1. - smoothstep(.85, 1., x);
  if (solid) {
    let r = basis(normalize(vec3f(seed - .5, fract(seed * 37.) - .5, fract(seed * 91.) - .5) + 1e-3));
    let s = sin(p.turn);
    let co = cos(p.turn);
    var ax = r[0] * co + r[1] * s;
    var ay = r[2];
    if (dot(p.vel, p.vel) == 0.) {
      let a = seed * TAU;
      let tilt = select(.25, .06, light) * (seed - .3);
      ax = vec3f(cos(a), tilt, sin(a));
      ay = vec3f(-sin(a), tilt * .7, cos(a));
    }
    var N = normalize(cross(ax, ay));
    if (dot(N, V) < 0.) { N = -N; }
    let wide = select(1., .72, kind == 7u);
    var gloss = 0.;
    var alpha = col.a * end;
    L = faceLight(p.pos, uv, c.w, N, select(0., .55, light)) * srgbToLinear(col.rgb);
    if (!light) {
      let F = select(.05, .09, kind == 4u) + .9 * pow5(1. - sat(dot(N, V)));
      let R = reflect(-V, N);
      L += probeIrradiance(p.pos, R) * F;
      let sp = pow(sat(dot(R, frame.sunDir.xyz)), 300.);
      L += frame.sunColor.rgb * (sp * F * 12. * sunAt(p.pos, c.w));
      if (kind == 4u) {
        let ci = clusterIndex(uv, c.w);
        let nl = min(clusters[ci], CL_MAX);
        for (var k = 0u; k < nl; k++) {
          let l = lights[clusters[ci + 1u + k]];
          let a = lampAt(l, p.pos);
          L += l.color.rgb * (a.w * F * 6. * pow(sat(dot(R, a.xyz)), 60.));
        }
      }
      gloss = F;
    }
    let id = atomicAdd(&draws[9], 1u);
    if (id < arrayLength(&chips)) {
      chips[id] = Chip(p.pos + vec3f(0., .004, 0.), f32(kind), ax * p.size * .5 * wide, seed, ay * p.size * .5, alpha,
        applyFog(L, p.pos, uv, c.w), gloss);
    }
    return;
  }
  var q = Quad(p.pos, p.size, p.pos - (p.vel - fx.cam.xyz - cross(fx.spin.xyz, eye)) * fx.cam.w, end, L, 0.);
  // burning steel: colour and brightness fall together
  if (kind == 0u) {
    let T = mix(2750., 1350., pow(x, .7));
    q.col = kelvin(T) * (9000. * exp2((T - 2700.) / 210.));
  }
  else if (kind == 8u) {
    let f = 1. - x;
    q.col = srgbToLinear(col.rgb) *
      (5200. * f * f * (.75 + .5 * step(.5, fract(seed * 7. + frame.time.x * (9. + 8. * seed))) * step(.55, x)));
    q.kind = 0.;
  }
  else if (kind == 1u) {
    q.col = mix(dropLight(p.pos, uv, c.w, V), speckLight(p.pos, uv, c.w, V), .35);
    q.alpha *= 1.6;
  }
  else {
    q.col = speckLight(p.pos, uv, c.w, V) * srgbToLinear(col.rgb);
    q.alpha *= 1.3;
    q.kind = 1.;
  }
  q.col = applyFog(q.col, p.pos, uv, c.w);
  let m = atomicAdd(&draws[5], 1u);
  if (m < arrayLength(&quads)) { quads[m] = q; }
}
