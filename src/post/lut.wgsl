#include </src/post/tone.wgsl>
// Bakes the display transform. Holds display-encoded values, which interpolate well.
// peak, 1 = display-p3
@group(1) @binding(0) var dst: texture_storage_3d<rgba16float, write>;
@group(1) @binding(1) var<uniform> S: vec4f;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = vec3f(textureDimensions(dst));
  textureStore(dst, g, vec4f(encode(display(lutValue(vec3f(g) / (n - 1.)), S.x, S.y > .5)), 1.));
}
