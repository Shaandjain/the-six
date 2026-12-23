import { TU } from '../gpu/textures';
import type { Renderer } from '../render/renderer';
import { LAYERS, type AtlasEntry } from './species';

/** One compressed output of the encoder: which two source channels (0..3 = first image, 4..7 = second), at which size
 *  reduction, with which gain per mip. */
export interface EncodeOut {
  tex: GPUTexture;
  ch: [number, number];
  shift: number;
  gain?: (level: number) => [number, number];
}

const align = (x: number, a: number) => Math.ceil(x / a) * a;

/** GPU BC5 encoder: whole mip chains from two rgba8 source textures into layers of compressed arrays. */
export class Encoder {
  private layout: GPUBindGroupLayout;
  private pipe;
  private ubo: GPUBuffer;
  private dst: GPUBuffer;
  private n = 0;

  constructor(
    private r: Renderer,
    bytes: number,
  ) {
    const d = r.gpu.device,
      C = GPUShaderStage.COMPUTE;
    if (!r.gpu.has('texture-compression-bc')) throw new Error('vegetation needs BC texture compression');
    this.layout = d.createBindGroupLayout({
      label: 'veg-encode',
      entries: [
        { binding: 0, visibility: C, texture: {} },
        { binding: 1, visibility: C, texture: {} },
        { binding: 2, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 48 } },
        { binding: 3, visibility: C, buffer: { type: 'storage' } },
      ],
    });
    this.pipe = r.compute('/src/vegetation/encode.wgsl', [this.layout]);
    this.ubo = d.createBuffer({
      label: 'veg-encode',
      size: 256 * 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.dst = d.createBuffer({
      label: 'veg-blocks',
      size: bytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
  }

  get ready() {
    return !!this.pipe.pipe;
  }

  /** A and B need full mip chains. Records into its own command buffer, because every call reuses the same block
   *  buffer. */
  run(A: GPUTexture, B: GPUTexture, layer: number, outs: EncodeOut[]) {
    const d = this.r.gpu.device,
      enc = d.createCommandEncoder({ label: 'veg-encode' }),
      jobs: { o: EncodeOut; m: number; first: number; bpr: number; w: number; h: number }[] = [],
      u = new ArrayBuffer(256 * 64),
      U = new Uint32Array(u),
      F = new Float32Array(u);
    let at = 0;
    for (const o of outs)
      for (let m = 0; m < o.tex.mipLevelCount; m++) {
        const w = Math.max(1, (o.tex.width >> m) / 4),
          h = Math.max(1, (o.tex.height >> m) / 4),
          bpr = align(w * 16, 256),
          k = jobs.length * 64,
          g = o.gain?.(m) ?? [1, 1];
        U.set([o.ch[0], o.ch[1], m + o.shift, at / 4, bpr / 4, w, h, 0], k);
        F.set(g, k + 8);
        jobs.push({ o, m, first: at, bpr, w, h });
        at += bpr * h;
      }
    d.queue.writeBuffer(this.ubo, 0, u, 0, jobs.length * 256);
    const bg = d.createBindGroup({
        layout: this.layout,
        entries: [
          { binding: 0, resource: A.createView() },
          { binding: 1, resource: B.createView() },
          { binding: 2, resource: { buffer: this.ubo, size: 48 } },
          { binding: 3, resource: { buffer: this.dst } },
        ],
      }),
      cp = enc.beginComputePass({ label: 'veg-encode' });
    cp.setPipeline(this.pipe.pipe!);
    cp.setBindGroup(0, this.r.globals.group(this.pipe.uses));
    jobs.forEach((j, i) => {
      cp.setBindGroup(1, bg, [i * 256]);
      cp.dispatchWorkgroups(Math.ceil(j.w / 8), Math.ceil(j.h / 8));
    });
    cp.end();
    for (const j of jobs)
      enc.copyBufferToTexture(
        { buffer: this.dst, offset: j.first, bytesPerRow: j.bpr, rowsPerImage: j.h },
        { texture: j.o.tex, mipLevel: j.m, origin: [0, 0, layer] },
        [j.w * 4, j.h * 4],
      );
    d.queue.submit([enc.finish()]);
    this.n++;
  }
}

export const bc5Array = (d: GPUDevice, label: string, size: number, layers: number, mips = Math.log2(size) - 1) =>
  d.createTexture({
    label,
    size: [size, size, layers],
    format: 'bc5-rg-unorm',
    mipLevelCount: mips,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });

export interface Atlas {
  meta: Record<string, AtlasEntry>;
  cov: GPUTexture;
  nrm: GPUTexture;
  aux: GPUTexture;
}

const SIZE = 1024;

/** Leaf cards painted by tools/vegetation/leaves.py -> cov (leaf coverage, leaf id), nrm (normal xy), aux at half size
 *  (shade, twig coverage) */
export async function loadAtlas(r: Renderer, enc: Encoder): Promise<Atlas> {
  const d = r.gpu.device,
    meta: Record<string, AtlasEntry> = await (await fetch('/veg/atlas.json')).json(),
    n = LAYERS.length;
  const cov = bc5Array(d, 'veg-cov', SIZE, n),
    nrm = bc5Array(d, 'veg-nrm', SIZE, n),
    aux = bc5Array(d, 'veg-aux', SIZE / 2, n),
    mips = Math.log2(SIZE) + 1;
  const src = [0, 1].map(i =>
    d.createTexture({
      label: 'veg-src' + i,
      size: [SIZE, SIZE],
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
    }),
  );
  const img = async (name: string) => {
    const q = await fetch(`/veg/${name}.webp`);
    if (!q.ok) return null;
    return createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };
  const layout = d.createBindGroupLayout({
      label: 'veg-leafmip',
      entries: [0, 1].map(binding => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} })),
    }),
    mip = r.fullscreen('/src/vegetation/leafmip.wgsl', layout, ['rgba8unorm', 'rgba8unorm']);
  const chain = Array.from({ length: mips }, (_, m) =>
      src.map(t => t.createView({ baseMipLevel: m, mipLevelCount: 1 })),
    ),
    groups = chain.map(v =>
      d.createBindGroup({ layout, entries: v.map((resource, binding) => ({ binding, resource })) }),
    );
  const shrink = () => {
    const ce = d.createCommandEncoder({ label: 'veg-leafmip' });
    for (let m = 1; m < mips; m++) {
      const rp = ce.beginRenderPass({
        colorAttachments: chain[m].map(view => ({ view, loadOp: 'clear' as const, storeOp: 'store' as const })),
      });
      rp.setPipeline(mip.pipe!);
      rp.setBindGroup(0, r.globals.group(mip.uses));
      rp.setBindGroup(1, groups[m - 1]);
      rp.draw(3);
      rp.end();
    }
    d.queue.submit([ce.finish()]);
  };
  const todo = LAYERS.map((name, layer) => ({ name, layer })).filter(x => meta[x.name]),
    load = todo.map(x => Promise.all([img(x.name + '_a'), img(x.name + '_b')]));
  while (!enc.ready || !mip.pipe) await new Promise(q => setTimeout(q, 10));
  for (let k = 0; k < todo.length; k++) {
    const pair = await load[k],
      M = meta[todo[k].name];
    if (!pair[0] || !pair[1]) continue;
    pair.forEach((b, i) => {
      d.queue.copyExternalImageToTexture({ source: b! }, { texture: src[i] }, [SIZE, SIZE]);
      b!.close();
    });
    shrink();
    enc.run(src[0], src[1], todo[k].layer, [
      { tex: cov, ch: [0, 1], shift: 0, gain: m => [m ? M.leafGain[m] : 1, 1] },
      { tex: nrm, ch: [4, 5], shift: 0 },
      { tex: aux, ch: [2, 6], shift: 1, gain: m => [1, M.twigGain[m + 1]] },
    ]);
  }
  await d.queue.onSubmittedWorkDone();
  src.forEach(t => t.destroy());
  return { meta, cov, nrm, aux };
}
