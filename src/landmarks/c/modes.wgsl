// Special finishes of landmark group C (style kind 48 to 63): group_mode(48, wall_finish, ...) in Python, a branch
// here. Free to use everything in /src/landmarks/lib.wgsl.
fn lmModesC(kind: u32, c: LmCtx) -> Surface {
  switch (kind) {
    case 48u: { return stones(c); }
    default: { return lmSolid(c); }
  }
}

// ---- Random coursed stone, rubble() in kit.py: courses of uneven height, stones of uneven length, each with a tone
// of its own; close up a rock face that bulges between the joints.
// grid = mean length and course height, joint = as for blocks, joint_depth = relief. A cell of three by three stones
// is cut at one of four sets of lines, so nothing repeats along a wall
const STONE_CUT = array<vec4f, 4>(vec4f(.31, .68, 1., 1.), vec4f(.2, .5, .77, 1.), vec4f(.43, 1., 1., 1.),
  vec4f(.27, .45, .8, 1.));
// from, to, number
fn stoneCut(f: f32, h: f32) -> vec3f {
  let t = STONE_CUT[u32(h * 3.999)];
  if (f < t.x) { return vec3f(0., t.x, 0.); }
  if (f < t.y) { return vec3f(t.x, t.y, 1.); }
  if (f < t.z) { return vec3f(t.y, t.z, 2.); }
  return vec3f(t.z, 1., 3.);
}
fn stones(c: LmCtx) -> Surface {
  let S = &lmStyles[c.st];
  var s = lmWall(c, c.uv);
  let g = max((*S).grid.xy, vec2f(.05));
  let seed = (*S).ids.w;
  let j = (*S).joint;
  let w = j.z * .5;
  let P = g * 3.;
  let fw = max(c.fw.x, c.fw.y);
  let near = lmFade(g.y * 1.2, max(c.fw.x * g.y / g.x, c.fw.y));
  let mean = 1. - j.w * j.z / g.y * 1.3;
  if (near <= 0.) {
    s.albedo *= mean;
    s.rough = sat(s.rough + .05);
    return s;
  }
  let v = c.uv.y / P.y;
  let vi = floor(v);
  let a = stoneCut(v - vi, hash1b(u32(i32(vi)) ^ seed, 3u));
  let row = (u32(i32(vi)) * 4u + u32(a.z)) ^ seed;
  let u = c.uv.x / P.x + hash1b(row, 11u);
  let ui = floor(u);
  let b = stoneCut(u - ui, hash1b(u32(i32(ui)) + 19u, row));
  let id = u32(i32(ui)) * 4u + u32(b.z);
  // distance to the nearest joint, share of the pixel it covers
  let f = vec2f(u - ui, v - vi);
  let lo = (f - vec2f(b.x, a.x)) * P;
  let hi = (vec2f(b.y, a.y) - f) * P;
  let e = min(lo, hi);
  let line = sat((w - min(e.x, e.y)) / fw + .5) * min(1., j.z / fw);
  let h = hash2f(id, row);
  let k = hash2f(id + 7u, row + 3u);
  let j2 = (*S).joint2;
  let old = step(k.x, .1) * (.25 + .5 * k.y);
  let tone = 1. + ((h.x - .5) * 2. * j2.x - old * j2.x * 1.4) * near;
  s.albedo *= tone * mix(vec3f(1.), vec3f(1. + .16 * (h.y - .5), 1., 1. - .22 * (h.y - .5)), j2.w * near) *
    mix(mean, 1. - j.w * line, near);
  s.rough = sat(s.rough + .08 * line);
  let r = j2.z * lmFade(.14, fw);
  if (r > 0.) {
    let q = c.uv * 5.5 + h * 31.;
    let n0 = vnoise(q, seed);
    let n = vec2f(vnoise(q + vec2f(.35, 0.), seed) - n0, vnoise(q + vec2f(0., .35), seed) - n0) / .35;
    let round = clamp(1. - lo / .07, vec2f(0.), vec2f(1.)) - clamp(1. - hi / .07, vec2f(0.), vec2f(1.));
    s.normal = normalize(s.normal - (c.t * (n.x * 1.1 + round.x * .7) + c.b * (n.y * 1.1 + round.y * .7)) * r);
    s.ao *= 1. - .35 * r * smoothstep(.05, 0., min(e.x, e.y));
  }
  return s;
}
