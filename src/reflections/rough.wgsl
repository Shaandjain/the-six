#include </src/reflections/env.wgsl>
// Incoming light averaged over a wide lobe (roughness above about .5), without rays. giDiffuse already is the average
// over the cosine lobe around the normal, seen from this very pixel; a rough lobe
// leans toward the mirror direction and is a little narrower. How much brighter or darker the street is that way is
// read from the environment cube: its last mip is a cosine lobe too.
// The cube only speaks for its own stretch of street, farther away giDiffuse stands alone.
fn roughLobe(X: vec3f, N: vec3f, V: vec3f, r: f32, gd: vec3f) -> vec3f {
  let near = envFaces[0].w * smoothstep(90., 30., distance(X, envFaces[0].xyz));
  if (near <= 0.) { return gd; }
  let NoV = sat(dot(N, V));
  // mean direction and spread of the GGX lobe with F0 = .04, fitted for r .5-1
  let lean = (1.25 - .85 * r) * (1. - 1.6 * max(r - .7, 0.) * NoV);
  let width = min(r * (.84 + .36 * NoV) + .6 * max(r - .7, 0.), 1.);
  let there = textureSampleLevel(envCube, sampClamp, mix(N, reflect(-V, N), lean), 5. * width).rgb;
  let here = textureSampleLevel(envCube, sampClamp, N, 5.).rgb;
  return gd * mix(vec3f(1.), clamp((there + 1e-5) / (here + 1e-5), vec3f(.25), vec3f(4.)), near);
}
