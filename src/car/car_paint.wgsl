// Lacquer, metal flakes, woven carbon, honeycomb. All detail is drawn from positions in car space, so it stays put
// while the car moves.
#include </src/car/car_common.wgsl>
#include <common/brdf>
#include <common/shadow>
#include <common/probes>
#include <common/view>

/** what single points and threads need to know about the sun: its light on this spot, shadow included */
fn sunOn(wpos: vec3f, N: vec3f, clip: vec4f) -> vec3f {
  let nl = dot(N, frame.sunDir.xyz);
  if (nl <= 0.) { return vec3f(0.); }
  return frame.sunColor.rgb * nl * sunShadow(wpos, N, linearDepth(clip.z), vec2f(ign(clip.xy), .61)) * cloudSun(wpos);
}

/** Slopes of the lacquer's waves: 3 to 9 mm long and less than a fifth of a degree steep. Each length leaves before a
 *  pixel can no longer hold it. */
fn peel(q0: vec2f, px: f32) -> vec2f {
  const W = array<vec4f, 6>(vec4f(611., 336., .3, .0091), vec4f(-402., 798., 1.7, .0071),
    vec4f(1090., -205., 4.1, .0056), vec4f(745., 1108., 2.6, .0047), vec4f(-1498., 602., 5.2, .0039),
    vec4f(355., -1930., .9, .0032));
  let q = q0 + .0035 * vec2f(vnoise(q0 * 38., 3u), vnoise(q0 * 38. + 19., 4u));
  var o = vec2f(0.);
  for (var i = 0; i < 6; i++) {
    let w = W[i];
    o += normalize(w.xy) * cos(dot(q, w.xy) + w.z) * (.0013 * smoothstep(.42, .16, px / w.w));
  }
  return o;
}

/** Metal flakes under the lacquer. A square metre holds FLAKES mirrors of 30 microns, each with a tilt of its own. How many of those under one pixel throw the sun into the eye is a matter of chance: a handful close by, which sparkles, thousands
 *  far away, which is an even sheen. Returns that number divided by its mean. p: share of all flakes that mirror the sun just now. */
const FLAKES = 1.6e8;
fn flakeLuck(q: vec2f, px: f32, p: f32, turn: u32) -> f32 {
  let l = max(log2(px * 1.3 / .0002), 0.);
  let l0 = floor(l);
  var o = 0.;
  for (var k = 0; k < 2; k++) {  // two grids of cells about a pixel wide, blended so that none of them pops in
    let c = .0002 * exp2(l0 + f32(k));
    let n = max(FLAKES * c * c * p, 1e-6);
    let u = hash2f(hashI2(vec2i(floor(q / c)), 401u + u32(l0) + u32(k)), turn);
    let few = floor(n + u.x);
    let many = max(0., n + sqrt(n) * 1.41421 * (u.x + u.y - 1.) * 1.7320508);
    o += select(few, many, n > 2.) / n * select(1. - fract(l), fract(l), k == 1);
  }
  return o;
}

/** solid or metallic lacquer. flake 0 = solid */
fn lacquer(s: ptr<function, Surface>, k: Skin, base: vec3f, edge: vec3f, flake: f32, V: vec3f, wpos: vec3f,
  clip: vec4f) {
  // pigment lies in the lacquer: no surface of its own that could shine
  let N = (*s).normal;
  let nv = sat(dot(N, V));
  (*s).model = M_CARPAINT;
  (*s).albedo = mix(base, edge, sq(1. - nv) * .8);
  (*s).metal = flake * .78;
  (*s).rough = mix(.92, .37, sqrt(flake));
  if (flake > .02 && k.px < .012) {  // sparkle on top of the even sheen that the lighting pass draws
    let L = frame.sunDir.xyz;
    let H = normalize(V + L);
    let nh = sat(dot(N, H));
    let a = sq((*s).rough);
    let D = D_GGX(nh, a);
    let p = D * 1.7e-5 / max(dot(V, H), .1);
    if (p > 2e-6 && dot(N, L) > 0.) {
      let h = toCar(H);
      let luck = flakeLuck(k.q, k.px, p, u32(i32(h.x * 90.) + 512) * 1024u + u32(i32(h.z * 90.) + 512));
      let sheen = D * V_Smith(nv + 1e-3, dot(N, L), a) * (*s).albedo;
      (*s).emissive += min(sunOn(wpos, N, clip) * sheen * max(luck - 1., 0.) * flake * .55 *
        smoothstep(.012, .006, k.px), vec3f(4000.));
    }
  }
  if (k.px < .0045) { (*s).normal = tilt(N, k, peel(k.q, k.px)); }
}

/** 2x2 twill of 2 mm tows under clear lacquer. A tow is a bundle of threads and mirrors like brushed metal: only what
 *  lies on the cone about its direction. That is why the two directions swap light and dark when one walks past. */
fn carbon(s: ptr<function, Surface>, k: Skin, q: vec2f, V: vec3f, wpos: vec3f, clip: vec4f, gloss: f32) {
  // over two, under two, one step further in every row
  let N = (*s).normal;
  let w = .0021;
  let c = q / w;
  let id = vec2i(floor(c));
  let f = fract(c) - .5;
  let at = (id.x + id.y) & 3;
  let up = at < 2;
  let along = select(f32(at) - 2. + f.x + .5, f32(at) + f.y + .5, up) - 1.;
  let across = select(f.y, f.x, up);
  let near = smoothstep(.75, .32, k.px / w);
  let T = toWorld(select(k.u, k.v, up));
  let B = toWorld(select(k.v, k.u, up));
  let t = normalize(T - N * (dot(T, N) + along * .20 * near));
  let n1 = normalize(N + (B - N * dot(B, N)) * across * .55 * near);
  let n = normalize(n1 - t * dot(n1, t));
  let vt = dot(V, t);
  let mirror = normalize(n * sqrt(max(1. - vt * vt, 1e-4)) - t * vt);
  let hue = vec3f(.94, .98, 1.05);
  let edge = mix(1., smoothstep(.5, .40, abs(across)) * (1. - .35 * sq(along)), near);
  var g = probeIrradiance(wpos, normalize(mix(N, mirror, .35 + .65 * near))) * .085;
  let sun = sunOn(wpos, N, clip);
  if (maxc(sun) > 0.) {
    let H = normalize(V + frame.sunDir.xyz);
    g += sun * (.055 * exp(-sq(dot(H, t) / .13)) * near + .016 * exp(-sq((1. - dot(H, N)) / .05)) * (1. - near));
  }
  (*s).model = select(M_STANDARD, M_CARPAINT, gloss > .5);
  (*s).albedo = vec3f(.013) * edge;
  (*s).metal = 0.;
  (*s).rough = select(.42, .92, gloss > .5);
  (*s).emissive += g * hue * edge * (*s).ao * select(.8, 1., gloss > .5);
}

/** distance to the border of hexagons that are 1 wide: 0 in the middle, .5 on the border */
fn hexEdge(p: vec2f) -> f32 {
  let r = vec2f(1., 1.7320508);
  let a = (fract(p / r) - .5) * r;
  let b = (fract(p / r + .5) - .5) * r;
  let g = abs(select(b, a, dot(a, a) < dot(b, b)));
  return max(g.x, dot(g, vec2f(.5, .8660254)));
}
/** Black honeycomb grille, 8.5 mm cells 7 mm deep. The walls inside each cell show when one looks at it from the side. */
fn honeycomb(s: ptr<function, Surface>, k: Skin, V: vec3f) {
  let c = .0085;
  let v = toCar(V);
  let into = vec2f(dot(v, k.u), dot(v, k.v)) / max(abs(dot(v, cross(k.u, k.v))), .15);
  let e = k.px / c;
  let web = smoothstep(.405 - e * .5, .405 + e * .5, hexEdge(k.q / c));
  var wall = 0.;
  for (var i = 1; i <= 3; i++) {
    let z = f32(i) / 3.;
    wall = max(wall, smoothstep(.40, .44, hexEdge((k.q - into * z * .007) / c)) * (1. - .75 * z));
  }
  let far = smoothstep(.22, .6, e);
  let o = mix(max(web, wall * .45), .30, far);
  (*s).albedo = vec3f(.0025) + vec3f(.020) * o;
  (*s).rough = mix(.8, .45, web * (1. - far));
  (*s).ao *= mix(.25, 1., o);
}
