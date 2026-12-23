#include <common/gbuffer>
#include <common/view>
#include <common/sky>
@group(1) @binding(0) var tDepth: texture_depth_2d;
@group(1) @binding(1) var tNrm: texture_2d<f32>;
@group(1) @binding(2) var tMat: texture_2d<f32>;
@group(1) @binding(3) var oOut: texture_storage_2d<rgba16float, write>;
// TOGGLE.REFLECTIONS off: every surface mirrors the open sky.
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy;
  if (any(px >= vec2u(frame.renderSize.xy)) || textureLoad(tDepth, px, 0) <= 0.) { return; }
  let m = textureLoad(tMat, px, 0);
  let d = reflect(viewRay((vec2f(px) + .5) * frame.renderSize.zw), octDecode(textureLoad(tNrm, px, 0).xy));
  let r = select(m.r, 0., u32(m.b * 255. + .5) == M_CARPAINT);
  textureStore(oOut, px, vec4f(skyRadiance(vec3f(d.x, max(d.y, .01), d.z), skyLodForRoughness(r)), 1.));
}
