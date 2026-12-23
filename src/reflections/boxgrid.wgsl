#use frame, boxes
// Rays against moving boxes with the help of a grid, see boxgrid.ts. The including file binds: var<storage, read>
// boxGrid: BoxGrid
// rot: cosine and sine of each yaw; cell: which boxes touch it
struct BoxGrid { origin: vec2f, inv: f32, n: u32, rot: array<vec2f, 128>, cell: array<vec4u, 1024> }
struct BoxHit { t: f32, i: i32, n: vec3f }
// world -> box axes; with -r.y the way back
fn boxTurn(r: vec2f, v: vec3f) -> vec3f {
  return vec3f(r.x * v.x - r.y * v.z, v.y, r.y * v.x + r.x * v.z);
}
fn boxTrace(o: vec3f, d: vec3f, tmax: f32) -> BoxHit {
  var h = BoxHit(tmax, -1, vec3f(0.));
  if (boxGrid.n == 0u) { return h; }
  let a = (o.xz - boxGrid.origin) * boxGrid.inv;
  let b = select(d.xz, vec2f(1e-6), abs(d.xz) < vec2f(1e-6)) * boxGrid.inv;
  let ib = 1. / b;
  let fw = step(vec2f(0.), b);
  var c = floor(a);
  var seen = vec4u(0u);
  for (var k = 0; k < 40; k++) {
    if (any(c < vec2f(0.)) || any(c > vec2f(31.))) { break; }
    var m = boxGrid.cell[u32(c.y) * 32u + u32(c.x)] & ~seen;
    seen |= m;
    for (var w = 0u; w < 4u; w++) {
      while (m[w] != 0u) {
        let i = w * 32u + countTrailingZeros(m[w]);
        m[w] &= m[w] - 1u;
        let B = boxes[i];
        let r = boxGrid.rot[i];
        let lo = boxTurn(r, o - B.pos.xyz);
        if (all(abs(lo) < B.half.xyz + .02)) { continue; }
        let ld = boxTurn(r, d);
        let inv = 1. / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
        let p = (-B.half.xyz - lo) * inv;
        let q = (B.half.xyz - lo) * inv;
        let mn = min(p, q);
        let mx = max(p, q);
        let t0 = max(mn.x, max(mn.y, mn.z));
        if (t0 > 0. && t0 < min(mx.x, min(mx.y, mx.z)) && t0 < h.t) {
          h.t = t0;
          h.i = i32(i);
          h.n = boxTurn(vec2f(r.x, -r.y), -sign(ld) * vec3f(vec3f(t0) == mn));
        }
      }
    }
    let te = (c + fw - a) * ib;
    let t1 = min(te.x, te.y);
    if (t1 > h.t) { break; }
    c += select(vec2f(0., fw.y * 2. - 1.), vec2f(fw.x * 2. - 1., 0.), te.x < te.y);
  }
  return h;
}
