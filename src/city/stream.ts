/** Keeps the city around the player loaded. Three rings: full tiles to 450 m, LOD tiles to 1.5 km, one far mesh beyond.
 *  Workers fetch and prepare (tile.worker.ts); this file decides what is wanted, uploads under a time budget and hands
 *  every layer to the module that draws it. */
import type { CityTile, Ctx } from '../game/api';
import type { Vec3 } from '../core/math';
import type { StaticMesh } from '../render/statics';
import { MAT, MATERIALS, SURFACE_TAGS, type SurfaceTag } from '../materials/table';
import classes from '../../data/building_classes.json';
import type { CityData, TileRow } from './data';
import { createLayers, type Layers } from './layers';
import type { Ground } from './query';
import type {
  Chunks,
  FarOut,
  LodOut,
  MeshOut,
  NearOut,
  Part,
  PropsOut,
  Range,
  Reply,
  Request,
  Setup,
} from './tile.worker';

export const TUNE = {
  /** ring radii in metres to the tile's edge, and how much further a loaded tile may drift before it goes */
  near: 450,
  lod: 1500,
  keepNear: 96,
  keepLod: 160,
  /** seconds of driving that the rings reach ahead */
  lead: 3,
  /** colliders are added inside and dropped outside */
  solid: 220,
  solidOff: 300,
  /** main-thread milliseconds per frame while driving, and while the screen is black */
  ms: 1.5,
  darkMs: 12,
  /** 32-bit words per upload step */
  slice: 1 << 16,
  workers: 3,
  inflight: 2,
};

type Step = () => boolean | void;

interface Slot {
  kind: 'near' | 'lod';
  tile: Tile;
  state: 'idle' | 'asked' | 'loading' | 'live' | 'broken';
  want: boolean;
  /** priority, low = first */
  p: number;
  shown: boolean;
  vb: GPUBuffer | null;
  ib: GPUBuffer | null;
  bytes: number;
  recs: StaticMesh[];
  water: StaticMesh[];
  /** props groups placed so far */
  keys: string[];
  props: PropsOut | null;
  stalls: Float32Array | null;
  chunks: Chunks | null;
  /** per chunk: 1 = collider added */
  solid: Uint8Array | null;
  /** the last visit's leftovers under the tile's own name, still to be removed */
  left: Step | null;
  /** failed downloads in a row */
  fails: number;
}

interface Tile {
  row: TileRow;
  key: string;
  x: number;
  z: number;
  d: number;
  near: Slot;
  lod: Slot;
  event: CityTile | null;
  far: FarPart | null;
}

interface FarPart {
  block: Block;
  recs: StaticMesh[];
  off: boolean;
}

interface Block {
  recs: StaticMesh[];
  parts: FarPart[];
  hidden: number;
}

interface Focus {
  x: number;
  z: number;
  /** added to every distance */
  bias: number;
  solid: boolean;
}

const T = 256,
  KINDS = ['ground', 'building', 'other'] as const,
  now = () => performance.now();

const slot = (kind: Slot['kind'], tile: Tile): Slot => ({
  kind,
  tile,
  state: 'idle',
  want: false,
  p: 0,
  shown: false,
  vb: null,
  ib: null,
  bytes: 0,
  recs: [],
  water: [],
  keys: [],
  props: null,
  stalls: null,
  chunks: null,
  solid: null,
  left: null,
  fails: 0,
});

const boxDist = (t: Tile, x: number, z: number) =>
  Math.hypot(Math.max(t.x - x, 0, x - t.x - T), Math.max(t.z - z, 0, z - t.z - T));

export class Streamer {
  readonly tiles: Tile[];

  readonly stats = {
    near: 0,
    lod: 0,
    asked: 0,
    waiting: 0,
    solids: 0,
    bytes: 0,
    loads: 0,
    unloads: 0,
    workerMs: 0,
    /** main thread, this frame and worst */
    ms: 0,
    maxMs: 0,
  };

  /** longest single step of each kind in ms, and the steps of this frame */
  readonly worst: Record<string, number> = {};
  readonly did: string[] = [];
  /** everything within 150 m is on screen and solid */
  ready = false;
  private pool: { w: Worker; n: number }[] = [];
  private asked = new Map<number, Slot | null>();
  private id = 0;
  private serial = 0;
  private loading: { slot: Slot | null; steps: Step[] }[] = [];
  private drops: Step[] = [];
  private events: { live: boolean; t: CityTile }[] = [];
  private foci: Focus[] = Array.from({ length: 8 }, () => ({ x: 1e9, z: 1e9, bias: 0, solid: false }));
  private nf = 0;
  private targets: { p: Vec3; until: number }[] = [];
  private stale = true;
  private px = 1e9;
  private pz = 1e9;
  private vx = 0;
  private vz = 0;
  private sx = 1e9;
  private sz = 1e9;
  private solidStale = true;
  private farReady = false;
  private farEnd: (() => void) | null = null;
  private hold: (() => void) | null = null;
  private wake: (() => void) | null = null;
  private ticked = 0;
  private dark = false;
  private layers: Layers;
  private surf: Record<Part, string>;
  private plain: Setup['plain'];

  constructor(
    private ctx: Ctx,
    private D: CityData,
    private ground: Ground,
    private hidden: Uint8Array | null,
  ) {
    this.tiles = D.index.tiles.map(row => {
      const t = {
        row,
        key: `${row.ix}_${row.iz}`,
        x: row.ix * T,
        z: row.iz * T,
        d: 1e9,
        event: null,
        far: null,
      } as unknown as Tile;
      t.near = slot('near', t);
      t.lod = slot('lod', t);
      return t;
    });
    const has = (n: string) => ctx.r.surfaces.all.has(n),
      P = (this.plain = {
        ground: !has('ground'),
        marks: !has('marking'),
        walls: !has('facade'),
        water: !has('water'),
      }),
      g = P.ground ? 'world_basic' : 'ground';
    this.surf = {
      ground: g,
      deck: g,
      marks: P.marks ? 'decal_basic' : 'marking',
      walls: P.walls ? 'world_basic' : 'facade',
      water: P.water ? 'world_basic' : 'water',
    };
    this.layers = createLayers(ctx, D);
  }

  /** Start the workers and ask for the far mesh, which covers everything until the tiles arrive. */
  start() {
    const { D } = this,
      setup: Setup = {
        base: D.base,
        stamp: D.index.stamp,
        tags: Uint8Array.from(MATERIALS, m =>
          Math.max(0, SURFACE_TAGS.indexOf((m.surface ?? 'asphalt') as SurfaceTag)),
        ),
        mats: MAT,
        b: D.buildings,
        hidden: this.hidden,
        terrain: D.terrain,
        tiles: Int32Array.from(D.index.tiles.flatMap(t => [t.ix, t.iz])),
        plain: this.plain,
        wallMat: Uint8Array.from(classes.walls, w => (MAT as Record<string, number>)[w.materials[0]] ?? MAT.brick_red),
      };
    for (let k = 0; k < TUNE.workers; k++) {
      const one = { w: new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' }), n: 0 };
      this.pool.push(one);
      one.w.onmessage = e => {
        one.n--;
        this.reply(e.data as Reply);
      };
      one.w.onerror = e => console.error('[city] worker: ' + e.message);
      one.w.postMessage(setup);
    }
    this.post({ id: ++this.id, kind: 'far' }, null);
  }

  dispose() {
    for (const p of this.pool) p.w.terminate();
    this.pool = [];
    for (const t of this.tiles) for (const s of [t.near, t.lod]) this.drop(s);
    for (const f of this.drops.splice(0)) f();
    this.farEnd?.();
    this.hold?.();
  }

  // ---------------------------------------------------------------- once per frame
  /** `dark`: nothing moves on screen (loading, fades), so more time may be spent. */
  update(dt: number, dark: boolean) {
    this.ticked = now();
    this.dark = dark;
    if (this.events.length)
      for (const e of this.events.splice(0)) this.ctx.bus.emit('tile', { key: e.t.key, live: e.live, tile: e.t });
    const [x, , z] = this.ctx.player.pos;
    if (dt > 0) {
      const vx = (x - this.px) / dt,
        vz = (z - this.pz) / dt,
        k = Math.min(1, dt * 4),
        jump = Math.hypot(vx, vz) > 200;
      this.vx = jump ? 0 : this.vx + (vx - this.vx) * k;
      this.vz = jump ? 0 : this.vz + (vz - this.vz) * k;
      this.px = x;
      this.pz = z;
    }
    this.pump(dark ? TUNE.darkMs : TUNE.ms);
  }

  private time<R>(name: string, f: () => R): R {
    const t = now(),
      r = f(),
      ms = now() - t;
    if (ms > (this.worst[name] ?? 0)) this.worst[name] = +ms.toFixed(2);
    this.did.push(name);
    return r;
  }

  private pump(budget: number) {
    const t0 = now(),
      S = this.stats;
    this.did.length = 0;
    this.focus();
    if (this.stale) this.time('plan', () => this.plan());
    this.ask();
    // one unload per frame whatever happens, so that memory cannot creep up on a fast drive; then loading; then the
    // rest of the unloads
    const unload = () => {
      this.time('unload', this.drops.shift()!);
    };
    if (this.drops.length) unload();
    for (let n = 0; this.loading.length && (!n || now() - t0 < budget); n++) this.step();
    while (this.drops.length && now() - t0 < budget) unload();
    const c = this.foci[0];
    if (this.solidStale || Math.hypot(c.x - this.sx, c.z - this.sz) > 8) this.time('solids', () => this.solids());
    this.ready = this.farReady && this.have(c.x, c.z, 150, 150);
    const busy = !this.farReady || this.asked.size > 0 || this.loading.length > 0; // screenshots wait for this
    if (busy && !this.hold) this.ctx.r.track(new Promise<void>(f => (this.hold = f)));
    else if (!busy && this.hold) {
      this.hold();
      this.hold = null;
    }
    S.asked = this.asked.size;
    S.waiting = this.loading.length;
    S.ms = now() - t0;
    S.maxMs = Math.max(S.maxMs, S.ms);
  }

  // ---------------------------------------------------------------- what is wanted
  /** Points the rings are drawn around: the car, where it will be in a moment, a camera that has left the car, places
   *  somebody asked for. */
  private focus() {
    const [x, , z] = this.ctx.player.pos,
      c = this.ctx.r.camera.pos,
      F = this.foci,
      t = now();
    let n = 0,
      moved = false;
    const add = (x: number, z: number, bias: number, solid: boolean) => {
      if (n >= F.length) return;
      const f = F[n++];
      if (Math.hypot(f.x - x, f.z - z) > 8 || f.bias !== bias) {
        f.x = x;
        f.z = z;
        f.bias = bias;
        moved = true;
      }
      f.solid = solid;
    };
    add(x, z, 0, true);
    if (this.targets.length) this.targets = this.targets.filter(q => q.until > t);
    for (const q of this.targets) add(q.p[0], q.p[2], 0, true);
    if (Math.hypot(this.vx, this.vz) > 6) add(x + this.vx * TUNE.lead, z + this.vz * TUNE.lead, 20, false);
    if (Math.hypot(c[0] - x, c[2] - z) > 120) add(c[0], c[2], 0, false);
    if (moved || n !== this.nf) {
      this.nf = n;
      this.stale = true;
    }
  }

  private plan() {
    this.stale = false;
    const R = TUNE;
    for (const t of this.tiles) {
      let d = 1e9;
      for (let i = 0; i < this.nf; i++) {
        const f = this.foci[i];
        d = Math.min(d, f.bias + boxDist(t, f.x, f.z));
      }
      const { near, lod } = t;
      t.d = d;
      near.p = d;
      lod.p = d * 0.6 + 40; // the light LOD tile of a place comes before its heavy one, unless we stand in it
      near.want = t.row.bytes > 0 && d < R.near + (near.state === 'idle' ? 0 : R.keepNear);
      lod.want = t.row.lod > 0 && d < R.lod + (lod.state === 'idle' ? 0 : R.keepLod);
      if (!near.want && near.state !== 'asked') this.drop(near);
      if (!lod.want && lod.state !== 'asked') this.drop(lod);
    }
  }

  private ask() {
    while (this.asked.size < this.pool.length * TUNE.inflight) {
      let best: Slot | null = null;
      for (const t of this.tiles) {
        const { near: a, lod: b } = t;
        if (a.want && a.state === 'idle' && (!best || a.p < best.p)) best = a;
        if (b.want && b.state === 'idle' && (!best || b.p < best.p)) best = b;
      }
      if (!best) return;
      best.state = 'asked';
      this.post({ id: ++this.id, kind: best.kind, ix: best.tile.row.ix, iz: best.tile.row.iz }, best);
    }
  }

  private post(m: Request, s: Slot | null) {
    let w = this.pool[0];
    for (const q of this.pool) if (q.n < w.n) w = q;
    w.n++;
    this.asked.set(m.id, s);
    w.w.postMessage(m);
  }

  private reply(r: Reply) {
    const t0 = now(),
      s = this.asked.get(r.id);
    this.asked.delete(r.id);
    this.stats.workerMs += r.ms;
    this.stats.loads++;
    if (r.error) {
      console.error(`[city] ${s ? s.kind + ' ' + s.tile.key : 'far'}: ${r.error}`);
      if (s) {
        s.state = 'broken';
        setTimeout(
          () => {
            if (s.state === 'broken') s.state = 'idle';
          },
          5000 * 2 ** Math.min(6, s.fails++),
        );
      } else this.farReady = true;
    } // asked for again after 5, 10, 20 ... seconds
    else if (r.far) this.loading.push({ slot: null, steps: this.takeFar(r.far) });
    else if (s && !s.want) s.state = 'idle';
    else if (s) {
      s.left?.();
      s.state = 'loading';
      this.loading.push({ slot: s, steps: r.near ? this.takeNear(s, r.near) : this.takeLod(s, r.lod!) });
    }
    this.worst.reply = Math.max(this.worst.reply ?? 0, now() - t0);
    this.wake?.();
  }

  // ---------------------------------------------------------------- arriving
  /** One step of the most urgent arrival. Steps are cut so that none takes longer than a millisecond or two; `true` =
   *  call again. */
  private step() {
    const L = this.loading,
      p = (i: number) => L[i].slot?.p ?? -1;
    let b = 0;
    for (let i = 1; i < L.length; i++) if (p(i) < p(b)) b = i;
    const j = L[b],
      f = j.steps[0];
    if (this.time(f.name, f)) return;
    j.steps.shift();
    if (j.steps.length) return;
    L.splice(L.indexOf(j), 1);
    if (j.slot) {
      j.slot.state = 'live';
      this.stats[j.slot.kind]++;
      this.announce(j.slot.tile);
    }
  }

  private takeNear(s: Slot, o: NearOut): Step[] {
    const { key, row } = s.tile,
      L = this.layers;
    this.ground.set(row.ix, row.iz, { ground: o.ground, deck: o.deck, mask: o.mask, deckMask: o.deckMask });
    this.solidify(s, o.chunks);
    s.props = o.props;
    s.stalls = o.stalls;
    return [
      function shops() {
        L.shops(key, o);
      },
      ...this.mesh(s, o.mesh),
      ...this.place(s, o.props),
      ...L.near(key, o),
    ];
  }

  private takeLod(s: Slot, o: LodOut): Step[] {
    this.solidify(s, o.chunks);
    s.props = o.props;
    return [...this.mesh(s, o.mesh), ...this.layers.lod(s.tile.key, o), ...this.place(s, o.props)];
  }

  private solidify(s: Slot, c: Chunks) {
    s.chunks = c;
    s.solid = new Uint8Array(c.head.length / 8);
    this.solidStale = true;
  }

  /** one step per group of props; every group has its own key, so removing them can be spread out as well */
  private place(s: Slot, o: PropsOut | null): Step[] {
    const L = this.layers;
    return !o
      ? []
      : Array.from({ length: o.at.length - 1 }, (_, k) => {
          const key = `${s.kind}:${s.tile.key}:${++this.serial}`;
          return function props() {
            s.keys.push(key);
            L.props(key, o, o.at[k], o.at[k + 1]);
          };
        });
  }

  private mesh(s: Slot, m: MeshOut): Step[] {
    return this.upload(
      s.kind + ' ' + s.tile.key,
      m,
      (vb, ib) => {
        for (const r of m.ranges) (r.part === 'water' ? s.water : s.recs).push(this.record(r, vb, ib));
        this.show(s, true);
      },
      (vb, ib) => {
        s.vb = vb;
        s.ib = ib;
        s.bytes = vb.size + ib.size;
        this.count(s.bytes);
      },
    );
  }

  /** Copy to the GPU in slices, then show everything at once. */
  private upload(
    label: string,
    m: { v: Uint32Array; i: Uint32Array },
    show: (vb: GPUBuffer, ib: GPUBuffer) => void,
    made?: (vb: GPUBuffer, ib: GPUBuffer) => void,
  ): Step[] {
    const { device: d, queue: q } = this.ctx.gpu,
      B = GPUBufferUsage;
    let vb!: GPUBuffer,
      ib!: GPUBuffer,
      at = 0;
    const slice = (b: GPUBuffer, src: Uint32Array) => {
      const n = Math.min(TUNE.slice, src.length - at);
      if (n) q.writeBuffer(b, at * 4, src as Uint32Array<ArrayBuffer>, at, n);
      at += n;
      if (at < src.length) return true;
      at = 0;
      return false;
    };
    return [
      function buffers() {
        vb = d.createBuffer({ label, size: Math.max(32, m.v.byteLength), usage: B.VERTEX | B.COPY_DST });
        ib = d.createBuffer({ label, size: Math.max(16, m.i.byteLength), usage: B.INDEX | B.COPY_DST });
        made?.(vb, ib);
      },
      function vertices() {
        return slice(vb, m.v);
      },
      function indices() {
        return slice(ib, m.i);
      },
      function commit() {
        show(vb, ib);
      },
    ];
  }

  private count(bytes: number) {
    this.ctx.r.statics.bytes += bytes;
    this.stats.bytes += bytes;
  }

  private record(r: Range, vb: GPUBuffer, ib: GPUBuffer, shadow = r.part === 'walls' || r.part === 'deck'): StaticMesh {
    const solid = r.part !== 'marks';
    return {
      surface: this.surf[r.part],
      vb,
      ib,
      first: r.first,
      count: r.count,
      min: r.min,
      max: r.max,
      shadow,
      hf: solid,
      cube: solid,
      visible: true,
      near: 0,
      far: solid ? Infinity : TUNE.near,
      tag: r.part === 'deck' ? 'deck' : undefined,
      bytes: 0,
    };
  }

  // ---------------------------------------------------------------- which level draws a tile
  private list(a: StaticMesh[], on: boolean) {
    const S = this.ctx.r.statics;
    for (const m of a)
      if (on) S.list.add(m);
      else S.list.delete(m);
    if (a.length) S.version++;
  }

  /** Full detail replaces the LOD mesh (all but its water), which replaces the tile's part of the far mesh. */
  private show(s: Slot, on: boolean) {
    const { near, lod } = s.tile;
    s.shown = on;
    if (s === near) {
      this.list(s.recs, on);
      if (lod.shown) this.list(lod.recs, !on);
    } else {
      this.list(s.water, on);
      if (!near.shown) this.list(s.recs, on);
      this.far(s.tile, !on);
    }
  }

  private drop(s: Slot) {
    if (s.state === 'idle') return;
    const t = s.tile,
      was = s.state;
    s.state = 'idle';
    if (was === 'broken') return;
    if (was === 'live') this.stats[s.kind]--;
    else this.loading = this.loading.filter(j => j.slot !== s);
    this.stats.unloads++;
    if (s === t.near) {
      this.ground.set(t.row.ix, t.row.iz, null);
      if (t.event) {
        this.events.push({ live: false, t: t.event });
        t.event = null;
      }
    }
    if (s.shown) this.show(s, false);
    if (s.solid) for (let k = 0; k < s.solid.length; k++) if (s.solid[k]) this.solid(s, k, false);
    // out of sight at once, the rest a step at a time. What the modules keep under the tile's name must be gone before
    // it is loaded again
    const { vb, ib, keys, bytes, kind } = s,
      end = () => {
        if (s.left !== end) return;
        s.left = null;
        this.layers.gone(t.key, kind);
      };
    s.left?.();
    Object.assign(s, slot(kind, t));
    s.left = end;
    for (const k of keys) this.drops.push(() => this.layers.remove(k));
    this.drops.push(() => {
      vb?.destroy();
      ib?.destroy();
      this.count(-bytes);
      end();
    });
  }

  /** Full detail and tall props of a tile are both there: tell traffic, people and audio. Sent with the next update, so
   *  that modules created after the city hear it too. */
  private announce(t: Tile) {
    if (t.event || t.near.state !== 'live' || (t.row.lod > 0 && t.lod.state !== 'live' && t.lod.state !== 'broken'))
      return;
    const a = t.near.props,
      b = t.lod.props,
      n = (a?.types.length ?? 0) + (b?.types.length ?? 0),
      props = new Float32Array(n * 4),
      seeds = new Uint32Array(n),
      propTypes: string[] = [];
    let k = 0;
    for (const p of [a, b])
      if (p) {
        props.set(p.pos, k * 4);
        seeds.set(p.seeds, k);
        k += p.types.length;
        for (const i of p.types) propTypes.push(this.D.index.propTypes[i]);
      }
    t.event = { key: t.key, ix: t.row.ix, iz: t.row.iz, stalls: t.near.stalls!, propTypes, props, seeds };
    this.events.push({ live: true, t: t.event });
  }

  // ---------------------------------------------------------------- beyond the rings
  private takeFar(o: FarOut): Step[] {
    return this.upload('far', o.mesh, (vb, ib) => {
      const rec = (r: Range) => this.record(r, vb, ib, false),
        tiles = new Map(this.tiles.map(t => [t.key, t])),
        blocks = new Map<string, Block>(),
        rim = o.rim.map(rec);
      this.count(vb.size + ib.size);
      this.list(rim, true);
      this.farEnd = () => {
        this.list(rim, false);
        for (const b of blocks.values()) for (const a of [b.recs, ...b.parts.map(p => p.recs)]) this.list(a, false);
        vb.destroy();
        ib.destroy();
        this.count(-vb.size - ib.size);
        this.farEnd = null;
      };
      for (const b of o.blocks) {
        const B: Block = { recs: b.ranges.map(rec), parts: [], hidden: 0 };
        blocks.set(`${b.bx}_${b.bz}`, B);
        this.list(B.recs, true);
      }
      for (const q of o.tiles) {
        const block = blocks.get(`${Math.floor(q.ix / 4)}_${Math.floor(q.iz / 4)}`)!,
          part = { block, recs: q.ranges.map(rec), off: false };
        block.parts.push(part);
        tiles.get(`${q.ix}_${q.iz}`)!.far = part;
      }
      this.farReady = true;
      for (const t of this.tiles) if (t.lod.shown) this.far(t, false);
    });
  }

  /** Blocks of 4 x 4 tiles are drawn whole while none of their tiles is loaded, tile by tile otherwise. */
  private far(t: Tile, on: boolean) {
    const part = t.far;
    if (!part || part.off !== on) return;
    const b = part.block;
    part.off = !on;
    b.hidden += on ? -1 : 1;
    if (!on && b.hidden === 1) {
      this.list(b.recs, false);
      for (const q of b.parts) if (!q.off) this.list(q.recs, true);
    } else if (on && !b.hidden) {
      for (const q of b.parts) if (q !== part) this.list(q.recs, false);
      this.list(b.recs, true);
    } else this.list(part.recs, on);
  }

  // ---------------------------------------------------------------- colliders
  private solid(s: Slot, k: number, on: boolean) {
    const c = s.chunks!,
      h = c.head,
      o = k * 8,
      P = this.ctx.physics,
      key = `${s.kind}:${s.tile.key}:${k}`;
    s.solid![k] = on ? 1 : 0;
    this.stats.solids += on ? 1 : -1;
    if (on)
      P.addStatic(
        key,
        c.verts.subarray(h[o + 1], h[o + 1] + h[o + 2]),
        c.idx.subarray(h[o + 3], h[o + 3] + h[o + 4]),
        c.tags.subarray(h[o + 5], h[o + 5] + h[o + 4] / 3),
        KINDS[h[o]],
      );
    else P.removeStatic(key);
  }

  private solids() {
    this.solidStale = false;
    const F = this.foci;
    this.sx = F[0].x;
    this.sz = F[0].z;
    for (const t of this.tiles) {
      if (t.d > TUNE.solidOff + T) continue;
      for (const s of [t.near, t.lod]) {
        if (!s.solid) continue;
        const h = s.chunks!.head;
        for (let k = 0; k < s.solid.length; k++) {
          let d = 1e9;
          for (let i = 0; i < this.nf; i++)
            if (F[i].solid) d = Math.min(d, Math.hypot(h[k * 8 + 6] - F[i].x, h[k * 8 + 7] - F[i].z));
          if (s.solid[k] ? d > TUNE.solidOff : d < TUNE.solid) this.solid(s, k, !s.solid[k]);
        }
      }
    }
  }

  // ---------------------------------------------------------------- waiting for a place
  /** Is everything inside these radii loaded? */
  have(x: number, z: number, near: number, lod: number) {
    const ok = (s: Slot) => s.state === 'live' || s.state === 'broken';
    for (const t of this.tiles) {
      const d = boxDist(t, x, z);
      if ((d < near && t.row.bytes > 0 && !ok(t.near)) || (d < lod && t.row.lod > 0 && !ok(t.lod))) return false;
    }
    return true;
  }

  /** Loads the surroundings of p while the old place stays. The new place is kept for a few seconds after that, so the
   *  caller can move the player there. */
  async prefetch(p: Vec3) {
    const q = { p: [...p] as Vec3, until: Infinity },
      t0 = now();
    this.targets.push(q);
    this.focus();
    // work between the frames too while nothing is on screen; during boot there are no frames at all
    while (!(this.farReady && this.have(p[0], p[2], 300, 700)) && now() - t0 < 30000) {
      if (this.dark || now() - this.ticked > 60) this.pump(20);
      await new Promise<void>(f => {
        const t = setTimeout(f, 8);
        this.wake = () => {
          clearTimeout(t);
          f();
        };
      });
    }
    this.wake = null;
    this.solids();
    q.until = now() + 4000;
  }
}
