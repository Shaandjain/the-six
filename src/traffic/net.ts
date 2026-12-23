/** The lane graph of src/game/api.ts compiled for speed: thinned polylines in one flat array, predecessors, lane
 *  widths, dead ends, and, worked out on first use, the places where two ways through a junction touch each other
 *  (`clashes`). */
import type { CityApi, Lane, Signal } from '../game/api';
import { wrapPi } from '../core/math';

export const CAR = 0,
  MIXED = 1,
  RAIL = 2,
  BIKE = 3,
  PARK = 4;

export const STRAIGHT = 0,
  RIGHT = 1,
  LEFT = 2,
  UTURN = 3;

const KIND = { car: CAR, mixed: MIXED, streetcar: RAIL, bike: BIKE, parking: PARK } as const,
  TURN = { S: STRAIGHT, R: RIGHT, L: LEFT, U: UTURN } as const;

/** On lane A the stretch a0..a1 lies closer than TOUCH to stretch b0..b1 of lane `lane`: two vehicles cannot be there
 *  at once. Metres from the lane starts. */
export interface Clash {
  lane: number;
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  /** smallest distance of the two lines: narrow vehicles may fit side by side */
  near: number;
  /** the lines cut each other */
  cuts: boolean;
  /** both end in the same lane */
  merge: boolean;
}

/** centre line distance below which two vehicles would touch, wide enough for two buses */
const TOUCH = 2.75,
  CELL = 32,
  /** so many metres of a lane behind a junction may still lie on it */
  MOUTH = 15;

export class Net {
  readonly n: number;
  /** points of lane i: at[i]..at[i+1], four numbers each: x y z and metres from the lane start */
  readonly at: Uint32Array;
  readonly P: Float32Array;
  readonly len: Float32Array;
  /** m/s */
  readonly lim: Float32Array;
  readonly kind: Uint8Array;
  readonly turn: Uint8Array;
  /** 1 = way through a junction */
  readonly conn: Uint8Array;
  /** short piece between two ways through the same junction: 1 without, 2 with lights */
  readonly inner: Uint8Array;
  /** somebody else may cross or join it: 1 = ways through junctions and lanes that run into one, 2 = only its
   *  beginning, behind a junction */
  readonly meet: Uint8Array;
  readonly cls: Uint8Array;
  readonly hood: Uint8Array;
  readonly edge: Int32Array;
  readonly left: Int32Array;
  readonly right: Int32Array;
  readonly nextAt: Uint32Array;
  readonly next: Int32Array;
  readonly prevAt: Uint32Array;
  readonly prev: Int32Array;
  /** metres from the lane start to the stop line, -1 none */
  readonly stop: Float32Array;
  readonly sig: Int32Array;
  readonly grp: Int16Array;
  /** for left turns: the arrow group that protects them, signal in arrowSig, -1 none */
  readonly arrow: Int16Array;
  readonly arrowSig: Int32Array;
  readonly width: Float32Array;
  /** 1 = belongs to the big connected part of the network, 0 = leads to a dead end or into back lanes and yards, where
   *  the walls would scrape the paint */
  readonly live: Uint8Array;
  /** a kerb lane has a row of parked cars beside it */
  readonly parked: Uint8Array;
  /** transit stops by lane */
  readonly stops = new Map<number, number[]>();
  private clash: (Clash[] | undefined)[];
  private grid = new Map<number, number[]>();
  /** x0 z0 x1 z1 by lane */
  private box: Float32Array;
  private room: Float32Array;
  private byEdge = new Map<number, number[]>();

  constructor(readonly city: Pick<CityApi, 'lanes' | 'edges' | 'signals' | 'stops'>) {
    const L = city.lanes,
      n = (this.n = L.length),
      f = () => new Float32Array(n),
      i32 = () => new Int32Array(n).fill(-1),
      u8 = () => new Uint8Array(n);
    this.len = f();
    this.lim = f();
    this.kind = u8();
    this.turn = u8();
    this.conn = u8();
    this.cls = u8();
    this.hood = u8();
    this.edge = i32();
    this.left = i32();
    this.right = i32();
    this.stop = f().fill(-1);
    this.sig = i32();
    this.grp = new Int16Array(n).fill(-1);
    this.arrow = new Int16Array(n).fill(-1);
    this.arrowSig = i32();
    this.width = f();
    this.parked = u8();
    this.clash = new Array(n);
    this.room = f().fill(-1);
    this.at = new Uint32Array(n + 1);
    let total = 0;
    for (const l of L) total += l.pts.length / 3;
    const P = new Float32Array(total * 4);
    let k = 0;
    this.nextAt = new Uint32Array(n + 1);
    this.prevAt = new Uint32Array(n + 1);
    for (const l of L) {
      const i = l.id;
      this.len[i] = l.length;
      this.lim[i] = l.limit / 3.6;
      this.kind[i] = KIND[l.kind];
      this.turn[i] = TURN[l.turn];
      this.conn[i] = l.edge < 0 ? 1 : 0;
      this.edge[i] = l.edge;
      this.left[i] = l.left;
      this.right[i] = l.right;
      this.nextAt[i + 1] = this.nextAt[i] + l.next.length;
      for (const m of l.next) this.prevAt[m + 1]++;
      if (l.stop >= 0) {
        this.stop[i] = Math.max(0, l.length - l.stop);
        this.sig[i] = l.signal;
        this.grp[i] = l.group;
      }
      this.at[i] = k;
      k = thin(l, P, k);
    }
    this.at[n] = k;
    this.P = P.slice(0, k * 4);
    this.next = new Int32Array(this.nextAt[n]);
    this.prev = new Int32Array(this.next.length);
    for (let i = 0; i < n; i++) this.prevAt[i + 1] += this.prevAt[i];
    const put = this.prevAt.slice();
    for (const l of L)
      l.next.forEach((m, j) => {
        this.next[this.nextAt[l.id] + j] = m;
        this.prev[put[m]++] = l.id;
      });
    // lanes inherit class and neighbourhood from their road, ways through junctions from the road they lead into
    for (const l of L) {
      let m = l;
      for (let g = 0; m.edge < 0 && m.next.length && g < 6; g++) m = L[m.next[0]];
      const e = city.edges[m.edge];
      this.cls[l.id] = e?.cls ?? 5;
      this.hood[l.id] = e && e.hood >= 0 && e.hood < 255 ? e.hood : 255;
    }
    for (const l of L) {
      const m = l.left >= 0 ? l.left : l.right,
        c = this.cls[l.id],
        own = c < 2 ? 3.65 : c < 5 ? 3.3 : 3.1;
      let w = own;
      if (m >= 0 && l.edge >= 0) {
        const j = this.at[l.id] + ((this.at[l.id + 1] - this.at[l.id]) >> 1);
        this.project(m, this.P[j * 4], this.P[j * 4 + 2]);
        w = Math.min(4, Math.max(2.6, Math.abs(this.off)));
      }
      this.width[l.id] = l.kind === 'bike' ? 1.6 : w;
    }
    for (const l of L)
      if (l.edge >= 0) {
        const a = this.byEdge.get(l.edge);
        a ? a.push(l.id) : this.byEdge.set(l.edge, [l.id]);
      }
    this.arrows(L, city.signals);
    this.live = this.components();
    city.stops.forEach((s, i) => {
      if (s.lane >= 0) {
        const a = this.stops.get(s.lane);
        a ? a.push(i) : this.stops.set(s.lane, [i]);
      }
    });
    for (const a of this.stops.values()) a.sort((x, y) => city.stops[x].s - city.stops[y].s);
    // hash of everything a vehicle can cross
    this.inner = this.middles();
    this.meet = this.conn.slice();
    for (let i = 0; i < n; i++)
      if (this.inner[i]) this.meet[i] = 1;
      else if (this.kind[i] !== PARK && this.prevAt[i + 1] - this.prevAt[i] > 1)
        for (let k = this.prevAt[i]; k < this.prevAt[i + 1]; k++) this.meet[this.prev[k]] = 1;
    for (let i = 0; i < n; i++) {
      const r = this.right[i],
        e = (this.at[i + 1] - 1) * 4;
      if (
        !this.conn[i] &&
        r >= 0 &&
        this.kind[i] <= MIXED &&
        this.kind[r] <= MIXED &&
        this.project(r, this.P[e], this.P[e + 2]) < 2.6
      )
        this.meet[i] = this.meet[r] = 1;
    } // neighbours that draw together
    for (let i = 0; i < n; i++)
      if (this.kind[i] === RAIL) this.meet[i] = 1;
      else if (
        !this.meet[i] &&
        this.kind[i] !== PARK &&
        this.prevAt[i] < this.prevAt[i + 1] &&
        this.conn[this.prev[this.prevAt[i]]]
      )
        this.meet[i] = 2;
    this.box = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.frame(i);
    for (let i = 0; i < n; i++)
      if (this.meet[i])
        this.cells(i, 1.5, c => {
          const a = this.grid.get(c);
          a ? a.push(i) : this.grid.set(c, [i]);
        });
    this.lights();
    // kerb lanes next to parked rows: a parking lane whose middle lies within 3.4 m to the right
    for (const l of L)
      if (l.kind === 'parking' && l.length > 6) {
        const m = this.at[l.id] + ((this.at[l.id + 1] - this.at[l.id]) >> 1);
        for (const c of this.byEdge.get(l.edge) ?? [])
          if (
            (this.kind[c] <= MIXED && l.id !== c && L[c].right < 0 && L[c].dir === l.dir) ||
            this.city.edges[l.edge].oneway
          ) {
            this.project(c, this.P[m * 4], this.P[m * 4 + 2]);
            if (this.off > 1.5 && this.off < 3.6) this.parked[c] = 1;
          }
      }
  }

  /** The real city names the arrow on the way through; the test city only says which approach an arrow group belongs
   *  to. */
  private arrows(L: Lane[], signals: Signal[]) {
    for (const l of L)
      if (l.edge >= 0 && l.signal >= 0)
        for (const m of l.next) {
          const c = L[m];
          if (c.turn !== 'L') continue;
          if (c.signal >= 0 && signals[c.signal]?.groups[c.group]?.kind === 'left') {
            this.arrow[m] = c.group;
            this.arrowSig[m] = c.signal;
            continue;
          }
          const yaw = this.yawAt(l.id, l.length),
            g = signals[l.signal].groups.findIndex(q => q.kind === 'left' && Math.abs(wrapPi(q.yaw - yaw)) < 0.5);
          if (g >= 0) {
            this.arrow[m] = g;
            this.arrowSig[m] = l.signal;
          }
        }
  }

  /** The real city names no light for bike lanes and for tracks beside the road, although they cross the same
   *  junctions: they get the one of the street they run along. */
  private lights() {
    const { n, kind, conn, stop, sig, grp, len, prev, prevAt, next, nextAt, city } = this,
      lamp = new Int32Array(n).fill(-1),
      first = new Float32Array(n),
      rails: number[] = [];
    for (let i = 0; i < n; i++)
      if (kind[i] === BIKE && stop[i] >= 0 && sig[i] < 0)
        for (const j of this.byEdge.get(this.edge[i]) ?? [])
          if (
            kind[j] <= MIXED &&
            stop[j] >= 0 &&
            sig[j] >= 0 &&
            city.lanes[j].dir === city.lanes[i].dir &&
            city.signals[sig[j]].groups[grp[j]]?.kind !== 'left'
          ) {
            sig[i] = sig[j];
            grp[i] = grp[j];
          }
    for (let i = 0; i < n; i++) {
      if (kind[i] !== RAIL && (kind[i] !== MIXED || !conn[i])) continue;
      const own = this.gate(i);
      if (own >= 0 && sig[own] >= 0) continue;
      this.cells(i, 0, c => {
        for (const j of this.grid.get(c) ?? []) {
          if (!conn[j] || kind[j] > MIXED) continue;
          const g = this.gate(j);
          if (g < 0 || sig[g] < 0) continue;
          const q = this.touch(i, j);
          if (q && !q.merge && (lamp[i] < 0 || q.a0 < first[i])) {
            lamp[i] = sig[g];
            first[i] = q.a0;
          }
        }
      });
      if (lamp[i] >= 0) rails.push(i);
    }
    // tracks are cut into many pieces: only the first one that touches the junction gets the line, beside that of the
    // cars if it branches off just before it
    const been = (i: number, S: number, m: number): boolean => {
      for (let k = prevAt[i]; k < prevAt[i + 1]; k++) {
        const p = prev[k];
        if (lamp[p] === S || sig[p] === S || (m > len[p] && been(p, S, m - len[p]))) return true;
      }
      return false;
    };
    const cars = (l: number, m: number): number => {
      for (let k = nextAt[l]; k < nextAt[l + 1]; k++) {
        const q = next[k];
        if (stop[q] >= 0 && sig[q] >= 0) return m + stop[q];
        const r = m + len[q] < 20 ? cars(q, m + len[q]) : -1;
        if (r >= 0) return r;
      }
      return -1;
    };
    const put: [number, number, number][] = [];
    for (const i of rails) {
      if (been(i, lamp[i], 45)) continue;
      if (first[i] > 25) {
        put.push([i, first[i] - 10, lamp[i]]);
        continue;
      }
      for (let k = prevAt[i]; k < prevAt[i + 1]; k++) {
        const p = prev[k],
          line = kind[p] === MIXED ? cars(p, 0) : -1;
        if (line >= 0) put.push([i, Math.max(0, Math.min(line, first[i] - 1, len[i] - 0.5)), lamp[i]]);
        else if (stop[p] < 0) put.push([p, Math.max(0, len[p] - 1), lamp[i]]);
      }
    }
    for (const [i, s, S] of put) {
      const yaw = this.yawAt(i, s);
      let best = -1;
      stop[i] = s;
      sig[i] = S;
      city.signals[S].groups.forEach((g, k) => {
        const c = Math.abs(Math.cos(g.yaw - yaw));
        if (g.kind !== 'walk' && g.kind !== 'left' && c > best) {
          best = c;
          grp[i] = k;
        }
      });
    }
  }

  /** Where others drive over the last metres in front of a stop line, the line moves back, as it does on real corners:
   *  for streetcars that sweep through a bend (`rails` = where they run), and where the map lets a street cross just
   *  before the lights. Those last metres belong to the junction then. */
  setBack(rails: Set<number>) {
    const { n, len, stop, kind, conn, cls, meet, grid } = this,
      near = new Set<number>();
    for (let i = 0; i < n; i++) {
      if (stop[i] < 0 || kind[i] === PARK) continue;
      const was = stop[i],
        half = kind[i] === BIKE ? 0.3 : 1;
      near.clear();
      this.locate(i, was);
      const { x, z } = this;
      this.locate(i, Math.max(0, was - 14));
      const f = (v: number) => Math.floor(v / CELL) + 32768;
      for (let c = f(Math.min(x, this.x) - 3); c <= f(Math.max(x, this.x) + 3); c++)
        for (let d = f(Math.min(z, this.z) - 3); d <= f(Math.max(z, this.z) + 3); d++)
          for (const j of grid.get(c * 65536 + d) ?? []) near.add(j);
      for (const j of near) {
        const rail = rails.has(j);
        if (
          j === i ||
          (!rail && (!conn[j] || cls[j] > 5 || kind[j] > MIXED)) ||
          this.follows(i, j) ||
          this.follows(j, i)
        )
          continue;
        this.locate(j, 0);
        const { dx, dz } = this;
        this.locate(j, len[j]);
        const r = half + (!rail ? 0.9 : dx * this.dx + dz * this.dz < 0.97 ? 1.27 + 0.55 : 1.27 + 0.1),
          end = Math.max(0, was - 14);
        for (let s = stop[i], free = 0; s >= end && free < 3; s -= 0.5, free += 0.5) {
          this.locate(i, s);
          const { y, dx, dz } = this;
          if (
            this.project(j, this.x, this.z) < r &&
            Math.abs(this.y - y) < 3 &&
            Math.abs(dx * this.dx + dz * this.dz) < 0.95
          ) {
            stop[i] = Math.max(0, s - 0.5);
            free = 0;
          }
        }
      }
      if (stop[i] < was && meet[i] !== 1) {
        meet[i] = 1;
        this.frame(i);
        this.cells(i, 1.5, c => {
          const a = grid.get(c);
          if (!a) grid.set(c, [i]);
          else if (!a.includes(i)) a.push(i);
        });
      }
    }
  }

  /** the lane whose stop line holds back whoever wants to take way i, -1 none */
  gate(i: number, depth = 0): number {
    const p = this.prevAt[i] < this.prevAt[i + 1] ? this.prev[this.prevAt[i]] : -1;
    return p < 0 || this.stop[p] >= 0 ? p : depth < 4 && this.within(p) ? this.gate(p, depth + 1) : -1;
  }

  /** Where two carriageways cross, one junction is several on the map. The short pieces in between, without a line to
   *  stop at, belong to it like the ways through. */
  private middles(): Uint8Array {
    const { n, prev, prevAt, nextAt, next, conn, sig, stop, len, kind } = this,
      level = new Uint8Array(n); // 1 = in a junction, 2 = in one with lights
    for (let pass = 0; pass < 4; pass++)
      for (let i = 0; i < n; i++) {
        if (
          !conn[i] &&
          (stop[i] >= 0 || len[i] > 25 || kind[i] === PARK || nextAt[i] === nextAt[i + 1] || !conn[next[nextAt[i]]])
        )
          continue;
        for (let k = prevAt[i]; k < prevAt[i + 1]; k++) {
          const p = prev[k];
          level[i] = Math.max(level[i], conn[i] ? (sig[p] >= 0 ? 2 : Math.max(1, level[p])) : level[p]);
        }
      }
    for (let i = 0; i < n; i++) if (conn[i]) level[i] = 0;
    return level;
  }

  /** Marks the largest part of the street network in which every lane can reach every other one (Tarjan, without
   *  recursion). */
  private components(): Uint8Array {
    const { n, next, nextAt, kind, cls } = this,
      low = new Int32Array(n),
      num = new Int32Array(n),
      comp = new Int32Array(n).fill(-1),
      it = new Uint32Array(n),
      stack: number[] = [],
      work: number[] = [],
      size: number[] = [];
    let t = 0;
    const ok = (i: number) => (kind[i] === CAR || kind[i] === MIXED) && cls[i] < 6;
    for (let r = 0; r < n; r++) {
      if (num[r] || !ok(r)) continue;
      work.push(r);
      while (work.length) {
        const v = work[work.length - 1];
        if (!num[v]) {
          num[v] = low[v] = ++t;
          it[v] = nextAt[v];
          stack.push(v);
        }
        let down = false;
        while (it[v] < nextAt[v + 1]) {
          const w = next[it[v]];
          if (!ok(w)) {
            it[v]++;
            continue;
          }
          if (!num[w]) {
            work.push(w);
            down = true;
            break;
          }
          if (comp[w] < 0) low[v] = Math.min(low[v], low[w]);
          it[v]++;
        }
        if (down) continue;
        if (low[v] === num[v]) {
          let c = 0,
            w: number;
          do {
            w = stack.pop()!;
            comp[w] = size.length;
            c++;
          } while (w !== v);
          size.push(c);
        }
        work.pop();
      }
    }
    const big = size.indexOf(Math.max(...size, 0)),
      live = new Uint8Array(n);
    for (let i = 0; i < n; i++) live[i] = comp[i] === big && comp[i] >= 0 ? 1 : 0;
    return live;
  }

  /** How much of lane i counts at junctions, and the box around that part. */
  private reach(i: number) {
    return this.meet[i] > 1 ? Math.min(MOUTH, this.len[i]) : this.len[i];
  }

  private frame(i: number) {
    const { P, box } = this,
      far = this.reach(i),
      o = i * 4;
    this.locate(i, far);
    let x0 = this.x,
      x1 = x0,
      z0 = this.z,
      z1 = z0;
    for (let k = this.at[i]; k < this.at[i + 1] && P[k * 4 + 3] <= far; k++) {
      const x = P[k * 4],
        z = P[k * 4 + 2];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    box[o] = x0;
    box[o + 1] = z0;
    box[o + 2] = x1;
    box[o + 3] = z1;
  }

  private cells(i: number, pad: number, f: (cell: number) => void) {
    const { box } = this,
      o = i * 4;
    for (let c = Math.floor((box[o] - pad) / CELL); c <= Math.floor((box[o + 2] + pad) / CELL); c++)
      for (let d = Math.floor((box[o + 1] - pad) / CELL); d <= Math.floor((box[o + 3] + pad) / CELL); d++)
        f((c + 32768) * 65536 + d + 32768);
  }

  /** result of locate() and project() */
  x = 0;
  y = 0;
  z = 0;
  dx = 0;
  dz = -1;
  s = 0;
  /** + = right of the lane */
  off = 0;

  /** point and direction `s` metres along lane i, straight on beyond its ends */
  locate(i: number, s: number) {
    const { P } = this;
    let a = this.at[i],
      b = this.at[i + 1] - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (P[m * 4 + 3] <= s) a = m;
      else b = m;
    }
    const o = a * 4,
      L = P[o + 7] - P[o + 3],
      t = (s - P[o + 3]) / L,
      ex = P[o + 4] - P[o],
      ez = P[o + 6] - P[o + 2],
      h = Math.sqrt(ex * ex + ez * ez) || 1;
    this.x = P[o] + ex * t;
    this.y = P[o + 1] + (P[o + 5] - P[o + 1]) * Math.min(1, Math.max(0, t));
    this.z = P[o + 2] + ez * t;
    this.dx = ex / h;
    this.dz = ez / h;
    this.s = s;
  }

  /** metres from the middle of a lane to the left kerb, or to the cars parked there */
  roomLeft(i: number): number {
    if (this.room[i] >= 0) return this.room[i];
    const e = this.city.edges[this.edge[i]];
    if (!e) return 0;
    this.locate(i, this.len[i] / 2);
    const { x, z, dx, dz } = this,
      p = e.pts;
    let best = 1e9,
      off = 0;
    for (let k = 0; k + 5 < p.length; k += 3) {
      const ex = p[k + 3] - p[k],
        ez = p[k + 5] - p[k + 2],
        L2 = ex * ex + ez * ez || 1,
        t = Math.min(1, Math.max(0, ((x - p[k]) * ex + (z - p[k + 2]) * ez) / L2)),
        qx = p[k] + ex * t - x,
        qz = p[k + 2] + ez * t - z,
        d = qx * qx + qz * qz;
      if (d < best) {
        best = d;
        off = qx * dz - qz * dx;
      }
    }
    let r = off + e.width / 2;
    for (const j of this.byEdge.get(e.id) ?? [])
      if (this.kind[j] === PARK || this.kind[j] === BIKE) {
        this.project(j, x, z);
        const d = this.dx * dx + this.dz * dz > 0 ? this.off : -this.off;
        if (d > 0) r = Math.min(r, d - (this.kind[j] === PARK ? 1.1 : 0.8));
      }
    return (this.room[i] = Math.max(0, r));
  }

  /** does a way through a junction lead over this point? */
  paved(x: number, y: number, z: number): boolean {
    for (const j of this.grid.get((Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768) ?? [])
      if (this.conn[j] && this.kind[j] <= MIXED && this.project(j, x, z) < 1.8 && Math.abs(this.y - y) < 3) return true;
    return false;
  }

  /** the car lane at the kerb of the same road in the same direction, -1 none */
  carLane(i: number): number {
    for (const j of this.byEdge.get(this.edge[i]) ?? [])
      if (this.kind[j] <= MIXED && this.right[j] < 0 && this.city.lanes[j].dir === this.city.lanes[i].dir) return j;
    return -1;
  }

  yawAt(i: number, s: number) {
    this.locate(i, s);
    return Math.atan2(-this.dx, -this.dz);
  }

  /** closest point of lane i: fills s, off, x, y, z, dx, dz and returns the distance */
  project(i: number, x: number, z: number): number {
    const { P } = this;
    let best = Infinity,
      bk = this.at[i],
      bt = 0;
    for (let k = this.at[i], e = this.at[i + 1] - 1; k < e; k++) {
      const o = k * 4,
        ax = P[o],
        az = P[o + 2],
        ex = P[o + 4] - ax,
        ez = P[o + 6] - az,
        L2 = ex * ex + ez * ez;
      let t = L2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + ex * t - x,
        qz = az + ez * t - z,
        d = qx * qx + qz * qz;
      if (d < best) {
        best = d;
        bk = k;
        bt = t;
      }
    }
    const o = bk * 4,
      ex = P[o + 4] - P[o],
      ez = P[o + 6] - P[o + 2],
      h = Math.sqrt(ex * ex + ez * ez) || 1;
    this.x = P[o] + ex * bt;
    this.y = P[o + 1] + (P[o + 5] - P[o + 1]) * bt;
    this.z = P[o + 2] + ez * bt;
    this.dx = ex / h;
    this.dz = ez / h;
    this.s = P[o + 3] + (P[o + 7] - P[o + 3]) * bt;
    this.off = (z - this.z) * this.dx - (x - this.x) * this.dz;
    return Math.sqrt(best);
  }

  /** Where other ways through the same junction touch way i, or lanes that run into one with it. Branches of one lane
   *  are left out as long as they run together: whoever is in front there is simply followed. */
  clashes(i: number): Clash[] {
    const have = this.clash[i];
    if (have) return have;
    const out: Clash[] = [],
      seen = new Set<number>([i]);
    this.clash[i] = out;
    if (!this.meet[i]) return out;
    this.cells(i, 0, c => {
      for (const j of this.grid.get(c) ?? []) {
        if (seen.has(j)) continue;
        seen.add(j);
        if (this.follows(i, j) || this.follows(j, i)) continue;
        const q = this.touch(i, j);
        if (q && (q.merge || q.cuts || (this.within(i) && this.within(j)) || this.right[i] === j || this.left[i] === j))
          out.push(q);
      }
    });
    return out;
  }

  /** inside a junction */
  within(i: number) {
    return this.conn[i] + this.inner[i] > 0;
  }

  /** b comes after a, at once or behind a piece so short that the two still touch */
  private follows(a: number, b: number): boolean {
    for (let k = this.nextAt[a]; k < this.nextAt[a + 1]; k++) {
      const m = this.next[k];
      if (m === b) return true;
      if (this.len[m] < 4)
        for (let q = this.nextAt[m]; q < this.nextAt[m + 1]; q++) if (this.next[q] === b) return true;
    }
    return false;
  }

  private touch(i: number, j: number): Clash | null {
    const { P, at, box } = this,
      e = i * 4,
      f = j * 4;
    if (
      box[e] > box[f + 2] + TOUCH ||
      box[f] > box[e + 2] + TOUCH ||
      box[e + 1] > box[f + 3] + TOUCH ||
      box[f + 1] > box[e + 3] + TOUCH
    )
      return null;
    const o = at[i] * 4,
      q = at[j] * 4,
      twins = Math.hypot(P[o] - P[q], P[o + 2] - P[q + 2]) < 1.2;
    let near = TOUCH,
      along = 1;
    const reach = (a: number, b: number): [number, number] | null => {
      const L = this.reach(a),
        m = Math.max(2, Math.ceil(L));
      let lo = -1,
        hi = -1,
        apart = !twins;
      for (let k = 0; k <= m; k++) {
        const s = (L * k) / m;
        this.locate(a, s);
        const { y, dx, dz } = this,
          d = this.project(b, this.x, this.z);
        if (d >= TOUCH || Math.abs(this.y - y) >= 3) {
          apart = true;
          continue;
        }
        if (apart) {
          if (lo < 0) lo = s;
          hi = s;
          if (d < near) {
            near = d;
            along = Math.abs(dx * this.dx + dz * this.dz);
          }
        }
      }
      return lo < 0 ? null : [lo, hi];
    };
    const A = reach(i, j),
      B = A && reach(j, i);
    if (!A || !B) return null;
    let merge = false;
    for (let k = this.nextAt[i]; k < this.nextAt[i + 1]; k++)
      for (let m = this.nextAt[j]; m < this.nextAt[j + 1]; m++) if (this.next[k] === this.next[m]) merge = true;
    return { lane: j, a0: A[0], a1: A[1], b0: B[0], b1: B[1], near, cuts: near < 0.55 && along < 0.94, merge };
  }
}

/** Copies the lane without the points that change neither its line nor its slope by more than 2.5 cm. Lengths stay
 *  those of the full line. */
function thin(l: Lane, P: Float32Array, k: number): number {
  const p = l.pts,
    n = p.length / 3,
    S = new Float32Array(n);
  for (let i = 1; i < n; i++)
    S[i] = S[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const todo: number[] = [0, n - 1];
  while (todo.length) {
    const b = todo.pop()!,
      a = todo.pop()!;
    if (b - a < 2) continue;
    let far = 0.025,
      m = -1;
    const L = S[b] - S[a] || 1;
    for (let i = a + 1; i < b; i++) {
      const t = (S[i] - S[a]) / L,
        d = Math.hypot(
          p[a * 3] + (p[b * 3] - p[a * 3]) * t - p[i * 3],
          p[a * 3 + 1] + (p[b * 3 + 1] - p[a * 3 + 1]) * t - p[i * 3 + 1],
          p[a * 3 + 2] + (p[b * 3 + 2] - p[a * 3 + 2]) * t - p[i * 3 + 2],
        );
      if (d > far) {
        far = d;
        m = i;
      }
    }
    if (m > 0) {
      keep[m] = 1;
      todo.push(a, m, m, b);
    }
  }
  let last = -1;
  for (let i = 0; i < n; i++)
    if (keep[i]) {
      if (last >= 0 && S[i] - S[last] < 1e-3 && i < n - 1) continue;
      P[k * 4] = p[i * 3];
      P[k * 4 + 1] = p[i * 3 + 1];
      P[k * 4 + 2] = p[i * 3 + 2];
      P[k * 4 + 3] = i === n - 1 ? l.length : S[i];
      k++;
      last = i;
    }
  return k;
}
