#include </src/reflections/rf.wgsl>
#use sampClamp
// Smaller and softer copies of last frame (4, 8, 16, 32 pixels per texel). A ray from a rough surface stands for a
// whole cone of directions and reads the copy that matches, which takes most of the noise out.
@group(1) @binding(1) var tFine: texture_2d<f32>;
// a = share of the texel that is not sky, rgb is multiplied by it. Rays find the sky by themselves: its light must not
// leak into the edges of buildings a second time.
@group(1) @binding(2) var oSoft: texture_storage_2d<rgba16float, write>;
#if FIRST
@group(1) @binding(3) var tGuide: texture_2d<u32>;  // last frame, 0 = sky, see gather.wgsl
#endif
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oSoft);
  if (any(g.xy >= n)) { return; }
  var s = vec4f(0.);
  for (var i = 0; i < 4; i++) {
#if FIRST
    let uv = (vec2f(g.xy) + .25 + .5 * vec2f(f32(i & 1), f32(i >> 1u))) / vec2f(n);
    let c = textureSampleLevel(tFine, sampClamp, uv, 0.).rgb;
    if (textureLoad(tGuide, vec2u(uv * frame.renderSize.xy), 0).r != 0u) {
      s += .25 * vec4f(c * min(1., U.glow.x / max(maxc(c), 1e-3)), 1.);
    }
#else
    s += .25 * textureSampleLevel(tFine, sampClamp, (vec2f(g.xy) + vec2f(f32(i & 1), f32(i >> 1u))) / vec2f(n), 0.);
#endif
  }
  textureStore(oSoft, g.xy, s);
}
