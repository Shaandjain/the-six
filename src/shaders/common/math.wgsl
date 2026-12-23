const PI = 3.14159265359;
const TAU = 6.28318530718;
const INV_PI = 0.31830988618;
fn sat(x: f32) -> f32 { return clamp(x, 0., 1.); }
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.), vec3f(1.)); }
fn sq(x: f32) -> f32 { return x * x; }
fn pow5(x: f32) -> f32 {
  let y = x * x;
  return y * y * x;
}
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 {
  return mix(c, d, sat((x - a) / (b - a)));
}
fn rot2(a: f32) -> mat2x2f {
  let s = sin(a);
  let c = cos(a);
  return mat2x2f(c, s, -s, c);
}
fn maxc(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }
fn safeNorm(v: vec3f) -> vec3f { return v / max(length(v), 1e-8); }

// octahedral mapping
fn octEncode(n: vec3f) -> vec2f {
  let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  return select(p, (1. - abs(p.yx)) * select(vec2f(-1.), vec2f(1.), p >= vec2f(0.)), n.z < 0.);
}
fn octDecode(e: vec2f) -> vec3f {
  var n = vec3f(e, 1. - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.);
  n = vec3f(n.xy + select(vec2f(t), vec2f(-t), n.xy >= vec2f(0.)), n.z);
  return normalize(n);
}
// Y-up octahedral for the sky panorama and probes: the centre of the map is straight up
fn octSkyUV(d: vec3f) -> vec2f { return octEncode(vec3f(d.x, d.z, d.y)) * .5 + .5; }
fn octSkyDir(uv: vec2f) -> vec3f {
  let n = octDecode(uv * 2. - 1.);
  return vec3f(n.x, n.z, n.y);
}

// orthonormal basis (Duff et al. 2017)
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1., 1., n.z >= 0.);
  let a = -1. / (s + n.z);
  let b = n.x * n.y * a;
  return mat3x3f(vec3f(1. + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineHemisphere(u: vec2f, n: vec3f) -> vec3f {
  let r = sqrt(u.x);
  let p = TAU * u.y;
  return normalize(basis(n) * vec3f(r * cos(p), r * sin(p), sqrt(max(0., 1. - u.x))));
}
// sRGB helpers (most textures use sRGB views; these are for colours authored in shaders)
fn srgbToLinear(c: vec3f) -> vec3f {
  return select(pow((c + .055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(.04045));
}
fn linearToSrgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(max(c, vec3f(0.)), vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308));
}
fn hexc(h: u32) -> vec3f {
  return srgbToLinear(vec3f(f32((h >> 16u) & 255u), f32((h >> 8u) & 255u), f32(h & 255u)) / 255.);
}
fn unpackColor(c: u32) -> vec4f { return unpack4x8unorm(c); }
// blackbody-ish tint, 1500..12000 K, normalised so luma is about 1
fn kelvin(t: f32) -> vec3f {
  let k = clamp(t, 1500., 12000.) / 100.;
  let r = select(1.292936 * pow(k - 60., -.1332047592), 1., k <= 66.);
  let g = select(1.129891 * pow(k - 60., -.0755148492), .39008158 * log(k) - .63184144, k <= 66.);
  let b = select(1., select(.54320679 * log(max(k - 10., .01)) - 1.19625408, 0., k <= 19.), k < 66.);
  let c = srgbToLinear(sat3(vec3f(r, g, b)));
  return c / max(luma(c), .05);
}
