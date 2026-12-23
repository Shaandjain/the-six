/** Where sounds are: a head model per source, wall echoes with their real delays, and a street reverb. */
import { C_AIR, SR, clamp, fin, lpc } from './util';

const HEAD = 0.0875,
  BETA = (2 * C_AIR) / HEAD,
  KB = 2 * SR,
  D0 = 1 / (KB + BETA),
  A1 = (BETA - KB) * D0;

/** One source at one direction: arrival-time difference (Woodworth), head shadow (Brown and Duda one-pole), duller from
 *  behind, air absorption, distance gain. About 7 ns per sample, and it folds down to an ordinary pan on loudspeakers.
 */
export class Pan {
  private b = new Float32Array(64);
  private w = 0;
  private dl = 20;
  private dr = 20;
  private gL = 0;
  private gR = 0;
  private hL = 1;
  private hR = 1;
  private xl = 0;
  private yl = 0;
  private xr = 0;
  private yr = 0;
  private sa = 0;
  private sb = 0;
  private back = 0;
  private air = 1;
  fresh = true;

  /** x right, y up, z behind the listener, metres; gain already includes distance; airHz low-pass */
  block(
    x: Float32Array,
    L: Float32Array,
    R: Float32Array,
    n: number,
    px: number,
    py: number,
    pz: number,
    gain: number,
    airHz: number,
  ) {
    const r = Math.sqrt(px * px + py * py + pz * pz) + 0.05,
      near = clamp(r / 1.2),
      s = (px / r) * near,
      th = Math.asin(clamp(s, -1, 1)),
      itd = (HEAD / C_AIR) * (th + s) * 0.5 * SR;
    // targets for this block; everything ramps linearly across it
    const dl1 = 20 + itd,
      dr1 = 20 - itd,
      al1 = 1.05 + 0.95 * Math.cos(Math.acos(clamp(-s, -1, 1)) * 1.2),
      ar1 = 1.05 + 0.95 * Math.cos(Math.acos(clamp(s, -1, 1)) * 1.2),
      bk1 = near * 0.42 * clamp(pz / r + 0.15),
      a1 = lpc(airHz),
      k = this.fresh ? 1 : 0.35;
    const t = 1 / n,
      dl0 = this.fresh ? dl1 : this.dl,
      dr0 = this.fresh ? dr1 : this.dr;
    this.dl = dl0 + (dl1 - dl0) * k;
    this.dr = dr0 + (dr1 - dr0) * k;
    const g0 = this.gL,
      g1 = fin(gain);
    this.gL = g1;
    this.hL += (al1 - this.hL) * k;
    this.hR += (ar1 - this.hR) * k;
    this.back += (bk1 - this.back) * k;
    this.air += (a1 - this.air) * k;
    this.fresh = false;
    const bl0 = (this.hL * KB + BETA) * D0,
      bl1 = (BETA - this.hL * KB) * D0,
      br0 = (this.hR * KB + BETA) * D0,
      br1 = (BETA - this.hR * KB) * D0,
      { b, air, back } = this,
      thru = 1 - air,
      ddl = (this.dl - dl0) * t,
      ddr = (this.dr - dr0) * t,
      dg = (g1 - g0) * t;
    let { w, xl, yl, xr, yr, sa, sb } = this;
    if (Math.abs(this.dl - dl0) < 0.4) {
      // the usual case: whole samples of the delay stay put for the block and only the fraction moves, a little beyond
      // 0..1 if it must
      const jl = Math.floor(dl0) + 1,
        fl = jl - dl0,
        jr = Math.floor(dr0) + 1,
        fr = jr - dr0;
      for (let i = 0; i < n; i++) {
        sa = sa * thru + x[i] * air;
        sb = sb * 0.68 + sa * 0.32;
        b[w] = sa - (sa - sb) * back;
        const j = w - jl,
          f = fl - ddl * i,
          m = w - jr,
          h = fr - ddr * i,
          g = g0 + dg * i,
          a0 = b[j & 63],
          c0 = b[m & 63];
        const a = a0 + (b[(j + 1) & 63] - a0) * f,
          c = c0 + (b[(m + 1) & 63] - c0) * h;
        yl = bl0 * a + bl1 * xl - A1 * yl;
        xl = a;
        yr = br0 * c + br1 * xr - A1 * yr;
        xr = c;
        L[i] += yl * g;
        R[i] += yr * g;
        w = (w + 1) & 63;
      }
    } else
      for (let i = 0; i < n; i++) {
        sa = sa * thru + x[i] * air;
        sb = sb * 0.68 + sa * 0.32;
        b[w] = sa - (sa - sb) * back;
        const p = w + 64 - dl0 - ddl * i,
          j = p | 0,
          f = p - j,
          q = w + 64 - dr0 - ddr * i,
          m = q | 0,
          h = q - m,
          g = g0 + dg * i;
        const a = b[j & 63] * (1 - f) + b[(j + 1) & 63] * f,
          c = b[m & 63] * (1 - h) + b[(m + 1) & 63] * h;
        yl = bl0 * a + bl1 * xl - A1 * yl;
        xl = a;
        yr = br0 * c + br1 * xr - A1 * yr;
        xr = c;
        L[i] += yl * g;
        R[i] += yr * g;
        w = (w + 1) & 63;
      }
    this.w = w;
    this.xl = fin(xl);
    this.yl = Math.abs(yl) < 1e-15 ? 0 : fin(yl);
    this.xr = fin(xr);
    this.yr = Math.abs(yr) < 1e-15 ? 0 : fin(yr);
    this.sa = Math.abs(sa) < 1e-15 ? 0 : fin(sa);
    this.sb = fin(sb);
  }

  reset() {
    this.b.fill(0);
    this.xl = this.yl = this.xr = this.yr = this.sa = this.sb = this.gL = 0;
    this.fresh = true;
  }
}

/** low-pass that stands for air absorption and small-scale scattering over distance */
export const airHz = (r: number) => 20000 / (1 + r / 24);

/** inverse distance beyond ref, faded to nothing at max so that voices can stop without a step */
export const falloff = (r: number, ref: number, max: number) => {
  const g = ref / Math.max(ref, r),
    e = clamp((max - r) / (max * 0.3));
  return g * e * e * (3 - 2 * e);
};

/** The player's own car as heard back from the walls: one long delay line, a few taps whose delays are true path
 *  lengths. */
export const TAPS = 8;

export class Echoes {
  private b = new Float32Array(65536);
  private w = 0;
  private d = new Float64Array(TAPS).fill(2400);
  private g = new Float64Array(TAPS);
  private s = new Float64Array(TAPS);
  private s2 = new Float64Array(TAPS);

  /** delay in samples, gain, pan -1..1, low-pass coefficient; written by the mixer */
  readonly to = {
    d: new Float64Array(TAPS).fill(2400),
    g: new Float64Array(TAPS),
    pan: new Float64Array(TAPS),
    a: new Float64Array(TAPS).fill(0.3),
  };

  block(x: Float32Array, L: Float32Array, R: Float32Array, n: number, send: Float32Array) {
    const { b } = this,
      w0 = this.w;
    for (let i = 0; i < n; i++) b[(w0 + i) & 65535] = x[i];
    for (let k = 0; k < TAPS; k++) {
      let gT = clamp(fin(this.to.g[k]), 0, 1.5);
      const dT = clamp(fin(this.to.d[k], 2400), n + 4, 60000),
        d0 = this.d[k];
      let d1 = d0 + (dT - d0) * 0.06;
      // a wall that jumps (street corner) is faded out and in again instead of gliding, otherwise the echo would chirp
      if (Math.abs(dT - d0) > 400) {
        gT = 0;
        d1 = d0;
        if (this.g[k] < 0.004) d1 = dT;
      } else if (Math.abs(d1 - d0) > 5) d1 = d0 + Math.sign(d1 - d0) * 5;
      const g0 = this.g[k],
        g1 = g0 + (gT - g0) * 0.08;
      this.g[k] = g1;
      this.d[k] = d1;
      if (g0 < 1e-5 && g1 < 1e-5) continue;
      const a = this.to.a[k],
        c = 1 - a,
        pan = this.to.pan[k],
        gl = Math.sqrt(0.5 - 0.42 * pan),
        gr = Math.sqrt(0.5 + 0.42 * pan),
        dd = Math.abs(d1 - d0) > 200 ? 0 : (d1 - d0) / n,
        st = dd === 0 ? d1 : d0,
        dg = (g1 - g0) / n;
      let s = this.s[k],
        s2 = this.s2[k];
      for (let i = 0; i < n; i++) {
        const p = w0 + i + 65536 - st - dd * i,
          j = p | 0,
          f = p - j,
          v = b[j & 65535] * (1 - f) + b[(j + 1) & 65535] * f;
        s = s * c + v * a;
        s2 = s2 * 0.988 + s * 0.012;
        const y = (s - s2) * (g0 + dg * i);
        L[i] += y * gl;
        R[i] += y * gr;
        send[i] += y * 0.35;
      }
      this.s[k] = Math.abs(s) < 1e-15 ? 0 : fin(s);
      this.s2[k] = fin(s2);
    }
    this.w = (w0 + n) & 65535;
  }
}

/** Eight-line feedback delay network at half rate. Streets are dull and dense, so 24 kHz is plenty and it costs
 *  half. */
const LEN = [743, 859, 977, 1103, 1259, 1423, 1583, 1801];

export class Reverb {
  private b = new Float32Array(8 * 2048);
  private w = 0;
  private lp = new Float64Array(8);
  private g = new Float64Array(8);
  private x0 = 0;
  private ol = 0;
  private or = 0;
  private hl = 0;
  private hr = 0;
  rt = 1;
  damp = 3000;
  wet = 0;
  private wetNow = 0;
  private rtNow = 1;
  private v = new Float64Array(8);

  /** line lengths stay fixed, only decay and colour change, so the parameters can move freely without pitch wobble */
  block(x: Float32Array, L: Float32Array, R: Float32Array, n: number) {
    this.rtNow += (clamp(fin(this.rt, 1), 0.15, 6) - this.rtNow) * 0.02;
    const w0 = this.wetNow,
      w1 = w0 + (clamp(fin(this.wet), 0, 1.5) - w0) * 0.05;
    this.wetNow = w1;
    for (let k = 0; k < 8; k++) this.g[k] = Math.pow(10, (-3 * LEN[k]) / (this.rtNow * SR * 0.5)) * 0.35355;
    const { b, lp, g, v } = this,
      a = lpc(clamp(this.damp, 300, 9000), SR / 2),
      dw = (w1 - w0) / n;
    let { w, x0, ol, or, hl, hr } = this;
    for (let i = 0; i < n; i += 2) {
      const xin = (x[i] + x[i + 1]) * 0.5;
      for (let k = 0; k < 8; k++) {
        const s = b[k * 2048 + ((w - LEN[k]) & 2047)];
        lp[k] += (s - lp[k]) * a;
        v[k] = lp[k] * g[k];
      }
      // Hadamard 8 x 8 in three butterfly steps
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
        c7 = a5 - a7;
      b[w] = c0 + c4 + xin;
      b[2048 + w] = c1 + c5 - xin;
      b[4096 + w] = c2 + c6 + x0;
      b[6144 + w] = c3 + c7 - x0;
      b[8192 + w] = c0 - c4 + xin;
      b[10240 + w] = c1 - c5 + x0;
      b[12288 + w] = c2 - c6 - xin;
      b[14336 + w] = c3 - c7 - x0;
      x0 = xin;
      w = (w + 1) & 2047;
      const l = (lp[0] - lp[2] + lp[4] - lp[7]) * 0.5,
        r = (lp[1] - lp[3] + lp[5] - lp[6]) * 0.5;
      hl += (l - hl) * 0.02;
      hr += (r - hr) * 0.02;
      const ln = l - hl,
        rn = r - hr,
        wg = w0 + dw * i;
      L[i] += (ol + ln) * 0.5 * wg;
      L[i + 1] += ln * wg;
      R[i] += (or + rn) * 0.5 * wg;
      R[i + 1] += rn * wg;
      ol = ln;
      or = rn;
    }
    for (let k = 0; k < 8; k++)
      if (!(Math.abs(lp[k]) < 100)) {
        lp.fill(0);
        b.fill(0);
        hl = hr = ol = or = x0 = 0;
      } else if (Math.abs(lp[k]) < 1e-15) lp[k] = 0;
    this.w = w;
    this.x0 = x0;
    this.ol = ol;
    this.or = or;
    this.hl = fin(hl);
    this.hr = fin(hr);
  }
}

/** Look-ahead peak limiter: gain is the smoothed minimum over the window, so the ceiling holds to the sample and
 *  nothing clicks. */
const LA = 96;

export class Limiter {
  private l = new Float32Array(256);
  private r = new Float32Array(256);
  private m = new Float32Array(256).fill(1);
  private w = 0;
  private env = 1;
  private sum = LA;
  private box = new Float32Array(256).fill(1);
  /** gain now, for meters */
  gain = 1;
  readonly ceil: number;

  constructor(ceil = 0.7079) {
    this.ceil = ceil;
  }

  block(L: Float32Array, R: Float32Array, n: number) {
    const { l, r, m, box, ceil } = this;
    let { w, env, sum } = this;
    const rel = 1 - Math.exp(-1 / (0.11 * SR));
    let lo = 1;
    for (let i = 0; i < n; i++) {
      const a = fin(L[i]),
        b = fin(R[i]),
        p = Math.max(Math.abs(a), Math.abs(b)),
        want = p > ceil ? ceil / p : 1;
      // hold the lowest wanted gain for the look-ahead time, release slowly, then average over the same window
      m[w] = want;
      if (want < env) {
        env = want;
        this.hold = LA;
      } else if (this.hold > 0) {
        this.hold--;
      } else env += (1 - env) * rel;
      if (env > want) env = want;
      const old = box[(w - LA) & 255];
      box[w] = env;
      sum += env - old;
      const g = Math.min(1, sum / LA);
      l[w] = a;
      r[w] = b;
      const q = (w - LA) & 255;
      L[i] = l[q] * g;
      R[i] = r[q] * g;
      if (g < lo) lo = g;
      w = (w + 1) & 255;
    }
    // rounding drift of the running sum
    if ((w & 255) < n) {
      let s = 0;
      for (let k = 1; k <= LA; k++) s += box[(w - k) & 255];
      sum = s;
    }
    this.w = w;
    this.env = env;
    this.sum = sum;
    this.gain = lo;
  }

  private hold = 0;
}
