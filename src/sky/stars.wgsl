// Stars as points at infinity: a small Gaussian spot each, drawn only where there is no geometry (reversed-Z depth 0),
// dimmed by clouds and air.
#include <sky/composite>
@group(1) @binding(0) var<uniform> stars: array<vec4f, COUNT>;  // direction, then colour and illuminance
// standard deviation of a spot in pixels; a pixel is about ten times larger than what the eye resolves, this wins part
// of the contrast back
const kSpot = .62;
const kGain = 7.;
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) dir: vec3f,
  @location(2) @interpolate(flat) light: vec3f
}
@vertex fn vsFull(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> VO {
  let d = stars[k * 2u].xyz;
  let s = stars[k * 2u + 1u];
  let c = frame.viewProj * vec4f(d, 0.);
  let a = f32(i) * 2.0943951;
  let q = vec2f(cos(a), sin(a)) * 5.;
  // air near the horizon makes them flicker
  let px = 2. * frame.camFwd.w * frame.renderSize.w;
  let low = 1. - smoothstep(.1, .75, d.y);
  let twinkle = 1. + .45 * low * sin(frame.time.x * (7. + f32(k % 5u)) + f32(k) * 2.4) *
    sin(frame.time.x * 3.1 + f32(k) * 1.7);
  return VO(select(vec4f(c.xy / c.w + q * 2. * frame.renderSize.zw, 0., 1.), vec4f(2., 2., 0., 1.),
    c.w <= 0. || d.y < .03), q, d, s.rgb * (kGain * s.a * twinkle / (px * px * TAU * kSpot * kSpot)));
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let g = exp(-dot(i.q, i.q) / (2. * kSpot * kSpot));
  if (g < .002) { discard; }
  return vec4f(i.light * g * skyComposite(i.dir, .001).clear * clearSky(i.dir).a, 0.);
}
