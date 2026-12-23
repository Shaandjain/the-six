#include <common/material>
#use buildings
// Lab only: downtown massing with plausible colours, a window grid and lit shopfronts, so that indirect light has
// something to do before the facade
// module exists. mat word = material index, extra word = building index + 1 (0 = ground). Colours agree with
// buildings[] like the real facades must.
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos, v.pos, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn groundAlbedo(mat: u32, p: vec2f) -> vec3f {
  let k = .85 + .3 * fbm2(p * .35, 4, 3u);
  if (mat == MAT_ASPHALT) { return vec3f(.075, .074, .073) * k; }
  if (mat == MAT_YELLOW) { return vec3f(.55, .36, .05); }
  return vec3f(.31, .295, .27) * k;
}
// one box-filtered edge of a periodic slot: fraction of [x - w/2, x + w/2] inside [0, a) modulo 1
fn slot(x: f32, a: f32, w: f32) -> f32 {
  let e = x + w * .5;
  let s = x - w * .5;
  return sat(((floor(e) * a + min(fract(e), a)) - (floor(s) * a + min(fract(s), a))) / max(w, 1e-4));
}
fn wall(i: V2F, n: vec3f, fu: f32, fh: f32) -> Surface {
  var s = defaultSurface();
  let id = i.ids.y - 1u;
  let B = buildings[id];
  let h = i.wpos.y - B.dims.x;
  let u = i.uv.x;
  let shop = h < B.dims.w && B.dims.w > 0.;
  let bay = select(B.bay.x, 6., shop);
  let fl = select((h - B.dims.w) / B.dims.z, h / max(B.dims.w, .1), shop);
  let wx = select(B.bay.y, .84, shop);
  let wy = select(B.bay.z, .72, shop);
  let g = slot(u / bay + (1. - wx) * .5, wx, fu / bay) *
    slot(fl - select(.25, .1, shop), wy, fh / select(B.dims.z, max(B.dims.w, .1), shop)) * f32(h > .2);
  let cell = vec2i(vec2f(floor(u / bay + (1. - wx) * .5), floor(fl) + f32(shop) * 1000.));
  let r = f32(hashI2(cell, id) & 0xffffu) / 65535.;
  let r2 = f32(hashI2(cell, id + 77u) & 0xffffu) / 65535.;
  let fade = sat(max(fu / bay, fh / B.dims.z) * 1.5 - .5);
  let lit = select(mix(f32(r < frame.night.y * B.misc.z), frame.night.y * B.misc.z, fade),
    frame.night.y * step(r, .85), shop);
  let k = .82 + .36 * fbm2(vec2f(u, h) * .5, 4, id);
  s.albedo = mix(B.wallTint.rgb * k, vec3f(.03, .035, .04), g);
  s.rough = mix(.8, .06, g);
  s.normal = n;
  s.aux = B.glass.a * g;
  if (g > .5) {
    s.model = M_GLASS;
  } else {
    s.aux = 0.;
  }
  // night.rgb and night.a are averages over the whole wall, so one lit window is brighter by 1 / (glass share * lit
  // share)
  let glow = select(B.night.rgb / max(wx * wy * B.misc.z, .01),
    mix(vec3f(1.2, .97, .68), vec3f(.75, 1.03, 1.4), step(.6, r2)) * B.night.a / (wx * wy * .85), shop);
  s.emissive = glow * g * lit * mix(.5 + r2, 1., fade);
  return s;
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let n = normalize(i.nrm);
  let fu = fwidth(i.uv.x) + 1e-4;
  let fh = fwidth(i.wpos.y) + 1e-4;
  if (i.ids.y == 0u) {
    var s = defaultSurface();
    s.albedo = groundAlbedo(i.ids.x, i.wpos.xz);
    s.rough = .85;
    s.normal = n;
    return s;
  }
  if (n.y > .5) {
    var s = defaultSurface();
    s.albedo = vec3f(.24, .23, .22) * (.8 + .4 * fbm2(i.wpos.xz * .3, 3, 9u));
    s.rough = .9;
    s.normal = n;
    return s;
  }
  return wall(i, n, fu, fh);
}
fn surfaceHf(i: V2F) -> HfOut {
  var c = vec3f(.24, .23, .22);
  if (i.ids.y == 0u) { c = groundAlbedo(i.ids.x, i.wpos.xz); }
  return HfOut(i.wpos.y, i.ids.y, vec4f(c, .85));
}
