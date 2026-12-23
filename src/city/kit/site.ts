/** One building as the placement rules see it: walls, gables, chimney tops and flat roofs, read back from the vertices
 *  of a loaded tile (`bv`, docs/modules/world-format.md). Reading the mesh instead of guessing from the record keeps
 *  every piece attached to what is really there. */
import table from '../../../data/building_classes.json';
import { hash2, rng } from '../../core/rng';
import {
  decodeWalls,
  doorBay,
  openingAt,
  wallGrid,
  wallKind,
  type Grid,
  type Opening,
  type Plan,
  type WallRec,
} from '../facades/layout';
import { FAMILY, KIND, OPEN } from '../facades/model';
import type { ShopPlace } from '../facades/shops';
import type { Style } from '../facades/styles';
import { Frame, type Pen } from './pen';

export const BIT = Object.fromEntries(
  (table.flags as (string | { name: string })[]).map((f, i) => [typeof f === 'string' ? f : f.name, 2 ** i]),
) as Record<string, number>;

export const CLASS = (table.classes as { name: string }[]).map(c => c.name);

export interface Ground {
  y: number;
  tag: string;
}

export type GroundAt = (x: number, z: number, y: number) => Ground | null;

/** a wall with its window grid. out = how far it stands in front of the main front */
export interface Wall extends WallRec {
  g: Grid;
  out: number;
  front: boolean;
}

/** front edge of a pitched roof, eaves left to right seen from outside; y = eaves, rise = to the apex, both to the top
 *  of the roof edge */
export interface Gable {
  x: number;
  z: number;
  rx: number;
  rz: number;
  w: number;
  y: number;
  rise: number;
  front: boolean;
}

/** upright board that stands in front of a wall: the edge of an eave (about 0.16 high) or the block of a cornice (about
 *  0.5). lo, hi above sea level */
export interface Band {
  x: number;
  z: number;
  rx: number;
  rz: number;
  w: number;
  lo: number;
  hi: number;
}

/** front of a dormer: the upright rectangle (y = its foot on the roof, h high) and the roof above it. depth = how far
 *  back its ridge runs, hip = the roof slopes to the street too */
export interface Dormer {
  x: number;
  z: number;
  rx: number;
  rz: number;
  w: number;
  y: number;
  h: number;
  rise: number;
  depth: number;
  hip: boolean;
}

/** a brick chimney of the mesh: middle of its top, w along r */
export interface Stack {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  w: number;
  d: number;
}

interface Seg {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  lo: number;
  hi: number;
}

export interface Door {
  wall: Wall;
  o: Opening;
  u: number;
  /** floor above the base */
  lift: number;
  /** free wall left and right of the door before something sticks out */
  from: number;
  to: number;
}

export interface Site {
  b: number;
  cls: string;
  flags: number;
  era: number;
  levels: number;
  /** house number, 0 = unknown */
  num: number;
  base: number;
  height: number;
  eave: number;
  plan: Plan;
  style: Style;
  seed: number;
  /** the same for houses built together */
  row: number;
  rnd: () => number;
  ax: number;
  az: number;
  cx: number;
  cz: number;
  ex: number;
  ez: number;
  fx: number;
  fz: number;
  walls: Wall[];
  fronts: Wall[];
  gables: Gable[];
  bands: Band[];
  dormers: Dormer[];
  stacks: Stack[];
  roofs: number[];
  strips: Strips;
  shops: ShopPlace[];
  door: Door | null;
  /** a tenant's board hangs under the first floor: no oriel there */
  board: boolean;
}

export type Records = Record<string, ArrayLike<number>>;

const has = (s: { flags: number }, bit: number) => (s.flags & bit) !== 0;
export const flagged = (s: { flags: number }, name: string) => has(s, BIT[name]);

/** words = vertices of this building only. Returns null for meshes nothing can be hung on. */
export function readSite(
  b: number,
  words: Uint32Array,
  R: Records,
  plan: Plan,
  style: Style,
  shops: ShopPlace[],
): Site | null {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length),
    n = words.length >> 3,
    base = R.base[b],
    fx = R.fx?.[b] ?? 0,
    fz = R.fz?.[b] ?? 1,
    flags = R.flags[b],
    segs: Seg[] = [],
    gables: Gable[] = [],
    bands: Band[] = [],
    stacks: Stack[] = [],
    roofs: number[] = [],
    tris: Gable[] = [],
    faces: Band[] = [],
    cls = CLASS[R.cls[b]];
  for (let i = 0, e; i < n; i = e) {
    const x = words[i * 8 + 7];
    e = i + 1;
    while (e < n && words[e * 8 + 7] === x) e++;
    const kind = wallKind(x);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      lo = 1e9,
      hi = -1e9,
      top = i;
    for (let j = i; j < e; j++) {
      const o = j * 8,
        y = f[o + 1];
      x0 = Math.min(x0, f[o]);
      x1 = Math.max(x1, f[o]);
      z0 = Math.min(z0, f[o + 2]);
      z1 = Math.max(z1, f[o + 2]);
      lo = Math.min(lo, y);
      if (y > hi) {
        hi = y;
        top = j;
      }
    }
    if (kind === KIND.roof || kind === KIND.soffit || (kind >= KIND.parapet && hi - lo < 0.05)) {
      if (kind !== KIND.roof || hi - lo > 0.03) continue;
      const w = Math.max(x1 - x0, z1 - z0);
      if (w < 1.7) {
        const s = side(f, i, e);
        if (s.w > 0.25)
          stacks.push({ x: (x0 + x1) / 2, y: hi, z: (z0 + z1) / 2, ...s, d: Math.max(0.3, widthAcross(f, i, e, s)) });
      } else if (w > 3 && !roofs.some(y => Math.abs(y - hi) < 0.15)) roofs.push(hi);
      continue;
    }
    const s = longest(f, i, e);
    if (!s) continue;
    segs.push({ x0: s.x, z0: s.z, x1: s.x + s.rx * s.w, z1: s.z + s.rz * s.w, lo, hi });
    if (
      kind === KIND.plain &&
      e - i === 4 &&
      s.w > 0.7 &&
      hi - lo > 0.09 &&
      hi - lo < 0.7 &&
      lo > base + 1.8 &&
      level(f, i, e, lo, hi)
    )
      bands.push({ x: s.x, z: s.z, rx: s.rx, rz: s.rz, w: s.w, lo, hi });
    if (kind === KIND.plain && hi - lo > 0.6 && lo > base + 3 && flags & BIT.dormer_modelled)
      faces.push({ x: s.x, z: s.z, rx: s.rx, rz: s.rz, w: s.w, lo, hi: level(f, i, e, lo, hi) ? hi : -hi });
    // roof edges are inverted Vs of six vertices, blank gables three to five
    if (kind !== KIND.plain || s.w < 0.9 || e - i > 6) continue;
    let el = 1e9,
      er = 1e9,
      tl = -1e9,
      tr = -1e9;
    for (let j = i; j < e; j++) {
      const o = j * 8,
        t = ((f[o] - s.x) * s.rx + (f[o + 2] - s.z) * s.rz) / s.w;
      if (t < 0.03) {
        el = Math.min(el, f[o + 1]);
        tl = Math.max(tl, f[o + 1]);
      }
      if (t > 0.97) {
        er = Math.min(er, f[o + 1]);
        tr = Math.max(tr, f[o + 1]);
      }
    }
    const at = ((f[top * 8] - s.x) * s.rx + (f[top * 8 + 2] - s.z) * s.rz) / s.w;
    if (hi - Math.max(tl, tr) < 0.35 || Math.abs(tl - tr) > 0.35 || at < 0.3 || at > 0.7) continue;
    const nx = -s.rz,
      nz = s.rx,
      g: Gable = {
        x: s.x,
        z: s.z,
        rx: s.rx,
        rz: s.rz,
        w: s.w,
        y: Math.min(tl, tr),
        rise: hi - Math.min(tl, tr),
        front: nx * fx + nz * fz > 0.7,
      };
    if (e - i === 6 && tl - el > 0.08) gables.push(g);
    else tris.push(g);
  }
  const row = R.row?.[b] !== undefined && R.row[b] !== 0xffffffff ? hash2(R.row[b], 131) : R.seed[b];
  // the synthetic lab houses have no roof edges of their own: there the boards lie on the blank gable
  if (!gables.length && !(flags & BIT.pitched_roof))
    for (const g of tris)
      if (g.front)
        gables.push({
          ...g,
          x: g.x - g.rx * 0.12,
          z: g.z - g.rz * 0.12,
          w: g.w + 0.24,
          y: g.y - 0.08,
          rise: g.rise + 0.16,
        });
  const walls = decodeWalls(words).filter(
    w => w.kind <= KIND.party && w.kind !== KIND.plain && w.len > 0.3 && Math.hypot(w.dx, w.dz) > 0.9,
  ) as Wall[];
  if (!walls.length) return null;
  let main = -1e9;
  for (const w of walls) {
    w.g = wallGrid(plan, w);
    w.front = w.kind === KIND.street;
    const out = w.x * fx + w.z * fz;
    if (w.front && w.nx * fx + w.nz * fz > 0.8 && w.len > 1.2 && (w.bottom ?? 0) < 1) main = Math.max(main, out);
  }
  for (const w of walls) w.out = w.x * fx + w.z * fz - main;
  const S: Site = {
    b,
    cls,
    flags,
    era: R.era[b],
    levels: R.levels[b],
    num: R.num?.[b] ?? 0,
    base,
    height: R.height[b],
    eave: R.eave?.[b] ?? R.height[b],
    plan,
    style,
    seed: R.seed[b],
    row,
    rnd: rng(hash2(R.seed[b], 401)),
    ax: R.ax[b],
    az: R.az[b],
    cx: R.cx[b],
    cz: R.cz[b],
    ex: R.ex[b],
    ez: R.ez[b],
    fx,
    fz,
    walls,
    fronts: walls.filter(w => w.front),
    gables,
    bands,
    dormers: dormersOf(faces, tris, fx, fz),
    stacks,
    roofs,
    strips: new Strips(segs),
    shops,
    door: null,
    board: false,
  };
  S.door = findDoor(S);
  return S;
}

/** the horizontal line a face stands on, from left to right seen from outside (vertex normals say which side that
 *  is) */
function longest(f: Float32Array, i: number, e: number, w32 = new Uint32Array(f.buffer, f.byteOffset, f.length)) {
  let a = i,
    b = i,
    best = 0;
  for (let pass = 0; pass < 2; pass++) {
    a = b;
    best = 0;
    for (let j = i; j < e; j++) {
      const d = (f[j * 8] - f[a * 8]) ** 2 + (f[j * 8 + 2] - f[a * 8 + 2]) ** 2;
      if (d > best) {
        best = d;
        b = j;
      }
    }
  } // the point farthest from any corner is an end of the line
  if (best < 0.04) return null;
  const w = Math.sqrt(best);
  let rx = (f[b * 8] - f[a * 8]) / w,
    rz = (f[b * 8 + 2] - f[a * 8 + 2]) / w,
    p = a;
  const [nx, nz] = octXZ(w32[i * 8 + 3]);
  if (-rz * nx + rx * nz < 0) {
    rx = -rx;
    rz = -rz;
    p = b;
  }
  return { x: f[p * 8], z: f[p * 8 + 2], rx, rz, w };
}

/** the longest edge of a flat outline */
function side(f: Float32Array, i: number, e: number) {
  let rx = 1,
    rz = 0,
    w = 0;
  for (let j = i; j < e; j++) {
    const k = j + 1 < e ? j + 1 : i,
      x = f[k * 8] - f[j * 8],
      z = f[k * 8 + 2] - f[j * 8 + 2],
      l = Math.hypot(x, z);
    if (l > w) {
      w = l;
      rx = x / l;
      rz = z / l;
    }
  }
  return { rx, rz, w };
}

/** true for a rectangle: every corner at the top or at the bottom */
const level = (f: Float32Array, i: number, e: number, lo: number, hi: number) => {
  let low = 0;
  for (let j = i; j < e; j++) {
    const y = f[j * 8 + 1];
    if (y - lo < 0.02) low++;
    else if (hi - y > 0.02) return false;
  }
  return low > 1 && e - i - low > 1;
};

/** Dormers among the plain faces of a roof: a rectangle towards the street with a gable or a hip above it. Its cheeks
 *  tell how steep the roof behind is. */
function dormersOf(faces: Band[], tris: Gable[], fx: number, fz: number): Dormer[] {
  const out: Dormer[] = [];
  for (const q of faces) {
    if (q.hi < 0 || q.w < 0.8 || q.w > 3.4 || q.hi - q.lo > 2.4 || q.rx * fz - q.rz * fx < 0.8) continue;
    const h = q.hi - q.lo,
      x1 = q.x + q.rx * q.w,
      z1 = q.z + q.rz * q.w,
      on = (x: number, z: number) => Math.min(Math.hypot(x - q.x, z - q.z), Math.hypot(x - x1, z - z1)) < 0.08;
    const cheek = Math.min(
      ...faces
        .filter(
          c =>
            Math.abs(c.rx * q.rx + c.rz * q.rz) < 0.2 &&
            Math.abs(Math.abs(c.hi) - q.hi) < 0.06 &&
            c.w > 0.2 &&
            (on(c.x, c.z) || on(c.x + c.rx * c.w, c.z + c.rz * c.w)),
        )
        .map(c => c.w),
    );
    if (cheek > 8) continue;
    const t = tris.find(g => Math.hypot(g.x - q.x, g.z - q.z) < 0.1 && Math.abs(g.y - q.hi) < 0.1),
      rise = t ? t.rise : q.w * 0.35;
    out.push({
      x: q.x,
      z: q.z,
      rx: q.rx,
      rz: q.rz,
      w: q.w,
      y: q.lo,
      h,
      rise,
      depth: Math.min(6, (cheek * (h + rise)) / h),
      hip: !t,
    });
  }
  return out;
}

function widthAcross(f: Float32Array, i: number, e: number, s: { rx: number; rz: number }) {
  let lo = 1e9,
    hi = -1e9;
  for (let j = i; j < e; j++) {
    const d = -f[j * 8] * s.rz + f[j * 8 + 2] * s.rx;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return hi - lo;
}

/** x and z of a packed octahedral normal (core/math.ts packOct) */
function octXZ(u: number): [number, number] {
  const s = (v: number) => ((v << 16) >> 16) / 32767,
    x = s(u & 0xffff),
    z = 1 - Math.abs(x) - Math.abs(s(u >>> 16)),
    t = Math.max(-z, 0);
  return [x + (x >= 0 ? -t : t), z];
}

/** Walls sorted into strips along z: a question about one point then looks at a few of them instead of at thousands. */
class Strips {
  private at: Seg[][];
  private z0 = 1e9;
  private step: number;

  constructor(segs: Seg[]) {
    let z1 = -1e9;
    for (const q of segs) {
      this.z0 = Math.min(this.z0, q.z0, q.z1);
      z1 = Math.max(z1, q.z0, q.z1);
    }
    const n = Math.min(64, 1 + (segs.length >> 3));
    this.step = Math.max(0.5, (z1 - this.z0) / n);
    this.at = Array.from({ length: n + 1 }, () => []);
    for (const q of segs)
      for (let i = this.bin(Math.min(q.z0, q.z1)), e = this.bin(Math.max(q.z0, q.z1)); i <= e; i++) this.at[i].push(q);
  }

  private bin(z: number) {
    return Math.floor((z - this.z0) / this.step);
  }

  /** even-odd test against everything that stands at height y */
  solid(x: number, z: number, y: number) {
    let c = false;
    for (const q of this.at[this.bin(z)] ?? [])
      if (q.lo <= y && q.hi >= y && q.z0 > z !== q.z1 > z && x < q.x0 + ((z - q.z0) / (q.z1 - q.z0)) * (q.x1 - q.x0))
        c = !c;
    return c;
  }

  near(x: number, z: number, y: number, max: number) {
    let best = max;
    const m = this.bin(z);
    for (let r = 0; r * this.step - this.step < best; r++)
      for (const i of r ? [m - r, m + r] : [m])
        for (const q of this.at[i] ?? []) {
          if (q.lo > y || q.hi < y) continue;
          const dx = q.x1 - q.x0,
            dz = q.z1 - q.z0,
            t = Math.min(1, Math.max(0, ((x - q.x0) * dx + (z - q.z0) * dz) / (dx * dx + dz * dz || 1)));
          best = Math.min(best, Math.hypot(x - q.x0 - dx * t, z - q.z0 - dz * t));
        }
    return best;
  }
}

export const solidAt = (s: Site, x: number, z: number, y: number) => s.strips.solid(x, z, y);
/** shortest way to a wall that crosses height y, at most `max` */
export const wallNear = (s: Site, x: number, z: number, y: number, max = 12) => s.strips.near(x, z, y, max);

export const frameOf = (pen: Pen, w: { x: number; z: number; dx: number; dz: number }) =>
  new Frame(pen, w.x, w.z, w.dx, w.dz);

/** Where the facade shader draws the front door, and how much free wall there is beside it. */
function findDoor(s: Site): Door | null {
  const w = s.walls.find(q => q.door);
  if (!w || s.plan.family <= FAMILY.condo) return null;
  const o = openingAt(s.plan, w, w.g, doorBay(s.plan, w.g), -1);
  if (!o || o.kind !== OPEN.door) return null;
  const u = (o.u0 + o.u1) / 2,
    y = s.base + 1.8,
    free = (q: number) => !solidAt(s, w.x + w.dx * q + w.nx * 0.45, w.z + w.dz * q + w.nz * 0.45, y);
  let from = u,
    to = u;
  if (!free(u)) return { wall: w, o, u, lift: o.v0, from: u, to: u };
  while (from > 0.05 && free(from - 0.1)) from -= 0.1;
  while (to < w.len - 0.05 && free(to + 0.1)) to += 0.1;
  return { wall: w, o, u, lift: o.v0, from: Math.max(0, from), to: Math.min(w.len, to) };
}
