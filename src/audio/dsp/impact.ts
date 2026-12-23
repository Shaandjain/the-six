/** Things that get hit. Each material is a set of modes struck several times in a few hundredths of a second, plus grit
 *  and a low thump. */
import { Modes, NOISE, NOISE_MASK, SR, Svf, clamp, sint } from './util';
import { Voice, type Emitter } from './voice';

/** modes [ratio, t60, gain][], base Hz, blows, spread s, grit centre Hz, grit level, grit time, thump Hz, thump level,
 *  saturation; or the blows written out as [s, strength], 1 being the one that thumps */
type Mat = {
  m: [number, number, number][];
  f: number;
  blows: number;
  spread: number;
  gHz: number;
  g: number;
  gT: number;
  tHz: number;
  th: number;
  crush: number;
  seq?: [number, number][];
};

export const MATERIAL: Mat[] = [
  /* 0 car body */ {
    m: [
      [1, 0.07, 1],
      [1.47, 0.06, 0.9],
      [2.09, 0.05, 0.8],
      [2.9, 0.05, 0.6],
      [4.3, 0.035, 0.5],
      [6.7, 0.03, 0.35],
      [9.6, 0.02, 0.2],
    ],
    f: 165,
    blows: 9,
    spread: 0.11,
    gHz: 1500,
    g: 0.8,
    gT: 0.1,
    tHz: 62,
    th: 1.1,
    crush: 4,
  },
  /* 1 wall */ {
    m: [
      [1, 0.05, 1],
      [1.7, 0.04, 0.7],
      [2.6, 0.03, 0.5],
      [5.2, 0.02, 0.35],
      [8.8, 0.02, 0.2],
    ],
    f: 140,
    blows: 7,
    spread: 0.07,
    gHz: 950,
    g: 1.1,
    gT: 0.13,
    tHz: 50,
    th: 1.5,
    crush: 4,
  },
  /* 2 hollow steel pole */ {
    m: [
      [1, 0.5, 0.8],
      [2.76, 0.42, 1],
      [5.4, 0.3, 0.8],
      [8.93, 0.2, 0.55],
      [13.3, 0.13, 0.35],
      [18.6, 0.08, 0.2],
    ],
    f: 168,
    blows: 3,
    spread: 0.05,
    gHz: 2100,
    g: 0.35,
    gT: 0.05,
    tHz: 70,
    th: 0.7,
    crush: 1,
  },
  /* 3 glass */ {
    m: [
      [1, 0.09, 0.6],
      [1.31, 0.08, 0.9],
      [1.83, 0.07, 1],
      [2.42, 0.06, 0.9],
      [3.1, 0.05, 0.7],
      [3.9, 0.04, 0.5],
    ],
    f: 2050,
    blows: 44,
    spread: 0.55,
    gHz: 5600,
    g: 0.9,
    gT: 0.09,
    tHz: 90,
    th: 0.25,
    crush: 1.5,
  },
  /* 4 plastic */ {
    m: [
      [1, 0.035, 1],
      [1.62, 0.03, 0.9],
      [2.55, 0.022, 0.6],
      [3.9, 0.018, 0.4],
    ],
    f: 310,
    blows: 5,
    spread: 0.12,
    gHz: 1300,
    g: 0.35,
    gT: 0.05,
    tHz: 95,
    th: 0.5,
    crush: 2,
  },
  /* 5 wood */ {
    m: [
      [1, 0.055, 1],
      [2.1, 0.04, 0.8],
      [3.3, 0.03, 0.5],
      [5.1, 0.018, 0.4],
    ],
    f: 245,
    blows: 6,
    spread: 0.09,
    gHz: 2300,
    g: 0.55,
    gT: 0.05,
    tHz: 80,
    th: 0.6,
    crush: 2,
  },
  /* 6 sheet-metal box */ {
    m: [
      [1, 0.26, 1],
      [1.38, 0.24, 0.9],
      [2.17, 0.2, 0.9],
      [2.93, 0.16, 0.7],
      [4.4, 0.12, 0.6],
      [6.1, 0.09, 0.4],
      [8.7, 0.06, 0.3],
    ],
    f: 215,
    blows: 7,
    spread: 0.22,
    gHz: 2600,
    g: 0.4,
    gT: 0.07,
    tHz: 85,
    th: 0.6,
    crush: 2,
  },
  /* 7 soft: hedge, snow bank, bags */ {
    m: [
      [1, 0.03, 1],
      [1.9, 0.025, 0.5],
    ],
    f: 95,
    blows: 4,
    spread: 0.1,
    gHz: 2700,
    g: 0.5,
    gT: 0.16,
    tHz: 60,
    th: 0.8,
    crush: 2,
  },
  /* 8 water */ {
    m: [
      [1, 0.05, 0.4],
      [1.6, 0.04, 0.4],
      [2.7, 0.03, 0.3],
    ],
    f: 420,
    blows: 12,
    spread: 0.35,
    gHz: 1500,
    g: 1.3,
    gT: 0.4,
    tHz: 70,
    th: 0.8,
    crush: 1,
  },
  /* 9 body on a person-sized soft thing or cloth */ {
    m: [[1, 0.03, 1]],
    f: 120,
    blows: 2,
    spread: 0.03,
    gHz: 700,
    g: 0.25,
    gT: 0.05,
    tHz: 75,
    th: 0.9,
    crush: 1.5,
  },
  /* 10 car door: the latch lets go, half a second later the door falls shut */ {
    m: [
      [1, 0.09, 0.8],
      [1.58, 0.075, 0.9],
      [2.5, 0.055, 0.7],
      [3.9, 0.04, 0.4],
      [15.7, 0.02, 0.4],
      [24.6, 0.015, 0.35],
      [36.4, 0.01, 0.25],
    ],
    f: 118,
    blows: 0,
    spread: 0,
    gHz: 750,
    g: 0.5,
    gT: 0.045,
    tHz: 62,
    th: 0.7,
    crush: 1.2,
    seq: [
      [0, 0.1],
      [0.06, 0.15],
      [0.52, 1],
      [0.533, 0.45],
      [0.565, 0.2],
    ],
  },
  /* 11 a halyard slapping against an aluminium mast */ {
    m: [
      [1, 0.34, 0.5],
      [1.43, 0.32, 0.7],
      [2.08, 0.28, 0.9],
      [2.76, 0.24, 1],
      [3.9, 0.18, 0.7],
      [5.4, 0.12, 0.45],
      [7.3, 0.08, 0.25],
    ],
    f: 590,
    blows: 4,
    spread: 0.42,
    gHz: 3400,
    g: 0.12,
    gT: 0.02,
    tHz: 160,
    th: 0.05,
    crush: 0.2,
  },
];

/** p0 material, p1 violence 0..1 */
export class ImpactVoice extends Voice {
  private m = new Modes(7);
  private x = new Float32Array(128);
  private t = 0;
  private blows: [number, number][] = [];
  private k = 0;
  private gr = 0;
  private gF = new Svf(1500, 0.6);
  private tp = 0;
  private ta = 0;
  private mat = MATERIAL[0];
  private a = 1;

  begin(e: Emitter) {
    const r = this.rnd;
    r.s = e.seed | 1;
    const m = (this.mat = MATERIAL[e.p[0] | 0] ?? MATERIAL[0]),
      a = (this.a = clamp(e.p[1], 0.03, 1.5)),
      size = (1 + 0.08 * r.next()) * e.rate;
    this.m.clear();
    for (let i = 0; i < 7; i++) {
      const q = m.m[i];
      if (q) this.m.set(i, m.f * q[0] * size * (1 + 0.03 * r.next()), q[1] * (0.8 + 0.5 * a), q[2]);
      else this.m.set(i, 0, 1, 0);
    }
    this.t = this.k = this.gr = this.tp = this.ta = 0;
    if (m.seq) {
      this.blows = m.seq;
      return;
    }
    this.blows = [[0, 1]];
    const n = Math.round(m.blows * (0.35 + 0.8 * a));
    for (let i = 1; i < n; i++) {
      const u = r.uni() ** 1.6;
      this.blows.push([u * m.spread * (0.6 + 0.8 * a), (0.75 - 0.6 * u) * (0.3 + 0.7 * r.uni())]);
    }
    this.blows.sort((p, q) => p[0] - q[0]);
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd, mat, a } = this,
      nz = rnd.int(65536),
      t1 = this.t + n / SR;
    x.fill(0, 0, n);
    out.fill(0, 0, n);
    while (this.k < this.blows.length && this.blows[this.k][0] < t1) {
      const b = this.blows[this.k++],
        i = clamp(((b[0] - this.t) * SR) | 0, 0, n - 1);
      x[i] += b[1] * (rnd.next() > 0 ? 1 : -1) * a;
      this.gr += b[1] * a * 0.6;
      if (b[1] === 1) this.ta = mat.th * a;
      if (mat === MATERIAL[3])
        for (let k = 0; k < 6; k++)
          this.m.set(k, mat.f * mat.m[k][0] * rnd.range(0.7, 1.9), mat.m[k][1] * rnd.range(0.6, 1.6), mat.m[k][2]);
    }
    this.t = t1;
    this.m.block(x, out, n, 1.15);
    const g0 = this.gr;
    this.gr *= Math.exp(-n / SR / mat.gT);
    if (g0 > 1e-4) {
      for (let i = 0; i < n; i++) {
        const v = NOISE[(nz + i) & NOISE_MASK];
        x[i] = v * Math.abs(v) * (g0 + ((this.gr - g0) * i) / n) * 1.7;
      }
      this.gF.set(mat.gHz * (0.75 + 0.5 * Math.min(1, g0)), 0.55);
      this.gF.block(x, out, n, 1, mat.g * 0.6, true);
    }
    if (this.ta > 2e-4) {
      let p = this.tp;
      const a0 = this.ta;
      this.ta *= Math.exp(-n / SR / 0.085);
      for (let i = 0; i < n; i++) {
        const g = a0 + ((this.ta - a0) * i) / n;
        p += (mat.tHz * (1 + 1.1 * g * g)) / SR;
        out[i] += sint(p) * g * 0.55;
      }
      this.tp = p % 1000;
    }
    // things that crush do not ring freely: soft saturation, more of it for violent hits, brings the body of the sound
    // up to its peaks
    const dr = 1 + mat.crush * a;
    for (let i = 0; i < n; i++) {
      const s = out[i] * dr;
      out[i] = s / (1 + 0.8 * Math.abs(s));
    }
    return this.k < this.blows.length || this.gr > 1e-4 || this.ta > 2e-4 || !this.m.quiet;
  }
}

/** Bodywork grinding along a wall or barrier. p0 speed m/s, p1 pressure 0..1, p2 material as above */
export class ScrapeVoice extends Voice {
  private m = new Modes(6);
  private x = new Float32Array(128);
  private a = 0;
  private bp = new Svf(1700, 0.7);
  private lo = new Svf(240, 0.8);
  private j = 0;
  private gr = 0;
  private gp = 0;
  private sl = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.a = 0;
    this.m.clear();
    [
      [410, 0.05],
      [780, 0.045],
      [1330, 0.04],
      [2150, 0.03],
      [3300, 0.025],
      [4700, 0.02],
    ].forEach((q, i) => this.m.set(i, q[0] * (1 + 0.06 * this.rnd.next()), q[1], 1 / (1 + i * 0.35)));
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd } = this,
      v = e.p[0],
      a1 = clamp(e.p[1]) * clamp(v / 9, 0, 1.4),
      a0 = this.a,
      nz = rnd.int(65536);
    this.a += (a1 - a0) * 0.12;
    this.j += (rnd.next() - this.j) * 0.05;
    this.sl += (rnd.next() - this.sl) * 0.008;
    const g = Math.max(0.1, 1 + this.j * 2.6 + this.sl * 5);
    if (rnd.uni() < 0.08)
      this.m.set(rnd.int(6), 420 * Math.pow(13, rnd.uni()), rnd.range(0.02, 0.07), rnd.range(0.4, 1.2));
    if (rnd.uni() < 0.006) this.gr = rnd.uni();
    out.fill(0, 0, n);
    for (let i = 0; i < n; i++) {
      const w = NOISE[(nz + i) & NOISE_MASK];
      x[i] = w * w * w * (a0 + ((this.a - a0) * i) / n) * g;
    }
    this.m.block(x, out, n, 0.05);
    this.bp.set(900 + 55 * v, 0.6);
    this.bp.block(x, out, n, 1, 0.8, true);
    this.lo.block(x, out, n, 1, 0.9, true);
    if (this.gr > 0.01 && v > 1) {
      const g0 = this.gr * this.a * 0.16,
        f = (190 + 620 * this.gr + 260 * this.j) / SR;
      this.gr *= 0.985;
      let p = this.gp;
      for (let i = 0; i < n; i++) {
        p += f;
        const s = sint(p);
        out[i] += (s + 0.6 * s * Math.abs(s) + 0.3 * sint(3 * p)) * g0;
      }
      this.gp = p % 1000;
    }
    return true;
  }
}
