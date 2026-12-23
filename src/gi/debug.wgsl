#include <common/view>
#include </src/gi/trace.wgsl>
#use hfAlbedo, hfId
// dbg=heightfield: the height clipmap as the rays see it, traced from the camera.  MODE 0 lit albedo, 1 step count is
// not available, 2 level colours
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + .5) * frame.renderSize.zw;
  if (any(uv >= vec2f(1.))) { return; }
  let d = viewRay(uv);
  let o = frame.camPos.xyz;
  let h = hfTrace(o, d, 4000., 1e6, 0);
  var c = vec3f(.25, .4, .7);
  if (h.kind != HF_MISS) {
    let p = o + d * h.t;
    let vis = hfSunLevel(p + h.n * vec3f(.7 * frame.hfLevel[h.lvl].z, .1, .7 * frame.hfLevel[h.lvl].z), h.lvl).x;
    c = textureLoad(hfAlbedo, h.cell, h.lvl, 0).rgb *
      (.25 + .15 * h.n.y + .1 * h.n.x + vis * sat(dot(h.n, frame.sunDir.xyz)));
    c *= mix(vec3f(1.), array<vec3f,
      4>(vec3f(1., .8, .8), vec3f(.8, 1., .8), vec3f(.8, .8, 1.), vec3f(1., 1., .6))[h.lvl], .7);
  }
  textureStore(dst, g.xy, vec4f(c * frame.exposure.y, 1.));
}
