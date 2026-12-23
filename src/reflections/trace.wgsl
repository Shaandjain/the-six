#include </src/reflections/rays.wgsl>
// One ray for one pixel of each 2x2 quad, in two steps. The first walks the depth buffer and puts every ray that finds
// nothing there into a queue. The second (WORLD) follows those through the city.
// A GPU runs rays in groups of 32 that wait for their slowest member: packed like this, none of them waits for a
// neighbour that is long done.
// rgb radiance, a: distance as in shoot(), 0 = no ray
@group(1) @binding(10) var oRad: texture_storage_2d<rgba16float, write>;
#if WORLD
struct Queue { groups: vec3u, n: u32, ray: array<vec2u> }
@group(1) @binding(11) var tDir: texture_2d<u32>;
@group(1) @binding(12) var<storage, read> queue: Queue;
#else
// the first three are read by dispatchWorkgroupsIndirect. ray: texel (2x16), how far its way is known to be clear
struct Queue { groups: atomic<u32>, y: u32, z: u32, n: atomic<u32>, ray: array<vec2u> }
// direction (octahedral 2x16), density (below 0: a mirror) + view depth of the pixel (2x16f)
@group(1) @binding(11) var oDir: texture_storage_2d<rg32uint, write>;
@group(1) @binding(12) var<storage, read_write> queue: Queue;
#endif
fn keep(h: vec2u, px: vec2u, s: Px, found: vec4f) {
  var L = taken(s, found).rgb;
  let k = smoothstep(U.off.w, U.off.z, s.r);
  if (k > 0.) { L = mix(L, roughLobe(s.p, s.N, s.V, s.r, textureLoad(tGi, px, 0).rgb), k); }
  textureStore(oRad, h, vec4f(min(L, vec3f(6e4)), found.a));
}
#if WORLD
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= queue.n) { return; }
  let q = queue.ray[g.x];
  let h = vec2u(q.x & 0xffffu, q.x >> 16u);
  let px = quadPixel(h);
  let s = pixel(px, textureLoad(tDepth, px, 0));
  keep(h, px, s, offScreen(s, octDecode(unpack2x16snorm(textureLoad(tDir, h, 0).x)), bitcast<f32>(q.y)));
}
#else
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= U.size.xy)) { return; }
  let px = quadPixel(g.xy);
  let z = textureLoad(tDepth, px, 0);
  var s: Px;
  var d = Dir(vec3f(0.), 0.);
  if (z > 0.) {
    s = pixel(px, z);
    if (s.r <= U.off.z && !(s.r > U.camX.w && rests(vec2i(g.xy)))) {
      d = sampleLobe(s, blue2(px, 5u) * vec2f(1., .97));
    }
  }
  if (d.pdf <= 0.) {
    textureStore(oRad, g.xy, vec4f(0.));
    textureStore(oDir, g.xy, vec4u(0u));
    return;
  }
  let kind = 1.;
  textureStore(oDir, g.xy, vec4u(pack2x16snorm(octEncode(d.d)), pack2x16float(vec2f(kind * min(d.pdf, 6e4), s.w)), 0u,
    0u));
  let f = onScreen(s, d);
  if (f.L.a != 0.) {
    keep(g.xy, px, s, f.L);
    return;
  }
  let i = atomicAdd(&queue.n, 1u);
  if ((i & 63u) == 0u) { atomicAdd(&queue.groups, 1u); }
  queue.ray[i] = vec2u(g.x | (g.y << 16u), bitcast<u32>(f.free));
}
#endif
