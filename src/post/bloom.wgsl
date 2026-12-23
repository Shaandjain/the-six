#include <common/math>
#include <gen/post>
#use frame, sampClamp, cloudShadow
// Lens glow: ever smaller pictures of the light that takes part, enlarged smoothly and added up. Every step is a
// weighted average, so the glow holds exactly the light
// that was taken from the source pixels. Values are exposed radiance (1 = SDR white) / 16, which leaves room for the
// sun. Four dispatches: quarter size, eighth size,
// the four smaller ones side by side in one texture, the sum. All positions are exact multiples of output pixels
// (never stretched to the texture's size): every source
// texel then counts the same wherever it lies, and the glow of a small lamp does not pulse while it moves.
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var eighth: texture_2d<f32>;
@group(1) @binding(2) var small: texture_2d<f32>;
@group(1) @binding(3) var dst: texture_storage_2d<rg11b10ufloat, write>;
@group(1) @binding(4) var<uniform> P: Post;
fn at(uv: vec2f) -> vec3f { return textureSampleLevel(src, sampClamp, uv, 0.).rgb; }
/** share of a pixel's light that takes part: nothing from ordinary walls and sky, everything from lamps */
fn glowShare(l: f32) -> f32 {
  let x = l * l;
  return x / (x + P.glow.y * P.glow.y);
}
fn bright(uv: vec2f, sun: f32) -> vec3f {
  let r = at(uv);
  let c = r * frame.exposure.x * select(1., sun, maxc(r) > 2e4) / 16.;
  return c * min(1., 6e4 / max(maxc(c), 1.)) * glowShare(luma(c) * 16.);
}
/** The sun's disc arrives up to 250 times too dark, half floats end at 65504. Its glow gets the missing light back,
 *  less what clouds in front of it take. */
fn sunBoost(uv: vec2f) -> f32 {
  let d = (uv - P.sun.xy) * frame.outputSize.xy;
  if (dot(d, d) > P.sun.z * P.sun.z) { return 1.; }
  var clear = 1.;
  if (frame.cloudMap.w > 0.) {
    let q = frame.camPos.xz - frame.sunDir.xz * (frame.camPos.y / max(frame.sunDir.y, .05));
    clear = mix(1., textureSampleLevel(cloudShadow, sampClamp, (q - frame.cloudMap.xy) * frame.cloudMap.z, 0.).r,
      frame.cloudMap.w);
  }
  return max(P.sun.w * clear, 1.);
}
@compute @workgroup_size(8, 8) fn first(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  let p = vec2f(g.xy) * 4. + 2.;
  let t = frame.outputSize.zw;
  let sun = sunBoost(p * t);
  var o = vec3f(0.);
  // each tap is the mean of 2x2 pixels
  for (var y = -3.; y < 4.; y += 2.) {
    for (var x = -3.; x < 4.; x += 2.) {
      o += bright((p + vec2f(x, y)) * t, sun) * (4. - abs(x)) * (4. - abs(y));
    }
  }
  textureStore(dst, g.xy, vec4f(o / 64., 1.));
}
@compute @workgroup_size(8, 8) fn half(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  textureStore(dst, g.xy, vec4f(tent(vec2f(g.xy) * 2. + 1., 4), 1.));
}
/** weighted mean of n x n bilinear taps, two texels apart, around the texel corner p */
fn tent(p: vec2f, n: i32) -> vec3f {
  let t = 1. / vec2f(textureDimensions(src));
  let R = f32(n);
  var o = vec3f(0.);
  var w = 0.;
  for (var y = 0; y < n; y++) {
    for (var x = 0; x < n; x++) {
      let d = vec2f(vec2i(x, y)) * 2. + 1. - R;
      let k = (R - abs(d.x)) * (R - abs(d.y));
      o += at((p + d) * t) * k;
      w += k;
    }
  }
  return o / w;
}
/** size of picture k (1/16, 1/32, 1/64, 1/128 of the screen) and where it lies in `small`; n = size of the eighth-size
 *  picture */
fn size(k: u32, n: vec2u) -> vec2u {
  let s = k + 1u;
  return (n + vec2u((1u << s) - 1u)) >> vec2u(s);
}
fn place(k: u32, n: vec2u) -> vec4u {
  if (k == 0u) { return vec4u(0u, 0u, size(0u, n)); }
  var y = 0u;
  for (var j = 1u; j < k; j++) { y += size(j, n).y; }
  return vec4u(size(0u, n).x, y, size(k, n));
}
@compute @workgroup_size(8, 8) fn rest(@builtin(global_invocation_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) {
    let q = place(k, textureDimensions(src));
    if (all(g.xy >= q.xy) && all(g.xy < q.xy + q.zw)) {
      textureStore(dst, g.xy, vec4f(tent((vec2f(g.xy - q.xy) + .5) * f32(2u << k), 4 << k), 1.));
      return;
    }
  }
}
/** cubic B-spline from four bilinear taps, at position x (texels) inside rectangle q of the texture */
fn smooth4(t: texture_2d<f32>, x: vec2f, q: vec4f) -> vec3f {
  let s = 1. / vec2f(textureDimensions(t));
  let p = x - .5;
  let i = floor(p);
  let f = p - i;
  let g = 1. - f;
  let w0 = g * g * g / 6.;
  let w1 = (4. - 6. * f * f + 3. * f * f * f) / 6.;
  let w3 = f * f * f / 6.;
  let a = w0 + w1;
  let b = 1. - a;
  let A = (q.xy + clamp(i - .5 + w1 / a, vec2f(.5), q.zw - .5)) * s;
  let B = (q.xy + clamp(i + 1.5 + w3 / b, vec2f(.5), q.zw - .5)) * s;
  return (textureSampleLevel(t, sampClamp, A, 0.).rgb * a.x +
    textureSampleLevel(t, sampClamp, vec2f(B.x, A.y), 0.).rgb * b.x) * a.y +
    (textureSampleLevel(t, sampClamp, vec2f(A.x, B.y), 0.).rgb * a.x + textureSampleLevel(t, sampClamp, B, 0.).rgb *
    b.x) * b.y;
}
@compute @workgroup_size(8, 8) fn sum(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  let x = (vec2f(g.xy) + .5) * .5;
  let s = P.glow.z;
  let n = textureDimensions(eighth);
  var w = (1. - s) * s;
  var o = textureLoad(src, g.xy, 0).rgb * (1. - s) + smooth4(eighth, x, vec4f(0., 0., vec2f(n))) * w;
  // the last one takes all that is left
  for (var k = 0u; k < 4u; k++) {
    w *= s;
    o += smooth4(small, x / f32(2u << k), vec4f(place(k, n))) * select(w, w / (1. - s), k == 3u);
  }
  textureStore(dst, g.xy, vec4f(o, 1.));
}
