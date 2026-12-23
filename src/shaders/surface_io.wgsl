#include <common/gbuffer>
#include <common/view>
// ---- contract between a surface file and the engine -----------------------------------------------------------
// A surface file defines:   struct VIn {...}           (attributes; plus
// @builtin(instance_index)/@builtin(vertex_index) if needed)
// fn surfaceVertex(v: VIn) -> VS
// fn surfaceFragment(i: V2F, front: bool) -> Surface
//   optional (alphaTest)    fn surfaceAlpha(i: V2F) -> f32
//   optional (hfFn)         fn surfaceHf(i: V2F) -> HfOut        id 0 = ground, building index + 1 for buildings
//   decal pass: albedo blends by alpha, rough and metal by alpha * (1 - aux), with decalNormal the normal by alpha * ao
// params.x = view kind: 0 main, 1 shadow, 2 height clipmap, 3 env cube
struct View { viewProj: mat4x4f, prevViewProj: mat4x4f, viewProjNJ: mat4x4f, pos: vec4f, params: vec4f }
@group(1) @binding(0) var<uniform> view: View;
struct VS { wpos: vec3f, prevWpos: vec3f, nrm: vec3f, tan: vec4f, uv: vec2f, data: vec4f, ids: vec4u }
struct V2F {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) prevClip: vec4f,
  @location(2) nrm: vec3f,
  @location(3) tan: vec4f,
  @location(4) uv: vec2f,
  @location(5) data: vec4f,
  @location(6) @interpolate(flat) ids: vec4u,
}
struct HfOut { @location(0) height: f32, @location(1) id: u32, @location(2) albedo: vec4f }
#if INSTANCED
struct Instance { m0: vec4f, m1: vec4f, m2: vec4f, tint: u32, seed: u32, flags: u32, prev: u32 }
struct Xf { m0: vec4f, m1: vec4f, m2: vec4f }
@group(2) @binding(0) var<storage, read> instances: array<Instance>;
@group(2) @binding(1) var<storage, read> visibleIds: array<u32>;
@group(2) @binding(2) var<storage, read> prevXf: array<Xf>;
fn getInstance(ii: u32) -> Instance { return instances[visibleIds[ii]]; }
fn instPoint(n: Instance, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.);
  return vec3f(dot(n.m0, q), dot(n.m1, q), dot(n.m2, q));
}
fn instPrevPoint(n: Instance, p: vec3f) -> vec3f {
  if (n.prev == 0xffffffffu) { return instPoint(n, p); }
  let x = prevXf[n.prev];
  let q = vec4f(p, 1.);
  return vec3f(dot(x.m0, q), dot(x.m1, q), dot(x.m2, q));
}
fn instDir(n: Instance, d: vec3f) -> vec3f {
  return vec3f(dot(n.m0.xyz, d), dot(n.m1.xyz, d), dot(n.m2.xyz, d));
}
fn instNormal(n: Instance, d: vec3f) -> vec3f {  // correct under non-uniform scale: columns divided by squared scale
  let c0 = vec3f(n.m0.x, n.m1.x, n.m2.x);
  let c1 = vec3f(n.m0.y, n.m1.y, n.m2.y);
  let c2 = vec3f(n.m0.z, n.m1.z, n.m2.z);
  return normalize(c0 * d.x / dot(c0, c0) + c1 * d.y / dot(c1, c1) + c2 * d.z / dot(c2, c2));
}
fn instOrigin(n: Instance) -> vec3f { return vec3f(n.m0.w, n.m1.w, n.m2.w); }
#endif
