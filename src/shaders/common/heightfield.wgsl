#include <common/math>
#use frame, hfSun, sampClamp
// Height clipmap lookups. Texture layout: src/gi/clipmap.ts. The tracer lives in /src/gi/trace.wgsl.
fn hfLevelFor(xz: vec2f) -> i32 {
  for (var l = 0; l < i32(frame.hfInfo.y); l++) {
    let o = frame.hfLevel[l];
    let u = (xz - o.xy) * o.w;
    if (all(u > vec2f(.004)) && all(u < vec2f(.996))) { return l; }
  }
  return -1;
}
fn hfUV(l: i32, xz: vec2f) -> vec2f {
  let o = frame.hfLevel[l];
  return (xz - o.xy) * o.w;
}
fn hfHasDecks() -> bool { return frame.probeInfo.y > 0.; }
// Sun visibility from one level: x = visibility, y = 0 when p is inside a building. The four surrounding columns vote;
// columns taller than p
// belong to the wall p stands on, not to the air in front of it, so they are left out. That is what keeps sunlit walls
// free of self-shadowing.
fn hfSunLevel(p: vec3f, l: i32) -> vec2f {
  let n = frame.hfInfo.x;
  let q = hfUV(l, p.xz) * n - .5;
  let i = floor(q);
  let f = q - i;
  let uv = (i + 1.) / n;
  let w = vec4f(1. - f.x, f.x, f.x, 1. - f.x) * vec4f(f.y, f.y, 1. - f.y, 1. - f.y) *
    vec4f(textureGather(2, hfSun, sampClamp, uv, l) < vec4f(p.y + .3));
  let sum = dot(w, vec4f(1.));
  if (sum < 1e-4) { return vec2f(0.); }
  // penumbra as a height interval: distance to the occluder times the sun's angular size, plus the height a shadow
  // edge moves across half a texel
  let S = frame.sunDir;
  let tan2 = S.y * S.y / max(1. - S.y * S.y, 1e-4);
  let k = S.w * (1. + tan2);
  let e = .05 + .3 * frame.hfLevel[l].z * min(sqrt(tan2), 4.);
  let soft = textureGather(1, hfSun, sampClamp, uv, l) * k + e;
  let h = textureGather(0, hfSun, sampClamp, uv, l);
  var v = smoothstep(h - soft, h + soft, vec4f(p.y));
  if (hfHasDecks()) {
    let D = l + i32(frame.hfInfo.y);
    let lo = textureGather(0, hfSun, sampClamp, uv, D);
    let hi = textureGather(1, hfSun, sampClamp, uv, D);
    v *= 1. - smoothstep(lo - e, lo + e, vec4f(p.y)) * (1. - smoothstep(hi - e, hi + e, vec4f(p.y)));
  }
  return vec2f(dot(v, w) / sum, 1.);
}
// Sun visibility of any point in the city. Offset p off its surface by about 0.4 m first. Blends into the next level
// near the border so no seam shows.
fn sunHeightVisibility(p: vec3f) -> f32 {
  let l = hfLevelFor(p.xz);
  if (l < 0) { return 1.; }
  let a = hfSunLevel(p, l);
  if (l + 1 >= i32(frame.hfInfo.y)) { return a.x; }
  let u = abs(hfUV(l, p.xz) - .5);
  let b = smoothstep(.44, .495, max(u.x, u.y));
  if (b <= 0. && a.y > 0.) { return a.x; }
  let c = hfSunLevel(p, l + 1);
  return mix(a.x, c.x, max(b, 1. - a.y));
}
