import type { Profiler } from '../gpu/profiler';
import { TU } from '../gpu/textures';
import type { Renderer } from '../render/renderer';
import type { StaticMesh } from '../render/statics';
import { mat4, type Vec3 } from '../core/math';
import { Blocks, group, layout, slice } from './util';

/** Vertical range of the top-down views (metres), height of columns nobody has drawn (lake level), "no deck here" */
const TOP = 900,
  BOTTOM = -120,
  FILL = 0,
  NO_DECK = 1e4;

/** Seconds a level keeps its picture at least when tiles come or go: at coarse texels a tile and its simplified
 *  stand-in look the same, so streaming must not cost a redraw per tile. */
const PATIENCE = [0, 0.2, 0.7, 2];

/** Nested top-down height maps around the player: the city as columns. Everything in the engine that traces rays traces
 *  these.
 *  hfHeight  r32float    layer l, mips = max height (empty-space skipping)
 *  hfDeck    r32float    layers 2l, 2l+1: underside (min mips) and top (max mips) of an overhead slab, +-1e4 where there is none
 *  hfId      r32uint     0 ground, building index + 1
 *  hfAlbedo  rgba8unorm  albedo of the topmost surface
 *  hfSun     rgba16float layer l:    r height below which the column is in sun shadow, g distance to that occluder, b column height
 *                          layer L+l:  r,g low and high end of the shadow interval cast by decks, b distance
 *                          layer 2L+k: lamp light maps (lamps.ts), then tree crowns (crowns.ts) */
export class HeightClipmap {
  readonly L: number;
  readonly mips: number;
  readonly height: GPUTexture;
  readonly deck: GPUTexture;
  readonly id: GPUTexture;
  readonly albedo: GPUTexture;
  readonly sun: GPUTexture;
  /** per level: x0, z0, metres per texel, 1/extent. This is what the shaders see from this frame on */
  readonly info: [number, number, number, number][];
  roof = 0;
  hasDeck = false;
  /** counts since start; `changed` = levels redrawn this frame */
  stats = { redraws: 0, sunmaps: 0 };
  changed: number[] = [];
  private depth: GPUTexture;
  private tmp: GPUTexture[];
  private P: Blocks;
  private dirty: boolean[];
  private drawn: number[];
  private stale: boolean[];
  private sunKey: number[][];
  private known = new Set<StaticMesh>();
  private decks: StaticMesh[] = [];
  private surfaces = new Set<string>();
  private seen = -1;
  private sunTodo: number[] = [];
  private pipes;
  private g;

  constructor(
    private r: Renderer,
    readonly n: number,
    readonly texel: number[],
    extraLayers: number,
  ) {
    const d = r.gpu.device,
      L = (this.L = texel.length),
      RT = TU.RENDER_ATTACHMENT,
      ST = TU.STORAGE_BINDING;
    this.mips = Math.log2(n);
    const mk = (label: string, format: GPUTextureFormat, layers: number, usage: number, mips = 1) =>
      d.createTexture({ label, size: [n, n, layers], format, usage: usage | TU.TEXTURE_BINDING, mipLevelCount: mips });
    this.height = mk('hfHeight', 'r32float', L, RT | ST, this.mips);
    this.deck = mk('hfDeck', 'r32float', 2 * L, RT | ST, this.mips);
    this.id = mk('hfId', 'r32uint', L, RT);
    this.albedo = mk('hfAlbedo', 'rgba8unorm', L, RT);
    this.sun = mk('hfSun', 'rgba16float', 2 * L + extraLayers, RT | ST);
    this.depth = mk('hf-depth', 'depth32float', 1, RT);
    this.tmp = [
      mk('hf-tmp-height', 'r32float', 1, RT),
      mk('hf-tmp-id', 'r32uint', 1, RT),
      mk('hf-tmp-albedo', 'rgba8unorm', 1, RT),
    ];
    const [A, B] = [0, 1].map(i => slice(mk('hf-sun-work' + i, 'rgba32float', 1, ST)));
    this.info = texel.map(s => [0, 0, s, 1 / (s * n)]);
    this.dirty = texel.map(() => true);
    this.drawn = texel.map(() => -1);
    this.stale = texel.map(() => false);
    this.sunKey = texel.map(() => []);
    for (const k of ['height', 'deck', 'id', 'albedo', 'sun'] as const)
      r.globals.set('hf' + k[0].toUpperCase() + k.slice(1), this[k].createView({ dimension: '2d-array' }));

    const lm = layout(d, 'x s:r32float'),
      l0 = layout(d, 'u+ t t s:rgba32float t'),
      l1 = layout(d, 'u+ t t s:rgba16float t'),
      W = '/src/gi/hf_sun.wgsl',
      LV = [...texel.keys()],
      P = (this.P = new Blocks(d, L * (this.mips + 2) * 2, 64, 'hf-params')),
      u = P.binding;
    const sun = (DECK: boolean) => ({
        first: r.compute(W, [l0], { STEP: 0, DECK }),
        step: r.compute(W, [l0], { STEP: 1, DECK }),
        last: r.compute(W, [l1], { STEP: 2, DECK }),
      }),
      M = (OP: number) => r.compute('/src/gi/hf_mip.wgsl', [lm], { OP });
    this.pipes = { max: M(0), min: M(1), flip: M(2), solid: sun(false), deck: sun(true) };
    // The coarsest level has nothing above it. The shader ignores the binding then, but it must not alias the texture
    // being written.
    const up = (l: number, o: number, free: GPUTextureView) => (l + 1 < L ? slice(this.sun, o + l + 1) : free);
    const chain = (t: GPUTexture, layer: number) =>
      Array.from({ length: this.mips - 1 }, (_, m) => group(d, lm, slice(t, layer, m), slice(t, layer, m + 1)));
    const sunGroups = (lo: (l: number) => GPUTextureView, hi: (l: number) => GPUTextureView, o: number) =>
      LV.map(l => ({
        first: group(d, l0, u, lo(l), hi(l), A, up(l, o, B)),
        step: [group(d, l0, u, A, A, B, up(l, o, A)), group(d, l0, u, B, B, A, up(l, o, B))],
        last: [A, B].map(s => group(d, l1, u, s, s, slice(this.sun, o + l), up(l, o, s))),
      }));
    this.g = {
      mip: LV.map(l => chain(this.height, l)),
      under: LV.map(l => [group(d, lm, this.tmp[0], slice(this.deck, 2 * l))]),
      deckMin: LV.map(l => chain(this.deck, 2 * l)),
      deckMax: LV.map(l => chain(this.deck, 2 * l + 1)),
      solid: sunGroups(
        l => slice(this.height, l),
        l => slice(this.height, l),
        0,
      ),
      deck: sunGroups(
        l => slice(this.deck, 2 * l),
        l => slice(this.deck, 2 * l + 1),
        L,
      ),
    };
  }

  private covers(l: number, m: StaticMesh) {
    const [x, z, s] = this.info[l],
      e = s * this.n;
    return m.max[0] > x && m.min[0] < x + e && m.max[2] > z && m.min[2] < z + e;
  }

  /** Mark levels dirty where geometry came or went (tile streaming). */
  private track() {
    const S = this.r.statics;
    if (this.seen !== S.version) {
      const K = this.known,
        touch = (m: StaticMesh) => {
          if (m.hf)
            this.info.forEach((_, l) => {
              if (this.covers(l, m)) this.dirty[l] = true;
            });
        };
      this.seen = S.version;
      for (const m of S.list)
        if (!K.has(m)) {
          K.add(m);
          touch(m);
        }
      for (const m of K)
        if (!S.list.has(m)) {
          K.delete(m);
          touch(m);
        }
      this.roof = 0;
      this.decks = [];
      this.surfaces.clear();
      for (const m of K)
        if (m.hf) {
          this.roof = Math.max(this.roof, m.max[1]);
          this.surfaces.add(m.surface);
          if (m.tag === 'deck') this.decks.push(m);
        }
    }
    // Decks cost every ray two more look-ups, so they only exist while one is within a kilometre.
    const near = this.decks.some(m => this.covers(Math.min(2, this.L - 1), m));
    if (near && !this.hasDeck) this.dirty.fill(true);
    this.hasDeck = near;
  }

  /** every level has been drawn at least once */
  get complete() {
    return this.drawn.every(t => t >= 0);
  }

  /** Everything needed to draw a correct level is compiled: our own passes and the `hf` variant of every surface in the
   *  city. */
  private get ready() {
    const S = this.r.surfaces,
      { solid, deck, ...ops } = this.pipes;
    if (![...Object.values(ops), ...Object.values(solid), ...Object.values(deck)].every(p => p.pipe)) return false;
    for (const n of this.surfaces) if (S.get(n).pipes.has('hf') && !S.pipe(S.get(n), 'hf')) return false;
    return true;
  }

  /** Decide what to redraw this frame and publish the level layout. `lead` (metres) shifts the maps ahead of the
   *  player. */
  update(focus: Vec3, lead: [number, number], cut: boolean) {
    this.track();
    const { n, info } = this,
      clock = performance.now() / 1000;
    this.changed = [];
    this.sunTodo = [];
    if (this.dirty.includes(true) && !this.ready) {
      if (this.complete) this.publish();
      return;
    }
    const place = info.map(([x, z, s], l) => {
      // want = how overdue the level is, 1 = redraw
      const e = s * n,
        k = Math.min(1, (e * 0.15) / Math.max(1, Math.hypot(...lead))),
        cx = focus[0] + lead[0] * k,
        cz = focus[2] + lead[1] * k,
        off = Math.max(Math.abs(cx - x - e / 2), Math.abs(cz - z - e / 2)) / (e * 0.08);
      return {
        l,
        cx,
        cz,
        want:
          this.drawn[l] < 0 || (cut && off > 1)
            ? Infinity
            : off + (this.dirty[l] && clock - this.drawn[l] >= PATIENCE[l] ? 1 : 0),
      };
    });
    const now = place.filter(p => p.want === Infinity),
      due = place.reduce((a, b) => (b.want > a.want ? b : a));
    if (!now.length && due.want >= 1) now.push(due);
    // Texels stay on a fixed world grid, so a redraw does not make walls crawl.
    for (const { l, cx, cz } of now) {
      const v = info[l],
        s = v[2],
        q = s * 8;
      v[0] = Math.round((cx - (s * n) / 2) / q) * q;
      v[1] = Math.round((cz - (s * n) / 2) / q) * q;
      this.dirty[l] = false;
      this.drawn[l] = clock;
    }
    this.changed = now.map(p => p.l);
    // A redrawn level needs its sun map at once. The finer ones continue in it, so they follow, one per frame, and so
    // does everything when the sun moves on.
    const S = this.r.env.lightDir,
      turned = (l: number) => {
        const k = this.sunKey[l];
        return 1 - (k[0] * S[0] + k[1] * S[1] + k[2] * S[2]);
      };
    for (const l of this.changed) this.stale.fill(true, 0, l);
    for (let l = this.L - 1; l >= 0; l--) if (this.changed.includes(l) || !this.sunKey[l].length) this.sunTodo.push(l);
    if (!this.sunTodo.length) {
      let most = 2.5e-7,
        pick = -1;
      for (let l = this.L - 1; l >= 0; l--) {
        const v = turned(l) + (this.stale[l] ? 1 : 0);
        if (v > most) {
          most = v;
          pick = l;
        }
      }
      if (pick >= 0) this.sunTodo = [pick];
    }
    for (const l of this.sunTodo) this.stale[l] = false;
    for (const l of this.sunTodo) this.sunKey[l] = [...S];
    this.stats.redraws += this.changed.length;
    this.stats.sunmaps += this.sunTodo.length;
    this.publish();
  }

  private publish() {
    const F = this.r.frame;
    this.info.forEach((v, l) => F.setAt('hfLevel', l, v));
    F.set('hfInfo', this.n, this.L, this.roof, 0);
    F.f[F.layout.offsets.probeInfo / 4 + 1] = this.hasDeck ? 1 : 0;
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    const { r, n, P, pipes, g } = this;
    if (!this.changed.length && !this.sunTodo.length) return;
    for (const l of this.changed) this.draw(enc, l, prof);
    const S = r.env.lightDir,
      h = Math.max(1e-4, Math.hypot(S[0], S[2])),
      tan = Math.min(60, S[1] / h),
      sq = (m: number) => Math.ceil((n >> m) / 8);
    P.reset();
    const cp = enc.beginComputePass({ label: 'hf', ...prof.ts('heightfield') });
    const run = (p: { pipe?: GPUComputePipeline }, c: GPUBindGroup[], mip = 1) => {
      cp.setPipeline(p.pipe!);
      c.forEach((b, m) => {
        cp.setBindGroup(1, b);
        cp.dispatchWorkgroups(sq(m + mip), sq(m + mip));
      });
    };
    for (const l of this.changed) {
      run(pipes.max, g.mip[l]);
      if (this.hasDeck) {
        run(pipes.flip, g.under[l], 0);
        run(pipes.min, g.deckMin[l]);
        run(pipes.max, g.deckMax[l]);
      }
    }
    for (const l of this.sunTodo)
      for (const k of ['solid', 'deck'] as const) {
        if (k === 'deck' && !this.hasDeck) continue;
        const { first, step, last } = pipes[k],
          b = g[k][l],
          s = this.texel[l],
          co = this.info[l + 1];
        const go = (p: { pipe?: GPUComputePipeline; uses: Set<string> }, bg: GPUBindGroup, T: number) => {
          cp.setPipeline(p.pipe!);
          cp.setBindGroup(0, r.globals.group(p.uses));
          cp.setBindGroup(1, bg, [
            P.push(...this.info[l], ...(co ?? [0, 0, 1, 1]), S[0] / h, S[2] / h, tan, T, n, co ? 1 : 0),
          ]);
          cp.dispatchWorkgroups(sq(0), sq(0));
        };
        go(first, b.first, s);
        for (let i = 0; i < this.mips; i++) go(step, b.step[i & 1], s * 2 ** i);
        go(last, b.last[this.mips & 1], s * n);
      }
    cp.end();
    P.flush();
  }

  private draw(enc: GPUCommandEncoder, l: number, prof: Profiler) {
    const { r, n, tmp } = this,
      [x0, z0, s] = this.info[l],
      e = s * n,
      eye: Vec3 = [x0 + e / 2, 0, z0 + e / 2];
    const view = (dy: number, near: number, far: number) =>
      r.view(
        mat4.mul(
          mat4.ortho(-e / 2, e / 2, -e / 2, e / 2, near, far),
          mat4.lookAt(eye, [eye[0], dy, eye[2]], [0, 0, -1]),
        ),
        [eye[0], dy > 0 ? BOTTOM : TOP, eye[2]],
        2,
      );
    const pass = (color: [GPUTextureView, number][], v: ReturnType<typeof view>, f: (m: StaticMesh) => boolean) => {
      const rp = enc.beginRenderPass({
        label: 'hf' + l,
        colorAttachments: color.map(([view, c]) => ({
          view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [c, c, c, 1],
        })),
        depthStencilAttachment: {
          view: this.depth.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
        ...prof.ts('heightfield'),
      });
      r.draw(rp, 'hf', v, undefined, f);
      rp.end();
    };
    // North up: texture u = +x, v = +z.
    const down = view(-1, -TOP, -BOTTOM);
    pass(
      [
        [slice(this.height, l), FILL],
        [slice(this.id, l), 0],
        [slice(this.albedo, l), 0.12],
      ],
      down,
      m => m.hf && m.tag !== 'deck',
    );
    if (!this.hasDeck) return;
    // Seen from below only undersides survive back-face culling, which is how deck soffits are found. That image is
    // mirrored in u, hence the flip pass.
    const deck = (m: StaticMesh) => m.hf && m.tag === 'deck',
      rest: [GPUTextureView, number][] = [
        [slice(tmp[1]), 0],
        [slice(tmp[2]), 0],
      ];
    pass([[slice(this.deck, 2 * l + 1), -NO_DECK], ...rest], down, deck);
    pass([[slice(tmp[0]), NO_DECK], ...rest], view(1, BOTTOM, TOP), deck);
  }
}
