#include <common/view>
struct LightC { posR: vec4f, dirType: vec4f, color: vec4f, cone: vec4f }
@group(1) @binding(0) var<storage, read> L: array<LightC>;
@group(1) @binding(1) var<storage, read_write> out: array<u32>;
@group(1) @binding(2) var<uniform> info: vec4u;
fn zAt(i: f32) -> f32 { return .5 * exp2(i * log2(800.) / 24.); }
@compute @workgroup_size(4, 3, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let base = (g.x + g.y * 16u + g.z * 144u) * 33u;
  var n = 0u;
  let z0 = select(zAt(f32(g.z)), 0., g.z == 0u);
  let z1 = zAt(f32(g.z) + 1.);
  let t = frame.camFwd.w;
  let asp = frame.renderSize.x * frame.renderSize.w;
  let a = vec2f(f32(g.x) / 8. - 1., 1. - f32(g.y + 1u) / 4.5) * vec2f(t * asp, t);
  let b = vec2f(f32(g.x + 1u) / 8. - 1., 1. - f32(g.y) / 4.5) * vec2f(t * asp, t);
  let mn = vec3f(min(a * z0, a * z1), z0);
  let mx = vec3f(max(b * z0, b * z1), z1);
  for (var i = 0u; i < info.x && n < 32u; i++) {
    var c = (frame.view * vec4f(L[i].posR.xyz, 1.)).xyz;
    c.z = -c.z;
    let R = L[i].posR.w;
    let q = clamp(c, mn, mx) - c;
    if (dot(q, q) > R * R) { continue; }
    if (L[i].dirType.w == 1.) {  // cone vs bounding sphere of the cluster
      let cc = (mn + mx) * .5;
      let cr = length(mx - cc);
      var dv = (frame.view * vec4f(L[i].dirType.xyz, 0.)).xyz;
      dv.z = -dv.z;
      let v = cc - c;
      let vl = dot(v, v);
      let v1 = dot(v, dv);
      let co = L[i].cone.y;
      let si = sqrt(max(0., 1. - co * co));
      let dc = co * sqrt(max(0., vl - v1 * v1)) - v1 * si;
      if (dc > cr || v1 > cr + R || v1 < -cr) { continue; }
    }
    out[base + 1u + n] = i;
    n++;
  }
  out[base] = n;
}
