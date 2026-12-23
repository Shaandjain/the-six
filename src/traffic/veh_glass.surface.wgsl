// Windows and lamp lenses, drawn after lighting. Tint darkens what is behind, reflections stay at full strength.
#include </src/traffic/veh_common.wgsl>
fn surfaceVertex(v: VIn) -> VS { return vehVertex(v, 0.); }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let px = maxc(fwidth(i.data.xyz));
  var s = defaultSurface();
  let mat = i.ids.x & 63u;
  let v = vehOf(i.ids.y, i.ids.z);
  let lp = i.data.xyz;
  var N = normalize(i.nrm);
  if (onBody(i.ids.x)) { N = bodyNormal(v.ty, lp, N, i.tan.xyz, px); }
  s.normal = N;
  s.model = M_GLASS;
  s.aux = .15;
  s.rough = .03;
  s.albedo = vec3f(.004, .006, .0055);
  switch (mat) {
    case V_GLASS: {
      let m = vehTypes[v.ty].misc;
      s.alpha = select(.34, .62, m.w > .5 && m.x > .4);
    }
    case V_GLASSDARK: { s.alpha = .86; }
    case V_LENSCLEAR: {
      s.alpha = .05;
      s.albedo = vec3f(.2);
    }
    case V_LENSRED: {
      s.alpha = .26;
      s.albedo = vec3f(.16, .003, .003);
    }
    default: { s.alpha = .3; }
  }
  let wet = frame.weather.x;
  let q = vec2f(lp.z + lp.x * .8, lp.y);
  let fw = length(fwidth(q));
  if (mat <= V_GLASSDARK) {
    let ws = windscreen(v, lp);
    let clock = wiperClock(v);
    let t = clock.y;
    {  // road film, more on cars without a driver and in winter; the wipers keep their fans clean
      let d = (select(vehStates[v.slot].a.w * .5, ownDirt(v) * .8, v.parked || (vehStates[v.slot].ids.z & 1u) == 0u) +
        .25 * winterShare()) * (1. - .8 * wet) * (1. - .85 * ws.y);
      let k = d * (.05 + .22 * smoothstep(1.2, .85, lp.y) + .10 * ws.x) * (.4 + 1.2 * fbm2(q * 7., 3, 9u));
      s.albedo = mix(s.albedo, vec3f(.30, .28, .25), sat(k / max(s.alpha, .1)));
      s.alpha = min(1., s.alpha + k * .5);
    }
    if (wet > .3) {  // drops; inside the fans they vanish behind the blade and come back until the next stroke
      let grown = select(0., sat((t + select(-.8, clock.x - .8, t < .35)) / (clock.x - .45)),
        falling() > .03 && (t < .35 || t > .8));
      let c = .012;
      let g = q / c;
      let id = floor(g);
      let h = hash2f(hashI2(vec2i(id), 95u), 3u);
      let e = fract(g) - .3 - .4 * h;
      let r = (.12 + .22 * h.x) * sqrt(mix(1., grown, ws.y));
      if (dot(e, e) < r * r) {
        let B = basis(N);
        s.normal = normalize(N + (B[0] * e.x + B[1] * e.y) / r * .55 * (1. - smoothstep(.002, .006, fw)));
      }
    }
    // snow lies on parked cars, in traffic only what the wipers cannot reach
    let sn = frame.weather.z;
    if (sn > 0. && (v.parked || ws.x > 0.)) {
      let n = fbm2(q * 5., 2, 4u);
      let k = select((1. - ws.y) * sat(sn * 1.4 - .2) * smoothstep(.25, .6, n) * .8,
        sat(smoothstep(.25, .8, N.y + (n - .5) * .5) * (sn * 1.7 - .1)), v.parked);
      s.albedo = mix(s.albedo, vec3f(.80, .82, .85), k);
      s.alpha = max(s.alpha, k);
      s.rough = mix(s.rough, .6, k);
      s.model = select(M_GLASS, M_STANDARD, k > .5);
    }
  }
  return s;
}
