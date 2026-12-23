#include </src/reflections/rf.wgsl>
#include <common/view>
#include <common/noise>
// Inputs and the ray itself, shared by the real-time trace and the brute-force reference.
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@group(1) @binding(3) var tMat: texture_2d<f32>;
@group(1) @binding(4) var tVel: texture_2d<f32>;
@group(1) @binding(5) var tHzb: texture_2d<f32>;
@group(1) @binding(6) var tLast: texture_2d<f32>;  // last frame, resolved
@group(1) @binding(7) var tGi: texture_2d<f32>;  // giDiffuse
@group(1) @binding(8) var tSoft: texture_2d<f32>;  // soft copies of tLast, see soft.wgsl
@group(1) @binding(9) var<storage, read> boxGrid: BoxGrid;
#include </src/reflections/screen.wgsl>
#include </src/reflections/world.wgsl>
#include </src/reflections/rough.wgsl>
struct Px { p: vec3f, w: f32, N: vec3f, r: f32, V: vec3f, model: u32 }
fn pixel(px: vec2u, z: f32) -> Px {
  let m = textureLoad(tMat, px, 0);
  let model = u32(m.b * 255. + .5);
  let ray = rayAt(uvOf(px));
  let w = linearDepth(z);
  let V = -normalize(ray);
  return Px(frame.camPos.xyz + ray * w, w, facing(octDecode(textureLoad(tNrm, px, 0).xy), V),
    select(max(m.r, .02), COAT, model == M_CARPAINT), V, model);
}
struct Dir { d: vec3f, pdf: f32 }  // pdf 0: below the surface
fn sampleLobe(s: Px, at: vec2f) -> Dir {
  let u = at;
  let a = s.r * s.r;
  let B = basis(s.N);
  let Vt = s.V * B;
  var H = vec3f(0., 0., 1.);
  if (a > .0008) { H = sampleVNDF(u, Vt, a); }
  // what would go into the road bounces once more off its own ripples
  var d = reflect(-s.V, B * H);
  if (s.model == M_WETROAD) { d.y = abs(d.y); }
  return Dir(d, select(0., pdfVNDF(H.z, max(Vt.z, 1e-3), a), dot(d, s.N) > 0.));
}
fn seen(s: Px, r: Dir, uv: vec2f, t: f32) -> vec3f {
#if !REF
  // small radius of the cone that one of some 24 rays stands for: seen at a low angle, a lobe is much taller than wide
  let cone = sqrt(.013 / r.pdf * clamp(dot(s.N, s.V), .05, 1.));
  let px = cone * t / max(s.w + dot(r.d, frame.camFwd.xyz) * t, .1) * frame.outputSize.y * .5 / frame.camFwd.w;
  if (px > 2. && s.r > .06) {
    let c = textureSampleLevel(tSoft, sampClamp, uv, log2(px * .5));
    if (c.a > .01) { return c.rgb / c.a; }
  }
#endif
  let L = textureSampleLevel(tLast, sampClamp, uv, 0.).rgb;
  return L * min(1., select(U.glow.x, 6e4, s.r < .1) / max(maxc(L), 1e-3));
}
fn hurry(r: f32) -> f32 { return smoothstep(.12, .3, r); }  // what rays of rough surfaces find is averaged anyway
// L: rgb radiance, a distance: > 0 seen on screen, < 0 found in the world, 0 nothing found yet. free: that far nothing
// is in the way
struct Found { L: vec4f, free: f32 }
fn onScreen(s: Px, r: Dir) -> Found {
#if NO_SCREEN
  let h = SHit(false, vec2f(0.), 0.);
#else
  let h = screenTrace(s.p, r.d, U.lim.w, i32(U.lim.z * (1. - .5 * hurry(s.r))));
#endif
  if (h.hit && U.size.w == 0u) {
    let q = min(vec2u(h.uv * frame.renderSize.xy), vec2u(frame.renderSize.xy) - 1u);
    let last = h.uv - textureLoad(tVel, q, 0).xy;
    if (all(last > vec2f(0.)) && all(last < vec2f(1.))) {
      return Found(vec4f(seen(s, r, last, h.t), h.t), h.t);
    }
  }
  if (s.model == M_CARPAINT && onCubeCar(s.p)) {
    let e = envTrace(s.p, r.d);
    return Found(vec4f(textureSampleLevel(envCube, sampClamp, e.xyz, 0.).rgb, -min(e.w, SKY_T * .5)), 0.);
  }
  return Found(vec4f(0.), h.t);
}
fn offScreen(s: Px, d: vec3f, free: f32) -> vec4f {
#if NO_WORLD
  return vec4f(0., 0., 0., -10.);
#else
  let far = free > 2. * hfTexel(s.p);
  let w = worldTrace(select(hfStart(s.p, s.N), s.p + d * free, far), d, hurry(s.r));
  return vec4f(w.L, -min(w.t + select(0., free, far), SKY_T));
#endif
}
fn taken(s: Px, L: vec4f) -> vec4f { return L; }
fn shoot(s: Px, r: Dir) -> vec4f {
  let f = onScreen(s, r);
  if (f.L.a != 0.) { return taken(s, f.L); }
  return taken(s, offScreen(s, r.d, f.free));
}
