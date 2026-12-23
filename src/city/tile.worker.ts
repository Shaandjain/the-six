/** City worker: reads tile files and turns them into buffers the main thread only has to hand on (GPU meshes with
 *  culling cells, query grids, collider chunks). One message in, one message out, nothing is kept between tiles. */
import { packLoad, type PackArray } from '../core/pack';
import { packOct, type Vec3 } from '../core/math';

export type Part = 'ground' | 'deck' | 'marks' | 'walls' | 'water';

/** One draw: a run of indices with its box */
export interface Range {
  part: Part;
  first: number;
  count: number;
  min: Vec3;
  max: Vec3;
}

export interface MeshOut {
  v: Uint32Array;
  i: Uint32Array;
  ranges: Range[];
}

/** Triangles hashed into n x n square cells. rec: 9 floats per triangle, local to the tile corner: ax az m00 m01 m10
 *  m11 (barycentric u, v = m * (p - a)), ay dy1 dy2. info: surface tag | 128 = drivable from above */
export interface TriGrid {
  n: number;
  size: number;
  at: Uint32Array;
  tri: Uint32Array;
  rec: Float32Array;
  info: Uint8Array;
}

/** What lies on the asphalt at 12.5 cm: at = block of each 2 m cell + 1, bits = 16 rows of 16 two-bit texels per block
 *  (1 rail, 2 paint) */
export interface Mask {
  at: Uint16Array;
  bits: Uint32Array;
}

/** Colliders. head = rows of 8: kind (0 ground 1 building 2 other), first float, floats, first index, indices, first
 *  tag, centre x, centre z */
export interface Chunks {
  head: Int32Array;
  verts: Float32Array;
  idx: Uint32Array;
  tags: Uint8Array;
}

/** Props sorted by place; group k = items at[k]..at[k+1] */
export interface PropsOut {
  at: Uint32Array;
  types: Uint16Array;
  pos: Float32Array;
  seeds: Uint32Array;
  names: Uint32Array;
}

/** Storefronts. at = where the words of their wall pieces are in mesh.v: bits 18-31 hold the number of the shop in this
 *  tile + 1 */
export interface Shops {
  sb: Uint32Array;
  sp: Float32Array;
  sn: Uint32Array;
  at: Uint32Array;
}

/** walls = the building vertices inside mesh.v */
export interface NearOut {
  mesh: MeshOut;
  walls: Uint32Array | null;
  ground: TriGrid | null;
  deck: TriGrid | null;
  mask: Mask | null;
  deckMask: Mask | null;
  chunks: Chunks;
  props: PropsOut | null;
  stalls: Float32Array;
  shops: Shops | null;
}

export interface LodOut {
  mesh: MeshOut;
  chunks: Chunks;
  props: PropsOut | null;
  trees: { species: Uint8Array; tp: Float32Array } | null;
  wires: { wl: Float32Array; wk: Uint8Array } | null;
}

/** Everything beyond the streamed rings in one pair of buffers. tiles[t] and blocks[b] draw the same triangles, a block
 *  being 4 x 4 tiles; rim = outside the tile area, always on screen */
export interface FarOut {
  mesh: { v: Uint32Array; i: Uint32Array };
  tiles: { ix: number; iz: number; ranges: Range[] }[];
  blocks: { bx: number; bz: number; ranges: Range[] }[];
  rim: Range[];
}

export interface Setup {
  base: string;
  stamp: string;
  /** surface tag index per material */
  tags: Uint8Array;
  mats: Record<string, number>;
  /** buildings.pack */
  b: Record<string, PackArray>;
  /** 1 = a landmark stands there instead */
  hidden: Uint8Array | null;
  terrain: { x0: number; z0: number; step: number; w: number; h: number; y: Float32Array; cls: Uint8Array };
  tiles: Int32Array;
  /** surfaces that are not installed yet: draw with the material table */
  plain: { ground: boolean; marks: boolean; walls: boolean; water: boolean };
  /** material per wall hint */
  wallMat: Uint8Array;
}

export type Request = { id: number; kind: 'near' | 'lod'; ix: number; iz: number } | { id: number; kind: 'far' };
export type Reply = { id: number; ms: number; near?: NearOut; lod?: LodOut; far?: FarOut; error?: string };

const T = 256;

let S: Setup,
  prepare: ((w: Uint32Array, shops?: any) => Uint32Array) | null = null;

const f32 = (v: Uint32Array) => new Float32Array(v.buffer, v.byteOffset, v.length),
  clampI = (x: number, n: number) => (x < 0 ? 0 : x >= n ? n - 1 : x);

/** Growing typed array */
class Bag<A extends Float32Array | Uint32Array | Uint8Array | Uint16Array> {
  n = 0;
  constructor(public a: A) {}

  room(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new (this.a.constructor as any)(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a);
    this.a = b;
  }

  done() {
    return this.a.slice(0, this.n) as A;
  }
}

/** Several vertex streams in one pair of buffers, triangles sorted into cells so that every cell is one draw with a
 *  tight box. */
class Mesh {
  readonly v: Uint32Array;
  readonly i: Uint32Array;
  nv = 0;
  ni = 0;
  readonly ranges: Range[] = [];

  constructor(verts: number, idx: number) {
    this.v = new Uint32Array(verts * 8);
    this.i = new Uint32Array(idx);
  }

  add(
    part: Part,
    v: Uint32Array | undefined,
    idx: Uint32Array | undefined,
    ox: number,
    oz: number,
    cell: number,
    n = T / cell,
    /** storefronts, null = full tile without any, undefined = LOD */
    shops?: unknown,
  ) {
    if (!v || !idx?.length) return;
    const f = f32(v),
      tris = idx.length / 3,
      id = new Uint16Array(tris),
      at = new Uint32Array(n * n + 1),
      hide = part === 'walls' ? S.hidden : null,
      box = new Float32Array(n * n * 6);
    for (let c = 0; c < box.length; c++) box[c] = c % 6 < 3 ? Infinity : -Infinity;
    for (let t = 0; t < tris; t++) {
      const a = idx[t * 3] * 8,
        b = idx[t * 3 + 1] * 8,
        c = idx[t * 3 + 2] * 8;
      if (hide && hide[v[a + 6] & 0x3ffff]) {
        id[t] = 65535;
        continue;
      }
      const k =
        clampI(Math.floor(((f[a + 2] + f[b + 2] + f[c + 2]) / 3 - oz) / cell), n) * n +
        clampI(Math.floor(((f[a] + f[b] + f[c]) / 3 - ox) / cell), n);
      id[t] = k;
      at[k + 1]++;
      for (let q = 0; q < 3; q++) {
        const lo = Math.min(f[a + q], f[b + q], f[c + q]),
          hi = Math.max(f[a + q], f[b + q], f[c + q]),
          o = k * 6 + q;
        if (lo < box[o]) box[o] = lo;
        if (hi > box[o + 3]) box[o + 3] = hi;
      }
    }
    for (let k = 0; k < n * n; k++) {
      if (at[k + 1])
        this.ranges.push({
          part,
          first: this.ni + at[k] * 3,
          count: at[k + 1] * 3,
          min: [box[k * 6], box[k * 6 + 1], box[k * 6 + 2]],
          max: [box[k * 6 + 3], box[k * 6 + 4], box[k * 6 + 5]],
        });
      at[k + 1] += at[k];
    }
    const I = this.i,
      base = this.nv,
      o0 = this.ni;
    for (let t = 0; t < tris; t++) {
      const k = id[t];
      if (k === 65535) continue;
      const o = o0 + at[k]++ * 3;
      I[o] = idx[t * 3] + base;
      I[o + 1] = idx[t * 3 + 1] + base;
      I[o + 2] = idx[t * 3 + 2] + base;
    }
    this.v.set(v, base * 8);
    this.nv += v.length / 8;
    this.ni += at[n * n - 1] * 3;
    dress(part, this.v.subarray(base * 8, this.nv * 8), shops); // after the fill at[last] is the total
  }

  out(): MeshOut {
    return { v: this.v, i: this.ni === this.i.length ? this.i : this.i.slice(0, this.ni), ranges: this.ranges };
  }
}

// ---------------------------------------------------------------- words for the surface that will draw them
/** In place. While a surface is missing its triangles are drawn by the material table (`world_basic`), which reads mat
 *  = material and extra = tint. */
function dress(part: Part, v: Uint32Array, shops?: unknown) {
  const n = v.length,
    P = S.plain,
    M = S.mats;
  if ((part === 'ground' || part === 'deck') && P.ground) for (let i = 7; i < n; i += 8) v[i] = 0;
  if (part === 'water' && P.water)
    for (let i = 6; i < n; i += 8) {
      v[i] = M.granite;
      v[i + 1] = 0xff503c2c;
    }
  if (part !== 'walls') return;
  if (!P.walls) {
    prepare?.(v, shops);
    return;
  }
  for (let i = 6; i < n; i += 8) {
    const b = v[i],
      seed = S.b.seed[b],
      g = 104 + (seed & 31),
      roof = ((v[i + 1] >>> 12) & 15) === 4;
    v[i] = roof ? M.roof_gravel : S.wallMat[S.b.wall[b]];
    v[i + 1] = (0xff000000 | (g << 16) | ((g + ((seed >>> 5) & 7)) << 8) | (g + ((seed >>> 8) & 15))) >>> 0;
  }
}

// ---------------------------------------------------------------- point queries
/** info(t, v, a, up): what to store for triangle t, or -1 to leave it out */
function triGrid(
  v: Uint32Array | undefined,
  idx: Uint32Array | undefined,
  ox: number,
  oz: number,
  n: number,
  info: (word: number, extra: number, up: boolean) => number,
): TriGrid | null {
  if (!v || !idx?.length) return null;
  const f = f32(v),
    tris = idx.length / 3,
    size = T / n,
    half = size / 2,
    rec = new Float32Array(tris * 9),
    inf = new Uint8Array(tris);
  let k = 0;
  for (let t = 0; t < tris; t++) {
    const a = idx[t * 3] * 8,
      b = idx[t * 3 + 1] * 8,
      c = idx[t * 3 + 2] * 8,
      x1 = f[b] - f[a],
      z1 = f[b + 2] - f[a + 2],
      x2 = f[c] - f[a],
      z2 = f[c + 2] - f[a + 2],
      det = x1 * z2 - z1 * x2;
    if (Math.abs(det) < 2e-4) continue;
    const w = info(v[a + 6], v[a + 7], det < 0);
    if (w < 0) continue;
    const o = k * 9;
    inf[k++] = w;
    rec[o] = f[a] - ox;
    rec[o + 1] = f[a + 2] - oz;
    rec[o + 2] = z2 / det;
    rec[o + 3] = -x2 / det;
    rec[o + 4] = -z1 / det;
    rec[o + 5] = x1 / det;
    rec[o + 6] = f[a + 1];
    rec[o + 7] = f[b + 1] - f[a + 1];
    rec[o + 8] = f[c + 1] - f[a + 1];
  }
  if (!k) return null;
  // a cell gets every triangle that touches it; the test compares the three barycentric planes with the cell's best
  // corner
  const at = new Uint32Array(n * n + 1),
    visit = (hit: (cell: number, t: number) => void) => {
      for (let t = 0; t < k; t++) {
        const o = t * 9,
          ax = rec[o],
          az = rec[o + 1],
          a = rec[o + 2],
          b = rec[o + 3],
          c = rec[o + 4],
          d = rec[o + 5],
          det = 1 / (a * d - b * c),
          bx = d * det,
          bz = -c * det,
          cx = -b * det,
          cz = a * det; // edges back from the inverse matrix
        const x0 = clampI(Math.floor((ax + Math.min(0, bx, cx) - 0.02) / size), n),
          x1 = clampI(Math.floor((ax + Math.max(0, bx, cx) + 0.02) / size), n),
          z0 = clampI(Math.floor((az + Math.min(0, bz, cz) - 0.02) / size), n),
          z1 = clampI(Math.floor((az + Math.max(0, bz, cz) + 0.02) / size), n);
        const ru = (Math.abs(a) + Math.abs(b)) * (half + 0.02),
          rv = (Math.abs(c) + Math.abs(d)) * (half + 0.02),
          rw = (Math.abs(a + c) + Math.abs(b + d)) * (half + 0.02);
        for (let z = z0; z <= z1; z++)
          for (let x = x0; x <= x1; x++) {
            const px = (x + 0.5) * size - ax,
              pz = (z + 0.5) * size - az,
              u = a * px + b * pz,
              w = c * px + d * pz;
            if (u + ru >= 0 && w + rv >= 0 && 1 - u - w + rw >= 0) hit(z * n + x, t);
          }
      }
    };
  visit(c => {
    at[c + 1]++;
  });
  for (let c = 0; c < n * n; c++) at[c + 1] += at[c];
  const tri = new Uint32Array(at[n * n]),
    put = at.slice();
  visit((c, t) => {
    tri[put[c]++] = t;
  });
  return { n, size, at, tri, rec: rec.slice(0, k * 9), info: inf.slice(0, k) };
}

/** 1 for every triangle of the markings that lies on a deck, not on the street below it */
function lifted(v: Uint32Array, idx: Uint32Array, ox: number, oz: number, G: TriGrid): Uint8Array {
  const f = f32(v),
    out = new Uint8Array(idx.length / 3),
    { n, size, at, tri, rec } = G;
  for (let t = 0; t < out.length; t++) {
    const a = idx[t * 3] * 8,
      b = idx[t * 3 + 1] * 8,
      c = idx[t * 3 + 2] * 8,
      x = (f[a] + f[b] + f[c]) / 3 - ox,
      y = (f[a + 1] + f[b + 1] + f[c + 1]) / 3,
      z = (f[a + 2] + f[b + 2] + f[c + 2]) / 3 - oz,
      k = clampI(Math.floor(z / size), n) * n + clampI(Math.floor(x / size), n);
    for (let q = at[k]; q < at[k + 1]; q++) {
      const o = tri[q] * 9,
        px = x - rec[o],
        pz = z - rec[o + 1],
        u = rec[o + 2] * px + rec[o + 3] * pz,
        w = rec[o + 4] * px + rec[o + 5] * pz;
      if (u < 0 || w < 0 || u + w > 1) continue;
      if (y - rec[o + 6] - u * rec[o + 7] - w * rec[o + 8] > 0.8) out[t] = 1;
      break;
    }
  }
  return out;
}

/** Rails and paint, drawn row by row into a sparse bitmap. `level`: which triangles to take (`lift` = result of
 *  lifted()). */
function mask(
  v: Uint32Array | undefined,
  idx: Uint32Array | undefined,
  ox: number,
  oz: number,
  lift: Uint8Array | null,
  level: number,
): Mask | null {
  if (!v || !idx?.length) return null;
  const f = f32(v),
    N = T * 8,
    at = new Uint16Array(128 * 128),
    bits = new Bag(new Uint32Array(16 * 256)),
    M = S.mats,
    rail = M.rail_steel,
    w = M.paint_white,
    y = M.paint_yellow;
  let blocks = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 8,
      m = v[a + 6],
      val = m === rail ? 1 : m === w || m === y ? 2 : 0;
    if (!val || (lift ? lift[t / 3] : 0) !== level) continue;
    const b = idx[t + 1] * 8,
      c = idx[t + 2] * 8,
      X = [(f[a] - ox) * 8, (f[b] - ox) * 8, (f[c] - ox) * 8],
      Z = [(f[a + 2] - oz) * 8, (f[b + 2] - oz) * 8, (f[c + 2] - oz) * 8],
      s = Math.sign((X[1] - X[0]) * (Z[2] - Z[0]) - (Z[1] - Z[0]) * (X[2] - X[0]));
    if (!s) continue;
    const z0 = Math.max(0, Math.floor(Math.min(...Z) - 0.5)),
      z1 = Math.min(N - 1, Math.ceil(Math.max(...Z)));
    for (let r = z0; r <= z1; r++) {
      let lo = Math.max(0, Math.min(...X) - 0.5),
        hi = Math.min(N, Math.max(...X) + 0.5);
      const pz = r + 0.5;
      for (let e = 0; e < 3; e++) {
        const g = (e + 1) % 3,
          dx = X[g] - X[e],
          dz = Z[g] - Z[e],
          L = Math.hypot(dx, dz) || 1,
          ka = (-dz * s) / L,
          kc = ((dx * (pz - Z[e]) + dz * X[e]) * s) / L + 0.45;
        if (Math.abs(ka) < 1e-6) {
          if (kc < 0) hi = -1;
        } else if (ka > 0) lo = Math.max(lo, -kc / ka);
        else hi = Math.min(hi, -kc / ka);
      }
      for (let x = Math.max(0, Math.ceil(lo - 0.5)); x + 0.5 <= hi && x < N; x++) {
        const cell = (r >> 4) * 128 + (x >> 4);
        if (!at[cell]) {
          at[cell] = ++blocks;
          bits.room(16);
          bits.n += 16;
        }
        const o = (at[cell] - 1) * 16 + (r & 15),
          sh = (x & 15) * 2;
        bits.a[o] = (bits.a[o] & ~(3 << sh)) | (val << sh);
      }
    }
  }
  return blocks ? { at, bits: bits.done() } : null;
}

// ---------------------------------------------------------------- colliders
class ChunkBuilder {
  private head = new Bag(new Uint32Array(8 * 64));
  private verts = new Bag(new Float32Array(65536));
  private idx = new Bag(new Uint32Array(65536));
  private tags = new Bag(new Uint8Array(32768));

  /** kind(word, extra) = 0 ground 1 building 2 other, -1 leave out */
  add(
    v: Uint32Array | undefined,
    idx: Uint32Array | undefined,
    ox: number,
    oz: number,
    cell: number,
    kindOf: (word: number, extra: number) => number,
    tagOf: (word: number) => number,
  ) {
    if (!v || !idx?.length) return;
    const f = f32(v),
      tris = idx.length / 3,
      n = T / cell,
      key = new Int32Array(tris),
      at = new Uint32Array(n * n * 3 + 1);
    for (let t = 0; t < tris; t++) {
      const a = idx[t * 3] * 8,
        b = idx[t * 3 + 1] * 8,
        c = idx[t * 3 + 2] * 8,
        k = kindOf(v[a + 6], v[a + 7]);
      if (k < 0) {
        key[t] = -1;
        continue;
      }
      key[t] =
        (clampI(Math.floor(((f[a + 2] + f[b + 2] + f[c + 2]) / 3 - oz) / cell), n) * n +
          clampI(Math.floor(((f[a] + f[b] + f[c]) / 3 - ox) / cell), n)) *
          3 +
        k;
      at[key[t] + 1]++;
    }
    for (let k = 0; k < at.length - 1; k++) at[k + 1] += at[k];
    const order = new Uint32Array(at[at.length - 1]),
      put = at.slice();
    for (let t = 0; t < tris; t++) if (key[t] >= 0) order[put[key[t]]++] = t;
    const local = new Int32Array(v.length / 8),
      stamp = new Int32Array(v.length / 8).fill(-1),
      { head: H, verts: V, idx: I, tags: G } = this;
    for (let k = 0; k < at.length - 1; k++) {
      const m = at[k + 1] - at[k];
      if (!m) continue;
      const v0 = V.n,
        i0 = I.n,
        g0 = G.n;
      let nv = 0,
        sx = 0,
        sz = 0;
      I.room(m * 3);
      G.room(m);
      for (let j = at[k]; j < at[k + 1]; j++) {
        const t = order[j];
        G.a[G.n++] = tagOf(v[idx[t * 3] * 8 + 6]);
        for (let q = 0; q < 3; q++) {
          const p = idx[t * 3 + q];
          if (stamp[p] !== k) {
            stamp[p] = k;
            local[p] = nv++;
            V.room(3);
            V.a[V.n++] = f[p * 8];
            V.a[V.n++] = f[p * 8 + 1];
            V.a[V.n++] = f[p * 8 + 2];
            sx += f[p * 8];
            sz += f[p * 8 + 2];
          }
          I.a[I.n++] = local[p];
        }
      }
      H.room(8);
      H.a.set(
        [k % 3, v0, V.n - v0, i0, m * 3, g0, sx / nv, sz / nv].map(x => Math.round(x) >>> 0),
        H.n,
      );
      H.n += 8;
    }
  }

  out(): Chunks {
    const h = this.head.done();
    return { head: new Int32Array(h.buffer), verts: this.verts.done(), idx: this.idx.done(), tags: this.tags.done() };
  }
}

// ---------------------------------------------------------------- tiles
/** Neighbours into groups of up to `max`, so that no single place() call is long. */
function groups(a: Record<string, any>, ox: number, oz: number, max = 128): PropsOut | null {
  const n = a.pt?.length ?? 0;
  if (!n) return null;
  const pp = a.pp as Float32Array,
    key = new Uint16Array(n),
    order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    order[i] = i;
    key[i] = clampI(Math.floor((pp[i * 4 + 2] - oz) / 64), 4) * 4 + clampI(Math.floor((pp[i * 4] - ox) / 64), 4);
  }
  order.sort((p, q) => key[p] - key[q] || p - q);
  const at = [0];
  for (let i = 1; i < n; i++) if (i - at[at.length - 1] >= max) at.push(i);
  at.push(n);
  const names = a.pn as Uint32Array | undefined,
    out: PropsOut = {
      at: new Uint32Array(at),
      types: new Uint16Array(n),
      pos: new Float32Array(n * 4),
      seeds: new Uint32Array(n),
      names: new Uint32Array(n),
    };
  for (let k = 0; k < n; k++) {
    const i = order[k];
    out.types[k] = a.pt[i];
    out.pos.set(pp.subarray(i * 4, i * 4 + 4), k * 4);
    out.seeds[k] = a.pv[i];
    if (names) out.names[k] = names[i];
  }
  return out;
}

const load = async (dir: string, ix: number, iz: number): Promise<Record<string, any>> => {
  const url = `${S.base}/${dir}/${ix}_${iz}.pack?${S.stamp}`;
  return (
    await packLoad(url).catch(async () => {
      await new Promise(f => setTimeout(f, 500));
      return packLoad(url);
    })
  ).arrays;
};

const size = (...a: (PackArray | undefined)[]) => a.reduce((s, x) => s + (x?.length ?? 0), 0),
  cls = (extra: number) => (extra >>> 8) & 255;

async function near(ix: number, iz: number): Promise<NearOut> {
  const a = await load('tiles', ix, iz),
    ox = ix * T,
    oz = iz * T,
    tag = (m: number) => S.tags[m];
  const ground = triGrid(a.gv, a.gi, ox, oz, 128, (m, _x, up) => (up ? tag(m) | 128 : -1)),
    deck = triGrid(a.dv, a.di, ox, oz, 64, (m, x, up) => tag(m) | (up && cls(x) < 9 ? 128 : 0)),
    lift = a.mv && deck && ground ? lifted(a.mv, a.mi, ox, oz, ground) : null,
    chunks = new ChunkBuilder();
  chunks.add(a.gv, a.gi, ox, oz, 32, () => 0, tag);
  chunks.add(a.dv, a.di, ox, oz, 32, (_m, x) => (cls(x) < 9 ? 0 : 2), tag);
  const mesh = new Mesh(size(a.gv, a.dv, a.mv, a.bv) / 8, size(a.gi, a.di, a.mi, a.bi));
  mesh.add('ground', a.gv, a.gi, ox, oz, 128);
  mesh.add('deck', a.dv, a.di, ox, oz, 128);
  mesh.add('marks', a.mv, a.mi, ox, oz, 128);
  const w0 = mesh.nv * 8;
  mesh.add('walls', a.bv, a.bi, ox, oz, 64, 4, a.sb ? { sb: a.sb, sp: a.sp, first: 0 } : null);
  let shops: Shops | null = null;
  if (a.sb && !S.plain.walls) {
    const at = new Bag(new Uint32Array(1024));
    for (let i = w0 + 6; i < mesh.v.length; i += 8)
      if ((mesh.v[i + 1] >>> 16) & 15) {
        at.room(1);
        at.a[at.n++] = i;
      }
    shops = { sb: a.sb.slice(), sp: a.sp.slice(), sn: a.sn.slice(), at: at.done() };
  }
  return {
    mesh: mesh.out(),
    walls: a.bv ? mesh.v.subarray(w0) : null,
    ground,
    deck,
    mask: mask(a.mv, a.mi, ox, oz, lift, 0),
    deckMask: lift && mask(a.mv, a.mi, ox, oz, lift, 1),
    chunks: chunks.out(),
    props: groups(a, ox, oz),
    stalls: a.kp ? a.kp.slice() : new Float32Array(0),
    shops,
  };
}

async function lod(ix: number, iz: number): Promise<LodOut> {
  const a = await load('lod', ix, iz),
    ox = ix * T,
    oz = iz * T,
    chunks = new ChunkBuilder(),
    concrete = S.tags[S.mats.concrete];
  chunks.add(
    a.cv,
    a.ci,
    ox,
    oz,
    64,
    m => (S.hidden?.[m & 0x3ffff] ? -1 : 1),
    () => concrete,
  );
  const mesh = new Mesh(size(a.cv, a.lv, a.ev, a.wv) / 8, size(a.ci, a.li, a.ei, a.wi));
  mesh.add('walls', a.cv, a.ci, ox, oz, 128);
  mesh.add('ground', a.lv, a.li, ox, oz, 256);
  mesh.add('deck', a.ev, a.ei, ox, oz, 256);
  mesh.add('water', a.wv, a.wi, ox, oz, 256);
  return {
    mesh: mesh.out(),
    chunks: chunks.out(),
    props: groups(a, ox, oz),
    trees: a.tt ? { species: a.tt.slice(), tp: a.tp.slice() } : null,
    wires: a.wl ? { wl: a.wl.slice(), wk: a.wk.slice() } : null,
  };
}

// ---------------------------------------------------------------- beyond the rings
const Q = 16,
  STEP = T / Q; // far ground: 16 m quads

async function far(): Promise<FarOut> {
  const a = (await packLoad(`${S.base}/far.pack?${S.stamp}`)).arrays as Record<string, any>,
    H = S.terrain,
    B = S.b as Record<string, any>,
    n = S.tiles.length / 2,
    order = Array.from({ length: n }, (_, t) => t),
    blk = (i: number) => Math.floor(i / 4),
    ix = (t: number) => S.tiles[t * 2],
    iz = (t: number) => S.tiles[t * 2 + 1];
  order.sort((p, q) => blk(iz(p)) - blk(iz(q)) || blk(ix(p)) - blk(ix(q)) || iz(p) - iz(q) || ix(p) - ix(q));
  const slot = new Map(order.map((t, k) => [ix(t) * 1000 + iz(t), k]));
  // low buildings as boxes, tall ones with their real outline
  const low: number[][] = order.map(() => []);
  for (let i = 0; i < B.cx.length; i++)
    if (B.height[i] < 25 && !(B.flags[i] & 32) && !S.hidden?.[i] && (B.ex[i] * B.ez[i] * 4 > 70 || B.height[i] > 6)) {
      const k = slot.get(Math.floor(B.cx[i] / T) * 1000 + Math.floor(B.cz[i] / T));
      if (k !== undefined) low[k].push(i);
    }
  const tall = new Map<number, [number, number]>();
  for (let r = 0; r < (a.st?.length ?? 0); r += 4) {
    const k = slot.get(a.st[r] * 1000 + a.st[r + 1]);
    if (k !== undefined) tall.set(k, [a.st[r + 2], a.st[r + 3]]);
  }
  const boxes = low.reduce((s, l) => s + l.length, 0),
    tv = size(a.sv),
    rv = size(a.fv, a.lv, a.wv),
    V = new Uint32Array(n * ((Q + 1) ** 2 * 2 + Q * 8) * 8 + boxes * 160 + tv + rv),
    F = f32(V),
    I = new Bag(new Uint32Array(n * (Q * Q * 6 + Q * 24) + boxes * 30 + size(a.si, a.fi, a.li, a.wi)));
  let nv = 0;
  const vert = (x: number, y: number, z: number, oct: number, u: number, w: number, mat: number, extra: number) => {
      const o = nv * 8;
      F[o] = x;
      F[o + 1] = y;
      F[o + 2] = z;
      V[o + 3] = oct;
      F[o + 4] = u;
      F[o + 5] = w;
      V[o + 6] = mat;
      V[o + 7] = extra;
      return nv++;
    },
    tri = (p: number, q: number, r: number) => {
      I.a[I.n++] = p;
      I.a[I.n++] = q;
      I.a[I.n++] = r;
    };
  const up = packOct(0, 1, 0),
    M = S.mats,
    LAND = [M.asphalt, M.grass, M.asphalt, M.sidewalk, M.sidewalk, M.ballast, M.grass, M.sand],
    hs = (i: number, j: number) => clampI(j, H.h) * H.w + clampI(i, H.w),
    tiles: FarOut['tiles'] = order.map(t => ({ ix: ix(t), iz: iz(t), ranges: [] }));
  const run = (part: Part, k: number, f: () => void) => {
    const first = I.n;
    f();
    if (I.n > first) {
      const r = {
        part,
        first,
        count: I.n - first,
        min: [Infinity, Infinity, Infinity] as Vec3,
        max: [-Infinity, -Infinity, -Infinity] as Vec3,
      };
      for (let q = first; q < I.n; q++)
        for (let c = 0, o = I.a[q] * 8; c < 3; c++) {
          r.min[c] = Math.min(r.min[c], F[o + c]);
          r.max[c] = Math.max(r.max[c], F[o + c]);
        }
      tiles[k].ranges.push(r);
    }
  };
  const wetQuad = new Uint8Array(Q * Q);
  for (const part of ['ground', 'water', 'walls'] as Part[]) {
    const s0 = nv;
    if (part === 'walls') {
      V.set(a.sv ?? [], nv * 8);
      nv += tv / 8;
    }
    tiles.forEach((t, k) =>
      run(part, k, () => {
        const ox = t.ix * T,
          oz = t.iz * T,
          gi = (ox - H.x0) / H.step,
          gj = (oz - H.z0) / H.step,
          s = STEP / H.step;
        if (part === 'walls') {
          const r = tall.get(k);
          if (r)
            for (let q = r[0]; q < r[0] + r[1]; q += 3) {
              const p = a.si[q];
              if (!S.hidden?.[a.sv[p * 8 + 6]]) tri(p + s0, a.si[q + 1] + s0, a.si[q + 2] + s0);
            }
          for (const i of low[k]) {
            const x = B.cx[i],
              z = B.cz[i],
              ax = B.ax[i],
              az = B.az[i],
              ex = B.ex[i],
              ez = B.ez[i],
              y0 = B.base[i] - 1.5,
              h = B.height[i],
              P = [
                [-ex, -ez],
                [-ex, ez],
                [ex, ez],
                [ex, -ez],
                // counter-clockwise seen from above with z down = walls face out
              ].map(([p, q]) => [x + ax * p - az * q, z + az * p + ax * q]);
            for (let e = 0; e < 4; e++) {
              const p = P[e],
                q = P[(e + 1) % 4],
                L = Math.hypot(q[0] - p[0], q[1] - p[1]),
                nx = -(q[1] - p[1]) / L,
                nz = (q[0] - p[0]) / L,
                o = packOct(nx, 0, nz),
                w = Math.min(4095, Math.round(L * 10)) | (2 << 12) | (e << 20),
                b = vert(p[0], y0, p[1], o, 0, -1.5, i, w);
              vert(q[0], y0, q[1], o, L, -1.5, i, w);
              vert(q[0], y0 + 1.5 + h, q[1], o, L, h, i, w);
              vert(p[0], y0 + 1.5 + h, p[1], o, 0, h, i, w);
              tri(b, b + 1, b + 2);
              tri(b, b + 2, b + 3);
            }
            const b = nv;
            for (const p of P) vert(p[0], y0 + 1.5 + h, p[1], up, p[0], p[1], i, 4 << 12);
            tri(b, b + 1, b + 2);
            tri(b, b + 2, b + 3);
          }
          return;
        }
        for (let j = 0; j < Q; j++)
          for (let i = 0; i < Q; i++) {
            let w = 0;
            for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) if (!H.cls[hs(gi + i * s + p, gj + j * s + q)]) w++;
            wetQuad[j * Q + i] = w > 1 ? 1 : 0;
          }
        const b = nv,
          wet = part === 'water';
        if (!wetQuad.includes(wet ? 1 : 0)) return;
        for (let j = 0; j <= Q; j++)
          for (let i = 0; i <= Q; i++) {
            const c = hs(gi + i * s, gj + j * s),
              cl = H.cls[c],
              y = H.y[c],
              nx = H.y[hs(gi + i * s - 1, gj + j * s)] - H.y[hs(gi + i * s + 1, gj + j * s)],
              nz = H.y[hs(gi + i * s, gj + j * s - 1)] - H.y[hs(gi + i * s, gj + j * s + 1)],
              L = Math.hypot(nx, 2 * H.step, nz);
            if (wet) vert(ox + i * STEP, cl ? y : y + 3, oz + j * STEP, up, ox + i * STEP, oz + j * STEP, 0, 0);
            else
              vert(
                ox + i * STEP,
                y,
                oz + j * STEP,
                packOct(nx / L, (2 * H.step) / L, nz / L),
                ox + i * STEP,
                oz + j * STEP,
                LAND[cl],
                255 | ((cl === 2 ? 5 : 9) << 8),
              );
          }
        if (wet)
          for (let j = 0; j < Q; j++)
            for (let i = 0; i < Q; i++)
              if (wetQuad[j * Q + i]) {
                let y = 0,
                  m = 0;
                for (const [p, q] of [
                  [0, 0],
                  [1, 0],
                  [0, 1],
                  [1, 1],
                ]) {
                  const c = hs(gi + (i + p) * s, gj + (j + q) * s);
                  if (!H.cls[c]) {
                    y += H.y[c] + 3;
                    m++;
                  }
                }
                if (m)
                  for (const [p, q] of [
                    [0, 0],
                    [1, 0],
                    [0, 1],
                    [1, 1],
                  ]) {
                    const c = hs(gi + (i + p) * s, gj + (j + q) * s);
                    if (H.cls[c]) F[(b + (j + q) * (Q + 1) + i + p) * 8 + 1] = y / m;
                  }
              }
        for (let j = 0; j < Q; j++)
          for (let i = 0; i < Q; i++) {
            if (!!wetQuad[j * Q + i] !== wet) continue;
            const p = b + j * (Q + 1) + i;
            tri(p, p + Q + 1, p + Q + 2);
            tri(p, p + Q + 2, p + 1);
          }
        if (!wet)
          for (let e = 0; e < 4; e++)
            for (let i = 0; i < Q; i++) {
              // aprons hide the cracks toward finer neighbours
              const g = (m: number) =>
                  b + (e === 0 ? m : e === 1 ? m * (Q + 1) + Q : e === 2 ? Q * (Q + 1) + Q - m : (Q - m) * (Q + 1)),
                p = g(i),
                q = g(i + 1),
                lowr = (r: number) => {
                  const o = r * 8;
                  return vert(F[o], F[o + 1] - 4, F[o + 2], V[o + 3], F[o + 4], F[o + 5], V[o + 6], V[o + 7]);
                },
                P = lowr(p),
                R = lowr(q);
              tri(p, q, R);
              tri(p, R, P);
            }
      }),
    );
    dress(part, V.subarray(s0 * 8, nv * 8));
  }
  // blocks: the tiles of a block follow each other inside every part
  const blocks: FarOut['blocks'] = [];
  for (const t of tiles) {
    let b = blocks[blocks.length - 1];
    if (!b || b.bx !== blk(t.ix) || b.bz !== blk(t.iz)) blocks.push((b = { bx: blk(t.ix), bz: blk(t.iz), ranges: [] }));
    for (const r of t.ranges) {
      const q = b.ranges.find(x => x.part === r.part);
      if (!q) b.ranges.push({ ...r, min: [...r.min], max: [...r.max] });
      else {
        q.count = r.first + r.count - q.first;
        for (let c = 0; c < 3; c++) {
          q.min[c] = Math.min(q.min[c], r.min[c]);
          q.max[c] = Math.max(q.max[c], r.max[c]);
        }
      }
    }
  }
  // towers, land and lake outside the tiles
  const rim = new Mesh(rv / 8, size(a.fi, a.li, a.wi)),
    K = 2048;
  rim.add('walls', a.fv, a.fi, -6 * K, -6 * K, K, 12);
  rim.add('ground', a.lv, a.li, -6 * K, -6 * K, 2 * K, 6);
  rim.add('water', a.wv, a.wi, 0, 0, 1e9, 1);
  const rb = nv,
    i0 = I.n;
  V.set(rim.v, nv * 8);
  nv += rim.nv;
  I.room(rim.ni);
  for (let q = 0; q < rim.ni; q++) I.a[I.n++] = rim.i[q] + rb;
  for (const r of rim.ranges) r.first += i0;
  return { mesh: { v: V.slice(0, nv * 8), i: I.done() }, tiles, blocks, rim: rim.ranges };
}

// ---------------------------------------------------------------- messages
/** every buffer inside a reply, to be moved instead of copied */
function buffers(x: unknown, out = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer);
  else if (x && typeof x === 'object') for (const y of Object.values(x)) buffers(y, out);
  return out;
}

const layout = import.meta.glob('./facades/layout.ts');
let ready: Promise<unknown> = Promise.resolve();

self.onmessage = async (e: MessageEvent<Setup | Request>) => {
  const m = e.data;
  if ('base' in m) {
    S = m;
    if (!m.plain.walls)
      ready = layout['./facades/layout.ts']?.().then((l: any) => {
        prepare = l.prepareWalls;
      });
    return;
  }
  await ready;
  const t0 = performance.now(),
    r: Reply = { id: m.id, ms: 0 };
  try {
    if (m.kind === 'near') r.near = await near(m.ix, m.iz);
    else if (m.kind === 'lod') r.lod = await lod(m.ix, m.iz);
    else r.far = await far();
  } catch (x: any) {
    r.error = String(x?.message ?? x);
  }
  r.ms = performance.now() - t0;
  (self as any).postMessage(r, [...buffers(r)]);
};
