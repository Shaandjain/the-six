/** Tyres on the road. The surface is a record groove: every wheel reads a strip of road profile at the speed it rolls,
 *  so planks, cobbles, tining and seams come out at the right frequency by themselves, and the rear axle repeats the
 *  front one wheelbase later. On top: tread hiss, slab joints, loose stones, squeal and scrub from slip, thumps through
 *  the suspension, brake squeal. Levels rise with 33 log v up to 100 km/h and slower above, otherwise the tyres would
 *  bury wind and engine on the expressway. */
import {
  BLOCK,
  Modes,
  NOISE,
  NOISE_MASK,
  OnePole,
  Rand,
  SR,
  Svf,
  TAU,
  clamp,
  dB,
  fin,
  lpc,
  pair,
  sint,
  smooth,
  twin,
} from './util';

/** same order as SURFACE_TAGS in src/materials/table.ts */
export const TAG = {
  asphalt: 0,
  concrete: 1,
  rail: 2,
  paint: 3,
  grass: 4,
  dirt: 5,
  gravel: 6,
  cobble: 7,
  metal: 8,
  water: 9,
  wood: 10,
  snow: 11,
} as const;

/** hiss level, hiss centre Hz, groove level, rumble level, squeal share, loose grains per metre, grain level */
const S: number[][] = [
  [1.0, 950, 0.5, 0.55, 1, 0, 0],
  [1.3, 1150, 0.8, 0.6, 1, 0, 0],
  [0.4, 2100, 0.25, 0.25, 0.5, 0, 0],
  [0.72, 1000, 0.4, 0.45, 0.8, 0, 0],
  [0.3, 480, 0.7, 1.4, 0, 14, 0.25],
  [0.45, 430, 0.8, 1.5, 0.05, 30, 0.45],
  [0.5, 1500, 0.8, 1.15, 0, 95, 1],
  [0.85, 800, 1.6, 1.25, 0.6, 0, 0],
  [0.55, 1700, 1.8, 0.7, 0.6, 0, 0],
  [0.8, 700, 0.3, 0.6, 0, 0, 0],
  [0.6, 620, 2.0, 1.2, 0.5, 0, 0],
  [0.16, 330, 0.4, 0.8, 0.02, 45, 0.22],
];

const GN = 8192,
  STEP = 0.005,
  WB = 2.457;

/** 41 m of road surface per tag, unit-ish amplitude, periodic */
function groove(tag: number): Float32Array {
  const r = new Rand(300 + tag),
    t = new Float32Array(GN),
    band = (short: number, long: number, g: number) => {
      const a = 1 - Math.exp((-TAU * STEP) / short),
        b = 1 - Math.exp((-TAU * STEP) / long);
      const o = new Float32Array(GN);
      let s = 0,
        h = 0,
        e = 0;
      for (let k = 0; k < 2; k++) {
        r.s = 4711 + tag;
        for (let i = 0; i < GN; i++) {
          s += (r.next() - s) * a;
          h += (s - h) * b;
          o[i] = s - h;
        }
      }
      for (let i = 0; i < GN; i++) e += o[i] * o[i];
      const n = g / Math.sqrt(e / GN + 1e-12);
      for (let i = 0; i < GN; i++) t[i] += o[i] * n;
    };
  const bumps = (pitch: number, jitter: number, w: number, g: number, sharp: number) => {
    for (let x = 0; x < GN * STEP - pitch * 0.5; x += pitch) {
      const c = x + r.next() * jitter,
        a = g * (1 + 0.35 * r.next());
      for (let i = -Math.ceil(w / STEP); i <= w / STEP; i++) {
        const q = (i * STEP) / w,
          k = (Math.round(c / STEP) + i + GN) % GN;
        t[k] += a * Math.pow(Math.max(0, 1 - q * q), sharp) * (q < 0 ? 1 : -1);
      }
    }
  };
  band(0.02, 0.3, 0.55);
  if (tag === TAG.concrete) {
    let ph = 0,
      d = 0;
    for (let i = 0; i < GN; i++) {
      d += (r.next() - d) * 0.05;
      ph += (STEP / 0.0195) * (1 + d * 0.55);
      t[i] += 0.2 * Math.sin(TAU * ph);
    }
  } // tined finish about every 19.5 mm, uneven by hand
  if (tag === TAG.asphalt)
    for (let k = 0; k < 6; k++) {
      const c = r.int(GN);
      for (let i = 0; i < 6; i++) t[(c + i) % GN] += (i < 3 ? 1 : -1) * 2.2 * r.uni();
    } // tar seams, cracks
  if (tag === TAG.paint) bumps(0.6, 0.02, 0.012, 1.5, 0.5);
  if (tag === TAG.cobble) bumps(0.13, 0.018, 0.045, 1.6, 0.7);
  if (tag === TAG.wood) bumps(0.145, 0.004, 0.014, 1.9, 0.5);
  if (tag === TAG.metal) bumps(0.051, 0, 0.012, 1.4, 0.5);
  if (tag === TAG.grass || tag === TAG.dirt || tag === TAG.gravel) band(0.12, 1.2, 0.9);
  return t;
}

const G = Array.from({ length: 12 }, (_, i) => groove(i));

export class Road {
  /** airborne sound on the left and right side of the car, and what comes through the shell: rumble, and apart from it
   *  single blows */
  readonly L = new Float32Array(BLOCK);
  readonly R = new Float32Array(BLOCK);
  readonly body = new Float32Array(BLOCK);
  readonly blow = new Float32Array(BLOCK);
  /** squeal, scrub and brakes: a part of its own in the mix */
  readonly slip = new Float32Array(BLOCK);
  // controls
  v = 0;
  wet = 0;
  snow = 0;
  deck = 0;
  brake = 0;
  wheels = Array.from({ length: 4 }, () => ({ tag: 0, load: 3600, s: 0, vs: 0, spin: 0, contact: 1, temp: 60 }));
  private vn = 0;
  private x = 0;
  private rnd = new Rand(5);
  private hL = new Svf(950, 0.55);
  private hR = new Svf(950, 0.55);
  private pL = new OnePole(1800);
  private pR = new OnePole(1800);
  private wL = new Svf(4200, 0.5);
  private wR = new Svf(4200, 0.5);
  private gL = new Svf(1400, 0.8);
  private gR = new Svf(1400, 0.8);
  private rum = new Svf(120, 0.6);
  private cur = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  private thump = new Modes(6);
  private knock = new Modes(5);
  private tick = new Modes(4);
  private rail = new Modes(5);
  private stone = new Modes(4);
  private eT = new Float32Array(BLOCK);
  private eK = new Float32Array(BLOCK);
  private eJ = new Float32Array(BLOCK);
  private tmp = new Float32Array(BLOCK);
  private tl = new Float32Array(BLOCK);
  private tr = new Float32Array(BLOCK);
  private ts = new Float32Array(BLOCK);

  private sq = Array.from({ length: 4 }, (_, i) => ({
    a: 0,
    ph: i * 0.23,
    f: 850,
    j: 0,
    wn: 0,
    w2: 0,
    scr: new Svf(420, 0.9),
    ab: 0,
  }));

  private jl = 0;
  private stones = 0;
  private bq = 0;
  private bph = 0;
  private bOn = 0;
  private splash = 0;
  private sp = new Svf(900, 0.6);

  constructor() {
    const set = (m: Modes, a: [number, number, number][]) => a.forEach((q, i) => m.set(i, ...q));
    set(this.thump, [
      [44, 0.2, 1],
      [71, 0.16, 0.9],
      [112, 0.12, 0.6],
      [172, 0.12, 0.35],
      [181, 0.12, 0.35],
      [290, 0.05, 0.25],
    ]);
    set(this.knock, [
      [330, 0.035, 0.6],
      [540, 0.03, 0.7],
      [910, 0.02, 0.5],
      [1700, 0.012, 0.3],
      [2900, 0.008, 0.2],
    ]);
    set(this.tick, [
      [520, 0.016, 0.6],
      [860, 0.013, 0.8],
      [1500, 0.01, 0.6],
      [2700, 0.006, 0.35],
    ]);
    set(this.rail, [
      [1240, 0.05, 0.4],
      [1870, 0.06, 0.5],
      [2690, 0.045, 0.5],
      [3900, 0.03, 0.35],
      [5600, 0.02, 0.2],
    ]);
    set(this.stone, [
      [640, 0.02, 0.5],
      [1180, 0.016, 0.8],
      [2050, 0.012, 0.7],
      [3400, 0.008, 0.4],
    ]);
  }

  /** a wheel ran over something: strength 0..1 (curb, pothole, landing) */
  hit(a: number) {
    const i = this.rnd.int(BLOCK);
    this.eT[i] += a * 5;
    this.eK[i] += Math.max(0, a - 0.12) * 1.1;
    this.struck = true;
  }

  /** steel rail or a gap in it under one wheel */
  clack(a: number) {
    const i = this.rnd.int(BLOCK);
    this.eJ[i] += a * 0.8;
    this.eT[i] += a * 1.2;
    this.rail.hit(a * 0.5);
    this.struck = true;
  }

  water(a: number) {
    this.splash = Math.max(this.splash, a);
  }

  process(n = BLOCK) {
    const { L, R, body, blow, slip, rnd, tmp, eT, eK, eJ, tl, tr, ts } = this;
    this.vn += (Math.abs(fin(this.v)) - this.vn) * 0.12;
    const v = this.vn,
      k = v / 27.78,
      kl = k > 1 ? Math.pow(k, 0.3) : k,
      roll = Math.pow(kl, 1.65),
      dry = 1 - this.wet,
      hz = lpc(9);
    L.fill(0);
    R.fill(0);
    body.fill(0);
    slip.fill(0);
    tl.fill(0);
    tr.fill(0);
    ts.fill(0);
    const nz = rnd.int(65536),
      nz2 = rnd.int(65536),
      step = v / SR / STEP,
      x0 = this.x;
    let grit = 0,
      gl = 0,
      hzL = 0,
      hzR = 0,
      hiL = 0,
      hiR = 0,
      rl = 0,
      soft = 0;
    for (let w = 0; w < 4; w++) {
      const q = this.wheels[w],
        p = S[q.tag] ?? S[0],
        c = this.cur[w],
        on = q.contact ? clamp(q.load / 3600, 0, 1.8) : 0,
        a = 0.18;
      for (let m = 0; m < 4; m++) c[m] += (p[m] * (m === 1 ? 1 : Math.sqrt(on)) - c[m]) * a;
      if (w & 1) {
        hiR += c[0];
        hzR += c[1];
      } else {
        hiL += c[0];
        hzL += c[1];
      }
      rl += c[3];
      grit += p[5] * on;
      gl = Math.max(gl, p[6]);
      soft += q.tag === TAG.grass || q.tag === TAG.snow || q.tag === TAG.dirt ? 0.25 : 0;
      // groove under this wheel
      const t = G[q.tag] ?? G[0],
        o = (w > 1 ? -WB : 0) / STEP + (w & 1 ? 3461 : 0) + GN * 4,
        d = w & 1 ? tr : tl,
        g = c[2] * 0.5 * Math.pow(kl, 1.15) * (1 - 0.4 * this.wet);
      if (g > 1e-4)
        for (let i = 0; i < n; i++) {
          const y = x0 + o + step * i,
            j = y | 0,
            f = y - j,
            e = t[j & (GN - 1)] * (1 - f) + t[(j + 1) & (GN - 1)] * f;
          d[i] += e * g;
          ts[i] += e * c[3] * (0.12 + 0.88 * kl) * 0.25;
        }
    }
    this.x = (x0 + step * n) % GN;
    const snowy = 1 - 0.75 * this.snow;
    // ---- tread hiss and wet spray, one band per side
    if (v > 0.15) {
      const aL = hiL * 0.5 * roll * snowy,
        aR = hiR * 0.5 * roll * snowy;
      for (let i = 0; i < n; i++) {
        tl[i] = tl[i] * 0.8 + NOISE[(nz + i) & NOISE_MASK] * aL;
        tr[i] = tr[i] * 0.8 + NOISE[(nz2 + i) & NOISE_MASK] * aR;
      }
      this.hL.set(hzL * 0.5 * (0.85 + 0.15 * k), 0.55);
      this.hR.set(hzR * 0.5 * (0.85 + 0.15 * k), 0.55);
      twin(this.hL, tl, L, this.hR, tr, R, n, 1, 0.8);
      // tread noise peaks near 1 kHz and is 20 dB down at 4 kHz
      const tp = 1500 + 500 * k;
      this.pL.set(tp);
      this.pR.set(tp);
      this.pL.block(L, L, n);
      this.pR.block(R, R, n);
      const sp = clamp(this.wet - 0.1) * Math.pow(kl, 1.9) * (1 - soft * 0.6);
      if (sp > 1e-4) {
        for (let i = 0; i < n; i++) {
          tl[i] = NOISE[(nz2 + 7 * i) & NOISE_MASK];
          tr[i] = NOISE[(nz + 5 * i) & NOISE_MASK];
        }
        twin(this.wL, tl, L, this.wR, tr, R, n, 1, 0.85 * sp, true);
      }
      // loose grains: a hail of tiny knocks whose rate is grains per metre times speed
      if (grit > 0) {
        const pr = Math.min(0.5, (grit * 0.25 * v * 4) / SR),
          a = gl * (0.35 + 0.5 * k);
        tl.fill(0);
        tr.fill(0);
        for (let i = 0; i < n; i++)
          if (rnd.uni() < pr) {
            const u = rnd.uni(),
              h = a * u * u * u * 3 * (rnd.s & 8 ? 1 : -1);
            if (rnd.s & 16) tl[i] = h;
            else tr[i] = h;
          }
        const f = soft > 0.3 ? 700 : 1700;
        this.gL.set(f, 0.9);
        this.gR.set(f * 1.13, 0.9);
        twin(this.gL, tl, L, this.gR, tr, R, n, 1, 1.3, true);
      }
      this.rum.set(135 + 40 * k, 0.6);
      this.rum.block(ts, body, n, 0, 0.8);
    }
    // ---- slab joints: front axle, then the rear one wheelbase later
    const conc = (this.wheels[0].tag === TAG.concrete ? 0.5 : 0) + (this.wheels[2].tag === TAG.concrete ? 0.5 : 0);
    if (conc > 0 && v > 0.5) {
      const pitch = this.deck > 0.5 ? 18.3 : 4.6,
        j0 = this.jl;
      let j1 = j0 + (v * n) / SR;
      for (let ax = 0; ax < 2; ax++) {
        const a0 = j0 - ax * WB,
          a1 = j1 - ax * WB;
        if (Math.floor(a1 / pitch) > Math.floor(a0 / pitch)) {
          const at = clamp((Math.ceil(a0 / pitch) * pitch - a0) / Math.max(a1 - a0, 1e-6), 0, 0.99),
            i = (at * n) | 0,
            h = conc * (this.deck > 0.5 ? 1 : 0.42) * (0.25 + 0.75 * Math.min(1.5, k)) * (0.85 + 0.15 * rnd.next());
          this.struck = true;
          eJ[i] += h * 0.9;
          eT[i] += h * (this.deck > 0.5 ? 1.5 : 0.7);
          if (this.deck > 0.5) {
            eJ[Math.min(n - 1, i + 60)] -= h * 0.7;
            eK[i] += h * 0.55;
          }
        }
      }
      if (j1 > 1e5) j1 -= pitch * 5000;
      this.jl = j1;
    }
    // ---- stones that stick in the tread come out against the arches
    if (grit > 10) this.stones = Math.min(1, this.stones + n / SR);
    else this.stones *= 1 - n / SR / 2.2;
    if (v > 3 && rnd.uni() < ((this.stones * 26 + 0.12) * Math.min(1.5, v / 14) * n) / SR)
      this.stone.hit((0.05 + 0.3 * rnd.uni() ** 2) * (0.5 + 0.5 * this.stones));
    // ---- slip
    for (let w = 0; w < 4; w++) this.squeal(w, n, dry, hz);
    this.brakes(n);
    // ---- modal parts
    tmp.fill(0);
    blow.fill(0);
    this.ring(this.thump, eT, blow, n, 0.55);
    this.ring(this.knock, eK, tmp, n, 0.6);
    this.ring(this.tick, eJ, tmp, n, 0.8);
    this.ring(this.rail, null, tmp, n, 0.35);
    this.ring(this.stone, null, tmp, n, 0.8);
    if (this.struck) {
      eT.fill(0);
      eK.fill(0);
      eJ.fill(0);
      this.struck = false;
    }
    if (this.splash > 0.002) {
      const s0 = this.splash;
      this.splash *= Math.exp(-n / SR / 0.16);
      for (let i = 0; i < n; i++) ts[i] = NOISE[(nz + 3 * i) & NOISE_MASK] * s0;
      this.sp.set(500 + 1500 * s0, 0.6);
      this.sp.block(ts, tmp, n, 1, 0.9, true);
    }
    for (let i = 0; i < n; i++) {
      L[i] += tmp[i] * 0.7;
      R[i] += tmp[i] * 0.7;
      blow[i] += tmp[i] * 0.4;
    }
  }

  /** a bank costs time only while something strikes it or it still rings */
  private struck = false;

  private ring(m: Modes, x: Float32Array | null, out: Float32Array, n: number, g: number) {
    const e = this.struck ? x : null;
    if (e || !m.quiet) m.block(e, out, n, g);
  }

  /** Stick-slip: a self-exciting tread mode with harmonics from clipping, dissolving into band noise when the tyre
   *  slides fully. */
  private squeal(w: number, n: number, dry: number, jk: number) {
    const q = this.wheels[w],
      z = this.sq[w],
      p = S[q.tag] ?? S[0],
      ld = clamp(q.load / 4000, 0.05, 2.5),
      on = q.contact ? 1 : 0,
      amp =
        on *
        smooth(0.78, 1.2, q.s) *
        Math.min(1, q.vs / 2.2) *
        Math.pow(ld, 0.45) *
        p[4] *
        Math.pow(dry, 1.5) *
        (1 - this.snow),
      scrub =
        on *
        smooth(0.55, 1.8, q.s) *
        Math.min(1.3, Math.sqrt(q.vs / 6)) *
        Math.pow(ld, 0.5) *
        (0.35 + 0.65 * p[4]) *
        (1 - 0.55 * this.wet);
    const abs = q.spin < -0.05 && this.brake > 0.6 && this.v > 3 ? 1 : 0;
    z.ab += abs ? (14 * n) / SR : 0;
    const am = abs ? 0.35 + 0.65 * smooth(0.25, 0.5, Math.abs((z.ab % 1) - 0.5) * 2) : 1;
    // slower for loaded, locked or spinning tyres, faster when hot
    const fT =
      880 *
      Math.pow(ld, -0.15) *
      (w < 2 ? 1.06 : 0.97) *
      (1 + (w & 1 ? 0.021 : -0.012)) *
      (1 - 0.28 * smooth(0.12, 0.6, Math.abs(q.spin))) *
      (1 + 0.0006 * (q.temp - 70));
    z.wn += (this.rnd.next() - z.wn) * 0.016;
    z.w2 += (this.rnd.next() - z.w2) * 0.09;
    const hunt = z.wn * 0.42 + z.w2 * 0.1,
      on1 = amp > z.a * 1.5 + 0.02 ? 0.93 : 1;
    z.f += (fT * (1 + hunt) * on1 - z.f) * 0.09;
    const want = amp * am * clamp(1 + z.w2 * 1.6 + z.wn * 1.5, 0.3, 1.5),
      a0 = z.a,
      a1 = z.a + (want - z.a) * (want > z.a ? 0.05 : 0.1);
    z.a = a1;
    if (a0 < 1e-4 && a1 < 1e-4 && scrub < 1e-3) return;
    const share = clamp(0.2 + 0.25 * (q.s - 1), 0.2, 0.7),
      rnd = this.rnd,
      nz = rnd.int(65536),
      { slip, tmp } = this,
      tone = 0.34 * (1 - share),
      da = (a1 - a0) / n;
    let ph = z.ph,
      j = z.j;
    if (a0 > 1e-4 || a1 > 1e-4) {
      const inc = z.f / SR;
      for (let i = 0; i < n; i++) {
        const e = NOISE[(nz + i) & NOISE_MASK];
        j += (e - j) * jk;
        ph += inc * (1 + j * 1.15);
        const a = a0 + da * i,
          s = sint(ph) * (1 + 6 * j),
          y = s + 0.42 * sint(2 * ph + 0.07) * (1 + 3 * j) + 0.17 * sint(3 * ph + 0.21) + 0.07 * sint(4.02 * ph);
        slip[i] += y * a * tone;
        tmp[i] = e * (scrub * 0.5 + a * share * 1.6);
      }
    } else for (let i = 0; i < n; i++) tmp[i] = NOISE[(nz + i) & NOISE_MASK] * scrub * 0.5;
    z.ph = ph % 100;
    z.j = j;
    z.scr.set(p[4] > 0.3 ? 390 + 420 * clamp(a1 * 1.2) : 620, 1.1);
    z.scr.block(tmp, slip, n, 1, 0.42, true);
  }

  /** Ceramic discs sing for some stops at walking pace, never for all of them. */
  private brakes(n: number) {
    const v = this.v,
      want = this.brake > 0.06 && v > 0.25 && v < 7;
    if (want && this.bOn === 0) this.bOn = this.rnd.uni() < 0.45 ? 1 : -1;
    else if (this.brake < 0.03) this.bOn = 0;
    const t =
        want && this.bOn > 0
          ? smooth(7, 3.2, v) * smooth(0.2, 0.9, v) * smooth(0.06, 0.2, this.brake) * (1 - smooth(0.6, 1, this.brake))
          : 0,
      a0 = this.bq;
    this.bq += (t - this.bq) * 0.02;
    if (this.bq < 1e-4 && a0 < 1e-4) return;
    const { slip } = this;
    let p = this.bph;
    const f = (2280 + 30 * sint(this.x / 420)) / SR,
      am = 0.6 + 0.4 * sint((this.x * STEP) / 2.2);
    for (let i = 0; i < n; i++) {
      p += f;
      slip[i] +=
        (sint(p) + 0.35 * sint(p * 2.003) + 0.2 * sint(p * 1.413)) * (a0 + ((this.bq - a0) * i) / n) * 0.075 * am;
    }
    this.bph = p % 1000;
  }
}

/** Air over the body: broadband flow noise that grows with 55 log v up to 220 km/h (a little less than the sixth power
 *  of speed in energy), rush at the pillars, slow gusts, buffeting in a wake. */
export class Air {
  readonly L = new Float32Array(BLOCK);
  readonly R = new Float32Array(BLOCK);
  /** m/s relative wind, yaw of the flow in rad, 0..1 wake of a truck ahead, 0..1 wing flap open */
  v = 0;
  yaw = 0;
  draft = 0;
  drs = 0;
  private rnd = new Rand(8);
  private lo = [new Svf(200, 0.6), new Svf(200, 0.6)];
  private hi = [new Svf(2600, 0.5), new Svf(2600, 0.5)];
  private wing = new Svf(360, 1.4);
  private vn = 0;
  private g1 = 0;
  private g2 = 0;
  private g3 = 0;
  private tb = new Float32Array(BLOCK);
  private a = [0, 0];

  process(n = BLOCK) {
    const r = this.rnd,
      { tb } = this;
    this.vn += (Math.abs(fin(this.v)) - this.vn) * 0.06;
    const v = this.vn,
      k = v / 27.78;
    // gusts at 0.5-3 Hz, buffeting at 4-12 Hz
    this.g1 += (r.next() - this.g1) * 0.012;
    this.g2 += (r.next() - this.g2) * 0.006;
    this.g3 += (r.next() - this.g3) * 0.12;
    const lev = (k > 2.2 ? 8.74 * Math.pow(k / 2.2, 1.3) : Math.pow(k, 2.75)) * 0.036,
      y = clamp(this.yaw, -0.7, 0.7),
      buf = 1 + this.draft * this.g3 * 5,
      cut = 230 + 1500 * Math.pow(clamp((v - 14) / 65), 1.2);
    for (let c = 0; c < 2; c++) {
      const out = c ? this.R : this.L,
        side = 1 + (c ? 1 : -1) * y * 1.5,
        gust = 1 + (this.g1 + (c ? 1 : -1) * this.g2) * 3.2,
        a1 = lev * Math.max(0.25, side) * Math.max(0.2, gust) * Math.max(0.1, buf) * (1 - 0.2 * this.draft),
        a0 = this.a[c],
        nz = r.int(65536);
      this.a[c] = a1;
      if (a0 < 1e-6 && a1 < 1e-6) {
        out.fill(0);
        continue;
      }
      for (let i = 0; i < n; i++) tb[i] = NOISE[(nz + i) & NOISE_MASK] * (a0 + ((a1 - a0) * i) / n);
      this.lo[c].set(cut * (1 - 0.3 * this.draft), 0.55);
      this.hi[c].set(1900 + 1500 * clamp(k * 0.5), 0.5);
      pair(this.lo[c], tb, 0, 3.4, this.hi[c], tb, 1, 0.3 + 0.7 * Math.abs(y) + 0.25 * clamp(k - 1), out, n);
      if (c === 0) {
        this.wing.set(330 + 130 * this.drs, 1.3);
        this.wing.block(tb, this.wb, n, 1, (1.1 - 0.75 * this.drs) * dB(4));
      }
      for (let i = 0; i < n; i++) out[i] += this.wb[i];
    }
  }

  private wb = new Float32Array(BLOCK);
}
