#include <common/probes>
#include <common/view>
#include <common/heightfield>
#include <common/lights>
#include <common/hash>
#include <common/hours>
#include <sky/apply_fog>
// Wires, distant poles and distant lamps. Drawn after lighting at render resolution as camera-facing strips whose
// coverage is computed, not rasterised:
// a wire thinner than a pixel keeps a one-pixel wide profile and gives up contrast instead of breaking up. Depth and
// velocity are written so that the temporal
// filter follows them like any solid thing.
// look: finish 0..7, phase 8..15, bit 16 = bright copper
struct Rib { a: vec3f, ra: f32, b: vec3f, rb: f32, sag: f32, look: u32, near: f32, far: f32 }
struct Spark { p: vec3f, cd: f32, d: vec3f, code: u32, /* live record, or the seed for a lit sign */ live: u32, near: f32, far: f32, r: f32 }
@group(1) @binding(0) var<storage, read> ribs: array<Rib>;
@group(1) @binding(1) var<storage, read> sparks: array<Spark>;
@group(1) @binding(2) var<storage, read> propTab: array<vec4f>;
@group(1) @binding(3) var<storage, read> propData: array<u32>;
struct VO {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(linear) d: vec2f,
  @location(1) r: f32,
  @location(2) fade: f32,
  @location(3) w: vec3f,
  @location(4) axis: vec3f,
  @location(5) amb: vec4f,
  @location(6) @interpolate(flat) look: u32,
  @location(7) vel: vec4f
}
struct FO { @location(0) c: vec4f, @location(1) v: vec2f }
fn pxScale() -> f32 { return frame.renderSize.y * .5 / frame.camFwd.w; }  // pixels per metre at 1 m
fn curveAt(r: Rib, t: f32) -> vec3f {
  let k = 4. * t * (1. - t);
  let ph = f32((r.look >> 8u) & 255u) * .0245;
  let w = min(frame.wind.z, 12.);
  let s = sin(frame.time.x * 1.3 + ph) * .6 + sin(frame.time.x * 2.17 + ph * 2.) * .4;
  return mix(r.a, r.b, t) + vec3f(frame.wind.x, 0., frame.wind.y) * (r.sag * k * w * .012 * (.7 + s)) -
    vec3f(0., r.sag * k, 0.);
}
@vertex fn vsRib(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let S = f32(vi / 6000u);
  let k = vi % 6000u;
  let c = array<vec2f, 6>(vec2f(0., -1.), vec2f(1., -1.), vec2f(1., 1.), vec2f(0., -1.), vec2f(1., 1.),
    vec2f(0., 1.))[k % 6u];
  let r = ribs[ii];
  let t = (f32(k / 6u) + c.x) / S;
  let p = curveAt(r, t);
  let ax = safeNorm(curveAt(r, min(t + .02, 1.)) - curveAt(r, max(t - .02, 0.)));
  var o: VO;
  let q = frame.viewProj * vec4f(p, 1.);
  let dq = frame.viewProj * vec4f(ax, 0.);
  let dir = (dq.xy * q.w - q.xy * dq.w) * frame.renderSize.xy;
  let n = safeNorm(vec3f(-dir.y, dir.x, 0.)).xy;
  let dist = distance(p, frame.camPos.xyz);
  o.r = mix(r.ra, r.rb, t) * pxScale() / max(q.w, .05);
  let hw = o.r + 1.7;
  o.d = vec2f(hw * c.y, 0.);
  o.fade = smoothstep(r.near - 5., r.near + 1., dist + 1.) * (1. - smoothstep(r.far * .8, r.far, dist));
  o.clip = q + vec4f(n * c.y * hw * 2. * frame.renderSize.zw * q.w, 0., 0.);
  if (o.fade <= 0. || o.r * o.fade < .012) {
    o.clip = vec4f(0., 0., -1., 1.);
    return o;
  }
  let V = safeNorm(frame.camPos.xyz - p);
  let N = safeNorm(V - ax * dot(V, ax));
  o.w = p;
  o.axis = ax;
  o.amb = vec4f(probeIrradiance(p, N), sunHeightVisibility(p + N * .4));
  o.look = r.look;
  let a = frame.viewProjNJ * vec4f(p, 1.);
  let b = frame.prevViewProj * vec4f(p, 1.);
  o.vel = vec4f(a.xy / a.w, b.xy / b.w);
  return o;
}
@fragment fn fsRib(i: VO) -> FO {
  let K = 1.7;
  let cov = .5 * (tanh(K * (i.d.x + i.r)) - tanh(K * (i.d.x - i.r))) * i.fade;
  if (cov < .012) { discard; }
  let f = (i.look & 255u) * 4u;
  let c0 = propTab[f];
  let metal = propTab[f + 1u].w;
  let V = normalize(frame.camPos.xyz - i.w);
  let side = safeNorm(cross(i.axis, V));
  let s = clamp(i.d.x / max(i.r, .6), -.95, .95);
  let N = normalize(side * s + safeNorm(V - i.axis * dot(V, i.axis)) * sqrt(1. - s * s));
  let L = frame.sunDir.xyz;
  let sun = frame.sunColor.rgb * i.amb.w;
  let NoL = sat(dot(N, L));
  var alb = c0.rgb;
  // a round wire mirrors the sun wherever its axis splits the angle between sun and eye: long thin glints
  let H = normalize(L + V);
  let toH = dot(i.axis, H);
  let g = select(60., 420., (i.look & 0x10000u) != 0u);
  let spec = exp(-toH * toH * g) * sat(dot(N, L) * .7 + .4) * select(.012, .16, (i.look & 0x10000u) != 0u);
  var c = alb * (1. - metal * .6) * (i.amb.rgb + sun * NoL * INV_PI) + sun * spec * .25;
  if (frame.night.x > .02) {
    var sf = defaultSurface();
    sf.albedo = alb;
    sf.rough = .6;
    sf.normal = N;
    let uv = i.clip.xy * frame.renderSize.zw;
    c += clusteredLights(i.w, uv, linearDepth(i.clip.z), N, V, sf, vec3f(.04));
  }
  let uv = i.clip.xy * frame.renderSize.zw;
  c = applyFog(c, i.w, uv, linearDepth(i.clip.z));
  return FO(vec4f(c * cov, cov), ndcToUv(i.vel.xy) - ndcToUv(i.vel.zw));
}
// Lamps and signal lenses too small to model: a point spread that carries their candela, whatever the distance.
// by GLINT in format.ts, 8..11 = SOURCE_RGB
const TINT = array<vec3f, 13>(vec3f(1., .93, .82), vec3f(1., .72, .4), vec3f(1., .035, .02), vec3f(1., .48, .02),
  vec3f(.03, 1., .5), vec3f(.9, .95, 1.), vec3f(1., .42, .03), vec3f(1., .035, .02), vec3f(1., .445, .07),
  vec3f(.92, 1., .7), vec3f(1., .7, .42), vec3f(1., .88, .74), vec3f(.9, .95, 1.));
@vertex fn vsSpark(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let c = array<vec2f, 6>(vec2f(-1., -1.), vec2f(1., -1.), vec2f(1., 1.), vec2f(-1., -1.), vec2f(1., 1.),
    vec2f(-1., 1.))[vi];
  let g = sparks[ii];
  var o: VO;
  o.clip = vec4f(0., 0., -1., 1.);
  let code = g.code & 15u;
  let e = frame.camPos.xyz - g.p;
  let dist = length(e);
  let V = e / dist;
  var on = frame.night.x;
  let face = select(1., sat(dot(V, g.d)), dot(g.d, g.d) > .1);
  if (code >= 2u && code <= 4u) {
    on = f32((propData[g.live] >> ((g.code >> 4u) * 3u + code - 2u)) & 1u) * pow(face, 6.);
  } else if (code == 5u) {
    on = litOne(USE_SIGN, f32(hashU(g.live ^ 0x51u) & 0xffffu) / 65536.) * smoothstep(0., .3, frame.night.x) * face;
  } else if (code == 6u) {
    on = f32(fract(frame.time.x * .95 + f32(ii & 15u) * .061) < .18);
  } else if (code == 12u) {
    on *= face;
  } else {
    on *= .35 + .65 * sat(face * 2.5);
  }
  let fade = smoothstep(g.near - 8., g.near + 4., dist) * (1. - smoothstep(g.far * .8, g.far, dist));
  if (on * fade < .002) { return o; }
  let p = g.p + V * min(.5, dist * .02);
  let q = frame.viewProj * vec4f(p, 1.);
  if (q.w < .1) { return o; }
  let s = max(.62, g.r * pxScale() / q.w * .6);
  let hw = 3. * s;
  o.clip = q + vec4f(c * hw * 2. * frame.renderSize.zw * q.w, 0., 0.);
  o.d = c * 3.;
  o.r = s;
  o.fade = fade;
  o.w = p;
  o.look = code;
  o.amb = vec4f(TINT[code], g.cd * .01 * on * fade * pxScale() * pxScale() / (dist * dist * TAU * s * s));
  let a = frame.viewProjNJ * vec4f(p, 1.);
  let b = frame.prevViewProj * vec4f(p, 1.);
  o.vel = vec4f(a.xy / a.w, b.xy / b.w);
  return o;
}
@fragment fn fsSpark(i: VO) -> FO {
  let r2 = dot(i.d, i.d);
  let k = exp(-.5 * r2);
  if (r2 > 7.) { discard; }
  let uv = i.clip.xy * frame.renderSize.zw;
  let z = linearDepth(i.clip.z);
  let T = applyFog(vec3f(1.), i.w, uv, z) - applyFog(vec3f(0.), i.w, uv, z);
  return FO(vec4f(i.amb.rgb * i.amb.w * k * T, 0.), ndcToUv(i.vel.xy) - ndcToUv(i.vel.zw));
}
