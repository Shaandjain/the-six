#include <common/material>
// Lab props and cars. mat word: material | 0x10000 lamp (radiance = colour * uv.x) | 0x20000 car paint.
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
  let paint = select(vec3f(1.), srgbToLinear(unpackColor(n.tint).rgb), (v.mat & 0x20000u) != 0u);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(srgbToLinear(v.col.rgb) * paint, 1.),
    vec4u(v.mat, n.seed, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  s.albedo = i.data.rgb;
  s.rough = .5;
  s.normal = normalize(i.nrm);
  if ((i.ids.x & 0x10000u) != 0u) {
    s.emissive = i.data.rgb * i.uv.x * f32(i.ids.y & 255u) / 100.;
    s.albedo = vec3f(.03);
  } else if ((i.ids.x & 0x20000u) != 0u) {
    s.model = M_CARPAINT;
    s.aux = .4;
    s.rough = .35;
  }
  return s;
}
