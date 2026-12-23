/** People on foot, as drivers see them: who is on the road or about to step onto it, and where that leads.
 *  The people module only tells where somebody is, so direction and speed come from looking twice. */
import type { Ctx } from '../game/api';
import { O_PERSON, type Sim } from './sim';

interface Walker {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  t: number;
  /** 0 on the sidewalk and staying there, 1 about to step off it, 2 on the road */
  road: 0 | 1 | 2;
}

/** seconds between two looks, metres around the player */
const LOOK = 0.13,
  REACH = 62;

export class Walkers {
  private known = new Map<number, Walker>();
  private here: Walker[] = [];
  private wait = 0;
  private t = 0;
  constructor(private ctx: Ctx) {}

  update(dt: number) {
    this.t += dt;
    if ((this.wait -= dt) > 0) return;
    this.wait = LOOK;
    const { ctx, known, here, t } = this;
    here.length = 0;
    for (const { id, pos } of ctx.people.near(ctx.player.pos, REACH)) {
      const [x, y, z] = pos;
      let w = known.get(id);
      if (!w) known.set(id, (w = { x, y, z, vx: 0, vz: 0, t, road: 0 }));
      const h = t - w.t;
      if (h > 1 || Math.abs(x - w.x) + Math.abs(z - w.z) > 6) w.vx = w.vz = 0;
      else if (h > 0.02) {
        w.vx += ((x - w.x) / h - w.vx) * 0.6;
        w.vz += ((z - w.z) / h - w.vz) * 0.6;
      }
      w.x = x;
      w.y = y;
      w.z = z;
      w.t = t;
      const v = Math.hypot(w.vx, w.vz);
      w.road = this.road(x, z, y) ? 2 : v > 0.3 && this.road(x + (w.vx / v) * 1.7, z + (w.vz / v) * 1.7, y) ? 1 : 0;
      if (w.road) here.push(w);
    }
    if (known.size > 500) for (const [id, w] of known) if (t - w.t > 2) known.delete(id);
  }

  private road(x: number, z: number, y: number): boolean {
    const h = this.ctx.city.nearestRoad(x, z, y, 16);
    return h !== null && h.edge.cls < 8 && h.dist < h.edge.width / 2 - 0.1;
  }

  /** Everybody covers the ground he will walk in the next two seconds: whoever drives there waits. */
  put(put: Sim['put']) {
    for (const w of this.here) {
      const v = Math.hypot(w.vx, w.vz),
        h = this.t - w.t,
        x = w.x + w.vx * h,
        z = w.z + w.vz * h;
      if (v < 0.3) {
        put(x, w.y, z, 0, -1, 0.3, 0.3, 0, 0, O_PERSON);
        continue;
      }
      const dx = w.vx / v,
        dz = w.vz / v,
        way = Math.min(4.5, v * (w.road === 2 ? 2 : 1.4)) / 2;
      put(x + dx * way, w.y, z + dz * way, dx, dz, way + 0.3, 0.3, w.vx, w.vz, O_PERSON);
    }
  }
}
