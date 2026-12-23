#include </src/vegetation/plant.wgsl>
// Draws the ground map: (1) the ground meshes from above, (2) how many leaves every tree has dropped where, in which
// colour.
struct Rect { corner: vec2f, inv: f32, base: f32 }
@group(1) @binding(0) var<uniform> R: Rect;
@group(1) @binding(1) var<storage, read> insts: array<VegInst>;
@group(1) @binding(2) var<storage, read> types: array<VegType>;
@group(1) @binding(3) var<storage, read> species: array<VegSpecies>;
fn clip(p: vec2f, y: f32) -> vec4f {
  let u = (p - R.corner) * R.inv * 2. - 1.;
  return vec4f(u.x, -u.y, clamp(.5 + (y - R.base) / 500., 0., 1.), 1.);
}

struct G {
  @builtin(position) pos: vec4f,
  @location(0) y: f32,
  @location(1) edge: f32,
  @location(2) @interpolate(flat) mat: u32
}
@vertex fn vsGround(@location(0) pos: vec3f, @location(3) mat: u32, @location(4) extra: u32) -> G {
  return G(clip(pos.xz, pos.y), pos.y - R.base, f32(extra & 255u) * .01, mat);
}
@fragment fn fsGround(g: G) -> @location(0) vec4f {
  let grass = g.mat == MAT_GRASS;
  let road = g.mat <= MAT_ROAD_LAST;
  let soil = g.mat == MAT_SOIL;
  return vec4f(g.y, f32(grass), g.edge, select(select(select(.5, -1., soil), 1., road), 0., grass));
}

struct L {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) col: vec4f,
  @location(2) @interpolate(flat) crown: f32
}
/** x: share of this year's leaves that lie on the ground now: they come down in autumn, are raked and picked up until
 *  December, the rest rots until spring. y: how brown they have turned */
fn fallen(S: VegSpecies, seed: u32) -> vec2f {
  if (S.misc.w > .5) { return vec2f(0.); }
  let d = frame.time.w + (hash1(seed ^ 77u) - .5) * 9.;
  let on = smoothstep(S.days2.x - 4., S.days2.y, d) * (1. - .94 * smoothstep(S.days2.y - 2., S.days2.y + 20., d));
  return vec2f(max(on, .035 * smoothstep(112., 85., d)),
    max(smoothstep(S.days2.x + 8., S.days2.y + 14., d), step(d, 112.)));
}
@vertex fn vsLitter(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> L {
  let I = insts[ii];
  let T = types[I.typ & 0xffffu];
  let S = species[T.info.x];
  let r = T.dims.y * I.sr;
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  let tree = hash1(I.seed ^ 5u);
  let now = fallen(S, I.seed);
  let k = now.x * select(1.15, .5, S.misc2.x > .5);
  let c = mix(mix(S.fallA.rgb, S.fallB.rgb, clamp((tree - .5) * 1.5 + .5, .1, .9)), vec3f(.17, .11, .062), now.y * .85);
  let drift = frame.wind.xy * min(1.5, T.dims.x * I.sh * .08);
  return L(select(clip(I.pos.xz + drift + q * r * 2., I.pos.y), vec4f(2., 2., 0., 1.), I.sh <= 0.), q, vec4f(c * k, k),
    select(1., 0., S.misc2.x > .5));
}
struct LO { @location(0) litter: vec4f, @location(1) crown: f32 }
@fragment fn fsLitter(l: L) -> LO {
  let d = length(l.q);
  return LO(l.col * smoothstep(1., .35, d), l.crown * smoothstep(.55, .4, d) * .34);
}
