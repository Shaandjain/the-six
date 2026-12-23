#include </src/fx/fx.wgsl>
#include <common/lights>
#include <common/shadow>
#include <common/heightfield>
#include <common/probes>
#include <sky/apply_fog>
#use hfHeight, hfDeck
// Light on small things in the air: sun through the shadow maps, lamps through the clusters, everything else from the
// probes.
fn sunAt(p: vec3f, vz: f32) -> f32 {
  let k = cloudSun(p);
  if (k * frame.sunColor.y < 1e-5) { return 0.; }
  let last = i32(frame.hfInfo.w) - 1;
  if ((frame.frameIdx.y & 4u) != 0u && last >= 0 && vz < frame.cascadeSplit[last] * .92) {
    let c = min(cascadeFor(vz), last);
    let s = frame.cascades[c] * vec4f(p, 1.);
    let uv = vec2f(s.x * .5 + .5, .5 - s.y * .5);
    if (all(uv > vec2f(0.)) && all(uv < vec2f(1.))) {
      return k * textureSampleCompareLevel(shadowMap, sampShadow, uv, c, s.z - .0004);
    }
  }
  return k * sunHeightVisibility(p);
}
/** xyz = toward the lamp, w = its reach here (illuminance = colour * w) */
fn lampAt(l: Light, p: vec3f) -> vec4f {
  var L = l.posR.xyz - p;
  if (l.dirType.w == 2.) {
    L += l.dirType.xyz * clamp(-dot(L, l.dirType.xyz), -l.cone.w, l.cone.w);
  }
  let d2 = dot(L, L);
  if (d2 > l.posR.w * l.posR.w) { return vec4f(0.); }
  let u = L / sqrt(max(d2, 1e-4));
  var a = lightFalloff(max(d2, .03), l.posR.w);
  if (l.dirType.w == 1.) { a *= sq(smoothstep(l.cone.y, l.cone.x, dot(-u, l.dirType.xyz))); }
  return vec4f(u, a);
}
/** Brightness of a water drop, averaged over its disc and times PI, per unit of illuminance. c = cosine of the angle by which the light is turned on its way to the eye.
 *  Geometric optics of a sphere: a lamp behind the drop shines through it (4 straight ahead, gone at 83 degrees), little comes back (skin reflection, rainbow at 138). */
fn dropGain(c: f32) -> f32 {
  let h = sqrt(max(.5 + .5 * c, 1e-4));
  let s = sqrt(max(.5 - .5 * c, 0.));
  let n = 1.333;
  let d = n * n + 1. - 2. * n * h;
  return max(n * h - 1., 0.) * (n - h) * n * n * .92 / (4. * h * d * d) + .25 * (.02 + .98 * pow5(1. - s)) *
    step(c, .999) + .02 + .05 * exp(-sq((c + .743) * 9.));
}
fn dropLight(p: vec3f, uv: vec2f, vz: f32, V: vec3f) -> vec3f {
  var L = probeIrradiance(p, -V) * .93 + frame.skyAvg.rgb * .02;
  L += frame.sunColor.rgb * (sunAt(p, vz) * dropGain(-dot(frame.sunDir.xyz, V)) * INV_PI);
  let ci = clusterIndex(uv, vz);
  let n = min(clusters[ci], CL_MAX);
  for (var i = 0u; i < n; i++) {
    let l = lights[clusters[ci + 1u + i]];
    let a = lampAt(l, p);
    if (a.w > 0.) { L += l.color.rgb * (a.w * dropGain(-dot(a.xyz, V)) * INV_PI); }
  }
  return L;
}
/** A white, half see-through speck without a direction of its own: snow, foam, dust in the air */
fn speckLight(p: vec3f, uv: vec2f, vz: f32, V: vec3f) -> vec3f {
  var L = probeIrradiance(p, vec3f(0.));
  L += frame.sunColor.rgb * (sunAt(p, vz) * INV_PI * (.42 + .3 * sq(sat(-dot(frame.sunDir.xyz, V)))));
  let ci = clusterIndex(uv, vz);
  let n = min(clusters[ci], CL_MAX);
  for (var i = 0u; i < n; i++) {
    let l = lights[clusters[ci + 1u + i]];
    let a = lampAt(l, p);
    if (a.w > 0.) { L += l.color.rgb * (a.w * INV_PI * (.42 + .3 * sq(sat(-dot(a.xyz, V))))); }
  }
  return L;
}
/** true if a roof, awning or bridge is above p. up = displacement of the way the drop came, per metre of height */
fn roofed(p: vec3f, up: vec3f) -> bool {
  let deck = hfHasDecks();
  var h = array<f32, 3>(0., 3., 11.);
  for (var k = 0; k < 3; k++) {
    let q = p + up * h[k];
    let l = hfLevelFor(q.xz);
    if (l < 0) { continue; }
    let t = vec2i(hfUV(l, q.xz) * frame.hfInfo.x);
    if (textureLoad(hfHeight, t, l, 0).r > q.y + .12) { return true; }
    if (deck) {
      let top = textureLoad(hfDeck, t, 2 * l + 1, 0).r;
      if (top > q.y + .12 && (k == 0 || textureLoad(hfDeck, t, 2 * l, 0).r > p.y)) { return true; }
    }
  }
  return false;
}
