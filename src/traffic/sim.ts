/** How traffic drives. Every vehicle follows its lanes as one long line (`Track`), thinks about 15 times a second and
 *  moves every frame. A thought ends in two numbers: `auth`, the metre it may roll up to (red light, stop sign,
 *  somebody with priority, no room behind the junction, a stop), and `cmd`, the acceleration that respects auth,
 *  everybody in its way, and the speed the road allows. Lights and junctions are in junction.ts, lane changes and
 *  obstacles in beside.ts. */
import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import { rng } from '../core/rng';
import { Beside, nimble, pullOut, slide } from './beside';
import { Junctions } from './junction';
import { BIKE, CAR, LEFT, MIXED, type Net, RAIL, RIGHT, STRAIGHT } from './net';
import { calm, DOORS, DRIVE, END, FREE, HALT, type Track, Veh, YIELD } from './veh';

/** seconds between two thoughts */
export const TICK = 1 / 15;

const MAX_REG = 8192,
  MAX_BOX = 1024,
  CHAIN = 48;

/** where cars wait beside a streetcar with open doors, metres ahead of its rear end: behind it, or short of one of its
 *  four doors */
const WAIT = [-2, 5, 12, 18.8, 25.8];

/** owners of boxes that are not vehicles */
export const O_PLAYER = -1,
  O_THING = -2,
  O_PERSON = -3;

/** What the simulation needs to know about the rest of the world. */
export interface Surroundings {
  /** 0 red 1 yellow 2 green */
  light(signal: number, group: number): number;
  /** the player's car; half[0] = 0 when there is none */
  player: { pos: Vec3; vel: Vec3; yaw: number; half: Vec3; speed: number };
}

/** seconds to cover d metres from speed v with acceleration a up to vmax */
export function eta(d: number, v: number, vmax: number, a: number): number {
  if (d <= 0) return 0;
  if (v >= vmax) return d / Math.max(v, 0.1);
  const d1 = (vmax * vmax - v * v) / (2 * a);
  return d <= d1 ? (Math.sqrt(v * v + 2 * a * d) - v) / a : (vmax - v) / a + (d - d1) / vmax;
}

export class Sim {
  readonly vs: Veh[] = [];
  time = 0;
  /** 1 dry .. 0.6 snow: speeds and braking distances */
  grip = 1;
  /** seconds the player has been standing on the road without a red light */
  idle = 0;
  /** counted for the tests: stop lines crossed on red, vehicles that thought, lane changes */
  readonly count = { red: 0, thoughts: 0, shifts: 0 };
  onRed: ((v: Veh) => void) | null = null;
  /** the player as a driver on the lane graph, so that junctions reckon with him */
  ghost: Veh | null = null;
  /** streetcars that stand in mixed traffic with open doors */
  readonly open: Veh[] = [];
  readonly junctions = new Junctions(this);
  readonly beside = new Beside(this);
  readonly rand = rng(77);
  private pool: Veh[] = [];
  // who is on or heading for a lane: linked lists, rebuilt every frame
  readonly head: Int32Array;
  readonly regV = new Int32Array(MAX_REG);
  readonly regK = new Int32Array(MAX_REG);
  readonly regNext = new Int32Array(MAX_REG);
  private regN = 0;
  private used = new Int32Array(MAX_REG);
  private usedN = 0;
  // every solid thing in plan view: vehicles by module, the player, people, strangers from missions. bt > 0: where the
  // player will be in so many seconds
  bn = 0;
  readonly bx = new Float64Array(MAX_BOX);
  readonly by = new Float64Array(MAX_BOX);
  readonly bz = new Float64Array(MAX_BOX);
  readonly bdx = new Float64Array(MAX_BOX);
  readonly bdz = new Float64Array(MAX_BOX);
  readonly bl = new Float64Array(MAX_BOX);
  readonly bw = new Float64Array(MAX_BOX);
  readonly bvx = new Float64Array(MAX_BOX);
  readonly bvz = new Float64Array(MAX_BOX);
  readonly bt = new Float64Array(MAX_BOX);
  readonly bo = new Int32Array(MAX_BOX);
  /** adds boxes of people, mission vehicles, hit parked cars */
  extra: ((put: Sim['put']) => void) | null = null;
  /** lanes collected backwards, laid out forwards */
  private chain = new Int32Array(CHAIN);

  constructor(
    readonly net: Net,
    readonly world: Surroundings,
  ) {
    this.head = new Int32Array(net.n).fill(-1);
  }

  /** the vehicle of a registry entry */
  who(e: number): Veh {
    const i = this.regV[e];
    return i < 0 ? this.ghost! : this.vs[i];
  }

  // ---------------------------------------------------------------- vehicles come and go
  /** A vehicle with its front bumper `s` metres along a lane, on `way` if given. null when a streetcar would hang over
   *  the end of the rails. */
  add(
    kind: string,
    seed: number,
    lane: number,
    s: number,
    speed = 0,
    o?: { color?: number; sign?: number; way?: Int32Array },
  ): Veh | null {
    const v = this.pool.pop() ?? new Veh();
    v.make(kind, seed, o);
    v.routeWay = o?.way ?? null;
    const t = v.track,
      { chain } = this;
    let at = s,
      c = 0;
    chain[c++] = lane;
    // rails must lie under all three bogies: begin far enough back
    if (v.rail)
      while (at < v.L + 3) {
        const p = c < CHAIN ? this.before(v, chain[c - 1]) : -1;
        if (p < 0) {
          this.pool.push(v);
          return null;
        }
        chain[c++] = p;
        at += this.net.len[p];
      }
    t.begin(this.net, chain[--c]);
    this.junctions.rate(v, 0);
    while (c > 0) {
      t.push(this.net, chain[--c]);
      this.junctions.rate(v, t.n - 1);
    }
    v.s = at;
    v.k = 0;
    while (v.k + 1 < t.n && t.from[v.k + 1] <= v.s) v.k++;
    v.v = Math.min(speed, v.vmax);
    v.settle();
    this.vs.push(v);
    return v;
  }

  /** a lane that leads into this one: on the vehicle's own way, else straight on if there is a choice */
  before(v: Veh, lane: number): number {
    const { net } = this,
      a = net.prevAt[lane],
      b = net.prevAt[lane + 1];
    if (v.routeWay) {
      const i = v.routeWay.indexOf(lane);
      if (i > 0) for (let k = a; k < b; k++) if (net.prev[k] === v.routeWay[i - 1]) return net.prev[k];
    }
    let p = -1;
    for (let k = a; k < b; k++) {
      const l = net.prev[k];
      if (this.fits(v, l) && (p < 0 || net.turn[l] === STRAIGHT)) p = l;
    }
    return p;
  }

  /** a vehicle beside the lanes: a parked car that was struck */
  stray(kind: string, seed: number, pos: Vec3, yaw: number): Veh {
    const v = this.pool.pop() ?? new Veh();
    v.make(kind, seed);
    v.yaw = v.box[3] = yaw;
    for (let i = 0; i < 3; i++) v.pos[i] = v.box[i] = pos[i];
    v.empty = true;
    this.vs.push(v);
    return v;
  }

  remove(i: number): Veh {
    const v = this.vs[i],
      last = this.vs.pop()!;
    if (last !== v) this.vs[i] = last;
    return v;
  }

  /** gives the object back once pictures and bodies are gone */
  recycle(v: Veh) {
    this.pool.push(v);
  }

  fits(v: Veh, lane: number) {
    const k = this.net.kind[lane];
    return v.rail
      ? k === RAIL || k === MIXED
      : v.bike
        ? k === BIKE || k === CAR || k === MIXED
        : k === CAR || k === MIXED;
  }

  // ---------------------------------------------------------------- one frame
  step(dt: number) {
    this.index();
    const { vs } = this;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      v.tick -= dt;
      if (v.tick <= 0) {
        v.tick = Math.max(0, v.tick + TICK);
        if (v.mode === DRIVE) this.think(v, i);
      }
    }
    for (let i = 0; i < vs.length; i++) if (vs[i].mode === DRIVE) this.move(vs[i], dt);
  }

  put = (
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    l: number,
    w: number,
    vx: number,
    vz: number,
    owner: number,
    t = 0,
  ) => {
    const i = this.bn;
    if (i >= MAX_BOX) return;
    this.bx[i] = x;
    this.by[i] = y;
    this.bz[i] = z;
    this.bdx[i] = dx;
    this.bdz[i] = dz;
    this.bl[i] = l;
    this.bw[i] = w;
    this.bvx[i] = vx;
    this.bvz[i] = vz;
    this.bo[i] = owner;
    this.bt[i] = t;
    this.bn = i + 1;
  };

  private index() {
    const { vs, net, head, used, open } = this;
    for (let i = 0; i < this.usedN; i++) head[used[i]] = -1;
    this.usedN = this.regN = this.bn = open.length = 0;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i],
        b = v.box,
        on = v.mode === DRIVE,
        V = v.back > 0 ? -0.8 : v.v;
      for (let m = 0; m < v.mods; m++) {
        const o = m * 5,
          yaw = b[o + 3],
          dx = -Math.sin(yaw),
          dz = -Math.cos(yaw),
          l = b[o + 4],
          n = Math.ceil(l / 3.6);
        for (let q = 0; q < n; q++) {
          const c = l - (2 * q + 1) * (l / n);
          this.put(
            b[o] + dx * c,
            b[o + 1],
            b[o + 2] + dz * c,
            dx,
            dz,
            l / n,
            v.hw,
            on ? dx * V : v.vel[0],
            on ? dz * V : v.vel[2],
            i,
          );
        }
      }
      if (on) {
        this.register(v, i);
        if (
          v.rail &&
          (v.door > 0.1 || (v.halt.on && v.halt.stop >= 0 && v.halt.wait > 3)) &&
          net.kind[v.track.way[v.k]] === MIXED
        )
          open.push(v);
      }
    }
    const p = this.world.player;
    if (p.half[0] > 0) {
      this.put(
        p.pos[0],
        p.pos[1],
        p.pos[2],
        -Math.sin(p.yaw),
        -Math.cos(p.yaw),
        p.half[2],
        p.half[0],
        p.vel[0],
        p.vel[2],
        O_PLAYER,
      );
      const V = Math.hypot(p.vel[0], p.vel[2]);
      if (V > 4)
        for (let t = 0.5; t < 2.2; t += 0.5)
          this.put(
            p.pos[0] + p.vel[0] * t,
            p.pos[1],
            p.pos[2] + p.vel[2] * t,
            p.vel[0] / V,
            p.vel[2] / V,
            Math.max(p.half[2], V * 0.25),
            p.half[0] + 0.12 * t,
            p.vel[0],
            p.vel[2],
            O_PLAYER,
            t,
          );
    }
    if (this.ghost) this.register(this.ghost, -1);
    this.extra?.(this.put);
  }

  private register(v: Veh, i: number) {
    const { net, head, used } = this,
      t = v.track,
      reach = v.s + 20 + v.v * 7;
    for (let k = 0; k < t.n; k++) {
      if (t.from[k] > reach) break;
      const l = t.way[k];
      if (t.from[k] + net.len[l] < v.s - v.L) continue;
      if (this.regN >= MAX_REG) break;
      if (head[l] < 0) used[this.usedN++] = l;
      const e = this.regN++;
      this.regV[e] = i;
      this.regK[e] = k;
      this.regNext[e] = head[l];
      head[l] = e;
    }
  }

  // ---------------------------------------------------------------- thinking
  /** wanted speed of the thought in progress, and the acceleration that keeps clear of somebody who merges ahead, and
   *  who that is */
  want = 0;
  merge = 9;
  mergeId = 0;

  private think(v: Veh, i: number) {
    this.count.thoughts++;
    const { net } = this,
      t = v.track,
      V = v.v,
      look = clamp(16 + V * 3 + (V * V) / 3.4, 28, 190);
    const open = this.extend(v, v.s + look + 12);
    const pace = v.pace * this.grip;
    let want = Math.min(v.vmax, net.lim[t.way[v.k]] * (net.conn[t.way[v.k]] ? 0.95 + 0.2 * v.push : pace));
    for (let k = v.k + 1; k < t.n; k++) {
      const d = t.from[k] - v.s;
      if (d > look) break;
      const l = t.way[k],
        c = net.lim[l] * (net.conn[l] ? 0.95 + 0.2 * v.push : pace);
      if (c < want) want = Math.min(want, Math.sqrt(c * c + 1.7 * v.b * Math.max(0, d - V * 0.4)));
    }
    if (v.speedCap) want = Math.min(want, v.speedCap);
    if (this.time < v.shy) want *= 0.7;
    if (v.s < v.round.b)
      want = Math.min(
        want,
        V < 4 && Math.abs(v.offT - v.off) > 0.4 ? 2.8 : Math.abs(v.round.off) > 1.2 ? v.round.cap : 60,
      );
    v.auth = Infinity;
    v.why = FREE;
    this.merge = 9;
    this.want = want;
    if (!open) this.stopAt(v, t.end - 1, END);
    this.junctions.rules(v, i, look);
    this.halts(v, i);
    this.doors(v);
    this.beside.lateral(v, i);
    let a = Math.min(this.free(v, want), this.scan(v, i, look), this.merge);
    v.zips = this.merge < 9 ? this.mergeId : 0;
    // somebody at a junction who might come: a glance first, the full brake only if it stays that way
    if (v.auth < Infinity) {
      let b = this.brakeTo(v, v.auth - v.s, a);
      if (v.why === YIELD && b < -3.5) {
        if (++v.alarm < 5) b = -2.5;
      } else v.alarm = 0;
      a = Math.min(a, b);
    }
    v.cmd = clamp(a, -8, 3);
    this.beside.around(v, i);
    this.beside.sideways(v, i);
    v.cause = v.auth - v.s < 7 ? v.why : v.gapA < 9 && v.ahead >= 0 ? this.vs[v.ahead].cause : FREE;
  }

  free(v: Veh, want: number) {
    const r = v.v / Math.max(want, 0.1);
    return r <= 1 ? v.a * (1 - r * r * r * r) : Math.max(-3.2, (want - v.v) * 1.3);
  }

  /** Intelligent driver model: keeps a time gap to somebody `gap` metres ahead who drives at speed u and accelerates at
   *  au. The second half (constant acceleration heuristic) keeps drivers calm when somebody changes into their lane:
   *  they open the gap again slowly unless it is really getting tight. */
  follow(v: Veh, gap: number, u: number, au = 0) {
    const V = v.v,
      b = v.b * this.grip;
    if (gap <= 0.15) return V > u ? -8 : -1.5;
    const s = v.gap0 + Math.max(0, V * v.T + (V * (V - u)) / (2 * Math.sqrt(v.a * b))),
      z = s / gap,
      f = this.free(v, this.want);
    const a =
        V > this.want
          ? Math.min(f, f + v.a * (1 - z * z) * (z > 1 ? 1 : 0))
          : z >= 1
            ? v.a * (1 - z * z)
            : f * (1 - Math.pow(z, (2 * v.a) / Math.max(f, 0.05))),
      al = Math.min(au, v.a),
      w = Math.max(0, u),
      g = Math.max(0.1, gap - v.gap0 * 0.75);
    const c =
      al < -0.05 && w * (V - w) <= -2 * g * al
        ? (V * V * al) / Math.max(0.1, w * w - 2 * g * al)
        : al - (V > u ? ((V - u) * (V - u)) / (2 * g) : 0);
    return a >= c || V < 1 ? a : 0.02 * a + 0.98 * (c + b * Math.tanh((a - c) / b));
  }

  /** rolls on, then brakes evenly so that it stands after d metres */
  private brakeTo(v: Veh, d: number, a: number) {
    const V = v.v;
    if (d < 0.12) return V > 0.02 ? -Math.min(8, Math.max(2, V * 4)) : -1;
    const need = (V * V) / (2 * d),
      b = v.b * 0.82 * this.grip;
    if (need > b) return -Math.min(8, need);
    return d < 1.5 ? Math.min(a, 0.7) : need > b * 0.72 ? Math.min(a, 0) : a;
  }

  stopAt(v: Veh, s: number, why: number) {
    if (s < v.auth) {
      v.auth = s;
      v.why = why;
    }
  }

  // ---------------------------------------------------------------- which way
  /** Keeps the track longer than the view ahead. false when the road ends. */
  extend(v: Veh, upto: number): boolean {
    const t = v.track,
      { net } = this;
    for (let g = 0; g < 40 && t.end < upto; g++) {
      const nx = this.choose(v, t.way[t.n - 1]);
      if (nx < 0) return v.bike && this.beside.hop(v);
      if (!t.push(net, nx)) {
        if (!this.forget(v)) return true;
        g--;
        continue;
      }
      this.junctions.rate(v, t.n - 1);
    }
    return true;
  }

  /** drops the lanes that lie behind it, false when there are none */
  forget(v: Veh): boolean {
    const d = v.track.drop(this.net, v.s - (v.rail ? v.L + 4 : 9));
    if (!d) return false;
    v.k -= d;
    v.rank.copyWithin(0, d);
    v.since.copyWithin(0, d);
    return true;
  }

  /** Which way at the end of a lane: along the line, toward the goal, where the player signals, or by taste. */
  choose(v: Veh, lane: number): number {
    const { net } = this,
      a = net.nextAt[lane],
      b = net.nextAt[lane + 1];
    if (v.routeWay) {
      const i = v.routeWay.indexOf(lane);
      if (i >= 0 && i + 1 < v.routeWay.length)
        for (let k = a; k < b; k++) if (net.next[k] === v.routeWay[i + 1]) return net.next[k];
    }
    if (v.field) {
      let best = 1e8,
        pick = -1;
      for (let k = a; k < b; k++)
        if (v.field[net.next[k]] < best && this.fits(v, net.next[k])) {
          best = v.field[net.next[k]];
          pick = net.next[k];
        }
      if (pick >= 0) return pick;
    }
    let sum = 0;
    for (let k = a; k < b; k++) sum += this.appeal(v, net.next[k], lane);
    if (sum <= 0) {
      // King Street sends cars off at the corner; whoever got past an obstacle on the streetcar's lane and did not find
      // back drives straight on along the tracks
      for (let k = a; k < b; k++)
        if (
          this.fits(v, net.next[k]) ||
          (!v.bike && !v.rail && net.conn[net.next[k]] && net.kind[net.next[k]] === RAIL)
        )
          return net.next[k];
      return -1;
    }
    let x = this.rand() * sum;
    for (let k = a; k < b; k++) {
      x -= this.appeal(v, net.next[k], lane);
      if (x <= 0) return net.next[k];
    }
    return net.next[b - 1];
  }

  private appeal(v: Veh, l: number, from: number): number {
    const { net } = this;
    if (!this.fits(v, l)) return 0;
    const turn = net.turn[l],
      c = net.cls[l];
    let w = turn === STRAIGHT ? 1 : turn === RIGHT ? 0.3 : turn === LEFT ? 0.24 : 0.004;
    // nobody pedals across all lanes to turn left
    if (v.bike) return net.kind[l] === BIKE ? w * 12 : turn > RIGHT ? 0 : w;
    if (v.rail) return w;
    if (v.kind === 'bus' && turn !== STRAIGHT) w *= 0.12;
    if (!net.live[l]) w *= net.live[from] ? 0.0005 : 1;
    // most people stay on through streets, whoever has strayed into a back lane leaves it at the first corner, long
    // vehicles avoid tight ones
    w *= c <= 1 ? 1 : c < 4 ? 1.5 : c === 4 ? 1 : c === 5 ? 0.45 : 0.03;
    if (v.heavy && (c > 4 || (turn !== STRAIGHT && net.lim[l] < 6))) w *= 0.02;
    return w;
  }

  // ---------------------------------------------------------------- who is in the way
  /** result of onTrack() */
  qs = 0;
  qlat = 0;
  qex = 0;
  qez = 0;

  /** Where box j lies beside a track: fills qs (metre), qlat (+ = right) and the direction there, returns the squared
   *  distance of its middle. */
  onTrack(t: Track, j: number, from: number, upto: number): number {
    const { P } = t,
      x = this.bx[j],
      z = this.bz[j];
    let bd = 1e9;
    for (let q = from; q < t.np - 1; q++) {
      const o = q * 4,
        s0 = P[o + 3];
      if (s0 > upto) break;
      const ax = P[o],
        az = P[o + 2],
        ex = P[o + 4] - ax,
        ez = P[o + 6] - az,
        L2 = ex * ex + ez * ez;
      if (L2 < 1e-8) continue;
      let w = ((x - ax) * ex + (z - az) * ez) / L2;
      w = w < 0 ? 0 : w > 1 ? 1 : w;
      const qx = x - ax - ex * w,
        qz = z - az - ez * w,
        d = qx * qx + qz * qz;
      if (d < bd) {
        bd = d;
        const h = 1 / Math.sqrt(L2);
        this.qs = s0 + (P[o + 7] - s0) * w;
        this.qex = ex * h;
        this.qez = ez * h;
        this.qlat = qz * ex * h - qx * ez * h;
      }
    }
    return bd;
  }

  /** Looks along the track for anything solid in the strip the body will sweep, and returns the acceleration that keeps
   *  clear of it. */
  private scan(v: Veh, me: number, look: number): number {
    const t = v.track,
      { bx, by, bz, bdx, bdz, bl, bw, bo, bt, vs } = this,
      fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw),
      X = v.pos[0],
      Z = v.pos[2],
      half = v.L / 2,
      mid = v.s - half,
      i0 = t.seg(Math.max(mid, t.P[3]));
    let best = 9,
      gap = 1e3,
      speed = 0,
      who = -9;
    for (let j = 0; j < this.bn; j++) {
      const owner = bo[j];
      if (owner === me) continue;
      const dx = bx[j] - X,
        dz = bz[j] - Z,
        r = look + half + bl[j];
      if (dx * dx + dz * dz > r * r || dx * fx + dz * fz < -1.5 || Math.abs(by[j] - v.pos[1]) > 2.6) continue;
      if (this.onTrack(t, j, i0, v.s + look) > 64) continue;
      const { qs, qlat, qex, qez } = this;
      if (qs < mid) continue;
      const same = bdx[j] * qex + bdz[j] * qez,
        when = bt[j];
      if (when > 0 && Math.abs(same) > 0.75) continue; // the player drives along my lane: his real box is enough
      const c = Math.abs(same),
        s = Math.abs(bdx[j] * qez - bdz[j] * qex),
        along = c * bl[j] + s * bw[j],
        room = v.hw + (owner === O_PERSON ? (v.stuck > 4 ? 0.35 : 0.75) : v.s < v.round.b ? 0.38 : 0.22),
        wide = s * bl[j] + c * bw[j] + room,
        p0 = this.beside.planned(v, qs - along),
        p1 = this.beside.planned(v, qs + along),
        c0 = Math.min(p0, p1),
        c1 = Math.max(p0, p1),
        o = owner >= 0 ? vs[owner] : null;
      // somebody beside the doors is not in front: he steps aside by himself, and a crowd on a crosswalk would hold the
      // car there for ever
      if (owner === O_PERSON && qs + along < v.s - 0.15) continue;
      // pushed into each other by a crash: the younger one pulls out first
      if (o && c > 0.8 && qs < mid + 1.5 && v.id > o.id && o.mode === DRIVE && Math.abs(qlat - v.off) < 1.2) continue;
      // whoever has begun to move over counts from the first moment, but not a long one that only wants to swing out as
      // soon as it may go
      const drift =
        o && c > 0.8 && o.mode === DRIVE && (o.v > 0.3 || Math.abs(o.offT - o.off) > 1.2)
          ? (o.offT - o.off) * Math.sign(same)
          : 0;
      if (Math.max(qlat, qlat + drift) < c0 - wide || Math.min(qlat, qlat + drift) > c1 + wide) continue;
      const u = this.bvx[j] * qex + this.bvz[j] * qez;
      let g = qs - along - v.s,
        a: number;
      if (s > 0.2) {
        const hit = this.sweep(
          v,
          j,
          Math.max(v.s, qs - along - v.hw - 1),
          qs + along + 1,
          (c0 + c1) / 2,
          room + (c1 - c0) / 2,
        );
        if (hit < 0) continue;
        g = hit + v.hw * 0.6 - v.s;
      }
      if (when > 0) {
        // he is about to cross: brake, unless I am through before or he is gone when I get there
        const V = Math.max(v.v, 1);
        if ((g + 2 * along + v.L) / V < when - 0.25 || g / V > when + 0.9) continue;
        const need = (v.v * v.v) / (2 * Math.max(0.4, g - 1));
        if (need < 1.5 && g > 5) continue;
        a = -Math.min(8, Math.max(1, need));
      } else {
        // he comes toward me: where are we both when we meet? When I turn left he is long past by then
        // and he himself turns off into his own lane, or follows a bend
        if (u < -1 && g > 1) {
          const T = g / (v.v - u);
          let x = bx[j] + this.bvx[j] * T,
            z = bz[j] + this.bvz[j] * T;
          if (o && o.mode === DRIVE) {
            const q = o.track;
            q.at(o.s - o.front - Math.hypot(bx[j] - o.fx, bz[j] - o.fz) + o.v * T);
            x = q.x - q.dz * o.offT;
            z = q.z + q.dx * o.offT;
          }
          t.at(v.s + v.v * T);
          if (Math.abs((z - t.z) * t.dx - (x - t.x) * t.dz - v.off) > v.hw + bw[j] + 0.5) continue;
        }
        if (o && this.waived(v, o, me, qlat, wide)) continue;
        // beside it already, and the two ways close in only further on: fall back without a fright
        a =
          g < -0.3 && Math.abs(qlat - v.off) > wide
            ? v.v > u - 1
              ? -2.5
              : 0
            : this.follow(v, g, u, o ? o.acc * c : 0);
        // it crosses and will be gone: only slow down so far that I get there after it
        if (o && s > 0.7 && o.mode === DRIVE) {
          const q = this.bvz[j] * qex - this.bvx[j] * qez,
            T = (wide + Math.sign(q) * ((c0 + c1) / 2 - qlat)) / Math.abs(q) + 0.3;
          if (Math.abs(q) > 1.2 && o.acc > -1 && o.auth - o.s > o.v * T && v.v * T < 2 * g)
            a = Math.max(a, (2 * (g - v.v * T)) / (T * T));
        }
        // it stays there, or is about to stop: keep enough room to pull out around it, as far as that goes without a
        // jolt
        if (
          !v.rail &&
          (o
            ? !o.rail &&
              (o.mode !== DRIVE || (u < 0.3 ? o.hazard > 0 || o.halt.on : o.halt.s >= 0 && o.halt.s - o.s < 20))
            : u < 0.3 && (owner === O_THING || (owner === O_PLAYER && this.idle > 3)))
        ) {
          const rolls = o && o.halt.s >= 0 ? Math.max(0, o.halt.s - o.s) : 0;
          a = Math.min(
            a,
            this.brakeTo(
              v,
              Math.max(g + rolls - (v.bike ? 2 : v.heavy ? 7 : 6), Math.min(g - 1.5, (v.v * v.v) / 3 + 0.1)),
              a,
            ),
          );
        }
        // head on in my lane: stand before he is here
        if (u < -2 && c > 0.8) {
          const T = g / (v.v - u);
          if (T < 5) a = Math.min(a, -v.v / Math.max(0.3, 0.75 * T));
        }
      }
      if (a < best) {
        best = a;
        gap = g;
        speed = u;
        who = owner;
      }
    }
    v.gapA = gap;
    v.vA = speed;
    v.ahead = who;
    return best;
  }

  /** For boxes that stand across: rolls a disc as wide as the vehicle along the track and returns the metre where it
   *  first touches box j, -1 when it passes. */
  private sweep(v: Veh, j: number, from: number, to: number, off: number, r: number): number {
    const t = v.track,
      x = this.bx[j],
      z = this.bz[j],
      dx = this.bdx[j],
      dz = this.bdz[j],
      l = this.bl[j],
      w = this.bw[j];
    for (let s = from; s <= to; s += 0.6) {
      t.at(s);
      const px = t.x - t.dz * off - x,
        pz = t.z + t.dx * off - z,
        a = Math.abs(px * dx + pz * dz) - l,
        b = Math.abs(pz * dx - px * dz) - w,
        u = a > 0 ? a : 0,
        q = b > 0 ? b : 0;
      if (u * u + q * q < r * r) return s;
    }
    return -1;
  }

  /** Is the player's car turned toward this one? */
  faces(v: Veh): boolean {
    const p = this.world.player;
    return (
      Math.cos(p.yaw - v.yaw) < 0.3 &&
      -Math.sin(p.yaw) * (v.pos[0] - p.pos[0]) - Math.cos(p.yaw) * (v.pos[2] - p.pos[2]) > 0
    );
  }

  /** Two that block each other: the older one squeezes past if the bodies really leave room. */
  private waived(v: Veh, u: Veh, me: number, lat: number, wide: number) {
    return v.stuck > 5 && u.ahead === me && u.v < 0.3 && v.id < u.id && Math.abs(lat - v.off) > wide - 0.2;
  }

  // ---------------------------------------------------------------- stops
  /** stops on purpose: transit stops, passengers, deliveries */
  private halts(v: Veh, i: number) {
    const h = v.halt;
    if (h.s < 0) return;
    if (v.s > h.s + 3) {
      h.s = -1;
      h.on = false;
      return;
    }
    this.stopAt(v, h.s, HALT);
    // a look over the shoulder before it leaves the kerb: whoever is just passing goes first
    if (!h.on) {
      if (v.v < 0.1 && h.s - v.s < 1.2) h.on = true;
    } else if ((h.wait -= TICK) <= 0 && v.door <= 0 && (v.rail || h.wait < -8 || !this.beside.beset(v, i, -1))) {
      h.s = -1;
      h.on = false;
      h.side = 0;
      v.served = h.stop;
    }
  }

  /** The law that surprises visitors: nobody passes the open doors of a streetcar on the right. Everybody waits behind
   *  its end, or where he is, in front of the next door. */
  private doors(v: Veh) {
    const { open } = this;
    if (!open.length || v.rail) return;
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw),
      x = v.pos[0] + (fx * v.L) / 2,
      z = v.pos[2] + (fz * v.L) / 2;
    for (let q = 0; q < open.length; q++) {
      const u = open[q],
        b = u.box,
        o = (u.mods - 1) * 5,
        dx = -Math.sin(b[o + 3]),
        dz = -Math.cos(b[o + 3]);
      if (fx * dx + fz * dz < 0.85) continue;
      const X = x - b[o] + dx * b[o + 4],
        Z = z - b[o + 2] + dz * b[o + 4],
        lon = X * dx + Z * dz,
        lat = Z * dx - X * dz;
      if (lon < -70 || lat < 1 || lat > 7.5) continue;
      for (let k = 0; k < WAIT.length; k++) {
        const d = WAIT[k] - lon;
        if (d < -0.3 || (v.v * v.v) / (2 * Math.max(0.3, d)) > 5) continue;
        this.stopAt(v, v.s + d, DOORS);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- moving
  private move(v: Veh, dt: number) {
    if (v.back > 0) {
      const d = Math.min(v.back, 0.8 * dt);
      v.back = v.back - d < 1e-3 ? 0 : v.back - d;
      v.backUp(d);
      v.age += dt;
      v.braking = false;
      return v.place(dt);
    }
    const { net } = this,
      t = v.track,
      h = v.halt,
      jerk = v.cmd < -4 ? 40 : v.cmd < v.acc ? 8 : 4.5,
      d = v.cmd - v.acc,
      j = jerk * dt;
    v.acc += d > j ? j : d < -j ? -j : d;
    let V = v.v + v.acc * dt;
    if (V <= 0) {
      V = 0;
      if (v.acc < 0) v.acc = 0;
    }
    const before = v.s;
    v.s += (v.v + V) * 0.5 * dt;
    v.v = V;
    v.age += dt;
    if (V < 0.2) v.still += dt;
    else v.still = 0;
    if (V > 1.5 || calm(v.cause) || h.on) v.stuck = 0;
    else if (V < 0.3) v.stuck += dt;
    if (v.calm > 0) v.calm -= dt;
    if (v.side) v.blink -= dt;
    if (v.hazard > 0 && !h.on) v.hazard -= dt;
    if (v.nag > 0) v.nag -= dt;
    if (h.on || v.door > 0) {
      const to = h.on && h.stop >= 0 && h.wait > 2.2 && v.still > 0.7 ? 1 : 0;
      v.door = to ? Math.min(1, v.door + dt / 1.5) : Math.max(0, v.door - dt / 1.9);
    }
    v.doors = v.door > 0.15;
    // sideways like a critically damped spring, never faster than wheels that roll forward allow; out from behind
    // something along a line that does not depend on the speed
    const w = v.brisk,
      max = slide(v, V),
      A = (w > 2 ? 9 : nimble(V)) * dt;
    v.offV += clamp(
      v.s < v.round.b
        ? V * pullOut(v, V) - v.offV
        : clamp(v.offV + (w * w * (v.offT - v.off) - 2 * w * v.offV) * dt, -max, max) - v.offV,
      -A,
      A,
    );
    v.off += v.offV * dt;
    const l = t.way[v.k],
      p = t.from[v.k] + net.stop[l];
    if (net.stop[l] >= 0 && before < p && v.s >= p && net.sig[l] >= 0) this.crossed(v, l);
    while (v.k + 1 < t.n && t.from[v.k + 1] <= v.s) v.k++;
    v.spin += (V * dt) / v.spec.wheelRadius;
    v.braking = v.acc < -0.55 || V < 0.15;
    v.place(dt);
  }

  private crossed(v: Veh, l: number) {
    const { net } = this,
      n = v.track.way[v.k + 1];
    if (this.world.light(net.sig[l], net.grp[l]) !== 0) return;
    if (n !== undefined && net.arrow[n] >= 0 && this.world.light(net.arrowSig[n], net.arrow[n]) > 0) return;
    if (n !== undefined && net.turn[n] === RIGHT && v.halted === l) return;
    this.count.red++;
    this.onRed?.(v);
  }
}
