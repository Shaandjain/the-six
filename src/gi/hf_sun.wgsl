// Sun-height map by distance doubling. S(x) = max over t of H(x + d t) - t tan(elevation): the height below which
// column x is in shadow.
// Each step doubles the covered distance: S'(x) = max(S(x), S(x + d T) - T tan). Outside this level the next coarser,
// already finished map continues the ray.
// Solid columns: state = (S, distance to the occluder, column height, -). Decks: state = (low, high, distance, -), the
// shadow interval a slab casts.
#use sampClamp
struct P { lv: vec4f, co: vec4f, dir: vec2f, tanEl: f32, T: f32, N: f32, coarse: f32 }
@group(1) @binding(0) var<uniform> P0: P;
@group(1) @binding(1) var a: texture_2d<f32>;
@group(1) @binding(2) var b: texture_2d<f32>;
#if STEP == 2
@group(1) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var up: texture_2d<f32>;
#else
@group(1) @binding(3) var dst: texture_storage_2d<rgba32float, write>;
@group(1) @binding(4) var up: texture_2d<f32>;
#endif
fn inside(q: vec2f) -> bool { return all(q >= vec2f(.5)) && all(q <= vec2f(P0.N - .5)); }
fn coarseUV(xz: vec2f) -> vec2f { return (xz - P0.co.xy) * P0.co.w; }
fn has(uv: vec2f) -> bool { return P0.coarse > 0. && all(uv > vec2f(0.)) && all(uv < vec2f(1.)); }
#if DECK
fn merge(s: vec4f, o: vec4f, T: f32) -> vec4f {
  if (o.x > o.y) { return s; }
  let v = vec3f(o.xy - T * P0.tanEl, o.z + T);
  if (s.x > s.y) { return vec4f(v, 0.); }
  return vec4f(min(s.x, v.x), max(s.y, v.y), min(s.z, v.z), 0.);
}
const NONE = vec4f(1e4, -1e4, 0., 0.);
fn fetch(q: vec2f, xz: vec2f) -> vec4f {
  if (inside(q)) {
#if STEP == 0
    let lo = textureLoad(a, vec2i(q), 0).r;
    let hi = textureLoad(b, vec2i(q), 0).r;
    return select(vec4f(lo, hi, 0., 0.), NONE, lo > hi);
#else
    return textureLoad(a, vec2i(q), 0);
#endif
  }
  let uv = coarseUV(xz);
  if (!has(uv)) { return NONE; }
  return textureLoad(up, vec2i(uv * P0.N), 0);
}
#else
fn merge(s: vec4f, o: vec4f, T: f32) -> vec4f {
  let v = o.x - T * P0.tanEl;
  return select(s, vec4f(v, o.y + T, s.zw), v > s.x);
}
fn fetch(q: vec2f, xz: vec2f) -> vec4f {
  if (inside(q)) {
    let v = textureSampleLevel(a, sampClamp, q / P0.N, 0.);
#if STEP == 0
    return vec4f(v.r, 0., 0., 0.);
#else
    return v;
#endif
  }
  let uv = coarseUV(xz);
  if (!has(uv)) { return vec4f(-1e4, 0., 0., 0.); }
  return textureSampleLevel(up, sampClamp, uv, 0.);
}
#endif
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = vec2f(g.xy) + .5;
  if (any(q > vec2f(P0.N))) { return; }
  let T = P0.T;
  let q1 = q + P0.dir * (T / P0.lv.z);
  let xz1 = P0.lv.xy + q1 * P0.lv.z;
#if STEP == 0
#if DECK
  var s = NONE;
  {
    let lo = textureLoad(a, vec2i(q), 0).r;
    let hi = textureLoad(b, vec2i(q), 0).r;
    if (lo < hi) { s = vec4f(lo, hi, 0., 0.); }
  }
#else
  var s = vec4f(-1e4, 0., textureLoad(a, vec2i(q), 0).r, 0.);
#endif
#else
  var s = textureLoad(a, vec2i(q), 0);
#endif
  textureStore(dst, vec2i(g.xy), merge(s, fetch(q1, xz1), T));
}
