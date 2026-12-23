/** The player's car in the world. Joins the machine (car.ts), the assists (driver.ts) and the collision world, and
 *  publishes what everybody else needs: smooth poses for drawing, events, rewind, reset, damage. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { clamp, damp, lerp, smoothstep, wrapPi, type Quat, type Vec3 } from '../core/math';
import type { Ctx, Events, PlayerApi, WheelState } from '../game/api';
import { Car, newCommand } from './car';
import { Driver, type Assists, type Pilot } from './driver';
import { SPEC as S } from './spec';
import { RAIL, TAGS, type RoadState } from './surfaces';
import { G_PLAYER, type World } from './world';

/** Layout of a saved moment: pose, velocity, drivetrain, six numbers per wheel, bent steering */
const N = 46,
  W0 = 21,
  BENT = 45,
  EVERY = 4,
  KEEP = Math.ceil((25 * 120) / EVERY),
  MID = (S.zF + S.zR) / 2,
  /** centre of gravity to the tip of the nose */
  NOSE = S.overhang - S.zF,
  /** rad/s of yaw that a blow from the front or back can leave */
  SPIN = 2.6;

type Moment = Float64Array;

const EXHAUST: Vec3 = [0, 0.29 - S.cogH, S.zR + 1.05],
  BOX = { half: [S.width / 2, 0.3, S.length / 2] as Vec3, mid: [0, 0.56 - S.cogH, S.length / 2 - NOSE] as Vec3 };

export class Player implements PlayerApi {
  name = 'player';
  pos: Vec3 = [0, 0, 0];
  quat: Quat = [0, 0, 0, 1];
  vel: Vec3 = [0, 0, 0];
  angVel: Vec3 = [0, 0, 0];
  /** world frame, without gravity, lightly smoothed */
  accel: Vec3 = [0, 0, 0];
  speed = 0;
  yaw = 0;
  rpm = 850;
  gear = 1;
  throttle = 0;
  brake = 0;
  clutch = 1;
  steer = 0;
  handbrake = 0;
  engineOn = true;
  drs = 0;
  lights: 0 | 1 | 2 = 1;
  reversing = false;
  indicators: -1 | 0 | 1 = 0;
  airborne = 0;
  driftAngle = 0;
  wheels: WheelState[];
  redline = S.engine.redline;
  maxGear = S.gears.ratio.length;
  /** metres */
  odometer = 0;
  damage = 0;
  control = 1;
  mass = S.mass;
  dims = { length: S.length, width: S.width, height: S.height, wheelbase: S.wheelbase };
  /** seconds of tape left behind the car while it runs backwards, 0 = normal driving */
  rewinding = 0;
  readonly car: Car;
  readonly driver = new Driver();
  readonly road: RoadState = { wetness: 0, puddles: 0, snow: 0 };
  readonly cmd = newCommand();
  readonly pilot: Pilot = { steer: 0, throttle: 0, brake: 0, hand: 0, up: false, down: false, align: 0 };
  readonly assists: Assists = { gearbox: 'auto', tc: 1, abs: true, stability: 1, steering: 0.6, keyboard: true };
  private ctx: Ctx;
  private w: World;
  private body: RAPIER.RigidBody | null = null;
  private prev: Moment = new Float64Array(N);
  private cur: Moment = new Float64Array(N);
  private mix: Moment = new Float64Array(N);
  private from = new Float64Array(6);
  private tape: Moment[] = [];
  private head = 0;
  private count = 0;
  private tick = 0;
  private tapeT = 0;
  private rate = 0;
  private rewindHeld = false;
  private acc: Vec3 = [0, 0, 0];
  private pull = 0;
  private flipped = 0;
  private wet = 0;
  private hits = new Map<string, number>();
  private clock = 0;
  private wasThr = 0;
  private pops = 0;
  private limited = 0;
  private tags = [0, 0, 0, 0];
  /** metres since each wheel last touched a rail */
  private clear = [0, 0, 0, 0];
  private horn = false;
  private quiet = 0;
  private fall = 0;
  private mine = false;
  private off: (() => void)[] = [];
  /** seconds until the second beat of a double pulse */
  private again = 0;
  private turned = 0;
  private seed = 7;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.w = ctx.physics as World;
    this.car = new Car(this.w.wheels, this.road);
    this.pos = [...ctx.player.pos];
    this.yaw = ctx.player.yaw; // start where the stand-in stood
    this.wheels = this.car.wheels.map(() => ({
      pos: [0, 0, 0],
      spin: 0,
      steer: 0,
      camber: 0,
      omega: 0,
      travel: 0.5,
      load: 3500,
      contact: true,
      contactPos: [0, 0, 0],
      normal: [0, 1, 0],
      tag: 'asphalt',
      slipRatio: 0,
      slipAngle: 0,
      slide: 0,
      temp: 60,
    }));
  }

  init() {
    const w = this.w,
      R = w.R,
      I = S.inertia,
      b = (this.body = w.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setGravityScale(0)
          .setCanSleep(false)
          .setCcdEnabled(true)
          .setAdditionalMassProperties(
            S.mass,
            { x: 0, y: 0, z: 0 },
            { x: I[0], y: I[1], z: I[2] },
            { x: 0, y: 0, z: 0, w: 1 },
          ),
      ));
    const add = (d: RAPIER.ColliderDesc, friction: number, rule: RAPIER.CoefficientCombineRule) =>
        w.world.createCollider(
          d
            .setDensity(0)
            .setFriction(friction)
            .setFrictionCombineRule(rule)
            .setRestitution(0.08)
            .setCollisionGroups(G_PLAYER),
          b,
        ),
      [hx, hy, hz] = BOX.half,
      r = 0.12;
    // the lower shell starts 26 cm up, so that kerbs are the business of the tyres; it is slippery, so that a wall
    // turns the car along instead of eating its speed
    add(
      R.ColliderDesc.roundCuboid(hx - r, hy - r, hz - r, r).setTranslation(...BOX.mid),
      0.07,
      R.CoefficientCombineRule.Min,
    );
    const roof: number[] = [];
    for (const x of [-1, 1])
      roof.push(
        x * 0.78,
        0.3,
        MID - 0.95,
        x * 0.78,
        0.3,
        MID + 1.5,
        x * 0.56,
        0.84,
        MID - 0.15,
        x * 0.56,
        0.84,
        MID + 0.55,
      );
    add(R.ColliderDesc.convexHull(new Float32Array(roof))!, 0.4, R.CoefficientCombineRule.Average);
    w.carBody = b;
    w.car = { p: this.car.p, R: this.car.R, v: this.car.v, w: this.car.w, mass: S.mass, half: BOX.half, mid: BOX.mid };
    w.before = h => this.before(h);
    w.after = h => this.after(h);
    // lamp posts and bins are knocked over inside the world; their blow still counts
    const bus = this.ctx.bus,
      feel = this.ctx.input,
      twice = () => {
        feel.rumble(0, 0.3, 30);
        this.again = 0.1;
      };
    let chain = 'run';
    this.off = [
      bus.on('collision', e => {
        if (
          !this.mine &&
          Math.hypot(e.pos[0] - this.car.p[0], e.pos[2] - this.car.p[2]) < 3.5 + Math.abs(this.speed) * 0.02
        )
          this.jar(e.pos, e.impulse / S.mass);
      }),
      bus.on('near-miss', () => feel.rumble(0, 0.35, 50)),
      bus.on('chain', e => {
        if (e.state === 'bank' && chain !== 'bank') twice();
        chain = e.state;
      }),
      bus.on('mission', e => {
        if (e.phase === 'stage' || e.phase === 'complete') twice();
      }),
    ];
    this.put(this.pos, this.yaw, 0);
  }

  dispose() {
    for (const f of this.off) f();
    this.w.before = this.w.after = null;
    this.w.car = this.w.carBody = null;
  }

  // ---------------------------------------------------------------- placing the car
  /** Stand the car on whatever is under the point. */
  private put(p: Vec3, yaw: number, speed: number) {
    const w = this.w;
    w.focus = [...p];
    w.flush(p, 40);
    const g = this.ctx.city.ground(p[0], p[2], p[1]),
      h = w.ray([p[0], p[1] + 1.1, p[2]], [0, -1, 0], 5, ['ground']),
      y = h ? h.pos[1] : g.y,
      n = h && h.normal[1] > 0.5 ? h.normal : g.n;
    this.car.place(p[0], y, p[2], yaw, speed, n);
    this.driver.reset();
    this.count = 0;
    this.rewinding = 0;
    this.flipped = this.wet = this.pops = 0;
    this.acc = [0, 0, 0];
    this.cmd.throttle = this.cmd.steer = this.cmd.yaw = 0;
    this.save(this.cur);
    this.prev.set(this.cur);
    this.sync();
    this.ctx.r.camera.cut = true;
    this.publish(1);
  }

  teleport(pos: Vec3, yaw: number, speed = 0) {
    this.put(pos, yaw, speed);
  }

  /** Back onto the nearest lane, pointing the way traffic runs there. */
  reset() {
    const { city, traffic, hud, bus } = this.ctx,
      [x, y, z] = this.pos,
      L = city.nearestLane(x, z, y, this.yaw, 40) ?? city.nearestLane(x, z, y, undefined, 400),
      R = L ? null : city.nearestRoad(x, z, y, 400),
      at: Vec3 = L ? [...L.pos] : R ? [...R.pos] : [x, city.ground(x, z).y, z];
    traffic.clearAround(at, 14);
    this.put(at, L ? L.yaw : R ? R.yaw : this.yaw, 0);
    void hud.fade(1, 0)?.then(() => hud.fade(0, 0.35));
    bus.emit('reset', {});
  }

  /** Stick position that drives an arc of the given curvature (1/m, + left) at the present speed: for autopilots. */
  steerFor(k: number) {
    const v = Math.max(1, Math.abs(this.speed));
    return clamp((k * v) / Math.max(0.05, this.driver.yawMax), -1, 1);
  }

  // ---------------------------------------------------------------- fixed step
  private sync() {
    const b = this.body;
    if (!b) return;
    const { p, q } = this.car;
    b.setEnabled(this.rewinding <= 0); // a car on tape passes through everything
    b.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
    b.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Move the machine one step; hand the motion to the solver as a velocity so that walls and cars can object to it. */
  private before(h: number) {
    const { ctx, car, cmd, pilot, assists } = this,
      I = ctx.input,
      set = ctx.settings,
      c = this.control,
      wx = ctx.r.env.weather;
    this.clock += h;
    this.road.wetness = wx.wetness;
    this.road.puddles = wx.puddles;
    this.road.snow = wx.snow;
    this.prev.set(this.cur);
    if (this.rewinding > 0) {
      this.from.fill(0);
      this.backwards(h);
      this.sync();
      this.w.focus = [car.p[0], car.p[1], car.p[2]];
      return;
    }
    assists.gearbox = set.gearbox;
    assists.tc = set.tc;
    assists.abs = set.abs;
    assists.stability = set.stability;
    assists.steering = set.steeringAssist;
    assists.keyboard = I.device === 'keyboard';
    pilot.steer = I.steer * c;
    pilot.throttle = this.engineOn ? I.throttle * c : 0;
    pilot.brake = c < 1 ? Math.max(I.brake * c, 0.35 * (1 - c)) : I.brake;
    pilot.hand = I.handbrake * c;
    if ((this.tick & 7) === 0) this.look(set.brakeAssist, set.steeringAssist);
    if (this.caution > pilot.brake) {
      pilot.brake = this.caution;
      pilot.throttle = 0;
    }
    const gear = car.gear;
    this.driver.update(h, pilot, assists, car, cmd);
    pilot.up = pilot.down = false;
    cmd.engineOn = this.engineOn;
    cmd.draft = damp(cmd.draft, this.tow, 2.5, h);
    if (!this.damage) this.pull = 0; /* whoever repairs the car writes damage = 0 */
    if (set.damage) cmd.steer += this.pull * clamp(Math.abs(this.speed) / 12);
    const p0 = car.p[0],
      p1 = car.p[1],
      p2 = car.p[2],
      [a, b, d, e] = car.q;
    if (car.airTime > 0.06) this.fly(h);
    car.step(h, cmd);
    // velocity that carries the old pose exactly onto the new one
    const f = this.from,
      { p, q } = car,
      k = 1 / h,
      s = q[3] * e + q[0] * a + q[1] * b + q[2] * d < 0 ? -1 : 1,
      x = s * (-q[3] * a + q[0] * e - q[1] * d + q[2] * b),
      y = s * (-q[3] * b + q[1] * e - q[2] * a + q[0] * d),
      z = s * (-q[3] * d + q[2] * e - q[0] * b + q[1] * a);
    f[0] = (p[0] - p0) * k;
    f[1] = (p[1] - p1) * k;
    f[2] = (p[2] - p2) * k;
    f[3] = 2 * x * k;
    f[4] = 2 * y * k;
    f[5] = 2 * z * k;
    const B = this.body!;
    B.setTranslation({ x: p0, y: p1, z: p2 }, false);
    B.setRotation({ x: a, y: b, z: d, w: e }, false);
    B.setLinvel({ x: f[0], y: f[1], z: f[2] }, true);
    B.setAngvel({ x: f[3], y: f[4], z: f[5] }, true);
    this.w.focus = [p[0], p[1], p[2]];
    if (gear !== car.gear) this.shifted(gear, car.gear);
  }

  private after(h: number) {
    const { car, body } = this,
      b = body!;
    if (this.rewinding <= 0) {
      const l = b.linvel(),
        a = b.angvel(),
        f = this.from,
        x = l.x - f[0],
        y = l.y - f[1],
        z = l.z - f[2];
      let u = a.x - f[3],
        v = a.y - f[4],
        w = a.z - f[5];
      const dv = Math.hypot(x, y, z);
      if (dv > 1.5e-3 || Math.hypot(u, v, w) > 1.5e-3) {
        // something pushed back: the solver's answer replaces ours for this step
        const R = car.R,
          flat = y > 0.9 * dv ? 1 - smoothstep(0.04, 0.12, Math.abs(R[0] * x + R[1] * y + R[2] * z) / dv) : 0,
          roll = flat * (R[6] * u + R[7] * v + R[8] * w);
        u -= roll * R[6];
        v -= roll * R[7];
        w -= roll * R[8]; // a floor that comes down flat rests on all of its width, whichever corner the solver picked
        if (dv > 2 && Math.abs(R[6] * x + R[7] * y + R[8] * z) > 0.75 * dv) {
          const spin = Math.max(SPIN, Math.abs(f[4]));
          v = clamp(f[4] + v, -spin, spin) - f[4];
        } // a rigid box would whip round the post it hits with one headlight, bodywork folds
        const t = b.translation(),
          r = b.rotation();
        car.p[0] = t.x;
        car.p[1] = t.y;
        car.p[2] = t.z;
        const n = 1 / Math.hypot(r.x, r.y, r.z, r.w);
        car.q[0] = r.x * n;
        car.q[1] = r.y * n;
        car.q[2] = r.z * n;
        car.q[3] = r.w * n;
        this.struck(x, y, z, dv);
        car.v[0] += x;
        car.v[1] += y;
        car.v[2] += z;
        car.w[0] += u;
        car.w[1] += v;
        car.w[2] += w;
        car.axes();
      }
      this.odometer += Math.abs(car.forwardSpeed) * h;
      this.watch(h);
      if (++this.tick % EVERY === 0 && (Math.hypot(car.v[0], car.v[2]) > 0.15 || !this.count)) {
        const m = (this.tape[this.head] ??= new Float64Array(N));
        this.save(m);
        this.head = (this.head + 1) % KEEP;
        this.count = Math.min(KEEP, this.count + 1);
      }
    }
    const k = 1 - Math.exp(-h / 0.05);
    for (let i = 0; i < 3; i++) this.acc[i] += (car.meanAcc[i] - this.acc[i]) * k;
    this.save(this.cur);
  }

  /** Keep the nose up and the wheels down through a jump; barrel rolls belong to other games. */
  private fly(h: number) {
    const { R, w } = this.car,
      k = 8 * h,
      d = Math.exp(-2.6 * h);
    w[0] = w[0] * d - R[5] * k;
    w[2] = w[2] * d + R[3] * k;
  }

  // ---------------------------------------------------------------- what is ahead
  private caution = 0;
  private tow = 0;

  /** Fifteen times a second: slipstream, road direction for keyboard drivers, optional emergency braking. */
  private look(brakes: number, steering: number) {
    const { ctx, car } = this,
      v = car.forwardSpeed,
      p = car.p,
      R = car.R,
      fx = -R[6],
      fz = -R[8],
      was = this.caution;
    this.tow = 0;
    this.caution = 0;
    this.pilot.align = 0;
    if (v < 1) return;
    // everything is judged along the arc the car is on, so a wall behind the corner does not count. can = braking the
    // road allows, ask = braking that is needed
    const bend = clamp(car.yawRate / Math.max(v, 4), -0.12, 0.12),
      can = 11.5 * car.roadGrip,
      reach = (v * v) / can + v * 0.3 + 5;
    let ask = 0;
    const need = (closing: number, room: number) => {
      if (closing > 1.2) ask = Math.max(ask, (closing * closing) / 2 / Math.max(0.1, room - 0.7));
    }; // walking pace is left to the driver
    for (const a of ctx.traffic.near([p[0], p[1], p[2]], Math.max(32, brakes ? reach + 12 : 0))) {
      const dx = a.pos[0] - p[0],
        dz = a.pos[2] - p[2],
        ahead = dx * fx + dz * fz,
        side = Math.abs(dx * fz - dz * fx - (bend * ahead * ahead) / 2),
        clear = ahead - a.half[2] - NOSE;
      if (ahead <= 0 || Math.abs(a.pos[1] - p[1]) > 3) continue;
      const along = a.vel[0] * fx + a.vel[2] * fz;
      if (clear < 26 && side < a.half[0] + 0.7)
        this.tow = Math.max(
          this.tow,
          (1 - clear / 26) * clamp((along - 12) / 12) * clamp((a.half[0] * a.half[1]) / 1.2, 0.5, 1.4),
        );
      if (brakes && side < a.half[0] + 1.05) {
        const room = clear - Math.max(0, along) * 0.25;
        need(v - along, room);
        if (along > 1 && room < 1 && v > along - 1) ask = Math.max(ask, can * (1.2 - 0.6 * Math.max(0, room)));
      }
    }
    if (brakes) {
      for (const o of [-0.8, 0, 0.8]) {
        let x = p[0] + fz * o,
          z = p[2] - fx * o;
        for (let k = 1; k <= 4; k++) {
          const s = (reach * k) / 4,
            l = o + (bend * s * s) / 2,
            X = p[0] + fx * s + fz * l,
            Z = p[2] + fz * s - fx * l,
            d = Math.hypot(X - x, Z - z),
            h = this.w.ray([x, p[1] + 0.25, z], [(X - x) / d, 0, (Z - z) / d], d, ['building']);
          if (h) {
            if (h.normal[1] < 0.5) need(v, (reach * (k - 1)) / 4 + h.dist - NOSE);
            break;
          }
          x = X;
          z = Z;
        }
      }
      if (ask > can * lerp(0.9, 0.5, clamp(brakes)) * (was > 0 ? 0.4 : 1))
        this.caution = clamp((ask / can) * 1.1, 0.25, 1);
    }
    if (steering > 0 && this.assists.keyboard && Math.abs(ctx.input.steer) < 0.02 && v > 7) {
      const L = ctx.city.nearestLane(p[0], p[2], p[1], Math.atan2(-fx, -fz), 7),
        going = Math.atan2(-car.v[0], -car.v[2]);
      if (L) {
        const e = wrapPi(L.yaw - going);
        if (Math.abs(e) < 0.16)
          this.pilot.align = clamp(e * 1.1, -0.07, 0.07) * clamp(steering / 0.6) * clamp((v - 7) / 8);
      }
    }
  }

  // ---------------------------------------------------------------- impacts, damage, events
  private rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  private emit<K extends keyof Events>(k: K, e: Events[K]) {
    this.ctx.bus.emit(k, e);
  }

  private struck(x: number, y: number, z: number, dv: number) {
    const w = this.w.world,
      body = this.body!;
    let best = 0,
      name = '',
      kind = 'other',
      tag = 0,
      P: Vec3 = [this.car.p[0], this.car.p[1], this.car.p[2]];
    const n: Vec3 = [x / (dv || 1), y / (dv || 1), z / (dv || 1)],
      v = this.car.v,
      into = Math.max(dv * 1.5, -(v[0] * n[0] + v[1] * n[1] + v[2] * n[2])),
      reach = 0.012 + into / 90; // the solver acts up to one step before the shapes meet
    // the culprit is the touching pair whose normal explains the push
    for (let i = 0; i < body.numColliders(); i++) {
      const mine = body.collider(i);
      w.contactPairsWith(mine, o =>
        w.contactPair(mine, o, (m, flip) => {
          const c = m.numContacts();
          if (!c) return;
          const N = m.normal(),
            s = flip ? 1 : -1,
            along = s * (N.x * n[0] + N.y * n[1] + N.z * n[2]);
          let sum = 0,
            a = 0,
            b = 0,
            d = 0;
          for (let k = 0; k < c; k++) {
            const deep = reach - m.contactDist(k),
              l = deep > 0 ? (flip ? m.localContactPoint2(k) : m.localContactPoint1(k)) : null;
            if (!l) continue;
            sum += deep;
            a += l.x * deep;
            b += l.y * deep;
            d += l.z * deep;
          }
          const score = sum * Math.max(0.02, along);
          if (score <= best) return;
          best = score;
          const q = mine.rotation(),
            t = mine.translation(),
            lx = a / sum,
            ly = b / sum,
            lz = d / sum,
            ux = 2 * (q.y * lz - q.z * ly),
            uy = 2 * (q.z * lx - q.x * lz),
            uz = 2 * (q.x * ly - q.y * lx);
          P = [
            t.x + lx + q.w * ux + q.y * uz - q.z * uy,
            t.y + ly + q.w * uy + q.z * ux - q.x * uz,
            t.z + lz + q.w * uz + q.x * uy - q.y * ux,
          ];
          const h = this.w.meta.get(o.handle);
          kind = h?.kind ?? 'other';
          name = h?.name ?? '';
          tag = typeof h?.tags === 'number' ? h.tags : 0;
        }),
      );
    }
    if (!best) return;
    const close = Math.abs(v[0] * n[0] + v[1] * n[1] + v[2] * n[2]),
      slip = Math.hypot(v[0], v[1], v[2]),
      other =
        kind === 'building'
          ? 'building'
          : kind === 'car'
            ? name === 'streetcar'
              ? 'streetcar'
              : 'car'
            : kind === 'ground'
              ? 'ground'
              : kind === 'prop'
                ? /barrier|guardrail|fence|hoarding|rolloff/.test(name)
                  ? 'barrier'
                  : /pole|post|mast|lamp|sign_|bollard|crossover|tree/.test(name)
                    ? 'pole'
                    : 'prop'
                : 'barrier';
    // one event per thud, a trickle while scraping along
    const thud = dv > 0.35,
      key = thud ? other + '!' : other;
    if (this.clock - (this.hits.get(key) ?? -9) < (thud ? 0.12 : 0.05) || (!thud && (slip < 2 || dv < 0.01))) return;
    this.hits.set(key, this.clock);
    this.mine = true;
    this.emit('collision', {
      pos: P,
      normal: n,
      impulse: S.mass * dv,
      speed: thud ? Math.max(dv, close * 0.5) : dv,
      other,
      tag: TAGS[tag],
    });
    this.mine = false;
    if (thud) this.jar(P, dv);
  }

  /** What a blow of dv m/s at P leaves behind: scratches, a bent wheel, shaken hands. */
  private jar(P: Vec3, dv: number) {
    const R = this.car.R,
      side = (P[0] - this.car.p[0]) * R[0] + (P[2] - this.car.p[2]) * R[2],
      hurt = clamp((dv - 1.4) * 0.016, 0, 0.35);
    this.damage = clamp(this.damage + hurt);
    if (hurt > 0.02) this.pull = clamp(this.pull + Math.sign(side) * hurt * -0.02, -0.012, 0.012);
    this.ctx.input.rumble(clamp(dv / 12), 0.6 * clamp(dv / 2), clamp(80 + dv * 15, 80, 250), { left: 0.4, right: 0.4 });
    if (dv > 14 && !this.ctx.settings.reduceMotion) this.ctx.slowMo?.(0.5, 0.3);
  }

  private shifted(from: number, to: number) {
    this.emit('gear', { from, to });
    if (to > 0 && from > 0)
      this.ctx.input.rumble(to > from ? 0.45 : 0.25, 0.2, 40, to > from ? { right: 0.5 } : undefined);
    if (to > from && from > 0 && this.car.rpm > 6300 && this.cmd.throttle > 0.8 && this.rand() < 0.45) this.bang();
  }

  /** One jolt per axle, not one per step. */
  private thump(strong: number, weak: number, ms: number) {
    if (this.quiet > 0) return;
    this.quiet = ms / 1000 + 0.02;
    this.ctx.input.rumble(strong, weak, ms);
  }

  private bang() {
    const { p, R } = this.car,
      e = EXHAUST;
    this.emit('backfire', { pos: [0, 1, 2].map(i => p[i] + R[i] * e[0] + R[3 + i] * e[1] + R[6 + i] * e[2]) as Vec3 });
  }

  /** Slow things that nobody drives: limiter, overrun pops, surface changes, cars on their roof or in the lake. */
  private watch(h: number) {
    const { car, cmd } = this,
      up = car.R[4],
      sp = Math.hypot(car.v[0], car.v[1], car.v[2]);
    this.limited -= h;
    if (car.limiting && this.limited <= 0) {
      this.limited = 0.11;
      this.emit('rev-limit', {});
    }
    const lift = this.wasThr > 0.6 && cmd.throttle < 0.15;
    this.wasThr = damp(this.wasThr, cmd.throttle, cmd.throttle > this.wasThr ? 9 : 4, h);
    if (lift && car.rpm > 5200) this.pops = Math.max(this.pops, 0.9);
    if (this.pops > 0) {
      this.pops -= h;
      if (car.rpm > 3500 && cmd.throttle < 0.2 && this.rand() < h * 9 * this.pops) this.bang();
    }
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i],
        was = this.tags[i];
      if (w.kerb > 1.5 && Math.abs(w.vx) > 1) this.thump(0.7, 0.4, 60);
      if (!w.contact || !w.c.hit) continue;
      // crossing a rail is one event per wheel, riding along on it is none
      if (w.c.steel > 0) {
        if (this.clear[i] > 0.8) {
          this.emit('surface', { wheel: i, from: TAGS[was], to: 'rail' });
          this.thump(0.35, 0.5, 35);
        }
        this.clear[i] = 0;
      } else this.clear[i] += sp * h;
      if (w.tag !== was) {
        if (w.tag !== RAIL) this.emit('surface', { wheel: i, from: TAGS[was], to: TAGS[w.tag] });
        this.tags[i] = w.tag;
      }
    }
    if (car.airTime > 0.08) this.fall = Math.max(0, -car.v[1]);
    else if (this.fall > 0) {
      this.thump(clamp(this.fall / 5), 0.3, 120);
      this.fall = 0;
    }
    this.quiet -= h;
    this.flipped = up < 0.45 && sp < 4 ? this.flipped + h : 0;
    if ((this.tick & 31) === 0) {
      const g = this.ctx.city.ground(car.p[0], car.p[2]);
      this.wet = g.tag === 'water' && car.p[1] < g.y + 0.5 ? this.wet + 32 * h : 0;
      if (car.p[1] < g.y - 25 || !Number.isFinite(sp)) this.flipped = 9;
    }
    if (this.flipped > 1.5 || this.wet > 1.2) this.reset();
  }

  // ---------------------------------------------------------------- rewind
  private save(m: Moment) {
    const { p, q, v, w, wheels } = this.car,
      c = this.cmd;
    m.set(p, 0);
    m.set(q, 3);
    m.set(v, 7);
    m.set(w, 10);
    m[13] = this.car.rpm;
    m[14] = this.car.gear;
    m[15] = c.throttle;
    m[16] = c.brake;
    m[17] = this.driver.drs;
    m[18] = this.driver.wheel;
    m[19] = this.damage;
    m[20] = this.odometer;
    m[BENT] = this.pull;
    wheels.forEach((t, i) => {
      const o = W0 + i * 6;
      m[o] = t.s;
      m[o + 1] = t.ds;
      m[o + 2] = t.omega;
      m[o + 3] = t.spin;
      m[o + 4] = t.steer;
      m[o + 5] = t.temp;
    });
  }

  private load(m: Moment) {
    const { car, driver } = this,
      { p, q, v, w } = car;
    for (let i = 0; i < 3; i++) {
      p[i] = m[i];
      v[i] = m[7 + i];
      w[i] = m[10 + i];
    }
    for (let i = 0; i < 4; i++) q[i] = m[3 + i];
    car.rpm = m[13];
    car.gear = m[14];
    car.shift = 0;
    this.cmd.throttle = m[15];
    this.cmd.brake = m[16];
    driver.drs = m[17];
    driver.wheel = m[18];
    this.damage = m[19];
    this.odometer = m[20];
    this.pull = m[BENT];
    car.wheels.forEach((t, i) => {
      const o = W0 + i * 6;
      t.s = m[o];
      t.ds = m[o + 1];
      t.omega = m[o + 2];
      t.spin = m[o + 3];
      t.steer = m[o + 4];
      t.temp = m[o + 5];
      t.u = t.v = t.slide = 0;
    });
    car.axes();
  }

  /** Between two moments dt apart; Hermite in position so that nothing ticks at the tape's 30 Hz. */
  private blend(a: Moment, b: Moment, t: number, dt: number, o: Moment) {
    for (let i = 0; i < N; i++) o[i] = a[i] + (b[i] - a[i]) * t;
    o[14] = t < 0.5 ? a[14] : b[14];
    for (let i = 0; i < 4; i++) {
      const k = W0 + i * 6 + 3;
      if (Math.abs(b[k] - a[k]) > 100) o[k] = b[k];
    }
    const s = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
    let l = 0;
    for (let i = 3; i < 7; i++) {
      o[i] = a[i] * (1 - t) + b[i] * s * t;
      l += o[i] * o[i];
    }
    l = 1 / Math.sqrt(l);
    for (let i = 3; i < 7; i++) o[i] *= l;
    if (dt > 0) {
      const t2 = t * t,
        t3 = t2 * t,
        h0 = 2 * t3 - 3 * t2 + 1,
        h1 = t3 - 2 * t2 + t,
        h2 = 3 * t2 - 2 * t3,
        h3 = t3 - t2;
      if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 6)
        for (let i = 0; i < 3; i++) o[i] = h0 * a[i] + h1 * dt * a[7 + i] + h2 * b[i] + h3 * dt * b[7 + i];
    }
  }

  private backwards(h: number) {
    const room = this.count - 1,
      stop = (!this.rewindHeld && this.tapeT > 2.4) || this.tapeT * (120 / EVERY) >= room - 1;
    this.rate = damp(this.rate, stop ? 0 : 3, stop ? 9 : 6, h);
    this.tapeT = Math.min(this.tapeT + this.rate * h, room / (120 / EVERY));
    const f = this.tapeT * (120 / EVERY),
      i = Math.min(room - 1, Math.floor(f)),
      at = (k: number) => this.tape[(this.head - 1 - k + KEEP * 2) % KEEP];
    this.blend(at(i + 1), at(i), 1 - (f - i), EVERY / 120, this.mix);
    this.load(this.mix);
    this.rewinding = Math.max(0.01, room / 30 - this.tapeT);
    if (stop && this.rate < 0.2) {
      this.rewinding = 0;
      this.head = (this.head - 1 - i + KEEP * 2) % KEEP;
      this.count = Math.max(0, this.count - 1 - i);
      this.driver.reset();
      this.driver.wheel = this.mix[18];
      this.body?.setEnabled(true);
      this.emit('rewind', { on: false });
      this.ctx.slowMo?.(0.35, 0.25); /* a breath to put the hands back on the wheel */
    }
  }

  private startRewind() {
    if (this.count < 12 || this.rewinding > 0) return;
    this.tapeT = this.rate = 0;
    this.rewinding = this.count / 30;
    this.pops = this.flipped = 0;
    this.emit('rewind', { on: true });
  }

  // ---------------------------------------------------------------- once per frame
  update(dt: number) {
    const { ctx, pilot, car } = this,
      I = ctx.input,
      horn = ctx.mode === 'drive' && I.held('horn') && this.control > 0;
    if (horn !== this.horn) {
      this.horn = horn;
      this.emit('horn', { on: horn });
    } // falls silent when a menu opens, too
    if (ctx.mode === 'drive' && dt > 0) {
      // E and the X button also shift: one press, one meaning
      const talk = ctx.missions?.wantsInteract && I.pressed('interact');
      if (I.pressed('shiftUp') && !talk) pilot.up = true;
      if (I.pressed('shiftDown') && !talk) pilot.down = true;
      if (I.pressed('drs')) this.driver.drsManual = !this.driver.drsManual;
      if (I.pressed('lights')) this.lights = ((this.lights + 1) % 3) as 0 | 1 | 2;
      if (I.pressed('indicatorLeft')) this.indicators = this.indicators === 1 ? 0 : 1;
      if (I.pressed('indicatorRight')) this.indicators = this.indicators === -1 ? 0 : -1;
      if (this.control > 0) {
        if (I.pressed('reset')) this.reset();
        if (I.pressed('rewind')) this.startRewind();
      }
      this.rewindHeld = I.held('rewind');
      // indicators cancel themselves after the turn, like the stalk does
      if (this.indicators) {
        this.turned += car.yawRate * dt * this.indicators;
        if (this.turned > 0.7 && Math.abs(car.yawRate) < 0.08) {
          this.indicators = 0;
          this.turned = 0;
        }
      } else this.turned = 0;
      if (I.device === 'gamepad') this.shiver(dt);
    }
    this.publish(ctx.alpha);
  }

  private buzz = 0;
  private tick14 = 0;

  /** Rumble that lasts: sliding tyres, coarse surfaces, the pulsing of ABS, traction control and limiter. Single thumps
   *  are sent where they happen. */
  private shiver(dt: number) {
    const { car } = this,
      I = this.ctx.input,
      W = car.wheels,
      v = Math.abs(this.speed),
      roll = clamp(v / 8),
      over = (a: number, b: number) => clamp(Math.max(W[a].slide, W[b].slide) * 2.7) * roll;
    this.buzz += dt;
    this.tick14 += dt;
    if (this.again > 0 && (this.again -= dt) <= 0) I.rumble(0, 0.3, 30);
    if (this.buzz > 0.1) {
      this.buzz = 0;
      const back = over(2, 3),
        front = over(0, 1),
        coarse = clamp((Math.max(...W.map(w => (w.contact ? w.surf.rough : 0))) - 0.003) / 0.004) * roll,
        strong = back * 0.7 + coarse * 0.15 + (v > 55 ? 0.05 : 0),
        weak = back * 0.1 + front * 0.6 + coarse * (0.25 + 0.25 * clamp(v / 25)) + (v > 55 ? 0.12 : 0);
      if (strong + weak > 0.03) I.rumble(strong, weak, 130, { right: back * 0.3 });
    }
    if (this.tick14 > 0.071) {
      this.tick14 = 0;
      if (car.absActive > 0.2) I.rumble(0, 0.25, 35, { left: 0.6 });
      if (car.tcActive > 0.3) I.rumble(0, 0.15, 35, { right: 0.45 });
      if (car.limiting) I.rumble(0.1, 0.5, 35, { right: 0.4 });
    }
  }

  /** Fill the public state for drawing, t of the way from the previous to the current fixed step. */
  private publish(t: number) {
    const { car, mix: m, cur, prev } = this,
      r = this.ctx.r;
    this.blend(prev, cur, Math.hypot(cur[0] - prev[0], cur[2] - prev[2]) > 5 ? 1 : t, 0, m);
    const [x, y, z, w] = [m[3], m[4], m[5], m[6]];
    const R0 = 1 - 2 * (y * y + z * z),
      R1 = 2 * (x * y + z * w),
      R2 = 2 * (x * z - y * w),
      U0 = 2 * (x * y - z * w),
      U1 = 1 - 2 * (x * x + z * z),
      U2 = 2 * (y * z + x * w),
      B0 = 2 * (x * z + y * w),
      B1 = 2 * (y * z - x * w),
      B2 = 1 - 2 * (x * x + y * y);
    const at = (a: number, b: number, c: number): Vec3 => [
      m[0] + R0 * a + U0 * b + B0 * c,
      m[1] + R1 * a + U1 * b + B1 * c,
      m[2] + R2 * a + U2 * b + B2 * c,
    ];
    this.pos = at(0, -S.cogH, MID);
    this.quat = [x, y, z, w];
    this.vel = [m[7], m[8], m[9]];
    this.angVel = [m[10], m[11], m[12]];
    this.accel = [...this.acc];
    this.yaw = Math.atan2(B0, B2);
    const back = this.rewinding > 0 ? -this.rate : 1;
    this.speed = -(
      B0 * m[7] +
      B1 * m[8] +
      B2 * m[9]
    ); /* on tape the speed of that moment, so the dial runs back with the film */
    const left = -(R0 * m[7] + R1 * m[8] + R2 * m[9]);
    this.driftAngle =
      Math.abs(this.speed) > 2.5 && this.rewinding <= 0
        ? Math.atan2(left, Math.abs(this.speed)) * smoothstep(2.5, 6, Math.abs(this.speed))
        : 0;
    this.rpm = m[13];
    this.gear = car.gear;
    this.reversing = car.gear < 0;
    this.throttle = m[15];
    this.brake = m[16];
    this.drs = m[17];
    this.clutch = car.clutch;
    this.steer = m[18] / S.steerMax;
    this.handbrake = this.pilot.hand;
    this.airborne = car.airTime;
    for (let i = 0; i < 4; i++) {
      const c = car.wheels[i],
        o = W0 + i * 6,
        s = this.wheels[i],
        a = c.a;
      s.pos = at(c.x, c.hub0 + Math.min(m[o], S.archRoom), c.z);
      s.spin = m[o + 3];
      s.steer = m[o + 4];
      s.camber = c.camber;
      s.omega = m[o + 2] * (this.rewinding > 0 ? back : 1);
      s.travel = clamp((m[o] + a.droop) / (a.bump + a.droop));
      s.load = c.load;
      s.contact = c.contact;
      const g = (1 - t) / 120,
        v = car.v;
      s.contactPos = [c.cx - v[0] * g, c.cy - v[1] * g, c.cz - v[2] * g];
      s.normal = [c.nx, c.ny, c.nz];
      s.tag = TAGS[c.tag];
      s.slipRatio = c.slipX;
      s.slipAngle = Math.atan(c.slipY);
      s.slide = this.rewinding > 0 ? 0 : c.slide;
      s.temp = m[o + 5];
    }
    r.frame.set('carPos', this.pos[0], this.pos[1], this.pos[2], this.yaw);
    r.frame.set('carVel', this.vel[0] * back, this.vel[1] * back, this.vel[2] * back, 0);
  }
}

export const createPlayer = (ctx: Ctx) => new Player(ctx);
