// The ground around the camera seen from above (drawn by src/vegetation/ground.ts): level 0 = 128 m at 12.5 cm, level
// 1 = 512 m at 50 cm. The including shader binds gInfo, gMap and #uses sampClamp.
// corner x, z, 1 / size, height of zero | info: grass density, leaf density
struct VegGround { level: array<vec4f, 2>, info: vec4f }
/** x height, y grass 0..1, z distance to the curb (m, 2.55 and more = 2.55), w 1 roadway, .5 other hard ground, 0
 *  lawn, -1 soil. Height -1e4 where no ground is loaded */
fn groundAt(p: vec2f) -> vec4f {
  for (var l = 0; l < 2; l++) {
    let o = gInfo.level[l];
    let u = (p - o.xy) * o.z;
    if (all(u > vec2f(.002)) && all(u < vec2f(.998))) {
      let g = textureSampleLevel(gMap, sampClamp, u, l, 0.);
      if (g.x > -400.) { return vec4f(g.x + o.w, g.yzw); }
    }
  }
  return vec4f(-1e4, 0., 2.55, .5);
}
