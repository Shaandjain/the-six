#include <common/fullscreen>
#include <sky/background>
// Lab views of the sky itself. mode 0: all-sky fisheye, north up, east left (as seen lying on your back). mode 1: the
// raw panorama, x = mip.
@group(1) @binding(0) var<uniform> mode: vec4f;
@fragment fn fs(i: FS) -> @location(0) vec4f {
  let asp = frame.outputSize.x / frame.outputSize.y;
  if (mode.x == 1.) {
    return vec4f(textureSampleLevel(skyPano, sampClamp, vec2f((i.uv.x - .5) * asp + .5, i.uv.y), mode.y).rgb, 1.);
  }
  let p = vec2f((i.uv.x - .5) * asp, i.uv.y - .5) * 2.04;
  let q = length(p);
  if (q > 1.) { return vec4f(0., 0., 0., 1.); }
  let z = q * PI * .5;
  let d = vec3f(-p.x / max(q, 1e-5) * sin(z), cos(z), p.y / max(q, 1e-5) * sin(z));
  return vec4f(skyBackground(d), 1.);
}
