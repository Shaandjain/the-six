#include </src/reflections/air.wgsl>
#use frame
// Making of the environment cube (cube.ts): FACE stores a freshly drawn face, MIP halves it, GGX blurs it for one
// roughness.
struct P { face: f32, rough: f32, near: f32, samples: f32 }
#if FACE || GGX
@group(1) @binding(0) var<uniform> P0: P;
fn faceDir(i: i32, q: vec2f) -> vec3f {
  switch (i) {
    case 0: { return vec3f(1., -q.y, -q.x); }
    case 1: { return vec3f(-1., -q.y, q.x); }
    case 2: { return vec3f(q.x, 1., q.y); }
    case 3: { return vec3f(q.x, -1., -q.y); }
    case 4: { return vec3f(q.x, -q.y, 1.); }
    default: { return vec3f(-q.x, -q.y, -1.); }
  }
}
#endif
#if FACE
@group(1) @binding(1) var tCol: texture_2d<f32>;
@group(1) @binding(2) var tDepth: texture_depth_2d;
// rgb radiance, a = 1 / distance from the place it was drawn from, 0 = sky
@group(1) @binding(3) var oFace: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oFace);
  if (any(g.xy >= n)) { return; }
  let d = faceDir(i32(P0.face), (vec2f(g.xy) + .5) / vec2f(n) * 2. - 1.);
  let len = length(d);
  // cube faces are seen from inside, a camera picture is their mirror image
  let px = vec2u(n.x - 1u - g.x, g.y);
  let z = textureLoad(tDepth, px, 0);
  if (z <= 0.) {
    textureStore(oFace, g.xy, vec4f(skyRadiance(d / len, 0.), 0.));
    return;
  }
  let t = P0.near * len / z;
  textureStore(oFace, g.xy, vec4f(throughAir(textureLoad(tCol, px, 0).rgb, d / len, t), 1. / t));
}
#endif
#if MIP
@group(1) @binding(0) var tFine: texture_2d<f32>;
@group(1) @binding(1) var oCoarse: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oCoarse);
  if (any(g.xy >= n)) { return; }
  let uv = (vec2f(g.xy) + .5) / vec2f(n);
  let h = .25 / vec2f(n);
  var s = vec4f(0.);
  let most = select(6e4, 12., frame.night.x > 0.);
  // lamps count for mirrors only, rough surfaces get them from the lights themselves
  for (var i = 0; i < 4; i++) {
    let c = textureSampleLevel(tFine, sampClamp, uv + h * vec2f(f32(i & 1) * 2. - 1., f32(i >> 1u) * 2. - 1.), 0.);
    s += vec4f(c.rgb * min(1., most / max(maxc(c.rgb), 1e-3)), c.a);
  }
  textureStore(oCoarse, g.xy, s * .25);
}
#endif
#if GGX
@group(1) @binding(1) var tRaw: texture_cube<f32>;
@group(1) @binding(2) var oMip: texture_storage_2d<rgba16float, write>;
// Average over the GGX lobe of a viewer straight above. Samples read a mip that covers their share of the lobe, so few
// are enough, except for wide lobes: there the coarsest mip is still finer than a share.
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let K = u32(P0.samples);
  let n = textureDimensions(oMip);
  if (any(g.xy >= n)) { return; }
  let N = normalize(faceDir(i32(P0.face), (vec2f(g.xy) + .5) / vec2f(n) * 2. - 1.));
  let B = basis(N);
  let a = P0.rough * P0.rough;
  let a2 = a * a;
  let full = f32(textureDimensions(tRaw).x);
  let texel = 4. * PI / (6. * full * full);
  var s = vec4f(0.);
  var w = 0.;
  for (var i = 0u; i < K; i++) {
    let u = vec2f((f32(i) + .5) / f32(K), f32(reverseBits(i)) * 2.3283064365386963e-10);
    let c2 = (1. - u.x) / (1. + (a2 - 1.) * u.x);
    let ct = sqrt(c2);
    let st = sqrt(1. - c2);
    let ph = TAU * u.y;
    let H = B * vec3f(st * cos(ph), st * sin(ph), ct);
    let L = 2. * ct * H - N;
    let nl = dot(N, L);
    if (nl <= 0.) { continue; }
    let e = (ct * a2 - ct) * ct + 1.;
    let pdf = a2 / (PI * e * e) * .25;
    let lod = max(.5 * log2(1. / (f32(K) * pdf * texel)) + .6, 0.);
    s += textureSampleLevel(tRaw, sampClamp, L, lod) * nl;
    w += nl;
  }
  textureStore(oMip, g.xy, s / max(w, 1e-4));
}
#endif
