// Shared by the pose pass and the surfaces. JOINTS, STRIDE and MAXP are defines set in gpu.ts.
struct Person {
  root: vec4f,  // position on the ground, yaw (> 1e6 = empty slot)
  size: vec4f,  // height factor, girth, head size, hem swing phase
  // clip rows to blend: first, second, fraction; a.w = 1: a is mirrored; b.w = weight of b over a
  a: vec4f,
  b: vec4f,
  c: vec4f,  // arm overlay: row, weight, arms (1 right, 2 left, 3 both), strength of the contact shadow
  // head yaw, pitch, body, flags (1 = just appeared, 2 = b is mirrored, 4 = right, 8 = left hand in a pocket)
  look: vec4f,
  tilt: vec4f,  // roll and pitch of the whole body, ground normal x and z
}
// rest pose of man, woman, dog; w = parent joint
struct Rig { count: u32, cur: u32, time: f32, wind: f32, rest: array<vec4f, 84> }
fn qmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
fn rotq(q: vec4f, v: vec3f) -> vec3f {
  let t = 2. * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn rotYaw(v: vec3f, a: f32) -> vec3f {
  let s = sin(a);
  let c = cos(a);
  return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}
