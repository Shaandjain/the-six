#use sky
// Depth slices of the fog volume: exponential from fogC.x to fogC.y metres along the view axis.
fn froxelDepth(s: f32) -> f32 {
  return sky.fogC.x * exp2(s / sky.fogB.z * log2(sky.fogC.y / sky.fogC.x));
}
fn froxelSlice(z: f32) -> f32 {
  return max(log2(z / sky.fogC.x) / log2(sky.fogC.y / sky.fogC.x), 0.) * sky.fogB.z;
}
