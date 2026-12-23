/** Kit: the real geometry on and around buildings that a flat wall cannot give: porches, cornices, awnings, signs, fire
 *  escapes, balconies, roof plant, fences, hedges. A tile is furnished once when it arrives (place, a little per call).
 *  What was decided stays on the CPU in cells of 64 m; only cells near the camera own instances. */
import type { Ctx } from '../../game/api';
import type { LightDesc } from '../../render/lights';
import type { MeshId } from '../../render/instances';
import type { Renderer } from '../../render/renderer';
import { packLoad } from '../../core/pack';
import type { ShopPlace } from '../facades/shops';
import { APART, LEAVE, type KitMeta, type Piece, type TypeRec } from './format';
import { furnish } from './furnish';
import { CELL, inSeason, Pen, STRIDE, type Lamp, type Season } from './pen';
import type { Kit } from './place/common';
import { readSite, type GroundAt, type Records } from './site';
import { burns, SIGN_BYTES, SIGN_CAP, SignBook } from './signs';
import { Solids, type Standing } from './solid';
import { Walks } from './walks';

export interface KitApi {
  /** the meshes are on the GPU */
  readonly ready: Promise<void>;
  /** Furnishes a tile a little at a time; true = call again. words = wall vertices of the tile after prepareWalls. Its
   *  storefronts must have been added to facades before. */
  place(tile: string, d: { words: Uint32Array | null }): boolean;
  remove(tile: string): void;
  /** the same under the names of the first agreement */
  tile(tile: string, d: { words: Uint32Array | null }): boolean;
  drop(tile: string): void;
  /** Lab pages: arrays of buildings.pack, a ground query and the distance to the nearest walkway. In the game all of
   *  them come from ctx.city. */
  setBuildings(a: Records): void;
  ground: GroundAt | null;
  walks: ((x: number, z: number) => number) | null;
  /** instance type of a piece with these options (`opts`) */
  type(p: Piece, options: number): number;
  /** lettering records of signs, awnings and billboards */
  readonly signs: SignBook;
  readonly stats: {
    tiles: number;
    pieces: number;
    live: number;
    blocks: number;
    types: number;
    signs: number;
    lamps: number;
    placeMs: number;
    ringMs: number;
  };
}

/** ms of one place() call, instances created per frame, distance at which porch lamps are real lights */
export const TUNE = { slice: 0.6, perFrame: 2500, lampReach: 95, lamps: 90 };

/** what one block of instances is made from */
interface List extends Standing {
  season: Season;
  far: number;
  r: number;
  /** the tile is still there */
  alive: boolean;
  swap: Swap[];
}

/** a building whose drawn balconies or cornices disappear while all of its pieces stand: parts = lists it is in, up =
 *  how many of them are alive */
interface Swap {
  b: number;
  what: 'balcony' | 'cornice';
  parts: number;
  up: number;
}

interface Job {
  step: Generator<void>;
  pen: Pen;
  ms: number;
}

/** A piece before it is cut into instance types: for every part and LOD its place among the vertices on the GPU, its
 *  triangles and the option group of each of them. */
interface Stock {
  rec: TypeRec;
  lods: { base: number; idx: Uint32Array; group: Uint8Array }[][];
  cuts: Map<number, { id: number; far: number }>;
}

const NONE = new Uint32Array(0);

/** m: a cell loses its instances this far beyond their range, and it is wide itself. Balconies and cornices are drawn
 *  all the way out there, since the painted ones come back only then. */
const LINGER = 45,
  BAND = LINGER + CELL * 1.42;

export function installKit(r: Renderer, ctx?: Ctx): KitApi {
  const d = r.gpu.device,
    F = r.modules.facades,
    signs = new SignBook(d, F?.signs),
    stock = new Map<Piece, Stock>(),
    jobs = new Map<string, Job>(),
    rooms = new Map<string, Lamp[]>(),
    solids = ctx ? new Solids(r, ctx) : null;
  let lists: List[] = [],
    pack = false,
    failed = 0,
    records: Records | null = null,
    names: string[] | null = null;
  const stats: KitApi['stats'] = {
    tiles: 0,
    pieces: 0,
    live: 0,
    blocks: 0,
    types: 0,
    signs: 0,
    lamps: 0,
    placeMs: 0,
    ringMs: 0,
  };
  const layout = d.createBindGroupLayout({
      label: 'kit',
      entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }],
    }),
    group = d.createBindGroup({
      layout,
      entries: [{ binding: 0, resource: { buffer: signs.buffer, size: SIGN_BYTES * SIGN_CAP } }],
    });
  for (const cut of [false, true])
    r.surfaces.register({
      name: cut ? 'kit_cut' : 'kit',
      code: '/src/city/kit/kit.surface.wgsl',
      vertex: 'mesh',
      instanced: true,
      alphaTest: cut,
      cull: cut ? 'none' : 'back',
      passes: ['gbuffer', 'shadow', 'cube'],
      group3: { layout, group: () => group },
    });
  const ready = r.track(
    packLoad('/kit/kit.pack').then(p => {
      const v = p.arrays.v as Uint32Array,
        i = p.arrays.i as Uint32Array;
      for (const t of (p.meta as unknown as KitMeta).types)
        stock.set(t.name, {
          rec: t,
          cuts: new Map(),
          lods: t.parts.map(q =>
            q.lods.map(l => {
              const w = v.subarray(l.v0 * 8, (l.v0 + l.nv) * 8),
                idx = i.slice(l.i0, l.i0 + l.ni);
              return {
                base: r.instances.addMesh(w, NONE).baseVertex,
                idx,
                group: Uint8Array.from({ length: l.ni / 3 }, (_, k) => (w[idx[k * 3] * 8 + 7] >>> 22) & 15),
              };
            }),
          ),
        });
      pack = true;
    }),
  );
  /** The instance type of a piece with these options, made when it is first asked for. It ends where its last LOD does,
   *  which can be earlier than for the whole piece. */
  function cut(p: Piece, options: number): { id: number; far: number } | null {
    const s = stock.get(p);
    if (!s) return null;
    const split = APART[p] ?? 0,
      set = (options & split) >>> 0;
    let c = s.cuts.get(set);
    if (c) return c;
    let far = 0;
    const has = (g: number) => !g || !((split >>> (17 + g)) & 1) || ((set >>> (17 + g)) & 1) > 0,
      parts = s.rec.parts
        .map((q, k) => {
          const lods = q.lods.map((l, j) => {
            const m = s.lods[k][j],
              idx = m.idx.filter((_, n) => has(m.group[(n / 3) | 0])),
              mesh: MeshId = { ...r.instances.addMesh(NONE, idx), baseVertex: m.base };
            return { mesh, maxDist: l.far };
          });
          while (lods.length && !lods[lods.length - 1].mesh.count) lods.pop();
          if (lods.length) {
            const z = lods[lods.length - 1];
            far = Math.max(far, z.maxDist);
            if (!(p in LEAVE)) z.maxDist += BAND;
          }
          return { surface: q.surface, shadow: q.shadow > 0, shadowDist: q.shadow, lods };
        })
        .filter(q => q.lods.length);
    s.cuts.set(
      set,
      (c = {
        far,
        id: r.instances.defineType({
          name: `kit:${p}.${(set >>> 18).toString(16)}`,
          center: s.rec.center,
          radius: s.rec.radius,
          parts,
        }),
      }),
    );
    stats.types++;
    return c;
  }
  const groundAt: GroundAt = (x, z, y) =>
    api.ground ? api.ground(x, z, y) : ctx?.city ? ctx.city.ground(x, z, y) : null;

  const hoods = () =>
    names ?? ((names = (ctx?.city as any)?.data?.hoods?.map((h: { name: string }) => h.name) ?? null) || []);
  // the pavements of the whole city are sorted once, a few hundred per step, before the first tile
  let paths: Walks | null = null,
    sorting: Generator<void> | null = null;
  function* sortWalks(): Generator<void> {
    const D = (ctx?.city as any)?.data,
      w = new Walks();
    let n = 0;
    for (const e of D?.walkEdges ?? []) {
      if (e.kind !== 'crosswalk') {
        const a = D.walkNodes[e.a].pos,
          b = D.walkNodes[e.b].pos;
        w.add(a[0], a[2], b[0], b[2], e.width);
      }
      if (++n % 300 === 0) yield;
    }
    paths = w;
  }

  // ---- furnishing
  function* work(tile: string, words: Uint32Array, pen: Pen): Generator<void> {
    const R = records ?? ((ctx?.city as any)?.data?.buildings as Records | undefined);
    if (!R || !F) return;
    const T = F.table,
      shops = new Map<number, ShopPlace[]>(),
      gone = replacedBy(r, R),
      n = words.length >> 3;
    for (const s of F.shopsOf(tile) as ShopPlace[]) {
      const l = shops.get(s.building);
      if (l) l.push(s);
      else shops.set(s.building, [s]);
    }
    while (!paths) {
      (sorting ??= sortWalks()).next();
      yield;
    }
    const net: Walks = paths;
    const kit: Kit = {
      tile,
      pen,
      signs,
      ground: groundAt,
      facades: F,
      street: b => (ctx?.city as any)?.data?.buildingNames?.[R.street?.[b]] ?? '',
      hood: b => hoods()[R.hood?.[b]] ?? '',
      walks: (x, z) => api.walks?.(x, z) ?? net.gap(x, z),
    };
    for (let i = 0, e; i < n; i = e) {
      const b = words[i * 8 + 6] & 0x3ffff;
      e = i + 1;
      while (e < n && (words[e * 8 + 6] & 0x3ffff) === b) e++;
      if (!T.plans[b] || gone(b)) continue;
      try {
        const s = readSite(b, words.subarray(i * 8, e * 8), R, T.plans[b], T.styles[b], shops.get(b) ?? []);
        yield;
        if (s) {
          yield* furnish(s, kit);
          yield;
        }
      } catch (x) {
        if (!failed++) console.error(`[kit] building ${b} stays bare`, x);
      } // one odd building must not stop its tile
    }
  }
  function settle(tile: string, pen: Pen) {
    const lamps: Lamp[] = [],
      swaps = { balcony: new Map<number, Swap>(), cornice: new Map<number, Swap>() };
    for (const c of pen.cells.values()) {
      lamps.push(...c.lamps);
      for (const b of c.bags.values()) {
        const p = b.piece,
          t = cut(p, b.set);
        if (!t) continue;
        const f = b.f.slice(0, b.n * STRIDE),
          l: List = {
            tile,
            piece: p,
            type: t.id,
            season: b.season,
            loose: b.loose,
            n: b.n,
            f,
            u: new Uint32Array(f.buffer),
            far: t.far,
            x: (c.x + 0.5) * CELL,
            z: (c.z + 0.5) * CELL,
            r: CELL * 0.71,
            block: null,
            alive: true,
            swap: [],
          };
        lists.push(l);
        if (p === 'balcony' || p === 'cornice')
          for (let i = 0, was = -1; i < b.n; i++) {
            const q = l.u[i * STRIDE + 13] & 0x3ffff;
            if (q === was || !pen.swap[p].has(q)) continue;
            was = q;
            let s = swaps[p].get(q);
            if (!s) swaps[p].set(q, (s = { b: q, what: p, parts: 0, up: 0 }));
            if (!l.swap.includes(s)) {
              l.swap.push(s);
              s.parts++;
            }
          }
      }
    }
    rooms.set(tile, lamps);
    stats.pieces += pen.count;
    stats.tiles = rooms.size;
    cam[0] = 1e9;
  }

  // ---- ring of living cells
  const cam = [1e9, 0, 1],
    M = new Float32Array(16);
  let want: List[] = [],
    day = -1,
    hold: (() => void) | null = null;
  M[15] = 1;
  const spawn = (l: List) => {
    const b = (l.block = r.instances.addBlock(l.type, l.n)),
      { f, u } = l;
    for (let i = 0, o = 0; i < l.n; i++, o += STRIDE) {
      for (let k = 0; k < 4; k++) {
        M[k * 4] = f[o + k];
        M[k * 4 + 1] = f[o + 4 + k];
        M[k * 4 + 2] = f[o + 8 + k];
      }
      r.instances.setMat(b, i, M, u[o + 12], u[o + 13]);
    }
    r.instances.commit(b);
    solids?.add(l);
    stats.live += l.n;
    stats.blocks++;
    for (const s of l.swap) if (++s.up === s.parts) F?.near?.(s.b, true, s.what);
  };
  const kill = (l: List) => {
    if (!l.block) return;
    solids?.remove(l);
    r.instances.removeBlock(l.block);
    l.block = null;
    stats.live -= l.n;
    stats.blocks--;
    for (const s of l.swap) if (s.up-- === s.parts) F?.near?.(s.b, false, s.what);
  };
  function ring() {
    const [x, , z] = r.camera.pos,
      k = Math.max(
        0.5,
        r.lodScale * Math.min(1, Math.tan(r.camera.fovY / 2) / 0.4663),
      ) /* long lenses reach further, as in the culling */,
      t0 = performance.now(),
      today = Math.floor(r.env.doy);
    if (Math.hypot(x - cam[0], z - cam[1]) > 6 || today !== day || Math.abs(k - cam[2]) > 0.03) {
      cam[0] = x;
      cam[1] = z;
      cam[2] = k;
      day = today;
      want = [];
      for (const l of lists) {
        const q = Math.hypot(l.x - x, l.z - z) - l.r,
          far = l.far / k,
          there = inSeason(l.season, day);
        if (!l.block) {
          if (there && q < far + 10) want.push(l);
        } else if (!there || q > far + LINGER) kill(l);
      }
      want.sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z));
    }
    for (let n = 0; want.length && n < TUNE.perFrame;) {
      const l = want.pop()!;
      if (l.block || !l.alive) continue;
      spawn(l);
      n += l.n + 8;
    }
    if (want.length && !hold) void r.track(new Promise<void>(f => (hold = f)));
    else if (!want.length && hold) {
      hold();
      hold = null;
    }
    stats.ringMs = performance.now() - t0;
  }

  // ---- porch lamps and shop lamps close to the camera really light the street
  const lights: LightDesc[] = [],
    spare: LightDesc[] = [];
  let clock = 0;
  r.lights.groups.add(lights);
  function shine(dt: number) {
    clock -= dt;
    if (clock > 0) return;
    clock = 0.25;
    while (lights.length) spare.push(lights.pop()!);
    if (r.env.streetLights < 0.01) return;
    const [x, , z] = r.camera.pos,
      near: [number, Lamp][] = [];
    for (const l of rooms.values())
      for (const q of l) {
        const s = (q.x - x) ** 2 + (q.z - z) ** 2;
        if (s < TUNE.lampReach ** 2 && (!q.hours || burns(q.hours, r.env.lit))) near.push([s, q]);
      }
    near.sort((a, b) => a[0] - b[0]);
    for (const [s, q] of near.slice(0, TUNE.lamps)) {
      const l = spare.pop() ?? {
        type: 'point',
        pos: [0, 0, 0],
        color: [1, 1, 1],
        intensity: 0,
        radius: 0,
        dir: [0, 1, 0],
        inner: 0.2,
        outer: 0.85,
        street: true,
        size: 0.05,
      };
      l.type = q.beam ? 'spot' : 'point';
      l.dir![1] = q.beam || 1;
      l.pos[0] = q.x;
      l.pos[1] = q.y;
      l.pos[2] = q.z;
      l.color = q.color as [number, number, number];
      l.radius = q.reach;
      l.intensity = q.power * Math.min(1, (TUNE.lampReach - Math.sqrt(s)) / 20);
      lights.push(l);
    }
    stats.lamps = lights.length;
  }
  r.install({
    name: 'kit',
    stage: 'upload',
    update: (_, dt) => {
      solids?.update(dt);
      ring();
      shine(dt);
    },
  });

  const api: KitApi = {
    ready,
    ground: null,
    walks: null,
    signs,
    stats,
    setBuildings: a => {
      records = a;
    },
    type: (p, options) => cut(p, options)?.id ?? -1,
    place(tile, q) {
      if (!q.words?.length || !F) return false;
      if (!pack) return true;
      let j = jobs.get(tile);
      if (!j) {
        this.remove(tile);
        const pen = new Pen();
        jobs.set(tile, (j = { step: work(tile, q.words, pen), pen, ms: 0 }));
      }
      const t0 = performance.now();
      let done = false;
      while (!done && performance.now() - t0 < TUNE.slice) done = !!j.step.next().done;
      j.ms += performance.now() - t0;
      if (!done) return true;
      jobs.delete(tile);
      settle(tile, j.pen);
      stats.placeMs = +j.ms.toFixed(1);
      stats.signs = signs.used;
      return false;
    },
    remove(tile) {
      jobs.delete(tile);
      if (rooms.delete(tile)) {
        for (const l of lists)
          if (l.tile === tile) {
            kill(l);
            l.alive = false;
            stats.pieces -= l.n;
          }
        lists = lists.filter(l => l.tile !== tile);
      }
      signs.remove(tile);
      stats.tiles = rooms.size;
      stats.signs = signs.used;
    },
    tile(t, q) {
      return this.place(t, q);
    },
    drop(t) {
      this.remove(t);
    },
  };
  return api;
}

/** Buildings that a hand-built landmark replaces keep their vertices in the tile, but nobody draws them. */
function replacedBy(r: Renderer, R: Records): (b: number) => boolean {
  const L = r.modules.landmarks?.replaced as
    { buildings: Set<number>; footprints: { ring: [number, number][] }[] } | undefined;
  if (!L) return () => false;
  const inside = (p: [number, number][], x: number, z: number) => {
    let c = false;
    for (let i = 0, k = p.length - 1; i < p.length; k = i++)
      if (p[i][1] > z !== p[k][1] > z && x < p[i][0] + ((z - p[i][1]) / (p[k][1] - p[i][1])) * (p[k][0] - p[i][0]))
        c = !c;
    return c;
  };
  return b =>
    (R.cid?.[b] ? L.buildings.has(R.cid[b]) : false) || L.footprints.some(f => inside(f.ring, R.cx[b], R.cz[b]));
}
