#include </src/post/work.wgsl>
#include <common/fullscreen>
#include </src/post/tone.wgsl>
#include <gen/post>
#use blueNoise
// Last pass, output resolution: motion blur, sharpening, lens, glow, display transform, grain, dither.
@group(1) @binding(0) var tSrc: texture_2d<f32>;
@group(1) @binding(1) var tGlow: texture_2d<f32>;
@group(1) @binding(2) var tStreak: texture_2d<f32>;
@group(1) @binding(3) var tReach: texture_2d<f32>;
@group(1) @binding(4) var tLocal: texture_2d<f32>;
@group(1) @binding(5) var tLut: texture_3d<f32>;
@group(1) @binding(6) var<uniform> P: Post;

// Averages are taken in a compressed range, so one headlight does not swallow its neighbourhood. HEAD is where it
// saturates, in units of white.
const HEAD = 8.;
fn squeeze(c: vec3f) -> vec3f { return c / (1. + maxc(c) / HEAD); }
fn stretch(c: vec3f) -> vec3f { return c / max(1. - maxc(c) / HEAD, .002); }
fn scene(uv: vec2f) -> vec3f {
  return squeeze(textureSampleLevel(tSrc, sampClamp, uv, 0.).rgb * frame.exposure.x);
}
struct Streak { v: vec2f, z: f32 }
fn streakAt(uv: vec2f) -> Streak {
  let t = textureLoad(tStreak, clamp(vec2i(uv * frame.renderSize.xy), vec2i(0), vec2i(frame.renderSize.xy) - 1), 0);
  return Streak(t.xy * P.blur.z, streakDepth(t));
}
fn inFront(z: f32, zref: f32) -> f32 { return sat((zref - z) / (.04 * zref + .05)); }
/** 1 when streak s has clearly nothing to do with streak o */
fn unlike(s: vec2f, o: vec2f, lo: f32) -> f32 {
  return smoothstep(.3 * lo + .5, .7 * lo + 1.5, length(s - o));
}

// Motion blur by gathering. Two parts: what this pixel's own surface smears (along its own streak, never picking up
// something in front that moves differently: that is
// what keeps the car's outline clean), and faster things in front whose streaks sweep across this pixel, laid over it
// with the share of the exposure they cover it.
fn motion(uv: vec2f, base: vec3f, reach: vec3f, r: vec2f) -> vec3f {
  let me = streakAt(uv);
  let fast = reach.xy;
  let lo = length(me.v);
  let lf = length(fast);
  let px = frame.outputSize.zw;
  // the pixel itself is one of many points on a long streak: more weight would leave a sharp core in thin lines
  var w = mix(1., .05, sat(lo * .3));
  var acc = base * w;
  // an evenly spaced comb over the whole streak, shifted per pixel
  let n = clamp(i32(lo * .35) + 1, 2, i32(P.flags.y));
  let d = me.v * px / f32(n);
  if (reach.z > .5) {
    if (lo > .6) {
      for (var i = 0; i < n; i++) {
        acc += scene(uv + d * (f32(i) + r.x)) + scene(uv - d * (f32(i) + 1. - r.x));
      }
      w += f32(n * 2);
    }
    return acc / w;
  }
  if (lo > .6) {
    for (var i = 0; i < n; i++) {
      let pa = uv + d * (f32(i) + r.x);
      let pb = uv - d * (f32(i) + 1. - r.x);
      let a = streakAt(pa);
      let b = streakAt(pb);
      let wa = 1. - inFront(a.z, me.z) * unlike(a.v, me.v, lo);
      let wb = 1. - inFront(b.z, me.z) * unlike(b.v, me.v, lo);
      acc += scene(pa) * wa + scene(pb) * wb;
      w += wa + wb;
    }
  }
  var c = acc / w;
  if (length(fast - me.v) > .3 * lo + 1.) {
    let n = clamp(i32(lf * .22) + 2, 3, i32(P.flags.y) - 1);
    var fc = vec3f(0.);
    var fw = 0.;
    for (var i = 0; i < n; i++) {
      for (var s = -1.; s < 2.; s += 2.) {
        let t = (f32(i) + select(r.y, 1. - r.y, s < 0.)) / f32(n);
        let o = fast * t;
        let q = uv + o * s * px;
        let a = streakAt(q);
        let la = length(a.v);
        // does the streak of that point reach back here?
        let k = inFront(a.z, me.z) * unlike(a.v, me.v, lo) * sat(la - t * lf + 1.) *
          sat(2. - abs(a.v.x * o.y - a.v.y * o.x) / max(la, 1.));
        if (k > 0.) {
          fc += scene(q) * k;
          fw += k;
        }
      }
    }
    if (fw > 0.) { c = mix(c, fc / fw, min(fw / f32(n * 2), 1.)); }
  }
  return c;
}
fn pixel(p: vec2i) -> vec3f {
  return squeeze(textureLoad(tSrc, clamp(p, vec2i(0), vec2i(frame.outputSize.xy) - 1), 0).rgb * frame.exposure.x);
}
// Lens fringing and sharpening from the same four neighbours. Fringing shifts red outward and blue inward by up to
// about a pixel near the corners. Sharpening restores what upscaling
// softened: full strength on soft detail, none where the picture already has a hard edge, and never far outside the
// local range (no halos).
fn lens(px: vec2i, c0: vec3f, shift: vec2f, k: f32) -> vec3f {
  let a = pixel(px - vec2i(1, 0));
  let b = pixel(px + vec2i(1, 0));
  let d = pixel(px - vec2i(0, 1));
  let e = pixel(px + vec2i(0, 1));
  let s = min(abs(shift), vec2f(1.));
  let ox = select(a, b, shift.x > 0.);
  let ix = select(b, a, shift.x > 0.);
  let oy = select(d, e, shift.y > 0.);
  let iy = select(e, d, shift.y > 0.);
  var c = c0;
  c.r += (ox.r - c.r) * s.x + (oy.r - c.r) * s.y;
  c.b += (ix.b - c.b) * s.x + (iy.b - c.b) * s.y;
  c = max(c, vec3f(0.));
  let l = vec4f(luma(a), luma(b), luma(d), luma(e));
  let lc = luma(c0);
  let lo = min(lc, min(min(l.x, l.y), min(l.z, l.w)));
  let hi = max(lc, max(max(l.x, l.y), max(l.z, l.w)));
  let edge = (hi - lo) / (hi + .02);
  let o = lc + (lc * 4. - l.x - l.y - l.z - l.w) * k * (1. - smoothstep(.25, .9, edge));
  let room = (hi - lo) * .12;
  return c * (clamp(o, max(lo - room, 0.), hi + room) / max(lc, 1e-5));
}
/** 0 up to 0, then rising ever more like a straight line, at most what it is at m */
fn bend(x: f32, m: f32) -> f32 {
  let t = clamp(x, 0., m);
  return t * t / (t + 1.);
}
/** Local exposure: how much brighter a pixel of luminance l gets, given the broad light or shade it lies in
 *  (local.wgsl). Broad light is pulled toward the grey card, detail keeps its full contrast. */
fn even(l: f32, p: vec2f) -> f32 {
  // what sticks out further is a lamp or a crack, not broad light: those stay as they are
  let k = textureSampleLevel(tLocal, sampClamp, p / (16. * vec2f(textureDimensions(tLocal))), 0.);
  let e = clamp(k.x * clamp(log2(max(l, 1e-6) / .18), -12., 12.) + k.y, k.z - 1.7 * k.w, k.z + 1.7 * k.w);
  return exp2(P.even.x * bend(-e - P.even.z, 4.) - P.even.y * bend(e - P.even.z, 5.));
}
/** luminance as false colour, one hue per decade from 0.01 to 100 000 cd/m2 */
fn nits(l: f32) -> vec3f {
  let d = clamp(log2(max(l * 100., 1e-3)) / 3.3219 + 2., 0., 6.99);
  let i = i32(d);
  var c = array<vec3f, 7>(vec3f(.05, .03, .2), vec3f(.1, .15, .75), vec3f(0., .55, .7), vec3f(.05, .6, .15),
    vec3f(.85, .75, .05), vec3f(.95, .3, .03), vec3f(1., .85, .95));
  return c[i] * (.45 + .55 * fract(d));
}

@fragment fn fs(i: FS) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let raw = textureLoad(tSrc, px, 0).rgb * frame.exposure.x;
  let dbg = frame.frameIdx.z;
  let paper = P.screen.x;
#if HDR_OUT
  let lsb = 1. / 1023.;
#else
  let lsb = 1. / 255.;
#endif
  if (dbg == 16u) { return vec4f(linearToSrgb(nits(luma(raw) * frame.exposure.y)), 1.); }
  // debug views arrive divided by the exposure: show them as they are
  if (dbg != 0u && dbg != 17u) { return vec4f(linearToSrgb(sat3(raw)), 1.); }
  // r2: 1 in the corners
  let n0 = textureLoad(blueNoise, px & vec2i(127), i32(frame.frameIdx.x & 7u), 0);
  let n1 = textureLoad(blueNoise, (px + vec2i(53, 87)) & vec2i(127), i32((frame.frameIdx.x + 3u) & 7u), 0);
  let q = i.uv - .5;
  let r2 = dot(q, q) * 2.;

  var c = squeeze(raw);
  var reach = vec3f(0.);
  if ((P.flags.x & 1u) != 0u) {
    reach = textureLoad(tReach, clamp(vec2i(i.uv * frame.renderSize.xy / 8. + n0.zw - .5), vec2i(0),
      vec2i(textureDimensions(tReach)) - 1), 0).xyz;
  }
  let lf = length(reach.xy);
  if (lf > .6) { c = motion(i.uv, c, reach, n0.xy); }
  let still = 1. - sat(lf * .3);
  if (still > 0.) { c = lens(px, c, q * r2 * P.lens.w * 6. * still, P.lens.x * still); }
  c = stretch(c);
  let local = even(luma(c), i.pos.xy);
  if ((P.flags.x & 8u) != 0u) {
    let l = luma(c);
    let s = l * l / (l * l + P.glow.y * P.glow.y);
    c += (textureSampleLevel(tGlow, sampClamp, i.pos.xy / (4. * vec2f(textureDimensions(tGlow))), 0.).rgb * 16. - c *
      s) * P.glow.x;
  }
  let vig = 1. / (1. + P.lens.z * .25 * r2);
  c *= vig * vig * local;

  let size = vec3f(textureDimensions(tLut));
  var o = textureSampleLevel(tLut, sampClamp, lutCoord(c) * (1. - 1. / size) + .5 / size, 0.).rgb;
  if ((P.flags.x & 4u) != 0u) {
    let d = abs(i.pos.x - .5 * frame.outputSize.x);
    o = mix(o, vec3f(select(0., .92, d < 1.2)), .8 * f32(d < 2.6));
  }
  // film grain: strongest in the lower mid-tones, a little more when the light is low
  let y = luma(o);
  let g = n0.w + n1.w - 1.;
  o += g * P.lens.y * P.screen.z * sqrt(max(y, 0.)) * sat(1.15 - y);
#if HDR_OUT
  if (paper != 1.) { o = encode(srgbToLinear(max(o, vec3f(0.))) * paper); }
#endif
  // triangular dither: no bands in dusk skies
  let t = n0.xyz + n1.xyz - 1.;
  o += t * lsb;
  return vec4f(max(o, vec3f(0.)) * (1. - sat(frame.misc.w)), 1.);
}
