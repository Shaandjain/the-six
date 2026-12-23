struct FS { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FS {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return FS(vec4f(p * 2. - 1., 0., 1.), vec2f(p.x, 1. - p.y));
}
