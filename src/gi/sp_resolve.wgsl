#include </src/gi/sp.wgsl>
#include </src/gi/boxes.wgsl>
#include <common/gbuffer>
#include <common/view>
#include <common/sky>
#include <common/probes>
#include <common/brdf>
#include <common/heightfield>
// Full-resolution result: every pixel interpolates the light of the four probes around it and evaluates it for its own
// normal.
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@group(1) @binding(3) var tMat: texture_2d<f32>;
@group(1) @binding(4) var tGeo: texture_2d<u32>;
@group(1) @binding(5) var tSh: texture_2d_array<f32>;
@group(1) @binding(6) var oD: texture_storage_2d<rgba16float, write>;
@group(1) @binding(7) var oS: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var tAo: texture_2d<f32>;
@group(1) @binding(9) var tAlb: texture_2d<f32>;
@group(1) @binding(10) var<storage, read> cells: array<vec4u>;
fn row(uv: vec2f) -> Sh {
  return Sh(textureSampleLevel(tSh, sampClamp, uv, 0, 0.), textureSampleLevel(tSh, sampClamp, uv, 1, 0.),
    textureSampleLevel(tSh, sampClamp, uv, 2, 0.), textureSampleLevel(tSh, sampClamp, uv, 3, 0.),
    textureSampleLevel(tSh, sampClamp, uv, 4, 0.));
}
// Half-resolution occlusion for this pixel, taken from the texels on the same surface.
fn nearby(px: vec2u, z: f32, nv: f32) -> f32 {
  let f = (vec2f(px) - .5) * .5;
  let i0 = vec2i(floor(f));
  let t = f - floor(f);
  let slope = z * (.01 + 2. * frame.camFwd.w * frame.renderSize.w / nv);
  let m = vec2i(textureDimensions(tAo)) - 1;
  var s = 0.;
  var w = 0.;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u);
    let q = textureLoad(tAo, clamp(i0 + o, vec2i(0), m), 0);
    let b = select(1. - t, t, o == vec2i(1));
    let k = (b.x * b.y + .02) * (exp2(-sq((q.g - z) / slope)) + 1e-4);
    s += k * q.r;
    w += k;
  }
  return s / w;
}
// Cars and people: the light they block, the light they send back, the share of the view they leave open. s = light
// around the pixel.
struct Near { blocked: vec3f, back: vec3f, open: f32 }
fn boxLight(p: vec3f, n: vec3f, s: Sh) -> Near {
  var o = Near(vec3f(0.), vec3f(0.), 1.);
  let c = vec2i(floor((p.xz - U.box.xy) / U.box.z));
  if (U.k2.w == 0. || any(c < vec2i(0)) || any(c > vec2i(63))) { return o; }
  var bits = cells[u32(c.y) * 64u + u32(c.x)];
  for (var w = 0u; w < 4u; w++) {
    while (bits[w] != 0u) {
      let k = firstTrailingBit(bits[w]);
      bits[w] &= bits[w] - 1u;
      let b = boxes[w * 32u + k];
      let gap = boxGap(b, p);
      // the thing itself: the ground beside it lies in its shadow, the more so the closer to the ground, and below it
      // there is hardly any light
      if (gap < .06) {
        let h = max(p.y - b.pos.y + b.half.y, 0.);
        let H = 2. * b.half.y;
        o.blocked += shRadiance(s, vec3f(0., -1., 0.)) *
          (.5 * (1. - n.y) * mix(.5 - .5 * h * inverseSqrt(h * h + H * H), 1., sat(-n.y)));
        continue;
      }
      let q = boxOcclusion(b, p, n);
      let f = q.w * smoothstep(boxReach(b), .5 * boxReach(b), gap);
      if (f < .002) { continue; }
      // its sides return the light that comes from behind us, its underside next to nothing
      var L = shIrr(s, -q.xyz, 0.) * (1. - .95 * smoothstep(.35, .85, q.y));
      let nl = -dot(q.xyz, frame.sunDir.xyz);
      if (nl > 0. && frame.sunColor.y > 0.) {
        L += frame.sunColor.rgb * (nl * INV_PI * sunHeightVisibility(p + n * .4));
      }
      o.blocked += f * shRadiance(s, q.xyz);
      o.back += f * (b.color.rgb * L + b.color.w);
      o.open *= 1. - f;
    }
  }
  return o;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy;
  if (any(px >= vec2u(frame.renderSize.xy))) { return; }
  let zr = textureLoad(tDepth, px, 0);
  if (zr <= 0.) {
    textureStore(oD, px, vec4f(0., 0., 0., 1.));
    textureStore(oS, px, vec4f(0.));
    return;
  }
  let uv = (vec2f(px) + .5) * frame.renderSize.zw;
  let p = worldFromDepth(uv, zr);
  let n = octDecode(textureLoad(tNrm, px, 0).xy);
  let v = p - frame.camPos.xyz;
  let z = length(v);
  if (U.box.w > 0. && uv.x < .5) {
    let r = reflect(v / z, n);
    textureStore(oD, px, vec4f(frame.skyAvg.rgb * (.5 + .5 * n.y), 1.));
    textureStore(oS, px, vec4f(skyRadiance(normalize(vec3f(r.x, max(r.y, .02), r.z)),
      skyLodForRoughness(textureLoad(tMat, px, 0).r)), 1.));
    return;
  }
  let f = clamp((vec2f(px) - U.jit.xy) / U.k.w, vec2f(0.), vec2f(U.grid.xy) - 1.);
  let i0 = min(vec2i(f), vec2i(U.grid.xy) - 2);
  let t = f - vec2f(i0);
  var w = vec4f((1. - t.x) * (1. - t.y), t.x * (1. - t.y), (1. - t.x) * t.y, t.x * t.y);
  var near = vec4f(0.);
  for (var i = 0; i < 4; i++) {
    let q = spUnpack(textureLoad(tGeo, i0 + vec2i(i & 1, i >> 1u), 0));
    let a = spWeight(p, n, z, q);
    near[i] = dot(q.n, n) * f32(q.ok);
    // Without a probe on the same surface, ask one that faces this point: what it cannot see is the wall it sits on,
    // as for this point. One behind an edge says nothing about what lies round the corner.
    w[i] = w[i] * a + 1e-4 * (w[i] + .1) * f32(q.ok) * exp2(-distance(p, q.p) * .5) *
      select(.02, 1., dot(p - q.p, q.n) > -.02);
  }
  let sum = dot(w, vec4f(1.));
  var e: vec3f;
  var s: Sh;
  let size = vec2f(U.grid.xy);
  let good = smoothstep(1e-6, 2e-5, sum) * (1. - U.k.y);
  if (sum > 1e-7) {
    let k = w / sum;
    let top = k.x + k.y;
    let bot = k.z + k.w;
    let y = vec2f(i0) + .5;
    s = shScale(row(vec2f(y.x + k.y / max(top, 1e-6), y.y) / size), top);
    s = shAdd(s, row(vec2f(y.x + k.w / max(bot, 1e-6), y.y + 1.) / size), bot);
    e = max(shIrr(s, n, sat(dot(near, k) * 2. - 1.)), s.a.rgb * .02);
  }
  if (good < 1.) { e = mix(probeIrradiance(p, n), e, good); }
  // Probes know the walls and the ground around them, so only the difference between their occlusion and that of the
  // pixel counts. Light lost to a neighbour comes back tinted.
  // Cars are in both the screen-space and the box term: take the darker one.
  let b = boxLight(p, n, s);
  var open = b.open;
  let clear = e;
  if (U.k2.x > 0.) {
    let a = nearby(px, linearDepth(zr), max(abs(dot(n, v / z)), .03));
    let k = min(a / clamp(s.e.y, .2, 1.), 1.04);
    e *= mix(.8 * textureLoad(tAlb, px, 0).rgb, vec3f(1.), k);
    open = min(open, a);
  }
  if (b.open < 1. || b.blocked.y > 0.) { e = max(min(e, clear - b.blocked), .02 * clear) + b.back; }
  textureStore(oD, px, vec4f(e, open));
  // Stand-in for reflections: blurred surroundings on rough surfaces, open sky on smooth ones. The reflections module
  // overwrites this.
  let m = textureLoad(tMat, px, 0);
  let r = reflect(v / z, n);
  let L = select(e, shRadiance(s, r), good > .5);
  let sky = skyRadiance(normalize(vec3f(r.x, max(r.y, .02), r.z)),
    select(skyLodForRoughness(m.r), 0., u32(m.b * 255. + .5) == M_CARPAINT));
  textureStore(oS, px, vec4f(mix(sky, L, smoothstep(.2, .6, m.r)), 1.));
}
