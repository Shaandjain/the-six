// Mip chain for painted leaf cards. Averaging would blur a twig into one flat patch after three levels, so leaf id,
// shade and normal are taken over from one of the four texels
// (the one that is most leaf): leaves keep their own colour and tilt for as long as they are larger than a texel. Only
// coverage is averaged.
@group(1) @binding(0) var A: texture_2d<f32>;
@group(1) @binding(1) var B: texture_2d<f32>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f }
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2. - 1., f32(i & 2u) * 2. - 1., 0., 1.);
}
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy) * 2;
  var ma = vec4f(0.);
  var mb = vec4f(0.);
  var pa = vec4f(0.);
  var pb = vec4f(0.);
  var best = -1.;
  for (var k = 0; k < 4; k++) {
    let j = (k + i32(p.x) + i32(p.y) * 3) & 3;
    let o = q + vec2i(j & 1, j >> 1u);
    let a = textureLoad(A, o, 0);
    let b = textureLoad(B, o, 0);
    ma += a * .25;
    mb += b * .25;
    let w = floor(max(a.r, b.b) * 4.);
    if (w > best) {
      best = w;
      pa = a;
      pb = b;
    }
  }
  return O(vec4f(ma.r, pa.g, mix(ma.b, pa.b, .7), ma.a), vec4f(mix(mb.xy, pb.xy, .75), mb.b, mb.a));
}
