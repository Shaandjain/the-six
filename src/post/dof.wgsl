#include <common/view>
#include <common/fullscreen>
#include <gen/post>
#use sampClamp
// Depth of field for photo mode and cinematic cameras: a thin lens in front of a 24 mm high sensor. Radii of the blur
// discs are signed, negative in front of the focus plane.
//   disc   (output size)  radius per pixel and how much of the pixel is out of focus, anti-aliased over time with the
//   same sample weights as the colour
//   split  (half size)    colour + radius, then three smaller copies so that wide discs need few taps
//   tiles, spread         largest foreground radius that can reach a block of 8x8 half-size pixels
//   gather (half size)    two layers: what is behind (back) and what lies over it (front, with coverage)
//   merge  (output size)  sharp picture, back, front. Both layers arrive range-compressed, or the rim of a lamp's disc
//   would be a staircase of clipped pixels
const TILE = 8u;
fn squeeze(c: vec3f) -> vec3f { return c / (1. + maxc(c)); }
fn stretch(c: vec3f) -> vec3f { return c / max(1. - maxc(c), .001); }
/** aperture as a function of direction: a circle wide open, nine blades when stopped down. 1 = full radius */
fn blade(a: f32) -> f32 {
  let s = .6981317;
  let h = s * .5;
  return mix(1., cos(h) / cos(a - floor(a / s) * s - h), P.dof.w);
}
/** discs near the picture's corners are cut by the lens barrel. o = position inside the disc, 0..1 */
fn barrel(o: vec2f, uv: vec2f) -> f32 {
  let q = (uv - .5) * vec2f(frame.outputSize.x * frame.outputSize.w, 1.);
  return sat((1.12 - length(o + q * .75 * (1. - P.dof.w))) * 7.);
}

#if DISC
@group(1) @binding(0) var tSharp: texture_2d<f32>;
@group(1) @binding(1) var tDepth: texture_depth_2d;
@group(1) @binding(2) var tGeo: texture_2d<f32>;
@group(1) @binding(3) var tOld: texture_2d<f32>;
@group(1) @binding(4) var<uniform> P: Post;
fn radius(d: f32) -> vec2f {
  let r = clamp(P.dof.x * (1. - P.dof.y * d / frame.camPos.w), -P.dof.z, P.dof.z);
  return vec2f(r, smoothstep(.6, 2., abs(r)));
}
@fragment fn disc(i: FS) -> @location(0) vec4f {
  let rs = frame.renderSize;
  let jit = vec2f(frame.jitter.x, -frame.jitter.y) * .5;
  let uj = i.uv + jit;
  let ip = clamp(vec2i(uj * rs.xy), vec2i(0), vec2i(rs.xy) - 1);
  let geo = textureLoad(tGeo, ip, 0);
  let now = radius(textureLoad(tDepth, ip, 0));
  let a = radius(geo.w);
  let b = radius(geo.z);
  let old = clamp(textureSampleLevel(tOld, sampClamp, i.uv - geo.xy, 0.).xy, min(a, b) - vec2f(.3, .05),
    max(a, b) + vec2f(.3, .05));
  let e = ((vec2f(ip) + .5) * rs.zw - uj) * frame.outputSize.xy;
  let w = exp(-P.taa.z * dot(e, e));
  return vec4f(mix(old, now, min(w / max(textureLoad(tSharp, vec2i(i.pos.xy), 0).a, 1e-3), 1.)), 0., 0.);
}
#endif

#if SPLIT
@group(1) @binding(0) var tSharp: texture_2d<f32>;
@group(1) @binding(1) var tDisc: texture_2d<f32>;
@group(1) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var<uniform> P: Post;
/** four pixels into one, without mixing sharp and blurred things: foreground wins, otherwise the most blurred one */
fn four(c: array<vec4f, 4>) -> vec4f {
  let lo = min(min(c[0].a, c[1].a), min(c[2].a, c[3].a));
  let hi = max(max(c[0].a, c[1].a), max(c[2].a, c[3].a));
  let r = select(hi, lo, lo < -.5);
  var o = vec4f(0.);
  var n = 0.;
  for (var i = 0; i < 4; i++) {
    let k = max(1. - abs(c[i].a - r) / (1. + .25 * abs(r)), 0.);
    o += c[i] * k;
    n += k;
  }
  return o / n;
}
@compute @workgroup_size(8, 8) fn split(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2i(textureDimensions(tSharp)) - 1;
  if (any(g.xy >= textureDimensions(dst))) { return; }
  var c: array<vec4f, 4>;
  for (var i = 0; i < 4; i++) {
    let p = min(vec2i(g.xy) * 2 + vec2i(i & 1, i >> 1), n);
    c[i] = vec4f(min(textureLoad(tSharp, p, 0).rgb * frame.exposure.x, vec3f(3e4)), textureLoad(tDisc, p, 0).x * .5);
  }
  textureStore(dst, g.xy, four(c));
}
@compute @workgroup_size(8, 8) fn shrink(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2i(textureDimensions(tSharp)) - 1;
  if (any(g.xy >= textureDimensions(dst))) { return; }
  var c: array<vec4f, 4>;
  for (var i = 0; i < 4; i++) {
    c[i] = textureLoad(tSharp, min(vec2i(g.xy) * 2 + vec2i(i & 1, i >> 1), n), 0);
  }
  textureStore(dst, g.xy, four(c));
}
#endif

#if TILES
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var<uniform> P: Post;
var<workgroup> near: atomic<u32>;
@compute @workgroup_size(8, 8) fn tiles(@builtin(workgroup_id) wg: vec3u, @builtin(global_invocation_id) g: vec3u,
  @builtin(local_invocation_index) ii: u32) {
  if (all(g.xy < textureDimensions(src))) {
    atomicMax(&near, u32(max(-textureLoad(src, g.xy, 0).a, 0.) * 256.));
  }
  workgroupBarrier();
  if (ii == 0u) { textureStore(dst, wg.xy, vec4f(f32(atomicLoad(&near)) / 256.)); }
}
@compute @workgroup_size(8, 8) fn spread(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2i(textureDimensions(src));
  let p = vec2i(g.xy);
  if (any(p >= n)) { return; }
  let R = i32(ceil(P.dof.z * .5 / f32(TILE)));
  var m = 0.;
  for (var y = -R; y <= R; y++) {
    for (var x = -R; x <= R; x++) {
      let q = p + vec2i(x, y);
      if (any(q < vec2i(0)) || any(q >= n)) { continue; }
      let r = textureLoad(src, q, 0).x;
      if (r > m && length(vec2f(max(abs(vec2i(x, y)) - 1, vec2i(0)))) * f32(TILE) < r + 1.) {
        m = r;
      }
    }
  }
  textureStore(dst, g.xy, vec4f(m));
}
#endif

#if GATHER
@group(1) @binding(0) var tHalf: texture_2d<f32>;
@group(1) @binding(1) var tTile: texture_2d<f32>;
@group(1) @binding(2) var oBack: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var oFront: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var<uniform> P: Post;
/** discs smaller than a pixel leave the sharp picture alone */
fn visible(r: f32) -> f32 { return smoothstep(.3, 1., r); }
/** rings of 8, 16, 24.. taps, about 2.5 half-size pixels apart, and the smaller copy that fills the gaps between
 *  them */
struct Kernel { rings: i32, lod: f32 }
fn kernel(R: f32) -> Kernel {
  let n = clamp(i32(ceil(R / 2.5)), 2, 6);
  return Kernel(n, max(log2(R / f32(n) * .8), 0.));
}
@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(tHalf);
  if (any(g.xy >= size)) { return; }
  let px = 1. / vec2f(size);
  let uv = (vec2f(g.xy) + .5) * px;
  let own = textureLoad(tHalf, g.xy, 0);
  let near = textureLoad(tTile, min(g.xy / TILE, textureDimensions(tTile) - 1u), 0).x;
  // Behind: pixels in the background blur over their own disc, taking light only from discs that reach them. A
  // foreground pixel instead asks its surroundings what it hides.
  var back = own.rgb;
  let hides = own.a < -.5;
  let Rb = select(own.a, near, hides);
  if (Rb > .5) {
    let k = kernel(Rb);
    var c = own.rgb;
    var n = 1.;
    if (hides) {
      c = vec3f(0.);
      n = 0.;
    }
    for (var j = 1; j <= k.rings; j++) {
      let t = f32(j) / f32(k.rings);
      let m = j * 8;
      for (var i = 0; i < m; i++) {
        let a = (f32(i) + .5 * f32(j & 1)) * 6.2831853 / f32(m);
        let u = vec2f(cos(a), sin(a)) * t;
        let o = u * blade(a);
        let s = textureSampleLevel(tHalf, sampClamp, uv + o * Rb * px, k.lod);
        let w = select(sat(s.a - t * Rb + 1.) * barrel(-u, uv), sat(s.a + 1.), hides);
        c += s.rgb * w;
        n += w;
      }
    }
    if (n > 0.) { back = c / n; }
  }
  // In front: every tap stands for a patch of the lens disc and spreads its light over its own disc. The sum of the
  // shares is how much of this pixel the foreground covers.
  var front = vec4f(0.);
  if (near > .5) {
    let k = kernel(near);
    let total = f32(4 * k.rings * (k.rings + 1) + 1);
    var f = vec4f(0.);
    if (hides) {
      f = vec4f(own.rgb, 1.) * visible(-own.a) * min(near * near / (own.a * own.a), total);
    }
    for (var j = 1; j <= k.rings; j++) {
      let t = f32(j) / f32(k.rings);
      let m = j * 8;
      for (var i = 0; i < m; i++) {
        let a = (f32(i) + .5 * f32(j & 1)) * 6.2831853 / f32(m);
        let u = vec2f(cos(a), sin(a)) * t;
        let s = textureSampleLevel(tHalf, sampClamp, uv - u * blade(a) * near * px, k.lod);
        let r = -s.a;
        if (r > .3) {
          f += vec4f(s.rgb, 1.) * (visible(r) * sat(r - t * near + 1.) * near * near / (r * r) *
            barrel(-u * min(t * near / r, 1.) / t, uv));
        }
      }
    }
    f /= total;
    front = vec4f(squeeze(f.rgb / max(f.a, 1e-5)), 1.) * min(f.a, 1.);
  }
  textureStore(oBack, g.xy, vec4f(squeeze(back), 1.));
  textureStore(oFront, g.xy, front);
}
#endif

#if MERGE
@group(1) @binding(0) var tSharp: texture_2d<f32>;
@group(1) @binding(1) var tDisc: texture_2d<f32>;
@group(1) @binding(2) var tBack: texture_2d<f32>;
@group(1) @binding(3) var tFront: texture_2d<f32>;
@group(1) @binding(4) var<uniform> P: Post;
fn soft(t: texture_2d<f32>, uv: vec2f) -> vec4f {
  let h = .75 / vec2f(textureDimensions(t));
  return (textureSampleLevel(t, sampClamp, uv + h * vec2f(-1., -1.), 0.) +
    textureSampleLevel(t, sampClamp, uv + h * vec2f(1., -1.), 0.) +
    textureSampleLevel(t, sampClamp, uv + h * vec2f(-1., 1.), 0.) + textureSampleLevel(t, sampClamp, uv + h, 0.)) * .25;
}
@fragment fn merge(i: FS) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let c = textureLoad(tSharp, p, 0);
  let sharp = squeeze(c.rgb * frame.exposure.x);
  let r = textureLoad(tDisc, p, 0).y;
  let front = soft(tFront, i.uv);
  let back = soft(tBack, i.uv).rgb;
  return vec4f(stretch(mix(sharp, back, r) * (1. - front.a) + front.rgb) * frame.exposure.y, c.a);
}
#endif
