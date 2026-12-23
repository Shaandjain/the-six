#include <sky/froxel>
#include <common/noise>
#use frame, aerial, sampClamp
// Aerial perspective and fog from the froxel volume (src/sky/fog.wgsl): rgb = light added on the way, a =
// transmittance of green light. The last slice corrects the sky.
fn fogTap(uv: vec2f, w: f32) -> vec4f {  // cubic B-spline across the screen: no trace of the coarse grid
  let n = sky.fogB.xy;
  let q = uv * n - .5;
  let i = floor(q);
  let f = q - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1. - f) * (1. - f) * (1. - f) / 6.;
  let w1 = (4. - 6. * f2 + 3. * f3) / 6.;
  let w3 = f3 / 6.;
  let w2 = 1. - w0 - w1 - w3;
  let a = w0 + w1;
  let b = w2 + w3;
  let u0 = (i - .5 + w1 / a) / n;
  let u1 = (i + 1.5 + w3 / b) / n;
  return (textureSampleLevel(aerial, sampClamp, vec3f(u0, w), 0.) * a.x +
    textureSampleLevel(aerial, sampClamp, vec3f(u1.x, u0.y, w), 0.) * b.x) * a.y +
    (textureSampleLevel(aerial, sampClamp, vec3f(u0.x, u1.y, w), 0.) * a.x +
    textureSampleLevel(aerial, sampClamp, vec3f(u1, w), 0.) * b.x) * b.y;
}
fn applyFog(c: vec3f, p: vec3f, uv: vec2f, vz: f32) -> vec3f {
  if ((frame.frameIdx.y & 16u) == 0u) { return c; }
  if (sky.fogB.w == 0.) {
    let t = exp(-distance(p, frame.camPos.xyz) * (frame.weather.w + 2.2e-5));
    return mix(frame.skyAvg.rgb, c, t);
  }
  let s = froxelSlice(vz);
  var f = fogTap(uv, (clamp(s, 1., sky.fogB.z) - .5) / (sky.fogB.z + 1.));
  if (s < 1.) { f = mix(vec4f(0., 0., 0., 1.), f, vz / froxelDepth(1.)); }
  let h = sky.haze.rgb + vec3f(8.4e-6, 1.41e-5, 2.7e-5) + sky.fogA.x;
  return c * pow(vec3f(max(f.a, 1e-4)), h / h.g) + f.rgb;
}
fn applyFogSky(c: vec3f, uv: vec2f) -> vec3f {
  var s = c;
  if ((frame.frameIdx.y & 16u) != 0u && sky.fogB.w != 0.) {
    let f = fogTap(uv, (sky.fogB.z + .5) / (sky.fogB.z + 1.));
    s = max(c * f.a + f.rgb, vec3f(0.));
  }
  // a clear sky is smoother than the steps of the half floats it is averaged in: one per cent of noise hides them, and
  // averages out
  return s * (.99 + .02 * blue4(vec2u(uv * frame.renderSize.xy), 6u).xyz);
}
