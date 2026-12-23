/** Listens to the shape of the street. A few rays per frame find the walls around the car; from them follow the slap
 *  echoes (true path lengths through mirror images), the reverb of the place, and things that go by close to the doors.
 */
import type { Vec3 } from '../core/math';
import type { Ctx } from '../game/api';
import { F } from './dsp/protocol';
import { C_AIR, clamp, lerp, smooth } from './dsp/util';
import { dB } from './views';

interface Wall {
  d: number;
  px: number;
  pz: number;
  nx: number;
  nz: number;
  t: number;
}

/** directions around the car, starting ahead and turning left; reach in metres; sine and cosine of the ray that tells
 *  towers from houses (50 degrees up) */
const N = 12,
  FAR = 110,
  UP = 0.766,
  OUT = 0.643;

/** decay in s, damping in Hz, level: open ground, a street of houses, a tower canyon, under the Gardiner, a rail
 *  underpass, a garage */
const ROOMS = [
  [0.5, 2600, 0.035],
  [0.6, 2900, 0.17],
  [1.2, 3400, 0.34],
  [1.1, 3800, 0.5],
  [1.8, 4400, 0.9],
  [2.4, 4000, 1],
];

/** echo slots: 0 left wall, 1 right wall, 2 ahead, 3 behind, 4 and 5 there-and-back between both walls, 6 and 7 close
 *  objects left and right */
export class Surround {
  private w: Wall[] = Array.from({ length: N }, () => ({ d: FAR, px: 0, pz: 0, nx: 0, nz: 0, t: -9 }));
  private k = 0;
  private t = 0;
  private near = [9, 9];
  private gap = [0, 0];
  private under = false;
  private room = new Float64Array(6);
  private roof = 0;
  private walls = 0;
  private tall = 0;
  /** gain on the engine where concrete closes in, 4 dB in a rail underpass */
  boost = 1;

  /** what the ear is told, for the lab */
  get state() {
    return { walls: this.walls, tall: this.tall, roof: this.roof, room: [...this.room] };
  }

  /** something is about to pass close by: where, distance to the side, length in seconds */
  onPass: (at: Vec3, dist: number, len: number) => void = () => {};
  /** driving into or out of something that covers the road */
  onRoof: (entered: boolean) => void = () => {};

  reset() {
    for (const w of this.w) w.t = -9;
    this.near = [9, 9];
  }

  constructor(private ctx: Ctx) {}

  update(f: Float32Array, dt: number, car: Vec3, fwd: Vec3, speed: number, tail: Vec3, ear: Vec3, right: Vec3) {
    const { physics, city } = this.ctx,
      v = Math.abs(speed),
      rx = -fwd[2],
      rz = fwd[0],
      yaw = Math.atan2(-fwd[0], -fwd[2]);
    this.t += dt;
    // two long rays per frame just above parked cars (every direction ten times a second), one slanted ray left or
    // right
    for (let j = 0; j < 2; j++) {
      const i = (this.k += 5) % N,
        a = yaw + (i / N) * Math.PI * 2,
        d: Vec3 = [-Math.sin(a), 0, -Math.cos(a)],
        h = physics.ray([car[0], car[1] + 3.2, car[2]], d, FAR, ['building']),
        w = this.w[i];
      if (h && Math.abs(h.normal[1]) < 0.5) {
        const l = Math.hypot(h.normal[0], h.normal[2]) || 1;
        w.d = h.dist;
        w.px = h.pos[0];
        w.pz = h.pos[2];
        w.nx = h.normal[0] / l;
        w.nz = h.normal[2] / l;
        w.t = this.t;
      } else {
        w.d = FAR;
        w.t = this.t - 9;
      }
    }
    const up = this.k & 2 ? 1 : -1;
    this.tall +=
      ((physics.ray([car[0], car[1] + 3.2, car[2]], [rx * up * OUT, UP, rz * up * OUT], 70, ['building']) ? 1 : 0) -
        this.tall) *
      (1 - Math.exp(-dt / 0.4));
    // one short ray per side at door height, 80 ms ahead of the car: parked cars, poles, trees, barriers
    const lead = Math.min(v * 0.08, 5);
    for (let s = 0; s < 2; s++) {
      const q = s ? 1 : -1,
        x = car[0] + rx * q * 1.05 + fwd[0] * lead,
        z = car[2] + rz * q * 1.05 + fwd[2] * lead,
        h = physics.ray([x, car[1] + 0.75, z], [rx * q, 0, rz * q], 7, ['building', 'prop', 'car']),
        d = h ? h.dist : 9;
      this.gap[s] -= dt;
      if (d < 3.4 && this.near[s] > 5 && v > 11 && this.gap[s] <= 0) {
        this.gap[s] = 0.09;
        this.onPass([x + rx * q * d, car[1] + 1, z + rz * q * d], Math.max(0.7, d), h?.kind === 'car' ? 4.5 / v : 0.02);
      }
      this.near[s] = d;
    }
    // ---- echoes
    let left: Wall | null = null,
      rightW: Wall | null = null,
      ahead: Wall | null = null,
      behind: Wall | null = null;
    const perp = (w: Wall) => Math.abs((car[0] - w.px) * w.nx + (car[2] - w.pz) * w.nz),
      side = [0, 0],
      ends = [0, 0],
      streets = [0, 0];
    this.w.forEach((w, i) => {
      const fresh = this.t - w.t < 0.6,
        d = fresh ? w.d : FAR,
        lat = i >= 2 && i <= 4 ? 0 : i >= 8 && i <= 10 ? 1 : -1;
      if (lat >= 0) {
        side[lat] += smooth(34, 18, d) / 3;
        streets[lat] += smooth(60, 22, d) / 3;
      } else {
        ends[0] += smooth(42, 22, d);
        ends[1]++;
      }
      if (!fresh) return;
      const p = perp(w),
        best = (a: Wall | null) => (!a || p < perp(a) ? w : a);
      if (lat === 0) left = best(left);
      else if (lat === 1) rightW = best(rightW);
      else if (i < 2 || i === 11) ahead = best(ahead);
      else behind = best(behind);
    });
    const put = (
      k: number,
      w: { px: number; pz: number; nx: number; nz: number } | null,
      src: Vec3,
      g: number,
      hz: number,
    ) => {
      const o = F.echoes + k * 4;
      if (!w) {
        f[o + 1] = 0;
        if (!(f[o] > 0)) f[o] = 0.1;
        f[o + 3] = hz;
        return;
      }
      const s = 2 * ((src[0] - w.px) * w.nx + (src[2] - w.pz) * w.nz),
        ix = src[0] - s * w.nx - ear[0],
        iz = src[2] - s * w.nz - ear[2],
        iy = src[1] - ear[1],
        r = Math.max(1.5, Math.hypot(ix, iy, iz));
      f[o] = r / C_AIR;
      f[o + 1] = (g * 6) / Math.max(5, r);
      f[o + 2] = (ix * right[0] + iz * right[2]) / r;
      f[o + 3] = hz / (1 + r / 90);
    };
    put(0, left, tail, 0.95, 4200);
    put(1, rightW, tail, 0.95, 4200);
    put(2, ahead, tail, 0.6, 3400);
    put(3, behind, tail, 0.6, 3400);
    // flutter: image of an image is the same wall moved by the street width
    const L = left as Wall | null,
      R = rightW as Wall | null;
    if (L && R) {
      const W = perp(L) + perp(R),
        far = (a: Wall): Wall => ({ ...a, px: a.px - a.nx * W, pz: a.pz - a.nz * W });
      put(4, far(L), tail, 0.6, 2600);
      put(5, far(R), tail, 0.6, 2600);
    } else {
      put(4, null, tail, 0, 2600);
      put(5, null, tail, 0, 2600);
    }
    for (let s = 0; s < 2; s++) {
      const d = this.near[s] + 1.05,
        q = s ? 1 : -1;
      put(
        6 + s,
        d < 7 ? { px: car[0] + rx * q * d, pz: car[2] + rz * q * d, nx: -rx * q, nz: -rz * q } : null,
        car,
        0.5 * smooth(7, 1.5, d) * smooth(2, 12, v),
        9000,
      );
    }
    // ---- which kind of room is this? Looked at five metres ahead, so that the change is over when the portal passes
    const cover = city.covered([
      car[0] + fwd[0] * Math.sign(speed) * 5,
      car[1],
      car[2] + fwd[2] * Math.sign(speed) * 5,
    ]);
    if (cover !== this.under) {
      this.under = cover;
      if (v > 6) this.onRoof(cover);
    }
    this.roof += ((cover ? 1 : 0) - this.roof) * (1 - Math.exp(-dt / 0.09));
    const k = 1 - Math.exp(-dt / 0.2),
      both = Math.min(side[0], side[1]),
      shut = ends[1] ? ends[0] / ends[1] : 0;
    this.walls += ((streets[0] + streets[1]) / 2 - this.walls) * k;
    const c = this.roof,
      s = this.walls * (1 - c),
      t = smooth(0.25, 0.8, this.tall),
      want = [(1 - c) * (1 - this.walls), s * (1 - t), s * t, c * (1 - both), c * both * (1 - shut), c * both * shut];
    let rt = 0,
      hz = 0,
      wet = 0,
      sum = 1e-6;
    for (let i = 0; i < 6; i++) {
      this.room[i] += (want[i] - this.room[i]) * k;
      const q = this.room[i];
      sum += q;
      rt += q * ROOMS[i][0];
      hz += q * ROOMS[i][1];
      wet += q * ROOMS[i][2];
    }
    f[F.rt] = rt / sum;
    f[F.damp] = hz / sum;
    f[F.wetness] = wet / sum;
    f[F.open] = 1 - c;
    this.boost = dB(4 * clamp(this.room[4] + this.room[5])) * lerp(1, 1.12, clamp(this.room[3]));
  }
}
