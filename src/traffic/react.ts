/** Traffic and the player: others see where he is heading, make room when he squeezes through, brake, flash and honk
 *  when he frightens them, report how close he came, and pull themselves together after he hit them. */
import { clamp, wrapPi } from '../core/math';
import type { Ctx, TrafficAgent } from '../game/api';
import type { Bodies } from './body';
import { LEFT, type Net, RIGHT, STRAIGHT } from './net';
import { O_PLAYER, type Sim } from './sim';
import { DRIVE, FREE, HALT, LOOSE, RED, SIGN, Veh, WRECK } from './veh';

/** room the car wants between two others, game-feel.md 13.1 */
const GAP = 4.28;

export class React {
  private me = new Veh();
  private look = 0;
  private turn = 0;
  private still = 0;
  private hits: { x: number; z: number }[] = [];

  constructor(
    private ctx: Ctx,
    private sim: Sim,
    private bodies: Bodies,
  ) {
    const { me } = this;
    me.make('sedan_mid', 1);
    me.id = -1;
    me.a = 3.5;
    me.vmax = 99;
    me.L = ctx.player.dims.length;
    me.hw = ctx.player.dims.width / 2;
    me.push = 1;
    // nothing that weighs more than twelve tons gets knocked about: its driver stops and puts the hazards on
    ctx.bus.on('collision', e => {
      if (e.other === 'car' || e.other === 'streetcar') this.hits.push({ x: e.pos[0], z: e.pos[2] });
    });
    ctx.bus.on('horn', e => {
      if (e.on) this.horn();
    });
  }

  // ---------------------------------------------------------------- before the simulation thinks
  before(dt: number) {
    const P = this.ctx.player,
      V = Math.hypot(P.vel[0], P.vel[2]),
      { me, sim } = this;
    me.v = V;
    me.s += V * dt;
    me.still = V > 0.3 ? 0 : me.still + dt;
    if ((this.look -= dt) <= 0) {
      this.look = 0.1;
      sim.ghost = P.dims.width > 0 && this.locate(V) ? me : null;
    }
    // how long he could have driven on and has not: a red light or somebody in front of him is no reason to go around
    // him
    if (V > 0.3) this.still = 0;
    else if (!sim.ghost || (me.why !== RED && !this.queued())) this.still += dt;
    sim.idle = this.still;
    if (V > 8) this.thread(V);
    for (const h of this.hits) this.struckHeavy(h.x, h.z);
    this.hits.length = 0;
  }

  /** Does somebody who drives the same way stand in front of him? Whoever faces him, crosses, or stands there because
   *  of him waits for him, not he for them. */
  private queued(): boolean {
    const P = this.ctx.player,
      fx = -Math.sin(P.yaw),
      fz = -Math.cos(P.yaw);
    for (const v of this.sim.vs) {
      if (v.v > 3 || v.ahead === O_PLAYER || Math.cos(v.yaw - P.yaw) < 0.5) continue;
      const dx = v.pos[0] - P.pos[0],
        dz = v.pos[2] - P.pos[2],
        d = dx * fx + dz * fz - (v.L + this.me.L) / 2;
      if (d > -1 && d < 9 && Math.abs(dz * fx - dx * fz) < 1.8) return true;
    }
    return false;
  }

  /** The player as others see him: in a lane, going straight on unless he signals. false when he is on no road. */
  private locate(V: number): boolean {
    const { ctx, sim, me } = this,
      { net } = sim,
      P = ctx.player,
      t = me.track,
      x = P.pos[0],
      z = P.pos[2],
      turn = -P.indicators;
    let k = -1;
    if (sim.ghost && turn === this.turn)
      for (let q = 0; q < t.n; q++) {
        if (net.project(t.way[q], x, z) < 1.9 && net.s > 0 && net.s < net.len[t.way[q]]) {
          k = q;
          break;
        }
      }
    if (k < 0) {
      const h = ctx.city.nearestLane(x, z, P.pos[1], V > 2 ? Math.atan2(-P.vel[0], -P.vel[2]) : P.yaw, 3.2);
      if (!h) return false;
      t.begin(net, h.lane.id);
      sim.junctions.rate(me, 0);
      net.project(h.lane.id, x, z);
      k = 0;
      this.turn = turn;
    }
    me.k = k;
    me.s = t.from[k] + net.s + me.L / 2;
    while (t.end < me.s + 90) {
      const nx = this.next(net, t.way[t.n - 1], turn);
      if (nx < 0) break;
      if (!t.push(net, nx)) {
        if (!sim.forget(me)) break;
        continue;
      }
      sim.junctions.rate(me, t.n - 1);
    }
    // Lights and signs: as long as he could still stop without trouble, the others take it that he will. Otherwise
    // everybody waits.
    me.auth = Infinity;
    me.why = FREE;
    if (V < 0.3 && this.queued()) {
      me.auth = me.s;
      me.why = HALT;
      return true;
    } // somebody stands in front of him: he cannot come, so nobody waits for him
    for (let q = me.k; q < t.n - 1 && t.from[q] < me.s + 80; q++) {
      const l = t.way[q],
        st = net.stop[l],
        d = t.from[q] + st - me.s;
      if (st < 0 || d < -0.5) continue;
      const sig = net.sig[l],
        green = sig >= 0 && sim.world.light(sig, net.grp[l]) === 2,
        need = (V * V) / (2 * Math.max(0.3, d));
      if (green && this.still < 4) {
        sim.junctions.rate(me, q + 1);
        continue;
      }
      if (sig < 0 && V < 0.3 && d < 5 && this.still > 0.3 && this.still < 5) {
        me.rank[q + 1] = 2;
        if (!me.since[q + 1]) me.since[q + 1] = sim.time;
        break;
      } // stopped at the sign: his turn comes like everybody's
      if (need < 3) {
        me.auth = t.from[q] + st;
        me.why = sig < 0 ? SIGN : green ? HALT : RED;
        break;
      }
      me.rank[q + 1] = 1;
    }
    return true;
  }

  private next(net: Net, l: number, turn: number): number {
    const want = turn < 0 ? LEFT : turn > 0 ? RIGHT : STRAIGHT;
    let pick = -1,
      score = -1;
    for (let k = net.nextAt[l]; k < net.nextAt[l + 1]; k++) {
      const m = net.next[k],
        q = net.kind[m] > 1 ? 0 : net.turn[m] === want ? 3 : net.turn[m] === STRAIGHT ? 2 : 1;
      if (q > score) {
        score = q;
        pick = m;
      }
    }
    return pick;
  }

  /** Comes up fast between two cars: each moves over by half of what is missing within a second, and back after two.
   *  Whoever has no room brakes instead. */
  private thread(V: number) {
    const { sim } = this,
      { net, time } = sim,
      P = this.ctx.player,
      fx = P.vel[0] / V,
      fz = P.vel[2] / V;
    for (const v of sim.vs) {
      if (v.mode !== DRIVE || v.v < 3 || v.rail) continue;
      const dx = v.pos[0] - P.pos[0],
        dz = v.pos[2] - P.pos[2],
        ahead = dx * fx + dz * fz;
      if (ahead < -8 || ahead > 75 || Math.abs(v.pos[1] - P.pos[1]) > 3) continue;
      const right = dz * fx - dx * fz,
        side = Math.abs(right);
      if (side < 1.05 || side > 2.75) continue;
      const along = (v.vel[0] * fx + v.vel[2] * fz) / v.v,
        closing = V - v.v * along;
      if (Math.abs(along) < 0.85 || closing < 8.3 || (ahead - v.L / 2 - 2.3) / closing > 1.7) continue;
      if (v.hw > 1.1) {
        v.shy = time + 1.2;
        continue;
      }
      const w = net.width[v.track.way[v.k]],
        out = clamp((GAP - w) / 2, 0.2, 0.65);
      v.squeeze = (right > 0 ? out : -out) * Math.sign(along);
      v.squeezeT = time + 2;
    }
  }

  // ---------------------------------------------------------------- after everybody has moved
  after(dt: number, strangers: readonly Stranger[]) {
    const { sim, ctx } = this,
      P = ctx.player,
      V = Math.hypot(P.vel[0], P.vel[2]);
    for (let i = 0; i < sim.vs.length; i++) {
      const v = sim.vs[i];
      if (v.flash > 0) v.flash -= dt;
      if (v.mode === LOOSE) {
        this.tumble(v, dt);
        continue;
      }
      if (v.mode === WRECK) {
        if (!v.empty && Math.floor((v.loose += dt) / 4) !== Math.floor((v.loose - dt) / 4)) this.resume(v);
        continue;
      } // the driver tries again every four seconds
      if (v.bodies.length && v.bodies[0].get().dynamic) {
        this.struck(v);
        continue;
      }
      const d = Math.abs(v.pos[0] - P.pos[0]) + Math.abs(v.pos[2] - P.pos[2]);
      if (d > 90) {
        v.nearOn = false;
        continue;
      }
      if (v.ahead === O_PLAYER && v.v > 4 && v.cmd < (v.vA < -2 ? -2.5 : -4.5) && sim.time - v.honkT > 7)
        this.startled(v);
      if (v.bike && V > 4) this.dodge(v, V);
      if (d < v.L + 14) this.passing(v, v, V);
    }
    for (const a of strangers) {
      const g = a.agent;
      if (Math.abs(g.pos[0] - P.pos[0]) + Math.abs(g.pos[2] - P.pos[2]) < g.half[2] * 2 + 14) this.passing(a, g, V);
    }
  }

  private startled(v: Veh) {
    if (!v.bike && v.vA < -2) {
      v.flash = 1.3;
      v.squeeze = 0.45;
      v.squeezeT = this.sim.time + 1.5;
    }
    this.honk(v, 0.9);
  } // head on: flash, keep right

  honk(v: Veh, gain: number) {
    v.honkT = this.sim.time;
    if (!v.bike)
      this.ctx.audio.play('honk', {
        pos: [v.pos[0], v.pos[1] + 0.8, v.pos[2]],
        gain,
        rate: v.heavy ? 0.8 : 0.94 + 0.12 * v.push,
      });
  }

  /** A cyclist does not wait to be hit: out of the way, toward whichever side is farther from the car's path. */
  private dodge(v: Veh, V: number) {
    const P = this.ctx.player,
      fx = P.vel[0] / V,
      fz = P.vel[2] / V,
      dx = v.pos[0] - P.pos[0],
      dz = v.pos[2] - P.pos[2],
      ahead = dx * fx + dz * fz,
      right = dz * fx - dx * fz,
      t = (ahead - 3) / Math.max(1, V - (v.vel[0] * fx + v.vel[2] * fz));
    if (ahead < 0 || t > 1.3 || Math.abs(right) > 1.75) return;
    const same = -Math.sin(v.yaw) * fx - Math.cos(v.yaw) * fz > 0 ? 1 : -1,
      out = 2.1 - Math.abs(right);
    v.squeeze = clamp(v.squeeze + (right >= 0 ? out : -out) * same * 0.5, -2.2, 2.2);
    v.squeezeT = this.sim.time + 2.5;
    if (this.sim.time - v.honkT > 4) {
      v.honkT = this.sim.time;
      this.ctx.bus.emit('dodge', { pos: [v.pos[0], v.pos[1], v.pos[2]], id: v.id });
    }
  }

  /** Follows the gap between the two bodies while he passes and reports it once, at its narrowest. */
  private passing(n: Near, a: TrafficAgent, V: number) {
    const P = this.ctx.player,
      gap = this.gap(a instanceof Veh ? a : null, a),
      rel = Math.hypot(P.vel[0] - a.vel[0], P.vel[2] - a.vel[2]);
    if (gap < 1.6 && rel > 4 && Math.abs(a.pos[1] - P.pos[1]) < 3) {
      if (!n.nearOn) {
        n.nearOn = true;
        n.nearD = 99;
      }
      if (gap < n.nearD) {
        n.nearD = gap;
        n.nearV = rel;
        const dx = a.pos[0] - P.pos[0],
          dz = a.pos[2] - P.pos[2];
        n.nearSide = dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw) > 0 ? 1 : -1;
      }
      if (gap < n.nearD + 0.25) return;
    } else if (!n.nearOn) return;
    n.nearOn = false;
    const tram = a.kind === 'streetcar',
      soft = a.kind === 'cyclist' || a.kind === 'courier';
    if (n.nearD > (tram ? 1.2 : 0.9) || n.nearD < 0.03 || V < 5.5 || this.sim.time - n.nearT < 3) return;
    n.nearT = this.sim.time;
    this.ctx.bus.emit('near-miss', {
      pos: [a.pos[0], a.pos[1], a.pos[2]],
      speed: V,
      other: tram ? 'streetcar' : soft ? 'person' : 'car',
      gap: n.nearD,
      closing: n.nearV,
      side: n.nearSide,
      oncoming: Math.cos(a.yaw - P.yaw) < -0.5,
      agent: a.id,
    });
  }

  /** shortest distance in plan view between the player's car and a vehicle, module by module; 0 when they touch */
  gap(v: Veh | null, a: TrafficAgent): number {
    const P = this.ctx.player,
      hl = P.dims.length / 2,
      hw = P.dims.width / 2;
    if (!v) return apart(P.pos[0], P.pos[2], P.yaw, hl, hw, a.pos[0], a.pos[2], a.yaw, a.half[2], a.half[0]);
    let best = 99;
    for (let m = 0; m < v.mods; m++) {
      const o = m * 5;
      best = Math.min(
        best,
        apart(P.pos[0], P.pos[2], P.yaw, hl, hw, v.box[o], v.box[o + 2], v.box[o + 3], v.box[o + 4], v.hw),
      );
    }
    return best;
  }

  // ---------------------------------------------------------------- hits
  private struck(v: Veh) {
    v.mode = LOOSE;
    v.loose = 0;
    v.hitT = this.sim.time;
    v.hazard = 14;
    v.side = v.back = v.stuck = 0;
    v.ahead = -9;
    v.halt.s = v.round.b = -1;
    v.halt.on = v.nearOn = false;
    v.indicator = 0;
    v.braking = true;
  }

  /** a parked car or a vehicle from the street that the physics world now owns */
  adopt(v: Veh) {
    this.struck(v);
    v.hazard = 30;
  }

  /** Four seconds or until it stands: then the driver looks, breathes, and drives on if the car stands on its wheels
   *  and points roughly down the road. Otherwise it stays there with its hazards on and he tries again. */
  private tumble(v: Veh, dt: number) {
    this.bodies.follow(v, dt);
    v.loose += dt;
    const speed = Math.hypot(v.vel[0], v.vel[2]);
    if ((v.loose < 4 || speed > 0.4) && v.loose < 10) return;
    v.bodies[0].setDynamic(false);
    v.vel[0] = v.vel[1] = v.vel[2] = v.v = v.acc = 0;
    if (v.empty || !this.resume(v)) v.mode = WRECK;
  }

  private resume(v: Veh): boolean {
    const { sim, ctx } = this,
      { net } = sim,
      q = v.poses[0].q,
      most = v.loose > 30 ? 2.3 : 1.15;
    if (1 - 2 * (q[0] * q[0] + q[2] * q[2]) < 0.94) return false;
    // back onto the way it was on, otherwise into the closest lane that leads about where it points
    let lane = -1,
      best = 5;
    for (let k = Math.max(0, v.k - 1); k < v.track.n; k++) {
      const l = v.track.way[k];
      if (net.kind[l] > 1) continue;
      const d = net.project(l, v.pos[0], v.pos[2]),
        turn = Math.abs(wrapPi(Math.atan2(-net.dx, -net.dz) - v.yaw));
      if (turn < most && d + turn < best && Math.abs(net.y - v.pos[1]) < 3) {
        best = d + turn;
        lane = l;
      }
    }
    if (lane < 0) {
      const h = ctx.city.nearestLane(v.pos[0], v.pos[2], v.pos[1], v.yaw, 5);
      if (!h || Math.abs(wrapPi(h.yaw - v.yaw)) > most || net.kind[h.lane.id] > 1) return false;
      lane = h.lane.id;
    }
    // the axles stay where they are, the way begins under them
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw),
      mid = v.L / 2 - v.front;
    v.fx = v.pos[0] + fx * mid;
    v.fz = v.pos[2] + fz * mid;
    v.rx = v.fx - fx * v.wb;
    v.rz = v.fz - fz * v.wb;
    net.project(lane, v.fx, v.fz);
    v.track.begin(net, lane);
    sim.junctions.rate(v, 0);
    v.k = 0;
    v.s = net.s + v.front;
    v.off = net.off;
    v.offV = 0;
    v.halted = v.run = -1;
    v.auth = Infinity;
    v.still = 0;
    v.stuck = 0;
    v.mode = DRIVE;
    v.hazard = 7;
    v.shy = sim.time + 7;
    v.calm = 8;
    v.tick = 1.5;
    v.cmd = 0;
    return true;
  }

  private struckHeavy(x: number, z: number) {
    for (const v of this.sim.vs) {
      if (v.mode !== DRIVE || v.spec.mass < 12000) continue;
      for (let m = 0; m < v.mods; m++) {
        const o = m * 5;
        if (Math.hypot(v.box[o] - x, v.box[o + 2] - z) > v.box[o + 4] + 2) continue;
        v.hazard = 9;
        if (!v.halt.on) {
          v.halt.s = v.s + (v.v * v.v) / 5 + 0.3;
          v.halt.wait = 6;
          v.halt.stop = -1;
          v.halt.side = 0;
        }
        return;
      }
    }
  }

  /** The player honks: whoever dawdles in front of him gets going or moves over. */
  private horn() {
    const { sim } = this,
      P = this.ctx.player,
      fx = -Math.sin(P.yaw),
      fz = -Math.cos(P.yaw);
    for (const v of sim.vs) {
      const dx = v.pos[0] - P.pos[0],
        dz = v.pos[2] - P.pos[2],
        ahead = dx * fx + dz * fz;
      if (ahead < 2 || ahead > 32 + v.L / 2 || Math.abs(dz * fx - dx * fz) > 2.4 || v.mode !== DRIVE) continue;
      v.nag = 5;
      v.calm = Math.min(v.calm, 0.3);
      if (v.halt.on && v.halt.stop < 0) v.halt.wait = Math.min(v.halt.wait, 1.2 + 2 * (1 - v.push));
    }
  }

  /** The player rewound past the moment `since`: whoever he struck after that is back on the way he was on, as if
   *  nothing had happened. */
  undo(v: Veh, since: number) {
    if (v.mode === LOOSE && v.hitT < since) return;
    const b = v.bodies[0];
    if (b?.get().dynamic) b.setDynamic(false); // running backwards he passes through cars and knocks them loose
    if (v.mode === DRIVE || v.hitT < since) return;
    v.mode = DRIVE;
    v.v = v.acc = v.cmd = v.hazard = v.still = v.stuck = 0;
    v.auth = Infinity;
    v.place(0);
  }

  /** after a cut or a rewind nothing that was going on between him and the others counts any more */
  forget() {
    this.sim.ghost = null;
    this.look = 0;
    this.hits.length = 0;
    for (const v of this.sim.vs) v.nearOn = false;
  }
}

/** state of one pass, kept with whoever is passed */
export interface Near {
  nearD: number;
  nearOn: boolean;
  nearSide: -1 | 1;
  nearV: number;
  nearT: number;
}

/** a vehicle that a mission moves: traffic keeps clear of it, watches near misses and obeys its doors */
export interface Stranger extends Near {
  agent: TrafficAgent;
}

export const stranger = (agent: TrafficAgent): Stranger => ({
  agent,
  nearD: 99,
  nearOn: false,
  nearSide: 1,
  nearV: 0,
  nearT: -99,
});

/** distance between two rectangles in plan view (centre, yaw, half length, half width) */
export function apart(
  ax: number,
  az: number,
  ayaw: number,
  al: number,
  aw: number,
  bx: number,
  bz: number,
  byaw: number,
  bl: number,
  bw: number,
): number {
  return Math.min(
    corners(ax, az, ayaw, al, aw, bx, bz, byaw, bl, bw),
    corners(bx, bz, byaw, bl, bw, ax, az, ayaw, al, aw),
  );
}

/** from the corners of the first to the second */
function corners(
  ax: number,
  az: number,
  ayaw: number,
  al: number,
  aw: number,
  bx: number,
  bz: number,
  byaw: number,
  bl: number,
  bw: number,
): number {
  const fx = -Math.sin(ayaw),
    fz = -Math.cos(ayaw),
    gx = -Math.sin(byaw),
    gz = -Math.cos(byaw);
  let best = 1e9;
  for (let i = 0; i < 4; i++) {
    const l = i & 1 ? al : -al,
      w = i & 2 ? aw : -aw,
      X = ax + fx * l - fz * w - bx,
      Z = az + fz * l + fx * w - bz,
      a = Math.max(0, Math.abs(X * gx + Z * gz) - bl),
      b = Math.max(0, Math.abs(Z * gx - X * gz) - bw);
    best = Math.min(best, Math.sqrt(a * a + b * b));
  }
  return best;
}
