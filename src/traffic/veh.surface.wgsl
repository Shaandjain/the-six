// Everything opaque on a vehicle. One draw per vehicle and level of detail; the material class sits in the vertex word.
#include </src/traffic/veh_common.wgsl>
fn surfaceVertex(v: VIn) -> VS {
#if PROXY
  return vehVertex(v, .014);  // shadow stand-in: slightly slimmer than the detailed body, so it cannot shade it
#else
  return vehVertex(v, 0.);
#endif
}
fn lampLevel(v: Veh, c: u32) -> f32 {
  if (v.parked || c == 0u) { return 0.; }
  return f32((vehStates[v.slot].lamps[c >> 2u] >> ((c & 3u) * 8u)) & 255u) / 255.;
}
// nominal radiance of a fully lit lamp, in units of 100 cd/m2
const LAMP_NITS = array<f32, 16>(0., 300., 5200., 9000., 420., 420., 34., 260., 320., 30., 9., 46., 22., 2400., 260.,
  2.);

/** clear-coat paint: solid, metallic or pearl, decided by the vehicle's hash and its colour */
fn paint(s: ptr<function, Surface>, c: vec3f, v: Veh, dist: f32) {
  // bright fleet colours are solid
  let l = luma(c);
  let h = vh(v, 3u);
  var m = select(step(.22, h), step(.62, h), l > .55);
  let chroma = maxc(c) - min(c.r, min(c.g, c.b));
  if (chroma > .35 * maxc(c) && l > .12) { m = 0.; }
  // flakes blend together two steps away
  (*s).model = M_CARPAINT;
  (*s).albedo = c;
  (*s).metal = m * mix(.55, .3, smoothstep(.3, .7, l));
  (*s).rough = mix(.5, .34, m);
  (*s).aux = m * mix(.32, .10, smoothstep(.15, .6, l)) * (1. - smoothstep(1.2, 3.5, dist));
}
// Ontario: blue characters on white, four letters, crown, three digits
fn plate(s: ptr<function, Surface>, uv: vec2f, du: vec2f, v: Veh) {
  let sz = vec2f(.305, .152);
  let q = uv * sz;
  let px = max(length(du * sz) * .75, 1e-6);
  let face = vec3f(.80, .82, .82);
  let blue = vec3f(.012, .055, .24);
  var ink = 0.;
  let row = (q.y - .0375) / .080;
  let x = (q.x - .0145) / .0345;
  let cell = i32(floor(x));
  let fw = px / .0345 * 52.;
  if (cell >= 0 && cell < 8) {
    var g = 0u;
    let h = v.hash;
    if (cell < 4) {
      let r = hash2U(h, 70u + u32(cell));
      g = select(r % 26u, 2u, cell == 0);
    } else if (cell > 4) {
      g = 26u + hash2U(h, 80u + u32(cell)) % 10u;
    }
    ink = glyphInk(g, vec2f(fract(x), row), fw);
    if (cell == 4) {
      ink = sdfInk(vec2f(936. + fract(x) * 52., clamp(row, 0., 1.) * 84.), fw) * step(0., row) * step(row, 1.) * .9;
    }
  }
  ink = max(ink, wordInk(vec2f((q.x - .095) / .115, (q.y - .008) / .0213), vec4f(ONT_X, ONT_Y, 260., 48.),
    px / .0213 * 48.));
  ink = max(ink, wordInk(vec2f((q.x - .075) / .155, (q.y - .127) / .0163), vec4f(SLO_X, SLO_Y, 380., 40.),
    px / .0163 * 40.));
  let e = min(min(q.x, sz.x - q.x), min(q.y, sz.y - q.y));
  (*s).albedo = mix(face, blue, ink * .96) * mix(.6, 1., smoothstep(0., .003, e));
  (*s).rough = .38;
}
// openings are darkness with a glossy web in front
fn grille(s: ptr<function, Surface>, uv: vec2f, du: vec2f, kind: u32) {
  let fw = max(length(du), 1e-6);
  var web = 0.;
  var avg = .45;
  if (kind == 0u) {
    let c = abs(fract(uv.y / .016) - .5);
    web = smoothstep(.20, .26, c);
    avg = .5;
  }
  else if (kind == 1u) {
    let p = uv / .019;
    let r = vec2f(1., 1.7320508);
    let a = (fract(p / r) - .5) * r;
    let b = (fract((p - r * .5) / r) - .5) * r;
    let g = select(b, a, dot(a, a) < dot(b, b));
    let d = max(abs(g.x), dot(abs(g), normalize(r)));
    web = smoothstep(.36, .42, d);
    avg = .34;
  }
  else {
    let c = abs(fract(uv / .0075) - .5);
    web = smoothstep(.26, .36, max(c.x, c.y));
    avg = .5;
  }
  let far = smoothstep(.0035, .010, fw);
  web = mix(web, avg, far);
  (*s).albedo = vec3f(.004) + (*s).albedo * web * .8;
  (*s).rough = mix(.75, .32, web);
  (*s).ao *= mix(.12, 1., web);
}
fn tyre(s: ptr<function, Surface>, uv: vec2f, du: vec2f, lp: vec3f, k: u32, v: Veh) {
  let size = vehTypes[v.ty].misc;
  let q = lp - vehTypes[v.ty].wheels[max(k, 1u) - 1u].xyz;
  let r = length(q.yz) / size.x;
  let w = uv.y / size.y;
  let fw = du.x * size.x + du.y;
  var c = vec3f(.021, .0205, .020);
  var ao = 1.;
  if (r > .97) {
    let near = 1. - smoothstep(.002, .007, fw);
    let g = smoothstep(.055, .035, abs(abs(w) - .30)) + smoothstep(.05, .03, abs(abs(w) - .62)) +
      smoothstep(.04, .02, abs(w));
    let sipe = smoothstep(.12, .04, abs(fract(uv.x * 11.5 + abs(w) * .8) - .5)) * step(.33, abs(w));
    ao = 1. - near * sat(g + sipe * .7) * .8;
    c *= 1.25;
  }
  else {
    let ring = smoothstep(.006, .002, abs(r - .955)) + smoothstep(.006, .002, abs(r - .775));
    let a = uv.x / TAU * 58.;
    let mark = step(.5, hashCell(vec2f(a, 1.), 3u)) * step(.84, r) * step(r, .895) *
      step(.62, fract(uv.x / TAU * 2. + .1));
    c *= 1. + .35 * ring + .30 * mark;
  }
  let dust = .35 + .65 * vh(v, 8u);
  (*s).albedo = mix(c, vec3f(.125, .115, .10), dust * .11);
  (*s).rough = .9;
  (*s).ao *= ao;
}
/** soft uneven film; every octave is turned so the lattice of the noise never shows */
fn film(p0: vec2f) -> f32 {
  var p = p0;
  var a = .5;
  var o = 0.;
  for (var i = 0u; i < 3u; i++) {
    o += a * vnoise(p, 5u + i);
    p = vec2f(p.x * 1.62 - p.y * 1.21, p.x * 1.21 + p.y * 1.62) + 11.7;
    a *= .5;
  }
  return o * 1.14;
}
/** drops on glass-smooth surfaces: tilts the normal */
fn beads(p: vec2f, fw: f32) -> vec2f {
  var o = vec2f(0.);
  for (var k = 0u; k < 2u; k++) {
    let c = select(.011, .0062, k == 1u);
    let q = p / c + f32(k) * 7.3;
    let id = floor(q);
    let h = hash2f(hashI2(vec2i(id), 91u + k), 3u);
    let d = (fract(q) - .3 - .4 * h) * 1.;
    let r = .16 + .20 * h.x;
    let l = length(d);
    if (l < r) { o += d / r * .9; }
  }
  return o * (1. - smoothstep(.0016, .005, fw));
}

fn surfaceFragment(i: V2F, front: bool) -> Surface {
  // derivatives first, branches later
  let du = fwidth(i.uv);
  let dl = fwidth(i.data.xyz);
  var s = defaultSurface();
  let w = i.ids.x;
  let mat = w & 63u;
  let lamp = (w >> 6u) & 15u;
  let v = vehOf(i.ids.y, i.ids.z);
  let T = &vehTypes[v.ty];
  let lp = i.data.xyz;
  let c = srgbToLinear(unpack4x8unorm(i.ids.w).rgb);
  s.ao = i.tan.w;
  s.albedo = c;
  var N0 = normalize(i.nrm);
  if (onBody(w)) { N0 = bodyNormal(v.ty, lp, N0, i.tan.xyz, maxc(dl)); }
  s.normal = N0;
  // inside a shut line the sun does not reach, which no shadow map can tell
  let toCam = frame.camPos.xyz - i.wpos;
  let dist = length(toCam);
  var grime = 1.;
  let kind = (w >> 18u) & 15u;
  let on = lampLevel(v, lamp);
  let slit = smoothstep(.62, .12, i.tan.w);
  switch (mat) {
    case V_PAINT: {
      paint(&s, srgbToLinear(unpack4x8unorm(i.ids.y).rgb) * c * (1. - .92 * slit), v, dist);
    }
    case V_PAINT2: { paint(&s, c * (1. - .92 * slit), v, dist); }
    // satin: sheet metal and fibreglass of truck boxes, hazard boards
    case V_PAINT3: {
      s.albedo = c * (1. - .92 * slit);
      s.rough = .42;
    }
    case V_BLACK: {
      s.rough = .62;
      grime = .6;
    }
    case V_GLOSSBLACK: {
      s.rough = .10;
      s.albedo *= .6;
    }
    case V_CHROME: {
      s.metal = 1.;
      s.rough = .09;
    }
    case V_TYRE: { tyre(&s, i.uv, du, lp, (w >> 10u) & 15u, v); grime = .14; }
    // every fourth car came with black rims
    case V_RIM: {
      s.metal = select(.38, .0, maxc(c) < .08);
      s.rough = .30;
      if ((*T).misc.w < .5 && vh(v, 12u) < .28) {
        s.albedo *= .09;
        s.metal = 0.;
      }
      let q = lp - (*T).wheels[max((w >> 10u) & 15u, 1u) - 1u].xyz;
      s.albedo = mix(s.albedo, vec3f(.10, .085, .07),
        sat(vh(v, 9u) * 1.1 - .25) * .45 * smoothstep(.75, .25, length(q.yz) / (*T).misc.x));
      grime = .6;
    }
    case V_DISC: {
      s.metal = 1.;
      s.rough = .34;
      s.albedo = mix(s.albedo, vec3f(.24, .09, .035), sat(select(0., vh(v, 10u) * 1.2 - .5, v.parked)) * .8);
    }
    case V_CABIN: {
      s.rough = .78;
      grime = 0.;
    }
    case V_SEAT: {
      s.rough = .92;
      s.albedo *= select(vec3f(1.), vec3f(2.4, 2.1, 1.75), vh(v, 11u) < .22) * (.9 + .2 * hashCell(i.uv * 260., 4u));
      grime = 0.;
    }
    case V_UNDER: {
      s.rough = .95;
      grime = .7;
    }
    case V_LAMP: {
      s.rough = .22;
      s.albedo = c * .55;
      let lens = mix(.72 + .56 * smoothstep(.42, .12, length(fract(i.uv / .013) - .5)), 1.,
        smoothstep(.003, .008, max(du.x, du.y)));
      var e = LAMP_NITS[lamp] * on;
      // three quick flashes per side, then the other side
      if (lamp == 13u) {
        let t = fract(frame.time.x * 1.9 + f32(v.hash & 63u) / 64.);
        let side = select(t, fract(t + .5), lp.x > 0.);
        e *= step(side, .5) * step(.35, fract(side * 6.));
      }
      // strips beside the streetcar doors
      if (kind == 1u && !v.parked) { e = 60. * smoothstep(0., .08, vehStates[v.slot].a.z); }
      // round lamps of buses and trucks: diodes behind a wide lens, so the same light from a larger face
      if (kind == 2u) {
        let q = lp.xy / .0135;
        let d = length(vec2f(fract(q.x + .5 * floor(q.y % 2.)), fract(q.y)) - .5);
        e *= .22 * mix(.25 + 4. * smoothstep(.30, .12, d), 1., smoothstep(.003, .009, maxc(dl)));
      }
      if (lamp == 2u || lamp == 3u) {
        let a = sat(dot(normalize(toCam), normalize(i.tan.xyz)));
        e *= .012 + .10 * pow(a, 6.) + pow(a, 70.);
      }
      let tone = select(mix(c * c, c, .35) / max(maxc(c), .05), vec3f(1., .36, .022), lamp == 4u || lamp == 5u);
      s.emissive = tone * e * lens;
      grime = .35;
    }
    case V_REFLECTOR: {
      s.metal = 1.;
      s.rough = .20;
      let t = abs(fract(i.uv / .011) - .5) - .25;
      let B = basis(N0);
      let k = 1. - smoothstep(.002, .006, max(du.x, du.y));
      s.normal = normalize(N0 + (B[0] * sign(t.x) + B[1] * sign(t.y)) * .30 * k);
      s.rough = mix(.42, .16, k);
    }
    // the recess around a plate is shallow, one value per corner makes it too dark; two small lamps above the rear one
    case V_PLATE: {
      plate(&s, i.uv, du, v);
      s.ao = .5 + .5 * s.ao;
      if (lp.z > 0.) {
        s.emissive = s.albedo * vec3f(1., .95, .86) * lampLevel(v, 9u) * mix(.20, .06, i.uv.y);
      }
    }
    case V_GRILLE: { grille(&s, i.uv, du, kind); }
    case V_GLASSOPAQUE: {
      s.model = M_GLASS;
      s.rough = .04;
      s.aux = .12;
      s.albedo = c * .5;
    }
    case V_SIGN: {
      let cell = i.uv * vec2f(160., 20.);
      let sg = select(vehStates[v.slot].ids.y, 0u, v.parked);
      let fw = max(du.x * 160., du.y * 20.);
      let o = vec2f(f32(sg % 6u) * 160., SIGN_Y + f32(sg / 6u) * 20.);
      let lit = textureLoad(vehAtlas, vec2i(o + clamp(cell, vec2f(0.), vec2f(159.9, 19.9))), 0).r;
      let dot_ = smoothstep(.46, .30, length(fract(cell) - .5));
      let far = textureSampleLevel(vehAtlas, sampClamp, (o + clamp(cell, vec2f(.5), vec2f(159.5, 19.5))) / ATLAS,
        clamp(log2(max(fw, 1e-3)), 0., 4.)).r * .42;
      var q = mix(lit * dot_, far, smoothstep(.35, .8, fw));
      // run number
      if (kind == 1u) {
        let g = vec2f(i.uv.x * 2., i.uv.y);
        let leds = vec2f(8., 12.);
        let e = vec2f(fract(g.x), g.y) * leds;
        let ink = glyphInk(26u + hash2U(v.hash, 33u + u32(g.x)) % 10u, (floor(e) + .5) / leds, 4.);
        q = ink * mix(smoothstep(.5, .3, length(fract(e) - .5)), .42, smoothstep(.35, .8, du.y * leds.y));
      }
      // dimmed after dark
      s.albedo = vec3f(.006, .005, .004);
      s.rough = .25;
      s.emissive = vec3f(1., .43, .035) * q * mix(150., 7., sat(frame.skyAvg.w)) * select(1., 0., v.parked);
    }
    case V_RUBBER: { s.rough = .85; }
    case V_STEEL: {
      s.metal = .7;
      s.rough = .5;
    }
    // kind 0 jacket, 1 trousers, 2 fixed colour
    case V_CLOTH: {
      s.model = M_CLOTH;
      s.rough = .9;
      s.aux = .3;
      s.albedo = c;
      grime = 0.;
      if (kind < 2u) {
        let k = hash2U(v.hash, 21u + kind) & 7u;
        s.albedo = c * hexc(select(array<u32,
          8>(0x23262bu, 0x30415cu, 0x6a5a48u, 0x7a7d80u, 0x6e2424u, 0x2c4636u, 0xa89c8au, 0x1a1c20u)[k], array<u32,
          8>(0x1d1f23u, 0x2a3a55u, 0x3c4048u, 0x26282cu, 0x5a5242u, 0x1f2a40u, 0x35373au, 0x1a1c20u)[k], kind == 1u));
      }
    }
    case V_SKIN: {
      s.model = M_SKIN;
      s.rough = .55;
      s.albedo = c * mix(.35, 1.15, vh(v, 22u));
      grime = 0.;
    }
    case V_ALU: {
      s.metal = 1.;
      s.rough = .42;
    }
    case V_STEP: { s.rough = .8; }
    case V_SCREEN: {
      s.rough = .12;
      s.albedo = vec3f(.01);
      let q = floor(i.uv * 60.);
      s.emissive = c * (.3 + .9 * hashCell(q, 6u)) * select(.35, 1.1, frame.skyAvg.w > .5) * select(1., 0., v.parked);
      grime = 0.;
    }
    case V_BAG: {
      s.rough = .62;
      s.albedo = c * hexc(array<u32, 5>(0xc8301cu, 0x12857au, 0xd97018u, 0x1c1d1fu,
        0x1f5fa8u)[hash2U(v.hash, 24u) % 5u]);
      grime = .5;
    }
    default: {}
  }
  // lit saloon: its surfaces glow as under the ceiling lamps; far away a pane stands for the whole interior
  if (lamp == 10u && mat != V_LAMP) {
    if (mat == V_GLASSOPAQUE) {
      let q = i.uv;
      let pane = smoothstep(.02, .07, abs(fract(q.x / 1.36) - .5) * 1.36 - .04);
      let seats = smoothstep(1.50, 1.72, q.y + .14 * vnoise(vec2f(q.x * 2.1, f32(v.hash & 255u)), 7u));
      s.emissive = vec3f(1., .88, .66) * on * .42 * smoothstep(1.26, 1.34, q.y) * mix(.28, 1., seats) *
        mix(1., pane, step(1.2, q.y));
    }
    // seats and floor face the lamps, walls get half, the ceiling only what comes back
    else {
      s.emissive = s.albedo * vec3f(1., .91, .76) * on * s.ao * mix(.26, .85, smoothstep(-.4, 1., N0.y)) *
        mix(.6, 1.1, smoothstep(.4, 2.4, lp.y));
    }
    grime = select(0., 1., mat == V_GLASSOPAQUE);
  }
  // ---- road film: dust and spray low on the body, behind the wheels and across the tail; salt in winter; darker when
  // wet
  let wet = frame.weather.x;
  let snow = frame.weather.z;
  let up = N0.y;
  if (grime > 0.) {
    let d0 = select(vehStates[v.slot].a.w, mix((*T).dims.w, 1., ownDirt(v) * .6 + .04), v.parked);
    let q = vec2f(lp.z + lp.x * .7, lp.y);
    let n = film(q * 1.7 + vh(v, 6u) * 40.);
    let fine = film(q * 21.);
    let low = smoothstep(.92, .22, lp.y);
    let dims = (*T).dims;
    let tail = smoothstep(.86, 1., lp.z / dims.z) * smoothstep(dims.y * 2., .3, lp.y);
    var spray = 0.;
    for (var k = 0u; k < 8u; k += 2u) {
      let c = (*T).wheels[k];
      if (c.y > 0.) {
        let dz = lp.z - c.z - c.y * 1.15;
        spray = max(spray, exp(-dz * dz * 9.) * smoothstep(c.y * 2.6, c.y * .7, lp.y));
      }
    }
    var k = sat(d0 * (.07 + low * low * .55 + spray * .45 + tail * .28 + .12 * sat(up)) * (.35 + 1.1 * n) *
      (.8 + .4 * fine)) * grime;
    var col = vec3f(.185, .165, .140);
    let winter = winterShare();
    if (winter > 0.) {
      let salt = winter * (.2 + .8 * vh(v, 7u)) *
        sat((smoothstep(1.35, .3, lp.y) * .75 + spray * .6 + tail * .5 + .05) * (.35 + 1.1 * n) * (.7 + .6 * fine)) *
        grime * (1. - .75 * wet);
      col = mix(col, vec3f(.44, .435, .42), salt / max(salt + k, 1e-3));
      k = max(k, salt * .8);
    }
    k *= 1. - .5 * wet;
    col *= 1. - .45 * wet;
    s.albedo = mix(s.albedo, col, k);
    s.metal *= 1. - k * .9;
    s.aux *= 1. - k;
    s.rough = mix(s.rough, mix(.8, .35, wet), k);
    s.emissive *= 1. - .7 * k;
    // under a thick film the clear coat no longer mirrors anything
    if (s.model == M_CARPAINT && k > .42) { s.model = M_STANDARD; }
    if (wet > .2 && (s.model == M_CARPAINT || mat == V_GLOSSBLACK || mat == V_GLASSOPAQUE) && dist < 14.) {
      let a = abs(N0);
      let uvw = select(select(lp.zy, lp.xy, a.z > a.x), lp.xz, up > .55);
      let b = beads(uvw, maxc(dl) * 1.3) * wet;
      let B = basis(N0);
      s.normal = normalize(N0 + (B[0] * b.x + B[1] * b.y) * .38);
    }
    if (snow > 0. && mat != V_LAMP && mat != V_TYRE && mat != V_RIM) {
      let hold = select(.35 * step(1.2, lp.y), 1., v.parked);
      let sn = sat(smoothstep(.45, .85, up + (n - .5) * .35) * (snow * 1.6 - .1) * hold);
      s.albedo = mix(s.albedo, vec3f(.80, .82, .85), sn);
      s.rough = mix(s.rough, .65, sn);
      s.metal *= 1. - sn;
      if (sn > .5) {
        s.model = M_STANDARD;
        s.aux = 0.;
      }
    }
  }
  return s;
}
