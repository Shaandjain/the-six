#include <common/material>
// Basic material-table surface for instanced meshes (vertex format 'mesh'). mat word = material index | flags<<16 (bit
// 16: emissive, colour * extra).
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
  let c = srgbToLinear(v.col.rgb) * srgbToLinear(unpackColor(n.tint).rgb);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(c, v.col.a), vec4u(v.mat, n.seed, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let m = materials[i.ids.x & 0xffffu];
  let t = sampleMaterial(m, i.uv);
  let n = normalize(i.nrm);
  s.albedo = i.data.rgb * t.albedo * 1.9;
  s.rough = t.rough;
  s.ao = t.ao * i.data.a;
  s.metal = m.scale.z;
  s.normal = applyNormal(n, i.tan.xyz, t.nrm);
  if ((i.ids.x & 0x10000u) != 0u) {
    s.emissive = i.data.rgb * 40.;
    s.albedo = vec3f(.02);
  }
  return s;
}
