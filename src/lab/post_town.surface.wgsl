#include <common/material>
#use frame
// Lab stand-in for the real facade and ground shaders: brick courses, window grids, slab joints and asphalt grain with
// analytic filtering, so that the
// temporal upscaler has the kind of detail to resolve that the finished city will give it.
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
// box-filtered pulse train: 1 inside the first `duty` of every period
fn pulse(x: f32, duty: f32, w: f32) -> f32 {
  let a = x - .5 * w;
  let b = x + .5 * w;
  let I = (floor(b) * duty + min(fract(b), duty)) - (floor(a) * duty + min(fract(a), duty));
  return I / max(w, 1e-5);
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  // footprint of an output pixel, not of a rendered one
  var s = defaultSurface();
  let m = materials[i.ids.x];
  let n = normalize(i.nrm);
  let p = i.wpos;
  let fw = fwidth(p) * frame.renderSize.x * frame.outputSize.z;
  s.albedo = m.tint.rgb * .3;
  if (i.ids.y != 0u) { s.albedo = srgbToLinear(unpackColor(i.ids.y).rgb); }
  s.rough = .75;
  s.normal = n;
  if (n.y > .5) {
    let g = max(fw.x, fw.z);
    var a = 0.;
    var k = 0.;
    for (var o = 0; o < 4; o++) {
      let f = 2.2 * pow(3.1, f32(o));
      let v = sat(1.2 - g * f * 1.6);
      a += (vnoise(p.xz * f, 9u + u32(o)) - .5) * v;
      k += 1.;
    }
    let paved = i.ids.x == 0u;
    s.albedo = select(vec3f(.3, .29, .275), vec3f(.075, .076, .08), paved) * (1. + a * .9);
    if (!paved) {
      let jx = pulse(p.x / 1.5, .012, fw.x / 1.5);
      let jz = pulse(p.z / 1.5, .012, fw.z / 1.5);
      s.albedo *= 1. - .6 * max(jx, jz);
    }
    s.rough = select(.8, .62, paved);
    return s;
  }
  let u = select(p.x, p.z, abs(n.x) > abs(n.z));
  let wu = select(fw.x, fw.z, abs(n.x) > abs(n.z));
  let y = p.y;
  let wy = fw.y;
  let h = hashI2(vec2i(floor(vec2f(u / 3.1, y / 3.6))), i.ids.x);
  let tone = array<vec3f, 4>(vec3f(.24, .1, .075), vec3f(.42, .36, .27), vec3f(.38, .36, .33),
    vec3f(.16, .15, .15))[i.ids.x % 4u];
  let row = floor(y / .075);
  let course = pulse(y / .075, .14, wy / .075);
  let head = pulse(u / .22 + .5 * fract(row * .5) * 2., .05, wu / .22);
  let mortar = max(course, head * (1. - course));
  s.albedo = mix(tone * (.82 + .36 * hashCell(vec2f(floor(u / .22 + fract(row * .5)), row), 3u) * sat(1.5 - wy * 24.)),
    vec3f(.45, .43, .4), mortar * .7);
  if (y > 4.5) {
    let inx = pulse(u / 3.1 - .2, .62, wu / 3.1);
    let iny = pulse(y / 3.6 - .22, .58, wy / 3.6);
    let win = inx * iny;
    let fx = pulse(u / 3.1 - .2, .02, wu / 3.1) + pulse(u / 3.1 - .8, .02, wu / 3.1) +
      pulse(u / 3.1 - .5, .018, wu / 3.1);
    let fy = pulse(y / 3.6 - .22, .022, wy / 3.6) + pulse(y / 3.6 - .78, .022, wy / 3.6);
    let bar = sat(max(fx * iny, fy * inx)) * win;
    s.albedo = mix(s.albedo, mix(vec3f(.02, .025, .03), vec3f(.55), bar), win);
    s.rough = mix(.8, .08, win * (1. - bar));
    if (win > .5 && bar < .5) {
      s.model = M_GLASS;
      s.aux = .25;
    }
    let lit = f32(h & 255u) / 255. < frame.night.y;
    if (lit) {
      s.emissive = kelvin(2700. + f32((h >> 8u) & 255u) * 12.) * (.6 + 2.6 * f32((h >> 16u) & 255u) / 255.) * win *
        (1. - bar);
    }
  }
  return s;
}
