#include <common/hash>
#include <common/hours>
#use frame, buildings
// What a ray sees when it hits a building wall. Used by reflections (and GI at its own discretion). The facades module
// owns this file:
// it must stay cheap (no textures, no loops) and agree in colour and window layout with the full facade shader.
// Standalone on purpose (pages with bounce light but without buildings include it too): the three numbers repeat
// model.ts.
const LITE_SHOPS = 1u << 25u;
const LITE_CURTAIN = 0u;
const LITE_CONDO = 2u;
struct FacadeLite { albedo: vec3f, rough: f32, emissive: vec3f, glass: f32 }
fn liteCov(x: f32, a: f32, b: f32, f: f32) -> f32 {
  return clamp((min(x + .5 * f, b) - max(x - .5 * f, a)) / f, 0., 1.);
}
// b = building index, p = world position on the wall, n = outward wall normal, footprint = size of the sample on the
// wall in metres (fade detail with it)
fn facadeLite(b: u32, p: vec3f, n: vec3f, footprint: f32) -> FacadeLite {
  let B = buildings[b];
  let h = p.y - B.dims.x;
  let F = B.dims.z;
  let G = B.dims.w;
  let low = h < G;
  let shops = low && (B.ids.w & LITE_SHOPS) != 0u;
  let use_ = select(B.ids.z, USE_SHOP, shops);
  let share = clamp(litShare(use_) * select(B.misc.z, 1., shops), 0., 1.);
  let full = select(B.night.rgb, vec3f(1.12, 1., .8) * B.night.a, low);
  let mean = FacadeLite(B.avg.rgb, .55, full * select(share, 1., low && !shops && B.ids.x <= LITE_CONDO), B.avg.a);
  let blur = smoothstep(.15, .5, footprint / max(min(B.bay.x, 3.), .8));
  if (blur >= 1. || h > B.dims.y) { return mean; }
  // the wall of a rectangular building: its centre line passes through the centre of the footprint, bays are shared
  // out like wallGrid does
  let t = vec2f(n.z, -n.x) / max(length(n.xz), 1e-3);
  let half_ = select(B.axis.w, B.axis.z, abs(dot(t, B.axis.xy)) > .7);
  let u = dot(p.xz - vec2f(B.wallTint.a, B.trimTint.a), t) + half_;
  let W = select(B.bay.x, 2.9, shops);
  let w = 2. * half_ / max(1., floor(2. * half_ / W + .5));
  let i = floor(u / w);
  let k = select(floor((h - G) / F), -1., low);
  let x = u - (i + .5) * w;
  let y = h - select(G + k * F, 0., low);
  let f = max(footprint, .01);
  let hw = select(.5 * min(B.bay.y * B.bay.x, w), .5 * w - .2, shops);
  let y0 = select(B.misc.x * F, .5, low);
  let y1 = select(y0 + B.bay.z * F, G - 1.1, low);
  let win = liteCov(x, -hw, hw, f) * liteCov(y, y0, y1, f) * f32(h < B.dims.y - .5);
  let g = max(B.avg.a, .1);
  // floors of offices go on and off as in the full shader, flats and shops one by one
  let seed = hashU(b * 2654435761u + u32(B.misc.w * 65536.));
  let fl = u32(i32(k) + 1);
  let office = !low && use_ >= USE_OFFICE_OLD && use_ <= USE_OFFICE_NEW;
  let room = floor(u / select(4., select(9., 5.8, shops), office || shops));
  var on = f32(hash1b(hash2U(seed, fl), u32(i32(room)) + 11u) < share);
  if (office) {
    let whole = .12 * min(2. * share, 1.);
    let dark = .3 * min(1.6 * (1. - share), 1.);
    let r = hash1b(hash2U(seed, fl), 3u);
    on = f32(r < whole || (r < 1. - dark && on * (1. - whole - dark) > 0.));
  }
  let wall = select(B.wallTint.rgb, B.trimTint.rgb, B.ids.x == LITE_CURTAIN);
  let a = mix(wall, vec3f(.05), win);
  return FacadeLite(mix(a, mean.albedo, blur), mix(.7, .3, win), mix(full * (on * win / g), mean.emissive, blur),
    mix(win, mean.glass, blur));
}
