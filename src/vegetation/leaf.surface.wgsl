// Leaf cards: twigs with real leaves painted in tools/vegetation/leaves.py. Vertices are pulled from storage; one
// instance = one cluster of 64 cards.
#include </src/vegetation/plant.wgsl>
@group(3) @binding(0) var<storage, read> insts: array<VegInst>;
@group(3) @binding(1) var<storage, read> visible: array<VegDraw>;
@group(3) @binding(2) var<storage, read> types: array<VegType>;
@group(3) @binding(3) var<storage, read> cclu: array<VegCluster>;
@group(3) @binding(4) var<storage, read> cards: array<VegCard>;
@group(3) @binding(5) var<storage, read> species: array<VegSpecies>;
@group(3) @binding(6) var tCov: texture_2d_array<f32>;
@group(3) @binding(7) var tNrm: texture_2d_array<f32>;
@group(3) @binding(8) var tAux: texture_2d_array<f32>;
@group(3) @binding(9) var sVeg: sampler;
#if PASS_GBUFFER
#include <common/heightfield>
#endif
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }

fn surfaceVertex(v: VIn) -> VS {
  let e = visible[v.ii];
  let I = insts[e.x];
  let T = types[I.typ & 0xffffu];
  let C = cards[cclu[e.y & 0xfffffu].first + (v.vi >> 4u)];
  let corner = v.vi & 15u;
  let sp = T.info.x;
  let cell = C.bits & 3u;
  let lod = unpack2x16float(e.w);
  let ss = unpack4x8unorm(e.z);
  let keep = cardGrow(f32(C.size >> 16u) / 65535., lod.x);
  let sc = vec2f(sin(I.yaw), cos(I.yaw));
  let S3 = vec3f(I.sr, I.sh, I.sr);
  let n = yawRot(octU(C.n), sc);
  let root = yawRot(C.pos * S3, sc);
#if PASS_SHADOW
  let eye = frame.sunDir.xyz;
#else
  let eye = normalize(view.pos.xyz - I.pos - root);
#endif
  // what this card shows: blossom, leaves or, when its last leaves are gone, the bare twig that every deciduous tree
  // shares with its kind. Beds of summer flowers are simply empty in winter.
  let hue = u8f(C.bits, 16u);
  let phase = hash1(I.seed) * TAU;
  let pick = fract(hue * 157.7 + phase);
  let mixed = species[sp].misc2.y > .5;
  let bloom = species[sp].bloom.a >= 0. && ss.w > .02 && pick < ss.w * select(.85, .55, mixed);
  let bare = !bloom && species[sp].misc2.w > 0. && min(ss.x * 1.02, ss.z) < .02 + .28 * fract(pick * 7.);
  var uv = vec2f(.5);
  if (corner < 8u) {
    let h = species[sp].hull[cell * 4u + corner / 2u];
    uv = select(h.xy, h.zw, (corner & 1u) == 1u);
    if (bare) {
      var B = array<vec2f, 8>(vec2f(.3, 0.), vec2f(.7, 0.), vec2f(1., .3), vec2f(1., .78), vec2f(.78, 1.),
        vec2f(.22, 1.), vec2f(0., .78), vec2f(0., .3));
      uv = B[corner];
    }
  } else if (corner > 8u) {
    uv = vec2f(f32(corner == 10u || corner == 11u), f32(corner > 10u));
  }
  // a card seen from the side smears into a streak: let it shrink away
  let sz = vec2f(u8f(C.size, 8u), u8f(C.size, 0u)) * 1.27 * mix(1., max(I.sh, I.sr), .35) * keep *
    smoothstep(.03, .22, abs(dot(n, eye))) * select(1., 0., bare && mixed);
  let t = yawRot(octU(C.t), sc);
  let flip = f32((C.bits >> 2u) & 1u) * 2. - 1.;
  let b = cross(t, n) * flip;
  // the card is a shallow dome that hangs a little at its tip
  let q = uv - vec2f(.5, 0.);
  let local = b * (q.x * sz.x) + t * (q.y * sz.y) - n * (sz.x * (q.x * q.x * .55 + uv.y * uv.y * .1)) -
    vec3f(0., sz.y * uv.y * uv.y * .1, 0.);
  let flex = u8f(C.bits, 8u) * 6. * I.sr;
  let limb = f32((C.bits >> 3u) & 31u);
  let H = T.dims.x * I.sh;
  let amp = (windAmp() * .009 * (.3 + lod.y) + .09 * carWake(I.pos + root)) * species[sp].twig.a *
    select(1., .25, bare);
  let fp = hue * 41. + phase;
  let hold = sail(ss);
  let tm = frame.time.x;
  let wpos = I.pos + root + local + sway(hold, lod.y, phase, root, H, flex, limb, tm) +
    (n * sin(tm * 9.1 + fp) + b * sin(tm * 6.7 + fp * 1.7) * .7) * amp * uv.y * sz.y + n *
    (sin(tm * 13.7 + fp * 2.3) * amp * .8 * q.x * sz.x);
  var o: VS;
  o.wpos = wpos;
  o.prevWpos = wpos;
  o.uv = (vec2f(f32(cell & 1u), f32(cell >> 1u)) + clamp(uv, vec2f(.003), vec2f(.997))) * .5;
  let layer = select(select(species[sp].misc.x, species[sp].bloom.a, bloom), species[sp].misc2.w, bare);
  o.ids = vec4u(pack2x16snorm(octEncode(n)), e.z,
    sp | (u32(layer) << 8u) | (u32(bloom) << 16u) | (((e.y >> 20u) & 1u) << 17u) | (u32(bare) << 18u) | ((e.y >> 24u) << 24u), pack4x8unorm(vec4f(hash1(I.seed ^ 5u), hue, hash1(I.seed ^ 9u), 0.)));
#if PASS_GBUFFER
  let tp = tm - frame.time.y;
  o.prevWpos = I.pos + root + local + sway(hold, lod.y, phase, root, H, flex, limb, tp) +
    (n * sin(tp * 9.1 + fp) + b * sin(tp * 6.7 + fp * 1.7) * .7) * amp * uv.y * sz.y + n *
    (sin(tp * 13.7 + fp * 2.3) * amp * .8 * q.x * sz.x);
  let bent = yawRot(oct8U(C.bent), sc);
  let open = u8f(C.bent, 24u);
  let L = frame.sunDir.xyz;
  // sunlight that reaches this twig after passing through other leaves: more on the sunny side and where the crown is
  // thin
  let thru = pow(open, 1.1) * (.55 + .45 * dot(bent, L)) * sunHeightVisibility(wpos + bent * .5);
  let den = leafed(ss);
  o.tan = vec4f(b, flip);
  // where the dome of a card turns away from the camera its leaves, needles above all, pile up into a dark smear: a
  // shorter normal tells the fragment to thin them out
  o.nrm = bent * mix(.02, 1., smoothstep(.06, .34, abs(dot(normalize(n + b * (q.x * 1.1) + t * (uv.y * .2)), eye))));
  o.data = vec4f(mix(1., u8f(C.bent, 16u), den), thru, open,
    exp(-1.1 * den * sunPath(root + local * .5, T, S3)) * mix(.6, 1.1, open));
#else
  o.nrm = n;
  o.tan = vec4f(b, 1.);
#endif
  return o;
}

const BIAS = -1.;  // the temporal resolve averages jittered frames, so sample sharper than a single frame should
var<private> gCov: vec2f;  // leaf coverage, leaf id: read once per fragment
fn surfaceAlpha(i: V2F) -> f32 {
  let layer = (i.ids.z >> 8u) & 255u;
  let ss = unpack4x8unorm(i.ids.y);
  let on = select(min(ss.x * 1.02, ss.z), 1., ((i.ids.z >> 16u) & 1u) == 1u);
  let bare = ((i.ids.z >> 18u) & 1u) == 1u;
  let dx = dpdx(i.uv);
  let dy = dpdy(i.uv);
  let c = textureSampleBias(tCov, sVeg, i.uv, layer, BIAS + species[i.ids.z & 255u].misc2.z).rg;
  let leaf = select(0., c.x, c.y * .99 + .005 <= on && !bare);
  gCov = vec2f(leaf, c.y);
  // Bare twigs are thinner than a pixel: the dither lets them through about as often as they cover it, and the average
  // over frames is a soft line; a hard test would leave dashes. Leaf stalks (painted faint) go with the leaves.
#if PASS_GBUFFER
  if (ditherAt(i.clip.xy) < f32(i.ids.z >> 24u) / 255.) { return 0.; }
  if (bare) {
    return thinLine(textureSampleGrad(tAux, sVeg, i.uv, layer, dx * .8, dy * .8).g) - ditherAt(i.clip.xy + 3.) + .5;
  }
  let face = length(i.nrm);
  if (on > .9) {
    if (i.clip.w < .07) { return leaf * face; }
    return max(leaf, textureSampleGrad(tAux, sVeg, i.uv, layer, dx * .6, dy * .6).g * 2.9) * face;
  }
  return max(leaf * face, (textureSampleGrad(tAux, sVeg, i.uv, layer, dx, dy).g - .2) * 1.3 -
    ditherAt(i.clip.xy + 3.) + .5);
#else
  if (on > .7) { return leaf; }
  let twig = textureSampleGrad(tAux, sVeg, i.uv, layer, dx, dy).g;
  return max(leaf, select((twig - .2) * 1.3, twig * 1.2, bare) - ign(floor(i.clip.xy)) + .5);
#endif
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let sp = i.ids.z & 255u;
  let layer = (i.ids.z >> 8u) & 255u;
  let ss = unpack4x8unorm(i.ids.y);
  let h = unpack4x8unorm(i.ids.w);
  let bias = BIAS + species[sp].misc2.z;
  let nx = textureSampleBias(tNrm, sVeg, i.uv, layer, bias).rg * 2. - 1.;
  // every leaf hangs its own way
  let N = octU(i.ids.x);
  let B = normalize(i.tan.xyz);
  let T = cross(N, B) * i.tan.w;
  let tilt = (fract(gCov.y * vec2f(17.3, 41.9)) - .5) * 1.3;
  var n = normalize(B * (nx.x + tilt.x) + T * (nx.y + tilt.y) + N * sqrt(max(.04, 1. - dot(nx, nx))));
  if (!front) { n = -n; }
  let bent = normalize(i.nrm);
  let snow = frame.weather.z;
  let wet = frame.weather.x;
  let A = species[sp].leafA;
  let B2 = species[sp].leafB;
  var s = defaultSurface();
  let isLeaf = gCov.x > .5;
  // the shade of leaves on leaves, deeper than painted: this is what makes a card read as many leaves instead of one
  let sh = pow(sat(textureSampleBias(tAux, sVeg, i.uv, layer, bias).r * 1.4), 1.8) * 1.12;
  var c = leafColor(LeafLook(A, B2, species[sp].fallA, species[sp].fallB), gCov.y, h.y, h.x, ss, i.data.z);
  var trans = A.a * mix(1., .75, ss.y);
  var rough = B2.a;
  if (((i.ids.z >> 16u) & 1u) == 1u && gCov.y > .2) {
    c = petals(species[sp].bloom, species[sp].misc2.y, h.x) * mix(vec3f(1.), vec3f(1.05, .9, .94), h.z * .8) *
      (.86 + .2 * gCov.y);
    trans = .7;
    rough = .7;
  }
  else if (species[sp].bloom.a == -1. && ss.w > .01) {
    c = mix(c, species[sp].bloom.rgb, ss.w * smoothstep(.45, .6, gCov.y) * .8);
  }
  if (!isLeaf) {
    c = species[sp].twig.rgb * (.75 + .5 * h.y);
    trans = 0.;
    rough = .8;
  }
  // the snow on a twig is as thick as the twig
  let up = sat(n.y * .7 + bent.y * .5);
  let sn = snow * select(.6 * sat(i.data.z * 1.4), smoothstep(.25, .7, up * i.data.z * 1.6) * .8, isLeaf);
  c = mix(c * mix(1., .82, wet), vec3f(.82, .86, .9), sn);
  // a stick thinner than a pixel shows the side that faces the camera, whatever way its card lies: bright with the sun
  // behind you, black against it
  if (!isLeaf) { n = normalize(normalize(frame.camPos.xyz - i.wpos) + bent * .25); }
  // a leaf lit from behind lets most of that light through: it is shaded as if it faced the sun, in the purer, warmer
  // colour of transmitted light
  let NoL = dot(n, frame.sunDir.xyz);
  let back = smoothstep(.12, -.12, NoL) * trans * (1. - sn);
  if (NoL < 0.) { n -= frame.sunDir.xyz * (NoL * 2. * step(.01, trans)); }
  c *= mix(vec3f(1.), (.42 + c / max(max(c.r, c.g), max(c.b, .001)) * .62) * vec3f(1.12, 1., .85), back);
  // Who gets sun? The near shadow map knows twigs but not single leaves, and further out (or with card shadows off) a
  // crown is missing from its own shadow map: every leaf draws a lot, the odds are how much crown the sun has to cross.
  let far = max(smoothstep(.85, 1.05, 1. / (i.clip.w * frame.cascadeSplit.x)), f32((i.ids.z >> 17u) & 1u));
  let pick = mix(h.y, fract(gCov.y * 3.7 + h.y), .88);
  let most = select(1.2, .64, isLeaf);
  let sun = smoothstep(pick - .1, pick + .1, mix(most, min(most * .82, i.data.w * .75), far));
  let L = frame.sunDir.xyz;
  n = normalize(n * .8 + bent * .35);
  let nd = dot(n, L);
  let nt = mix(-.42, nd * .74, sun);
  n = normalize(n - L * nd + 1e-4) * sqrt(max(0., 1. - nt * nt)) + L * nt;
  // deep shade between the leaves; single leaves shine, a crown further off is matt
  s.albedo = c * mix(sh, 1., sn * .5);
  s.normal = n;
  s.rough = mix(mix(mix(rough, .75, .3 + .5 * smoothstep(.12, .04, i.clip.w)), .28, wet * .7), .8, sn);
  s.ao = sat(pow(i.data.x, 1.35) * mix(1., sh, .75) * 1.1);
  s.model = M_FOLIAGE;
  s.aux = trans * (1. - sn) * .6 * sun;
  s.emissive = frame.sunColor.rgb * c * vec3f(1., 1.12, .5) * (i.data.y * trans * .04 * sh);
  return s;
}
