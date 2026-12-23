#include </src/props/prop_common.wgsl>
#include <common/heightfield>
#include <common/hours>
// One surface for the whole street kit. mat word: finish 0..7 | kind 8..11 | param 12..23 | variant group 24..31
// (src/props/format.ts).
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
// cloth motion: 1 flag streaming along +X, 2 hanging banner, 3 awning edge
fn flutter(p: vec3f, uv: vec2f, wave: u32, phase: f32) -> vec3f {
  let t = frame.time.x;
  let w = min(frame.wind.z, 14.) / 14.;
  if (wave == 1u) {
    let k = uv.x;
    let a = k * (.05 + .16 * w);
    return vec3f(-k * k * .12 * (1. - w),
      sin(k * 7. - t * (4. + 7. * w) + phase + uv.y) * a * .35 - k * k * (1. - w) * .32,
      sin(k * 9. - t * (5. + 8. * w) + phase + uv.y * 1.7) * a);
  }
  if (wave == 2u) {
    let k = sin(uv.x * PI) * sin(uv.y * PI);
    return vec3f(0., 0., sin(t * 1.7 + phase + uv.y * 4.) * k * (.02 + .1 * w));
  }
  return vec3f(0., sin(t * 3.1 + phase + uv.x * 14.) * (.004 + .02 * w) * uv.y, 0.);
}
// Animals: pivot of every bone and its swing (radians for legs, length for the tail). Rows of 8: body, head, tail,
// fore left, fore right, hind left / wing, hind right / wing
// raccoon
// squirrel
// pigeon
// gull
const BONES = array<vec4f, 32>( vec4f(0.), vec4f(0., .25, -.19, 0.), vec4f(0., .205, .25, .3),
  vec4f(.062, .2, -.13, .62), vec4f(-.062, .2, -.13, .62), vec4f(.07, .2, .15, .55), vec4f(-.07, .2, .15, .55),
  vec4f(0.), vec4f(0.), vec4f(0., .088, -.066, 0.), vec4f(0., .055, .07, .2), vec4f(.02, .06, -.055, .8),
  vec4f(-.02, .06, -.055, .8), vec4f(.03, .06, .045, .9), vec4f(-.03, .06, .045, .9), vec4f(0.), vec4f(0.),
  vec4f(0., .165, -.08, 0.), vec4f(0.), vec4f(.018, .085, .01, .6), vec4f(-.018, .085, .01, .6),
  vec4f(.03, .115, 0., 1.), vec4f(-.03, .115, 0., 1.), vec4f(0.), vec4f(0.), vec4f(0., .225, -.12, 0.), vec4f(0.),
  vec4f(.022, .12, .01, .55), vec4f(-.022, .12, .01, .55), vec4f(.045, .15, 0., 1.), vec4f(-.045, .15, 0., 1.),
  vec4f(0.), );
fn rotX(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}
fn rotY(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
fn rotZ(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}
struct Posed { p: vec3f, n: vec3f }
// live record: step phase, stride 0..1, look angle, nod angle
fn animal(p: vec3f, n: vec3f, code: u32, rec: u32) -> Posed {
  let b = code & 7u;
  if (b == 0u || rec == 0u) { return Posed(p, n); }
  let B = BONES[code & 31u];
  let ph = bitcast<f32>(propData[rec]);
  let go = bitcast<f32>(propData[rec + 1u]);
  var q = p - B.xyz;
  var m = n;
  let sp = code >> 3u;
  if (b == 1u) {
    let look = bitcast<f32>(propData[rec + 2u]);
    let nod = bitcast<f32>(propData[rec + 3u]);
    q = rotY(rotX(q, nod), look);
    m = rotY(rotX(m, nod), look);
    if (sp == 2u) { q.z -= .014 * go * sin(ph * 2.); }
  }
  else if (b == 2u) {
    let k = sat(length(q) / B.w);
    let a = (.3 * sin(frame.time.x * 1.1 + f32(rec) + k * 1.8) + .3 * go * sin(ph + k)) * k;
    q = rotX(rotY(q, a), .12 * go * sin(ph * 2.) * k);
    m = rotY(m, a);
  }
  else if (sp >= 2u && b >= 5u) {
    let gull = sp == 3u;
    let a = select(sin(ph) * .95 * go + .15, sin(ph) * .5 * go, gull);
    let k = 1. + .5 * sat(-cos(ph)) * sat(abs(q.x) * select(4., 2.2, gull) - .5);
    let g = select(-a, a, b == 5u) * k;
    q = rotZ(q, g);
    m = rotZ(m, g);
  }
  else {
    var off = select(0., PI, b == 4u || b == 5u);
    if (sp == 1u) { off = select(0., 2.5, b >= 5u); }
    let a = B.w * go * sin(ph + off);
    q = rotX(q, a);
    q.y += .22 * abs(B.y) * go * max(cos(ph + off), 0.);
    m = rotX(m, a);
  }
  return Posed(q + B.xyz, m);
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let g = v.mat >> 24u;
  if (g >= 128u && ((g >> ((n.seed >> (2u * ((g >> 4u) & 7u))) & 3u)) & 1u) == 0u) {
    let o = instOrigin(n);
    return VS(o, o, vec3f(0., 1., 0.), vec4f(1., 0., 0., 1.), vec2f(0.), vec4f(0.), vec4u(0u));
  }
  var p = v.pos;
  var nl = octDecode(v.nrm);
  let kind = (v.mat >> 8u) & 15u;
  let wave = select(0u, (v.mat >> 18u) & 7u, kind == 10u) | select(0u, (v.mat >> 20u) & 7u, kind == 2u || kind == 3u);
  if (wave != 0u) { p += flutter(p, v.uv, wave, f32(n.seed & 255u) * .025); }
  if (kind == 15u) { let a = animal(p, nl, (v.mat >> 12u) & 255u, n.tint); p = a.p; nl = a.n; }
  return VS(instPoint(n, p), instPrevPoint(n, p), instNormal(n, nl), vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv,
    vec4f(v.col.r, v.col.g, v.pos.y, v.col.a), vec4u(v.mat, n.seed, n.tint, v.ii));
}
// 1 while a feature of `size` metres is resolved, 0 when it is under a pixel
fn fadeAt(fw: f32, size: f32) -> f32 { return sat(1.6 - fw / size * 2.2); }
fn dots(uv: vec2f, n: vec2f, fw: vec2f) -> f32 {  // LED matrix, tends to its mean (.42) when small
  let q = fract(uv * n) - .5;
  let d = 1. - smoothstep(.26, .4, length(q));
  return mix(d, .42, sat(max(fw.x * n.x, fw.y * n.y) * 1.8 - .5));
}
const LAMP_LUM = array<vec4f, 9>(vec4f(1., .93, .82, 420.), vec4f(1., .74, .42, 85.), vec4f(1., .78, .5, 14.),
  vec4f(1., .8, .54, 13.), vec4f(1., .84, .62, 130.), vec4f(1., .95, .88, 45.), vec4f(1., .7, .38, 30.),
  vec4f(1., .78, .5, 480.), vec4f(1., .78, .5, 55.));
// SOURCE_RGB in format.ts, by axis 6 of the seed
const SOURCES = array<vec3f, 4>(vec3f(1., .445, .07), vec3f(.92, 1., .7), vec3f(1., .7, .42), vec3f(1., .88, .74));
const GLOWS = array<vec4f, 8>(vec4f(1., .62, .28, 60.), vec4f(1., .95, .9, 40.), vec4f(1., .06, .03, 30.),
  vec4f(.1, 1., .4, 25.), vec4f(.9, .95, 1., 60.), vec4f(1., .8, .55, 9.), vec4f(.4, .7, 1., 12.),
  vec4f(1., .45, .05, 40.));
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let w = i.ids.x;
  let F = getFinish(w & 255u);
  let kind = (w >> 8u) & 15u;
  let prm = (w >> 12u) & 0xfffu;
  let seed = i.ids.y;
  let N0 = normalize(i.nrm);
  var N = N0;
  let uv = i.uv;
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let fw = max(max(length(dx), length(dy)), 1e-5);
  let so = vec2f(f32(seed & 1023u), f32((seed >> 10u) & 1023u)) * .137;
  var c = F.color;
  var rough = F.rough;
  var metal = F.metal;
  var under = F.under;
  var tn = vec3f(0., 0., 1.);
  s.ao = i.data.w;
  var wearK = F.wear;
  var dirtK = F.dirt;
  var emis = vec3f(0.);
  var aux = 0.;
  var model = M_STANDARD;
  // ---- texture detail from the shared material arrays, relative to its own mean so the finish keeps its calibrated
  // colour
  if (F.tex > 0. || F.nrm > 0.) {
    let m = materials[F.mat];
    let muv = uv * F.uv + so;
    let t = sampleMaterialGrad(m, muv, dx * F.uv, dy * F.uv);
    let L = i32(m.ids.x);
    let a0 = textureSampleLevel(matAlbedo, sampRepeat, muv, L, 12.).rgb * m.tint.rgb;
    let n0 = textureSampleLevel(matNormal, sampRepeat, muv, L, 12.);
    c *= mix(vec3f(1.), clamp(t.albedo / max(a0, vec3f(.01)), vec3f(.25), vec3f(1.6)), F.tex);
    rough = sat(rough + (t.rough - sat(n0.z * m.rough.x + m.rough.y)) * F.tex);
    tn = normalize(vec3f(t.nrm.xy * F.nrm, 1.));
  }
  if (kind == 1u) {
    if ((prm & 64u) != 0u) {
      let k = (seed >> 14u) & 3u;
      if (k > 0u) {
        c = select(select(vec3f(.012, .014, .016), vec3f(.445, .068, .045), k == 1u && (prm & 1u) != 0u),
          vec3f(.009, .08, .076), k == 2u) * (.7 + .3 * luma(c) / luma(F.color));
        metal = 0.;
        rough = .44;
      }
    } else {
      c *= paletteColor(prm & 63u, seed + (prm >> 7u) * 0x9e3779u);
    }
  }
  // ---- artwork, lettering
  if (kind == 2u || kind == 3u || kind == 8u || kind == 9u) {
    let r0 = prm & 255u;
    var id = r0;
    let b = getRegion(r0);
    if (kind == 3u || kind == 9u) { id += (hashU(seed ^ (r0 * 7919u)) >> 3u) % max(b.count, 1u); }
    let g = getRegion(id);
    let t = sampleArt(g, uv, dx, dy);
    c = mix(c, t.rgb * .8, t.a);
    metal *= 1. - t.a;
    // a light box behind glass, or a printed sheet with four lamps along its foot
    if (kind >= 8u) {
      let on = select(litOne(USE_SIGN, signDice(seed)), frame.night.x, (prm & 512u) != 0u);
      if ((prm & 256u) != 0u) {
        let pool = .5 + .5 * cos((uv.x * 4. - .5) * 2. * PI);
        emis = c * on * (.7 + 1.1 * uv.y * uv.y * (.7 + .6 * pool));
      }
      else {
        emis = t.rgb * t.a * select(2.4, 1.6, (prm & 512u) != 0u) * on *
          smoothstep(.0, .03, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)) + .012);
        c *= .6;
        rough = .22;
      }
    }
    else {
      emis = c * retroLight(i.wpos, N0) * g.retro;
    }
  }
  if (kind == 4u) {
    let o = i.ids.z + 2u + (prm & 3u) * 2u;
    let style = prm >> 2u;
    let a = propData[o];
    let b = propData[o + 1u];
    let r = vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xfffu), f32((b >> 16u) & 0xfffu)) / TEXT_PX;
    let flag = (b >> 12u) & 15u;
    let strip = b >> 28u;
    let light = luma(F.color) > .4;
    var ink = select(vec3f(.82), vec3f(.02), light);
    if (light && style == 0u) {
      ink = array<vec3f, 4>(vec3f(.02), vec3f(.003, .06, .24), vec3f(.0, .12, .06),
        vec3f(.55, .055, .02))[min(flag, 3u)];
    }
    let asp = select(4.7, r.z / max(r.w, 1e-4), r.z > 0.);
    let q = min(uv, 1. - uv) * vec2f(asp, 1.);
    let e = min(q.x, q.y);
    let fe = max(fw, 1e-4);
    var k = select(.2, 0., light || style == 3u);
    if (r.z > 0.) {
      let tu = r.xy + clamp(uv, vec2f(.002), vec2f(.998)) * r.zw;
      let tx = textureSampleGrad(propText, sampClamp, tu, dx * r.zw, dy * r.zw);
      let px = max(length(dx * r.zw), length(dy * r.zw)) * TEXT_PX;
      let d = sat((tx.r - .5) * 12. / max(px, .35) + .5);
      k = mix(d, tx.g, smoothstep(.7, 1.6, px));
    }
    if (style == 1u) { k = max(k, 1. - smoothstep(.074 - fe, .074 + fe, e)); }
    if (style == 2u) {
      k = max(k, (1. - smoothstep(.045 - fe, .045 + fe, e)) * smoothstep(.012 - fe, .012 + fe, e));
      let am = smoothstep(-fe, fe, uv.y - 1. + f32(strip) / 15.) * step(.5, f32(strip));
      c = mix(c, vec3f(.77, .3, .02), am);
      ink = mix(ink, vec3f(.02), am);
    }
    if (style == 3u) {
      let row = min(u32(uv.y * 3.), 2u);
      let p = abs(vec2f((uv.x - .5) * asp, (uv.y * 3. - f32(row) - .5) / 3.)) - vec2f(.4 * asp, .137) + .035;
      let d = length(max(p, vec2f(0.))) + min(max(p.x, p.y), 0.) - .035;
      let box = (1. - smoothstep(-fe, fe, d)) * f32(row < strip);
      let late = f32((flag >> row) & 1u);
      let blue = vec3f(.004, .035, .27);
      ink = mix(vec3f(.82), blue, late);
      c = mix(c, mix(mix(vec3f(.62, .012, .016), c, late), blue, late * smoothstep(-.02 - fe, -.02 + fe, d)), box);
      k *= box;
    }
    c = mix(c, ink, k);
    emis = c * retroLight(i.wpos, N0);
  }
  // ---- procedural finish patterns, each faded out before it reaches a pixel
  switch (F.pat) {
    case 1u: {
      let f = fadeAt(fw, .012);
      if (f > 0.) {
        let cw = .048;
        let k = floor(uv.x / cw);
        let sgn = select(-1., 1., (i32(k) & 1) == 0);
        let y = fract((uv.y + sgn * (uv.x - k * cw)) / .03);
        let h = smoothstep(.04, .22, y) * (1. - smoothstep(.78, .96, y));
        let dv = (smoothstep(.02, .16, y) * (1. - smoothstep(.16, .3, y)) - smoothstep(.7, .84, y) *
          (1. - smoothstep(.84, .98, y)));
        tn = normalize(tn + vec3f(-sgn * dv * .5, dv * .5, 0.) * f);
        c *= mix(1., .55 + .5 * h, f);
        rough = mix(rough, .42 + .35 * (1. - h), f);
      }
    }
    case 2u: {
      let g = vnoise(vec2f(uv.x * 26., uv.y * .7) + so, 3u);
      let f = fadeAt(fw, .01);
      let cr = vnoise(vec2f(uv.x * 95., uv.y * 2.1) + so, 5u);
      let crack = smoothstep(.72, .9, cr) * f;
      c *= .74 + .5 * g;
      c *= 1. - .62 * crack;
      c = mix(c, vec3f(luma(c)) * vec3f(1.05, 1., .93), .45 * vnoise(uv * vec2f(6., .5) + so, 9u));
      tn = normalize(tn + vec3f((cr - .5) * 1.1 * f, 0., 0.));
      rough = .86;
    }
    case 3u: {
      let f = fadeAt(fw, .008);
      let q = fract(uv / .016 + vec2f(0., .5 * f32(i32(floor(uv.x / .016)) & 1))) - .5;
      let h = 1. - smoothstep(.26, .32, length(q));
      c *= 1. - mix(.24, h, f) * .92;
    }
    case 4u: {
      let q = uv * 62. + so * 9.;
      let e = vec2f(vnoise(q * .9, 11u), vnoise(q * .9 + 31., 12u)) * 1.8;
      let h = hashCell(q + e, 21u);
      let f = fadeAt(fw, .014);
      c *= 1. + (h - .5) * .3 * f;
      rough = sat(rough + (h - .5) * .22 * f);
    }
    case 5u: {
      let q = fract(uv.y / .09);
      let g = smoothstep(.02, .05, q) * (1. - smoothstep(.95, .98, q));
      c *= mix(.8, .25 + .75 * g, fadeAt(fw, .01));
    }
    case 6u: {
      let f = fadeAt(fw, .006);
      let q = uv * 160. + so;
      let a = vnoise(q, 31u);
      tn = normalize(tn + vec3f(vnoise(q + vec2f(.6, 0.), 31u) - a, vnoise(q + vec2f(0., .6), 31u) - a, 0.) * .8 * f);
    }
    case 7u: {
      let f = fadeAt(fw, .007);
      let h = hashCell(uv * 170. + so, 41u);
      c *= 1. + (h - .5) * .42 * f + (vnoise(uv * 5. + so, 42u) - .5) * .16;
    }
    case 8u: {
      let q = uv * 34. + so;
      let k = vec2f(vnoise(q * 1.3, 51u), vnoise(q * 1.3 + 17., 52u)) * 2.;
      let cell = floor(q + k);
      let h = hashCell(cell, 53u);
      let f = fadeAt(fw, .03);
      let h2 = hashCell(cell + 7.7, 54u);
      c *= (.55 + .9 * h);
      c = mix(c, c * vec3f(1.35, 1.1, .6), h2 * .5);
      tn = normalize(tn + vec3f(h - .5, h2 - .5, 0.) * 1.5 * f);
      s.ao *= .55 + .45 * mix(.7, h2, f);
      model = M_FOLIAGE;
      aux = .35;
    }
    case 9u: {
      let f = fadeAt(fw, .003);
      let q = fract(uv * 420.);
      c *= 1. - .1 * f * (step(.8, q.x) + step(.8, q.y));
      model = M_CLOTH;
      aux = .25;
    }
    case 10u: {
      let g = vnoise(vec2f(uv.x * 160., uv.y * 34.) + so, 61u) * .6 + vnoise(uv * 22. + so, 62u) * .4;
      let f = fadeAt(fw, .006);
      c *= mix(1., .45 + 1.1 * g, .4 + .6 * f);
      tn = normalize(tn + vec3f((g - .5) * 1.4 * f, 0., 0.));
      model = M_CLOTH;
      aux = .4;
    }
    case 11u: {
      let f = fadeAt(fw, .002);
      rough = sat(rough + (vnoise(vec2f(uv.x * 900., uv.y * 6.), 71u) - .5) * .18 * f);
    }
    case 13u: {
      let q = uv * 26. + so;
      let k = vec2f(vnoise(q, 81u), vnoise(q + 9., 82u)) * 1.6;
      let cell = floor(q + k);
      let h = hashCell(cell, 83u);
      let isF = step(.5, h);
      c = mix(vec3f(.035, .075, .018) * (.6 + h),
        paletteColor(7u, seed + u32(h * 5.)) * (.7 + .5 * hashCell(cell, 84u)), isF);
      tn = normalize(tn + vec3f(h - .5, hashCell(cell, 85u) - .5, 0.) * 1.6);
      model = M_FOLIAGE;
      aux = .4;
    }
    case 18u: {
      let q = (fract(uv / .044) - .5) * .044;
      let r = length(q);
      let f = fadeAt(fw, .009);
      let d = smoothstep(.0085, .0055, r) * smoothstep(.0, .004, r);
      tn = normalize(tn + vec3f(q / max(r, 1e-4) * vec2f(1., 1.) * d * .9 * f, 0.));
      c *= 1. + .16 * f * smoothstep(.007, .004, r);
    }
    // sheeting, and the eyes of a raccoon
    case 16u: {
      let q = fract(uv / .0125 + vec2f(0., .5 * f32(i32(floor(uv.x / .0125)) & 1))) - .5;
      c *= 1. - .12 * fadeAt(fw, .006) * smoothstep(.36, .46, max(abs(q.x), abs(q.y)));
      let base = select(c, vec3f(.5, .8, .35), F.rough < .1);
      emis = base * retroLight(i.wpos, N0);
    }
    // sign post, 11 mm holes
    case 19u: {
      let h = 1. - smoothstep(.005, .006, length(vec2f(uv.x - .0225, (fract(uv.y / .025) - .5) * .025)));
      c *= 1. - mix(.085, h, fadeAt(fw, .006)) * .93;
    }
    // checker plate
    case 20u: {
      let q = uv / .05;
      let id = floor(q);
      let o = (f32((i32(id.x) + i32(id.y)) & 1) - .5) * 2.;
      let p = (fract(q) - .5) * mat2x2f(.7071, .7071 * o, -.7071 * o, .7071);
      let h = smoothstep(1., .6, length(p * vec2f(2.3, 7.)));
      let f = fadeAt(fw, .012);
      c *= 1. + .45 * h * f;
      rough = mix(rough, .38, h * f);
      tn = normalize(tn + vec3f(p * vec2f(1., 5.) * h * 2. * f, 0.));
    }
    // quilted stainless
    case 21u: {
      let q = fract(vec2f(uv.x + uv.y, uv.x - uv.y) / .105) - .5;
      let f = fadeAt(fw, .02);
      tn = normalize(tn + vec3f(q.x + q.y, q.x - q.y, 0.) * .62 * f);
      c *= 1. - .5 * f * smoothstep(.44, .5, max(abs(q.x), abs(q.y)));
    }
    default: {}
  }
  // ---- wear: chipped edges with rust haloes, grime from the ground, corners and rain streaks
  let n1 = vnoise(uv * 9. + so, 101u);
  let n2 = mix(.5, vnoise(uv * 43. + so, 102u), fadeAt(fw, .02));
  let nn = n1 * .55 + n2 * .45;
  if (wearK > 0.) {
    let e = i.data.x;
    let chip = smoothstep(.76, .86, nn * .55 + e * .5 * (.5 + n1) + wearK * .16 + f32(seed >> 24u) / 255. * .08) *
      wearK;
    let rust = smoothstep(.55, .85, nn * .6 + e * .4 + wearK * .1) * F.rust;
    c = mix(c, under, sat(chip * 1.4));
    rough = mix(rough, .72, chip);
    c = mix(c, c * .45 + vec3f(.075, .026, .008), rust * .7);
    metal *= 1. - rust;
    rough = mix(rough, .85, rust);
  }
  if (dirtK > 0.) {
    let streak = vnoise(vec2f(uv.x * 31., uv.y * 1.3) + so, 103u);
    let up = sat(abs(N0.y) * 1.2 - .2);
    let g = sat(i.data.y * (.55 + .9 * n1) * 1.1 + mix(smoothstep(.55, .95, streak) * .3, n1 * .25, up)) * dirtK;
    c = mix(c, vec3f(.105, .088, .068) * (.7 + .6 * n2), g * .62);
    rough = mix(rough, .88, g * .6);
    metal *= 1. - g * .6;
  }
  // ---- things that shine
  let night = frame.night.x;
  if (kind == 5u) {
    let code = min(prm & 15u, 8u);
    let L = LAMP_LUM[code];
    let hue = select(L.rgb, SOURCES[(seed >> 12u) & 3u], (prm & 16u) != 0u);
    var k = 1.;
    if (code == 0u || code == 4u) {
      k = dots(uv, vec2f(6., 12.), vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y)))) * 2.2;
    }
    let on = night * f32((seed >> 16u) % 61u != 7u);
    c = mix(vec3f(.5, .5, .48), vec3f(.7), k * .3);
    rough = .18;
    metal = 0.;
    emis = hue * L.w * k * on;
    if (code == 2u || code == 3u) {
      emis *= .55 + .45 * sat(dot(N0, normalize(frame.camPos.xyz - i.wpos)));
    }
  }
  // signals: smooth lenses, luminance as measured on LED modules (52, 130, 68 by day), turned down after dark
  let dim = mix(1., .3, night);
  if (kind == 6u) {
    let head = prm >> 2u;
    let col = prm & 3u;
    let st = propData[i.ids.z] >> (head * 3u);
    let q = uv * 2. - 1.;
    let r = length(q);
    let ang = sat(dot(normalize(frame.camPos.xyz - i.wpos), N0));
    let beam = (.2 + .8 * pow(ang, 9.)) * mix(1.12, .72, r * r) * dim;
    const RED = vec3f(1., .035, .02) * 217.;
    const AMBER = vec3f(1., .48, .02) * 233.;
    const GREEN = vec3f(.02, .84, .47) * 109.;
    rough = .14;
    metal = 0.;
    if (col == 3u) {
      let a = sampleArt(getRegion(PED_ART + 12u), uv, dx, dy).r;
      c = vec3f(.018);
      emis = (GREEN * f32((st >> 2u) & 1u) + AMBER * f32((st >> 1u) & 1u)) * a * beam;
    }
    else {
      let on = f32((st >> col) & 1u);
      c = select(select(vec3f(.2, .215, .21), vec3f(.1, .045, .008), col == 1u), vec3f(.075, .008, .008), col == 0u) *
        (1.15 - .5 * r * r);
      emis = select(select(GREEN, AMBER, col == 1u), RED, col == 0u) * on * beam;
    }
  }
  if (kind == 7u) {
    let head = prm >> 1u;
    let word = (propData[i.ids.z + 1u] >> (head * 16u)) & 0xffffu;
    let mode = word & 3u;
    c = vec3f(.012);
    rough = .22;
    metal = 0.;
    let ang = (.25 + .75 * pow(sat(dot(normalize(frame.camPos.xyz - i.wpos), N0)), 3.)) * dim;
    const HAND = vec3f(1., .28, .02) * 90.;
    if ((prm & 1u) == 0u) {
      if (mode == 1u) {
        emis = vec3f(.97, .98, 1.) * 53. * sampleArt(getRegion(PED_ART), uv, dx, dy).r * ang;
      } else if (mode == 2u || (mode == 3u && fract(frame.time.x) < .5)) {
        emis = HAND * sampleArt(getRegion(PED_ART + 1u), uv, dx, dy).r * ang;
      }
    }
    else if ((word & 0x200u) != 0u) {
      let n = (word >> 2u) & 127u;
      let u2 = uv.x * 2.;
      let dg = select(n % 10u, n / 10u, u2 < 1.);
      if (!(u2 < 1. && n < 10u)) {
        emis = HAND * sampleArt(getRegion(PED_ART + 2u + dg), vec2f(fract(u2), uv.y), dx * vec2f(2., 1.),
          dy * vec2f(2., 1.)).r * ang;
      }
    }
  }
  if (kind == 11u) {
    let ph = fract(frame.time.x * .95 + f32(seed & 255u) / 255.);
    c = vec3f(.5, .16, .01);
    rough = .15;
    metal = 0.;
    emis = vec3f(1., .42, .03) * 70. * f32(ph < .18) * (.35 + .65 * night);
  }
  if (kind == 12u) {
    let G = GLOWS[min(prm, 7u)];
    c = vec3f(.5);
    rough = .2;
    metal = 0.;
    emis = G.rgb * G.w * max(frame.night.z * frame.night.z, .04);
  }
  if (kind == 13u) {
    c = vec3f(.02, .025, .02);
    rough = .12;
    metal = 0.;
    emis = vec3f(.5, .75, .6) * (.4 + .8 * step(.5, fract(uv.y * 5.)) * step(.2, hashCell(uv * vec2f(14., 5.), prm))) *
      .9;
  }
  if (kind == 14u) {  // basin water: two sets of ripples, more where jets fall
    let t = frame.time.x;
    let p = i.wpos.xz * 5.;
    let a = vec2f(vnoise(p + vec2f(t * 1.7, t * .6), 91u), vnoise(p * 1.07 + vec2f(-t * .8, t * 1.5), 92u));
    let b = vec2f(vnoise(p * 3.1 + vec2f(t * 3.1, 0.), 93u), vnoise(p * 3.3 - vec2f(0., t * 2.7), 94u));
    tn = normalize(vec3f((a - .5) * .34 + (b - .5) * .3 * fadeAt(fw, .05), 1.));
    c = mix(F.color, vec3f(.5, .56, .56), .35 * smoothstep(.72, .95, b.x * .6 + a.y * .5));
    rough = .06;
  }
  // ---- thin cloth lets the sun through
  if ((kind == 2u || kind == 3u) && (prm >> 8u) != 0u) {
    if (!front) { N = -N; }
    model = M_CLOTH;
    aux = .2;
    emis = c * frame.sunColor.rgb * sat(dot(-N, frame.sunDir.xyz)) * .3 * INV_PI *
      sunHeightVisibility(i.wpos + N * -.3);
  }
  if (kind == 10u) {
    let pal = prm & 63u;
    if (pal != 0u) {
      let col = paletteColor(pal - 1u, seed);
      c *= select(col, vec3f(.78, .76, .7), (prm & 0x200u) != 0u && (i32(floor(uv.x)) & 1) == 1);
    }
    if (!front) { N = -N; }
    model = M_CLOTH;
    aux = .2;
    let back = sat(dot(-N, frame.sunDir.xyz));
    emis = c * frame.sunColor.rgb * back * .28 * INV_PI * sunHeightVisibility(i.wpos + N * -.3);
  }
  s.normal = applyNormal(N, i.tan.xyz, tn);
  // ---- weather: a water film darkens and polishes, snow lies on what faces up
  let wet = frame.weather.x * (.35 + .65 * sat(N0.y + .6));
  c *= 1. - .28 * wet * (1. - metal);
  rough = mix(rough, max(rough * .45, .07), wet * .8);
  let snow = smoothstep(.35, .7, N0.y * (.75 + .5 * n1)) * smoothstep(.05, .5, frame.weather.z) *
    f32(kind != 10u || N0.y > .3);
  c = mix(c, vec3f(.78, .8, .83), snow);
  rough = mix(rough, .85, snow);
  metal *= 1. - snow;
  s.albedo = min(c, vec3f(.85));
  s.rough = rough;
  s.metal = metal;
  s.emissive = emis;
  s.model = model;
  s.aux = aux;
  return s;
}
