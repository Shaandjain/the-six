// Froxel fog. STEP 0 finds, per cell, how much sun arrives (alpha) and what the street lights scatter (rgb), jittered
// and accumulated over time.
// STEP 1 walks every column front to back with exact, noise-free media, so only shadows and lamps ever need the
// history.
#include <common/view>
#include <common/noise>
#include <common/shadow>
#include <common/heightfield>
#include <common/lights>
#include <common/probes>
#include <sky/composite>
#include <sky/froxel>
#if STEP == 0
@group(1) @binding(0) var dst: texture_storage_3d<rgba16float, write>;
@group(1) @binding(1) var prev: texture_3d<f32>;
fn sunAt(p: vec3f, vz: f32) -> f32 {
  var v = mix(cloudSun(p), 1., smoothstep(sky.layer.x, sky.layer.y, p.y + kSea));
  if (v <= .003) { return 0.; }
  let last = i32(frame.hfInfo.w) - 1;
  if ((frame.frameIdx.y & 4u) != 0u && last >= 0 && vz < frame.cascadeSplit[last] * .92) {
    let c = min(cascadeFor(vz), last);
    let s = frame.cascades[c] * vec4f(p, 1.);
    let uv = vec2f(s.x * .5 + .5, .5 - s.y * .5);
    if (all(uv > vec2f(0.)) && all(uv < vec2f(1.))) {
      return v * textureSampleCompareLevel(shadowMap, sampShadow, uv, c, s.z);
    }
  }
  return v * sunHeightVisibility(p);
}
// light scattered toward the eye by the stretch t0..t1 of a ray, per unit of scattering coefficient: the inverse
// square law integrated exactly, so halos stay round however coarse the cells are
fn lampsAt(o: vec3f, d: vec3f, t0: f32, t1: f32, uv: vec2f, vz: f32) -> vec3f {
  let ci = clusterIndex(uv, vz);
  let n = min(clusters[ci], CL_MAX);
  var sum = vec3f(0.);
  for (var i = 0u; i < n; i++) {
    let l = lights[clusters[ci + 1u + i]];
    let q = l.posR.xyz - o;
    let tc = dot(q, d);
    let near = clamp(tc, t0, t1);
    let v = d * near - q;
    let d2 = dot(v, v);
    let R = l.posR.w;
    if (d2 > R * R) { continue; }
    let h = sqrt(max(dot(q, q) - tc * tc, 0.) + .04 + l.cone.w * l.cone.w);
    var a = (atan((t1 - tc) / h) - atan((t0 - tc) / h)) / (h * (t1 - t0)) * sq(sat(1. - sq(d2 / (R * R))));
    let w = v / sqrt(max(d2, 1e-4));
    if (l.dirType.w == 1.) {
      a *= mix(.12, 1., smoothstep(l.cone.y, l.cone.x, dot(w, l.dirType.xyz)));
    }
    sum += l.color.rgb * a * (.55 * lobeHG(-dot(w, d), .6) + .035);
  }
  return sum;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) w: vec3u) {
  let n = sky.fogB.xyz;
  if (any(vec3f(g) >= n)) { return; }
  let c = (vec2f(g.xy) + .5) / n.xy;
  let rc = viewRay(c);
  var old = vec4f(0.);
  let q = frame.prevViewProj * vec4f(frame.camPos.xyz + rc * (froxelDepth(f32(g.z) + .5) / dot(rc, frame.camFwd.xyz)),
    1.);
  let u = ndcToUv(q.xy / q.w);
  let s = froxelSlice(max(q.w, .01));
  let known = frame.frameIdx.w == 0u && sky.fogB.w > 0. && all(u > vec2f(0.)) && all(u < vec2f(1.)) && s < n.z;
  // every other block of cells rests
  if (known) {
    old = textureSampleLevel(prev, sampClamp, vec3f(u, s / n.z), 0.);
    if (((w.x + w.y + w.z + frame.frameIdx.x) & 1u) == 0u) {
      textureStore(dst, g, old);
      return;
    }
  }
  let j = fract(blue4(g.xy, 5u) + vec4f(.7548777, .5698403, .6180340, .3819660) * f32(g.z));
  let uv = c + (j.xy - .5) * .8 / n.xy;
  let ray = viewRay(uv);
  let k = 1. / dot(ray, frame.camFwd.xyz);
  let z = froxelDepth(f32(g.z) + j.z);
  let p = frame.camPos.xyz + ray * (z * k);
  var now = vec4f(0., 0., 0., 1.);
  if (sky.fogC.z > 0.) { now.a = sunAt(p, z); }
  if (sky.fogC.w > 0. && z < 340.) {
    let z0 = select(froxelDepth(f32(g.z)), 0., g.z == 0u);
    now = vec4f(lampsAt(frame.camPos.xyz, ray, z0 * k, froxelDepth(f32(g.z) + 1.) * k, uv, z) * sky.fogC.w, now.a);
  }
  textureStore(dst, g, select(now, mix(now, old, .88), known));
}
#else
#use sampRepeat
// mean light arriving at a point in the air: the probes, and open air beyond them. Probes need seconds to forget
// another hour or weather, so they may not outshine the sky by much; at night the city is allowed to
fn airLight(p: vec3f) -> vec3f {
  let open = (frame.skyAvg.rgb + sky.ambLow.rgb) * .5;
  let last = i32(frame.probeInfo.x) - 1;
  if (last < 0) { return open; }
  let e = probeInset(p, last);
  if (e <= 0.) { return open; }
  let v = probeIrradiance(p, vec3f(0.));
  return mix(open, v * min(1., (1.5 * luma(open) + .06 * frame.night.x) / max(luma(v), 1e-6)), sat(e / 4.));
}
@group(1) @binding(0) var dst: texture_storage_3d<rgba16float, write>;
@group(1) @binding(1) var cells: texture_3d<f32>;
@group(1) @binding(2) var noise: texture_3d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = sky.fogB.xyz;
  if (any(vec2f(g.xy) >= n.xy)) { return; }
  let d = viewRay((vec2f(g.xy) + .5) / n.xy);
  let k = 1. / dot(d, frame.camFwd.xyz);
  let N = i32(n.z);
  // clear haze: its source is the horizon colour in this direction, split into the part the sun shines on directly and
  // the rest
  let h = normalize(vec3f(d.x, .014, d.z));
  let glow = cityGlow(h);
  let deck = sky.hazeOc.w;
  let sunny = skyTable(h, sky.sun.xyz, 1).rgb * phaseHaze(dot(d, sky.sun.xyz)) * (1. - deck);
  var dull = skyTable(h, sky.sun.xyz, 0).rgb;
  if (sky.moon.w > 0.) {
    dull += skyTable(h, sky.moon.xyz, 2).rgb + skyTable(h, sky.moon.xyz, 3).rgb * phaseHaze(dot(d, sky.moon.xyz));
  }
  dull = mix(dull, deckHaze(d), deck) + glow;
  // rain and mist scatter mostly forward: they are as bright as the sky behind them
  let lean = mix(vec3f(1.), deckHaze(d) / max(sky.hazeOc.rgb, vec3f(1e-9)), .7 * deck);
  let c = dot(d, frame.sunDir.xyz);
  let beam = frame.sunColor.rgb * (.6 * lobeHG(c, .8) + .3 * lobeHG(c, .3) + .008);
  let open = max(luma(frame.skyAvg.rgb + sky.ambLow.rgb) * .5, 1e-6);
  // the picture of the sky (composite.wgsl) contains clear, unshadowed air already: all of it, or the part in front of
  // a low cloud. seen = that light, far = where it ends
  let air = clearSky(d);
  var seen = mix(air.rgb, deckHaze(d) + cityGlow(d), deck);
  var hide = 0.;
  var far = 0.;
  if (sky.dome.w > 0. && d.y > 0.) {
    let q = lowTap(d);
    hide = 1. - mix(q.a.a, q.b.a, sky.dome.z);
    far = q.t;
    seen = mix(seen, airBefore(d, air, airPath(sky.atmo.z, q.alt, far)), hide);
  }
  var L = vec3f(0.);
  var T = vec3f(1.);
  var H = vec3f(0.);
  var W = vec3f(0.);
  var A = vec3f(0.);
  var Ta = vec3f(1.);
  var Tw = 1.;
  var z0 = 0.;
  var near = vec3f(0.);
  for (var i = 0; i < N; i++) {
    let z1 = froxelDepth(f32(i) + 1.);
    let ds = (z1 - z0) * k;
    let p = frame.camPos.xyz + d * ((z0 + z1) * .5 * k);
    let v = textureLoad(cells, vec3i(vec2i(g.xy), i), 0);
    let alt = p.y + kSea;
    // rain and mist end at the cloud base
    let sh = kAirRgb * exp(-alt / 8000.) + sky.haze.rgb * exp(-alt / sky.atmo.x);
    var sw = sky.fogA.x * exp(-max(p.y, 0.) / sky.fogA.y) * (1. - deck * smoothstep(.75, 1.15, alt / sky.layer.x));
    if (sky.fogA.w > 0.) {
      let m = textureSampleLevel(noise, sampRepeat,
        vec3f(p.x - sky.drift.x * .4, p.y * 2.2 - sky.drift.z * .6, p.z - sky.drift.y * .4) / 620.,
        max(log2((z1 - z0) / 5.), 0.)).r;
      sw *= 1. + sky.fogA.w * (m * 2.4 - 1.2) * exp(-(z0 + z1) / 1400.);
    }
    // canyons are darker than open air
    if ((i & 1) == 0) { near = airLight(p); }
    let shade = clamp(luma(near) / open, .3, 1.);
    let jh = dull * shade + sunny * v.a;
    let jw = near * lean * 1.35 + beam * v.a + kFlash * sky.ambTop.w * .12;
    let ext = sh + sw;
    let a = exp(-ext * ds);
    let step = T * (1. - a) / ext;
    let lh = step * sh * jh;
    let lw = step * (sw * jw + (sh * .9 + sw) * v.rgb);
    L += lh + lw;
    T *= a;
    let part = mix(1., sat((far / k - z0) / (z1 - z0)), hide);
    let ah = exp(-sh * ds);
    H += part * lh;
    W += lw;
    A += part * Ta * (dull + sunny) * (1. - ah);
    Ta *= ah;
    Tw *= exp(-sw * ds);
    z0 = z1;
    textureStore(dst, vec3i(vec2i(g.xy), i), vec4f(L, T.g));
  }
  // last slice: what has to change about the sky, never more than it holds
  textureStore(dst, vec3i(vec2i(g.xy), N), vec4f(W + (H - Tw * A) * min(vec3f(1.), seen / max(A, vec3f(1e-12))), Tw));
}
#endif
