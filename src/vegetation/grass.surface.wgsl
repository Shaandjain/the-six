// Blades of grass, vertices made up on the spot. Blade i of a 0.5 m cell always stands in the same place; far patches
// simply draw the first few of every cell, so nothing jumps when the detail changes.
#include </src/vegetation/plant.wgsl>
#include <common/heightfield>
#use sampClamp, hfAlbedo, hfHeight
@group(3) @binding(0) var<uniform> gInfo: VegGround;
@group(3) @binding(1) var gMap: texture_2d_array<f32>;
@group(3) @binding(2) var gCrown: texture_2d<f32>;
@group(3) @binding(3) var<storage, read> patches: array<vec2i>;
#include </src/vegetation/ground.wgsl>
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }
const CELL = .5;
const BLADES = 512.;
// as grassSeason in src/materials/ground_parts.wgsl
fn growing() -> f32 {
  let d = frame.time.w;
  return smoothstep(95., 135., d) * (1. - smoothstep(285., 330., d));
}
/** What the lawn below looks like from far away, so that blades melt into it. Next to a sidewalk the coarse map mixes
 *  concrete in, and after a jump of the calendar it still shows the old season: whatever has not the hue of this grass
 *  is left out */
fn lawn(p: vec2f, y: f32) -> vec3f {
  let snow = sat(frame.weather.z * 1.2);
  let own = mix(mix(vec3f(.125, .098, .058), vec3f(.080, .096, .037), growing()), vec3f(.78, .80, .83), snow);
  let l = hfLevelFor(p);
  if (l < 0 || l > 2) { return own; }
  let u = hfUV(l, p);
  if (abs(textureLoad(hfHeight, vec2i(u * frame.hfInfo.x), l, 0).r - y) > 1.2) { return own; }
  let c = textureSampleLevel(hfAlbedo, sampClamp, u, l, 0.).rgb;
  let hue = abs(c.r / max(c.g, .001) - own.r / own.g);
  return mix(own, c, smoothstep(.3, .12, hue) *
    (1. - smoothstep(.55, .68, c.b / max(max(c.r, c.g), .001)) * (1. - snow)));
}
fn surfaceVertex(v: VIn) -> VS {
  let P = patches[v.ii];
  let k = u32(P.x & 3);
  let n = 1 << k;
  let b = v.vi >> 3u;
  let j = v.vi & 7u;
  let sub = vec2i(i32(b) & (n - 1), (i32(b) >> k) & (n - 1));
  let i = b >> (2u * k);
  let c = vec2i(P.x >> 2u, P.y) * n + sub;
  // even spread inside a cell; every cell turns it another way and every blade steps aside a little, else a lawn shows
  // rows like a knitted cloth
  let h = hashI2(c, 3u);
  let r = unpack4x8unorm(hash2U(h, i));
  var u = fract(vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536. + f32(i) * vec2f(.75487766, .56984029));
  if ((h & 1u) != 0u) { u = u.yx; }
  if ((h & 2u) != 0u) { u.x = 1. - u.x; }
  let p = (vec2f(c) + u + (unpack4x8unorm(hash2U(h, i + 4096u)).xy - .5) * .9 * inverseSqrt(f32(i) + 1.)) * CELL;
  let g = groundAt(p);
  let root = vec3f(p.x, g.x - .004, p.y);
  let G = gInfo.info.x;
  let toCam = frame.camPos.xyz - root;
  let d = length(toCam);
  let f = min(1., 9. * G * G / (d * d));
  let keep = sat((f - (f32(i) + .5) / BLADES) / (f * .3));
  var o: VS;
  o.wpos = root;
  o.prevWpos = root;
  if (keep <= 0. || g.y < .35 + r.x * .3 || g.x < -9e3) { return o; }
  // mown lawn, longer in tufts and along edges; under closed canopies away from streets it grows wild. In winter it is
  // short, matted down and straw-coloured
  let q0 = (p - gInfo.level[0].xy) * gInfo.level[0].z;
  let wild = smoothstep(.55, .95, textureSampleLevel(gCrown, sampClamp, q0, 0.).r) * step(2.4, g.z);
  let tuft = vnoise(p * 2.3, 11u);
  let snow = frame.weather.z;
  let rest = 1. - growing();
  let H = mix(mix(.035, .075, r.y) * mix(.65, 1.45, tuft) * mix(1.35, 1., g.y), mix(.12, .42, r.y * tuft * 1.6), wild)
    * mix(.45, 1., keep) * mix(1., .62, rest) * smoothstep(46., 34., d) * (1. - smoothstep(.12, .6, snow));
  if (H < .004) { return o; }
  let t = select(select(select(.35, .5, k > 0u), .7, j > 3u), 1., j == 6u) * f32(j > 1u);
  let a = r.z * TAU;
  let gust = gustField(p, frame.time.x);
  let bend = mix(.25, .95, r.w * r.w) * mix(1., 1.5, rest);
  let W = frame.wind.xy;
  let lean = vec2f(cos(a), sin(a)) * bend + W * windAmp() * (.012 + .02 * gust) *
    (1. + .5 * sin(frame.time.x * (5. + 3. * r.x) + a)) * (1. + H * 6.);
  let top = 1. - .3 * min(1., dot(lean, lean));
  let pos = root + vec3f(lean.x * t * t, t * mix(1., top, t), lean.y * t * t) * H;
  let tan = normalize(vec3f(lean.x * 2. * t, mix(1., top, t) - t * (1. - top) + .05, lean.y * 2. * t));
  // a blade shows its flat side more often than not, and never gets thinner than a pixel
  let view = toCam / d;
  let pixel = d * 2. * frame.camFwd.w * frame.renderSize.w;
  let side = normalize(cross(tan, view) + vec3f(-sin(a), 0., cos(a)) * .6 *
    sign(dot(cross(tan, view), vec3f(-sin(a), 0., cos(a))) + 1e-3));
  let w = max(mix(.0019, .0033, r.x) * mix(1., 1.6, wild) / sqrt(f), pixel * .5) * (1. - t * t * .9) * f32(j != 6u);
  // Single blades show within a few steps only. From further away a lawn is one even carpet, a little lighter and
  // darker in soft patches
  o.wpos = pos + side * w * (f32(j & 1u) * 2. - 1.);
  o.prevWpos = o.wpos;
  var N = normalize(cross(side, tan));
  if (dot(N, view) < 0.) { N = -N; }
  let far = smoothstep(2., 15., d);
  o.nrm = normalize(mix(N, vec3f(0., 1., 0.), mix(.76, 1., far)));
  let base = lawn(p, g.x);
  let dry = step(.95, r.w);
  let tint = mix(mix(vec3f(.62, .74, .54), vec3f(.92, .97, .78), r.y * .55 + tuft * .45), vec3f(1.2, 1., .75),
    dry * .7) * mix(.5, 1.12, pow(t, .8));
  o.data = vec4f(base * mix(tint, vec3f(mix(.88, 1.05, r.x * .5 + tuft * .5)), far * .9), mix(mix(.5, 1., t), 1., far));
  o.uv = vec2f(far, t);
  return o;
}
fn surfaceAlpha(i: V2F) -> f32 { return 1.; }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let n = normalize(i.nrm);
  let far = i.uv.x;
  let wet = frame.weather.x;
  s.normal = n;
  s.model = M_FOLIAGE;
  s.aux = mix(.24, .06, far) * (1. - frame.weather.z);
  s.ao = i.data.w;
  s.rough = mix(mix(.82, .4, wet), .95, far);
  // the foliage model wraps light around; far blades are toned down to what the lawn itself reflects
  let NoL = max(.02, frame.sunDir.y);
  s.albedo = i.data.rgb * mix(1., NoL * 1.35 / (NoL + .35), far);
  return s;
}
