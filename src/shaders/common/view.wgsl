#include <common/math>
#use frame
// uv: 0..1 with y down (texture space). depth: reversed-Z hardware depth.
fn linearDepth(d: f32) -> f32 { return frame.camPos.w / max(d, 1e-9); }  // metres along the view axis
fn uvToNdc(uv: vec2f) -> vec2f { return vec2f(uv.x * 2. - 1., 1. - uv.y * 2.); }
fn ndcToUv(p: vec2f) -> vec2f { return vec2f(p.x * .5 + .5, .5 - p.y * .5); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let p = frame.invViewProj * vec4f(uvToNdc(uv), max(d, 1e-7), 1.);
  return p.xyz / p.w;
}
// through view space: subtracting the camera from a world position is a pixel off a kilometre from the origin
fn viewRay(uv: vec2f) -> vec3f {
  let p = frame.invProj * vec4f(uvToNdc(uv), 1., 1.);
  return normalize((frame.invView * vec4f(p.xyz, 0.)).xyz);
}
fn projectPrev(w: vec3f) -> vec3f {
  let c = frame.prevViewProj * vec4f(w, 1.);
  return vec3f(ndcToUv(c.xy / c.w), c.z / c.w);
}
fn projectCur(w: vec3f) -> vec3f {
  let c = frame.viewProj * vec4f(w, 1.);
  return vec3f(ndcToUv(c.xy / c.w), c.z / c.w);
}
