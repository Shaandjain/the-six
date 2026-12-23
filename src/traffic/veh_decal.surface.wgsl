// Fleet lettering and stripes under the clear coat: blended into the G-buffer, so gloss and reflections of the paint
// stay.
#include </src/traffic/veh_common.wgsl>
// the simpler body of the next level lies up to 9 mm off the detailed one
fn surfaceVertex(v: VIn) -> VS {
  let I = getInstance(v.ii);
  return vehVertex(v, -.012 * smoothstep(18., 34., distance(instPoint(I, v.pos), frame.camPos.xyz)));
}
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let v = vehOf(i.ids.y, i.ids.z);
  let kind = (i.ids.x >> 18u) & 15u;
  s.albedo = srgbToLinear(unpack4x8unorm(i.ids.w).rgb);
  s.normal = normalize(i.nrm);
  s.rough = .4;
  s.aux = .85;
  let n = f32((i.ids.x >> 10u) & 15u);
  let fa = length(fwidth(i.uv)) * ATLAS * .75;
  let fd = length(fwidth(i.uv * vec2f(n * 52., 84.))) * .75;
  // a word, uv = place in the atlas
  if (kind == 0u) {
    let t = i.uv * ATLAS;
    s.alpha = sdfInk(t, fa);
  }
  else if (kind == 1u) {  // fleet number, uv.x runs over the digits; streetcars are 4400 to 4699
    let x = i.uv.x * n;
    let d = u32(floor(x));
    let r = hash2U(v.hash, 60u + d);
    let rail = vehTypes[v.ty].misc.w == 2.;
    var g = r % 10u;
    if (d == 0u) {
      g = select(1u + r % 8u, 4u, rail);
    } else if (d == 1u && rail) {
      g = 4u + r % 3u;
    }
    s.alpha = glyphInk(26u + g, vec2f(fract(x), i.uv.y), fd);
  }
  else {
    s.alpha = 1.;
  }
  return s;
}
