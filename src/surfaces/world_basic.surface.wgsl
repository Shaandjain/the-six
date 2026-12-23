#include <common/material>
// Basic material-table surface for static world geometry (vertex format 'world'). mat word = material index, extra
// word = rgba8 tint (0 = none).
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos, v.pos, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let m = materials[i.ids.x];
  let t = sampleMaterial(m, i.uv);
  let n = normalize(i.nrm);
  s.albedo = t.albedo;
  if (i.ids.y != 0u) { s.albedo *= srgbToLinear(unpackColor(i.ids.y).rgb) * 2.; }
  s.rough = t.rough;
  s.ao = t.ao;
  s.metal = m.scale.z;
  s.normal = applyNormal(n, i.tan.xyz, t.nrm);
  return s;
}
