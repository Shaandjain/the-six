/** Between the player's hands and the machine: steering law, drift governor, gearbox brain, launch control, traction,
 *  brake and stability targets. The aim is that a key press means "corner this hard" and the car works out the wheel
 *  angle, the way a good driver would. */
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { torqueAt, type Car, type Command } from './car';
import { SPEC as S } from './spec';

export interface Pilot {
  /** -1..1, + left */
  steer: number;
  throttle: number;
  brake: number;
  hand: number;
  up: boolean;
  down: boolean;
  /** yaw rate that would line the car up with its lane, rad/s */
  align: number;
}

export interface Assists {
  gearbox: 'auto' | 'manual';
  tc: number;
  abs: boolean;
  stability: number;
  steering: number;
  keyboard: boolean;
}

const RPM = 30 / Math.PI,
  C = 2 - (2 / Math.PI) * Math.asin(0.87),
  B = Math.tan(Math.PI / (2 * C));

/** Feel. Everything here can be changed without touching the car's published performance. */
export const FEEL = {
  /** lateral grip the steering law plans with, g at dry asphalt */
  mu: 1.36,
  /** how firmly the front wheels chase the wanted yaw rate: at town speed, extra at 250 km/h, against yaw
   *  acceleration */
  yaw: 0.25,
  yawFast: 0.5,
  yawDamp: 0.02,
  /** slip the driven wheels may reach per traction level: straight ahead, in a corner */
  tc: [
    [0, 0],
    [0.13, 0.22],
    [0.11, 0.13],
    [0.08, 0.08],
  ] as const,
  /** a slide the driver asked for: angle at full stick in radians, wheel slip it may use, how fast angle errors are
   *  closed */
  drift: { angle: 0.6, slip: 0.5, gain: 2.6, front: 0.6 },
  /** body slip where the stability system starts to pull, radians, per level; torque per radian beyond it */
  calm: [9, 0.5, 0.12] as const,
  calmTorque: 34e3,
};

export class Driver {
  /** road-wheel angle asked for last */
  wheel = 0;
  /** set while the brake and throttle are held at rest */
  launch: 'off' | 'armed' | 'go' = 'off';
  /** 0..1: the car is being drifted on purpose */
  drift = 0;
  drs = 0;
  drsManual = false;
  /** yaw rate being asked for, for the camera and the tests */
  yawRef = 0;
  yawMax = 0;
  private sinceShift = 9;
  private hold = 0;
  private coast = 0;
  private stuck = 0;
  private hand = 0;
  private foot = 0;
  private easy = 9;
  private slideT = 0;

  reset() {
    this.wheel = 0;
    this.launch = 'off';
    this.sinceShift = 9;
    this.hold = this.coast = this.stuck = this.hand = this.yawRef = this.foot = this.drift = this.slideT = 0;
    this.drs = 0;
  }

  update(H: number, i: Pilot, set: Assists, car: Car, o: Command) {
    const vf = car.forwardSpeed,
      vl = car.leftSpeed,
      speed = Math.hypot(vf, vl),
      r = car.yawRate,
      dir = car.gear < 0 ? -1 : 1,
      beta = Math.atan2(vl, Math.abs(vf)),
      F = FEEL;
    this.hand = i.hand > 0.3 ? Math.min(3, this.hand + H) : Math.max(0, Math.min(this.hand, 1) - H * 1.2);
    {
      // is this slide on purpose? A handbrake flick, or full throttle held into a corner until the tail moves
      const s = clamp(i.steer, -1, 1),
        inward = -Math.sign(beta) * s,
        playful = set.tc <= 1 && set.stability <= 1,
        slide = playful && i.throttle > 0.75 && inward > 0.35 && Math.abs(beta) > 0.13;
      this.slideT = slide ? this.slideT + H : 0;
      const on =
        vf > 4 &&
        speed < 55 &&
        ((i.hand > 0.3 && Math.abs(s) > 0.2) ||
          this.slideT > 0.12 ||
          (this.drift > 0.3 && i.throttle > 0.35 && inward > 0.12 && Math.abs(beta) > 0.1));
      this.drift = clamp(this.drift + (on ? H * 7 : -H * 3.2));
    }
    this.steer(H, i, set, car, o, vf, vl, speed, r, beta);
    this.pedals(H, i, set, car, o, vf, speed);
    this.gears(H, i, set, car, o, vf, speed);
    // ---- stability: a gentle hand on the tail. Level 1 lets the car slide to about 30 degrees, level 2 keeps it neat
    const lv = clamp(Math.round(set.stability), 0, 2),
      free = Math.min(1, this.hand),
      lim = lerp(F.calm[lv], Math.max(F.calm[lv], F.drift.angle + 0.14), this.drift) + 0.7 * free,
      over = Math.abs(beta) - lim;
    let M = 0;
    if (lv > 0 && dir > 0 && speed > 4) {
      const k = smoothstep(4, 9, speed);
      if (over > 0 && vf > 0) M += Math.sign(beta) * over * F.calmTorque * k;
      const spin = Math.abs(r) - Math.abs(this.yawMax) * (lv > 1 ? 1.05 : 1.45) - free * 1.2 - this.drift * 0.6;
      if (spin > 0) M -= Math.sign(r) * spin * 5200 * k;
    }
    o.yaw = clamp(M, -7500, 7500) * clamp(car.wheels.filter(w => w.contact).length / 3);
    o.abs = set.abs ? 1.02 : 0;
    // flap: opens by itself on a straight at full throttle like the real car, folds flat into an air brake when braking
    // hard
    const auto =
      i.throttle > 0.9 &&
      i.brake < 0.02 &&
      speed > 28 &&
      Math.abs(car.meanAcc[0] * car.R[0] + car.meanAcc[2] * car.R[2]) < 4 &&
      Math.abs(i.steer) < 0.25;
    o.drs = this.drs = damp(this.drs, (this.drsManual || auto) && i.brake < 0.02 ? 1 : 0, i.brake > 0.02 ? 14 : 6, H);
    o.airbrake = damp(o.airbrake, i.brake > 0.6 && speed > 38 ? 1 : 0, 9, H);
  }

  private steer(
    H: number,
    i: Pilot,
    set: Assists,
    car: Car,
    o: Command,
    vf: number,
    vl: number,
    speed: number,
    r: number,
    beta: number,
  ) {
    const F = FEEL,
      s = clamp(i.steer, -1, 1),
      v = Math.max(Math.abs(vf), 0.5),
      grip = car.roadGrip,
      ay = F.mu * grip * (9.81 + car.downforce / S.mass) * 0.97,
      L = S.wheelbase;
    // the tightest turn on offer: geometry when slow, grip when fast
    const geo = (v * Math.tan(S.steerMax)) / L,
      dyn = ay / Math.max(speed, 1),
      rMax = (geo * dyn) / Math.pow(geo ** 6 + dyn ** 6, 1 / 6);
    this.yawMax = rMax;
    const want = s * rMax + i.align;
    this.yawRef = want;
    const simple = s * Math.min(S.steerMax, Math.atan((L * ay) / (v * v)) + 0.07);
    let d = simple;
    if (vf > 0.5 && car.gear >= 0) {
      const a = clamp(set.steering / 0.6),
        peak = car.wheels[0].peakY,
        share = clamp(Math.abs(want * v) / ay),
        slip = Math.sign(want) * Math.min(1, Math.tan(Math.asin(share) / C) / B) * peak,
        A = car.alpha,
        R = car.R,
        damping = F.yawDamp * (A[0] * R[3] + A[1] * R[4] + A[2] * R[5]);
      // where the front axle is actually travelling, relative to the nose: steering around it is what keeps the front
      // biting and catches slides
      const flow = Math.atan2(vl - r * S.zF, v);
      let cmd = slip + (F.yaw + F.yawFast * clamp((v - 20) / 50)) * (want - r) - damping;
      if (this.drift > 0) {
        // the stick asks for an angle now: turn as fast as the path bends, plus whatever closes the gap to that angle
        const acc = car.meanAcc,
          u = Math.max(speed, 3),
          bend = (acc[0] * car.v[2] - acc[2] * car.v[0]) / (u * u),
          turn = Math.abs(beta) > 0.05 ? -Math.sign(beta) : Math.sign(s),
          ask = F.drift.angle * (0.3 + 0.7 * clamp(turn * s)) + (i.hand > 0.3 ? 0.3 + this.hand * 1.5 : 0);
        cmd = lerp(
          cmd,
          F.drift.front * (bend + turn * F.drift.gain * (ask - Math.abs(beta)) - r) - damping,
          this.drift,
        );
      }
      d = lerp(simple, clamp(flow + clamp(cmd, -peak, peak), -S.steerMax, S.steerMax), a * smoothstep(2.5, 7, v));
    }
    const rate = 9;
    this.wheel += clamp((d - this.wheel) * Math.min(1, H / 0.028), -rate * H, rate * H);
    o.steer = this.wheel;
  }

  private pedals(H: number, i: Pilot, set: Assists, car: Car, o: Command, vf: number, speed: number) {
    const rev = car.gear < 0;
    o.throttle = clamp(rev ? i.brake : i.throttle);
    o.brake = clamp(rev ? i.throttle : i.brake);
    o.hand = clamp(i.hand);
    // launch control: both pedals at a standstill holds the revs, letting go of the brake drops the clutch
    const both = i.throttle > 0.6 && (i.brake > 0.3 || i.hand > 0.3);
    if (this.launch === 'off' && both && speed < 0.6 && !rev) this.launch = 'armed';
    if (this.launch === 'armed') {
      o.throttle = clamp((6400 - car.rpm) / 900 + 0.25);
      o.brake = 1;
      if (i.throttle < 0.3) this.launch = 'off';
      else if (!both) this.launch = 'go';
    }
    if (this.launch === 'go' && (speed > 17 || i.throttle < 0.5)) this.launch = 'off';
    o.launch = this.launch === 'go' ? 5600 : 0;
    if (this.launch === 'armed') o.launch = 20000;
    // hold on hills and at the lights
    this.hold = i.throttle < 0.02 && i.brake < 0.02 && Math.abs(vf) < 0.5 ? Math.min(1, this.hold + H * 5) : 0;
    if (this.hold > 0 && speed < 0.8) o.brake = Math.max(o.brake, 0.4 * this.hold);
    // traction: straight-line launches want little slip, a car that is being steered may spin its wheels more, a drift
    // needs it
    const [line, bend] = FEEL.tc[Math.round(clamp(set.tc, 0, 3))],
      slide = Math.min(1, Math.abs(i.steer) * 1.5 + Math.abs(car.leftSpeed) / 4);
    o.tc = line ? lerp(lerp(line, bend, slide), FEEL.drift.slip, this.drift) : 0;
  }

  private gears(H: number, i: Pilot, set: Assists, car: Car, o: Command, vf: number, speed: number) {
    const n = S.gears.ratio.length,
      at = (g: number) => (Math.abs(vf) / S.rear.radius) * S.gears.ratio[g - 1] * S.gears.final * RPM;
    this.sinceShift += H;
    let g = car.gear;
    // the gearbox remembers how hard the car was driven, so a lift for a corner does not throw in two upshifts
    this.foot = i.throttle > this.foot ? damp(this.foot, i.throttle, 8, H) : damp(this.foot, i.throttle, 0.55, H);
    // the brake pedal doubles as reverse once the car has stopped, the throttle brings first gear back
    if (g >= 0 && vf < 0.6 && i.brake > 0.3 && i.throttle < 0.1) {
      this.stuck += H;
      if (this.stuck > 0.12) g = -1;
    } else if (g < 0 && vf > -0.8 && i.throttle > 0.1 && i.brake < 0.1) {
      g = 1;
      this.stuck = 0;
    } else if (i.brake < 0.1) this.stuck = 0;
    if (g > 0 && this.sinceShift > 0.12 && car.shift <= 0) {
      if (set.gearbox === 'manual') {
        if (i.up && g < n) g++;
        else if (i.down && g > 1 && at(g - 1) < S.engine.redline + 150) g--;
        else if (g > 1 && at(g) < 1100) g--;
      } else {
        const rpm = car.rpm,
          road = at(g),
          spin = rpm - road > 900,
          busy = Math.abs(car.yawRate * vf) > 5 || Math.abs(i.steer) > 0.3 || i.brake > 0.05 || this.drift > 0.2;
        this.easy = busy ? 0 : this.easy + H;
        this.coast = i.throttle < 0.05 ? this.coast + H : 0;
        const up = i.throttle > 0.85 ? 8780 : 3000 + 5500 * this.foot;
        if (i.up && g < n) {
          g++;
          this.sinceShift = -1.2;
        } else if (i.down && g > 1 && at(g - 1) < 8900) {
          g--;
          this.sinceShift = -1.2;
        } else if (
          g < n &&
          (spin
            ? road > 7300 || (car.limiting && road > 5200)
            : rpm > up &&
              !(this.easy < 1.3 && rpm < 8780) /* nobody shifts up in the middle of a corner */ &&
              (i.throttle > 0.05 || this.coast > 1.2)) &&
          this.sinceShift > 0.22 &&
          at(g + 1) > 1700
        )
          g++;
        else if (g > 1) {
          // brake: keep the engine singing for the exit. Full throttle: lowest gear that still has room to pull
          const lowest = i.throttle > 0.85 ? 7300 : 0;
          let k = g;
          if (lowest)
            while (
              k > 1 &&
              at(k - 1) < (k === 2 ? 5000 : lowest) &&
              torqueAt(at(k - 1)) * S.gears.ratio[k - 2] > torqueAt(road) * S.gears.ratio[g - 1] * 1.12
            )
              k--;
          if (k < g && !spin) g = k;
          else if (
            road < (i.brake > 0.1 ? 4700 : i.throttle > 0.4 ? 2600 : 1700) &&
            at(g - 1) < 7600 &&
            this.sinceShift > 0.16
          )
            g--;
        }
      }
    }
    if (g !== car.gear) {
      car.engage(g);
      this.sinceShift = Math.min(this.sinceShift, 0);
    }
    o.gear = g;
  }
}
