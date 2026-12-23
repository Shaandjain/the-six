#include <common/sky>
#include <common/noise>
#include <common/hash>
#include <sky/composite>
// Full-resolution sky behind everything: air and clouds from composite.wgsl plus the things that are too small or too
// bright for the panorama.
fn sunDisc(d: vec3f, clear: f32) -> vec3f {
  let c = dot(d, sky.sun.xyz);
  if (c < .99995 || clear <= 0.) { return vec3f(0.); }
  // limb darkening is stronger in the blue
  let x = acos(min(c, 1.)) / .00465;
  let mu = sqrt(max(0., 1. - x * x));
  let limb = pow(vec3f(max(mu, .02)), vec3f(.397, .503, .652));
  let L = specRGB(sunTrans(sky.atmo.z, d.y)) * limb * (smoothstep(1.03, .97, x) * clear / 6.79e-5 * 1.22);
  return L * min(1., 60000. / max(maxc(L), 1e-3));
}

// ---- the moon. Seas of the near side where they really are: x east, y north on the disc, angular radius, darkness
const kSeas = array<vec4f, 29>(vec4f(-.226, .545, .314, 1.), vec4f(.266, .469, .188, 1.), vec4f(.515, .148, .236, 1.),
  vec4f(.454, .017, .122, .9), vec4f(.821, .292, .133, 1.), vec4f(.774, -.087, .166, .9), vec4f(.765, -.242, .113, .8),
  vec4f(.56, -.262, .094, .9), vec4f(-.251, -.342, .183, .85), vec4f(-.568, -.413, .11, 1.),
  vec4f(-.401, -.174, .113, .8), vec4f(-.467, .105, .148, .75), vec4f(-.788, .309, .244, .95),
  vec4f(-.755, 0., .227, .95), vec4f(-.661, .616, .157, .8), vec4f(-.631, .276, .175, .7),
  vec4f(-.204, .839, .087, .7), vec4f(-.038, .839, .079, .7), vec4f(.145, .829, .079, .6), vec4f(.301, .799, .07, .5),
  vec4f(.061, .23, .073, .75), vec4f(0., .035, .07, .6), vec4f(-.154, .191, .079, .75), vec4f(-.367, .701, .07, .7),
  vec4f(-.923, -.096, .045, 1.), vec4f(-.1, .784, .03, 1.), vec4f(.536, .839, .079, .7), vec4f(.997, -.017, .105, .6),
  vec4f(.972, .225, .087, .6));
// Tycho, Copernicus, Kepler, Aristarchus, Proclus, Langrenus, Stevinus
const kRays = array<vec3f, 7>(vec3f(-.144, -.686, 1.), vec3f(-.339, .167, .55), vec3f(-.61, .141, .4),
  vec3f(-.674, .402, .6), vec3f(.7, .277, .35), vec3f(.865, -.155, .3), vec3f(.684, -.537, .35));
fn onDisc(p: vec2f) -> vec3f { return vec3f(p, sqrt(max(0., 1. - dot(p, p)))); }
fn moonAlbedo(q: vec3f) -> vec3f {
  // neighbouring seas run into each other
  let w = normalize(q + .22 * vec3f(fbm2(q.xy * 4. + 31., 5, 5u) - .47, fbm2(q.yx * 4. + 77., 5, 9u) - .47, 0.));
  var f = 0.;
  var seas = kSeas;
  var rays = kRays;
  for (var i = 0; i < 29; i++) {
    let s = seas[i];
    f += s.w * exp(-1.15 * sq(acos(clamp(dot(w, onDisc(s.xy)), -1., 1.)) / s.z));
  }
  let land = 1. - smoothstep(.22, .62, f + .35 * (fbm2(q.xy * 9. + 5., 4, 14u) - .47));
  var L = mix(.44, .84, land) * (.8 + .43 * fbm2(q.xy * 15., 5, 21u));
  for (var i = 0; i < 7; i++) {
    let s = rays[i];
    let c = onDisc(s.xy);
    let a = acos(clamp(dot(q, c), -1., 1.));
    let v = q - c;
    let th = atan2(v.y, v.x);
    let streak = vnoise(vec2f(th * 3.5 + 20., s.x * 40.), 3u);
    L += s.z * (.4 * exp(-sq(a / .035)) + exp(-a / (.32 * s.z + .02)) * .34 * streak * streak);
  }
  return L * mix(vec3f(.93, .97, 1.08), vec3f(1.04, 1., .93), land);
}
fn moonDisc(d: vec3f, px: f32) -> vec4f {  // rgb, a = share of the pixel it covers
  let m = sky.moon.xyz;
  let R = sky.moonN.w;
  if (R <= 0. || dot(d, m) < 1. - R * R) { return vec4f(0.); }
  let e = normalize(cross(m, sky.moonN.xyz));
  let n = cross(e, m);
  var p = vec2f(dot(d, e), dot(d, n)) / R;
  let r = length(p);
  let cover = sat((1. - r) * R / px + .5);
  if (cover <= 0.) { return vec4f(0.); }
  p *= min(1., .999 / r);
  // dust sends light back the way it came: no darkening toward the limb. The rest is earthshine
  let q = onDisc(p);
  let mu0 = dot(e * q.x + n * q.y - m * q.z, sky.sun.xyz) + .05 * (fbm2(p * 24., 3, 8u) - .45);
  let up = max(mu0, 0.);
  let lit = 2. * up / (up + max(q.z, .03)) * smoothstep(0., .06, mu0) + 1.4e-4;
  let L = sky.moonL.rgb * sunTransRGB(d.y);
  return vec4f(moonAlbedo(q) * lit * L * min(1., sky.moonL.w / max(luma(L) * frame.exposure.x, 1e-6)) * cover, cover);
}
fn sunTransRGB(mu: f32) -> vec3f { return specRGB(sunTrans(sky.atmo.z, mu)) / specRGB(vec4f(1.)); }

// ---- lightning: a jagged channel from the cloud base to the ground with a few branches, light per pixel
// straight pieces between random points
fn kink(y: f32, step: f32, s: u32) -> f32 {
  let i = floor(y / step);
  let f = y / step - i;
  return mix(hash1b(u32(i), s), hash1b(u32(i) + 1u, s), f) - .5;
}
fn wander(y: f32, s: u32) -> f32 {
  return 380. * kink(y, 430., s) + 150. * kink(y, 140., s + 1u) + 60. * kink(y, 47., s + 2u) + 24. *
    kink(y, 16., s + 3u);
}
fn boltAt(d: vec3f, px: f32) -> f32 {
  let to = sky.bolt.xy - frame.camPos.xz;
  let D = length(to);
  let f = to / D;
  let along = dot(d.xz, f);
  if (along < .2) { return 0.; }
  let t = D / along;
  let x = dot(d.xz, vec2f(-f.y, f.x)) * t;
  let y = frame.camPos.y + d.y * t;
  let H = sky.bolt.z + 120.;
  if (y < 0. || y > H || abs(x) > H) { return 0.; }
  let s = u32(sky.bolt.w) * 1024u;
  var sum = 0.;
  let w = max(px * D * .5, .4);
  for (var k = 0u; k < 6u; k++) {
    let top = select(H * (.3 + .6 * hash1(s + k)), H, k == 0u);
    let low = select(top * (.2 + .6 * hash1(s + k + 7u)), 0., k == 0u);
    if (y > top || y < low) { continue; }
    let lean = select((hash1(s + k + 14u) - .5) * 2.4, .12, k == 0u);
    let sd = s + 64u * k;
    let h = select(wander(top, s) + .12 * (H - top), 0., k == 0u) - wander(top, sd);
    let c0 = h + lean * (top - y) + wander(y, sd);
    let c1 = h + lean * (top - y + 3.) + wander(y - 3., sd);
    let dist = abs(x - c0) / sqrt(1. + sq((c1 - c0) / 3.));
    let fade = select(.5 * sq((y - low) / (top - low)), 1., k == 0u);
    sum += fade * (exp(-sq(dist / (w * (.6 + .5 * fade)))) + .012 * exp(-dist / (w * 9.)));
  // the top disappears into the cloud
  }
  return sum * smoothstep(0., 160., H - y);
}

fn skyBackground(dir: vec3f) -> vec3f {
  if (sky.atmo.w == 0.) {
    let c = dot(dir, frame.realSunDir.xyz);
    return skyRadiance(dir, 0.) + smoothstep(cos(.0052), cos(.0044), c) * f32(frame.realSunDir.y > -.02) *
      frame.sunColor.rgb * frame.sunColor.w * 14000.;
  }
  let px = 2. * frame.camFwd.w * frame.renderSize.w;
  let s = skyComposite(dir, px);
  let m = moonDisc(dir, px);
  var c = s.rgb + sunDisc(dir, s.clear) + m.rgb * s.clear;
  if (sky.ambTop.w > 0. && frame.weather2.w > .3) {
    c += vec3f(.8, .86, 1.) * (boltAt(dir, px) * sky.ambTop.w * 45.);
  }
  return c;
}
