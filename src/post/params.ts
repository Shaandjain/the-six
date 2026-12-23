import { StructLayout } from '../gpu/layout';
import { registerInclude } from '../gpu/shader';

/** Uniform block shared by every post shader (`#include <gen/post>`, bound in group 1). */
export const PostLayout = new StructLayout('Post', {
  // history cap for still pixels (sample weights), clip width in sigmas, sample kernel sharpness, blend rate of the
  // colour statistics
  taa: 'vec4f',
  // sharpness of the cubic that resamples history (.5 = Catmull-Rom), history cap for moving pixels, how much growing
  // on screen shortens it, share of the statistics kept in fast motion
  hist: 'vec4f',
  lens: 'vec4f', // sharpening, grain, vignette, fringing
  glow: 'vec4f', // bloom strength, luminance (x white) where a pixel starts to glow, spread per octave
  // screen uv of the sun, radius around it in output pixels where its disc can be (0 = not in view), how much brighter
  // it is than the picture can hold
  sun: 'vec4f',
  // half a motion streak in output pixels per uv of per-frame motion (x, y), longest half streak, search radius in 8x8
  // blocks
  blur: 'vec4f',
  car: 'vec4f', // player car: half width, height, length, w = 1 when there is a car
  carMove: 'vec4f', // its displacement this frame, w = heading change
  pan: 'vec4f', // photo mode: how far the camera travels along with the car while the shutter is open, w = 1 when used
  // blur disc radius of something infinitely far in output pixels, focus distance, largest radius, 0 = round aperture
  // .. 1 = nine straight blades
  dof: 'vec4f',
  aim: 'vec4f', // screen uv of the autofocus point
  // local exposure: how strongly broad shade is lifted, how strongly broad light is held back, stops around the grey
  // card that stay as they are
  even: 'vec4f',
  screen: 'vec4f', // paper white and peak (x SDR white), film grain amplitude
  flags: 'vec4u', // x: 1 motion blur, 4 split line, 8 bloom; y: most motion blur taps to each side
});

registerInclude('gen/post', PostLayout.wgsl);
