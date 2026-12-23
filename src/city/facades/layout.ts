/** Bay and floor grid of a facade, CPU side. src/city/facades/layout.wgsl is the same maths for the shader: change both
 *  together. u runs along the wall from its left end seen from outside, v is height above the building base, both in
 *  metres. */
import { hash2 } from '../../core/rng';
import { FAMILY, KIND, OPEN } from './model';

/** The part of a building's style that decides where openings go. */
export interface Plan {
  family: number;
  /** floor to floor */
  F: number;
  /** height of the first upper floor above the base = plinth + ground floor */
  G: number;
  /** ground floor above the pavement */
  lift: number;
  /** nominal bay width */
  W: number;
  winW: number;
  winH: number;
  sill: number;
  parapet: number;
  seed16: number;
  /** balcony stacks: bays per stack (0 none), one long balcony, how far they stand out, slab thickness, GUARD type */
  stack: number;
  long: boolean;
  balcony: number;
  slab: number;
  guard: number;
}

export interface WallInfo {
  kind: number;
  id: number;
  len: number;
  /** wall top above the base (eaves for a gable end) */
  top: number;
  /** where the wall starts: 0 at the pavement, higher above a shop or a podium roof */
  bottom?: number;
  /** it holds the front door */
  door?: boolean;
}

export interface Grid {
  n: number;
  w: number;
  m: number;
  nf: number;
  g: number;
  /** first whole upper floor of this wall */
  k0: number;
}

export interface Opening {
  kind: number;
  bay: number;
  /** -1 ground floor, 0.. upper floors */
  floor: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

const h01 = (a: number, b: number) => hash2(a >>> 0, b) / 4294967296;
const layRand = (p: Plan, wall: number, bay: number) => h01(Math.imul(p.seed16, 4099) + wall, bay + 7);
const MARGIN = new Set<number>([FAMILY.office, FAMILY.retail, FAMILY.warehouse, FAMILY.house, FAMILY.civic]);

export function wallGrid(p: Plan, w: WallInfo): Grid {
  const g = Math.min(p.G, Math.max(w.top - 0.3, 0.5)),
    m = MARGIN.has(p.family) ? Math.min(0.42, w.len * 0.08) : 0,
    free = w.len - 2 * m,
    bot = w.bottom ?? 0;
  let n = Math.floor(free / p.W + 0.5);
  if (n < 1 && free > 0.62 * p.W) n = 1;
  if (p.family === FAMILY.civic && w.kind === KIND.street && n > 1 && n % 2 === 0) n--;
  if (w.kind === KIND.party || w.kind >= KIND.roof || w.kind === KIND.plain) n = 0;
  return {
    n,
    w: free / Math.max(n, 1),
    m,
    g,
    nf: Math.max(0, Math.floor((w.top - g - Math.min(p.parapet, 0.35)) / p.F + 0.06)),
    k0: bot < 0.6 ? -1 : Math.max(0, Math.ceil((bot - g) / p.F - 0.12)),
  };
}

/** Share of bays that really have windows: rear and side walls of old buildings are mostly blank brick. */
export function bayShare(fam: number, kind: number) {
  if (kind === KIND.street) return 1;
  const old = fam === FAMILY.retail || fam === FAMILY.house;
  return kind === KIND.flank ? (old ? 0.42 : fam === FAMILY.warehouse || fam === FAMILY.utility ? 0.7 : 1) : 1;
}

export const doorBay = (p: Plan, g: Grid) =>
  p.family === FAMILY.house ? (p.seed16 & 1 ? g.n - 1 : 0) : Math.floor(g.n * 0.5);

/** The opening in one cell of the grid, or null for blank wall. */
export function openingAt(p: Plan, w: WallInfo, g: Grid, i: number, k: number): Opening | null {
  if (g.n < 1 || i < 0 || i >= g.n || k >= g.nf || k < g.k0 || layRand(p, w.id, i) >= bayShare(p.family, w.kind))
    return null;
  let kind: number = OPEN.window,
    hw = Math.min(0.5 * Math.min(p.winW * p.W, g.w - (p.winW < 0.9 ? 0.24 : 0)), 0.5 * g.w),
    y0 = p.sill * p.F,
    y1 = Math.min(y0 + p.winH * p.F, p.F - 0.12);
  if (k < 0) {
    const G = g.g,
      lift = Math.min(p.lift, Math.max(0, G - 2.4));
    if (p.family <= FAMILY.condo) {
      if (G < 2.6) return null;
      kind = OPEN.lobby;
      hw = 0.5 * g.w;
      y0 = lift;
      y1 = G - 0.55;
    } else if (p.family === FAMILY.utility) {
      if (w.kind === KIND.flank || G < 2.1) return null;
      kind = OPEN.garage;
      hw = Math.min(0.5 * g.w - 0.18, 2.6);
      y0 = 0;
      y1 = Math.min(G - 0.35, 3.6);
    } else if (G < 2.2) return null;
    else if (w.door && i === doorBay(p, g)) {
      kind = OPEN.door;
      hw = Math.min(hw, 0.62);
      y0 = lift;
      y1 = Math.min(lift + 2.6, G - 0.3);
    } else {
      y0 = lift + Math.min(0.62, p.sill * (G - lift));
      y1 = Math.max(y0 + 0.8, Math.min(G - 0.42, y0 + p.winH * (G - lift) * 1.04));
    }
  }
  const c = g.m + (i + 0.5) * g.w,
    v = k < 0 ? 0 : g.g + k * p.F;
  return { kind, bay: i, floor: k, u0: c - hw, u1: c + hw, v0: v + y0, v1: v + y1 };
}

/** Balconies: the bays [from, to) that share the stack of bay i, floors 1 and up, or null. */
export function balconyAt(p: Plan, w: WallInfo, g: Grid, i: number): [number, number] | null {
  if (p.stack < 1 || g.n < 2 || (w.kind !== KIND.street && w.kind !== KIND.flank) || i < 0 || i >= g.n) return null;
  if (p.long) {
    const e = g.n >= 6 ? 1 : 0;
    return i >= e && i < g.n - e ? [e, g.n - e] : null;
  }
  const P = p.stack + 1 + Math.floor(layRand(p, w.id, 900) * 3),
    m = Math.floor((g.n + P - p.stack) / P);
  if (m < 1) return null;
  const first = Math.floor((g.n - (m * P - (P - p.stack))) * 0.5),
    j = Math.floor((i - first) / P),
    a = first + j * P;
  if (j < 0 || j >= m || i >= a + p.stack) return null;
  return layRand(p, w.id, 901 + j) < 0.12 ? null : [a, a + p.stack];
}

/** Every opening of a wall, ground floor first. */
export function openings(p: Plan, w: WallInfo): Opening[] {
  const g = wallGrid(p, w),
    out: Opening[] = [];
  for (let k = -1; k < g.nf; k++)
    for (let i = 0; i < g.n; i++) {
      const o = openingAt(p, w, g, i, k);
      if (o) out.push(o);
    }
  return out;
}

/** Wall attributes from the raw vertex words of a tile. */
export const wallKind = (extra: number) => (extra >>> 12) & 15;
export const wallLen = (extra: number) => (extra & 4095) / 10;
export const wallShop = (extra: number) => (extra >>> 16) & 15;
export const wallId = (extra: number) => extra >>> 20;
export const wallBuilding = (mat: number) => mat & 0x3ffff;

/** Storefront records of the same tile (`sb`, `sp`) and what ShopBook.add returned for them. */
export interface ShopRecords {
  sb: Uint32Array;
  sp: Float32Array;
  first?: number;
}

const LOD_BIT = 8192,
  DOOR = -1;

interface Run {
  b: number;
  e: number;
  mat: number;
  extra: number;
  kind: number;
  len: number;
  lo: number;
  hi: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/** The vertices of a wall follow each other. */
function runs(words: Uint32Array, f: Float32Array): Run[] {
  const out: Run[] = [],
    n = words.length >> 3;
  for (let i = 0, e; i < n; i = e) {
    const mat = words[i * 8 + 6],
      extra = words[i * 8 + 7];
    e = i + 1;
    while (e < n && words[e * 8 + 7] === extra && words[e * 8 + 6] === mat) e++;
    const kind = wallKind(extra);
    if (kind === KIND.roof || kind === KIND.soffit) continue;
    const len = wallLen(extra);
    let lo = 1e9,
      l = -1e9,
      r = -1e9,
      x = 0,
      z = 0,
      lu = 1e9,
      X = 0,
      Z = 0,
      ru = -1e9;
    for (let j = i; j < e; j++) {
      const o = j * 8,
        u = f[o + 4],
        v = f[o + 5];
      if (v < lo) lo = v;
      if (u < 0.12 && v > l) l = v;
      if (u > len - 0.12 && v > r) r = v;
      if (u < lu) {
        lu = u;
        x = f[o];
        z = f[o + 2];
      }
      if (u > ru) {
        ru = u;
        X = f[o];
        Z = f[o + 2];
      }
    }
    if (l < -1e8) l = r;
    if (r < -1e8) r = l;
    const d = Math.hypot(X - x, Z - z) || 1;
    out.push({ b: i, e, mat, extra, kind, len, lo, hi: Math.min(l, r), x, z, nx: -(Z - z) / d, nz: (X - x) / d });
  }
  return out;
}

/** The shader must know how high a wall is and where it starts, so that no window is ever cut by a roof or a podium,
 *  which wall holds the front door, and which shop a storefront piece belongs to. Tiles do not carry that, so it is
 *  worked out once per load and tucked into bits the tile format leaves free. Call it on the words that are about to be
 *  uploaded (they are changed in place, a second call does nothing). `shops`: the storefront records, null for a full
 *  tile without shops, undefined for LOD tiles.
 *      mat bits 18-30   top of the wall above the base in 4 cm steps (apex for gable ends); on a storefront piece (class > 0) shop slot
 *      mat bit 31       LOD tile: its ground floors have no storefront pieces
 *      uv.x             + 512 * foot of the wall: in half metres on fronts and flanks that start above the pavement; -512 on the wall with the front door;
 *                       on gables (kind 0) in 1/8 m, negative when they do not stand above a front */
export function prepareWalls(
  words: Uint32Array,
  shops?: ShopRecords | null,
  /** buildings.pack: which way each front faces. Without it a corner house may get its door on the side street */
  faces?: { fx?: ArrayLike<number>; fz?: ArrayLike<number> },
): Uint32Array {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length),
    byB = new Map<number, number[]>(),
    doors = new Map<number, Run[]>(),
    all = runs(words, f);
  if (all.length && all.every(r => r.mat >>> 18)) return words;
  if (shops)
    for (let i = 0; i < shops.sb.length; i++) {
      const l = byB.get(shops.sb[i]);
      if (l) l.push(i);
      else byB.set(shops.sb[i], [i]);
    }
  // front door: a long piece of the front that faces the address, does not stick out (that is a bay window), has
  // nothing in front of it and is not a shop
  for (const r of all)
    if (r.kind === KIND.street && r.lo < 0.6 && !wallShop(r.extra) && r.hi > 2.2 && r.len > 0.9) {
      const b = wallBuilding(r.mat),
        l = doors.get(b);
      if (l) l.push(r);
      else doors.set(b, [r]);
    }
  const looks = new Map<number, number[]>();
  for (const r of all)
    if (r.kind === KIND.street) {
      const b = wallBuilding(r.mat),
        l = looks.get(b);
      if (l) l.push(r.nx, r.nz);
      else looks.set(b, [r.nx, r.nz]);
    }
  const sided = (r: Run) => {
    const l = looks.get(wallBuilding(r.mat)) ?? [];
    for (let i = 0; i < l.length; i += 2) if (l[i] * r.nx + l[i + 1] * r.nz > 0.85) return false;
    return true;
  };
  const chosen = new Set<Run>();
  for (const [b, l] of doors) {
    if (byB.has(b)) continue;
    const fx = faces?.fx?.[b] ?? 0,
      fz = faces?.fz?.[b] ?? 0,
      right = l.filter(r => r.nx * fx + r.nz * fz > 0.6),
      c = right.length ? right : l,
      m = c.reduce((a, r) => (r.len > a.len ? r : a)),
      out = (r: Run) => (r.x - m.x) * m.nx + (r.z - m.z) * m.nz,
      back = Math.min(...c.map(out));
    const behind = (r: Run) =>
      l.some(q => {
        const x = q.x + (q.nz * q.len) / 2 - r.x,
          z = q.z - (q.nx * q.len) / 2 - r.z,
          d = x * r.nx + z * r.nz,
          u = (x * r.nz - z * r.nx) / r.len;
        return q !== r && q.nx * r.nx + q.nz * r.nz > 0.8 && d > 0.3 && d < 3 && u > 0.1 && u < 0.9;
      });
    const score = (r: Run) => Math.min(r.len, 6) - 4 * (out(r) - back) - (behind(r) ? 3 : 0);
    chosen.add(c.reduce((a, r) => (score(r) > score(a) ? r : a)));
  }
  for (const r of all) {
    if (r.mat >>> 18) continue;
    const shop = wallShop(r.extra);
    let code = Math.min(LOD_BIT - 1, Math.max(1, Math.round(r.hi / 0.04))),
      foot = (r.kind === KIND.street || r.kind === KIND.flank) && r.lo > 0.6 ? Math.round(r.lo * 2) : 0;
    if (shop) {
      let best = 4,
        at = -1;
      if (shops)
        for (const s of byB.get(wallBuilding(r.mat)) ?? []) {
          const d = Math.hypot(shops.sp[s * 8] - r.x, shops.sp[s * 8 + 2] - r.z);
          if (d < best) {
            best = d;
            at = s;
          }
        }
      code = at < 0 ? 0 : Math.min(16383, (shops!.first ?? 0) + at + 1);
    } else {
      if (r.kind === KIND.plain) {
        let hi = r.hi;
        for (let j = r.b; j < r.e; j++) hi = Math.max(hi, f[j * 8 + 5]);
        code = Math.min(LOD_BIT - 1, Math.round(hi / 0.04));
        foot = Math.max(0, Math.round(r.lo * 8));
        if (sided(r)) foot = -Math.max(1, foot);
      } else if (chosen.has(r)) foot = DOOR;
      if (shops === undefined) code |= LOD_BIT;
    }
    for (let j = r.b; j < r.e; j++) {
      words[j * 8 + 6] = (r.mat | (code << 18)) >>> 0;
      if (foot) f[j * 8 + 4] += 512 * foot;
    }
  }
  return words;
}

/** Every wall of a tile, decoded from raw or prepared words: what a module needs that hangs things on facades. */
export interface WallRec extends WallInfo {
  building: number;
  shop: number;
  slot: number;
  door: boolean;
  /** world position of u = 0 at the building base height is (x, base, z) */
  x: number;
  z: number;
  /** unit vectors: along u, outward */
  dx: number;
  dz: number;
  nx: number;
  nz: number;
}

export function decodeWalls(words: Uint32Array): WallRec[] {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length).slice(),
    door = new Set<number>();
  for (let j = 0; j < f.length; j += 8) {
    const k = wallKind(words[j + 7]);
    if (k > KIND.flank || !(words[j + 6] >>> 18)) continue;
    const foot = Math.floor((f[j + 4] + 1) / 512);
    f[j + 4] -= foot * 512;
    if (foot < 0 && k) door.add(j >> 3);
  }
  return runs(words, f).map(r => {
    const shop = wallShop(r.extra),
      code = r.mat >>> 18;
    return {
      building: wallBuilding(r.mat),
      kind: r.kind,
      id: wallId(r.extra),
      len: r.len,
      top: r.hi,
      bottom: r.lo,
      shop,
      slot: shop ? code : 0,
      door: door.has(r.b),
      x: r.x,
      z: r.z,
      dx: r.nz,
      dz: -r.nx,
      nx: r.nx,
      nz: r.nz,
    };
  });
}
