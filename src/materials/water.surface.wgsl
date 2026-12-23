#include <common/weather>
// Lake, harbour, river and pools. Four octaves of real travelling waves; whatever is too small for a pixel becomes
// roughness, which is
// what draws the glitter path of the sun and the long streaks of city lights. mat: 0 lake, 1 harbour and slips, 2
// river, 3 pool
@group(3) @binding(0) var waves: texture_2d_array<f32>;  // tools/tex/masks.py: slopes in two phases
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  return VS(v.pos, v.pos, octDecode(v.nrm), vec4f(1., 0., 0., 0.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let kind = min(i.ids.x, 3u);
  let p = i.wpos.xz;
  let dx = dpdx(p);
  let dy = dpdy(p);
  let f = max(length(dx), length(dy));
  let fm = sqrt(max(abs(dx.x * dy.y - dx.y * dy.x), 1e-9));
  let t = frame.time.x;
  let W = frame.wind;
  let calm = array<f32, 4>(1., .62, .34, .22)[kind];
  let w0 = normalize(W.xy + vec2f(1e-4, 0.));
  let speed = W.z * (1. + .35 * sin(W.w)) * calm;
  // gusts: dark patches that wander downwind
  let G = textureSampleGrad(weatherMask, sampRepeat, (p - w0 * t * 2.2) / 310., dx / 310., dy / 310.).a * .6 +
    textureSampleGrad(weatherMask, sampRepeat, (rotK2(p) - w0 * t * 1.1) / 83., dx / 83., dy / 83.).a * .4;
  let gust = mix(.35, 1.6, smoothstep(.25, .75, G));
  let total = (.0025 + .0048 * speed) * gust;  // mean squared slope, Cox and Munk
  var slope = vec2f(0.);
  var lost = 0.0004;
  let share = array<f32, 5>(.10, .16, .22, .26, .26);
  let len = array<f32, 5>(5.3, 2.1, .83, .31, .12);
  let turn = array<f32, 5>(.21, -.33, .47, -.12, .62);
  for (var k = 0; k < 5; k++) {
    let L = len[k] * mix(.6, 1.25, sat(speed * .12));
    let v = total * share[k];
    let seen = 1. - smoothstep(.16, .5, fm / L);
    lost += v * (1. - seen * seen);
    if (seen <= 0.) { continue; }
    // rows: along e, across e
    let c = cos(turn[k]);
    let q = sin(turn[k]);
    let e = vec2f(w0.x * c - w0.y * q, w0.x * q + w0.y * c);
    let R = mat2x2f(e.x, -e.y, e.y, e.x);
    let T = L * 22.;
    let m = textureSampleGrad(waves, sampRepeat, R * p / T + f32(k) * .37, 0, R * dx / T, R * dy / T) * 6. - 3.;
    let a = sqrt(9.81 * TAU / L) * t;
    let d = m.xy * cos(a) + m.zw * sin(a);
    slope += (e * d.x + vec2f(-e.y, e.x) * d.y) * sqrt(v) * seen;
  }
  slope += ripples(p, f) * .7;
  let up = normalize(i.nrm);
  s.normal = normalize(up + vec3f(-slope.x, 0., -slope.y));
  s.rough = clamp(sqrt(sqrt(lost + .004 * frame.weather.y)), .03, .6);
  s.model = M_WETROAD;
  s.aux = 1.;
  s.ao = 1.;
  // light scattered back out of the water: clear lake, green harbour, brown Don, tiled pool
  let body = array<vec3f, 4>(vec3f(.007, .022, .028), vec3f(.012, .029, .026), vec3f(.040, .036, .021),
    vec3f(.070, .125, .130));
  s.albedo = body[kind] * mix(.85, 1.2, G) * (1. + dot(slope, w0) * 1.2);
  // city pools are rinks in winter
  if (kind == 3u) {
    let d = frame.time.w;
    let ice = 1. - smoothstep(75., 85., d) * (1. - smoothstep(325., 335., d));
    if (ice > 0.) {
      let S = textureSampleGrad(weatherMask, sampRepeat, rotK2(p) / vec2f(9., .8), dx / 2., dy / 2.);
      s.normal = normalize(mix(s.normal, up, ice));
      s.albedo = mix(s.albedo, vec3f(.46, .52, .56) * mix(.85, 1.15, S.b), ice);
      s.rough = mix(s.rough, .12 + .3 * S.b, ice);
      s.aux = 1. - .7 * ice;
    }
  }
  return s;
}
fn rotK2(v: vec2f) -> vec2f { return vec2f(.8 * v.x - .6 * v.y, .6 * v.x + .8 * v.y); }
fn surfaceHf(i: V2F) -> HfOut { return HfOut(i.wpos.y, 0u, vec4f(.02, .03, .03, .2)); }
