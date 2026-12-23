import { StructLayout } from '../gpu/layout';
import { registerInclude } from '../gpu/shader';

/** Cars whose wake stirs the air and whose tail lamps shine into it: the player first, then the nearest traffic */
export const MOVERS = 12;
/** Sizes of the GPU pools. Together 200k particles at most, only the living part of each is ever touched. */
export const CAP = { puffs: 8192, bits: 24576, drops: 61440, splashes: 6144, emits: 384, bins: 2048 };

export const FxLayout = new StructLayout('Fx', {
  cam: 'vec4f', // camera velocity m/s, w = shutter time that streaks are drawn for
  spin: 'vec4f', // camera turning rate rad/s (world axes), w = seconds of this frame (0 while paused)
  air: 'vec4f', // wind at street level m/s, w = turbulence m/s
  fall: 'vec4f', // rain mm/h, falling snow 0..1, contrast of streaks, share of loose snow on the ground
  cell: 'array<vec4f,3>', // precipitation boxes that travel with the camera: centre, edge length
  // per box: smallest drop mm, slope of the size distribution 1/mm, smallest flake mm, 1/m2 splashes
  size: 'array<vec4f,3>',
  live: 'vec4u', // puffs: first slot, count; bits: first slot, count
  born: 'vec4u', // puffs: first new slot, count; bits: first new slot, count
  count: 'vec4u', // movers, puff commands, bit commands, random number of this frame
  // 4 per car: centre + yaw | velocity + speed | half size + brake lamps 0..1 | tail lamps 0..1, 1 = the player's
  // cabin, spare, spare
  movers: 'array<vec4f,48>',
});

registerInclude('gen/fx', FxLayout.wgsl);
