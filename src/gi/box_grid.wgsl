#include </src/gi/sp.wgsl>
#include </src/gi/boxes.wgsl>
// Which boxes matter where: a map of 64 x 64 cells around the camera, one bit per box, so that pixels look at two or
// three boxes instead of 128.
@group(1) @binding(1) var<storage, read_write> cells: array<vec4u>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = U.box.xy + (vec2f(g.xy) + .5) * U.box.z;
  var m = vec4u(0u);
  for (var i = 0u; i < frame.counts.x; i++) {
    let b = boxes[i];
    if (boxGap(b, vec3f(c.x, b.pos.y, c.y)) < boxReach(b) + .75 * U.box.z) {
      m[i >> 5u] |= 1u << (i & 31u);
    }
  }
  cells[g.y * 64u + g.x] = m;
}
