#include <common/math>
#include </src/people/rig.wgsl>
#use frame
// Soft contact shadow: one blob under each sole that fades as the foot leaves the ground, one wide faint blob for the
// body.
@group(3) @binding(1) var<storage, read> pose: array<vec4f>;
@group(3) @binding(2) var<storage, read> list: array<u32>;
@group(3) @binding(3) var<uniform> rig: Rig;
@group(3) @binding(4) var<storage, read> people: array<Person>;
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }
fn surfaceVertex(v: VIn) -> VS {
  let id = list[v.ii];
  let who = people[id];
  let at = (rig.cur * MAXP + id) * STRIDE;
  let R = pose[at + 56u];
  let k = v.vi / 6u;
  let c = array<vec2f, 6>(vec2f(-1., -1.), vec2f(1., 1.), vec2f(1., -1.), vec2f(-1., -1.), vec2f(-1., 1.),
    vec2f(1., 1.))[v.vi % 6u];
  let h = who.size.x;
  var mid = vec3f(0.);
  var dir = vec3f(0., 0., -1.);
  var half = vec2f(.34, .30) * h;
  var a = .30 * who.c.w;
  if (k < 2u) {
    let f = select(18u, 22u, k == 1u);
    let p = pose[at + f * 2u + 1u].xyz;
    let t = pose[at + (f + 1u) * 2u + 1u].xyz;
    mid = mix(p, t, .42);
    dir = normalize(vec3f(t.x - p.x, 0., t.z - p.z) + vec3f(0., 0., -1e-4));
    half = vec2f(.085, .185) * h;
    let y = min(p.y - rig.rest[u32(who.look.z) * JOINTS + f].y * h,
      t.y - rig.rest[u32(who.look.z) * JOINTS + f + 1u].y * h);
    a = .62 * who.c.w * exp(-max(y, 0.) * 22.);
    half *= 1. + max(y, 0.) * 3.;
  }
  else {
    let p = pose[at + 1u].xyz;
    mid = vec3f(p.x, 0., p.z);
  }
  if (who.look.z > 1.5) {  // a dog: under the front paws, under the hind paws, along the belly
    let f = array<vec2u, 3>(vec2u(10u, 15u), vec2u(19u, 23u), vec2u(1u, 3u))[k];
    let p = pose[at + f.x * 2u + 1u].xyz;
    let t = pose[at + f.y * 2u + 1u].xyz;
    mid = (p + t) * .5;
    dir = vec3f(0., 0., -1.);
    half = select(vec2f(.13, .11), vec2f(.17, .42), k == 2u) * h;
    a = select(.5, .32, k == 2u) * who.c.w;
  }
  let side = vec3f(-dir.z, 0., dir.x);
  var l = vec3f(mid.x, 0., mid.z) + side * c.x * half.x + dir * c.y * half.y;
  var w = rotYaw(l, R.w);
  let n = vec3f(who.tilt.z, sqrt(max(.2, 1. - dot(who.tilt.zw, who.tilt.zw))), who.tilt.w);
  w.y = -(w.x * n.x + w.z * n.z) / n.y + .006;
  w += R.xyz;
  return VS(w, w, n, vec4f(1., 0., 0., 1.), c, vec4f(a), vec4u(k));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let r = dot(i.uv, i.uv);
  let f = sat(1. - r);
  s.albedo = vec3f(.012);
  s.alpha = i.data.x * f * f * (3. - 2. * f);
  s.aux = 1.;
  s.rough = 1.;
  s.normal = i.nrm;
  return s;
}
