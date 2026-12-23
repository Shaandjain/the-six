#include <common/material>
// Clear glass for instanced meshes, drawn in the forward pass. vertex colour = tint, alpha channel of the instance
// tint = opacity.
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let t = unpackColor(n.tint);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(srgbToLinear(v.col.rgb) * srgbToLinear(t.rgb), t.a),
    vec4u(v.mat, n.seed, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  s.albedo = i.data.rgb * .1;
  s.rough = .03;
  s.normal = normalize(i.nrm);
  s.alpha = i.data.a;
  return s;
}
