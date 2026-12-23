#include </src/gi/sp.wgsl>
#include <common/view>
#include <common/noise>
// Occlusion by what is on screen, at half resolution: the contact detail that probes a dozen pixels apart cannot hold.
// SEARCH: horizons along two slices per pixel (ground-truth AO, Jimenez et al. 2016). Otherwise: blur, reuse last
// frame.
// Stored: r visibility 0..1, g distance along the view axis, b which pixel of the 2x2 quad it belongs to, a frames of
// history
fn quad(h: vec2u, i: u32) -> vec2u {
  return min(h * 2u + vec2u(i & 1u, i >> 1u), vec2u(frame.renderSize.xy) - 1u);
}
#if SEARCH
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tNrm: texture_2d<f32>;
@group(1) @binding(3) var oAo: texture_storage_2d<rgba16float, write>;
fn viewPos(px: vec2f, d: f32) -> vec3f {
  let z = linearDepth(d);
  let n = uvToNdc(px * frame.renderSize.zw);
  return vec3f(n.x * z / frame.proj[0].x, n.y * z / frame.proj[1].y, -z);
}
fn arc(h: f32, g: f32) -> f32 { return .25 * (cos(g) - cos(2. * h - g) + 2. * h * sin(g)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let h = g.xy;
  if (any(h * 2u >= vec2u(frame.renderSize.xy))) { return; }
  // nearest and farthest pixel of the quad in turns, like a checkerboard: on every edge the upsampling then finds a
  // neighbour from either side
  let near = ((h.x ^ h.y) & 1u) == 0u;
  var d = 0.;
  var i = 0u;
  for (var k = 0u; k < 4u; k++) {
    let v = textureLoad(tDepth, quad(h, k), 0);
    if (v > 0. && (d == 0. || (v > d) == near)) {
      d = v;
      i = k;
    }
  }
  if (d <= 0.) {
    textureStore(oAo, h, vec4f(1., 6e4, 0., 0.));
    return;
  }
  let px = vec2f(quad(h, i)) + .5;
  let P = viewPos(px, d);
  let V = normalize(-P);
  let N = (frame.view * vec4f(octDecode(textureLoad(tNrm, vec2u(px), 0).xy), 0.)).xyz;
  let u = blue4(h, 5u);
  let scale = .5 * frame.renderSize.y * frame.proj[1].y / -P.z;
  let steps = U.k2.y;
  var sum = 0.;
  var all_ = 0.;
  for (var s = 0; s < 2; s++) {
    let a = (f32(s) + u.x) * .5 * PI;
    let dir = vec2f(cos(a), sin(a));
    let ax = normalize(cross(vec3f(dir, 0.), V));
    let T = cross(V, ax);
    let np = N - ax * dot(N, ax);
    let nl = length(np);
    let gam = atan2(dot(np, T), dot(np, V));
    let w = nl * (cos(gam) + gam * sin(gam));
    all_ += w;
    // A random reach gives every occluder at distance t the weight 1 - (t / radius)^2, the same fall-off the probes
    // use for their own near hits.
    let R = U.k2.x * sqrt(fract(u.y + f32(s) * .5));
    let reach = min(R * scale, 220.);
    if (reach < 1.5) {
      sum += w;
      continue;
    }
    let lim = reach / scale;
    var hz = vec2f(cos(max(gam - .5 * PI, -PI)), cos(min(gam + .5 * PI, PI)));
    let jit = fract(u.z + f32(s) * .5);
    for (var k = 0.; k < steps; k += 1.) {
      let t = (k + jit) / steps;
      let r = 1. + t * sqrt(t) * reach;
      for (var side = 0; side < 2; side++) {
        let q = floor(px + vec2f(dir.x, -dir.y) * select(-r, r, side == 1)) + .5;
        if (any(q < vec2f(0.)) || any(q >= frame.renderSize.xy)) { continue; }
        let e = textureLoad(tDepth, vec2u(q), 0);
        if (e <= 0.) { continue; }
        let D = viewPos(q, e) - P;
        let l2 = dot(D, D);
        if (l2 < lim * lim) { hz[side] = max(hz[side], dot(D, V) * inverseSqrt(max(l2, 1e-8))); }
      }
    }
    sum += nl * (arc(max(-acos(clamp(hz.x, -1., 1.)), gam - .5 * PI), gam) +
      arc(min(acos(clamp(hz.y, -1., 1.)), gam + .5 * PI), gam));
  }
  textureStore(oAo, h, vec4f(sat(sum / max(all_, 1e-3)), -P.z, f32(i), 0.));
}
#else
@group(1) @binding(1) var tRaw: texture_2d<f32>;
@group(1) @binding(2) var tHist: texture_2d<f32>;
@group(1) @binding(3) var tVel: texture_2d<f32>;
@group(1) @binding(4) var tNrm: texture_2d<f32>;
@group(1) @binding(5) var oAo: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let h = vec2i(g.xy);
  let size = vec2i(textureDimensions(tRaw));
  if (any(h >= size)) { return; }
  let c = textureLoad(tRaw, h, 0);
  if (c.g > 5e4) {
    textureStore(oAo, h, c);
    return;
  }
  let px = quad(g.xy, u32(c.b));
  let uv = (vec2f(px) + .5) * frame.renderSize.zw;
  let p = worldFromDepth(uv, frame.camPos.w / c.g);
  let n = octDecode(textureLoad(tNrm, px, 0).xy);
  let nv = max(abs(dot(n, normalize(p - frame.camPos.xyz))), .03);
  // how much depth may differ between neighbouring texels of one flat surface seen at this angle
  let slope = c.g * (.01 + 4. * frame.camFwd.w * frame.renderSize.w / nv);
  var m = 0.;
  var m2 = 0.;
  var w = 0.;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = textureLoad(tRaw, clamp(h + vec2i(x, y), vec2i(0), size - 1), 0);
      let k = exp2(-f32(x * x + y * y) * .7) * exp2(-sq((q.g - c.g) / slope) * .5);
      m += k * q.r;
      m2 += k * q.r * q.r;
      w += k;
    }
  }
  m /= w;
  let sd = sqrt(max(m2 / w - m * m, 0.));
  var age = 0.;
  var ao = m;
  let old = uv - textureLoad(tVel, px, 0).xy;
  if (U.k.z == 0. && all(old > vec2f(0.)) && all(old < vec2f(1.))) {
    // something that moves: its old depth is only roughly known
    let was = projectPrev(p);
    let zp = frame.camPos.w / max(was.z, 1e-9);
    let tol = slope * select(1.5, 12., length((was.xy - old) * frame.renderSize.xy) > 1.);
    let f = old * vec2f(size) - .5;
    let i0 = vec2i(floor(f));
    let t = f - floor(f);
    var s = 0.;
    var a = 0.;
    var ws = 0.;
    for (var i = 0; i < 4; i++) {
      let o = vec2i(i & 1, i >> 1u);
      let q = textureLoad(tHist, clamp(i0 + o, vec2i(0), size - 1), 0);
      let b = select(1. - t, t, o == vec2i(1));
      let k = b.x * b.y * f32(abs(q.g - zp) < tol);
      s += k * q.r;
      a += k * q.a;
      ws += k;
    }
    // Clamping to what the neighbourhood sees now makes the shadow under a moving car move with it.
    if (ws > .05) {
      age = min(a / ws, U.k2.z);
      ao = mix(clamp(s / ws, m - 1.2 * sd - .04, m + 1.2 * sd + .04), m, 1. / (age + 1.));
    }
  }
  textureStore(oAo, h, vec4f(ao, c.g, c.b, age + 1.));
}
#endif
