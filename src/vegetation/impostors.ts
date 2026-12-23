import { shader } from '../gpu/shader';
import { genMips, TU } from '../gpu/textures';
import type { Renderer } from '../render/renderer';
import type { Plants } from './plants';
import { bc5Array, type Atlas, type Encoder } from './textures';

const VIEWS = 6,
  FRAME = 96,
  SIZE = VIEWS * FRAME,
  MIPS = 5,
  A = 256;

/** Every plant model seen from 36 directions, one texture layer per model: coverage of leaves and wood, normal, depth
 *  and ambient visibility (about 1 MB per model). Baked once on the GPU while loading. */
export class Impostors {
  readonly cov: GPUTexture;
  readonly nrm: GPUTexture;
  readonly aux: GPUTexture;
  readonly bytes: number;

  private constructor(d: GPUDevice, n: number) {
    this.cov = bc5Array(d, 'veg-imp-cov', SIZE, n, MIPS);
    this.nrm = bc5Array(d, 'veg-imp-nrm', SIZE, n, MIPS);
    this.aux = bc5Array(d, 'veg-imp-aux', SIZE / 2, n, MIPS - 1);
    this.bytes = SIZE * SIZE * n * 3;
  }

  static async bake(r: Renderer, plants: Plants, atlas: Atlas, enc: Encoder, samp: GPUSampler): Promise<Impostors> {
    const d = r.gpu.device,
      V = GPUShaderStage.VERTEX,
      F = GPUShaderStage.FRAGMENT,
      out = new Impostors(d, plants.models),
      s = shader(d, '/src/vegetation/bake.wgsl'),
      b = plants.buf;
    const ro = (binding: number, visibility: number = V): GPUBindGroupLayoutEntry => ({
        binding,
        visibility,
        buffer: { type: 'read-only-storage' },
      }),
      tx = (binding: number): GPUBindGroupLayoutEntry => ({
        binding,
        visibility: F,
        texture: { viewDimension: '2d-array' },
      });
    const layout = d.createBindGroupLayout({
      label: 'veg-bake',
      entries: [
        { binding: 0, visibility: V | F, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } },
        ro(1, V | F),
        ro(2),
        ro(3),
        ro(4),
        ro(5),
        ro(6),
        ro(7, V | F),
        tx(8),
        tx(9),
        tx(10),
        { binding: 11, visibility: F, sampler: {} },
      ],
    });
    const pl = d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), layout] }),
      W = GPUColorWrite,
      solid = (part: string) => part === 'Wood' || part === 'Leaf',
      over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src' };
    const mk = (part: string, mask: number, vs = part) =>
      d.createRenderPipelineAsync({
        label: 'veg-bake-' + part,
        layout: pl,
        vertex: { module: s.module, entryPoint: 'vs' + vs },
        fragment: {
          module: s.module,
          entryPoint: 'fs' + part,
          targets: [
            { format: 'rgba8unorm', writeMask: mask, blend: part === 'Twig' ? { color: over, alpha: {} } : undefined },
            { format: 'rgba8unorm', writeMask: part === 'Twig' ? 0 : W.ALL },
          ],
        },
        primitive: { topology: part === 'Back' ? 'triangle-strip' : 'triangle-list' },
        depthStencil: {
          format: 'depth32float',
          depthCompare: solid(part) ? 'less' : 'always',
          depthWriteEnabled: solid(part),
        },
      });
    // leaves keep the wood coverage below them: bare trees need the branches that a full crown hides
    const [back, wood, leaf, twig] = await Promise.all([
      mk('Back', W.ALL),
      mk('Wood', W.ALL),
      mk('Leaf', W.RED | W.BLUE | W.ALPHA),
      mk('Twig', W.GREEN, 'Leaf'),
    ]);
    const src = [0, 1].map(i =>
        d.createTexture({
          label: 'veg-bake' + i,
          size: [SIZE * 2, SIZE * 2],
          format: 'rgba8unorm',
          mipLevelCount: MIPS + 1,
          usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
        }),
      ),
      depth = d.createTexture({
        label: 'veg-bake-depth',
        size: [SIZE * 2, SIZE * 2],
        format: 'depth32float',
        usage: TU.RENDER_ATTACHMENT,
      });
    const T = plants.types.slice(0, plants.models),
      SIDES = 4,
      tube = plants.tube[2],
      u = new Uint32Array((T.length * 2 * A) / 4),
      ubo = d.createBuffer({
        label: 'veg-bake',
        size: u.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
    T.forEach((t, i) => {
      u.set([i, ...t.woodSets[0], SIDES], (i * 2 * A) / 4);
      u.set([i, ...t.cardSets[0], 0], ((i * 2 + 1) * A) / 4);
    });
    d.queue.writeBuffer(ubo, 0, u);
    const arr = (binding: number, t: GPUTexture): GPUBindGroupEntry => ({
        binding,
        resource: t.createView({ dimension: '2d-array' }),
      }),
      bg = d.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: ubo, size: 16 } },
          ...[b.types, b.cclu, b.cards, b.wclu, b.segs, b.nodes, b.species].map((buffer, i) => ({
            binding: i + 1,
            resource: { buffer },
          })),
          arr(8, atlas.cov),
          arr(9, atlas.nrm),
          arr(10, atlas.aux),
          { binding: 11, resource: samp },
        ],
      });
    for (let i = 0; i < T.length; i++) {
      const ce = d.createCommandEncoder({ label: 'veg-bake' }),
        rp = ce.beginRenderPass({
          colorAttachments: src.map(t => ({
            view: t.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
            loadOp: 'clear' as const,
            storeOp: 'store' as const,
          })),
          depthStencilAttachment: {
            view: depth.createView(),
            depthClearValue: 1,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
          },
        });
      rp.setBindGroup(0, r.globals.group(s.uses));
      rp.setIndexBuffer(plants.index, 'uint16');
      rp.setBindGroup(1, bg, [i * 2 * A]);
      rp.setPipeline(back);
      rp.draw(4, VIEWS * VIEWS);
      rp.setPipeline(wood);
      rp.drawIndexed(tube.count, VIEWS * VIEWS * T[i].woodSets[0][1], tube.first);
      rp.setBindGroup(1, bg, [(i * 2 + 1) * A]);
      rp.setPipeline(leaf);
      rp.drawIndexed(plants.quad.count, VIEWS * VIEWS * T[i].cardSets[0][1], plants.quad.first);
      rp.setPipeline(twig);
      rp.drawIndexed(plants.quad.count, VIEWS * VIEWS * T[i].cardSets[0][1], plants.quad.first);
      rp.end();
      for (const t of src) genMips(d, t, ce);
      d.queue.submit([ce.finish()]);
      enc.run(src[0], src[1], i, [
        { tex: out.cov, ch: [0, 1], shift: 1 },
        { tex: out.nrm, ch: [2, 3], shift: 1 },
        { tex: out.aux, ch: [4, 5], shift: 2 },
      ]);
      if (i % 6 === 5) await d.queue.onSubmittedWorkDone();
    }
    await d.queue.onSubmittedWorkDone();
    for (const t of [...src, depth]) t.destroy();
    ubo.destroy();
    return out;
  }
}
