/** One vehicle: who drives it, the way it follows, and how its body moves along that way. No decisions here, those are
 *  in sim.ts. */
import type { Vec3 } from '../core/math';
import { clamp, wrapPi } from '../core/math';
import type { TrafficAgent, VehicleBody } from '../game/api';
import type { VehiclePose, VehicleSpec, VehicleState, VehicleVisual } from './models';
import { moduleSpans, pickModel, VEHICLE_SPECS } from './models';
import type { Net } from './net';

const LANES = 64,
  POINTS = 384;

/** A way through the lane graph as one line. Metres (`s`) run on from lane to lane, so nobody has to care where a lane
 *  ends. */
export class Track {
  /** lanes in order and the metre at which each begins */
  way = new Int32Array(LANES);
  from = new Float64Array(LANES);
  n = 0;
  P = new Float64Array(POINTS * 4);
  np = 0;
  /** result of at(): point, direction */
  x = 0;
  y = 0;
  z = 0;
  dx = 0;
  dz = -1;

  get end() {
    return this.np ? this.P[this.np * 4 - 1] : 0;
  }

  begin(net: Net, lane: number) {
    this.n = 0;
    this.np = 0;
    this.push(net, lane);
  }

  /** false when it is full */
  push(net: Net, lane: number): boolean {
    const a = net.at[lane],
      b = net.at[lane + 1],
      m = b - a;
    if (this.n >= LANES || this.np + m > POINTS) return false;
    const s0 = this.n ? this.from[this.n - 1] + net.len[this.way[this.n - 1]] : 0,
      { P } = this;
    let o = this.np * 4;
    for (let k = this.np ? a + 1 : a; k < b; k++, o += 4) {
      const q = k * 4;
      P[o] = net.P[q];
      P[o + 1] = net.P[q + 1];
      P[o + 2] = net.P[q + 2];
      P[o + 3] = s0 + net.P[q + 3];
    }
    this.np = o / 4;
    this.way[this.n] = lane;
    this.from[this.n++] = s0;
    return true;
  }

  /** forgets the lanes that end before metre s, returns how many */
  drop(net: Net, s: number): number {
    let k = 0;
    while (k < this.n - 1 && this.from[k + 1] < s) k++;
    if (!k) return 0;
    const s0 = this.from[k];
    let p = 0;
    while (p < this.np - 2 && this.P[p * 4 + 3] < s0 - 1e-6) p++;
    this.P.copyWithin(0, p * 4, this.np * 4);
    this.np -= p;
    this.way.copyWithin(0, k, this.n);
    this.from.copyWithin(0, k, this.n);
    this.n -= k;
    return k;
  }

  /** index of the piece that holds metre s */
  seg(s: number): number {
    const { P } = this;
    let a = 0,
      b = this.np - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (P[m * 4 + 3] <= s) a = m;
      else b = m;
    }
    return a;
  }

  /** point and direction at metre s, straight on beyond the ends */
  at(s: number) {
    const { P } = this,
      o = this.seg(s) * 4,
      L = P[o + 7] - P[o + 3] || 1,
      t = (s - P[o + 3]) / L,
      ex = P[o + 4] - P[o],
      ez = P[o + 6] - P[o + 2],
      h = Math.sqrt(ex * ex + ez * ez) || 1;
    this.x = P[o] + ex * t;
    this.y = P[o + 1] + (P[o + 5] - P[o + 1]) * clamp(t);
    this.z = P[o + 2] + ez * t;
    this.dx = ex / h;
    this.dz = ez / h;
  }
}

/** DRIVE follows its way. LOOSE was struck, the physics world moves it. WRECK stands where it stopped, hazards on. */
export const DRIVE = 0,
  LOOSE = 1,
  WRECK = 2;

/** why a driver stops at `auth` */
export const FREE = 0,
  RED = 1,
  SIGN = 2,
  YIELD = 3,
  ROOM = 4,
  HALT = 5,
  END = 6,
  DOORS = 7;

/** reasons nobody gets impatient about */
export const calm = (why: number) => why === RED || why === DOORS;

let serial = 0;

export class Veh implements TrafficAgent {
  // ---- what other modules see
  id = 0;
  kind: TrafficAgent['kind'] = 'sedan';
  pos: Vec3 = [0, -50, 0];
  vel: Vec3 = [0, 0, 0];
  yaw = 0;
  half: Vec3 = [0.9, 0.7, 2.3];
  braking = false;
  doors = false;
  indicator: -1 | 0 | 1 = 0;
  route?: string;
  // ---- body
  model = '';
  spec!: VehicleSpec;
  seed = 0;
  color: number | undefined;
  sign: number | undefined;
  /** length, half width, front bumper to front axle, axle distance */
  L = 4.6;
  hw = 0.93;
  front = 0.9;
  wb = 2.7;
  /** boxes: x y z yaw halfLength per module. Rigid vehicles have one, streetcars five */
  mods = 1;
  box = new Float64Array(25);
  /** module half lengths and middles, metres from the front */
  private spans: [number, number][] = [];
  rail = false;
  bike = false;
  heavy = false;
  // ---- driver
  /** metres of `track` at the front bumper, speed, acceleration now and wanted */
  s = 0;
  v = 0;
  acc = 0;
  cmd = 0;
  /** metres right of the lane middle: now, speed, wanted, and how briskly (rad/s); lane = the driver's own habit or a
   *  stop at the kerb */
  off = 0;
  offV = 0;
  offT = 0;
  brisk = 1.4;
  lane = 0;
  /** time gap s, standstill gap m, acceleration, comfortable braking m/s2, share of the limit, 0 timid .. 1 pushy, own
   *  top speed */
  T = 1.2;
  gap0 = 2;
  a = 1.6;
  b = 2;
  pace = 1;
  push = 0.5;
  vmax = 60;
  track = new Track();
  /** place in track of the lane under the front bumper */
  k = 0;
  /** how far it may go right now (metre of track) and why not farther */
  auth = Infinity;
  why = FREE;
  /** what holds up the whole queue it stands in */
  cause = FREE;
  /** per lane of the track: priority at the junction it leads through, and since when it has been waiting for its turn
   *  there (-1 = has set off) */
  rank = new Float32Array(LANES);
  since = new Float64Array(LANES);
  /** seconds: until the next thought, standing still, standing without a red light to blame, alive, unseen */
  tick = 0;
  still = 0;
  stuck = 0;
  age = 0;
  unseen = 0;
  /** lane whose stop line it has fully stopped at, lane whose yellow it runs; thoughts in a row that wanted to brake
   *  hard for somebody at a junction */
  halted = -1;
  run = -1;
  alarm = 0;
  /** gap to whoever is ahead, how fast that one goes, index of the obstacle's owner */
  gapA = 1e3;
  vA = 0;
  ahead = -1;
  /** id of whom it lets in ahead, 0 nobody */
  zips = 0;
  /** metres still to back up */
  back = 0;
  /** lane change: -1 left 1 right, seconds of blinking still to do; quiet time after one */
  side = 0;
  blink = 0;
  calm = 0;
  /** drives around something: from metre, to metre, by how much, how fast at most */
  round = { a: 0, b: -1, off: 0, cap: 8.5 };
  /** where it stops on purpose next: metre, seconds to stand there, transit stop id or -1 (delivery, passenger), how
   *  far toward the kerb; on = stands there */
  halt = { s: -1, wait: 0, stop: -1, side: 0, on: false };
  /** last transit stop served; doors 0 shut .. 1 open */
  served = -1;
  door = 0;
  mode = DRIVE;
  /** seconds since it was struck, and the game time when that happened */
  loose = 0;
  hitT = -99;
  /** seconds of hazard lights left */
  hazard = 0;
  siren = false;
  /** set by missions: never removed by the population, drives to `goal` */
  kept = false;
  /** metres to the goal from every lane */
  field: Float32Array | null = null;
  /** lanes of its transit line, in order */
  routeWay: Int32Array | null = null;
  speedCap = 0;
  /** transit line */
  line = -1;
  dir = 0;
  /** the player squeezes through: drift by `squeeze` until `squeezeT`, or drive slower until `shy` when there is no
   *  room */
  squeeze = 0;
  squeezeT = 0;
  shy = 0;
  /** how close he came in this pass, on which side, how fast, and when that was last reported (react.ts) */
  nearD = 99;
  nearOn = false;
  nearSide: -1 | 1 = 1;
  nearV = 0;
  nearT = -99;
  /** when it last honked, seconds of flashing high beams left, seconds of getting out of the way after the player
   *  honked */
  honkT = -99;
  flash = 0;
  nag = 0;
  // ---- picture
  /** front and rear axle on the road, trailer axle of the articulated bus */
  fx = 0;
  fy = 0;
  fz = 0;
  rx = 0;
  ry = 0;
  rz = 0;
  tx = 0;
  tz = 0;
  steer = 0;
  spin = 0;
  /** suspension (body.ts), and the sideways pull that drives it */
  pitch = 0;
  pitchV = 0;
  roll = 0;
  rollV = 0;
  lean = 0;
  /** a parked car that was struck: nobody inside */
  empty = false;
  visual: VehicleVisual | null = null;
  bodies: VehicleBody[] = [];
  poses: VehiclePose[] = [];

  state: VehicleState = {
    wheelSpin: 0,
    steer: 0,
    brake: false,
    reverse: false,
    indicator: 0,
    head: 0,
    doors: 0,
    pitch: 0,
    roll: 0,
  };

  /** a new vehicle in this object */
  make(kind: string, seed: number, o?: { color?: number; sign?: number }) {
    this.id = ++serial;
    this.seed = seed;
    this.color = o?.color;
    this.sign = o?.sign;
    const m = (this.model = pickModel(kind, seed)),
      S = (this.spec = VEHICLE_SPECS[m]),
      k = S.kind;
    this.kind = k === 'boxtruck' || k === 'garbage' ? 'truck' : k === 'ambulance' ? 'van' : k;
    this.half = S.half;
    this.L = S.half[2] * 2;
    this.hw = S.half[0];
    this.wb = S.wheelbase;
    this.front = S.half[2] + S.wheels[0][2];
    this.rail = k === 'streetcar';
    this.bike = k === 'cyclist' || k === 'courier';
    this.heavy = S.mass > 4000;
    const sp = moduleSpans(S);
    this.mods = sp.length;
    this.spans = sp.map(([a, b]) => [(b - a) / 2, (a + b) / 2]);
    sp.forEach(([a, b], i) => {
      this.box[i * 5 + 4] = (b - a) / 2;
    });
    while (this.poses.length < sp.length) this.poses.push({ pos: [0, 0, 0], q: [0, 0, 0, 1] });
    this.poses.length = sp.length;
    // drivers differ, the same seed always gives the same one
    const h = (n: number) => {
      const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    this.push = h(1);
    this.T = 1.65 - 0.75 * this.push;
    this.gap0 = 1.7 + h(2) * 0.9;
    this.a = 1.35 + 0.75 * this.push;
    this.b = 2;
    this.pace = 0.92 + 0.22 * this.push;
    this.vmax = 60;
    this.offT = this.lane = 0;
    if (this.heavy) {
      this.a = k === 'streetcar' ? 1.15 : 0.95;
      this.b = 1.5;
      this.pace = 0.9;
      this.T = 1.6;
    }
    if (this.rail) this.vmax = 13.5;
    if (this.bike) {
      this.a = 0.8;
      this.b = 2.2;
      this.vmax = k === 'courier' ? 6.6 + h(3) * 1.2 : 4.6 + h(3) * 1.8;
      this.T = 0.9;
      this.gap0 = 0.9;
      this.pace = 2;
    }
    this.v = this.acc = this.cmd = this.off = this.offV = 0;
    this.brisk = 1.4;
    this.auth = Infinity;
    this.why = this.cause = FREE;
    this.tick = h(4) / 15;
    this.still = this.stuck = this.age = this.unseen = 0;
    this.halted = this.run = -1;
    this.alarm = this.side = 0;
    this.blink = 0;
    this.calm = 2 + h(5) * 6;
    this.round.b = this.halt.s = this.halt.stop = this.served = -1;
    this.round.off = this.halt.side = this.door = 0;
    this.halt.on = false;
    this.mode = DRIVE;
    this.loose = this.hazard = 0;
    this.siren = this.kept = false;
    this.field = null;
    this.routeWay = null;
    this.speedCap = 0;
    this.line = -1;
    this.squeeze = this.squeezeT = this.shy = 0;
    this.nearD = 99;
    this.nearOn = false;
    this.nearT = this.honkT = this.hitT = -99;
    this.flash = this.nag = 0;
    this.doors = this.braking = false;
    this.indicator = 0;
    this.route = undefined;
    this.steer = this.pitch = this.pitchV = this.roll = this.rollV = this.lean = 0;
    this.empty = false;
    this.spin = h(6) * 6;
    this.gapA = 1e3;
    this.back = 0;
    this.ahead = -1;
  }

  /** puts the body on its way at once: rear axle straight behind the front one (or on the rails) */
  settle() {
    const t = this.track;
    if (!this.rail) {
      t.at(this.s - this.front - this.wb);
      this.rx = t.x - t.dz * this.off;
      this.rz = t.z + t.dx * this.off;
      this.ry = t.y;
      t.at(this.s - this.front);
      this.fx = t.x - t.dz * this.off;
      this.fz = t.z + t.dx * this.off;
      if (this.mods > 1) {
        const d = Math.hypot(this.fx - this.rx, this.fz - this.rz) || 1;
        this.tx = this.rx - ((this.fx - this.rx) / d) * 7;
        this.tz = this.rz - ((this.fz - this.rz) / d) * 7;
      }
    }
    this.place(0);
  }

  /** Rolls back by d metres. Now the rear axle leads, and the driver steers until the car is parallel to the lane
   *  again. */
  backUp(d: number) {
    const t = this.track;
    this.s -= d;
    while (this.k > 0 && t.from[this.k] > this.s) this.k--;
    this.spin -= d / this.spec.wheelRadius;
    t.at(this.s - this.front);
    this.rx += Math.sin(this.yaw) * d;
    this.rz += Math.cos(this.yaw) * d;
    const yaw = this.yaw + clamp(wrapPi(Math.atan2(-t.dx, -t.dz) - this.yaw), -0.2 * d, 0.2 * d);
    this.off = (this.rz - Math.cos(yaw) * this.wb - t.z) * t.dx - (this.rx - Math.sin(yaw) * this.wb - t.x) * t.dz;
  }

  /** front axle on the way, everything else follows it. dt = 0 only refreshes the pose */
  place(dt: number) {
    const t = this.track,
      v = this.v;
    if (this.rail) return this.onRails(dt);
    t.at(this.s - this.front);
    const fx = t.x - t.dz * this.off,
      fz = t.z + t.dx * this.off,
      way = Math.atan2(-t.dx, -t.dz);
    let dx = fx - this.rx,
      dz = fz - this.rz,
      d = Math.sqrt(dx * dx + dz * dz) || 1;
    this.fx = fx;
    this.fz = fz;
    this.fy = t.y;
    // a wheel only rolls the way it points: the rear axle is pulled along behind the front axle
    this.rx = fx - (dx / d) * this.wb;
    this.rz = fz - (dz / d) * this.wb;
    dx /= d;
    dz /= d;
    const yaw = Math.atan2(-dx, -dz),
      turn = wrapPi(yaw - this.yaw);
    this.yaw = yaw;
    t.at(this.s - this.front - this.wb);
    this.ry = t.y;
    if (dt > 0) {
      const steer = clamp(wrapPi(way + Math.atan2(-this.offV, Math.max(v, 1.5)) - yaw), -0.62, 0.62),
        k = 1 - Math.exp(-dt * 9);
      this.steer += (steer - this.steer) * k;
      this.lean += (clamp((turn / dt) * v, -6, 6) - this.lean) * (1 - Math.exp(-dt * 4));
    }
    const mid = this.L / 2 - this.front,
      y = this.fy + ((this.ry - this.fy) * mid) / this.wb;
    this.setBox(
      0,
      fx - dx * (this.mods > 1 ? this.spans[0][1] - this.front : mid),
      y,
      fz - dz * (this.mods > 1 ? this.spans[0][1] - this.front : mid),
      yaw,
    );
    if (this.mods > 1) {
      const hinge = this.spans[0][0] * 2 - this.front,
        hx = fx - dx * hinge,
        hz = fz - dz * hinge,
        ex = hx - this.tx,
        ez = hz - this.tz,
        e = Math.sqrt(ex * ex + ez * ez) || 1,
        arm = this.spans[1][0] * 1.15;
      this.tx = hx - (ex / e) * arm;
      this.tz = hz - (ez / e) * arm;
      this.setBox(1, hx - (ex / e) * this.spans[1][0], this.ry, hz - (ez / e) * this.spans[1][0], Math.atan2(-ex, -ez));
    }
    this.pos[0] = fx - dx * mid;
    this.pos[1] = y;
    this.pos[2] = fz - dz * mid;
    this.vel[0] = dx * v;
    this.vel[1] = ((this.fy - this.ry) / this.wb) * v;
    this.vel[2] = dz * v;
  }

  /** Streetcar: the three bogies are on the rails, modules 0, 2 and 4 sit on them, 1 and 3 hang between their
   *  neighbours. */
  private onRails(dt: number) {
    const t = this.track,
      B = this.spec.bogies!,
      b = this.box,
      was = b[3];
    for (let i = 0; i < 3; i++) {
      t.at(this.s - B[i] + 0.93);
      const ax = t.x,
        ay = t.y,
        az = t.z;
      t.at(this.s - B[i] - 0.93);
      const px = (ax + t.x) / 2,
        pz = (az + t.z) / 2,
        py = (ay + t.y) / 2,
        yaw = Math.atan2(-(ax - t.x), -(az - t.z)),
        m = i * 2,
        r = this.spans[m][1] - B[i];
      this.setBox(m, px + Math.sin(yaw) * r, py, pz + Math.cos(yaw) * r, yaw);
    }
    for (let m = 1; m < 4; m += 2) {
      const a = (m - 1) * 5,
        c = (m + 1) * 5,
        ax = b[a] + Math.sin(b[a + 3]) * b[a + 4],
        az = b[a + 2] + Math.cos(b[a + 3]) * b[a + 4],
        cx = b[c] - Math.sin(b[c + 3]) * b[c + 4],
        cz = b[c + 2] - Math.cos(b[c + 3]) * b[c + 4];
      this.setBox(m, (ax + cx) / 2, (b[a + 1] + b[c + 1]) / 2, (az + cz) / 2, Math.atan2(-(ax - cx), -(az - cz)));
    }
    // the middle module does not sit exactly in the middle
    const c = this.spans[2][1] - this.L / 2;
    this.pos[0] = b[10] - Math.sin(b[13]) * c;
    this.pos[1] = b[11];
    this.pos[2] = b[12] - Math.cos(b[13]) * c;
    this.yaw = b[13];
    this.vel[0] = -Math.sin(b[13]) * this.v;
    this.vel[1] = 0;
    this.vel[2] = -Math.cos(b[13]) * this.v;
    this.fx = b[0];
    this.fy = b[1];
    this.fz = b[2];
    if (dt > 0) this.lean += (clamp((wrapPi(b[3] - was) / dt) * this.v, -3, 3) - this.lean) * (1 - Math.exp(-dt * 3));
  }

  private setBox(i: number, x: number, y: number, z: number, yaw: number) {
    const b = this.box,
      o = i * 5;
    b[o] = x;
    b[o + 1] = y;
    b[o + 2] = z;
    b[o + 3] = yaw;
  }
}
