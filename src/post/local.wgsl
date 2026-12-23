#include </src/post/work.wgsl>
#include <gen/post>
// Local exposure (a darkroom would say dodging and burning). A guided filter over log luminance (He, Sun, Tang 2010)
// on a grid of 16-pixel cells splits the picture into broad
// light and detail: broad = slope * own + offset. Where a window is even the slope is 0 and broad light is the
// window's mean; where a hard edge runs through it the slope is 1
// and broad light follows the pixel, so there are no halos along rooftops and shadow edges. Texel: slope, offset, mean
// and spread of the window (all in stops from a grey card).
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
// window radius in cells; contrast (stops squared) up to which a pattern counts as detail
const CELL = 16.;
const R = 3;
const N = (2 * R + 1) * (2 * R + 1);
const DETAIL = .5;
/** mean and variance per cell. The source is the temporal pass's steady mean colour: render size, no flicker */
@compute @workgroup_size(8, 8) fn cells(@builtin(global_invocation_id) g: vec3u) {
  var m = 0.;
  var s = 0.;
  for (var i = 0; i < 16; i++) {
    let q = (vec2f(g.xy) * CELL + vec2f(vec2i(i & 3, i >> 2u)) * 4. + 2.) * frame.outputSize.zw;
    let v = stops(luma(fromWork(vec3h(textureSampleLevel(src, sampClamp, q, 0.).xyz))) * frame.exposure.x);
    m += v;
    s += v * v;
  }
  m /= 16.;
  textureStore(dst, g.xy, vec4f(m, max(s / 16. - m * m, 0.), 0., 0.));
}
fn win(g: vec3u, i: i32) -> vec2i {
  let n = 2 * R + 1;
  return clamp(vec2i(g.xy) + vec2i(i % n, i / n) - R, vec2i(0), vec2i(textureDimensions(src)) - 1);
}
@compute @workgroup_size(8, 8) fn fit(@builtin(global_invocation_id) g: vec3u) {
  let c = textureLoad(src, win(g, N / 2), 0).x;
  var m = 0.;
  var s = 0.;
  for (var i = 0; i < N; i++) {
    let t = textureLoad(src, win(g, i), 0).xy;
    let v = t.x - c;
    m += v;
    s += v * v + t.y;
  }
  m /= f32(N);
  let spread = s / f32(N) - m * m;
  let slope = spread / (spread + DETAIL);
  textureStore(dst, g.xy, vec4f(slope, (1. - slope) * (m + c), m + c, sqrt(max(spread, 0.))));
}
@compute @workgroup_size(8, 8) fn spread(@builtin(global_invocation_id) g: vec3u) {
  var o = vec4f(0.);
  for (var i = 0; i < N; i++) { o += textureLoad(src, win(g, i), 0); }
  textureStore(dst, g.xy, o / f32(N));
}
/** stops above or below a grey card */
fn stops(l: f32) -> f32 { return clamp(log2(max(l, 1e-6) / .18), -12., 12.); }
