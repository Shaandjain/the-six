// Fallen leaves. Close by every leaf is a curled quad of its own; with distance the first of them grow into painted
// clumps and then into whole patches, so the carpet keeps its cover while the count drops.
#include </src/vegetation/plant.wgsl>
#use sampClamp
@group(3) @binding(0) var<uniform> gInfo: VegGround;
@group(3) @binding(1) var gMap: texture_2d_array<f32>;
@group(3) @binding(2) var gLitter: texture_2d<f32>;
@group(3) @binding(3) var<storage, read> patches: array<vec2i>;
@group(3) @binding(4) var tCov: texture_2d_array<f32>;
@group(3) @binding(5) var tNrm: texture_2d_array<f32>;
@group(3) @binding(6) var tAux: texture_2d_array<f32>;
@group(3) @binding(7) var sVeg: sampler;
#include </src/vegetation/ground.wgsl>
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }
// edge length of the picture of a leaf, a clump and a patch
const LEAVES = 128.;
const SIDE = array<f32, 3>(.14, .27, .62);
// 128 single leaves a square metre against 32 clumps of 7 and 8 patches of 46
const COUNT = array<f32, 3>(1., .57, .35);
/** share of the leaves that stay where they fell: swept off the lanes by cars, trodden away on the sidewalk, drifted
 *  together at the curb */
fn stays(p: vec2f, g: vec4f) -> f32 {
  let drift = mix(.45, 1.25, vnoise(p * .55, 21u)) * mix(.7, 1.2, vnoise(p * 2.1, 22u));
  let road = mix(1.5, .025, smoothstep(.25, 1.3, g.z));
  let curb = 1. + .5 * smoothstep(.5, .1, g.z);
  return drift * select(select(1., .5 * curb, g.w > .25), road, g.w > .75);
}
fn surfaceVertex(v: VIn) -> VS {
  let P = patches[v.ii];
  let k = u32(P.x & 3);
  let n = 1 << k;
  let e = v.vi >> 2u;
  let q = vec2f(f32(v.vi & 1u), f32((v.vi >> 1u) & 1u)) - .5;
  let sub = vec2i(i32(e) & (n - 1), (i32(e) >> k) & (n - 1));
  let i = e >> (2u * k);
  let c = vec2i(P.x >> 2u, P.y) * n + sub;
  let h = hashI2(c, 7u);
  let p = vec2f(c) + fract(vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536. + f32(i) * vec2f(.75487766, .56984029));
  let g = groundAt(p);
  let id = hash2U(h, i);
  let r = unpack4x8unorm(id);
  let r2 = unpack4x8unorm(hashU(id));
  let l = textureSampleLevel(gLitter, sampClamp, (p - gInfo.level[0].xy) * gInfo.level[0].z, 0.);
  var root = vec3f(p.x, g.x, p.y);
  let d = distance(root, frame.camPos.xyz);
  // x runs 0 .. 2 through leaf, clump, patch; ranks beyond the target count shrink away while the others grow into the
  // next stage
  let x = smoothstep(5., 9., d) + smoothstep(16., 24., d);
  let rank = (f32(i) + .5) / LEAVES;
  let f = pow(.25, x);
  let keep = sat((f - rank) / (f * .35));
  let dens = (1. - exp(-l.a * 1.3)) * stays(p, g) * gInfo.info.y * (1. - smoothstep(.02, .2, frame.weather.z)) *
    smoothstep(54., 42., d);
  let single = r.x * .92 <= dens;
  var o: VS;
  o.wpos = root;
  o.prevWpos = root;
  if (keep <= 0. || g.x < -9e3 || dens < .004 || (x <= 0. && !single)) { return o; }
  let stage = min(u32(x), 1u);
  let size = mix(SIDE[stage], SIDE[stage + 1u], x - f32(stage)) * mix(.75, 1.25, r.y) * mix(.5, 1., keep);
  let a = r.z * TAU;
  let near = 1. - sat(x);
  // curled up at the edges and tilted when seen from close by, flat further off; leaves pile up a little where there
  // are many
  let pile = (r2.x * .5 + f32(i) / LEAVES * .5) * min(l.a, 1.4) *
    mix(.012, .05, smoothstep(.45, .05, g.z) * step(.4, g.w));
  let tilt = (r2.yz - .5) * 1.1 * near;
  let curl = near * (.1 + .35 * r2.w) * (dot(q, q) * 2. - .15);
  let u = vec2f(cos(a), sin(a));
  let L = vec3f(u.x * q.x - u.y * q.y, 0., u.y * q.x + u.x * q.y) * size;
  var up = .003 + pile + g.y * mix(.022, .045, r2.w) + size * (abs(dot(tilt, q)) * .9 + max(curl, 0.));
  // clumps and patches lean toward the viewer: at the low angle of a driver flat pictures shrink to dashes, while real
  // leaves curl up and show their faces
  up += (size * .6 - dot(L.xz, normalize(frame.camPos.xz - p))) * .17 * sat(x);
  // a passing car sucks up what lies on the road and along the curb
  let wake = carWake(root + vec3f(0., .4, 0.)) * near * step(r.y, .75);
  let vel = frame.carVel.xyz;
  let ph = r.w * TAU;
  var lift = vec3f(0.);
  var lift0 = vec3f(0.);
  if (wake > 0.) {
    let t = frame.time.x;
    let tp = t - frame.time.y;
    let A = wake * (.15 + .6 * r2.x);
    let dirv = vel * wake * .035;
    lift = vec3f(sin(t * 7. + ph) * A * .5, A * (1. + .5 * sin(t * 9. + ph * 3.)), cos(t * 6. + ph) * A * .5) + dirv;
    lift0 = vec3f(sin(tp * 7. + ph) * A * .5, A * (1. + .5 * sin(tp * 9. + ph * 3.)), cos(tp * 6. + ph) * A * .5) +
      dirv;
  }
  o.wpos = root + L + vec3f(0., up, 0.) + lift;
  o.prevWpos = root + L + vec3f(0., up, 0.) + lift0;
  o.nrm = normalize(vec3f(-(u.x * tilt.x - u.y * tilt.y), 1., -(u.y * tilt.x + u.x * tilt.y)));
  o.tan = vec4f(u.x, 0., u.y, 1.);
  o.uv = q;
  o.data = vec4f(l.rgb / max(l.a, 1e-3), x);
  o.ids = vec4u(id, u32(id % 8u), u32(single), bitcast<u32>(dens));
  return o;
}
/** atlas: rows 0 and 1 single leaves, row 2 clumps, row 3 patches */
fn cellUv(q: vec2f, stage: u32, pick: u32) -> vec2f {
  let c = select(select(vec2f(f32(pick & 3u), 3.), vec2f(f32(pick & 3u), 2.), stage == 1u),
    vec2f(f32(pick & 3u), f32((pick >> 2u) & 1u)), stage == 0u);
  return (c + clamp(q + .5, vec2f(.01), vec2f(.99))) * .25;
}
var<private> gUv: vec2f;
var<private> gId: f32;
var<private> gSh: f32;
fn surfaceAlpha(i: V2F) -> f32 {
  // between two stages the picture dithers from one to the other; the smaller picture sits in the middle of the quad
  let x = i.data.w;
  let s0 = min(u32(x), 1u);
  let t = x - f32(s0);
  let up = ditherAt(i.clip.xy + 7.) < t;
  let stage = select(s0, s0 + 1u, up);
  let quad = mix(SIDE[s0], SIDE[s0 + 1u], t);
  let q = i.uv * quad / SIDE[stage];
  let uv = cellUv(q, stage, i.ids.y);
  let dx = dpdx(i.uv) * quad / SIDE[stage] * .25;
  let dy = dpdy(i.uv) * quad / SIDE[stage] * .25;
  let c = textureSampleGrad(tCov, sVeg, uv, LITTER_LAYER, dx, dy).rg;
  gUv = uv;
  gId = c.y;
  gSh = textureSampleGrad(tAux, sVeg, uv, LITTER_LAYER, dx, dy).r * 1.4;
  if (any(abs(q) >= vec2f(.5))) { return 0.; }
  // where few leaves lie, single leaves of a clump are missing, not whole clumps
  let dens = bitcast<f32>(i.ids.w);
  return c.x * select(step(gId * .92, dens * mix(COUNT[stage], 1., sat(dens))), f32(i.ids.z), stage == 0u);
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let nx = textureSampleLevel(tNrm, sVeg, gUv, LITTER_LAYER, max(0., i.data.w)).rg * 2. - 1.;
  var n = normalize(i.nrm);
  let T = i.tan.xyz;
  let B = cross(n, T);
  let tilt = (fract(gId * vec2f(17.3, 41.9)) - .5) * .7 * min(1., i.data.w);
  n = normalize(n + T * (nx.x * .7 + tilt.x) + B * (nx.y * .7 + tilt.y));
  // last week's brown ones lie between the bright ones
  let r = unpack4x8unorm(i.ids.x ^ 0x5bd1e995u);
  let old = sat(smoothstep(.55, .95, fract(gId * 1.9 + r.y)) * .85 + .12 * r.z);
  var s = defaultSurface();
  let wet = frame.weather.x;
  s.albedo = mix(i.data.rgb, vec3f(.21, .13, .068), old) *
    (gSh * mix(.65, 1.3, fract(gId * 2.7 + r.w)) * mix(1., .55, wet));
  s.normal = n;
  s.rough = mix(.72, .3, wet * .8);
  s.model = M_FOLIAGE;
  s.aux = .16;
  s.ao = mix(.6, 1., sat(gSh));
  return s;
}
