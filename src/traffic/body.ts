/** What one sees and hits: the picture of a vehicle with its lamps and suspension, and its solid boxes near the player.
 *  The simulation knows nothing of this. */
import type { Quat, Vec3 } from '../core/math';
import { clamp } from '../core/math';
import type { Ctx } from '../game/api';
import type { VehicleModels } from './models';
import { LOOSE, type Veh } from './veh';

/** metres from the player: gets a body, loses it again; metres from the camera with wheels exactly on the road */
const SOLID = 90,
  SOFT = 120,
  EXACT = 80;

export class Bodies {
  /** 0 day .. 1 night, and whether rain or fog ask for lamps */
  private dark = 0;
  private murky = false;
  private full = 0;
  private at: Vec3 = [0, 0, 0];
  private vel: Vec3 = [0, 0, 0];

  constructor(
    private ctx: Ctx,
    private models: VehicleModels,
  ) {}

  /** once per frame, before the vehicles */
  begin(dt: number) {
    const e = this.ctx.r.env,
      w = e.weather;
    this.dark = e.night;
    this.murky = w.rain > 0.15 || w.snowfall > 0.15 || w.fog > 0.002;
    this.full -= dt;
  }

  update(v: Veh, dt: number) {
    const { ctx } = this,
      c = ctx.r.camera.pos,
      p = ctx.player.pos,
      near = Math.hypot(v.pos[0] - c[0], v.pos[2] - c[2]) < EXACT,
      d = Math.hypot(v.pos[0] - p[0], v.pos[2] - p[2]);
    if (v.mode !== LOOSE) this.stand(v, near);
    if (dt > 0) this.sway(v, Math.min(dt, 0.05));
    this.lamps(v);
    if (!v.visual && this.full <= 0)
      try {
        v.visual = this.models.create(v.model, v.seed, { color: v.color, sign: v.sign });
      } catch {
        this.full = 2;
      }
    v.visual?.set(v.poses, v.state);
    this.solid(v, d);
  }

  /** Every module on the road under its own wheels. Far away the height of the lane is good enough. */
  private stand(v: Veh, exact: boolean) {
    const { city } = this.ctx,
      b = v.box;
    for (let m = 0; m < v.mods; m++) {
      const o = m * 5,
        x = b[o],
        z = b[o + 2],
        yaw = b[o + 3],
        dx = -Math.sin(yaw),
        dz = -Math.cos(yaw),
        P = v.poses[m];
      let y = b[o + 1],
        pitch = 0,
        roll = 0;
      if (exact) {
        const l = v.mods > 1 ? b[o + 4] * 0.8 : v.wb / 2,
          f = city.ground(x + dx * l, z + dz * l, y).y,
          r = city.ground(x - dx * l, z - dz * l, y).y;
        if (Math.abs(f - y) < 1 && Math.abs(r - y) < 1) {
          y = (f + r) / 2;
          pitch = Math.atan2(f - r, 2 * l);
        }
        if (!v.rail) {
          const n = city.ground(x, z, y).n;
          roll = clamp(n[0] * dz - n[2] * dx, -0.08, 0.08);
        }
      } else if (v.mods === 1) pitch = Math.atan2(v.fy - v.ry, v.wb);
      P.pos[0] = x;
      P.pos[1] = y;
      P.pos[2] = z;
      turn(P.q, yaw, pitch, roll);
    }
  }

  /** Springs: the nose dips under braking, comes up again when it stands, the body leans out of a bend. Riders lean
   *  into it. */
  private sway(v: Veh, dt: number) {
    const bike = v.bike,
      k = v.rail ? 0.0012 : v.heavy ? 0.0035 : 0.0055,
      w = v.heavy ? 6 : 8.5,
      to = bike ? 0 : clamp(v.mode === LOOSE ? 0 : v.acc, -8, 4) * k,
      side = bike
        ? clamp(v.lean / 9.81, -0.5, 0.5)
        : -clamp(v.lean, -5, 5) * (v.rail ? 0.002 : v.heavy ? 0.007 : 0.008),
      z = bike ? 1 : 0.32;
    v.pitchV += (w * w * (to - v.pitch) - 2 * z * w * v.pitchV) * dt;
    v.pitch += v.pitchV * dt;
    v.rollV += (w * w * (side - v.roll) - 2 * (bike ? 1 : 0.45) * w * v.rollV) * dt;
    v.roll += v.rollV * dt;
  }

  private lamps(v: Veh) {
    const s = v.state,
      own = (v.seed % 101) / 101;
    s.wheelSpin = v.spin;
    s.steer = v.steer;
    s.pitch = v.pitch;
    s.roll = v.roll;
    s.brake = v.braking;
    s.reverse = v.back > 0;
    s.indicator = v.hazard > 0 ? 2 : v.indicator;
    s.doors = v.door;
    s.beacon = v.siren;
    s.driver = !v.empty;
    const lit = this.dark > 0.1 + 0.25 * own || this.murky;
    s.head =
      v.empty && v.mode !== LOOSE
        ? 0
        : v.flash > 0 && Math.sin(v.flash * 24) > 0
          ? 2
          : lit && !(v.bike && own > 0.75)
            ? 1
            : 0;
  }

  /** Kinematic boxes, one per module. Cyclists have none: they get out of the way instead (react.ts). */
  private solid(v: Veh, d: number) {
    if (v.bike) return;
    const B = v.bodies,
      h = v.half[1];
    if (!B.length) {
      if (d > SOLID) return;
      for (let m = 0; m < v.mods; m++)
        B.push(this.ctx.physics.addVehicleBody([v.hw, h, v.box[m * 5 + 4]], v.spec.mass));
    } else if (d > SOFT && v.mode !== LOOSE) {
      this.soften(v);
      return;
    }
    if (v.mode === LOOSE) return;
    for (let m = 0; m < B.length; m++) {
      const P = v.poses[m],
        [x, y, z, w] = P.q,
        { at, vel } = this,
        s = v.v;
      at[0] = P.pos[0] + 2 * (x * y - z * w) * h;
      at[1] = P.pos[1] + (1 - 2 * (x * x + z * z)) * h;
      at[2] = P.pos[2] + 2 * (y * z + x * w) * h;
      vel[0] = -2 * (x * z + y * w) * s;
      vel[1] = -2 * (y * z - x * w) * s;
      vel[2] = -(1 - 2 * (x * x + y * y)) * s;
      B[m].set(at, P.q, vel);
    }
  }

  /** Struck: the physics world moves it now, the picture and the simulation follow. */
  follow(v: Veh, dt: number) {
    const g = v.bodies[0].get(),
      h = v.half[1],
      P = v.poses[0],
      [x, y, z, w] = g.q;
    for (let i = 0; i < 4; i++) P.q[i] = g.q[i];
    P.pos[0] = g.pos[0] - 2 * (x * y - z * w) * h;
    P.pos[1] = g.pos[1] - (1 - 2 * (x * x + z * z)) * h;
    P.pos[2] = g.pos[2] - 2 * (y * z + x * w) * h;
    const fx = -2 * (x * z + y * w),
      fz = -(1 - 2 * (x * x + y * y)),
      b = v.box;
    v.yaw = Math.atan2(-fx, -fz);
    v.v = g.vel[0] * fx + g.vel[2] * fz;
    for (let i = 0; i < 3; i++) {
      v.pos[i] = P.pos[i];
      v.vel[i] = g.vel[i];
    }
    b[0] = P.pos[0];
    b[1] = P.pos[1];
    b[2] = P.pos[2];
    b[3] = v.yaw;
    v.spin += (v.v * dt) / v.spec.wheelRadius;
  }

  soften(v: Veh) {
    for (const b of v.bodies) b.remove();
    v.bodies.length = 0;
  }

  release(v: Veh) {
    v.visual?.remove();
    v.visual = null;
    this.soften(v);
  }
}

/** yaw, then nose up by `pitch`, then lean to the left by `roll`, written into q */
function turn(q: Quat, yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(yaw / 2),
    sy = Math.sin(yaw / 2),
    cx = Math.cos(pitch / 2),
    sx = Math.sin(pitch / 2),
    cz = Math.cos(roll / 2),
    sz = Math.sin(roll / 2),
    x = cy * sx,
    y = sy * cx,
    z = -sy * sx,
    w = cy * cx;
  q[0] = x * cz + y * sz;
  q[1] = y * cz - x * sz;
  q[2] = w * sz + z * cz;
  q[3] = w * cz - z * sz;
}
