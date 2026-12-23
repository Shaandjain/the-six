/** Small misdeeds that make a street look lived in: taxis that stop wherever the fare wants out, vans double-parked
 *  with their hazards on, and every minute or so something to look at ahead of the player. */
import { clamp } from '../core/math';
import type { Eye } from './crowd';
import { CAR } from './net';
import type { Sim } from './sim';
import { DRIVE, type Veh } from './veh';

/** seconds between two looks around; how many may stand in the way at once, and how far apart */
const LOOK = 0.5,
  MOST = 3,
  APART = 110;

export class Habits {
  private wait = 0;
  private event = 35;
  /** what happened last, for the lab page */
  last = '';
  onHonk: ((v: Veh) => void) | null = null;

  constructor(
    private sim: Sim,
    private hour: () => number,
  ) {}

  update(dt: number, e: Eye) {
    if ((this.wait -= dt) > 0) return;
    this.wait = LOOK;
    const { sim } = this,
      { vs } = sim,
      h = this.hour(),
      van = LOOK / (h > 7 && h < 12 ? 70 : h > 6 && h < 19 ? 130 : 500),
      taxi = LOOK / (h > 20 || h < 3 ? 35 : 55);
    for (const v of vs) {
      // half a minute behind somebody who is only unloading: a long honk, and he clears the lane
      if (v.mode !== DRIVE) continue;
      if (v.stuck > 25 && v.ahead >= 0) {
        const w = vs[v.ahead]?.halt;
        if (w?.on && w.stop < 0 && w.wait > 6) {
          w.wait = 3 + 3 * sim.rand();
          this.onHonk?.(v);
        }
      }
      if (v.kept || v.line >= 0) continue;
      const o = v.halt;
      if (o.s >= 0) {
        if (o.stop < 0 && (o.on || o.s - v.s < 6 + v.v * 2)) v.hazard = Math.max(v.hazard, 1.2);
        continue;
      }
      if (v.kind === 'taxi' && sim.rand() < taxi) this.pull(v, 35 + 45 * sim.rand(), 5 + 9 * sim.rand());
      else if (v.kind === 'van' && sim.rand() < van) this.pull(v, 35 + 45 * sim.rand(), 45 + 90 * sim.rand());
    }
    if (Math.hypot(e.vel[0], e.vel[2]) > 5 && (this.event -= LOOK) <= 0)
      this.event = this.show(e) ? 60 + 30 * sim.rand() : 4;
  }

  /** Something readable 90 to 220 m down the road: whoever comes closest to a delivery van there pulls over with
   *  hazards on. */
  private show(e: Eye): boolean {
    const V = Math.hypot(e.vel[0], e.vel[2]) || 1,
      fx = e.vel[0] / V,
      fz = e.vel[2] / V;
    let best: Veh | null = null,
      score = 0;
    for (const v of this.sim.vs) {
      if (v.mode !== DRIVE || v.halt.s >= 0 || v.rail || v.bike || v.heavy || v.kept) continue;
      const dx = v.pos[0] - e.pos[0],
        dz = v.pos[2] - e.pos[2],
        ahead = dx * fx + dz * fz;
      if (
        ahead < 90 ||
        ahead > 220 ||
        Math.abs(dz * fx - dx * fz) > 14 ||
        -Math.sin(v.yaw) * fx - Math.cos(v.yaw) * fz < 0.8
      )
        continue;
      const w = v.kind === 'van' ? 3 : v.kind === 'taxi' ? 2 : 1;
      if (w > score) {
        score = w;
        best = v;
      }
    }
    if (!best || !this.pull(best, 25 + 25 * this.sim.rand(), 40 + 40 * this.sim.rand())) return false;
    this.last = `${best.kind} ${best.id} pulls over`;
    return true;
  }

  /** Stops at the kerb of its lane, `ahead` metres from here, if others can still get past. */
  pull(v: Veh, ahead: number, wait: number): boolean {
    const { sim } = this,
      { net, vs } = sim,
      t = v.track,
      s = v.s + ahead;
    let k = v.k;
    while (k + 1 < t.n && t.from[k + 1] <= s) k++;
    const l = t.way[k],
      x = s - t.from[k];
    if (
      net.conn[l] ||
      net.kind[l] !== CAR ||
      net.right[l] >= 0 ||
      net.cls[l] < 2 ||
      net.cls[l] > 5 ||
      x < 14 ||
      net.len[l] - x < 18 ||
      v.side
    )
      return false;
    if (net.left[l] < 0 && net.roomLeft(l) < 3.6) {
      if (wait > 10) return false;
    }
    t.at(s);
    let n = 0;
    for (const u of vs) {
      if (u === v || u.halt.s < 0 || u.halt.stop >= 0) continue;
      n++;
      if (Math.hypot(u.pos[0] - t.x, u.pos[2] - t.z) < APART) return false;
    }
    if (n >= MOST) return false;
    const o = v.halt;
    o.s = s;
    o.wait = wait;
    o.stop = -1;
    o.on = false;
    o.side = clamp(net.width[l] / 2 - v.hw - 0.15, 0, 0.7);
    return true;
  }

  /** A van that has just been put into a street nobody looks at may as well be unloading already, unless somebody
   *  drives close behind it. */
  newcomer(v: Veh, cut: boolean) {
    const { sim } = this,
      { gb, ub } = sim.beside,
      h = this.hour();
    if (
      v.kind !== 'van' ||
      sim.rand() > (h > 7 && h < 18 ? 0.3 : 0.06) ||
      (!cut && gb < 8 + ub * 1.2 + (ub * ub) / 4) ||
      !this.pull(v, 0.6, 40 + 140 * sim.rand())
    )
      return;
    v.v = 0;
    v.hazard = 2;
    v.off = v.offT = v.halt.side;
    v.settle();
  }
}
