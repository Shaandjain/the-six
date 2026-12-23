/** Vehicles that belong to a mission: a streetcar with a timetable, a pace car that waits for you, rivals who make
 *  mistakes, a ghost of your best run. Actor draws one vehicle and gives it a body; Timetable, Driver and Ghost decide
 *  where it is. Traffic learns about it through ctx.traffic.adopt() where that exists. */
import type { Ctx, MissionCourse, MissionRun, TrafficAgent, VehicleBody } from '../api';
import type { Quat, Vec3 } from '../../core/math';
import { quat } from '../../core/math';
import type { Renderer } from '../../render/renderer';
import {
  installVehicleModels,
  moduleSpans,
  pickModel,
  VEHICLE_SPECS,
  type VehicleModels,
  type VehiclePose,
  type VehicleSpec,
  type VehicleState,
  type VehicleVisual,
} from '../../traffic/models';
import { MAT } from '../../materials/table';
import { headingTo, Path } from './run_route';
import { clamp, damp, seeded, smoothstep, wrapPi } from './run_math';
import { typeOf } from './parts_world';

let loading: Promise<unknown> | null = null,
  serial = 0;

/** The one set of vehicle meshes of this page: traffic loads it, a page without traffic gets it here. null until it has
 *  arrived. */
function models(r: Renderer): VehicleModels | null {
  if (!r.instances) return null;
  if (r.modules.vehicles) return r.modules.vehicles;
  loading ??= installVehicleModels(r)
    .then(v => {
      r.modules.vehicles = v;
    })
    .catch(e => console.warn('[missions] no vehicle models', e));
  return null;
}

/** what the traffic module may offer: it then keeps its distance, reports near misses and obeys the doors of vehicles
 *  that others move */
type Adopts = { adopt?(a: TrafficAgent): () => void };

// ---------------------------------------------------------------- one vehicle
export interface ActorOptions {
  /** model or agent kind of src/traffic/models.ts */
  kind: string;
  seed?: number;
  /** 0xRRGGBB */
  color?: number;
  /** destination blind, index into the model's signs */
  sign?: number;
  route?: string;
}

export class Actor {
  readonly spec: VehicleSpec;
  readonly spans: [number, number][];
  readonly agent: TrafficAgent;
  pos: Vec3 = [0, -200, 0];
  yaw = 0;
  speed = 0;
  /** struck by the player: the physics world has it, for this many more seconds */
  loose = 0;
  state: VehicleState = { wheelSpin: 0, steer: 0, brake: false, reverse: false, indicator: 0, head: 1 };
  private visual: VehicleVisual | null = null;
  private bodies: VehicleBody[] = [];
  private poses: VehiclePose[];
  private model: string;
  private leave: (() => void) | null;
  private near = { d: 99, on: false };
  private spin = 0;
  private slow = 0;
  private yaw0 = 0;

  constructor(
    readonly ctx: Ctx,
    private o: ActorOptions,
  ) {
    this.model = pickModel(o.kind, o.seed ?? 1);
    this.spec = VEHICLE_SPECS[this.model];
    this.spans = moduleSpans(this.spec);
    this.poses = this.spans.map(() => ({ pos: [0, -200, 0], q: [0, 0, 0, 1] }));
    const kind = this.spec.kind as TrafficAgent['kind'];
    this.agent = {
      id: 90000 + ++serial,
      kind,
      pos: this.pos,
      vel: [0, 0, 0],
      yaw: 0,
      half: this.spec.half,
      braking: false,
      doors: false,
      indicator: 0,
      route: o.route,
    };
    this.leave = (ctx.traffic as Adopts).adopt?.(this.agent) ?? null;
  }

  get length() {
    return this.spec.half[2] * 2;
  }

  /** On a line, front bumper at `s`: every module of a streetcar finds its own place on the rails. */
  along(path: Path, s: number, right: number, speed: number, dt: number) {
    const at = (d: number): Vec3 => {
      const p = path.at(d),
        y = path.yaw(d, 2.5);
      return d < 0
        ? [p[0] + Math.sin(y) * -d, p[1], p[2] + Math.cos(y) * -d]
        : [p[0] + Math.cos(y) * right, p[1], p[2] - Math.sin(y) * right];
    };
    this.spans.forEach(([a, b], i) => {
      const F = at(s - a),
        B = at(s - b),
        yaw = headingTo(B, F),
        pitch = Math.atan2(F[1] - B[1], Math.hypot(F[0] - B[0], F[2] - B[2])),
        P = this.poses[i];
      P.pos = [(F[0] + B[0]) / 2, (F[1] + B[1]) / 2, (F[2] + B[2]) / 2];
      P.q = quat.mul(quat.fromYaw(yaw), quat.axis([1, 0, 0], pitch));
      if (i === 0) this.yaw0 = yaw;
    });
    this.settle(speed, dt);
  }

  /** a rigid vehicle anywhere */
  place(pos: Vec3, yaw: number, speed: number, dt: number, q: Quat = quat.fromYaw(yaw)) {
    this.poses[0].pos = [...pos];
    this.poses[0].q = q;
    this.yaw0 = yaw;
    this.settle(speed, dt);
  }

  private settle(speed: number, dt: number) {
    const { ctx, spec } = this,
      mid = this.poses[this.poses.length >> 1],
      n = this.spans.length,
      yaw = n > 1 ? headingTo(this.poses[n - 1].pos, this.poses[0].pos) : this.yaw0,
      turn = dt > 0 ? wrapPi(this.yaw0 - this.yaw) / dt : 0,
      rigid = n === 1;
    this.pos = [...mid.pos];
    this.slow = damp(this.slow, dt > 0 ? (speed - this.speed) / dt : 0, 6, dt);
    this.speed = speed;
    this.yaw = rigid ? this.yaw0 : yaw;
    this.spin += (speed * dt) / spec.wheelRadius;
    const st = this.state;
    st.wheelSpin = this.spin;
    st.brake = this.slow < -0.6 || Math.abs(speed) < 0.2;
    if (rigid)
      st.steer = damp(st.steer, clamp(Math.atan2(turn * spec.wheelbase, Math.max(3, speed)), -0.6, 0.6), 8, dt);
    st.head = ctx.r.env.hour < 7.6 || ctx.r.env.hour > 17 ? 1 : 0;
    if (rigid) {
      st.pitch = clamp(this.slow * 0.006, -0.03, 0.03);
      st.roll = clamp(-turn * speed * 0.004, -0.04, 0.04);
    }
    const a = this.agent;
    a.pos = this.pos;
    a.yaw = this.yaw;
    a.vel = [-Math.sin(this.yaw0) * speed, 0, -Math.cos(this.yaw0) * speed];
    a.braking = st.brake;
    a.indicator = st.indicator === 2 ? 0 : st.indicator;
    this.visual ??=
      models(ctx.r)?.create(this.model, this.o.seed ?? 1, { color: this.o.color, sign: this.o.sign }) ?? null;
    this.visual?.set(this.poses, st);
    this.solid();
    if (!this.leave) this.passing(dt);
  }

  /** boxes in the physics world: one per module, kinematic until the player drives into a car. A streetcar does not
   *  move for anybody. */
  private solid() {
    const P = this.ctx.physics;
    if (!P.world) return;
    if (!this.bodies.length)
      this.bodies = this.spans.map(([a, b]) =>
        P.addVehicleBody([this.spec.half[0], this.spec.half[1], (b - a) / 2], this.spec.mass),
      );
    const h = this.spec.half[1],
      s = this.speed;
    this.bodies.forEach((b, i) => {
      if (this.loose > 0) return;
      const p = this.poses[i],
        f = quat.rot(p.q, [0, 0, -1]);
      b.set([p.pos[0], p.pos[1] + h, p.pos[2]], p.q, [f[0] * s, f[1] * s, f[2] * s]);
      if (this.bodies.length === 1 && b.get().dynamic) this.loose = 2.6;
    });
  }

  /** While it is loose: follow the wreck. Returns true as long as somebody else drives. */
  tumble(dt: number): boolean {
    if (this.loose <= 0) return false;
    const b = this.bodies[0],
      g = b.get(),
      h = this.spec.half[1];
    this.loose -= dt;
    if (this.loose <= 0) {
      b.setDynamic(false);
      return false;
    }
    const up = quat.rot(g.q, [0, h, 0]),
      f = quat.rot(g.q, [0, 0, -1]);
    this.poses[0].pos = [g.pos[0] - up[0], g.pos[1] - up[1], g.pos[2] - up[2]];
    this.poses[0].q = g.q;
    this.yaw0 = Math.atan2(-f[0], -f[2]);
    this.state.indicator = 2;
    this.settle(g.vel[0] * f[0] + g.vel[2] * f[2], dt);
    return true;
  }

  /** without a traffic module nobody else notices how close that was */
  private passing(_dt: number) {
    const p = this.ctx.player,
      dx = this.pos[0] - p.pos[0],
      dz = this.pos[2] - p.pos[2],
      c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      ahead = -dx * s - dz * c,
      right = dx * c - dz * s,
      len = this.spec.half[2] + p.dims.length / 2,
      N = this.near,
      gap = Math.abs(right) - this.spec.half[0] - p.dims.width / 2;
    if (Math.abs(ahead) < len && Math.abs(this.pos[1] - p.pos[1]) < 3) {
      if (!N.on) {
        N.on = true;
        N.d = gap;
      }
      N.d = Math.min(N.d, gap);
    } else if (N.on) {
      N.on = false;
      const v = this.agent.vel,
        closing = Math.hypot(p.vel[0] - v[0], p.vel[2] - v[2]);
      if (N.d > 0 && N.d < 1.2 && closing > 5)
        this.ctx.bus.emit('near-miss', {
          pos: [...this.pos],
          speed: Math.abs(p.speed),
          other: this.spec.kind === 'streetcar' ? 'streetcar' : 'car',
          gap: N.d,
          closing,
          side: right > 0 ? 1 : -1,
          oncoming: Math.cos(this.yaw - p.yaw) < -0.5,
          agent: this.agent.id,
        });
    }
  }

  remove() {
    this.leave?.();
    this.visual?.remove();
    for (const b of this.bodies) b.remove();
    this.bodies = [];
    this.visual = null;
  }
}

// ---------------------------------------------------------------- by the clock
export interface Halt {
  /** metres along the course where its front stops */
  s: number;
  /** seconds the doors stay open */
  dwell: number;
  /** seconds after the start at which the doors open */
  at: number;
  id?: string;
}

export interface Running {
  s: number;
  v: number;
  /** index of the stop it stands at with open doors, else -1 */
  stop: number;
}

/** Pulls away, cruises, brakes, stands with open doors: where a vehicle on a timetable is at time t. A pure function,
 *  so checkpoints and rewinds need nothing saved. */
export class Timetable {
  constructor(
    readonly halts: Halt[],
    readonly from: number,
    readonly hold: number,
    private a = 1.15,
  ) {}

  /** cruising speed and acceleration that cover D metres in T seconds from standstill to standstill */
  static pull(D: number, T: number, a: number): [v: number, a: number] {
    const b = Math.max(a, (4 * D) / (T * T) + 1e-6);
    return [((T - Math.sqrt(Math.max(0, T * T - (4 * D) / b))) * b) / 2, b];
  }

  at(t: number): Running {
    let s0 = this.from,
      t0 = this.hold;
    if (t <= t0) return { s: s0, v: 0, stop: -1 };
    for (const [i, h] of this.halts.entries()) {
      if (t < h.at) {
        const D = h.s - s0,
          T = Math.max(0.1, h.at - t0),
          u = t - t0,
          [v, a] = Timetable.pull(D, T, this.a),
          ta = v / a;
        if (u < ta) return { s: s0 + (a * u * u) / 2, v: a * u, stop: -1 };
        if (u > T - ta) return { s: h.s - (a * (T - u) ** 2) / 2, v: a * (T - u), stop: -1 };
        return { s: s0 + (v * ta) / 2 + v * (u - ta), v, stop: -1 };
      }
      if (t < h.at + h.dwell) return { s: h.s, v: 0, stop: i };
      s0 = h.s;
      t0 = h.at + h.dwell;
    }
    return { s: s0, v: 0, stop: -1 };
  }
}

export interface Tram {
  readonly actor: Actor;
  /** metres along its course, of the front bumper */
  s: number;
  speed: number;
  /** stop where the doors are open, else -1 */
  stop: number;
  readonly halts: Halt[];
  /** seconds until the doors open at a stop */
  due(i: number): number;
  /** metres from the player to its nearest bumper, 0 beside it */
  dist: number;
}

/** A streetcar that keeps its timetable whatever you do: `pace` metres a second on average, its short stops included.
 *  `stops` are the ones the mission cares about; in between it stops about every 400 m, less often when it would have
 *  to run faster than 50 km/h to keep the pace. Signals 'doors-open' and 'doors-close' { stop, id }. Only a car parked
 *  on the rails holds it up; it rings, and it remembers the delay. */
export function tram(
  m: MissionRun,
  o: {
    course: MissionCourse;
    stops: { s: number; id?: string; dwell?: number }[];
    /** metres where it stands at the start */
    from?: number;
    /** seconds it is held there */
    hold?: number;
    pace?: number;
    kind?: string;
    sign?: number;
    route?: string;
    seed?: number;
  },
): Tram {
  const { ctx } = m,
    pace = o.pace ?? 8.6,
    from = o.from ?? 40,
    hold = o.hold ?? 0,
    path = new Path(o.course.pts),
    halts: Halt[] = [];
  let s0 = from,
    t0 = hold;
  for (const q of o.stops) {
    const at = hold + (q.s - from) / pace,
      D = q.s - s0,
      T = at - t0;
    let n = Math.round(D / 400);
    while (n > 0 && Timetable.pull(D / (n + 1), (T - n * 9) / (n + 1), 1.15)[0] > 14) n--;
    const leg = (T - n * 9) / (n + 1);
    for (let i = 1; i <= n; i++) halts.push({ s: s0 + (D * i) / (n + 1), dwell: 9, at: t0 + leg * i + 9 * (i - 1) });
    halts.push({ s: q.s, dwell: q.dwell ?? 14, at, id: q.id ?? String(halts.length) });
    s0 = q.s;
    t0 = at + (q.dwell ?? 14);
  }
  const T = new Timetable(halts, from, hold),
    actor = new Actor(ctx, {
      kind: o.kind ?? 'streetcar',
      sign: o.sign ?? 0,
      route: o.route ?? '501',
      seed: o.seed ?? 7,
    }),
    named = halts.flatMap((h, i) => (h.id ? [i] : []));
  let late = 0,
    open = 0,
    was = -1,
    bell = 0;
  const tr: Tram = {
    actor,
    s: from,
    speed: 0,
    stop: -1,
    halts: named.map(i => halts[i]),
    due: i => halts[named[i]].at + late - m.clock.t,
    dist: 999,
  };
  const step = (dt: number) => {
    const p = ctx.player.pos,
      now = T.at(m.clock.t - late),
      nose = path.at(now.s + 3.5),
      blocked = now.v > 0.1 && Math.abs(ctx.player.speed) < 1.5 && Math.hypot(nose[0] - p[0], nose[2] - p[2]) < 3.4;
    bell -= dt;
    if (blocked && m.clock.running) {
      late += dt;
      if (bell <= 0) {
        bell = 2.2;
        ctx.audio.play('gong', { pos: actor.pos });
      }
    }
    tr.s = now.s;
    tr.speed = blocked ? 0 : now.v;
    const id = now.stop >= 0 ? halts[now.stop].id : undefined;
    open = damp(open, now.stop >= 0 ? 1 : 0, 4, dt);
    actor.state.doors = open;
    actor.agent.doors = now.stop >= 0;
    if (now.stop !== was) {
      if (now.stop >= 0) m.signal('doors-open', { stop: now.stop, id });
      else if (was >= 0) m.signal('doors-close', { stop: was, id: halts[was].id });
      was = now.stop;
    }
    tr.stop = id === undefined ? -1 : named.indexOf(now.stop);
    actor.along(path, now.s, 0, tr.speed, dt);
    const f = path.find(p[0], p[2], Math.max(0, now.s - 60), 200, 400),
      d = f.d < 14 ? f.s - now.s : Math.hypot(p[0] - actor.pos[0], p[2] - actor.pos[2]) - actor.length / 2;
    tr.dist = d > 0 ? d : Math.max(0, -d - actor.length);
  };
  step(1e-3);
  m.use({
    update: step,
    save: () => late,
    load: s => {
      late = s;
      was = -1;
    },
    dispose: () => actor.remove(),
  });
  return tr;
}

// ---------------------------------------------------------------- somebody at the wheel
export interface Hand {
  /** m/s at most, everywhere or by the place along the line */
  cap: number | ((s: number) => number);
  /** m/s^2 in corners and on the brakes */
  lateral: number;
  braking: number;
  /** 1 = all of the engine */
  power?: number;
  /** m/s at the end of the line, default as fast as it goes */
  end?: number;
}

/** Anything a driver keeps away from. Who drives the same line also says where on it he is: in a hairpin two cars can
 *  be in front of each other, and both would wait. */
export interface Other {
  pos: Vec3;
  vel: Vec3;
  half: Vec3;
  yaw: number;
  line?: { s: number; right: number; v: number } | null;
}

/** Drives a line with a plan for every corner, looks 70 m ahead, goes round what is slower and brakes when there is no
 *  way round. */
export class Driver {
  s = 0;
  right = 0;
  v = 0;
  /** scales the plan: pace rules, tiredness */
  factor = 1;
  /** m/s that count now and here whatever the plan says: a red light, somebody to stay beside */
  max = 1e9;
  /** wanted distance from the line */
  lane = 0;
  /** metres the brakes come late, for mistakes */
  late = 0;
  /** metres of air it wants beside another car */
  margin = 0.3;
  /** room on both sides of the line, the same everywhere or by the place along it */
  room: [number, number] = [-2.2, 2.2];
  rooms: ((s: number) => [number, number]) | null = null;
  private plan: Float32Array;
  private step3 = 3;

  constructor(
    readonly path: Path,
    readonly hand: Hand,
  ) {
    const n = Math.max(2, Math.ceil(path.length / this.step3) + 1),
      P = (this.plan = new Float32Array(n)),
      cap = hand.cap;
    for (let i = 0; i < n; i++) {
      const s = i * this.step3,
        k = Math.abs(wrapPi(path.yaw(s + 5, 5) - path.yaw(s - 5, 5))) / 10;
      P[i] = Math.min(typeof cap === 'number' ? cap : cap(s), Math.sqrt(hand.lateral / Math.max(1e-4, k)));
    }
    if (hand.end !== undefined) P[n - 1] = hand.end;
    for (let i = n - 2; i >= 0; i--) P[i] = Math.min(P[i], Math.sqrt(P[i + 1] ** 2 + 2 * hand.braking * this.step3));
  }

  /** planned speed at s */
  want(s: number) {
    const x = clamp(s / this.step3, 0, this.plan.length - 1.001),
      i = Math.floor(x);
    return this.plan[i] + (this.plan[i + 1] - this.plan[i]) * (x - i);
  }

  private gas(v: number) {
    return Math.min(this.hand.lateral * 0.75, (240 * (this.hand.power ?? 1)) / Math.max(7, v));
  }

  /** Seconds from standstill at s0 to s1 with this factor and nobody in the way; `into` is filled with the time at
   *  every third metre. */
  time(factor: number, s0: number, s1: number, into?: Float32Array): number {
    const d = this.step3,
      n = Math.min(this.plan.length - 1, Math.round(s1 / d));
    let v = 0,
      t = 0;
    for (let i = Math.round(s0 / d); i < n; i++) {
      const w = Math.min(this.plan[i + 1] * factor, Math.sqrt(v * v + 2 * this.gas(v) * d));
      t += (2 * d) / Math.max(0.5, v + w);
      v = w;
      if (into) into[i + 1] = t;
    }
    return t;
  }

  /** the factor that brings it from s0 to s1 in T seconds, within what a car can do */
  match(T: number, s0: number, s1: number): number {
    let lo = 0.35,
      hi = 1.35;
    for (let k = 0; k < 14; k++) {
      const f = (lo + hi) / 2;
      if (this.time(f, s0, s1) > T) lo = f;
      else hi = f;
    }
    return hi;
  }

  /** where a car is on this line: metres ahead of me and to the right of the line */
  private locate(o: Other, me: Vec3, yaw: number): [number, number] {
    if (o.line) return [o.line.s - this.s, o.line.right];
    const dx = o.pos[0] - me[0],
      dz = o.pos[2] - me[2],
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    return [-dx * s - dz * c, this.right + dx * c - dz * s];
  }

  /** metres it leaves to somebody who stands in front of it */
  space = 2.5;
  /** seconds it may still use the wrong side of the street */
  around = 0;
  private stuck = 0;

  /** Where to go and how fast with everybody around: wanted distance from the line, m/s. Who has stood behind somebody
   *  for three seconds goes round on the wrong side of the street. */
  decide(others: Iterable<Other>, half: Vec3, dt = 0): [lane: number, speed: number] {
    const me = this.point(),
      yaw = this.path.yaw(this.s, 6),
      seen: {
        ahead: number;
        right: number;
        gap: number;
        along: number;
        near: number;
        /** drives the same line */
        mate: boolean;
      }[] = [];
    let want = Math.min(this.max, this.want(Math.max(0, this.s + this.v * 0.15 - this.late)) * this.factor);
    const wish = Math.min(want, this.v + 8);
    if (this.rooms) this.room = this.rooms(this.s);
    this.stuck = this.v < 1 && want > 3 ? this.stuck + dt : 0;
    this.around = Math.max(0, this.around - dt);
    if (this.stuck > 3) {
      this.stuck = 0;
      this.around = 7;
    }
    if (this.around > 0) this.room = [this.room[0] - 3.4, this.room[1]];
    let [lo, hi] = this.room;
    for (const o of others) {
      const [ahead, right] = this.locate(o, me, yaw),
        gap = Math.abs(ahead) - half[2] - o.half[2];
      if (gap > (ahead > 0 ? 70 : 1.5) || Math.abs(o.pos[1] - me[1]) > 3) continue;
      const near = half[0] + o.half[0] + this.margin;
      seen.push({
        ahead,
        right,
        gap,
        along: o.line ? o.line.v : -o.vel[0] * Math.sin(yaw) - o.vel[2] * Math.cos(yaw),
        near,
        mate: !!o.line,
      });
      if (gap < 1.5) {
        if (right > this.right) hi = Math.min(hi, right - near);
        else lo = Math.max(lo, right + near);
      }
    } // who is beside me keeps his place
    if (lo > hi) lo = hi = clamp(this.right, this.room[0], this.room[1]);
    let lane = clamp(this.lane, lo, hi);
    // where the street soon has room for one, the one behind lets the other in
    const soon = this.around > 0 ? undefined : this.rooms?.(this.s + 14 + this.v * 1.6),
      zip = !!soon && soon[1] - soon[0] < 2.4;
    for (const o of seen) {
      if (o.ahead <= 0) continue;
      const close = this.v - o.along,
        stands = o.along < 1 && !this.around ? this.space : 2.5;
      if (Math.abs(o.right - this.right) < o.near - 0.1 || (zip && o.mate && o.gap < 10))
        want = Math.min(
          want,
          Math.max(0, o.along) + Math.max(o.gap < 1.5 ? -6 : -2, (o.gap - stands - this.v * 0.25) * 0.9),
        );
      const eager = Math.max(close, wish - o.along);
      // who sits behind somebody at the same speed still wants to pass
      if (Math.abs(o.right - lane) > o.near || (eager < 0.5 && o.gap > 8) || o.gap > 12 + eager * 2.6) continue;
      const L = o.right - o.near - 0.1,
        R = o.right + o.near + 0.1,
        okL = L >= lo,
        okR = R <= hi;
      if (okL && (!okR || Math.abs(L - this.right) < Math.abs(R - this.right))) lane = L;
      else if (okR) lane = R;
    }
    return [lane, want];
  }

  update(dt: number, others: Iterable<Other>, half: Vec3) {
    const [lane, want] = this.decide(others, half, dt),
      side = clamp((lane - this.right) * 1.8, -1, 1) * Math.min(2.8, 0.4 + this.v * 0.16);
    this.right += side * dt;
    this.v += clamp((want - this.v) * 3, -this.hand.braking * 1.15, this.gas(this.v)) * dt;
    if (this.v < 0) this.v = 0;
    this.s = Math.min(this.path.length, this.s + this.v * dt);
  }

  point(): Vec3 {
    const p = this.path.at(this.s),
      y = this.path.yaw(this.s, 6);
    return [p[0] + Math.cos(y) * this.right, p[1], p[2] - Math.sin(y) * this.right];
  }

  /** back on the line after an accident */
  resume(pos: Vec3, speed: number) {
    const f = this.path.find(pos[0], pos[2], this.s, 60, 120),
      p = this.path.at(f.s),
      y = this.path.yaw(f.s, 6);
    this.s = f.s;
    this.right = clamp((pos[0] - p[0]) * Math.cos(y) - (pos[2] - p[2]) * Math.sin(y), -6, 6);
    this.v = Math.max(0, speed);
  }
}

export interface Leader {
  readonly actor: Actor;
  readonly driver: Driver;
  /** metres between its rear bumper and your nose, negative when you are past it */
  gap: number;
  /** its course is at an end */
  done: boolean;
}

/** Somebody to follow: a camera van, a friend who knows the way. Drives at `kmh`, waits when you are more than `wait`
 *  metres behind. Signals 'leader-done'. */
export function leader(
  m: MissionRun,
  o: { course: MissionCourse; kmh: number; from?: number; wait?: number; hand?: Partial<Hand> } & ActorOptions,
): Leader {
  const { ctx } = m,
    D = new Driver(new Path(o.course.pts), { cap: o.kmh / 3.6, lateral: 5, braking: 4.5, power: 0.6, ...o.hand }),
    actor = new Actor(ctx, o),
    L: Leader = { actor, driver: D, gap: 0, done: false };
  D.s = o.from ?? 14;
  const step = (dt: number) => {
    const p = ctx.player,
      was = actor.loose > 0;
    if (actor.tumble(dt)) return;
    if (was) D.resume(actor.pos, 0);
    if (m.clock.running) {
      D.factor = o.wait && L.gap > o.wait ? clamp(1 - (L.gap - o.wait) / 60, 0.15, 1) : 1;
      D.update(
        dt,
        ctx.traffic.near(actor.pos, 80).filter(a => a !== actor.agent),
        actor.spec.half,
      );
    }
    const at = D.point(),
      y = D.path.yaw(D.s, 6);
    actor.place(at, y, D.v, dt);
    const f = quat.rot(p.quat, [0, 0, -p.dims.length / 2]);
    L.gap = -(p.pos[0] + f[0] - at[0]) * -Math.sin(y) - (p.pos[2] + f[2] - at[2]) * -Math.cos(y) - actor.spec.half[2];
    if (!L.done && D.s > D.path.length - 2) {
      L.done = true;
      m.signal('leader-done');
    }
  };
  step(1e-3);
  m.use({
    update: step,
    save: () => [D.s, D.right, D.v],
    load: ([s, r, v]) => {
      D.s = s;
      D.right = r;
      D.v = v;
      L.done = false;
    },
    dispose: () => actor.remove(),
  });
  return L;
}

/** How long you kept the distance: seconds with the gap between min and max metres. Signals 'close' and 'far' when it
 *  is lost for a second. */
export function follow(
  m: MissionRun,
  L: Leader,
  o: { min: number; max: number },
): { inside: boolean; seconds: number } {
  const F = { inside: false, seconds: 0 };
  let out = 0;
  m.use({
    update(dt) {
      if (!m.clock.running) return;
      F.inside = L.gap >= o.min && L.gap <= o.max;
      if (F.inside) {
        F.seconds += dt;
        out = 0;
      } else if ((out += dt) > 1 && out - dt <= 1) m.signal(L.gap < o.min ? 'close' : 'far', { gap: L.gap });
    },
    save: () => F.seconds,
    load: s => {
      F.seconds = s;
      out = 0;
    },
  });
  return F;
}

// ---------------------------------------------------------------- seven people who also want to win
export interface Rival {
  name: string;
  kind: string;
  color: number;
  /** 0.85..1 of what the car can do */
  skill: number;
  /** how close it passes, how late it brakes */
  nerve: number;
  seed: number;
  /** seconds until it moves after the start */
  launch?: number;
  /** what is better or worse than usual with this one, as factors */
  trait?: { cap?: number; lateral?: number; braking?: number; power?: number };
}

/** Pace rules (game-feel.md 13.2): never more than +4 % or -6 %, eased over ten seconds, nothing at all in the last
 *  fifth of the race; one mistake in 90 seconds. */
export class Racer {
  readonly driver: Driver;
  readonly actor: Actor;
  /** seconds since the start */
  t = 0;
  /** its time at the finish line, 0 while on the way */
  done = 0;
  /** metres along the line where that is */
  goal: number;
  /** its share of the plan, from Driver.match(); and a factor on top for whoever has a reason to hurry or to dawdle */
  pace = 1;
  mood = 1;
  /** habits: called before every step, may set lane, mood, driver.max, indicators */
  manner: ((r: Racer, dt: number) => void) | null = null;
  private bias = 0;
  private rnd: () => number;
  private slipAt: number;
  private slip = 0;

  constructor(
    ctx: Ctx,
    readonly who: Rival,
    path: Path,
    s: number,
    readonly column: number,
    base: Hand,
  ) {
    const { cap } = base,
      k = who.skill,
      q = { cap: 1, lateral: 1, braking: 1, power: 1, ...who.trait },
      c = k * q.cap;
    this.rnd = seeded(who.seed);
    this.driver = new Driver(path, {
      cap: typeof cap === 'number' ? cap * c : s => cap(s) * c,
      lateral: base.lateral * k * k * q.lateral,
      braking: base.braking * (0.8 + who.nerve * 0.2) * q.braking,
      power: (0.8 + 0.2 * k) * q.power,
      end: base.end,
    });
    this.driver.s = s;
    this.driver.right = this.driver.lane = column;
    this.driver.margin = 0.4 - 0.35 * who.nerve;
    this.goal = path.length - 3;
    this.actor = new Actor(ctx, { kind: who.kind, color: who.color, seed: who.seed });
    this.slipAt = 14 + this.rnd() * 70;
  }

  /** in the middle of a mistake: habits have to wait */
  get slipping() {
    return this.slip > 0;
  }

  /** `lead` = seconds this rival is ahead of the player, `share` = part of the race that is done */
  update(dt: number, lead: number, share: number, others: Other[], go: boolean) {
    const D = this.driver,
      was = this.actor.loose > 0;
    if (go) this.t += dt;
    if (this.actor.tumble(dt)) return;
    if (was) {
      D.resume(this.actor.pos, 0);
      this.actor.state.indicator = 0;
    }
    if (go && this.t > (this.who.launch ?? 0)) {
      const want =
        share > 0.8 ? 0 : lead < -4 ? 0.04 * smoothstep(4, 9, -lead) : lead > 4 ? -0.06 * smoothstep(4, 9, lead) : 0;
      this.bias += clamp(want - this.bias, -0.006 * dt, 0.006 * dt);
      // off the grid everybody keeps his column for four seconds, then finds his own line
      if (this.t > 4) D.lane = damp(D.lane, Math.sin(D.s / 190 + this.who.seed) * 0.7, 0.6, dt);
      if (this.slip <= 0 && !this.done && this.t > this.slipAt && D.want(D.s + 25) < D.v * 0.72 && D.v > 14) {
        this.slip = 3.2;
        this.slipAt = this.t + 60 + this.rnd() * 60;
      }
      if (this.slip > 0) {
        this.slip -= dt;
        D.late = 9;
        const turn = wrapPi(D.path.yaw(D.s + 14, 6) - D.path.yaw(D.s, 6));
        if (this.slip < 2.2) D.lane = clamp(Math.sign(turn) * 1.4, D.room[0], D.room[1]);
      } else D.late = 0;
      D.max = 1e9;
      this.manner?.(this, dt);
      D.factor = this.pace * this.mood * (1 + this.bias - (this.slip > 0 && this.slip < 1.8 ? 0.16 : 0));
      D.update(dt, others, this.actor.spec.half);
      if (!this.done && D.s >= this.goal) this.done = this.t;
    }
    const s = D.s;
    this.actor.place(D.point(), D.path.yaw(s, 6), D.v, dt);
  }

  save() {
    const D = this.driver;
    return [this.t, this.done, D.s, D.right, D.v, D.lane, this.bias, this.slipAt];
  }

  load([t, done, s, right, v, lane, bias, slipAt]: number[]) {
    const D = this.driver;
    Object.assign(D, { s, right, v, lane });
    Object.assign(this, { t, done, bias, slipAt, slip: 0 });
    this.actor.loose = 0;
  }

  remove() {
    this.actor.remove();
  }
}

// ---------------------------------------------------------------- yourself, last time
/** Ten poses a second, 5 cm and 1.4 degrees precise, as text for the save: about 6 kB a minute. */
export class Tape {
  private d: number[] = [];
  private t = 0;

  record(dt: number, pos: Vec3, yaw: number) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t += 0.1;
    this.d.push(
      Math.round(pos[0] * 20),
      Math.round(pos[1] * 20),
      Math.round(pos[2] * 20),
      Math.round((wrapPi(yaw) / Math.PI) * 127),
    );
  }

  /** for checkpoints and the rewind: how much there is, and back to there */
  save(): [number, number] {
    return [this.d.length, this.t];
  }

  load([n, t]: [number, number]) {
    this.d.length = Math.min(n, this.d.length);
    this.t = t;
  }

  /** differences between neighbours, so that every number is short */
  text() {
    const o: string[] = [];
    for (let i = 0; i < this.d.length; i++) o.push((this.d[i] - (i > 3 ? this.d[i - 4] : 0)).toString(36));
    return o.join(' ');
  }

  static play(text: string): (t: number) => { pos: Vec3; yaw: number; end: boolean } {
    const d = text.split(' ').map(x => parseInt(x, 36));
    for (let i = 4; i < d.length; i++) d[i] += d[i - 4];
    const n = d.length / 4;
    return t => {
      const x = clamp(t * 10, 0, n - 1.001),
        i = Math.floor(x),
        f = x - i,
        a = i * 4,
        b = a + 4,
        L = (k: number) => (d[a + k] + (d[b + k] - d[a + k]) * f) / 20,
        y0 = (d[a + 3] / 127) * Math.PI,
        y1 = (d[b + 3] / 127) * Math.PI;
      return { pos: [L(0), L(1), L(2)], yaw: y0 + wrapPi(y1 - y0) * f, end: t * 10 >= n - 1 };
    };
  }
}

/** half widths of the car along its length, roof and belt line: enough for a shape of light */
const SHAPE: [z: number, w: number, belt: number, roof: number][] = [
  [-2.28, 0.55, 0.5, 0.5],
  [-1.9, 0.84, 0.68, 0.68],
  [-1.1, 0.93, 0.86, 0.86],
  [-0.62, 0.92, 0.92, 1.0],
  [0, 0.9, 0.94, 1.29],
  [0.7, 0.92, 0.95, 1.27],
  [1.35, 0.95, 0.96, 1.08],
  [1.95, 0.92, 0.9, 0.92],
  [2.28, 0.74, 0.62, 0.62],
];

/** A car of light: follows `at(t)`, no body, no shadow. */
export function ghost(
  ctx: Ctx,
  at: (t: number) => { pos: Vec3; yaw: number; end: boolean },
): { update(t: number): void; remove(): void } {
  const r = ctx.r;
  if (!r.instances) return { update() {}, remove() {} };
  const I = r.instances,
    type = typeOf(
      r,
      'ghost-car',
      b => {
        const row = (q: (typeof SHAPE)[number]) => {
          const [z, w, belt, roof] = q;
          return [
            [-w, 0.2, z],
            [-w, belt, z],
            [-w * 0.68, roof, z],
            [w * 0.68, roof, z],
            [w, belt, z],
            [w, 0.2, z],
          ] as Vec3[];
        };
        for (let i = 0; i + 1 < SHAPE.length; i++) {
          const A = row(SHAPE[i]),
            B = row(SHAPE[i + 1]);
          for (let k = 0; k < 5; k++) {
            const [a, c, d, e] = [A[k], A[k + 1], B[k + 1], B[k]],
              u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
              v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]],
              n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
              l = Math.hypot(...n) || 1,
              N: Vec3 = [-n[0] / l, -n[1] / l, -n[2] / l],
              q = [a, e, d, c].map(p => b.vert(p, N, [0, 0], MAT.paint_white));
            b.quad(q[0], q[1], q[2], q[3]);
          }
        }
      },
      'glass_basic',
      false,
    ),
    block = I.addBlock(type, 1, true);
  let first = true;
  return {
    update(t) {
      const g = at(Math.max(0, t)),
        p = ctx.player.pos,
        d = Math.hypot(g.pos[0] - p[0], g.pos[2] - p[2]),
        a = 0.42 * smoothstep(2.5, 7, d);
      I.set(block, 0, g.pos, quat.fromYaw(g.yaw), 1, ((Math.round(a * 255) << 24) | 0xffe8c8) >>> 0, 0, g.end || t < 0);
      I.commit(block);
      if (first) {
        first = false;
        I.resetMotion(block);
      }
    },
    remove: () => I.removeBlock(block),
  };
}
