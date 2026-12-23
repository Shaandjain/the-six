#include <common/fullscreen>
#include <common/gbuffer>
#include <common/view>
#include <common/sky>
#include <common/probes>
// Fallback indirect light when the GI module is not installed: hemisphere ambient + sky reflection.
@group(1) @binding(0) var tNrm: texture_2d<f32>;
@group(1) @binding(1) var tMat: texture_2d<f32>;
@group(1) @binding(2) var tDepth: texture_depth_2d;
struct O { @location(0) d: vec4f, @location(1) s: vec4f }
@fragment fn fs(i: FS) -> O {
  let px = vec2i(i.pos.xy);
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) { return O(vec4f(0., 0., 0., 1.), vec4f(0.)); }
  let n = octDecode(textureLoad(tNrm, px, 0).xy);
  let m = textureLoad(tMat, px, 0);
  let p = worldFromDepth(i.uv, z);
  let r = reflect(viewRay(i.uv), n);
  let lod = select(skyLodForRoughness(m.r), 0., u32(m.b * 255. + .5) == M_CARPAINT);
  return O(vec4f(probeIrradiance(p, n), 1.), vec4f(skyRadiance(normalize(vec3f(r.x, max(r.y, .02), r.z)), lod), 1.));
}
