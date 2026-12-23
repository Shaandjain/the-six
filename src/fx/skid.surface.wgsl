#include <common/hash>
// Ribbons that tyres leave on the ground (src/fx/skids.ts). One instance = the piece between two cross-sections a and
// b.
struct VIn {
  @builtin(vertex_index) vi: u32,
  @location(0) pa: vec4f,
  @location(1) sa: vec4f,
  @location(2) ka: vec4f,
  @location(3) ta: f32,
  @location(4) pb: vec4f,
  @location(5) sb: vec4f,
  @location(6) kb: vec4f,
  @location(7) tb: f32
}
fn surfaceVertex(v: VIn) -> VS {
  let q = array<vec2f, 6>(vec2f(0., -1.), vec2f(0., 1.), vec2f(1., -1.), vec2f(1., -1.), vec2f(0., 1.),
    vec2f(1., 1.))[v.vi];
  let first = q.x < .5;
  let P = select(v.pb, v.pa, first);
  let S = select(v.sb, v.sa, first);
  let K = select(v.kb, v.ka, first);
  // lifted along the line of sight: it stays where it is on screen and wins against ground that is up to 2 cm higher
  var p = P.xyz + S.xyz * (P.w * q.y);
  let eye = view.pos.xyz - p;
  p += eye * clamp(.022 / max(eye.y, .3), .002, .03);
  if (v.kb.z < .5 || v.kb.y != v.ka.y) { p = vec3f(0., -1e4, 0.); }
  return VS(p, p, vec3f(0., 1., 0.), vec4f(S.xyz, 1.), vec2f(S.w, P.w * q.y),
    vec4f(K.x, P.w, select(v.tb, v.ta, first), v.kb.y * 255.), vec4u(0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let kind = u32(i.data.w + .5);
  let k = i.data.x;
  let half = i.data.y;
  let age = max(frame.time.x - i.data.z, 0.);
  let x = i.uv.y / half;
  let fw = max(length(vec2f(dpdx(i.uv.y), dpdy(i.uv.y))), 1e-4);
  let fl = max(length(vec2f(dpdx(i.uv.x), dpdy(i.uv.x))), 1e-4);
  let rim = 1. - smoothstep(1. - min(1.5 * fw / half + .05, .6), 1., abs(x));
  let fine = 1. - smoothstep(.004, .02, max(fw, fl * .3));
  s.aux = 0.;
  s.ao = 0.;
  let grain = mix(.5, vnoise(i.wpos.xz * 160., 3u), fine);
  let streak = mix(.5, vnoise(vec2f(i.uv.y * 70., i.uv.x * 1.3), 9u) * .6 +
    vnoise(vec2f(i.uv.y * 210., i.uv.x * 4.), 10u) * .4, 1. - smoothstep(.01, .05, fw));
  if (kind == 0u) {  // rubber: the shoulders press hardest, grooves stay clean, the peaks of the stones take most
    let groove = mix(1., .45 + .55 * smoothstep(.0, .05, abs(abs(x) - .38) - .025), 1. - smoothstep(.006, .03, fw));
    let press = mix(.72, 1.1, smoothstep(.3, .85, abs(x)));
    let a = k * press * groove * rim * (.5 + .75 * streak) * (.62 + .76 * grain);
    s.albedo = vec3f(.016, .0155, .016);
    s.rough = .52;
    s.aux = .55;
    s.alpha = min(a * (1. - .55 * frame.weather.x), .9);
  }
  // water: on a wet road the tyre has swept the film away, which runs back within seconds; on a dry one it leaves a
  // dark print that dries from the rim
  else if (kind == 1u) {
    let wet = frame.weather.x;
    let tread = mix(1., smoothstep(.02, .07, abs(fract(x * 2.5 + .5) - .5)), 1. - smoothstep(.006, .03, fw));
    let left = mix(smoothstep(1.15, .3, age / 28. + abs(x) * .35 + (grain - .5) * .5), exp(-age / 4.),
      smoothstep(.1, .5, wet));
    s.albedo = vec3f(.042, .041, .04);
    s.rough = mix(.24, .46, wet);
    s.alpha = k * rim * tread * (.55 + .4 * streak) * .72 * left;
  }
  // snow: pressed down to a grey, slightly glossy bed between two small banks; falling snow fills it again
  else if (kind == 2u) {
    let bed = 1. - smoothstep(.72, .95, abs(x));
    let c = mix(vec3f(.42, .43, .45), vec3f(.115, .11, .105), sat(k * 1.3 * (.35 + .8 * streak)));
    s.albedo = mix(vec3f(.72, .74, .77), c, bed);
    s.rough = mix(.6, .34, bed * k);
    let side = normalize(i.tan.xyz);
    s.normal = normalize(vec3f(0., 1., 0.) - side *
      (sign(x) * .55 * smoothstep(.6, .82, abs(x)) * (1. - smoothstep(.88, 1., abs(x)))) + side *
      ((streak - .5) * .35 * bed));
    s.ao = .8;
    s.alpha = rim * (.35 + .6 * k) * smoothstep(1.2, .2, age / 150. + (grain - .5) * .4);
  }
  else {
    s.albedo = vec3f(.085, .062, .042);
    s.rough = .9;
    s.alpha = k * rim * smoothstep(.25, .75, grain * .6 + streak * .5) * .75;
  }
  return s;
}
