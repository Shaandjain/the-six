// Low beam for common/lights.wgsl, which has to include this file after its Light struct (docs/modules/car.md).
// lamps.ts asks for it by a negative l.cone.w.
/** Intensity in direction d (away from the lamp) relative to the light's own; l.dirType.xyz = straight ahead. Ends in
 *  an edge just below the horizon that steps up on the kerb side. */
fn headlamp(l: Light, d: vec3f) -> f32 {
  let f = l.dirType.xyz;
  let z = dot(d, f);
  if (z < .15) { return 0.; }
  // slopes to the right and up
  let r = normalize(vec3f(-f.z, 0., f.x));
  let x = dot(d, r) / z;
  let y = dot(d, cross(r, f)) / z;
  let below = mix(-.0115, -.0015, smoothstep(-.005, .022, x)) - y;
  let cut = smoothstep(-.002, .005, below);
  let b = max(below, 0.);
  // hot spot, spread, foreground
  let lit = 6.5 * exp(-sq((x - .015) / .158) - b / .033) + 1.125 * exp(-sq(x / .445) - b / .122) + .225 *
    exp(-sq(x) - b / .28);
  // the last term is the glow above the edge that lights signs
  return (lit * cut + .03 * exp(-sq(x / .6) - abs(y) / .2)) * smoothstep(l.cone.y, l.cone.y + .08, z);
}
