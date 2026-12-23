#include <common/fullscreen>
#include <common/math>
#use frame, sampClamp
// Placeholder display transform: the post module owns this file.
@group(1) @binding(0) var tHdr: texture_2d<f32>;
fn aces(x: vec3f) -> vec3f { return sat3((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14)); }
@fragment fn fs(i: FS) -> @location(0) vec4f {
  let c = textureSampleLevel(tHdr, sampClamp, i.uv, 0.).rgb * frame.exposure.x;
#if HDR_OUT
  let o = c / (1. + luma(c) / 5.) ;
  return vec4f(linearToSrgb(o), 1.);
#else
  return vec4f(linearToSrgb(aces(c * 1.25)), 1.);
#endif
}
