/** DSP toolbox. No browser APIs in this folder: the same code runs in the AudioWorklet, in the radio worker and in Node
 *  (tools/audio). Everything is written for blocks, with state kept in plain fields and no allocation after
 *  construction. */
export const SR = 48000;
/** samples per render quantum */
export const BLOCK = 128;
export const TAU = Math.PI * 2;
/** speed of sound in air at about 15 C */
export const C_AIR = 340;
export const dB = (x: number) => Math.pow(10, x / 20);
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** one-pole coefficient from a cut-off in Hz, or from a time constant in seconds */
export const lpc = (hz: number, sr = SR) => 1 - Math.exp((-TAU * Math.min(hz, sr * 0.45)) / sr);
export const tcc = (sec: number, sr = SR) => 1 - Math.exp(-1 / (Math.max(sec, 1e-5) * sr));
/** NaN and infinity from a broken input must never reach the speakers or poison a filter */
export const fin = (x: number, d = 0) => (x - x === 0 ? x : d);
/** cheap odd soft clipper, exact slope 1 at 0, reaches 1 at |x| = 1.5 */
export const soft = (x: number) => (x > 1.5 ? 1 : x < -1.5 ? -1 : x - (4 / 27) * x * x * x);

/** xorshift: uniform -1..1 */
export class Rand {
  s: number;

  constructor(seed = 1) {
    this.s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) | 0 || 1;
  }

  next() {
    let s = this.s;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s;
    return s * 4.656612873077393e-10;
  }

  /** 0..1 */
  uni() {
    return this.next() * 0.5 + 0.5;
  }

  range(a: number, b: number) {
    return a + (b - a) * (this.next() * 0.5 + 0.5);
  }

  /** roughly normal, sigma 1 */
  gauss() {
    return (this.next() + this.next() + this.next() + this.next()) * 0.866;
  }

  int(n: number) {
    return Math.min(n - 1, Math.floor(this.uni() * n));
  }
}

/** One table of white noise shared by all voices. Readers take a fresh random offset every block, so nothing
 *  repeats. */
export const NOISE_MASK = 65535;

export const NOISE = (() => {
  const r = new Rand(77),
    t = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) t[i] = r.next();
  return t;
})();

const SIN_N = 4096,
  SIN_T = (() => {
    const t = new Float32Array(SIN_N + 1);
    for (let i = 0; i <= SIN_N; i++) t[i] = Math.sin((i / SIN_N) * TAU);
    return t;
  })();

/** sine of a phase in turns, phase >= 0 */
export const sint = (p: number) => {
  const x = (p - Math.floor(p)) * SIN_N,
    i = x | 0,
    a = SIN_T[i];
  return a + (SIN_T[i + 1] - a) * (x - i);
};

/** the same for any function of the sine, worked out once: horns, for example */
export const shape = (f: (s: number) => number) => SIN_T.map(f);

export const read = (t: Float32Array, p: number) => {
  const x = (p - Math.floor(p)) * SIN_N,
    i = x | 0,
    a = t[i];
  return a + (t[i + 1] - a) * (x - i);
};

/** 0 low-pass, 1 band-pass with unity peak, 2 high-pass */
type Mode = 0 | 1 | 2;
/** NaN and the last crumbs of a decay both end as silence */
const keep = (s: number) => (Math.abs(s) < 1e-15 ? 0 : fin(s));

/** Trapezoidal state variable filter (Simper): safe under fast modulation. A recursive filter spends its time waiting
 *  for its own last result, so it is written here with the shortest such wait: s1 <- a s1 - b s2 + b x,  s2 <- b s1 + c
 *  s2 + d x,  output o0 x + o1 s1 + o2 s2. */
export class Svf {
  s1 = 0;
  s2 = 0;
  k = 1;
  a = 0;
  b = 0;
  c = 0;
  d = 0;
  o0 = 0;
  o1 = 0;
  o2 = 0;

  constructor(hz = 1000, q = 0.707) {
    this.set(hz, q);
  }

  set(hz: number, q: number) {
    const g = Math.tan((Math.PI * clamp(hz, 5, SR * 0.46)) / SR),
      k = 1 / q,
      h = 2 / (1 + g * (g + k));
    this.k = k;
    this.a = h - 1;
    this.b = g * h;
    this.d = g * this.b;
    this.c = 1 - this.d;
  }

  /** choose what comes out; again after every set() */
  mix(mode: Mode, gain: number) {
    const band = mode === 0 ? 0 : mode === 1 ? this.k * gain : -this.k * gain,
      low = mode === 0 ? gain : mode === 1 ? 0 : -gain;
    this.o0 = (mode === 2 ? gain : 0) + 0.5 * (band * this.b + low * this.d);
    this.o1 = 0.5 * (band * (this.a + 1) + low * this.b);
    this.o2 = 0.5 * (low * (this.c + 1) - band * this.b);
  }

  /** writes gain * y into out, or adds it */
  block(x: Float32Array, out: Float32Array, n: number, mode: Mode, gain = 1, add = false) {
    this.mix(mode, gain);
    const { a, b, c, d, o0, o1, o2 } = this;
    let s1 = this.s1,
      s2 = this.s2;
    for (let i = 0; i < n; i++) {
      const u = x[i],
        y = o0 * u + (o1 * s1 + o2 * s2),
        v = b * u + (a * s1 - b * s2);
      s2 = d * u + (b * s1 + c * s2);
      s1 = v;
      out[i] = add ? out[i] + y : y;
    }
    this.s1 = keep(s1);
    this.s2 = keep(s2);
  }

  reset() {
    this.s1 = this.s2 = 0;
  }
}

/** Two filters in one loop: while one waits for itself the other is worked out, so both together take hardly longer
 *  than one. */
function duo(
  p: Svf,
  x: Float32Array,
  A: Float32Array,
  m0: Mode,
  g0: number,
  addA: boolean,
  q: Svf,
  y: Float32Array,
  B: Float32Array,
  m1: Mode,
  g1: number,
  addB: boolean,
  n: number,
) {
  p.mix(m0, g0);
  q.mix(m1, g1);
  const { a, b, c, d, o0, o1, o2 } = p,
    e = q.a,
    f = q.b,
    g = q.c,
    h = q.d,
    r0 = q.o0,
    r1 = q.o1,
    r2 = q.o2;
  let s1 = p.s1,
    s2 = p.s2,
    t1 = q.s1,
    t2 = q.s2;
  for (let i = 0; i < n; i++) {
    const u = x[i],
      w = y[i],
      yu = o0 * u + (o1 * s1 + o2 * s2),
      yw = r0 * w + (r1 * t1 + r2 * t2),
      vu = b * u + (a * s1 - b * s2),
      vw = f * w + (e * t1 - f * t2);
    s2 = d * u + (b * s1 + c * s2);
    s1 = vu;
    t2 = h * w + (f * t1 + g * t2);
    t1 = vw;
    A[i] = addA ? A[i] + yu : yu;
    B[i] = addB ? B[i] + yw : yw;
  }
  p.s1 = keep(s1);
  p.s2 = keep(s2);
  q.s1 = keep(t1);
  q.s2 = keep(t2);
}

/** filter p on x plus filter q on y, both into out */
export const pair = (
  p: Svf,
  x: Float32Array,
  m0: Mode,
  g0: number,
  q: Svf,
  y: Float32Array,
  m1: Mode,
  g1: number,
  out: Float32Array,
  n: number,
  add = false,
) => duo(p, x, out, m0, g0, add, q, y, out, m1, g1, true, n);

/** the same treatment for left and right */
export const twin = (
  p: Svf,
  xl: Float32Array,
  L: Float32Array,
  q: Svf,
  xr: Float32Array,
  R: Float32Array,
  n: number,
  mode: Mode,
  g = 1,
  add = false,
) => duo(p, xl, L, mode, g, add, q, xr, R, mode, g, add, n);

/** One-pole low-pass on a block, in place or not. Returns nothing; hp = true gives the complement. */
export class OnePole {
  s = 0;
  a: number;

  constructor(hz = 1000) {
    this.a = lpc(hz);
  }

  set(hz: number) {
    this.a = lpc(hz);
  }

  block(x: Float32Array, out: Float32Array, n: number, hp = false) {
    let s = this.s;
    const a = this.a,
      b = 1 - a;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      s = s * b + v * a;
      out[i] = hp ? v - s : s;
    }
    this.s = keep(s);
  }
}

/** Bank of damped modes (two-pole resonators), the building block for bells, panels, glass, rails. Each mode has unit
 *  peak response to an impulse. */
export class Modes {
  readonly n: number;
  b: Float64Array;
  a1: Float64Array;
  a2: Float64Array;
  y1: Float64Array;
  y2: Float64Array;
  quiet = true;

  constructor(n: number) {
    this.n = n;
    const c = () => new Float64Array((n + 3) & ~3);
    this.b = c();
    this.a1 = c();
    this.a2 = c();
    this.y1 = c();
    this.y2 = c();
  }

  /** t60 in seconds */
  set(i: number, hz: number, t60: number, gain: number) {
    if (hz > SR * 0.45 || hz < 1) {
      this.b[i] = this.a1[i] = this.a2[i] = 0;
      return;
    }
    const w = (TAU * hz) / SR,
      r = Math.exp(-6.91 / (Math.max(t60, 1e-4) * SR));
    this.a1[i] = 2 * r * Math.cos(w);
    this.a2[i] = -r * r;
    this.b[i] = gain * Math.sin(w);
  }

  /** adds the response to excitation x */
  block(x: Float32Array | null, out: Float32Array, n: number, gain = 1) {
    // four at a time, for the same reason as in duo(). The arrays are padded with silent modes to a multiple of four.
    let e = 0;
    const { b, a1, a2, y1, y2 } = this;
    for (let m = 0; m < this.n; m += 4) {
      const b0 = b[m] * gain,
        b1 = b[m + 1] * gain,
        b2 = b[m + 2] * gain,
        b3 = b[m + 3] * gain,
        p0 = a1[m],
        p1 = a1[m + 1],
        p2 = a1[m + 2],
        p3 = a1[m + 3],
        r0 = a2[m],
        r1 = a2[m + 1],
        r2 = a2[m + 2],
        r3 = a2[m + 3];
      let s0 = y1[m],
        s1 = y1[m + 1],
        s2 = y1[m + 2],
        s3 = y1[m + 3],
        t0 = y2[m],
        t1 = y2[m + 1],
        t2 = y2[m + 2],
        t3 = y2[m + 3];
      if (x)
        for (let i = 0; i < n; i++) {
          const v = x[i],
            u0 = v * b0 + p0 * s0 + r0 * t0,
            u1 = v * b1 + p1 * s1 + r1 * t1,
            u2 = v * b2 + p2 * s2 + r2 * t2,
            u3 = v * b3 + p3 * s3 + r3 * t3;
          t0 = s0;
          s0 = u0;
          t1 = s1;
          s1 = u1;
          t2 = s2;
          s2 = u2;
          t3 = s3;
          s3 = u3;
          out[i] += u0 + u1 + u2 + u3;
        }
      else
        for (let i = 0; i < n; i++) {
          const u0 = p0 * s0 + r0 * t0,
            u1 = p1 * s1 + r1 * t1,
            u2 = p2 * s2 + r2 * t2,
            u3 = p3 * s3 + r3 * t3;
          t0 = s0;
          s0 = u0;
          t1 = s1;
          s1 = u1;
          t2 = s2;
          s2 = u2;
          t3 = s3;
          s3 = u3;
          out[i] += u0 + u1 + u2 + u3;
        }
      y1[m] = s0;
      y1[m + 1] = s1;
      y1[m + 2] = s2;
      y1[m + 3] = s3;
      y2[m] = t0;
      y2[m + 1] = t1;
      y2[m + 2] = t2;
      y2[m + 3] = t3;
      for (let k = m; k < m + 4; k++) {
        const a = Math.abs(y1[k]) + Math.abs(y2[k]);
        if (a > 1e-9) e += a;
        else y1[k] = y2[k] = 0;
      }
    }
    this.quiet = e < 1e-6;
  }

  /** ring all modes as if hit by an impulse of this strength */
  hit(v: number) {
    for (let m = 0; m < this.n; m++) this.y1[m] += this.b[m] * v;
    this.quiet = false;
  }

  clear() {
    this.y1.fill(0);
    this.y2.fill(0);
    this.quiet = true;
  }
}

/** Follows a target with a time constant; one step per block. */
export class Glide {
  v: number;
  private k: number;

  constructor(v = 0, sec = 0.03) {
    this.v = v;
    this.k = 1 - Math.exp(-BLOCK / (SR * sec));
  }

  to(t: number) {
    this.v += (fin(t) - this.v) * this.k;
    return this.v;
  }
}
