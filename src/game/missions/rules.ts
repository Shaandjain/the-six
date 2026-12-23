/** What the streets of Toronto expect of a driver, watched all the time: the stop line ahead, the streetcar's own
 *  lanes, King Street, open doors (dossier, section 1). It only says what happened. A mission makes ten seconds and a
 *  line from Bev out of it, the free city a lost chain at most. */
import type { Ctx, TrafficAgent } from '../api';
import type { Vec3 } from '../../core/math';
import { wrapPi } from './run_math';
import { flat, Path, places, type Streets } from './run_route';

export type Rule = 'red-lane' | 'king' | 'doors';

/** penalty in seconds, words for the clock, what Bev says (dossier, section 1) */
export const RULES: Record<Rule, { seconds: number; why: string; lines: string[] }> = {
  'red-lane': {
    seconds: 10,
    why: 'Streetcar lane',
    lines: [
      "That's the streetcar's lane, driver. It was here first.",
      'Red means streetcar. They painted it so nobody would ask.',
    ],
  },
  king: {
    seconds: 10,
    why: 'King Street',
    lines: ["King's for streetcars, driver. You turn right. Everybody turns right."],
  },
  doors: { seconds: 15, why: 'Open doors', lines: ['Doors open, you stop. Every time.'] },
};

export interface StopLine {
  signal: number;
  group: number;
  road: string;
  /** metres from the nose, negative once it is behind */
  dist: number;
  state: 0 | 1 | 2;
  /** game time at which this state began, -99 when nobody saw it change */
  since: number;
  at: Vec3;
  yaw: number;
}

export interface Heard {
  rule(r: Rule, car?: TrafficAgent): void;
  /** crossed a stop line. A legal right turn on red is no crossing */
  line(l: StopLine): void;
}

const CELL = 32,
  key = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

export class Rules {
  /** the next signal ahead, up to 90 m */
  ahead: StopLine | null = null;
  /** a streetcar or bus with open doors in front: metres from the nose to its rear end */
  doors: { car: TrafficAgent; dist: number } | null = null;
  road = '';
  hood = '';
  /** class of the street under the car, 0 motorway .. 6 laneway, 10 = none */
  cls = 10;
  /** seconds since the car last stood */
  rolled = 0;
  private cells = new Map<number, number[]>();
  private seg: Float32Array = new Float32Array(0);
  private lines = new Map<number, Omit<StopLine, 'dist' | 'state' | 'since'>>();
  private king: number[] = [];
  private kingAt = { i: -1, dir: 0 };
  private kingZ = 0;
  private redM = 0;
  private told = new Set<number>();
  private cool: Record<Rule, number> = { 'red-lane': 0, king: 0, doors: 0 };
  private tick = 0;
  private slow = 0;
  private next = { road: '', t: 0, hood: '', h: 0 };
  private wait: { l: StopLine; yaw: number; pos: Vec3 } | null = null;
  private built: unknown = null;

  constructor(
    private ctx: Ctx,
    private streets: Streets,
    private heard: Heard,
  ) {}

  /** the streetcar's own lanes: tracks on Spadina, Queens Quay and Fleet, painted lanes on Bathurst */
  private build() {
    const { city } = this.ctx;
    if (this.built === city.lanes || !city.lanes.length) return;
    this.built = city.lanes;
    this.cells.clear();
    this.lines.clear();
    this.king = [];
    const S: number[] = [];
    for (const l of city.lanes) {
      if (!this.streets.reserved.has(l.id)) {
        if (l.kind !== 'streetcar') continue;
        const k = ((l.pts.length / 6) | 0) * 3,
          h = city.nearestRoad(l.pts[k], l.pts[k + 2], l.pts[k + 1], 20);
        if (!h || !/^(Lower )?Spadina|^Queens Quay|^Fleet/.test(h.edge.name)) continue;
      }
      for (let i = 0; i + 5 < l.pts.length; i += 3) {
        const n = S.length / 4,
          a = l.pts,
          len = Math.hypot(a[i + 3] - a[i], a[i + 5] - a[i + 2]);
        S.push(a[i], a[i + 2], a[i + 3], a[i + 5]);
        for (let d = 0, m = Math.max(1, Math.ceil(len / 16)); d <= m; d++) {
          const c = key(a[i] + ((a[i + 3] - a[i]) * d) / m, a[i + 2] + ((a[i + 5] - a[i + 2]) * d) / m),
            q = this.cells.get(c);
          if (!q) this.cells.set(c, [n]);
          else if (q[q.length - 1] !== n) q.push(n);
        }
      }
    }
    this.seg = new Float32Array(S);
    const [W, E] = [places['king-bathurst'].x + 25, places['king-jarvis'].x - 25];
    for (const n of city.nodes)
      if (
        n.signal >= 0 &&
        n.pos[0] > W &&
        n.pos[0] < E &&
        n.edges.some(e => city.edges[e].name.startsWith('King Street')) &&
        n.edges.some(e => !city.edges[e].name.startsWith('King Street') && city.edges[e].cls < 6)
      )
        this.king.push(n.pos[0]);
    this.king.sort((a, b) => a - b);
    this.king = this.king.filter((x, i, K) => !i || x - K[i - 1] > 22);
  }

  /** metres to the closest reserved lane that runs along with the car, up to 5 */
  private lane(x: number, z: number, yaw: number): number {
    let best = 5;
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      S = this.seg;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const q = this.cells.get(key(x + i * CELL, z + j * CELL));
        if (q)
          for (const n of q) {
            const k = n * 4,
              ex = S[k + 2] - S[k],
              ez = S[k + 3] - S[k + 1],
              L = ex * ex + ez * ez;
            if (L < 1e-4 || Math.abs((-s * ex - c * ez) / Math.sqrt(L)) < 0.86) continue;
            const t = Math.max(0, Math.min(1, ((x - S[k]) * ex + (z - S[k + 1]) * ez) / L));
            best = Math.min(best, Math.hypot(S[k] + ex * t - x, S[k + 1] + ez * t - z));
          }
      }
    return best;
  }

  /** forget what was seen: the car was moved */
  reset() {
    this.ahead = null;
    this.doors = null;
    this.wait = null;
    this.redM = 0;
    this.kingAt = { i: -1, dir: 0 };
    this.tick = this.slow = 0;
    this.next = { road: '', t: 0, hood: '', h: 0 };
  }

  update(dt: number) {
    const { ctx } = this,
      p = ctx.player,
      city = ctx.city;
    if (!city.ready || dt <= 0) return;
    this.build();
    const v = Math.abs(p.speed),
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      nose = p.dims.length / 2,
      nx = p.pos[0] - s * nose,
      nz = p.pos[2] - c * nose;
    this.rolled = v < 0.4 ? 0 : this.rolled + dt;
    for (const k in this.cool) this.cool[k as Rule] -= dt;
    const A = this.ahead;
    if (A) {
      const dx = A.at[0] - nx,
        dz = A.at[2] - nz,
        st = city.signalState(A.signal, A.group),
        was = A.dist;
      A.dist = -dx * Math.sin(A.yaw) - dz * Math.cos(A.yaw);
      if (st !== A.state) {
        A.state = st;
        A.since = ctx.time;
      }
      if (was > 0 && A.dist <= 0) {
        const side = Math.abs(dx * Math.cos(A.yaw) - dz * Math.sin(A.yaw));
        if (side < 6 && p.speed > 1) {
          if (st === 0 && this.rolled < 7) this.wait = { l: { ...A }, yaw: p.yaw, pos: [...p.pos] };
          else this.heard.line({ ...A });
        }
        this.ahead = null;
      } else if (A.dist > 95 || Math.abs(wrapPi(A.yaw - p.yaw)) > 1.3) this.ahead = null;
    }
    // it stood first: a right turn on red is fine, straight on or left is not
    const W = this.wait;
    if (W) {
      const turn = wrapPi(p.yaw - W.yaw),
        far = flat(p.pos, W.pos);
      if (turn < -0.6 || far > 40) this.wait = null;
      else if (turn > 0.5 || far > 17) {
        this.wait = null;
        this.heard.line(W.l);
      }
    }
    if ((this.tick -= dt) <= 0) {
      this.tick = 0.1;
      this.look(nx, nz);
      this.doorsAhead(nose, v);
      this.lanes(v);
    }
    if ((this.slow -= dt) <= 0) {
      this.slow = 0.25;
      this.names();
    }
  }

  /** the stop line of the lane the car is in, also when turning lanes begin before it */
  private look(nx: number, nz: number) {
    const { city, player: p } = this.ctx,
      h = city.nearestLane(p.pos[0], p.pos[2], p.pos[1], p.yaw, 6);
    if (!h || h.lane.edge < 0) return;
    let l = h.lane;
    for (let k = 0; k < 3 && l.signal < 0; k++) {
      const n = l.next.map(i => city.lanes[i]).find(q => q.edge === l.edge);
      if (!n) break;
      l = n;
    }
    if (l.signal < 0 || l.stop < 0) return;
    let m = this.lines.get(l.id);
    if (!m) {
      const P = new Path(l.pts),
        at = Math.max(0, P.length - l.stop);
      m = {
        signal: l.signal,
        group: l.group,
        road: city.edges[l.edge].name,
        at: P.at(at),
        yaw: P.yaw(Math.max(0, at - 4), 4),
      };
      this.lines.set(l.id, m);
    }
    const dist = -(m.at[0] - nx) * Math.sin(m.yaw) - (m.at[2] - nz) * Math.cos(m.yaw),
      A = this.ahead;
    if (dist <= 0 || dist > 90) return;
    const state = city.signalState(m.signal, m.group);
    if (A && A.signal === m.signal && A.group === m.group) {
      A.at = m.at;
      A.yaw = m.yaw;
      A.dist = dist;
    } else this.ahead = { ...m, dist, state, since: A && A.signal === m.signal ? A.since : -99 };
  }

  private doorsAhead(nose: number, v: number) {
    const { ctx } = this,
      p = ctx.player.pos;
    this.doors = null;
    for (const a of ctx.traffic.near(p, 50)) {
      if (!a.doors) {
        this.told.delete(a.id);
        continue;
      }
      if (Math.cos(a.yaw - ctx.player.yaw) < 0.85 || Math.abs(a.pos[1] - p[1]) > 3) continue;
      const as = Math.sin(a.yaw),
        ac = Math.cos(a.yaw),
        dx = p[0] - a.pos[0],
        dz = p[2] - a.pos[2],
        along = -dx * as - dz * ac,
        right = dx * ac - dz * as,
        rear = -a.half[2] - along - nose;
      if (right > -1.4 && right < 6.5 && rear > -0.5 && rear < 35 && (!this.doors || rear < this.doors.dist))
        this.doors = { car: a, dist: Math.max(0, rear) };
      if (
        a.kind === 'streetcar' &&
        right > a.half[0] + 0.4 &&
        right < 6.5 &&
        along + nose > -a.half[2] + 1.5 &&
        along < a.half[2] &&
        v > 2.2 &&
        ctx.player.speed > 0 &&
        !this.told.has(a.id)
      ) {
        this.told.add(a.id);
        this.broken('doors', a);
      }
    }
  }

  private lanes(v: number) {
    const { player: p } = this.ctx,
      turning = this.ahead && this.ahead.dist < 45,
      on = v > 5 && this.lane(p.pos[0], p.pos[2], p.yaw) < 1.3 && !turning;
    this.redM = on ? this.redM + v * 0.1 : Math.max(0, this.redM - 6);
    if (this.redM > 60) {
      this.redM = 0;
      this.broken('red-lane');
    } // sixty metres: running wide after a corner or passing somebody is no crime
    // King: between two signals the car is in one block; the next block on King without another street in between means
    // it went straight on
    const K = this.king;
    if (!K.length || this.streets.fitted) return;
    const h = this.ctx.city.nearestRoad(p.pos[0], p.pos[2], p.pos[1], 14);
    if (!h) return;
    const x = p.pos[0];
    if (K.some(k => Math.abs(k - x) < 15)) return;
    if (!h.edge.name.startsWith('King Street') || x < K[0] - 400 || x > K[K.length - 1] + 400) {
      if (h.dist < 5) this.kingAt.i = -1;
      return;
    }
    if (Math.abs(Math.cos(h.yaw - p.yaw)) < 0.85 || v < 1) return;
    let i = 0;
    while (i < K.length && K[i] < x) i++;
    const dir = Math.sin(p.yaw) < 0 ? 1 : -1,
      B = this.kingAt;
    if (B.i >= 0 && B.dir === dir && (i - B.i) * dir > 0) this.broken('king');
    B.i = i;
    B.dir = dir;
  }

  private broken(r: Rule, car?: TrafficAgent) {
    if (this.cool[r] > 0) return;
    this.cool[r] = r === 'king' ? 3 : 8;
    this.heard.rule(r, car);
  }

  private names() {
    const { city, player: p, bus } = this.ctx,
      h = city.nearestRoad(p.pos[0], p.pos[2], p.pos[1], 20),
      N = this.next,
      on = h && h.dist < h.edge.width / 2 + 2 ? h.edge : null;
    this.cls = on?.cls ?? 10;
    const road = on?.name || this.road;
    if (road !== N.road) {
      N.road = road;
      N.t = 0;
    } else if (road !== this.road && (N.t += 0.25) >= 0.5) {
      this.road = road;
      bus.emit('enter-road', { name: road });
    }
    const hood = city.hoodAt(p.pos[0], p.pos[2]);
    if (hood !== N.hood) {
      N.hood = hood;
      N.h = 0;
    } else if (hood && hood !== this.hood && (N.h += 0.25) >= 1) {
      this.hood = hood;
      bus.emit('enter-hood', { name: hood });
    }
  }
}
