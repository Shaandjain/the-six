#if PASS_CUBE || PASS_FORWARD
#include <common/shade>
#endif
@vertex fn vs_main(v: VIn) -> V2F {
  let s = surfaceVertex(v);
  var o: V2F;
  o.clip = view.viewProj * vec4f(s.wpos, 1.);
  o.wpos = s.wpos;
  o.prevClip = view.prevViewProj * vec4f(s.prevWpos, 1.);
  o.nrm = s.nrm;
  o.tan = s.tan;
  o.uv = s.uv;
  o.data = s.data;
  o.ids = s.ids;
  return o;
}
#if PASS_GBUFFER || PASS_DECAL
fn velocityOf(i: V2F) -> vec2f {
  let c = view.viewProjNJ * vec4f(i.wpos, 1.);
  return ndcToUv(c.xy / c.w) - ndcToUv(i.prevClip.xy / i.prevClip.w);
}
@fragment fn fs_main(i: V2F, @builtin(front_facing) ff: bool) -> GBufferOut {
#if ALPHA_TEST
  if (surfaceAlpha(i) < .5) { discard; }
#endif
  let s = surfaceFragment(i, ff);
#if PASS_DECAL
  if (s.alpha < .004) { discard; }
#if DECAL_NORMAL
  let dn = vec4f(octEncode(normalize(s.normal)), 0., s.alpha * s.ao);
#else
  let dn = vec4f(0.);
#endif
  return GBufferOut(vec4f(sat3(s.albedo), s.alpha), dn, vec4f(s.rough, s.metal, 0., s.alpha * (1. - s.aux)),
    vec4f(s.emissive * s.alpha, 0.), vec4f(0.));
#else
  return encodeGBuffer(s, velocityOf(i));
#endif
}
#endif
#if PASS_SHADOW
@fragment fn fs_main(i: V2F) {
#if ALPHA_TEST
  if (surfaceAlpha(i) < .5) { discard; }
#endif
}
#endif
#if PASS_HF
@fragment fn fs_main(i: V2F, @builtin(front_facing) ff: bool) -> HfOut {
#if HF_FN
  return surfaceHf(i);
#else
  let s = surfaceFragment(i, ff);
  return HfOut(i.wpos.y, 0u, vec4f(s.albedo * (1. - s.metal * .5), s.rough));
#endif
}
#endif
#if PASS_CUBE
@fragment fn fs_main(i: V2F, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
#if ALPHA_TEST
  if (surfaceAlpha(i) < .5) { discard; }
#endif
  let s = surfaceFragment(i, ff);
  return vec4f(min(shadeSimple(i.wpos, normalize(view.pos.xyz - i.wpos), s), vec3f(6000.)), 1.);
}
#endif
#if PASS_FORWARD
@fragment fn fs_main(i: V2F, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let s = surfaceFragment(i, ff);
  return shadeForward(i.wpos, i.clip, s);
}
#endif
