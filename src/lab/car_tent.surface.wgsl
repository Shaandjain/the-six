// Studio around the car: soft white panels that light and mirror in the paint, a grey floor. uv: metres on the panel,
// mat 0 floor, 1 ceiling, 2 walls.
#include <common/math>
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) ext: u32
}
fn surfaceVertex(v: VIn) -> VS {
  return VS(v.pos, v.pos, octDecode(v.nrm), vec4f(1., 0., 0., 1.), v.uv, vec4f(0.), vec4u(v.mat, 0u, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  s.normal = normalize(i.nrm);
  s.albedo = vec3f(.32);
  s.rough = .55;
  let p = i.wpos;
  if (i.ids.x == 1u) {
    let q = abs(p.xz) - vec2f(1.5, 4.6);
    let e = 1. - smoothstep(0., .25, max(q.x, q.y));
    let strip = 1. - smoothstep(0., .1, max(abs(abs(p.x) - 4.) - .35, abs(p.z) - 5.));
    s.emissive = vec3f(1.) * (1.2 + 60. * e + 45. * strip);
    s.albedo = vec3f(.5);
  }
  if (i.ids.x == 2u) {
    let h = p.y / 6.;
    s.emissive = vec3f(1., .995, .985) * mix(.8, 7., smoothstep(.12, .75, h));
    s.albedo = vec3f(.5);
  }
  if (i.ids.x == 0u) {
    s.rough = .42;
    s.albedo = vec3f(.20);
  }
  return s;
}
