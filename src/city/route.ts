/** Navigation: A* over the lane graph itself. One-ways, turn bans and lane arrows need no extra rules because only
 *  movements that exist as lanes can be taken. Cost is time: speed limits, waiting at lights and signs, turning,
 *  changing lanes. */
import type { Vec3 } from '../core/math';
import type { Lane, RoadEdge, Route } from '../game/api';
import type { Roads } from './query';

/** m/s assumed for the rest of the way: lower = fewer states searched. Measured on the real graph: 10 finds the same
 *  routes as the strict 27 (worst +0.4 %) with half the work, below 9 they get worse */
const PACE = 10,
  /** seconds a metre beside the wanted point is worth */
  ASIDE = 0.3,
  CHANGE = 2.5,
  TURN = { S: 0, R: 2.5, L: 6, U: 25 } as const,
  WORD = { S: 'straight', R: 'right', L: 'left', U: 'uturn' } as const;

const drives = (l: Lane) => l.kind === 'car' || l.kind === 'mixed';

interface Leg {
  /** lane entered, lane left at its end */
  a: number;
  b: number;
  /** metres into lane a where the leg starts */
  s: number;
}

export class Router {
  /** per lane: seconds to drive it, metres, start and end (x z x z), left and right neighbour, successors; -1 or left
   *  out where cars may not go */
  private time: Float32Array;
  private size: Float32Array;
  private box: Float32Array;
  private side: Int32Array;
  private nextAt: Uint32Array;
  private next: Uint32Array;
  private g: Float64Array;
  private from: Int32Array;
  private exit: Int32Array;
  private seen: Uint32Array;
  private run = 0;
  /** 1 + index into ends */
  private goal: Uint16Array;
  private ends: { id: number; s: number; d: number }[] = [];
  private bx = 0;
  private bz = 0;
  private keys = new Float64Array(4096);
  private ids = new Int32Array(4096);
  private n = 0;
  private top = 0;
  /** states expanded by the last search, and the driving time it found */
  visited = 0;
  seconds = 0;

  constructor(
    private lanes: Lane[],
    private edges: RoadEdge[],
    private roads: Roads,
  ) {
    const N = lanes.length + 1,
      may = (i: number) => (i >= 0 && drives(lanes[i]) ? i : -1);
    this.g = new Float64Array(N);
    this.from = new Int32Array(N);
    this.exit = new Int32Array(N);
    this.seen = new Uint32Array(N);
    this.goal = new Uint16Array(N);
    this.size = new Float32Array(N);
    this.box = new Float32Array(N * 4);
    this.side = new Int32Array(N * 2);
    this.time = Float32Array.from(
      lanes,
      l =>
        (l.length * 3.6) / (Math.max(15, l.limit) * 0.85) +
        (l.edge < 0 ? TURN[l.turn] : 0) +
        (l.stop < 0 ? 0 : l.signal >= 0 ? 7 : 3),
    );
    const at = (this.nextAt = new Uint32Array(N)),
      next: number[] = [];
    lanes.forEach((l, i) => {
      const p = l.pts,
        k = p.length - 3;
      this.size[i] = Math.max(0.01, l.length);
      this.box.set([p[0], p[2], p[k], p[k + 2]], i * 4);
      this.side[i * 2] = may(l.left);
      this.side[i * 2 + 1] = may(l.right);
      for (const m of l.next) if (may(m) >= 0) next.push(m);
      at[i + 1] = next.length;
    });
    this.next = Uint32Array.from(next);
  }

  /** `yaw` = where the car points now; without it either side of the street will do. A place no lane leads to (the
   *  upstream end of a one-way at the edge of the map) gets a way to the nearest point that can be reached. From a
   *  place that only leads out of the map the way begins on another street within `wide` metres. */
  find(a: Vec3, b: Vec3, yaw = NaN, wide = 0): Route | null {
    const { lanes, box, g, from, exit, seen, goal } = this,
      GOAL = lanes.length,
      run = ++this.run,
      near = (w: number, max: number) => this.roads.lane(a[0], a[2], a[1], w, max),
      ends = (this.ends = this.roads.lanesAt(b));
    this.n = this.visited = 0;
    this.bx = b[0];
    this.bz = b[2];
    if (!ends.length) return null;
    // with a heading: the lane the car is in, or the other side of the street after turning round; without: any lane at
    // that place
    const here = yaw === yaw ? near(yaw, 60) : null,
      back = here && near(yaw + Math.PI, 25),
      starts = here
        ? [
            { id: here.lane.id, s: here.s, cost: 0 },
            ...(back && back.lane !== here.lane ? [{ id: back.lane.id, s: back.s, cost: 22 }] : []),
          ]
        : this.roads.lanesAt(a, wide).map(c => ({ id: c.id, s: c.s, cost: c.d * ASIDE }));
    let close = -1,
      gap = Infinity;
    ends.forEach((e, i) => (goal[e.id] = i + 1));
    starts.forEach((s, i) => this.expand(s.id, s.s, s.cost, -1 - i));
    while (this.n) {
      const id = this.pop();
      if (id === GOAL) break;
      if (this.top > g[id] + this.estimate(id) + 1e-6) continue;
      this.visited++;
      const dx = box[id * 4 + 2] - b[0],
        dz = box[id * 4 + 3] - b[2],
        d = dx * dx + dz * dz;
      if (d < gap) {
        gap = d;
        close = id;
      }
      this.expand(id, 0, g[id], id);
    }
    for (const e of ends) goal[e.id] = 0;
    let stop = ends.find(e => e.id === exit[GOAL])?.s ?? 0;
    this.seconds = g[GOAL];
    if (seen[GOAL] !== run) {
      if (!wide && this.visited < 2000) return this.find(a, b, NaN, 150);
      if (close < 0) return null;
      from[GOAL] = exit[GOAL] = close;
      stop = lanes[close].length;
      this.seconds = g[close] + this.time[close];
    }
    const legs: Leg[] = [];
    for (let i = GOAL, p = from[i]; ; i = p, p = from[i]) {
      if (p < 0) {
        legs.push({ a: starts[-1 - p].id, b: exit[i], s: starts[-1 - p].s });
        break;
      }
      legs.push({ a: p, b: exit[i], s: 0 });
    }
    return this.trace(legs.reverse(), stop);
  }

  private estimate(id: number) {
    if (id === this.lanes.length) return 0;
    const x = this.box[id * 4] - this.bx,
      z = this.box[id * 4 + 1] - this.bz;
    return Math.sqrt(x * x + z * z) / PACE;
  }

  private reach(id: number, cost: number, prev: number, out: number) {
    if (this.seen[id] === this.run && this.g[id] <= cost) return;
    this.seen[id] = this.run;
    this.g[id] = cost;
    this.from[id] = prev;
    this.exit[id] = out;
    this.push(id, cost + this.estimate(id));
  }

  /** everything that can follow after entering lane `id` at s: stay or change lanes, then arrive or go on */
  private expand(id: number, s: number, cost: number, prev: number) {
    const { side } = this,
      f = s / this.size[id],
      rest = this.size[id] - s,
      t = this.time[id] * (1 - f);
    this.leave(id, id, f, cost, t, prev);
    for (let q = 0; q < 2; q++)
      for (let n = side[id * 2 + q], k = 1; n >= 0 && k < 5; n = side[n * 2 + q], k++)
        this.leave(id, n, f, cost + k * (CHANGE + (rest < 15 * k ? 15 : rest < 45 * k ? 6 : 0)), t, prev);
  }

  private leave(id: number, n: number, f: number, cost: number, t: number, prev: number) {
    const e = this.goal[n];
    if (e) {
      const { s, d } = this.ends[e - 1],
        L = this.size[n];
      if (s >= f * L - 1)
        this.reach(this.lanes.length, cost + this.time[id] * Math.max(0, s / L - f) + d * ASIDE, prev, n);
    }
    for (let q = this.nextAt[n], end = this.nextAt[n + 1]; q < end; q++) this.reach(this.next[q], cost + t, prev, n);
  }

  /** One line down the middle of the right lanes, with soft lane changes, and the list of turns. */
  private trace(legs: Leg[], stop: number): Route {
    const out: number[] = [],
      turns: Route['turns'] = [],
      names = legs.map(q => {
        const e = this.lanes[q.a].edge;
        return e < 0 ? '' : this.edges[e].name;
      });
    let length = 0,
      road = names.find(Boolean) ?? '';
    const add = (p: { x: number; y: number; z: number }) => {
      const k = out.length;
      if (k) {
        const d = Math.hypot(p.x - out[k - 3], p.y - out[k - 2], p.z - out[k - 1]);
        if (d < 0.3) return;
        length += d;
      }
      out.push(p.x, p.y, p.z);
    };
    legs.forEach((q, i) => {
      const A = this.lanes[q.a],
        B = this.lanes[q.b],
        f0 = q.s / A.length,
        f1 = i === legs.length - 1 ? Math.max(f0, stop / B.length) : 1,
        p = new Walk(A.pts);
      if (A.edge < 0) {
        const name = names.slice(i + 1, i + 5).find(Boolean) ?? '';
        if (A.turn !== 'S' || (name && name !== road)) turns.push({ s: length, dir: WORD[A.turn], road: name });
        road = name || road;
      }
      if (A === B) {
        p.to(f0 * A.length);
        add(p);
        while (p.vertex(f1 * A.length)) add(p);
        p.to(f1 * A.length);
        add(p);
        return;
      }
      const span = (f1 - f0) * A.length,
        w1 = f1 - Math.min(span * 0.15, 18) / A.length,
        w0 = w1 - Math.min(span * 0.7, 55) / A.length,
        n = Math.max(2, Math.ceil(span / 5)),
        r = new Walk(B.pts);
      for (let k = 0; k <= n; k++) {
        const f = f0 + ((f1 - f0) * k) / n,
          t = Math.min(1, Math.max(0, (f - w0) / (w1 - w0))),
          m = t * t * (3 - 2 * t);
        p.to(f * A.length);
        r.to(f * B.length);
        add({ x: p.x + (r.x - p.x) * m, y: p.y + (r.y - p.y) * m, z: p.z + (r.z - p.z) * m });
      }
    });
    return { pts: Float32Array.from(out), length, turns };
  }

  // ---- binary heap
  private push(id: number, key: number) {
    if (this.n === this.keys.length) {
      const k = new Float64Array(this.n * 2),
        i = new Int32Array(this.n * 2);
      k.set(this.keys);
      i.set(this.ids);
      this.keys = k;
      this.ids = i;
    }
    const K = this.keys,
      I = this.ids;
    let i = this.n++;
    while (i) {
      const p = (i - 1) >> 1;
      if (K[p] <= key) break;
      K[i] = K[p];
      I[i] = I[p];
      i = p;
    }
    K[i] = key;
    I[i] = id;
  }

  private pop(): number {
    const K = this.keys,
      I = this.ids,
      out = I[0],
      n = --this.n,
      key = K[n],
      id = I[n];
    this.top = K[0];
    let i = 0;
    for (let c = 1; c < n; c = 2 * i + 1) {
      if (c + 1 < n && K[c + 1] < K[c]) c++;
      if (K[c] >= key) break;
      K[i] = K[c];
      I[i] = I[c];
      i = c;
    }
    K[i] = key;
    I[i] = id;
    return out;
  }
}

/** Walks forward along a polyline by arc length. */
class Walk {
  x = 0;
  y = 0;
  z = 0;
  private k = 0;
  private s = 0;
  private L: number;

  constructor(private p: Float32Array) {
    this.L = this.segment();
    this.to(0);
  }

  private segment() {
    const p = this.p,
      i = this.k * 3;
    return Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]);
  }

  /** on to the next corner if it comes before s */
  vertex(s: number): boolean {
    if (this.s + this.L >= s || this.k * 3 + 6 >= this.p.length) return false;
    this.s += this.L;
    this.k++;
    this.L = this.segment();
    const i = this.k * 3;
    this.x = this.p[i];
    this.y = this.p[i + 1];
    this.z = this.p[i + 2];
    return true;
  }

  to(s: number) {
    while (this.vertex(s));
    const p = this.p,
      i = this.k * 3,
      t = this.L > 0 ? Math.min(1, Math.max(0, (s - this.s) / this.L)) : 0;
    this.x = p[i] + (p[i + 3] - p[i]) * t;
    this.y = p[i + 1] + (p[i + 4] - p[i + 1]) * t;
    this.z = p[i + 2] + (p[i + 5] - p[i + 2]) * t;
  }
}
