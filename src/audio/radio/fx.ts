/** Effects of the radio studio. Same idea everywhere: small, warm, stereo, written for blocks of up to 256 samples. */
import { OnePole, SR, Svf, clamp, lpc, sint, soft } from '../dsp/util';

type Buf = Float32Array;

/** plate-like reverb: diffusers into a 8-line network with slow modulation */
export class Plate {
  private pre = [new Float32Array(16384), new Float32Array(16384)];

  private ap = [
    [431, 0.7],
    [617, 0.7],
    [353, 0.62],
    [877, 0.6],
  ].map(([n, g]) => ({ b: new Float32Array(n), i: 0, g }));

  private ap2 = [
    [467, 0.7],
    [571, 0.7],
    [389, 0.62],
    [811, 0.6],
  ].map(([n, g]) => ({ b: new Float32Array(n), i: 0, g }));

  private L = [2473, 2767, 3217, 3557, 3907, 4127, 4639, 5101];
  private b = this.L.map(() => new Float32Array(8192));
  private w = 0;
  private lp = new Float64Array(8);
  private g = new Float64Array(8);
  private ph = 0;
  private a: number;
  private hp = [new OnePole(180), new OnePole(180)];
  private preN: number;
  private v = new Float64Array(8);

  constructor(
    rt = 2,
    damp = 5000,
    pre = 0.018,
    private width = 1,
  ) {
    this.L.forEach((n, i) => (this.g[i] = Math.pow(10, (-3 * n) / (rt * SR)) * 0.35355));
    this.a = lpc(damp);
    this.preN = Math.floor(pre * SR);
  }

  /** adds the reverb of (x, y) to (L, R) */
  block(x: Buf, y: Buf, L: Buf, R: Buf, n: number, gain: number) {
    const { pre, ap, ap2, b, lp, g, v } = this;
    let w = this.w;
    const ol = tmp(0),
      or = tmp(1);
    for (let i = 0; i < n; i++) {
      pre[0][w & 16383] = x[i];
      pre[1][w & 16383] = y[i];
      let s = pre[0][(w - this.preN) & 16383],
        t = pre[1][(w - this.preN) & 16383];
      for (const q of ap) {
        const d = q.b[q.i],
          z = s - d * q.g;
        q.b[q.i] = z;
        s = d + z * q.g;
        if (++q.i >= q.b.length) q.i = 0;
      }
      for (const q of ap2) {
        const d = q.b[q.i],
          z = t - d * q.g;
        q.b[q.i] = z;
        t = d + z * q.g;
        if (++q.i >= q.b.length) q.i = 0;
      }
      if ((i & 31) === 0) {
        this.ph += 32 / SR;
        this.m0 = 9 * sint(this.ph * 0.31);
        this.m1 = 9 * sint(this.ph * 0.23 + 0.4);
      }
      for (let k = 0; k < 8; k++) {
        let q: number;
        if (k < 2) {
          const p = w - this.L[k] + (k ? this.m1 : this.m0),
            j = Math.floor(p),
            f = p - j;
          q = b[k][j & 8191] * (1 - f) + b[k][(j + 1) & 8191] * f;
        } else q = b[k][(w - this.L[k]) & 8191];
        lp[k] += (q - lp[k]) * this.a;
        v[k] = lp[k] * g[k];
      }
      const a0 = v[0] + v[1],
        a1 = v[0] - v[1],
        a2 = v[2] + v[3],
        a3 = v[2] - v[3],
        a4 = v[4] + v[5],
        a5 = v[4] - v[5],
        a6 = v[6] + v[7],
        a7 = v[6] - v[7],
        c0 = a0 + a2,
        c1 = a1 + a3,
        c2 = a0 - a2,
        c3 = a1 - a3,
        c4 = a4 + a6,
        c5 = a5 + a7,
        c6 = a4 - a6,
        c7 = a5 - a7,
        W = w & 8191;
      b[0][W] = c0 + c4 + s;
      b[1][W] = c1 + c5 + t;
      b[2][W] = c2 + c6 - s;
      b[3][W] = c3 + c7 - t;
      b[4][W] = c0 - c4 + t;
      b[5][W] = c1 - c5 + s;
      b[6][W] = c2 - c6 - t;
      b[7][W] = c3 - c7 + s;
      ol[i] = lp[0] + lp[2] - lp[5] + lp[7];
      or[i] = lp[1] - lp[3] + lp[4] - lp[6];
      w++;
    }
    this.w = w;
    this.hp[0].block(ol, ol, n, true);
    this.hp[1].block(or, or, n, true);
    const W = this.width,
      m = gain * 0.4;
    for (let i = 0; i < n; i++) {
      const c = (ol[i] + or[i]) * 0.5,
        d = (ol[i] - or[i]) * 0.5 * W;
      L[i] += (c + d) * m;
      R[i] += (c - d) * m;
    }
  }

  private m0 = 0;
  private m1 = 0;
}

const T = Array.from({ length: 6 }, () => new Float32Array(1024));
const tmp = (i: number) => T[i];

/** tempo delay that crosses sides and gets duller with every turn */
export class Echo {
  private a = new Float32Array(131072);
  private b = new Float32Array(131072);
  private w = 0;
  private n: number;
  private m: number;
  private la = 0;
  private lb = 0;
  private ha = 0;
  private hb = 0;
  private k: number;

  constructor(
    sec: number,
    sec2: number,
    private fb = 0.42,
    damp = 3200,
  ) {
    this.n = Math.min(131000, Math.round(sec * SR));
    this.m = Math.min(131000, Math.round(sec2 * SR));
    this.k = lpc(damp);
  }

  block(x: Buf, y: Buf, L: Buf, R: Buf, n: number, gain: number) {
    const { a, b, k } = this;
    let { w, la, lb, ha, hb } = this;
    for (let i = 0; i < n; i++) {
      const p = a[(w - this.n) & 131071],
        q = b[(w - this.m) & 131071];
      la += (p - la) * k;
      lb += (q - lb) * k;
      ha += (la - ha) * 0.025;
      hb += (lb - hb) * 0.025;
      const u = la - ha,
        v = lb - hb;
      a[w & 131071] = (x[i] + y[i]) * 0.6 + v * this.fb;
      b[w & 131071] = u * (this.fb + 0.35);
      L[i] += u * gain;
      R[i] += v * gain;
      w++;
    }
    this.w = w;
    this.la = la;
    this.lb = lb;
    this.ha = ha;
    this.hb = hb;
  }
}

/** tape or dusty record: pitch drift, saturation, lost highs */
export class Tape {
  private b = [new Float32Array(4096), new Float32Array(4096)];
  private w = 0;
  private ph = 0;
  private lp = [new Svf(9000, 0.6), new Svf(9000, 0.6)];

  constructor(
    private wow = 0.0006,
    hz = 9000,
    private drive = 1.2,
  ) {
    this.lp[0].set(hz, 0.6);
    this.lp[1].set(hz, 0.6);
  }

  block(L: Buf, R: Buf, n: number) {
    const k = this.drive,
      g = 1 / Math.pow(k, 0.8);
    let { w, ph } = this;
    const [a, b] = this.b;
    for (let i = 0; i < n; i++) {
      ph += 1 / SR;
      const d = 40 + SR * this.wow * (1 + 0.8 * sint(ph * 0.55) + 0.2 * sint(ph * 5.7));
      a[w & 4095] = L[i];
      b[w & 4095] = R[i];
      const p = w - d + 4096,
        j = Math.floor(p),
        f = p - j;
      L[i] = soft((a[j & 4095] * (1 - f) + a[(j + 1) & 4095] * f) * k) * g;
      R[i] = soft((b[j & 4095] * (1 - f) + b[(j + 1) & 4095] * f) * k) * g;
      w = (w + 1) & 0xffffff;
    }
    this.w = w;
    this.ph = ph % 10000;
    this.lp[0].block(L, L, n, 0);
    this.lp[1].block(R, R, n, 0);
  }
}

/** level-following bus compressor with a soft knee */
export class Comp {
  private e = 1e-4;
  gr = 1;

  constructor(
    private thr = 0.25,
    private ratio = 2,
    private att = 0.012,
    private rel = 0.16,
    private make = 1,
  ) {}

  block(L: Buf, R: Buf, n: number) {
    const ka = 1 - Math.exp(-8 / (this.att * SR)),
      kr = 1 - Math.exp(-8 / (this.rel * SR));
    let g0 = this.gr;
    for (let o = 0; o < n; o += 8) {
      let s = 0;
      const m = Math.min(8, n - o);
      for (let i = 0; i < m; i++) s = Math.max(s, Math.abs(L[o + i]), Math.abs(R[o + i]));
      this.e += (s - this.e) * (s > this.e ? ka : kr);
      const x = this.e / this.thr,
        g1 = x > 0.5 ? Math.pow(1 + Math.pow(x, 4), (1 / this.ratio - 1) / 4) : 1;
      for (let i = 0; i < m; i++) {
        const g = (g0 + ((g1 - g0) * i) / m) * this.make;
        L[o + i] *= g;
        R[o + i] *= g;
      }
      g0 = g1;
    }
    this.gr = g0;
  }
}

/** tone control on a stereo pair: low shelf at 110 Hz, high shelf at 5 kHz, optional high-pass and low-pass for the
 *  narrow AM band, and a broad bell at 1.8 kHz, the part of music that is still heard over an engine */
export class Tone {
  private l = [new OnePole(110), new OnePole(110)];
  private h = [new OnePole(5000), new OnePole(5000)];
  private hp: Svf[] | null = null;
  private lp: Svf[] | null = null;
  private m: Svf[] | null = null;

  constructor(
    private lo = 1,
    private hi = 1,
    hp = 0,
    lp = 0,
    private mid = 1,
  ) {
    if (hp) this.hp = [new Svf(hp, 0.7), new Svf(hp, 0.7)];
    if (lp) this.lp = [new Svf(lp, 0.7), new Svf(lp, 0.7)];
    if (mid !== 1) this.m = [new Svf(1800, 0.55), new Svf(1800, 0.55)];
  }

  block(L: Buf, R: Buf, n: number) {
    for (const [s, x] of [
      [0, L],
      [1, R],
    ] as const) {
      if (this.hp) this.hp[s].block(x, x, n, 2);
      if (this.lp) this.lp[s].block(x, x, n, 0);
      const a = tmp(2),
        b = tmp(3),
        c = tmp(4);
      if (this.m) this.m[s].block(x, c, n, 1, this.mid - 1);
      this.l[s].block(x, a, n);
      this.h[s].block(x, b, n, true);
      for (let i = 0; i < n; i++) x[i] += a[i] * (this.lo - 1) + b[i] * (this.hi - 1);
      if (this.m) for (let i = 0; i < n; i++) x[i] += c[i];
    }
  }
}

export const pan = (p: number): [number, number] => [
  Math.cos((clamp(p, -1, 1) + 1) * 0.7854) * 1.414,
  Math.sin((clamp(p, -1, 1) + 1) * 0.7854) * 1.414,
];
