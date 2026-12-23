// Far plants: one quad that blends the three nearest of the 36 baked views, shifted by their depth. Leaves, wood,
// season and colour are put together here.
#include </src/vegetation/plant.wgsl>
#include </src/vegetation/impostor.wgsl>
@group(3) @binding(0) var<storage, read> insts: array<VegInst>;
@group(3) @binding(1) var<storage, read> visible: array<VegDraw>;
@group(3) @binding(2) var<storage, read> types: array<VegType>;
@group(3) @binding(3) var<storage, read> species: array<VegSpecies>;
@group(3) @binding(4) var tCov: texture_2d_array<f32>;  // leaf, wood coverage
@group(3) @binding(5) var tNrm: texture_2d_array<f32>;
@group(3) @binding(6) var tAux: texture_2d_array<f32>;  // depth, ambient visibility
@group(3) @binding(7) var sVeg: sampler;
#if PASS_GBUFFER
#include <common/heightfield>
#endif
// brightness of a sunlit patch of crown against a wall that faces the sun: leaves point everywhere and shade each
// other. Matches the leaf cards at the hand-over
const SUNLIT = .37;
const FAR = 1. / 260.;  // 1 / distance from which a pixel looks at one of the three views only
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }

fn surfaceVertex(v: VIn) -> VS {
  // e.w.x: trees that stand in for their neighbours are wider
  let e = visible[v.ii];
  let I = insts[e.x];
  let T = types[I.typ & 0xffffu];
  let sc = vec2f(sin(I.yaw), cos(I.yaw));
  let S3 = vec3f(I.sr, I.sh, I.sr) * vec3f(unpack2x16float(e.w).x, 1., 1.).xyx;
  let c = I.pos + yawRot(T.sphere.xyz * S3, sc);
  let R = T.sphere.w;
#if PASS_SHADOW
  // the trunks of nearer trees cast their own shadow. This picture stands behind the crown, its trunk would throw a
  // hard line across the real one
  let V = frame.sunDir.xyz;
  let noTrunk = (e.y & 1u) == 1u;
#else
  let V = normalize(view.pos.xyz - c);
  let noTrunk = false;
#endif
  // the view direction in the space the plant was baked in; the quad hugs the plant, because its bounding sphere is
  // mostly air
  var vl = yawRot(V, vec2f(-sc.x, sc.y)) / S3;
  vl.y = max(vl.y, 0.);
  vl = normalize(vl);
  let q = vec2f(f32(v.vi & 1u), f32(v.vi >> 1u));
  let right = impRight(vl);
  let up = cross(vl, right);
  let fit = unpack4x8unorm(T.info.y);
  let tilt = length(up.xz) * fit.y * .9;
  let k0 = up.y / R;
  var lo = (fit.z * T.dims.x - T.sphere.y) * k0 - tilt;
  if (!noTrunk) { lo = min(lo, (-.02 * T.dims.x - T.sphere.y) * k0 - T.dims.w / R); }
  let p = right * ((q.x * 2. - 1.) * fit.y) + up *
    clamp(mix(lo, (T.dims.x * 1.03 - T.sphere.y) * k0 + tilt, q.y), -1., 1.);
  let g = impGrid(vl);
  let b = min(floor(g), vec2f(IMP_N - 2.));
  let f = g - b;
  let hi = f.x > f.y;
  let side = select(vec2f(0., 1.), vec2f(1., 0.), hi);
  var uvs: array<vec2f, 3>;
  var ks: array<u32, 3>;
  for (var k = 0; k < 3; k++) {
    let d = impDir(b + select(select(vec2f(1.), side, k == 1), vec2f(0.), k == 0));
    let r = impRight(d);
    let u = cross(d, r);
    let dv = dot(vl, d);
    let h = p - vl * (dot(p, d) / dv);
    uvs[k] = vec2f(dot(h, r), dot(h, u));
    ks[k] = pack2x16float(vec2f(dot(vl, r), dot(vl, u)) / dv);
  }
  var o: VS;
  o.wpos = c + yawRot(p * R * S3, sc);
  let ext = R * min(I.sr, I.sh);
  let cells = (u32(b.x) << 20u) | (u32(b.y) << 23u) | (select(0u, 1u, hi) << 26u);
  let two = select(vec2f(f.y - f.x, f.x), vec2f(f.x - f.y, f.y), hi);
  o.nrm = vl;
  o.uv = uvs[0];
  o.data = vec4f(uvs[1], uvs[2]);
  // the quad stands at the near side of the crown (for the sun: behind its far side, but above the ground), so that a
  // crown does not shade itself through the shadow map
#if PASS_SHADOW
  // everything the fragment needs travels with the vertex; its mip level follows from the size of a shadow texel
  o.wpos -= V * clamp((T.sphere.y * I.sh - ext * .55 * sqrt(1. - V.y * V.y)) / max(V.y, .05) * .9, 0., ext * 1.1);
  o.prevWpos = o.wpos;
  let ss = unpack4x8unorm(e.z);
  let metre = length(vec3f(view.viewProj[0].x, view.viewProj[1].x, view.viewProj[2].x)) * 1024.;
  o.tan = vec4f((T.dims.z * 1.1 - T.sphere.y) / R, two, R * I.sr);
  o.ids = vec4u((T.info.y & 255u) | (u32(noTrunk) << 8u) | cells, I.seed, bitcast<u32>(log2(48. / (R * I.sr * metre))),
    bitcast<u32>(min(ss.x * 1.02, ss.z)));
#else
  let away = view.pos.xyz - o.wpos;
  o.wpos += away * min(.5, ext * .82 / length(away));
  o.prevWpos = o.wpos;
  o.tan = vec4f(1., two, 0.);
  o.ids = vec4u(ks[0], ks[1], ks[2], v.ii | cells);
#if PASS_GBUFFER
  o.tan.x = sunHeightVisibility(c + vec3f(0., T.dims.x * I.sh * .25, 0.));
#endif
#endif
  return o;
}

struct Tap { uv: array<vec2f, 3>, w: vec3f }
var<private> gTap: Tap;
var<private> gLeaf: f32;
var<private> gDepth: f32;
var<private> gAo: f32;
/** leaves drop out one by one: what is left covers 1 - exp(-share * optical depth) */
fn thin(c: f32, share: f32) -> f32 {
  return select(1. - pow(1. - min(c, .985), share * 1.05), 0., share <= 0.);
}
fn surfaceAlpha(i: V2F) -> f32 {
  let w = vec3f(1. - i.tan.y - i.tan.z, i.tan.yz);
  let P = array<vec2f, 3>(i.uv, i.data.xy, i.data.zw);
#if PASS_SHADOW
  let at = i.ids.x;
  let layer = at & 255u;
  let share = bitcast<f32>(i.ids.w);
#else
  let at = i.ids.w;
  let e = visible[at & 0xfffffu];
  let layer = types[insts[e.x].typ & 0xffffu].info.y & 255u;
  let ss = unpack4x8unorm(e.z);
  let share = min(ss.x * 1.02, ss.z);
#endif
  let b = vec2f(f32((at >> 20u) & 7u), f32((at >> 23u) & 7u));
  let C = array<vec2f, 3>(b, b + select(vec2f(0., 1.), vec2f(1., 0.), ((at >> 26u) & 1u) == 1u), b + 1.);
#if PASS_SHADOW
  // One tap does for a shadow: every leaf-sized cell of the crown takes its piece from one of the three views. The
  // holes come in clumps, and the width of the sun blurs both into dapples.
  let m = i.uv * i.tan.w;
  let lv = bitcast<f32>(i.ids.z);
  let h = unpack4x8unorm(hashI2(vec2i(floor(m * 9. + sin(m.yx * 17.) * .45)), i.ids.y));
  let k = select(select(2, 1, h.x < w.x + w.y), 0, h.x < w.x);
  let uv = impTexel(C[k], P[k]);
  let q = textureSampleLevel(tCov, sVeg, uv, layer, lv).rg;
  var wood = q.y;
  if (((at >> 8u) & 1u) == 1u) {
    let d = normalize(i.nrm);
    let z = textureSampleLevel(tAux, sVeg, uv, layer, lv).r;
    if (length(d.xz) * i.uv.y + d.y * (z * 2. - 1.) < i.tan.x) { wood = 0.; }
  }
  let clump = unpack4x8unorm(hashI2(vec2i(floor(m * 2.1 + sin(m.yx * 4.3) * .35)), i.ids.y ^ 7u)).x;
  let leaf = thin(q.x, share * mix(.3, 1.7, clump));
  return 1. - (1. - leaf) * (1. - wood) - (select(ign(floor(i.clip.xy)), h.y, share > .3) * .85 + .05) + .5;
#else
  // far away and in woods the dither picks one view per pixel; the average over pixels and frames is the same blend
  var u = w;
  if (i.clip.w < FAR || (e.w >> 16u) != 0u) {
    let h = ditherAt(i.clip.xy + 5.);
    u = select(select(vec3f(0., 0., 1.), vec3f(0., 1., 0.), h < w.x + w.y), vec3f(1., 0., 0.), h < w.x);
  }
  let lv = log2(max(length(dpdx(i.uv)), length(dpdy(i.uv))) * 48. * IMP_FILL + 1e-6);
  let K = array<vec2f, 3>(unpack2x16float(i.ids.x), unpack2x16float(i.ids.y), unpack2x16float(i.ids.z));
  var cov = vec2f(0.);
  gDepth = 0.;
  gAo = 0.;
  for (var k = 0; k < 3; k++) {
    if (u[k] <= 0.) { continue; }
    let a = textureSampleLevel(tAux, sVeg, impTexel(C[k], P[k]), layer, lv - 1.).rg;
    let uv = impTexel(C[k], P[k] + K[k] * (a.x * 2. - 1.));
    gTap.uv[k] = uv;
    cov += textureSampleLevel(tCov, sVeg, uv, layer, lv).rg * u[k];
    gDepth += a.x * u[k];
    gAo += a.y * u[k];
  }
  gTap.w = u;
  gLeaf = thin(cov.x, share);
  let a = 1. - (1. - gLeaf) * (1. - cov.y);
#if PASS_GBUFFER
  // full crowns keep a crisp outline, bare ones need the dither: their twigs are thinner than a pixel
  let n = ditherAt(i.clip.xy);
  let fade = f32(e.y >> 24u) / 255.;
  if (n >= fade) { return 0.; }
  let soft = select(0., sat(1.6 - 1.6 * min(ss.x, ss.z)), (frame.frameIdx.y & 64u) != 0u);
  return a - mix(.42, n / fade * .94 + .03, soft) + .5;
#else
  return a - (ign(floor(i.clip.xy)) * .85 + .05) + .5;
#endif
#endif
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let e = visible[i.ids.w & 0xfffffu];
  let I = insts[e.x];
  let T = types[I.typ & 0xffffu];
  let S = species[T.info.x];
  let ss = unpack4x8unorm(e.z);
  let sc = vec2f(sin(I.yaw), cos(I.yaw));
  let layer = T.info.y & 255u;
  var nx = vec2f(0.);
  for (var k = 0; k < 3; k++) {
    if (gTap.w[k] > 0.) {
      nx += (textureSampleLevel(tNrm, sVeg, gTap.uv[k], layer, 0.).rg * 2. - 1.) * gTap.w[k];
    }
  }
  let d = normalize(i.nrm);
  let r = impRight(d);
  let nl = r * nx.x + cross(d, r) * nx.y + d * sqrt(max(.02, 1. - dot(nx, nx)));
  var n = normalize(yawRot(nl, sc));
  let tree = hash1(I.seed ^ 5u);
  let R = T.sphere.w;
  let q = vec3f(i.uv * R, gDepth * R * 2.);
  let id = sat(vnoise(q.xy * 3.1 + q.z, I.seed & 255u) * 1.1 - .05);
  let hue = vnoise(q.xy * 1.3 + 7. + q.z, I.seed & 127u);
  let den = leafed(ss);
  let ao = mix(1., gAo, den);
  let open = sat(ao * .85);
  let leaf = sat(gLeaf * 1.3);
  // A flat picture cannot shade itself. Share of sunlit leaves = how much crown the sun has to cross to get here,
  // times the relief of the baked depth along the sun's direction;
  // the normal is then tilted so that the lighting pass arrives at exactly that share. Branches keep their own normal.
  let S0 = frame.sunDir.xyz;
  let S3 = vec3f(I.sr, I.sh, I.sr);
  let L = normalize(yawRot(S0, vec2f(-sc.x, sc.y)) / S3);
  let u = cross(d, r);
  let path = sunPath(yawRot((T.sphere.xyz + (r * i.uv.x + u * i.uv.y + d * (gDepth * 2. - 1.)) * R) * S3, sc), T, S3);
  let k = select(select(2, 1, gTap.w.y >= gTap.w.z), 0, gTap.w.x >= max(gTap.w.y, gTap.w.z));
  let Lp = vec3f(dot(L, r), dot(L, u), dot(L, d));
  var relief = 0.;
  for (var j = 0; j < 3; j++) {
    let t = array<f32, 3>(.05, .13, .29)[j];
    let h = textureSampleLevel(tAux, sVeg, gTap.uv[k] + Lp.xy * vec2f(.5, -.5) * (t * IMP_FILL / IMP_N), layer, 0.).r;
    relief = max(relief, smoothstep(.01, .13, (h - gDepth) * 2. - Lp.z * t) * (1. - t));
  }
  let bent = n;
  let lit = exp(-path * 1.05 * den) * (1. - .7 * relief) * (.35 + .9 * sat(dot(bent, S0) * .5 + .5)) * (.55 + .9 * id);
  let cosL = clamp(lit * SUNLIT * 1.35 - .35, -.4, .95);
  let across = bent - S0 * dot(bent, S0);
  n = normalize(mix(bent, normalize(across / max(length(across), .05)) * sqrt(1. - cosL * cosL) + S0 * cosL, leaf));
  var c = leafColor(LeafLook(S.leafA, S.leafB, S.fallA, S.fallB), mix(.5, id, .6), hue, tree, ss, open);
  var trans = S.leafA.a * mix(1., .75, ss.y);
  if (S.bloom.a > -1.5 && ss.w > .01) {
    c = mix(c, petals(S.bloom, S.misc2.y, tree) * .95,
      ss.w * smoothstep(.3, .62, id) * select(.6, .85, S.bloom.a >= 0.));
  }
  let wood = mix(S.twig.rgb, S.wood.rgb, .5);
  let wet = frame.weather.x;
  c = mix(wood, c, leaf) * mix(1., .82, wet);
  trans *= leaf;
  let sn = frame.weather.z * mix(.5, smoothstep(.2, .75, bent.y) * .85, leaf);
  c = mix(c, vec3f(.82, .86, .9), sn);
  var s = defaultSurface();
  s.albedo = c * mix(mix(.7, 1., ao) * mix(.8, 1., leaf), 1., sn);
  s.normal = n;
  s.rough = mix(S.leafB.a, .8, sn);
  s.ao = sat(ao * 1.1);
  s.model = M_FOLIAGE;
  s.aux = trans * (1. - sn) * .6 * sat(lit);
  let thru = pow(open, 1.1) * (.55 + .45 * dot(bent, S0)) * i.tan.x;
  s.emissive = frame.sunColor.rgb * c * vec3f(1., 1.12, .5) * (thru * trans * .04);
  return s;
}
