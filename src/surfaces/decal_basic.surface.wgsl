#include <common/material>
// Flat decal on static geometry: material-table colour, soft analytic edge. extra = rgba8 tint, alpha = strength.
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos + n * .004, v.pos + n * .004, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(0.),
    vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let t = sampleMaterial(materials[i.ids.x], i.uv);
  let c = unpackColor(i.ids.y);
  s.albedo = t.albedo * srgbToLinear(c.rgb);
  s.rough = t.rough;
  s.alpha = c.a;
  return s;
}
