#include <common/view>
#include <common/hash>
// Mission markers: light thrown on the road from above (PART 0) and slim ribbons of light standing beside it (PART 1).
// kind 0 checkpoint, 1 goal, 2 pickup, 3 gate. light = display brightness at the present exposure, so they read the
// same at noon and at midnight.
struct Marker {
  pos: vec3f,
  radius: f32,
  color: vec3f,
  light: f32,
  yaw: f32,
  kind: f32,
  show: f32,
  age: f32,
  near: f32,
  dist: f32,
  top: f32,
  spare: f32
}
@group(1) @binding(0) var<storage, read> markers: array<Marker>;
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tAlbedo: texture_2d<f32>;
@group(1) @binding(3) var tNormal: texture_2d<f32>;
struct V {
  @builtin(position) clip: vec4f,
  @location(0) q: vec3f,
  @location(1) @interpolate(flat) id: u32,
  @location(2) @interpolate(flat) px: f32
}
#if PART == 0
// a flat box around the ring, drawn as a strip of 14 corners
@vertex fn vsRing(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let m = markers[ii];
  let b = 1u << vi;
  let c = vec3f(f32((0x287au & b) != 0u), f32((0x02afu & b) != 0u), f32((0x31e3u & b) != 0u));
  let R = min(m.radius, 9.) + 1.2;
  let p = m.pos + vec3f((c.x * 2. - 1.) * R, mix(-1.6, 1.8, c.y), (c.z * 2. - 1.) * R);
  return V(frame.viewProj * vec4f(p, 1.), p, ii, 0.);
}
fn seg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let d = b - a;
  return distance(p, a + d * clamp(dot(p - a, d) / dot(d, d), 0., 1.));
}
@fragment fn fsRing(i: V) -> @location(0) vec4f {
  let m = markers[i.id];
  let px = vec2i(i.clip.xy);
  let p = worldFromDepth(i.clip.xy * frame.renderSize.zw, textureLoad(tDepth, px, 0));
  let d = p - m.pos;
  if (abs(d.y) > 1.7) { discard; }
  let up = octDecode(textureLoad(tNormal, px, 0).xy).y;
  if (up < .3) { discard; }
  // q: x right, y ahead
  let s = sin(m.yaw);
  let c = cos(m.yaw);
  let q = vec2f(d.x * c - d.z * s, -(d.x * s + d.z * c));
  let r = length(q);
  let R = min(m.radius, 9.);
  let t = frame.time.x;
  let eye = distance(p, frame.camPos.xyz);
  let low = max((frame.camPos.y - p.y) / eye, .02);
  let w = 2. * eye * frame.camFwd.w * frame.renderSize.w;
  let soft = w * .8 + .012;
  let softr = mix(soft, w / low * .7, sq(abs(q.y) / max(r, 1e-3)));
  // a crisp line with a soft inner fall-off
  let line = max(.085, softr * .7);
  var a = smoothstep(line + softr, line - softr * .4, abs(r - R)) * .085 / line;
  a += .32 * smoothstep(R, R - .55, r) * smoothstep(R - 1.6, R - .1, r);
  // two chevrons that meet: arrived
  if (m.kind == 1.) {
    let turn = atan2(q.y, q.x) / TAU + t * .02;
    a += smoothstep(line + softr, line - softr * .4, abs(r - R + .42)) * .8 * step(.5, fract(turn * 24.)) * .085 / line;
    let f = min(R * .28, 1.4);
    let v = vec2f(abs(q.x), abs(q.y));
    a += .75 * smoothstep(.14 + soft, .14 - soft, seg(v, vec2f(0., f), vec2f(f, 0.)));
  }
  else if (m.kind == 2.) {
    let k = fract(t * .35);
    a += .5 * smoothstep(.09 + soft, 0., abs(r - R * k)) * k * (1. - k) * 2.;
    a += .7 * smoothstep(soft, -soft, r - .28) + .6 * smoothstep(soft, -soft, abs(r - .62) - .09);
  }
  else {
    let f = min(R * .3, 1.6);
    let v = vec2f(abs(q.x), q.y);
    let e = min(seg(v, vec2f(0., f * .75), vec2f(f, -f * .25)), seg(v, vec2f(0., -f * .05), vec2f(f, -f * 1.05)));
    a += .7 * smoothstep(.13 + soft, .13 - soft, e);
  }
  // light on asphalt and paint, evened out so that white lines do not burn
  if (a <= .002) { discard; }
  let ground = mix(luma(textureLoad(tAlbedo, px, 0).rgb), .22, .72);
  return vec4f(m.color * (a * m.light * 1.5 * ground * m.show * smoothstep(.3, .75, up) *
    smoothstep(1.7, 1., abs(d.y)) * smoothstep(160., 90., eye)), 0.);
}
#else
@vertex fn vsRibbon(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let m = markers[ii >> 1u];
  let side = f32(ii & 1u) * 2. - 1.;
  let q = vec2f(f32(vi & 1u) * 2. - 1., f32(vi >> 1u));
  let pair = m.kind == 0. || m.kind == 3.;
  var o: V;
  if (!pair && side < 0.) {
    o.clip = vec4f(2., 2., 0., 1.);
    return o;
  }
  let across = vec3f(cos(m.yaw), 0., -sin(m.yaw));
  let foot = m.pos + across * select(0., side * m.radius, pair);
  let e = frame.camPos.xyz - foot;
  let D = length(e.xz);
  let x = normalize(vec3f(e.z, 0., -e.x));
  let px = 2. * D * frame.camFwd.w * frame.renderSize.w;
  let half = max(.175, px * 1.6);
  let glow = half * 3.2 + .25;
  let H = m.top;
  o.q = vec3f(q.x * glow / half, q.y * H, D);
  o.id = ii >> 1u;
  o.px = px / half;
  o.clip = frame.viewProj * vec4f(foot + x * (q.x * glow) + vec3f(0., q.y * H, 0.), 1.);
  return o;
}
@fragment fn fsRibbon(i: V) -> @location(0) vec4f {
  let m = markers[i.id];
  let x = abs(i.q.x);
  let y = i.q.y;
  let core = smoothstep(1. + i.px * .8, 1. - i.px * .8, x) * (.82 + .18 * smoothstep(.6, 1., x));
  let halo = exp(-x * x * .55) * .1;
  let rise = smoothstep(m.top, m.top * .25, y) * smoothstep(0., .15, y);
  let run = .84 + .16 * smoothstep(.75, 1., fract(y * .16 - frame.time.x * .55 + m.age)) ;
  let a = (core * .82 + halo) * rise * m.show * m.near;
  if (a < .003) { discard; }
  return vec4f(m.color * (m.light * run * a), a * .75);
}
#endif
