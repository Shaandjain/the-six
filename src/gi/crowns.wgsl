#include <common/math>
#use frame
// One additive blob per tree into the top-down crown maps: r optical depth x mid height, g optical depth x half
// thickness, b optical depth straight down.
// Weighted by depth, so that filtering between a tree and open air stays correct.
@group(1) @binding(0) var<uniform> lvl: vec4u;
struct V { @builtin(position) p: vec4f, @location(0) c: vec2f, @location(1) @interpolate(flat) t: vec3f }
@vertex fn vs(@builtin(vertex_index) v: u32, @location(0) pos: vec3f, @location(1) hr: vec2f) -> V {
  let l = frame.hfLevel[lvl.x];
  let c = vec2f(f32(v & 1u), f32(v >> 1u)) * 2. - 1.;
  let R = max(hr.y, .75 * l.z);
  let q = (pos.xz + c * R - l.xy) * l.w;
  // crowns start at a quarter of the height; a full one lets an eighth of the light through
  return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), c, vec3f(pos.y + .62 * hr.x, .38 * hr.x, 2. * sq(hr.y / R)));
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let r = dot(v.c, v.c);
  if (r > 1.) { discard; }
  let d = v.t.z * sqrt(1. - r);
  return vec4f(d * v.t.xy, d, 0.);
}
