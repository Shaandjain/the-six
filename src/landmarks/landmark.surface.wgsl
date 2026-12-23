#include <common/material>
#include </src/landmarks/lib.wgsl>
#include </src/landmarks/a/modes.wgsl>
#include </src/landmarks/b/modes.wgsl>
#include </src/landmarks/c/modes.wgsl>
// Surface of every hand-built landmark ('world' vertices). Vertex words, filled in by src/landmarks/index.ts from the
// pack-local indices:
//   mat   bits 0-7 material, 8-17 style within the landmark, 18-24 landmark, 25-31 baked floodlight (square-root coded)
//   extra rgb8 sRGB tint (white = none), alpha = baked AO
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  let f = f32(v.mat >> 25u) / 127.;
  let lm = (v.mat >> 18u) & 127u;
  return VS(v.pos, v.pos, n, vec4f(1., 0., 0., 1.), v.uv, vec4f(f32(v.extra >> 24u) / 255., f * f, 0., 0.),
    vec4u(v.mat & 255u, u32(lmState.lm[lm].w) + ((v.mat >> 8u) & 1023u), lm, v.extra & 0xffffffu));
}
fn lmContext(i: V2F) -> LmCtx {
  var c: LmCtx;
  c.p = i.wpos;
  c.uv = i.uv;
  c.n = normalize(i.nrm);
  c.st = i.ids.y;
  c.mat = i.ids.x;
  c.lm = i.ids.z;
  c.tint = srgbToLinear(unpackColor(i.ids.w).rgb);
  c.ao = i.data.x;
  c.flood = i.data.y;
  c.dx = dpdx(i.uv);
  c.dy = dpdy(i.uv);
  c.fw = max(abs(c.dx) + abs(c.dy), vec2f(1e-4));
  // tangent frame from the uv gradient
  let a = dpdx(i.wpos);
  let b = dpdy(i.wpos);
  let s = select(-1., 1., dot(cross(a, b), c.n) > 0.);
  let pa = cross(b, c.n) * s;
  let pb = cross(c.n, a) * s;
  c.t = safeNorm(pa * c.dx.x + pb * c.dy.x);
  c.b = safeNorm(pa * c.dx.y + pb * c.dy.y);
  if (dot(c.t, c.t) < .5) { c.t = planarTangent(c.n); }
  if (dot(c.b, c.b) < .5) { c.b = cross(c.n, c.t); }
  let v = normalize(view.pos.xyz - i.wpos);
  c.v = vec3f(dot(v, c.t), dot(v, c.b), max(abs(dot(v, c.n)), .02));
  return c;
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let c = lmContext(i);
  let kind = lmStyles[c.st].ids.x;
  var s: Surface;
  switch (kind) {
    case 0u: { s = lmSolid(c); }
    case 1u: { s = lmWindows(c); }
    case 2u: { s = lmGlass(c); }
    case 3u: { s = lmLed(c); }
    case 4u: { s = lmScreen(c); }
    case 5u: { s = lmSign(c); }
    case 7u: { s = lmWater(c); }
    default: {
      if (kind >= 48u) {
        s = lmModesC(kind, c);
      } else if (kind >= 32u) {
        s = lmModesB(kind, c);
      } else if (kind >= 16u) {
        s = lmModesA(kind, c);
      } else {
        s = lmSolid(c);
      }
    }
  }
  s.ao *= c.ao;
  if (!front) { s.normal = -s.normal; }
  let fl = lmState.ch[lmStyles[c.st].ids.y >> 16u].rgb * (c.flood * lmState.lm[c.lm].y * INV_PI);
  s.emissive += s.albedo * (1. - .6 * s.metal) * fl;
#if PASS_FORWARD
  // see-through glass has no room painted behind it
  s.alpha = lmOpacity(c, s.alpha);
  if (kind == 2u) {
    s.emissive = vec3f(0.);
    s.albedo *= .3;
  }
#endif
  return s;
}
fn surfaceAlpha(i: V2F) -> f32 {
#if LM_FADE
  // cross-fade between two LODs: 1 = leaving, 2 = arriving
  let q = fract(ign(floor(i.clip.xy)) + f32(frame.frameIdx.x & 63u) * .61803399);
  let k = lmState.lm[i.ids.z].x;
  return select(0., 1., select((q < k), (q >= k), LM_FADE == 1));
#else
  let st = &lmStyles[i.ids.y];
  let g = (*st).joint;
  let fw = max(fwidth(i.uv), vec2f(1e-4));
  var a = 0.;
  if (g.x > 0.) { a = lmLine(i.uv.x, g.x, g.z, fw.x); }
  if (g.y > 0.) { a = max(a, lmLine(i.uv.y, g.y, g.z, fw.y)); }
  // pickets and mesh: coverage dithered over time, resolved by TAA
  return select(0., 1., a > fract(ign(floor(i.clip.xy)) + f32(frame.frameIdx.x & 63u) * .61803399) * .98 + .01);
#endif
}
fn surfaceHf(i: V2F) -> HfOut {
  let c = lmContext(i);
  let a = lmAverage(c);
  return HfOut(i.wpos.y, u32(lmState.lm[c.lm].z), vec4f(a, .6));
}
