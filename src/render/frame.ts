import { StructData, StructLayout } from '../gpu/layout';
import { registerInclude } from '../gpu/shader';
import { DEG, mat4, v3, type Mat4, type Vec3 } from '../core/math';

/** Per-frame uniform block, visible to every shader as `frame` (`#use frame`). Radiance unit everywhere: 1.0 = 100
 *  cd/m2. Illuminance unit: 1.0 = 100 lux. */
export const FrameLayout = new StructLayout('Frame', {
  view: 'mat4x4f',
  invView: 'mat4x4f',
  proj: 'mat4x4f',
  invProj: 'mat4x4f',
  viewProj: 'mat4x4f',
  invViewProj: 'mat4x4f', // jittered
  viewProjNJ: 'mat4x4f',
  prevViewProj: 'mat4x4f', // current / previous without jitter
  camPos: 'vec4f', // xyz, w = near plane
  prevCamPos: 'vec4f',
  camFwd: 'vec4f', // xyz, w = tan(fovY/2)
  renderSize: 'vec4f', // internal resolution w,h,1/w,1/h
  outputSize: 'vec4f', // canvas resolution
  jitter: 'vec4f', // current xy, previous xy, in NDC
  time: 'vec4f', // seconds, dt, hour 0..24, day of year
  frameIdx: 'vec4u', // frame counter, toggle bits (see TOGGLE), debug view id, camera-cut flag
  sunDir: 'vec4f', // toward the shadow-casting light (sun, or moon at night), w = tan(angular radius)
  sunColor: 'vec4f', // rgb illuminance at ground after atmosphere; w = 1 sun, 0 moon
  realSunDir: 'vec4f',
  moonDir: 'vec4f', // moonDir.w = phase 0..1
  skyAvg: 'vec4f', // rgb mean upper-hemisphere sky radiance, w = night factor 0 day .. 1 night
  exposure: 'vec4f', // x multiplier, y 1/x, z previous multiplier, w EV100
  weather: 'vec4f', // wetness, rain rate, snow cover, ground fog density (1/m)
  weather2: 'vec4f', // puddle level, cloud cover, overcast 0..1, lightning flash
  wind: 'vec4f', // direction xz, speed m/s, gust phase
  // street lights 0..1, driver for averaged window light 0..1, brightness of artificial signs 0..1, falling snow;
  // single windows and signs: `lit`
  night: 'vec4f',
  cascades: 'array<mat4x4f,4>',
  cascadeSplit: 'vec4f',
  cascadeTexel: 'vec4f',
  cascadeRange: 'vec4f',
  hfLevel: 'array<vec4f,4>', // height clipmap level: world x,z of texel (0,0) corner, metres per texel, 1/extent
  hfInfo: 'vec4f', // texels per side, level count, highest roof in the clipmap, number of shadow cascades
  probeOrigin: 'array<vec4f,4>',
  probeDim: 'array<vec4f,4>',
  probeSlice: 'vec4f',
  probeInfo: 'vec4f', // probeInfo.x = cascade count
  carPos: 'vec4f', // player car ground position, w = yaw
  carVel: 'vec4f',
  cloudMap: 'vec4f', // cloud shadow map: world x,z of its corner, 1/extent, strength (0 = no map)
  counts: 'vec4u', // x number of dynamic occluder boxes, y quality preset 0 low .. 3 ultra, zw spare
  misc: 'vec4f', // x paper white (scene multiplier for HDR), y peak/paper ratio, z UI brightness, w vignette/fade
  // share of rooms, shops, signs that are lit by use; read with litShare() from common/hours.wgsl
  lit: 'array<vec4f,4>',
});

export type FrameData = StructData<typeof FrameLayout.fields>;
registerInclude('gen/frame', FrameLayout.wgsl);

export const TOGGLE = {
  GI: 1,
  REFLECTIONS: 2,
  SHADOWS: 4,
  AO: 8,
  FOG: 16,
  LIGHTS: 32,
  TAA: 64,
  BLOOM: 128,
  MOTIONBLUR: 256,
  SPLIT_GI: 512,
  CLOUDS: 1024,
} as const;

export const DEBUG_VIEWS = [
  'final',
  'albedo',
  'normal',
  'roughness',
  'metal',
  'emissive',
  'velocity',
  'depth',
  'giDiffuse',
  'giSpecular',
  'ao',
  'shadow',
  'probes',
  'heightfield',
  'sunHeight',
  'lightCount',
  'nits',
  'directOnly',
  'model',
] as const;

export class Camera {
  pos: Vec3 = [0, 2, 8];
  target: Vec3 = [0, 1, 0];
  up: Vec3 = [0, 1, 0];
  fovY = 50 * DEG;
  near = 0.12;
  /** set true on teleports so temporal passes drop their history */
  cut = true;
  readonly view: Mat4 = mat4.identity();
  readonly proj: Mat4 = mat4.identity();
  readonly projNJ: Mat4 = mat4.identity();
  readonly viewProj: Mat4 = mat4.identity();
  readonly viewProjNJ: Mat4 = mat4.identity();
  readonly prevViewProjNJ: Mat4 = mat4.identity();
  prevPos: Vec3 = [0, 2, 8];
  private first = true;

  get fwd(): Vec3 {
    return v3.norm(v3.sub(this.target, this.pos));
  }

  update(aspect: number, jx: number, jy: number) {
    this.prevViewProjNJ.set(this.viewProjNJ);
    mat4.lookAt(this.pos, this.target, this.up, this.view);
    mat4.perspective(this.fovY, aspect, this.near, this.projNJ);
    mat4.mul(this.projNJ, this.view, this.viewProjNJ);
    this.proj.set(this.projNJ);
    this.proj[8] = -jx;
    this.proj[9] = -jy; // NDC offset jx,jy after the w divide (w = -z)
    mat4.mul(this.proj, this.view, this.viewProj);
    if (this.first || this.cut) {
      this.prevViewProjNJ.set(this.viewProjNJ);
      this.prevPos = [...this.pos];
      this.first = false;
    }
  }
}
