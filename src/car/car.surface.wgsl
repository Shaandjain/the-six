// Everything opaque on the player's car: one draw per moving part, the material slot sits in the vertex word.
#include </src/car/car_common.wgsl>
#if !PROXY
#include </src/car/car_paint.wgsl>
#include </src/car/car_film.wgsl>
#include </src/car/car_gauge.wgsl>
#endif
fn surfaceVertex(v: VIn) -> VS {
#if PROXY
  return carVertex(v, .012);  // shadow stand-in: slightly slimmer than the detailed body, so it cannot shade it
#else
  return carVertex(v, 0.);
#endif
}
/** wheels: from walking pace to 80 km/h the spokes dissolve into the ring that the eye makes of them. Number plates
 *  have round corners, rev counter and stopwatch are round */
fn surfaceAlpha(i: V2F) -> f32 {
  let slot = i.ids.x & 63u;
  if (slot == K_PLATE) {
    return select(1., 0., length(max(abs(i.uv - .5) * vec2f(305., 152.) - vec2f(142.5, 66.), vec2f(0.))) > 10.);
  }
  if (slot == K_REV || slot == K_WATCH) { return select(1., 0., length(i.uv - .5) > .498); }
  if (slot != K_SPOKE && slot != K_RING) { return 1.; }
  let gone = car.omega[i.ids.z & 3u];
  let d = blue4(vec2u(i.clip.xy), 9u).x;
  return select(select(0., 1., d < gone * i.uv.x), select(1., 0., d < gone), slot == K_SPOKE);
}

#if PROXY
fn surfaceFragment(i: V2F, front: bool) -> Surface { return defaultSurface(); }
#else
/** light of a lamp toward the eye: `wide` in all directions its lens faces, the rest gathered about the direction dir
 *  (car space) */
fn beam(V: vec3f, dir: vec3f, wide: f32, tight: f32) -> f32 {
  let a = sat(dot(toCar(V), normalize(dir)));
  return wide * smoothstep(0., .35, a) + (1. - wide) * pow(a, tight);
}
/** glowing iron and carbon: luminance of a black body in units of 100 cd/m2, raised a little so that it shows at
 *  dusk */
fn heat(t: f32) -> vec3f {
  let k = t + 273.;
  if (k < 750.) { return vec3f(0.); }
  let e = exp2(3.3219 * (11.74 - 12165. / k)) * .01 * 3.;
  return min(e, 60.) * mix(vec3f(4.2, .14, .0), vec3f(2.9, .52, .02), sat((k - 900.) / 500.));
}

/** disc face: 7 mm holes in slanting rows, a sheen that turns with the grinding marks, and what the pads leave */
fn disc(s: ptr<function, Surface>, p: vec3f, px: f32, part: u32, V: vec3f) {
  let r = length(p.yz);
  let a = atan2(p.z, p.y);
  let rear = (part & 2u) == 2u;
  let ro = select(.204, .195, rear);
  let ri = ro - .066;
  let t = (r - ri) / (ro - ri);
  var hole = 0.;
  if (car.edge.w > .5 && t > .08 && t < .94 && px < .006) {
    let row = floor(t * 5.);
    let n = 36.;
    let u = (a / TAU + row * .0116) * n;
    let d = vec2f((fract(u) - .5) * TAU / n * r, (fract(t * 5.) - .5) * (ro - ri) / 5.);
    hole = smoothstep(.0036 + px * .6, .0036 - px * .6, length(d)) *
      step(.5, fract(floor(u) * .5 + row * .25 + .01) + .3);
  }
  let groove = (hash1(u32(i32(r * 2600.))) - .5) * smoothstep(.0012, .0004, px);
  let clean = smoothstep(0., .06, t) * smoothstep(1.01, .97, t);
  (*s).albedo = mix(vec3f(.20, .17, .15), vec3f(.30, .29, .28), clean) * (1. + .35 * groove);
  (*s).metal = .82;
  (*s).rough = mix(.62, .36, clean);
  (*s).albedo *= 1. - .94 * hole;
  (*s).ao *= 1. - .8 * hole;
  (*s).emissive = heat(car.disc[part & 3u]) * clean * mix(.75, 1.15, t) * (1. - hole * .5);
}
/** what is moulded into the side wall, height 0..1. q: metres along the wall from the middle of the writing and up
 *  from it, row: 0 front size, 1 rear size, 2 name; tall: height of a row on the wall in metres */
fn moulded(q: vec2f, row: u32, tall: f32, px: f32) -> f32 {
  let uv = vec2f(q.x / (tall * 16.) + .5, .5 - q.y / tall);
  if (any(abs(uv - .5) > vec2f(.5))) { return 0.; }
  return atlas(vec2f(1024., 576. + 64. * f32(row)), vec2f(1024., 64.), uv, vec2f(px / (tall * 16.), px / tall)).r;
}
/** rubber: dull, a little brown from dust, black and shiny when wet. The walls carry size and name twice around, and
 *  fine rings where they bend into the tread */
fn rubber(s: ptr<function, Surface>, p: vec3f, px: f32, wall: bool, wet: f32, part: u32) {
  let a = atan2(-p.z, p.y);
  let r = length(p.yz);
  let q = vec2f(a * .34, select(p.x, r, wall));
  let n = film(q * 14., 2);
  let grit = select(0., vnoise(q * 900., 8u) - .5, px < .0012);
  var up = 0.;
  if (wall && p.x > 0. && px < .003) {
    let rear = (part & 2u) == 2u;
    let R = select(.350, .367, rear);
    let half = fract(a / PI + .5) - .5;
    let turned = fract(a / PI) - .5;
    let fade = smoothstep(.003, .0012, px);
    let e = max(px * .6, .00022);
    let rs = R - select(.0560, .0560, rear);
    let rn = R - .0375;
    let H = array<vec2f, 3>(vec2f(0.), vec2f(e, 0.), vec2f(0., e));
    var h = vec3f(0.);
    for (var i = 0; i < 3; i++) {
      let d = H[i];
      let y = r + d.y;
      h[i] = max(moulded(vec2f(half * PI * rs + d.x, y - rs), select(0u, 1u, rear), .0138, px),
        moulded(vec2f(turned * PI * rn + d.x, y - rn), 2u, .0225, px));
      let g = R - .0210 - y;
      if (g > 0. && g < .0066) { h[i] += .45 * smoothstep(.25, .45, abs(fract(g / .0022) - .5)); }
      let f = R - .0725 - y;
      h[i] += .6 * smoothstep(0., .0012, f);
    }
    let g = (h.yz - h.x) / e * .00042 * fade;
    up = h.x * fade;
    let T = turnBy(car.axle[part & 3u], vec3f(0., p.z, -p.y) / r);
    let O = turnBy(car.axle[part & 3u], vec3f(0., p.y, p.z) / r);
    (*s).normal = normalize((*s).normal - T * g.x - O * g.y);
  }
  let c = select(vec3f(.0245, .0238, .0228), vec3f(.0190, .0186, .0180), wall);
  (*s).albedo = mix(c * (1. + .5 * grit) * (1. + .35 * up), vec3f(.115, .105, .09),
    (.03 + .30 * car.dirt.x) * n * select(1., .6, wall) * (1. - wet));
  (*s).albedo *= 1. - .5 * wet;
  (*s).rough = mix(select(.90, mix(.74, .60, up), wall), .28, wet * .8);
}

fn surfaceFragment(i: V2F, front: bool) -> Surface {
  // derivatives first, branches later
  let lp = i.data.xyz;
  let k = skinOf(lp, dpdx(lp), dpdy(lp));
  let du = fwidth(i.uv);
  var s = defaultSurface();
  let slot = i.ids.x & 63u;
  let part = i.ids.z;
  let N = normalize(i.nrm);
  s.normal = N;
  s.ao = i.tan.w;
  s.albedo = vec3f(.02);
  s.rough = .5;
  let clip = i.clip;
  // parts without a map of their own are measured along the car
  let V = normalize(frame.camPos.xyz - i.wpos);
  let nv = sat(dot(N, V));
  let wet = frame.weather.x;
  let q = select(i.uv, k.q, du.x + du.y < 1e-7);
  var holds = 1.;
  var shiny = false;
  let wheel = (part & 7u) < 4u;
  let at = select(lp, lp + vec3f(0., .35, select(-1.23, 1.23, (part & 2u) == 2u)), wheel);
  switch (slot) {
    case K_PAINT: {
      lacquer(&s, k, car.paint.rgb, car.edge.rgb, car.paint.a, V, i.wpos, clip);
      shiny = true;
    }
    case K_BLACK: {
      lacquer(&s, k, vec3f(.0055, .0055, .006), vec3f(.0055, .0055, .006), 0., V, i.wpos, clip);
      shiny = true;
    }
    case K_CARBON: {
      carbon(&s, k, q, V, i.wpos, clip, 1.);
      shiny = true;
    }
    case K_ICARBON: {
      carbon(&s, k, q, V, i.wpos, clip, 0.);
      holds = 0.;
    }
    // far away and on the printed borders one sees no cabin
    case K_GLASS, K_GLASSDARK, K_LENS: {
      s.model = M_GLASS;
      s.rough = .03;
      s.aux = .10;
      s.albedo = vec3f(.004, .0045, .0045);
      shiny = true;
    }
    case K_CHROME: {
      s.metal = 1.;
      s.rough = .07;
      s.albedo = vec3f(.80, .80, .81);
      holds = .5;
    }
    case K_RUBBER, K_WALL: {
      if (wheel) {
        rubber(&s, lp, k.px, slot == K_WALL, wet, part);
        holds = .25;
      } else {
        s.albedo = vec3f(.014);
        s.rough = .7;
        holds = .6;
      }
    }
    case K_PLASTIC: {
      let g = select(0., vnoise(k.q * 1700., 21u) + vnoise(k.q * 2900. + 7., 22u) - 1., k.px < .0008);
      s.albedo = vec3f(.0205, .0205, .0212) * (1. + .3 * g);
      s.rough = .54 + .05 * g;
      holds = .8;
    }
    case K_MESH: {
      honeycomb(&s, k, V);
      holds = .4;
    }
    case K_METAL: {
      s.albedo = vec3f(.115, .110, .105);
      s.metal = .9;
      s.rough = .38;
      holds = .6;
    }
    case K_BRIGHT: {
      s.albedo = vec3f(.60, .60, .61);
      s.metal = 1.;
      s.rough = .30;
      holds = .5;
    }
    case K_WHEEL, K_SPOKE, K_RING: {
      s.albedo = car.wheel.rgb;
      s.metal = car.wheel.a;
      s.rough = car.caliper.a;
      let r = length(lp.yz);
      if (slot == K_RING) {
        s.rough = mix(s.rough, .62, .7);
        s.ao *= .85;
      }
      // brake dust
      s.albedo = mix(s.albedo, vec3f(.060, .050, .042),
        car.dirt.y * (.15 + .5 * smoothstep(.10, .27, r)) * film(lp.yz * 9. + lp.x * 5., 2));
      s.metal *= 1. - .4 * car.dirt.y;
      holds = .5;
    }
    case K_DISC: {
      disc(&s, lp, k.px, part, V);
      holds = 0.;
    }
    case K_CALIPER: {
      s.model = M_CARPAINT;
      s.albedo = car.caliper.rgb;
      s.rough = .9;
      holds = .5;
    }
    case K_GAP: {
      s.albedo = vec3f(.003);
      s.rough = .9;
      s.ao *= .2;
      holds = 0.;
    }
    case K_UNDER: {
      s.albedo = vec3f(.012);
      s.rough = .85;
      holds = .9;
    }
    case K_DECAL: {
      s.albedo = vec3f(.008);
      s.rough = .35;
      holds = .8;
    }
    // stray light of the daylight elements
    case K_BOWL: {
      s.albedo = vec3f(.020, .0205, .021);
      s.rough = .30;
      holds = 0.;
      s.emissive = vec3f(1., 1.02, 1.06) * (car.lampA.x * 1.6 + car.lampA.y * .25) * s.ao;
    }
    case K_DRL: {
      s.albedo = vec3f(.52);
      s.rough = .22;
      holds = 0.;
      s.emissive = vec3f(1., 1.03, 1.09) * car.lampA.x * 5200. * beam(V, vec3f(sign(lp.x) * .15, .02, -1.), .10, 5.) *
        mix(.35, 1., nv);
    }
    case K_LOW: {
      s.albedo = vec3f(.03);
      s.rough = .04;
      s.model = M_GLASS;
      s.aux = .12;
      holds = 0.;
      let v = toCar(V);
      let up = v.y / max(-v.z, .05);
      let cut = mix(.012, 1., smoothstep(.012, -.006, up));
      let on = max(car.lampA.y * cut, car.lampA.z);
      // above the cut-off one looks into a grey lens, below it into the lamp
      s.emissive = vec3f(1., .99, .97) * on * (900. * sat(-v.z) + 60000. * pow(sat(-v.z), 90.)) *
        smoothstep(.0, .5, nv);
    }
    case K_TAIL: {
      s.albedo = vec3f(.045, .0016, .0020);
      s.rough = .08;
      s.model = M_CARPAINT;
      let core = pow(nv, 3.);
      let e = car.lampA.w * 14. + car.lampB.x * 95.;
      s.emissive = mix(vec3f(1., .010, .012), vec3f(1., .16, .14), core * core * .5) * e * (.25 + .9 * core);
      holds = .4;
    }
    case K_BRAKE: {
      s.albedo = vec3f(.075, .0020, .0022);
      s.rough = .08;
      s.model = M_CARPAINT;
      let grid = mix(.55 + .9 * smoothstep(.40, .10, length(fract(k.q / .0065) - .5)), 1.,
        smoothstep(.0015, .004, k.px));
      s.emissive = vec3f(1., .014, .012) * (car.lampA.w * 5. + car.lampB.x * 340.) * grid *
        beam(V, vec3f(0., .1, 1.), .35, 6.);
      holds = .4;
    }
    // the slot in the front bumper is a white position light and turns amber
    case K_TURN: {
      let on = select(car.lampB.z, car.lampB.y, lp.x < 0.);
      let slot_ = lp.z < 0. && abs(lp.x) < .84;
      s.rough = .12;
      holds = .4;
      s.albedo = select(vec3f(.42, .13, .010), vec3f(.35), slot_);
      s.emissive = vec3f(1., .30, .010) * (on * 620. + select(car.lampA.w * 6., 0., slot_)) +
        select(vec3f(0.), vec3f(1., 1.02, 1.07) * car.lampA.y * (1. - on) * 260., slot_);
      s.emissive *= .5 + .5 * nv;
    }
    case K_REVERSE: {
      s.albedo = vec3f(.42);
      s.rough = .12;
      s.emissive = vec3f(1., .97, .92) * 260. * car.lampB.w * (.3 + .7 * nv);
      holds = .4;
    }
    case K_REFLECTOR: {
      let c = abs(fract(k.q / .004) - .5);
      s.albedo = vec3f(.24, .004, .004) * mix(1., .6 + 1.6 * abs(c.x - c.y), smoothstep(.003, .001, k.px));
      s.rough = .12;
      s.model = M_CARPAINT;
      holds = .5;
    }
    case K_SUEDE: {
      s.model = M_CLOTH;
      s.aux = .35;
      s.albedo = vec3f(.022, .022, .0235) * (.8 + .4 * film(k.q * 60., 2));
      s.rough = .95;
      holds = 0.;
    }
    case K_FABRIC: {
      s.model = M_CLOTH;
      s.aux = .25;
      let w = fract(k.q / .0052);
      let a = select(0., 1., (w.x < .5) != (w.y < .5));
      s.albedo = mix(vec3f(.014), vec3f(.17, .17, .175), mix(a, .42, smoothstep(.0012, .003, k.px)));
      s.rough = .9;
      holds = 0.;
    }
    case K_LEATHER: {
      let g = select(0., vnoise(k.q * 700., 31u) - .5, k.px < .0014);
      s.albedo = vec3f(.0155, .0155, .0165) * (1. + .4 * g);
      s.rough = .58 + .12 * g;
      holds = 0.;
    }
    case K_IMETAL: {
      s.albedo = vec3f(.36, .36, .37);
      s.metal = 1.;
      s.rough = .36;
      holds = 0.;
    }
    case K_CAGE: {
      s.albedo = vec3f(.012, .012, .013);
      s.rough = .24;
      holds = 0.;
    }
    case K_SCREEN: {
      s.albedo = vec3f(.003);
      s.rough = .07;
      s.model = M_GLASS;
      s.aux = .02;
      holds = 0.;
    }
    // yellow accents: mark on the wheel, pointer, straps
    case K_BELT: {
      s.albedo = vec3f(.55, .42, .02);
      s.rough = .80;
      holds = 0.;
    }
    case K_PLATE: {
      plateFace(&s, k, i.uv, du);
      holds = .7;
    }
    case K_REV, K_LEFT, K_RIGHT, K_CENTRE: {
      s.albedo = vec3f(.003);
      s.rough = .10;
      s.model = M_GLASS;
      s.aux = .02;
      holds = 0.;
      if (slot == K_REV) {
        s.emissive = revCounter(i.uv, du);
      } else if (slot == K_CENTRE) {
        s.emissive = centreScreen(i.uv, du);
      } else {
        s.emissive = sideScreen(i.uv, du, slot == K_RIGHT);
      }
    }
    case K_WATCH: {
      stopwatch(&s, i.uv, du);
      holds = 0.;
    }
    default: {}
  }
  if (holds > 0.) { weathered(&s, k, at, holds, shiny); }
  return s;
}
#endif
