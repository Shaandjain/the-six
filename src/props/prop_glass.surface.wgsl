#include </src/props/prop_common.wgsl>
#include <common/heightfield>
// Forward pass of the kit: panes of shelters, booths and trucks, translucent roofs, and everything too thin for
// triangles (spokes, wire mesh, chain link, debris netting).
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  let g = v.mat >> 24u;
  if (g >= 128u && ((g >> ((n.seed >> (2u * ((g >> 4u) & 7u))) & 3u)) & 1u) == 0u) {
    let o = instOrigin(n);
    return VS(o, o, vec3f(0., 1., 0.), vec4f(1., 0., 0., 1.), vec2f(0.), vec4f(0.), vec4u(0u));
  }
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(v.col.r, v.col.g, v.pos.y, v.col.a),
    vec4u(v.mat, n.seed, n.tint, 0u));
}
fn overlap(d: f32, w: f32, f: f32) -> f32 {
  return max(0., min(w, d + f * .5) - max(-w, d - f * .5));
}
/** share of a pixel of width fw covered by lines of half width w at every whole x: exact box filter, so a fence keeps
 *  its brightness at any distance */
fn lines(x: f32, w: f32, fw: f32) -> f32 {
  let d = abs(fract(x + .5) - .5);
  let f = clamp(fw, 1e-4, 1.);
  return min(1., (overlap(d, w, f) + overlap(1. - d, w, f)) / f);
}
fn both(a: f32, b: f32) -> f32 { return 1. - (1. - a) * (1. - b); }
/** wires as a covered sheet: light and reflection scale with the coverage because they come out of a coloured metal
 *  response */
fn wires(s0: Surface, c: vec3f, cov: f32) -> Surface {
  var s = s0;
  if (cov < .012) { discard; }
  s.metal = 1.;
  s.rough = .92;
  s.albedo = c * cov;
  s.alpha = cov;
  return s;
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let F = getFinish(i.ids.x & 255u);
  let uv = i.uv;
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let fx = length(vec2f(dx.x, dy.x));
  let fy = length(vec2f(dx.y, dy.y));
  s.normal = normalize(i.nrm);
  s.ao = i.data.w;
  switch (F.pat) {
    // 32 crossed spokes
    case 14u: {
      let q = (uv - .5) * .62;
      let r = length(q);
      let a = atan2(q.y, q.x) / TAU;
      let fw = max(fx, fy) * .62;
      let gap = TAU * max(r, .02) / 16.;
      let tw = .11 * (1. - r / .31);
      let w = .00105 / gap;
      if (r > .31) { discard; }
      return wires(s, F.color, both(lines((a + tw) * 16., w, fw / gap), lines((a - tw) * 16. + .5, w, fw / gap)));
    }
    case 12u: {
      return wires(s, F.color * mix(.75, 1., s.ao),
        both(lines(uv.x / .05, .034, fx / .05), lines(uv.y / .15, .0115, fy / .15)));
    }
    case 15u: {
      let k = .0707;
      let fw = max(fx, fy) * 1.2 / k;
      return wires(s, F.color, both(lines((uv.x + uv.y) / k, .024, fw), lines((uv.x - uv.y) / k, .024, fw)));
    }
    case 17u: {  // falling water: white where it breaks up, streaks run with it
      let t = frame.time.x;
      let n = vnoise(vec2f(uv.x * 34., uv.y * 5. - t * 7.), 7u) * .6 +
        vnoise(vec2f(uv.x * 90., uv.y * 16. - t * 11.), 8u) * .4;
      let a = smoothstep(.36, .74, n) * .62 + .07;
      s.albedo = vec3f(.72, .76, .78);
      s.rough = .25;
      s.alpha = a;
      s.emissive = s.albedo * frame.sunColor.rgb * sat(dot(-normalize(i.nrm), frame.sunDir.xyz)) * .25 * INV_PI * a;
      return s;
    }
    case 9u: {  // knitted netting: the holes close to an even veil, folds and grime from the noise
      let f = vnoise(vec2f(uv.x * 2.3, uv.y * .8), 5u);
      let N = select(-s.normal, s.normal, front);
      let back = sat(dot(-N, frame.sunDir.xyz));
      s.albedo = F.color * (.75 + .5 * f);
      s.rough = 1.;
      s.normal = normalize(N + i.tan.xyz * (f - .5) * .7);
      s.alpha = .74 + .16 * f;
      s.emissive = s.albedo * frame.sunColor.rgb * back * .22 * INV_PI * sunHeightVisibility(i.wpos - N * .3);
      return s;
    }
    default: {}
  }
  let so = vec2f(f32(i.ids.y & 1023u), f32((i.ids.y >> 10u) & 1023u)) * .137;
  let sm = vnoise(uv * 3.1 + so, 5u) * vnoise(uv * vec2f(17., 2.6) + so, 6u);
  let low = exp(-max(i.data.z, 0.) * 2.2);
  let snow = frame.weather.z * sat(abs(s.normal.y) * 2. - .8);
  if (F.rough > .1) {  // translucent roof sheet: scatters light down, collects leaves and dust
    let N = select(-s.normal, s.normal, front);
    let back = sat(dot(-N, frame.sunDir.xyz));
    let vis = sunHeightVisibility(i.wpos - N * .3);
    let g = sat(sm * 1.2 + .15 * vnoise(uv * 1.3 + so, 9u));
    s.albedo = mix(F.color * .8, vec3f(.3, .28, .24), g * .5);
    s.rough = .1 + .3 * g;
    s.alpha = .5 + .22 * g;
    s.emissive = F.color * (frame.sunColor.rgb * back * vis * .3 * INV_PI) * (1. - .5 * g);
    s.albedo = mix(s.albedo, vec3f(.78, .8, .83), snow);
    s.alpha = mix(s.alpha, .97, snow);
    return s;
  }
  s.albedo = mix(F.color * .06, vec3f(.4, .39, .37), sat(sm * .5 + low * .5));
  s.rough = .04 + sm * .1;
  s.alpha = select(.05, .62, F.color.r < .1) + sm * .07 + low * .1;
  return s;
}
