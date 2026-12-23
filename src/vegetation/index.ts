import { frustumPlanes, type Vec3 } from '../core/math';
import { hash2 } from '../core/rng';
import { MAT } from '../materials/table';
import type { Ctx } from '../game/api';
import type { Renderer } from '../render/renderer';
import type { PassKind } from '../render/surfaces';
import { GroundCover } from './ground';
import { Impostors } from './impostors';
import { Ivy } from './ivy';
import { Plants, type Pattern } from './plants';
import { SPECIES, SPECIES_INDEX } from './species';
import { Encoder, loadAtlas, type Atlas } from './textures';

/** x y z height crown-radius of every plant, as in the tile files (`tp`); yaw and small differences come from the
 *  position. */
export interface VegetationApi {
  /** Plant everything of one tile. species = index into data/trees.json per plant, tp = 5 floats per plant, yaw only
   *  where it matters (ivy looks away from its wall along local +z). Calling it again for the same key replaces the
   *  tile. */
  place(tileKey: string, species: ArrayLike<number>, tp: Float32Array, yaw?: ArrayLike<number>): void;
  remove(tileKey: string): void;
  readonly stats: { plants: number; cells: number; jobs: number; bytes: number };
  /** scales the distance where models hand over to impostors (1 = about 90 pixels tall); set by the quality preset */
  farScale: number;
  /** distance in metres (at 880 lines) up to which crowns keep every leaf card; beyond it they thin out */
  fullDist: number;
  /** true: leaf cards cast the shadows close to the camera, single leaves flicker in them. false: a picture of the
   *  crown does, as it always does further out and in woods */
  cardShadows: boolean;
  /** lawns and fallen leaves: densities 0..1.5 */
  readonly ground: GroundCover;
  /** false draws no plants at all */
  on: boolean;
}

const OPEN = new Float32Array(24).fill(0).map((_, i) => (i % 4 === 3 ? 1e9 : 0)); // planes that let everything through

/** draw lists per view, see cull.wgsl: 0-7 leaves (near to far; shadows: sunny side first), 8-11 wood with 18 to 3
 *  sides, 12 pictures of far plants */
const VIEWS = 6,
  SLOTS = 13,
  LEAVES = [0, 1, 2, 3, 4, 5, 6, 7],
  WOOD = [8, 9, 10, 11],
  PICTURES = [12],
  INST = 32,
  CELL = 48,
  RANGE = 1800,
  CUBE_RANGE = 60,
  NONE = LEAVES.map(() => 0);

/** how many entries fit into them: picture, three cascades, unused fourth cascade, surroundings of the car */
const CAPS = [
  [3072, 3072, 4096, 4096, 6144, 8192, 12288, 24576, 3072, 8192, 12288, 12288, 32768],
  [3072, 3072, 3072, 3072, 0, 0, 0, 0, 1024, 4096, 6144, 6144, 1024],
  [...NONE, 0, 0, 1024, 2048, 4096],
  [...NONE, 0, 0, 0, 0, 16384],
  [...NONE, 0, 0, 0, 0, 0],
  [...NONE, 0, 0, 0, 0, 1024],
];

/** farScale, fullDist, grass, fallen leaves */
const PRESET = {
  low: [0.6, 20, 0.5, 0.6],
  medium: [0.8, 30, 0.8, 0.8],
  high: [1, 40, 1, 1],
  ultra: [1.4, 60, 1.25, 1.2],
};

interface Cell {
  first: number;
  count: number;
  /** without shrubs */
  trees: number;
  min: Vec3;
  max: Vec3;
}

/** trees per cell from which it counts as a wood, whose far trees may stand in for each other */
const FOREST = 24;

interface Tile {
  cells: Cell[];
  first: number;
  count: number;
}

class Vegetation implements VegetationApi {
  readonly stats = { plants: 0, cells: 0, jobs: 0, bytes: 0 };
  farScale = 1;
  fullDist = 40;
  cardShadows = true;
  on = true;
  private cap = 32768;
  private inst: GPUBuffer;
  private free: [number, number][] = [[0, 32768]];
  private tiles = new Map<string, Tile>();
  private visible: GPUBuffer;
  private args: GPUBuffer;
  private args0: GPUBuffer;
  private params: GPUBuffer;
  private jobs: GPUBuffer;
  private P = new Float32Array(VIEWS * 28 + VIEWS * SLOTS * 4 + 4);
  private J = new Uint32Array(8192);
  private cullLayout: GPUBindGroupLayout;
  private leafLayout: GPUBindGroupLayout;
  private woodLayout: GPUBindGroupLayout;
  private farLayout: GPUBindGroupLayout;
  private gCull!: GPUBindGroup;
  private gLeaf!: GPUBindGroup;
  private gWood!: GPUBindGroup;
  private gFar!: GPUBindGroup;
  private cullPipe;
  readonly ground: GroundCover;
  private version = 0;

  constructor(
    private r: Renderer,
    private plants: Plants,
    private atlas: Atlas,
    private far: Impostors,
    private samp: GPUSampler,
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      V = GPUShaderStage.VERTEX,
      F = GPUShaderStage.FRAGMENT,
      C = GPUShaderStage.COMPUTE;
    const ro = (binding: number, visibility: number): GPUBindGroupLayoutEntry => ({
        binding,
        visibility,
        buffer: { type: 'read-only-storage' },
      }),
      tx = (binding: number): GPUBindGroupLayoutEntry => ({
        binding,
        visibility: F,
        texture: { viewDimension: '2d-array' },
      });
    this.inst = this.instances(this.cap);
    let at = 0;
    const U = new Uint32Array(this.P.buffer),
      a0 = new Uint32Array(VIEWS * SLOTS * 5);
    const pat = (s: number): Pattern =>
      s < 7 ? plants.fan : s < 8 ? plants.quad : s < 12 ? plants.tube[s - 8] : plants.billboard;
    CAPS.forEach((c, v) =>
      c.forEach((n, s) => {
        const k = v * SLOTS + s,
          p = pat(s);
        U.set([at, n], VIEWS * 28 + k * 4);
        a0.set([p.count, 0, p.first, 0, at], k * 5);
        at += n;
      }),
    );
    this.visible = d.createBuffer({ label: 'veg-visible', size: at * 16, usage: B.STORAGE });
    this.args = d.createBuffer({
      label: 'veg-args',
      size: a0.byteLength,
      usage: B.STORAGE | B.INDIRECT | B.COPY_DST | B.COPY_SRC,
    });
    this.args0 = d.createBuffer({ label: 'veg-args0', size: a0.byteLength, usage: B.COPY_SRC | B.COPY_DST });
    d.queue.writeBuffer(this.args0, 0, a0);
    this.params = d.createBuffer({ label: 'veg-params', size: this.P.byteLength, usage: B.UNIFORM | B.COPY_DST });
    this.jobs = d.createBuffer({ label: 'veg-jobs', size: this.J.byteLength, usage: B.STORAGE | B.COPY_DST });
    this.cullLayout = d.createBindGroupLayout({
      label: 'veg-cull',
      entries: [
        ro(0, C),
        ro(1, C),
        ro(2, C),
        ro(3, C),
        { binding: 4, visibility: C, buffer: { type: 'storage' } },
        { binding: 5, visibility: C, buffer: { type: 'storage' } },
        { binding: 6, visibility: C, buffer: { type: 'uniform' } },
        ro(7, C),
        ro(8, C),
      ],
    });
    this.leafLayout = d.createBindGroupLayout({
      label: 'veg-leaf',
      entries: [
        ro(0, V),
        ro(1, V),
        ro(2, V),
        ro(3, V),
        ro(4, V),
        ro(5, V | F),
        tx(6),
        tx(7),
        tx(8),
        { binding: 9, visibility: F, sampler: {} },
      ],
    });
    this.woodLayout = d.createBindGroupLayout({
      label: 'veg-wood',
      entries: [ro(0, V), ro(1, V), ro(2, V), ro(3, V), ro(4, V), ro(5, V), ro(6, V | F)],
    });
    this.farLayout = d.createBindGroupLayout({
      label: 'veg-far',
      entries: [
        ro(0, V | F),
        ro(1, V | F),
        ro(2, V | F),
        ro(3, F),
        tx(4),
        tx(5),
        tx(6),
        { binding: 7, visibility: F, sampler: {} },
      ],
    });
    this.cullPipe = r.compute('/src/vegetation/cull.wgsl', [this.cullLayout], { SLOTS: SLOTS + 'u' });
    this.groups();
    const list =
      (slots: number[], fmt: GPUIndexFormat = 'uint16') =>
      (rp: GPURenderPassEncoder, _kind: PassKind, view: number | undefined) => {
        if (view === undefined) return;
        rp.setIndexBuffer(this.plants.index, fmt);
        for (const s of slots) if (CAPS[view][s]) rp.drawIndexedIndirect(this.args, (view * SLOTS + s) * 20);
        r.stats.drawCalls += slots.length;
      };
    r.surfaces.register({
      name: 'veg_wood',
      code: '/src/vegetation/wood.surface.wgsl',
      vertex: [],
      cull: 'back',
      alphaTest: true,
      passes: ['gbuffer', 'shadow'],
      order: 20,
      defines: { MAT_BARK: MAT.bark },
      group3: { layout: this.woodLayout, group: () => this.gWood },
      custom: list(WOOD),
    });
    r.surfaces.register({
      name: 'veg_leaf',
      code: '/src/vegetation/leaf.surface.wgsl',
      vertex: [],
      cull: 'none',
      alphaTest: true,
      passes: ['gbuffer', 'shadow'],
      order: 30,
      group3: { layout: this.leafLayout, group: () => this.gLeaf },
      custom: list(LEAVES),
    });
    r.surfaces.register({
      name: 'veg_far',
      code: '/src/vegetation/impostor.surface.wgsl',
      vertex: [],
      cull: 'none',
      alphaTest: true,
      passes: ['gbuffer', 'shadow', 'cube'],
      order: 40,
      group3: { layout: this.farLayout, group: () => this.gFar },
      custom: list(PICTURES),
    });
    this.ground = new GroundCover(r, plants, atlas, samp, this.params, () => ({
      inst: this.inst,
      version: this.version,
      cells: [...this.tiles.values()].flatMap(t => t.cells),
    }));
    r.install({
      name: 'vegetation',
      stage: 'cull',
      order: 5,
      quality: r => {
        [this.farScale, this.fullDist, this.ground.grass, this.ground.leaves] = PRESET[r.quality];
        this.cardShadows = r.quality !== 'low';
      },
      record: enc => this.record(enc),
    });
  }

  private instances(n: number) {
    return this.r.gpu.device.createBuffer({
      label: 'veg-instances',
      size: n * INST,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
  }

  private groups() {
    const d = this.r.gpu.device,
      b = this.plants.buf,
      A = this.atlas,
      buf = (binding: number, buffer: GPUBuffer): GPUBindGroupEntry => ({ binding, resource: { buffer } }),
      arr = (binding: number, t: GPUTexture): GPUBindGroupEntry => ({
        binding,
        resource: t.createView({ dimension: '2d-array' }),
      });
    this.gCull = d.createBindGroup({
      layout: this.cullLayout,
      entries: [this.inst, b.types, b.cclu, b.wclu, this.visible, this.args, this.params, this.jobs, b.species].map(
        (x, i) => buf(i, x),
      ),
    });
    this.gLeaf = d.createBindGroup({
      layout: this.leafLayout,
      entries: [
        ...[this.inst, this.visible, b.types, b.cclu, b.cards, b.species].map((x, i) => buf(i, x)),
        arr(6, A.cov),
        arr(7, A.nrm),
        arr(8, A.aux),
        { binding: 9, resource: this.samp },
      ],
    });
    this.gWood = d.createBindGroup({
      layout: this.woodLayout,
      entries: [this.inst, this.visible, b.types, b.wclu, b.segs, b.nodes, b.species].map((x, i) => buf(i, x)),
    });
    this.gFar = d.createBindGroup({
      layout: this.farLayout,
      entries: [
        ...[this.inst, this.visible, b.types, b.species].map((x, i) => buf(i, x)),
        arr(4, this.far.cov),
        arr(5, this.far.nrm),
        arr(6, this.far.aux),
        { binding: 7, resource: this.samp },
      ],
    });
    this.stats.bytes = this.far.bytes + this.plants.bytes + this.visible.size + this.inst.size;
  }

  // ---- placement
  private alloc(n: number): number {
    const i = this.free.findIndex(f => f[1] >= n);
    if (i >= 0) {
      const f = this.free[i],
        at = f[0];
      if (f[1] === n) this.free.splice(i, 1);
      else {
        f[0] += n;
        f[1] -= n;
      }
      return at;
    }
    const cap = Math.max(this.cap * 2, this.cap + n),
      next = this.instances(cap),
      enc = this.r.gpu.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.inst, 0, next, 0, this.cap * INST);
    this.r.gpu.queue.submit([enc.finish()]);
    this.release(this.cap, cap - this.cap);
    const old = this.inst;
    this.inst = next;
    this.cap = cap;
    this.groups();
    void this.r.gpu.queue.onSubmittedWorkDone().then(() => old.destroy());
    return this.alloc(n);
  }

  private release(first: number, n: number) {
    const F = this.free;
    F.push([first, n]);
    F.sort((a, b) => a[0] - b[0]);
    for (let i = F.length - 1; i > 0; i--)
      if (F[i - 1][0] + F[i - 1][1] === F[i][0]) {
        F[i - 1][1] += F[i][1];
        F.splice(i, 1);
      }
  }

  place(key: string, species: ArrayLike<number>, tp: Float32Array, yaw?: ArrayLike<number>) {
    this.remove(key);
    const n = species.length;
    if (!n) return;
    // the gi module dims the light below crowns; shrubs do not matter there
    const big = Array.from({ length: n }, (_, i) => i).filter(i => !SPECIES[species[i]].kind),
      shade = new Float32Array(big.length * 5);
    big.forEach((i, k) => shade.set(tp.subarray(i * 5, i * 5 + 5), k * 5));
    this.r.modules.gi?.trees?.place(key, shade);
    // neighbours share a cell: up to 64 plants that are culled together on the CPU and handled by one workgroup
    const id = (i: number) => (Math.floor(tp[i * 5] / CELL) + 4096) * 8192 + Math.floor(tp[i * 5 + 2] / CELL) + 4096,
      order = Array.from({ length: n }, (_, i) => i).sort((a, b) => id(a) - id(b)),
      first = this.alloc(n),
      f = new Float32Array(n * 8),
      u = new Uint32Array(f.buffer),
      cells: Cell[] = [];
    let cur: Cell | null = null,
      curId = -1,
      w = 0;
    for (const i of order) {
      const [x, y, z, h0, R] = tp.subarray(i * 5, i * 5 + 5),
        S = SPECIES[species[i]],
        h = S.kind === 'shrub' ? Math.min(h0, S.h * 1.35) : h0,
        seed = hash2(Math.round(x * 16), Math.round(z * 16)),
        t = this.plants.pick(species[i], h, seed);
      if (t < 0) continue;
      const T = this.plants.types[t],
        o = w * 8,
        reach = R * 1.4 + 1;
      f[o] = x;
      f[o + 1] = y;
      f[o + 2] = z;
      f[o + 3] = h / T.H;
      f[o + 4] = R / T.R;
      f[o + 5] = yaw ? yaw[i] : (seed / 4294967296) * Math.PI * 2;
      u[o + 6] = t;
      u[o + 7] = seed;
      if (!cur || curId !== id(i) || cur.count === 64) {
        cells.push(
          (cur = {
            first: first + w,
            count: 0,
            trees: 0,
            min: [Infinity, Infinity, Infinity],
            max: [-Infinity, -Infinity, -Infinity],
          }),
        );
        curId = id(i);
      }
      cur.count++;
      if (!S.kind) cur.trees++;
      w++;
      cur.min = [Math.min(cur.min[0], x - reach), Math.min(cur.min[1], y - 0.5), Math.min(cur.min[2], z - reach)];
      cur.max = [
        Math.max(cur.max[0], x + reach),
        Math.max(cur.max[1], y + h * 1.15 + 1),
        Math.max(cur.max[2], z + reach),
      ];
    }
    this.r.gpu.queue.writeBuffer(this.inst, first * INST, f);
    this.tiles.set(key, { cells, first, count: n });
    this.stats.plants += n;
    this.stats.cells += cells.length;
    this.version++;
  }

  remove(key: string) {
    const t = this.tiles.get(key);
    if (!t) return;
    this.tiles.delete(key);
    this.r.modules.gi?.trees?.remove(key);
    this.release(t.first, t.count);
    this.stats.plants -= t.count;
    this.stats.cells -= t.cells.length;
    this.version++;
  }

  // ---- every frame
  private record(enc: GPUCommandEncoder) {
    enc.copyBufferToBuffer(this.args0, 0, this.args, 0, this.args.size);
    this.ground.refresh(enc);
    const n = this.list(),
      lawn = this.on && this.ground.ready;
    if (!n && !lawn) return;
    const cp = enc.beginComputePass({ label: 'veg-cull', ...this.r.prof.ts('veg-cull') });
    if (n) {
      cp.setPipeline(this.cullPipe.pipe!);
      cp.setBindGroup(0, this.r.globals.group(this.cullPipe.uses));
      cp.setBindGroup(1, this.gCull);
      cp.dispatchWorkgroups(n);
    }
    if (lawn) this.ground.scatter(cp);
    cp.end();
  }

  /** Writes down the cells that any view can see, nearest first, and returns their number. */
  private list(): number {
    const r = this.r,
      S = r.shadows,
      cam = r.camera.pos,
      q = r.gpu.queue,
      P = this.P;
    if (!this.cullPipe.pipe || !this.on) return 0;
    const main = frustumPlanes(r.camera.viewProj),
      views: { p: Float32Array; far: number; kind: number }[] = [{ p: main, far: RANGE, kind: 0 }];
    for (let i = 0; i < 4; i++)
      views.push(
        i < S.count
          ? { p: S.planes[i], far: 500, kind: i || !this.cardShadows ? 2 : 1 }
          : { p: main, far: -1, kind: 5 },
      );
    views.push({ p: OPEN, far: CUBE_RANGE, kind: 4 });
    views.forEach((v, i) => {
      P.set(v.p, i * 28);
      P[i * 28 + 24] = v.far;
      P[i * 28 + 25] = v.kind;
    });
    P[VIEWS * 28 + VIEWS * SLOTS * 4] = this.farScale;
    P[VIEWS * 28 + VIEWS * SLOTS * 4 + 1] = this.fullDist;
    P[VIEWS * 28 + VIEWS * SLOTS * 4 + 2] = this.cardShadows ? 0 : 1;
    q.writeBuffer(this.params, 0, P);
    const hit = (c: Cell, p: Float32Array) => {
      for (let i = 0; i < 24; i += 4) {
        const a = p[i],
          b = p[i + 1],
          g = p[i + 2];
        if (
          a * (a > 0 ? c.max[0] : c.min[0]) +
            b * (b > 0 ? c.max[1] : c.min[1]) +
            g * (g > 0 ? c.max[2] : c.min[2]) +
            p[i + 3] <
          0
        )
          return false;
      }
      return true;
    };
    const list: { c: Cell; d: number }[] = [];
    for (const t of this.tiles.values())
      for (const c of t.cells) {
        const d = Math.hypot(
          Math.max(c.min[0] - cam[0], 0, cam[0] - c.max[0]),
          Math.max(c.min[2] - cam[2], 0, cam[2] - c.max[2]),
        );
        if (d > RANGE) continue;
        if (d < 8 || views.some(v => v.kind !== 5 && d < v.far && hit(c, v.p))) list.push({ c, d });
      }
    list.sort((a, b) => a.d - b.d);
    const n = Math.min(list.length, this.J.length / 2);
    for (let i = 0; i < n; i++) {
      const c = list[i].c;
      this.J[i * 2] = c.first;
      this.J[i * 2 + 1] = c.count + (c.trees >= FOREST ? 256 : 0);
    }
    this.stats.jobs = n;
    if (n) q.writeBuffer(this.jobs, 0, this.J, 0, n * 2);
    return n;
  }
}

/** With a game context (src/main.ts passes it) ivy grows on house walls by itself. */
export async function installVegetation(r: Renderer, ctx?: Ctx): Promise<VegetationApi> {
  return r.track(
    (async () => {
      const samp = r.gpu.device.createSampler({
          label: 'veg',
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          maxAnisotropy: 1,
        }),
        enc = new Encoder(r, 8 << 20),
        atlas = await loadAtlas(r, enc),
        plants = await Plants.load(r, atlas.meta);
      const veg = new Vegetation(r, plants, atlas, await Impostors.bake(r, plants, atlas, enc, samp), samp);
      if (ctx) {
        const ivy = new Ivy(ctx, veg);
        r.install({ name: 'vegetation-ivy', stage: 'upload', update: () => ivy.update(r.camera.pos) });
      }
      return veg;
    })(),
  );
}

export { SPECIES_INDEX };
