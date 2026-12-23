import { StructLayout } from '../gpu/layout';

/** One entry per building. Filled by src/city/facades (style library); read by the facade shader AND by the
 *  GI/reflection tracers. */
export const BuildingLayout = new StructLayout('Building', {
  dims: 'vec4f', // base elevation y, height above base, floor height, ground-floor height
  bay: 'vec4f', // bay width m, window width fraction, window height fraction, reveal depth m
  misc: 'vec4f', // sill fraction, parapet m, lit-window fraction multiplier, seed 0..1
  wallTint: 'vec4f', // rgb linear multiplier over the wall material, a spare
  trimTint: 'vec4f', // rgb linear, a spare
  glass: 'vec4f', // rgb transmission tint, a = reflectance aux 0..1 (F0 .04...30)
  avg: 'vec4f', // rgb average diffuse albedo of the whole facade (GI), a = glass fraction 0..1
  // rgb average emitted radiance of upper facade at full lighting (scene units), a = storefront radiance
  night: 'vec4f',
  axis: 'vec4f', // main wall direction xz (unit), footprint half extents along/across
  ids: 'vec4u', // facade family, wall material index, trim material index, flags
});

/** type 0 point/sphere, 1 spot, 2 tube. Intensity in candela/100 (L = I / d^2 in scene units). */
export const LightLayout = new StructLayout('Light', {
  posR: 'vec4f', // xyz, w = radius of influence (m)
  dirType: 'vec4f', // direction the light points to, w = type
  color: 'vec4f', // rgb intensity, w = source radius (m)
  cone: 'vec4f', // cos inner, cos outer, spare, tube half length
});

/** Dynamic oriented boxes (cars, streetcars, people) used by GI, AO and reflections because they are not in the height
 *  clipmap. */
export const BoxLayout = new StructLayout('OBox', {
  pos: 'vec4f', // centre xyz, w = yaw
  half: 'vec4f', // half extents: x right, y up, z forward; w = roughness
  color: 'vec4f', // average albedo rgb, w = emitted radiance (tail lights, windows)
});

/** Row-major 3x4 transform + packed data: 64 bytes. */
export const INSTANCE_WGSL = /* wgsl */ `struct Instance { m0: vec4f, m1: vec4f, m2: vec4f, tint: u32, seed: u32, flags: u32, prev: u32 }\n`;
export const INSTANCE_BYTES = 64;

/** All geometry uses 32-byte vertices. */
export const VTX = {
  /** static world geometry: position, octahedral normal, uv (metres), material word, extra word */
  world: [
    {
      arrayStride: 32,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'snorm16x2' },
        { shaderLocation: 2, offset: 16, format: 'float32x2' },
        { shaderLocation: 3, offset: 24, format: 'uint32' },
        { shaderLocation: 4, offset: 28, format: 'uint32' },
      ],
    },
  ] as GPUVertexBufferLayout[],
  /** instanced / modelled meshes: position, normal, tangent (octahedral), uv half2, colour rgba8 (a = baked AO),
   *  material word */
  mesh: [
    {
      arrayStride: 32,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'snorm16x2' },
        { shaderLocation: 2, offset: 16, format: 'snorm16x2' },
        { shaderLocation: 3, offset: 20, format: 'float16x2' },
        { shaderLocation: 4, offset: 24, format: 'unorm8x4' },
        { shaderLocation: 5, offset: 28, format: 'uint32' },
      ],
    },
  ] as GPUVertexBufferLayout[],
};
