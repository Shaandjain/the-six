/** All cameras of the game. A view is described relative to the car as it is drawn this frame and only angles and
 *  offsets are smoothed, so nothing can jitter against the car. Springs are solved exactly: the feel does not change
 *  with the frame rate.
 *  Numbers: docs/research/game-feel.md section 10 (measured on stills of the reference game, with a look-ahead added
 *  because Toronto is a grid of right angles). */
import { clamp, damp, DEG, lerp, quat, smoothstep, v3, wrapPi, type Vec3 } from '../core/math';
import type { CameraApi, CameraKey, Ctx } from '../game/api';
import type { PlayerInput } from '../game/input';
import type { Player } from '../physics/player';
import { SPEC } from '../physics/spec';
import type { World } from '../physics/world';
import { Film } from './film';
import { aim, noise, Spring } from './spring';

type Mode = CameraApi['mode'];

export interface Shot {
  pos: Vec3;
  dir: Vec3;
  up: Vec3;
  /** vertical degrees */
  fov: number;
  near: number;
}

interface Rig {
  /** metres behind the rear axle at rest, 180 and 280 km/h */
  dist: Vec3;
  /** height at rest and at 250 km/h */
  height: [number, number];
  /** the lens points 1 m above the road this far ahead of the rear axle, at rest and at 250 km/h */
  aim: [number, number];
  /** yaw spring in rad/s: going straight, turning hard */
  yaw: [number, number];
}

export const RIGS: Record<'chase' | 'chaseFar', Rig> = {
  chase: { dist: [3.85, 4.15, 4.45], height: [1.95, 1.86], aim: [3, 7.5], yaw: [4.8, 6.5] },
  chaseFar: { dist: [5.3, 5.65, 6], height: [2.25, 2.12], aim: [4, 8.5], yaw: [4.2, 5.6] },
};

/** Vertical degrees on a 16:9 window on top of settings.fov: at rest, and what 330 km/h adds. The widening lens is the
 *  sense of speed; the camera hardly moves back. */
export const LENS = { chase: [0, 14.5], chaseFar: [3, 12], hood: [11, 9.5], bumper: [4, 12], cockpit: [1, 5] } as const;

/** Eye points in car space (origin on the ground under the middle of the wheelbase, -Z forward), and how much of the
 *  body's roll and pitch reaches the eye */
export const EYES = {
  hood: { at: [0, 1.16, -0.62] as Vec3, keep: 0.4, pitch: -3 },
  /** where a real driver's eyes are: dash top at 60 % of the picture, hub of the steering wheel at 91 % */
  cockpit: { at: [-0.343, 1.0, 0.222] as Vec3, keep: 0.25, pitch: -1.1 },
  bumper: { at: [0, 0.48, -2.28] as Vec3, keep: 0.6, pitch: -0.5 },
};

/** Road texture as shake: degrees RMS at 100 km/h, exponent with speed */
const TEXTURE: Record<string, [number, number]> = {
  asphalt: [0.028, 1.4],
  paint: [0.028, 1.4],
  concrete: [0.032, 1.2],
  rail: [0.05, 1],
  metal: [0.08, 1],
  wood: [0.08, 0.8],
  cobble: [0.2, 0.55],
  grass: [0.35, 0.6],
  gravel: [0.35, 0.6],
  dirt: [0.3, 0.6],
  snow: [0.08, 0.5],
  water: [0.15, 0.6],
};

const CYCLE: Mode[] = ['chase', 'chaseFar', 'hood', 'cockpit', 'bumper'],
  AXLE = SPEC.wheelbase / 2,
  NOSE = -AXLE - SPEC.overhang,
  IDLE = 45;

export class GameCamera implements CameraApi {
  name = 'camera';
  fovBoost = 0;
  /** free camera state; the photo screen writes fov (vertical degrees), roll (radians) and speed (m/s) */
  photo = { pos: [0, 2, 0] as Vec3, yaw: 0, pitch: 0, roll: 0, fov: 38, speed: 6 };
  private ctx: Ctx;
  private want: Mode = 'chase';
  private shown: Mode | null = null;
  private back = false;
  private first = true;
  private pos: Vec3 = [0, 0, 0];
  private yaw = new Spring();
  private slope = new Spring();
  private pull = new Spring();
  private shift = new Spring();
  private roll = new Spring();
  private surge = new Spring();
  private swing = new Spring();
  private tight = new Spring();
  private headX = new Spring();
  private headY = new Spring();
  private headZ = new Spring();
  private headR = new Spring();
  private look = new Spring();
  private kmh = 0;
  private rate = 0;
  private y = 0;
  private vy = 0;
  private backing = 0;
  private room = 9;
  private boost = 0;
  private hits: { a: number; t: number; T: number }[] = [];
  private rough = 0;
  private beat = 0;
  private pulse = 0;
  private nod = 9;
  private rail = 9;
  private dip = { x: 0, v: 0 };
  private fall = 0;
  private flying = false;
  /** the last picture and the one a flight between views starts from, both relative to the car of their own frame */
  private was: Shot | null = null;
  private from: Shot | null = null;
  private mix = 1;
  private mixT = 0.35;
  private keys: CameraKey[] = [];
  private end: (() => void) | null = null;
  private keyT = 0;
  private resume: Mode = 'chase';
  readonly film = new Film();
  private dreaming = false;
  private off: (() => void)[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx;
  }

  get mode() {
    return this.want;
  }

  set mode(m: Mode) {
    if (m === 'photo' && this.want !== 'photo') this.enterPhoto();
    this.want = m;
    this.dreaming = false;
  }

  init() {
    const b = this.ctx.bus,
      cut = () => {
        this.first = true;
      };
    this.off.push(
      b.on('teleport', cut),
      b.on('reset', cut),
      b.on('collision', e => {
        const dv = e.impulse / this.ctx.player.mass,
          a = clamp(Math.sqrt(dv) / 3.4);
        if (dv > 0.25 && v3.dist(e.pos, this.ctx.player.pos) < 6) this.shake(a, a / 1.6);
      }),
      b.on('gear', e => {
        if (e.to > e.from && e.from > 0 && this.ctx.player.throttle > 0.6) this.nod = 0;
      }),
      b.on('surface', e => {
        if (e.to === 'rail') this.rail = 0;
      }),
    );
  }

  dispose() {
    for (const f of this.off) f();
  }

  next() {
    this.want = CYCLE[(CYCLE.indexOf(this.want) + 1) % CYCLE.length];
  }

  /** amount 0..1 is felt squared, so 0.3 is a tremble and 1 a crash */
  shake(amount: number, seconds: number) {
    if (this.hits.length < 6) this.hits.push({ a: amount, t: 0, T: Math.max(0.05, seconds) });
  }

  /** Play a camera path. Times are seconds from the start. Afterwards the previous view comes back. */
  script(path: CameraKey[], onEnd?: () => void) {
    if (this.want !== 'scripted') this.resume = this.want;
    this.keys = [...path].sort((a, b) => a.t - b.t);
    this.keyT = 0;
    this.end = onEnd ?? null;
    this.want = path.length ? 'scripted' : this.resume;
    if (!path.length) onEnd?.();
  }

  update(dt: number, real: number) {
    const { ctx } = this,
      p = ctx.player,
      cam = ctx.r.camera;
    if (ctx.mode === 'boot') return;
    if (ctx.mode === 'drive' && ctx.input.pressed('camera') && this.want !== 'scripted') this.next();
    this.daydream();
    if (v3.dist(p.pos, this.pos) > 12 + v3.len(p.vel) * 0.2) this.first = true;
    this.pos = [...p.pos];
    if (this.first) this.settle();
    if (dt > 0) this.follow(Math.min(dt, 0.05));
    const back =
      ctx.mode === 'drive' &&
      ctx.input.held('lookBack') &&
      this.want !== 'scripted' &&
      this.want !== 'photo' &&
      this.want !== 'cinematic';
    let s = this.frame(this.want, dt, real, back);
    // changing the view: a short flight between outside views, a clean cut for the rest
    if (this.shown !== this.want || back !== this.back) {
      const soft = (m: Mode | null) => m === 'chase' || m === 'chaseFar' || m === 'hood' || m === 'bumper',
        fly =
          !this.first &&
          this.was &&
          back === this.back &&
          ((soft(this.shown) && soft(this.want)) || this.shown === 'scripted');
      this.from = fly ? this.was : null;
      this.mix = fly ? 0 : 1;
      this.mixT = this.shown === 'scripted' ? 0.9 : 0.35;
      if (!fly) cam.cut = true;
      this.shown = this.want;
      this.back = back;
    }
    if (this.mix < 1 && this.from) {
      this.mix = Math.min(1, this.mix + (dt || real) / this.mixT);
      const k = smoothstep(0, 1, this.mix),
        a = this.world(this.from),
        over =
          Math.sin(Math.PI * k) * (this.want === 'hood' || this.want === 'bumper' || this.from.pos[2] < 1 ? 0.55 : 0);
      s = {
        pos: v3.add(v3.lerp(a.pos, s.pos, k), [0, over, 0]),
        dir: v3.norm(v3.lerp(a.dir, s.dir, k)),
        up: v3.norm(v3.lerp(a.up, s.up, k)),
        fov: lerp(a.fov, s.fov, k),
        near: Math.min(a.near, s.near),
      };
    }
    if (this.first) {
      cam.cut = true;
      this.first = false;
    }
    this.was = this.local(s);
    if (this.want !== 'photo') s = this.jolt(s, dt);
    cam.pos = s.pos;
    cam.target = v3.add(s.pos, v3.scale(s.dir, 10));
    cam.up = s.up;
    cam.fovY = clamp(s.fov, 3, 115) * DEG;
    cam.near = s.near;
  }

  /** Car frame that ignores roll and pitch, for blending. */
  private local(s: Shot): Shot {
    const p = this.ctx.player,
      q = quat.fromYaw(-p.yaw);
    return { ...s, pos: quat.rot(q, v3.sub(s.pos, p.pos)), dir: quat.rot(q, s.dir), up: quat.rot(q, s.up) };
  }

  private world(s: Shot): Shot {
    const p = this.ctx.player,
      q = quat.fromYaw(p.yaw);
    return { ...s, pos: v3.add(quat.rot(q, s.pos), p.pos), dir: quat.rot(q, s.dir), up: quat.rot(q, s.up) };
  }

  private settle() {
    const p = this.ctx.player;
    this.yaw.set(p.yaw);
    for (const s of [
      this.pull,
      this.shift,
      this.roll,
      this.surge,
      this.swing,
      this.tight,
      this.headX,
      this.headY,
      this.headZ,
      this.headR,
      this.look,
    ])
      s.set(0);
    this.slope.set(Math.asin(clamp(quat.rot(p.quat, [0, 0, -1])[1], -1, 1)));
    this.kmh = Math.hypot(p.vel[0], p.vel[2]) * 3.6;
    this.rate = this.vy = this.backing = this.fall = 0;
    this.y = p.pos[1];
    this.room = 9;
    this.hits = [];
    this.dip = { x: 0, v: 0 };
    this.film.take = null;
  }

  /** Nobody has touched anything for a while and the car stands: show it off. The first key brings the driving view
   *  back. */
  private daydream() {
    const { ctx } = this,
      i = ctx.input as PlayerInput,
      idle = i.idle ?? 0,
      busy = Math.abs(i.steer) + i.throttle + i.brake > 0.01 || idle < 1;
    if (this.dreaming ? busy || ctx.mode !== 'drive' : false) {
      this.want = this.resume;
      this.dreaming = false;
    } else if (
      !this.dreaming &&
      idle > IDLE &&
      !busy &&
      ctx.mode === 'drive' &&
      !ctx.missions.active &&
      Math.abs(ctx.player.speed) < 0.3 &&
      CYCLE.includes(this.want) &&
      !navigator.webdriver
    ) {
      this.resume = this.want;
      this.want = 'cinematic';
      this.dreaming = true;
    }
  }

  /** Everything that is smoothed. Advanced whatever the view, so that switching back never swings. */
  private follow(dt: number) {
    const { ctx } = this,
      p = ctx.player as Player,
      calm = ctx.settings.reduceMotion,
      tape = (p.rewinding ?? 0) > 0,
      f = quat.rot(p.quat, [0, 0, -1]),
      r = quat.rot(p.quat, [1, 0, 0]),
      a = p.accel,
      along = tape ? 0 : v3.dot(a, f) / 9.81,
      side = tape ? 0 : v3.dot(a, r) / 9.81,
      go = Math.hypot(p.vel[0], p.vel[2]),
      g = RIGS[this.want === 'chaseFar' ? 'chaseFar' : 'chase'];
    const slip =
        !tape && p.speed > 1
          ? clamp(wrapPi(Math.atan2(-p.vel[0], -p.vel[2]) - p.yaw), -50 * DEG, 50 * DEG) * smoothstep(3, 8, go)
          : 0,
      drift = smoothstep(8 * DEG, 35 * DEG, Math.abs(slip)) * Math.sign(slip),
      rate = tape ? 0 : p.angVel[1];
    this.kmh = damp(this.kmh, go * 3.6, 2.9, dt);
    this.rate = damp(this.rate, rate, 10, dt);
    const kmh = this.kmh;
    // the boom trails the body, leans toward the direction of travel in a slide, and looks into slow corners
    const lead = clamp(this.rate * lerp(0.25, 0.05, smoothstep(70, 150, kmh)), -10 * DEG, 10 * DEG),
      goal = p.yaw + 0.65 * slip + lead;
    this.yaw.x = goal + wrapPi(this.yaw.x - goal);
    this.yaw.to(goal, lerp(g.yaw[0], g.yaw[1], smoothstep(30 * DEG, 80 * DEG, Math.abs(rate))), dt);
    if (Math.abs(this.yaw.x - goal) > 25 * DEG) {
      this.yaw.x = goal + Math.sign(this.yaw.x - goal) * 25 * DEG;
      this.yaw.v = rate;
    }
    this.backing =
      p.reversing && !tape && p.speed < -2.2 ? this.backing + dt : p.reversing && p.speed < -0.4 ? this.backing : 0;
    this.swing.to(this.backing > 1.2 ? Math.PI : 0, 8, dt);
    const reach = along > 0 ? 0.3 * along : Math.max(-0.45, 0.36 * along);
    this.pull.to(reach, reach < this.pull.x ? 12 : 7, dt);
    this.shift.to(clamp(0.08 * side, -0.12, 0.12) + 0.35 * drift, 5, dt);
    this.roll.to(calm ? 0 : clamp(0.8 * side + 2.2 * drift, -3, 3) * DEG, 4, dt);
    this.surge.to(calm ? 0 : 1.5 * smoothstep(0.5, 1, along), 6, dt);
    this.boost = damp(this.boost, this.fovBoost, 5, dt);
    // height without the suspension's nervousness, but with no lag on a hill; the road's slope, not the body's pitch
    this.vy += (p.vel[1] - this.vy) * (1 - Math.exp(-7 * dt));
    this.y = p.pos[1] + clamp((this.y + this.vy * dt - p.pos[1]) * Math.exp(-12 * dt), -0.25, 0.25);
    this.slope.to(Math.asin(clamp(f[1], -1, 1)) * (p.airborne > 0.15 ? 0.3 : 1), 6, dt);
    const k = calm ? 0.35 : 1;
    this.headX.to(clamp(-0.012 * side, -0.03, 0.03) * k, 14, dt);
    this.headZ.to(clamp(0.02 * along, -0.045, 0.02) * k, 14, dt);
    this.headY.to(clamp(-0.006 * (a[1] / 9.81), -0.025, 0.025) * k, 14, dt);
    this.headR.to(calm ? 0 : clamp(-side, -2.5, 2.5) * DEG, 8, dt);
    this.look.to(
      (clamp(6 * DEG * ctx.input.steer + 0.12 * rate, -14 * DEG, 14 * DEG) + slip * 0.35) * smoothstep(1, 6, go),
      6,
      dt,
    );
  }

  /** Lens for a view at the present speed. Narrow windows get a wider picture, or the car would be cut off. */
  private lens(m: keyof typeof LENS) {
    const F =
        this.ctx.settings.fov +
        LENS[m][0] +
        LENS[m][1] * (this.ctx.settings.reduceMotion ? 0.35 : 1) * (Math.min(this.kmh, 330) / 330) ** 1.7 +
        this.surge.x +
        this.boost,
      c = this.ctx.canvas,
      k = clamp(Math.sqrt(16 / 9 / ((c?.width || 16) / (c?.height || 9))), 1, 1.25);
    return (2 * Math.atan(Math.tan((F * DEG) / 2) * k)) / DEG;
  }

  private sweep(o: Vec3, d: Vec3, max: number, r: number, cars: boolean) {
    const w = this.ctx.physics as World;
    return w.sweepBall ? w.sweepBall(o, d, max, r, cars) : max;
  }

  private frame(m: Mode, dt: number, real: number, back: boolean): Shot {
    if (m === 'photo') return this.free(real);
    if (m === 'scripted') return this.path(dt, () => this.frame(this.resume, 0, real, back));
    if (m === 'cinematic') return this.film.shot(this.ctx, dt);
    if (back) return this.rear();
    if (m === 'chase' || m === 'chaseFar') return this.boom(m, dt);
    // ---- views bolted to the car
    const { ctx } = this,
      p = ctx.player,
      L = ctx.input.look,
      E = EYES[m],
      inside = m === 'cockpit',
      eye: Vec3 = inside ? [E.at[0] + this.headX.x, E.at[1] + this.headY.x, E.at[2] + this.headZ.x] : E.at,
      level = quat.mul(quat.fromYaw(p.yaw), quat.axis([1, 0, 0], this.slope.x)),
      q = quat.slerp(level, p.quat, E.keep),
      yaw = L.x + this.look.x * (inside ? 1 : 0.25),
      pitch = clamp(L.y, -0.6, 0.6) + E.pitch * DEG;
    let pos = v3.add(p.pos, quat.rot(p.quat, eye));
    if (m === 'bumper') {
      const o = v3.add(p.pos, quat.rot(p.quat, [0, 0.52, -1.2])),
        d = v3.sub(pos, o),
        l = v3.len(d),
        n = v3.scale(d, 1 / l);
      pos = v3.mad(o, n, Math.max(0.2, this.sweep(o, n, l, 0.15, true)));
    } // retreats into the nose against a wall
    return {
      pos,
      dir: quat.rot(q, aim(yaw, pitch)),
      up: quat.rot(q, [inside ? Math.sin(this.headR.x) : 0, 1, 0]),
      fov: this.lens(m as 'hood'),
      near: inside ? 0.05 : 0.09,
    };
  }

  /** Looking back: from ahead of the nose, straight over the car. */
  private rear(): Shot {
    const p = this.ctx.player,
      q = quat.mul(quat.fromYaw(p.yaw), quat.axis([1, 0, 0], this.slope.x)),
      o = v3.add(p.pos, quat.rot(q, [0, 1.35, -1.4])),
      d = quat.rot(q, [0, 0, -1]),
      l = this.sweep(o, d, -NOSE + 3.6 - 1.4, 0.2, true),
      pos = v3.mad(o, d, l);
    return {
      pos,
      dir: v3.norm(v3.sub(v3.add(p.pos, quat.rot(q, [0, 1.0, 14])), pos)),
      up: [0, 1, 0],
      fov: this.lens('chase') + 6,
      near: 0.1,
    };
  }

  /** Outside views: a boom from a point over the rear axle. */
  private boom(m: 'chase' | 'chaseFar', dt: number): Shot {
    const p = this.ctx.player,
      L = this.ctx.input.look,
      g = RIGS[m],
      v = this.kmh,
      fast = smoothstep(0, 250, v),
      around = this.swing.x + L.x,
      c = Math.cos(around),
      yaw = this.yaw.x + around,
      tilt = 0.7 * this.slope.x * c,
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    const fwd = aim(yaw, 0),
      right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)],
      F: Vec3 = [fwd[0] * ct, st, fwd[2] * ct],
      U: Vec3 = [-fwd[0] * st, ct, -fwd[2] * st],
      o = AXLE * c,
      sh = this.shift.x * c,
      base: Vec3 = [
        p.pos[0] + Math.sin(p.yaw) * o + right[0] * sh,
        this.y - Math.sin(this.slope.x) * o,
        p.pos[2] + Math.cos(p.yaw) * o + right[2] * sh,
      ];
    const dist =
        lerp(g.dist[0], g.dist[1], smoothstep(60, 180, v)) +
        (g.dist[2] - g.dist[1]) * smoothstep(180, 280, v) +
        this.pull.x,
      height = lerp(g.height[0], g.height[1], fast),
      P = v3.mad(base, U, 1.25),
      out = (e: number): Vec3 => {
        const a = Math.cos(e),
          b = Math.sin(e);
        return [-F[0] * a + U[0] * b, -F[1] * a + U[1] * b, -F[2] * a + U[2] * b];
      };
    // when something stands close behind, the boom swings up and over the car instead of diving into the boot
    const e0 = Math.atan2(height - 1.25, dist) + clamp(-L.y, -0.14, 0.9),
      l0 = Math.hypot(height - 1.25, dist),
      n0 = out(e0),
      f0 = this.sweep(P, n0, l0, 0.28, true);
    if (dt > 0 && this.tight.to(1 - smoothstep(1.5, 2.7, f0), f0 < 2.7 ? 14 : 3, dt) < 0) this.tight.set(0);
    const T = Math.min(1, this.tight.x),
      e = lerp(e0, Math.max(e0, 58 * DEG), T),
      len = lerp(l0, 2.9, T),
      n = T > 0.01 ? out(e) : n0;
    // in at once, out slowly; a wider feeler starts the move before the lens itself has to jump
    const hard = Math.min(len, T > 0.01 ? this.sweep(P, n, len, 0.28, true) : f0),
      wide = Math.min(hard, this.sweep(P, n, len, 0.62, false));
    if (dt > 0) this.room = wide < this.room ? damp(this.room, wide, 13, dt) : Math.min(wide, this.room + 2.5 * dt);
    const l = Math.max(0.5, Math.min(hard, this.room));
    const pos = v3.mad(P, n, l),
      close = 1 - smoothstep(2.2, 3, l),
      look = lerp(lerp(g.aim[0], g.aim[1], fast), 0.6, T),
      at = v3.mad(v3.mad(base, F, look), U, 1),
      dir = v3.norm(v3.sub(at, pos)),
      lean = Math.sin(this.roll.x * c);
    return { pos, dir, up: [right[0] * lean, 1, right[2] * lean], fov: this.lens(m) + 4 * close, near: 0.12 };
  }

  /** What the body feels: road texture, rails, gear changes, landings, impacts. */
  private jolt(s: Shot, dt: number): Shot {
    const { ctx } = this,
      p = ctx.player,
      set = ctx.settings,
      calm = set.reduceMotion,
      k = set.shake * (calm ? 0.35 : 1),
      film = this.want === 'cinematic' || this.want === 'scripted',
      inside = this.want === 'cockpit' || this.want === 'hood' || this.want === 'bumper',
      v = Math.abs(p.speed) * 3.6;
    let trauma = 0;
    for (const h of this.hits) {
      h.t += dt;
      trauma += h.a * Math.max(0, 1 - h.t / h.T);
    }
    this.hits = this.hits.filter(h => h.t < h.T);
    trauma = clamp(trauma, 0, calm ? 0.3 : 1);
    this.nod += dt;
    this.rail += dt;
    if (p.airborne > 0.05) {
      this.flying = true;
      this.fall = -p.vel[1];
    } else if (this.flying) {
      this.flying = false;
      const hit = Math.max(0, this.fall);
      this.dip.v = -hit;
      if (hit > 1.2) this.shake(clamp(hit / 8, 0.2, 0.7), 0.35);
    }
    for (let left = dt; left > 1e-5; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240),
        d = this.dip;
      d.v += (-196 * d.x - 15.4 * d.v) * h;
      d.x += d.v * h;
    } // 14 rad/s, damping 0.55
    if (dt <= 0 || k <= 0) return s;
    let road = 0;
    for (const w of p.wheels)
      if (w.contact) {
        const [a, b] = TEXTURE[w.tag] ?? TEXTURE.asphalt;
        road = Math.max(road, a * (v / 100) ** b);
      }
    this.rough = damp(
      this.rough,
      road + 0.05 * clamp((v - 120) / 80, 0, 2.5) * (this.want === 'bumper' ? 1.5 : 1),
      10,
      dt,
    );
    this.beat += dt * clamp(v / 7.9, 6, 16);
    this.pulse += dt * lerp(9, 15, trauma);
    const R = film ? 0 : this.rough / 0.44,
      T = trauma * trauma,
      a = this.beat,
      b = this.pulse,
      up = film ? 0 : this.nod < 0.12 ? Math.sin((Math.PI * this.nod) / 0.12) : 0,
      tick = film || this.rail > 0.05 ? 0 : Math.sin((Math.PI * this.rail) / 0.05) * Math.min(1, v / 60);
    const pitch =
        (R * noise(a, 1) +
          1.6 * T * noise(b, 4) -
          0.25 * up +
          0.15 * tick -
          (film ? 0 : 0.6 * smoothstep(0.2, 0.45, -this.pull.x))) *
        k *
        DEG,
      yaw = (0.6 * R * noise(a, 2) + 1.2 * T * noise(b, 5)) * k * DEG,
      roll = calm ? 0 : (0.3 * R * noise(a, 3) + 1.0 * T * noise(b, 6)) * k * DEG,
      right = v3.norm(v3.cross(s.dir, s.up)),
      sink = film ? 0 : this.dip.x * k * (inside ? 0.35 : 1);
    return {
      ...s,
      pos: v3.add(s.pos, v3.add(v3.scale(s.dir, inside ? 0 : 0.06 * up * k), [0, sink, 0])),
      dir: v3.norm(v3.add(s.dir, v3.add(v3.scale(s.up, pitch), v3.scale(right, -yaw)))),
      up: v3.add(s.up, v3.scale(right, roll)),
    };
  }

  // ---------------------------------------------------------------- free camera
  private enterPhoto() {
    const c = this.ctx.r.camera,
      f = c.fwd,
      P = this.photo;
    P.pos = [...c.pos];
    P.yaw = Math.atan2(-f[0], -f[2]);
    P.pitch = Math.asin(clamp(f[1], -1, 1));
    P.roll = 0;
    P.fov = c.fovY / DEG;
  }

  /** WASD or left stick to move, E and Q or the shift buttons up and down, drag or right stick to look, Space for
   *  speed. Stays within 60 m of the car and outside walls. */
  private free(real: number): Shot {
    const P = this.photo,
      I = this.ctx.input as PlayerInput,
      d = I.takeDrag?.() ?? { x: 0, y: 0 },
      k = P.fov / 60,
      m = I.stroll?.() ?? { x: 0, y: 0, z: 0, fast: false };
    P.yaw += d.x * k;
    P.pitch = clamp(P.pitch + d.y * k, -1.5, 1.5);
    const f = aim(P.yaw, P.pitch),
      r: Vec3 = [Math.cos(P.yaw), 0, -Math.sin(P.yaw)],
      sp = P.speed * real * (m.fast ? 3 : 1),
      go: Vec3 = [(r[0] * m.x + f[0] * m.z) * sp, (f[1] * m.z + m.y) * sp, (r[2] * m.x + f[2] * m.z) * sp];
    if (v3.len(go) > 1e-6) {
      for (const i of [1, 0, 2]) {
        const l = Math.abs(go[i]),
          d: Vec3 = [0, 0, 0];
        d[i] = Math.sign(go[i]);
        if (l > 0) P.pos[i] += d[i] * clamp(this.sweep(P.pos, d, l + 0.02, 0.13, false) - 0.02, 0, l);
      } // one axis after the other, so it slides along walls and roads instead of sticking to them
      const c = this.ctx.player.pos,
        off = v3.sub(P.pos, c),
        D = v3.len(off);
      if (D > 60) P.pos = v3.mad(c, off, 60 / D);
      P.pos[1] = clamp(P.pos[1], this.ctx.city.ground(P.pos[0], P.pos[2], P.pos[1]).y + 0.15, c[1] + 40);
    }
    const u = v3.norm(v3.cross(r, f));
    return {
      pos: [...P.pos],
      dir: f,
      up: v3.add(v3.scale(u, Math.cos(P.roll)), v3.scale(r, Math.sin(P.roll))),
      fov: P.fov,
      near: 0.1,
    };
  }

  // ---------------------------------------------------------------- scripted path
  private path(dt: number, after: () => Shot): Shot {
    const K = this.keys,
      n = K.length,
      p = this.ctx.player;
    if (dt > 0) this.keyT += dt;
    const T = this.keyT,
      get = (k: CameraKey, w: 'pos' | 'target'): Vec3 => (k.local ? v3.add(p.pos, quat.rot(p.quat, k[w])) : k[w]);
    if (!n || T >= K[n - 1].t) {
      const e = this.end;
      this.end = null;
      this.want = this.resume;
      this.shown = 'scripted';
      e?.();
      if (this.want !== 'scripted') return after();
    }
    let i = 0;
    while (i < n - 2 && T >= K[i + 1].t) i++;
    const a = K[i],
      b = K[Math.min(n - 1, i + 1)],
      u = clamp((T - a.t) / Math.max(1e-3, b.t - a.t)),
      smooth = b.ease !== 'linear',
      k = smooth && n === 2 ? smoothstep(0, 1, u) : u,
      own = this.lens('chase');
    // Catmull-Rom through the keys, so a path with several keys flows instead of stopping at each
    const z = K[Math.max(0, i - 1)],
      c = K[Math.min(n - 1, i + 2)],
      curve = (w: 'pos' | 'target'): Vec3 => {
        const P0 = get(z, w),
          P1 = get(a, w),
          P2 = get(b, w),
          P3 = get(c, w);
        if (!smooth || n === 2) return v3.lerp(P1, P2, k);
        const k2 = k * k,
          k3 = k2 * k;
        return [0, 1, 2].map(
          j =>
            0.5 *
            (2 * P1[j] +
              (P2[j] - P0[j]) * k +
              (2 * P0[j] - 5 * P1[j] + 4 * P2[j] - P3[j]) * k2 +
              (3 * P1[j] - P0[j] - 3 * P2[j] + P3[j]) * k3),
        ) as Vec3;
      };
    const pos = curve('pos'),
      target = curve('target');
    return {
      pos,
      dir: v3.norm(v3.sub(target, pos)),
      up: [0, 1, 0],
      fov: lerp(a.fov ?? own, b.fov ?? own, smoothstep(0, 1, u)),
      near: 0.12,
    };
  }
}

export const createCamera = (ctx: Ctx) => new GameCamera(ctx);
