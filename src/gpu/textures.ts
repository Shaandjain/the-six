import { shader } from './shader';

export interface Tex {
  tex: GPUTexture;
  view: GPUTextureView;
  format: GPUTextureFormat;
  w: number;
  h: number;
}

export const TU = globalThis.GPUTextureUsage ?? ({} as typeof GPUTextureUsage);

export function makeTex(
  d: GPUDevice,
  label: string,
  w: number,
  h: number,
  format: GPUTextureFormat,
  usage: number,
  o: { mips?: number; layers?: number; dim?: GPUTextureDimension; view?: GPUTextureViewDescriptor } = {},
): Tex {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  const tex = d.createTexture({
    label,
    size: [w, h, o.layers ?? 1],
    format,
    usage,
    mipLevelCount: o.mips ?? 1,
    dimension: o.dim ?? '2d',
  });
  return { tex, view: tex.createView(o.view), format, w, h };
}

export const mipCount = (w: number, h: number) => 1 + Math.floor(Math.log2(Math.max(w, h)));

const MIP = /* wgsl */ `
@group(0) @binding(0) var s: sampler; @group(0) @binding(1) var t: texture_2d<f32>;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> O { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(p * 2. - 1., 0., 1.), vec2f(p.x, 1. - p.y)); }
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSample(t, s, i.uv); }`;

const mipPipes = new WeakMap<GPUDevice, Map<string, GPURenderPipeline>>();
const mipSamp = new WeakMap<GPUDevice, GPUSampler>();

/** Box-filter mip chain for every layer of a renderable 2D (array) texture. */
export function genMips(d: GPUDevice, tex: GPUTexture, enc?: GPUCommandEncoder, viewFormat?: GPUTextureFormat) {
  let m = mipPipes.get(d);
  if (!m) mipPipes.set(d, (m = new Map()));
  if (!mipSamp.has(d)) mipSamp.set(d, d.createSampler({ minFilter: 'linear', magFilter: 'linear' }));
  const f = viewFormat ?? tex.format;
  let p = m.get(f);
  if (!p) {
    const s = shader(d, { name: 'mipgen', code: MIP }).module;
    m.set(
      f,
      (p = d.createRenderPipeline({
        layout: 'auto',
        vertex: { module: s },
        fragment: { module: s, targets: [{ format: f }] },
      })),
    );
  }
  const e = enc ?? d.createCommandEncoder();
  for (let l = 0; l < tex.depthOrArrayLayers; l++)
    for (let i = 1; i < tex.mipLevelCount; i++) {
      const v = (k: number) =>
        tex.createView({
          dimension: '2d',
          format: f,
          baseMipLevel: k,
          mipLevelCount: 1,
          baseArrayLayer: l,
          arrayLayerCount: 1,
        });
      const r = e.beginRenderPass({ colorAttachments: [{ view: v(i), loadOp: 'clear', storeOp: 'store' }] });
      r.setPipeline(p);
      r.setBindGroup(
        0,
        d.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: mipSamp.get(d)! },
            { binding: 1, resource: v(i - 1) },
          ],
        }),
      );
      r.draw(3);
      r.end();
    }
  if (!enc) d.queue.submit([e.finish()]);
}

/** Load an image file into one layer of an existing texture. */
export async function uploadImage(d: GPUDevice, url: string, tex: GPUTexture, layer = 0) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
    resizeWidth: tex.width,
    resizeHeight: tex.height,
    resizeQuality: 'high',
  });
  d.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex, origin: [0, 0, layer] }, [tex.width, tex.height]);
  bmp.close();
}
