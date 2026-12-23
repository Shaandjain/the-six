// Spray paint on shutters, side walls and garage doors: fat outlined letters and quick signatures. Every shape comes
// from a few random numbers, nobody's work is copied.
fn letter(p: vec2f, id: u32) -> vec2f {  // x = metres inside the body, y = inside the hole
  let h = hash2f(id, 65u);
  let g = hash2f(id, 66u);
  let q = abs(p) - vec2f(.12 + .06 * h.x, .24 + .08 * h.y);
  let body = .13 - length(max(q, vec2f(0.))) - min(max(q.x, q.y), 0.);
  let side = select(-1., 1., g.x > .5);
  let bite = .045 - length(vec2f(max(.2 - p.x * side, 0.) * .4, p.y - .34 * (g.y - .5)));
  let hole = .045 - length(vec2f(p.x + .03 * side, (p.y - .17 * sign(h.y - .5)) * .55));
  return vec2f(min(body, -bite), hole);
}
fn pen(t: f32, h: vec4f) -> vec2f {
  return vec2f((t - .5) * (2.4 + 1.8 * h.x) + .34 * sin(t * (27. + 15. * h.y) + h.z * TAU),
    .5 * sin(t * (25. + 16. * h.z) + h.w * TAU) * (.7 + .5 * sin(t * 7. + h.y * TAU)) + .18 * (t - .5));
}
fn graffiti(q: vec2f, id: u32, share: f32) -> vec4f {  // rgb, a = coverage
  let f = W.fp;
  if (f > .12 || q.y < .1 || q.y > 2.5) { return vec4f(0.); }
  let i = floor(q.x / 4.4);
  let k = id ^ (u32(i32(i)) * 37u + 11u);
  let h = hash2f(k, 61u);
  let g = hash2f(k, 62u);
  if (h.x < share * .6) {
    let z = .8 + .4 * h.y;
    let n = 3. + floor(g.y * 3.);
    let p = vec2f(q.x - (i + .5) * 4.4 - (g.x - .5) * .7, q.y - .9 - .4 * g.y) / z;
    let x = p.x / .44 + .5 * n;
    let j = clamp(floor(x), 0., n - 1.);
    if (abs(p.y) < .6 && x > -.5 && x < n + .5) {
      let j2 = clamp(j + select(-1., 1., fract(x) > .5), 0., n - 1.);
      let a = letter(vec2f((x - j - .5) * .44, p.y - .1 * (rnd(k, u32(j) + 70u) - .5)), k + u32(j));
      let b = letter(vec2f((x - j2 - .5) * .44, p.y - .1 * (rnd(k, u32(j2) + 70u) - .5)), k + u32(j2));
      let d = select(b, a, b.x < -.03 || (a.x > -.03 && j <= j2)) * z;
      let edge = sat((d.x + .03) / f + .5);
      if (edge > 0.) {
        let fill = select(vec3f(.6, .6, .58), mix(dye(g.x), vec3f(.5), .25), h.y > .5);
        return vec4f(mix(vec3f(.02), fill, sat(d.x / f + .5) * (1. - sat((d.y + .012) / f + .5))), edge * .92);
      }
    }
  }
  // signatures: one per patch of wall, every row of patches starts somewhere else, small ones among big ones, never
  // cut off by the edge of their patch
  let row = floor(q.y / 1.15);
  let cell = vec2f(2.7, 1.15);
  let c = vec2f(floor(q.x / cell.x + rnd(id ^ u32(i32(row)), 67u)), row);
  let m = id ^ (u32(i32(c.x)) * 53u + u32(i32(c.y)) * 911u + 7u);
  let r = vec4f(hash2f(m, 63u), hash2f(m, 64u));
  if (r.x * 1.3 > share || f > .04) { return vec4f(0.); }
  let z = .11 + .19 * sq(r.y);
  let room = .5 * cell - z * vec2f(2.5, .85);
  let p = (q - (c + .5 - vec2f(rnd(id ^ u32(i32(row)), 67u), 0.)) * cell - (r.zw * 2. - 1.) * max(room, vec2f(0.))) / z;
  if (abs(p.x) > 2.6 || abs(p.y) > .9) { return vec4f(0.); }
  var d = 9.;
  var a = pen(0., r);
  for (var s = 1; s <= 40; s++) {
    let b = pen(f32(s) / 40., r);
    let e = b - a;
    d = min(d, length(p - a - e * sat(dot(p - a, e) / dot(e, e))));
    a = b;
  }
  return vec4f(select(vec3f(.02), select(vec3f(.02, .03, .2), vec3f(.55), r.w > .8), r.w > .6),
    sat((.008 + .009 * r.z - d * z) / f + .5) * .9);
}
