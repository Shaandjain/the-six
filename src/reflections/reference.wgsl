#include </src/reflections/rays.wgsl>
@group(1) @binding(10) var tSum: texture_2d<f32>;
@group(1) @binding(11) var oSum: texture_storage_2d<rgba32float, write>;
@group(1) @binding(12) var oOut: texture_storage_2d<rgba16float, write>;
// Ground truth for the filters: every pixel of every roughness averages its own rays, nothing is shared or reused. The
// weight is what is left of BRDF * cosine / density.
var<private> rs: u32;
fn rnd() -> f32 {
  rs = rs * 747796405u + 2891336453u;
  let w = ((rs >> ((rs >> 28u) + 4u)) ^ rs) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy;
  if (any(px >= vec2u(frame.renderSize.xy))) { return; }
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) { return; }
  let s = pixel(px, z);
  var a = vec4f(0.);
  if (U.cam0.w > 0.) { a = textureLoad(tSum, px, 0); }
  rs = (px.x * 1973u + px.y * 9277u + U.size.z * 26699u) | 1u;
  rs = rs * 747796405u + 2891336453u;
  for (var i = 0; i < 2; i++) {
    let u = vec2f(rnd(), rnd());
    let d = sampleLobe(s, u);
    if (d.pdf <= 0.) { continue; }
    let al = s.r * s.r;
    let w = select(1., lobe(s.N, s.V, d.d, max(dot(s.N, s.V), 1e-3), al) / d.pdf, al > .0008);
    a += vec4f(shoot(s, d).rgb * w, w);
  }
  textureStore(oSum, px, a);
  textureStore(oOut, px, vec4f(a.rgb / max(a.a, 1e-6), f32(s.model == M_CARPAINT && onCubeCar(s.p))));
}
