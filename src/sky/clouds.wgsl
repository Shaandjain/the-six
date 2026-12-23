// Low clouds. JOB 0 marches a share of the sky dome, JOB 1 a few rows of the shadow map, JOB 2 prepares the table of
// columns both of them read.
// All see the same frozen snapshot (CloudLayout in clouds.ts), so parts computed in different frames fit together.
#define NO_TRANS 1
#include <sky/atmosphere>
#include <common/hash>
#include <gen/cloud>
#use sampRepeat
@group(1) @binding(0) var<uniform> cl: Cloud;
const kTile = 38000.;  // metres after which the field of clouds repeats
#if JOB == 2
@group(1) @binding(1) var field: texture_2d<f32>;
@group(1) @binding(2) var columns: texture_storage_2d<rgba16float, write>;
// one column of the layer per texel: metres from its edge (inside > 0), height of its top and of its underside above
// the layer base
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + .5) / vec2f(textureDimensions(columns));
  let w = textureSampleLevel(field, sampRepeat, uv, 0.);
  let ty = cl.kind.x;
  let big = (w.b - .5) * .3;
  let slope = mix(4000., 2700., ty);
  let e = (mix(w.g, w.r, ty) + big - cl.layer.w) * slope;
  // the cells of the field are cones; blurred they give the clouds domes instead of peaks
  let s = textureSampleLevel(field, sampRepeat, uv, 3.5);
  let soft = (mix(s.g, s.r, ty) + big - cl.layer.w) * slope;
  let heap = pow(sat(mix(e, soft, smoothstep(0., 400., e)) / 1100.), .62) * (.6 + .8 * w.b);
  let sheet = (1. - exp(-max(e, 0.) / 200.)) *
    max(mix(1., .22 + (.45 + .7 * smoothstep(.3, .68, w.g + big)) *
    (.15 + 1.4 * smoothstep(.15, .95, w.b * .6 + textureSampleLevel(field, sampRepeat, uv.yx * 2. + .3, 1.).a * .55)),
    cl.light.w), .22);
  textureStore(columns, g.xy, vec4f(e, cl.layer.y * mix(sheet, heap, ty), cl.kind.z * w.a, 0.));
}
#else
@group(1) @binding(1) var body: texture_3d<f32>;
@group(1) @binding(2) var detail: texture_3d<f32>;
@group(1) @binding(3) var columns: texture_2d<f32>;
// Points are in field metres with y above the layer base; f = log2 of the detail wanted, in metres.
struct Col { e: f32, top: f32, low: f32 }  // see JOB 2
fn column(xz: vec2f) -> Col {
  let c = textureSampleLevel(columns, sampRepeat, xz / kTile, 0.);
  return Col(c.x, c.y, c.z);
}
fn billow(p: vec3f, f: f32) -> f32 {
  return textureSampleLevel(body, sampRepeat, vec3f(p.x, p.y - cl.kind.w * .7, p.z) / 3400., max(f - 4.7, 0.)).r;
}
// metres inside the smooth body of a cloud: flat underside, domed top, a rounded waist between them
fn hull(p: vec3f, c: Col) -> f32 {
  let y = p.y - c.low;
  let a = (c.top - y) * 1.1;
  let b = y * 2.3;
  let k = max(.8 * c.top, 1.);
  return min(c.e * .8, min(a, b) - sq(max(k - abs(a - b), 0.)) / (4. * k));
}
// x = density 0..1.6, y = metres inside the real surface: the smooth body pushed inward by noise measured in metres,
// first the billows n, then crumbs
fn carve(p: vec3f, c: Col, n: f32, f: f32) -> vec2f {
  let h = sat((p.y - c.low) / max(c.top, 1.));
  let ty = cl.kind.x;
  var d = hull(p, c) - (1.06 - n) * cl.kind.y * mix(.45, 1., smoothstep(0., .3, h));
  if (d <= 0.) { return vec2f(0., d); }
  // small clouds and the rims of large ones are dissolving: thin, soft and torn
  let firm = mix(1., smoothstep(100., 620., c.e), ty);
  // crumbs: billows on top, torn wisps underneath, twice, the finer set only where a texel of the dome can show it
  if (f < 5. && d < 130.) {
    let r = p + vec3f(cl.kind.w * .4, -cl.kind.w * .7, 0.);
    let k = textureSampleLevel(detail, sampRepeat, r / 540., max(f - 3.1, 0.));
    let top = sat(h * 4.) * mix(.3, 1., firm);
    var a = mix(1. - k.g, 1. - k.r, top) * 96.;
    if (f < 4.) {
      let k2 = textureSampleLevel(detail, sampRepeat, r / 173. + .37, max(f - 1.4, 0.));
      a += (mix(1. - k2.g, 1. - k2.r, top) - .5) * 34. * (1. - f * .25);
    }
    d -= a * (1. - d / 130.);
  }
  // uneven inside as well: the undersides are mottled
  let x = sat(d / ((16. + 3. * exp2(f)) * mix(2.6, 1., firm)));
  return vec2f(x * mix(x, 1., .4) * (.6 + .55 * h) * mix(.25, 1., firm) * (.3 + 1.4 * n), d);
}
fn cloudAt(p: vec3f, c: Col, f: f32) -> vec2f {
  let d = hull(p, c);
  if (d <= 0.) { return vec2f(0., d); }
  return carve(p, c, billow(p, f), f);
}

#if JOB == 0
@group(1) @binding(4) var dome: texture_storage_2d_array<rgba16float, write>;
fn domeDir(uv: vec2f) -> vec3f {
  let w = uv * 2. - 1.;
  let q = vec2f(w.x + w.y, w.x - w.y) * .5;
  let m = abs(q.x) + abs(q.y);
  let g = 1. - m;
  let y = g * 1.5 / (2.5 - g);
  let p = q * ((1. - y) / max(m, 1e-6));
  return normalize(vec3f(p.x, y, p.y));
}
// x = optical depth toward the light, y = metres inside the surface 25 m that way. Five stretches, each 2.6 times as
// long as the one before, then the rest of a deep layer, from the height of its column.
// Reads that do not depend on each other stand together: the GPU fetches them at once, and waiting for textures is
// most of what a ray costs.
fn toward(p: vec3f, l: vec3f, f: f32) -> vec2f {
  let p0 = p + l * 7.;
  let p1 = p + l * 25.;
  let p2 = p + l * 65.;
  let p3 = p + l * 170.;
  let p4 = p + l * 443.;
  let p5 = p + l * 640.;
  let c0 = column(p0.xz);
  let c1 = column(p1.xz);
  let c2 = column(p2.xz);
  let c3 = column(p3.xz);
  let c4 = column(p4.xz);
  let c5 = column(p5.xz);
  let f2 = max(f, 5.5);
  let f3 = max(f, 6.6);
  let f4 = max(f, 8.);
  let n0 = billow(p0, f);
  let n1 = billow(p1, f);
  let n2 = billow(p2, f2);
  let n3 = billow(p3, f3);
  let n4 = billow(p4, f4);
  let near = carve(p1, c1, n1, max(f, 4.));
  let tau = carve(p0, c0, n0, max(f, 3.)).x * 14. + near.x * 22. + carve(p2, c2, n2, f2).x * 58. +
    carve(p3, c3, n3, f3).x * 151. + carve(p4, c4, n4, f4).x * 395.;
  return vec2f((tau + select(.55 * max(c5.low + c5.top - p5.y, 0.) / max(l.y, .1), 0., p5.y < 0.)) * cl.layer.z,
    near.y);
}
// Light source inside the cloud per unit of sun illuminance, sky radiance and ground radiance. Diffusion solution of a
// slab plus two forward lobes,
// fitted to a Monte-Carlo slab (g = .85, no absorption) within about 15 % for optical depths of 8 to 50. A sheet is a
// slab facing up, a cumulus one facing the sun.
fn source(p: vec3f, inside: f32, d: vec3f, f: f32, fwd: vec2f) -> vec3f {
  let l = cl.light.xyz;
  let ty = cl.kind.x;
  let c = column(p.xz);
  let u = p + vec3f(0., 30., 0.);
  let nu = billow(u, f);
  let w = toward(p, l, f);
  let ts = w.x;
  let n = normalize(mix(vec3f(0., 1., 0.), l, ty));
  let m = max(dot(n, l), .05);
  let h = sat((p.y - c.low) / max(c.top, 1.));
  let full = .15 * cl.layer.z * .6 * c.top;
  let z = .15 * ts * m;
  let below = full * h;
  let F = m * min(1., (.667 + m) / (1.333 + z + below));
  let J = .2387 * (F * (.667 + below + .67 * dot(d, n)) - .5 * m * m * (exp(-z / m) - exp(-(z + below) / m)));
  // relief: how fast the surface recedes upward, and for a cumulus toward the light, is the cosine of its slope
  let up = clamp((inside - carve(u, c, nu, max(f, 4.)).y) / 30., -1., 1.);
  let s = mix(up, clamp((inside - w.y) / 25., -1., 1.), ty);
  // the side of a cumulus sees the half of the world it faces, whatever is above it
  let T = full * mix(1., .5, ty);
  let tr = 1.333 / (1.333 + T);
  let own = .45 * ty;
  // the base of a storm hangs down in dark bags, with paler folds between them
  let bulge = exp2((.46 - nu) * 3. * sat((cl.light.w - 1.) / .6));
  return vec3f(bulge * max(J, 0.) * (.74 + .4 * s) + fwd.x * exp(-ts) + fwd.y * exp(-.28 * ts),
    bulge * mix(tr * (.5 + .75 * T * h + .4 * d.y) * (.85 + .3 * up), .45 + .45 * up, own),
    mix(tr * (.5 + .75 * T * (1. - h) - .4 * d.y) * (.85 - .3 * up), .5 - .38 * up, own));
}
fn along(d: vec3f, t: f32) -> vec3f {
  return vec3f(cl.cam.x + d.x * t, cl.cam.y + t * d.y + t * t * (1. - d.y * d.y) / (2. * kRg) - cl.layer.x,
    cl.cam.z + d.z * t);
}
fn grain(t: f32) -> f32 { return log2(max(t * .0011, 1.)); }  // detail that a texel of the dome can show at t metres
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) i: vec3u) {
  // a share is one block of the dome; they follow in a shuffled order, so that dear ones near the horizon alternate
  // with cheap ones overhead
  let size = textureDimensions(dome).x;
  let b = (cl.job.x + w.z) * 149u % (cl.job.y * cl.job.y);
  let px = vec2u(b % cl.job.y, b / cl.job.y) * (size / cl.job.y) + w.xy * 8u + i.xy;
  let d = domeDir((vec2f(px) + .5) / f32(size));
  let t0 = shellDist(cl.cam.y, d.y, cl.layer.x);
  let t1 = min(shellDist(cl.cam.y, d.y, cl.layer.x + cl.layer.y * 1.35), 60000.);
  // First the way through the clouds, in up to four stretches: a new one begins when more than half of what was left
  // has been used up, or after a longer way. Each knows its share of the picture.
  var T = 1.;
  var Tl = 9.;
  var tl = 0.;
  var deep = 0.;
  var n = 0;
  var at = vec4f(0.);
  var inside = vec4f(0.);
  var part = vec4f(0.);
  if (t1 > t0) {
    let small = 7. + t0 * .0014;
    let big = max((t1 - t0) / 30., 100.);
    var t = t0 + small * hash1b(px.x + px.y * size, 0u);
    for (var k = 0; k < 140 && t < t1 && T > .02; k++) {
      // outside, -v.y is about the distance to the nearest cloud
      let p = along(d, t);
      let v = cloudAt(p, column(p.xz), grain(t));
      if (v.y <= 0.) {
        t += clamp(-v.y * mix(.8, 1., smoothstep(8000., 30000., t)), small, big);
        continue;
      }
      if (T < .4 * Tl || t - tl > 160. + 4. * small) {
        if (n == 4) {
          part.z += part.w;
          part.w = 0.;
        } else {
          n++;
        }
        at[n - 1] = t;
        inside[n - 1] = v.y;
        Tl = T;
        tl = t;
      }
      deep = max(deep, v.y / (t * .0022));
      let ds = small * (1. + 2. * (1. - T));
      let a = 1. - exp(-v.x * (1. - smoothstep(40000., 58000., t)) * cl.layer.z * ds);
      part[n - 1] += T * a;
      T *= 1. - a;
      t += ds;
    }
  }
  // Then the light of each stretch, taken where it begins. Neighbouring rays do this in step, which is much faster
  // than lighting them on the way.
  var S = vec3f(0.);
  let c = dot(d, cl.light.xyz);
  let fwd = vec2f(1.06 * lobeHG(c, .85), .95 * lobeHG(c, .7));
  for (var k = 0; k < n; k++) {
    S += part[k] * source(along(d, at[k]), inside[k], d, grain(at[k]), fwd);
  }
  let edge = sat(deep);  // a ray that only grazed the cloud counts by how many texels deep it went: smooth outlines
  textureStore(dome, px, i32(cl.cam.w), vec4f(S * edge, 1. - edge * min((1. - T) / .98, 1.)));
}
#else
@group(1) @binding(4) var shade: texture_storage_2d<r8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy + vec2u(0u, cl.job.x);
  let l = cl.light.xyz;
  let q = cl.map.xy + (vec2f(px) + .5) * cl.map.z;
  let sl = 1. / max(l.y, .05);
  var tau = 0.;
  let n = 10.;
  let H = cl.layer.y * 1.2;
  for (var k = 0.; k < n; k += 1.) {
    let y = H * (k + .5) / n;
    let p = vec3f(q.x + l.x * sl * (y + cl.layer.x - kSea), y, q.y + l.z * sl * (y + cl.layer.x - kSea));
    tau += cloudAt(p, column(p.xz), 4.5).x * H / n;
  }
  // beyond its border the map reads as the mean of the sky
  let e = abs((vec2f(px) + .5) / f32(textureDimensions(shade).x) - .5);
  let rim = smoothstep(.44, .49, max(e.x, e.y));
  textureStore(shade, px, vec4f(mix(exp(-.55 * tau * cl.layer.z * min(sl, 4.)), cl.map.w, rim)));
}
#endif
#endif
