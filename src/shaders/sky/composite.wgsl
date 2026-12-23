#include <sky/atmosphere>
#use frame, skyLut, cloudDome, cirrus, sampRepeat
// The one place where air, city glow and the three cloud layers are put together. The panorama (GI, reflections) and
// the screen background both call it.
struct SkyColor { rgb: vec3f, clear: f32 }  // clear = how much of the sun, moon and stars gets through the clouds
const kFlash = vec3f(.82, .88, 1.);  // colour of lightning
const kAirRgb = vec3f(8.4e-6, 1.41e-5, 2.7e-5);  // Rayleigh extinction at the centroids of the display primaries

// ---- clear air
fn skyTable(d: vec3f, l: vec3f, layer: i32) -> vec4f {
  let dip = horizonDip(sky.atmo.z);
  let e = asin(clamp(d.y, -1., 1.)) + dip;
  let up = e >= 0.;
  let s = sqrt(abs(e) / (PI * .5 + select(-dip, dip, up)));
  let c = dot(d.xz, l.xz) / max(length(d.xz) * length(l.xz), 1e-5);
  let n = vec2f(textureDimensions(skyLut));
  let q = vec2f(acos(clamp(c, -1., 1.)) * INV_PI, .5 + select(-.5, .5, up) * s) * (n - 1.);
  return textureSampleLevel(skyLut, sampClamp,
    (vec2f(q.x, select(min(q.y, n.y * .5 - 1.), max(q.y, n.y * .5), up)) + .5) / n, layer, 0.);
}
// glow of the city: nearly neutral overhead, warm and brighter toward the horizon, weaker over the lake to the south
fn cityGlow(d: vec3f) -> vec3f {
  let lake = smoothstep(-.2, .9, d.z / max(length(d.xz), 1e-4));
  return sky.glow.rgb * (1. + vec3f(1.2, .84, .56) * (sky.glow.w * exp(-max(d.y, 0.) * 5.5) * (1. - .72 * lake))) *
    (1. - .3 * lake);
}
fn clearSky(d: vec3f) -> vec4f {
  let a = skyTable(d, sky.sun.xyz, 0);
  var c = a.rgb + skyTable(d, sky.sun.xyz, 1).rgb * phaseHaze(dot(d, sky.sun.xyz));
  if (sky.moon.w > 0.) {
    c += skyTable(d, sky.moon.xyz, 2).rgb + skyTable(d, sky.moon.xyz, 3).rgb * phaseHaze(dot(d, sky.moon.xyz));
  }
  // a = transmittance of the whole path
  return vec4f(c + cityGlow(d), a.a);
}
// transmittance of the air between the camera (altitude h0) and a point t metres away at altitude h1
fn airPath(h0: f32, h1: f32, t: f32) -> vec3f {
  let dh = select(h1 - h0, 1., abs(h1 - h0) < 1.);
  let s = t / dh;
  return exp(-kAirRgb * (8000. * (exp(-h0 / 8000.) - exp(-(h0 + dh) / 8000.)) * s) - sky.haze.rgb *
    (sky.atmo.x * (exp(-h0 / sky.atmo.x) - exp(-(h0 + dh) / sky.atmo.x)) * s));
}
// Light of the haze under a closed deck. A storm is not endless: toward the sun a pale strip shows under its far edge,
// in the colour the horizon has without clouds.
fn deckHaze(d: vec3f) -> vec3f {
  let k = sky.layer.w * exp(-sq(max(d.y, 0.) / .14)) *
    smoothstep(-.6, 1., dot(d.xz, sky.sun.xz) / max(length(d.xz) * length(sky.sun.xz), 1e-4));
  if (k <= 0.) { return sky.hazeOc.rgb; }
  let far = clearSky(normalize(vec3f(d.x, .03, d.z))).rgb;
  let a = luma(sky.hazeOc.rgb);
  let b = max(luma(far), 1e-6);
  let gain = clamp(.25 * b / max(a, 1e-6), 1., 6.);
  return mix(sky.hazeOc.rgb, far * (gain * a / b), k * sat(gain - 1.));
}

// light that the air adds in front of a cloud seen along d through transmittance tr. air = clear sky in this direction
fn airBefore(d: vec3f, air: vec4f, tr: vec3f) -> vec3f {
  let front = sat((1. - dot(tr, vec3f(.3, .5, .2))) / max(1. - air.a, 1e-3));
  return mix(air.rgb * front, (deckHaze(d) + cityGlow(vec3f(0., 1., 0.))) * (1. - tr), sky.hazeOc.w);
}
// Lay a cloud over what is behind it. a = opacity, lit = its own light (premultiplied), t and h = distance and
// altitude.
fn overlay(d: vec3f, air: vec4f, back: vec3f, a: f32, lit: vec3f, t: f32, h: f32) -> vec3f {
  let tr = airPath(sky.atmo.z, h, t);
  return back * (1. - a) + a * airBefore(d, air, tr) + tr * lit;
}
// light arriving at a cloud t metres away along d, taking the curvature of the earth into account
fn cloudLight(d: vec3f, t: f32, h: f32, byMoon: bool) -> vec3f {
  let p = d * t + vec3f(0., kRg + sky.atmo.z, 0.);
  let l = select(sky.sun, sky.moon, byMoon);
  return sunLightAt(h, dot(p, l.xyz) / length(p)) * select(1., l.w, byMoon);
}

// ---- high clouds: thin sheets drawn straight from a tiling texture, so they are sharp at any resolution
fn highLayer(d: vec3f, air: vec4f, back: vec3f, alt: f32, off: vec2f, tile: f32, ch: i32, amount: f32, px: f32,
  clear: ptr<function, f32>) -> vec3f {
  let t = shellDist(sky.atmo.z, d.y, alt);
  let p = frame.camPos.xz + d.xz * t;
  let lod = log2(max(t * px / max(d.y, .06) * f32(textureDimensions(cirrus).x) / tile, 1.));
  let uv = (p + off) / tile;
  let a0 = textureSampleLevel(cirrus, sampRepeat, uv, lod);
  let mask = textureSampleLevel(cirrus, sampRepeat, uv * .137 + .31, 0.).b;
  let l = select(sky.moon.xyz, sky.sun.xyz, sky.sun.y > -.06);
  let c = dot(d, l);
  var od = 0.;
  var lit = vec3f(0.);
  let slant = 1. / max(d.y, .12);
  if (ch == 0) {
    od = a0.r * a0.r * smoothstep(1. - amount * 1.15, 1.35 - amount * .55, mask + a0.r * .3) * 1.7 + sky.layer.z;
    let op = 1. - exp(-od * slant);
    lit = op * (cloudLight(d, t, alt, sky.sun.y <= -.06) * (.022 * lobeHG(c, .93) + .4 * lobeHG(c, .55) + .055) +
      (sky.ambTop.rgb + sky.ambLow.rgb) * .42);
  }
  else {
    let v = smoothstep(.95 - amount * .9, 1.15 - amount * .7, mask + .25 * (a0.g - .5)) * a0.g;
    od = v * v * 5.;
    let op = 1. - exp(-od * slant);
    let toward = textureSampleLevel(cirrus, sampRepeat, uv + l.xz / max(l.y + .15, .2) * 90. / tile, lod).g;
    let shade = exp(-max(toward - a0.g * .55, 0.) * 2.2 - od * .16);
    lit = op * (cloudLight(d, t, alt, sky.sun.y <= -.06) * (.012 * lobeHG(c, .9) + .3 * lobeHG(c, .5) + .115) * shade +
      sky.ambTop.rgb * .4 + sky.ambLow.rgb * .5);
  }
  let op = 1. - exp(-od * slant);
  *clear *= 1. - op;
  return overlay(d, air, back, op, lit, t, alt);
}

// ---- low clouds: ray-marched into a relightable dome (src/sky/clouds.wgsl), here only lit and hazed
// hemi-octahedral map with 1.7 times the vertical resolution at the horizon
fn domeUV(d: vec3f) -> vec2f {
  let s = abs(d.x) + max(d.y, 0.) + abs(d.z);
  let y = max(d.y, 0.) / s;
  let g = y * 2.5 / (y + 1.5);
  let q = d.xz / max(abs(d.x) + abs(d.z), 1e-6) * (1. - g);
  return vec2f(q.x + q.y, q.x - q.y) * .5 + .5;
}
fn domeDir(uv: vec2f) -> vec3f {
  let w = uv * 2. - 1.;
  let q = vec2f(w.x + w.y, w.x - w.y) * .5;
  let m = abs(q.x) + abs(q.y);
  let g = 1. - m;
  let y = g * 1.5 / (2.5 - g);
  let p = q * ((1. - y) / max(m, 1e-6));
  return normalize(vec3f(p.x, y, p.y));
}
fn domeFetch(d: vec3f, t: f32, moved: vec3f, layer: f32) -> vec4f {
  let q = d * t - moved;
  return textureSampleLevel(cloudDome, sampClamp, domeUV(normalize(vec3f(q.x, max(q.y, 0.), q.z))), i32(layer), 0.);
}
// distance and altitude of the layer in a direction, its older and newer capture
struct Low { t: f32, alt: f32, a: vec4f, b: vec4f }
fn lowTap(d: vec3f) -> Low {
  // overhead the undersides are seen, far away the sides
  let alt = mix(sky.layer.x, sky.layer.y, mix(.45, .08, smoothstep(.1, .8, d.y)));
  let t = shellDist(sky.atmo.z, max(d.y, 0.), alt);
  return Low(t, alt, domeFetch(d, t, sky.capA.xyz, sky.dome.x), domeFetch(d, t, sky.capB.xyz, sky.dome.y));
}
// under a deck that closes, clouds of an older capture lose the glare of their bright sides; what little light comes
// through dark ones stays
fn tame(c: vec2f, w: f32) -> vec2f { return c / (1. + (abs(w) - 1.) * c); }
fn lowLayer(d: vec3f, air: vec4f, back: vec3f, clear: ptr<function, f32>) -> vec3f {
  let k = lowTap(d);
  let t = k.t;
  let w = sky.dome.z;
  let c = mix(k.a, k.b, w);
  let op = 1. - c.a;
  if (op <= 0.) { return back; }
  let ra = tame(k.a.rg, sky.capA.w) * (1. - w);
  let rb = tame(k.b.rg, sky.capB.w) * w;
  var lit = (ra.y + rb.y) * sky.ambTop.rgb;
  let sunny = select(0., ra.x, sky.capA.w > 0.) + select(0., rb.x, sky.capB.w > 0.);
  let moony = ra.x + rb.x - sunny;
  if (sunny > 0.) { lit += sunny * cloudLight(d, t, k.alt, false); }
  if (moony > 0. && sky.moon.w > 0.) { lit += moony * cloudLight(d, t, k.alt, true); }
  lit = lit * sky.cool.rgb + c.b * sky.ambLow.rgb;
  if (sky.ambTop.w > 0.) {
    let q = (frame.camPos.xz + d.xz * t - sky.bolt.xy) / 1700.;
    lit += kFlash * (sky.ambTop.w * (c.g + c.b) * (.1 + exp(-dot(q, q))));
  }
  *clear *= c.a;
  return overlay(d, air, back, op, lit, t, k.alt);
}

// px = angle covered by one pixel or texel, for filtering
fn skyComposite(d: vec3f, px: f32) -> SkyColor {
  let air = clearSky(d);
  var c = air.rgb;
  var clear = 1.;
  let dull = deckHaze(d) + cityGlow(d);
  if (d.y < 0.) { return SkyColor(mix(c, dull, sky.hazeOc.w), 0.); }
  if (sky.high.x > 0.) {
    c = highLayer(d, air, c, sky.high.z, sky.highOff.xy, 42000., 0, sky.high.x, px, &clear);
  }
  if (sky.high.y > 0.) {
    c = highLayer(d, air, c, sky.high.w, sky.highOff.zw, 26000., 1, sky.high.y, px, &clear);
  }
  // whatever shows through a closed deck near the horizon is haze below it, not blue sky above it
  if (sky.dome.w > 0.) { c = lowLayer(d, air, mix(c, dull, sky.hazeOc.w), &clear); }
  return SkyColor(c, clear);
}
