/** Small numbers used by several mission files. */
import type { PlayerApi } from '../api';

export { clamp, damp, lerp, smoothstep, wrapPi } from '../../core/math';

/** shortest way from a to b on a circle of `n` units */
export const headingLerp = (a: number, b: number, n: number) => {
  const d = (((b - a) % n) + n) % n;
  return d > n / 2 ? d - n : d;
};

/** what a cup on the dashboard feels, in g: acceleration along and across the car, without gravity */
export function carG(p: PlayerApi): { along: number; right: number } {
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw),
    a = p.accel;
  return { along: (-s * a[0] - c * a[2]) / 9.81, right: (c * a[0] - s * a[2]) / 9.81 };
}

/** small seeded generator, so that a mission is the same every time */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
