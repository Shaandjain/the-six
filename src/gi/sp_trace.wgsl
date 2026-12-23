#include </src/gi/sp.wgsl>
#include <common/view>
#include <common/noise>
#if PLACE
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@group(1) @binding(3) var oGeo: texture_storage_2d<rgba32uint, write>;
@group(1) @binding(4) var tVel: texture_2d<f32>;
@group(1) @binding(5) var hGeo: texture_2d<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= U.grid.xy)) { return; }
  let px = min(g.xy * U.grid.z + vec2u(U.jit.xy), vec2u(frame.renderSize.xy) - 1u);
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) {
    textureStore(oGeo, g.xy, vec4u(0u));
    return;
  }
  let uv = (vec2f(px) + .5) * frame.renderSize.zw;
  let p = worldFromDepth(uv, z);
  let n = octDecode(textureLoad(tNrm, px, 0).xy);
  var age = 0.;
  // How much light does this spot already have? Settled probes make do with half the rays (spHalf).
  if (U.k.z == 0.) {
    let q = vec2i(round(((uv - textureLoad(tVel, px, 0).xy) * frame.renderSize.xy - .5 - U.jit.zw) / U.k.w));
    if (all(q >= vec2i(0)) && all(q < vec2i(U.grid.xy))) {
      let H = spUnpack(textureLoad(hGeo, q, 0));
      if (spWeight(p, n, distance(p, frame.camPos.xyz), H) > .3) { age = H.age; }
    }
  }
  textureStore(oGeo, g.xy, spPack(p, n, age));
}
#else
#include </src/gi/hit.wgsl>
@group(1) @binding(1) var tGeo: texture_2d<u32>;
@group(1) @binding(2) var oRad: texture_storage_2d<rgba16float, write>;
// One direction stratum per workgroup layer: the 32 rays of a SIMD group start next to each other and point the same
// way, which halves the cost of tracing.
@compute @workgroup_size(8, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= U.grid.xy)) { return; }
  let s = spUnpack(textureLoad(tGeo, g.xy, 0));
  let k = vec2u(g.z & 7u, g.z >> 3u);
  let at = g.xy + k * U.grid.xy;
  if (!s.ok || spHalf(s.age, k)) { return; }
  let d = eqOctDir((vec2f(k) + blue4(g.xy, g.z).xy) / 8.);
  if (dot(d, s.n) <= 0.) {
    textureStore(oRad, at, vec4f(0., 0., 0., -1.));
    return;
  }
  let o = hfOpen(hfStart(s.p, s.n), s.n);
  let h = hfTrace(o.xyz, d, 3000., 160., 0);
  textureStore(oRad, at, vec4f(min(hfGather(o.xyz, d, h) * o.w, vec3f(6e4)), h.t));
}
#endif
