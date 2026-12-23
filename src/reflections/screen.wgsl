// Hierarchical trace against the depth pyramid (hzb: closest surface per texel, mip 0 at half resolution), decided at
// full resolution.
// Needs tHzb (texture_2d) and tDepth (texture_depth_2d) from the including file.
struct SHit { hit: bool, uv: vec2f, t: f32 }  // t: distance to the hit, or how far along the ray nothing was in the way
fn screenTrace(p: vec3f, d: vec3f, tmax: f32, steps: i32) -> SHit {
  let near = frame.camPos.w;
  let c0 = frame.viewProj * vec4f(p, 1.);
  let cd = frame.viewProj * vec4f(d, 0.);
  let L1 = select(tmax, min(tmax, (c0.w - 1.05 * near) / -cd.w), cd.w < 0.);
  let c1 = c0 + cd * L1;
  if (L1 <= 0. || c0.w <= near) { return SHit(false, vec2f(0.), 0.); }
  let s0 = vec3f(ndcToUv(c0.xy / c0.w), c0.z / c0.w);
  let s1 = vec3f(ndcToUv(c1.xy / c1.w), c1.z / c1.w);
  var ds = s1 - s0;
  ds = vec3f(select(ds.xy, vec2f(1e-7), abs(ds.xy) < vec2f(1e-7)), ds.z);
  let size0 = vec2f(textureDimensions(tHzb));
  let ids = 1. / ds.xy;
  let fw = step(vec2f(0.), ds.xy);
  let e = (fw - s0.xy) * ids;
  let tEnd = min(1., min(e.x, e.y));
  let px = 1. / max(abs(ds.x) * size0.x, abs(ds.y) * size0.y);  // ray parameter per half-res pixel
  var t = 1.1 * px;
  var free = 0.;
  var wf = c0.w;
  var front = true;
  var mip = 0;
  var behind = 0;
  var res = SHit(false, vec2f(0.), 0.);
  for (var i = 0; i < steps && t < tEnd; i++) {
    let dim = vec2f(vec2i(size0) >> vec2u(u32(mip)));
    let q = (s0.xy + ds.xy * t) * dim;
    let cell = floor(q);
    let te = ((cell + fw) / dim - s0.xy) * ids;
    let t1 = min(max(min(te.x, te.y), t) + .02 * px * f32(1 << u32(mip)), tEnd);
    let zs = textureLoad(tHzb, vec2i(cell), mip).r;
    let z0 = s0.z + ds.z * t;
    let z1 = s0.z + ds.z * t1;
    // in front of everything in this cell
    if (min(z0, z1) > zs) {
      t = t1;
      free = t1;
      wf = near / z1;
      front = true;
      behind = 0;
      mip = min(mip + 1, 6);
      continue;
    }
    if (mip > 0) {
      if (z0 > zs && ds.z < 0.) { t = max(t, min(t1, (zs - s0.z) / ds.z)); }
      mip--;
      continue;
    }
    // finest cell: two looks at the real depth buffer. A hit is a change from in front to behind that is no deeper
    // than the thing can be thick.
    for (var j = 1; j <= 2; j++) {
      let tj = mix(t, t1, f32(j) * .5);
      let zr = s0.z + ds.z * tj;
      let zd = textureLoad(tDepth, vec2i((s0.xy + ds.xy * tj) * frame.renderSize.xy), 0);
      if (zr >= zd) {
        front = true;
        free = tj;
        wf = near / max(zr, 1e-7);
        continue;
      }
      let wr = near / max(zr, 1e-7);
      let wd = near / zd;
      if (front && wr - wd < .12 + .02 * wd + abs(wr - wf)) {
        res.hit = true;
        free = tj;
        res.uv = s0.xy + ds.xy * tj;
        break;
      }
      front = false;
    }
    if (res.hit) { break; }
    if (!front) {
      behind++;
      if (behind > 6) { break; }
    }
    t = t1;
  }
  res.t = L1 * free * c0.w / max((1. - free) * c1.w + free * c0.w, 1e-6);
  return res;
}
