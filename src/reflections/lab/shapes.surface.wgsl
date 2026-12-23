#include <common/gbuffer>
#include <common/hash>
// Lab shapes with every parameter in the vertex: mat = rgba8 colour (a: emission in units of 1/8), extra = roughness,
// metal, model, aux (rgba8)
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  return VS(v.pos, v.pos, octDecode(v.nrm), vec4f(0.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let c = unpackColor(i.ids.x);
  let e = unpackColor(i.ids.y);
  s.albedo = srgbToLinear(c.rgb);
  s.rough = e.x;
  s.metal = e.y;
  s.model = u32(e.z * 255. + .5);
  s.aux = e.w;
  s.normal = normalize(i.nrm);
  s.emissive = s.albedo * c.a * 255. / 8.;
  if (c.a > 0.) { s.albedo *= .1; }
  return s;
}
