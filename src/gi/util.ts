/** Small binding helpers shared by the GI passes. */
const C = GPUShaderStage.COMPUTE;
type E = Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>;

/** One word per binding: u uniform, u+ uniform with dynamic offset, r read-only buffer, w writable buffer, t filterable
 *  float texture, x unfilterable, d depth, i uint, ta/xa/ia the same as arrays, t3 3D, s:fmt / sa:fmt / s3:fmt
 *  write-only storage texture (2D, array, 3D). */
const entry = (w: string): E => {
  const [k, f] = w.split(':'),
    dim = k.endsWith('3') ? '3d' : k.length > 1 && k.endsWith('a') ? '2d-array' : '2d';
  if (k === 'u') return { buffer: { type: 'uniform' } };
  if (k === 'u+') return { buffer: { type: 'uniform', hasDynamicOffset: true } };
  if (k === 'r') return { buffer: { type: 'read-only-storage' } };
  if (k === 'w') return { buffer: { type: 'storage' } };
  if (k[0] === 's') return { storageTexture: { format: f as GPUTextureFormat, viewDimension: dim } };
  return {
    texture: {
      viewDimension: dim,
      sampleType: ({ t: 'float', x: 'unfilterable-float', d: 'depth', i: 'uint' } as const)[k[0] as 't'],
    },
  };
};

export const layout = (d: GPUDevice, spec: string, visibility: number = C) =>
  d.createBindGroupLayout({
    label: spec,
    entries: spec.split(' ').map((w, binding) => ({ binding, visibility, ...entry(w) })),
  });

export const group = (d: GPUDevice, l: GPUBindGroupLayout, ...r: (GPUBindingResource | GPUTexture)[]) =>
  d.createBindGroup({
    layout: l,
    entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUTexture ? x.createView() : x })),
  });

/** 2D view of one layer and one mip. */
export const slice = (t: GPUTexture, layer = 0, mip = 0) =>
  t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });

/** Many small uniform blocks in one buffer, addressed with dynamic offsets. */
export class Blocks {
  readonly buf: GPUBuffer;
  readonly f: Float32Array<ArrayBuffer>;
  readonly u: Uint32Array<ArrayBuffer>;
  private n = 0;

  constructor(
    private d: GPUDevice,
    readonly count: number,
    readonly bytes: number,
    label: string,
  ) {
    this.buf = d.createBuffer({ label, size: 256 * count, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.f = new Float32Array(64 * count);
    this.u = new Uint32Array(this.f.buffer);
  }

  get binding(): GPUBufferBinding {
    return { buffer: this.buf, size: this.bytes };
  }

  reset() {
    this.n = 0;
  }

  /** Append one block, returns its dynamic offset. */
  push(...v: number[]) {
    if (this.n >= this.count) throw new Error('uniform blocks exhausted');
    this.f.set(v, this.n * 64);
    return this.n++ * 256;
  }

  flush() {
    if (this.n) this.d.queue.writeBuffer(this.buf, 0, this.f, 0, this.n * 64);
  }
}
