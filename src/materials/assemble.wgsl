#include <common/fullscreen>
// Builds the two material arrays on the GPU from the decoded JPEG planes, one layer and one mip level per draw.
// Slopes, their second moment and alpha^2 travel through the mip chain separately: whatever bump detail a coarser
// level can no longer
// show becomes roughness there. That keeps distant asphalt as shiny as near asphalt and stops specular aliasing.
@group(0) @binding(0) var colour: texture_2d<f32>;  // level 0: scan colour | else: level above of matAlbedo
// level 0: grey sheet of 3 x 2 planes | else: level above of matNormal
@group(0) @binding(1) var data: texture_2d<f32>;
@group(0) @binding(2) var moments: texture_2d<f32>;  // level above: mean slope xy, mean squared slope, mean alpha^2
struct Out { @location(0) albedo: vec4f, @location(1) nra: vec4f, @location(2) mom: vec4f }
fn pack(m: vec4f, albedo: vec4f, ao: f32) -> Out {
  let a2 = clamp(m.w + max(m.z - dot(m.xy, m.xy), 0.), 0., 1.);
  let n = normalize(vec3f(-m.xy, 1.));
  return Out(albedo, vec4f(n.xy * .5 + .5, sqrt(sqrt(a2)), ao), m);
}
#if BASE
@fragment fn fs(i: FS) -> Out {
  let p = vec2i(i.pos.xy);
  let N = vec2i(textureDimensions(colour));
  let at = array<vec2i, 5>(vec2i(0, 0), vec2i(1, 0), vec2i(2, 0), vec2i(0, 1), vec2i(1, 1));
  var v: array<f32, 5>;
  for (var k = 0; k < 5; k++) { v[k] = textureLoad(data, p + at[k] * N, 0).r; }
  let t = vec2f(v[0], v[1]) * 2. - 1.;
  let s = -t / sqrt(max(1. - dot(t, t), .04));
  let a = v[3] * v[3];
  return pack(vec4f(s, dot(s, s), a * a), vec4f(textureLoad(colour, p, 0).rgb, v[2]), v[4]);
}
#else
fn box(t: texture_2d<f32>, p: vec2i) -> vec4f {
  return (textureLoad(t, p, 0) + textureLoad(t, p + vec2i(1, 0), 0) + textureLoad(t, p + vec2i(0, 1), 0) +
    textureLoad(t, p + vec2i(1, 1), 0)) * .25;
}
@fragment fn fs(i: FS) -> Out {
  let p = vec2i(i.pos.xy) * 2;
  return pack(box(moments, p), box(colour, p), box(data, p).a);
}
#endif
