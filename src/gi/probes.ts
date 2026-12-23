import type { Profiler } from '../gpu/profiler';
import { TU } from '../gpu/textures';
import type { Vec3 } from '../core/math';
import type { Quality, Renderer } from '../render/renderer';
import type { HeightClipmap } from './clipmap';
import { group, layout } from './util';

/** cells x y z, spacing horizontal and vertical (m), metres of the grid below the player, finest clipmap level its rays
 *  use */
const GRIDS = [
  { dim: [32, 12, 32], s: 4, v: 3.5, below: 6, level: 0 },
  { dim: [32, 16, 32], s: 12, v: 10, below: 15, level: 1 },
  { dim: [32, 14, 32], s: 40, v: 32, below: 50, level: 2 },
] as const;

/** probes refreshed per frame, 64 rays each */
export const BUDGET: Record<Quality, number> = { low: 512, medium: 1024, high: 1536, ultra: 3072 };

const CAP = 8192,
  PROBE = 128,
  mod = (a: number, n: number) => ((a % n) + n) % n;

/** World irradiance probes in three nested grids that travel with the player. They carry the second and later bounces
 *  for every ray in the engine, and light everything that is not a G-buffer pixel (glass, particles, the env cube).
 *  Each frame a budget of probes is refreshed: new ones first, then round robin. */
export class WorldProbes {
  readonly slots: number;
  budget = BUDGET.high;
  updated = 0;
  /** weight of a refresh in the running average */
  blend = 0.12;
  /** for benchmarks: steps to leave out */
  readonly skip = new Set<string>();
  private org = GRIDS.map(() => [NaN, 0, 0]);
  private first: number[];
  private slice: number[];
  private seen: Uint8Array;
  private fresh: number[][] = [[], [], [], []];
  private turn = 0;
  private epoch = 0;
  /** frame up to which a grid is published every frame: it has moved, its new probes settle */
  private busy = [0, 0, 0];
  private list = new Uint32Array(CAP);
  private n = 0;
  private buf;
  private u = new ArrayBuffer(160);
  private p;
  private g;

  constructor(
    private r: Renderer,
    private clip: HeightClipmap,
    FURNACE: boolean,
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      mk = (label: string, size: number, usage: number) => d.createBuffer({ label, size, usage });
    let a = 0,
      z = 0;
    this.first = GRIDS.map(({ dim: [x, y, k] }) => (a += x * y * k) - x * y * k);
    this.slice = GRIDS.map(({ dim }) => (z += dim[2]) - dim[2]);
    this.slots = a;
    this.seen = new Uint8Array(a);
    const tex = ['probeR', 'probeG', 'probeB'].map(label => {
      const t = d.createTexture({
        label,
        size: [32, 16, 2 * z],
        dimension: '3d',
        format: 'rgba16float',
        usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
      });
      r.globals.set(label, t.createView());
      return t;
    });
    this.buf = {
      u: mk('gi-probe-params', this.u.byteLength, B.UNIFORM | B.COPY_DST),
      list: mk('gi-probe-list', CAP * 4, B.STORAGE | B.COPY_DST),
      store: mk('gi-probes', a * PROBE, B.STORAGE | B.COPY_SRC),
      rays: mk('gi-probe-rays', CAP * 512, B.STORAGE),
    };
    const lp = layout(d, 'u r s3:rgba16float s3:rgba16float s3:rgba16float'),
      l1 = layout(d, 'u r w'),
      l2 = layout(d, 'u r w w'),
      W = '/src/gi/world.wgsl',
      b = Object.fromEntries(Object.entries(this.buf).map(([k, buffer]) => [k, { buffer }])) as Record<
        keyof typeof this.buf,
        GPUBufferBinding
      >;
    this.p = {
      publish: r.compute(W, [lp], { PUBLISH: true, FURNACE }),
      place: r.compute(W, [l1], { PLACE: true }),
      trace: r.compute(W, [l2], { TRACE: true, FURNACE }),
      blend: r.compute(W, [l2], { BLEND: true }),
    };
    this.g = {
      publish: group(d, lp, b.u, b.store, ...tex),
      place: group(d, l1, b.u, b.list, b.store),
      trace: group(d, l2, b.u, b.list, b.store, b.rays),
    };
  }

  get ready() {
    return Object.values(this.p).every(p => p.pipe);
  }

  /** GI is switched off: do nothing this frame */
  pause() {
    this.n = 0;
  }

  /** All probes start again, lit by the sky until their first rays are in: for a jump of the light, whose old values
   *  would take ten seconds to fade out of the running averages. */
  reset() {
    this.epoch++;
    this.seen.fill(0);
    for (const q of this.fresh) q.length = 0;
    this.org.forEach(o => (o[0] = NaN));
  }

  update(focus: Vec3) {
    const F = this.r.frame,
      cells = GRIDS.map(({ dim, s, v, below }) => [
        Math.round(focus[0] / s) - dim[0] / 2,
        Math.floor((focus[1] - below) / v),
        Math.round(focus[2] / s) - dim[2] / 2,
      ]);
    if (!this.ready || !this.clip.complete) {
      this.n = 0;
      return;
    }
    GRIDS.forEach(({ dim: [nx, ny, nz], s, v }, c) => {
      const o = this.org[c],
        q = cells[c];
      F.setAt('probeOrigin', c, [q[0] * s, q[1] * v, q[2] * s, s]);
      F.setAt('probeDim', c, [nx, ny, nz, v]);
      F.f[F.layout.offsets.probeSlice / 4 + c] = this.slice[c];
      if (q.every((x, i) => x === o[i])) return;
      // cells that entered the grid need light before anybody looks at them
      for (let y = 0; y < ny; y++)
        for (let z = 0; z < nz; z++)
          for (let x = 0; x < nx; x++) {
            const w = [q[0] + x, q[1] + y, q[2] + z];
            if (w.every((k, i) => k >= o[i] && k < o[i] + GRIDS[c].dim[i])) continue;
            const i = this.first[c] + mod(w[0], nx) + nx * (mod(w[2], nz) + nz * mod(w[1], ny));
            this.seen[i] = 0;
            this.fresh[0].push(i);
          }
      this.org[c] = q;
      this.busy[c] = this.r.frameNo + 8;
    });
    F.f[F.layout.offsets.probeInfo / 4] = GRIDS.length;
    // new probes get four refreshes as fast as possible, everything else takes turns
    const L = this.list;
    let n = 0;
    const waiting = this.fresh[0].length,
      cap = waiting > 4000 ? CAP : this.budget;
    for (let k = 0; k < 4 && n < cap; k++) {
      const Q = this.fresh[k],
        take = Q.splice(0, cap - n);
      for (const i of take) {
        if (this.seen[i] !== k) continue;
        L[n++] = i;
        this.seen[i] = k + 1;
        if (k < 3) this.fresh[k + 1].push(i);
      }
    }
    for (let guard = 0; n < this.budget && guard < this.slots; guard++) {
      const i = this.turn;
      this.turn = (this.turn + 1) % this.slots;
      if (this.seen[i] === 4) L[n++] = i;
    }
    this.n = this.updated = n;
    const I = new Int32Array(this.u),
      f = new Float32Array(this.u);
    GRIDS.forEach(({ dim, s, v, level }, c) => {
      I.set([...this.org[c], this.first[c], ...dim, this.slice[c]], c * 12);
      f.set([s, v, this.blend, level], c * 12 + 8);
    });
    // Few probes change per frame, so the grids take turns at being copied into their textures. A grid that has moved
    // cannot wait.
    const N = this.r.frameNo,
      grids = this.busy.reduce((m, until, c) => m | (waiting > 0 || N <= until || N % 3 === c ? 1 << c : 0), 0);
    I.set([n, (N * 7919) | 0, grids, this.epoch], 36);
    const q = this.r.gpu.queue;
    q.writeBuffer(this.buf.u, 0, this.u);
    q.writeBuffer(this.buf.list, 0, L, 0, n);
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    if (!this.n) return;
    const { p, g } = this,
      G = this.r.globals,
      w = Math.ceil(this.n / 32),
      cp = enc.beginComputePass({ label: 'gi-world', ...prof.ts('gi-world') });
    const run = (k: keyof typeof p, b: GPUBindGroup, x: number, y = 1, z = 1) => {
      if (this.skip.has(k)) return;
      cp.setPipeline(p[k].pipe!);
      cp.setBindGroup(0, G.group(p[k].uses));
      cp.setBindGroup(1, b);
      cp.dispatchWorkgroups(x, y, z);
    };
    run('publish', g.publish, 8, 4, 24);
    run('place', g.place, w);
    run('trace', g.trace, w, 64);
    run('blend', g.trace, w);
    cp.end();
  }
}
