/** The whole soundscape in one object: engine, tyres, air, up to 40 voices, wall echoes, reverb, radio, limiter. Runs
 *  the same in the AudioWorklet and in Node.
 *
 *  Signal flow:  car parts -> flight time (Doppler) -> head model \
 *                  voices    -> distance, air, occlusion -> head model -> world -> car shell (cabin view) -> door (menus, rewind) -> ear -> interface -> limiter
 *                  wall echoes, street reverb, beds, wind          /                                             radio -> /
 */
import { LOUD, ONCE, SOUNDS, SOUND_IDS, type SoundDef, type VoiceName } from '../catalogue';
import { BANK } from './nature';
import { Beds } from './beds';
import { Engine } from './engine';
import { F, FRAME, OP_SET, OP_SIZE, OP_START, OP_STOP, WHEEL, type Cmd, type Meter } from './protocol';
import { Air, Road } from './road';
import { Echoes, Limiter, Pan, Reverb, TAPS, airHz, falloff } from './space';
import {
  BLOCK,
  C_AIR,
  Glide,
  NOISE,
  NOISE_MASK,
  OnePole,
  SR,
  Svf,
  clamp,
  fin,
  lerp,
  lpc,
  pair,
  smooth,
  twin,
} from './util';
import type { Emitter, Voice } from './voice';
import { POOLS } from './voices';

/** Sound needs time to travel. The delay follows the distance, and that is all the Doppler effect is. */
class Flight {
  private b = new Float32Array(32768);
  private w = 0;
  private d = -1;
  private g = 1;

  block(x: Float32Array, out: Float32Array, n: number, dist: number) {
    const { b } = this,
      w0 = this.w,
      T = clamp((dist / C_AIR) * SR, 2, 32000);
    for (let i = 0; i < n; i++) b[(w0 + i) & 32767] = x[i];
    this.w = (w0 + n) & 32767;
    if (this.d < 0) this.d = T;
    let d0 = this.d,
      d1 = d0 + clamp((T - d0) * 0.22, -0.45 * n, 0.45 * n),
      g1 = 1;
    if (Math.abs(T - d0) > 1400) {
      g1 = 0;
      d1 = d0;
      if (this.g < 0.02) d0 = d1 = T;
    } // a camera cut fades instead of whistling
    const g0 = this.g;
    this.g += (g1 - g0) * 0.35;
    this.d = d1;
    const dd = (d1 - d0) / n,
      dg = (this.g - g0) / n;
    for (let i = 0; i < n; i++) {
      const p = w0 + i + 32768 - d0 - dd * i,
        j = p | 0,
        f = p - j;
      out[i] = (b[j & 32767] * (1 - f) + b[(j + 1) & 32767] * f) * (g0 + dg * i);
    }
  }
}

/** A position that arrives 60 times a second and is needed 375 times: runs on its velocity, blends corrections in. */
class Track {
  private o = new Float64Array(3);
  private p = new Float64Array(3);
  private v = new Float64Array(3);
  readonly at = new Float64Array(3);

  set(f: Float32Array, p: number, v: number, jump: boolean) {
    for (let k = 0; k < 3; k++) {
      const n = fin(f[p + k]);
      this.o[k] = jump ? 0 : clamp(this.at[k] - n, -30, 30);
      this.p[k] = n;
      this.v[k] = clamp(fin(f[v + k]), -400, 400);
    }
  }

  step(dt: number) {
    for (let k = 0; k < 3; k++) {
      this.p[k] += this.v[k] * dt;
      this.o[k] *= 0.88;
      this.at[k] = this.p[k] + this.o[k];
    }
  }
}

interface Slot {
  v: Voice;
  pan: Pan;
  e: Emitter | null;
  g: number;
}

const RING = 1 << 18;

/** Stereo music that a worker keeps a few seconds ahead. */
export class Stream {
  private l = new Float32Array(RING);
  private r = new Float32Array(RING);
  private w = 0;
  private rd = 0;
  private g = 0;
  private swish = 0;
  private wait = 0;
  private bp = new Svf(1800, 1.2);
  private t = new Float32Array(BLOCK);
  dropped = 0;

  get fill() {
    return this.w - this.rd;
  }

  push(l: Float32Array, r: Float32Array) {
    if (this.fill + l.length > RING) return;
    for (let i = 0; i < l.length; i++) {
      this.l[(this.w + i) & (RING - 1)] = l[i];
      this.r[(this.w + i) & (RING - 1)] = r[i];
    }
    this.w += l.length;
  }

  /** retune: forget what is queued, cover the gap with the breath of an empty frequency */
  flush(swish = true) {
    this.fadeL = this.fadeR = 0;
    this.rd = this.w;
    this.g = 0;
    this.swish = swish ? 1 : 0;
    this.wait = 2400;
  }

  private fadeL = 0;
  private fadeR = 0;

  block(L: Float32Array, R: Float32Array, n: number, gain: number) {
    const { l, r, t } = this,
      ok = this.fill >= n + 64 && (this.wait -= n) <= 0,
      g0 = this.g;
    if (!ok && g0 > 0.01 && this.wait <= 0) this.dropped++;
    this.g += ((ok ? 1 : 0) - g0) * (ok ? 0.04 : 0.5);
    const dg = (this.g - g0) / n;
    if (ok) {
      for (let i = 0; i < n; i++) {
        const p = (this.rd + i) & (RING - 1),
          g = (g0 + dg * i) * gain;
        this.fadeL = l[p];
        this.fadeR = r[p];
        L[i] += this.fadeL * g;
        R[i] += this.fadeR * g;
      }
      this.rd += n;
    } else if (g0 > 1e-3)
      for (let i = 0; i < n; i++) {
        const g = Math.max(0, g0 + dg * i) * gain;
        L[i] += this.fadeL * g;
        R[i] += this.fadeR * g;
      }
    if (this.swish > 0.01) {
      const s = this.swish;
      this.swish -= n / SR / 0.42;
      const nz = (this.w + this.rd + ((s * 4e4) | 0)) & NOISE_MASK;
      for (let i = 0; i < n; i++) t[i] = NOISE[(nz + i) & NOISE_MASK];
      this.bp.set(700 + 3600 * Math.abs(s - 0.4), 1.6);
      this.bp.block(t, t, n, 1, 0.16 * gain * smooth(0, 0.15, s) * (1 - this.g));
      for (let i = 0; i < n; i++) {
        L[i] += t[i];
        R[i] += t[i] * 0.9;
      }
    }
  }
}

/** What brings each part of the car to the loudness of the exhaust (-14.5 LUFS) at its reference point: exhaust and
 *  gears at 9000 rpm under full load, the intake at 7500 rpm where it is loudest, rolling noise at 100 km/h on asphalt,
 *  a full slide, wind at 200 km/h, echoes and reverb of a 20 m street. [outside, in the cabin]. Measured by `node
 *  tools/audio/render.mjs levels`. */
export const K = {
  exhaust: [0.229, 0.242],
  intake: [0.396, 0.398],
  gears: [0.68, 0.765],
  roll: [0.75, 1.43],
  slip: [0.24, 0.45],
  wind: [1.14, 1.14],
  echo: [2.85, 2.85],
};

type Part = keyof typeof K;

const PARTS = [
  'master',
  'exhaust',
  'intake',
  'gears',
  'roll',
  'slip',
  'wind',
  'echo',
  'hits',
  'city',
  'radio',
  'ui',
  'inside',
  'behind',
  'warp',
] as const;

/** most loops at once; loudness of every sound as an amplitude */
const CAP = 16,
  AMP = SOUND_IDS.map(id => Math.pow(10, (LOUD[id] ?? -26) / 20));

const GROUPS: Record<string, string> = {
  engine: 'exhaust intake gears',
  road: 'roll slip',
  mycar: 'exhaust intake gears roll slip wind echo',
  world: 'exhaust intake gears roll slip wind echo voices beds',
};

export class Mixer {
  readonly engine = new Engine();
  readonly road = new Road();
  readonly air = new Air();
  readonly beds = new Beds();
  readonly echoes = new Echoes();
  readonly verb = new Reverb();
  readonly lim = new Limiter();
  readonly radio = new Stream();
  private f = new Float32Array(FRAME);
  private slots = new Map<VoiceName, Slot[]>();
  private all: Slot[] = [];
  private em = new Map<number, Emitter>();
  private since = 0;
  private gap = 0.0167;
  private rpm1 = 0;
  private drpm = 0;
  private cutN = -1;
  private tick = 0;
  private only: Set<string> | null = null;
  private ear = new Track();
  private tail = new Track();
  private itk = new Track();
  private hub = new Track();
  private fe = new Flight();
  private fi = new Flight();
  private fl = new Flight();
  private fr = new Flight();
  private pe = new Pan();
  private pi = new Pan();
  private pl = new Pan();
  private pr = new Pan();
  private pm = new Pan();
  private a = Array.from({ length: 10 }, () => new Float32Array(BLOCK));

  private g = Object.fromEntries(PARTS.map(k => [k, new Glide(k === 'warp' ? 1 : 0, 0.04)])) as Record<
    (typeof PARTS)[number],
    Glide
  >;

  private alive = new Glide(0, 0.12);
  private airV = new Glide(0, 0.05);
  private exLp = new OnePole(9000);
  private cabX = new Svf(1200, 0.8);
  private boom = new Svf(112, 1.7);
  private cabI = new Svf(4200, 0.75);
  private cabR = [new Svf(900, 0.7), new Svf(900, 0.7)];
  private cabS = new OnePole(2500);
  private shell = [new Svf(20000, 0.6), new Svf(20000, 0.6)];
  private door = [new Svf(20000, 0.6), new Svf(20000, 0.6)];
  private dial = [new Svf(20000, 0.6), new Svf(20000, 0.6)];
  private doorHz = 20000;
  private dialHz = 20000;
  private uiVerb = new Reverb();
  private uiTail = 0;
  private peak = 0;
  private seed = 1;
  private level = 0.02;
  private hx = 0;
  private lift = 1;
  private pitch = 1;

  constructor() {
    for (const k of Object.keys(POOLS) as VoiceName[]) {
      const [make, c] = POOLS[k],
        s: Slot[] = Array.from({ length: c }, () => ({ v: make(), pan: new Pan(), e: null, g: 0 }));
      this.slots.set(k, s);
      this.all.push(...s);
    }
    this.uiVerb.rt = 1.5;
    this.uiVerb.damp = 5200;
    this.uiVerb.wet = 0.5;
  }

  /** lab and tests: names of the parts to hear alone, '' = everything */
  set solo(s: string) {
    const q = s
      .split(' ')
      .filter(Boolean)
      .flatMap(k => (GROUPS[k] ?? k).split(' '));
    this.only = q.length ? new Set(q) : null;
  }

  private hear(k: string) {
    return !this.only || this.only.has(k);
  }

  // ------------------------------------------------------------------ input from the game
  frame(f: Float32Array) {
    if (f.length !== FRAME) return;
    const jump = f[F.cut] !== this.cutN;
    this.cutN = f[F.cut];
    this.gap = clamp(this.since, 0.004, 0.05);
    this.since = 0;
    const r = fin(f[F.rpm]);
    this.drpm = jump ? 0 : clamp((r - this.rpm1) / this.gap, -30000, 30000);
    this.rpm1 = r;
    this.f.set(f);
    this.ear.set(f, F.ear, F.earV, jump);
    this.tail.set(f, F.tail, F.carV, jump);
    this.itk.set(f, F.intakeAt, F.carV, jump);
    this.hub.set(f, F.hub, F.carV, jump);
    if (jump) for (const s of this.all) s.pan.fresh = true;
    const { road, engine: e } = this;
    for (let w = 0; w < 4; w++) {
      const o = F.wheels + w * WHEEL.n,
        q = road.wheels[w];
      q.tag = clamp(f[o] | 0, 0, 11);
      q.load = fin(f[o + 1]);
      q.s = clamp(fin(f[o + 2]), 0, 12);
      q.vs = clamp(fin(f[o + 3]), 0, 60);
      q.spin = clamp(fin(f[o + 4]), -3, 3);
      q.contact = f[o + 5];
      q.temp = clamp(fin(f[o + 6], 60), 0, 200);
    }
    road.v = f[F.v];
    road.wet = clamp(fin(f[F.wet]));
    road.snow = clamp(fin(f[F.snow]));
    road.deck = f[F.deck];
    road.brake = clamp(fin(f[F.brake]));
    e.redline = fin(f[F.redline], 9000) || 9000;
    e.thrT = f[F.throttle];
    e.torque = clamp(fin(f[F.torque]), -1, 1);
    e.gear = f[F.gear];
    e.v = Math.abs(fin(f[F.v]));
    e.on = f[F.on] > 0.5;
    e.flap = f[F.flap];
    this.air.yaw = f[F.airYaw];
    this.air.draft = clamp(fin(f[F.draft]));
    this.air.drs = clamp(fin(f[F.drs]));
    const { to } = this.echoes;
    for (let k = 0; k < TAPS; k++) {
      const o = F.echoes + k * 4;
      to.d[k] = f[o] * SR;
      to.g[k] = f[o + 1];
      to.pan[k] = clamp(fin(f[o + 2]), -1, 1);
      to.a[k] = lpc(clamp(fin(f[o + 3], 3000), 200, 16000));
    }
    this.verb.rt = f[F.rt];
    this.verb.damp = fin(f[F.damp], 3000);
    this.verb.wet = f[F.wetness];
    this.beds.rain = clamp(fin(f[F.rain]));
    this.beds.open = clamp(fin(f[F.open]));
    this.beds.city = clamp(fin(f[F.hum]), 0, 2);
    this.beds.snow = this.road.snow;
  }

  ops(a: Float32Array) {
    for (let o = 0; o + OP_SIZE <= a.length; o += OP_SIZE) {
      const op = a[o],
        h = a[o + 1];
      let e = this.em.get(h);
      if (op === OP_STOP) {
        if (e) e.stop = true;
        continue;
      }
      if (op === OP_START) {
        e = {
          h,
          kind: a[o + 2] | 0,
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          gain: 1,
          rate: 1,
          p: new Float64Array(4),
          occ: 0,
          hid: 0,
          loop: ((a[o + 3] | 0) & 1) > 0,
          pos: ((a[o + 3] | 0) & 2) > 0,
          stop: false,
          age: 0,
          seed: (this.seed = (Math.imul(this.seed, 1103515245) + 12345) | 0),
          dop: 1,
          voice: null,
          score: 0,
          fade: 1,
        };
        if (!SOUNDS[SOUND_IDS[e.kind]] || this.em.size > 400) continue;
        this.em.set(h, e);
      }
      if (!e || (op !== OP_START && op !== OP_SET)) continue;
      // keep moving smoothly: remember how far the running position is from the new report. A loop may get its place
      // only later.
      const placed = ((a[o + 3] | 0) & 2) > 0;
      if (op === OP_SET && !e.pos) e.pos = placed;
      else if (op === OP_SET) {
        const s = this.off.get(e) ?? this.off.set(e, new Float64Array(3)).get(e)!;
        const dx = e.x + s[0] - a[o + 4],
          dy = e.y + s[1] - a[o + 5],
          dz = e.z + s[2] - a[o + 6];
        if (dx * dx + dy * dy + dz * dz < 900) {
          s[0] = dx;
          s[1] = dy;
          s[2] = dz;
        } else s.fill(0);
      }
      e.x = fin(a[o + 4]);
      e.y = fin(a[o + 5]);
      e.z = fin(a[o + 6]);
      e.vx = fin(a[o + 7]);
      e.vy = fin(a[o + 8]);
      e.vz = fin(a[o + 9]);
      e.gain = clamp(fin(a[o + 10]), 0, 8);
      e.rate = clamp(fin(a[o + 11], 1), 0.2, 4);
      for (let k = 0; k < 4; k++) {
        const v = a[o + 12 + k];
        if (v === v) e.p[k] = v;
      }
      e.hid = clamp(fin(a[o + 16]));
      if (!e.voice) e.occ = e.hid;
    }
    this.tick = 0;
  }

  private off = new WeakMap<Emitter, Float64Array>();
  /** somebody hears the car: in the menus and with its slider at zero it is not worked out, and then no knocks may pile
   *  up for later */
  private heard = true;

  cmd(c: Cmd) {
    const { engine: e, road } = this;
    if (!this.heard && (c.t === 'bang' || c.t === 'hit' || c.t === 'clack' || c.t === 'water')) return;
    switch (c.t) {
      case 'shift':
        e.shift(c.from, c.to, c.load);
        break;
      case 'bang':
        e.bang(c.a);
        break;
      case 'limit':
        e.limiter();
        break;
      case 'start':
        e.start(c.cold);
        break;
      case 'hit':
        road.hit(c.a);
        break;
      case 'clack':
        road.clack(c.a);
        break;
      case 'water':
        road.water(c.a);
        break;
      case 'tune':
        this.radio.flush();
        break;
      case 'talk':
        BANK.talk = c.data;
    }
  }

  meter(): Meter {
    let v = 0;
    for (const s of this.all) if (s.e) v++;
    const m = {
      voices: v,
      emitters: this.em.size,
      limiter: this.lim.gain,
      peak: this.peak,
      radio: this.radio.fill / SR,
      dropped: this.radio.dropped,
    };
    this.peak = 0;
    return m;
  }

  // ------------------------------------------------------------------ voices
  /** off: play sources that nobody would hear under the rest, too (tests) */
  masked = true;

  /** Hand the few synthesisers of each kind to the loudest sources. Sources that have one keep it unless clearly
   *  beaten, and every change is faded. What is 30 dB below everything else gets none, and no more than CAP loops sound
   *  at once. */
  private assign() {
    const [ex, ey, ez] = this.ear.at,
      floor = this.masked && !this.only ? 0.03 * Math.sqrt(this.level) : 0;
    let count = 0,
      weak: Emitter | null = null;
    for (const [h, e] of this.em) {
      const d = SOUNDS[SOUND_IDS[e.kind]];
      if (e.stop && !e.voice) {
        this.em.delete(h);
        continue;
      }
      const r = e.pos ? Math.hypot(e.x - ex, e.y - ey, e.z - ez) : 0,
        g = e.pos ? falloff(r, d.ref, d.max) : 1;
      if (!e.loop && !e.voice && (e.age > 0.3 || (g === 0 && e.age > 0.05))) {
        this.em.delete(h);
        continue;
      }
      e.score = e.stop
        ? 0
        : g *
          Math.max(0.02, e.gain) *
          AMP[e.kind] *
          d.prio *
          (e.voice ? 1.35 : 1) *
          (e.loop ? 1 : 2 / (1 + e.age)) *
          (1 - 0.7 * e.occ);
      if (e.voice && e.loop) {
        if (e.score < floor * 0.7) e.fade = 0;
        if (e.fade) {
          count++;
          if (!weak || e.score < weak.score) weak = e;
        }
      }
    }
    for (const [k, slots] of this.slots) {
      let best: Emitter | null = null;
      for (const e of this.em.values())
        if (
          !e.voice &&
          e.score > 1e-5 &&
          (e.score > floor || !e.loop) &&
          SOUNDS[SOUND_IDS[e.kind]].v === k &&
          (!best || e.score > best.score)
        )
          best = e;
      if (!best) continue;
      let free: Slot | null = null,
        low: Slot | null = null;
      for (const s of slots) {
        if (!s.e) free ??= s;
        else if (!low || s.e.score < low.e!.score) low = s;
      }
      if (free && best.loop && count >= CAP) {
        if (weak && weak.score * 1.2 < best.score) {
          weak.fade = 0;
          weak = null;
          count--;
        }
      } else if (free) {
        if (best.loop) count++;
        free.e = best;
        best.voice = free.v;
        best.fade = 1;
        free.g = best.loop || ONCE[k] ? 0 : 1;
        free.pan.reset();
        free.v.begin(best);
        this.tick = Math.min(this.tick, 1);
      } else if (low && low.e!.score < best.score) low.e!.fade = 0;
    }
  }

  private voices(
    n: number,
    wL: Float32Array,
    wR: Float32Array,
    uL: Float32Array,
    send: Float32Array,
    dt: number,
    city: number,
    hits: number,
    warp: number,
  ) {
    const t = this.a[0],
      { only } = this,
      [ex, ey, ez] = this.ear.at,
      f = this.f,
      rx = f[F.right],
      ry = f[F.right + 1],
      rz = f[F.right + 2],
      ux = f[F.up],
      uy = f[F.up + 1],
      uz = f[F.up + 2],
      fx = f[F.fwd],
      fy = f[F.fwd + 1],
      fz = f[F.fwd + 2],
      evx = f[F.earV],
      evy = f[F.earV + 1],
      evz = f[F.earV + 2];
    for (const s of this.all) {
      const e = s.e;
      if (!e) continue;
      const id = SOUND_IDS[e.kind],
        d: SoundDef = SOUNDS[id];
      e.age += dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      const o = this.off.get(e);
      if (o) {
        o[0] *= 0.86;
        o[1] *= 0.86;
        o[2] *= 0.86;
      }
      let px = 0,
        py = 0,
        pz = 0,
        r = 0,
        fo = 1;
      const own = d.bus === 'ui' ? 1 : d.bus === 'car' ? hits : city,
        end = e.loop ? 0 : (ONCE[d.v] ?? 0),
        base = d.g * e.gain * own * (end ? clamp(end - e.age) : 1);
      if (e.pos) {
        px = e.x + (o ? o[0] : 0) - ex;
        py = e.y + (o ? o[1] : 0) - ey;
        pz = e.z + (o ? o[2] : 0) - ez;
        r = Math.sqrt(px * px + py * py + pz * pz) + 1e-3;
        const vr = ((e.vx - evx) * px + (e.vy - evy) * py + (e.vz - evz) * pz) / r;
        e.dop += ((C_AIR / (C_AIR + clamp(vr, -110, 110))) * warp - e.dop) * 0.3;
        fo = falloff(r, d.ref, d.max);
      } else e.dop = d.bus === 'ui' ? 1 : warp;
      const g = base * fo;
      const live =
        s.v.render(t, n, e) && !(end && e.age >= end) && !(e.stop && !(d.v === 'horn' && s.g > 0.5 && e.p[1] === 0));
      if (e.stop || !live || e.fade === 0) {
        s.g -= n / (0.045 * SR);
      } else if (s.g < 1) s.g = Math.min(1, s.g + n / (0.03 * SR));
      const done = !live && !e.stop && e.fade !== 0 ? true : s.g <= 0;
      const gain = done && !live && e.fade !== 0 && !e.stop ? g : g * clamp(s.g);
      if (only && !only.has(id) && !only.has('voices')) {
        if (done) this.free(s, live);
        continue;
      }
      if (d.bus === 'ui') {
        for (let i = 0; i < n; i++) uL[i] += t[i] * gain;
      } else if (!e.pos) {
        for (let i = 0; i < n; i++) {
          const y = t[i] * gain;
          wL[i] += y;
          wR[i] += y;
          send[i] += y * d.send;
        }
      } else {
        e.occ += (e.hid - e.occ) * 0.015; // a corner is a soft edge for sound: it takes a car's length to get behind it
        const q = gain * (1 - 0.62 * e.occ),
          X = px * rx + py * ry + pz * rz,
          Y = px * ux + py * uy + pz * uz,
          Z = -(px * fx + py * fy + pz * fz);
        s.pan.block(t, wL, wR, n, X, Y, Z, q, Math.min(airHz(r), 20000 * Math.pow(0.0375, e.occ)));
        // a street answers to the power of the source, much less to how far away we stand
        const w = d.send * 0.42 * base * Math.sqrt(fo) * clamp(s.g) * (1 - 0.4 * e.occ);
        for (let i = 0; i < n; i++) send[i] += t[i] * w;
      }
      if (done) this.free(s, live);
    }
  }

  private free(s: Slot, live: boolean) {
    const e = s.e!;
    e.voice = null;
    s.e = null;
    s.g = 0;
    if (e.stop || (!e.loop && !live) || !e.loop) this.em.delete(e.h);
  }

  // ------------------------------------------------------------------ one block
  process(L: Float32Array, R: Float32Array, n = BLOCK) {
    const { f, g, a, engine: E, road, air, beds } = this,
      dt = n / SR;
    this.since += dt;
    for (const t of [this.ear, this.tail, this.itk, this.hub]) t.step(dt);
    if (--this.tick <= 0) {
      this.tick = 5;
      this.assign();
    }
    // no picture for a while means the game is busy loading: the world fades instead of holding one note
    const alive = this.alive.to(this.since < 0.45 ? 1 : 0),
      G = (k: (typeof PARTS)[number]) => g[k].to(f[F[k]]),
      inside = clamp(G('inside')),
      out = 1 - inside,
      warp = clamp(G('warp'), 0.2, 1.5),
      level = (k: Part) => G(k) * alive * (this.hear(k) ? 1 : 0);
    const gx = level('exhaust'),
      gi = level('intake'),
      gm = level('gears'),
      gr = level('roll'),
      gs = level('slip'),
      gw = level('wind'),
      ge = level('echo'),
      gC = G('city') * alive,
      gH = G('hits') * alive;
    const wL = a[1].fill(0),
      wR = a[2].fill(0),
      cL = a[3].fill(0),
      cR = a[4].fill(0),
      send = a[5].fill(0),
      ui = a[6].fill(0),
      car = a[7].fill(0),
      t = a[8],
      u = a[9];
    // ---- the car: rpm runs on its trend between two pictures
    E.rpmT = (this.rpm1 + this.drpm * Math.min(this.since, this.gap) * 0.85) * warp;
    if ((this.heard = gx + gi + gm + gr + gs + ge > 1e-4)) {
      E.process(n);
      road.process(n);
    }
    const e = this.ear.at,
      place = (q: Track, side = 0) => {
        const x = q.at[0] - e[0] - f[F.carF + 2] * side,
          y = q.at[1] - e[1],
          z = q.at[2] - e[2] + f[F.carF] * side;
        this.X = x * f[F.right] + y * f[F.right + 1] + z * f[F.right + 2];
        this.Y = x * f[F.up] + y * f[F.up + 1] + z * f[F.up + 2];
        this.Z = -(x * f[F.fwd] + y * f[F.fwd + 1] + z * f[F.fwd + 2]);
        return Math.sqrt(x * x + y * y + z * z);
      };
    const rh = place(this.hub),
      near = 6 / Math.max(6, rh);
    if (gx + gi + gm > 1e-4) {
      if (out > 0.001) {
        // the pipes point backwards: duller from the side and 6 dB softer from the front. Distance counts only beyond
        // the reach of a camera boom, inside it the mix table rules.
        const re = place(this.tail),
          face = clamp(((e[0] - this.tail.at[0]) * -f[F.carF] + (e[2] - this.tail.at[2]) * -f[F.carF + 2]) / re, -1, 1);
        this.exLp.set(lerp(2600, 15000, smooth(-0.6, 0.6, face)));
        this.exLp.block(E.exh, t, n);
        this.fe.block(t, u, n, re);
        this.pe.block(
          u,
          wL,
          wR,
          n,
          this.X,
          this.Y,
          this.Z,
          (gx * K.exhaust[0] * out * (0.75 + 0.25 * face) * 6) / Math.max(6, re),
          airHz(re),
        );
        const ri = place(this.itk),
          q1 = gi * K.intake[0],
          q2 = gm * K.gears[0];
        for (let i = 0; i < n; i++) t[i] = E.itk[i] * q1 + E.mech[i] * q2;
        this.fi.block(t, u, n, ri);
        this.pi.block(u, wL, wR, n, this.X, this.Y, this.Z, (out * 6) / Math.max(6, ri), airHz(ri));
      }
      if (inside > 0.001) {
        // structure and rear screen: dull exhaust, a boom the cabin itself makes, bright intake, whine
        const q0 = gx * K.exhaust[1] * inside,
          q1 = gi * K.intake[1] * inside,
          q2 = gm * K.gears[1] * inside;
        pair(this.cabX, E.exh, 0, q0, this.boom, E.exh, 1, 0.8 * q0, t, n);
        this.cabI.block(E.itk, u, n, 0, q1);
        for (let i = 0; i < n; i++) t[i] += u[i] + E.mech[i] * q2;
        this.pm.block(t, cL, cR, n, 0.05, 0.1, 1.4, 1, 14000);
      }
    }
    if (gr + gs > 1e-4) {
      const q0 = gr * K.roll[0],
        q1 = gs * K.slip[0];
      for (let s = 0; s < 2; s++) {
        // left and right wheels are two places
        const src = s ? road.R : road.L,
          r = place(this.hub, s ? 0.75 : -0.75);
        if (out > 0.001) {
          for (let i = 0; i < n; i++) t[i] = src[i] * q0 + road.slip[i] * q1;
          (s ? this.fr : this.fl).block(t, u, n, r);
          (s ? this.pr : this.pl).block(u, wL, wR, n, this.X, this.Y, this.Z, (out * 6) / Math.max(6, r), airHz(r));
        }
        if (inside > 0.001) {
          this.cabR[s].block(src, t, n, 0, gr * K.roll[1] * inside);
          const [A, B] = s ? [cR, cL] : [cL, cR];
          for (let i = 0; i < n; i++) {
            A[i] += t[i];
            B[i] += t[i] * 0.45;
          }
        }
      }
      if (inside > 0.001) {
        this.cabS.block(road.slip, t, n);
        const q = gs * K.slip[1] * inside;
        for (let i = 0; i < n; i++) {
          cL[i] += t[i] * q;
          cR[i] += t[i] * q;
        }
      }
      // rumble fills the cabin; a single blow is only a little stronger inside than behind the car, or a pothole would
      // hit the limiter
      const b0 = gr * K.roll[1] * inside * 2,
        b1 = gr * K.roll[0] * out * 0.65 * near;
      for (let i = 0; i < n; i++) {
        const b = road.body[i],
          h = road.blow[i],
          x = (b + h * 0.2) * b0,
          y = (b + h) * b1;
        cL[i] += x;
        cR[i] += x;
        wL[i] += y;
        wR[i] += y;
      }
    }
    if (gw > 1e-4) {
      air.v = this.airV.to(f[F.airV]);
      air.process(n);
      const q = gw * (K.wind[0] * out * near * near + K.wind[1] * inside);
      for (let i = 0; i < n; i++) {
        const l = air.L[i] * q,
          r = air.R[i] * q;
        cL[i] += l + r * 0.2;
        cR[i] += r + l * 0.2;
      }
    }
    // ---- the city
    this.voices(n, wL, wR, ui, send, dt, gC, gH, warp);
    if (this.hear('beds')) {
      beds.process(n);
      for (let i = 0; i < n; i++) {
        wL[i] += beds.L[i] * gC;
        wR[i] += beds.R[i] * gC;
        const r = beds.roof[i] * gC;
        cL[i] += r * inside * 2;
        cR[i] += r * inside * 2;
      }
    }
    // ---- what the walls and the street give back. The car sends as much as the chase camera hears, whatever the view.
    if (ge > 1e-4) {
      const x0 = 0.9 * K.exhaust[0] * ge * K.echo[0],
        x1 = 0.35 * K.intake[0] * ge * K.echo[0],
        x2 = 0.7 * K.slip[0] * ge * K.echo[0],
        x3 = 0.12 * K.roll[0] * ge * K.echo[0];
      for (let i = 0; i < n; i++) {
        const y = E.exh[i] * x0 + E.itk[i] * x1 + road.slip[i] * x2 + (road.L[i] + road.R[i]) * x3;
        car[i] = y;
        send[i] += y * 0.16;
      }
    }
    this.echoes.block(car, wL, wR, n, send);
    this.verb.block(send, wL, wR, n);
    // ---- car shell, door, ear
    if (inside > 0.002) both(this.shell, lerp(20000, 1500, Math.sqrt(inside)), wL, wR, n);
    const back = G('behind');
    for (let i = 0; i < n; i++) {
      wL[i] = (wL[i] + cL[i]) * back;
      wR[i] = (wR[i] + cR[i]) * back;
    }
    this.doorHz = shut(this.door, this.doorHz, f[F.door], wL, wR, n);
    if (this.hear('radio')) {
      const q = G('radio');
      if (f[F.dial] < 19000 || this.dialHz < 19000) {
        t.fill(0, 0, n);
        u.fill(0, 0, n);
        this.radio.block(t, u, n, q);
        this.dialHz = shut(this.dial, this.dialHz, f[F.dial], t, u, n);
        for (let i = 0; i < n; i++) {
          wL[i] += t[i];
          wR[i] += u[i];
        }
      } else this.radio.block(wL, wR, n, q);
    }
    if (!this.only) this.adapt(wL, wR, n);
    const gU = G('ui'),
      gM = G('master');
    let up = 0;
    for (let i = 0; i < n; i++) {
      const v = ui[i] * gU;
      ui[i] = v;
      up += v * v;
      wL[i] += v * 0.8;
      wR[i] += v * 0.8;
    }
    this.uiTail = up > 1e-9 ? 1.6 : this.uiTail - dt;
    if (this.uiTail > 0) this.uiVerb.block(ui, wL, wR, n);
    let pk = this.peak;
    for (let i = 0; i < n; i++) {
      L[i] = wL[i] * gM;
      R[i] = wR[i] * gM;
      pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
    }
    this.peak = pk;
    this.lim.block(L, R, n);
  }

  private X = 0;
  private Y = 0;
  private Z = 0;

  /** The ear gets used to loud and to quiet: over a second or two a cruise comes up by about 3 dB against full
   *  throttle, so both sit where they should (-16 and -12 LUFS). */
  private adapt(l: Float32Array, r: Float32Array, n: number) {
    let e = 0,
      h = this.hx;
    for (let i = 0; i < n; i++) {
      const m = l[i] + r[i];
      h += (m - h) * 0.02;
      e += (m - h) * (m - h);
    }
    this.hx = fin(h);
    e /= 4 * n;
    this.level += (e - this.level) * (e > this.level ? 0.0036 : 0.0018);
    const g0 = this.lift,
      g1 = clamp(Math.pow(0.037 / Math.max(this.level, 1e-6), 0.2), 1, 1.45),
      dg = (g1 - g0) / n;
    this.lift = g1;
    for (let i = 0; i < n; i++) {
      const g = g0 + dg * i;
      l[i] *= g;
      r[i] *= g;
    }
  }
}

/** a door that opens and closes in steps too small to hear; nothing to do while it stands open. Returns where it is
 *  now. */
function shut(d: Svf[], hz: number, want: number, L: Float32Array, R: Float32Array, n: number) {
  const to = clamp(fin(want, 20000) || 20000, 200, 20000),
    v = hz * Math.pow(to / hz, 0.045);
  if (v > 19000 && to > 19000) return 20000;
  both(d, v, L, R, n);
  return v;
}

/** low-pass on left and right in place */
function both(d: Svf[], hz: number, L: Float32Array, R: Float32Array, n: number) {
  d[0].set(hz, 0.62);
  d[1].set(hz, 0.62);
  twin(d[0], L, L, d[1], R, R, n, 0);
}
