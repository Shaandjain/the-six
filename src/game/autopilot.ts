/** Drives the player's car along a route through the normal input values, so it experiences the same physics as a
 *  human. Used by automated playtests (?bot=...), mission tests and the camera flights behind the title screen. */
import type { Action, Ctx } from './api';
import type { Vec3 } from '../core/math';
import type { Missions } from './missions';
import { Driver } from './missions/parts_cars';
import { Path } from './missions/run_route';

export interface PilotOptions {
  /** hard cap, m/s */
  cap?: number;
  /** another cap for some of the way, by the share of the path that is driven (0..1) */
  caps?: (share: number) => number;
  /** lateral acceleration the driver is willing to use, m/s^2 */
  lateral?: number;
  /** m/s^2 */
  braking?: number;
  /** stop behind cars */
  polite?: boolean;
  /** stop at red lights */
  reds?: boolean;
  /** keep every acceleration below this many g */
  gentle?: number;
  /** do not slow down for the end of the path */
  through?: boolean;
  /** some of it is driven already: metres to go */
  togo?: number;
}

const DEFAULTS = { cap: 22, lateral: 6, braking: 6, polite: true, reds: false, gentle: 9, through: false };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Autopilot {
  /** route points and the target speed at each of them */
  pts: Vec3[] = [];
  private v: number[] = [];
  private s: number[] = [];
  private i = 0;
  private o: PilotOptions & typeof DEFAULTS = DEFAULTS;
  private stuck = 0;
  private back = 0;
  done = true;
  /** metres left */
  left = 0;
  /** lateral error now, m */
  error = 0;
  steer = 0;
  throttle = 0;
  brake = 0;
  /** metres to the right of the path it should drive now, and a speed limit for now: for whoever looks at the others */
  aside = 0;
  limit = 1e9;
  /** the speed it has planned for this place */
  wish = 0;
  /** a red light holds it, now or soon */
  waits = false;
  constructor(private ctx: Ctx) {}

  /** Follow the road network to a point. False when there is no route. */
  to(goal: Vec3, o: PilotOptions = {}): boolean {
    const r = this.ctx.city.route(this.ctx.player.pos, goal);
    if (!r || r.pts.length < 6) return false;
    this.follow(r.pts, o);
    return true;
  }

  /** Follow xyz triplets. */
  follow(raw: ArrayLike<number>, o: PilotOptions = {}) {
    this.o = { ...DEFAULTS, ...o };
    const G = this.o.gentle * 9.81;
    this.o.lateral = Math.min(this.o.lateral, G * 0.62);
    this.o.braking = Math.min(this.o.braking, G * 0.5);
    // resample to 2 m, then relax corners so that the path is drivable instead of a polyline through intersection
    // centres
    let P: Vec3[] = [];
    for (let k = 0; k + 5 < raw.length; k += 3) {
      const a: Vec3 = [raw[k], raw[k + 1], raw[k + 2]],
        b: Vec3 = [raw[k + 3], raw[k + 4], raw[k + 5]],
        L = Math.hypot(b[0] - a[0], b[2] - a[2]),
        n = Math.max(1, Math.round(L / 2));
      for (let j = 0; j < n; j++)
        P.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, a[2] + ((b[2] - a[2]) * j) / n]);
    }
    P.push([raw[raw.length - 3], raw[raw.length - 2], raw[raw.length - 1]]);
    for (let it = 0; it < 14; it++)
      P = P.map((p, i) =>
        i && i < P.length - 1 ? ([0, 1, 2].map(c => p[c] * 0.5 + (P[i - 1][c] + P[i + 1][c]) * 0.25) as Vec3) : p,
      );
    const N = P.length;
    this.pts = P;
    this.s = new Array(N).fill(0);
    for (let i = 1; i < N; i++) this.s[i] = this.s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]);
    this.v = P.map((_, i) => {
      const a = P[Math.max(0, i - 3)],
        b = P[i],
        c = P[Math.min(N - 1, i + 3)],
        d = Math.abs(wrap(Math.atan2(c[0] - b[0], c[2] - b[2]) - Math.atan2(b[0] - a[0], b[2] - a[2]))),
        len = Math.max(1, Math.hypot(c[0] - a[0], c[2] - a[2]) / 2);
      return Math.min(
        this.o.caps?.(this.s[i] / this.s[N - 1]) ?? this.o.cap,
        Math.sqrt(this.o.lateral / Math.max(1e-4, d / len)),
      );
    });
    this.v[N - 1] = this.o.through ? this.o.cap : 0;
    for (let i = N - 2; i >= 0; i--)
      this.v[i] = Math.min(this.v[i], Math.sqrt(this.v[i + 1] ** 2 + 2 * this.o.braking * (this.s[i + 1] - this.s[i])));
    this.i = this.o.togo === undefined ? 0 : this.seek(this.o.togo);
    this.done = false;
    this.stuck = this.back = 0;
    this.left = this.s[N - 1] - this.s[this.i];
  }

  /** Where the car is on a path that may cross itself: near it, and about as far from the end as the line on the map
   *  says. */
  private seek(togo: number) {
    const p = this.ctx.player.pos,
      E = this.s[this.s.length - 1];
    let b = 0,
      bc = 1e9;
    this.pts.forEach((q, i) => {
      const c = Math.hypot(q[0] - p[0], q[2] - p[2]) + 0.02 * Math.abs(E - this.s[i] - togo);
      if (c < bc) {
        bc = c;
        b = i;
      }
    });
    return b;
  }

  stop() {
    this.done = true;
    this.steer = this.throttle = 0;
    this.brake = 1;
  }

  /** back out for a moment, to get round whoever stands in front */
  retreat() {
    this.back = 1.6;
    this.stuck = 0;
  }

  get backing() {
    return this.back > 0;
  }

  /** The brake held at a standstill is the reverse gear, so the foot gets lighter before the car stands; and a car that
   *  rolls backwards is stopped with the throttle. */
  soften() {
    const v = this.ctx.player.speed;
    if (this.back > 0) return;
    if (v < 0.7) this.brake = Math.min(this.brake, 0.25);
    if (v < -0.2) {
      this.brake = 0;
      this.throttle = Math.max(this.throttle, 0.25);
    }
  }

  update(dt: number) {
    this.think(dt);
    this.soften();
  }

  private think(dt: number) {
    const p = this.ctx.player,
      P = this.pts,
      N = P.length;
    if (this.done || N < 2) {
      this.throttle = 0;
      this.brake = Math.abs(p.speed) > 0.3 ? Math.min(1, 0.4 + Math.abs(p.speed) * 0.1) : 0;
      return;
    }
    let best = this.i,
      bd = 1e9;
    for (let k = Math.max(0, this.i - 3); k < Math.min(N, this.i + 40); k++) {
      const d = Math.hypot(P[k][0] - p.pos[0], P[k][2] - p.pos[2]);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    this.i = best;
    const u = P[Math.max(0, best - 1)],
      w = P[Math.min(N - 1, best + 1)],
      ul = Math.hypot(w[0] - u[0], w[2] - u[2]) || 1,
      here =
        this.s[best] +
        Math.max(
          -2,
          Math.min(2, ((p.pos[0] - P[best][0]) * (w[0] - u[0]) + (p.pos[2] - P[best][2]) * (w[2] - u[2])) / ul),
        );
    this.left = Math.max(0, this.s[N - 1] - here);
    if (this.o.through ? this.left < 1 : this.left < 0.4 || (this.left < 2.5 && Math.abs(p.speed) < 0.4)) {
      this.stop();
      return;
    }
    const look = 4.5 + Math.abs(p.speed) * 0.42;
    let k = best;
    while (k < N - 1 && this.s[k] - this.s[best] < look) k++;
    const m = P[Math.max(0, k - 1)],
      n = P[Math.min(N - 1, k + 1)],
      ml = Math.hypot(n[0] - m[0], n[2] - m[2]) || 1,
      ox = (-(n[2] - m[2]) / ml) * this.aside,
      oz = ((n[0] - m[0]) / ml) * this.aside;
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw),
      dx = P[k][0] + ox - p.pos[0],
      dz = P[k][2] + oz - p.pos[2],
      ang = wrap(Math.atan2(-dx, -dz) - p.yaw);
    this.error = (P[best][0] - p.pos[0]) * -fz + (P[best][2] - p.pos[2]) * fx + this.aside;
    // pure pursuit: road wheel angle for the arc through the look-ahead point
    const bend = (2 * Math.sin(ang)) / Math.max(3, Math.hypot(dx, dz)),
      law = (p as { steerFor?: (k: number) => number }).steerFor;
    this.steer = Math.max(-1, Math.min(1, law ? law.call(p, bend) : Math.atan(p.dims.wheelbase * bend) / 0.5));
    // the speed planned for this spot, and the braking planned with it: the pedal is pressed for the slope, not only
    // for the error
    const plan = (s: number) => {
        let i = Math.min(best, N - 2);
        while (i > 0 && this.s[i] > s) i--;
        while (i < N - 2 && this.s[i + 1] < s) i++;
        const t = Math.max(0, Math.min(1, (s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i])));
        return this.v[i] + (this.v[i + 1] - this.v[i]) * t;
      },
      s0 = here + Math.abs(p.speed) * 0.1,
      v0 = plan(s0),
      v1 = plan(s0 + 3);
    this.wish = v0;
    let want = Math.min(v0, this.limit),
      slope = Math.max(0, (v0 * v0 - v1 * v1) / 6);
    if (!this.o.through && this.left < 12)
      slope = Math.max(
        slope,
        Math.min(this.o.braking * 1.2, (p.speed * p.speed) / (2 * Math.max(0.5, this.left - 0.2))),
      );
    if (this.o.polite) want = Math.min(want, this.obstacle(fx, fz));
    const line = this.o.reds ? this.red() : 1e9;
    this.waits = line < want;
    want = Math.min(want, line);
    const e = want - p.speed,
      slow = slope > 0.4 && e < 1;
    let gas = slow ? 0 : Math.max(0, Math.min(1, e * 0.28 + (want > 1 ? 0.06 : 0))),
      stop = Math.max(0, Math.min(1, slow ? slope / 11.5 - e * 0.12 : -e * 0.22 - 0.06));
    if (want < 0.3 && this.left > 12) {
      gas = 0;
      stop = Math.max(stop, 0.4);
    }
    // somebody is holding a cup: the pedals follow the acceleration that is felt, not the speed that is wanted
    if (this.o.gentle < 2) {
      const a = (p.accel[0] * fx + p.accel[2] * fz) / 9.81,
        side = (p.accel[0] * -fz + p.accel[2] * fx) / 9.81,
        room = Math.sqrt(Math.max(0, (this.o.gentle * 0.72) ** 2 - side * side)),
        r = dt * 2.2;
      gas = Math.min(gas, Math.max(0, this.throttle + (room - a) * r));
      stop = Math.min(stop, Math.max(0.02, this.brake + (room + a) * r));
      if (Math.abs(p.speed) < 0.5 && this.left < 2.5) stop = 0.15;
    }
    this.throttle = gas;
    this.brake = stop;
    // wedged against something: back out for a moment with the wheels the other way
    if (want > 2 && Math.abs(p.speed) < 0.6) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2.5) {
      this.back = 1.6;
      this.stuck = 0;
    }
    if (this.back > 0) {
      this.back -= dt;
      this.steer = -this.steer;
      this.throttle = 0;
      this.brake = 0.7;
    }
  }

  /** speed that still stops at the next red or yellow light */
  private red(): number {
    const p = this.ctx.player,
      h = this.ctx.city.nearestLane(p.pos[0], p.pos[2], p.pos[1], p.yaw, 6);
    if (!h || h.lane.signal < 0 || h.lane.stop < 0) return 1e9;
    const d = h.lane.length - h.s - h.lane.stop - p.dims.length / 2 - 0.5,
      b = this.o.braking * 0.8;
    const s = this.ctx.city.signalState(h.lane.signal, h.lane.group);
    return s === 2 || d < -1 || (s === 1 && d < (p.speed * p.speed) / (2 * b))
      ? 1e9
      : Math.sqrt(Math.max(0, 2 * b * d));
  }

  private obstacle(fx: number, fz: number): number {
    const p = this.ctx.player;
    let v = 1e9;
    for (const a of this.ctx.traffic.near(p.pos, 45)) {
      const dx = a.pos[0] - p.pos[0],
        dz = a.pos[2] - p.pos[2],
        ah = dx * fx + dz * fz,
        side = Math.abs(-dx * fz + dz * fx);
      if (ah > 0 && side < 1.1 + a.half[0] && Math.abs(a.pos[1] - p.pos[1]) < 3) {
        const gap = ah - 2.3 - a.half[2] - 3,
          along = a.vel[0] * fx + a.vel[2] * fz;
        v = Math.min(v, Math.max(0, along) + Math.max(0, gap) * 0.7);
      }
    }
    return v;
  }
}

/** Looks at the others for a pilot: which lane has room, and how fast that can be driven. The same eyes the rivals have
 *  (Driver.decide). `line.lane` is where it wants to be, metres to the right of the path. */
export class Eyes {
  readonly line: Driver;
  private held = 0;
  private wedged = 0;

  /** `s`: metres along the path where the car is now */
  constructor(
    private ctx: Ctx,
    private car: Autopilot,
    path: Path,
    s = 0,
  ) {
    const D = (this.line = new Driver(path, { cap: 99, lateral: 60, braking: 9 }));
    D.rooms = (ctx.missions as Missions).streets.beside(path);
    D.space = 5.5;
    D.s = s;
  }

  /** Sets the pilot's `aside` and `limit`. `go` is false on the grid, where nobody loses his patience. Neither does he
   *  at a red light. */
  look(dt: number, go = true) {
    go &&= !this.car.waits;
    const D = this.line,
      p = this.ctx.player,
      f = D.path.find(p.pos[0], p.pos[2], D.s, 30, 60),
      a = D.path.at(f.s),
      y = D.path.yaw(f.s, 6),
      [w, h, l] = [p.dims.width / 2, p.dims.height / 2, p.dims.length / 2];
    D.s = f.s;
    D.right = (p.pos[0] - a[0]) * Math.cos(y) - (p.pos[2] - a[2]) * Math.sin(y);
    D.v = Math.max(0, p.speed);
    const [lane, v] = D.decide([...this.ctx.traffic.near(p.pos, 90)], [w, h, l], go ? dt : 0),
      step = Math.min(2.6, 0.5 + D.v * 0.15) * dt;
    this.car.aside += Math.max(-step, Math.min(step, lane - this.car.aside));
    this.car.limit = v;
    // held up on a street with one lane: out into the other one, when nobody comes
    this.held = go && v < this.car.wish - 2.5 ? this.held + dt : Math.max(0, this.held - dt);
    if (this.held > 2.5 && D.around <= 0 && !this.oncoming(170)) {
      this.held = 0;
      D.around = 6;
    }
    if (go && D.around > 0 && D.v < 0.4 && !this.car.backing) {
      if ((this.wedged += dt) > 1.6) {
        this.wedged = 0;
        D.around = 7;
        this.car.retreat();
      }
    } else this.wedged = 0;
  }

  private oncoming(within: number): boolean {
    const p = this.ctx.player,
      x = -Math.sin(p.yaw),
      z = -Math.cos(p.yaw);
    return this.ctx.traffic.near(p.pos, within).some(o => {
      const dx = o.pos[0] - p.pos[0],
        dz = o.pos[2] - p.pos[2];
      return dx * x + dz * z > 0 && Math.abs(dz * x - dx * z) < 9 && o.vel[0] * x + o.vel[2] * z < -3;
    });
  }
}

/** Route all driving input through a pilot until the returned function is called. */
export function engage(ctx: Ctx, pilot: Autopilot): () => void {
  const orig = ctx.input.update?.bind(ctx.input),
    input = ctx.input;
  input.update = (dt, real) => {
    orig?.(dt, real);
    pilot.update(dt);
    input.steer = pilot.steer;
    input.throttle = pilot.throttle;
    input.brake = pilot.brake;
    input.handbrake = 0;
  };
  return () => {
    input.update = orig;
  };
}

/** How a mission is driven: a first try that keeps out of trouble, somebody who knows the way, and a clean fast run. */
export const STYLES = {
  careful: { cap: 21.5, lateral: 5, braking: 5, highway: 33 },
  quick: { cap: 30, lateral: 7.5, braking: 7.5, highway: 50 },
  fast: { cap: 44, lateral: 10, braking: 10, highway: 68 },
} as const;

/** Plays a mission: follows the mission's own line on real lanes, stops where it has to stop, waits when told to wait,
 *  presses the key the prompt asks for, and heeds what the mission advises (speed cap, comfort limit). Whatever a
 *  mission needs beyond that belongs into its `advice`, so every mission stays playable by script. In races, trials and
 *  showcases it uses the expressway, and in races it goes round the others (Eyes). */
export class MissionPilot {
  readonly car: Autopilot;
  /** key held down now */
  key: Action | null = null;
  fresh = false;
  private plan: unknown = null;
  private cap = 0;
  private g = 0;
  private grip = 0;
  private lag = 0;
  private idle = 0;
  private eyes: Eyes | null = null;

  constructor(
    private ctx: Ctx,
    public style: keyof typeof STYLES = 'careful',
    private o: PilotOptions = {},
  ) {
    this.car = new Autopilot(ctx);
  }

  update(dt: number) {
    const M = this.ctx.missions as Missions,
      run = M.run,
      a = run?.advice,
      was = this.key;
    this.key = null;
    if (!run || run.result || !run.goal || !M.gps.plan || a?.wait) {
      this.plan = null;
      this.car.stop();
      this.car.update(dt);
      this.car.brake = Math.abs(this.ctx.player.speed) > 0.2 ? ((a?.g ?? 9) < 1 ? 0.25 : 0.5) : 0;
      this.car.soften();
    } else {
      // rain and snow take grip away, and somebody who knows the way knows that
      const w = this.ctx.r.env.weather,
        grip = (1 - 0.35 * w.wetness) * (1 - 0.62 * w.snow),
        s = STYLES[this.style],
        cap = Math.min(s.cap, a?.cap ?? 99),
        g = a?.g ?? 9;
      if (
        this.plan !== M.gps.plan ||
        Math.abs(cap - this.cap) > 0.4 ||
        g !== this.g ||
        Math.abs(grip - this.grip) > 0.04
      ) {
        this.plan = M.gps.plan;
        this.cap = cap;
        this.g = g;
        this.grip = grip;
        const S = M.streets,
          kind = run.def.kind,
          race = kind === 'race',
          fast = race || kind === 'trial' || kind === 'showcase' ? S.expressway(M.gps.plan) : null,
          pts = S.lanePath(M.gps.plan, { side: run.goal.stop ? 0 : 0.6 });
        this.car.follow(pts, {
          cap,
          caps: fast ? u => (fast(u) ? Math.min(s.highway, a?.cap ?? 99) : cap) : undefined,
          lateral: s.lateral * grip,
          braking: s.braking * grip,
          gentle: g,
          through: !run.goal.stop,
          reds: a?.reds,
          polite: !race,
          togo: M.gps.left,
          ...this.o,
        });
        this.eyes = null;
        this.car.aside = 0;
        this.car.limit = 1e9;
        if (race) {
          const path = new Path(pts);
          this.eyes = new Eyes(this.ctx, this.car, path, Math.max(0, path.length - this.car.left));
        }
      }
      this.eyes?.look(dt, M.hold === 'none');
      this.car.update(dt);
      this.idle = this.car.done && Math.abs(this.ctx.player.speed) < 0.3 ? this.idle + dt : 0;
      if (this.idle > 2) {
        this.idle = 0;
        this.plan = null;
        M.gps.renew();
      } // rolled past it: once around the block
    }
    // a finger that needs a moment to find the key
    if (a?.press && (this.lag += dt) > 0.35) this.key = a.press;
    else if (!a?.press) this.lag = 0;
    this.fresh = this.key !== null && was === null;
  }
}

/** Let a mission pilot play until the returned function is called. */
export function engageMission(ctx: Ctx, pilot: MissionPilot): () => void {
  const I = ctx.input,
    orig = { update: I.update?.bind(I), pressed: I.pressed.bind(I), held: I.held.bind(I) };
  I.update = (dt, real) => {
    orig.update?.(dt, real);
    if (dt > 0) pilot.update(dt);
    if (ctx.player.control > 0 && (ctx.missions as Missions).hold === 'none') {
      I.steer = pilot.car.steer;
      I.throttle = pilot.car.throttle;
      I.brake = pilot.car.brake;
      I.handbrake = 0;
    }
  };
  I.pressed = a => orig.pressed(a) || (a === pilot.key && pilot.fresh);
  I.held = a => orig.held(a) || a === pilot.key;
  return () => {
    I.update = orig.update;
    I.pressed = orig.pressed;
    I.held = orig.held;
  };
}
