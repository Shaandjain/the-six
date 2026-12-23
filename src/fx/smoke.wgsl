#include </src/fx/fx.wgsl>
#include <common/fullscreen>
#if HALF_DEPTH
// Depth for the half-resolution pass: near and far samples in a chequerboard, so the upsampling finds both sides of
// every edge
@group(1) @binding(2) var tDepth: texture_depth_2d;
@fragment fn fs(i: FS) -> @builtin(frag_depth) f32 {
  let h = vec2i(i.pos.xy);
  let p = h * 2;
  let m = vec2i(textureDimensions(tDepth)) - 1;
  let a = textureLoad(tDepth, min(p, m), 0);
  let b = textureLoad(tDepth, min(p + vec2i(1, 0), m), 0);
  let c = textureLoad(tDepth, min(p + vec2i(0, 1), m), 0);
  let d = textureLoad(tDepth, min(p + vec2i(1, 1), m), 0);
  return select(max(max(a, b), max(c, d)), min(min(a, b), min(c, d)), ((h.x + h.y) & 1) == 0);
}
#else
@group(1) @binding(2) var tDepth: texture_depth_2d;  // half resolution
@group(1) @binding(3) var<storage, read> lit: array<Lit>;
@group(1) @binding(4) var<storage, read> order: array<u32>;
struct V { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) id: u32 }
@vertex fn vsSmoke(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let id = order[ii];
  let P = lit[id];
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  let d = P.pos - frame.camPos.xyz;
  let D = length(d);
  var o: V;
  o.id = id;
  // the eye is inside: every pixel
  if (D < P.r * 1.3) {
    o.clip = vec4f(q, .99, 1.);
    let h = frame.invViewProj * vec4f(q, .5, 1.);
    o.w = h.xyz / h.w;
    return o;
  }
  let n = d / D;
  let x = normalize(cross(n, vec3f(0., 1., .001)));
  let y = cross(x, n);
  let r = P.r * D / sqrt(D * D - P.r * P.r);
  o.w = P.pos + (x * q.x + y * q.y) * r;
  // tested against depth at its near side
  o.clip = frame.viewProj * vec4f(o.w, 1.);
  o.clip.z = frame.camPos.w / max(o.clip.w - P.r, frame.camPos.w * 1.02) * o.clip.w;
  return o;
}
// share of a chord's matter before x, for density (1 - r2)^2
fn along(x: f32) -> f32 {
  let y = clamp(x, -1., 1.);
  let z = y * y;
  return .5 + y * (.9375 - z * (.625 - z * .1875));
}
fn lobe(c: f32, g: f32) -> f32 {
  let a = 1. + g * g - 2. * g * c;
  return (1. - g * g) / (4. * PI * a * sqrt(a));
}
@fragment fn fsSmoke(i: V) -> @location(0) vec4f {
  let P = lit[i.id];
  let o = frame.camPos.xyz - P.pos;
  let rd = normalize(i.w - frame.camPos.xyz);
  let b = -dot(o, rd);
  let k = 1. - (dot(o, o) - b * b) / (P.r * P.r);
  if (k <= .002) { discard; }
  let half = P.r * sqrt(k);
  let zs = linearDepth(textureLoad(tDepth, vec2i(i.clip.xy), 0)) / max(dot(rd, frame.camFwd.xyz), .05);
  let t0 = max(b - half, .15);
  let t1 = min(b + half, zs);
  if (t1 <= t0) { discard; }
  let part = along((t1 - b) / half) - along((t0 - b) / half);
  // the lump of cloud nearest to the eye decides shape and shading. Local coordinates: the pattern grows with the
  // puff, and slowly turns over
  let front = (o + rd * (b - half * .55)) / P.r;
  let turn = P.age * .035;
  let s = textureSampleLevel(fxNoise, sampRepeat,
    front * .36 + vec3f(P.seed * 7.13, P.seed * 3.7 - turn, P.seed * 11.9 + turn * .6), P.lod);
  let g = s.yzw * 2. - 1.;
  let body = k + (s.r - .52) * 2.2 * P.erode * (1.15 - k * .55) - P.erode * .12;
  let cover = smoothstep(.02, .62, body);
  if (cover <= .003) { discard; }
  let a = (1. - exp(-P.tau * part * cover * (.55 + .9 * k))) * P.near;
  if (a < .002) { discard; }
  let N = normalize(front + vec3f(0., .12, 0.) - g * (.75 * P.erode));
  let S = frame.sunDir.xyz;
  let solid = sat(a * 1.15) * .9;
  // thin smoke scatters light on, mostly forward; thick smoke is lit like a surface that light sinks into
  let sun = P.sun * mix(lobe(dot(rd, S), .55) + .03, .25 * sat((dot(N, S) + .5) / 1.5), solid);
  let amb = mix(P.down, P.up, sat(.5 + .55 * N.y)) * mix(1., .72 + .5 * s.r, solid * .7);
  let dl = length(P.ldir);
  let ld = P.ldir / max(dl, 1e-4);
  let lamp = P.lamp * mix(.08, mix(lobe(dot(rd, ld), .45) + .03, .25 * sat((dot(N, ld) + .5) / 1.5), solid), dl);
  return vec4f((P.col * (amb + sun + lamp) + P.haze) * a, a);
}
#endif
