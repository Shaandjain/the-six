import { lerp, smoothstep } from '../../core/math';
import type { Show, ShowCtx } from '../shows';

type C = readonly [number, number, number];
const mix = (a: C, b: C, k: number): C => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** saturated LED colour, h in turns. Reds and blues look as strong as greens at a lower luminance, so the gain follows
 *  only part of it. */
const hue = (h: number, v: number): C => {
  const f = (o: number) => Math.min(1, Math.max(0.015, Math.abs((h + o - Math.floor(h + o)) * 6 - 3) - 1)),
    r = f(0),
    g = f(2 / 3),
    b = f(1 / 3),
    k = v / (0.35 + 0.9 * (0.2126 * r + 0.7152 * g + 0.0722 * b));
  return [r * k, g * k, b * k];
};

/** steps through a list: item, next item, 0..1 fade during the last `fade` seconds of each `hold` */
const cycle = <T>(list: readonly T[], t: number, hold: number, fade: number): [T, T, number] => {
  const q = t / hold,
    i = Math.floor(q);
  return [list[i % list.length], list[(i + 1) % list.length], smoothstep(1 - fade / hold, 1, q - i)];
};

const dark = (c: ShowCtx) => smoothstep(0.2, 0.7, c.r.env.night);

const HORNS: C[] = [
    [1.9, 0.05, 0.03],
    [0.05, 1.05, 0.1],
    [0.1, 0.35, 2.2],
    [1.9, 0.05, 0.03],
    [0.85, 0.85, 0.95],
  ],
  SIGN = ['wheel', 'T1', 'O1', 'R', 'O2', 'N', 'T2', 'O3', 'leaf'],
  WHITE: C = [0.95, 0.95, 1.05],
  RED: C = [1.15, 0.02, 0.035],
  GREEN: C = [0.03, 0.72, 0.06],
  SIGN_V = 0.62;

/** programmes of the TORONTO sign: colour of piece i at time t */
const SIGNS: ((i: number, t: number) => C)[] = [
  (i, t) => hue(t / 46 + i * 0.012, SIGN_V),
  (i, t) => mix(RED, GREEN, smoothstep(0.42, 0.58, 0.5 + 0.5 * Math.sin(t * 0.8 + i * Math.PI))),
  (i, t) => hue(i / 9 - t * 0.07, SIGN_V),
  (i, t) => mix(WHITE, hue(0.94, SIGN_V), Math.exp(-((((t * 2.2) % 14) - i - 2) ** 2) * 0.5)),
  (i, t) => mix(WHITE, hue(0.6, SIGN_V), 0.5 + 0.5 * Math.sin(t * 0.5 - i * 0.7)),
];

/** hands of the clock dials of group B (finish 34), in turns */
const clock = (c: ShowCtx) => {
  const h = c.r.env.hour;
  c.param(10, (h / 12) % 1, h % 1);
};

/** Animated lights of landmark group B, by the `show` name of a channel (one per landmark). */
export const shows: Record<string, Show> = {
  city_hall: c => {
    const on = dark(c),
      [a, b, k] = cycle(HORNS, c.t, 45, 5);
    c.set('fins', mix(a, b, k), on);
    const [p, q, f] = cycle(SIGNS, c.t, 26, 2.5);
    SIGN.forEach((n, i) => c.set('sg_' + n, n === 'wheel' ? WHITE : mix(p(i, c.t), q(i, c.t), f), on));
  },
  old_city_hall: c => {
    clock(c);
    c.set('dial', [1.05, 1.08, 1], c.r.env.streetLights);
  },
};
