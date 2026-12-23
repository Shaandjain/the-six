#include <common/view>
#include <common/noise>
#include </src/gi/trace.wgsl>
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + .5) * frame.renderSize.zw;
  if (any(uv >= vec2f(1.))) { return; }
  let z = textureLoad(tDepth, g.xy, 0);
  if (z <= 0.) {
    textureStore(dst, g.xy, vec4f(0.));
    return;
  }
  let p = worldFromDepth(uv, z);
  let n = octDecode(textureLoad(tNrm, g.xy, 0).xy);
  let u = blue4(g.xy / COH, 0u);
  var acc = vec3f(0.);
  for (var k = 0; k < RAYS; k++) {
    let d = cosineHemisphere(fract(u.xy + vec2f(.618, .755) * f32(k)), n);
    let h = hfTrace(hfStart(p, n), d, 2000., LOD, 0);
    acc += select(vec3f(.2 * h.t / (h.t + 10.), .1, .1), vec3f(.5, .7, 1.), h.kind == HF_MISS);
  }
#if HF_COUNT
  textureStore(dst, g.xy, vec4f(hfCount / f32(RAYS)));
  return;
#endif
  textureStore(dst, g.xy, vec4f(acc / max(f32(RAYS), 1.) * frame.exposure.y, 1.));
}
