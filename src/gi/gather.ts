import type { Profiler } from '../gpu/profiler';
import { TU } from '../gpu/textures';
import { TOGGLE } from '../render/frame';
import type { Quality, Renderer } from '../render/renderer';
import { group, layout } from './util';

/** pixels between probes, steps of the occlusion search per direction */
const PRESET: Record<Quality, { tile: number; steps: number }> = {
    low: { tile: 20, steps: 3 },
    medium: { tile: 16, steps: 4 },
    high: { tile: 12, steps: 5 },
    ultra: { tile: 8, steps: 8 },
  },
  GEO = 'rgba32uint',
  SH = 'rgba16float';

const halton = (i: number, b: number) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

/** the box map of box_grid.wgsl: cells per side, metres per cell */
const CELLS = 64,
  CELL = 3;

type Pipe = { pipe?: GPUComputePipeline; uses: Set<string> };
type Step = 'place' | 'trace' | 'project' | 'filter' | 'cells' | 'search' | 'settle' | 'resolve';

/** Per-pixel indirect light from screen probes: place -> trace 64 strata -> project to SH and reuse last frame -> blur
 *  between probes -> resolve per pixel. */
export class Gather {
  tile = 12;
  w = 0;
  h = 0;
  /** frames of history a probe may accumulate */
  history = 14;
  /** 0..1: the light changes fast, trust old frames less */
  haste = 0;
  /** frames after which a probe traces half its rays */
  settled = 8;
  /** contact occlusion: reach in metres, steps per direction, frames of history */
  ao = { radius: 1.6, steps: 5, history: 8 };
  /** cars and people occlude */
  boxes = true;
  /** for tests: light pixels from the world probes alone */
  worldOnly = false;
  private u: GPUBuffer;
  private jit = [0, 0];
  private frame = 0;
  private reset = true;
  private tex: GPUTexture[] = [];
  /** for benchmarks: steps to leave out */
  readonly skip = new Set<string>();
  private g?: Record<Step, GPUBindGroup[]>;
  private L;
  private cells: GPUBuffer;
  private P: Record<Step, Pipe>;

  constructor(
    private r: Renderer,
    FURNACE: boolean,
  ) {
    const d = r.gpu.device;
    this.cells = d.createBuffer({ label: 'gi-box-map', size: CELLS * CELLS * 16, usage: GPUBufferUsage.STORAGE });
    this.u = d.createBuffer({ label: 'gi-sp', size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const L = (this.L = {
      place: layout(d, 'u d x s:rgba32uint x i'),
      trace: layout(d, 'u i s:rgba16float'),
      project: layout(d, 'u i x x i xa s:rgba32uint sa:rgba16float x'),
      filter: layout(d, 'u i xa sa:rgba16float'),
      cells: layout(d, 'u w'),
      search: layout(d, 'u d x s:rgba16float'),
      settle: layout(d, 'u x x x x s:rgba16float'),
      resolve: layout(d, 'u d x x i ta s:rgba16float s:rgba16float x x r'),
    });
    this.P = {
      place: r.compute('/src/gi/sp_trace.wgsl', [L.place], { PLACE: true }),
      trace: r.compute('/src/gi/sp_trace.wgsl', [L.trace], { FURNACE }),
      project: r.compute('/src/gi/sp_filter.wgsl', [L.project], { PROJECT: true, FURNACE }),
      filter: r.compute('/src/gi/sp_filter.wgsl', [L.filter]),
      cells: r.compute('/src/gi/box_grid.wgsl', [L.cells]),
      search: r.compute('/src/gi/ao.wgsl', [L.search], { SEARCH: true }),
      settle: r.compute('/src/gi/ao.wgsl', [L.settle]),
      resolve: r.compute('/src/gi/sp_resolve.wgsl', [L.resolve]),
    };
  }

  /** history is stale */
  forget() {
    this.reset = true;
  }

  get ready() {
    return !!this.g && Object.values(this.P).every(p => p.pipe);
  }

  resize() {
    const { r, L } = this,
      d = r.gpu.device,
      T = r.targets,
      { tile: S, steps } = PRESET[r.quality],
      w = (this.w = Math.ceil(T.w / S) + 1),
      h = (this.h = Math.ceil(T.h / S) + 1);
    for (const t of this.tex) t.destroy();
    this.tile = S;
    this.ao.steps = steps;
    const mk = (label: string, format: GPUTextureFormat, W: number, H: number, layers = 1) => {
        const t = d.createTexture({
          label,
          size: [W, H, layers],
          format,
          usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
        });
        this.tex.push(t);
        return t;
      },
      arr = (t: GPUTexture) => t.createView({ dimension: '2d-array' });
    this.tex = [];
    const geo = mk('sp-geo', GEO, w, h),
      hg = [0, 1].map(i => mk('sp-hist-geo' + i, GEO, w, h)),
      rad = mk('sp-rays', SH, w * 8, h * 8),
      hs = [0, 1].map(i => arr(mk('sp-hist-sh' + i, SH, w, h, 5))),
      out = arr(mk('sp-sh', SH, w, h, 5)),
      u = { buffer: this.u },
      cells = { buffer: this.cells };
    const [raw, ...ao] = ['raw', '0', '1'].map(n => mk('gi-ao-' + n, SH, Math.ceil(T.w / 2), Math.ceil(T.h / 2)));
    this.g = {
      place: [0, 1].map(i => group(d, L.place, u, T.depth.view, T.gNormal.view, geo, T.gVelocity.view, hg[1 - i])),
      trace: [group(d, L.trace, u, geo, rad)],
      project: [0, 1].map(i =>
        group(d, L.project, u, geo, rad, T.gVelocity.view, hg[1 - i], hs[1 - i], hg[i], hs[i], T.gAlbedo.view),
      ),
      filter: [0, 1].map(i => group(d, L.filter, u, hg[i], hs[i], out)),
      cells: [group(d, L.cells, u, cells)],
      search: [group(d, L.search, u, T.depth.view, T.gNormal.view, raw)],
      settle: [0, 1].map(i => group(d, L.settle, u, raw, ao[1 - i], T.gVelocity.view, T.gNormal.view, ao[i])),
      resolve: [0, 1].map(i =>
        group(
          d,
          L.resolve,
          u,
          T.depth.view,
          T.gNormal.view,
          T.gMaterial.view,
          hg[i],
          out,
          T.giDiffuse.view,
          T.giSpecular.view,
          ao[i],
          T.gAlbedo.view,
          cells,
        ),
      ),
    };
    this.reset = true;
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    const { r, w, h, P, g } = this;
    if (!this.ready || !g) return;
    const S = this.tile,
      k = (this.frame++ % 32) + 1,
      prev = this.jit,
      j = (this.jit = [Math.floor(halton(k, 2) * S), Math.floor(halton(k, 3) * S)]),
      i = this.frame & 1,
      b = new ArrayBuffer(96),
      { ao } = this,
      occ = (r.toggles & TOGGLE.AO) !== 0,
      corner = (v: number) => (Math.round(v / CELL) - CELLS / 2) * CELL;
    new Uint32Array(b).set([w, h, S, this.frame]);
    new Float32Array(b).set(
      [
        ...j,
        ...prev,
        this.history * (1 - 0.7 * this.haste),
        +this.worldOnly,
        this.reset || r.camera.cut ? 1 : 0,
        S,
        occ ? ao.radius : 0,
        ao.steps,
        ao.history,
        +(this.boxes && occ),
        corner(r.camera.pos[0]),
        corner(r.camera.pos[2]),
        CELL,
        r.toggles & TOGGLE.SPLIT_GI ? 1 : 0,
        this.settled,
      ],
      4,
    );
    r.gpu.queue.writeBuffer(this.u, 0, b);
    this.reset = false;
    const cp = enc.beginComputePass({ label: 'gi', ...prof.ts('gi') }),
      q = (n: number, k = 8) => Math.ceil(n / k),
      T = r.targets;
    const run = (k: Step, x: number, y: number, z = 1) => {
      if (this.skip.has(k)) return;
      cp.setPipeline(P[k].pipe!);
      cp.setBindGroup(0, r.globals.group(P[k].uses));
      cp.setBindGroup(1, g[k][i] ?? g[k][0]);
      cp.dispatchWorkgroups(x, y, z);
    };
    run('place', q(w), q(h));
    run('trace', q(w), q(h, 4), 64);
    run('project', q(w), q(h));
    run('filter', q(w), q(h));
    run('cells', q(CELLS), q(CELLS));
    if (occ) {
      run('search', q(T.w / 2), q(T.h / 2));
      run('settle', q(T.w / 2), q(T.h / 2));
    }
    run('resolve', q(T.w), q(T.h));
    cp.end();
  }
}
