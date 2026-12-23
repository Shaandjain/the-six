/** WebGPU device bring-up. We need WebGPU; there is no WebGL fallback on purpose. */
export interface Gpu {
  adapter: GPUAdapter;
  device: GPUDevice;
  queue: GPUQueue;
  canvas: HTMLCanvasElement;
  ctx: GPUCanvasContext;
  /** 'hdr' = rgba16float extended-range display-p3 canvas, values above 1.0 are brighter than SDR white. */
  output: 'hdr' | 'sdr';
  canvasFormat: GPUTextureFormat;
  has(f: string): boolean;
}

const WANT = [
  'timestamp-query',
  'float32-filterable',
  'float32-blendable',
  'rg11b10ufloat-renderable',
  'texture-formats-tier1',
  'texture-formats-tier2',
  'depth-clip-control',
  'indirect-first-instance',
  'shader-f16',
  'subgroups',
  'texture-compression-bc',
  'texture-compression-astc',
  'bgra8unorm-storage',
  'dual-source-blending',
  'primitive-index',
  'clip-distances',
] as const;

const LIMITS = [
  'maxTextureDimension2D',
  'maxTextureArrayLayers',
  'maxBufferSize',
  'maxStorageBufferBindingSize',
  'maxStorageBuffersPerShaderStage',
  'maxSampledTexturesPerShaderStage',
  'maxStorageTexturesPerShaderStage',
  'maxColorAttachmentBytesPerSample',
  'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX',
  'maxComputeWorkgroupSizeY',
  'maxInterStageShaderVariables',
  'maxVertexAttributes',
  'maxStorageBuffersInVertexStage',
  'maxStorageBuffersInFragmentStage',
  'maxStorageTexturesInFragmentStage',
  'maxStorageTexturesInVertexStage',
  'maxBindingsPerBindGroup',
  'maxImmediateSize',
] as const;

export class WebGPUUnavailable extends Error {}

export async function createGpu(canvas: HTMLCanvasElement, opts: { hdr?: 'auto' | 'on' | 'off' } = {}): Promise<Gpu> {
  if (!navigator.gpu) throw new WebGPUUnavailable('This browser has no WebGPU.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new WebGPUUnavailable('No WebGPU adapter was offered by the browser.');
  const need = [
    'float32-filterable',
    'rg11b10ufloat-renderable',
    'texture-formats-tier1',
    'indirect-first-instance',
    'depth-clip-control',
  ];
  const missing = need.filter(f => !adapter.features.has(f as GPUFeatureName));
  if (missing.length) throw new WebGPUUnavailable('This GPU or browser is missing: ' + missing.join(', '));
  const requiredLimits: Record<string, number> = {};
  for (const l of LIMITS) {
    const v = (adapter.limits as any)[l];
    if (typeof v === 'number') requiredLimits[l] = v;
  }
  const device = await adapter.requestDevice({
    requiredFeatures: WANT.filter(f => adapter.features.has(f as GPUFeatureName)) as GPUFeatureName[],
    requiredLimits,
  });
  let shown = 0;
  device.addEventListener('uncapturederror', e => {
    if (shown++ < 24) console.error('[webgpu] ' + e.error.message);
    (window as any).__gpuErrors = ((window as any).__gpuErrors ?? 0) + 1;
  });
  device.lost.then(i => {
    if (i.reason !== 'destroyed') {
      console.error('[webgpu] device lost: ' + i.message);
      window.dispatchEvent(new CustomEvent('gpu-lost', { detail: i.message }));
    }
  });

  const ctx = canvas.getContext('webgpu') as GPUCanvasContext;
  const wantHdr = opts.hdr === 'on' || (opts.hdr !== 'off' && matchMedia('(dynamic-range: high)').matches);
  const gpu: Gpu = {
    adapter,
    device,
    queue: device.queue,
    canvas,
    ctx,
    output: 'sdr',
    canvasFormat: 'bgra8unorm',
    has: f => device.features.has(f as GPUFeatureName),
  };
  configureCanvas(gpu, wantHdr);
  return gpu;
}

export function configureCanvas(gpu: Gpu, hdr: boolean) {
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
  if (hdr) {
    gpu.ctx.configure({
      device: gpu.device,
      format: 'rgba16float',
      colorSpace: 'display-p3',
      toneMapping: { mode: 'extended' },
      usage,
      alphaMode: 'opaque',
    });
    gpu.output = 'hdr';
    gpu.canvasFormat = 'rgba16float';
  } else {
    const f = navigator.gpu.getPreferredCanvasFormat();
    gpu.ctx.configure({ device: gpu.device, format: f, colorSpace: 'srgb', usage, alphaMode: 'opaque' });
    gpu.output = 'sdr';
    gpu.canvasFormat = f;
  }
}
