#include </src/gi/hit.wgsl>
#include </src/reflections/boxgrid.wgsl>
#include </src/reflections/env.wgsl>
#include </src/reflections/air.wgsl>
// What a ray finds outside the screen: moving boxes, then the height clipmap, then the sky. Where the environment cube
// sees the same spot it lends its picture, which has windows, signs and lamps.
struct WHit { L: vec3f, t: f32 }
fn boxRadiance(o: vec3f, d: vec3f, b: BoxHit) -> vec3f {
  let q = o + d * b.t;
  let B = boxes[b.i];
  let nl = sat(dot(b.n, frame.sunDir.xyz));
  var E = probeIrradiance(q, b.n);
  if (nl > 0. && frame.sunColor.y > 0.) {
    E += frame.sunColor.rgb * (nl * INV_PI * sunHeightVisibility(q + b.n * .3));
  }
  return B.color.rgb * E + vec3f(B.color.w) + .05 * probeIrradiance(q, reflect(d, b.n));
}
fn skyHit(o: vec3f, d: vec3f, lod: f32) -> WHit {
  let c = hfCrowns(o, d, 1e3);
  return WHit(skyRadiance(d, lod) * c.a + c.rgb, select(SKY_T, 30., c.a < .98));
}
fn worldTrace(o: vec3f, d: vec3f, haste: f32) -> WHit {  // haste 0-1: take longer steps, look less closely
  let h = hfTrace(o, d, U.lim.w, mix(96., 24., haste), 0);
  let b = boxTrace(o, d, min(h.t, 60.));
  let skyLod = 2. * haste;
#if NO_SHADE
  if (h.kind != HF_MISS || b.i >= 0) { return WHit(vec3f(1.), min(h.t, b.t)); }
#endif
  if (b.i >= 0) { return WHit(boxRadiance(o, d, b), b.t); }
  // top > 0: ran out of steps along a wall, that is no sky
  if (h.kind == HF_MISS) {
    if (h.top > 0.) { return WHit(probeIrradiance(o + d * h.top, d), h.top); }
    return skyHit(o, d, skyLod);
  }
  let e = envAt(o + d * h.t, 0.);
  if (e.a > .99) { return WHit(e.rgb, h.t); }
  return WHit(mix(throughAir(hfRadiance(o, d, h, skyLod), d, h.t), e.rgb, e.a), h.t);
}
