/** "What is at this point?" Ground height and surface, roof overhead, nearest road and lane, neighbourhood. Physics,
 *  traffic and people ask thousands of times per frame: nothing here allocates, results come from rings and are reused
 *  after 64 calls. */
import type { Vec3 } from '../core/math';
import { SURFACE_TAGS } from '../materials/table';
import type { GroundHit, Lane, LaneHit, RoadEdge, RoadHit } from '../game/api';
import type { CityIndex, Terrain } from './data';
import type { Mask, TriGrid } from './tile.worker';

const RING = 64,
  TILE = 256;

export interface TileGround {
  ground: TriGrid | null;
  deck: TriGrid | null;
  /** rails and paint on the street, and on the decks above it */
  mask: Mask | null;
  deckMask: Mask | null;
}

const LAND_TAG = ['water', 'grass', 'asphalt', 'concrete', 'concrete', 'gravel', 'grass', 'dirt'] as const,
  DRIVE = 128;

export class Ground {
  private slots: (TileGround | null)[];
  private x0: number;
  private z0: number;
  private w: number;
  private h: number;
  private ring: GroundHit[] = Array.from({ length: RING }, () => ({ y: 0, n: [0, 1, 0], tag: 'asphalt', deck: false }));
  private k = 0;

  constructor(
    private T: Terrain,
    index: CityIndex,
  ) {
    const { min, max } = index.bounds;
    this.x0 = Math.floor(min[0] / TILE);
    this.z0 = Math.floor(min[1] / TILE);
    this.w = Math.ceil(max[0] / TILE) - this.x0;
    this.h = Math.ceil(max[1] / TILE) - this.z0;
    this.slots = new Array(this.w * this.h).fill(null);
  }

  set(ix: number, iz: number, g: TileGround | null) {
    this.slots[(iz - this.z0) * this.w + ix - this.x0] = g;
  }

  private tile(x: number, z: number): TileGround | null {
    const i = Math.floor(x / TILE) - this.x0,
      j = Math.floor(z / TILE) - this.z0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? null : this.slots[j * this.w + i];
  }

  /** Highest drivable surface at or below y + 1.2; without y the ground itself. Outside the loaded tiles the 8 m
   *  terrain grid answers. */
  at(x: number, z: number, y?: number): GroundHit {
    const H = this.ring[(this.k = (this.k + 1) & (RING - 1))],
      t = this.tile(x, z),
      lx = x - Math.floor(x / TILE) * TILE,
      lz = z - Math.floor(z / TILE) * TILE;
    let G = t?.ground ?? null,
      best = -1,
      bu = 0,
      bv = 0,
      deck = false;
    if (G) {
      const { n, size, at, tri, rec } = G,
        c = Math.min(n - 1, (lz / size) | 0) * n + Math.min(n - 1, (lx / size) | 0);
      let least = 0.01; // hairline cracks between neighbours count as covered
      for (let q = at[c], e = at[c + 1]; q < e; q++) {
        const o = tri[q] * 9,
          px = lx - rec[o],
          pz = lz - rec[o + 1],
          u = rec[o + 2] * px + rec[o + 3] * pz,
          v = rec[o + 4] * px + rec[o + 5] * pz,
          out = u < v ? (-u > u + v - 1 ? -u : u + v - 1) : -v > u + v - 1 ? -v : u + v - 1;
        if (out < least) {
          least = out;
          best = tri[q];
          bu = u;
          bv = v;
          if (out <= 0) break;
        }
      }
    }
    if (y !== undefined && t?.deck) {
      const D = t.deck,
        { n, size, at, tri, rec, info } = D,
        c = Math.min(n - 1, (lz / size) | 0) * n + Math.min(n - 1, (lx / size) | 0);
      let top = -1e9;
      for (let q = at[c], e = at[c + 1]; q < e; q++) {
        const i = tri[q];
        if (!(info[i] & DRIVE)) continue;
        const o = i * 9,
          px = lx - rec[o],
          pz = lz - rec[o + 1],
          u = rec[o + 2] * px + rec[o + 3] * pz,
          v = rec[o + 4] * px + rec[o + 5] * pz;
        if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
        const h = rec[o + 6] + u * rec[o + 7] + v * rec[o + 8];
        if (h <= y + 1.2 && h > top) {
          top = h;
          best = i;
          bu = u;
          bv = v;
          deck = true;
        }
      }
      if (deck) G = D;
    }
    if (best < 0) return this.coarse(x, z, H);
    const r = G!.rec,
      o = best * 9,
      a = r[o + 7],
      b = r[o + 8],
      gx = r[o + 2] * a + r[o + 4] * b,
      gz = r[o + 3] * a + r[o + 5] * b,
      L = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    H.y = r[o + 6] + bu * a + bv * b;
    H.n[0] = -gx * L;
    H.n[1] = L;
    H.n[2] = -gz * L;
    H.deck = deck;
    let tag = G!.info[best] & 127;
    const M = deck ? t!.deckMask : t!.mask;
    if (M) {
      const mx = (lx * 8) | 0,
        mz = (lz * 8) | 0,
        k = M.at[(mz >> 4) * 128 + (mx >> 4)];
      if (k) {
        const p = (M.bits[(k - 1) * 16 + (mz & 15)] >>> ((mx & 15) * 2)) & 3;
        if (p) tag = p === 1 ? 2 : 3;
      }
    }
    H.tag = SURFACE_TAGS[tag];
    return H;
  }

  private coarse(x: number, z: number, H: GroundHit): GroundHit {
    const T = this.T,
      fx = Math.min(T.w - 1.001, Math.max(0, (x - T.x0) / T.step)),
      fz = Math.min(T.h - 1.001, Math.max(0, (z - T.z0) / T.step)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = j * T.w + i,
      a = T.y[o],
      b = T.y[o + 1],
      c = T.y[o + T.w],
      d = T.y[o + T.w + 1];
    const gx = ((b - a) * (1 - v) + (d - c) * v) / T.step,
      gz = ((c - a) * (1 - u) + (d - b) * u) / T.step,
      L = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    H.y = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    H.n[0] = -gx * L;
    H.n[1] = L;
    H.n[2] = -gz * L;
    H.deck = false;
    H.tag = LAND_TAG[T.cls[(v > 0.5 ? j + 1 : j) * T.w + (u > 0.5 ? i + 1 : i)]];
    return H;
  }

  /** A deck, bridge or tunnel roof between 1.8 and 60 m above p */
  covered(p: Vec3): boolean {
    const D = this.tile(p[0], p[2])?.deck;
    if (!D) return false;
    const { n, size, at, tri, rec } = D,
      lx = p[0] - Math.floor(p[0] / TILE) * TILE,
      lz = p[2] - Math.floor(p[2] / TILE) * TILE,
      c = Math.min(n - 1, (lz / size) | 0) * n + Math.min(n - 1, (lx / size) | 0);
    for (let q = at[c], e = at[c + 1]; q < e; q++) {
      const o = tri[q] * 9,
        px = lx - rec[o],
        pz = lz - rec[o + 1],
        u = rec[o + 2] * px + rec[o + 3] * pz,
        v = rec[o + 4] * px + rec[o + 5] * pz;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const h = rec[o + 6] + u * rec[o + 7] + v * rec[o + 8] - p[1];
      if (h > 1.8 && h < 60) return true;
    }
    return false;
  }
}

/** Polylines hashed into 32 m cells for "closest one to a point". */
class Lines {
  private P: Float32Array;
  private own: Int32Array;
  private S: Float32Array;
  private at: Uint32Array;
  private seg: Uint32Array;
  private x0: number;
  private z0: number;
  private nx: number;
  private nz: number;
  /** result of the last find(): owner id, arc length, side, distance, point, direction */
  id = -1;
  s = 0;
  off = 0;
  dist = 0;
  x = 0;
  y = 0;
  z = 0;
  dx = 0;
  dz = 0;

  constructor(
    lines: { id: number; pts: Float32Array; half: number }[],
    private half: Float32Array,
    private size = 32,
  ) {
    let n = 0;
    for (const l of lines) n += l.pts.length / 3;
    const P = (this.P = new Float32Array(n * 3)),
      own = (this.own = new Int32Array(n)),
      S = (this.S = new Float32Array(n));
    let k = 0,
      x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (const l of lines) {
      let s = 0;
      const p = l.pts;
      P.set(p, k * 3);
      for (let i = 0; i < p.length; i += 3, k++) {
        if (i) s += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]);
        own[k] = l.id;
        S[k] = s;
        x0 = Math.min(x0, p[i]);
        x1 = Math.max(x1, p[i]);
        z0 = Math.min(z0, p[i + 2]);
        z1 = Math.max(z1, p[i + 2]);
      }
    }
    this.x0 = n ? x0 : 0;
    this.z0 = n ? z0 : 0;
    const nx = (this.nx = n ? Math.floor((x1 - x0) / size) + 1 : 1),
      nz = (this.nz = n ? Math.floor((z1 - z0) / size) + 1 : 1),
      at = (this.at = new Uint32Array(nx * nz + 1));
    const each = (f: (c: number, i: number) => void) => {
      for (let i = 0; i + 1 < n; i++) {
        if (own[i] !== own[i + 1] || S[i + 1] <= S[i]) continue;
        const a = i * 3,
          cx0 = Math.floor((Math.min(P[a], P[a + 3]) - x0) / size),
          cx1 = Math.floor((Math.max(P[a], P[a + 3]) - x0) / size),
          cz0 = Math.floor((Math.min(P[a + 2], P[a + 5]) - z0) / size),
          cz1 = Math.floor((Math.max(P[a + 2], P[a + 5]) - z0) / size);
        for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) f(z * nx + x, i);
      }
    };
    each(c => {
      at[c + 1]++;
    });
    for (let c = 0; c < nx * nz; c++) at[c + 1] += at[c];
    const seg = (this.seg = new Uint32Array(at[nx * nz])),
      put = at.slice();
    each((c, i) => {
      seg[put[c]++] = i;
    });
  }

  /** Rings of cells outward until nothing closer can follow. Being inside a street's width counts as distance 0,
   *  another level costs extra. */
  find(x: number, z: number, y: number, yaw: number, max: number): boolean {
    const { P, own, S, at, seg, size, nx, nz, half } = this,
      gx = (x - this.x0) / size,
      gz = (z - this.z0) / size,
      cx = Math.floor(gx),
      cz = Math.floor(gz),
      rim = Math.min(gx - cx, 1 - gx + cx, gz - cz, 1 - gz + cz) * size,
      fx = -Math.sin(yaw),
      fz = -Math.cos(yaw);
    let best = max,
      bi = -1,
      bt = 0;
    for (let r = 0, R = Math.min(max / size + 1, Math.max(cx, nx - cx, cz, nz - cz)); r <= R; r++) {
      for (let j = cz - r; j <= cz + r; j++) {
        if (j < 0 || j >= nz) continue;
        const step = j === cz - r || j === cz + r || r === 0 ? 1 : 2 * r;
        for (let i = cx - r; i <= cx + r; i += step) {
          if (i < 0 || i >= nx) continue;
          const c = j * nx + i;
          for (let q = at[c], e = at[c + 1]; q < e; q++) {
            const a = seg[q] * 3,
              ax = P[a],
              az = P[a + 2],
              ex = P[a + 3] - ax,
              ez = P[a + 5] - az,
              L2 = ex * ex + ez * ez;
            if (yaw === yaw && (ex * fx + ez * fz) * Math.abs(ex * fx + ez * fz) < 0.12 * L2) continue;
            let t = L2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / L2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = ax + ex * t - x,
              qz = az + ez * t - z,
              D = Math.sqrt(qx * qx + qz * qz),
              w = half[own[seg[q]]];
            let d = D <= w ? D * 0.02 : D - w * 0.98;
            if (d >= best) continue;
            if (y === y) {
              const dy = Math.abs(P[a + 1] + (P[a + 4] - P[a + 1]) * t - y);
              if (dy > 2) d += (dy - 2) * 3;
              if (d >= best) continue;
            }
            best = d;
            bi = seg[q];
            bt = t;
          }
        }
      }
      if (bi >= 0 && best <= r * size + rim - 16) break;
    }
    if (bi < 0) return false;
    const a = bi * 3,
      ex = P[a + 3] - P[a],
      ez = P[a + 5] - P[a + 2],
      L = Math.hypot(ex, ez) || 1;
    this.id = own[bi];
    this.s = S[bi] + (S[bi + 1] - S[bi]) * bt;
    this.x = P[a] + ex * bt;
    this.y = P[a + 1] + (P[a + 4] - P[a + 1]) * bt;
    this.z = P[a + 2] + ez * bt;
    this.dx = ex / L;
    this.dz = ez / L;
    this.off = (z - this.z) * this.dx - (x - this.x) * this.dz;
    this.dist = Math.hypot(x - this.x, z - this.z);
    return true;
  }

  /** Closest point of every line within `max` metres on about the same level. Allocates: for searches, not for every
   *  frame. */
  around(x: number, z: number, y: number, max: number): { id: number; s: number; d: number }[] {
    const { P, own, S, at, seg, size, nx, nz } = this,
      best = new Map<number, { id: number; s: number; d: number }>(),
      lo = (v: number) => Math.max(0, Math.floor((v - max) / size)),
      hi = (v: number, n: number) => Math.min(n - 1, Math.floor((v + max) / size));
    for (let j = lo(z - this.z0); j <= hi(z - this.z0, nz); j++)
      for (let i = lo(x - this.x0); i <= hi(x - this.x0, nx); i++)
        for (let q = at[j * nx + i], e = at[j * nx + i + 1]; q < e; q++) {
          const k = seg[q],
            a = k * 3,
            ex = P[a + 3] - P[a],
            ez = P[a + 5] - P[a + 2],
            L2 = ex * ex + ez * ez,
            t = L2 > 1e-9 ? Math.min(1, Math.max(0, ((x - P[a]) * ex + (z - P[a + 2]) * ez) / L2)) : 0,
            d = Math.hypot(P[a] + ex * t - x, P[a + 2] + ez * t - z);
          if (d > max || Math.abs(P[a + 1] + (P[a + 4] - P[a + 1]) * t - y) > 3) continue;
          const o = best.get(own[k]);
          if (!o || d < o.d) best.set(own[k], { id: own[k], s: S[k] + (S[k + 1] - S[k]) * t, d });
        }
    return [...best.values()];
  }
}

export class Roads {
  private E: Lines;
  private L: Lines;
  private k = 0;
  private rings: { road: RoadHit[]; lane: LaneHit[] } | null = null;

  constructor(
    private edges: RoadEdge[],
    private lanes: Lane[],
  ) {
    this.E = new Lines(
      edges.map(e => ({ id: e.id, pts: e.pts, half: 0 })),
      Float32Array.from(edges, e => e.width / 2),
    );
    this.L = new Lines(
      lanes.filter(l => l.kind === 'car' || l.kind === 'mixed').map(l => ({ id: l.id, pts: l.pts, half: 0 })),
      new Float32Array(lanes.length),
    );
    const hit = () => ({ s: 0, off: 0, pos: [0, 0, 0] as Vec3, yaw: 0, dist: 0 });
    if (edges.length && lanes.length)
      this.rings = {
        road: Array.from({ length: RING }, () => ({ edge: edges[0], ...hit() })),
        lane: Array.from({ length: RING }, () => ({ lane: lanes[0], ...hit() })),
      };
  }

  private fill<T extends { s: number; off: number; pos: Vec3; yaw: number; dist: number }>(h: T, q: Lines): T {
    h.s = q.s;
    h.off = q.off;
    h.pos[0] = q.x;
    h.pos[1] = q.y;
    h.pos[2] = q.z;
    h.yaw = Math.atan2(-q.dx, -q.dz);
    h.dist = q.dist;
    return h;
  }

  road(x: number, z: number, y = NaN, max = 60): RoadHit | null {
    if (!this.rings || !this.E.find(x, z, y, NaN, max)) return null;
    const h = this.rings.road[(this.k = (this.k + 1) & (RING - 1))];
    h.edge = this.edges[this.E.id];
    return this.fill(h, this.E);
  }

  /** Every car lane one could stand on at a place: those of its street in both directions, and at a crossing those of
   *  all its arms. `wide` = everything within that many metres */
  lanesAt(p: Vec3, wide = 0): { id: number; s: number; d: number }[] {
    const q = this.L;
    if (!q.find(p[0], p[2], p[1], NaN, 600)) return [];
    const { id, dist } = q,
      E = this.edges,
      L = this.lanes,
      name = (i: number) => (L[i].edge < 0 ? '' : E[L[i].edge].name),
      all = wide > 0 || L[id].edge < 0;
    return q
      .around(p[0], p[2], q.y, dist + (wide || 14))
      .filter(
        c => all || L[c.id].edge < 0 || L[c.id].edge === L[id].edge || (name(id) !== '' && name(c.id) === name(id)),
      );
  }

  lane(x: number, z: number, y = NaN, yaw = NaN, max = 60): LaneHit | null {
    if (!this.rings || !this.L.find(x, z, y, yaw, max)) return null;
    const h = this.rings.lane[(this.k = (this.k + 1) & (RING - 1))];
    h.lane = this.lanes[this.L.id];
    return this.fill(h, this.L);
  }
}

/** Neighbourhood names on a 32 m raster; only cells that a border crosses test the polygons. */
export class Hoods {
  private g: Uint8Array;
  private x0: number;
  private z0: number;
  private w: number;
  private h: number;

  constructor(
    private hoods: { name: string; poly: Float32Array }[],
    b: CityIndex['bounds'],
    private size = 32,
  ) {
    this.x0 = b.min[0];
    this.z0 = b.min[1];
    const w = (this.w = Math.ceil((b.max[0] - b.min[0]) / size)),
      h = (this.h = Math.ceil((b.max[1] - b.min[1]) / size)),
      g = (this.g = new Uint8Array(w * h).fill(255)),
      cut: number[] = [];
    hoods.forEach(({ poly: p }, id) => {
      for (let j = 0; j < h; j++) {
        const z = this.z0 + (j + 0.5) * size;
        cut.length = 0;
        for (let i = 0, k = p.length - 2; i < p.length; k = i, i += 2)
          if (p[i + 1] > z !== p[k + 1] > z) cut.push(p[i] + ((z - p[i + 1]) / (p[k + 1] - p[i + 1])) * (p[k] - p[i]));
        cut.sort((a, c) => a - c);
        for (let c = 0; c + 1 < cut.length; c += 2)
          for (
            let i = Math.max(0, Math.ceil((cut[c] - this.x0) / size - 0.5));
            i < w && this.x0 + (i + 0.5) * size < cut[c + 1];
            i++
          )
            g[j * w + i] = id;
      }
    });
    for (const { poly: p } of hoods)
      for (let i = 0, k = p.length - 2; i < p.length; k = i, i += 2) {
        const n = Math.ceil(Math.hypot(p[i] - p[k], p[i + 1] - p[k + 1]) / 8) + 1;
        for (let q = 0; q <= n; q++) {
          const i_ = Math.floor((p[k] + ((p[i] - p[k]) * q) / n - this.x0) / size),
            j_ = Math.floor((p[k + 1] + ((p[i + 1] - p[k + 1]) * q) / n - this.z0) / size);
          if (i_ >= 0 && j_ >= 0 && i_ < w && j_ < h) g[j_ * w + i_] = 254;
        }
      }
  }

  at(x: number, z: number): string {
    const i = Math.floor((x - this.x0) / this.size),
      j = Math.floor((z - this.z0) / this.size);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return '';
    const c = this.g[j * this.w + i];
    if (c < 254) return this.hoods[c].name;
    if (c === 255) return '';
    for (const h of this.hoods) {
      const p = h.poly;
      let odd = false;
      for (let i = 0, k = p.length - 2; i < p.length; k = i, i += 2)
        if (p[i + 1] > z !== p[k + 1] > z && x < p[i] + ((z - p[i + 1]) / (p[k + 1] - p[i + 1])) * (p[k] - p[i]))
          odd = !odd;
      if (odd) return h.name;
    }
    return '';
  }
}
