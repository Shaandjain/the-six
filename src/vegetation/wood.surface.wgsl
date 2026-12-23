// Trunks and branches: tapered tubes between skeleton nodes, vertices pulled from storage. One instance = one cluster
// of 32 segments.
#include </src/vegetation/plant.wgsl>
#include <common/material>
@group(3) @binding(0) var<storage, read> insts: array<VegInst>;
@group(3) @binding(1) var<storage, read> visible: array<VegDraw>;
@group(3) @binding(2) var<storage, read> types: array<VegType>;
@group(3) @binding(3) var<storage, read> wclu: array<VegCluster>;
@group(3) @binding(4) var<storage, read> segs: array<vec2u>;
@group(3) @binding(5) var<storage, read> nodes: array<VegNode>;
@group(3) @binding(6) var<storage, read> species: array<VegSpecies>;
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }
const SIDES = vec4u(18u, 8u, 4u, 3u);

fn surfaceVertex(v: VIn) -> VS {
  let e = visible[v.ii];
  let I = insts[e.x];
  let T = types[I.typ & 0xffffu];
  let S = SIDES[(e.y >> 20u) & 3u];
  let ring = S + 1u;
  let seg = segs[wclu[e.y & 0xfffffu].first + v.vi / (2u * ring)];
  let k = v.vi % (2u * ring);
  let j = k % ring;
  let N = nodes[select(seg.x, seg.y, k >= ring)];
  let lod = unpack2x16float(e.w);
  let sc = vec2f(sin(I.yaw), cos(I.yaw));
  let a = f32(j) / f32(S) * TAU;
  let ax = octU(N.axis);
  let X = octU(N.xdir);
  let Y = cross(ax, X);
  let dir = X * cos(a) + Y * sin(a);
  // trunks keep their measured thickness: radius follows the crown scale only a little; roots flare in ribs near the
  // ground, old wood is never quite round
  let low = sat(1. - N.pos.y * I.sh / .5) * step(.03, N.r);
  let s0 = f32(I.seed & 15u);
  let lumps = smoothstep(.05, .14, N.r) *
    (.045 * sin(a * 2. + N.v * 1.1 + s0) + .03 * sin(a * 3. - N.v * 2.3 + s0 * 2.));
  var r = N.r * mix(1., I.sr, .5) * (1. + low * .16 * sin(a * 5. + s0) + lumps) * select(1., 1.2, S == 3u);
  let ss = unpack4x8unorm(e.z);
  let root = yawRot(N.pos * vec3f(I.sr, I.sh, I.sr), sc);
  let d = yawRot(dir, sc);
  let flex = u8f(N.bits, 0u) * 6. * I.sr;
  let limb = f32((N.bits >> 8u) & 31u);
  let phase = hash1(I.seed) * TAU;
  let H = T.dims.x * I.sh;
  let tm = frame.time.x;
  let hold = sail(ss);
  let den = leafed(ss);
  var cover = 1.;
  // snow piles up on limbs that lie flat enough, about as high as they are thick
  let pile = frame.weather.z * smoothstep(.97, .7, abs(ax.y)) * (.008 + min(.03, r * .6));
#if PASS_GBUFFER
  // a branch thinner than a pixel is drawn one pixel wide and let through as often as it covers it, or it breaks up
  // into dashes
  let half = max(1e-4, dot(I.pos + root - frame.camPos.xyz, frame.camFwd.xyz)) * 1.15 * frame.camFwd.w /
    frame.renderSize.y;
  cover = thinLine(min(1., (r + pile * .5) / half));
  r = max(r, half);
#endif
  let skin = d * r + vec3f(0., pile * sat(d.y), 0.);
  var o: VS;
  o.wpos = I.pos + root + skin + sway(hold, lod.y, phase, root, H, flex, limb, tm);
  o.prevWpos = o.wpos;
  o.nrm = d;
  o.data = vec4f(mix(1., u8f(N.bits, 24u), den), N.r * I.sr, root.y, 1.);
#if PASS_GBUFFER
  o.prevWpos = I.pos + root + skin + sway(hold, lod.y, phase, root, H, flex, limb, tm - frame.time.y);
  o.data.w = exp(-1.1 * den * sunPath(root, T, vec3f(I.sr, I.sh, I.sr)));
#endif
  let around = (N.bits >> 16u) & 255u;
  o.tan = vec4f(yawRot(-X * sin(a) + Y * cos(a), sc), 1.);
  o.uv = vec2f(f32(j) / f32(S) * f32(around), N.v * I.sh);
  o.ids = vec4u(T.info.x, I.seed, (e.y >> 24u) | (u32(cover * 255.) << 8u), ((e.y >> 22u) & 1u) | (around << 8u));
  return o;
}
fn surfaceAlpha(i: V2F) -> f32 {
  return select(1., 0., ditherAt(i.clip.xy) < f32(i.ids.z & 255u) / 255. || ditherAt(i.clip.xy + 3.) *
    250. > f32(i.ids.z >> 8u));
}
/** value noise that closes around the trunk after n cells: value and its slope along x and y */
fn ringNoise(p: vec2f, n: i32, seed: u32) -> vec3f {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * (3. - 2. * f);
  let du = 6. * f * (1. - f);
  let x0 = ((i.x % n) + n) % n;
  let x1 = (x0 + 1) % n;
  let a = hashCell(vec2f(f32(x0), f32(i.y)), seed);
  let b = hashCell(vec2f(f32(x1), f32(i.y)), seed);
  let c = hashCell(vec2f(f32(x0), f32(i.y + 1)), seed);
  let d = hashCell(vec2f(f32(x1), f32(i.y + 1)), seed);
  return vec3f(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), du.x * mix(b - a, d - c, u.y),
    du.y * (mix(c, d, u.x) - mix(a, b, u.x)));
}
/** Old bark splits into long ridges that part and join again. x = 0 in a furrow, 1 on a ridge; yz = slope per metre
 *  around and along the trunk. cells = how many across one repeat (.45 m) and per metre of height */
fn furrows(uv: vec2f, around: u32, cells: vec2f, seed: u32) -> vec3f {
  let n = ringNoise(vec2f(uv.x * cells.x, uv.y * cells.y + .35 * sin(uv.x * TAU * 2.)), i32(around) * i32(cells.x),
    seed);
  let s = 2. * n.x - 1.;
  let t = sat(abs(s) / .4);
  return vec3f(t * t * (3. - 2. * t), 6. * t * (1. - t) / .4 * 2. * sign(s) * n.yz * vec2f(cells.x / .45, cells.y));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let sp = i.ids.x;
  let W = species[sp].wood;
  let M = species[sp].misc;
  var s = defaultSurface();
  let n = normalize(i.nrm);
  let thick = smoothstep(.012, .06, i.data.y);
  let h = hash1(i.ids.y ^ 31u);
  var deep = 1.;
  let uv = vec2f(i.uv.x * 1.25, i.uv.y / M.y * 1.25);
  var m = materials[MAT_BARK];
  let b = sampleMaterial(m, uv);
  let g = luma(b.albedo) / .12;
  var c = W.rgb * mix(1., clamp(g, .3, 2.2), .75 * thick) * (.82 + .36 * h);
  var nt = vec3f(b.nrm.xy * M.z * thick, 1.);
  if (W.a > .5) {  // smooth bark with horizontal pores; birch adds black scars on white
    let y = i.uv.y;
    let band = vnoise(vec2f(i.uv.x * 3., y * 38.) + h * 90., 3u);
    let scar = vnoise(vec2f(i.uv.x * 1.7, y * 5.) + h * 40., 4u);
    nt = vec3f(b.nrm.xy * .25, 1.);
    if (W.a < 1.5) {
      c = W.rgb * (.86 + .16 * band) *
        mix(vec3f(1.), vec3f(.09, .08, .075), max(smoothstep(.72, .8, band) * .85, smoothstep(.74, .8, scar)));
      c = mix(species[sp].twig.rgb, c, smoothstep(.02, .045, i.data.y));
    } else {
      c = W.rgb * (.8 + .4 * band) * mix(1., clamp(g, .6, 1.5), .35);
    }
  } else {
    let old = smoothstep(.045, .13, i.data.y) * min(M.z / 1.4, 1.);
    let near = smoothstep(.025, .06, i.clip.w) * old;
    deep = mix(1., .86, old);
    if (near > 0.) {
      let a = furrows(i.uv, i.ids.w >> 8u, vec2f(7., 3.4), i.ids.y & 255u);
      let f = furrows(i.uv, i.ids.w >> 8u, vec2f(16., 9.), (i.ids.y & 255u) + 7u);
      let dep = a.x * mix(.72, 1., f.x);
      deep = mix(deep, mix(.36, 1.06, dep), near);
      let slope = (a.yz + f.yz * .3) * .009 * near;
      nt += vec3f(-slope.x, slope.y, 0.) / max(1., length(slope) / 1.3);
    }
  }
  c *= deep;
  c = mix(species[sp].twig.rgb, c, smoothstep(.004, .02, i.data.y));
  let green = smoothstep(.45, .75, vnoise(i.wpos.xz * 3. + i.wpos.y, 9u)) * sat(-n.z * .8 + .1) * thick * .35;
  c = mix(c, vec3f(.07, .085, .035), green);
  var wn = applyNormal(n, i.tan.xyz, normalize(nt));
  let wet = frame.weather.x;
  c *= mix(1., .55, wet);
  let snow = frame.weather.z;
  let splash = snow * smoothstep(.45, .05, i.data.z + (b.height - .5) * .3) * .7;
  // snow lies on top of limbs and sticks to the ridges on the side the wind came from
  let blown = smoothstep(.45, .95, dot(n.xz, -frame.wind.xy) + (b.height - .5) * .5) * smoothstep(.5, .95, deep) *
    smoothstep(.3, .6, vnoise(vec2f(i.uv.x * 2., i.uv.y * 1.3) + h * 50., 21u)) * thick * .8;
  let sn = snow * max(smoothstep(.2, .5, wn.y + (b.height - .5) * .3), blown);
  // Beyond the first cascade (or with card shadows off) the leaves above cast one shared picture of a shadow that
  // starts near the ground. Wood draws its share of sun like the leaves do, in soft flecks
  let L = frame.sunDir.xyz;
  let far = max(smoothstep(.85, 1.05, 1. / (i.clip.w * frame.cascadeSplit.x)), f32(i.ids.w & 1u));
  let nd = dot(wn, L);
  let fleck = vnoise(vec2f(i.wpos.x + i.wpos.z, i.wpos.y * .8) * 2.4, 12u);
  if (nd > 0.) {
    let nt = nd * mix(1., smoothstep(-.15, .15, i.data.w * 1.15 - fleck), far);
    wn = normalize(wn - L * nd + 1e-4) * sqrt(max(0., 1. - nt * nt)) + L * nt;
  }
  s.albedo = mix(c, vec3f(.84, .87, .91), max(sn, splash));
  s.normal = wn;
  s.rough = mix(mix(.88, .45, wet), .75, sn);
  s.ao = i.data.x * mix(1., b.ao, thick) * mix(.6, 1., sat(deep));
  return s;
}
