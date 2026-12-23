#include <common/hash>
#include <common/view>
#include <sky/apply_fog>
#include </src/landmarks/state.wgsl>
struct Spark { p: vec3f, size: f32, dir: vec3f, gain: f32, ch: u32, blink: f32, a: f32, b: f32 }
@group(1) @binding(0) var<storage, read> sparks: array<Spark>;
@group(1) @binding(1) var<uniform> lmState: LmState;
struct VO {
  @builtin(position) clip: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) col: vec3f,
  @location(2) p: vec3f
}
@vertex fn vsFull(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let s = sparks[ii];
  var o: VO;
  o.clip = vec4f(0., 0., -1., 1.);
  var c = lmState.ch[s.ch].rgb * s.gain;
  let to = frame.camPos.xyz - s.p;
  let d = length(to);
  let v = to / d;
  if (dot(s.dir, s.dir) > .5) { c *= smoothstep(-.05, .3, dot(s.dir, v)); }
  if (s.blink > 0.) {
    let f = fract(frame.time.x * s.blink + hash1(ii));
    c *= smoothstep(0., .08, f) * smoothstep(.55, .42, f);
  }
  if (maxc(c) <= 0.) { return o; }
  // at least about two pixels wide, so the sub-pixel jitter cannot lose it
  let r = s.size * .5;
  let px = 2. * dot(-to, frame.camFwd.xyz) * frame.camFwd.w * frame.renderSize.w;
  let R = max(r * 1.5, px * 1.9);
  let q = vec2f(f32((0x1au >> vi) & 1u), f32((0x2cu >> vi) & 1u)) * 2. - 1.;
  let right = normalize(vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x));
  let up = normalize(vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y));
  // the profile (1 - r2)2 holds a third of the disc
  let p = s.p + v * min(R + .06, d * .5) + (right * q.x + up * q.y) * R;
  o.clip = frame.viewProj * vec4f(p, 1.);
  o.q = q;
  o.col = c * 3. * r * r / (R * R);
  o.p = p;
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let w = sq(sat(1. - dot(i.q, i.q)));
  if (w <= 0.) { discard; }
  let uv = i.clip.xy * frame.renderSize.zw;
  let vz = linearDepth(i.clip.z);
  let t = applyFog(vec3f(1.), i.p, uv, vz) - applyFog(vec3f(0.), i.p, uv, vz);
  return vec4f(min(i.col * w * t, vec3f(4000.)), 0.);
}
