/** A song is a list of parts, each with its instrument, its notes and its place in the mix. The player turns it into
 *  sound, block by block, from any point. */
import { Limiter } from '../dsp/space';
import { OnePole, Rand, SR, Svf, clamp, dB, tcc } from '../dsp/util';
import { Comp, Echo, Plate, Tape, Tone, pan } from './fx';
import type { Inst } from './inst';
import { MIX } from './mix';
import type { Ev } from './theory';

export interface Part {
  inst: () => Inst;
  ev: Ev[];
  /** loudness of this part in the mix, LUFS; the gain that gets it there comes from mix.ts */
  g: number;
  pan?: number;
  /** sends */
  rev?: number;
  dly?: number;
  /** how far the kick pushes this part down, 0..1 */
  duck?: number;
  /** its notes 36 are the kick that does the pushing */
  key?: boolean;
  hp?: number;
  lp?: number;
  /** [beat, dB] and [beat, Hz] break points */
  auto?: [number, number][];
  cut?: [number, number][];
  /** looseness: timing in ms, velocity 0..1, and how far behind the beat in ms */
  loose?: number;
  touch?: number;
  late?: number;
  /** ignores the swing */
  straight?: boolean;
}

export interface Song {
  title: string;
  artist: string;
  /** name in mix.ts when one title has several arrangements */
  key?: string;
  bpm: number;
  /** length in beats, without the ringing out */
  beats: number;
  /** beat where the best part starts: rush-hour songs begin here */
  peak?: number;
  /** the second of every pair of `unit` beats comes late by `amount` of a unit */
  swing?: { unit: number; amount: number };
  parts: Part[];
  /** decay s, damping Hz, pre-delay s, width */
  plate?: [number, number, number, number];
  /** two delay times in beats, feedback, damping Hz */
  echo?: [number, number, number, number];
  /** [beat, factor] tempo bends, for endings that slow down */
  tempo?: [number, number][];
  tail?: number;
  /** bus: compressor threshold and ratio, tape wow / Hz / drive, low and high shelf with an optional narrow band and
   *  presence, mono */
  bus?: {
    comp?: [number, number];
    tape?: [number, number, number];
    tone?: [number, number, number?, number?, number?];
    mono?: number;
  };
}

const curve = (a: [number, number][], x: number, log = false) => {
  if (x <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++)
    if (x < a[i][0]) {
      const [x0, y0] = a[i - 1],
        [x1, y1] = a[i],
        t = (x - x0) / (x1 - x0);
      return log ? y0 * Math.pow(y1 / y0, t) : y0 + (y1 - y0) * t;
    }
  return a[a.length - 1][1];
};

/** beats to seconds with the tempo bends of the song, tabulated per quarter beat */
function clock(s: Song) {
  const n = Math.ceil((s.beats + 64) * 4),
    t = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) t[i + 1] = t[i] + 15 / (s.bpm * (s.tempo ? curve(s.tempo, (i + 0.5) / 4) : 1));
  return (b: number) => {
    const x = clamp(b * 4, 0, n - 1e-6),
      i = x | 0;
    return t[i] + (t[i + 1] - t[i]) * (x - i);
  };
}

export const seconds = (s: Song) => clock(s)(s.beats) + (s.tail ?? 3);

interface Lane {
  p: Part;
  /** fader */
  f: number;
  i: Inst;
  ev: { s: number; n: number; v: number; d: number; k: number }[];
  at: number;
  g: number;
  lr: [number, number];
  hp: Svf[] | null;
  lp: Svf[] | null;
  hz: number;
}

const BL = 128;

export class Player {
  readonly song: Song;
  readonly length: number;
  private lanes: Lane[] = [];
  private sec: (b: number) => number;
  private pos = 0;
  private L = new Float32Array(BL);
  private R = new Float32Array(BL);
  private rx = [new Float32Array(BL), new Float32Array(BL)];
  private dx = [new Float32Array(BL), new Float32Array(BL)];
  private plate: Plate;
  private echo: Echo;
  private comp: Comp;
  private tape: Tape | null;
  private tone: Tone | null;
  private kicks: number[] = [];
  private ki = 0;
  private env = 0;
  private beat = 0;
  private lim = new Limiter(0.79);
  private k1 = [new OnePole(1500), new OnePole(1500)];
  private k2 = [new OnePole(60), new OnePole(60)];
  private kx = new Float32Array(BL);
  private lou = 0;
  private ride = 1;
  private gain: number;
  /** measuring tools listen to every part before its fader */
  probe: ((part: number, L: Float32Array, R: Float32Array) => void) | null = null;

  constructor(song: Song) {
    this.song = song;
    this.sec = clock(song);
    this.length = Math.ceil(seconds(song) * SR);
    const r = new Rand(song.title.length * 131 + Math.round(song.bpm * 7)),
      sw = song.swing,
      mix = MIX[song.key ?? song.title];
    for (const p of song.parts) {
      const ev = p.ev
        .filter(e => e.t < song.beats + 8 && e.v > 0.01)
        .map(e => {
          let t = e.t;
          if (sw && !p.straight) {
            const u = t / sw.unit,
              k = Math.floor(u + 1e-4),
              f = u - k;
            if (k % 2 === 1) t = (k + sw.amount + f * (1 - sw.amount)) * sw.unit;
            else if (f > 1e-3) t = (k + f * (1 + sw.amount)) * sw.unit;
          }
          const s = this.sec(t) + (p.late ?? 0) / 1000 + ((p.loose ?? 0) / 1000) * clamp(r.gauss() * 0.6, -1.4, 1.4),
            d = this.sec(e.t + e.d) - this.sec(e.t);
          return {
            s: Math.max(0, Math.round(s * SR)),
            n: e.n,
            v: clamp(e.v * (1 + (p.touch ?? 0) * r.next()), 0.02, 1),
            d,
            k: e.k ?? 0,
          };
        })
        .sort((a, b) => a.s - b.s);
      if (p.key) for (const e of ev) if (e.n === 36 && e.v > 0.3) this.kicks.push(e.s);
      this.lanes.push({
        p,
        f: dB(p.g - (mix?.[1][this.lanes.length] ?? -20)),
        i: p.inst(),
        ev,
        at: 0,
        g: dB(p.auto ? p.auto[0][1] : 0),
        lr: pan(p.pan ?? 0),
        hp: p.hp ? [new Svf(p.hp, 0.7), new Svf(p.hp, 0.7)] : null,
        lp: p.lp || p.cut ? [new Svf(p.lp ?? 9000, 0.75), new Svf(p.lp ?? 9000, 0.75)] : null,
        hz: 0,
      });
    }
    this.kicks.sort((a, b) => a - b);
    const [rt, da, pre, wi] = song.plate ?? [1.8, 5000, 0.02, 1],
      [e1, e2, fb, ed] = song.echo ?? [0.75, 0.5, 0.35, 3000],
      q = 60 / song.bpm,
      b = song.bus ?? {};
    this.plate = new Plate(rt, da, pre, wi);
    this.echo = new Echo(e1 * q, e2 * q, fb, ed);
    this.comp = new Comp(...((b.comp ?? [0.35, 2]) as [number, number]));
    this.tape = b.tape ? new Tape(...b.tape) : null;
    this.tone = b.tone ? new Tone(...b.tone) : null;
    this.gain = dB(mix?.[0] ?? 0);
  }

  /** false: the slow hand on the fader keeps still (for measuring) */
  hand = true;

  get done() {
    return this.pos >= this.length;
  }

  /** samples played */
  get at() {
    return this.pos;
  }

  /** start in the middle: notes that would still ring are played from a few seconds earlier, in silence */
  seek(sample: number, pre = 2.5) {
    this.pos = Math.max(0, Math.min(sample, this.length - SR) - Math.round(pre * SR));
    this.pos -= this.pos % BL;
    for (const l of this.lanes) {
      l.at = l.ev.findIndex(e => e.s >= this.pos);
      if (l.at < 0) l.at = l.ev.length;
      if (l.ev.length && l.ev[0].d > 20) {
        l.at = 0;
        for (const e of l.ev) {
          if (e.s < this.pos) {
            l.i.play(e.n, e.v, e.d, 0, e.k);
            l.at++;
          }
        }
      }
    }
    this.ki = 0;
    while (this.kicks[this.ki] < this.pos) this.ki++;
    const x = new Float32Array(BL),
      y = new Float32Array(BL);
    while (this.pos < sample && !this.done) this.block(x, y);
  }

  /** writes the next 128 samples */
  block(outL: Float32Array, outR: Float32Array) {
    const { L, R, rx, dx, pos } = this,
      n = BL;
    outL.fill(0);
    outR.fill(0);
    rx[0].fill(0);
    rx[1].fill(0);
    dx[0].fill(0);
    dx[1].fill(0);
    while (this.sec(this.beat) * SR < pos && this.beat < this.song.beats + 32) this.beat += 0.0625;
    while (this.ki < this.kicks.length && this.kicks[this.ki] < pos + n) {
      this.env = 1.25;
      this.ki++;
    }
    this.env *= Math.exp(-n / (SR * 0.105));
    const push = clamp(this.env);
    for (const l of this.lanes) {
      const { p, i } = l;
      L.fill(0);
      R.fill(0);
      while (l.at < l.ev.length && l.ev[l.at].s < pos + n) {
        const e = l.ev[l.at++];
        i.play(e.n, e.v, e.d, Math.max(0, e.s - pos), e.k);
      }
      i.block(L, R, n);
      if (l.lp) {
        const hz = p.cut ? curve(p.cut, this.beat, true) : p.lp!;
        if (Math.abs(hz - l.hz) > hz * 0.004) {
          l.hz = hz;
          l.lp[0].set(hz, 0.75);
          l.lp[1].set(hz, 0.75);
        }
        l.lp[0].block(L, L, n, 0);
        l.lp[1].block(R, R, n, 0);
      }
      if (l.hp) {
        l.hp[0].block(L, L, n, 2);
        l.hp[1].block(R, R, n, 2);
      }
      this.probe?.(this.lanes.indexOf(l), L, R);
      const g0 = l.g,
        g1 = dB(p.auto ? Math.max(-90, curve(p.auto, this.beat)) : 0) * (1 - (p.duck ?? 0) * push);
      l.g = g1;
      const base = l.f,
        a = base * l.lr[0],
        b = base * l.lr[1],
        rev = p.rev ?? 0,
        dly = p.dly ?? 0,
        dg = (g1 - g0) / n;
      for (let k = 0; k < n; k++) {
        const g = g0 + dg * k,
          x = L[k] * a * g,
          y = R[k] * b * g;
        outL[k] += x;
        outR[k] += y;
        rx[0][k] += x * rev;
        rx[1][k] += y * rev;
        dx[0][k] += x * dly;
        dx[1][k] += y * dly;
      }
    }
    L.fill(0);
    R.fill(0);
    this.echo.block(dx[0], dx[1], L, R, n, 1);
    for (let k = 0; k < n; k++) {
      outL[k] += L[k];
      outR[k] += R[k];
      rx[0][k] += L[k] * 0.25;
      rx[1][k] += R[k] * 0.25;
    }
    this.plate.block(rx[0], rx[1], outL, outR, n, 1);
    const m = this.song.bus?.mono ?? 0;
    if (m)
      for (let k = 0; k < n; k++) {
        const c = (outL[k] + outR[k]) * 0.5;
        outL[k] += (c - outL[k]) * m;
        outR[k] += (c - outR[k]) * m;
      }
    this.comp.block(outL, outR, n);
    this.tape?.block(outL, outR, n);
    this.tone?.block(outL, outR, n);
    this.level(outL, outR, n);
    this.lim.block(outL, outR, n);
    // the last second is faded, whatever is still ringing
    const left = this.length - pos;
    if (left < SR)
      for (let k = 0; k < n; k++) {
        const g = clamp((left - k) / SR);
        outL[k] *= g;
        outR[k] *= g;
      }
    this.pos += n;
  }

  /** a slow hand on the fader: keeps quiet and loud passages within a few dB of the target, never pumps */
  private level(L: Float32Array, R: Float32Array, n: number) {
    let s = 0;
    for (const [c, x] of [
      [0, L],
      [1, R],
    ] as const) {
      const t = this.kx;
      this.k2[c].block(x, t, n, true);
      let z = this.k1[c].s;
      const a = this.k1[c].a;
      for (let i = 0; i < n; i++) {
        z += (t[i] - z) * a;
        const y = t[i] + 0.58 * (t[i] - z);
        s += y * y;
      }
      this.k1[c].s = z;
    }
    s = (s / n) * this.gain * this.gain;
    const loud = s > this.lou * 0.02;
    if (loud) this.lou += (s - this.lou) * tcc(4, SR / n);
    const want = !this.hand
      ? 1
      : this.pos < SR * 3 || !loud
        ? this.ride
        : clamp(Math.pow(0.0295 / Math.max(this.lou, 1e-6), 0.3), 0.72, 1.4);
    this.ride += (want - this.ride) * tcc(3, SR / n);
    const g = this.gain * this.ride;
    for (let i = 0; i < n; i++) {
      L[i] *= g;
      R[i] *= g;
    }
  }
}

/** Helper for writing arrangements: sections in bars, and a way to say in which of them a part plays. */
export class Form {
  readonly at: { name: string; bar: number; bars: number }[] = [];
  bars = 0;
  readonly per: number;

  constructor(plan: string, per = 4) {
    this.per = per;
    for (const s of plan.trim().split(/\s+/)) {
      const [name, n] = s.split(':');
      this.at.push({ name, bar: this.bars, bars: Number(n) });
      this.bars += Number(n);
    }
  }

  get beats() {
    return this.bars * this.per;
  }

  /** calls f(first beat, bars, name, index) for every section whose name starts with one of the letters or words
   *  given */
  each(names: string, f: (t0: number, bars: number, name: string, i: number) => void) {
    const w = names.split(' ');
    this.at.forEach((s, i) => {
      if (w.includes(s.name)) f(s.bar * this.per, s.bars, s.name, i);
    });
  }

  start(name: string, nth = 0) {
    const s = this.at.filter(x => x.name === name)[nth];
    return (s?.bar ?? 0) * this.per;
  }
}
