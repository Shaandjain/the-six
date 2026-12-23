import { StructLayout } from '../gpu/layout';

/** Everything the sky shaders share, bound as the global `sky` (`#use sky`). All zero until the sky module is
 *  installed: shaders test atmo.w. Spectral vectors hold 450, 520, 580 and 640 nm; toR/G/B turn them into linear
 *  Rec.709 in scene units (see atmosphere.ts). */
export const SkyLayout = new StructLayout('Sky', {
  betaR: 'vec4f',
  betaMs: 'vec4f',
  betaMe: 'vec4f',
  betaO: 'vec4f', // Rayleigh, haze scattering, haze extinction, ozone: 1/m at sea level (ozone: at its peak)
  toR: 'vec4f',
  toG: 'vec4f',
  toB: 'vec4f',
  // how far red and blue are pushed away from grey: on the blue side of the sky (xy), on its warm side (zw)
  vivid: 'vec4f',
  atmo: 'vec4f', // haze scale height, ground albedo, camera altitude above sea level, 1 = sky module running
  sun: 'vec4f', // true sun direction
  moon: 'vec4f', // direction, w = moon / sun illuminance above the atmosphere
  moonN: 'vec4f', // direction of the moon's north pole seen from here, w = apparent radius of the disc
  // rgb luminance of the middle of the lit side above the air, w = its limit times the exposure (the eye adapts to the
  // moon, a camera does not)
  moonL: 'vec4f',
  haze: 'vec4f', // rgb extinction of the haze at street level (1/m)
  hazeOc: 'vec4f', // rgb radiance of haze lit by an overcast sky only, w = share of the sky under a closed deck
  glow: 'vec4f', // rgb radiance of the city glow at the zenith, w = horizon gain
  // rgb skylight falling on cloud tops (mean radiance), w = lightning (radiance of a cloud right at the stroke)
  ambTop: 'vec4f',
  ambLow: 'vec4f', // rgb light coming up from the ground on to cloud bases (mean radiance)
  bolt: 'vec4f', // lightning stroke: world xz, height of the cloud base above the street, number of the stroke
  // low clouds: base and top altitude above sea level, optical depth of the thin veil high above broken clouds, 0..1
  // storm
  layer: 'vec4f',
  cool: 'vec4f', // rgb tint of daylight that came through a cloud: the white balance a camera would pick under it
  high: 'vec4f', // cirrus amount, altocumulus amount, cirrus altitude, altocumulus altitude
  highOff: 'vec4f', // drift of both high layers, metres (xz, xz)
  dome: 'vec4f', // layer index of the older and newer cloud capture, blend, texels per side
  capA: 'vec4f',
  // how far each capture has moved since it was taken (xyz, metres), w = +-(1 + glare that a deck closing since then
  // has taken off its bright sides), + lit by the sun, - by the moon
  capB: 'vec4f',
  drift: 'vec4f', // cloud field offset now (xz metres), cloud clock
  fogA: 'vec4f', // weather fog extinction at the ground 1/m, its scale height, spare, patchiness
  fogB: 'vec4f', // froxel grid w, h, slices, 1 = the volume holds a picture
  fogC: 'vec4f', // near, far, 1 = trace sun shadows, strength of street lights in the fog
});
