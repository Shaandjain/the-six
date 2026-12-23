#include <common/material>
#use sampClamp
// Lab sign boards: one texture (group 3), emissive share in the high half of the material word (percent of 100 units).
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
@group(3) @binding(0) var tSign: texture_2d<f32>;
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos, v.pos, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let c = textureSampleGrad(tSign, sampClamp, i.uv, dpdx(i.uv) * frame.renderSize.x * frame.outputSize.z,
    dpdy(i.uv) * frame.renderSize.x * frame.outputSize.z).rgb;
  s.albedo = c * .8;
  s.rough = .4;
  s.normal = normalize(i.nrm);
  let e = f32(i.ids.y) / 100.;
  if (e > 0.) {
    s.emissive = c * e;
    s.albedo = c * .1;
  }
  return s;
}
