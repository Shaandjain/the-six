// Every building wall and roof in the city. The mesh is a plain prism; openings, trims, rooms and weather come from
// here.
// mat = building index (18 bits) | wall top in 4 cm steps or shop slot (13 bits) | LOD tile (1 bit), see prepareWalls
// in layout.ts; extra = wall flags (docs/ARCHITECTURE.md, City data).
#include <gen/facades>
@group(3) @binding(0) var<storage, read> facadeX: array<FacadeX>;
#if PASS_GBUFFER
#include <common/weather>
#include </src/city/facades/core.wgsl>
#include </src/city/facades/skin.wgsl>
#include </src/city/facades/interior.wgsl>
#include </src/city/facades/graffiti.wgsl>
#include </src/city/facades/glass.wgsl>
#include </src/city/facades/masonry.wgsl>
#include </src/city/facades/balcony.wgsl>
#include </src/city/facades/ground.wgsl>
#include </src/city/facades/roof.wgsl>
#include </src/city/facades/family/shopfront.wgsl>
#include </src/city/facades/family/retail.wgsl>
#include </src/city/facades/family/office.wgsl>
#include </src/city/facades/family/curtain.wgsl>
#include </src/city/facades/family/condo.wgsl>
#include </src/city/facades/family/warehouse.wgsl>
#include </src/city/facades/family/house.wgsl>
#include </src/city/facades/family/civic.wgsl>
#include </src/city/facades/family/utility.wgsl>
#else
#include </src/city/facades/facade_lite.wgsl>
#endif
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
// prepareWalls hides the foot of the wall in multiples of 512 m of u: half metres on walls, eighths on gables,
// negative = front door or a gable that is no front
fn surfaceVertex(v: VIn) -> VS {
  let kind = (v.extra >> 12u) & 15u;
  var foot = 0.;
  if (kind <= 2u && (v.mat >> 18u) != 0u) { foot = floor((v.uv.x + 1.) / 512.); }
  return VS(v.pos, v.pos, octDecode(v.nrm), vec4f(0.), vec2f(v.uv.x - foot * 512., v.uv.y),
    vec4f(select(max(foot, 0.) * .5, abs(foot) * .125, kind == 0u), f32(foot < 0.), 0., 0.),
    vec4u(v.mat, v.extra, 0u, 0u));
}

#if PASS_GBUFFER
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let N = normalize(i.nrm);
  let ub = i.ids.x & 0x3ffffu;
  let ex = i.ids.y;
  let dx = dpdx(i.uv);
  let dy = dpdy(i.uv);
  let px = dpdx(i.wpos);
  let py = dpdy(i.wpos);
#if CUT_COPY
  B = buildings[ub];
  X = facadeX[ub];
#endif
  W.b = ub;
  W.seed = hashU(ub * 2654435761u + seed16(BB));
  W.kind = (ex >> 12u) & 15u;
  W.id = ex >> 20u;
  W.shop = (ex >> 16u) & 15u;
  W.len = max(f32(ex & 4095u) * .1, .05);
  W.u = i.uv.x;
  W.v = i.uv.y;
  W.p = i.wpos;
  W.shade = 1.;
  rem = 1.;
  W.dice = ign(i.clip.xy + 5.588238 * f32(frame.frameIdx.x & 63u));
  let mark = i.data.y > .5;
  let up = W.kind == KIND_ROOF || W.kind == KIND_SOFFIT || abs(N.y) > .5;
  W.bot = i.data.x;
  W.door = mark && W.kind == KIND_STREET;
  W.side = W.kind == KIND_FLANK || W.kind == KIND_PARTY || W.kind == KIND_PARAPET || (mark && W.kind == KIND_PLAIN);
  let T = select(normalize(vec3f(N.z, 0., -N.x)), vec3f(1., 0., 0.), abs(N.y) > .999);
  let eye = view.pos.xyz - i.wpos;
  let vz = dot(-eye, frame.camFwd.xyz);
  let V = normalize(eye);
  W.soft = frame.sunDir.w * 2.;
  if (up) {
    topSide(N, px, py);
    return shed(finish(T, N, vz), .7);
  }
  let shop = W.shop > 0u;
  let code = i.ids.x >> 18u;
  W.slot = select(0u, code, shop);
  W.lod = !shop && code > 8191u;
  W.top = select(f32(code & 8191u) * .04, select(BB.dims.y, BB.dims.w, shop), code == 0u || shop);
  W.V = vec3f(dot(V, T), V.y, max(dot(V, N), .04));
  W.a = away0(clamp(-W.V.xy / W.V.z, vec2f(-9.), vec2f(9.)));
  let L = frame.sunDir.xyz;
  W.sunN = dot(L, N);
  W.sun = away0(clamp(vec2f(dot(L, T), L.y) / max(W.sunN, .03), vec2f(-12.), vec2f(12.)));
  W.f = max(vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y))), vec2f(2e-4));
  W.fp = max(W.f.x, W.f.y);
#if CUT_WALL
  paint(1., wallLook(), vec2f(W.u, W.v), FACE, 1., 1., 9.);
  resolve();
  return shed(finish(T, N, vz), 0.);
#endif
  let g = wallGrid(BB, W.kind, W.len, W.top, W.bot);
#if CUT_FAMILY
  let c = cellOf(g);
  bayJob(g, c, vec2f(0.), 0., 9., u32(XX.inside.x));
  tail(g);
  resolve();
  return shed(finish(T, N, vz), 0.);
#endif
#if CUT_SHOPS
  if (shop) { paint(1., wallLook(), vec2f(W.u, W.v), FACE, 1., 1., 9.); }
#else
  if (shop) { shopfront(); }
#endif
  else if (W.lod && has(FLAG_SHOPS) && W.kind == KIND_STREET && W.bot < .6 && W.v < g.g) {
    farShops(g);
  } else {
    switch (BB.ids.x) {
      case FAM_CURTAIN: { famCurtain(g); }
      case FAM_OFFICE: { famOffice(g); }
      case FAM_CONDO: { famCondo(g); }
      case FAM_WAREHOUSE: { famWarehouse(g); }
      case FAM_HOUSE: { famHouse(g); }
      case FAM_CIVIC: { famCivic(g); }
      case FAM_UTILITY: { famUtility(g); }
      default: { famRetail(g); }
    }
  }
#if CUT_TAIL
  paint(1., wallLook(), vec2f(W.u, W.v), FACE, 1., 1., 9.);
#else
  tail(g);
#endif
  resolve();
  return shed(finish(T, N, vz), select(0., .3, shop));
}
// Rain and snow. shelter: shops lie back under their sign band
fn shed(s0: Surface, shelter: f32) -> Surface {
  var s = s0;
  weatherize(&s, W.p, select(.8 * sat(f32(S.w)), .6, W.kind == KIND_ROOF), shelter * f32(W.kind != KIND_ROOF));
  return s;
}
#else
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let N = normalize(i.nrm);
  let b = i.ids.x & 0x3ffffu;
  let r = facadeLite(b, i.wpos, N, .3);
  var s = defaultSurface();
  s.normal = N;
  s.albedo = select(r.albedo, facadeX[b].roof.rgb, N.y > .5);
  s.rough = r.rough;
  s.emissive = select(r.emissive, vec3f(0.), abs(N.y) > .5);
  return s;
}
#endif
fn surfaceHf(i: V2F) -> HfOut {
  let b = i.ids.x & 0x3ffffu;
  return HfOut(i.wpos.y, b + 1u, vec4f(select(buildings[b].avg.rgb, facadeX[b].roof.rgb, i.nrm.y > .5), .8));
}
