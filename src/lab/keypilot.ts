/** A stand-in for a practised person at the keyboard. Has nothing but on/off keys, presses them a tenth of a second
 *  after deciding, and knows by feel how the car answers. Used by the drive lab and by the headless tests: what it
 *  cannot hit, a player cannot hit either. */
import { clamp, wrapPi } from '../core/math';
import { KeyAxis, steerOmega } from '../game/input';

export interface KeySet {
  left: boolean;
  right: boolean;
  gas: boolean;
  stop: boolean;
  hand: boolean;
}

export interface CarView {
  x: number;
  z: number;
  /** direction of travel, radians */
  yaw: number;
  speed: number;
  /** stick value that would drive this curvature (1/m) */
  steerFor(k: number): number;
}

const DT = 0.025,
  FIRST = [0.075, 0.15, 0.275, 0.45],
  LAG = 0.09;

export class KeyPilot {
  done = false;
  /** lateral error in metres now, and the worst so far */
  error = 0;
  worst = 0;
  /** key presses so far */
  taps = 0;
  private px: number[] = [];
  private pz: number[] = [];
  private dir: number[] = [];
  private s: number[] = [];
  private i = 0;
  private hand = new KeyAxis();
  private model = new KeyAxis();
  private queue: number[] = [];
  private key = 0;
  private plan = 0;
  private yaw = NaN;
  private bend = 0;
  private tick = 0;
  private cap: (s: number) => number;
  private delay: number;
  private horizon: number;

  /** @param cap speed limit in m/s by distance along the path @param reaction seconds between deciding and pressing
   *  @param look seconds of road that are planned ahead */
  constructor(path: [number, number][], cap: (s: number) => number, reaction = 0.1, look = 0.9) {
    this.cap = cap;
    this.delay = reaction;
    this.horizon = look;
    const { px, pz } = this;
    for (let k = 0; k + 1 < path.length; k++) {
      const a = path[k],
        b = path[k + 1],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 0; j < n; j++) {
        px.push(a[0] + ((b[0] - a[0]) * j) / n);
        pz.push(a[1] + ((b[1] - a[1]) * j) / n);
      }
    }
    px.push(path[path.length - 1][0]);
    pz.push(path[path.length - 1][1]);
    let l = 0;
    const n = px.length;
    for (let k = 0; k < n; k++) {
      l += k ? Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]) : 0;
      this.s.push(l);
      const a = Math.max(0, k - 1),
        b = Math.min(n - 1, k + 1);
      this.dir.push(Math.atan2(px[a] - px[b], pz[a] - pz[b]));
    }
  }

  /** signed distance from the path at point k, + right */
  private off(k: number, x: number, z: number) {
    return (x - this.px[k]) * Math.cos(this.dir[k]) - (z - this.pz[k]) * Math.sin(this.dir[k]);
  }

  /** How far off the car would be if `first` were held for d seconds and `then` afterwards. */
  private imagine(c: CarView, gain: number, first: number, d: number, then: number) {
    const m = this.model,
      v = Math.max(2, c.speed),
      n = this.px.length;
    m.x = this.hand.x;
    m.v = this.hand.v;
    let { x, z, yaw } = c,
      bend = this.bend,
      k = this.i,
      cost = 0,
      t = -this.delay,
      q = 0;
    for (; t < this.horizon; t += DT) {
      const raw = t < 0 ? (this.queue[q++] ?? this.key) : t < d ? first : then;
      m.step(raw, steerOmega(raw, m.x, v), DT);
      bend += ((clamp(m.x, -1, 1) / gain - bend) * DT) / LAG;
      yaw += bend * v * DT;
      x -= Math.sin(yaw) * v * DT;
      z -= Math.cos(yaw) * v * DT;
      while (
        k < n - 1 &&
        (x - this.px[k + 1]) ** 2 + (z - this.pz[k + 1]) ** 2 < (x - this.px[k]) ** 2 + (z - this.pz[k]) ** 2
      )
        k++;
      if (t < 0) continue;
      const e = this.off(k, x, z),
        h = wrapPi(yaw - this.dir[k]) * Math.min(6, 2 + v * 0.12);
      cost += e * e + h * h * 0.6;
    }
    return cost * DT + (first !== this.plan ? 0.004 : 0) + (then !== first ? 0.002 : 0);
  }

  /** Once per 60th of a second. */
  step(c: CarView, dt = 1 / 60): KeySet {
    const n = this.px.length;
    let bd = 1e9;
    for (let k = this.i, e = Math.min(n, k + 30); k < e; k++) {
      const d = Math.hypot(this.px[k] - c.x, this.pz[k] - c.z);
      if (d < bd) {
        bd = d;
        this.i = k;
      }
    }
    if (this.i >= n - 3) this.done = true;
    this.error = this.off(this.i, c.x, c.z);
    if (!this.done) this.worst = Math.max(this.worst, Math.abs(this.error));
    // the person feels where the wheel is and how fast the car turns
    this.hand.step(this.key, steerOmega(this.key, this.hand.x, c.speed), dt);
    if (Number.isFinite(this.yaw) && c.speed > 2)
      this.bend += (wrapPi(c.yaw - this.yaw) / dt / c.speed - this.bend) * Math.min(1, dt / 0.03);
    this.yaw = c.yaw;
    for (this.tick += dt; this.tick >= DT - 1e-9; this.tick -= DT) {
      const gain = Math.max(1e-3, c.steerFor(1e-3) * 1e3);
      let best = 1e18,
        plan = 0;
      for (const a of [0, -1, 1])
        for (const b of [0, -1, 1])
          for (const d of a === b ? [9] : FIRST) {
            const j = this.imagine(c, gain, a, d, b);
            if (j < best) {
              best = j;
              plan = a;
            }
          }
      this.plan = plan;
      this.queue.push(plan);
      while (this.queue.length > Math.round(this.delay / DT)) {
        const k = this.queue.shift()!;
        if (k && k !== this.key) this.taps++;
        this.key = k;
      }
    }
    const v = this.cap(this.s[this.i]);
    return { left: this.key > 0, right: this.key < 0, gas: c.speed < v - 0.6, stop: c.speed > v + 1.5, hand: false };
  }
}

/** Path through corner points with quarter arcs of radius r at the right angles. */
export function rounded(p: [number, number][], r: number): [number, number][] {
  const o: [number, number][] = [p[0]];
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      toward = (q: [number, number]): [number, number] => {
        const l = Math.hypot(q[0] - b[0], q[1] - b[1]);
        return [b[0] + ((q[0] - b[0]) / l) * r, b[1] + ((q[1] - b[1]) / l) * r];
      },
      A = toward(a),
      C = toward(c);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8,
        w0 = (1 - t) ** 2,
        w1 = 2 * t * (1 - t) * Math.SQRT1_2,
        w2 = t * t,
        s = w0 + w1 + w2;
      o.push([(A[0] * w0 + b[0] * w1 + C[0] * w2) / s, (A[1] * w0 + b[1] * w1 + C[1] * w2) / s]);
    }
  }
  o.push(p[p.length - 1]);
  return o;
}
