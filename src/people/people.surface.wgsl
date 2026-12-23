#include <common/math>
#include <common/hash>
#include </src/people/rig.wgsl>
#use frame
// Skinned people. Every draw is one module (a jacket, a head, a shoe pair) at one LOD, instanced over `list`, which
// names attachments: whose it is and how it is coloured.
struct Att {
  person: u32,
  c0: u32,
  c1: u32,
  c2: u32,
  /** pattern | scale << 4 | cloth << 8 | beard shadow or mattness << 12 | 0x10000 pattern on sewn-on parts too |
   *  0x20000 glove | 0x40000 open neck | 0x80000 over a jacket */
  pat: u32,
  /** place in the texture arrays */
  tex: u32,
  /** rest height above (below if negative) which this layer lies under another one; open neck: half width of the
   *  neckline; over a jacket: metres outwards */
  tuck: f32,
  /** bit per hidden part */
  hide: u32
}
@group(3) @binding(0) var<storage, read> atts: array<Att>;
@group(3) @binding(1) var<storage, read> pose: array<vec4f>;
@group(3) @binding(2) var<storage, read> list: array<u32>;
@group(3) @binding(3) var<uniform> rig: Rig;
@group(3) @binding(4) var<storage, read> people: array<Person>;
@group(3) @binding(5) var texNrm: texture_2d_array<f32>;
@group(3) @binding(6) var texMsk: texture_2d_array<f32>;
@group(3) @binding(7) var samp: sampler;
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) jo: vec4u,
  @location(3) we: vec4f,
  @location(4) uv: vec2f,
  @location(5) word: u32,
  @builtin(instance_index) ii: u32
}
const OPEN = 0x40000u;
const OVER = 0x80000u;
const HANG = 32u;
const MIRROR = 128u;
const LEASH = 256u;
const ROOT = 512u;
const HAND = 14u;
const FIST = 15u;

/** metres by which a point of the rest pose lies inside the layer above it */
fn under(a: Att, p: vec3f, body: u32) -> f32 {
  let ring = length(vec2f(p.x, (p.z - .02) * select(1.4, 1.1, p.z < .02))) - a.tuck;
  let neck = rig.rest[body * JOINTS + 4u].y + .02 - p.y;
  return select(select(-a.tuck - p.y, p.y - a.tuck, a.tuck > 0.), min(ring, neck), (a.pat & OPEN) != 0u);
}
/** the way out of the body for things worn over a jacket: away from the spine, on the shoulders upwards, nothing at
 *  the throat */
fn outward(p: vec3f, body: u32) -> vec3f {
  let y = rig.rest[body * JOINTS + 4u].y;
  return normalize(p - vec3f(0., min(p.y, y - .16), .02) + vec3f(0., 0., 1e-4)) *
    (1. - smoothstep(y + .03, y + .11, p.y));
}
/** the way out for what lies under a hem: away from the bone. Normals would not do, half of them point back in at
 *  waistbands and rolled edges */
fn around(v: VIn, body: u32, n: vec3f) -> vec3f {
  var d = vec3f(0.);
  for (var k = 0; k < 4; k++) {
    let j = v.jo[k];
    if (v.we[k] <= 0.) { break; }
    if (j < 4u || j > 23u) {
      d += v.we[k] * normalize(vec3f(v.pos.x, 0., v.pos.z - .02));
      continue;
    }
    if (j < 7u || j == 11u) {
      d += v.we[k] * n;
      continue;
    }
    let first = select(select(20u, 16u, j < 20u), select(12u, 7u, j < 11u), j < 16u);
    let a = first + min(j - first, 1u);
    let A = rig.rest[body * JOINTS + a].xyz;
    let u = normalize(rig.rest[body * JOINTS + a + 1u].xyz - A);
    let o = v.pos - A;
    d += v.we[k] * normalize(o - u * dot(o, u) + n * 1e-4);
  }
  return d;
}
struct Skinned { p: vec3f, q: vec4f }
/** `into`: the joint into which a hand in a pocket shrinks, or 0 */
fn skin(half: u32, person: u32, body: u32, S: vec3f, v: VIn, rest: vec3f, into: u32) -> Skinned {
  let at = (half * MAXP + person) * STRIDE;
  let q0 = pose[at + v.jo.x * 2u];
  var p = vec3f(0.);
  var q = vec4f(0.);
  if (into != 0u) { return Skinned(pose[at + into * 2u + 1u].xyz, vec4f(0., 0., 0., 1.)); }
  if ((v.word & ROOT) != 0u) { return Skinned(v.pos * S.y, vec4f(0., 0., 0., 1.)); }  // pushed along
  if ((v.word & HANG) != 0u) {  // held in the fist but hanging or standing upright
    let h = rig.rest[body * JOINTS + HAND].xyz * S;
    let f = rig.rest[body * JOINTS + FIST].xyz * S;
    let t = pose[at + HAND * 2u + 1u].xyz;
    return Skinned(t + rotq(pose[at + HAND * 2u], f - h) + rest - f, vec4f(0., 0., 0., 1.));
  }
  for (var k = 0; k < 4; k++) {
    let w = v.we[k];
    if (w <= 0.) { break; }
    let j = v.jo[k];
    let g = pose[at + j * 2u];
    let t = pose[at + j * 2u + 1u];
    p += w * (rotq(g, (rest - rig.rest[body * JOINTS + j].xyz * S) * t.w) + t.xyz);
    q += w * select(g, -g, dot(g, q0) < 0.);
  }
  return Skinned(p, normalize(q));
}
fn joint(half: u32, person: u32, j: u32) -> vec3f {
  let at = (half * MAXP + person) * STRIDE;
  let R = pose[at + 56u];
  return R.xyz + rotYaw(pose[at + j * 2u + 1u].xyz, R.w);
}
/** a leash from the owner's fist to the collar of the dog in slot c2: hangs through as far as it is too long */
fn leash(half: u32, a: Att, v: VIn) -> vec3f {
  let A = joint(half, a.person, FIST);
  let N = mix(joint(half, a.c2, 4u), joint(half, a.c2, 5u), .5);
  let B = N + normalize(vec3f(A.x - N.x, 1e-3, A.z - N.z)) * .062 * people[a.c2].size.x;
  let t = v.pos.z / 1.2;
  let d = distance(A, B);
  let sag = sqrt(max(0., 1.55 - d) * d * .375);
  var p = mix(A, B, t);
  p.y = max(p.y - 4. * t * (1. - t) * sag, pose[(half * MAXP + a.person) * STRIDE + 56u].y + .012);
  return p + normalize(vec3f(A.z - B.z, 0., B.x - A.x) + vec3f(1e-4, 0., 0.)) * v.pos.x + vec3f(0., v.pos.y, 0.);
}
fn surfaceVertex(v: VIn) -> VS {
  let id = list[v.ii];
  let a = atts[id];
  let who = people[a.person];
  let body = u32(who.look.z);
  let S = vec3f(who.size.y, 1., who.size.y) * who.size.x;
  let n = octDecode(v.nrm);
  var r = v.pos;
  if ((a.pat & OVER) != 0u) { r += outward(v.pos, body) * a.tuck; }
  // hems hang free: what is below them gives way early
  else if (a.tuck > 0. && (a.pat & OPEN) == 0u) {
    let u = under(a, v.pos, body);
    r -= around(v, body, n) * (.018 * smoothstep(-.03, .015, u) + .012 * smoothstep(.05, .11, u));
  }
  else if (a.tuck != 0.) {
    let u = under(a, v.pos, body);
    r -= n * .016 * smoothstep(-.005, .045, u);
    // shoulders and capes disappear in the collar
    if (a.tuck < 0.) {
      let o = r.xz - vec2f(0., .03);
      let k = 1. - smoothstep(0., .05, u) * max(0., 1. - .07 / length(o));
      r.x = o.x * k;
      r.z = o.y * k + .03;
    }
  }
  var into = 0u;
  let deep = u32(who.look.w) >> 2u;
  if (deep != 0u && (v.word & 64u) != 0u) {
    var R = 0.;
    var L = 0.;
    for (var k = 0; k < 4; k++) {
      let j = v.jo[k];
      R += v.we[k] * f32(j == HAND || j == FIST);
      L += v.we[k] * f32(j == 9u || j == 10u);
    }
    into = select(select(0u, 9u, (deep & 2u) != 0u && L > .5), HAND, (deep & 1u) != 0u && R > .5);
  }
  let s = skin(rig.cur, a.person, body, S, v, r * S, into);
  let o = skin(1u - rig.cur, a.person, body, S, v, r * S, into);
  let R = pose[(rig.cur * MAXP + a.person) * STRIDE + 56u];
  let O = pose[((1u - rig.cur) * MAXP + a.person) * STRIDE + 56u];
  var w = R.xyz + rotYaw(s.p, R.w);
  var b = O.xyz + rotYaw(o.p, O.w);
  if ((v.word & LEASH) != 0u) {
    w = leash(rig.cur, a, v);
    b = leash(1u - rig.cur, a, v);
  }
  if (((a.hide >> (v.word & 31u)) & 1u) != 0u) {
    w = R.xyz;
    b = R.xyz;
  }
  var sleeve = 0.;
  for (var k = 0; k < 4; k++) {
    let j = v.jo[k];
    sleeve += v.we[k] * f32(j > 6u && j < 16u && j != 11u);
  }
  let q = f32(a.tex >> 12u) * .25;
  let uv = vec2f(f32((a.tex >> 8u) & 3u), f32((a.tex >> 10u) & 3u)) * .25 + v.uv * q;
  let sg = select(1., -1., s.q.w < 0.);
  return VS(w, b, rotYaw(rotq(s.q, n), R.w), s.q * sg, uv, vec4f(v.pos, sleeve),
    vec4u(id, v.word, a.tex & 255u, bitcast<u32>(R.w)));
}

// ---------------------------------------------------------------- cloth patterns in the rest pose, so they stay on
// the garment. Footprint-filtered: they fade to their mean before they alias.
fn stripe(x: f32, duty: f32, w: f32) -> f32 {
  let t = abs(fract(x) - .5) * 2.;
  return mix(smoothstep(1. - duty - w * 2., 1. - duty + w * 2., t), duty, smoothstep(.35, .8, w));
}
struct Pat { c1: f32, c2: f32, lum: f32 }
/** place on the cloth in metres: around the body and up, or around the arm and along it */
fn weave(p: vec3f, sleeve: bool, body: u32) -> vec2f {
  if (!sleeve) { return vec2f(atan2(p.x, -p.z + .01) * .155, p.y); }
  let a = rig.rest[body * JOINTS + 12u].xyz;
  let d = normalize(rig.rest[body * JOINTS + 13u].xyz - a);
  let r = vec3f(abs(p.x), p.yz) - a;
  let u = dot(r, d);
  let o = r - d * u;
  return vec2f(atan2(o.z, o.x) * .05, -u);
}
fn pattern(kind: u32, scale: f32, q: vec2f, fw: f32, seed: u32) -> Pat {
  var o = Pat(0., 0., 1.);
  switch kind {
    // knit
    case 1u: {
      let f = 1. / (.011 * scale);
      let w = fw * f;
      let d = vec2f(q.x * f, q.y * f * .7);
      let k = abs(fract(d.x + .5 * step(.5, fract(d.y * .5))) - .5) * 2.;
      o.lum = mix(.80 + .34 * k, 1., smoothstep(.3, .8, w));
    }
    // melange
    case 2u: {
      let w = fw * 900.;
      o.lum = 1. + (hashCell(q * 1400., seed) - .5) * .34 * (1. - smoothstep(.3, 1.4, w));
    }
    // plaid
    case 3u: {
      let f = 1. / (.055 * scale);
      let w = fw * f;
      let a = stripe(q.x * f, .42, w);
      let b = stripe(q.y * f, .42, w);
      let c = stripe(q.x * f + .27, .06, w);
      let d = stripe(q.y * f + .27, .06, w);
      o.c1 = (a + b) * .5;
      o.c2 = max(c, d) * .75;
    }
    // horizontal stripes
    case 4u: {
      let f = 1. / (.036 * scale);
      o.c1 = stripe(q.y * f, .45, fw * f);
    }
    // pinstripes
    case 5u: {
      let f = 1. / (.018 * scale);
      o.c1 = stripe(q.x * f, .12, fw * f);
    }
    // scattered blossoms
    case 6u: {
      let f = 1. / (.050 * scale);
      let w = fw * f;
      let c = floor(q * f);
      let r = hash2f(u32(i32(c.x) + 512), u32(i32(c.y) + 512) ^ seed);
      let l = length(fract(q * f) - .3 - .4 * r);
      let m = smoothstep(.27, .27 - max(w, .06), l);
      o.c1 = m * step(.35, r.x) * (1. - smoothstep(.6, 1.2, w));
      o.c2 = m * step(r.x, .35) * .8;
    }
    // herringbone
    case 7u: {
      let f = 1. / (.014 * scale);
      let w = fw * f;
      let z = abs(fract(q.x * f * .5) - .5) * 2.;
      let d = stripe(q.y * f + z, .5, w);
      o.c1 = d * .55;
    }
    default: {}
  }
  return o;
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let a = atts[i.ids.x];
  let layer = i32(i.ids.z);
  let nt = textureSample(texNrm, samp, i.uv, layer);
  let m = textureSample(texMsk, samp, i.uv, layer);
  let body = u32(people[a.person].look.z);
  let yaw = bitcast<f32>(i.ids.w);
  let q = weave(i.data.xyz, i.data.w > .5, body);
  let fw = max(length(dpdx(i.data.xyz)), length(dpdy(i.data.xyz)));
  let px = max(length(dpdx(i.uv)), length(dpdy(i.uv))) * 512.;
  // small mips of a normal map in object space are noisy: from a distance the shape comes from the mesh, which carries
  // the normals of the fine model
  var no = nt.xyz * 2. - 1.;
  if ((i.ids.y & MIRROR) != 0u) { no.x = -no.x; }
  var n = rotYaw(rotq(normalize(i.tan), no), yaw);
  n = normalize(mix(normalize(n + i.nrm * 1e-3), normalize(i.nrm), .85 * smoothstep(3., 14., px)));
  if (!front) { n = -n; }
  // skin module, unless it wears a glove
  let V = normalize(frame.camPos.xyz - i.wpos);
  let nv = sat(dot(n, V));
  let part = i.ids.y & 31u;
  let c0 = srgbToLinear(unpackColor(a.c0).rgb);
  let c1 = srgbToLinear(unpackColor(a.c1).rgb);
  let c2 = srgbToLinear(unpackColor(a.c2).rgb);
  let lum = m.r * 2.;
  var ao = nt.a;
  let dressed = (i.ids.y & 64u) == 0u || (a.pat & 0x20000u) != 0u;
  // just below a hem or inside a collar
  if (a.tuck != 0. && (a.pat & OVER) == 0u) {
    let open = (a.pat & OPEN) != 0u;
    ao *= mix(select(.35, .6, open), 1., smoothstep(-.01, select(.10, .02, open), -under(a, i.data.xyz, body)));
  }
  if (!dressed) {  // skin: c0 tone, c1 hair, c2 iris; strength nibble = beard shadow
    // the film curve gives back the colour that is missing here
    let tone = mix(vec3f(luma(c0)), c0, .80) * vec3f(1., .975, 1.05);
    let blood = tone * vec3f(1.14, .72, .70) + vec3f(.016, 0., 0.);
    var c = mix(tone, blood, m.g * .75) * mix(1., lum, .85);
    let st = f32((a.pat >> 12u) & 15u) / 15.;
    let hairy = sat(m.b * 2.);
    c = mix(c, c1 * .6 + c * .25, hairy * st * step(m.b, .5) * .8);
    c = mix(c, c1, smoothstep(.52, .85, m.b));
    s.rough = mix(.52, .40, m.g);
    s.model = M_SKIN;
    if (m.a > .2) {
      let iris = smoothstep(.40, .52, m.a);
      let pupil = smoothstep(.80, .88, m.a);
      c = mix(mix(vec3f(.27, .24, .22) * lum, c2 * .6, iris), vec3f(.008), pupil);
      s.rough = .30;
      s.model = M_STANDARD;
      ao *= .6;
    }
    s.albedo = c;
  } else {
    let k = a.pat & 15u;
    let cloth = (a.pat >> 8u) & 15u;
    let on = select(0., 1., part == 0u || (a.pat & 0x10000u) != 0u);
    let p = pattern(k, .5 + f32((a.pat >> 4u) & 15u) * .125, q, fw, a.person * 7u + a.c0);
    var c = c0;
    c = mix(c, c1, p.c1 * on);
    c = mix(c, c2, p.c2 * on);
    c = mix(c, c1, m.g);
    c = mix(c, c2, m.b * f32(a.c2 != a.c0));
    s.albedo = c * lum * mix(1., p.lum, on);
    // cloth: 0 cotton 1 wool 2 nylon 3 leather 4 denim 5 hair 6 hard plastic 7 paper 8 metal 9 reflective 10 screen
    var rough = .88;
    var sheen = .35;
    switch cloth {
      case 1u: {
        rough = .95;
        sheen = .8;
      }
      case 2u: {
        rough = .48;
        sheen = .1;
      }
      case 3u: {
        rough = .42;
        sheen = 0.;
      }
      case 4u: {
        rough = .86;
        sheen = .2;
      }
      case 5u: {
        rough = .62;
        sheen = .1;
      }
      case 6u: {
        rough = .30;
        sheen = 0.;
      }
      case 7u: {
        rough = .75;
        sheen = 0.;
      }
      case 8u: {
        rough = .30;
        sheen = 0.;
        s.metal = 1.;
      }
      default: {}
    }
    s.rough = min(rough + f32((a.pat >> 12u) & 15u) * .025, 1.);
    s.albedo *= 1. + sheen * pow(1. - nv, 3.) * 1.6;
    s.model = select(M_CLOTH, M_STANDARD, cloth == 3u || cloth >= 5u);
    s.aux = select(0., sheen, s.model == M_CLOTH);
    if (cloth == 5u) {  // locks and strands run down from the crown: noise around the head, stretched along the hair
      let turn = atan2(i.data.x, -i.data.z - .01);
      let lock = vec2f(turn * 7. + .5 * sin(i.data.y * 23.), i.data.y * 7.);
      let a0 = mix(vnoise(lock, 3u), .5, smoothstep(.006, .02, fw));
      let a1 = mix(vnoise(lock * vec2f(3.7, 1.6), 5u), .5, smoothstep(.0015, .006, fw));
      s.albedo *= .7 + .4 * a0 + .2 * a1;
      s.rough = .54 + .26 * a1;
      n = normalize(n + rotYaw(rotq(normalize(i.tan), vec3f(cos(turn), 0., sin(turn))), yaw) * (a0 + .6 * a1 - .8) *
        .5);
    }
    if (cloth == 9u) {
      s.emissive = vec3f(0.);
      s.rough = mix(.8, .35, m.b);
    }
    if (cloth == 10u) {
      s.emissive = c1 * m.g * 2.2;
      s.albedo = mix(s.albedo, vec3f(.02), m.g);
      s.rough = mix(.35, .08, m.g);
    }
  }
  let wet = frame.weather.x * f32(dressed) * .6;
  let w = wet * smoothstep(-.2, .7, n.y + .3);
  s.albedo *= 1. - .35 * w;
  s.rough = mix(s.rough, .45, w * .5);
  s.albedo = clamp(s.albedo, vec3f(.004), vec3f(.82));
  s.normal = n;
  s.ao = ao;
  return s;
}
