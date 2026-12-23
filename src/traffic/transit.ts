/** Streetcars on their lines and buses on theirs: where they are, where they stop, for how long, and what the sign
 *  says. In the real city every line brings its lanes (`runs`, one list per direction); in the test city every street
 *  with rails is a line. */
import { clamp } from '../core/math';
import type { TransitLine, TransitStop } from '../game/api';
import type { Crowd, Eye } from './crowd';
import { MIXED, RAIL, STRAIGHT } from './net';
import type { Sim } from './sim';
import { DRIVE, type Veh } from './veh';

/** streetcars and buses exist within so many metres of the player */
const REACH = 430;

/** metres between two streetcars of a line in one direction: closer than the timetable, so that every streetcar street
 *  has one in sight */
const SPACE: Record<string, number> = {
  '510': 520,
  '504': 1300,
  '501': 850,
  '511': 700,
  '509': 800,
  '503': 1700,
  '505': 900,
  '506': 900,
};

interface Run {
  ref: string;
  ways: Int32Array;
  /** metre of the run at which each lane begins */
  at: Float64Array;
  /** middle of each lane */
  x: Float32Array;
  z: Float32Array;
  len: number;
  index: Map<number, number>;
  space: number;
}

export class Transit {
  readonly runs: Run[] = [];
  private busStops: number[] = [];
  private wait = 0;
  private turn = 0;
  private bus = 0;
  private seed = 900;

  constructor(
    private sim: Sim,
    private crowd: Crowd,
    private stops: readonly TransitStop[],
    lines: readonly TransitLine[],
    private signs: readonly string[],
    private hour: () => number,
  ) {
    const { net } = sim;
    for (const l of lines)
      if (l.kind === 'streetcar')
        for (const run of (l as TransitLine & { runs?: number[][] }).runs ?? [])
          if (run.length > 3) this.runs.push(this.run(l.ref, run));
    if (!this.runs.length) for (const way of this.streets()) this.runs.push(this.run(this.refOf(way), way));
    net.setBack(new Set(this.runs.flatMap(r => [...r.ways])));
    for (const s of stops) if (s.kind === 'bus' && s.lane >= 0 && net.live[s.lane]) this.busStops.push(s.id);
  }

  private run(ref: string, lanes: number[]): Run {
    const { net } = this.sim,
      n = lanes.length,
      r: Run = {
        ref,
        ways: Int32Array.from(lanes),
        at: new Float64Array(n),
        x: new Float32Array(n),
        z: new Float32Array(n),
        len: 0,
        index: new Map(),
        space: SPACE[ref.slice(0, 3)] ?? 900,
      };
    lanes.forEach((l, i) => {
      r.at[i] = r.len;
      r.len += net.len[l];
      net.locate(l, net.len[l] / 2);
      r.x[i] = net.x;
      r.z[i] = net.z;
      r.index.set(l, i);
    });
    return r;
  }

  /** Rails without a timetable: every street with stops is a line of its own, straight on from where its rails begin to
   *  where they end. */
  private streets(): number[][] {
    const { net } = this.sim,
      out: number[][] = [],
      been = new Set<number>(),
      on = (l: number, at: Uint32Array, list: Int32Array) => {
        for (let k = at[l]; k < at[l + 1]; k++) {
          const m = list[k];
          if ((net.kind[m] === RAIL || net.kind[m] === MIXED) && net.turn[m] === STRAIGHT && !been.has(m)) {
            been.add(m);
            return m;
          }
        }
        return -1;
      };
    for (const [lane, ids] of net.stops) {
      if (
        been.has(lane) ||
        (net.kind[lane] !== RAIL && net.kind[lane] !== MIXED) ||
        !ids.some(s => this.stops[s].kind === 'streetcar')
      )
        continue;
      const way = [lane];
      been.add(lane);
      for (let l = lane; (l = on(l, net.prevAt, net.prev)) >= 0;) way.unshift(l);
      for (let l = lane; (l = on(l, net.nextAt, net.next)) >= 0;) way.push(l);
      if (way.length > 3) out.push(way);
    }
    return out;
  }

  private refOf(way: number[]): string {
    for (const l of way)
      for (const s of this.sim.net.stops.get(l) ?? [])
        if (this.stops[s].kind === 'streetcar' && this.stops[s].refs) return this.stops[s].refs.split(/[ ,;]+/)[0];
    return '501';
  }

  /** index of the destination blind for a route number */
  private sign(ref: string, from: number, to: number): number {
    const n = ref.replace(/\D/g, '');
    for (let i = from; i < Math.min(to, this.signs.length); i++) if (this.signs[i].startsWith(n)) return i;
    return from;
  }

  // ---------------------------------------------------------------- who runs
  update(dt: number, e: Eye) {
    for (const v of this.sim.vs) if (v.line >= 0 && v.mode === DRIVE && v.halt.s < 0) this.nextStop(v);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.4;
    if (this.runs.length) this.supply(this.runs[(this.turn = (this.turn + 1) % this.runs.length)], e, false);
    this.buses(e, false);
  }

  /** after a cut: everything at once, seen or not */
  fill(e: Eye) {
    for (const r of this.runs) for (let k = 0; k < 4; k++) this.supply(r, e, true);
    for (let k = 0; k < 5; k++) this.buses(e, true);
  }

  private supply(r: Run, e: Eye, any: boolean) {
    const { sim } = this,
      { net, vs } = sim,
      h = this.hour(),
      space = r.space * (h > 1.5 && h < 5 ? 2.6 : h > 22 || h < 6.5 ? 1.5 : 1);
    let near = 0,
      pick = -1,
      seen = 0;
    // a random place on the part of the line that lies around the player (reservoir sampling, one walk along the run)
    for (let i = 0; i < r.ways.length; i++) {
      const dx = r.x[i] - e.pos[0],
        dz = r.z[i] - e.pos[2];
      if (dx * dx + dz * dz > REACH * REACH) continue;
      const m = net.len[r.ways[i]];
      near += m;
      if (!net.conn[r.ways[i]] && r.at[i] > 34 && (seen += m) > 0 && sim.rand() * seen < m) pick = i;
    }
    if (pick < 0) return;
    let n = 0;
    const s = net.len[r.ways[pick]] * sim.rand(),
      at = r.at[pick] + s;
    for (const v of vs) {
      if (v.line < 0 || !v.rail) continue;
      if (this.runs[v.line] === r) {
        n++;
        const i = r.index.get(v.track.way[v.k]);
        if (i !== undefined && Math.abs(r.at[i] + v.s - v.track.from[v.k] - at) < space * 0.45) return;
      }
      net.locate(r.ways[pick], s);
      if (Math.hypot(v.pos[0] - net.x, v.pos[2] - net.z) < 75) return;
    }
    if (n >= Math.max(1, Math.round(near / space)) || (near < space * 0.35 && n > 0)) return;
    net.locate(r.ways[pick], s);
    const x = net.x,
      y = net.y,
      z = net.z,
      bx = x - net.dx * 30,
      bz = z - net.dz * 30;
    if (!any && (this.crowd.seen(e, x, y, z, 14) || this.crowd.seen(e, bx, y, bz, 14))) return;
    if (Math.hypot(x - e.pos[0], z - e.pos[2]) < 40 || Math.hypot(bx - e.pos[0], bz - e.pos[2]) < 12) return;
    const stop = net.stop[r.ways[pick]],
      v = sim.add(
        'streetcar',
        (this.seed += 7),
        r.ways[pick],
        s,
        stop >= 0 ? Math.min(6, Math.sqrt(2 * Math.max(0, stop - s - 1))) : 6,
        { sign: this.sign(r.ref, 0, 8), way: r.ways },
      );
    if (!v) return;
    if (!any && !sim.beside.fair(v)) {
      sim.recycle(sim.remove(sim.vs.length - 1));
      return;
    }
    v.line = this.runs.indexOf(r);
    v.route = r.ref;
  }

  private buses(e: Eye, any: boolean) {
    const { sim, stops, busStops } = this,
      { net, vs } = sim;
    if (!busStops.length) return;
    const h = this.hour();
    let near = 0,
      pick = -1,
      n = 0;
    for (let k = 0; k < busStops.length; k++) {
      const p = stops[busStops[k]].pos,
        dx = p[0] - e.pos[0],
        dz = p[2] - e.pos[2];
      if (dx * dx + dz * dz < REACH * REACH && sim.rand() * ++near < 1) pick = busStops[k];
    }
    for (const v of vs) if (v.kind === 'bus') n++;
    if (pick < 0 || n >= clamp(Math.round((near / 6) * (h < 5.5 || h > 23.5 ? 0.4 : 1)), 1, 5)) return;
    const q = stops[pick],
      s = Math.max(1, q.s - 18 - 25 * sim.rand());
    if (s < 14) return;
    net.locate(q.lane, s);
    const { x, y, z } = net;
    for (const v of vs) if (v.kind === 'bus' && Math.hypot(v.pos[0] - x, v.pos[2] - z) < 220) return;
    if (
      Math.hypot(x - e.pos[0], z - e.pos[2]) < 40 ||
      (any ? !this.crowd.free(x, y, z, 15, e) : this.crowd.seen(e, x, y, z, 20))
    )
      return;
    const ref = q.refs.split(/[ ,;]+/)[0] || '6',
      v = sim.add('bus', (this.seed += 7), q.lane, s, 5, { sign: this.sign(ref, 8, 16) });
    if (!v) return;
    if (!any && !sim.beside.fair(v)) {
      sim.recycle(sim.remove(vs.length - 1));
      return;
    }
    v.line = 1000 + this.bus++;
    v.route = ref;
  }

  // ---------------------------------------------------------------- stops
  /** The next stop on its way that belongs to its line. Late at night half of them are empty. */
  private nextStop(v: Veh) {
    const { net } = this.sim,
      t = v.track,
      brake = (v.v * v.v) / (2 * v.b) + 2;
    for (let k = v.k; k < t.n; k++) {
      const l = net.stops.get(t.way[k]);
      if (!l) continue;
      for (const id of l) {
        const q = this.stops[id],
          s = t.from[k] + q.s;
        if (
          id === v.served ||
          s < v.s + brake ||
          (q.kind === 'streetcar') !== v.rail ||
          (q.kind !== 'streetcar' && q.kind !== 'bus')
        )
          continue;
        if (v.route && q.refs && v.rail && !q.refs.includes(v.route.slice(0, 3))) continue;
        const h = this.hour(),
          quiet = h > 23 || h < 6;
        if (quiet && (id * 7 + v.id) % 2) {
          v.served = id;
          continue;
        }
        const o = v.halt;
        o.s = s;
        o.stop = id;
        o.on = false;
        o.wait = (quiet ? 8 : 12) + 9 * this.sim.rand();
        o.side = v.rail ? 0 : clamp(net.width[t.way[k]] / 2 - v.hw - 0.25, 0, 0.9);
        return;
      }
    }
  }
}
