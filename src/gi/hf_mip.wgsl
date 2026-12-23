// OP 0: one step of the max pyramid used to skip empty space. OP 1: min pyramid (deck undersides). OP 2: mirror in x
// (the view from below).
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var dst: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst);
  if (any(g.xy >= n)) { return; }
#if OP == 2
  textureStore(dst, g.xy, textureLoad(src, vec2u(n.x - 1u - g.x, g.y), 0));
#else
  let q = g.xy * 2u;
  let v = vec4f(textureLoad(src, q, 0).r, textureLoad(src, q + vec2u(1, 0), 0).r,
    textureLoad(src, q + vec2u(0, 1), 0).r, textureLoad(src, q + vec2u(1, 1), 0).r);
#if OP == 1
  textureStore(dst, g.xy, vec4f(min(min(v.x, v.y), min(v.z, v.w))));
#else
  textureStore(dst, g.xy, vec4f(max(max(v.x, v.y), max(v.z, v.w))));
#endif
#endif
}
