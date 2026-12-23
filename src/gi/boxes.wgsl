#include <common/math>
#use frame, boxes
// Dynamic oriented boxes (cars, streetcars, people): ray test and exact occlusion.
// world -> box axes, yaw turns left from -Z
fn boxLocal(b: OBox, v: vec3f) -> vec3f {
  let c = cos(b.pos.w);
  let s = sin(b.pos.w);
  return vec3f(c * v.x - s * v.z, v.y, s * v.x + c * v.z);
}
fn boxWorld(b: OBox, v: vec3f) -> vec3f {
  let c = cos(b.pos.w);
  let s = sin(b.pos.w);
  return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}
struct BoxHit { t: f32, i: i32, n: vec3f }
fn boxTrace(o: vec3f, d: vec3f, tmax: f32) -> BoxHit {
  var h = BoxHit(tmax, -1, vec3f(0.));
  for (var i = 0; i < i32(frame.counts.x); i++) {
    let b = boxes[i];
    let lo = boxLocal(b, o - b.pos.xyz);
    let ld = boxLocal(b, d);
    if (all(abs(lo) < b.half.xyz + .02)) { continue; }
    let inv = 1. / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
    let a = (-b.half.xyz - lo) * inv;
    let c = (b.half.xyz - lo) * inv;
    let mn = min(a, c);
    let mx = max(a, c);
    let t0 = max(mn.x, max(mn.y, mn.z));
    let t1 = min(mx.x, min(mx.y, mx.z));
    if (t0 > 0. && t0 < t1 && t0 < h.t) {
      h.t = t0;
      h.i = i;
      h.n = boxWorld(b, -sign(ld) * vec3f(vec3f(t0) == mn));
    }
  }
  return h;
}
// theta / sin(theta) / (2 PI) for two unit vectors with cosine x (rational fit, Hill and Heitz 2016)
fn arcOverSin(x: f32) -> f32 {
  let y = abs(x);
  let v = (.8543985 + (.4965155 + .0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y);
  return select(.5 * inverseSqrt(max(1. - x * x, 1e-7)) - v, v, x > 0.);
}
// Share of the light falling on (p, n) that box b takes away: xyz mean direction toward the box, w form factor 0..1
// (Lambert's formula over the visible faces).
fn boxOcclusion(b: OBox, p: vec3f, n: vec3f) -> vec4f {
  let q = boxLocal(b, p - b.pos.xyz);
  let m = boxLocal(b, n);
  let H = b.half.xyz;
  var F = vec3f(0.);
  for (var a = 0; a < 3; a++) {
    if (abs(q[a]) <= H[a]) { continue; }
    let s = sign(q[a]);
    let u = (a + 1) % 3;
    let v = (a + 2) % 3;
    var c = array<vec3f, 4>();
    // parts below the horizon fold onto it
    for (var i = 0; i < 4; i++) {
      var k = vec3f(0.);
      k[a] = s * H[a];
      k[u] = select(-H[u], H[u], i == 1 || i == 2);
      k[v] = s * select(-H[v], H[v], i > 1);
      k -= q;
      c[i] = normalize(k - m * min(dot(k, m), 0.) + 1e-5 * m);
    }
    for (var i = 0; i < 4; i++) {
      let A = c[i];
      let B = c[(i + 1) & 3];
      F -= cross(A, B) * arcOverSin(dot(A, B));
    }
  }
  return vec4f(boxWorld(b, F / max(length(F), 1e-6)), sat(dot(F, m)));
}
// how far from its surface a box still matters: a car 3.5 m, a streetcar 9 m
fn boxReach(b: OBox) -> f32 { return 5. * b.half.y; }
fn boxGap(b: OBox, p: vec3f) -> f32 {
  return length(max(abs(boxLocal(b, p - b.pos.xyz)) - b.half.xyz, vec3f(0.)));
}
