/** Vehicles and street machinery other than the player's car. */
import {
  Modes,
  NOISE,
  NOISE_MASK,
  OnePole,
  Rand,
  SR,
  Svf,
  clamp,
  fin,
  lpc,
  pair,
  read,
  shape,
  sint,
  smooth,
} from './util';
import { Voice, type Emitter } from './voice';

const N = 2048;

/** One 720 degree cycle of somebody else's engine: a damped ring per firing, slightly unequal. */
function cycle(cyl: number, ring: number, decay: number, uneven: number, seed: number, odd = 0): Float32Array {
  const t = new Float32Array(N),
    r = new Rand(seed);
  for (let c = 0; c < cyl; c++) {
    const at = ((c + (c & 1 ? odd : 0)) / cyl) * N,
      a = 1 + uneven * r.next();
    for (let i = 0; i < N * 2; i++) {
      const u = i / (N / cyl);
      t[(Math.floor(at) + i) & (N - 1)] +=
        a * Math.exp(-u * decay) * Math.sin(2 * Math.PI * ring * u) * Math.min(1, u * 14);
    }
  }
  let m = 0,
    e = 0;
  for (const v of t) m += v;
  m /= N;
  for (let i = 0; i < N; i++) {
    t[i] -= m;
    e += t[i] * t[i];
  }
  const g = 1 / Math.sqrt(e / N);
  for (let i = 0; i < N; i++) t[i] *= g;
  return t;
}

const CYC = [
  cycle(4, 1.1, 3.2, 0.1, 1),
  cycle(6, 1.0, 2.6, 0.08, 2),
  cycle(8, 0.9, 2.2, 0.3, 3, 0.22),
  cycle(6, 1.7, 4.5, 0.16, 4),
  cycle(6, 1.3, 3.4, 0.2, 5),
];

const GEAR = [0, 5.5, 10.5, 16.5, 24, 33, 60];

/** p0 speed m/s, p1 pull -1..1, p2 type 0 four 1 six 2 pickup V8 3 electric, p3 wetness. By far the commonest voice, so
 *  all its filters share one loop (duo() in util.ts says why). */
export class CarVoice extends Voice {
  private ph = 0;
  private rpm = 800;
  private v = 0;
  private pull = 0;
  private tyre = new Svf(900, 0.5);
  private low = new Svf(210, 0.6);
  private body = new Svf(330, 0.9);
  private lp = 0;
  private hs = 0;
  private w = 0;

  begin(e: Emitter) {
    this.v = e.p[0];
    this.rnd.s = e.seed | 1;
    this.ph = this.rnd.uni();
    this.rpm = 900;
    this.pull = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const ty = e.p[2] | 0;
    this.v += (e.p[0] - this.v) * 0.05;
    this.pull += (e.p[1] - this.pull) * 0.03;
    const v = Math.max(0, this.v),
      k = v / 13.9,
      nz = this.rnd.int(65536),
      wet = e.p[3];
    let g = 1;
    while (g < 6 && v > GEAR[g]) g++;
    const at = (v - GEAR[g - 1]) / (GEAR[g] - GEAR[g - 1]),
      want =
        v < 0.6 ? 720 : Math.max(850, (g === 1 ? 900 + 1500 * at : 1250 + 1050 * at) + 600 * Math.max(0, this.pull));
    this.rpm += (want - this.rpm) * 0.012;
    const T = CYC[ty === 3 ? 0 : ty],
      inc = ((this.rpm * e.dop * e.rate) / 120 / SR) * N,
      load = 0.35 + 0.65 * Math.max(0, this.pull),
      a =
        ty === 3
          ? 0
          : (0.038 + 0.03 * load + (ty === 2 ? 0.03 : 0)) *
            (0.55 + 0.45 * (this.rpm / 2000)) *
            (1 + 0.25 * this.rnd.next()),
      tl = 0.13 * Math.pow(k, 1.55) * (1 + 0.5 * wet);
    // rolling noise through tyre (band) and low (deep): it peaks near 1 kHz and is 20 dB down at 4 kHz, only the spray
    // of a wet road is bright. The engine through a muffler and the body around it
    const { tyre: A, low: B, body: C } = this;
    A.set((780 + 160 * k) * e.dop, 0.5);
    C.set(ty === 2 ? 190 : 330, 0.9);
    A.mix(1, tl * 1.4);
    B.mix(0, tl * 0.8);
    C.mix(1, a * 0.8);
    const spray = wet > 0.05 ? wet * tl * 0.75 : 0,
      dry = a * 0.8,
      al = lpc(360 + 600 * load * (this.rpm / 2000)),
      bl = 1 - al,
      ah = SPRAY,
      bh = 1 - ah;
    const Aa = A.a,
      Ab = A.b,
      Ac = A.c,
      Ad = A.d,
      A1 = A.o1,
      A2 = A.o2,
      Ba = B.a,
      Bb = B.b,
      Bc = B.c,
      Bd = B.d,
      B1 = B.o1,
      B2 = B.o2,
      Ca = C.a,
      Cb = C.b,
      Cc = C.c,
      Cd = C.d,
      C0 = C.o0 + dry,
      C1 = C.o1,
      C2 = C.o2,
      W = A.o0 + B.o0 - spray;
    let { ph, lp, hs, w } = this,
      p = A.s1,
      q = A.s2,
      r = B.s1,
      s = B.s2,
      t = C.s1,
      u = C.s2;
    for (let i = 0; i < n; i++) {
      w += (NOISE[(nz + i) & NOISE_MASK] - w) * HISS;
      ph += inc;
      const j = ph | 0,
        c = T[j & (N - 1)];
      lp = lp * bl + (c + (T[(j + 1) & (N - 1)] - c) * (ph - j)) * (1 + 0.55 * w) * al;
      hs = hs * bh + w * ah;
      out[i] = W * hs + spray * w + (A1 * p + A2 * q) + (B1 * r + B2 * s) + C0 * lp + (C1 * t + C2 * u);
      const x = Ab * hs + (Aa * p - Ab * q),
        y = Bb * hs + (Ba * r - Bb * s),
        z = Cb * lp + (Ca * t - Cb * u);
      q = Ad * hs + (Ab * p + Ac * q);
      p = x;
      s = Bd * hs + (Bb * r + Bc * s);
      r = y;
      u = Cd * lp + (Cb * t + Cc * u);
      t = z;
    }
    A.s1 = fin(p);
    A.s2 = fin(q);
    B.s1 = fin(r);
    B.s2 = fin(s);
    C.s1 = fin(t);
    C.s2 = fin(u);
    this.lp = fin(lp);
    this.hs = hs;
    this.w = w;
    this.ph = ph > 1e6 ? ph % N : ph;
    // electric cars must sing a little below 30 km/h: detuned tones that follow speed
    if (ty === 3 && v < 11) {
      const m = 0.012 * smooth(0.1, 1, v) * (1 - smooth(8, 11, v)),
        f = ((290 + 14 * v) * e.dop) / SR;
      let o = this.hum;
      for (let i = 0; i < n; i++) {
        o += f;
        out[i] += (sint(o) + 0.7 * sint(o * 1.498) + 0.4 * sint(o * 2.005)) * m;
      }
      this.hum = o % 1000;
    }
    return true;
  }

  private hum = 0;
}

/** spray hisses between these two */
const SPRAY = lpc(1700),
  HISS = lpc(5000);

/** City bus and trucks. p0 speed, p1 pull, p2 0 bus 1 truck, p3 1 = doors or brakes let air out now */
export class HeavyVoice extends Voice {
  private ph = 0;
  private rpm = 650;
  private v = 0;
  private pull = 0;
  private kn = new Svf(1500, 0.8);
  private lp = 0;
  private bod = new Svf(130, 0.9);
  private fan = new Svf(480, 0.5);
  private ty = new Svf(620, 0.5);
  private tb = new Float32Array(128);
  private eb = new Float32Array(128);
  private air = 0;
  private ab = new Svf(5200, 0.5);
  private wasAir = 0;
  private still = 0;
  private uneven = 1;
  private half = 0;
  private boost = 0;
  private wp = 0;
  /** hood and belly pans: only the air brakes are bright */
  private dull = new OnePole(3000);

  begin(e: Emitter) {
    this.v = e.p[0];
    this.rnd.s = e.seed | 1;
    this.ph = this.rnd.uni() * N;
    this.rpm = 700;
    this.air = 0;
    this.wasAir = 1;
    this.still = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { tb, eb } = this,
      tr = e.p[2] > 0.5 ? 1 : 0;
    this.v += (e.p[0] - this.v) * 0.05;
    this.pull += (Math.max(0, e.p[1]) - this.pull) * 0.03;
    const v = Math.max(0, this.v),
      k = v / 13.9,
      nz = this.rnd.int(65536),
      nz2 = this.rnd.int(65536);
    const g = v < 5 ? v / 5 : v < 11 ? (v - 5) / 6 : (v - 11) / 9,
      want = v < 0.4 ? 640 : 900 + 850 * clamp(g) + 350 * this.pull;
    this.rpm += (want - this.rpm) * 0.01;
    const T = CYC[tr ? 4 : 3],
      inc = ((this.rpm * e.dop * e.rate) / 120 / SR) * N,
      load = 0.4 + 0.6 * this.pull,
      a = 0.07 * load + 0.025,
      al = lpc(420 + 500 * load);
    let ph = this.ph,
      un = this.uneven,
      hf = this.half,
      lp = this.lp;
    for (let i = 0; i < n; i++) {
      ph += inc;
      const j = ph | 0,
        f = ph - j,
        c = T[j & (N - 1)],
        h = ((j & (N - 1)) * 6) >> 11;
      if (h !== hf) {
        hf = h;
        un = 0.72 + 0.56 * this.rnd.uni();
      }
      const y = (c + (T[(j + 1) & (N - 1)] - c) * f) * un,
        w = NOISE[(nz + i) & NOISE_MASK];
      lp += (y * (1 + 0.35 * w) - lp) * al;
      eb[i] = lp;
      tb[i] = y > 0.3 ? (w * 2 * y * y) / (1 + 0.4 * y * y) : 0;
    }
    this.uneven = un;
    this.half = hf;
    this.lp = fin(lp);
    if (ph > 1e6) ph %= N;
    this.ph = ph;
    this.kn.set(1350 * (tr ? 0.85 : 1), 0.7);
    pair(this.bod, eb, 1, a * 1.3, this.kn, tb, 1, a * (tr ? 3.6 : 2.4), out, n);
    this.boost += (this.pull * smooth(700, 1700, this.rpm) - this.boost) * 0.006;
    const wa = 0.011 * this.boost;
    if (wa > 2e-4) {
      let q = this.wp;
      const fw = (((tr ? 2100 : 2700) + 2300 * this.boost) * e.dop) / SR;
      for (let i = 0; i < n; i++) {
        q += fw;
        out[i] += sint(q) * wa;
      }
      this.wp = q % 1000;
    }
    for (let i = 0; i < n; i++) {
      out[i] += eb[i] * a;
      tb[i] = NOISE[(nz2 + i) & NOISE_MASK];
    }
    this.ty.set(540 + 120 * k, 0.5);
    pair(this.fan, tb, 1, 0.034 + 0.026 * this.pull, this.ty, tb, 1, 0.12 * Math.pow(k, 1.5), out, n, true);
    this.dull.block(out, out, n);
    // brakes: a sneeze of air after coming to rest, another when doors kneel
    this.still = v < 0.25 ? this.still + n / SR : 0;
    if ((this.still > 0.35 && this.wasAir === 0) || e.p[3] > 0.5) {
      this.air = Math.max(this.air, 0.22);
      this.wasAir = 1;
      e.p[3] = 0;
    }
    if (v > 1.5) this.wasAir = 0;
    if (this.air > 1e-4) {
      const a0 = this.air;
      this.air *= Math.exp(-n / SR / 0.28);
      this.ab.set(3000 + 5200 * a0 * 3, 0.6);
      this.ab.block(tb, out, n, 1, a0, true);
    }
    return true;
  }
}

/** Low-floor streetcar. p0 speed m/s, p1 pull -1..1, p2 curve 0..1, p3 1 = passing special trackwork (clack pattern of
 *  its axles) */
const AXLES = [2.6, 4.45, 14.1, 15.95, 25.6, 27.45];

export class TramVoice extends Voice {
  private v = 0;
  private pull = 0;
  private p1 = 0;
  private p2 = 0;
  private p3 = 0;
  private car = 0;
  private rl = new Svf(1100, 0.6);
  private rl2 = new Svf(260, 1.4);
  private hv = new Svf(420, 0.7);
  private tb = new Float32Array(128);
  private sq = [0, 0, 0, 0];
  private sp = [0, 0, 0, 0];
  private sg = [0, 0, 0, 0];
  private clk = new Modes(5);
  private ex = new Float32Array(128);
  private cl = -1;
  private fl = new Svf(6800, 1.2);
  /** panels over the bogies keep the hiss in */
  private skirt = new OnePole(2600);
  private hum = 0;
  private wob = 0;

  constructor() {
    super();
    const m: [number, number, number][] = [
      [105, 0.09, 0.7],
      [230, 0.06, 0.8],
      [610, 0.05, 0.8],
      [1480, 0.05, 0.7],
      [2740, 0.03, 0.5],
    ];
    m.forEach((q, i) => this.clk.set(i, ...q));
  }

  begin(e: Emitter) {
    this.v = e.p[0];
    this.pull = 0;
    this.rnd.s = e.seed | 1;
    this.sg.fill(0);
    this.cl = -1;
    this.clk.clear();
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { tb, ex, rnd } = this;
    this.v += (e.p[0] - this.v) * 0.04;
    this.pull += (e.p[1] - this.pull) * 0.03;
    const v = Math.max(0, this.v),
      k = v / 10,
      nz = rnd.int(65536),
      d = e.dop / SR;
    for (let i = 0; i < n; i++) tb[i] = NOISE[(nz + i) & NOISE_MASK];
    this.skirt.block(tb, tb, n);
    // roof ventilation is all you hear at a stop
    this.hv.block(tb, out, n, 1, 0.05);
    let h = this.hum;
    for (let i = 0; i < n; i++) {
      h += 120 * d;
      out[i] += (sint(h) * 0.5 + sint(h * 2) * 0.3) * 0.02;
    }
    this.hum = h % 64;
    // steel on steel
    const r = 0.17 * Math.pow(k, 1.35);
    this.rl.set((820 + 520 * k) * e.dop, 0.55);
    this.rl2.set(clamp(v / 0.043, 40, 900) * e.dop, 2.2);
    pair(this.rl, tb, 1, r, this.rl2, tb, 1, r * 0.8, out, n, true);
    // traction: gear mesh and motor slots, 19 : 24 : 28.5 per motor turn, so it pulls away on a rising major chord; the
    // inverter carrier splits into sidebands as it speeds up
    const f = v * 3.45,
      el = Math.pow(Math.abs(this.pull), 0.7) * smooth(0.15, 1.2, v) * (1 - 0.45 * smooth(9, 17, v)),
      a = 0.034 * (el + 0.22 * smooth(1, 4, v));
    this.wob += (rnd.next() - this.wob) * 0.05;
    const w = 1 + this.wob * 0.004,
      i1 = f * 19 * d * w,
      i2 = f * 24 * d * w,
      i3 = f * 28.5 * d * w,
      ic = 940 * d,
      side = f * 2 * d;
    let { p1, p2, p3, car } = this;
    const ca = 0.018 * el * (1 - smooth(5, 9, v));
    if (a > 1e-5)
      for (let i = 0; i < n; i++) {
        p1 += i1;
        p2 += i2;
        p3 += i3;
        car += ic;
        const s = sint(p1),
          t = sint(p2),
          u = sint(p3);
        out[i] += (s + 0.25 * s * s * s + 0.8 * t + 0.55 * u + 0.3 * sint(p1 * 2 + 0.2)) * a;
        if (ca > 1e-5) {
          this.wph += side;
          out[i] += (0.6 * sint(car - this.wph) + 0.6 * sint(car + this.wph) + 0.25 * sint(2 * car)) * ca;
        }
      }
    this.p1 = p1 % 1000;
    this.p2 = p2 % 1000;
    this.p3 = p3 % 1000;
    this.car = car % 1000;
    this.wph %= 1000;
    // flange squeal on tight curves: a few wheel modes that latch on and off
    const q = e.p[2] * smooth(1.2, 2.6, v) * (1 - smooth(9, 13, v));
    if (q > 0.02 || this.sg[0] + this.sg[1] + this.sg[2] + this.sg[3] > 1e-3) {
      const F = [1130, 1705, 2890, 4240];
      for (let m = 0; m < 4; m++) {
        if (rnd.uni() < 0.012) this.sq[m] = rnd.uni() < 0.55 ? rnd.uni() : 0;
        const g0 = this.sg[m],
          g1 = g0 + (this.sq[m] * q - g0) * 0.05;
        this.sg[m] = g1;
        let ph = this.sp[m];
        const inc = F[m] * (1 + 0.004 * this.wob) * d,
          gg = 0.075 / (1 + m * 0.35);
        for (let i = 0; i < n; i++) {
          ph += inc + tb[i] * 0.0006;
          const s = sint(ph);
          out[i] += (s + 0.35 * s * Math.abs(s)) * (g0 + ((g1 - g0) * i) / n) * gg;
        }
        this.sp[m] = ((ph % 1000) + 1000) % 1000;
      }
      for (let i = 0; i < n; i++) tb[i] = NOISE[(nz + i) & NOISE_MASK];
      this.fl.block(tb, out, n, 1, 0.05 * q, true);
    }
    // six axles over a switch or a crossing
    if (e.p[3] > 0.5) {
      this.cl = 0;
      e.p[3] = 0;
    }
    if (this.cl >= 0) {
      const c0 = this.cl,
        c1 = (this.cl += (v * n) / SR);
      ex.fill(0);
      for (const x of AXLES)
        for (const y of [0, 1.495])
          if (c0 <= x + y && x + y < c1)
            ex[Math.min(n - 1, (((x + y - c0) / (c1 - c0)) * n) | 0)] += (y ? 0.7 : 1) * (0.4 + 0.6 * k) * 0.42;
      this.clk.block(ex, out, n, 0.55);
      if (c1 > 34) this.cl = -1;
    } else if (!this.clk.quiet) this.clk.block(null, out, n, 0.55);
    return true;
  }

  private wph = 0;
}

/** p0 type: 0 small car, 1 family car, 2 German dual tone (the player), 3 truck air horn, 4 bicycle bell, 5 arena, 6
 *  ship; p1 pattern: 0 while held (asked for once: one toot), 1 tap, 2 two taps, 3 long annoyed one */
const HORNS = [
    [498, 0],
    [415, 512],
    [420, 502],
    [185, 233],
    [0, 0],
    [116.5, 174.6],
    [176, 211],
  ],
  DIAPHRAGM = shape(s => Math.exp(6.5 * (s - 1)) + 0.12 * s);

export class HornVoice extends Voice {
  private a = 0;
  private b = 0;
  private t = 0;
  private g = 0;
  private f1 = new Svf(2300, 1.6);
  private f2 = new Svf(3500, 2);
  private tb = new Float32Array(128);
  private bell = new Modes(6);
  private rang = 0;

  begin(e: Emitter) {
    this.t = 0;
    this.g = 0;
    this.a = this.b = 0;
    this.rnd.s = e.seed | 1;
    this.rang = -1;
    const f = 2450 * (1 + 0.12 * this.rnd.next());
    if (e.p[0] === 4)
      [
        [1, 0.9, 1],
        [1.004, 0.8, 0.8],
        [2.72, 0.4, 0.5],
        [4.9, 0.2, 0.35],
        [2.71, 0.4, 0.4],
        [7.1, 0.1, 0.2],
      ].forEach((m, i) => this.bell.set(i, f * m[0], m[1], m[2]));
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const t = (this.t += n / SR),
      ty = e.p[0] | 0,
      pat = e.p[1] | 0;
    if (ty === 4) {
      out.fill(0, 0, n);
      const k = Math.floor(t / 0.085);
      if (k > this.rang && k < 7) {
        this.rang = k;
        this.bell.hit(k % 7 < 3 || k > 4 ? 0.5 : 0);
      }
      this.bell.block(null, out, n, 0.16);
      return t < 1.8;
    }
    const on =
        pat === 0
          ? e.loop
            ? !e.stop
            : t < (ty === 6 ? 2.4 : 0.65)
          : pat === 1
            ? t < 0.16
            : pat === 2
              ? t < 0.13 || (t > 0.24 && t < 0.4)
              : t < 0.9 + (0.7 * (Math.abs(e.seed) % 100)) / 100,
      g0 = this.g,
      tg = on ? 1 : 0;
    this.g += (tg - this.g) * (tg > this.g ? 0.16 : 0.12);
    const [h1, h2] = HORNS[ty] ?? HORNS[1],
      j = 1 + ((e.seed % 13) - 6) * 0.004,
      sag = 1 - 0.018 * Math.exp(-t / 0.05),
      i1 = (h1 * j * sag * e.dop * e.rate) / SR,
      i2 = (h2 * j * sag * e.dop * e.rate) / SR,
      { tb } = this;
    let { a, b } = this;
    // the diaphragm hits a stop once per cycle: a narrow pulse, coloured by the snail or disc
    const second = h2 ? 0.95 : 0;
    for (let i = 0; i < n; i++) {
      a += i1;
      b += i2;
      tb[i] = read(DIAPHRAGM, a) + second * read(DIAPHRAGM, b) - 0.3;
    }
    this.a = a % 1000;
    this.b = b % 1000;
    const tr = ty === 3 ? 0.42 : ty > 4 ? 0.3 : 1;
    this.f1.set(2300 * tr, 1.3);
    this.f2.set(3600 * tr, 1.6);
    pair(this.f1, tb, 1, 0.34, this.f2, tb, 1, 0.22, out, n);
    for (let i = 0; i < n; i++) out[i] = (out[i] + tb[i] * 0.16) * (g0 + ((this.g - g0) * i) / n);
    return on || this.g > 0.002;
  }
}

/** Electronic siren through a horn loudspeaker. Wail, yelp and phaser in the order a real operator uses them. */
export class SirenVoice extends Voice {
  private ph = 0;
  private t = 0;
  private bp = new Svf(1500, 0.7);
  private mode = 0;
  private until = 0;
  private sw = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.t = 0;
    this.until = 9 + 6 * this.rnd.uni();
    this.mode = 0;
    this.sw = this.rnd.uni();
  }

  render(out: Float32Array, n: number, e: Emitter) {
    this.t += n / SR;
    if (this.t > this.until) {
      this.mode = this.mode === 0 ? 1 : this.rnd.uni() < 0.7 ? 0 : 1;
      this.until = this.t + (this.mode ? 2.5 + 3 * this.rnd.uni() : 6 + 7 * this.rnd.uni());
    }
    this.sw += (n / SR) * (this.mode ? 3.1 : 0.2);
    const u = this.sw % 1,
      c = u < 0.55 ? 1 - Math.exp(-u * 6) : 0.963 * Math.exp(-(u - 0.55) * (this.mode ? 6.5 : 5.2)),
      f = ((560 + 940 * c) * e.dop * e.rate) / SR;
    let ph = this.ph;
    for (let i = 0; i < n; i++) {
      ph += f;
      const s = sint(ph);
      out[i] = s > 0.25 ? 0.6 : s < -0.25 ? -0.6 : s * 2.4;
    }
    this.ph = ph % 1000;
    this.bp.block(out, out, n, 1, 0.36);
    return true;
  }
}

/** Accessible crossing signal. p0: 0 cuckoo (north-south), 1 chirp (east-west), 2 locator tick */
export class ApsVoice extends Voice {
  private t = 0;
  private ph = 0;

  begin() {
    this.t = 0;
    this.ph = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const m = e.p[0] | 0,
      T = m === 0 ? 1.62 : 1;
    let { ph, t } = this;
    for (let i = 0; i < n; i++) {
      t += 1 / SR;
      if (t >= T) t -= T;
      let f = 0,
        a = 0;
      if (m === 0) {
        if (t < 0.19) {
          f = 1245 - 60 * t;
          a = Math.min(1, t * 90, (0.19 - t) * 45);
        } else if (t > 0.27 && t < 0.62) {
          const u = t - 0.27;
          f = 988 - 30 * u;
          a = Math.min(1, u * 90, (0.35 - u) * 14);
        }
      } else if (m === 1) {
        if (t < 0.2) {
          f = 2850 - 5600 * t;
          a = Math.min(1, t * 120, (0.2 - t) * 26);
        }
      } else if (t < 0.03) {
        f = 880;
        a = Math.exp(-t * 160) * Math.min(1, t * 900);
      }
      ph += (f * e.dop) / SR;
      const s = sint(ph);
      out[i] = a > 0 ? (s + 0.3 * s * s * s - 0.12 * sint(ph * 2)) * a * 0.17 : 0;
    }
    this.ph = ph % 1000;
    this.t = t;
    return true;
  }
}

/** Reversing alarm of a truck: 1.2 kHz, half a second on, half off, through a plastic horn */
export class BeeperVoice extends Voice {
  private t = 0;
  private ph = 0;
  private g = 0;
  private f = 1220;

  begin(e: Emitter) {
    this.t = 0;
    this.g = 0;
    this.f = 1180 + (Math.abs(e.seed) % 90);
  }

  render(out: Float32Array, n: number, e: Emitter) {
    this.t += n / SR;
    const on = this.t % 1.02 < 0.5 ? 1 : 0,
      inc = (this.f * e.dop) / SR;
    let { ph, g } = this;
    for (let i = 0; i < n; i++) {
      g += (on - g) * 0.006;
      ph += inc;
      const s = sint(ph);
      out[i] = (s + 0.45 * s * s * s + 0.18 * sint(ph * 3)) * g * 0.15;
    }
    this.ph = ph % 1000;
    this.g = g;
    return true;
  }
}

/** A building site that goes about its day: breaker, saw, hammering, dropped steel, an excavator idling between them.
 *  p0 0..1 how busy */
export class SiteVoice extends Voice {
  private act = 0;
  private left = 0;
  private t = 0;
  private tb = new Float32Array(128);
  private ex = new Float32Array(128);
  private hit = new Modes(7);
  private bp = new Svf(1900, 0.7);
  private saw = 0;
  private g = 0;
  private next = 0;
  private lp = new OnePole(500);
  private ph = 0;
  private kind = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.act = 0;
    this.left = 1 + this.rnd.uni() * 2;
    this.t = 0;
    this.g = 0;
    this.hit.clear();
  }

  private strike(steel: boolean, a: number) {
    const r = this.rnd,
      b = steel ? r.range(260, 620) : r.range(520, 900),
      q = steel ? [1, 1.83, 2.76, 4.1, 5.4, 7.3, 9.8] : [1, 1.6, 2.9, 4.2, 0, 0, 0];
    q.forEach((m, i) =>
      this.hit.set(i, b * m * (1 + 0.03 * r.next()), (steel ? 0.55 : 0.05) / (1 + i * 0.35), 1 / (1 + i * 0.5)),
    );
    this.hit.hit(a);
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { rnd, tb, ex } = this,
      dt = n / SR;
    this.t += dt;
    if (this.t > this.left) {
      this.t = 0;
      this.act = rnd.uni() < 0.45 - 0.25 * e.p[0] ? 0 : 1 + rnd.int(4);
      this.left =
        this.act === 0
          ? rnd.range(2, 9)
          : this.act === 1
            ? rnd.range(2, 6)
            : this.act === 2
              ? rnd.range(1.4, 4)
              : rnd.range(2, 5);
      this.next = 0;
      this.kind = rnd.uni();
    }
    const nz = rnd.int(65536);
    out.fill(0, 0, n);
    ex.fill(0, 0, n);
    // idling diesel underneath everything
    const T = CYC[4],
      inc = ((760 + 260 * this.g) / 120 / SR) * N;
    let ph = this.ph;
    for (let i = 0; i < n; i++) {
      ph += inc;
      tb[i] = T[(ph | 0) & (N - 1)];
    }
    this.ph = ph % N;
    this.lp.block(tb, tb, n);
    for (let i = 0; i < n; i++) out[i] += tb[i] * 0.028;
    if (this.act === 1) {
      this.next -= n;
      if (this.next <= 0) {
        ex[Math.max(0, n + this.next) | 0] += 1;
        this.next += SR / (17.5 + 0.8 * rnd.next());
        this.hitB = 1;
      }
      this.hitB *= 0.72;
      for (let i = 0; i < n; i++) tb[i] = NOISE[(nz + i) & NOISE_MASK] * this.hitB + ex[i] * 3;
      this.bp.set(1500 + 900 * this.kind, 0.8);
      this.bp.block(tb, out, n, 1, 0.3, true);
      this.hit.set(0, 95, 0.05, 1);
      this.hit.set(1, 640, 0.03, 0.6);
      this.hit.set(2, 1480, 0.02, 0.6);
      for (let k = 3; k < 7; k++) this.hit.set(k, 0, 1, 0);
      this.hit.block(ex, out, n, 0.3);
    } else if (this.act === 2) {
      this.g += (1 - this.g) * 0.004;
      const bite = smooth(0.25, 0.4, this.t / this.left) * (1 - smooth(0.85, 1, this.t / this.left)),
        f = ((3150 - 700 * bite) * (0.55 + 0.45 * this.g)) / SR;
      let s = this.saw;
      for (let i = 0; i < n; i++) {
        s += f;
        const x = s - Math.floor(s),
          w = NOISE[(nz + i) & NOISE_MASK];
        tb[i] = (x * 2 - 1) * (0.4 + 0.25 * bite) + w * (0.25 + 1.1 * bite);
      }
      this.saw = s % 1000;
      this.bp.set(3600, 0.6);
      const g = 0.17 * this.g * smooth(0, 0.08, this.t / this.left) * (1 - smooth(0.93, 1, this.t / this.left));
      this.bp.block(tb, out, n, 1, g, true);
    } else if (this.act === 3) {
      this.next -= n;
      if (this.next <= 0) {
        this.strike(this.kind > 0.4, 0.55 + 0.35 * rnd.uni());
        this.next = SR * (0.42 + 0.06 * rnd.next());
      }
    } else if (this.act === 4 && this.next === 0) {
      this.strike(true, 1.3);
      this.next = 1;
    }
    if (this.act !== 1) {
      this.hit.block(null, out, n, 0.24);
      this.hitB = 0;
    }
    if (this.act !== 2) this.g *= 0.995;
    return true;
  }

  private hitB = 0;
}

/** Streetcar gong: two foot-gong strokes, sometimes three. p0 strokes (0 = the voice decides) */
export class GongVoice extends Voice {
  private m = new Modes(8);
  private t = 0;
  private k = 0;
  private n = 2;
  private tb = new Float32Array(128);
  private bp = new Svf(3200, 0.8);
  private c = 0;

  begin(e: Emitter) {
    const r = this.rnd;
    r.s = e.seed | 1;
    const f = 742 * (1 + 0.03 * r.next()) * e.rate;
    [
      [1, 1.5, 0.8],
      [1.004, 1.3, 0.5],
      [2.74, 0.9, 1],
      [2.757, 0.8, 0.6],
      [5.21, 0.42, 0.7],
      [8.35, 0.22, 0.45],
      [12.1, 0.12, 0.25],
      [0.52, 0.5, 0.25],
    ].forEach((q, i) => this.m.set(i, f * q[0], q[1], q[2]));
    this.m.clear();
    this.t = 0;
    this.k = 0;
    this.c = 0;
    this.n = e.p[0] > 0 ? e.p[0] | 0 : r.uni() < 0.25 ? 3 : 2;
  }

  render(out: Float32Array, n: number) {
    out.fill(0, 0, n);
    if (this.k < this.n && this.t >= this.k * 0.34) {
      this.m.hit(this.k ? 0.85 : 1);
      this.k++;
      this.c = 1;
    }
    this.t += n / SR;
    this.m.block(null, out, n, 0.2);
    if (this.c > 1e-3) {
      const nz = this.rnd.int(65536),
        c0 = this.c;
      this.c *= 0.55;
      for (let i = 0; i < n; i++) this.tb[i] = NOISE[(nz + i) & NOISE_MASK] * c0;
      this.bp.block(this.tb, out, n, 1, 0.25, true);
    }
    return this.k < this.n || !this.m.quiet;
  }
}

/** Something close goes by in a rush of air. p0 passing speed m/s, p1 gap m, p2 length of the object in seconds, p3
 *  seconds until its front is level with us. Swells and fades like 1/r of a body on a straight line, which makes 2.2
 *  d/v long; +20 log v, -12 log d (game-feel.md 14.1). The nose pushes more air than the flank. */
export class WhooshVoice extends Voice {
  private t = 0;
  private lead = 0.08;
  private hp = new Svf(330, 0.6);
  private lp = new Svf(2500, 0.7);
  private lo = new Svf(150, 0.7);
  private tb = new Float32Array(128);
  private a = 0;

  begin(e: Emitter) {
    this.t = -(this.lead = clamp(e.p[3] || 0.08, 0.02, 0.4));
    this.a = 0;
    this.rnd.s = e.seed | 1;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const v = clamp(e.p[0], 8, 110),
      d = clamp(e.p[1], 0.4, 4.5),
      len = clamp(e.p[2], 0, 0.6),
      w = clamp((1.1 * d) / v, 0.03, 0.25),
      t = (this.t += n / SR),
      u = t < 0 ? t / w : t > len ? (t - len) / w : 0,
      a0 = this.a,
      a1 =
        ((v / 27.78) *
          Math.pow(d / 1.5, -0.6) *
          smooth(-this.lead, -0.4 * this.lead, t) *
          (1 - 0.6 * smooth(0, 0.15, Math.min(t, len)))) /
        (1 + u * u),
      nz = this.rnd.int(65536);
    this.a = a1;
    for (let i = 0; i < n; i++) this.tb[i] = NOISE[(nz + i) & NOISE_MASK] * (a0 + ((a1 - a0) * i) / n);
    this.lp.set((1300 + 26 * v) * e.dop, 0.75);
    this.lp.block(this.tb, out, n, 0, 1);
    pair(this.hp, out, 2, 1, this.lo, this.tb, 0, 0.9, out, n);
    return t < len || a1 > 0.01;
  }
}

/** Firework shell: thump of the mortar, whistle now and then, burst, crackle. p0 colour of the burst is not audible; p0
 *  > 0.5 = big shell */
export class FireVoice extends Voice {
  private t = 0;
  private fuse = 1;
  private lp = new Svf(900, 0.6);
  private hp = new Svf(4200, 0.6);
  private tb = new Float32Array(128);
  private env = 0;
  private crk = 0;
  private ph = 0;
  private done = false;
  private wh = false;

  begin(e: Emitter) {
    const r = this.rnd;
    r.s = e.seed | 1;
    this.t = 0;
    this.fuse = r.range(0.9, 1.5);
    this.env = 0.35;
    this.crk = 0;
    this.done = false;
    this.wh = r.uni() < 0.3;
    this.ph = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { tb, rnd } = this,
      big = e.p[0] > 0.5 ? 1.4 : 1,
      t = (this.t += n / SR);
    if (!this.done && t > this.fuse) {
      this.done = true;
      this.env = 1.5 * big;
      this.crk = rnd.uni() < 0.55 ? 1 : 0.2;
    }
    const nz = rnd.int(65536),
      e0 = this.env;
    this.env *= Math.exp(-n / SR / (this.done ? 0.28 : 0.07));
    for (let i = 0; i < n; i++) tb[i] = NOISE[(nz + i) & NOISE_MASK] * e0;
    this.lp.set(this.done ? 90 + 900 * this.env : 160, 0.7);
    this.lp.block(tb, out, n, 0, 2.2);
    if (this.crk > 0.01 && this.done) {
      this.crk *= Math.exp(-n / SR / 0.7);
      tb.fill(0);
      for (let i = 0; i < n; i++)
        if (rnd.uni() < 0.006) tb[i] = rnd.next() * this.crk * smooth(this.fuse + 0.15, this.fuse + 0.5, t);
      this.hp.block(tb, out, n, 1, 1.6, true);
    }
    if (this.wh && !this.done) {
      const a = 0.05 * smooth(0.05, 0.3, t),
        f = 2300 + 900 * Math.sin((t / this.fuse) * 2.6);
      for (let i = 0; i < n; i++) {
        this.ph += f / SR;
        out[i] += sint(this.ph) * a;
      }
      this.ph %= 1000;
    }
    return !this.done || this.env > 1e-3 || this.crk > 0.02;
  }
}
