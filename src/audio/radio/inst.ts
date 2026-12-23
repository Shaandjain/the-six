/** Instruments of the radio band. Each one is a pool of note voices that add themselves to a stereo block; notes start
 *  on the exact sample. */
import { Modes, NOISE, NOISE_MASK, OnePole, Rand, SR, Svf, clamp, lpc, sint, soft } from '../dsp/util';
import { Kit, type KitName } from './drums';
import { pan } from './fx';

type Buf = Float32Array;

export interface Inst {
  play(n: number, vel: number, dur: number, wait: number, k: number): void;
  block(L: Buf, R: Buf, n: number): void;
}

const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** one sounding note: `wait` samples until it starts, then render from there; false = finished */
abstract class Note {
  wait = 0;
  t = 0;

  constructor(
    public n: number,
    public v: number,
    public off: number,
  ) {}

  abstract run(L: Buf, R: Buf, a: number, n: number): boolean;
}

class Pool<T extends Note> {
  v: T[] = [];
  constructor(private max: number) {}

  add(x: T, wait: number) {
    x.wait = wait;
    this.v.push(x);
    if (this.v.length > this.max) this.v.shift();
  }

  run(L: Buf, R: Buf, n: number) {
    let keep = 0;
    for (const x of this.v) {
      if (x.wait >= n) {
        x.wait -= n;
        this.v[keep++] = x;
        continue;
      }
      const a = x.wait;
      x.wait = 0;
      if (x.run(L, R, a, n)) this.v[keep++] = x;
    }
    this.v.length = keep;
  }
}

export class Drums implements Inst {
  private k: Kit;

  constructor(name: KitName) {
    this.k = new Kit(name);
  }

  play(n: number, v: number, _d: number, w: number) {
    this.k.play(n, v, w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.k.block(L, R, n);
  }
}

/** Plucked string: a delay line with a loss filter. bright 0..1, t60 seconds at A3, pick = position along the string,
 *  mute shortens. k = 1 palm mute, 2 harmonic */
export interface PluckO {
  bright?: number;
  t60?: number;
  pick?: number;
  body?: number;
  sub?: number;
  drive?: number;
  cab?: number;
  width?: number;
  noise?: number;
  gain?: number;
  bend?: number;
}

class String1 extends Note {
  private b: Buf;
  private N: number;
  private w = 0;
  private lp = 0;
  private g: number;
  private a: number;
  private ph = 0;
  private env = 1;
  private l: number;
  private r: number;
  private frac: number;
  private ap = 0;
  private apx = 0;
  private rel = 1;
  private bend: number;
  private nz: number;

  constructor(
    n: number,
    v: number,
    off: number,
    private o: PluckO,
    r: Rand,
    mute: boolean,
    harm: boolean,
  ) {
    super(n, v, off);
    const f = hz(n) * (1 + 0.0009 * r.next()),
      t60 = (o.t60 ?? 3) * Math.pow(220 / f, 0.55) * (mute ? 0.09 : 1),
      br = clamp((o.bright ?? 0.6) * (0.55 + 0.6 * v) * (mute ? 0.55 : 1), 0.06, 0.97);
    this.a = br;
    const T = SR / f,
      dl = (1 - br) / br;
    const len = T - Math.min(dl, T * 0.4) - 0.5;
    this.N = Math.max(4, Math.floor(len));
    const fr = len - this.N;
    this.frac = (1 - fr) / (1 + fr);
    this.g = Math.pow(10, -3 / (f * t60));
    this.b = new Float32Array(this.N + 1);
    const p = Math.max(1, Math.round(this.N * (harm ? 0.5 : (o.pick ?? 0.17)))),
      x = new Float32Array(this.N);
    let z = 0;
    const k = lpc(900 + 9500 * v * (o.bright ?? 0.6) * (mute ? 0.4 : 1));
    for (let i = 0; i < this.N; i++) {
      z += (r.next() - z) * k;
      x[i] = z;
    }
    let m = 0;
    for (let i = 0; i < this.N; i++) {
      const y = x[i] - (harm ? -1 : 1) * x[(i - p + this.N) % this.N];
      this.b[i] = y;
      m = Math.max(m, Math.abs(y));
    }
    let dc = 0;
    for (let i = 0; i < this.N; i++) dc += this.b[i];
    dc /= this.N;
    for (let i = 0; i < this.N; i++) this.b[i] = ((this.b[i] - dc) / (m || 1)) * (0.3 + 0.7 * v);
    const w = pan((o.width ?? 0) * r.next());
    this.l = w[0];
    this.r = w[1];
    this.bend = (o.bend ?? 0) * v;
    this.nz = (o.noise ?? 0) * v;
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    const { b, o, N, frac, g, l, r, off, nz, bend } = this,
      k = this.a,
      sub = o.sub ?? 0,
      g0 = (o.gain ?? 1) * (sub ? 0.75 : 1),
      gs = sub * (o.gain ?? 1),
      inc = hz(this.n) / SR;
    let { w, lp, ap, apx, ph, t, rel, env } = this;
    for (let i = a; i < n; i++) {
      const x = b[w];
      lp += (x - lp) * k;
      const y = lp * g * rel,
        z = frac * (y - ap) + apx;
      apx = y;
      ap = z;
      b[w] = z;
      if (++w >= N) w = 0;
      let s = x;
      t++;
      if (t > off) rel = 0.985;
      if (nz > 0 && t < 1400) s += NOISE[(t * 3 + N * 77) & NOISE_MASK] * nz * Math.exp(-t / 260) * 0.5;
      s *= g0;
      if (sub > 0) {
        env *= t > off ? 0.9992 : 0.99996;
        ph += t < 6000 ? inc * (1 + bend * Math.exp(-t / 900)) : inc;
        s += sint(ph) * gs * env * (t < 90 ? t / 90 : 1);
      }
      L[i] += s * l;
      R[i] += s * r;
    }
    this.w = w;
    this.lp = lp;
    this.ap = ap;
    this.apx = apx;
    this.ph = ph % 1000;
    this.t = t;
    this.rel = rel;
    this.env = env;
    return t < off + SR * 0.25 && t < SR * 9;
  }
}

export class Pluck implements Inst {
  private p: Pool<String1>;
  private r = new Rand(31);
  private c1: Svf[];
  private c2: Svf[];
  private bodyF = [new Svf(112, 2.2), new Svf(215, 2.4)];
  private t = new Float32Array(1024);

  constructor(
    private o: PluckO,
    max = 14,
  ) {
    this.p = new Pool(max);
    const c = o.cab ?? 0;
    this.c1 = [new Svf(c || 9000, 0.7), new Svf(c || 9000, 0.7)];
    this.c2 = [new Svf(2300, 0.9), new Svf(2300, 0.9)];
  }

  play(n: number, v: number, d: number, w: number, k: number) {
    this.p.add(new String1(n, v, d * SR, this.o, this.r, k === 1, k === 2), w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
    const { drive, cab, body } = this.o;
    if (drive)
      for (let i = 0; i < n; i++) {
        L[i] = soft(L[i] * drive + 0.08) - 0.08;
        R[i] = soft(R[i] * drive + 0.08) - 0.08;
      }
    if (cab) {
      this.c2[0].block(L, L, n, 1, 0.5, true);
      this.c2[1].block(R, R, n, 1, 0.5, true);
      this.c1[0].block(L, L, n, 0);
      this.c1[1].block(R, R, n, 0);
    }
    if (body) {
      const t = this.t;
      for (let i = 0; i < n; i++) t[i] = (L[i] + R[i]) * 0.5;
      for (const f of this.bodyF) f.block(t, L, n, 1, body, true);
      for (let i = 0; i < n; i++) R[i] += (L[i] - R[i]) * 0.15;
    }
  }
}

/** Struck bars and strings as damped partials */
export type StruckKind = 'piano' | 'vibes' | 'glock' | 'marimba';

class Struck1 extends Note {
  private m: Modes;
  private rel = 1;
  private x = new Float32Array(1024);
  private l: number;
  private r: number;
  private started = false;
  private th: number;
  private lpz = 0;

  constructor(
    n: number,
    v: number,
    off: number,
    private kind: StruckKind,
    r: Rand,
  ) {
    super(n, v, off);
    const f = hz(n),
      P: [number, number, number][] = [];
    if (kind === 'piano') {
      const B = 0.00035 * Math.pow(2, (n - 60) / 16),
        T = 14 * Math.pow(2, -(n - 36) / 15),
        N = Math.min(22, Math.floor(9000 / f)),
        soften = 1.25 + 1.5 * (1 - v) + Math.max(0, (n - 60) / 40);
      for (let k = 1; k <= N; k++) {
        const fk = f * k * Math.sqrt(1 + B * k * k),
          a = (Math.abs(Math.sin(k * Math.PI * 0.121)) + 0.12) / Math.pow(k, soften * 0.8),
          T1 = T / (1 + 0.32 * k);
        P.push([fk, T1, a]);
        if (k < 7) P.push([fk * (1 + 0.00045 * (1 + 0.5 * r.next())), T1 * 1.7, a * 0.55]);
      }
    } else
      for (const [k, t, a] of kind === 'vibes'
        ? [
            [1, 5, 1],
            [4, 1.6, 0.28 * v],
            [10.2, 0.3, 0.12 * v],
          ]
        : kind === 'glock'
          ? [
              [1, 2.6, 0.8],
              [2.76, 1.4, 0.5],
              [5.4, 0.7, 0.35],
              [8.9, 0.35, 0.2],
            ]
          : [
              [1, 0.42, 1],
              [3.93, 0.13, 0.35 * v],
              [9.5, 0.05, 0.2 * v],
            ])
        P.push([f * k, t * Math.pow(440 / f, 0.35), a]);
    this.m = new Modes(P.length);
    P.forEach((p, i) => this.m.set(i, ...p));
    const w = pan(kind === 'piano' ? clamp((n - 62) / 46, -0.6, 0.6) : 0.3 * r.next());
    this.l = w[0];
    this.r = w[1];
    this.th = kind === 'piano' ? 0.05 * v : kind === 'marimba' ? 0.12 * v : 0.02;
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    const { x } = this,
      c = n - a;
    x.fill(0, 0, c);
    if (!this.started) {
      this.started = true;
      this.m.hit(this.v * 0.3);
    }
    this.m.block(null, x, c);
    for (let i = 0; i < c; i++) {
      this.t++;
      if (this.th > 1e-4) {
        this.lpz += (NOISE[(this.t * 5 + this.n * 91) & NOISE_MASK] - this.lpz) * 0.12;
        x[i] += this.lpz * this.th;
        this.th *= 0.9975;
      }
      if (this.t > this.off && this.kind !== 'glock' && this.kind !== 'marimba') this.rel *= 0.99965;
      const y = x[i] * this.rel;
      L[a + i] += y * this.l;
      R[a + i] += y * this.r;
    }
    return this.rel > 0.002 && !this.m.quiet;
  }
}

export class Struck implements Inst {
  private p: Pool<Struck1>;
  private r = new Rand(77);
  private ph = 0;

  constructor(
    private kind: StruckKind,
    max = 12,
  ) {
    this.p = new Pool(max);
  }

  play(n: number, v: number, d: number, w: number) {
    this.p.add(new Struck1(n, v, d * SR, this.kind, this.r), w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
    if (this.kind === 'vibes')
      for (let i = 0; i < n; i++) {
        this.ph += 5.2 / SR;
        const m = 0.82 + 0.18 * sint(this.ph);
        L[i] *= m;
        R[i] *= 1.64 - m;
      }
    this.ph %= 1000;
  }
}

/** Electric piano: a tone bar, a tine and the bark of a pickup when played hard */
class Ep1 extends Note {
  private p = 0;
  private e = 1;
  private rel = 1;
  private inc: number;
  private dec: number;

  constructor(
    n: number,
    v: number,
    off: number,
    private tine: number,
  ) {
    super(n, v, off);
    this.inc = hz(n) / SR;
    this.dec = Math.exp(-1 / (SR * 2.6 * Math.pow(2, -(n - 55) / 22)));
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    let { p, e } = this;
    const w = pan(clamp((this.n - 62) / 60, -0.35, 0.35));
    for (let i = a; i < n; i++) {
      this.t++;
      const t = this.t / SR;
      e *= this.dec;
      if (this.t > this.off) this.rel *= 0.9997;
      p += this.inc;
      const bark = this.v * (0.55 * Math.exp(-t * 3.2) + 0.12),
        s = sint(p + 0.16 * bark * sint(p) + 0.055 * this.tine * this.v * Math.exp(-t * 11) * sint(p * 14)),
        y = (s + 0.28 * bark * s * Math.abs(s)) * e * this.rel * Math.min(1, this.t / 60) * this.v * 0.34;
      L[i] += y * w[0];
      R[i] += y * w[1];
    }
    this.p = p;
    this.e = e;
    return e * this.rel > 0.0015;
  }
}

export class Ep implements Inst {
  private p = new Pool<Ep1>(16);
  private ph = 0;

  constructor(
    private tine = 1,
    private trem = 0.25,
    private rate = 4.6,
  ) {}

  play(n: number, v: number, d: number, w: number) {
    this.p.add(new Ep1(n, v, d * SR, this.tine), w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
    for (let i = 0; i < n; i++) {
      this.ph += this.rate / SR;
      const m = this.trem * sint(this.ph);
      L[i] *= 1 + m;
      R[i] *= 1 - m;
    }
    this.ph %= 1000;
  }
}

/** Subtractive synthesiser: saws or pulses, sub oscillator, one filter with its own envelope */
export interface SynO {
  saws?: number;
  det?: number;
  pulse?: boolean;
  sub?: number;
  cut: number;
  env?: number;
  res?: number;
  a: number;
  d: number;
  s: number;
  r: number;
  fd?: number;
  gain?: number;
  key?: number;
  vib?: number;
  glide?: number;
  mono?: boolean;
  noise?: number;
}

const blep = (t: number, dt: number) => {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
};

class Syn1 extends Note {
  ph: Float64Array;
  /** detune of each oscillator as a ratio */
  private dt: Float64Array;
  private f1 = new Svf(1000, 0.8);
  private f2 = new Svf(1000, 0.8);
  private env = 0;
  private stage = 0;
  private fe = 1;
  private sp = 0;
  private lfo = 0;
  private x: Buf;
  private y: Buf;
  /** current pitch in MIDI, slides to n */
  cur: number;

  constructor(
    n: number,
    v: number,
    off: number,
    private o: SynO,
    r: Rand,
    from = n,
  ) {
    super(n, v, off);
    this.cur = from;
    const c = o.saws ?? 2;
    this.ph = new Float64Array(c);
    this.dt = new Float64Array(c);
    for (let k = 0; k < c; k++) {
      this.ph[k] = r.uni();
      this.dt[k] = c > 1 ? Math.pow(2, (((k / (c - 1)) * 2 - 1) * (o.det ?? 0.08)) / 12) : 1;
    }
    this.x = new Float32Array(1024);
    this.y = new Float32Array(1024);
  }

  /** legato: take a new pitch without restarting */
  tie(n: number, v: number, off: number) {
    this.n = n;
    this.v = v;
    this.off = this.t + off;
    if (this.stage > 1) this.stage = 1;
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    const { o, x, y, ph } = this,
      c = ph.length,
      ka = 1 - Math.exp(-1 / (o.a * SR + 1)),
      kd = 1 - Math.exp(-1 / (o.d * SR)),
      kr = 1 - Math.exp(-1 / (o.r * SR)),
      kf = Math.exp(-1 / ((o.fd ?? o.d) * SR));
    let env = this.env;
    for (let o0 = a; o0 < n; o0 += 32) {
      const m = Math.min(32, n - o0);
      this.cur += (this.n - this.cur) * (o.glide ? 1 - Math.exp(-m / (o.glide * SR)) : 1);
      this.lfo += (m * 5.3) / SR;
      const vb = (o.vib ?? 0) * sint(this.lfo) * clamp((this.t / SR - 0.18) * 3),
        base = this.cur + vb;
      const f0 = hz(base) / SR;
      for (let i = 0; i < m; i++) {
        x[i] = y[i] = 0;
      }
      for (let k = 0; k < c; k++) {
        const inc = f0 * this.dt[k],
          inv = 1 / inc,
          top = 1 - inc,
          side = c > 1 ? (k / (c - 1)) * 2 - 1 : 0,
          gl = 1 - 0.7 * Math.max(0, side),
          gr = 1 + 0.7 * Math.min(0, side);
        let p = ph[k];
        // saw with the step at the wrap rounded off (polyBLEP); the pulse is a second saw half a turn later, subtracted
        for (let i = 0; i < m; i++) {
          p += inc;
          let s: number;
          if (p >= 1) {
            p -= 1;
            const t = p * inv;
            s = 2 * p - t - t + t * t;
          } else if (p > top) {
            const t = (p - 1) * inv;
            s = 2 * p - 2 - t * t - t - t;
          } else s = 2 * p - 1;
          if (o.pulse) {
            let q = p + 0.5;
            if (q >= 1) q -= 1;
            let u = 2 * q - 1;
            if (q < inc) {
              const t = q * inv;
              u = 2 * q - t - t + t * t;
            } else if (q > top) {
              const t = (q - 1) * inv;
              u = 2 * q - 2 - t * t - t - t;
            }
            s = (s - u) * 0.8;
          }
          x[i] += s * gl;
          y[i] += s * gr;
        }
        ph[k] = p;
      }
      const nrm = 1 / Math.sqrt(c),
        inc = f0 * 0.5;
      this.fe *= Math.pow(kf, m);
      const fc = Math.min(
        16000,
        o.cut *
          (1 + (o.env ?? 0) * this.fe * (0.4 + 0.6 * this.v)) *
          Math.pow(2, ((this.n - 57) / 12) * (o.key ?? 0.3)),
      );
      this.f1.set(fc, o.res ?? 0.9);
      this.f2.set(fc, o.res ?? 0.9);
      if (o.sub || o.noise)
        for (let i = 0; i < m; i++) {
          this.sp += inc * 2;
          const u =
            (sint(this.sp) * (o.sub ?? 0) * 1.6) / nrm +
            (o.noise ? NOISE[((this.t + i) * 7) & NOISE_MASK] * o.noise : 0);
          x[i] += u;
          y[i] += u;
        }
      this.f1.block(x, x, m, 0);
      this.f2.block(y, y, m, 0);
      const g = (o.gain ?? 1) * nrm * 0.32 * (0.35 + 0.65 * this.v);
      for (let i = 0; i < m; i++) {
        this.t++;
        if (this.t > this.off) this.stage = 2;
        if (this.stage === 0) {
          env += (1.06 - env) * ka;
          if (env >= 1) {
            env = 1;
            this.stage = 1;
          }
        } else if (this.stage === 1) env += (o.s - env) * kd;
        else env += (0 - env) * kr;
        L[o0 + i] += x[i] * env * g;
        R[o0 + i] += y[i] * env * g;
      }
    }
    this.env = env;
    this.sp %= 1000;
    return !(this.stage === 2 && env < 0.0008);
  }
}

export class Synth implements Inst {
  private p: Pool<Syn1>;
  private r = new Rand(9);
  private last: Syn1 | null = null;

  constructor(
    private o: SynO,
    max = 10,
  ) {
    this.p = new Pool(o.mono ? 3 : max);
  }

  play(n: number, v: number, d: number, w: number, k: number) {
    const l = this.last;
    if (this.o.mono && l && k === 1 && this.p.v.includes(l) && l.t < l.off + SR * 0.05) {
      l.tie(n, v, d * SR);
      return;
    }
    if (this.o.mono && l && l.off > l.t) l.off = l.t + w;
    this.last = new Syn1(n, v, d * SR, this.o, this.r, this.o.glide && l ? l.n : n);
    this.p.add(this.last, w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
  }
}

/** Long sine bass with a knock at the front. k = 1 slides from the note before */
class Low1 extends Note {
  private p = 0;
  private e = 1;
  private rel = 1;
  private cur: number;

  constructor(
    n: number,
    v: number,
    off: number,
    from: number,
    private dec: number,
    private drive: number,
    private knock: number,
  ) {
    super(n, v, off);
    this.cur = from;
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    let { p, e, cur } = this;
    const k = 1 - Math.exp(-1 / (0.045 * SR)),
      dc = Math.exp(-1 / (this.dec * SR));
    for (let i = a; i < n; i++) {
      this.t++;
      cur += (this.n - cur) * k;
      if (this.t > this.off) this.rel *= 0.9994;
      e *= dc;
      const t = this.t / SR,
        f = hz(cur) * (1 + this.knock * Math.exp(-t / 0.011));
      p += f / SR;
      const s = sint(p) * e * this.rel * Math.min(1, this.t / 70) * this.v,
        y = soft((s + 0.06 * s * s) * this.drive) / Math.pow(this.drive, 0.55);
      L[i] += y * 0.8;
      R[i] += y * 0.8;
    }
    this.p = p % 1000;
    this.e = e;
    this.cur = cur;
    return e * this.rel > 0.001;
  }
}

export class Low implements Inst {
  private p = new Pool<Low1>(3);
  private last = 0;

  constructor(
    private dec = 1.4,
    private drive = 1.6,
    private knock = 2.2,
  ) {}

  play(n: number, v: number, d: number, w: number, k: number) {
    for (const x of this.p.v) x.off = Math.min(x.off, x.t + w);
    this.p.add(
      new Low1(n, v, d * SR, k === 1 && this.last ? this.last : n, this.dec, this.drive, k === 1 ? 0 : this.knock),
      w,
    );
    this.last = n;
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
  }
}

/** Drawbar organ with key click, percussion and a turning speaker. speed 0 slow, 1 fast */
const FEET = [0.5, 1.4983, 1, 2, 2.9966, 4, 5.0397, 5.9932, 8];

class Org1 extends Note {
  private ph = new Float64Array(9);
  private e = 0;
  private pc = 1;
  private pp = 0;

  constructor(
    n: number,
    v: number,
    off: number,
    private bars: number[],
    private perc: number,
  ) {
    super(n, v, off);
    for (let k = 0; k < 9; k++) this.ph[k] = (n * 0.37 * (k + 1)) % 1;
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    const f = hz(this.n) / SR;
    for (let k = 0; k < 9; k++) {
      const g = this.bars[k] / 8;
      if (g <= 0 || f * FEET[k] > 0.2) continue;
      let p = this.ph[k],
        e = this.e;
      const inc = f * FEET[k],
        G = g * 0.11;
      for (let i = a; i < n; i++) {
        e += ((this.t + i - a > this.off ? 0 : 1) - e) * 0.012;
        p += inc;
        L[i] += sint(p) * e * G;
      }
      this.ph[k] = p % 1000;
    }
    let e = this.e;
    for (let i = a; i < n; i++) {
      this.t++;
      e += ((this.t > this.off ? 0 : 1) - e) * 0.012;
      if (this.perc && this.pc > 1e-3) {
        this.pc *= 0.99984;
        this.pp += f * 3;
        L[i] += sint(this.pp) * this.pc * this.perc * 0.16;
      }
      if (this.t < 130) L[i] += NOISE[(this.t * 11 + this.n) & NOISE_MASK] * 0.05 * (1 - this.t / 130);
    }
    this.e = e;
    return !(this.t > this.off && e < 1e-3);
  }
}

export class Organ implements Inst {
  private p = new Pool<Org1>(12);
  private d = new Float32Array(2048);
  private w = 0;
  private ph = 0;
  private rate = 0.8;
  speed = 0;
  private lo = new OnePole(800);
  private t = new Float32Array(1024);

  constructor(
    private bars = [8, 6, 8, 0, 0, 0, 0, 0, 0],
    private perc = 1,
    private drive = 1.3,
  ) {}

  play(n: number, v: number, d: number, w: number, k: number) {
    if (n < 0) {
      this.speed = k;
      return;
    }
    this.p.add(new Org1(n, v, d * SR, this.bars, this.perc), w);
  }

  block(L: Buf, R: Buf, n: number) {
    const x = tmpA.fill(0, 0, n),
      { d, t } = this;
    this.p.run(x, R, n);
    for (let i = 0; i < n; i++) x[i] = soft(x[i] * this.drive);
    this.lo.block(x, t, n);
    let { w, ph } = this;
    for (let i = 0; i < n; i++) {
      this.rate += ((this.speed ? 6.6 : 0.75) - this.rate) * 0.00002;
      ph += this.rate / SR;
      const h = x[i] - t[i];
      d[w & 2047] = h;
      const s = sint(ph),
        a = w - 26 - 15 * s + 2048,
        b = w - 26 + 15 * s + 2048,
        j = Math.floor(a),
        m = Math.floor(b),
        f = a - j,
        g = b - m,
        l = d[j & 2047] * (1 - f) + d[(j + 1) & 2047] * f,
        r = d[m & 2047] * (1 - g) + d[(m + 1) & 2047] * g;
      L[i] += t[i] * (1 + 0.06 * s) + l * (0.8 + 0.34 * sint(ph + 0.25));
      R[i] += t[i] * (1 - 0.06 * s) + r * (0.8 - 0.34 * sint(ph + 0.25));
      w = (w + 1) & 0xffffff;
    }
    this.w = w;
    this.ph = ph % 1000;
  }
}

const tmpA = new Float32Array(1024),
  tmpB = new Float32Array(1024);

/** Bowed string: saw through three body resonances, with bow pressure, vibrato that starts late and noise in the
 *  attack */
class Bow1 extends Note {
  private p = 0;
  private e = 0;
  private lf = 0;
  private c = 0;

  constructor(
    n: number,
    v: number,
    off: number,
    private from: number,
  ) {
    super(n, v, off);
  }

  run(x: Buf, _R: Buf, a: number, n: number) {
    let { p, e } = this;
    for (let i = a; i < n; i++) {
      this.t++;
      const t = this.t / SR,
        rel = this.t > this.off;
      e += ((rel ? 0 : 0.7 + 0.3 * this.v) - e) * (rel ? 0.0011 : 0.0009 + 0.0012 * this.v);
      this.lf += 5.7 / SR;
      if ((this.t & 15) === 1)
        this.c =
          hz(this.n + (this.from - this.n) * Math.exp(-t / 0.035) + 0.22 * sint(this.lf) * clamp((t - 0.16) * 4)) / SR;
      p += this.c;
      if (p >= 1) p -= 1;
      const s = 2 * p - 1 - blep(p, this.c);
      x[i] += (s + NOISE[(this.t * 3) & NOISE_MASK] * (0.1 + 0.5 * Math.exp(-t / 0.03))) * e * 0.5 * this.v;
    }
    this.p = p;
    this.e = e;
    return !(this.t > this.off && e < 0.001);
  }
}

export class Fiddle implements Inst {
  private p = new Pool<Bow1>(3);
  private f = [new Svf(480, 2.4), new Svf(1150, 1.8), new Svf(2900, 1.5)];
  private last = 0;

  play(n: number, v: number, d: number, w: number, k: number) {
    this.p.add(new Bow1(n, v, d * SR, k === 1 && this.last ? this.last : n - 0.6), w);
    this.last = n;
  }

  block(L: Buf, R: Buf, n: number) {
    const x = tmpA.fill(0, 0, n),
      y = tmpB.fill(0, 0, n);
    this.p.run(x, x, n);
    this.f[0].block(x, y, n, 1, 0.55, true);
    this.f[1].block(x, y, n, 1, 0.5, true);
    this.f[2].block(x, y, n, 1, 0.42, true);
    for (let i = 0; i < n; i++) {
      const s = y[i] + x[i] * 0.05;
      L[i] += s;
      R[i] += s;
    }
  }
}

/** Wordless voices. k picks the vowel: 0 ah, 1 oh, 2 oo, 3 eh, 4 mm. Notes that touch slide into each other */
const VOW = [
  [760, 1180, 2600],
  [500, 860, 2500],
  [330, 800, 2300],
  [560, 1750, 2500],
  [260, 1100, 2200],
];

class Vox1 extends Note {
  private p: number[];
  private e = 0;
  private lf = 0;
  private cur: number;
  private f = [0, 1, 2].map(() => new Svf(500, 8));
  private x = new Float32Array(1024);

  constructor(
    n: number,
    v: number,
    off: number,
    private vw: number,
    from: number,
    private many: number,
    r: Rand,
  ) {
    super(n, v, off);
    this.cur = from;
    this.p = Array.from({ length: many }, () => r.uni());
    this.lf = r.uni();
  }

  run(L: Buf, R: Buf, a: number, n: number) {
    const { x } = this,
      c = n - a;
    for (let i = 0; i < c; i++) x[i] = NOISE[(this.t + i) & NOISE_MASK] * 0.035;
    this.lf += (c * 5.1) / SR;
    this.cur += (this.n - this.cur) * (1 - Math.exp(-c / (0.05 * SR)));
    const t = this.t / SR;
    for (let k = 0; k < this.many; k++) {
      const inc =
        hz(this.cur + 0.24 * sint(this.lf + k * 0.31) * clamp((t - 0.2) * 3) + (k - (this.many - 1) / 2) * 0.11) / SR;
      let p = this.p[k];
      for (let i = 0; i < c; i++) {
        p += inc;
        if (p >= 1) p -= 1;
        x[i] +=
          p < 0.44
            ? 0.5 - 0.5 * sint(p * 1.136 + 0.25) - 0.27
            : p < 0.6
              ? sint(0.25 + (p - 0.44) * 1.5625) - 0.27
              : -0.27;
      }
      this.p[k] = p;
    }
    const y = tmpB.fill(0, 0, c),
      V = VOW[this.vw] ?? VOW[0],
      sh = this.n > 62 ? 1.12 : 1;
    this.f[0].set(V[0] * sh, 7);
    this.f[1].set(V[1] * sh, 9);
    this.f[2].set(V[2] * sh, 9);
    this.f[0].block(x, y, c, 1, 1, true);
    this.f[1].block(x, y, c, 1, 0.5, true);
    this.f[2].block(x, y, c, 1, 0.3, true);
    let e = this.e;
    const g = (this.v * 1.5) / Math.sqrt(this.many);
    for (let i = 0; i < c; i++) {
      this.t++;
      const rel = this.t > this.off;
      e += ((rel ? 0 : 1) - e) * (rel ? 0.0004 : 0.0007);
      const s = (y[i] + x[i] * 0.03) * e * g;
      L[a + i] += s;
      R[a + i] += s;
    }
    this.e = e;
    return !(this.t > this.off && e < 0.001);
  }
}

export class Vox implements Inst {
  private p: Pool<Vox1>;
  private r = new Rand(3);
  private last: Vox1 | null = null;

  constructor(
    private many = 1,
    max = 5,
  ) {
    this.p = new Pool(max);
  }

  play(n: number, v: number, d: number, w: number, k: number) {
    const l = this.last,
      slide = this.many === 1 && l && l.t > l.off - SR * 0.12 && l.t < l.off + SR * 0.12;
    this.last = new Vox1(n, v, d * SR, k, slide ? l.n : n - 0.35, this.many, this.r);
    this.p.add(this.last, w);
  }

  block(L: Buf, R: Buf, n: number) {
    this.p.run(L, R, n);
  }
}

/** Texture that runs under a whole song: record dust, room, rain on a window. n = which, v = level, d = length */
export class Air implements Inst {
  private lv = 0;
  private to = 0;
  private kind = 0;
  private end = 0;
  private r = new Rand(19);
  private lp = [new Svf(1400, 0.6), new Svf(1100, 0.6)];
  private x = new Float32Array(1024);

  play(n: number, v: number, d: number) {
    this.kind = n;
    this.to = v;
    this.end = d * SR;
  }

  block(L: Buf, R: Buf, n: number) {
    this.end -= n;
    if (this.end < 0) this.to = 0;
    this.lv += (this.to - this.lv) * 0.01;
    if (this.lv < 1e-4) return;
    const { r, x } = this,
      nz = r.int(65536);
    for (let i = 0; i < n; i++) x[i] = NOISE[(nz + i) & NOISE_MASK] * this.lv * 0.05;
    this.lp[0].set(this.kind ? 700 : 2600, 0.5);
    this.lp[0].block(x, L, n, 0, 1, true);
    for (let i = 0; i < n; i++) x[i] = NOISE[(nz + 5000 + i) & NOISE_MASK] * this.lv * 0.05;
    this.lp[1].set(this.kind ? 760 : 2300, 0.5);
    this.lp[1].block(x, R, n, 0, 1, true);
    const pr = this.kind ? 0 : (9 * n) / SR;
    if (r.uni() < pr) {
      const i = r.int(n),
        a = this.lv * (0.05 + 0.5 * r.uni() ** 5),
        s = r.uni() < 0.5 ? -1 : 1;
      for (let k = 0; k < 14 && i + k < n; k++) {
        const y = s * a * Math.exp(-k / 3) * (1 - 0.7 * r.uni());
        L[i + k] += y;
        R[i + k] += y * 0.8;
      }
    }
  }
}

/** A loon across the water: two or three long gliding notes. */
export class Loon implements Inst {
  private p = 0;
  private t = -1;
  private v = 0;
  private lo = 0;

  play(n: number, v: number, _d: number, w: number) {
    this.t = -w / SR;
    this.v = v;
    this.lo = n;
  }

  block(L: Buf, R: Buf, n: number) {
    if (this.t > 2.9) return;
    for (let i = 0; i < n; i++) {
      this.t += 1 / SR;
      const t = this.t;
      if (t < 0) continue;
      const a = t < 0.55 ? 0 : t < 1.75 ? 5 : 2,
        u = t < 0.55 ? t / 0.55 : t < 1.75 ? (t - 0.55) / 1.2 : (t - 1.75) / 1.1;
      if (u >= 1) continue;
      const g = Math.min(1, u * 9, (1 - u) * 5) * this.v * 0.16;
      this.cur += (hz(this.lo + a + (a === 5 ? 0.5 * Math.sin(u * 3.1) : 0)) - this.cur) * 0.0012;
      this.p += this.cur / SR;
      const y = (sint(this.p) + 0.1 * sint(2 * this.p)) * g;
      L[i] += y * 0.7;
      R[i] += y;
    }
    this.p %= 1000;
  }

  private cur = 500;
}
