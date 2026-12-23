#include </src/reflections/rf.wgsl>
#include <common/view>
#use sampClamp
// What the rays around a spot have found, summed up over blocks of 4x4 rays and, fading, over the last frames. The few
// rays of one pixel nearly always miss a small bright sign, so they cannot tell
// whether a bright history is still true: these can. Layer 0: mean brightness, its root mean square, mean 1 /
// distance, layer 1: mean colour, all times layer 0 alpha = share of the 16 rays that were traced.
@group(1) @binding(1) var tRad: texture_2d<f32>;
@group(1) @binding(2) var tDepth: texture_depth_2d;
@group(1) @binding(3) var tOld: texture_2d_array<f32>;
@group(1) @binding(4) var oStat: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oStat);
  if (any(g.xy >= n)) { return; }
  var s = vec4f(0.);
  var c3 = vec3f(0.);
  for (var i = 0u; i < 16u; i++) {
    let p = g.xy * 4u + vec2u(i & 3u, i >> 2u);
    if (any(p >= U.size.xy)) { continue; }
    let c = textureLoad(tRad, p, 0);
    if (c.a == 0.) { continue; }
    let L = c.rgb * min(1., 2000. / max(bright(c.rgb), 1e-3));
    let y = bright(L);
    s += vec4f(y, y * y, 1. / (abs(c.a) + .05), 1.) / 16.;
    c3 += L / 16.;
  }
  // the same reflection one frame ago
  if (U.size.w == 0u && s.w > 0.) {
    let uv = min((vec2f(g.xy) + .5) * 8. * frame.renderSize.zw, vec2f(.999));
    let P = rayAt(uv) * min(linearDepth(textureLoad(tDepth, vec2u(uv * frame.renderSize.xy), 0)), 1e4);
    let q = projectPrev(frame.camPos.xyz + P + normalize(P) * (s.w / s.z)).xy;
    if (all(q > vec2f(0.)) && all(q < vec2f(1.))) {
      let at = q * frame.renderSize.xy / (8. * vec2f(n));
      let o = textureSampleLevel(tOld, sampClamp, at, 0, 0.);
      if (o.w > 0.) {
        s = mix(vec4f(o.x, o.y * o.y / o.w, o.z, o.w), s, .2);
        c3 = mix(textureSampleLevel(tOld, sampClamp, at, 1, 0.).rgb, c3, .2);
      }
    }
  }
  textureStore(oStat, g.xy, 0, vec4f(s.x, sqrt(s.y * s.w), s.z, s.w));
  textureStore(oStat, g.xy, 1, vec4f(c3, 0.));
}
