/** Binding helpers of the effects module. */
type E = Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>;

/** One word per binding: u uniform, r / w buffer read / read-write, t filterable texture, x unfilterable, d depth, t3
 *  3D, s2:format / s3:format written texture, p sampler. */
const entry = (w: string): E => {
  const [k, f] = w.split(':'),
    dim = k.endsWith('3') ? '3d' : '2d';
  if (k === 'u') return { buffer: { type: 'uniform' } };
  if (k === 'r') return { buffer: { type: 'read-only-storage' } };
  if (k === 'w') return { buffer: { type: 'storage' } };
  if (k === 'p') return { sampler: { type: 'filtering' } };
  if (k[0] === 's') return { storageTexture: { format: f as GPUTextureFormat, viewDimension: dim } };
  return {
    texture: { viewDimension: dim, sampleType: k[0] === 'd' ? 'depth' : k[0] === 'x' ? 'unfilterable-float' : 'float' },
  };
};

export const layout = (d: GPUDevice, spec: string, visibility: number) =>
  d.createBindGroupLayout({
    label: 'fx:' + spec,
    entries: spec.split(' ').map((w, binding) => ({ binding, visibility, ...entry(w) })),
  });

export const group = (d: GPUDevice, l: GPUBindGroupLayout, ...r: (GPUBuffer | GPUTextureView | GPUSampler)[]) =>
  d.createBindGroup({
    layout: l,
    entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
  });

/** premultiplied over; hdr.a is what is still visible of the opaque scene */
export const OVER: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' },
};

export const rgba = (r: number, g: number, b: number, a = 1) =>
  ((Math.round(a * 255) << 24) | (Math.round(b * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(r * 255)) >>> 0;
