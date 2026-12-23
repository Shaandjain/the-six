import { shader } from '../gpu/shader';
import { MAT } from '../materials/table';
import type { Renderer } from '../render/renderer';
import { VTX } from '../render/structs';
import type { StaticMesh } from '../render/statics';
import type { Plants } from './plants';
import { LAYERS } from './species';
import type { Atlas } from './textures';

const SIZE = 1024,
  SPAN = [128, 512],
  STEP = [8, 32],
  LITTER = 512;

/** patches per list: grass near to far, then fallen leaves near to far */
const CAP = [1024, 512, 512, 512, 256, 256, 512],
  BLADES = 512,
  LEAVES = 128;

/** plants that share a cell, in the instance buffer of the module */
export interface Grove {
  first: number;
  count: number;
  min: ArrayLike<number>;
  max: ArrayLike<number>;
}

/** Lawns, wild grass and fallen leaves: keeps a map of the ground around the camera (height, grass, curb distance,
 *  dropped leaves), picks patches with a compute pass and draws them with two surfaces. */
export class GroundCover {
  /** density, 0 = off */
  grass = 1;
  leaves = 1;
  readonly map: GPUTexture;
  readonly bytes: number;
  readonly info: GPUBuffer;
  readonly mapView: GPUTextureView;
  private litter: GPUTexture;
  private crown: GPUTexture;
  private depth: GPUTexture;
  private rects: GPUBuffer;
  private patches: GPUBuffer;
  private args: GPUBuffer;
  private args0: GPUBuffer;
  private index: GPUBuffer;
  private mapLayout: GPUBindGroupLayout;
  private mapGroup!: GPUBindGroup;
  private ground?: GPURenderPipeline;
  private drop?: GPURenderPipeline;
  private uses: Set<string>;
  private pick;
  private pickLayout: GPUBindGroupLayout;
  private pickGroup: GPUBindGroup;

  private at: [number, number][] = [
    [1e9, 1e9],
    [1e9, 1e9],
  ];

  private seen = new WeakMap<StaticMesh, number>();
  private ids = 0;
  private key = ['', ''];
  private I = new Float32Array(12);
  private tick = 0;
  private litterKey = '';
  private inst?: GPUBuffer;

  constructor(
    private r: Renderer,
    private plants: Plants,
    atlas: Atlas,
    samp: GPUSampler,
    viewBuf: GPUBuffer,
    private trees: () => { inst: GPUBuffer; cells: Grove[]; version: number },
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      V = GPUShaderStage.VERTEX,
      F = GPUShaderStage.FRAGMENT,
      C = GPUShaderStage.COMPUTE,
      T = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.map = d.createTexture({ label: 'veg-ground', size: [SIZE, SIZE, 2], format: 'rgba16float', usage: T });
    this.litter = d.createTexture({ label: 'veg-litter', size: [LITTER, LITTER], format: 'rgba16float', usage: T });
    this.crown = d.createTexture({ label: 'veg-crowns', size: [LITTER, LITTER], format: 'r8unorm', usage: T });
    this.depth = d.createTexture({
      label: 'veg-ground-z',
      size: [SIZE, SIZE],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.mapView = this.map.createView({ dimension: '2d-array' });
    this.rects = d.createBuffer({ label: 'veg-rects', size: 512, usage: B.UNIFORM | B.COPY_DST });
    this.info = d.createBuffer({ label: 'veg-ground-info', size: 48, usage: B.UNIFORM | B.COPY_DST });
    this.patches = d.createBuffer({ label: 'veg-patches', size: CAP.reduce((a, b) => a + b) * 8, usage: B.STORAGE });
    this.args = d.createBuffer({
      label: 'veg-patch-args',
      size: CAP.length * 20,
      usage: B.STORAGE | B.INDIRECT | B.COPY_DST,
    });
    this.args0 = d.createBuffer({ label: 'veg-patch-args0', size: CAP.length * 20, usage: B.COPY_SRC | B.COPY_DST });
    // index patterns: a patch is one instance of 512 blades (7, 5 or 3 vertices, numbered blade << 3 | corner) or 128
    // leaves (4 vertices)
    const I: number[] = [],
      pat = (n: number, shift: number, tris: number[]) => {
        const first = I.length;
        for (let k = 0; k < n; k++) for (const j of tris) I.push((k << shift) | j);
        return [I.length - first, first];
      };
    const blade = [
        pat(BLADES, 3, [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]),
        pat(BLADES, 3, [0, 1, 2, 2, 1, 3, 2, 3, 6]),
        pat(BLADES, 3, [0, 1, 6]),
      ],
      leaf = pat(LEAVES, 2, [0, 1, 2, 2, 1, 3]),
      P = [blade[0], blade[1], blade[2], blade[2], leaf, leaf, leaf],
      a0 = new Uint32Array(CAP.length * 5);
    let at = 0;
    CAP.forEach((n, i) => {
      a0.set([P[i][0], 0, P[i][1], 0, at], i * 5);
      at += n;
    });
    d.queue.writeBuffer(this.args0, 0, a0);
    const u = new Uint16Array(I.length + (I.length & 1));
    u.set(I);
    this.index = d.createBuffer({ label: 'veg-patch-index', size: u.byteLength, usage: B.INDEX | B.COPY_DST });
    d.queue.writeBuffer(this.index, 0, u);
    this.bytes = SIZE * SIZE * 20 + LITTER * LITTER * 9;

    const ro = (binding: number, visibility: number): GPUBindGroupLayoutEntry => ({
        binding,
        visibility,
        buffer: { type: 'read-only-storage' },
      }),
      tx = (
        binding: number,
        visibility: number,
        viewDimension: GPUTextureViewDimension = '2d',
      ): GPUBindGroupLayoutEntry => ({ binding, visibility, texture: { viewDimension } }),
      ub = (binding: number, visibility: number, dyn = false): GPUBindGroupLayoutEntry => ({
        binding,
        visibility,
        buffer: { type: 'uniform', hasDynamicOffset: dyn },
      });
    const buf = (binding: number, buffer: GPUBuffer, size?: number): GPUBindGroupEntry => ({
        binding,
        resource: { buffer, size },
      }),
      view = (binding: number, resource: GPUTextureView): GPUBindGroupEntry => ({ binding, resource }),
      arr = (t: GPUTexture) => t.createView({ dimension: '2d-array' }),
      litter = this.litter.createView(),
      crown = this.crown.createView();
    const s = shader(d, '/src/vegetation/groundmap.wgsl', {
      MAT_GRASS: `${MAT.grass}u`,
      MAT_SOIL: `${MAT.soil}u`,
      MAT_ROAD_LAST: `${MAT.concrete_road}u`,
    });
    this.uses = s.uses;
    this.mapLayout = d.createBindGroupLayout({
      label: 'veg-map',
      entries: [ub(0, V, true), ro(1, V), ro(2, V), ro(3, V)],
    });
    const layout = d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), this.mapLayout] }),
      add: GPUBlendState = {
        color: { srcFactor: 'one', dstFactor: 'one' },
        alpha: { srcFactor: 'one', dstFactor: 'one' },
      };
    void r.track(
      Promise.all([
        d
          .createRenderPipelineAsync({
            label: 'veg-ground',
            layout,
            vertex: { module: s.module, entryPoint: 'vsGround', buffers: VTX.world },
            fragment: { module: s.module, entryPoint: 'fsGround', targets: [{ format: 'rgba16float' }] },
            depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
          })
          .then(p => {
            this.ground = p;
          }),
        d
          .createRenderPipelineAsync({
            label: 'veg-litter',
            layout,
            vertex: { module: s.module, entryPoint: 'vsLitter' },
            fragment: {
              module: s.module,
              entryPoint: 'fsLitter',
              targets: [
                { format: 'rgba16float', blend: add },
                { format: 'r8unorm', blend: add },
              ],
            },
            primitive: { topology: 'triangle-strip' },
          })
          .then(p => {
            this.drop = p;
          }),
      ]),
    );
    this.pickLayout = d.createBindGroupLayout({
      label: 'veg-pick',
      entries: [
        ub(0, C),
        ub(1, C),
        tx(2, C, '2d-array'),
        tx(3, C),
        { binding: 4, visibility: C, buffer: { type: 'storage' } },
        { binding: 5, visibility: C, buffer: { type: 'storage' } },
      ],
    });
    this.pick = r.compute('/src/vegetation/scatter.wgsl', [this.pickLayout], {
      CAPACITY: `array<u32, 7>(${CAP.map(n => n + 'u').join(', ')})`,
    });
    this.pickGroup = d.createBindGroup({
      layout: this.pickLayout,
      entries: [
        buf(0, viewBuf, 112),
        buf(1, this.info),
        view(2, this.mapView),
        view(3, litter),
        buf(4, this.patches),
        buf(5, this.args),
      ],
    });
    const gl = d.createBindGroupLayout({
        label: 'veg-grass',
        entries: [ub(0, V), tx(1, V, '2d-array'), tx(2, V), ro(3, V)],
      }),
      gg = d.createBindGroup({
        layout: gl,
        entries: [buf(0, this.info), view(1, this.mapView), view(2, crown), buf(3, this.patches)],
      });
    const ll = d.createBindGroupLayout({
        label: 'veg-fallen',
        entries: [
          ub(0, V),
          tx(1, V, '2d-array'),
          tx(2, V),
          ro(3, V),
          tx(4, F, '2d-array'),
          tx(5, F, '2d-array'),
          tx(6, F, '2d-array'),
          { binding: 7, visibility: F, sampler: {} },
        ],
      }),
      lg = d.createBindGroup({
        layout: ll,
        entries: [
          buf(0, this.info),
          view(1, this.mapView),
          view(2, litter),
          buf(3, this.patches),
          view(4, arr(atlas.cov)),
          view(5, arr(atlas.nrm)),
          view(6, arr(atlas.aux)),
          { binding: 7, resource: samp },
        ],
      });
    const draw = (from: number, to: number) => (rp: GPURenderPassEncoder) => {
      rp.setIndexBuffer(this.index, 'uint16');
      for (let i = from; i < to; i++) rp.drawIndexedIndirect(this.args, i * 20);
      r.stats.drawCalls += to - from;
    };
    r.surfaces.register({
      name: 'veg_grass',
      code: '/src/vegetation/grass.surface.wgsl',
      vertex: [],
      cull: 'none',
      passes: ['gbuffer'],
      order: 25,
      group3: { layout: gl, group: () => gg },
      custom: draw(0, 4),
    });
    r.surfaces.register({
      name: 'veg_litter',
      code: '/src/vegetation/litter.surface.wgsl',
      vertex: [],
      cull: 'none',
      alphaTest: true,
      passes: ['gbuffer'],
      order: 35,
      defines: { LITTER_LAYER: LAYERS.indexOf('litter') },
      group3: { layout: ll, group: () => lg },
      custom: draw(4, 7),
    });
  }

  private overlap(l: number, min: ArrayLike<number>, max: ArrayLike<number>) {
    const [x, z] = this.at[l],
      s = SPAN[l];
    return max[0] >= x && min[0] <= x + s && max[2] >= z && min[2] <= z + s;
  }

  /** Redraws the parts of the map that are out of date: the camera moved on, tiles or trees came and went, the season
   *  changed. */
  refresh(enc: GPUCommandEncoder) {
    enc.copyBufferToBuffer(this.args0, 0, this.args, 0, this.args.size);
    const r = this.r,
      cam = r.camera.pos,
      q = r.gpu.queue,
      trees = this.trees();
    if (!this.ground || !this.drop) return;
    this.tick++;
    if (this.inst !== trees.inst) {
      this.inst = trees.inst;
      const b = this.plants.buf;
      this.mapGroup = r.gpu.device.createBindGroup({
        layout: this.mapLayout,
        entries: [
          { binding: 0, resource: { buffer: this.rects, size: 16 } },
          ...[trees.inst, b.types, b.species].map((buffer, i) => ({ binding: i + 1, resource: { buffer } })),
        ],
      });
    }
    for (let l = 0; l < 2; l++) {
      const s = SPAN[l],
        mid = this.at[l].map(v => v + s / 2),
        moved = Math.max(Math.abs(cam[0] - mid[0]), Math.abs(cam[2] - mid[1])) > STEP[l];
      if (!moved && (this.tick + l * 7) % 15) continue;
      if (moved)
        this.at[l] = [Math.round(cam[0] / STEP[l]) * STEP[l] - s / 2, Math.round(cam[2] / STEP[l]) * STEP[l] - s / 2];
      const list: StaticMesh[] = [];
      let key = this.at[l].join();
      for (const m of r.statics.list)
        if ((m.surface === 'ground' || m.tag === 'ground') && m.visible && this.overlap(l, m.min, m.max)) {
          let id = this.seen.get(m);
          if (id === undefined) this.seen.set(m, (id = this.ids++));
          key += ',' + id;
          list.push(m);
        }
      if (key === this.key[l]) continue;
      this.key[l] = key;
      const base = Math.round(cam[1]),
        rect = new Float32Array([this.at[l][0], this.at[l][1], 1 / s, base]);
      q.writeBuffer(this.rects, l * 256, rect);
      this.I.set(rect, l * 4);
      const rp = enc.beginRenderPass({
        label: 'veg-ground',
        colorAttachments: [
          {
            view: this.map.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [-1000, 0, 2.55, 0.5],
          },
        ],
        depthStencilAttachment: {
          view: this.depth.createView(),
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
        ...r.prof.ts('veg-ground'),
      });
      rp.setPipeline(this.ground);
      rp.setBindGroup(0, r.globals.group(this.uses));
      rp.setBindGroup(1, this.mapGroup, [l * 256]);
      for (const m of list) {
        rp.setVertexBuffer(0, m.vb);
        rp.setIndexBuffer(m.ib, 'uint32');
        rp.drawIndexed(m.count, 1, m.first ?? 0);
      }
      rp.end();
    }
    const k = [this.at[0], trees.version, Math.round(r.env.doy * 2)].join();
    if (k === this.litterKey) return;
    this.litterKey = k;
    const rp = enc.beginRenderPass({
      label: 'veg-litter',
      colorAttachments: [this.litter, this.crown].map(t => ({
        view: t.createView(),
        loadOp: 'clear' as const,
        storeOp: 'store' as const,
        clearValue: [0, 0, 0, 0],
      })),
      ...r.prof.ts('veg-ground'),
    });
    rp.setPipeline(this.drop);
    rp.setBindGroup(0, r.globals.group(this.uses));
    rp.setBindGroup(1, this.mapGroup, [0]);
    for (const c of trees.cells) if (this.overlap(0, c.min, c.max)) rp.draw(4, c.count, 0, c.first);
    rp.end();
  }

  get ready() {
    return !!this.pick.pipe && !!this.ground && this.grass + this.leaves > 0;
  }

  /** Chooses the patches to draw this frame, inside a compute pass of the caller. */
  scatter(cp: GPUComputePassEncoder) {
    this.I[8] = this.grass;
    this.I[9] = this.leaves;
    this.r.gpu.queue.writeBuffer(this.info, 0, this.I);
    cp.setPipeline(this.pick.pipe!);
    cp.setBindGroup(0, this.r.globals.group(this.pick.uses));
    cp.setBindGroup(1, this.pickGroup);
    cp.dispatchWorkgroups(Math.ceil((29 * 29) / 64));
  }
}
