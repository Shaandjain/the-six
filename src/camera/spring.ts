/** Small tools shared by the cameras. */
import type { Vec3 } from '../core/math';

/** Critically damped follower that remembers its speed. Solved exactly, so 30 and 120 frames per second give the same
 *  path. w in rad/s; the lag behind a steady ramp is 2 / w. */
export class Spring {
  x = 0;
  v = 0;

  to(target: number, w: number, dt: number) {
    const e = this.x - target,
      c = this.v + w * e,
      k = Math.exp(-w * dt);
    this.x = target + (e + c * dt) * k;
    this.v = (this.v - w * c * dt) * k;
    return this.x;
  }

  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}

/** Smooth noise, about -1..1 with an RMS of 0.44. t in cycles. */
export const noise = (t: number, s: number) => {
  const a = t * Math.PI * 2;
  return Math.sin(a + s * 1.7) * 0.5 + Math.sin(a * 1.63 + s * 2.3) * 0.3 + Math.sin(a * 0.57 + s * 5.1) * 0.2;
};

/** Unit vector for a heading and an elevation. */
export const aim = (yaw: number, pitch: number): Vec3 => [
  -Math.sin(yaw) * Math.cos(pitch),
  Math.sin(pitch),
  -Math.cos(yaw) * Math.cos(pitch),
];
