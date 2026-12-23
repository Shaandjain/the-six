/** What the compute passes of the sky bind, in one place. */
const visibility = globalThis.GPUShaderStage?.COMPUTE;
export const HDR = 'rgba16float' as const;
export const uniform = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: {} });

export const sampled = (binding: number, viewDimension: GPUTextureViewDimension = '2d'): GPUBindGroupLayoutEntry => ({
  binding,
  visibility,
  texture: { viewDimension },
});

export const store = (
  binding: number,
  viewDimension: GPUTextureViewDimension = '2d',
  format: GPUTextureFormat = HDR,
): GPUBindGroupLayoutEntry => ({
  binding,
  visibility,
  storageTexture: { access: 'write-only', format, viewDimension },
});

export const layout = (d: GPUDevice, ...entries: GPUBindGroupLayoutEntry[]) => d.createBindGroupLayout({ entries });

/** resources in the order of their binding numbers */
export const bind = (d: GPUDevice, layout: GPUBindGroupLayout, ...r: GPUBindingResource[]) =>
  d.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });

/** a compute shader and the globals it asked for, as `r.compute` returns it */
export type Shader = { pipe?: GPUComputePipeline; uses: Set<string> };
