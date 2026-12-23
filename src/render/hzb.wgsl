#if FIRST
@group(0) @binding(0) var src: texture_depth_2d;
#else
@group(0) @binding(0) var src: texture_2d<f32>;
#endif
@group(0) @binding(1) var dst: texture_storage_2d<r32float, write>;
fn ld(p: vec2i, m: vec2i) -> f32 {
#if FIRST
  return textureLoad(src, min(p, m), 0);
#else
  return textureLoad(src, min(p, m), 0).r;
#endif
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let ds = vec2i(textureDimensions(dst));
  let p = vec2i(g.xy);
  if (any(p >= ds)) { return; }
  let ss = vec2i(textureDimensions(src));
  let m = ss - 1;
  let q = p * 2;
  var d = max(max(ld(q, m), ld(q + vec2i(1, 0), m)), max(ld(q + vec2i(0, 1), m), ld(q + vec2i(1, 1), m)));
  // keep conservative for odd source sizes
  if ((ss.x & 1) == 1 && p.x == ds.x - 1) {
    d = max(d, max(ld(q + vec2i(2, 0), m), ld(q + vec2i(2, 1), m)));
  }
  if ((ss.y & 1) == 1 && p.y == ds.y - 1) {
    d = max(d, max(ld(q + vec2i(0, 2), m), ld(q + vec2i(1, 2), m)));
  }
  textureStore(dst, p, vec4f(d));
}
