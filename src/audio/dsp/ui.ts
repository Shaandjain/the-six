/** Interface sounds are tiny scores played by one struck-tone instrument, so they share a family likeness: warm
 *  two-operator bells with a soft tick. A note is [time s, semitones from A4, length s, level, timbre]. Timbre 0 chime,
 *  1 wood tick, 2 pad, 3 low drum, 4 brass-like swell, 5 square blip, 6 telephone earpiece. */
import { NOISE, NOISE_MASK, SR, clamp, sint } from './util';
import { Voice, type Emitter } from './voice';

type Note = [number, number, number, number, number];

const arp = (t: number, dt: number, ns: number[], len: number, a: number, tim: number): Note[] =>
  ns.map((k, i) => [t + i * dt, k, len, a, tim]);

export const SCORES: Record<string, Note[]> = {
  // E B A: up a fifth and settle one step down. Ours, not the transit authority's falling triad.
  chime: [
    [0, -5, 0.9, 0.8, 0],
    [0.42, 2, 0.9, 0.8, 0],
    [0.84, 0, 1.7, 0.85, 0],
    [0.84, -12, 1.4, 0.3, 2],
  ],
  tick: [[0, 19, 0.035, 0.45, 1]],
  move: [[0, 12, 0.05, 0.4, 1]],
  hover: [[0, 24, 0.025, 0.25, 1]],
  confirm: [
    [0, 7, 0.16, 0.5, 0],
    [0.07, 14, 0.4, 0.55, 0],
  ],
  back: [
    [0, 7, 0.12, 0.45, 0],
    [0.07, 0, 0.3, 0.45, 0],
  ],
  error: [
    [0, -7, 0.12, 0.5, 5],
    [0.14, -8, 0.22, 0.5, 5],
  ],
  open: [
    [0, 2, 0.2, 0.35, 0],
    [0.05, 9, 0.35, 0.35, 0],
    [0, 19, 0.03, 0.2, 1],
  ],
  close: [
    [0, 9, 0.16, 0.32, 0],
    [0.05, 2, 0.3, 0.32, 0],
  ],
  count: [
    [0, 0, 0.32, 0.85, 0],
    [0, -24, 0.16, 0.7, 3],
  ],
  go: [
    [0, 12, 1.1, 0.9, 0],
    [0, 7, 1, 0.5, 0],
    [0, 0, 0.9, 0.45, 4],
    [0, -24, 0.3, 1, 3],
  ],
  checkpoint: [
    [0, 7, 0.35, 0.6, 0],
    [0.09, 12, 0.7, 0.7, 0],
    [0, -17, 0.12, 0.45, 3],
  ],
  waypoint: [
    [0, 9, 0.3, 0.4, 0],
    [0.12, 14, 0.5, 0.4, 0],
  ],
  'photo-shutter': [
    [0, 22, 0.02, 0.8, 1],
    [0.045, 15, 0.03, 0.9, 1],
    [0.05, -20, 0.05, 0.3, 3],
  ],
  pickup: [
    [0, 2, 0.2, 0.5, 0],
    [0.08, 7, 0.25, 0.5, 0],
    [0.16, 11, 0.6, 0.55, 0],
  ],
  skill: [
    [0, 14, 0.18, 0.4, 0],
    [0.06, 19, 0.35, 0.42, 0],
  ],
  warn: [
    [0, 3, 0.1, 0.5, 5],
    [0.2, 3, 0.1, 0.5, 5],
  ],
  offer: [
    [0, -5, 0.5, 0.5, 0],
    [0.16, 2, 0.8, 0.5, 0],
    [0, -17, 0.9, 0.35, 2],
  ],
  start: [
    [0, -12, 1.2, 0.55, 4],
    [0.02, -24, 0.5, 0.9, 3],
    [0.14, -5, 1.1, 0.5, 4],
    [0.28, 2, 1.4, 0.55, 4],
    [0.28, 14, 1, 0.35, 0],
  ],
  bronze: [...arp(0, 0.12, [-5, 0, 4], 0.8, 0.6, 0), [0.24, -20, 1.2, 0.5, 4], [0.24, -12, 1.2, 0.4, 4]],
  silver: [
    ...arp(0, 0.11, [-5, 0, 4, 7], 0.9, 0.62, 0),
    [0.33, -20, 1.5, 0.55, 4],
    [0.33, -8, 1.5, 0.42, 4],
    [0.33, -5, 1.5, 0.4, 4],
    [0, -24, 0.4, 0.8, 3],
  ],
  // I - IV(add9) - I with the bells running up on top
  gold: [
    [0, -24, 0.5, 1, 3],
    [0, -12, 0.55, 0.55, 4],
    [0, -5, 0.55, 0.45, 4],
    [0, -8, 0.55, 0.42, 4],
    [0.5, -7, 0.5, 0.55, 4],
    [0.5, 0, 0.5, 0.45, 4],
    [0.5, 4, 0.5, 0.42, 4],
    [0.5, -24, 0.3, 0.7, 3],
    [1, -12, 2, 0.6, 4],
    [1, 0, 2, 0.5, 4],
    [1, 7, 2, 0.45, 4],
    [1, -24, 0.7, 1, 3],
    ...arp(0, 0.1, [0, 4, 7, 12], 0.8, 0.5, 0),
    ...arp(0.5, 0.1, [5, 9, 12, 14], 0.8, 0.5, 0),
    ...arp(1, 0.09, [12, 16, 19, 24, 28], 1.8, 0.5, 0),
  ],
  fail: [
    [0, -5, 0.5, 0.55, 4],
    [0.22, -6, 0.5, 0.5, 4],
    [0.44, -9, 1.5, 0.6, 4],
    [0.44, -21, 1.5, 0.5, 4],
    [0.44, -26, 0.5, 0.8, 3],
  ],
  news: [
    [0, 7, 0.14, 0.6, 0],
    [0.13, 7, 0.14, 0.5, 0],
    [0.26, 10, 0.14, 0.6, 0],
    [0.39, 14, 0.9, 0.7, 0],
    [0, -17, 0.5, 0.5, 4],
    [0.39, -10, 1.1, 0.55, 4],
    [0.39, -24, 0.4, 0.9, 3],
  ],
  // 440 and 480 Hz together are the ringing tone of North America; two short bursts of it, not the full two seconds
  phone: [0, 0.23].flatMap(
    t =>
      [
        [t, 0, 0.16, 0.42, 6],
        [t, 1.506, 0.16, 0.42, 6],
      ] as Note[],
  ),
  indicator: [
    [0, 26, 0.012, 0.5, 1],
    [0.002, 5, 0.02, 0.35, 1],
  ],
  'indicator-off': [
    [0, 22, 0.012, 0.4, 1],
    [0.002, 1, 0.02, 0.3, 1],
  ],
};

export const SCORE_IDS = Object.keys(SCORES);

/** p0 index into SCORE_IDS */
export class UiVoice extends Voice {
  private t = 0;
  private q: Note[] = [];
  private ph = new Float64Array(32);
  private end = 1;

  begin(e: Emitter) {
    this.t = 0;
    this.rnd.s = e.seed | 1;
    this.q = SCORES[SCORE_IDS[e.p[0] | 0]] ?? SCORES.tick;
    this.ph.fill(0);
    this.end = 0;
    for (const q of this.q) this.end = Math.max(this.end, q[0] + q[2] * (q[4] === 0 ? 2.2 : 1.2) + 0.05);
  }

  render(out: Float32Array, n: number, e: Emitter) {
    out.fill(0, 0, n);
    const t0 = this.t,
      nz = this.rnd.int(65536),
      dt = 1 / SR;
    for (let k = 0; k < this.q.length && k < 32; k++) {
      const [at, semi, len, lev, tim] = this.q[k];
      if (t0 + n * dt < at || t0 > at + len * (tim === 0 ? 2.2 : 1.2)) continue;
      const inc = (440 * Math.pow(2, semi / 12) * e.rate) / SR;
      let ph = this.ph[k];
      for (let i = 0; i < n; i++) {
        const t = t0 + i * dt - at;
        if (t < 0) continue;
        ph += inc;
        let y = 0;
        if (tim === 0) {
          const a = Math.min(1, t * 700) * Math.exp((-t * 3.6) / len),
            m = Math.exp((-t * 9) / len);
          y =
            a *
            (sint(ph + 0.22 * m * sint(ph * 3.5)) +
              0.35 * m * sint(ph * 2.002) +
              0.1 * Math.exp(-t * 60) * sint(ph * 7.1)) *
            0.4;
        } else if (tim === 1) {
          const a = Math.exp((-t * 6) / len) * Math.min(1, t * 4000);
          y = a * (sint(ph) * 0.55 + 0.45 * sint(ph * 2.63) + 0.35 * NOISE[(nz + i) & NOISE_MASK]) * 0.5;
        } else if (tim === 2) {
          const a = clamp(t * 14) * clamp((len * 1.2 - t) * 3);
          y = a * (sint(ph) + 0.3 * sint(ph * 2.004) + 0.12 * sint(ph * 3)) * 0.3;
        } else if (tim === 3) {
          const a = Math.exp((-t * 4) / len) * Math.min(1, t * 900);
          y = a * sint(ph + 1.1 * (1 - Math.exp(-t * 28))) * 0.8;
        } else if (tim === 4) {
          const a = clamp(t * 28) * clamp((len * 1.2 - t) * 4) * (0.75 + 0.25 * Math.exp(-t * 6)),
            b = 0.35 + 1.1 * Math.min(1, t * 9) * Math.exp(-t * 1.2);
          y = a * sint(ph + 0.18 * b * sint(ph) + 0.05 * b * sint(ph * 2.003)) * 0.36 + a * 0.12 * sint(ph * 1.003);
        } else if (tim === 6) {
          const a = clamp(t * 110) * clamp((len - t) * 45),
            s = sint(ph);
          y = a * (s + 0.22 * s * Math.abs(s) + 0.1 * sint(ph * 3)) * 0.3;
        } else {
          const a = clamp(t * 300) * clamp((len - t) * 60),
            s = sint(ph);
          y = a * (s + 0.33 * sint(ph * 3) + 0.15 * sint(ph * 5)) * 0.25;
        }
        out[i] += y * lev;
      }
      this.ph[k] = ph % 10000;
    }
    this.t = t0 + n * dt;
    return this.t < this.end;
  }
}
