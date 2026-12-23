// Hemi-octahedral impostors: a plant seen from IMP_N x IMP_N directions of the upper hemisphere; the border frames
// look exactly horizontally. Shared by the bake and the surface.
const IMP_N = 6.;
const IMP_FILL = .955;  // share of a frame that the bounding sphere fills, the rest keeps mips apart
fn impDir(cell: vec2f) -> vec3f {
  let a = cell / (IMP_N - 1.) * 2. - 1.;
  let x = (a.x + a.y) * .5;
  let z = (a.x - a.y) * .5;
  return normalize(vec3f(x, 1. - abs(x) - abs(z), z));
}
/** direction (upper hemisphere) -> position on the frame grid, 0 .. IMP_N - 1 */
fn impGrid(v: vec3f) -> vec2f {
  let q = v / (abs(v.x) + abs(v.y) + abs(v.z));
  return clamp((vec2f(q.x + q.z, q.x - q.z) * .5 + .5) * (IMP_N - 1.), vec2f(0.), vec2f(IMP_N - 1.));
}
fn impRight(d: vec3f) -> vec3f { return normalize(vec3f(d.z, 0., -d.x)); }
/** point on the plane of a frame, in units of the sphere radius -> atlas uv */
fn impTexel(cell: vec2f, p: vec2f) -> vec2f {
  return (cell + .5 + clamp(p * IMP_FILL, vec2f(-.985), vec2f(.985)) * vec2f(.5, -.5)) / IMP_N;
}
