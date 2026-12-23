import { clamp, lerp, smoothstep } from '../../core/math';
import type { Show } from '../shows';

type C = readonly [number, number, number];

const RED: C = [1.3, 0.02, 0.012],
  WHITE: C = [0.62, 0.6, 0.66],
  BLUE: C = [0.012, 0.05, 1.5],
  GREEN: C = [0.03, 0.8, 0.08],
  AMBER: C = [1.15, 0.4, 0.02],
  PURPLE: C = [0.65, 0.025, 1.45],
  TEAL: C = [0.02, 0.6, 0.85],
  PINK: C = [1.2, 0.07, 0.6];

/** CN Tower programmes: lower colour, upper colour, split height, pulse speed (heights per second), twinkle */
const PROG: [C, C, number, number, number][] = [
  [BLUE, RED, 0.62, 0, 0],
  [RED, RED, 0.5, 0.05, 0],
  [WHITE, RED, 0.45, 0, 0],
  [BLUE, BLUE, 0.5, 0.08, 0],
  [PURPLE, PINK, 0.5, 0, 0],
  [GREEN, TEAL, 0.35, 0.04, 0],
  [RED, WHITE, 0.7, 0, 0.7],
  [AMBER, RED, 0.4, 0.06, 0],
  [TEAL, PURPLE, 0.55, 0, 0],
];

const mix = (a: C, b: C, k: number): C => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
  mul = (a: C, k: number): C => [a[0] * k, a[1] * k, a[2] * k],
  HOLD = 48;

/** Animated light shows of landmark group A, by the `show` name of the channel. */
export const shows: Record<string, Show> = {
  cn_tower: c => {
    const q = c.t / HOLD,
      i = Math.floor(q),
      k = smoothstep(0.93, 1, q - i),
      a = PROG[i % PROG.length],
      b = PROG[(i + 1) % PROG.length],
      lo = mix(a[0], b[0], k),
      hi = mix(a[1], b[1], k),
      sp = lerp(a[2], b[2], k),
      pulse = a[3],
      on = c.r.env.neon * smoothstep(0.25, 0.8, c.r.env.night);
    c.set('shaft', [1, 1, 1], on);
    c.set('pod', mul(hi, 1), on);
    c.set('sky', mul(hi, 0.9), on);
    c.param(0, ...lo);
    c.param(1, ...hi, sp);
    c.param(2, (c.t * pulse) % 1, 0.05, pulse ? 1 - k : 0, a[4] * (1 - k));
    const cab = (o: number) => {
      const t = (c.t + o) % 190,
        up = clamp(t / 62, 0, 1),
        dn = clamp((t - 95) / 62, 0, 1),
        e = (x: number) => x * x * (3 - 2 * x);
      return 12 + 320 * (e(up) - e(dn));
    };
    c.param(3, cab(0), cab(71), cab(133)); // 58 seconds to the top, like the real ones
  },
  rogers: c => {
    const k = 0.5 + 0.5 * Math.sin(c.t / 23),
      on = c.r.env.neon * smoothstep(0.25, 0.8, c.r.env.night);
    c.set('dome', mix([0.02, 0.05, 1.1], [0.3, 0.02, 1], k), on);
  }, // drifts between blue and purple
};
