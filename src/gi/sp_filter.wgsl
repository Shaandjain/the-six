#include </src/gi/sp.wgsl>
#include <common/view>
#include <common/noise>
#include </src/gi/dirs.wgsl>
#if PROJECT
#include <common/gbuffer>
#include <common/heightfield>
// Rays -> moments, then blend with what the same surface knew last frame.
@group(1) @binding(1) var tGeo: texture_2d<u32>;
@group(1) @binding(2) var tRad: texture_2d<f32>;
@group(1) @binding(3) var tVel: texture_2d<f32>;
@group(1) @binding(4) var hGeo: texture_2d<u32>;
@group(1) @binding(5) var hSh: texture_2d_array<f32>;
@group(1) @binding(6) var oGeo: texture_storage_2d<rgba32uint, write>;
@group(1) @binding(7) var oSh: texture_storage_2d_array<rgba16float, write>;
@group(1) @binding(8) var tAlb: texture_2d<f32>;
fn hist(q: vec2i) -> Sh {
  return Sh(textureLoad(hSh, q, 0, 0), textureLoad(hSh, q, 1, 0), textureLoad(hSh, q, 2, 0), textureLoad(hSh, q, 3, 0),
    textureLoad(hSh, q, 4, 0));
}
fn store(q: vec2u, s: Sh) {
  textureStore(oSh, q, 0, s.a);
  textureStore(oSh, q, 1, s.x);
  textureStore(oSh, q, 2, s.y);
  textureStore(oSh, q, 3, s.z);
  textureStore(oSh, q, 4, s.e);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= U.grid.xy)) { return; }
  let G = spUnpack(textureLoad(tGeo, g.xy, 0));
  if (!G.ok) {
    textureStore(oGeo, g.xy, vec4u(0u));
    return;
  }
  var m = Sh(vec4f(0.), vec4f(0.), vec4f(0.), vec4f(0.), vec4f(0.));
  var e = vec4f(0.);
  var close = 0.;
  let share = 1. / select(64., 32., G.age >= U.more.x);
  for (var i = 0u; i < 64u; i++) {
    let k = vec2u(i & 7u, i >> 3u);
    if (spHalf(G.age, k)) { continue; }
    let r = textureLoad(tRad, g.xy + k * U.grid.xy, 0);
    if (r.w < 0.) { continue; }
    let d = eqOctDir((vec2f(k) + blue4(g.xy, i).xy) / 8.);
    let L = r.rgb * share;
    let y = luma(L);
    let c = max(dot(d, G.n), 0.);
    e += vec4f(L, share) * c;
    close += c * share * sat(1. - sq(r.w / max(U.k2.x, .1)));
    m.a += vec4f(L, y * d.x * d.y);
    m.x += vec4f(L * d.x, y * d.y * d.z);
    m.y += vec4f(L * d.y, y * d.x * d.z);
    m.z += vec4f(L * d.z, y * (d.x * d.x - d.z * d.z));
    m.e.w += y * (3. * d.y * d.y - 1.);
  }
  // Below the horizon lies the surface itself, lit by the sun and by what the rays found. Matters to pixels whose
  // normal differs from the probe's: poles, window reveals, car parts.
  let px0 = min(g.xy * U.grid.z + vec2u(U.jit.xy), vec2u(frame.renderSize.xy) - 1u);
  close /= max(e.w, 1e-4);
  e /= max(e.w, 1e-4);
  var b = e.rgb;
#if !FURNACE
  let nl = dot(G.n, frame.sunDir.xyz);
  if (nl > 0.) { b += frame.sunColor.rgb * (nl * INV_PI * sunHeightVisibility(G.p + G.n * .4)); }
  b *= textureLoad(tAlb, px0, 0).rgb;
#endif
  m.a += vec4f(b * .5, 0.);
  m.x -= vec4f(b * .25 * G.n.x, 0.);
  m.y -= vec4f(b * .25 * G.n.y, 0.);
  m.z -= vec4f(b * .25 * G.n.z, 0.);
  m.e = vec4f(luma(e.rgb) - luma(shIrr(m, G.n, 0.)), 1. - close, 0., m.e.w);
  var age = 0.;
  if (U.k.z == 0.) {
    let px = vec2f(px0) + .5;
    let uv = px * frame.renderSize.zw - textureLoad(tVel, vec2u(px), 0).xy;
    if (all(uv > vec2f(0.)) && all(uv < vec2f(1.))) {
      // things that move carry their light along: compare against where the surface was, allowing for its motion
      let moved = length((uv - projectPrev(G.p).xy) * frame.renderSize.xy) > 1.;
      let z = distance(G.p, frame.camPos.xyz) * select(1., 40., moved);
      let f = (uv * frame.renderSize.xy - .5 - U.jit.zw) / U.k.w;
      let i0 = vec2i(floor(f));
      let t = f - floor(f);
      var w = 0.;
      var s = Sh(vec4f(0.), vec4f(0.), vec4f(0.), vec4f(0.), vec4f(0.));
      for (var i = 0; i < 4; i++) {
        let o = vec2i(i & 1, i >> 1u);
        let q = i0 + o;
        if (any(q < vec2i(0)) || any(q >= vec2i(U.grid.xy))) { continue; }
        let H = spUnpack(textureLoad(hGeo, q, 0));
        let b2 = select(1. - t, t, o == vec2i(1));
        let wi = b2.x * b2.y * spWeight(G.p, G.n, z, H);
        if (wi < 1e-4) { continue; }
        s = shAdd(s, hist(q), wi);
        age += wi * H.age;
        w += wi;
      }
      if (w > .02) {
        age = min(age / w, U.k.x);
        let a = 1. / (age + 1.);
        m = shAdd(shScale(s, (1. - a) / w), m, a);
      } else {
        age = 0.;
      }
    }
  }
  textureStore(oGeo, g.xy, spPack(G.p, G.n, age + 1.));
  store(g.xy, m);
}
#else
// Edge-aware blur across neighbouring probes. Young probes reach further.
@group(1) @binding(1) var tGeo: texture_2d<u32>;
@group(1) @binding(2) var tSh: texture_2d_array<f32>;
@group(1) @binding(3) var oSh: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= U.grid.xy)) { return; }
  let G = spUnpack(textureLoad(tGeo, g.xy, 0));
  if (!G.ok) { return; }
  let z = distance(G.p, frame.camPos.xyz);
  let R = select(1, 2, G.age < 6.);
  var s = array<vec4f, 5>();
  var w = 0.;
  for (var y = -R; y <= R; y++) {
    for (var x = -R; x <= R; x++) {
      let q = vec2i(g.xy) + vec2i(x, y);
      if (any(q < vec2i(0)) || any(q >= vec2i(U.grid.xy))) { continue; }
      let H = spUnpack(textureLoad(tGeo, q, 0));
      let k = spWeight(G.p, G.n, z, H) * exp2(-f32(x * x + y * y) * .5) * min(H.age, 8.);
      if (k < 1e-3) { continue; }
      for (var l = 0; l < 5; l++) { s[l] += k * textureLoad(tSh, q, l, 0); }
      w += k;
    }
  }
  for (var l = 0; l < 5; l++) { textureStore(oSh, g.xy, l, s[l] / max(w, 1e-6)); }
}
#endif
