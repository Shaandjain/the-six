#include <common/fullscreen>
#use sampClamp
@group(1) @binding(0) var t: texture_2d<f32>;
@fragment fn fs(i: FS) -> @location(0) vec4f { return textureSampleLevel(t, sampClamp, i.uv, 0.); }
