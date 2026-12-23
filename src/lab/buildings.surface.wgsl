#include <common/material>
// False colours for checking the building compiler. Modes: 0 plaster, 1 class, 2 wall kind, 3 metre grid with an F in
// every square, 4 storefronts, 5 walls, 6 era, 7 rows, 8 roof covering
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
// [0].x: mode; from 1 on one per building, x: class | era << 8 | wall hint << 16, y: row
@group(3) @binding(0) var<storage, read> info: array<vec2u>;
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  return VS(v.pos, v.pos, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(0.), vec4u(v.mat, v.extra, 0u, 0u));
}
fn wheel(k: u32) -> vec3f {
  let h = fract(f32(k) * .61803);
  let s = .45 + .35 * fract(f32(k) * .37);
  let c = clamp(abs(fract(h + vec3f(0., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., vec3f(0.), vec3f(1.));
  return mix(vec3f(1.), c, s) * (.35 + .35 * fract(f32(k) * .771));
}
fn bar(p: vec2f, a: vec2f, b: vec2f) -> bool { return all(p > a) && all(p < b); }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let kind = (i.ids.y >> 12u) & 15u;
  let store = (i.ids.y >> 16u) & 15u;
  let id = i.ids.y >> 20u;
  let b = info[i.ids.x + 1u];
  s.normal = normalize(i.nrm);
  s.rough = .8;
  var c = vec3f(.42);
  let wall = kind < 4u;
  let w = fwidth(i.uv) * .7 + .012;
  switch info[0].x {
    case 1u: { c = wheel(b.x & 255u) * select(.45, 1., wall); }
    case 2u: {
      let K = array<vec3f, 8>(vec3f(.75, .3, .75), vec3f(.8, .22, .12), vec3f(.75, .62, .12), vec3f(.22, .24, .3),
        vec3f(.32, .36, .34), vec3f(.1, .5, .55), vec3f(.15, .3, .75), vec3f(.1, .65, .15));
      c = K[min(kind, 7u)];
    }
    case 3u: {
      let f = fract(i.uv);
      let g = 1. - smoothstep(vec2f(0.), w, min(f, 1. - f));
      let L = f32(i.ids.y & 4095u) * .1;
      c = select(vec3f(.5, .56, .62), vec3f(.62, .55, .42), (i32(floor(i.uv.x)) + i32(floor(i.uv.y))) % 2 == 0);
      if (i.uv.y < 0.) { c *= .5; }
      if (bar(f, vec2f(.3, .2), vec2f(.42, .8)) || bar(f, vec2f(.3, .68), vec2f(.72, .8)) ||
        bar(f, vec2f(.3, .45), vec2f(.6, .56))) {
        c = vec3f(.05);
      }
      c = mix(c, vec3f(.02), max(g.x, g.y));
      if (wall && i.uv.x < .15) { c = vec3f(.8, .05, .05); }
      if (wall && i.uv.x > L - .15) { c = vec3f(.05, .2, .8); }
    }
    case 4u: {
      c = select(vec3f(.36), wheel(store * 3u + 1u) * 1.3, wall && store > 0u);
      if (wall && store == 0u && kind == 3u) { c = vec3f(.2); }
    }
    case 5u: { c = wheel(id * 7u + i.ids.x * 13u); }
    case 6u: {
      c = mix(vec3f(.7, .12, .06), vec3f(.08, .25, .75), f32((b.x >> 8u) & 255u) / 7.) * select(.5, 1., wall);
    }
    case 7u: { c = wheel(b.y); }
    case 8u: { c = select(vec3f(.36), wheel(store * 5u + 2u), kind == 4u); }
    default: {
      c = select(select(vec3f(.16, .165, .18), vec3f(.3), kind == 5u || kind == 6u), vec3f(.5, .47, .43), wall);
      if (kind == 0u) { c = vec3f(.42, .33, .27); }
    }
  }
  s.albedo = c;
  if (!front) { s.albedo = vec3f(.9, 0., .9); }
  return s;
}
