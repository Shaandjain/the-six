// Things and signs made for missions M13 to M17 (parts_c.ts).
//  SIGN 0   a hand-made thing: vertex colour = paint, uv in metres, mat word = kind | roughness << 8 | amount << 16
//  (KIND in parts_c.ts)
//  SIGN 1   a drawing on a sheet, one layer of a texture array. Instance seed = layer | style << 8, tint alpha =
//  opacity, tint red = wind.
// Style 1: cloth held at its left edge, 2: lit from inside. Pure magenta in a drawing stands for light bulbs: they run
// around the sign.
//  MEMORY 1 the same sheet as light without a surface: something that used to hang here
//  CARPET 1 two centimetres of snow on a street, and the lane a plow has been through. uv = metres to the right of
//  that lane and along the piece, vertex red = 0 at the edge of the road,
// tint red and alpha = where the plow began and how far it has come on this piece
#include <common/material>
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}

#if CARPET
const PIECE = 48.;
const LANE = 3.3;
fn melted() -> f32 { return 1. - sat(frame.weather.z / .8); }
fn plowed(y: f32, t: vec2f) -> f32 {
  return smoothstep(t.x - .4, t.x + .4, y) * (1. - smoothstep(t.y - 1., t.y, y));
}
/** what the blade pushes to the right and what it spills on the left, metres high */
fn ridge(x: f32, p: vec2f) -> f32 {
  let r = (x - 2.) / .27;
  let l = (x + 1.95) / .15;
  return (.19 * exp(-r * r) + .055 * exp(-l * l)) * (.4 + 1.2 * fbm2(p * 1.2, 3, 31u));
}
/** x how high it lies, y how hard wheels have pressed it, z how much of it a plow has taken */
fn lie(x: f32, y: f32, p: vec2f, t: vec2f) -> vec3f {
  let n = fbm2(p * 1.3, 3, 33u) - .5;
  let c = plowed(y, t);
  let blade = c * (1. - smoothstep(1.48, 1.66, abs(x - .03) + n * .3));
  let l = abs(fract(x / LANE + .5) - .5) * LANE;
  let rut = (1. - smoothstep(.09, .26, abs(l - .78) + n * .25)) * (1. - blade);
  return vec3f(.02 - .013 * rut + .012 * n + ridge(x, p) * c, rut, blade);
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let tint = unpackColor(n.tint);
  let t = vec2f(tint.r, tint.a) * (PIECE + 2.) - vec2f(2., 0.);
  let p = v.pos + vec3f(0., ridge(v.uv.x, instPoint(n, v.pos).xz) * plowed(v.uv.y, t) * v.col.r * (1. - melted()), 0.);
  return VS(instPoint(n, p), instPrevPoint(n, p), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(t, v.col.r, 0.), vec4u(0u));
}
/** What is still there: all of it; behind a blade a few streaks; in the rain less and less, where wheels have been
 *  first. */
fn surfaceAlpha(i: V2F) -> f32 {
  let p = i.wpos.xz;
  let s = lie(i.uv.x, i.uv.y, p, i.data.xy);
  let n = fbm2(p * 2.1, 3, 35u);
  let streak = step(.8, vnoise(vec2f(i.uv.x * 8., i.uv.y * .3), 36u));
  return min(smoothstep(0., .35, i.data.z + (n - .5) * .5), select(1., streak, s.z > .5)) -
    step(n * 1.1 + .12, melted() * (1. + .45 * s.y));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let p = i.wpos.xz;
  let x = i.uv.x;
  let y = i.uv.y;
  let N = normalize(i.nrm);
  let R = normalize(i.tan.xyz);
  let F = cross(N, R);
  let near = 1. - smoothstep(.015, .12, max(length(dpdx(i.uv)), length(dpdy(i.uv))));
  let a = lie(x, y, p, i.data.xy);
  let e = .025;
  let gx = (lie(x + e, y, p + R.xz * e, i.data.xy).x - a.x) / e;
  let gy = (lie(x, y + e, p + F.xz * e, i.data.xy).x - a.x) / e;
  let m = sampleMaterial(materials[MAT_SNOW], i.uv);
  let dirt = sat(.05 + .42 * a.y + .3 * smoothstep(.05, .16, a.x) * vnoise(p * 7., 37u) + .25 * melted() +
    (vnoise(p * .8, 38u) - .5) * .18 - (m.height - .5) * .35);
  s.normal = normalize(N + (R * (m.nrm.x * .9 - gx) - F * (m.nrm.y * .9 + gy)) * near);
  s.albedo = mix(vec3f(.80, .82, .85), vec3f(.20, .175, .15), dirt) * (.86 + .28 * m.height) * mix(.7, 1., m.ao);
  s.rough = mix(.62, .34, a.y);
  return s;
}
#else
#if SIGN
@group(3) @binding(0) var signs: texture_2d_array<f32>;
@group(3) @binding(1) var signSampler: sampler;
fn flutter(d: f32, y: f32, t: f32, wind: f32) -> f32 {
  return d * (.02 + .1 * wind) * (sin(d * 6.5 - t * 13. + y * 1.4) + .45 * sin(d * 13. - t * 21. - y * 2.));
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let tint = unpackColor(n.tint);
  let style = n.seed >> 8u;
  var p = v.pos;
  var q = v.pos;
  var nrm = octDecode(v.nrm);
  let d = v.pos.x + .5;
  let t = frame.time.x;
  if ((style & 1u) != 0u) {
    p.z += flutter(d, v.pos.y, t, tint.r);
    q.z += flutter(d, v.pos.y, t - frame.time.y, tint.r);
    nrm = normalize(vec3f(-(flutter(d + .02, v.pos.y, t, tint.r) - flutter(d, v.pos.y, t, tint.r)) / .02, 0., 1.));
  }
  let size = vec2f(length(vec3f(n.m0.x, n.m1.x, n.m2.x)), length(vec3f(n.m0.y, n.m1.y, n.m2.y)));
  return VS(instPoint(n, p), instPrevPoint(n, q), instNormal(n, nrm), vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv,
    vec4f(tint.a, size, 0.), vec4u(n.seed & 255u, style, 0u, 0u));
}
fn drawn(i: V2F) -> vec4f { return textureSample(signs, signSampler, i.uv, i.ids.x); }
/** paint, and how much of a bulb is here */
fn bulbs(c: vec3f, i: V2F) -> vec4f {
  let b = max(0., min(c.r, c.b) - c.g);
  let run = smoothstep(.25, .6, abs(fract((i.uv.x * i.data.y + i.uv.y * i.data.z) * 1.7 - frame.time.x * 1.1) * 2. -
    1.));
  return vec4f(c - vec3f(b, 0., b), b * (.3 + .7 * run));
}
#if MEMORY
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  // it comes back in patches, like a name one tries to remember
  var s = defaultSurface();
  let t = drawn(i);
  let c = bulbs(t.rgb, i);
  let g = vnoise(i.uv * i.data.yz * 1.9 + vec2f(0., frame.time.x * .22), 5u);
  s.albedo = vec3f(0.);
  s.normal = normalize(i.nrm);
  s.rough = 1.;
  s.emissive = (c.rgb + vec3f(1., .72, .38) * c.a * 1.6) * GLOW;
  s.alpha = t.a * smoothstep(g * .8, g * .8 + .35, i.data.x * 1.15) * (.82 + .18 * g);
  return s;
}
#else
fn surfaceAlpha(i: V2F) -> f32 { return drawn(i).a; }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let t = drawn(i);
  let c = bulbs(t.rgb, i);
  s.normal = normalize(i.nrm) * select(-1., 1., front);
  s.albedo = c.rgb * .85;
  s.rough = .45;
  if ((i.ids.y & 1u) != 0u) {
    s.model = M_CLOTH;
    s.aux = .3;
    s.rough = .8;
  }
  if ((i.ids.y & 2u) != 0u && front) { s.emissive = c.rgb * mix(14., 2.2, frame.skyAvg.w); }
  s.emissive += vec3f(1., .7, .36) * c.a * mix(60., 9., frame.skyAvg.w);
  return s;
}
#endif
#else
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv,
    vec4f(srgbToLinear(v.col.rgb) * srgbToLinear(unpackColor(n.tint).rgb), v.col.a), vec4u(v.mat, 0u, 0u, 0u));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let amount = f32((i.ids.x >> 16u) & 255u) / 255.;
  let px = max(length(dpdx(i.uv)), length(dpdy(i.uv)));
  let N = normalize(i.nrm);
  let near = 1. - smoothstep(.002, .012, px);
  s.albedo = i.data.rgb;
  s.ao = i.data.a;
  s.rough = f32((i.ids.x >> 8u) & 255u) / 255.;
  s.normal = N;
  switch (i.ids.x & 255u) {
    // cloth
    case 1u: {
      let w = vnoise(i.uv * 140., 3u);
      s.albedo *= mix(1., .82 + .36 * w, near);
      s.model = M_CLOTH;
      s.aux = amount;
      s.rough = .85;
    }
    // metal
    case 2u: {
      s.metal = 1.;
      s.rough = clamp(s.rough + (vnoise(i.uv * 23., 4u) - .5) * .16, .05, 1.);
    }
    case 3u: {  // wood under varnish: long grain, and the stripes across it that fine maple has
      let g = fbm2(vec2f(i.uv.x * 95., i.uv.y * 3.5), 3, 6u);
      let band = sin(i.uv.y * 150. + 5. * vnoise(i.uv * vec2f(9., 14.), 8u));
      let fade = 1. - smoothstep(.004, .02, px);
      s.albedo *= mix(1., mix(.62, 1.3, g), fade) * (1. + amount * .3 * band * fade);
      s.model = M_CARPAINT;
      s.aux = 0.;
    }
    // light, amount 1 = 6400 cd/m2
    case 4u: {
      s.emissive = i.data.rgb * amount * amount * 64.;
      s.albedo = vec3f(.03);
    }
    case 5u: {
      s.model = M_SKIN;
      s.rough = .5;
    }
    case 6u: {  // terrazzo: chips of three stones in cement, ground flat and waxed
      let k = vec2f(62., 58.);
      let h = hashCell(i.uv * k + 3. * vnoise(i.uv * 21., 2u), 11u);
      let c = select(select(vec3f(.62, .58, .5), vec3f(.13, .12, .11), h > .72), vec3f(.36, .2, .13), h > .9);
      let chip = step(.34, h) * (1. - smoothstep(.006, .02, px));
      s.albedo = mix(s.albedo, c, chip * .75);
      s.rough = mix(.16, .24, h);
    }
    // brushed steel, lines along v
    case 7u: {
      s.metal = 1.;
      s.rough = .26 + .2 * mix(.5, vnoise(vec2f(i.uv.x * 900., i.uv.y * 3.), 9u), 1. - smoothstep(.0005, .003, px));
    }
    case 8u: {  // snow: lumps, what was on the road, and from close by the single crystals, a few of which are mirrors
      let p = i.wpos.xz * 5.;
      let e = .35;
      let h = fbm2(p, 3, 13u);
      let gx = fbm2(p + vec2f(e, 0.), 3, 13u) - h;
      let gz = fbm2(p + vec2f(0., e), 3, 13u) - h;
      let fine = 1. - smoothstep(.0005, .003, px);
      let q = vec2f(i.wpos.x + i.wpos.y * .7, i.wpos.z - i.wpos.y * .7) * 380.;
      let a = fbm2(q, 2, 41u);
      let b = vec2f(fbm2(q + vec2f(.5, 0.), 2, 41u), fbm2(q + vec2f(0., .5), 2, 41u)) - a;
      s.normal = normalize(N - vec3f(gx, 0., gz) * 1.9 * (1. - smoothstep(.02, .15, px)) - vec3f(b.x, 0., b.y) * 1.7 *
        fine);
      s.albedo = mix(vec3f(.8, .82, .85), vec3f(.32, .29, .26), sat((h - .42) * 2.6) * amount) *
        mix(1., .72 + .5 * a, fine);
      s.rough = mix(.9, .16, step(.986, hashCell(floor(q * .6), 43u)) * fine);
    }
    // glazed wall tile, 20 x 10 cm in a running bond: every one fired a little differently, the grout older than all
    // of them
    case 9u: {
      let row = floor(i.uv.y / .1);
      let q = vec2f(i.uv.x / .2 + .5 * (row - 2. * floor(row * .5)), i.uv.y / .1);
      let f = abs(fract(q) - .5) * vec2f(.2, .1);
      let w = max(px, .0012);
      let gap = max(smoothstep(.0985 - w, .0985 + w, f.x), smoothstep(.0485 - w, .0485 + w, f.y));
      let h = hashCell(floor(q), 21u);
      s.albedo = mix(s.albedo * mix(.82, 1.16, h), vec3f(.3, .27, .23), gap * .8);
      s.rough = mix(s.rough * mix(.8, 1.3, h), .9, gap);
    }
    case 10u: {  // oak strips along v that nobody has sanded since they were laid, each with its own tone and grain
      let q = vec2f(i.uv.x / .07, i.uv.y / .42 + .37 * floor(i.uv.x / .07));
      let h = hashCell(floor(q), 23u);
      let f = abs(fract(q) - .5) * vec2f(.07, .42);
      let w = max(px, .0008);
      let gap = max(smoothstep(.0345 - w, .0345 + w, f.x), smoothstep(.2095 - w, .2095 + w, f.y));
      let g = fbm2(vec2f(i.uv.x * 130. + h * 40., i.uv.y * 5.), 3, 24u);
      s.albedo *= mix(.72, 1.28, h) * mix(1., mix(.75, 1.2, g), near) * (1. - .6 * gap);
      s.rough = s.rough * mix(.85, 1.2, g);
    }
    default: {}
  }
  return s;
}
#endif
#endif
