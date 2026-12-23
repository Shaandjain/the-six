import type { Tex } from '../gpu/textures';

/** Small helpers shared by the post passes: bind groups from one-line specs. */
export const FRAG = 2,
  COMP = 4;

/** 'f' filterable 2D texture | 'u' unfilterable | 'd' depth | '3' filterable 3D | 'w:<format>' write-only 2D storage |
 *  'w3:<format>' 3D | 'ub' uniform | 'sb' storage | 'rb' read-only storage */
export function bgl(d: GPUDevice, visibility: number, spec: string): GPUBindGroupLayout {
  return d.createBindGroupLayout({
    label: spec,
    entries: spec.split(/\s+/).map((s, binding): GPUBindGroupLayoutEntry => {
      const [k, f] = s.split(':'),
        e = { binding, visibility };
      switch (k) {
        case 'f':
          return { ...e, texture: {} };
        case 'u':
          return { ...e, texture: { sampleType: 'unfilterable-float' } };
        case 'd':
          return { ...e, texture: { sampleType: 'depth' } };
        case '3':
          return { ...e, texture: { viewDimension: '3d' } };
        case 'w':
          return { ...e, storageTexture: { format: f as GPUTextureFormat } };
        case 'w3':
          return { ...e, storageTexture: { format: f as GPUTextureFormat, viewDimension: '3d' } };
        case 'ub':
          return { ...e, buffer: { type: 'uniform' } };
        case 'sb':
          return { ...e, buffer: { type: 'storage' } };
        default:
          return { ...e, buffer: { type: 'read-only-storage' } };
      }
    }),
  });
}

export type Res = Tex | GPUTextureView | GPUBuffer;

export const bg = (d: GPUDevice, layout: GPUBindGroupLayout, ...res: Res[]): GPUBindGroup =>
  d.createBindGroup({
    layout,
    entries: res.map((x, binding) => ({
      binding,
      resource: 'view' in x ? x.view : x instanceof GPUBuffer ? { buffer: x } : x,
    })),
  });

/** View of one mip level. */
export const mip = (t: Tex, level: number) => t.tex.createView({ baseMipLevel: level, mipLevelCount: 1 });
