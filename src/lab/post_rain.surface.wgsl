#include <common/material>
// Lab rain: transparent streaks without motion vectors, the hardest case for temporal anti-aliasing. pos = random
// place in a 14 x 9 x 14 m box that wraps around the camera, uv = corner.
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let c = frame.camPos.xyz;
  let box = vec3f(14., 9., 14.);
  var p = v.pos * box;
  p.y -= frame.time.x * 9.;
  p = c + (fract((p - c) / box) - .5) * box;
  let d = p - c;
  let side = normalize(cross(d, vec3f(0., 1., 0.)));
  let w = max(.0012, length(d) * .0005);
  p += side * (v.uv.x * w) + vec3f(0., v.uv.y * .16, 0.);
  return VS(p, p, vec3f(0., 1., 0.), vec4f(1., 0., 0., 1.), v.uv, vec4f(0.), vec4u(0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  s.albedo = vec3f(.75);
  s.rough = .5;
  s.normal = vec3f(0., 1., 0.);
  s.alpha = .38;
  return s;
}
