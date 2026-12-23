#include <common/math>
#use skyPano, sampClamp, sky
// Sky radiance (clouds included, sun disc excluded). lod 0 = sharp ... max mip = near-diffuse. The mips are
// prefiltered with the GGX lobe of skyLodForRoughness.
// Lightning is added here because the panorama takes many frames to refresh.
fn skyRadiance(dir: vec3f, lod: f32) -> vec3f {
  return textureSampleLevel(skyPano, sampClamp, octSkyUV(dir), lod).rgb + vec3f(.82, .88, 1.) *
    (sky.ambTop.w * .16 * f32(dir.y > 0.));
}
fn skyLodForRoughness(r: f32) -> f32 {
  return clamp(r * 1.7, 0., 1.) * f32(textureNumLevels(skyPano) - 3u);
}
