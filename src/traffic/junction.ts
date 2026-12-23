/** Lights, signs and junctions. A driver never asks "is somebody there?" but "may I roll up to there?": every rule here
 *  ends in `sim.stopAt(v, metre, reason)`. A vehicle whose permission ends before a contested stretch promises not to
 *  enter it, and everybody else reads that promise from `auth`. */
import { clamp } from '../core/math';
import { type Clash, LEFT, RIGHT, STRAIGHT, UTURN } from './net';
import { eta, O_PLAYER, type Sim } from './sim';
import { DRIVE, RED, ROOM, SIGN, type Veh, YIELD } from './veh';

/** priority by direction where the light is green or no rule says otherwise: straight, right, left, U */
const RANK = [5, 4.2, 3.2, 2.4],
  ARROW = 5.5,
  ON_SIGN = 2,
  ON_RED = 1;

/** both are under way: is u at the place they share before v? Both drivers come to the same answer. */
const sooner = (u: Veh, du: number, lu: number, v: Veh, dv: number, lv: number, older: boolean) => {
  const d = eta(du, u.v, Math.max(lu, u.v), u.a) - eta(dv, v.v, Math.max(lv, v.v), v.a);
  return Math.abs(d) < 0.05 ? older : d < 0;
};

/** m/s2 it takes to stand at metre `to` of its track */
const need = (v: Veh, to: number) => (v.v * v.v) / (2 * Math.max(0.1, to - v.s));

export class Junctions {
  constructor(private sim: Sim) {}

  /** Priority where no light or sign decides: by direction, and the smaller street gives way. */
  rate(v: Veh, k: number) {
    v.rank[k] = this.base(v, k);
    v.since[k] = 0;
  }

  private base(v: Veh, k: number) {
    const { net } = this.sim,
      l = v.track.way[k],
      from = k ? v.track.way[k - 1] : l;
    return net.conn[l] ? RANK[net.turn[l]] - 0.3 * Math.max(0, net.cls[from] - 3) : 5;
  }

  /** Everything between here and `look` metres ahead that may stop it. */
  rules(v: Veh, i: number, look: number) {
    const { sim } = this,
      { net, world } = sim,
      t = v.track;
    if (net.meet[t.way[v.k]] && !this.pass(v, i, v.k, t.from[v.k] - 0.4)) return;
    for (let k = v.k; k < t.n; k++) {
      const x0 = t.from[k],
        lane = t.way[k];
      if (x0 - v.s > look) return;
      const next = k + 1 < t.n ? t.way[k + 1] : -1,
        st = net.stop[lane],
        p = x0 + st,
        d = p - v.s;
      let line = x0 + net.len[lane] - 0.4;
      if (st >= 0 && d > -0.35) {
        const sig = net.sig[lane],
          turn = next >= 0 ? net.turn[next] : STRAIGHT;
        line = p - 0.35 - 0.7 * (1 - v.push);
        let rank = 0,
          why = RED;
        if (d < 4 && v.still > (sig >= 0 ? 1.1 : 0.5) - 0.3 * v.push) v.halted = lane;
        if (v.bike && d < 6 && v.v < 3.2 && sig < 0) v.halted = lane;
        if (sig >= 0) {
          const g = world.light(sig, net.grp[lane]),
            arrow = next >= 0 && net.arrow[next] >= 0 ? world.light(net.arrowSig[next], net.arrow[next]) : 0,
            own = net.city.signals[sig].groups[net.grp[lane]]?.kind === 'left',
            s = arrow === 2 || (arrow === 1 && g === 0) ? arrow : g;
          if (s === 2) rank = arrow === 2 || own ? ARROW : RANK[turn];
          else {
            // yellow: whoever would have to brake harder than 3.1 m/s2 goes; right turns on red after a full stop
            const need = (v.v * v.v) / (2 * Math.max(0.1, d - 0.2));
            if (s === 1 && need > (v.run === lane ? 2.2 : 3.1) * sim.grip) {
              v.run = lane;
              rank = arrow || own ? ARROW : RANK[turn];
            } else if (v.run === lane && need > 5) rank = RANK[turn];
            else if (turn === RIGHT && g === 0 && next >= 0 && !v.rail && !v.heavy) {
              if (v.halted === lane) rank = ON_RED;
              else why = SIGN;
            }
          }
        } else {
          why = SIGN;
          if (v.halted === lane) rank = turn === LEFT ? ON_SIGN - 0.3 : ON_SIGN;
        }
        if (!rank) return sim.stopAt(v, line, why);
        if (next >= 0) v.rank[k + 1] = rank;
      } else if (next >= 0 && Math.max(net.inner[lane], net.inner[next]) > 1)
        v.rank[k + 1] = Math.min(this.base(v, k + 1), v.rank[k]); // still the same junction: a left turn stays one
      if (next >= 0 && net.meet[next] && !this.pass(v, i, k + 1, line)) return;
    }
  }

  /** May it take the way through the junction at place k of its track? If not, its permission ends at the line or in
   *  the middle of the junction. */
  private pass(v: Veh, i: number, k: number, line: number): boolean {
    const { sim } = this,
      { net } = sim,
      t = v.track,
      way = t.way[k],
      x0 = t.from[k],
      end = x0 + net.len[way];
    if (v.s - v.L > end) return true;
    // whoever has got going at the line (since < 0) does not stamp on the brake there again: it decides anew in front
    // of the first stretch it shares
    const d = line - v.s;
    if (d < 0.6 && v.v > 0.8 && v.acc > 0.3) v.since[k] = -1;
    const inside = d < -0.5 || v.since[k] < 0;
    if (d > 12 + v.v * 3.6) return true;
    const q = net.clashes(way);
    if (!q.length) return true;
    if (!v.since[k] && (d < 3 || v.v < 1 || d < v.v * 2)) v.since[k] = sim.time;
    // whoever learns too late that he should have waited drives on: standing in the middle would be worse
    if (!inside && net.conn[way] && need(v, line) < 3.2 && !this.room(v, i, k)) {
      sim.stopAt(v, line, ROOM);
      return false;
    }
    const turn = net.turn[way],
      waits = v.rank[k] >= 2.4 && (turn === LEFT || turn === UTURN);
    let bad = Infinity;
    // tracks may have their light further on
    const own = net.stop[way] >= 0 && v.s < x0 + net.stop[way] ? net.stop[way] : Infinity;
    for (let j = 0; j < q.length; j++) {
      const z = q[j];
      if (v.s - v.L > x0 + z.a1 || x0 + z.a0 >= bad || z.a0 > own) continue;
      if (this.contested(v, i, k, z, inside)) bad = x0 + z.a0;
    }
    if (bad === Infinity) return true;
    if (!inside && !waits && need(v, line) < 5) {
      sim.stopAt(v, line, YIELD);
      return false;
    }
    // left turns wait in the middle, in front of the first stretch that others with priority may use right now, not
    // between two of them
    for (let j = 0; j < q.length; j++) {
      const z = q[j],
        a = x0 + z.a0;
      if (a < bad && a > v.s && z.a0 > 1 && this.open(z.lane) >= v.rank[k]) bad = a;
    }
    const hold = bad - 1.1;
    if (hold < v.s - 1.2 || need(v, hold) > 7) return true; // already in it: get out of the way
    sim.stopAt(v, inside ? hold : Math.max(line, hold), YIELD);
    return false;
  }

  /** priority that somebody on way l would have at this moment, 0 = nobody may come */
  private open(l: number, depth = 0): number {
    const { net, world } = this.sim,
      p = net.prevAt[l] < net.prevAt[l + 1] ? net.prev[net.prevAt[l]] : -1;
    if (p < 0) return 0;
    if (depth < 4 && net.stop[p] < 0 && net.within(p)) return this.open(p, depth + 1);
    if (net.sig[p] >= 0) {
      if (net.arrow[l] >= 0 && world.light(net.arrowSig[l], net.arrow[l]) === 2) return ARROW;
      return world.light(net.sig[p], net.grp[p]) > 0 ? RANK[net.turn[l]] : 0;
    }
    return net.stop[p] >= 0 ? ON_SIGN : RANK[net.turn[l]] - 0.3 * Math.max(0, net.cls[p] - 3);
  }

  /** the light behind way l is red by now */
  private late(l: number): boolean {
    const { net, world } = this.sim,
      g = net.gate(l);
    return g >= 0 && net.sig[g] >= 0 && world.light(net.sig[g], net.grp[g]) === 0;
  }

  /** Is somebody on the other way z whom v has to let pass first? */
  private contested(v: Veh, i: number, k: number, z: Clash, inside: boolean): boolean {
    const { sim } = this,
      { net, regV, regK, regNext } = sim,
      x0 = v.track.from[k],
      limit = net.lim[v.track.way[k]],
      rank = v.rank[k],
      a = v.a * 1.1;
    let tin = -1,
      tout = 0,
      wall = -Infinity;
    // whoever stands behind me and cannot get past is not coming, nor is anybody behind him. The same behind somebody
    // else who has to wait in the junction: two who
    // turn left and face each other would otherwise each wait for the queue behind the other one, for ever
    if (v.still > 1)
      for (let e = sim.head[z.lane]; e >= 0; e = regNext[e]) {
        const u = sim.who(e);
        if (u.ahead < O_PLAYER || u.still <= 1) continue;
        const he = u.ahead === O_PLAYER,
          w = he ? sim.ghost : sim.vs[u.ahead];
        if (w && u.gapA < (he ? 5 : 3) && (w === v || (w.still > 2.5 && (he || w.mode !== DRIVE || w.why === YIELD))))
          wall = Math.max(wall, u.s - u.track.from[regK[e]]);
      }
    for (let e = sim.head[z.lane]; e >= 0; e = regNext[e]) {
      // a player who has parked is not coming either
      if (regV[e] === i || (regV[e] < 0 && sim.idle > 5)) continue;
      const u = sim.who(e),
        ku = regK[e],
        ux = u.s - u.track.from[ku];
      if (ux <= wall || ux - u.L > z.b1 || z.near > v.hw + u.hw + 0.3) continue;
      // I am in there already: the others wait, or drive behind me
      if (v.s > x0 + z.a0 && !(z.merge && ux > z.b0 && z.b1 - ux < x0 + z.a1 - v.s)) continue;
      // it waits there itself, but out of my way
      if (!z.merge && ux >= z.b0 && u.still > 1 && u.auth < u.s + 1 && !this.blocks(v, regV[e])) continue;
      // nobody has moved for a while: somebody has to begin, and he sees that there is room
      if (v.stuck > 12 && u.still > 3 && regV[e] >= 0 && !this.blocks(v, regV[e])) continue;
      if (tin < 0) {
        tin = eta(x0 + z.a0 - v.s, v.v, limit, a);
        tout = eta(x0 + z.a1 + v.L - v.s, v.v, limit, a);
      }
      // where two lanes with the right of way become one they zip: whoever is there first goes first, and both stay
      // with that
      const ulim = net.lim[z.lane],
        ru = u.rank[ku],
        older = u.id < v.id,
        zip = z.merge && rank >= 4 && ru >= 4,
        lag = x0 + z.a1 - v.s - (z.b1 - ux);
      let first = true;
      if (ux < z.b0) {
        // equal rights: whoever is under way, then whoever has waited longer
        const tu = u.since[ku],
          tv = v.since[k],
          even = Math.abs(ru - rank) < 0.02 && tu !== 0;
        const before =
          even &&
          (tu < 0
            ? tv >= 0 || sooner(u, z.b0 - ux, ulim, v, x0 + z.a0 - v.s, limit, older)
            : tv === 0 || (tv > 0 && (tu < tv || (tu === tv && older))));
        if (u.auth < u.track.from[ku] + z.b0 - 0.2) {
          if (!(before && rank <= ON_SIGN && u.why === YIELD && u.still > 0.2 && sim.time - u.since[ku] < 25)) continue;
          return true;
        } // it stops before it gets here. At all-way stops whoever came first goes first
        // whoever is in the junction already has to get out of it, also when it stood there until its light turned red;
        // the others give way, unless they cannot stop any more
        first =
          zip ||
          ru > rank + 0.02 ||
          before ||
          (!inside && net.within(u.track.way[u.k]) && (u.v > 1 || this.late(u.track.way[u.k])));
        if (!first && (u.v * u.v) / (2 * Math.max(0.3, z.b0 - ux)) < 4.2) continue;
        const comes = eta(z.b0 - ux, u.v, Math.max(ulim, u.v), u.a),
          margin =
            0.5 +
            0.9 * (1 - v.push) * Math.max(0.2, 1 - v.still / 25) +
            (z.merge ? Math.max(0, u.v - limit) / 3 + 0.5 : 0);
        if (!zip && tout + margin < comes) continue;
      }
      if (zip || (z.merge && rank >= 4 && (lag > u.L || ux > z.b0))) {
        // whoever gets there later takes his time, so that the other one is a length ahead when the two ways come close
        const top = Math.max(ulim, u.v);
        if (
          eta(x0 + z.a1 - v.s, v.v, Math.max(limit, v.v), v.a) - eta(z.b1 - ux, u.v, top, u.a) >
          (!zip ? 0 : u.zips === v.id ? 0.6 : v.zips === u.id ? -0.6 : older ? -0.01 : 0)
        ) {
          const d = x0 + z.a0 - v.s,
            gap = lag - u.L,
            T = eta(z.b0 - ux + u.L + v.gap0, u.v, top, u.a) + 0.3,
            b = Math.max(
              gap > 0 ? -3.5 : -6,
              gap > 0.5 ? sim.follow(v, gap, u.v) : -9,
              v.v * T > 2 * d ? -need(v, x0 + z.a0 - 0.5) : (2 * (d - v.v * T)) / (T * T),
            );
          if (b < sim.merge) {
            sim.merge = b;
            sim.mergeId = u.id;
          }
        }
        continue;
      }
      const gone =
        u.auth < u.track.from[ku] + z.b1 + u.L
          ? 99
          : u.v < 0.3
            ? eta(z.b1 + u.L - ux, u.v, ulim, u.a) + 0.8
            : eta(z.b1 + u.L - ux, u.v, Math.max(ulim, u.v), u.a * 0.7); // 99: its tail will stay in here
      if (tin < gone + 0.35) return true;
    }
    return false;
  }

  /** Would v touch vehicle number u if both kept to their lines and u stayed where it is? */
  private blocks(v: Veh, u: number): boolean {
    const { sim } = this,
      { bo, bdx, bdz, bl, bw } = sim,
      t = v.track,
      i0 = t.seg(Math.max(v.s - v.L, t.P[3]));
    for (let j = 0; j < sim.bn; j++) {
      if (bo[j] !== u || sim.onTrack(t, j, i0, v.s + 60) > 64) continue;
      const { qex, qez } = sim;
      if (
        Math.abs(sim.qlat) <
        v.hw + 0.2 + Math.abs(bdx[j] * qez - bdz[j] * qex) * bl[j] + Math.abs(bdx[j] * qex + bdz[j] * qez) * bw[j]
      )
        return true;
    }
    return false;
  }

  /** Is there space behind the junction, or would it come to stand on the crossing? Whoever stands there for good is no
   *  queue: he can be passed if the street is wide enough, but one after the other. */
  private room(v: Veh, i: number, k: number): boolean {
    const { sim } = this,
      { net, head, regV, regK, regNext } = sim,
      t = v.track;
    let last = k;
    while (last + 2 < t.n && net.inner[t.way[last + 1]] > 1 && t.from[last + 2] - t.from[k] < 45) last += 2;
    const end = t.from[last] + net.len[t.way[last]];
    let need = v.L + 1.5,
      free = Infinity,
      stays = false,
      busy = false;
    for (let j = last + 1; j < t.n && t.from[j] < end + v.L + 14; j++) {
      const l = t.way[j];
      for (let e = head[l]; e >= 0; e = regNext[e]) {
        if (regV[e] === i) continue;
        const u = sim.who(e),
          x = u.s - u.track.from[regK[e]];
        if (x < 0.5) {
          if (net.conn[u.track.way[u.k]]) busy = true;
          continue;
        }
        if (u.v > 3.2 || (u.acc > 0.4 && u.v > 1)) continue;
        if ((regV[e] < 0 ? sim.idle > 5 : u.hazard > 0 && u.halt.on) && net.roomLeft(l) > 2 * (v.hw + u.hw)) {
          stays = true;
          continue;
        }
        free = Math.min(free, t.from[j] + x - u.L - end);
      }
      // a red light so close behind the junction that the tail would stay on it
      const st = net.stop[l];
      if (
        st >= 0 &&
        v.stuck < 40 &&
        t.from[j] + st - end < v.L &&
        net.sig[l] >= 0 &&
        sim.world.light(net.sig[l], net.grp[l]) === 0
      )
        return false;
    }
    if (free === Infinity) return !(stays && busy);
    for (let j = k; j <= last; j++)
      for (let e = head[t.way[j]]; e >= 0; e = regNext[e]) {
        if (regV[e] === i) continue;
        const u = sim.who(e),
          x = u.s - u.track.from[regK[e]];
        if (x > 0 && x <= net.len[t.way[j]] + (j === last ? u.L : 0)) need += u.L + 2;
      }
    return free > need;
  }

  /** long vehicles swing out while they turn, so that the rear does not cut the corner */
  swing(v: Veh): number {
    const t = v.track;
    t.at(v.s - v.front);
    const ax = t.dx,
      az = t.dz;
    t.at(v.s + 7);
    return clamp(Math.atan2(az * t.dx - ax * t.dz, ax * t.dx + az * t.dz) * v.wb * 0.22, -1.1, 1.1);
  }
}
