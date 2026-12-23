#include <common/math>
#use frame, shadowMap, sampShadow, cloudShadow, sampClamp
fn cascadeFor(viewZ: f32) -> i32 {
  return select(select(select(3, 2, viewZ < frame.cascadeSplit.z), 1, viewZ < frame.cascadeSplit.y), 0,
    viewZ < frame.cascadeSplit.x);
}
// Contact-hardening sun shadow. noise in [0,1). Returns visibility.
fn sunShadow(wpos: vec3f, n: vec3f, viewZ: f32, noise: vec2f) -> f32 {
  let last = i32(frame.hfInfo.w) - 1;
  var c = cascadeFor(viewZ + noise.x * viewZ * .06);
  if (c > last) { return 1.; }
  let tx = frame.cascadeTexel[c];
  let NoL = dot(n, frame.sunDir.xyz);
  let p = wpos + n * tx * (1.2 + 2.2 * (1. - sat(NoL))) + frame.sunDir.xyz * tx * .5;
  let s = frame.cascades[c] * vec4f(p, 1.);
  let uv = vec2f(s.x * .5 + .5, .5 - s.y * .5);
  if (any(uv < vec2f(.002)) || any(uv > vec2f(.998))) { return 1.; }
  let res = f32(textureDimensions(shadowMap).x);
  let depthRange = frame.cascadeRange[c];
  let R = rot2(noise.y * TAU);
  // blocker search
  var sum = 0.;
  var cnt = 0.;
  let search = clamp(12. * frame.sunDir.w / tx, 2., 14.) / res;
  for (var i = 0; i < 6; i++) {
    let r = sqrt((f32(i) + noise.x) / 6.);
    let a = f32(i) * 2.399963;
    let o = R * vec2f(cos(a), sin(a)) * r * search;
    let q = vec2i((uv + o) * res);
    let d = textureLoad(shadowMap, clamp(q, vec2i(0), vec2i(i32(res) - 1)), c, 0);
    if (d < s.z) {
      sum += (s.z - d) * depthRange;
      cnt += 1.;
    }
  }
  if (cnt < .5) { return 1.; }
  let pen = clamp((sum / cnt) * frame.sunDir.w * 2. / tx, 1., 18.) / res;
  var v = 0.;
  for (var i = 0; i < 10; i++) {
    let r = sqrt((f32(i) + noise.x) / 10.);
    let a = f32(i) * 2.399963 + 1.3;
    let o = R * vec2f(cos(a), sin(a)) * r * pen;
    v += textureSampleCompareLevel(shadowMap, sampShadow, uv + o, c, s.z);
  }
  return v / 10.;
}
// Cloud shadow on any point: the map is the cloud layer's sun transmittance projected along the sun direction onto y =
// 0.
fn cloudSun(p: vec3f) -> f32 {
  if (frame.cloudMap.w <= 0.) { return 1.; }
  let q = p.xz - frame.sunDir.xz * (p.y / max(frame.sunDir.y, .05));
  return mix(1., textureSampleLevel(cloudShadow, sampClamp, (q - frame.cloudMap.xy) * frame.cloudMap.z, 0.).r,
    frame.cloudMap.w);
}
