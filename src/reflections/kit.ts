/** Binding helpers for the reflection passes. */
import type { Tex } from '../gpu/textures';

export type Res = Tex | GPUTexture | GPUTextureView | GPUBuffer | GPUSampler;

/** One word per binding: ub uniform, sb read-only storage, sw writable storage, f filterable float, x unfilterable, d
 *  depth, u uint, c cube, fa float array, w:<format> write-only storage texture, wa:<format> the same as an array. */
export function layout(d: GPUDevice, spec: string): GPUBindGroupLayout {
  return d.createBindGroupLayout({
    label: spec,
    entries: spec.split(' ').map((s, binding): GPUBindGroupLayoutEntry => {
      const [k, format] = s.split(':'),
        e = { binding, visibility: GPUShaderStage.COMPUTE };
      if (k === 'ub') return { ...e, buffer: { type: 'uniform' } };
      if (k === 'sb') return { ...e, buffer: { type: 'read-only-storage' } };
      if (k === 'sw') return { ...e, buffer: { type: 'storage' } };
      if (k === 'w') return { ...e, storageTexture: { format: format as GPUTextureFormat } };
      if (k === 'wa')
        return { ...e, storageTexture: { format: format as GPUTextureFormat, viewDimension: '2d-array' } };
      return {
        ...e,
        texture: {
          sampleType: k === 'x' ? 'unfilterable-float' : k === 'd' ? 'depth' : k === 'u' ? 'uint' : 'float',
          viewDimension: k === 'c' ? 'cube' : k === 'fa' ? '2d-array' : '2d',
        },
      };
    }),
  });
}

export const group = (d: GPUDevice, l: GPUBindGroupLayout, ...r: Res[]): GPUBindGroup =>
  d.createBindGroup({
    layout: l,
    entries: r.map((x, binding) => ({
      binding,
      resource:
        x instanceof GPUBuffer ? { buffer: x } : x instanceof GPUTexture ? x.createView() : 'view' in x ? x.view : x,
    })),
  });

export const mipView = (t: GPUTexture, m: number, layer?: number) =>
  t.createView({
    baseMipLevel: m,
    mipLevelCount: 1,
    ...(layer === undefined ? {} : { dimension: '2d' as const, baseArrayLayer: layer, arrayLayerCount: 1 }),
  });
