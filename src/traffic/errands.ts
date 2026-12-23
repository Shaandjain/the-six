/** Vehicles that somebody ordered with ctx.traffic.spawn(): they take the shortest way to their goal and wait there.
 *  The population leaves them alone. */
import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import type { Ctx, TrafficAgent } from '../game/api';
import { MIXED, type Net, RAIL } from './net';
import type { Sim } from './sim';
import { DRIVE, type Veh } from './veh';

export interface Order {
  goal?: Vec3;
  /** m/s, may be more than the limit */
  speed?: number;
  color?: number;
  /** 0 timid .. 1 pushy */
  aggressive?: number;
}

interface Errand {
  v: Veh;
  lane: number;
  s: number;
}

export class Errands {
  private list: Errand[] = [];
  private seed = 5000;

  constructor(
    private ctx: Ctx,
    private sim: Sim,
  ) {}

  /** null when there is no lane near enough, or not enough rail for a streetcar */
  spawn(kind: TrafficAgent['kind'], pos: Vec3, yaw: number, o: Order = {}): Veh | null {
    const { sim, ctx } = this,
      { net } = sim,
      lane =
        kind === 'streetcar'
          ? this.rail(pos, yaw)
          : ((
              ctx.city.nearestLane(pos[0], pos[2], pos[1], yaw, 14) ??
              ctx.city.nearestLane(pos[0], pos[2], pos[1], undefined, 60)
            )?.lane.id ?? -1);
    if (lane < 0) return null;
    net.project(lane, pos[0], pos[2]);
    const v = sim.add(kind, (this.seed += 13), lane, clamp(net.s, 1, Math.max(1, net.len[lane] - 1)), 0, {
      color: o.color,
    });
    if (!v) return null;
    v.kept = true;
    if (o.aggressive !== undefined) {
      const p = (v.push = clamp(o.aggressive));
      v.T = 1.65 - 0.75 * p;
      v.a = 1.35 + 0.75 * p;
      v.pace = 0.92 + 0.22 * p;
    }
    if (o.speed) {
      v.speedCap = o.speed;
      v.pace = 9;
    }
    const g = o.goal && ctx.city.nearestLane(o.goal[0], o.goal[2], o.goal[1], undefined, 60);
    if (g) {
      v.field = metresTo(net, g.lane.id, g.s);
      this.list.push({ v, lane: g.lane.id, s: g.s });
    }
    return v;
  }

  private rail(p: Vec3, yaw: number): number {
    const { net } = this.sim;
    let best = 14,
      at = -1;
    for (let l = 0; l < net.n; l++) {
      if (net.kind[l] !== RAIL && net.kind[l] !== MIXED) continue;
      const d = net.project(l, p[0], p[2]);
      if (d < best && -Math.sin(yaw) * net.dx - Math.cos(yaw) * net.dz > 0.5) {
        best = d;
        at = l;
      }
    }
    return at;
  }

  /** whoever comes to the road of its goal stops there at the kerb */
  update() {
    const { net } = this.sim,
      L = net.city.lanes;
    for (const { v, lane, s } of this.list) {
      if (v.mode !== DRIVE || v.halt.s >= 0) continue;
      const t = v.track;
      for (let k = v.k; k < t.n; k++) {
        const l = t.way[k];
        if (l !== lane && (net.conn[l] || net.edge[l] !== net.edge[lane] || L[l].dir !== L[lane].dir)) continue;
        const at = t.from[k] + Math.min(s, net.len[l] - 1);
        if (at < v.s + (v.v * v.v) / 5) continue;
        const h = v.halt;
        h.s = at;
        h.wait = Infinity;
        h.stop = -1;
        h.on = false;
        h.side = clamp(net.width[l] / 2 - v.hw - 0.15, 0, 0.7);
        break;
      }
    }
  }

  /** it is ordinary traffic from now on, and leaves when nobody looks */
  release(v: Veh) {
    this.list = this.list.filter(e => e.v !== v);
    v.kept = false;
    v.field = null;
    v.speedCap = 0;
    v.pace = Math.min(v.pace, 1.1);
    if (v.halt.wait === Infinity) v.halt.wait = 0;
  }
}

/** Metres to the goal from the start of every lane, lane changes included: Dijkstra from the goal backwards, with a
 *  binary heap. */
function metresTo(net: Net, goal: number, s: number): Float32Array {
  const F = new Float32Array(net.n).fill(1e9),
    cost: number[] = [],
    who: number[] = [];
  // rounded like F, else the comparison after drop() would skip half of the lanes
  const push = (metres: number, l: number) => {
    const c = Math.fround(metres);
    if (c >= F[l]) return;
    F[l] = c;
    let i = cost.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (cost[p] <= c) break;
      cost[i] = cost[p];
      who[i] = who[p];
      i = p;
    }
    cost[i] = c;
    who[i] = l;
  };
  const drop = () => {
    const c = cost.pop()!,
      l = who.pop()!,
      n = cost.length;
    if (!n) return;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= n) break;
      if (k + 1 < n && cost[k + 1] < cost[k]) k++;
      if (cost[k] >= c) break;
      cost[i] = cost[k];
      who[i] = who[k];
      i = k;
    }
    cost[i] = c;
    who[i] = l;
  };
  push(s, goal);
  while (cost.length) {
    const c = cost[0],
      l = who[0];
    drop();
    if (c > F[l]) continue;
    for (let k = net.prevAt[l]; k < net.prevAt[l + 1]; k++) {
      const p = net.prev[k];
      if (net.kind[p] <= MIXED) push(c + net.len[p], p);
    }
    for (const n of [net.left[l], net.right[l]]) if (n >= 0 && net.kind[n] <= MIXED) push(c + 40, n);
  }
  return F;
}
