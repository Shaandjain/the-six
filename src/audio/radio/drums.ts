/** Drum sounds are computed once per kit into short tables, two or three takes of each, then played back with velocity,
 *  tuning and choke groups. */
import { Modes, Rand, SR, Svf, TAU, clamp, soft } from '../dsp/util';
import { pan } from './fx';

export const D = {
  kick: 36,
  rim: 37,
  snare: 38,
  clap: 39,
  brush: 40,
  hat: 42,
  foot: 44,
  open: 46,
  tom1: 45,
  tom2: 47,
  tom3: 50,
  crash: 49,
  ride: 51,
  bell: 53,
  tamb: 54,
  shaker: 82,
  congaL: 64,
  congaH: 63,
  slap: 62,
  snap: 81,
} as const;

export type KitName = 'dust' | 'neon' | 'cellar' | 'wood' | 'club';

const make = (sec: number, f: (t: number, i: number, x: Float32Array) => number) => {
  const x = new Float32Array(Math.ceil(sec * SR));
  for (let i = 0; i < x.length; i++) x[i] = f(i / SR, i, x);
  const m = Math.min(x.length, 480);
  for (let i = 0; i < m; i++) x[x.length - 1 - i] *= i / m;
  return x;
};

const filt = (x: Float32Array, mode: 0 | 1 | 2, hz: number, q = 0.7, times = 1) => {
  for (let k = 0; k < times; k++) new Svf(hz, q).block(x, x, x.length, mode);
  return x;
};

const add = (a: Float32Array, b: Float32Array, g = 1) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) a[i] += b[i] * g;
  return a;
};

const norm = (x: Float32Array, p: number) => {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= p / (m || 1);
  return x;
};

function kick(f0: number, punch: number, dec: number, click: number, drive: number, r: Rand) {
  let p = 0;
  const x = make(dec * 3.2, t => {
    const f = f0 * (1 + punch * Math.exp(-t / 0.013) + punch * 0.35 * Math.exp(-t / 0.05));
    p += f / SR;
    const a = Math.min(1, t * 1500) * Math.exp(-t / dec) * (1 + 0.3 * Math.exp(-t / 0.03));
    return soft(Math.sin(TAU * p) * a * drive) / Math.pow(drive, 0.6);
  });
  const c = make(0.02, t => r.next() * Math.exp(-t / 0.0025));
  filt(c, 0, 5200);
  return norm(add(x, c, click), 1);
}

function noiseHit(sec: number, dec: number, hz: number, q: number, r: Rand, hp = 0) {
  const x = make(sec, t => r.next() * Math.exp(-t / dec));
  filt(x, 1, hz, q);
  if (hp) filt(x, 2, hp);
  return x;
}

function metal(sec: number, dec: number, base: number, r: Rand, hp: number, noise: number) {
  const f = [2, 3, 4.16, 5.43, 6.79, 8.21].map(k => k * base * (1 + 0.004 * r.next())),
    ph = f.map(() => r.uni());
  const x = make(sec, t => {
    let s = 0;
    for (let k = 0; k < 6; k++) {
      ph[k] += f[k] / SR;
      s += ph[k] % 1 < 0.5 ? 1 : -1;
    }
    return (s / 6 + r.next() * noise) * Math.exp(-t / dec) * Math.min(1, t * 3000);
  });
  filt(x, 1, 9200, 0.9);
  return filt(x, 2, hp, 0.7);
}

function cymbal(sec: number, r: Rand, ping: number, wash: number, lo: number) {
  const x = make(sec, () => 0),
    N = 72,
    m = new Modes(N);
  for (let k = 0; k < N; k++) {
    const u = (k + r.uni()) / N,
      f = lo * Math.pow(11000 / lo, u);
    m.set(k, f, sec * (0.95 - 0.6 * u) * (0.7 + 0.6 * r.uni()), (0.25 + 0.75 * r.uni()) * (u < 0.2 ? 0.35 : 1));
  }
  const e = make(0.004, t => r.next() * Math.exp(-t / 0.001) * 0.6 + (t < 0.0002 ? 1 : 0));
  const y = new Float32Array(x.length);
  y.set(e);
  m.block(y, x, x.length, 0.05 * ping);
  const w = noiseHit(sec, sec * 0.28, 7600, 0.5, r, 4200);
  return add(x, w, wash);
}

function membrane(f: number, dec: number, bend: number, r: Rand, slap: number) {
  let p = 0,
    q = 0;
  const x = make(dec * 5, t => {
    const g = f * (1 + bend * Math.exp(-t / 0.03));
    p += g / SR;
    q += (g * 1.593) / SR;
    return (
      (Math.sin(TAU * p) + 0.4 * Math.sin(TAU * q) * Math.exp(-t / (dec * 0.35))) *
      Math.exp(-t / dec) *
      Math.min(1, t * 1200)
    );
  });
  return add(x, noiseHit(0.03, 0.005, 2200, 0.8, r), slap);
}

type Bank = Map<number, { x: Float32Array[]; g: number; p: number; choke?: number }>;

function build(kit: KitName): Bank {
  const r = new Rand(kit.length * 97 + kit.charCodeAt(0)),
    b: Bank = new Map(),
    put = (n: number, g: number, p: number, f: () => Float32Array, takes = 2, choke?: number) => {
      b.set(n, { x: Array.from({ length: takes }, () => norm(f(), 1)), g, p, choke });
    };
  const snare = (tone: number, dec: number, n: number, hz: number, ring = 0.06) => {
    const x = make(
      0.42,
      t =>
        (Math.sin(TAU * tone * t * (1 + 0.15 * Math.exp(-t / 0.01))) + 0.6 * Math.sin(TAU * tone * 1.78 * t)) *
        Math.exp(-t / ring) *
        0.9,
    );
    add(x, noiseHit(0.42, dec, hz, 0.45, r, 900), n);
    add(x, noiseHit(0.01, 0.002, 4000, 0.7, r), 0.8);
    return x;
  };
  const clap = (dec: number) => {
    const x = make(0.4, t => {
      let a = 0;
      for (const o of [0, 0.011, 0.021]) if (t >= o) a += Math.exp(-(t - o) / 0.004);
      if (t > 0.03) a += 0.8 * Math.exp(-(t - 0.03) / dec);
      return r.next() * a;
    });
    filt(x, 1, 1350, 0.9);
    return filt(x, 2, 600);
  };
  const shaker = () => {
      const x = make(0.09, t => r.next() * Math.min(1, t / 0.018) * Math.exp(-Math.max(0, t - 0.018) / 0.018));
      return filt(x, 1, 7200, 1.1);
    },
    rim = () =>
      add(
        make(0.09, t => (Math.sin(TAU * 1720 * t) * 0.7 + Math.sin(TAU * 520 * t)) * Math.exp(-t / 0.011)),
        noiseHit(0.02, 0.004, 3000, 0.8, r),
        0.5,
      );
  const swish = () => {
    const x = make(0.34, t => r.next() * Math.sin(clamp(t / 0.3) * Math.PI) ** 1.3 * (0.8 + 0.2 * Math.sin(t * 90)));
    return filt(x, 1, 3300, 0.6);
  };
  if (kit === 'dust') {
    put(D.kick, 0.95, 0, () => kick(47, 2.6, 0.13, 0.35, 1.5, r));
    put(D.snare, 0.55, 0.04, () => filt(snare(196, 0.07, 1.4, 2900), 0, 6500), 3);
    put(D.clap, 0.5, -0.05, () => clap(0.07), 3);
    put(D.hat, 0.26, 0.22, () => metal(0.09, 0.017, 52, r, 6200, 0.8), 3, 1);
    put(D.open, 0.28, 0.22, () => metal(0.4, 0.09, 52, r, 5800, 0.8), 2, 1);
    put(D.shaker, 0.24, -0.35, shaker, 3);
    put(D.rim, 0.4, 0.3, rim);
  } else if (kit === 'club') {
    put(D.kick, 1, 0, () => kick(50, 3.2, 0.15, 0.5, 1.9, r));
    put(D.snare, 0.5, 0, () => snare(190, 0.09, 1.6, 3400), 3);
    put(D.clap, 0.55, 0, () => clap(0.1), 3);
    put(D.hat, 0.24, 0.2, () => metal(0.08, 0.014, 56, r, 7000, 0.6), 3, 1);
    put(D.open, 0.3, 0.2, () => metal(0.45, 0.12, 56, r, 6500, 0.6), 2, 1);
    put(D.shaker, 0.22, -0.3, shaker, 3);
    put(D.rim, 0.4, 0.3, rim);
  } else if (kit === 'neon') {
    put(D.kick, 1, 0, () => kick(52, 4, 0.17, 0.7, 2.2, r));
    put(
      D.snare,
      0.8,
      0,
      () => {
        const x = make(0.55, t => {
          const a = t < 0.24 ? 1 - t * 1.2 : 0.71 * Math.exp(-(t - 0.24) / 0.025);
          return r.next() * a;
        });
        filt(x, 1, 2300, 0.4);
        return add(x, snare(172, 0.1, 1.2, 2600, 0.1), 1.1);
      },
      3,
    );
    put(D.clap, 0.5, 0, () => clap(0.12), 2);
    put(D.hat, 0.24, 0.25, () => metal(0.07, 0.013, 60, r, 7400, 0.4), 3, 1);
    put(D.open, 0.3, 0.25, () => metal(0.5, 0.14, 60, r, 7000, 0.4), 2, 1);
    put(D.shaker, 0.2, -0.3, shaker, 3);
    put(D.rim, 0.4, 0.3, rim);
  } else if (kit === 'cellar') {
    put(D.kick, 1, 0, () => kick(43, 3.4, 0.2, 0.4, 2, r));
    put(D.snare, 0.62, 0, () => filt(snare(168, 0.12, 1.7, 2400, 0.08), 0, 7000), 3);
    put(D.clap, 0.55, 0.06, () => clap(0.11), 3);
    put(D.hat, 0.21, -0.15, () => metal(0.05, 0.009, 58, r, 7800, 0.5), 3, 1);
    put(D.open, 0.24, -0.15, () => metal(0.5, 0.13, 58, r, 7200, 0.5), 2, 1);
    put(D.rim, 0.45, 0.25, rim, 3);
    put(D.shaker, 0.2, 0.35, shaker, 3);
    put(D.snap, 0.5, -0.2, () => filt(add(clap(0.03), rim(), 0.2), 1, 2300, 0.8), 3);
  } else {
    put(
      D.kick,
      0.9,
      0,
      () => filt(add(kick(56, 1.4, 0.11, 0.6, 1.1, r), noiseHit(0.1, 0.02, 300, 0.8, r), 0.5), 0, 4200),
      3,
    );
    put(D.snare, 0.62, -0.05, () => snare(205, 0.085, 1.25, 3600, 0.075), 3);
    put(D.brush, 0.3, -0.1, swish, 3);
    put(D.rim, 0.42, -0.1, rim, 3);
    put(D.hat, 0.2, 0.32, () => add(metal(0.07, 0.016, 46, r, 5200, 1), rim(), 0.02), 3, 1);
    put(D.open, 0.24, 0.32, () => metal(0.55, 0.16, 46, r, 4800, 1), 2, 1);
    put(D.foot, 0.16, 0.32, () => metal(0.06, 0.012, 42, r, 3800, 1), 2, 1);
    put(D.shaker, 0.22, 0.4, shaker, 3);
    put(D.clap, 0.4, 0, () => clap(0.06), 3);
  }
  put(D.ride, 0.34, 0.42, () => cymbal(1.7, r, 1, 0.16, 420), 3);
  put(D.bell, 0.3, 0.42, () => cymbal(1.4, r, 1.6, 0.05, 780), 2);
  put(D.crash, 0.42, -0.38, () => cymbal(2.6, r, 0.8, 0.9, 340), 2);
  put(D.tamb, 0.22, -0.3, () => noiseHit(0.16, 0.035, 8600, 1.4, r, 5000), 3);
  put(D.tom1, 0.7, -0.35, () => membrane(92, 0.16, 0.5, r, 0.3));
  put(D.tom2, 0.66, 0, () => membrane(128, 0.14, 0.5, r, 0.3));
  put(D.tom3, 0.6, 0.35, () => membrane(172, 0.12, 0.5, r, 0.3));
  put(D.congaL, 0.5, -0.3, () => membrane(196, 0.11, 0.12, r, 0.35));
  put(D.congaH, 0.45, -0.25, () => membrane(290, 0.08, 0.12, r, 0.4));
  put(D.slap, 0.4, -0.2, () => membrane(420, 0.03, 0.1, r, 1.2));
  return b;
}

const KITS = new Map<KitName, Bank>();

export class Kit {
  private b: Bank;

  private v: {
    x: Float32Array;
    i: number;
    w: number;
    g: number;
    l: number;
    r: number;
    s: number;
    n: number;
    choke?: number;
    kill: number;
    kg: number;
    lp: number;
    z: number;
  }[] = [];

  private rnd = new Rand(5);

  constructor(name: KitName) {
    this.b = KITS.get(name) ?? KITS.set(name, build(name)).get(name)!;
  }

  play(n: number, vel: number, wait: number) {
    const q = this.b.get(n);
    if (!q) return;
    const r = this.rnd,
      [l, rr] = pan(q.p);
    if (q.choke) for (const v of this.v) if (v.choke === q.choke && v.kill < 0) v.kill = wait;
    this.v.push({
      x: q.x[r.int(q.x.length)],
      i: 0,
      w: wait,
      g: q.g * Math.pow(vel, 1.3),
      l,
      r: rr,
      s: 1 + 0.012 * r.next(),
      n,
      choke: q.choke,
      kill: -1,
      kg: 1,
      lp: clamp(0.25 + vel, 0.25, 1),
      z: 0,
    });
  }

  block(L: Float32Array, R: Float32Array, n: number) {
    for (const v of this.v) {
      let { i, z } = v;
      const { x, s, lp } = v;
      for (let k = v.w; k < n; k++) {
        const j = i | 0;
        if (j >= x.length - 1) {
          i = 1e9;
          break;
        }
        let g = v.g;
        if (v.kill >= 0 && k >= v.kill) {
          v.kg *= 0.99;
          g *= v.kg;
          if (v.kg < 1e-3) {
            i = 1e9;
            break;
          }
        }
        const f = i - j,
          y = x[j] + (x[j + 1] - x[j]) * f;
        z += (y - z) * lp;
        L[k] += z * g * v.l;
        R[k] += z * g * v.r;
        i += s;
      }
      v.w = Math.max(0, v.w - n);
      if (v.kill > 0) v.kill = Math.max(0, v.kill - n);
      v.i = i;
      v.z = z;
    }
    this.v = this.v.filter(v => v.i < v.x.length);
  }
}
