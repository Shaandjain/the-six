import type { Renderer } from '../render/renderer';

const MAX = 4096,
  WORDS = 12;

/** Bare lamps seen from afar: camera-facing dots that never get thinner than a pixel and keep their energy. Drawn
 *  additively after the transparent surfaces. */
export function createSparks(r: Renderer, state: GPUBuffer) {
  const d = r.gpu.device,
    V = GPUShaderStage.VERTEX,
    buf = d.createBuffer({
      label: 'lm-sparks',
      size: MAX * WORDS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  let n = 0;
  const layout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: V, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: V, buffer: { type: 'uniform' } },
      ],
    }),
    bg = d.createBindGroup({
      layout,
      entries: [buf, state].map((b, binding) => ({ binding, resource: { buffer: b } })),
    });
  const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' },
    p = r.fullscreen(
      '/src/landmarks/sparks.wgsl',
      layout,
      [{ format: 'rgba16float', blend: { color: add, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }],
      {},
      { depth: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: false } },
    );
  r.install({
    name: 'landmark-sparks',
    stage: 'transparent',
    order: 8,
    record: (enc, _, prof) => {
      if (!n || !p.pipe) return;
      const T = r.targets;
      const rp = enc.beginRenderPass({
        label: 'landmark-sparks',
        colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: T.depth.view, depthReadOnly: true },
        ...prof.ts('sparks'),
      });
      rp.setPipeline(p.pipe);
      rp.setBindGroup(0, r.globals.group(p.uses));
      rp.setBindGroup(1, bg);
      rp.draw(6, n);
      rp.end();
    },
  });
  return {
    /** rows of 12 words as written by Landmark.save(); word 8 = pack-local channel */
    add(sp: Float32Array, ch: number[]) {
      const f = sp.slice(),
        u = new Uint32Array(f.buffer),
        k = Math.min(f.length / WORDS, MAX - n);
      for (let i = 0; i < k; i++) u[i * WORDS + 8] = ch[u[i * WORDS + 8]];
      d.queue.writeBuffer(buf, n * WORDS * 4, f, 0, k * WORDS);
      n += k;
    },
  };
}
