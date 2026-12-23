// One invocation per person: blends the clips, walks down the skeleton and leaves for every joint a rotation and a
// position in the person's own frame.
// pose = two halves (this frame, last frame) of people * STRIDE vec4f: 28 x (quaternion, position + scale), then root
// position + yaw.
#include </src/people/rig.wgsl>
@group(1) @binding(0) var<storage, read> people: array<Person>;
@group(1) @binding(1) var<storage, read> quats: array<vec2u>;
@group(1) @binding(2) var<storage, read> hips: array<vec4f>;
@group(1) @binding(3) var<uniform> rig: Rig;
@group(1) @binding(4) var<storage, read_write> pose: array<vec4f>;

// a mirrored clip reads the joint of the other side and reflects its rotation in the plane x = 0
fn other(j: u32) -> u32 {
  if (j < 6u) { return j; }
  if (j < 16u) { return select(j - 5u, j + 5u, j < 11u); }
  if (j < 24u) { return select(j - 4u, j + 4u, j < 20u); }
  return j ^ 1u;
}
fn key(row: f32, j: u32, flip: bool) -> vec4f {
  let q = quats[u32(row) * JOINTS + select(j, other(j), flip)];
  let r = vec4f(unpack2x16snorm(q.x), unpack2x16snorm(q.y));
  return select(r, vec4f(r.x, -r.y, -r.z, r.w), flip);
}
fn near4(a: vec4f, b: vec4f) -> vec4f { return select(b, -b, dot(a, b) < 0.); }
fn axis(x: f32, y: f32, z: f32, a: f32) -> vec4f {
  return vec4f(vec3f(x, y, z) * sin(a * .5), cos(a * .5));
}

@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) id: vec3u) {
  // empty slot
  if (id.x >= rig.count) { return; }
  let p = people[id.x];
  if (p.root.w > 1e6) { return; }
  let body = u32(p.look.z);
  let S = vec3f(p.size.y, 1., p.size.y) * p.size.x;
  var G: array<vec4f, 28>;
  var T: array<vec3f, 28>;
  let wb = p.b.w;
  let fa = p.a.w > .5;
  let fb = (u32(p.look.w) & 2u) != 0u;
  let m = vec3f(-1., 1., 1.);
  let hip = mix(mix(hips[u32(p.a.x)].xyz, hips[u32(p.a.y)].xyz, p.a.z) * select(vec3f(1.), m, fa),
    mix(hips[u32(p.b.x)].xyz, hips[u32(p.b.y)].xyz, p.b.z) * select(vec3f(1.), m, fb), wb);
  let arms = u32(p.c.z);
  let out = (rig.cur * MAXP + id.x) * STRIDE;
  let old = ((1u - rig.cur) * MAXP + id.x) * STRIDE;
  let fresh = (u32(p.look.w) & 1u) != 0u;
  for (var j = 0u; j < JOINTS; j++) {
    let a = key(p.a.x, j, fa);
    var q = mix(a, near4(a, key(p.a.y, j, fa)), p.a.z);
    if (wb > 0.) {
      let b = key(p.b.x, j, fb);
      q = mix(q, near4(q, mix(b, near4(b, key(p.b.y, j, fb)), p.b.z)), wb);
    }
    // overlay on the arms: 1 right, 2 left
    let side = select(select(0u, 2u, j >= 6u && j < 11u), 1u, j >= 11u && j < 16u);
    if (p.c.y > 0. && (arms & side) != 0u) { q = mix(q, near4(q, key(p.c.x, j, false)), p.c.y); }
    q = normalize(q);
    let r = rig.rest[body * JOINTS + j];
    let up = i32(r.w);
    var g = q;
    var t = r.xyz * S;
    if (up < 0) {
      t += hip * p.size.x;
      g = qmul(axis(0., 0., 1., p.tilt.x), qmul(axis(1., 0., 0., p.tilt.y), g));
    }
    else {
      g = qmul(G[up], q);
      t = T[up] + rotq(G[up], (r.xyz - rig.rest[body * JOINTS + u32(up)].xyz) * S);
      // eyes on something
      if (j == 4u || j == 5u) {
        let f = select(.45, .75, j == 5u);
        g = qmul(axis(0., 1., 0., p.look.x * f), qmul(axis(1., 0., 0., p.look.y * f), g));
      }
    }
    g = normalize(g);
    g = select(g, -g, g.w < 0.);
    G[j] = g;
    T[j] = t;
    let k = vec4f(t, select(1., p.size.z, j == 5u));
    pose[out + j * 2u] = g;
    pose[out + j * 2u + 1u] = k;
    if (fresh) {
      pose[old + j * 2u] = g;
      pose[old + j * 2u + 1u] = k;
    }
  }
  pose[out + 56u] = p.root;
  if (fresh) { pose[old + 56u] = p.root; }
}
