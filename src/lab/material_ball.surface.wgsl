#include <common/weather>
// Material lab: box-projected material table lookup plus the shared weather, nothing else. extra = 1 for metal-free
// helpers
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos, v.pos, n, vec4f(0.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let m = materials[i.ids.x];
  let n = normalize(i.nrm);
  let dx = dpdx(i.wpos);
  let dy = dpdy(i.wpos);
  let uv = planarUV(i.wpos, n);
  let e = 1e-3;
  let t = sampleMaterialGrad(m, uv, (planarUV(i.wpos + dx * e, n) - uv) / e, (planarUV(i.wpos + dy * e, n) - uv) / e);
  s.albedo = t.albedo;
  s.rough = t.rough;
  s.ao = t.ao;
  s.metal = m.scale.z;
  s.normal = applyNormal(n, planarTangent(n), t.nrm);
  weatherize(&s, i.wpos, m.scale.w, 0.);
  return s;
}
