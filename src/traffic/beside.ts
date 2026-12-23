/** Everything sideways: the place in the lane, lane changes, driving around what stands there, and the indicators that
 *  announce it. */
import { BIKE, MIXED, RIGHT, STRAIGHT } from './net';
import { apart } from './react';
import { O_PLAYER, O_THING, type Sim } from './sim';
import { calm, DRIVE, Track, type Veh } from './veh';

const CHAIN = 12;
/** how briskly a car moves over at speed V, rad/s: in slow traffic it only noses into the other lane */
const ease = (V: number) => Math.min(1.2, 0.5 + 0.09 * V);
/** sideways acceleration: at a crawl the front wheels go where they point, at speed everybody stays gentle */
export const nimble = (V: number) => Math.min(9, Math.max(3, 15 - 2 * V));
/** sideways speed: never more than wheels that roll forward allow */
export const slide = (v: Veh, V: number) => Math.min(1.7, (v.heavy ? 0.3 : 0.48) * V);

/** Pulling out from behind something: metres sideways per metre forward, with the wheels turned as far as they go,
 *  until the last bit melts away over `melt` metres. */
const melt = (V: number) => Math.max(0.7, (1.7 * V) / nimble(V)),
  lock = (v: Veh, V: number) => Math.min(v.bike ? 1.2 : v.heavy ? 0.45 : 0.6, 1.7 / Math.max(V, 1));

export const pullOut = (v: Veh, V: number) => {
  const k = lock(v, V);
  return Math.max(-k, Math.min(k, (v.offT - v.off) / melt(V)));
};

/** metres it needs in front of an obstacle to get out by w metres; without a number: from behind another car */
const berth = (v: Veh, w = v.hw + 1.6) => 0.65 + Math.max(0, w - 0.17) / lock(v, 0);

export class Beside {
  private track = new Track();
  private chain = new Int32Array(CHAIN);
  /** neighbours on a lane beside: gap and speed ahead, gap and speed behind, who that is behind */
  ga = 0;
  ua = 0;
  gb = 0;
  ub = 0;
  ob = O_THING;
  constructor(private sim: Sim) {}

  /** Where in its lane it wants to be: in the middle, bikes at the edge, at the kerb for a stop, out of the player's
   *  way, around an obstacle. */
  lateral(v: Veh, i: number) {
    const { net, time } = this.sim,
      t = v.track,
      h = v.halt,
      l = t.way[v.k];
    let o = v.lane,
      w = ease(v.v);
    if (v.bike) {
      const q = net.conn[l] && v.k + 1 < t.n ? t.way[v.k + 1] : l;
      if (net.kind[q] !== BIKE) o += net.width[q] / 2 - (net.parked[q] ? 1.05 : 0.7);
    } else if (v.heavy && !v.rail && net.conn[l]) o += this.sim.junctions.swing(v);
    if (h.s >= 0 && h.s - v.s < 22) o += h.side;
    if (v.s < v.round.b) o = v.round.off;
    if (time < v.squeezeT) {
      o += v.squeeze;
      w = 4;
    }
    v.brisk = v.brisk > w ? Math.max(w, v.brisk - 0.12) : w;
    // somebody is beside it: it keeps its line and lets him go first, unless it is about to be past him
    if (!v.rail && Math.abs(o - v.off) > 0.25 && this.beset(v, i, o - v.off)) {
      o = v.off;
      if (this.by > -1) v.shy = Math.max(v.shy, time + 0.3);
    }
    v.offT = o;
  }

  /** how much faster the one is who stands in the way of a move, from beset() */
  private by = 0;

  /** Is somebody in the way of a move by m metres to the side, or about to shoot past there? The road is taken as
   *  straight, it is only about the next metres. */
  beset(v: Veh, i: number, m: number): boolean {
    const { sim } = this,
      { bx, by, bz, bdx, bdz, bl, bw, bo, bt } = sim,
      t = v.track,
      w = Math.abs(m),
      side = Math.sign(m),
      rear = v.front - v.L;
    t.at(v.s - v.front);
    const { dx, dz } = t;
    for (let j = 0; j < sim.bn; j++) {
      const X = bx[j] - v.fx,
        Z = bz[j] - v.fz;
      if (bo[j] === i || bt[j] > 0 || X * X + Z * Z > 1600 || Math.abs(by[j] - v.pos[1]) > 2.6) continue;
      const lon = X * dx + Z * dz,
        lat = (Z * dx - X * dz) * side;
      if (lat < 0) continue;
      const c = Math.abs(bdx[j] * dx + bdz[j] * dz),
        s = Math.abs(bdx[j] * dz - bdz[j] * dx),
        gap = lat - s * bl[j] - c * bw[j] - v.hw;
      if (gap > w + 0.25 || gap < -0.3) continue;
      const along = c * bl[j] + s * bw[j],
        d = rear - lon - along;
      // just ahead of it, or beside it (whoever stands with his nose at the rear bumper is no danger: the rear follows
      // the front)
      const U = sim.bvx[j] * dx + sim.bvz[j] * dz,
        u = U - v.v;
      if (s > 0.7 && Math.abs(U) < 0.5 && lon + along < 0) continue;
      this.by = u;
      if (d < (Math.abs(U) < 0.5 ? -1 : 0.4)) {
        if (lon - along - v.front < 0.2 + 1.5 * Math.max(0, -u)) return true;
        continue;
      }
      if (gap > 0.1 && u > 0.5 && d < (u * u) / 5.2 + u * (bo[j] === O_PLAYER ? 1.3 : 0.8) + 1) return true;
    }
    return false;
  }

  /** Lateral place it will have when its front is at metre s, by the laws of Sim.move(): pulls out steeply from behind
   *  an obstacle, returns behind it, and swings over like a damped spring otherwise. */
  planned(v: Veh, s: number): number {
    const d = s - v.s;
    if (d <= 0) return v.off;
    const out = v.round.b > v.s,
      back = out && s > v.round.b,
      goal = back ? v.lane : v.offT,
      a = (back ? v.offT : v.off) - goal,
      w = Math.abs(a);
    if (w < 0.03) return goal;
    if (out && !back) {
      const V = v.v,
        k = lock(v, V),
        m = melt(V),
        e = Math.min(w, m * k),
        x = (w - e) / k,
        q = Math.max(0, d - 0.15 * V),
        rest = q < x ? w - k * q : e * Math.exp((x - q) / m);
      return goal + (a > 0 ? rest : -rest);
    }
    const V = Math.max(v.v, 1),
      f = Math.min(back ? ease(V) : v.brisk, (2.7 * slide(v, V)) / w),
      x = (f * (back ? s - v.round.b : d)) / V;
    return goal + (a + (a + (back ? 0 : v.offV / f)) * x) * Math.exp(-x);
  }

  // ---------------------------------------------------------------- the lane beside
  probe(v: Veh, me: number, lane: number) {
    const { sim, track: t, chain } = this,
      { net, bx, bz, by, bdx, bdz, bl, bw, bo, bt } = sim;
    net.project(lane, v.fx, v.fz);
    // it may still be on its way to where that lane begins, so count beyond its ends
    let c = 0,
      back = net.s + (v.fx - net.x) * net.dx + (v.fz - net.z) * net.dz + v.front;
    chain[c++] = lane;
    while (back < 45 && c < 7) {
      const p = sim.before(v, chain[c - 1]);
      if (p < 0) break;
      chain[c++] = p;
      back += net.len[p];
    }
    t.begin(net, chain[--c]);
    while (c > 0) t.push(net, chain[--c]);
    for (let l = lane, g = 0; t.end < back + 70 && g < 6; g++) {
      let nx = -1;
      for (let k = net.nextAt[l]; k < net.nextAt[l + 1]; k++)
        if (net.turn[net.next[k]] === STRAIGHT && net.kind[net.next[k]] <= MIXED) {
          nx = net.next[k];
          break;
        }
      if (nx < 0 || !t.push(net, nx)) break;
      l = nx;
    }
    this.ga = this.gb = 1e3;
    this.ua = this.ub = 0;
    this.ob = O_THING;
    for (let j = 0; j < sim.bn; j++) {
      if (bo[j] === me || bt[j] > 0 || Math.abs(by[j] - v.pos[1]) > 2.6) continue;
      const dx = bx[j] - v.pos[0],
        dz = bz[j] - v.pos[2];
      if (dx * dx + dz * dz > 5600) continue;
      const d = sim.onTrack(t, j, 0, 1e9),
        c = Math.abs(bdx[j] * sim.qex + bdz[j] * sim.qez),
        sn = Math.abs(bdx[j] * sim.qez - bdz[j] * sim.qex),
        o = bo[j] >= 0 ? sim.vs[bo[j]] : null;
      // whoever has just decided to come over from the other side counts as well
      if (Math.sqrt(d) > v.hw + 0.25 + c * bw[j] + sn * bl[j] && !(o && o.track.way[o.k] === lane)) continue;
      const along = c * bl[j] + sn * bw[j],
        u = sim.bvx[j] * sim.qex + sim.bvz[j] * sim.qez;
      // cross traffic that waits behind its middle does not come along that lane
      if (sn > 0.7 && Math.abs(u) < 0.5 && sim.qs + along < back - v.L / 2) continue;
      if (sim.qs > back - v.L / 2) {
        const g = sim.qs - along - back;
        if (g < this.ga) {
          this.ga = g;
          this.ua = u;
        }
      } else {
        const g = back - v.L - sim.qs - along;
        if (g < this.gb) {
          this.gb = g;
          this.ub = u;
          this.ob = bo[j];
        }
      }
    }
  }

  /** Just added to the street: does it leave everybody enough room, also those who cross there, and drive about as fast
   *  as whoever is ahead? */
  fair(v: Veh): boolean {
    const { bn, bx, by, bz, bdx, bdz, bl, bw, bvx, bvz, bt } = this.sim,
      b = v.box,
      r = v.L / 2 + 16;
    for (let j = 0; j < bn; j++) {
      if (
        bt[j] > 0 ||
        Math.abs(bx[j] - v.pos[0]) > r ||
        Math.abs(bz[j] - v.pos[2]) > r ||
        Math.abs(by[j] - v.pos[1]) > 2.6
      )
        continue;
      for (let o = 0; o < v.mods * 5; o += 5) {
        const cross = Math.abs(bdx[j] * Math.cos(b[o + 3]) - bdz[j] * Math.sin(b[o + 3])) > 0.3;
        if (
          apart(b[o], b[o + 2], b[o + 3], b[o + 4], v.hw, bx[j], bz[j], Math.atan2(-bdx[j], -bdz[j]), bl[j], bw[j]) <
          (cross ? 3 + 2 * Math.hypot(bvx[j], bvz[j]) : 0.3)
        )
          return false;
      }
    }
    this.probe(v, -9, v.track.way[v.k]);
    if (this.ga < 45) v.v = Math.min(v.v, this.ua + 1.5);
    return (
      this.ga > 5 + v.v * 0.8 + Math.max(0, v.v - this.ua) * 2 &&
      this.gb > 5 + this.ub * 0.9 + Math.max(0, this.ub - v.v) * 3
    );
  }

  /** Is the gap beside safe for me and for the one behind it? The player gets more: never cut in when he is less than
   *  1.2 s away. */
  private clear(v: Veh) {
    const { ga, ua, gb, ub } = this,
      V = v.v,
      b = 2.6;
    if (ga < 1.5 + V * 0.5 + (V > ua ? ((V - ua) * (V - ua)) / (2 * b) + (V - ua) * 0.5 : 0)) return false;
    if (this.ob === O_PLAYER) return gb > 6 + ub * 1.2 + Math.max(0, ub - V) * 2;
    return gb > 2.2 + ub * 0.7 + (ub > V ? ((ub - V) * (ub - V)) / (2 * b) + (ub - V) * 0.6 : 0);
  }

  // ---------------------------------------------------------------- lane changes
  /** Weighs the lanes beside (MOBIL): change when that saves enough and costs the one behind little. Announced for 1.5
   *  s before anything moves. */
  sideways(v: Veh, i: number) {
    const { sim } = this,
      { net } = sim,
      t = v.track,
      lane = t.way[v.k],
      h = v.halt;
    if (net.conn[lane] || v.rail || v.bike || v.mods > 1) {
      v.side = 0;
      this.indicate(v);
      return;
    }
    const toEnd = t.from[v.k] + net.len[lane] - v.s;
    const stuck = v.gapA < 25 && v.vA < 0.5 && v.stuck > 2.5 && !calm(v.why),
      gap = v.gapA;
    // keeps the room it needs to pull out
    if (stuck && gap > berth(v) - 0.1 && gap < berth(v) + 2) v.cmd = Math.min(v.cmd, v.v > 0.05 ? -1 : 0);
    if (v.side) {
      // announced: go as soon as the gap is there, give up after a while
      const to = v.side < 0 ? net.left[lane] : net.right[lane];
      if (to < 0 || net.kind[to] > MIXED || toEnd < 6 + v.v * 2 || v.blink < -4) {
        v.side = 0;
        v.calm = 3;
      } else if (v.blink <= 0 && gap + 3 * Math.max(0, v.vA) > berth(v) - 0.2) {
        this.probe(v, i, to);
        if (this.clear(v)) this.shift(v, to);
      }
      return this.indicate(v);
    }
    this.indicate(v);
    if (v.calm > 0 || h.on || v.s < v.round.b || toEnd < (stuck ? 9 : 22 + v.v * 2.5) || v.v < 1.5 !== stuck) return;
    v.calm = 0.8 + sim.rand() * 0.8;
    const now = Math.min(sim.free(v, sim.want), v.gapA < 900 ? sim.follow(v, v.gapA, v.vA) : 9);
    let gain = stuck ? -2 : 0.35 + 0.35 * (1 - v.push),
      pick = 0;
    for (let d = -1; d <= 1; d += 2) {
      const to = d < 0 ? net.left[lane] : net.right[lane];
      const dead = to < 0 ? 0 : net.live[to] - net.live[lane];
      if (
        to < 0 ||
        net.kind[to] > MIXED ||
        (dead < 0 && !stuck) ||
        (h.s >= 0 && d < 0) ||
        (v.field && v.field[to] > 1e8 && v.field[lane] < 1e8)
      )
        continue;
      // someone who honks from behind wants the lane; a destination or a stop at the kerb pulls harder than a quicker
      // lane; nobody stays where the road ends
      const pull =
        (d > 0 ? 0.12 + (v.nag > 0 ? 1.5 : 0) + (v.line >= 0 ? 0.6 : 0) : 0) +
        dead * 1.2 +
        (v.field ? Math.min(3, Math.max(-3, (v.field[lane] - v.field[to] - 15) / 20)) : 0);
      this.probe(v, i, to);
      if (!this.clear(v)) continue;
      const then = Math.min(
          sim.free(v, Math.min(v.vmax, net.lim[to] * v.pace * sim.grip)),
          this.ga < 900 ? sim.follow(v, this.ga, this.ua) : 9,
        ),
        g = then - now + pull - (this.gb < 30 ? 0.25 * Math.max(0, this.ub - v.v) : 0);
      if (g > gain) {
        gain = g;
        pick = d;
      }
    }
    if (pick && (!stuck || this.roomy(v, i, v.stuck > 20))) {
      v.side = pick;
      v.blink = 1.5;
      v.indicator = pick as -1 | 1;
    }
  }

  /** Changes to the lane beside: the same place on the new line, and the distance to its middle melts away. Whoever
   *  would reach a slower one ahead before he is out of its way pulls out as if from behind an obstacle. */
  private shift(v: Veh, to: number) {
    const { sim } = this,
      { net } = sim,
      r = v.round;
    net.project(to, v.fx, v.fz);
    const s = net.s + v.front,
      off = net.off,
      w = Math.abs(off),
      t = v.track;
    if (w > 6) {
      v.side = 0;
      return;
    }
    const T = v.gapA / Math.max(0.7, v.v - v.vA),
      e = ease(v.v) * T,
      tight =
        v.v < 1.5
          ? v.vA < 1.5 && v.gapA < 25
          : v.v < 12 && v.v > v.vA + 0.5 && v.gapA < 40 && w * (1 + e) * Math.exp(-e) > w - v.hw - 1.4;
    t.begin(net, to);
    v.rank[0] = 5;
    v.since[0] = 0;
    v.k = 0;
    v.s = s;
    v.off = off;
    r.a = s;
    r.b = tight ? s + v.gapA + Math.max(0, v.vA) * Math.min(T, 3) + 1 : -1;
    r.off = 0;
    v.side = 0;
    v.calm = net.live[to] ? 5 + sim.rand() * 9 : 1;
    v.halted = v.run = -1;
    v.auth = Infinity;
    sim.extend(v, s + 60);
    sim.count.shifts++;
  }

  /** The bike lane ends: into the car lane at the kerb. */
  hop(v: Veh): boolean {
    const { net } = this.sim,
      last = v.track.way[v.track.n - 1],
      to = net.kind[last] === BIKE ? net.carLane(last) : -1;
    if (to < 0) return false;
    if (v.track.end - v.s < 14) this.shift(v, to);
    return true;
  }

  // ---------------------------------------------------------------- around an obstacle
  /** Far enough behind what stands ahead to pull out? Whoever came too close backs up first. */
  private roomy(v: Veh, i: number, may: boolean, w?: number): boolean {
    const short = berth(v, w) - v.gapA;
    if (short <= 0.1) return true;
    if (may) this.reverse(v, i, Math.max(0.6, short), 4);
    return false;
  }

  /** Backs up by d metres, or as far as the next one behind allows, who is asked to do the same. */
  private reverse(v: Veh, i: number, d: number, depth: number) {
    if (v.mode !== DRIVE || v.rail || v.bike || v.mods > 1 || v.v > 0.05 || v.back > 0 || v.still < 1.5) return;
    const room = this.behind(v, i) - 1,
      free = room > 0.2 ? room : 0,
      who = this.ob;
    if (free) v.back = Math.max(0, Math.min(d, free, v.s - v.track.from[0] - 1));
    if (free < d && who >= 0 && depth > 0) this.reverse(this.sim.vs[who], who, d - free, depth - 1);
  }

  /** Metres of free road straight back from its rear bumper, less what whoever comes up there needs. */
  private behind(v: Veh, i: number): number {
    const { sim } = this,
      { bx, by, bz, bdx, bdz, bl, bw, bo, bt } = sim,
      dx = -Math.sin(v.yaw),
      dz = -Math.cos(v.yaw);
    let free = 30;
    this.ob = O_THING;
    for (let j = 0; j < sim.bn; j++) {
      if (bo[j] === i || bt[j] > 0 || Math.abs(by[j] - v.pos[1]) > 2.6) continue;
      const X = bx[j] - v.pos[0],
        Z = bz[j] - v.pos[2],
        lon = -X * dx - Z * dz;
      if (lon < 0 || lon > 40) continue;
      const c = Math.abs(bdx[j] * dx + bdz[j] * dz),
        s = Math.abs(bdx[j] * dz - bdz[j] * dx);
      if (Math.abs(Z * dx - X * dz) > v.hw + 0.3 + c * bw[j] + s * bl[j]) continue;
      const g = lon - v.L / 2 - c * bl[j] - s * bw[j] - 2 * Math.max(0, sim.bvx[j] * dx + sim.bvz[j] * dz);
      if (g < free) {
        free = g;
        this.ob = bo[j];
      }
    }
    return free;
  }

  /** Something stands in the lane and means to stay (hazards on, a wreck, a bus at its stop) or pedals along it: is
   *  there room to drive around it? */
  around(v: Veh, i: number) {
    const { sim } = this,
      { net, vs, bo } = sim,
      t = v.track,
      r = v.round,
      who = v.ahead,
      o = who >= 0 ? vs[who] : null;
    if (v.back > 0) {
      v.back = Math.min(v.back, Math.max(0, this.behind(v, i) - 0.7));
      return;
    }
    // nose to nose, each waits for the other: the one who came later backs up, and if he cannot, the other one
    if (o && o.ahead === i && v.stuck > (o.rail || v.id > o.id ? 15 : 30) && o.v < 0.1 && v.gapA < 4)
      this.reverse(v, i, 3, 2);
    // the player's bonnet in front of mine: he gets room to turn after a moment
    if (who === O_PLAYER && v.stuck > 8 && v.gapA < 2.5 && sim.faces(v)) this.reverse(v, i, 4, 3);
    if ((v.s < r.b && v.still < 5) || v.gapA > 26 || v.rail || v.mods > 1 || v.halt.s >= 0 || v.side) return;
    const slow = o !== null && o.bike && !v.bike && o.v < sim.want - 1.5,
      rest =
        v.vA < 0.3 &&
        v.v < 7 &&
        (o
          ? o.hazard > 0 || o.mode !== DRIVE || (o.halt.on && o.halt.wait > 4 && !o.rail)
          : who === O_THING || (who === O_PLAYER && sim.idle > 5 && v.still > 2));
    if (!slow && !rest) return;
    // the road it stands on, and how far one may stay out there
    let end = v.s + v.gapA,
      left = 1e9,
      right = -1e9,
      q = v.k;
    while (q + 1 < t.n && (t.from[q + 1] <= end || net.conn[t.way[q]])) q++;
    const lane = t.way[q],
      far = this.straight(v, rest && v.stuck > 9);
    if (net.conn[lane] || far < end) return;
    // the whole obstacle: everything that stands there without a gap to stop in
    const i0 = t.seg(Math.max(v.s - v.L, t.P[3]));
    for (let pass = 0; pass < 2; pass++)
      for (let j = 0; j < sim.bn; j++) {
        if (
          bo[j] === i ||
          sim.bt[j] > 0 ||
          Math.abs(sim.by[j] - v.pos[1]) > 2.6 ||
          Math.abs(sim.bx[j] - v.pos[0]) + Math.abs(sim.bz[j] - v.pos[2]) > 90 ||
          sim.bvx[j] * sim.bvx[j] + sim.bvz[j] * sim.bvz[j] > (slow ? 81 : 0.3)
        )
          continue;
        if (sim.onTrack(t, j, i0, v.s + 75) > 20) continue;
        const c = Math.abs(sim.bdx[j] * sim.qex + sim.bdz[j] * sim.qez),
          s = Math.abs(sim.bdx[j] * sim.qez - sim.bdz[j] * sim.qex),
          along = c * sim.bl[j] + s * sim.bw[j],
          across = s * sim.bl[j] + c * sim.bw[j];
        if (sim.qs + along < v.s || sim.qs - along > end + 7 || Math.abs(sim.qlat - v.lane) > across + v.hw + 0.3)
          continue;
        end = Math.max(end, sim.qs + along);
        left = Math.min(left, sim.qlat - across);
        right = Math.max(right, sim.qlat + across);
      }
    const room = v.hw + (slow ? 0.95 : 0.55),
      u = slow ? o!.v : 0,
      cap = slow ? u + 6.5 : 8.5,
      D = end - v.s + v.L * 0.45 + 1,
      T = D / Math.max(1.6, Math.min(cap, sim.want) - u) + (v.v < 1 ? 1.6 : 0),
      to = v.s + D + u * T;
    if (to > far || (slow && T > 9)) return;
    // where others drive the same way if there is such a lane, else over the middle of the road; whoever has waited
    // long enough takes what there is
    const first = rest && net.left[lane] < 0 && net.right[lane] >= 0 && net.kind[net.right[lane]] <= MIXED ? 1 : -1;
    for (let d = first, n = 0; n < (rest ? 2 : 1) && (!n || first < 0 || v.still > 15); d = -d, n++) {
      const off = d < 0 ? left - room : right + room,
        nb = d < 0 ? net.left[lane] : net.right[lane],
        own = Math.abs(off) <= net.width[lane] / 2 - v.hw + 0.25;
      if (off * d < 0.1 || !(own || this.wide(v, lane, nb, off, to))) continue;
      const lane2 = !own && nb >= 0 && net.kind[nb] <= MIXED;
      if (lane2 && slow) return; // a lane change will do
      if (rest && v.v < 0.5 && !this.roomy(v, i, true, Math.abs(off - v.off))) {
        if (v.back > 0) return;
        continue;
      }
      if (lane2) {
        this.probe(v, i, nb);
        if (!this.clear(v)) continue;
        if (q === v.k) {
          v.indicator = d as -1 | 1;
          return this.shift(v, nb);
        }
      } else if (!own && !this.oncoming(v, i, off, to, T)) continue;
      r.a = v.s;
      r.b = to;
      r.off = off;
      r.cap = cap;
      v.indicator = d as -1 | 1;
      return;
    }
  }

  /** Is there any road that far beside its lane? In the middle of a junction, where lanes have no neighbours, whatever
   *  leads across will do. */
  private wide(v: Veh, lane: number, nb: number, off: number, to: number): boolean {
    const { net } = this.sim,
      t = v.track;
    if (
      off < 0
        ? -off <= net.roomLeft(lane) - v.hw - 0.3
        : nb >= 0 && net.kind[nb] <= MIXED && off <= net.width[lane] / 2 + net.width[nb] - v.hw - 0.2
    )
      return true;
    if (net.len[lane] > 25 || Math.abs(off) > 3.2) return false;
    for (let s = v.s + v.gapA; s < to; s += 2.5) {
      t.at(s);
      if (!net.paved(t.x - t.dz * off, v.pos[1], t.z + t.dx * off)) return false;
    }
    return true;
  }

  /** Metre up to which its way runs without a bend. Whoever has waited long enough also starts right before a junction,
   *  and drives on across it if he may. */
  private straight(v: Veh, bold: boolean): number {
    const { net } = this.sim,
      t = v.track;
    let k = v.k,
      l = t.way[k],
      e = t.from[k] + net.len[l];
    if (net.conn[l] && net.turn[l] !== STRAIGHT && e - v.s > 7) return -1;
    for (; k + 1 < t.n && e < v.s + 90; k++) {
      const n = t.way[k + 1];
      if (net.conn[n] && (net.turn[n] !== STRAIGHT || (net.stop[l] >= 0 && !(bold && v.auth > e + 2))))
        return bold ? e + 6 : e - 10;
      l = n;
      e += net.len[n];
    }
    return e;
  }

  /** Nobody in the strip beside the obstacle, and nobody who would get there before it is through. */
  private oncoming(v: Veh, i: number, off: number, to: number, T: number): boolean {
    const { sim } = this,
      { bx, bz, by, bdx, bdz, bl, bw, bo } = sim,
      t = v.track;
    t.at(v.s);
    const { x, z, dx, dz } = t,
      D = to - v.s;
    for (let j = 0; j < sim.bn; j++) {
      if (bo[j] === i || Math.abs(by[j] - v.pos[1]) > 2.6) continue;
      const X = bx[j] - x,
        Z = bz[j] - z,
        s = X * dx + Z * dz,
        lat = Z * dx - X * dz,
        c = Math.abs(bdx[j] * dx + bdz[j] * dz),
        n = Math.abs(bdx[j] * dz - bdz[j] * dx),
        along = c * bl[j] + n * bw[j],
        u = sim.bvx[j] * dx + sim.bvz[j] * dz;
      if (s < -60 || s > D + 25 * T || Math.abs(lat - off) > v.hw + n * bl[j] + c * bw[j] + 0.35 + Math.abs(s) * 0.012)
        continue;
      if (s < 0) {
        if (u > v.v + 1 && -s < (u - v.v) * T + 8) return false;
      } else if (u < -0.4) {
        if (s - along + u * (T + 1) < D + 4) return false;
      } else if (s - along < D) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- indicators
  /** They tell the truth: lane changes, obstacles and turns, early enough to be of use. */
  private indicate(v: Veh) {
    if (v.side) {
      v.indicator = v.side as -1 | 1;
      return;
    }
    const { net } = this.sim,
      t = v.track,
      d = v.offT - v.off;
    if (!net.conn[t.way[v.k]] && Math.abs(d) > 0.8) {
      v.indicator = d > 0 ? 1 : -1;
      return;
    }
    let ind: -1 | 0 | 1 = 0;
    for (let k = v.k; k < t.n && t.from[k] - v.s < 18 + v.v * 2.6; k++)
      if (net.conn[t.way[k]]) {
        const q = net.turn[t.way[k]];
        if (q === STRAIGHT) {
          if (k > v.k) break;
          continue;
        }
        ind = q === RIGHT ? 1 : -1;
        break;
      }
    v.indicator = ind;
  }
}
