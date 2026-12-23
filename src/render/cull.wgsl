struct Instance { m0: vec4f, m1: vec4f, m2: vec4f, tint: u32, seed: u32, flags: u32, prev: u32 }
struct Job { first: u32, count: u32, typ: u32, pad: u32 }
struct TypeInfo { sphere: vec4f, first: u32, num: u32, a: u32, b: u32 }
struct Batch { minD: f32, maxD: f32, mask: u32, arg: u32 }
struct CullView { planes: array<vec4f, 6>, pos: vec4f }
struct Params { numViews: u32, stride: u32, lodScale: f32, pad: f32, views: array<CullView, 6> }
@group(0) @binding(0) var<storage, read> instances: array<Instance>;
@group(0) @binding(1) var<storage, read> jobs: array<Job>;
@group(0) @binding(2) var<storage, read> types: array<TypeInfo>;
@group(0) @binding(3) var<storage, read> batches: array<Batch>;
@group(0) @binding(4) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> visible: array<u32>;
@group(0) @binding(6) var<uniform> P: Params;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = jobs[wg.x];
  if (li >= j.count) { return; }
  let ii = j.first + li;
  let n = instances[ii];
  if ((n.flags & 1u) != 0u) { return; }
  let t = types[j.typ];
  let c4 = vec4f(t.sphere.xyz, 1.);
  let c = vec3f(dot(n.m0, c4), dot(n.m1, c4), dot(n.m2, c4));
  let sc = max(length(vec3f(n.m0.x, n.m1.x, n.m2.x)),
    max(length(vec3f(n.m0.y, n.m1.y, n.m2.y)), length(vec3f(n.m0.z, n.m1.z, n.m2.z))));
  let r = t.sphere.w * sc;
  let d = max(0., distance(c, P.views[0].pos.xyz) - r * .5) * P.lodScale;
  for (var v = 0u; v < P.numViews; v++) {
    var ok = d < P.views[v].pos.w;
    for (var k = 0u; k < 6u; k++) {
      let pl = P.views[v].planes[k];
      if (dot(pl.xyz, c) + pl.w < -r) {
        ok = false;
        break;
      }
    }
    if (!ok) { continue; }
    for (var b = 0u; b < t.num; b++) {
      let B = batches[t.first + b];
      if (((B.mask >> v) & 1u) == 0u || d < B.minD || d >= B.maxD) { continue; }
      let a = (v * P.stride + B.arg) * 5u;
      let slot = atomicAdd(&args[a + 1u], 1u);
      visible[atomicLoad(&args[a + 4u]) + slot] = ii;
    }
  }
}
