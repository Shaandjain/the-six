// Four grey planes laid out 2 x 2 (layers below each other) -> one rgba layer; the instance index picks the layer
@group(0) @binding(0) var sheet: texture_2d<f32>;
struct O { @builtin(position) p: vec4f, @location(0) @interpolate(flat) layer: u32 }
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> O {
  return O(vec4f(f32((i << 1u) & 2u) * 2. - 1., f32(i & 2u) * 2. - 1., 0., 1.), k);
}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let s = i32(textureDimensions(sheet).x) / 2;
  let p = vec2i(i.p.xy) + vec2i(0, i32(i.layer) * s * 2);
  let x = vec2i(s, 0);
  let y = vec2i(0, s);
  return vec4f(textureLoad(sheet, p, 0).r, textureLoad(sheet, p + x, 0).r, textureLoad(sheet, p + y, 0).r,
    textureLoad(sheet, p + x + y, 0).r);
}
