#include </src/reflections/rf.wgsl>
#include <common/view>
#include <common/noise>
#include <common/sky>
#include </src/reflections/rough.wgsl>
#include </src/reflections/lamps.wgsl>
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@group(1) @binding(3) var tMat: texture_2d<f32>;
@group(1) @binding(4) var tVel: texture_2d<f32>;
@group(1) @binding(5) var tLast: texture_2d<f32>;
@group(1) @binding(6) var tRad: texture_2d<f32>;
@group(1) @binding(7) var tDir: texture_2d<u32>;
@group(1) @binding(8) var tHist: texture_2d<f32>;  // rgb, a = frames gathered so far (0 = none)
// last frame: view depth (16f, below 0 = there is no history), normal (2x8). All 0 = sky
@group(1) @binding(9) var tGuide: texture_2d<u32>;
@group(1) @binding(10) var tGi: texture_2d<f32>;  // giDiffuse
@group(1) @binding(11) var oHist: texture_storage_2d<rgba16float, write>;
@group(1) @binding(12) var oGuide: texture_storage_2d<r32uint, write>;
@group(1) @binding(13) var oOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(16) var tStat: texture_2d_array<f32>;  // see stats.wgsl
// Every pixel borrows the rays around it and last frame's result.
//   Glossy: neighbours' rays are weighed with this pixel's own lobe (ratio estimator).
//   Nearly mirror-like: a neighbour only lends the shape of its ray, that is its microfacet and the distance to what
//   it hit. Turned into this pixel's frame that gives an own ray, whose colour is
//   looked up on screen. Ripples, panes and car bodies stay sharp at full resolution although rays are traced at half.
fn ycc(c: vec3f) -> vec3f {
  return vec3f(bright(c), .5 * (c.r - c.b), dot(c, vec3f(-.25, .5, -.25)));
}
fn rgb(c: vec3f) -> vec3f {
  let t = c.x - c.z;
  return vec3f(t + c.y, c.x + c.z, t - c.y);
}
fn guidePack(w: f32, n: vec3f) -> u32 {
  let o = pack4x8snorm(vec4f(octEncode(n), 0., 0.)) & 0xffffu;
  return (pack2x16float(vec2f(w, 0.)) & 0xffffu) | (o << 16u);
}
struct Hist { c: vec3f, n: f32 }
// Only from the same surface, which was w.x away if it moves along with the camera, w.y if it stands still.
fn history(uv: vec2f, N: vec3f, w: vec2f) -> Hist {
  if (any(uv <= vec2f(0.)) || any(uv >= vec2f(1.))) { return Hist(vec3f(0.), 0.); }
  let g = textureLoad(tGuide, vec2u(uv * frame.renderSize.xy), 0).r;
  let gw = unpack2x16float(g).x;
  if (gw <= 0. || min(abs(gw - w.x), abs(gw - w.y)) > .06 * w.x + .05 ||
    dot(octDecode(unpack4x8snorm(g >> 16u).xy), N) < .85) {
    return Hist(vec3f(0.), 0.);
  }
  let h = textureSampleLevel(tHist, sampClamp, uv, 0.);
  return Hist(h.rgb, h.a);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy;
  if (any(px >= vec2u(frame.renderSize.xy))) { return; }
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) {
    textureStore(oGuide, px, vec4u(0u));
    return;
  }
  let m = textureLoad(tMat, px, 0);
  let model = u32(m.b * 255. + .5);
  let coat = model == M_CARPAINT;
  let r = select(max(m.r, .02), COAT, coat);
  let uv = uvOf(px);
  let ray = rayAt(uv);
  let w = linearDepth(z);
  let P = ray * w;
  let X = frame.camPos.xyz + P;
  let V = -normalize(ray);
  let N0 = octDecode(textureLoad(tNrm, px, 0).xy);
  let N = facing(N0, V);
  let ground = model == M_WETROAD && N0.y > .5;
  let lit = ground && U.glow.y > 0. && r < .65;
  // too rough for rays
  if (r > U.off.z) {
    var o = roughLobe(X, N, V, r, textureLoad(tGi, px, 0).rgb);
    if (lit) { o += lampStreaks(X, N, V, r); }
    textureStore(oGuide, px, vec4u(guidePack(-1., N0), 0u, 0u, 0u));
    textureStore(oOut, px, vec4f(o, 0.));
    return;
  }
  let NoV = max(dot(N, V), 1e-3);
  let a = r * r;
  let c = (vec2f(px) - U.off.xy) * .5;
  let bn = blue2(px, 9u);
  let sharp = r < .12;
  // ---- the neighbourhood: how bright, how varied, how far away
  let at = (vec2f(px) + .5) / (8. * vec2f(textureDimensions(tStat)));
  let st = textureSampleLevel(tStat, sampClamp, at, 0, 0.);
  let part = max(st.w, 1e-4);
  let mean = st.x / part;
  let sd = sqrt(max(sq(st.y / part) - mean * mean, 0.));
  var t = part / max(st.z, 1e-5);
  if (sharp) {
    let own = textureLoad(tRad, px >> vec2u(1u), 0).a;
    if (own != 0.) { t = abs(own); }
  }
  // ---- last frame, from where the mirrored thing was seen, or if that is gone, from the same spot of the surface.
  // The coat of a car needs none: its rays are not random, and the city slides along it.
  var h = Hist(vec3f(0.), 0.);
#if !NO_PAST
  if (U.size.w == 0u && !coat) {
    // the rougher, the closer to the surface the image seems to lie
    let ws = vec2f(w, wasDeep(X));
    h = history(projectPrev(X - V * (t * min(1., 1.2 - .62 * r))).xy, N0, ws);
    if (h.n == 0.) { h = history(uv - textureLoad(tVel, px, 0).xy, N0, ws); }
  }
#endif
  // ---- this frame. Settled pixels need fewer rays than fresh ones.
  var sum = vec3f(0.);
  var wsum = 0.;
  var m1 = vec3f(0.);
  var m2 = vec3f(0.);
  var cnt = 0.;
  let R = reflect(-V, N);
  let Bp = basis(N);
  let up = select(N0, vec3f(0., 1., 0.), ground);
  let paint = coat && onCubeCar(X);
  var cube = vec3f(0.);
  if (paint) { cube = envReflect(X, R, 0.); }
  // seen at a low angle, ground draws things out toward the viewer
  let K = select(i32(select(U.glow.z, U.glow.w, h.n < 4.)), 4, sharp);
  let tall = select(1., clamp(1.4 * sqrt(NoV), .4, 1.), ground);
  // where every ray finds the same, stay close and keep the grain of the surface
  let spread = mix(1.2, 5., smoothstep(.09, .4, r)) * mix(.5, 1., sat(sd / max(mean, 1e-4))) * vec2f(tall, 1. / tall);
  for (var i = 0; i < K; i++) {
    var o: vec2f;
    if (sharp) {
      o = floor(c) + vec2f(f32(i & 1), f32(i >> 1u));
    } else {
      let q = sqrt((f32(i) + bn.x) / f32(K));
      let ph = f32(i) * 2.399963 + bn.y * TAU;
      o = round(c + q * spread * vec2f(cos(ph), sin(ph)));
      if (r > U.camX.w) { o = vec2f(awake(vec2i(o))); }
    }
    let e = vec2i(o);
    if (any(e < vec2i(0)) || any(e >= vec2i(U.size.xy))) { continue; }
    let ra = textureLoad(tRad, e, 0);
    if (ra.a == 0.) { continue; }
    let rd = textureLoad(tDir, e, 0).xy;
    let pw = unpack2x16float(rd.y);
    let far = abs(ra.a);
    let qp = quadPixel(vec2u(e));
    let qr = rayAt(uvOf(qp));
    // a ray from another surface
    let D = qr * pw.y - P;
    if (abs(dot(D, up)) > .02 * w + .02) { continue; }
    let dir = octDecode(unpack2x16snorm(rd.x));
    var L = ra.rgb;
    var k: f32;
    if (sharp) {
      k = (1. - abs(c.x - o.x)) * (1. - abs(c.y - o.y)) + .02;
      let Vk = -normalize(qr);
      let Nk = facing(octDecode(textureLoad(tNrm, qp, 0).xy), Vk);
      let H = Bp * (normalize(Vk + dir) * basis(Nk));
      var own = reflect(-V, H);
      if (ground) { own.y = abs(own.y); }
      if (ra.a <= -SKY_T) { L = skyRadiance(own, 0.); }
      else if (ra.a < 0.) {
        if (paint) { L = cube; }
      }
      else {
        let s = projectCur(X + own * far);
        if (all(s.xy > vec2f(0.)) && all(s.xy < vec2f(1.))) {
          let sp = vec2u(s.xy * frame.renderSize.xy);
          let wd = linearDepth(textureLoad(tDepth, sp, 0));
          let ws = linearDepth(s.z);
          if (abs(wd - ws) < .15 + .04 * ws) {
            L = textureSampleLevel(tLast, sampClamp, s.xy - textureLoad(tVel, sp, 0).xy, 0.).rgb;
          } else {
            k *= .1;
          }
        }
      }
      let y = ycc(L);
      m1 += y;
      m2 += y * y;
      cnt += 1.;
    } else {
      k = min(lobe(N, V, normalize(dir * far + D), NoV, a) / max(pw.x, 1e-4), 8.);
    }
    sum += L * k;
    wsum += k;
  }
  // ---- together. History may only look like what is around: tight for mirrors, whose four colours are exact, by the
  // statistics for the rest.
  let ok = wsum > 1e-5;
  var out = select(vec3f(0.), sum / max(wsum, 1e-5), ok);
  var n = 1.;
  if (h.n > 0.) {
    n = min(h.n + 1., mix(U.lim.x, U.lim.y, smoothstep(.03, .1, r)));
    var hc = ycc(h.c);
    if (sharp) {
      if (cnt > 1.5) {
        let mu = m1 / cnt;
        let s = sqrt(max(m2 / cnt - mu * mu, vec3f(0.))) * mix(1.2, 2.5, smoothstep(.03, .1, r)) + .02 * mu.x;
        hc = clamp(hc, mu - s, mu + s);
      }
    }
    else {
      let y = clamp(hc.x, .95 * mean - sd, 1.05 * mean + sd);
      let k = y / max(hc.x, 1e-6);
      let tint = ycc(textureSampleLevel(tStat, sampClamp, at, 1, 0.).rgb).yz / max(st.x, 1e-6) * y;
      let s = sd + .1 * mean;
      hc = vec3f(y, clamp(hc.yz * k, tint - s, tint + s));
    }
    if (ok) {
      out = mix(rgb(hc), out, 1. / n);
    } else {
      out = h.c;
    }
  } else if (!ok) {
    if (paint) {
      out = cube;
    } else {
      out = roughLobe(X, N, V, .5, textureLoad(tGi, px, 0).rgb);
    }
    n = 0.;
  }
  textureStore(oHist, px, vec4f(out, n));
  textureStore(oGuide, px, vec4u(guidePack(w, N0), 0u, 0u, 0u));
#if !NO_LAMPS
  if (lit) { out += lampStreaks(X, N, V, r); }
#endif
  // a = share of the contact occlusion that is still missing: the cube does not know the car's own body
  textureStore(oOut, px, vec4f(out, f32(paint)));
}
