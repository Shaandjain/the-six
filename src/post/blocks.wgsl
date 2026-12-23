#include <common/math>
#include <gen/post>
#use frame
// Motion blur, for every 8x8 block of render pixels: the longest streak that can reach this block (xy), and whether
// everything around moves alike (z = 1),
// so that the final pass may smear without looking at depth.
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var<uniform> P: Post;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2i(textureDimensions(src));
  let p = vec2i(g.xy);
  if (any(p >= n)) { return; }
  // k: blocks per output pixel
  let own = textureLoad(src, p, 0);
  let lo = length(own.xy);
  var alike = own.z > .5 * lo - 1.;
  var best = own.xy;
  var bl = lo;
  let k = frame.renderSize.x * frame.outputSize.z / 8.;
  let R = i32(P.blur.w);
  for (var y = -R; y <= R; y++) {
    for (var x = -R; x <= R; x++) {
      let o = vec2i(x, y);
      let q = p + o;
      if (any(q < vec2i(0)) || any(q >= n)) { continue; }
      let t = textureLoad(src, q, 0);
      let s = t.xy;
      let l = length(s);
      alike = alike && length(s - own.xy) < .45 * lo + 1. && t.z > .5 * lo - 1.;
      if (l <= bl) { continue; }
      let f = vec2f(o);
      let along = abs(dot(f, s)) / l;
      let across = abs(f.x * s.y - f.y * s.x) / l;
      if (along <= l * k + 1. && across <= 1.) {
        best = s;
        bl = l;
      }
    }
  }
  textureStore(dst, g.xy, vec4f(best, select(0., 1., alike), 0.));
}
