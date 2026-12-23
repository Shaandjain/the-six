/** Film camera: cuts between places beside, above and ahead of the road, the way a car film is shot. Used when nobody
 *  touches the controls, behind the title and by missions. */
import { clamp, DEG, lerp, quat, v3, wrapPi, type Vec3 } from '../core/math';
import type { Ctx } from '../game/api';
import type { World } from '../physics/world';
import type { Shot } from './index';
import { aim, noise, Spring } from './spring';

/** Vertical degrees of a 35 mm lens */
export const lens = (mm: number) => (2 * Math.atan(12 / mm)) / DEG;
export type Take = 'kerb' | 'end' | 'track' | 'wheel' | 'lead' | 'drone' | 'orbit';

const FIXED = new Set<Take>(['kerb', 'end']),
  MM: Record<Take, number> = { kerb: 50, end: 135, track: 28, wheel: 30, lead: 85, drone: 28, orbit: 40 },
  MOVING: Take[] = ['kerb', 'track', 'lead', 'end', 'wheel', 'kerb', 'drone', 'track'];

export class Film {
  take: Take | null = null;
  /** ask for one kind of take only */
  only: Take | null = null;
  private t = 0;
  private len = 0;
  private pos: Vec3 = [0, 0, 0];
  private side = 1;
  private seed = 7;
  private yaw = new Spring();
  private clock = 0;
  private fov = 30;

  private rnd() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /** Clear line between two points, ignoring the last metre around the car. */
  private sees(ctx: Ctx, a: Vec3, b: Vec3) {
    const d = v3.sub(b, a),
      l = v3.len(d);
    if (l < 1) return true;
    const h = ctx.physics.ray(a, v3.scale(d, 1 / l), l - 1.2, ['building', 'ground', 'car']);
    return !h;
  }

  /** Choose the next place. The same take never comes twice in a row, and one that would look at a wall is skipped. */
  private cut(ctx: Ctx, mid: Vec3, dir: number, v: number) {
    const last = this.take,
      p = ctx.player;
    this.t = 0;
    this.side = this.rnd() < 0.5 ? -1 : 1;
    this.len = 5.5 + this.rnd() * 3;
    this.take = 'orbit';
    ctx.r.camera.cut = true;
    this.yaw.set(dir);
    if (v < 2.5) {
      this.len = 40;
      return;
    }
    const f = aim(dir, 0),
      r: Vec3 = [Math.cos(dir), 0, -Math.sin(dir)],
      first = Math.floor(this.rnd() * MOVING.length);
    for (let i = 0; i < MOVING.length; i++) {
      const k = MOVING[(first + i) % MOVING.length];
      if (this.only ? k !== this.only : k === last) continue;
      if (!FIXED.has(k)) {
        const at = this.rig(k, p.pos, dir, 0);
        if (!this.sees(ctx, at, mid)) continue;
        this.take = k;
        return;
      }
      const far = k === 'kerb' ? clamp(v * 1.7, 16, 42) : clamp(v * 6, 60, 130),
        off = this.side * (k === 'kerb' ? 4.2 + this.rnd() * 1.5 : 1.4),
        x = p.pos[0] + f[0] * far + r[0] * off,
        z = p.pos[2] + f[2] * far + r[2] * off,
        g = ctx.city.ground(x, z, p.pos[1] + 2),
        at: Vec3 = [x, g.y + (k === 'kerb' ? 0.4 : 1.25), z];
      if (
        Math.abs(g.y - p.pos[1]) < 5 &&
        this.sees(ctx, at, mid) &&
        this.sees(ctx, at, v3.add(at, [-r[0] * off, 0.4, -r[2] * off]))
      ) {
        this.take = k;
        this.pos = at;
        this.len = 9;
        return;
      }
    }
  }

  /** Places that travel with the car, t seconds into the take. */
  private rig(k: Take, c: Vec3, y: number, t: number): Vec3 {
    const f = aim(y, 0),
      r: Vec3 = [Math.cos(y), 0, -Math.sin(y)],
      at = (ahead: number, side: number, h: number): Vec3 => [
        c[0] + f[0] * ahead + r[0] * side * this.side,
        c[1] + h,
        c[2] + f[2] * ahead + r[2] * side * this.side,
      ];
    if (k === 'track') return at(2.4 - t * 0.35, 6.3 - t * 0.1, 0.7 + t * 0.03);
    if (k === 'lead') return at(14 - t * 0.5, 1.6, 1.1);
    if (k === 'drone') return at(-16 + t * 0.9, 1.5, 10 - t * 0.7);
    return at(0, 5.5, 0.6);
  }

  shot(ctx: Ctx, dt: number): Shot {
    const p = ctx.player,
      mid: Vec3 = [p.pos[0], p.pos[1] + 0.62, p.pos[2]],
      v = Math.hypot(p.vel[0], p.vel[2]),
      dir = v > 2 ? Math.atan2(-p.vel[0], -p.vel[2]) : p.yaw,
      away = v3.dist(this.pos, mid),
      gone =
        this.take !== null &&
        FIXED.has(this.take) &&
        ((this.take === 'end'
          ? away < 11
          : away > 26 && this.t > 1.2 && (this.pos[0] - mid[0]) * p.vel[0] + (this.pos[2] - mid[2]) * p.vel[2] < 0) ||
          away > 150);
    if (!this.take || this.t > this.len || gone || (this.take === 'orbit' ? v > 6 : v < 0.5 && this.t > 2))
      this.cut(ctx, mid, dir, v);
    this.t += dt;
    this.clock += dt;
    const k = this.take!,
      t = this.t;
    this.yaw.x = dir + wrapPi(this.yaw.x - dir);
    this.yaw.to(dir, 2.6, dt);
    let pos: Vec3,
      tgt = mid,
      roll = 0,
      fov = lens(MM[k]);
    if (FIXED.has(k)) {
      pos = this.pos;
      if (k === 'kerb') fov = lerp(lens(26), fov, clamp((away - 5) / 14));
    } // the lens opens as the car rushes past, or it would not fit
    else if (k === 'wheel') {
      pos = v3.add(p.pos, quat.rot(p.quat, [this.side * 2.15, 0.5, 0.9 - t * 0.12]));
      tgt = v3.add(p.pos, quat.rot(p.quat, [this.side * 0.75, 0.5, -1.9]));
      roll = 4 * DEG * this.side;
    } else if (k === 'orbit') {
      const a = p.yaw + 2.45 + t * 0.105;
      pos = [p.pos[0] - Math.sin(a) * 5.5, p.pos[1] + 0.6 + Math.min(t * 0.02, 0.5), p.pos[2] - Math.cos(a) * 5.5];
    } else pos = this.rig(k, p.pos, this.yaw.x, t);
    if (!FIXED.has(k)) {
      // a travelling camera never goes through a wall or a truck; when it runs out of room the take is over
      const w = ctx.physics as World,
        d = v3.sub(pos, mid),
        l = v3.len(d),
        n = v3.scale(d, 1 / l),
        free = w.sweepBall ? w.sweepBall(mid, n, l, 0.25, true) : l;
      if (free < l) {
        pos = v3.mad(mid, n, Math.max(2.4, free));
        if (free < l * 0.6 && t > 0.8) this.t = this.len;
      }
    }
    if (k !== 'wheel') {
      const room = k === 'orbit' ? 0 : 0.7,
        f = aim(dir, 0);
      tgt = v3.add(mid, [f[0] * room, 0.16 * v3.dist(pos, mid) * Math.tan((fov * DEG) / 2), f[2] * room]);
    } // some road ahead of the car, more city than asphalt around it
    this.fov = t <= dt ? fov : lerp(fov, this.fov, Math.exp(-6 * dt));
    const d = v3.norm(v3.sub(tgt, pos)),
      s = 0.05 * DEG * Math.sqrt(this.fov / 30),
      c = this.clock * 0.35,
      right = v3.norm(v3.cross(d, [0, 1, 0]));
    return {
      pos,
      dir: v3.norm(v3.add(d, v3.add(v3.scale(right, noise(c, 1) * s * 4), [0, noise(c, 2) * s * 3, 0]))),
      up: v3.add([0, 1, 0], v3.scale(right, Math.sin(roll))),
      fov: this.fov,
      near: 0.12,
    };
  }
}
