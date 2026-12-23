// Renders one plant from every impostor direction into an atlas: wood first, then the leaves in front of it. Nothing
// depends on the season: leaf and wood coverage are stored apart, colour is added when the impostor is drawn.
#include </src/vegetation/plant.wgsl>
#include </src/vegetation/impostor.wgsl>
struct Bake { typ: u32, first: u32, count: u32, sides: u32 }
@group(1) @binding(0) var<uniform> B: Bake;
@group(1) @binding(1) var<storage, read> types: array<VegType>;
@group(1) @binding(2) var<storage, read> cclu: array<VegCluster>;
@group(1) @binding(3) var<storage, read> cards: array<VegCard>;
@group(1) @binding(4) var<storage, read> wclu: array<VegCluster>;
@group(1) @binding(5) var<storage, read> segs: array<vec2u>;
@group(1) @binding(6) var<storage, read> nodes: array<VegNode>;
@group(1) @binding(7) var<storage, read> species: array<VegSpecies>;
@group(1) @binding(8) var tCov: texture_2d_array<f32>;
@group(1) @binding(9) var tNrm: texture_2d_array<f32>;
@group(1) @binding(10) var tAux: texture_2d_array<f32>;
@group(1) @binding(11) var sVeg: sampler;
struct VO {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) nrm: vec3f,
  @location(2) card: vec3f,
  @location(3) tan: vec4f,
  @location(4) data: vec3f,
  @location(5) @interpolate(flat) frame: u32
}
// a: leaf coverage, wood coverage, normal xy in the frame; b: depth, ambient visibility
struct FO { @location(0) a: vec4f, @location(1) b: vec4f }
fn cellOf(f: u32) -> vec2f { return vec2f(f32(f % u32(IMP_N)), f32(f / u32(IMP_N))); }
fn project(p: vec3f, f: u32) -> vec4f {
  let T = types[B.typ];
  let d = impDir(cellOf(f));
  let R = impRight(d);
  let q = (p - T.sphere.xyz) / T.sphere.w;
  let uv = impTexel(cellOf(f), vec2f(dot(q, R), dot(q, cross(d, R))));
  return vec4f(uv.x * 2. - 1., 1. - uv.y * 2., .5 - .5 * dot(q, d), 1.);
}
fn frameNormal(n: vec3f, f: u32) -> vec2f {
  let d = impDir(cellOf(f));
  let R = impRight(d);
  let q = vec2f(dot(n, R), dot(n, cross(d, R)));
  return select(q, normalize(q + vec2f(1e-4, 0.)), dot(n, d) < 0.) * .5 + .5;
}

// background: an empty frame with the normals of a ball, so that small mips blend toward something sensible
@vertex fn vsBack(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let c = vec2f(f32(vi & 1u), f32(vi >> 1u));
  let uv = (cellOf(ii) + c) / IMP_N;
  o.clip = vec4f(uv.x * 2. - 1., 1. - uv.y * 2., 1., 1.);
  o.uv = vec2f(c.x, 1. - c.y) * 2. - 1.;
  return o;
}
@fragment fn fsBack(i: VO) -> FO {
  let q = i.uv / max(1., length(i.uv));
  return FO(vec4f(0., 0., q * .45 + .5), vec4f(.5, .5, 0., 1.));
}

@vertex fn vsWood(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let S = B.sides;
  let ring = S + 1u;
  let f = ii % u32(IMP_N * IMP_N);
  let seg = segs[wclu[B.first + ii / u32(IMP_N * IMP_N)].first + vi / (2u * ring)];
  let k = vi % (2u * ring);
  let j = k % ring;
  let N = nodes[select(seg.x, seg.y, k >= ring)];
  let a = f32(j) / f32(S) * TAU;
  let ax = octU(N.axis);
  let X = octU(N.xdir);
  let dir = X * cos(a) + cross(ax, X) * sin(a);
  var o: VO;
  o.clip = project(N.pos + dir * N.r, f);
  o.nrm = dir;
  o.data = vec3f(u8f(N.bits, 24u), 0., 0.);
  o.frame = f;
  return o;
}
@fragment fn fsWood(i: VO) -> FO {
  return FO(vec4f(0., 1., frameNormal(normalize(i.nrm), i.frame)), vec4f(1. - i.clip.z, i.data.x, 0., 1.));
}

@vertex fn vsLeaf(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let f = ii % u32(IMP_N * IMP_N);
  let C = cards[cclu[B.first + ii / u32(IMP_N * IMP_N)].first + (vi >> 4u)];
  let corner = vi & 15u;
  let uv = vec2f(f32(corner == 10u || corner == 11u), f32(corner > 10u));
  let cell = C.bits & 3u;
  let sz = vec2f(u8f(C.size, 8u), u8f(C.size, 0u)) * 1.27;
  let n = octU(C.n);
  let t = octU(C.t);
  let flip = f32((C.bits >> 2u) & 1u) * 2. - 1.;
  let b = cross(t, n) * flip;
  let q = uv - vec2f(.5, 0.);
  var o: VO;
  o.clip = project(C.pos + b * (q.x * sz.x) + t * (q.y * sz.y) - n * (sz.x * (q.x * q.x * .55 + uv.y * uv.y * .1)) -
    vec3f(0., sz.y * uv.y * uv.y * .1, 0.), f);
  o.uv = (vec2f(f32(cell & 1u), f32(cell >> 1u)) + clamp(uv, vec2f(.003), vec2f(.997))) * .5;
  o.nrm = oct8U(C.bent);
  o.card = n;
  o.tan = vec4f(b, flip);
  o.data = vec3f(u8f(C.bent, 16u), 0., 0.);
  o.frame = f;
  return o;
}
@fragment fn fsLeaf(i: VO, @builtin(front_facing) front: bool) -> FO {
  let layer = u32(species[types[B.typ].info.x].misc.x);
  let cov = textureSample(tCov, sVeg, i.uv, layer).r;
  let sh = textureSample(tAux, sVeg, i.uv, layer).r * 1.4;
  let nx = textureSample(tNrm, sVeg, i.uv, layer).rg * 2. - 1.;
  if (cov < .5) { discard; }
  let N = normalize(i.card);
  let bv = normalize(i.tan.xyz);
  let T = cross(N, bv) * i.tan.w;
  var n = normalize(bv * nx.x + T * nx.y + N * sqrt(max(.04, 1. - dot(nx, nx))));
  if (dot(n, impDir(cellOf(i.frame))) < 0.) { n = -n; }
  return FO(vec4f(1., 0., frameNormal(normalize(n * .7 + normalize(i.nrm) * .5), i.frame)),
    vec4f(1. - i.clip.z, i.data.x * mix(.55, 1.05, sat(sh)), 0., 1.));
}
/** the haze of fine twigs around a bare crown, blended into the wood coverage: share of the pixel they cover. The mips
 *  of evergreen twigs carry a gain that has to come off again */
@fragment fn fsTwig(i: VO) -> FO {
  let S = species[types[B.typ].info.x];
  let bare = S.misc2.w > 0.;
  let dx = dpdx(i.uv) * 512.;
  let dy = dpdy(i.uv) * 512.;
  let lv = .5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6);
  let g = textureSample(tAux, sVeg, i.uv, u32(select(S.misc.x, S.misc2.w, bare))).g;
  return FO(vec4f(0., select(g / max(1., 1.4 * pow(1.29, lv - 2.)), thinLine(g), bare), 0., 0.), vec4f(0.));
}
