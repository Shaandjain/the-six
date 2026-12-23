// Sky panorama: octahedral map of everything above and below the horizon, without the sun disc. STEP 0 draws mip 0 in
// horizontal strips,
// STEP 1 halves it down a box-filtered chain, STEP 2 filters that chain with the GGX lobe that skyLodForRoughness
// assigns to each mip.
struct Job { row: u32, count: u32, rough: f32, rows: u32 }
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(1) var<uniform> job: Job;
@group(1) @binding(2) var src: texture_2d<f32>;
#if STEP == 0
#include <sky/composite>
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(dst).x);
  let px = g.xy + vec2u(0u, job.row);
  textureStore(dst, px, vec4f(skyComposite(octSkyDir((vec2f(px) + .5) / n), 3.5 / n).rgb, 1.));
}
#elif STEP == 1
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  var s = vec4f(0.);
  for (var k = 0u; k < 4u; k++) { s += textureLoad(src, g.xy * 2u + vec2u(k & 1u, k >> 1u), 0); }
  textureStore(dst, g.xy, s * .25);
}
#else
#include <common/math>
#use sampClamp
// directions around n; the lod of each tap covers the solid angle it stands for
fn lobe(n: vec3f, texel: f32) -> vec3f {
  let b = basis(n);
  let a2 = pow(job.rough, 4.);
  var s = vec3f(0.);
  var w = 0.;
  let N = f32(job.count);
  for (var i = 0u; i < job.count; i++) {
    let u = (f32(i) + .5) / N;
    let f = f32(i) * 2.3999632;
    let c2 = (1. - u) / (1. + (a2 - 1.) * u);
    let ch = sqrt(c2);
    let sh = sqrt(max(0., 1. - c2));
    let h = vec3f(sh * cos(f), sh * sin(f), ch);
    let l = 2. * ch * h - vec3f(0., 0., 1.);
    if (l.z <= 0.) { continue; }
    let den = (a2 - 1.) * c2 + 1.;
    let pdf = a2 / (PI * den * den) * .25;
    s += textureSampleLevel(src, sampClamp, octSkyUV(b * l), max(.5 * log2(1. / (N * pdf * texel)) + .7, 0.)).rgb * l.z;
    w += l.z;
  }
  return s / w;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst).x;
  let px = g.xy + vec2u(0u, job.row);
  if (px.y >= n) { return; }
  let uv = (vec2f(px) + .5) / f32(n);
  let texel = 12.566 / pow(f32(textureDimensions(src).x), 2.);
  var c = lobe(octSkyDir(uv), texel);
  // opposite halves of an edge show the same directions: make them equal so that bilinear filtering has no seam below
  // the horizon
  let ex = px.x == 0u || px.x == n - 1u;
  let ey = px.y == 0u || px.y == n - 1u;
  if (ex) {
    c = mix(c, lobe(octSkyDir(vec2f(uv.x, 1. - uv.y)), texel), .5);
  } else if (ey) {
    c = mix(c, lobe(octSkyDir(vec2f(1. - uv.x, uv.y)), texel), .5);
  }
  textureStore(dst, px, vec4f(c, 1.));
}
#endif
