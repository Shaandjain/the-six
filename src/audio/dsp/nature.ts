/** Animals, weather, bells, crowds: everything in the city that has no wheels. */
import { Modes, NOISE, NOISE_MASK, OnePole, Rand, SR, Svf, clamp, pair, read, shape, sint, smooth } from './util';
import { Voice, type Emitter } from './voice';

/** A call made of notes [start s, length s, ...]. The gaps between them are longer than a block, so at most one sounds
 *  in each. */
abstract class CallVoice extends Voice {
  protected t = 0;
  protected ph = 0;
  protected end = 1;
  protected notes: number[][] = [];
  private k = 0;

  protected call(r: Rand, seed: number) {
    r.s = seed | 1;
    this.t = this.ph = this.k = 0;
    this.notes = [];
  }

  protected now() {
    const { notes, t } = this;
    while (this.k < notes.length && t >= notes[this.k][0] + notes[this.k][1]) this.k++;
    return notes[this.k] ?? REST;
  }
}

const REST = [1e9, 1, 0, 0, 0];

/** Ring-billed gulls over the harbour: a run of falling cries, the first ones long, then faster and shorter. */
export class GullVoice extends CallVoice {
  private f1 = new Svf(2100, 2.2);
  private f2 = new Svf(3600, 2.6);
  private x = new Float32Array(128);

  begin(e: Emitter) {
    const r = this.rnd;
    this.call(r, e.seed);
    const base = r.range(1050, 1420);
    let t = 0.02;
    const n = r.uni() < 0.35 ? 1 + r.int(2) : 4 + r.int(5);
    for (let i = 0; i < n; i++) {
      const long = i < 2 && n > 3 ? 1.5 : 1,
        d = r.range(0.17, 0.25) * long;
      this.notes.push([t, d, base * (1 + 0.06 * r.next()) * (i < 2 ? 0.94 : 1)]);
      t += d + r.range(0.05, 0.12);
    }
    this.end = t + 0.1;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd } = this,
      [at, d, hz] = this.now();
    let t = this.t,
      ph = this.ph;
    const nz = rnd.int(65536);
    for (let i = 0; i < n; i++) {
      t += 1 / SR;
      const u = (t - at) / d;
      if (u < 0 || u >= 1) {
        x[i] = 0;
        continue;
      }
      ph += (hz * (0.86 + 0.42 * sint(Math.min(1, u * 2.6) * 0.25) - 0.34 * u * u) * e.dop * e.rate) / SR;
      const h = sint(ph) + 0.6 * sint(ph * 2 + 0.1) + 0.45 * sint(ph * 3 + 0.3) + 0.3 * sint(ph * 4);
      x[i] =
        Math.min(1, u * 9, (1 - u) * 3.2) *
        (h * (1 + 0.5 * NOISE[(nz + (i >> 3)) & NOISE_MASK]) + 0.25 * NOISE[(nz + i) & NOISE_MASK]);
    }
    this.t = t;
    this.ph = ph % 1000;
    pair(this.f1, x, 1, 0.2, this.f2, x, 1, 0.12, out, n);
    for (let i = 0; i < n; i++) out[i] += x[i] * 0.03;
    return t < this.end;
  }
}

/** Raccoons arguing about a green bin: churring trills that sag in pitch, now and then a squeal. */
export class RaccoonVoice extends CallVoice {
  private tr = 0;
  private f1 = new Svf(1150, 1.8);
  private f2 = new Svf(2500, 2);
  private x = new Float32Array(128);

  begin(e: Emitter) {
    const r = this.rnd;
    this.call(r, e.seed);
    let t = 0.02;
    const n = 2 + r.int(4);
    for (let i = 0; i < n; i++) {
      const sq = r.uni() < 0.22,
        d = sq ? r.range(0.25, 0.5) : r.range(0.35, 0.95);
      this.notes.push([t, d, sq ? r.range(1100, 1500) : r.range(480, 760), sq ? 0 : r.range(21, 30), r.range(0.6, 1)]);
      t += d + r.range(0.06, 0.5);
    }
    this.end = t + 0.1;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd } = this,
      [at, d, hz, trill, lev] = this.now();
    let { t, ph, tr } = this;
    const nz = rnd.int(65536);
    for (let i = 0; i < n; i++) {
      t += 1 / SR;
      const u = (t - at) / d;
      if (u < 0 || u >= 1) {
        x[i] = 0;
        continue;
      }
      let g = 0.8,
        f = hz * (1.12 - 0.3 * u);
      if (trill) {
        tr += (trill * (1.1 - 0.25 * u)) / SR;
        const p = tr % 1,
          q = Math.exp(-p * 5.4);
        g = q * Math.min(1, p * 16) * 1.6;
        f *= 1 + 0.16 * q;
      } else f += hz * 0.25 * sint(u * 0.48);
      ph += (f * e.dop * e.rate) / SR;
      x[i] = lev * Math.min(1, u * 14, (1 - u) * 5) * g * (read(GROWL, ph) + 0.5 * NOISE[(nz + i) & NOISE_MASK]);
    }
    this.t = t;
    this.ph = ph % 1000;
    this.tr = tr % 1000;
    pair(this.f1, x, 1, 0.3, this.f2, x, 1, 0.17, out, n);
    return t < this.end;
  }
}

/** Dog-day cicada: a 7.6 kHz buzz saw that swells for two seconds, holds, and winds down. p0 how hot the afternoon is
 *  0..1 */
export class CicadaVoice extends Voice {
  private t = 0;
  private hold = 10;
  private bp = new Svf(7600, 9);
  private b2 = new Svf(6300, 6);
  private x = new Float32Array(128);
  private ph = 0;
  private f = 7600;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.t = e.loop ? this.rnd.uni() * 6 : 0;
    this.hold = this.rnd.range(6, 13);
    this.f = this.rnd.range(6900, 8000);
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd } = this,
      T = this.hold + 5.5,
      t = (this.t += n / SR),
      a = smooth(0, 2.4, t) * (1 - smooth(this.hold + 2.4, this.hold + 4.2, t)),
      nz = rnd.int(65536);
    if (t > T + 3) {
      this.t = 0;
      this.hold = rnd.range(6, 14);
      this.f = rnd.range(6900, 8000);
      if (!e.loop) return false;
    }
    if (a < 1e-4) {
      out.fill(0, 0, n);
      return true;
    }
    let ph = this.ph;
    const r = (188 + 34 * a) / SR;
    for (let i = 0; i < n; i++) {
      ph += r;
      const p = ph % 1;
      x[i] = NOISE[(nz + i) & NOISE_MASK] * (Math.exp(-p * 7) * 1.6 + 0.15);
    }
    this.ph = ph % 100;
    this.bp.set(this.f * (0.96 + 0.04 * a) * e.dop, 8);
    this.b2.set(this.f * 0.84, 5);
    pair(this.bp, x, 1, 0.55 * a, this.b2, x, 1, 0.16 * a, out, n);
    return true;
  }
}

/** A few field crickets and one tree cricket. p0 warmth 0..1 sets the tempo */
export class CricketVoice extends Voice {
  private c = Array.from({ length: 4 }, () => ({ f: 4700, t: 0, per: 0.5, ph: 0, a: 1 }));
  private tp = 0;
  private tq = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    for (const c of this.c) {
      c.f = this.rnd.range(4350, 5150);
      c.t = this.rnd.uni();
      c.per = this.rnd.range(0.85, 1.2);
      c.a = this.rnd.range(0.35, 1);
    }
  }

  render(out: Float32Array, n: number, e: Emitter) {
    out.fill(0, 0, n);
    const tempo = 1.1 + 1.5 * e.p[0];
    for (const c of this.c) {
      let { t, ph } = c;
      const dt = (tempo * c.per) / SR,
        inc = c.f / SR;
      const t1 = t + dt * n;
      if (t1 < 0 || (t * 31 > 3 * tempo && t1 < 1)) {
        c.t = t1;
        continue;
      }
      /* between two chirps */ for (let i = 0; i < n; i++) {
        t += dt;
        if (t >= 1) {
          t -= 1;
          if (this.rnd.uni() < 0.06) t = -2 * this.rnd.uni();
        }
        ph += inc;
        const u = (t / tempo) * 31;
        if (u >= 0 && u < 3) {
          const p = u % 1;
          if (p < 0.62) out[i] += sint(ph) * Math.sin(p * 5.067) * c.a * 0.09;
        }
      }
      c.t = t;
      c.ph = ph % 1000;
    }
    let p = this.tp,
      q = this.tq;
    const a = 0.007 * smooth(0.3, 0.8, e.p[0]);
    if (a > 0)
      for (let i = 0; i < n; i++) {
        p += 3060 / SR;
        q += 41 / SR;
        out[i] += sint(p) * a * Math.max(0, sint(q) + 0.35);
      }
    this.tp = p % 1000;
    this.tq = q % 1000;
    return true;
  }
}

/** Robin phrases and sparrow chirps. p0: 0 robin, 1 sparrows */
export class BirdVoice extends CallVoice {
  begin(e: Emitter) {
    const r = this.rnd;
    this.call(r, e.seed);
    let t = 0.02;
    if (e.p[0] < 0.5)
      for (let k = 0, n = 3 + r.int(4); k < n; k++) {
        for (let j = 0, m = 2 + r.int(2); j < m; j++) {
          const f = r.range(2000, 3100),
            d = r.range(0.09, 0.2);
          this.notes.push([t, d, f, f * r.range(0.78, 1.3), 0.02]);
          t += d + 0.03;
        }
        t += r.range(0.12, 0.35);
      }
    else
      for (let k = 0, n = 3 + r.int(7); k < n; k++) {
        const f = r.range(3000, 4400);
        this.notes.push([t, 0.09, f * 1.18, f * 0.82, 0.12]);
        t += r.range(0.16, 0.6);
      }
    this.end = t + 0.1;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const [at, d, f0, f1, trem] = this.now(),
      swell = (t: number) => Math.pow(Math.max(0, Math.sin(clamp((t - at) / d) * Math.PI)), 0.7) * 0.13,
      t1 = this.t + n / SR,
      a0 = swell(this.t),
      da = (swell(t1) - a0) / n;
    let { t, ph } = this;
    for (let i = 0; i < n; i++) {
      t += 1 / SR;
      const u = clamp((t - at) / d);
      ph += ((f0 + (f1 - f0) * u * (2 - u) + f0 * trem * sint(t * 70)) * e.dop) / SR;
      out[i] = (a0 + da * i) * (sint(ph) + 0.12 * sint(2 * ph));
    }
    this.t = t;
    this.ph = ph % 1000;
    return t < this.end;
  }
}

/** Leaves and wires in the wind. p0 wind m/s, p1 how many leaves 0..1 (bare branches whistle lower and softer) */
export class LeavesVoice extends Voice {
  private bp = new Svf(2600, 0.5);
  private lp = new Svf(700, 0.6);
  private hi = new OnePole(5200);
  private x = new Float32Array(128);
  private g = 0;
  private g2 = 0;
  private a = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.g = this.g2 = this.a = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, rnd } = this,
      w = e.p[0];
    this.g += (rnd.next() - this.g) * 0.0035;
    this.g2 += (rnd.next() - this.g2) * 0.03;
    const gust = clamp(1 + this.g * 11 + this.g2 * 1.6, 0.15, 2.6),
      a1 = 0.1 * Math.pow(clamp((w * gust) / 9, 0, 2.5), 1.6),
      a0 = this.a,
      nz = rnd.int(65536);
    this.a = a1;
    for (let i = 0; i < n; i++) {
      const v = NOISE[(nz + i) & NOISE_MASK];
      x[i] = v * (a0 + ((a1 - a0) * i) / n) * (0.7 + 0.9 * Math.abs(NOISE[(nz + 777 + (i >> 4)) & NOISE_MASK]));
    }
    this.hi.block(x, x, n);
    this.bp.set(1500 + 1500 * gust, 0.5);
    this.lp.set(380 + 220 * gust, 0.8);
    pair(this.bp, x, 1, 1.1 * e.p[1], this.lp, x, 1, 0.9, out, n);
    return true;
  }
}

/** p0: 0 waves against the harbour wall, 1 fountain */
export class WaterVoice extends Voice {
  private bp = new Svf(700, 0.6);
  private hs = new Svf(3600, 0.5);
  private x = new Float32Array(128);
  private sw = 0;
  private bub = new Modes(5);
  private ex = new Float32Array(128);
  private a = 0;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.sw = this.rnd.uni();
    this.a = 0;
    this.bub.clear();
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, ex, rnd } = this,
      f = e.p[0] > 0.5,
      nz = rnd.int(65536);
    this.sw += (n / SR) * (0.31 + 0.05 * rnd.next());
    const u = this.sw % 1,
      a1 = f ? 0.11 : 0.012 + 0.14 * Math.exp(-u * 4.5) * smooth(0, 0.1, u),
      a0 = this.a;
    this.a += (a1 - this.a) * 0.08;
    for (let i = 0; i < n; i++) x[i] = NOISE[(nz + i) & NOISE_MASK] * (a0 + ((this.a - a0) * i) / n);
    this.bp.set(f ? 1300 : 480 + 500 * Math.exp(-u * 5), 0.55);
    pair(this.bp, x, 1, 1, this.hs, x, 1, f ? 0.6 : 0.3, out, n);
    // bubbles closing: short rising plinks
    if (rnd.uni() < (f ? 0.6 : 0.035 + ((0.2 * a1) / 0.14) * Math.exp(-u * 3))) {
      const k = rnd.int(5),
        hz = 420 * Math.pow(14, rnd.uni());
      this.bub.set(k, hz, clamp(9 / hz, 0.003, 0.02), 1);
      ex.fill(0);
      ex[rnd.int(n)] = rnd.uni() ** 3 * (f ? 0.2 : 0.12);
      this.bub.block(ex, out, n, 0.6);
    } else if (!this.bub.quiet) this.bub.block(null, out, n, 0.6);
    return true;
  }
}

/** Thunder: the channel is kilometres long, so its bang arrives in pieces. p0 distance in km */
export class ThunderVoice extends Voice {
  private t = 0;
  private hits: [number, number, number][] = [];
  private k = 0;
  private lp = new Svf(200, 0.6);
  private sub = new Svf(48, 0.7);
  private x = new Float32Array(128);
  private env = 0;
  private low = 0;
  private crk = new Svf(1600, 0.6);
  private ce = 0;
  private end = 6;

  begin(e: Emitter) {
    const r = this.rnd;
    r.s = e.seed | 1;
    const d = clamp(e.p[0], 0.1, 12);
    this.t = 0;
    this.k = 0;
    this.env = this.low = this.ce = 0;
    this.hits = [];
    const n = 26 + r.int(26),
      T = 3.5 + 5 * r.uni() + d * 0.7;
    for (let i = 0; i < n; i++) {
      const u = Math.pow(r.uni(), 1.7);
      this.hits.push([u * T, (0.25 + 0.75 * r.uni()) * Math.exp(-u * 1.7), r.range(0.05, 0.42)]);
    }
    this.hits.push([0, 1.2 * Math.exp(-d / 3), 0.3]);
    this.hits.sort((a, b) => a[0] - b[0]);
    this.end = T + 3;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, hits, rnd } = this,
      d = clamp(e.p[0], 0.1, 12),
      t = (this.t += n / SR),
      near = Math.exp(-d / 1.3);
    while (this.k < hits.length && hits[this.k][0] <= t) {
      const h = hits[this.k++];
      this.env += h[1] * 0.75;
      this.ce += h[1] * near;
    }
    const nz = rnd.int(65536),
      e0 = this.env,
      e1 = (this.env *= Math.exp(-n / SR / 0.36));
    this.low += (e1 - this.low) * 0.03;
    const c0 = this.ce;
    this.ce *= Math.exp(-n / SR / 0.05);
    for (let i = 0; i < n; i++) x[i] = NOISE[(nz + i) & NOISE_MASK] * (e0 + ((e1 - e0) * i) / n);
    this.lp.set(70 + (620 * Math.min(1.6, e1)) / (0.6 + d * 0.8), 0.55);
    this.lp.block(x, out, n, 0, 1.9);
    for (let i = 0; i < n; i++) x[i] = NOISE[(nz + 991 + i) & NOISE_MASK] * this.low;
    this.sub.set(46, 0.8);
    this.sub.block(x, out, n, 0, 5.5, true);
    if (c0 > 1e-3) {
      for (let i = 0; i < n; i++) {
        const v = NOISE[(nz + 3 * i) & NOISE_MASK];
        x[i] = v * v * v * c0 * 1.6;
      }
      this.crk.set(1100 + 2600 * near, 0.5);
      this.crk.block(x, out, n, 1, 0.9, true);
    }
    return t < this.end;
  }
}

const GROWL = shape(s => 2 * Math.exp(3 * (s - 1)) - 0.5);

/** Five-chime locomotive horn. p0: 0 two short blasts (about to move), 1 long-long-short-long */
const CHIME = [311.1, 370, 415.3, 493.9, 622.3],
  BLOW = [0.9, 1, 0.95, 1, 0.75],
  REED = shape(s => Math.exp(5 * (s - 1)) - 0.18);

export class TrainHornVoice extends Voice {
  private t = 0;
  private ph = new Float64Array(5);
  private g = 0;
  private f1 = new Svf(1250, 0.9);
  private f2 = new Svf(2400, 1.4);
  private x = new Float32Array(128);
  private p: [number, number][] = [];

  begin(e: Emitter) {
    this.t = 0;
    this.g = 0;
    this.rnd.s = e.seed | 1;
    const r = this.rnd;
    this.p =
      e.p[0] > 0.5
        ? [
            [0.02, 1.9],
            [2.6, 1.8],
            [5, 0.5],
            [6, 2.4],
          ]
        : [
            [0.02, 0.55 + 0.2 * r.uni()],
            [1.05, 0.7 + 0.2 * r.uni()],
          ];
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, ph, rnd } = this,
      t = (this.t += n / SR);
    let on = 0,
      last = 0;
    for (const [a, d] of this.p) {
      if (t >= a && t < a + d) on = 1;
      last = a + d;
    }
    const g0 = this.g,
      nz = rnd.int(65536);
    this.g += (on - g0) * (on ? 0.045 : 0.03);
    const press = 0.965 + 0.035 * smooth(0, 0.8, this.g);
    x.fill(0, 0, n);
    for (let c = 0; c < 5; c++) {
      let p = ph[c];
      const inc = (CHIME[c] * press * (1 + 0.0015 * rnd.next()) * e.dop * e.rate) / SR,
        a = BLOW[c];
      for (let i = 0; i < n; i++) {
        p += inc;
        x[i] += read(REED, p) * a;
      }
      ph[c] = p % 1000;
    }
    for (let i = 0; i < n; i++) x[i] = (x[i] + NOISE[(nz + i) & NOISE_MASK] * 0.22) * (g0 + ((this.g - g0) * i) / n);
    pair(this.f1, x, 1, 0.3, this.f2, x, 1, 0.16, out, n);
    for (let i = 0; i < n; i++) out[i] += x[i] * 0.07;
    return t < last + 0.6;
  }
}

/** Tower bell. p0: 0 hour bell (about 5.4 tonnes: strike note near A3 by the cube law from Big Ben), 1 and 2 quarter
 *  bells; p1 strokes; p2 seconds between strokes */
const PART: [number, number, number][] = [
  [0.5, 26, 0.55],
  [0.5021, 24, 0.35],
  [1, 13, 0.7],
  [1.185, 11, 0.85],
  [1.1885, 10, 0.5],
  [1.5, 6, 0.3],
  [2, 7.5, 1],
  [2.005, 7, 0.5],
  [2.52, 3.6, 0.5],
  [2.68, 3.2, 0.42],
  [3.02, 3, 0.55],
  [4.18, 2, 0.42],
  [5.45, 1.3, 0.3],
  [6.8, 0.9, 0.2],
  [8.2, 0.6, 0.13],
];

export class BellVoice extends Voice {
  private m = new Modes(PART.length);
  private t = 0;
  private k = 0;
  private x = new Float32Array(128);
  private bp = new Svf(1800, 0.8);
  private c = 0;

  begin(e: Emitter) {
    const f = [224, 335.6, 447][e.p[0] | 0] ?? 224,
      s = [1, 0.66, 0.55][e.p[0] | 0] ?? 1;
    PART.forEach((p, i) => this.m.set(i, f * p[0] * e.rate, p[1] * s, p[2]));
    this.m.clear();
    this.t = 0;
    this.k = 0;
    this.c = 0;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    out.fill(0, 0, n);
    const N = Math.max(1, e.p[1] | 0),
      gap = e.p[2] || 3.7;
    if (this.k < N && this.t >= this.k * gap) {
      this.k++;
      this.m.hit(1);
      this.c = 1;
    }
    this.t += n / SR;
    this.m.block(null, out, n, 0.11);
    if (this.c > 1e-3) {
      const nz = this.rnd.int(65536),
        c0 = this.c;
      this.c *= 0.72;
      for (let i = 0; i < n; i++) this.x[i] = NOISE[(nz + i) & NOISE_MASK] * c0 * 0.35;
      this.bp.block(this.x, out, n, 1, 0.5, true);
    }
    return this.k < N || !this.m.quiet;
  }
}

/** The crowd of a full stadium. p0 mood 0 murmuring .. 1 on its feet; it cheers by itself now and then, p1 = 1 makes it
 *  cheer now */
export class CrowdVoice extends Voice {
  private b = [new Svf(420, 0.9), new Svf(820, 1), new Svf(1500, 0.9), new Svf(2700, 0.8)];
  private m = [0, 0, 0, 0];
  private x = new Float32Array(128);
  private y = new Float32Array(128);
  private ch = 0;
  private next = 6;
  private up = 0;
  private cl = -1;
  private whis = 0;
  private wp = 0;
  private wf = 2400;

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.ch = 0;
    this.next = this.rnd.range(3, 12);
    this.cl = -1;
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const { x, y, rnd } = this,
      dt = n / SR;
    this.next -= dt;
    if (this.next < 0 || e.p[1] > 0.5) {
      e.p[1] = 0;
      this.next = rnd.range(9, 38);
      if (rnd.uni() < 0.3) this.cl = 0;
      else this.up = rnd.range(1.2, 4.2);
    }
    this.up -= dt;
    this.ch += ((this.up > 0 ? 1 : 0) - this.ch) * (this.up > 0 ? 0.008 : 0.0015);
    const lev = 0.05 + 0.05 * e.p[0] + 0.2 * this.ch;
    out.fill(0, 0, n);
    let clap = 0;
    // five claps in the rhythm every ballpark knows, thousands of hands a little out of step
    if (this.cl >= 0) {
      this.cl += dt * 2.1;
      for (const c of [0, 1, 2, 2.5, 3, 8, 9, 10, 10.5, 11]) {
        const u = this.cl - c;
        if (u > 0) clap += u < 0.09 ? u / 0.09 : Math.exp(-(u - 0.09) * 13);
      }
      if (this.cl > 14) this.cl = -1;
    }
    for (let k = 0; k < 4; k++) {
      this.m[k] += (rnd.next() - this.m[k]) * 0.02;
      const a = lev * [1, 1, 0.55, 0.22][k] * (1 + this.m[k] * 2.4) * (k > 1 ? 1 + this.ch : 1),
        nz = rnd.int(65536),
        to = k & 1 ? y : x;
      for (let i = 0; i < n; i++) to[i] = NOISE[(nz + i) & NOISE_MASK] * a;
      if (k === 2 && clap > 0) for (let i = 0; i < n; i++) x[i] += NOISE[(nz + 99 + i) & NOISE_MASK] * clap * 0.22;
      if (k & 1) pair(this.b[k - 1], x, 1, 1, this.b[k], y, 1, 1, out, n, true);
    }
    if (this.ch > 0.3 && this.whis <= 0 && rnd.uni() < 0.004) {
      this.whis = rnd.range(0.2, 0.5);
      this.wf = rnd.range(1900, 3000);
    }
    if (this.whis > 0) {
      this.whis -= dt;
      const a = 0.012 * Math.min(1, this.whis * 12);
      for (let i = 0; i < n; i++) {
        this.wp += this.wf / SR;
        out[i] += sint(this.wp) * a;
      }
      this.wp %= 1000;
    }
    return true;
  }
}

/** Plays a loop that a worker rendered at start (patio talk). Two heads far apart give width in time, so the loop never
 *  shows. p0 fullness 0..1 */
export const BANK: { talk: Float32Array | null } = { talk: null };

export class TalkVoice extends Voice {
  private a = 0;
  private b = 0;
  private cl = new Modes(6);
  private lp = new OnePole(5000);

  begin(e: Emitter) {
    this.rnd.s = e.seed | 1;
    this.a = this.rnd.uni() * 1e5;
    this.b = this.a + 1.3e5;
    this.cl.clear();
  }

  render(out: Float32Array, n: number, e: Emitter) {
    const T = BANK.talk;
    out.fill(0, 0, n);
    if (!T) return true;
    const L = T.length,
      s = 0.5 * e.rate * e.dop,
      g2 = smooth(0.2, 0.8, e.p[0]);
    let { a, b } = this;
    for (let i = 0; i < n; i++) {
      a += s;
      b += s * 0.973;
      if (a >= L) a -= L;
      if (b >= L) b -= L;
      const i0 = a | 0,
        j0 = b | 0,
        f = a - i0,
        h = b - j0;
      out[i] =
        T[i0] + (T[i0 + 1 < L ? i0 + 1 : 0] - T[i0]) * f + g2 * (T[j0] + (T[j0 + 1 < L ? j0 + 1 : 0] - T[j0]) * h);
    }
    this.a = a;
    this.b = b;
    this.lp.set(4200 + 1500 * g2);
    this.lp.block(out, out, n);
    // glasses and cutlery
    if (this.rnd.uni() < ((0.6 + 2 * e.p[0]) * n) / SR) {
      const f = this.rnd.range(1900, 4300);
      [1, 2.32, 4.25, 1.005, 2.9, 5.1].forEach((m, k) => this.cl.set(k, f * m, 0.35 / (1 + k * 0.6), 1 / (1 + k)));
      this.cl.hit(0.02 + 0.06 * this.rnd.uni() ** 2);
    }
    if (!this.cl.quiet) this.cl.block(null, out, n, 1);
    return true;
  }
}
