/** Human voices without a single word: a patio full of people chatting in random syllables (rendered once by a worker
 *  into a loop), and the shout of somebody who had to jump. */
import { NOISE, NOISE_MASK, Rand, SR, Svf, TAU, clamp, smooth } from './util';
import { Voice, type Emitter } from './voice';

/** F1 F2 F3 of eight vowels */
const V = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
  [570, 840, 2410],
  [300, 870, 2240],
  [640, 1190, 2390],
  [490, 1350, 1690],
  [660, 1720, 2410],
];

export function renderTalk(sec = 14, sr = 24000): Float32Array {
  const n = Math.floor(sec * sr),
    out = new Float32Array(n),
    one = new Float32Array(n),
    r = new Rand(1867);
  for (let k = 0; k < 13; k++) {
    one.fill(0);
    const woman = r.uni() < 0.5,
      base = woman ? r.range(175, 240) : r.range(92, 140),
      size = woman ? 1.15 : 1,
      rate = r.range(4.2, 6),
      near = r.range(0.35, 1);
    let t = -r.uni() * 1.5,
      ph = 0;
    const b = [0, 1, 2].map(() => ({ s1: 0, s2: 0 }));
    let f = V[r.int(8)],
      g = f,
      glide = 0;
    while (t < sec) {
      // a phrase of 4 to 16 syllables, then the other person's turn
      const syl = 4 + r.int(13),
        rise = r.uni() < 0.25;
      for (let s = 0; s < syl && t < sec; s++) {
        const d = (1 / rate) * r.range(0.65, 1.45),
          stress = r.uni() < 0.3 ? 1 : 0.6,
          q = s / syl,
          f0 = base * (1.18 - 0.28 * q + (rise && q > 0.75 ? 0.35 * (q - 0.75) * 4 : 0)) * (1 + 0.1 * stress),
          hiss = r.uni() < 0.35 ? r.range(0.25, 0.5) : 0;
        f = g;
        g = V[r.int(8)];
        glide = 0;
        const i0 = Math.floor(t * sr),
          m = Math.floor(d * sr);
        for (let i = 0; i < m; i++) {
          const j = i0 + i,
            u = i / m;
          if (j < 0) continue;
          if (j >= n) break;
          glide = Math.min(1, u * 2.4);
          ph += f0 / sr;
          if (ph >= 1) ph -= 1;
          const a = Math.min(1, u * 7, (1 - u) * 5) * stress,
            src = (Math.exp(-ph * 9) - 0.11) * a + r.next() * 0.03 * a;
          let y = 0;
          for (let c = 0; c < 3; c++) {
            const hz = (f[c] + (g[c] - f[c]) * glide) * size,
              w = (TAU * hz) / sr,
              R = 1 - (((c === 0 ? 45 : c === 1 ? 65 : 100) * Math.PI) / sr) * 2,
              z = b[c],
              v = src * (1 - R) * [2.4, 1.6, 0.9][c] * 2 + 2 * R * Math.cos(w) * z.s1 - R * R * z.s2;
            z.s2 = z.s1;
            z.s1 = v;
            y += v;
          }
          if (hiss && u < 0.22) y += r.next() * hiss * 0.12 * Math.sin((u / 0.22) * Math.PI);
          one[j] = y;
        }
        t += d;
      }
      t += r.range(0.35, 2.6);
      if (r.uni() < 0.13) {
        // somebody laughs
        const f1 = base * r.range(1.4, 1.9),
          c = 4 + r.int(5);
        for (let h = 0; h < c && t < sec - 0.2; h++) {
          const i0 = Math.floor(t * sr),
            m = Math.floor(0.13 * sr);
          for (let i = 0; i < m; i++) {
            const j = i0 + i;
            if (j < 0 || j >= n) continue;
            ph += (f1 * (1 - 0.04 * h)) / sr;
            if (ph >= 1) ph -= 1;
            one[j] +=
              (Math.sin(TAU * ph) + 0.5 * Math.sin(2 * TAU * ph) + 0.35 * Math.sin(4 * TAU * ph) + r.next() * 0.5) *
              Math.sin((i / m) * Math.PI) ** 1.5 *
              0.28 *
              (1 - (h / c) * 0.5);
          }
          t += r.range(0.17, 0.21);
        }
        t += r.range(0.4, 1.2);
      }
    }
    // farther talkers are duller
    let e = 0,
      lp = 0;
    for (let i = 0; i < n; i++) e += one[i] * one[i];
    const gain = near / Math.sqrt(e / n + 1e-9),
      a = 1 - Math.exp((-TAU * (1400 + 4200 * near)) / sr),
      sh = r.int(n);
    for (let i = 0; i < n; i++) {
      lp += (one[i] - lp) * a;
      out[(i + sh) % n] += lp * gain;
    }
  }
  let e = 0;
  for (const v of out) e += v * v;
  const g = 0.11 / Math.sqrt(e / n);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** "Hey", "whoa", "oi", "ah" and "woah-ah": two or three vowels run into each other over a startled pitch curve. A
 *  shout is pressed: bright pulses, strong second and third formant. g brings them all to the same loudness. */
const CRY = [
  { v: [1, 1, 2], breath: 0.09, len: 0.36, rise: 0.12, g: 1.17 },
  { v: [4, 3, 0], breath: 0.02, len: 0.46, rise: 0.3, g: 0.88 },
  { v: [3, 3, 2], breath: 0.01, len: 0.34, rise: 0.2, g: 1 },
  { v: [0, 0, 5], breath: 0.05, len: 0.28, rise: 0.35, g: 1.24 },
  { v: [4, 0, 5], breath: 0.02, len: 0.6, rise: 0.4, g: 0.79 },
];

export class ShoutVoice extends Voice {
  private t = 0;
  private ph = 0;
  private cry = CRY[0];
  private f0 = 200;
  private size = 1;
  private len = 0.4;
  private g = 1;
  private x = new Float32Array(128);
  private f = [0, 1, 2, 3].map(() => new Svf(1000, 8));

  begin(e: Emitter) {
    const r = this.rnd;
    r.s = e.seed | 1;
    const woman = r.uni() < 0.5;
    this.t = this.ph = 0;
    this.cry = CRY[r.int(CRY.length)];
    this.g = this.cry.g * (woman ? 0.85 : 1.18);
    this.f0 = woman ? r.range(330, 430) : r.range(190, 270);
    this.size = woman ? 1.16 : 1;
    this.len = this.cry.len * r.range(0.85, 1.2);
    for (const f of this.f) f.reset();
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd, cry, len } = this,
      u = this.t / len,
      at = clamp((this.t - cry.breath) / (len - cry.breath)) * (cry.v.length - 1),
      k = Math.min(cry.v.length - 2, at | 0),
      w = smooth(0.25, 0.9, at - k),
      a = V[cry.v[k]],
      b = V[cry.v[k + 1]],
      nz = rnd.int(65536);
    // up fast, then falling through a fifth, with the wobble of a voice that was not ready
    const hz =
      (this.f0 *
        (0.86 + cry.rise * smooth(0, 0.35, u) - 0.42 * smooth(0.4, 1.05, u)) *
        (1 + 0.012 * rnd.next()) *
        e.dop *
        e.rate) /
      SR;
    let { t, ph } = this;
    for (let i = 0; i < n; i++) {
      t += 1 / SR;
      ph += hz;
      if (ph >= 1) ph -= 1;
      const s = t - cry.breath,
        env = s > 0 ? Math.min(1, s * 45) * clamp((len - t) * 11) : 0,
        h = NOISE[(nz + i) & NOISE_MASK],
        open = ph < 0.55 ? Math.sin(ph * 5.712) : 0;
      x[i] =
        env * (open * open * (ph < 0.42 ? 0.55 : -1.9) + h * 0.05) + (s < 0 ? h * 0.22 * smooth(0, cry.breath, t) : 0);
    }
    this.t = t;
    this.ph = ph;
    for (let c = 0; c < 4; c++) {
      const F = c < 3 ? (a[c] + (b[c] - a[c]) * w) * this.size : 3700 * this.size;
      this.f[c].set(F * (c ? 1 : 1.12), [7, 11, 13, 12][c]);
      this.f[c].block(x, out, n, 1, this.g * [0.5, 0.42, 0.3, 0.16][c], c > 0);
    }
    return t < len + 0.06;
  }
}
