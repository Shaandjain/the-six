#include <common/material>
// Things of the missions M08 to M12 (parts_b.ts), three surfaces from one file:
//   mission_stuff  hand-made things. mat word = kind 0..7 | roughness 8..15 | extra 16..23 (metal, sheen or light,
//   depending on the kind)
//   mission_fur    shell fur on a small skeleton. mat word = bone 0..7 | 256 eye | 512 bare skin; vertex alpha =
//   height of the shell 0..1; the pose sits in tint and seed (poseWords)
//   mission_plume  feather cards. tint = colour, seed = random 0..15 | wind 24..31
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
// 1 while a feature of `size` metres is resolved, 0 before it gets under a pixel
fn fade(fw: f32, size: f32) -> f32 { return sat(1.6 - fw / size * 2.2); }
fn footprint(uv: vec2f) -> f32 { return max(max(length(dpdx(uv)), length(dpdy(uv))), 1e-6); }

#if FUR
// body (hips), head (neck), tail, arm left, arm right, leg left, leg right
const JOINT = array<vec3f, 7>(vec3f(0., .19, .17), vec3f(0., .245, -.18), vec3f(0., .2, .235),
  vec3f(-.052, .205, -.115), vec3f(.052, .205, -.115), vec3f(-.055, .185, .15), vec3f(.055, .185, .15));
fn rx(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}
fn ry(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
struct Posed { p: vec3f, n: vec3f, t: vec3f }
fn tilt(o: Posed, c: vec3f, a: f32) -> Posed {
  return Posed(rx(o.p - c, a) + c, rx(o.n, a), rx(o.t, a));
}
fn turn(o: Posed, c: vec3f, a: f32) -> Posed {
  return Posed(ry(o.p - c, a) + c, ry(o.n, a), ry(o.t, a));
}
fn posed(v: VIn, n: Instance) -> Posed {
  let a = unpackColor(n.tint);
  let b = unpackColor(n.seed);
  let ph = a.x * TAU;
  let go = a.y;
  let rear = a.z * 1.25;
  let look = a.w * 3.2 - 1.6;
  let nod = b.x * 2.4 - 1.2;
  let reach = b.y;
  let busy = b.z;
  let raise = b.w;
  let bone = v.mat & 7u;
  let J = JOINT[bone];
  let t = frame.time.x;
  var o = Posed(v.pos, octDecode(v.nrm), octDecode(v.tan));
  if (bone == 0u) { o.p.x *= 1. + .018 * sin(t * 2.3) * (1. - go); }
  // the head stays level while the body gets up
  if (bone == 1u) { o = tilt(turn(tilt(o, J, nod), J, look), J, -rear * .88); }
  if (bone == 2u) {
    let k = sat((v.pos.z - J.z) / .27);
    o = tilt(turn(o, J, (.34 * sin(t * 1.1 + k * 1.8) + .22 * go * sin(ph + k)) * k), J,
      -rear * .97 - raise * (.25 + .8 * k));
  }
  if (bone == 3u || bone == 4u) {  // shoulder, then the elbow with a soft crook
    let off = ph + select(1.571, 4.712, bone == 4u);
    let E = vec3f(sign(v.pos.x) * .06, .1, -.111);
    let k = smoothstep(.132, .078, v.pos.y);
    o = tilt(o, E, k * (.75 * go * max(cos(off), 0.) + .45 * a.z + .42 * busy * sin(t * 11. + f32(bone) * 1.7)));
    o = tilt(o, J, .5 * go * sin(off) + 1.05 * reach - .3 * a.z * (1. - reach) + .12 * busy *
      sin(t * 7.3 + f32(bone) * 2.6));
  }
  if (bone >= 5u) {
    let off = ph + select(0., PI, bone == 6u);
    let K = vec3f(sign(v.pos.x) * .073, .09, .165);
    o = tilt(o, K, -smoothstep(.125, .07, v.pos.y) * .8 * go * max(cos(off), 0.));
    return tilt(o, J, .5 * go * sin(off));
  }
  o = tilt(o, JOINT[0], rear);
  o.p += vec3f(.008 * go * sin(ph), .02 * a.z + .007 * go * sin(ph * 2.), 0.);
  return o;
}
fn surfaceVertex(v: VIn) -> VS {
  // the longer a hair, the more it lies back
  let n = getInstance(v.ii);
  var w = v;
  w.pos += vec3f(0., -.3, .85) * v.col.a * v.col.a * .012;
  let o = posed(w, n);
  return VS(instPoint(n, o.p), instPrevPoint(n, o.p), instNormal(n, o.n), vec4f(instDir(n, o.t), 1.), v.uv,
    vec4f(srgbToLinear(v.col.rgb), v.col.a), vec4u(v.mat, 0u, 0u, 0u));
}
/** is there hair at this height of the coat, and which one */
fn hair(uv: vec2f, h: f32) -> vec2f {
  let cell = .0021 * exp2(clamp(ceil(log2(max(footprint(uv) * 1.2 / .0021, 1.))), 0., 5.));
  let q = uv / cell;
  let r = hashCell(q, 7u);
  let r2 = hashCell(q, 9u);
  let long = .42 + .58 * r;
  let d = length(fract(q) - .5 - (vec2f(r, r2) - .5) * .45) * 2.;
  return vec2f(f32(h < .03 || (h < long && d < 1.2 * (1. - h / long) + .1)), r2);
}
fn surfaceAlpha(i: V2F) -> f32 { return hair(i.uv, i.data.a).x; }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  // derivatives come before any branch
  var s = defaultSurface();
  let N = normalize(i.nrm);
  let V = normalize(frame.camPos.xyz - i.wpos);
  s.normal = N;
  s.albedo = i.data.rgb;
  let h = i.data.a;
  let t = hair(i.uv, h).y;
  // eyes throw the headlights back
  if ((i.ids.x & 256u) != 0u) {
    s.rough = .05;
    s.emissive = vec3f(.5, .78, .3) * 1.4 * pow(sat(dot(N, V)), 5.) * frame.night.x;
    return s;
  }
  if ((i.ids.x & 512u) != 0u) {
    s.rough = .42;
    return s;
  }
  // guard hairs: some end light, some black
  let g = smoothstep(.35, .95, h);
  let tip = mix(1., select(1.45, .34, t > .58), g);
  s.albedo = i.data.rgb * mix(.42, 1.08, h) * tip * (.86 + .28 * vnoise(i.uv * 38., 3u));
  s.ao = mix(.3, 1., h * (2. - h));
  s.rough = .7;
  s.model = M_CLOTH;
  s.aux = .28;
  s.normal = normalize(N + i.tan.xyz * (t - .5) * .7);
  let wet = frame.weather.x;
  s.albedo *= 1. - .3 * wet;
  s.rough = mix(.7, .45, wet);
  return s;
}
#elif PLUME
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let wind = f32(n.seed >> 24u) / 255.;
  let r = f32(n.seed & 0xffffu) * .013;
  let y = v.uv.y;
  let t = frame.time.x;
  var p = v.pos;
  let a = (.6 * sin(t * (5. + 17. * wind) + r + y * 4.) + .4 * sin(t * (8.7 + 26. * wind) + r * 1.7 - y * 7.)) *
    (.014 + .1 * wind) * y * y;
  p.z += a;
  p.x += a * .6 * sin(r * 3.);
  let T = octDecode(v.tan);
  return VS(instPoint(n, p), instPrevPoint(n, p), instNormal(n, octDecode(v.nrm)), vec4f(instDir(n, T), 1.), v.uv,
    vec4f(srgbToLinear(unpackColor(n.tint).rgb), r), vec4u(0u));
}
/** ostrich: a thin quill, long soft barbs that leave it at an angle and hang together in tufts. x = there, y = shade */
fn feather(uv: vec2f, r: f32) -> vec2f {
  let x = abs(uv.x);
  let y = uv.y;
  let side = 13. * step(0., uv.x) + r;
  let fw = footprint(uv);
  let s = y - .3 * x - .16 * x * x;
  let w = pow(sat(sin(PI * pow(sat(y), .6))), .5) * (.84 + .16 * vnoise(vec2f(y * 8., side), 3u));
  let tuft = vnoise(vec2f(s * 30., side * 1.3), 5u);
  let fine = mix(.5, vnoise(vec2f(s * 135., x * 2.2 + side * 3.1), 6u), fade(fw, .02));
  let e = w * (.58 + .42 * tuft);
  let k = x / max(e, .03);
  let there = f32(fine * .9 + .22 > smoothstep(.25, 1.05, k)) * f32(k < 1.) ;
  let quill = f32(x < .02 * (1.1 - y) && y < .96);
  return vec2f(max(there, quill), mix(mix(.5, 1.12, fine) * mix(.68, 1., tuft) * mix(.7, 1.1, sat(k)), 1.3, quill));
}
fn surfaceAlpha(i: V2F) -> f32 { return feather(i.uv, i.data.w).x; }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let f = feather(i.uv, i.data.w);
  let N = normalize(i.nrm + i.tan.xyz * i.uv.x * .55);
  s.normal = select(-N, N, front);
  s.albedo = min(i.data.rgb * f.y, vec3f(.8));
  s.rough = .8;
  s.model = M_FOLIAGE;
  s.aux = .55;
  s.ao = mix(.55, 1., sat(i.uv.y * 1.6));
  return s;
}
#else
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let c = srgbToLinear(v.col.rgb) * srgbToLinear(unpackColor(n.tint).rgb);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(c, v.col.a), vec4u(v.mat, n.seed, 0u, 0u));
}
fn slope(p: vec2f, seed: u32) -> vec2f {
  let a = vnoise(p, seed);
  return vec2f(a - vnoise(p + vec2f(.35, 0.), seed), a - vnoise(p + vec2f(0., .35), seed));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let kind = i.ids.x & 255u;
  let extra = f32((i.ids.x >> 16u) & 255u) / 255.;
  let uv = i.uv;
  let fw = footprint(uv);
  let so = vec2f(f32(i.ids.y & 63u), f32((i.ids.y >> 6u) & 63u)) * .71;
  var c = i.data.rgb;
  var rough = f32((i.ids.x >> 8u) & 255u) / 255.;
  var tn = vec2f(0.);
  s.ao = i.data.a;
  switch kind {
    case 0u: {
      s.metal = extra;
      let f = fade(fw, .003);
      tn = slope(uv * 420. + so, 3u) * .22 * f;
      rough = sat(rough + (vnoise(uv * 9. + so, 5u) - .5) * .16);
      c *= .93 + .14 * vnoise(uv * 4. + so, 6u);
    }
    case 1u, 3u: {  // cloth: plain weave, soft folds; 3 = the upholstery of 1974
      let f = fade(fw, .003);
      let q = uv / .0019;
      let over = f32((i32(floor(q.x)) + i32(floor(q.y))) & 1);
      let e = fract(q) - .5;
      tn = vec2f(e.x * over, e.y * (1. - over)) * .55 * f + slope(uv * 9. + so, 21u) * .5 + slope(uv * 27. + so, 22u) *
        .22;
      var k = 1. - f * .2 * (1. - over);
      if (kind == 3u) {
        let S = .17;
        let g = uv / S;
        let id = floor(g);
        let p = fract(g) - .5 - (vec2f(hashCell(id, 31u), hashCell(id, 32u)) - .5) * .22;
        let l = length(p);
        let a = atan2(p.y, p.x) + hashCell(id, 33u) * TAU;
        let w = max(fw / S, .012);
        let petal = .25 + .1 * abs(cos(a * 4.));
        let inner = .13 + .05 * abs(cos(a * 4. + .8));
        let leafA = cos(a * 1.5 + 2.);
        let leaf = smoothstep(w, -w, l - (.33 + .13 * pow(sat(leafA), 6.)));
        let warm = hashCell(id, 34u);
        let A = select(hexc(0xb5541cu), hexc(0x8a4a22u), warm > .55);
        let B = select(hexc(0xe0a03cu), hexc(0xd87a2cu), warm > .55);
        let vine = smoothstep(w, -w, abs(fract(uv.x / S * .5 + .16 * sin(uv.y / S * 3.1)) - .5) - .035);
        c = mix(c, hexc(0x6f6a30u), max(vine, leaf) * .85);
        c = mix(c, A, smoothstep(w, -w, l - petal));
        c = mix(c, B, smoothstep(w, -w, l - inner));
        c = mix(c, hexc(0x4a2a16u), smoothstep(w, -w, l - .055));
        c *= .86 + .2 * vnoise(uv * vec2f(300., 60.), 35u) * fade(fw, .006) + .1 * vnoise(uv * 5. + so, 36u);
      }
      c *= k;
      s.model = M_CLOTH;
      s.aux = extra;
    }
    case 2u: {
      let f = fade(fw, .004);
      let q = uv * 330. + so;
      let g = vnoise(q, 41u);
      tn = slope(q, 41u) * .5 * f + slope(uv * 24. + so, 42u) * .3;
      c *= .88 + .2 * g * f;
      rough = sat(rough + (g - .5) * .2 * f);
    }
    // a lamp that is off is dark
    case 4u: {
      s.emissive = c * extra * 40.;
      c = vec3f(mix(.05, .6, sat(max(c.r, max(c.g, c.b)) * 9.)));
    }
    // glass with something red in it: flakes, a millimetre and a half each
    case 5u: {
      s.model = M_CARPAINT;
      s.aux = 0.;
      let k = vnoise(uv * 610. + so, 51u) * .6 + vnoise(uv * 270. + so.yx, 52u) * .4;
      c *= mix(1., .7 + .9 * smoothstep(.45, .8, k), fade(fw, .0018));
    }
    case 6u: {
      let q = uv / vec2f(.017, .0095);
      let row = i32(floor(q.y));
      let x = q.x + .5 * f32(row & 1);
      let f = fade(fw, .006);
      let e = vec2f(fract(x), fract(q.y)) - .5;
      let hump = 1. - 2. * abs(e.x);
      c *= (.8 + .36 * hashCell(vec2f(floor(x), f32(row)), 61u)) *
        mix(1., .55 + .55 * sat(hump * 2.2) * (1. - smoothstep(.36, .5, abs(e.y))), f);
      tn = e * vec2f(1.1, 1.3) * f;
      c *= .85 + .25 * vnoise(vec2f(uv.x * 40., uv.y * 900.), 62u) * f;
    }
    case 7u: {  // paper: extra 0 corrugated or kraft, .5 split bamboo and boards (grain along x), 1 smooth white board
      let f = fade(fw, .003);
      let grain = 1. - smoothstep(.6, 1., extra);
      let wood = smoothstep(.2, .5, extra) * grain;
      tn = vec2f(sin(uv.x * TAU / .0062) * .05 * fade(fw, .004) * (1. - smoothstep(0., .3, extra)), 0.) +
        slope(uv * 16. + so, 71u) * .3 * (1. - .7 * wood) + slope(uv * vec2f(mix(90., 9., wood), 700.) + so, 72u) *
        .2 * f * grain;
      c *= .9 + .12 * vnoise(uv * vec2f(mix(60., 5., wood), 420.) + so, 73u) * f * grain + .08 *
        vnoise(uv * 6. + so, 74u);
      let q = uv.y + .012 * vnoise(vec2f(uv.x * 3., uv.y * 14.) + so, 75u);
      c *= 1. - wood * (.34 * smoothstep(.55, .95, vnoise(vec2f(uv.x * 1.4, q * 150.) + so, 76u)) + .12 *
        vnoise(vec2f(uv.x * 6., q * 520.) + so, 77u) * f);
    }
    // webbing of a ratchet strap
    case 8u: {
      let f = fade(fw, .002);
      let x = fract(uv.x / .05);
      let band = smoothstep(.05, .02, abs(abs(x - .5) - .26));
      c = mix(c, vec3f(.012), band * .9);
      tn = vec2f(0., sin(uv.y * TAU / .0021) * .3 * f);
      c *= 1. - .22 * f * (.5 + .5 * sin(uv.y * TAU / .0021));
    }
    default: {}
  }
  let N = normalize(i.nrm) * select(-1., 1., front);
  s.normal = applyNormal(N, i.tan.xyz, normalize(vec3f(tn, 1.)));
  let wet = frame.weather.x * (.35 + .65 * sat(N.y + .5));
  let soak = select(.22, .4, kind == 1u || kind == 3u || kind == 7u);
  c *= 1. - soak * wet * (1. - s.metal);
  s.albedo = clamp(c, vec3f(.003), vec3f(.85));
  s.rough = clamp(mix(rough, max(rough * .5, .08), wet * .7), .03, 1.);
  return s;
}
#endif
