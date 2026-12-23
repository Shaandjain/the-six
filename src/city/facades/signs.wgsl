// Lettering from the sign atlas (src/city/facades/signs.ts). strip = x, y, w, h of a Strip as parts of the layer, uv =
// 0..1 across the strip with v pointing DOWN.
#use signAtlas, sampClamp
// Distance to the outline in strip heights, positive inside the letters. f = size of a pixel in strip heights
fn signDistance(strip: vec4f, layer: u32, uv: vec2f, f: f32) -> f32 {
  let q = clamp(uv, vec2f(0.), vec2f(1.));
  let e = vec2f(.6 / 2048.) * exp2(clamp(log2(max(f * 48., 1.)), 0., 4.));
  let at = clamp(strip.xy + q * strip.zw, strip.xy + e, strip.xy + strip.zw - e);
  let out = length((uv - q) * vec2f(strip.z / strip.w, 1.));
  return (textureSampleLevel(signAtlas, sampClamp, at, layer, log2(max(f * 48., 1.))).r - .5) * .25 - out;
}
// Share of the pixel covered by ink; settles at the average ink density when the letters get too small to read
fn signInk(d: f32, f: f32, inside: bool) -> f32 {
  return mix(sat(d / f + .5), .3 * f32(inside), smoothstep(.12, .3, f));
}
