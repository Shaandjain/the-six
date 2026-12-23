/** Watches the simulation for what must never happen: bodies in each other, cars beside their lane or standing for
 *  minutes. Used by the lab page and by tools/test/traffic. */
import type { Sim } from './sim';
import { calm, DRIVE, HALT, type Veh } from './veh';

export interface Report {
  vehicles: number;
  /** m/s over all vehicles that are not waiting at a light */
  meanSpeed: number;
  movingShare: number;
  red: number;
  /** pairs of bodies that touched, and for how many seconds in all */
  overlaps: number;
  overlapSeconds: number;
  /** longest time a vehicle stood without a light or a stop to blame, and how many stood for over 120 s: a right turn
   *  on red may wait for a whole cycle, which takes 90 */
  longest: number;
  stuck: number;
  offLane: number;
  hardBrakes: number;
  thoughts: number;
  shifts: number;
}

const WHY = ['free', 'red', 'sign', 'yield', 'room', 'halt', 'end', 'doors'];

export class Audit {
  private pairs = new Map<string, number>();
  private beside = new Map<number, number>();
  private seconds = 0;
  private speed = 0;
  private n = 0;
  private moving = 0;
  private longest = 0;
  private stuckIds = new Set<number>();
  private off = new Set<number>();
  private hard = new Set<number>();
  private vehicles = 0;
  private samples = 0;
  /** first pictures worth looking at */
  readonly notes: { t: number; what: string; x: number; z: number; ids: number[] }[] = [];

  constructor(private sim: Sim) {
    sim.onRed = v => this.note(`red light at ${v.v.toFixed(1)}`, v, [v.id]);
  }

  private note(what: string, v: Veh, ids: number[]) {
    if (this.notes.length < 400)
      this.notes.push({ t: +this.sim.time.toFixed(1), what, x: +v.pos[0].toFixed(1), z: +v.pos[2].toFixed(1), ids });
  }

  private why = new Map<number, [string, number[]]>();

  private reason(v: Veh): [string, number[]] {
    const u = v.ahead >= 0 ? this.sim.vs[v.ahead] : null,
      near = v.gapA < 60;
    return [
      `${v.auth - v.s < 25 ? `${WHY[v.why]} in ${(v.auth - v.s).toFixed(1)} m` : ''}${v.zips ? ` lets in ${v.zips}` : ''}${near ? ` ${v.gapA.toFixed(1)} m behind ${u ? `${u.kind} ${u.id}` : v.ahead} at ${v.vA.toFixed(1)}` : ''}`,
      v.zips ? [v.id, v.zips] : u && near ? [v.id, u.id] : [v.id],
    ];
  }

  /** Every frame, if one wants to know why somebody braked hard: the reason may be gone a moment later. */
  watch() {
    for (const v of this.sim.vs)
      if (v.cmd < -5 && v.mode === DRIVE && !this.hard.has(v.id)) this.why.set(v.id, this.reason(v));
  }

  /** call every `dt` seconds of simulated time, a quarter of a second is enough */
  sample(dt: number) {
    const { vs, net } = this.sim;
    this.samples++;
    this.vehicles += vs.length;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!calm(v.cause) && v.cause !== HALT) {
        this.speed += v.v;
        this.n++;
      }
      if (v.v > 0.5) this.moving++;
      if (v.mode === DRIVE) {
        if (v.cause !== HALT && v.stuck > this.longest) this.longest = v.stuck;
        if (v.stuck > 120 && v.cause !== HALT && !this.stuckIds.has(v.id)) {
          this.stuckIds.add(v.id);
          this.note(
            `stuck ${WHY[v.cause]}${v.ahead >= -1 ? ` behind ${v.ahead < 0 ? v.ahead : vs[v.ahead]?.id} gap ${v.gapA.toFixed(1)}` : ''}`,
            v,
            [v.id],
          );
        }
        if (v.acc < -5.5 && v.age > 2 && !this.hard.has(v.id)) {
          this.hard.add(v.id);
          const [say, ids] = this.why.get(v.id) ?? this.reason(v);
          this.note(`hard brake ${v.acc.toFixed(1)} at ${v.v.toFixed(1)}: ${say}`, v, ids);
        }
        // drives over the line by more than half a metre for five seconds although it passes nothing, nor stops, nor
        // makes room for the player or a bike
        const l = v.track.way[v.k];
        if (
          v.v > 1 &&
          !net.conn[l] &&
          v.halt.s < 0 &&
          v.s > v.round.b + 20 &&
          this.sim.time > Math.max(v.squeezeT, v.shy) + 3
        ) {
          net.project(l, v.fx, v.fz);
          const over = Math.abs(net.off) + v.hw - net.width[l] / 2,
            t = over > 0.5 ? (this.beside.get(v.id) ?? 0) + dt : 0;
          if (t || this.beside.has(v.id)) this.beside.set(v.id, t);
          if (t > 5 && !this.off.has(v.id)) {
            this.off.add(v.id);
            this.note(`off lane by ${over.toFixed(1)}`, v, [v.id]);
          }
        }
      }
      for (let j = i + 1; j < vs.length; j++) {
        const u = vs[j];
        if (Math.abs(u.pos[0] - v.pos[0]) > 24 || Math.abs(u.pos[2] - v.pos[2]) > 24 || !this.touch(v, u)) continue;
        const k = v.id < u.id ? `${v.id} ${u.id}` : `${u.id} ${v.id}`;
        if (!this.pairs.has(k))
          this.note(`overlap ${v.kind} ${u.kind} v ${v.v.toFixed(1)} ${u.v.toFixed(1)}`, v, [v.id, u.id]);
        this.pairs.set(k, (this.pairs.get(k) ?? 0) + dt);
        this.seconds += dt;
      }
    }
  }

  /** separating axes in plan view, bodies 6 cm smaller all round */
  private touch(v: Veh, u: Veh): boolean {
    for (let m = 0; m < v.mods; m++)
      for (let q = 0; q < u.mods; q++) {
        const a = v.box,
          b = u.box,
          i = m * 5,
          j = q * 5,
          X = b[j] - a[i],
          Z = b[j + 2] - a[i + 2],
          al = a[i + 4] - 0.06,
          bl = b[j + 4] - 0.06,
          aw = v.hw - 0.06,
          bw = u.hw - 0.06;
        if (Math.abs(b[j + 1] - a[i + 1]) > 2 || X * X + Z * Z > (al + bl + 3) ** 2) continue;
        const ax = -Math.sin(a[i + 3]),
          az = -Math.cos(a[i + 3]),
          bx = -Math.sin(b[j + 3]),
          bz = -Math.cos(b[j + 3]),
          c = Math.abs(ax * bx + az * bz),
          s = Math.abs(ax * bz - az * bx);
        if (
          Math.abs(X * ax + Z * az) < al + bl * c + bw * s &&
          Math.abs(-X * az + Z * ax) < aw + bl * s + bw * c &&
          Math.abs(X * bx + Z * bz) < bl + al * c + aw * s &&
          Math.abs(-X * bz + Z * bx) < bw + al * s + aw * c
        )
          return true;
      }
    return false;
  }

  report(): Report {
    const c = this.sim.count,
      total = this.vehicles || 1;
    return {
      vehicles: +(this.vehicles / (this.samples || 1)).toFixed(1),
      meanSpeed: +(this.speed / (this.n || 1)).toFixed(2),
      movingShare: +(this.moving / total).toFixed(2),
      red: c.red,
      overlaps: this.pairs.size,
      overlapSeconds: +this.seconds.toFixed(1),
      longest: Math.round(this.longest),
      stuck: this.stuckIds.size,
      offLane: this.off.size,
      hardBrakes: this.hard.size,
      thoughts: c.thoughts,
      shifts: c.shifts,
    };
  }
}
