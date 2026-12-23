/** Where people can walk. The city's network is made of short straight bits; here they are joined into chains that run
 *  from one real choice to the next. A chain knows where it crosses a road (spans), and it is cut into pieces of about
 *  24 m so that a street can be filled with people evenly. */
import type { CityApi, Signal } from '../game/api';

/** Part of a chain that lies on a road */
export interface Span {
  s0: number;
  s1: number;
  signal: number;
  group: number;
  edge: number;
}

export interface Chain {
  id: number;
  /** network nodes at both ends */
  a: number;
  b: number;
  /** first point and number of points */
  at: number;
  n: number;
  len: number;
  spans: Span[];
  /** road beside most of it, -1 none */
  edge: number;
  path: boolean;
  /** nothing goes on at one end */
  stub: boolean;
  mx: number;
  mz: number;
}

/** Point on a chain: position, direction from a to b, half of the free width */
export interface Spot {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  half: number;
  k: number;
}

export const spot = (): Spot => ({ x: 0, y: 0, z: 0, dx: 0, dz: 1, half: 0.5, k: 0 });

const CELL = 64,
  PIECE = 24,
  key = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

export class Walks {
  chains: Chain[] = [];
  /** x y z s half per point */
  P = new Float32Array(0);
  /** chain ends at every junction: chain * 2 + (0 starts here, 1 ends here) */
  ends = new Map<number, number[]>();
  /** pieces: chain, s from, s to, middle x and z */
  pc: number[] = [];
  p0: number[] = [];
  p1: number[] = [];
  px: number[] = [];
  pz: number[] = [];
  private cells = new Map<number, number[]>();

  constructor(readonly city: CityApi) {
    const N = city.walkNodes,
      E = city.walkEdges,
      used = new Uint8Array(E.length),
      P: number[] = [],
      through = (n: number) => N[n].edges.length === 2 && N[n].edges[0] !== N[n].edges[1];
    const run = (start: number, first: number) => {
      const c: Chain = {
        id: this.chains.length,
        a: start,
        b: start,
        at: P.length / 5,
        n: 0,
        len: 0,
        spans: [],
        edge: -1,
        path: false,
        stub: false,
        mx: 0,
        mz: 0,
      };
      let n = start,
        e = first,
        s = 0,
        side = 0,
        walk = 0;
      const beside = new Map<number, number>();
      const put = (id: number, half: number) => {
        const p = N[id].pos;
        P.push(p[0], p[1], p[2], s, half);
        c.n++;
      };
      for (;;) {
        const w = E[e];
        used[e] = 1;
        const next = w.a === n ? w.b : w.a;
        put(n, w.width / 2);
        if (w.kind === 'crosswalk') {
          const l = c.spans[c.spans.length - 1];
          if (l && l.s1 > s - 0.01 && l.signal === w.signal && l.group === w.group) l.s1 = s + w.length;
          else c.spans.push({ s0: s, s1: s + w.length, signal: w.signal, group: w.group, edge: w.edge });
        } else {
          walk += w.length;
          if (w.kind === 'sidewalk') side += w.length;
          if (w.edge >= 0) beside.set(w.edge, (beside.get(w.edge) ?? 0) + w.length);
        }
        s += w.length;
        n = next;
        if (n === start || !through(n)) break;
        const q = N[n].edges;
        e = q[0] === e ? q[1] : q[0];
        if (used[e]) break;
      }
      put(n, E[e].width / 2);
      c.b = n;
      c.len = s;
      for (const [id, l] of beside) if (c.edge < 0 || l > beside.get(c.edge)!) c.edge = id;
      c.path = side < walk * 0.5;
      c.stub = (N[start].edges.length === 1 || N[n].edges.length === 1) && !c.spans.length;
      if (s < 0.05) {
        P.length = c.at * 5;
        return;
      }
      this.chains.push(c);
      for (const [id, end] of [
        [c.a, 0],
        [c.b, 1],
      ]) {
        const l = this.ends.get(id);
        if (l) l.push(c.id * 2 + end);
        else this.ends.set(id, [c.id * 2 + end]);
      }
    };
    for (const n of N) if (!through(n.id)) for (const e of n.edges) if (!used[e]) run(n.id, e);
    for (const e of E) if (!used[e.id]) run(e.a, e.id); // rings without any junction
    this.P = Float32Array.from(P);
    const q = spot();
    for (const c of this.chains) {
      this.at(c, c.len / 2, q);
      c.mx = q.x;
      c.mz = q.z;
      const m = Math.max(1, Math.round(c.len / PIECE));
      for (let i = 0; i < m; i++) {
        const s0 = (c.len * i) / m,
          s1 = (c.len * (i + 1)) / m;
        this.at(c, (s0 + s1) / 2, q);
        const id = this.pc.length;
        this.pc.push(c.id);
        this.p0.push(s0);
        this.p1.push(s1);
        this.px.push(q.x);
        this.pz.push(q.z);
        const k = key(q.x, q.z),
          l = this.cells.get(k);
        if (l) l.push(id);
        else this.cells.set(k, [id]);
      }
    }
  }

  /** Point `s` metres along the chain. `out.k` is kept as a hint, so walking along costs one comparison. */
  at(c: Chain, s: number, out: Spot): Spot {
    const P = this.P,
      last = c.at + c.n - 2;
    let k = out.k < c.at || out.k > last ? c.at : out.k;
    while (k < last && P[(k + 1) * 5 + 3] < s) k++;
    while (k > c.at && P[k * 5 + 3] > s) k--;
    const o = k * 5,
      l = P[o + 8] - P[o + 3] || 1e-6,
      t = Math.max(0, Math.min(1, (s - P[o + 3]) / l)),
      ex = P[o + 5] - P[o],
      ez = P[o + 7] - P[o + 2],
      h = 1 / (Math.sqrt(ex * ex + ez * ez) || 1e-6);
    out.x = P[o] + ex * t;
    out.y = P[o + 1] + (P[o + 6] - P[o + 1]) * t;
    out.z = P[o + 2] + ez * t;
    out.dx = ex * h;
    out.dz = ez * h;
    out.half = P[o + 4];
    out.k = k;
    return out;
  }

  /** pieces whose middle is within r */
  around(x: number, z: number, r: number, f: (piece: number, d2: number) => void) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const l = this.cells.get((i + 512) * 1024 + j + 512);
        if (l)
          for (const p of l) {
            const dx = this.px[p] - x,
              dz = this.pz[p] - z,
              d = dx * dx + dz * dz;
            if (d < r * r) f(p, d);
          }
      }
  }

  /** closest point of the network (no crossings), or null */
  nearest(x: number, z: number, r: number, not = -1): { c: Chain; s: number; d: number } | null {
    const P = this.P;
    let best = r * r,
      bc = -1,
      bs = 0;
    const seen = new Set<number>();
    this.around(x, z, r + PIECE, p => {
      const id = this.pc[p];
      if (id === not || seen.has(id)) return;
      seen.add(id);
      const c = this.chains[id];
      for (let k = c.at; k < c.at + c.n - 1; k++) {
        const o = k * 5,
          ex = P[o + 5] - P[o],
          ez = P[o + 7] - P[o + 2],
          L = ex * ex + ez * ez;
        if (L < 1e-8) continue;
        const t = Math.max(0, Math.min(1, ((x - P[o]) * ex + (z - P[o + 2]) * ez) / L)),
          dx = P[o] + ex * t - x,
          dz = P[o + 2] + ez * t - z,
          d = dx * dx + dz * dz;
        if (d < best) {
          const s = P[o + 3] + (P[o + 8] - P[o + 3]) * t;
          if (!c.spans.some(q => s > q.s0 && s < q.s1)) {
            best = d;
            bc = id;
            bs = s;
          }
        }
      }
    });
    return bc < 0 ? null : { c: this.chains[bc], s: bs, d: Math.sqrt(best) };
  }
}

/** Seconds until a walk group turns red (walk sign and flashing hand together), 0 while it is red */
export function timeLeft(all: Signal[], signal: number, group: number, time: number): number {
  const s = all[signal],
    g = s?.groups[group];
  if (!g) return 99;
  const m = (t: number) => ((t % s.cycle) + s.cycle) % s.cycle;
  return Math.max(0, m(g.green[1] - g.green[0]) + g.yellow - m(time - s.offset - g.green[0]));
}
