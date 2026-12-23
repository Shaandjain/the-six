// Windows and lamp covers, drawn after lighting. The tint darkens what is behind, reflections stay at full strength.
#include </src/car/car_common.wgsl>
#include </src/car/car_film.wgsl>
#include </src/reflections/env.wgsl>
fn surfaceVertex(v: VIn) -> VS { return carVertex(v, 0.); }

/** Windscreen under the wipers. x: 1 where a blade passes, y: share of the drops that have fallen since. Two arms,
 *  hinges on the scuttle, resting toward the driver. */
fn wiped(p: vec3f) -> vec2f {
  if (p.z > -.05 || car.wiper.z <= 0.) { return vec2f(0., 1.); }
  var o = vec2f(0., 1.);
  // y runs up the glass
  for (var i = 0; i < 2; i++) {
    let hinge = select(vec2f(-.18, .86), vec2f(.40, .84), i == 1);
    let d = vec2f(p.x - hinge.x, (p.z + hinge.y) * 1.16);
    let r = length(d);
    let long = select(.60, .52, i == 1);
    let a = atan2(d.y, -d.x);
    let last = select(1.72, 1.95, i == 1);
    let in_ = smoothstep(.10, .12, r) * smoothstep(long, long - .015, r) * smoothstep(.02, .06, a) *
      smoothstep(last, last - .03, a);
    if (in_ <= .5) { continue; }
    // out and back in 1.2 s, slow at both ends
    let t = car.wiper.x;
    let w = 1.2;
    let there = w * acos(clamp(1. - 2. * a / last, -1., 1.)) / TAU;
    var since = t - there;
    if (t > w - there) {
      since = t - w + there;
    } else if (since < 0.) {
      since += car.wiper.y;
    }
    o = vec2f(1., sat(since / 1.6) * car.wiper.w);
  }
  return o;
}

fn surfaceFragment(i: V2F, front: bool) -> Surface {
  let lp = i.data.xyz;
  let k = skinOf(lp, dpdx(lp), dpdy(lp));
  var s = defaultSurface();
  let slot = i.ids.x & 63u;
  let V = normalize(frame.camPos.xyz - i.wpos);
  let N = normalize(i.nrm);
  let nv = dot(N, V);
  let inside = nv < 0.;
  let lens = slot == K_LENS;
  // way through the pane at this angle
  s.normal = N;
  s.model = M_GLASS;
  s.rough = .02;
  s.albedo = vec3f(.0035, .0050, .0045);
  s.aux = .14;
  let long = 1. / sqrt(1. - (1. - nv * nv) / 2.31);
  if (lens) {
    s.alpha = .05 * long;
    s.albedo = vec3f(.03);
  } else {
    s.alpha = 1. - pow(select(.70, .75, lp.z < 0.), long);
  }
  var skin = car.dirt.x * .10 * (.4 + 1.2 * film(k.q * 6., 3)) + car.dirt.z * .16 * film(k.q * 11., 3);
  let ws = wiped(lp);
  // frost grows in from the edges
  if (!lens) {
    skin *= mix(1., .25, ws.x * step(.02, max(car.weather.x, car.weather.y)));
    let cold = car.weather.z;
    if (cold > 0.) {
      let f = film(k.q * 5., 3);
      let fern = film(k.q * vec2f(90., 34.) + f * 6., 3);
      skin += cold * smoothstep(.35, .75, f + fern * .35 + cold * .25 - .2);
    }
  }
  if (skin > .003) {
    let a = min(skin, .95);
    let c = mix(vec3f(.30, .28, .25), vec3f(.62, .66, .70), sat((car.weather.z + car.dirt.z) * 2.));
    let b = 1. - (1. - s.alpha) * (1. - a);
    s.albedo = mix(s.albedo, c, a / b);
    s.alpha = b;
    s.rough = mix(.02, .5, sqrt(a));
  }
  // from the seat a pane mirrors the dark cabin, that is: nothing
  if (inside) {
    s.aux = 0.;
    if (skin > .003) {
      s.rough = 1.;
    } else {
      s.metal = 1.;
      s.albedo = vec3f(0.);
    }
  }
  let rain = car.weather.x;
  if (rain > .02) {
    let d = drops(k.q, rain * mix(.55, .95, sat(N.y * 1.5)) * mix(1., ws.y, ws.x), k.px, 57u);
    if (d.z > 0.) {
      if (inside) {  // a drop is a small fish-eye lens: the street upside down
        let g = toWorld(k.u * d.x + k.v * d.y);
        s.emissive = envReflect(i.wpos, normalize(-V - g * 1.5), 0.) * .8 * (1. - .5 * dot(d.xy, d.xy));
        s.albedo = vec3f(0.);
        s.metal = 1.;
        s.alpha = mix(.25, .85, smoothstep(.004, .0012, k.px));
      }
      else {
        s.normal = tilt(N, k, -d.xy * .8);
        s.alpha = min(1., s.alpha + .06);
      }
    }
  }
  let snow = car.weather.y;
  if (snow > 0. && !lens) {
    let c = smoothstep(.45, .8, N.y + (film(k.q * 3., 3) - .5) * .6) * sat(snow * 1.6 - .2) * (1. - ws.x);
    s.albedo = mix(s.albedo, vec3f(.80, .83, .87), c);
    s.alpha = max(s.alpha, c);
    s.rough = mix(s.rough, .7, c);
    s.metal *= 1. - c;
    if (c > .5) { s.model = M_STANDARD; }
  }
  return s;
}
