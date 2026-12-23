/** The car as a machine: one rigid body, four sprung hubs with brush-style tyres, engine, clutch, gearbox, limited-slip
 *  diff, brakes, aero. Pure maths in double precision with no engine or DOM imports, so the tests drive it headless.
 *  Everything runs at 960 Hz inside a 120 Hz step. Axes: body frame +X right, +Y up, -Z forward, origin at the centre
 *  of gravity. Lateral tyre quantities are positive to the LEFT, like yaw. */
import { clamp, lerp, smoothstep } from '../core/math';
import { SPEC, type AxleSpec } from './spec';
import { PAINT, RAIL, relief, surfaceAt, type RoadState, type SurfaceRow } from './surfaces';

export const SUB = 8;

const G = 9.81,
  S = SPEC,
  NOM = 4000; // N, tyre reference load

/** What a wheel stands on during a step: the plane under the hub plus, near a kerb, the edge that the tread touches
 *  first. */
export interface Contact {
  hit: boolean;
  px: number;
  py: number;
  pz: number;
  nx: number;
  ny: number;
  nz: number;
  tag: number;
  /** share of the tread on streetcar rail and on painted lines */
  steel: number;
  paint: number;
  edge: boolean;
  ex: number;
  ey: number;
  ez: number;
}

export interface Ground {
  /** plane below (x,y,z) looking along the unit vector d; false when there is nothing within len */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, c: Contact): boolean;
  /** lower a tyre (axle direction a) along d: distance until it touches, or len. Leaves the touch point in c.ex..ez */
  sweep(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    len: number,
    radius: number,
    halfWidth: number,
    ax: number,
    ay: number,
    az: number,
    c: Contact,
  ): number;
  /** rails and paint lie on top of the plane in c: look across the tread (o = half its width) and back along the way of
   *  one step (b), fill c.steel and c.paint */
  cover(c: Contact, ox: number, oz: number, bx: number, bz: number): void;
}

export const newContact = (): Contact => ({
  hit: false,
  px: 0,
  py: 0,
  pz: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  tag: 0,
  steel: 0,
  paint: 0,
  edge: false,
  ex: 0,
  ey: 0,
  ez: 0,
});

export class Wheel {
  readonly front: boolean;
  readonly side: -1 | 1;
  readonly a: AxleSpec;
  readonly x: number;
  readonly z: number;
  /** static load N */
  readonly rest: number;
  /** hub height below the cg at rest */
  readonly hub0: number;
  readonly spring0: number;
  c = newContact();
  near = false;
  /** fades out after a kerb strike */
  kerb = 0;
  /** suspension travel from rest (+ = compressed) and its rate, wheel speed, roll angle */
  s = 0;
  ds = 0;
  omega = 0;
  spin = 0;
  /** tread deflection, the brush state behind slip */
  u = 0;
  v = 0;
  steer = 0;
  camber = 0;
  temp = 62;
  load = 0;
  fx = 0;
  fy = 0;
  slipX = 0;
  slipY = 0;
  slide = 0;
  re = 0.35;
  contact = false;
  grip = 1;
  peakX = 0.1;
  peakY = 0.12;
  vx = 0;
  vy = 0;
  /** brake torque after ABS, for the disc glow and the squeal */
  brake = 0;
  /** contact point */
  cx = 0;
  cy = 0;
  cz = 0;
  nx = 0;
  ny = 1;
  nz = 0;
  surf: SurfaceRow = { dry: 1, wet: 1, roll: 0.012, rough: 0, peak: 1, slide: 0.87 };
  /** torques gathered during a sub-step */
  tq = 0;

  /** what the wheel stands on for ears and eyes. A rail is narrower than the tread: only a wheel that crosses it has
   *  all of its width on steel */
  get tag() {
    const c = this.c;
    return c.steel > 0.9 ? RAIL : c.paint > 0.5 ? PAINT : c.tag;
  }

  constructor(i: number) {
    this.front = i < 2;
    this.side = i & 1 ? 1 : -1;
    const a = (this.a = (this.front ? S.front : S.rear) as AxleSpec);
    this.x = this.side * a.halfTrack;
    this.z = this.front ? S.zF : S.zR;
    this.rest = (S.mass * G * (this.front ? S.frontShare : 1 - S.frontShare)) / 2;
    this.spring0 = this.rest - a.unsprung * G;
    this.hub0 = a.radius - this.rest / a.tyreK - S.cogH;
    this.re = a.radius;
  }
}

/** Everything the driver and the assists ask of the machine for one step. */
export interface Command {
  /** road-wheel angle, radians, + left */
  steer: number;
  throttle: number;
  brake: number;
  hand: number;
  /** -1 reverse, 0 neutral, 1..7 */
  gear: number;
  /** slip the ABS holds (0 = off) and the driven wheels may reach (0 = off) */
  abs: number;
  tc: number;
  /** engine speed the launch clutch works around, rpm (0 = normal) */
  launch: number;
  /** direct yaw torque from the stability system, N m */
  yaw: number;
  /** 0..1 rear flap open, 0..1 flap up as an air brake, 0..1 slipstream */
  drs: number;
  airbrake: number;
  draft: number;
  engineOn: boolean;
}

export const newCommand = (): Command => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  hand: 0,
  gear: 1,
  abs: 1,
  tc: 0.2,
  launch: 0,
  yaw: 0,
  drs: 0,
  airbrake: 0,
  draft: 0,
  engineOn: true,
});

const lut = (x: number, xs: readonly number[], ys: readonly number[]) => {
  let i = 1;
  while (i < xs.length - 1 && x > xs[i]) i++;
  const t = clamp((x - xs[i - 1]) / (xs[i] - xs[i - 1]));
  return ys[i - 1] + (ys[i] - ys[i - 1]) * t;
};

export const torqueAt = (rpm: number) => lut(rpm, S.engine.rpm, S.engine.nm);
const RPM = 30 / Math.PI;

/** A tyre squashed to the rim gives instead of launching the car. Kerbs are softened much earlier than landings: a
 *  thump, not a ramp. */
const soft = (N: number, kerb: number) => {
  const lim = S.thump[0] + (S.thump[1] - S.thump[0]) * Math.min(1, kerb);
  return N < lim ? N : lim + (N - lim) * 0.22;
};

export class Car {
  /** centre of gravity, attitude, velocity, spin: world frame */
  readonly p = new Float64Array([0, S.cogH, 0]);
  readonly q = new Float64Array([0, 0, 0, 1]);
  readonly v = new Float64Array(3);
  readonly w = new Float64Array(3);
  /** acceleration of the last sub-step and the mean over the step (what a passenger feels, without gravity) */
  readonly acc = new Float64Array(3);
  readonly alpha = new Float64Array(3);
  readonly meanAcc = new Float64Array(3);
  /** body axes in world space, columns right, up, back */
  readonly R = new Float64Array(9);
  readonly wheels = [0, 1, 2, 3].map(i => new Wheel(i));
  rpm = S.engine.idle;
  engineTorque = 0;
  private thr = 0;
  private press = 0;
  private limiter = 0;
  limiting = false;
  /** gear in mesh, the one being engaged and seconds left of the shift */
  gear = 1;
  shift = 0;
  private shiftLen = 1;
  /** engine and gearbox still turn at different speeds after an upshift */
  private meet = false;
  clutch = 0;
  absActive = 0;
  tcActive = 0;
  airTime = 0;
  downforce = 0;
  drag = 0;
  roadGrip = 1;
  /** 1 when a jump ends, gone half a second later: dampers and tyres swallow the landing, or they would throw the car
   *  up again */
  private squat = 0;
  private ground: Ground;
  readonly road: RoadState;

  constructor(ground: Ground, road: RoadState) {
    this.ground = ground;
    this.road = road;
    this.axes();
  }

  // ---- state helpers
  axes() {
    const [x, y, z, w] = this.q,
      R = this.R;
    R[0] = 1 - 2 * (y * y + z * z);
    R[1] = 2 * (x * y + z * w);
    R[2] = 2 * (x * z - y * w);
    R[3] = 2 * (x * y - z * w);
    R[4] = 1 - 2 * (x * x + z * z);
    R[5] = 2 * (y * z + x * w);
    R[6] = 2 * (x * z + y * w);
    R[7] = 2 * (y * z - x * w);
    R[8] = 1 - 2 * (x * x + y * y);
  }

  get forwardSpeed() {
    const R = this.R,
      v = this.v;
    return -(R[6] * v[0] + R[7] * v[1] + R[8] * v[2]);
  }

  get leftSpeed() {
    const R = this.R,
      v = this.v;
    return -(R[0] * v[0] + R[1] * v[1] + R[2] * v[2]);
  }

  get yawRate() {
    const R = this.R,
      w = this.w;
    return R[3] * w[0] + R[4] * w[1] + R[5] * w[2];
  }

  get ratio() {
    const g = S.gears;
    return this.gear === 0 ? 0 : this.gear < 0 ? -g.reverse * g.final : g.ratio[this.gear - 1] * g.final;
  }

  /** Put the car down at rest height: ground point under the middle of the wheelbase, yaw, forward speed. */
  place(x: number, y: number, z: number, yaw: number, speed: number, n: readonly number[] = [0, 1, 0]) {
    const s = Math.sin(yaw / 2),
      c = Math.cos(yaw / 2),
      ang = Math.acos(clamp(n[1], -1, 1)),
      l = Math.hypot(n[2], n[0]) || 1,
      ts = Math.sin(ang / 2),
      ax = (n[2] / l) * ts,
      az = (-n[0] / l) * ts,
      tw = Math.cos(ang / 2),
      q = this.q;
    q[0] = ax * c - az * s;
    q[1] = tw * s;
    q[2] = az * c + ax * s;
    q[3] = tw * c;
    this.axes();
    const R = this.R,
      mid = (S.zF + S.zR) / 2; // tilt onto the slope after yawing
    for (let i = 0; i < 3; i++) {
      this.p[i] = [x, y, z][i] + R[3 + i] * S.cogH - R[6 + i] * mid;
      this.v[i] = -R[6 + i] * speed;
      this.w[i] = this.acc[i] = this.alpha[i] = this.meanAcc[i] = 0;
    }
    for (const w of this.wheels) {
      w.c.hit = false;
      w.s = w.ds = w.u = w.v = w.steer = w.slide = 0;
      w.omega = speed / w.a.radius;
      w.load = w.rest;
      w.contact = true;
    }
    this.gear = speed < -0.5 ? -1 : 1;
    if (speed > 12) while (this.gear < 7 && (speed / S.rear.radius) * this.ratio * RPM > 7600) this.gear++;
    this.shift = this.thr = this.press = this.held = 0;
    this.meet = false;
    this.rpm = Math.max(S.engine.idle, (speed / S.rear.radius) * this.ratio * RPM);
    this.airTime = this.squat = 0;
  }

  /** Start a gear change. The PDK has the next gear waiting, so torque only dips. */
  engage(gear: number) {
    if (gear === this.gear) return;
    const up = gear > this.gear && this.gear > 0;
    this.shiftLen = this.shift = this.gear > 0 && gear > 0 ? (up ? S.gears.shiftUp : S.gears.shiftDown) : 0.16;
    this.gear = gear;
    this.meet = up;
  }

  /** The plane under the hub. The chamfer or the face of a kerb is nothing to stand on: over one, the wheel keeps the
   *  plane it had and leaves the rest to the edge. */
  private plane(w: Wheel, x: number, y: number, z: number, len: number) {
    const R = this.R,
      c = w.c,
      { hit, px, py, pz, nx, ny, nz, tag } = c;
    c.hit = this.ground.ray(x, y, z, -R[3], -R[4], -R[5], len, c);
    if (c.hit && R[3] * c.nx + R[4] * c.ny + R[5] * c.nz < 0.8) {
      c.hit = hit;
      c.px = px;
      c.py = py;
      c.pz = pz;
      c.nx = nx;
      c.ny = ny;
      c.nz = nz;
      c.tag = tag;
    }
  }

  /** Which ground features matter to this wheel during the coming step. Flat ground needs one plane; a kerb nearby
   *  switches the wheel to per-sub-step sweeps. */
  private scan(w: Wheel, H: number) {
    const R = this.R,
      p = this.p,
      v = this.v,
      a = w.a,
      c = w.c,
      ly = w.hub0 + w.s,
      up = 0.45,
      half = H / 2;
    const rx = R[0] * w.x + R[3] * ly + R[6] * w.z,
      ry = R[1] * w.x + R[4] * ly + R[7] * w.z,
      rz = R[2] * w.x + R[5] * ly + R[8] * w.z;
    const x = p[0] + rx + v[0] * half + R[3] * up,
      y = p[1] + ry + v[1] * half + R[4] * up,
      z = p[2] + rz + v[2] * half + R[5] * up,
      len = up + a.radius + a.droop + 0.12;
    c.edge = false;
    this.plane(w, x, y, z, len);
    c.steel = c.paint = 0;
    if (c.hit) {
      this.ground.cover(c, R[0] * a.width * 0.5, R[2] * a.width * 0.5, v[0] * H, v[2] * H);
      this.feel(w);
    }
    const rad = a.radius + Math.hypot(v[0], v[2]) * half + 0.06,
      toi = this.ground.sweep(x, y, z, -R[3], -R[4], -R[5], len, rad, a.width / 2 + 0.03, R[0], R[1], R[2], c),
      un = R[3] * c.nx + R[4] * c.ny + R[5] * c.nz;
    const flat = c.hit ? ((x - c.px) * c.nx + (y - c.py) * c.ny + (z - c.pz) * c.nz - rad) / un : len;
    w.near = toi < flat - 0.014; // something stands above the plane under the hub
  }

  /** Grip under the tread, mixed from everything it touches */
  private feel(w: Wheel) {
    const c = w.c,
      o = w.surf,
      sp = Math.hypot(this.v[0], this.v[2]),
      m = this.patch;
    surfaceAt(c.tag, this.road, sp, o);
    for (let k = 0; k < 2; k++) {
      const share = k ? c.paint : c.steel * 0.4; /* a rail head is 7 cm wide, the bitmap it comes from is coarser */
      if (share <= 0) continue;
      surfaceAt(k ? PAINT : RAIL, this.road, sp, m);
      o.dry = o.wet = lerp(o.dry, m.dry, share);
      o.roll = lerp(o.roll, m.roll, share);
      o.rough = lerp(o.rough, m.rough, share);
      o.peak = lerp(o.peak, m.peak, share);
      o.slide = lerp(o.slide, m.slide, share);
    }
  }

  private patch: SurfaceRow = { dry: 1, wet: 1, roll: 0, rough: 0, peak: 1, slide: 1 };

  private probe(w: Wheel, x: number, y: number, z: number, ax: number, ay: number, az: number) {
    const R = this.R,
      a = w.a,
      c = w.c,
      up = 0.4,
      len = up + a.radius + a.droop + 0.12;
    x += R[3] * up;
    y += R[4] * up;
    z += R[5] * up;
    this.plane(w, x, y, z, len);
    const toi = this.ground.sweep(x, y, z, -R[3], -R[4], -R[5], len, a.radius, a.width / 2, ax, ay, az, c);
    c.edge = false;
    if (toi >= len - 1e-3 || toi < 0.1) return; // nothing there, or a wall: that is the bodywork's business
    // an edge is a touch point that sticks out of the plane under the hub
    const above = c.hit ? (c.ex - c.px) * c.nx + (c.ey - c.py) * c.ny + (c.ez - c.pz) * c.nz : 1;
    c.edge = above > 0.008;
  }

  step(H: number, cmd: Command) {
    const h = H / SUB,
      W = this.wheels,
      { p, q, v, w, R, acc, alpha, meanAcc } = this,
      E = S.engine,
      I = S.inertia,
      f0 = this.v[0],
      f1 = this.v[1],
      f2 = this.v[2];
    this.axes();
    let grip = 0;
    for (const wh of W) {
      this.scan(wh, H);
      grip += wh.surf.dry / 4;
    }
    this.roadGrip = grip;
    {
      // Ackermann in front, rear axle steering against (slow) or with (fast) the front
      const sf = cmd.steer,
        turn = Math.abs(sf) > 1e-4 ? S.wheelbase / Math.tan(sf) : 0,
        rear = clamp(
          sf * lerp(S.rearSteer[0], S.rearSteer[1], smoothstep(11, 25, Math.abs(this.forwardSpeed))),
          -S.rearSteerMax,
          S.rearSteerMax,
        );
      for (const t of W)
        t.steer = t.front ? (turn ? lerp(sf, Math.atan(S.wheelbase / (turn + t.x)), S.ackermann) : sf) : rear;
    }
    for (const t of W) t.kerb = Math.max(0, t.kerb - H * 9);
    this.absActive = Math.max(0, this.absActive - H * 6);
    this.tcActive = Math.max(0, this.tcActive - H * 6);
    this.limiting = false;
    for (let k = 0; k < SUB; k++) {
      if (k) this.axes();
      const r0 = R[0],
        r1 = R[1],
        r2 = R[2],
        u0 = R[3],
        u1 = R[4],
        u2 = R[5],
        b0 = R[6],
        b1 = R[7],
        b2 = R[8];
      let Fx = 0,
        Fy = -S.mass * G,
        Fz = 0,
        Tx = 0,
        Ty = 0,
        Tz = 0;
      // ---- air
      {
        const vf = -(b0 * v[0] + b1 * v[1] + b2 * v[2]),
          vl = -(r0 * v[0] + r1 * v[1] + r2 * v[2]),
          sp = Math.hypot(v[0], v[1], v[2]),
          A = S.aero,
          qd = 0.5 * A.rho,
          shade = 1 - 0.32 * cmd.draft;
        const cda = (A.cdA + (A.cdaDrs - A.cdA) * cmd.drs + (A.cdaAirbrake - A.cdA) * cmd.airbrake) * shade,
          D = qd * cda * sp,
          lift = qd * vf * Math.abs(vf) * (vf > 0 ? 1 : 0.2) * (1 - 0.25 * cmd.draft),
          keep = 1 + (A.drsLift - 1) * cmd.drs,
          Lf = lift * A.clFront * (0.5 + 0.5 * keep),
          Lr = lift * A.clRear * keep;
        const side = -qd * A.side * vl * sp,
          L = Lf + Lr;
        Fx -= v[0] * D + u0 * L + r0 * side;
        Fy -= v[1] * D + u1 * L + r1 * side;
        Fz -= v[2] * D + u2 * L + r2 * side;
        // downforce acts at the axles, side force a little behind the centre of gravity: both give moments about the
        // body axes
        const pitch = -(Lf * S.zF + Lr * S.zR),
          yaw = side * 0.25;
        Tx -= r0 * pitch;
        Ty -= r1 * pitch;
        Tz -= r2 * pitch;
        Tx -= u0 * yaw;
        Ty -= u1 * yaw;
        Tz -= u2 * yaw;
        this.downforce = L;
        this.drag = D * sp;
      }
      // ---- wheels: tyre contact, brush forces, hub motion
      for (let i = 0; i < 4; i++) {
        const t = W[i],
          a = t.a,
          c = t.c,
          o = W[i ^ 1],
          ly = t.hub0 + t.s,
          rx = r0 * t.x + u0 * ly + b0 * t.z,
          ry = r1 * t.x + u1 * ly + b1 * t.z,
          rz = r2 * t.x + u2 * ly + b2 * t.z,
          hx = p[0] + rx,
          hy = p[1] + ry,
          hz = p[2] + rz;
        // toe-in and its change with travel, compliance (front gives way outwards, rear inwards: both calm the car),
        // camber gain of a double wishbone, caster lean
        const d = t.steer + t.side * (a.toe + a.bumpToe * t.s) + (t.front ? -1e-6 : 1e-6) * t.fy,
          cs = Math.cos(d),
          sn = Math.sin(d),
          lean = t.side * (a.camber + a.camberGain * t.s) - (t.front ? 0.13 * d : 0);
        t.camber = t.side * lean;
        const R0 = r0 * cs - b0 * sn,
          R1 = r1 * cs - b1 * sn,
          R2 = r2 * cs - b2 * sn,
          ax = R0 - u0 * lean,
          ay = R1 - u1 * lean,
          az = R2 - u2 * lean;
        if (t.near && !(k & 1)) {
          this.probe(t, hx, hy, hz, ax, ay, az);
          if (c.hit) this.feel(t);
        }
        // hub velocity
        const vx = v[0] + w[1] * rz - w[2] * ry + u0 * t.ds,
          vy = v[1] + w[2] * rx - w[0] * rz + u1 * t.ds,
          vz = v[2] + w[0] * ry - w[1] * rx + u2 * t.ds;
        let N = 0,
          fx = 0,
          fy = 0,
          fz = 0,
          cx = hx - u0 * a.radius,
          cy = hy - u1 * a.radius,
          cz = hz - u2 * a.radius;
        if (c.hit) {
          const nx = c.nx,
            ny = c.ny,
            nz = c.nz,
            gap = (hx - c.px) * nx + (hy - c.py) * ny + (hz - c.pz) * nz,
            pen = a.radius - gap + t.surf.rough * relief(hx, hz) + c.steel * S.railLip;
          if (pen > 0) {
            const off = vx * nx + vy * ny + vz * nz;
            N = a.tyreK * pen - a.tyreC * off;
            N = N < 0 ? 0 : soft(N, t.kerb);
            if (off > 0) N *= 1 - this.squat * 0.9 * Math.min(1, off * 3);
          } // squashed by a landing, it gives little of that back
          cx = hx - nx * gap;
          cy = hy - ny * gap;
          cz = hz - nz * gap;
          t.nx = nx;
          t.ny = ny;
          t.nz = nz;
          if (N > 0) {
            // directions in the contact plane: forward = n x axle, left = n x forward
            let gx = ny * az - nz * ay,
              gy = nz * ax - nx * az,
              gz = nx * ay - ny * ax;
            const gl = 1 / Math.hypot(gx, gy, gz);
            gx *= gl;
            gy *= gl;
            gz *= gl;
            const lx = ny * gz - nz * gy,
              lyy = nz * gx - nx * gz,
              lz = nx * gy - ny * gx;
            const qx = cx - p[0],
              qy = cy - p[1],
              qz = cz - p[2],
              px = v[0] + w[1] * qz - w[2] * qy,
              py = v[1] + w[2] * qx - w[0] * qz,
              pz = v[2] + w[0] * qy - w[1] * qx,
              V = px * gx + py * gy + pz * gz,
              L = px * lx + py * lyy + pz * lz;
            const re = a.radius - pen * 0.35,
              roll = t.omega * re,
              sx = roll - V,
              sy = -L,
              ref = Math.max(Math.abs(roll), Math.hypot(V, L));
            t.re = re;
            t.vx = V;
            t.vy = L;
            t.u = (t.u + h * sx) / (1 + (h * ref) / a.relaxX);
            t.v = (t.v + h * sy) / (1 + (h * ref) / a.relaxY);
            const slow = ref < 4 ? 0.016 * (1 - ref / 4) : 0;
            // inclination to the road: camber thrust plus the grip lost when the tread stands on its shoulder
            const inc = -(ax * nx + ay * ny + az * nz),
              kx = (t.u + slow * sx) / a.relaxX,
              ky = (t.v + slow * sy) / a.relaxY - inc * 0.09,
              soft = t.surf.peak * (1 + 0.1 * (N / NOM - 1)),
              pX = a.peakX * soft,
              pY = a.peakY * soft;
            const e0 = kx / pX,
              e1 = ky / pY,
              rho = Math.hypot(e0, e1) + 1e-9,
              C = 2 - (2 / Math.PI) * Math.asin(t.surf.slide),
              B = Math.tan(Math.PI / (2 * C)),
              f = Math.sin(C * Math.atan(B * rho));
            let d0 = e0 / rho,
              d1 = e1 / rho;
            if (rho > 1) {
              const m = Math.min(1, (rho - 1) / 2),
                s0 = kx * 0.8,
                l = Math.hypot(s0, ky) + 1e-9;
              d0 += (s0 / l - d0) * m;
              d1 += (ky / l - d1) * m;
              const n = 1 / Math.hypot(d0, d1);
              d0 *= n;
              d1 *= n;
            }
            const heat = (t.temp - 85) / 75,
              off = inc * Math.sign(ky) + 0.045,
              g = t.surf.dry * (1 - 0.055 * heat * heat) * Math.max(0.62, 1 - a.load * (N / NOM - 1)) * f * N;
            t.grip = t.surf.dry;
            t.peakX = pX;
            t.peakY = pY;
            const X = g * a.muX * d0,
              Y = g * a.mu * d1 * (1 - 5 * off * off);
            t.fx = X;
            t.fy = Y;
            t.slipX = kx;
            t.slipY = ky;
            t.slide = clamp((rho - 0.9) / 2.2);
            fx = nx * N + gx * X + lx * Y;
            fy = ny * N + gy * X + lyy * Y;
            fz = nz * N + gz * X + lz * Y;
            t.tq = -X * re - t.surf.roll * N * re * Math.tanh(roll * 4);
            // heat: sliding power in, air and road out
            t.temp +=
              h *
              ((Math.abs(X * sx) + Math.abs(Y * sy)) * 2.1e-4 - (t.temp - 30) * (0.012 + 0.0011 * ref) + 0.0085 * ref);
          }
        }
        if (N <= 0) {
          t.fx = t.fy = t.tq = t.slide = t.slipX = t.slipY = 0;
          t.u *= 0.9;
          t.v *= 0.9;
        }
        t.load = N;
        t.contact = N > 0;
        t.cx = cx;
        t.cy = cy;
        t.cz = cz;
        let qx = cx - p[0],
          qy = cy - p[1],
          qz = cz - p[2];
        Fx += fx;
        Fy += fy;
        Fz += fz;
        Tx += qy * fz - qz * fy;
        Ty += qz * fx - qx * fz;
        Tz += qx * fy - qy * fx;
        let Q =
          fx * u0 +
          fy * u1 +
          fz * u2 +
          t.side * (a.rc / a.halfTrack) * (fx * r0 + fy * r1 + fz * r2) -
          (t.front ? a.anti : -a.anti) * (fx * b0 + fy * b1 + fz * b2);
        if (c.edge) {
          // tyre wrapped around a kerb edge
          let ex = hx - c.ex,
            ey = hy - c.ey,
            ez = hz - c.ez;
          const lat = ex * ax + ey * ay + ez * az;
          ex -= ax * lat;
          ey -= ay * lat;
          ez -= az * lat;
          const dist = Math.hypot(ex, ey, ez) + 1e-9,
            pen = a.radius - dist,
            over = a.width / 2 - Math.abs(lat);
          if (pen > 0 && over > 0) {
            let nx = ex / dist,
              ny = ey / dist,
              nz = ez / dist,
              k = a.tyreK * 0.55,
              depth = pen;
            const sg = Math.sign(lat);
            if (over < Math.min(pen, 0.07)) {
              nx = ax * sg * 0.92 + u0 * 0.4;
              ny = ay * sg * 0.92 + u1 * 0.4;
              nz = az * sg * 0.92 + u2 * 0.4;
              depth = over;
              k = 260e3;
            } // sidewall rubbing along the kerb face
            else {
              const upn = nx * u0 + ny * u1 + nz * u2,
                hxn = nx - u0 * upn,
                hyn = ny - u1 * upn,
                hzn = nz - u2 * upn,
                hl = Math.hypot(hxn, hyn, hzn),
                m = Math.min(hl, 0.8 * upn) / (hl + 1e-9);
              nx = u0 * upn + hxn * m;
              ny = u1 * upn + hyn * m;
              nz = u2 * upn + hzn * m;
            }
            t.kerb = 1.6;
            const M = soft(Math.max(0, k * depth - a.tyreC * (vx * nx + vy * ny + vz * nz)), 1);
            const ex2 = nx * M,
              ey2 = ny * M,
              ez2 = nz * M;
            qx = c.ex - p[0];
            qy = c.ey - p[1];
            qz = c.ez - p[2];
            Fx += ex2;
            Fy += ey2;
            Fz += ez2;
            Tx += qy * ez2 - qz * ey2;
            Ty += qz * ex2 - qx * ez2;
            Tz += qx * ey2 - qy * ex2;
            Q += ex2 * u0 + ey2 * u1 + ez2 * u2;
            t.load += M;
            t.contact = true;
          }
        }
        // spring, bump stop, damper (digressive), anti-roll bar
        const s = t.s,
          ds = t.ds,
          over = s - a.stop;
        let Fs =
          t.spring0 + a.k * s * (1 + a.prog * Math.max(0, s)) + (over > 0 ? a.stopK * over * (1 + 14 * over) : 0);
        if (Fs < 0) Fs = 0;
        Fs +=
          ((ds > 0 ? a.cBump * (1 + this.squat) : a.cReb * (1 + 3 * this.squat)) * ds) / (1 + Math.abs(ds) * 0.9) +
          a.arb * (s - o.s);
        const ap =
          (acc[0] + alpha[1] * rz - alpha[2] * ry) * u0 +
          (acc[1] + alpha[2] * rx - alpha[0] * rz) * u1 +
          (acc[2] + alpha[0] * ry - alpha[1] * rx) * u2;
        let nds = ds + h * ((Q - Fs) / a.unsprung - G * u1 - ap);
        let ns = s + nds * h;
        if (ns > a.bump) {
          ns = a.bump;
          nds = Math.min(nds, 0);
        } else if (ns < -a.droop) {
          ns = -a.droop;
          nds = Math.max(nds, 0);
        }
        const m = -a.unsprung * ((nds - ds) / h);
        t.s = ns;
        t.ds = nds; // the hub's own inertia pushes back on the body
        Fx += u0 * m;
        Fy += u1 * m;
        Fz += u2 * m;
        Tx += (ry * u2 - rz * u1) * m;
        Ty += (rz * u0 - rx * u2) * m;
        Tz += (rx * u1 - ry * u0) * m;
      }
      this.driveline(h, cmd);
      // ---- rigid body
      Tx += u0 * cmd.yaw;
      Ty += u1 * cmd.yaw;
      Tz += u2 * cmd.yaw;
      acc[0] = Fx / S.mass;
      acc[1] = Fy / S.mass;
      acc[2] = Fz / S.mass;
      const w0 = r0 * w[0] + r1 * w[1] + r2 * w[2],
        w1 = u0 * w[0] + u1 * w[1] + u2 * w[2],
        w2 = b0 * w[0] + b1 * w[1] + b2 * w[2];
      const a0 = (r0 * Tx + r1 * Ty + r2 * Tz - (I[2] - I[1]) * w1 * w2) / I[0],
        a1 = (u0 * Tx + u1 * Ty + u2 * Tz - (I[0] - I[2]) * w2 * w0) / I[1],
        a2 = (b0 * Tx + b1 * Ty + b2 * Tz - (I[1] - I[0]) * w0 * w1) / I[2];
      alpha[0] = r0 * a0 + u0 * a1 + b0 * a2;
      alpha[1] = r1 * a0 + u1 * a1 + b1 * a2;
      alpha[2] = r2 * a0 + u2 * a1 + b2 * a2;
      for (let i = 0; i < 3; i++) {
        v[i] += acc[i] * h;
        p[i] += v[i] * h;
        w[i] = (w[i] + alpha[i] * h) * (1 - 0.02 * h);
      }
      const [x, y, z, s] = q,
        hh = h / 2;
      q[0] += hh * (w[0] * s + w[1] * z - w[2] * y);
      q[1] += hh * (w[1] * s + w[2] * x - w[0] * z);
      q[2] += hh * (w[2] * s + w[0] * y - w[1] * x);
      q[3] -= hh * (w[0] * x + w[1] * y + w[2] * z);
      const n = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
      q[0] *= n;
      q[1] *= n;
      q[2] *= n;
      q[3] *= n;
    }
    this.axes();
    meanAcc[0] = (v[0] - f0) / H;
    meanAcc[1] = (v[1] - f1) / H;
    meanAcc[2] = (v[2] - f2) / H;
    const down = W.some(t => t.contact);
    this.squat = down && this.airTime > 0.12 ? Math.min(1, this.airTime * 3) : Math.max(0, this.squat - H * 2);
    this.airTime = down ? 0 : this.airTime + H;
    for (const t of W) t.spin = (t.spin + t.omega * H) % (Math.PI * 200);
  }

  /** Engine, clutch, gearbox, differential, brakes for one sub-step. Locks (clutch, diff, brake) are solved as
   *  impulses, so nothing chatters. */
  private driveline(h: number, cmd: Command) {
    const E = S.engine,
      W = this.wheels,
      L = W[2],
      Rr = W[3],
      ratio = this.ratio,
      Iw = S.rear.inertia,
      eff = S.gears.eff;
    let we = this.rpm / RPM;
    // engine: pedal lag, limiter that cuts and returns, idle governor
    this.shift = Math.max(0, this.shift - h);
    const phase = this.shift > 0 ? 1 - this.shift / this.shiftLen : 1;
    let want = cmd.throttle,
      wIn = ((L.omega + Rr.omega) / 2) * ratio;
    if (this.shift > 0 && this.gear > 0) want = wIn > we + 20 ? 1 : wIn < we - 20 ? 0 : want * 0.7;
    this.thr += (want - this.thr) * Math.min(1, h / E.lag);
    if (this.rpm > E.redline + 25) this.limiter = 0.045;
    if (this.limiter > 0) {
      this.limiter -= h;
      this.limiting = true;
    }
    const pump = E.drag[0] + (E.drag[1] * this.rpm) / 1000,
      open = !cmd.engineOn || this.limiter > 0 ? 0 : this.thr;
    let Te = torqueAt(this.rpm) * open - pump * (1 - open);
    if (cmd.engineOn && this.rpm < E.idle + 60) Te += clamp((E.idle - this.rpm) * 0.9 + pump, 0, 160);
    // traction control: the torque that lets the driven wheels settle at the allowed slip. Taken from the engine, or
    // from the clutch while that is still slipping
    let grab = 1e9;
    if (cmd.tc > 0 && ratio && this.thr > 0.01) {
      const V = Math.max(Math.abs((L.vx + Rr.vx) / 2), 1.2),
        target = V / (1 - Math.min(0.75, cmd.tc)) / S.rear.radius,
        now = Math.abs(L.omega + Rr.omega) / 2,
        locked = this.clutch > 0.95,
        room = target - now;
      const cap =
        (Math.abs(L.fx + Rr.fx) * S.rear.radius +
          ((2 * Iw + E.inertia * ratio * ratio) * room) / (locked ? 0.035 : 0.018)) /
        (Math.abs(ratio) * eff);
      if (!locked) grab = Math.max(60, cap);
      else if (cap < Te) {
        this.tcActive = Math.min(1, this.tcActive + h * 30 * (1 - cap / Te));
        Te = Math.max(-pump, cap);
      }
    }
    // the clutch pack is fed by wire: pulling away, the engine is held where the clutch bites instead of howling at the
    // limiter
    const bite = cmd.launch > 0 ? cmd.launch * 0.72 : 1150 + 2300 * this.thr,
      full = cmd.launch > 0 ? cmd.launch : bite + 900 + 500 * this.thr,
      rolling = Math.abs(wIn) * RPM > bite + 200;
    if (!rolling && this.gear !== 0 && cmd.throttle > 0.02 && cmd.hand < 0.3 && this.held > 20)
      Te = Math.min(Te, this.held + (full + 100 - this.rpm) * 0.5);
    this.engineTorque = Te;
    we += (h * Te) / E.inertia;
    // clutch capacity: centrifugal-style take-up from rest, a dip while the PDK swaps shafts
    let cap = this.gear === 0 ? 0 : rolling ? 900 : 640 * clamp((this.rpm - bite) / (full - bite));
    if ((cmd.throttle < 0.02 && !rolling) || cmd.hand > 0.3) cap = 0;
    if (this.shift > 0) cap = this.gear < 0 || !rolling ? cap * phase : 170 + 420 * phase * phase;
    // shifting up off the throttle, the clutch waits for the engine to come down: its momentum would shove a coasting
    // car forward
    if (this.meet) {
      if (this.shift <= 0 && Math.abs(we - wIn) < 5) this.meet = false;
      else cap = Math.min(cap, 40 + 600 * cmd.throttle);
    }
    if (grab < cap) {
      cap = grab;
      this.tcActive = Math.min(1, this.tcActive + h * 15);
    }
    this.clutch = clamp(cap / 600);
    L.omega += (h * L.tq) / Iw;
    Rr.omega += (h * Rr.tq) / Iw;
    wIn = ((L.omega + Rr.omega) / 2) * ratio;
    const Ie = E.inertia,
      J = ratio ? clamp((we - wIn) / (1 / Ie + (ratio * ratio * eff) / (2 * Iw)), -cap * h, cap * h) : 0;
    we -= J / Ie;
    this.held = J / h;
    const dw = (J * ratio * eff) / 2 / Iw;
    L.omega += dw;
    Rr.omega += dw;
    const axle = (J / h) * ratio;
    this.rpm = Math.max(cmd.engineOn ? 300 : 0, we * RPM);
    this.axleTorque = axle;
    // plate-type limited-slip diff
    const D = S.diff,
      lock = (D.preload + Math.abs(axle) * (axle * ratio > 0 ? D.power : D.coast)) * h,
      Jd = clamp(((L.omega - Rr.omega) * Iw) / 2, -lock, lock);
    L.omega -= Jd / Iw;
    Rr.omega += Jd / Iw;
    // brakes: pressure builds quickly but not at once, then slip control
    this.press += (cmd.brake - this.press) * Math.min(1, h / (cmd.brake > this.press ? S.brakes.lag : 0.03));
    const { R, acc, v } = this,
      slowing = Math.max(
        0,
        (R[6] * acc[0] + R[7] * acc[1] + R[8] * acc[2]) * -Math.sign(R[6] * v[0] + R[7] * v[1] + R[8] * v[2]),
      ); // the wheel has to slow down with the car, or it lags behind its slip target at walking pace
    for (const t of W) {
      const a = t.a;
      if (t.front) t.omega += (h * t.tq) / a.inertia;
      let T = this.press * (t.front ? S.brakes.front : S.brakes.rear);
      if (cmd.abs > 0 && T > 0 && Math.abs(t.vx) > 1.6) {
        const slip = cmd.abs * t.peakX * (t.front ? 1 : 0.8),
          goal = (Math.abs(t.vx) * (1 - slip)) / t.re,
          lim = Math.max(0, Math.abs(t.fx) * t.re + a.inertia * ((Math.abs(t.omega) - goal) / 0.018 + slowing / t.re));
        if (lim < T) {
          this.absActive = Math.min(1, this.absActive + h * 20);
          T = lim;
        }
      }
      if (!t.front) T += cmd.hand * S.brakes.hand;
      t.brake = T;
      const dW = (T * h) / a.inertia;
      t.omega = Math.abs(t.omega) <= dW ? 0 : t.omega - Math.sign(t.omega) * dW;
    }
  }

  axleTorque = 0;
  /** torque through the clutch */
  private held = 0;
}
