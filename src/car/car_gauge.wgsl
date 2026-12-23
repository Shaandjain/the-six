// Instruments, screens and number plate. The faces are painted by gauges.ts into an atlas; everything that moves is
// drawn here for every pixel, so pointer and digits are sharp and cost nothing on the CPU.
#include </src/car/car_common.wgsl>
// atlas in pixels, same numbers as in gauges.ts: rev counter 0,0 512 | left 512,0 and right 992,0 480x312 | plate
// 1472,0 512x256 | stopwatch 1472,256 256 | digits 512,320 cells of 64x96 | tyre walls 1024,576 three rows of 1024x64
// | centre 0,576 1024x384
const ATLAS_PX = vec2f(2048., 1024.);
fn atlas(at: vec2f, size: vec2f, uv: vec2f, du: vec2f) -> vec4f {
  let lod = clamp(log2(max(max(du.x * size.x, du.y * size.y), 1e-3)) - .35, 0., 5.);
  let h = .5 * exp2(lod);
  return textureSampleLevel(carAtlas, sampClamp, (at + clamp(uv * size, vec2f(h), size - h)) / ATLAS_PX, lod);
}
/** one character: 0-9, then N R P */
fn glyph(n: u32, p: vec2f, dp: f32) -> f32 {
  let inside = step(0., min(min(p.x, p.y), min(1. - p.x, 1. - p.y)));
  return atlas(vec2f(512. + f32(n) * 64., 320.), vec2f(64., 96.), p, vec2f(dp * .67, dp)).r * inside;
}
/** whole number, centred on p = 0, characters h tall; du = size of a pixel in the unit of p */
fn number(v: u32, p: vec2f, h: f32, du: f32) -> f32 {
  let n = select(select(1u, 2u, v > 9u), 3u, v > 99u);
  let w = h * .60;
  let x = p.x / w + f32(n) * .5;
  if (x < 0. || x >= f32(n)) { return 0.; }
  let i = u32(x);
  let d = array<u32, 3>(v % 10u, v / 10u % 10u, v / 100u % 10u)[n - 1u - i];
  return glyph(d, vec2f((fract(x) - .5) * .9 + .5, p.y / h + .5), du / h);
}
/** pointer from r0 to r1 in direction a (clockwise from the top), all in millimetres */
fn pointer(p: vec2f, a: f32, r0: f32, r1: f32, w0: f32, w1: f32, soft: f32) -> f32 {
  let d = vec2f(sin(a), -cos(a));
  let t = dot(p, d);
  let w = mix(w0, w1, sat((t - r0) / (r1 - r0)));
  return smoothstep(w + soft, w - soft, abs(p.x * d.y - p.y * d.x)) * smoothstep(r0 - soft, r0 + soft, t) *
    smoothstep(r1 + soft, r1 - soft, t);
}

/** rev counter: 104 mm across, 0 at the lower left, 10 past three o'clock. Below the hub speed and gear */
fn revCounter(uv: vec2f, du: vec2f) -> vec3f {
  let p = (uv - .5) * 104.;
  let px = max(du.x, du.y) * 104.;
  var c = atlas(vec2f(0.), vec2f(512.), uv, du).rgb;
  let soft = max(px * .7, .08);
  let g = car.dash.z;
  c = max(c, vec3f(.92) * number(u32(car.dash.y + .5), p - vec2f(0., 20.), 12., px));
  c = max(c, vec3f(1., .60, .03) *
    glyph(select(select(u32(max(g, 0.)), 10u, g == 0.), 11u, g < 0.), (p - vec2f(0., 34.)) / vec2f(8., 12.) + .5,
    px / 12.));
  if (car.front.w < .5) {
    c = mix(c, vec3f(1., .60, .02),
      pointer(p, radians(-124. + 23.7 * clamp(car.dash.x * .001, 0., 10.2)), -10., 45., 1.2, .5, soft));
    c = mix(c, vec3f(.05), smoothstep(6.4 + soft, 6.4 - soft, length(p)));
  }
  return c * car.info.z;
}
/** screens beside it, 120 x 78 mm. Their inner edge carries the shift lights, which fill from below and all flash blue
 *  at the limiter */
fn sideScreen(uv: vec2f, du: vec2f, right: bool) -> vec3f {
  let p = uv * vec2f(120., 78.);
  let soft = max(max(du.x * 120., du.y * 78.) * .7, .12);
  var c = atlas(vec2f(select(512., 992., right), 0.), vec2f(480., 312.), uv, du).rgb;
  let e = select(120. - p.x, p.x, right);
  let v = (70. - p.y) / 12.4;
  let i = floor(v);
  if (i >= 0. && i < 5.) {
    let in_ = smoothstep(4., 4. + soft, e) * smoothstep(11., 11. - soft, e) *
      smoothstep(.44 + soft * .08, .44 - soft * .08, abs(fract(v) - .5));
    let all = car.dash.w > 1.5;
    let on = select(step((i + .5) / 5., car.dash.w), step(.5, fract(frame.time.x * 11.)), all);
    let k = select(select(vec3f(1., .72, .03), vec3f(1., .06, .02), i > 1.5), vec3f(.10, .28, 1.), i > 3.5 || all);
    c = max(c, mix(vec3f(.012), k * 1.6, on) * in_);
  }
  if (right) {
    let q = p - vec2f(19., 30.5);
    let r = floor(q.y / 17.5 + .5);
    if (r >= 0. && r < 3.) {
      let x = q.x / 92.;
      let full = select(select(car.info.x, car.info.x * .94, r == 1.), car.info.y, r == 2.);
      c = max(c, select(vec3f(.04), vec3f(.85, .86, .88), x < full) * step(0., x) * step(x, 1.) *
        smoothstep(1.7, 1.7 - soft, abs(q.y - r * 17.5)));
    }
  }
  return c * car.info.z;
}
fn centreScreen(uv: vec2f, du: vec2f) -> vec3f {
  return atlas(vec2f(0., 576.), vec2f(1024., 384.), uv, du).rgb * car.info.z * .8;
}
/** the stopwatch has a printed face that wants light, a small lamp behind its edge helps at night */
fn stopwatch(s: ptr<function, Surface>, uv: vec2f, du: vec2f) {
  let p = (uv - .5) * 62.;
  let soft = max(du.x * 43., .08);
  var c = atlas(vec2f(1472., 256.), vec2f(256.), uv, du).rgb;
  if (car.front.w < .5) { c = mix(c, vec3f(.02), pointer(p, 0., -8., 26., .7, .35, soft)); }
  (*s).albedo = c * .85;
  (*s).rough = .45;
  (*s).emissive = c * .02 * step(car.info.z, 2.);
}
/** embossed sheet metal: the characters stand 1 mm proud */
fn plateFace(s: ptr<function, Surface>, k: Skin, uv: vec2f, du: vec2f) {
  let at = vec2f(1472., 0.);
  let size = vec2f(512., 256.);
  let t = atlas(at, size, uv, du);
  (*s).albedo = t.rgb * .92;
  (*s).rough = .34;
  (*s).ao = .4 + .6 * (*s).ao;
  if (k.px > .0016) { return; }
  let e = vec2f(.0022, .0044);
  let g = vec2f(atlas(at, size, uv + vec2f(e.x, 0.), du).r - atlas(at, size, uv - vec2f(e.x, 0.), du).r,
    atlas(at, size, uv + vec2f(0., e.y), du).r - atlas(at, size, uv - vec2f(0., e.y), du).r) *
    smoothstep(.0016, .0006, k.px);
  let N = (*s).normal;
  let R = normalize(cross(toWorld(vec3f(0., 1., 0.)), N));
  let U = cross(N, R);
  (*s).normal = normalize(N + R * g.x * .45 - U * g.y * .45);
}
