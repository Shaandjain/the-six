#include <common/math>
#use frame, hfHeight, hfId, hfDeck
// One additive quad per lamp into the top-down light maps. Target 0: irradiance / PI on the ground, target 1: on a
// wall facing the lamp 3 m above the ground.
// Alpha (blended with max) carries the ground height, so that light does not climb up towers.
struct L { posR: vec4f, dirType: vec4f, color: vec4f, cone: vec4f }
@group(1) @binding(0) var<storage, read> lamps: array<L>;
@group(1) @binding(1) var<uniform> lvl: vec4u;
struct V {
  @builtin(position) p: vec4f,
  @location(0) xz: vec2f,
  @location(1) @interpolate(flat) i: u32,
  @location(2) @interpolate(flat) ground: f32
}
fn H(xz: vec2f) -> f32 {
  let o = frame.hfLevel[lvl.x];
  return textureLoad(hfHeight, vec2i(clamp((xz - o.xy) / o.z, vec2f(0.), vec2f(frame.hfInfo.x - 1.))), lvl.x, 0).r;
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> V {
  let l = lamps[i];
  let c = vec2f(f32(v & 1u), f32((v >> 1u) & 1u)) * 2. - 1.;
  let xz = l.posR.xz + c * l.posR.w;
  let q = (xz - frame.hfLevel[lvl.x].xy) * frame.hfLevel[lvl.x].w;
  var g = 1e9;
  for (var k = 0; k < 5; k++) {
    g = min(g, H(l.posR.xz + array<vec2f,
      5>(vec2f(0.), vec2f(4., 0.), vec2f(-4., 0.), vec2f(0., 4.), vec2f(0., -4.))[k]));
  }
  return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), xz, i, min(g, l.posR.y - .5));
}
// xyz direction to the lamp, w falloff incl. cone. Same model as common/lights.wgsl
fn light(l: L, p: vec3f) -> vec4f {
  let v = l.posR.xyz - p;
  let d2 = max(dot(v, v), .25);
  let d = v / sqrt(d2);
  let x = d2 / (l.posR.w * l.posR.w);
  var a = sq(sat(1. - x * x)) / d2;
  if (l.dirType.w == 1.) { a *= sq(smoothstep(l.cone.y, l.cone.x, dot(-d, l.dirType.xyz))); }
  return vec4f(d, a);
}
struct O { @location(0) ground: vec4f, @location(1) wall: vec4f }
@fragment fn fs(v: V) -> O {
  // no light from the expressway on the street below it
  let l = lamps[v.i];
  let h = H(v.xz);
  if (frame.probeInfo.y > 0.) {
    let lo = textureLoad(hfDeck, vec2i(v.p.xy), 2 * i32(lvl.x), 0).r;
    if (h < lo && l.posR.y > lo) { discard; }
  }
  let street = textureLoad(hfId, vec2i(v.p.xy), lvl.x, 0).r == 0u;
  let y = select(v.ground, h, street);
  let g = light(l, vec3f(v.xz.x, y, v.xz.y));
  let w = light(l, vec3f(v.xz.x, y + 3., v.xz.y));
  let c = l.color.rgb * INV_PI;
  return O(vec4f(c * g.w * sat(g.y) * f32(street), y), vec4f(c * w.w * length(w.xz), y));
}
