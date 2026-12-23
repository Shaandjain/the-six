#use envCube, envFaces, sampClamp
// Reading the environment cube (cube.ts) from places other than its centre. envFaces[i]: where face i was drawn from,
// w = 0 while it is still empty.
fn envFace(d: vec3f) -> i32 {
  let a = abs(d);
  if (a.x >= a.y && a.x >= a.z) { return select(1, 0, d.x > 0.); }
  if (a.y >= a.z) { return select(3, 2, d.y > 0.); }
  return select(5, 4, d.z > 0.);
}
// Follow a ray from p toward R (unit). The cube knows how far away everything in it is: look, go there, look again
// from the centre. This finds the ground, walls and cars where they really are.
// xyz direction to look up, w distance along the ray
fn envTrace(p: vec3f, R: vec3f) -> vec4f {
  var v = R;
  var t = 1e4;
  for (var i = 0; i < 4; i++) {
    let f = envFaces[envFace(v)];
    if (f.w == 0.) { break; }
    let o = p - f.xyz;
    let D = 1. / max(textureSampleLevel(envCube, sampClamp, v, 0.).a, 1e-4);
    let b = dot(o, R);
    let q = b * b - dot(o, o) + D * D;
    if (q <= 0.) { return vec4f(R, D); }
    t = max(sqrt(q) - b, .05);
    v = o + R * t;
  }
  return vec4f(v, t);
}
// on the car that the cube is centred on
fn onCubeCar(p: vec3f) -> bool {
  let f = envFaces[0];
  return f.w > 0. && distance(p, f.xyz) < 7.;
}
fn envReflect(p: vec3f, R: vec3f, rough: f32) -> vec3f {
  return textureSampleLevel(envCube, sampClamp, envTrace(p, R).xyz, rough * 5.).rgb;
}
// What the cube knows about a point in the world: rgb, a = how sure it is that it sees that very point and not
// something in front of it.
fn envAt(X: vec3f, lod: f32) -> vec4f {
  let f0 = envFaces[0];
  if (f0.w == 0.) { return vec4f(0.); }
  let f = envFaces[envFace(X - f0.xyz)];
  if (f.w == 0.) { return vec4f(0.); }
  let v = X - f.xyz;
  let D = length(v);
  let c = textureSampleLevel(envCube, sampClamp, v, lod);
  return vec4f(c.rgb, smoothstep(.25 + 1. / D, .1 + .3 / D, abs(c.a * D - 1.)));
}
