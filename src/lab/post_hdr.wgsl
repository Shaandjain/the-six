#include <common/fullscreen>
#include </src/post/tone.wgsl>
#use frame
// Test pattern for lab/hdr.html. Rows (0 = top): 0 raw screen values, 1 scene greys through the display transform, 2
// continuous ramp, 3 colours x exposure, 4 dusk gradient for banding.
const ROWS = array<f32, 6>(0., .2, .34, .44, .86, 1.);
fn hues(i: i32) -> vec3f {
  var c = array<vec3f, 12>(vec3f(1., .02, .005), vec3f(.55, .045, .03), vec3f(1., .45, .12), vec3f(1., .62, .2),
    vec3f(.8, .52, .02), vec3f(.03, .5, .1), vec3f(.02, 1., .35), vec3f(.02, .75, .8), vec3f(.25, .42, .8),
    vec3f(.02, .08, 1.), vec3f(.45, .03, 1.), vec3f(1., .03, .6));
  return c[i];
}
/** scene light, already times exposure */
fn pattern(uv: vec2f) -> vec3f {
  if (uv.y < ROWS[1]) { return vec3f(0.); }
  // -3 .. +6 stops around the grey card
  if (uv.y < ROWS[2]) {
    let i = floor(uv.x * 10.);
    return vec3f(.18 * exp2(i - 3.)) * f32(fract(uv.x * 10.) > .04);
  }
  // one tick per stop
  if (uv.y < ROWS[3]) {
    let s = uv.x * 14. - 8.;
    let tick = fract(s) < .012 && uv.y < ROWS[2] + .02;
    return select(vec3f(.18 * exp2(s + 2.)), vec3f(0.), tick);
  }
  if (uv.y < ROWS[4]) {
    let r = (uv.y - ROWS[3]) / (ROWS[4] - ROWS[3]) * 12.;
    let c = hues(i32(r));
    return c * .5 * exp2(floor(uv.x * 12.) - 6.) * f32(fract(r) > .06);
  }
  let t = uv.x;
  return mix(vec3f(.0035, .005, .011), vec3f(.06, .045, .05), t * t) *
    mix(1., .55, (uv.y - ROWS[4]) / (ROWS[5] - ROWS[4]));
}
@fragment fn fs(i: FS) -> @location(0) vec4f { return vec4f(pattern(i.uv) * frame.exposure.y, 1.); }
// Raw patches 0.5, 1, 2, 4, 8 x SDR white, each with a slightly darker square inside: where the square cannot be seen
// any more, the screen has run out of headroom.
@fragment fn raw(i: FS) -> @location(0) vec4f {
  if (i.uv.y > ROWS[1] - .012) { discard; }
  let k = floor(i.uv.x * 5.);
  let q = vec2f(fract(i.uv.x * 5.), i.uv.y / ROWS[1]);
  let v = exp2(k - 1.);
  let inner = all(abs(q - vec2f(.5, .55)) < vec2f(.14, .2));
  return vec4f(encode(vec3f(select(v, v * .85, inner)) * f32(q.x > .02)), 1.);
}
