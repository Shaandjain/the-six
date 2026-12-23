#include <common/math>
#use frame, probeR, probeG, probeB, sampClamp
// World irradiance probes, filled by src/gi/probes.ts. Each holds the irradiance on six imaginary surfaces facing +-x,
// +-y, +-z: exact for the walls and floors of
// an axis-aligned city, and since every reading is an average of true values, light can bounce forever without gaining
// energy.
// Layout per colour channel: texel z in the lower half = (+x, -x, +z, -z), upper half = (+y, -y, mean, 0). Grids are
// stacked along z, probeSlice = first slice.
// All functions return irradiance / PI, i.e. multiply by albedo to get outgoing diffuse radiance. Sun and lamps
// shining directly on p are not included.
fn probeCell(p: vec3f, c: i32) -> vec3f {
  let o = frame.probeOrigin[c];
  let v = frame.probeDim[c].w;
  return (p - o.xyz) / vec3f(o.w, v, o.w);
}
// distance to the border of grid c in cells, negative outside
fn probeInset(p: vec3f, c: i32) -> f32 {
  let q = probeCell(p, c);
  let e = min(q, frame.probeDim[c].xyz - 1. - q);
  return min(e.x, min(e.y, e.z));
}
fn probeCascade(p: vec3f) -> i32 {
  for (var c = 0; c < i32(frame.probeInfo.x); c++) {
    if (probeInset(p, c) > 0.) { return c; }
  }
  return -1;
}
fn probeUVW(p: vec3f, c: i32) -> vec3f {
  let d = frame.probeDim[c].xyz;
  let q = clamp(probeCell(p, c), vec3f(0.), d - 1.) + .5;
  return vec3f(q.xy, q.z + frame.probeSlice[c]) / vec3f(textureDimensions(probeR));
}
fn probePick(uvw: vec3f, w: vec4f) -> vec3f {
  return vec3f(dot(textureSampleLevel(probeR, sampClamp, uvw, 0.), w),
    dot(textureSampleLevel(probeG, sampClamp, uvw, 0.), w), dot(textureSampleLevel(probeB, sampClamp, uvw, 0.), w));
}
fn probeGrid(p0: vec3f, n: vec3f, c: i32) -> vec3f {  // n = 0 asks for the mean radiance
  let uvw = probeUVW(p0 + n * .4, c);
  let up = vec3f(0., 0., .5);
  if (dot(n, n) < 1e-4) { return probePick(uvw + up, vec4f(0., 0., 1., 0.)); }
  let q = n * n;
  let side = vec4f(step(0., n.x), step(n.x, 0.), step(0., n.z), step(n.z, 0.)) * q.xxzz;
  var e = vec3f(0.);
  if (q.y < .9995) { e = probePick(uvw, side); }
  if (q.y > 5e-4) {
    e += probePick(uvw + up, vec4f(step(0., n.y) * q.y, step(n.y, 0.) * q.y, 0., 0.));
  }
  return e;
}
fn probeIrradiance(p: vec3f, n: vec3f) -> vec3f {
#if FURNACE
  if (probeCascade(p) < 0) { return vec3f(1.); }
#endif
  let c = probeCascade(p);
  if (c < 0) { return frame.skyAvg.rgb * (.5 + .5 * n.y); }
  let a = probeGrid(p, n, c);
  let e = probeInset(p, c);
  if (e > 1.5 || c + 1 >= i32(frame.probeInfo.x)) { return a; }
  return mix(probeGrid(p, n, c + 1), a, e / 1.5);
}
