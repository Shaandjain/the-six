#include <common/view>
#include <gen/post>
// Weighted log-luminance histogram of the lit scene on a sparse, moving grid. 128 bins over 2^-15 .. 2^11 (scene
// units). The last word is the distance at the autofocus point in cm.
@group(1) @binding(0) var tHdr: texture_2d<f32>;
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var<storage, read_write> H: array<atomic<u32>, 129>;
@group(1) @binding(3) var<uniform> P: Post;
const STEP = 5u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (all(g.xy == vec2u(0u))) {
    atomicStore(&H[128], u32(min(linearDepth(textureLoad(tDepth,
      vec2u(clamp(P.aim.xy, vec2f(0.), vec2f(.999)) * frame.renderSize.xy), 0)), 4e4) * 100.));
  }
  let f = frame.frameIdx.x;
  let q = g.xy * STEP + vec2u(f * 2u, f * 3u) % STEP;
  if (any(vec2f(q) >= frame.renderSize.xy)) { return; }
  let c = textureLoad(tHdr, q, 0).rgb;
  let u = (vec2f(q) + .5) * frame.renderSize.zw;
  // like a camera's evaluative metering: centre and the road ahead count most, the open sky little
  let e = (u - vec2f(.5, .6)) / vec2f(.42, .3);
  var w = .12 + exp(-dot(e, e));
  if (textureLoad(tDepth, q, 0) <= 0.) { w *= .3; }
  let b = clamp((log2(max(luma(min(c, vec3f(6e4))), 1e-6)) + 15.) * (127. / 26.), 0., 126.99);
  let i = u32(b);
  let k = b - f32(i);
  atomicAdd(&H[i], u32(w * (1. - k) * 256. + .5));
  atomicAdd(&H[i + 1u], u32(w * k * 256. + .5));
}
