#include <common/weather>
#include </src/materials/ground_parts.wgsl>
// Everything flat you can drive or walk on. Vertex data contract: docs/modules/materials.md
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  let e = v.extra;
  let edge = f32(e & 255u) * .01;
  let cls = (e >> 8u) & 255u;
  let fl = e >> 24u;
  let p = v.pos + vec3f(0., windrow(edge, cls, fl, v.pos.xz, n.y < .2, v.uv.y), 0.);
  // seen from the camera: world coordinates are too coarse for derivatives a few kilometres out
  return VS(p, p, n, vec4f(planarTangent(n), 1.), v.uv,
    vec4f(edge, f32((e >> 16u) & 255u) / 255., v.pos.xz - frame.camPos.xz), vec4u(v.mat, cls, fl, 0u));
}

#if PASS_CUBE
// the environment cube is at most 256 pixels wide: mean colours do
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let h = surfaceHf(i).albedo;
  var s = defaultSurface();
  s.albedo = h.rgb;
  s.rough = h.w;
  s.normal = normalize(i.nrm);
  return s;
}
#else
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let mat = i.ids.x;
  let m = materials[mat];
  let tag = m.ids.y;
  let fl = i.ids.z;
  let ng = normalize(i.nrm);
  let uvx = dpdx(i.uv);
  let uvy = dpdy(i.uv);
  var g: Ground;
  g.flow = .5;
  g.cls = i.ids.y;
  g.fl = fl;
  g.edge = i.data.x;
  g.wheel = i.data.y;
  g.p = i.wpos.xz;
  g.dx = dpdx(i.data.zw);
  g.dy = dpdy(i.data.zw);
  let lx = length(g.dx);
  let ly = length(g.dy);
  g.f = max(lx, ly);
  g.fs = min(lx, ly);
  let steep = ng.y < .35;
  let street = (fl & 64u) != 0u;
  let gutter = (fl & 32u) != 0u;
  let slab = (fl & 2u) != 0u;
  let open = 1. - f32((fl >> 4u) & 1u);
  g.look = select(clamp(i.uv, vec2f(.05, 0.), vec2f(.26, 1.)), vec2f(.14, .5), street);
  g.M = textureSampleGrad(weatherMask, sampRepeat, g.p / 32., g.dx / 32., g.dy / 32.);
  g.K = textureSampleGrad(weatherMask, sampRepeat, rotK(g.p) / 7.3, rotK(g.dx) / 7.3, rotK(g.dy) / 7.3);
  g.D = textureSampleLevel(weatherMask, sampRepeat, g.p / 520. + vec2f(.75, .83), 2.);
  // axes of the street: lanes know theirs from the slope of the wheel coordinate, asphalt beside them from the
  // distance to the curb, curbs and walks from their uv, the rest lies on the city grid.
  // Thirty-two directions, so that streets off the grid, ramps and bends get theirs too, and every stretch keeps one
  // frame
  let gw = worldGrad(dpdx(g.wheel), dpdy(g.wheel), g.dx, g.dy);
  let gg = dot(gw, gw);
  g.lane = gg > .01 && gg < 1. && !steep;
  let ge = worldGrad(dpdx(g.edge), dpdy(g.edge), g.dx, g.dy);
  let kerb = tag == TAG_ASPHALT && (fl & 1u) == 0u && abs(dot(ge, ge) - 1.) < .3;
  let ac = select(select(vec2f(0., 1.), ge, kerb), gw, g.lane);
  let an = f32(u32(round(atan2(ac.y, ac.x) * 64. / TAU) + 64.) & 31u) * TAU / 64.;
  let b = vec2f(cos(an), sin(an));
  let t = vec2f(b.y, -b.x);
  g.width = select(3.3, 1. / sqrt(max(gg, 1e-4)), g.lane);
  g.hand = select(1., -1., dot(gw, b) < 0.);
  g.straight = select(0., smoothstep(.12, .05, abs(dot(gw, t)) * g.width), g.lane);
  g.st = vec2f(dot(g.p, t), dot(g.p, b));
  g.sx = vec2f(dot(g.dx, t), dot(g.dx, b));
  g.sy = vec2f(dot(g.dy, t), dot(g.dy, b));
  var tu = vec3f(t.x, 0., t.y);
  var tv = vec3f(b.x, 0., b.y);
  if (steep) {
    tu = i.tan.xyz;
    tv = vec3f(0., 1., 0.);
  }
  else if (street) {
    g.st = i.uv;
    g.sx = uvx;
    g.sy = uvy;
    let gu = worldGrad(uvx.x, uvy.x, g.dx, g.dy);
    let gv = worldGrad(uvx.y, uvy.y, g.dx, g.dy);
    tu = vec3f(gu.x, 0., gu.y);
    tv = vec3f(gv.x, 0., gv.y);
  }

  var L: Layer;
  let walk = mat == MAT_SIDEWALK || (street && !gutter && !slab);
  if (steep) {
    if (street) {
      L = curbFace(m, g, i.uv, uvx, uvy);
    } else {
      L = wallFace(m, g, i.uv, uvx, uvy);
    }
  }
  else if (tag == TAG_ASPHALT) {
    L = asphalt(m, mat, &g);
  }
  else if (slab) {
    L = track(m, &g);
  }
  else if (gutter && street) {
    L = pan(m, g, i.uv, uvx, uvy);
  }
  else if (walk) {
    L = sidewalk(m, mat, g, g.st, g.sx, g.sy);
  }
  else {
    L = plain(m, mat, tag, g);
  }

  var s = defaultSurface();
  s.model = M_WETROAD;
  s.metal = m.scale.z;
  s.albedo = L.albedo;
  s.rough = L.rough;
  s.ao = L.ao;
  s.normal = normalize(ng + tu * L.slope.x + tv * L.slope.y);
  groundWeather(&s, L, g, ng, m.scale.w, open, steep, walk, tag);
  return s;
}
#endif

// Top-down view for the height clipmap and probes: only the mean colour matters
fn surfaceHf(i: V2F) -> HfOut {
  let m = materials[i.ids.x];
  let p = i.wpos.xz;
  let M = textureSampleLevel(weatherMask, sampRepeat, p / 32., 2.);
  let known = m.ids.y == TAG_ASPHALT && (i.ids.z & 64u) == 0u;
  var c = textureSampleLevel(matAlbedo, sampRepeat, p * m.scale.x, i32(m.ids.x), 8.).rgb * m.tint.rgb;
  if (known) { c = vec3f(1.02, 1., .965) * clamp(i.uv.x, .05, .26); }
  c *= mix(.87, 1.06, M.a);
  if (m.ids.y == TAG_GRASS) { c *= grassSeason(M.a); }
  let open = 1. - f32((i.ids.z >> 4u) & 1u);
  c = pow(max(c, vec3f(1e-3)), vec3f(1. + .5 * m.scale.w * frame.weather.x * open));
  let k = frame.weather.z * open * select(1., .35, m.ids.y == TAG_ASPHALT && i.ids.y <= 3u);
  return HfOut(i.wpos.y, 0u, vec4f(mix(c, vec3f(.78, .8, .83), sat(k * 1.2)), mix(.85, .4, frame.weather.x * open)));
}
