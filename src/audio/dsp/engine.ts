/** The 4.0 litre flat six as a small gas-dynamics model, not a set of oscillators.
 *
 *  Every cylinder integrates its own pressure while its valves are open (orifice flow, piston motion). Exhaust flow
 *  launches pressure waves into six primary pipes, three join per bank, each bank pipe steepens loud waves the way hot
 *  gas does (that is the hard edge under load), both banks meet in one silencer with a bypass flap and leave through
 *  the twin centre pipes. On the intake side the same cylinders suck on six runners with individual throttles, two
 *  plenum halves and two air ducts. Formants, half orders, burble on the overrun (closed throttle: the cylinder is
 *  below atmospheric when the valve opens, so the wave is a suction pulse) and the change of tone with load all fall
 *  out of the gas motion.
 *
 *  Units: pressure in bar, flow as (flow x pipe impedance) in bar, volume in cylinder displacements, crank phase in
 *  turns of 720 degrees. Outputs: exh (tail pipe), itk (air ducts), mech (block, valve gear, gearbox), already
 *  compressed for the mix. */
import { BLOCK, NOISE, NOISE_MASK, Modes, Rand, SR, Svf, clamp, fin, lpc, sint, smooth } from './util';

const SUB = 32;

/** valve timing in turns of the 720 degree cycle, 0 = firing dead centre */
const EVO = 128 / 720,
  EVC = 372 / 720,
  IVO = 346 / 720,
  IVC = 598 / 720,
  KEX = 1 / (EVC - EVO),
  KIN = 1 / (IVC - IVO);

/** compression volume for 13.3:1 and rod ratio term */
const VC = 1 / 12.3,
  ROD = 0.155;

/** flow capacity of the valves and pressure drop per unit of outflow, from bore 102, stroke 81.5, valve sizes and gas
 *  temperatures */
const GE = 1.1,
  KE = 0.08,
  GI = 1.25,
  KI = 0.0223;

/** pipe lengths as delays in samples, all in firing order (even = left bank): primaries 0.25 m out and 0.4 m back
 *  including the port, runners 0.30 m at 345 m/s */
const LP = [20, 21, 19, 21, 20, 19],
  LQ = 33,
  LR = [42, 43, 41, 44, 42, 40];

/** bank pipes 0.50 and 0.61 m at 530 m/s, each in two pieces; silencer 0.24 m, bypass 0.18 m, tail pipe 0.1 m, air
 *  ducts 0.59 and 0.65 m. The halves of the intake breathe in turns, 1.5 times per revolution: the more alike the two
 *  ducts are, the more of that cancels out and leaves the firing order in front. */
const LB = [22, 27, 23, 28],
  L_CH = 22,
  L_BP = 16,
  L_T = 9,
  LD = [82, 90];

/** no two cylinders fire exactly 120 degrees apart (degrees of crank, firing order 1 6 2 4 3 5): this is where orders
 *  0.5, 1, 2 and 2.5 come from */
const LATE = [0, 3.6, 2.9, 1.4, -2.4, -1.9].map(d => d / 720);
/** hiss of the jet at the tail pipe, share of the flow: puts the noise between the orders about 32 dB under order 3 */
const JET = 0.7;

/** loud, hot waves run ahead: samples per bar in a bank pipe. Then the losses as one-pole filters: pipe walls,
 *  catalyst, open end, radiation, colour of the hiss; the same for the mouths of the air ducts */
const STEEP = 24,
  VIS = 0.64,
  K_CAT = lpc(7000),
  K_END = lpc(2100),
  K_RAD = lpc(480),
  K_JET = lpc(1700),
  K_DUCT = lpc(1500),
  K_AIR = lpc(700);

/** compression of exhaust, intake, mechanics: rms at 9000 rpm and full load (for the intake: at its resonance),
 *  exponent, quietest level it still lifts */
const PRESS = [
  [0.52, -0.46, 0.004],
  [0.3, -0.46, 0.0015],
  [0.21, -0.4, 0.003],
];

const Y_C = 2.4,
  Y_CH = 8.75,
  Y_T = 2.86,
  Y_D = 3.6,
  C_PL = 0.0036;

/** teeth on the input side of each gear pair (0 = reverse) and on the final drive wheel (estimates, car-dynamics.md
 *  11.5) */
const TEETH = [18, 12, 21, 25, 32, 28, 31, 34],
  FINAL = 47 / (2 * Math.PI * 0.363);

/** Read a pipe the way a finite-amplitude wave travels: pressure p arrives (gamma+1)/(2 gamma) p earlier. k = samples
 *  of advance per bar. Split over several short pipes this steepens loud pulses into near shocks without folding over.
 */
function ahead(b: Float32Array, base: number, w: number, d: number, k: number) {
  let e = d - k * b[base + ((w - d) & 127)];
  if (e < 3) e = 3;
  else if (e > d + 24) e = d + 24;
  const j = e | 0,
    f = e - j;
  return b[base + ((w - j) & 127)] * (1 - f) + b[base + ((w - j - 1) & 127)] * f;
}

/** Flow through a valve of capacity g, from a cylinder at pressure p into a pipe whose returning wave holds its end at
 *  `back`: orifice, choked at large ratios, limited by what the pipe takes. k = how much the pressure drops per unit of
 *  flow in half a time step: with it the flow answers to the middle of the step, and the step stays stable. */
function valve(p: number, back: number, g: number, k: number) {
  const x = p - back,
    ax = Math.abs(x),
    up = Math.max(p, back);
  if (ax >= 0.47 * up) {
    const c = g * 0.617 * up;
    return (c * x) / (ax + c * (1 + k));
  }
  const a = ax + 0.012,
    c = g * 0.9 * Math.sqrt(up * a);
  return (c * x) / (a + c * (1 + k));
}

export class Engine {
  readonly exh = new Float32Array(BLOCK);
  readonly itk = new Float32Array(BLOCK);
  readonly mech = new Float32Array(BLOCK);
  // ---- controls, written once per block by the mixer
  rpmT = 0;
  thrT = 0;
  redline = 9000;
  gear = 1;
  /** -1..1 how much torque the gearbox carries */
  torque = 0;
  /** road speed, m/s */
  v = 0;
  on = true;
  /** 0 closed .. 1 open exhaust flap, <0 = automatic */
  flap = -1;
  // ---- state others may read
  rpm = 0;
  /** exhaust gas temperature proxy 0..1: hot pipes crackle more */
  heat = 0;
  cut = false;
  starting = -1;
  private r1 = 0;
  private thr = 0;
  private ph = 0;
  private sway = 0;
  private rnd = new Rand(911);
  private P = new Float64Array(6).fill(1);
  private V = new Float64Array(6).fill(1);
  private open = new Uint8Array(6);
  private trap = new Float64Array(6).fill(0.4);
  private bias = new Float64Array(6);
  private slow = new Float64Array(6);
  private cutLeft = 0;
  private crack = 0;
  private blip = 0;
  private lift = 0;
  private lastThr = 0;
  private limT = 0;
  private hunt = 0;
  private hot = 0;
  private burst = 0;
  private brapp = new Svf(410, 1.1);
  private over = 0;
  private jit = new Float64Array(6);
  private pf = new Float32Array(6 * 128);
  private pb = new Float32Array(6 * 128);
  private rf = new Float32Array(6 * 128);
  private rb = new Float32Array(6 * 128);
  private w = 0;
  private lf = new Float64Array(6);
  private lb = new Float64Array(6);
  private lri = new Float64Array(6);
  private bf = [new Float32Array(128), new Float32Array(128), new Float32Array(128), new Float32Array(128)];
  private bb = [new Float32Array(128), new Float32Array(128)];
  private cf = new Float32Array(64);
  private cb = new Float32Array(64);
  private yf = new Float32Array(64);
  private yb = new Float32Array(64);
  private tf = new Float32Array(64);
  private tb = new Float32Array(64);
  private bl = new Float64Array(2);
  private bl2 = new Float64Array(2);
  private pop = new Float64Array(2);
  private pop2 = new Float64Array(2);
  private sCh = 0;
  private sCb = 0;
  private sEnd = 0;
  private sRad = 0;
  private sN = 0;
  private sM = 0;
  private sDc = 0;
  private pl = new Float64Array(2);
  private df = [new Float32Array(128), new Float32Array(128)];
  private db = [new Float32Array(128), new Float32Array(128)];
  private sD = new Float64Array(2);
  private sI = new Float64Array(2);
  private sIn = 0;
  private ph32 = new Float64Array(SUB);
  private ca = new Float64Array(SUB);
  private sa = new Float64Array(SUB);
  private tick = new Float32Array(SUB);
  private thud = new Float32Array(SUB);
  private buf = new Float32Array(SUB);
  private mTick = new Modes(5);
  private mThud = new Modes(4);
  private dog = new Modes(3);
  private fl = 0;
  private whine = 0;
  private wph = 0;
  private wph2 = 0;
  private wph3 = 0;
  private sph = 0;
  private cold = 1;

  constructor() {
    // small fixed differences between cylinders are what give a real engine its half orders
    const b = [0.04, -0.06, 0.05, -0.03, 0.01, -0.02];
    for (let k = 0; k < 6; k++) this.bias[k] = b[k];
    const t: [number, number, number][] = [
      [1850, 0.006, 0.5],
      [2900, 0.005, 0.8],
      [4150, 0.004, 1],
      [5700, 0.003, 0.8],
      [7600, 0.0025, 0.5],
    ];
    t.forEach((m, i) => this.mTick.set(i, ...m));
    const d: [number, number, number][] = [
      [240, 0.02, 0.5],
      [430, 0.014, 0.8],
      [790, 0.01, 0.7],
      [1270, 0.007, 0.5],
    ];
    d.forEach((m, i) => this.mThud.set(i, ...m));
    this.dog.set(0, 2150, 0.014, 0.8);
    this.dog.set(1, 2760, 0.01, 1);
    this.dog.set(2, 940, 0.02, 0.6);
  }

  /** gearbox changed: cut and crack going up, throttle blip with a little overshoot going down, the dogs click either
   *  way */
  shift(from: number, to: number, load: number) {
    this.dog.hit(0.05);
    if (to > from && load > 0.35) {
      this.cutLeft = 0.05 * SR;
      this.crack = load;
    } else if (to < from && to > 0) {
      this.blip = 0.15 * SR;
      this.over = 170;
    }
  }

  /** bang in the exhaust, 1 = as loud as a full-load pulse */
  bang(a: number) {
    const b = this.rnd.next() > 0 ? 1 : 0;
    this.pop[b] += a * 9;
  }

  limiter() {
    this.limT = 0.2 * SR;
  }

  /** cold = 1 after a night outside: idles high for longer */
  start(cold = 0.4) {
    this.starting = 0;
    this.cold = cold;
  }

  process(n = BLOCK) {
    // switched off and come to rest: nothing moves, nothing to work out
    if (this.on || this.starting >= 0 || this.rpm > 20) this.rest = 0;
    else if ((this.rest += n) > SR / 2) {
      this.exh.fill(0);
      this.itk.fill(0);
      this.mech.fill(0);
      return;
    }
    const R = this.rnd,
      dt = n / SR;
    let tgt = this.on ? Math.max(0, fin(this.rpmT)) : 0;
    // ---- start-up: half a second of starter motor, catch, flare to 1800, settle in two seconds. Afterwards the rpm of
    // the physics takes over.
    if (this.starting >= 0) {
      const t = (this.starting += dt),
        idle = 850 + 650 * this.cold * Math.exp(-t / 2.5),
        flare =
          t < 0.5
            ? 240 + 45 * sint(this.ph * 6)
            : t < 0.78
              ? 260 + 1540 * smooth(0.5, 0.78, t)
              : idle + (1800 - idle) * Math.exp(-(t - 0.78) * 2.6);
      if (t > 0.5) this.thrT = Math.max(this.thrT, 0.16 * Math.exp(-(t - 0.5) * 2.2));
      tgt = t < 1.2 ? flare : flare + (Math.max(tgt, idle) - flare) * smooth(1.2, 2.2, t);
      if (t > 5) this.starting = -1;
    } else if (this.over > 1) {
      tgt += this.over;
      this.over *= Math.exp(-dt / 0.13);
    }
    // without ignition the flywheel takes about a second to stop
    const kr = 1 - Math.exp(-dt / (this.starting >= 0 ? 0.03 : this.on ? 0.009 : 0.25));
    this.r1 += (tgt - this.r1) * kr;
    const r0 = this.rpm;
    this.rpm += (this.r1 * (1 + this.sway) - this.rpm) * kr;
    // no crankshaft turns perfectly evenly: a few tenths of a percent, slower than 5 Hz
    this.sway += (R.next() * 0.014 - this.sway) * 0.035;
    let thrT = clamp(fin(this.thrT));
    if (this.blip > 0) {
      this.blip -= n;
      thrT = Math.max(thrT, 0.5);
    }
    const thr0 = this.thr;
    this.thr += (thrT - this.thr) * (1 - Math.exp(-dt / 0.014));
    const rpm = this.rpm,
      thr = this.thr;
    // lift-off starts the overrun phase. Late burning and bangs need hot pipes: over 60 % load above 5000 rpm within
    // the last second
    if (rpm > 5000 && thrT > 0.6) this.hot = 1;
    else this.hot = Math.max(0, this.hot - dt);
    if (this.lastThr > 0.45 && thrT < 0.12 && rpm > 2800)
      this.lift = Math.max(this.lift, this.hot > 0 ? 0.6 + 0.4 * this.heat : 0.3);
    this.lastThr += (thrT - this.lastThr) * (1 - Math.exp(-dt / 0.09));
    this.lift *= Math.exp(-dt / 0.55);
    this.heat += (clamp((rpm / 9000) * (0.25 + thr)) - this.heat) * (1 - Math.exp(-dt / 2.5));
    // rev limiter: hard cut bursts about 14 times a second, either told by the physics or found from the rpm
    if (rpm > this.redline - 70 && thr > 0.3) this.limT = Math.max(this.limT, 0.06 * SR);
    let limited = false;
    if (this.limT > 0) {
      this.limT -= n;
      this.hunt += dt * 14;
      limited = this.hunt % 1 < 0.55;
    } else this.hunt += dt * 0.7;
    if (this.cutLeft > 0) {
      this.cutLeft -= n;
      if (this.cutLeft <= 0) this.burst = this.crack;
    } else this.crack *= Math.exp(-dt / 0.022);
    this.cut = this.cutLeft > 0 || (limited && this.limT > 0);
    const overrun = thr < 0.04 && rpm > 1350 && this.starting < 0,
      running = this.on && (this.starting < 0 || this.starting > 0.5),
      pops = rpm > 3500 && this.lift > 0.3 ? (this.lift * 7 * 20) / rpm : 0;
    // idle air control and pedal set the throttle area, that sets the resistance between runner and plenum
    const a0 = 0.0185 + 0.02 * smooth(1000, 4000, rpm),
      area = a0 + (1 - a0) * Math.pow(thr, 1.35),
      rth = 0.12 + 0.06 * (1 / (area * area) - 1);
    const idle = 1 - smooth(1100, 2200, rpm),
      cov = 0.035 - 0.012 * idle + 0.05 * (1 - thr) * (1 - idle);
    const ft =
      this.flap >= 0
        ? this.flap
        : this.starting >= 0
          ? 1
          : smooth(4000, 5000, rpm) * smooth(0.35, 0.8, Math.max(thr, this.lift * 1.3));
    this.fl += (ft - this.fl) * (1 - Math.exp(-dt / 0.08));
    const yb = 0.015 + 2.3 * this.fl,
      cA = 0.1 + 0.2 * this.fl,
      cG = 0.4 + 0.3 * this.fl,
      sumA = 1 / (2 * Y_C + Y_CH + yb),
      sumB = 1 / (Y_CH + yb + Y_T);
    const gOut = 6 + 4.5 * smooth(5500, 9000, rpm),
      dr = (rpm - r0) / n,
      { ph32, ca, sa } = this;
    this.firing = running;
    this.coast = overrun;
    this.limited = limited;
    this.pops = pops;
    this.cov = cov;
    this.jitter = (0.35 + 1.2 * Math.exp(-Math.max(0, rpm - 850) / 900)) / 720;
    // One small method per part, each with its own loop over the sub-block: the compiler then keeps a loop in
    // registers. Pipes and intake take a third less time that way.
    for (let o = 0; o < n; o += SUB) {
      let ph = this.ph;
      for (let i = 0; i < SUB; i++) {
        ph += (r0 + dr * (o + i)) / (120 * SR);
        if (ph >= 1) ph -= 1;
        ph32[i] = ph;
        ca[i] = sint(ph * 2 + 0.25);
        sa[i] = sint(ph * 2);
      }
      this.ph = ph;
      this.tick.fill(0);
      this.thud.fill(0);
      const w0 = this.w;
      for (let k = 0; k < 6; k++) this.cylinder(k, w0);
      const nz = (R.s >>> 8) & NOISE_MASK;
      R.next();
      this.bank(0, w0, nz);
      this.bank(1, w0, nz);
      this.silencer(o, w0, nz, yb, sumA, sumB, gOut, cA, cG);
      this.intake(o, w0, rth, thr0 + ((thr - thr0) * (o + 16)) / n);
      this.block(o, rpm, thr);
      this.w = (w0 + SUB) & 0xffff;
    }
    if (!(Math.abs(this.exh[n - 1]) < 50)) this.reset();
    this.finish(n, thr);
  }

  /** what the cylinders need to know in this block */
  private rest = 0;
  private firing = false;
  private coast = false;
  private limited = false;
  private pops = 0;
  private cov = 0;
  private jitter = 0;

  /** Gas exchange of one cylinder, and the near ends of its primary pipe and its runner. The pipes run sample by
   *  sample, the flow through the valves is worked out for every second one: that moves no octave band of the exhaust
   *  by more than half a decibel (intake 0.8 on the overrun) and saves a quarter of the engine's time. */
  private cylinder(k: number, w0: number) {
    const { ph32, ca, sa, pf, pb, rf, rb } = this,
      off = 1 - k / 6 - LATE[k] + this.jit[k],
      Ck = k % 3 === 0 ? 1 : -0.5,
      Sk = k % 3 === 0 ? 0 : k % 3 === 1 ? 0.8660254 : -0.8660254,
      b7 = k * 128;
    let p1 = this.P[k],
      v1 = this.V[k],
      op = this.open[k],
      sf = this.lf[k],
      sb = this.lb[k],
      si = this.lri[k];
    for (let i = 1; i < SUB; i += 2) {
      let p = ph32[i] + off,
        ue = 0,
        ui = 0;
      if (p >= 1) p -= 1;
      const w = b7 + ((w0 + i) & 127),
        we = w0 + i - LQ,
        wi = w0 + i - LR[k];
      // waves coming back to the valves, with wall losses
      const sb0 = sb + (pb[b7 + ((we - 1) & 127)] - sb) * VIS,
        si0 = si + (rb[b7 + ((wi - 1) & 127)] - si) * 0.8;
      sb = sb0 + (pb[b7 + (we & 127)] - sb0) * VIS;
      si = si0 + (rb[b7 + (wi & 127)] - si0) * 0.8;
      if (p > EVO && p < IVC) {
        const c = ca[i] * Ck + sa[i] * Sk,
          s = sa[i] * Ck - ca[i] * Sk,
          v = VC + 0.5 * (1 - c + ROD * s * s),
          iv = 1 / v;
        if (op === 0) {
          op = 1;
          p1 = this.blow(k, i);
        } else p1 *= 1 - 1.32 * (v - v1) * iv;
        v1 = v;
        if (p < EVC) {
          const s4 = (p - EVO) * KEX,
            q = 4 * s4 * (1 - s4);
          ue = valve(p1, 1 + 1.97 * sb, GE * (q < 0.7 ? q * 1.4 : 0.98), KE * iv);
          p1 -= 2 * KE * ue * iv;
        }
        if (p > IVO) {
          const s4 = (p - IVO) * KIN,
            q = 4 * s4 * (1 - s4);
          ui = valve(p1, 1 + 1.93 * si, GI * q * q * (3 - 2 * q), KI * iv);
          p1 -= 2 * KI * ui * iv;
          if (op === 1 && p >= EVC) {
            op = 2;
            this.tick[i] += 0.5 + 0.4 * this.rnd.next();
          }
        }
        if (p1 < 0.03) p1 = 0.03;
      } else if (op !== 0) {
        op = 0;
        this.shut(k, i, p1);
      }
      const f0 = sf + (0.985 * sb0 + ue - sf) * VIS;
      sf = f0 + (0.985 * sb + ue - f0) * VIS;
      pf[w - 1] = f0;
      pf[w] = sf;
      rf[w - 1] = 0.965 * si0 + ui;
      rf[w] = 0.965 * si + ui;
    }
    this.P[k] = fin(p1, 1);
    this.V[k] = fin(v1, 1);
    this.open[k] = op;
    this.lf[k] = fin(sf);
    this.lb[k] = fin(sb);
    this.lri[k] = fin(si);
  }

  /** An exhaust valve opens. What is left in the cylinder now decides how loud this pulse gets: burnt charge is hot, an
   *  unfired one is roughly what was sucked in. */
  private blow(k: number, i: number) {
    const R = this.rnd,
      { slow, cov } = this;
    let burn = 0;
    if (this.firing && !this.cut) {
      slow[k] += (R.gauss() - slow[k]) * 0.35;
      burn = (1 + this.bias[k] + slow[k] * cov) * (1 + 0.35 * cov * R.gauss());
      if (this.coast) {
        burn = R.uni() < this.lift * 0.42 ? R.range(0.5, 1.25) : 0;
        if (R.uni() < this.pops) this.pop[k & 1] += R.range(2, 8) * (0.4 + 0.6 * this.heat);
      } else burn *= 1 + 0.55 * this.crack;
    } else if (this.firing && this.limited && R.uni() < 0.12) this.pop[k & 1] += R.range(2, 5);
    const p = this.trap[k] * (1.05 + 3.6 * Math.max(0, burn));
    this.thud[i] += p * 0.25;
    return p;
  }

  /** the intake valve closes: that much air is in, and the next firing comes a little early or late */
  private shut(k: number, i: number, p: number) {
    this.trap[k] = p < 1.4 ? p : 1.4;
    this.tick[i] += 0.6 + 0.4 * this.rnd.next();
    this.jit[k] = this.rnd.gauss() * this.jitter;
  }

  private env = [1e-5, 1e-6, 1e-6];
  private comp = [1, 1, 1];
  private sEdge = 0;

  /** slow compression of one part; returns the gain at the start and its step per sample */
  private press(k: number, x: Float32Array, n: number) {
    const [full, ex, low] = PRESS[k];
    let e = 0;
    for (let i = 0; i < n; i++) e += x[i] * x[i];
    e /= n;
    const v = (this.env[k] += (e - this.env[k]) * (e > this.env[k] ? 0.022 : 0.008)),
      c0 = this.comp[k],
      c1 = Math.pow(Math.max(Math.sqrt(v), low) / full, ex);
    this.comp[k] = c1;
    this.dc = (c1 - c0) / n;
    return c0;
  }

  private dc = 0;

  /** The raw model spans 37 dB from idle to the limiter, too much for loudspeakers in a living room: a slow 1 : 0.54
   *  compression leaves 20. Then the edge that a close microphone (and an ear) adds to a loud pulse: the upper part of
   *  a clipped copy, more of it under load. */
  private finish(n: number, thr: number) {
    const { exh, itk, mech } = this,
      k = 0.25 + 0.55 * thr,
      a = this.kEdge,
      open = 0.4 + 0.6 * thr;
    let s = this.sEdge,
      c0 = this.press(0, exh, n),
      dc = this.dc;
    for (let i = 0; i < n; i++) {
      const c = c0 + dc * i,
        x = exh[i] * c,
        z = 2.2 * x + 1.3 * x * x,
        q = z > 1.5 ? 1 : z < -1.5 ? -1 : z - 0.148 * z * z * z;
      s += (q - s) * a;
      exh[i] = x + (q - s) * 0.45 * k;
    }
    this.sEdge = fin(s);
    c0 = this.press(1, itk, n) * open;
    dc = this.dc * open;
    for (let i = 0; i < n; i++) itk[i] *= c0 + dc * i;
    c0 = this.press(2, mech, n);
    dc = this.dc;
    for (let i = 0; i < n; i++) mech[i] *= c0 + dc * i;
    // torque comes back all at once after an upshift: a short bark between 250 and 600 Hz
    if (this.burst > 0.004) {
      const b0 = this.burst,
        b1 = (this.burst *= Math.exp(-n / SR / 0.025)),
        { buf4 } = this,
        nz = this.rnd.int(65536);
      for (let i = 0; i < n; i++) buf4[i] = NOISE[(nz + i) & NOISE_MASK] * (b0 + ((b1 - b0) * i) / n);
      this.brapp.block(buf4, exh, n, 1, 3.2, true);
    }
  }

  private kEdge = lpc(700);
  private buf4 = new Float32Array(BLOCK);

  /** One bank: three-into-one collector, then the bank pipe in two pieces that steepen the wave. All it reads is older
   *  than this sub-block or already written, so the banks take turns. */
  private bank(j: number, w0: number, nz: number) {
    const { pf, pb } = this,
      f = this.bf[j],
      g = this.bf[j + 2],
      b = this.bb[j],
      to = this.out[j],
      sg = j ? -1 : 1,
      b0 = j * 128,
      b1 = b0 + 256,
      b2 = b0 + 512,
      d0 = LP[j],
      d1 = LP[j + 2],
      d2 = LP[j + 4],
      la = LB[j],
      lb = LB[j + 2];
    let l = this.bl[j],
      q = this.pop[j],
      r = this.pop2[j];
    for (let i = 0; i < SUB; i++) {
      const w = w0 + i,
        w7 = w & 127,
        ns = NOISE[(nz + i) & NOISE_MASK] * sg;
      // at the collector pressure is common and flow adds up. Bangs enter here.
      r += (q - r) * 0.16;
      q *= 0.962;
      const x0 = ahead(pf, b0, w, d0, STEEP * 0.75),
        x1 = ahead(pf, b1, w, d1, STEEP * 0.75),
        x2 = ahead(pf, b2, w, d2, STEEP * 0.75),
        d = b[(w - la - lb) & 127],
        pj = (2 * (x0 + x1 + x2 + Y_C * d)) / (3 + Y_C);
      pb[b0 + w7] = pj - x0;
      pb[b1 + w7] = pj - x1;
      pb[b2 + w7] = pj - x2;
      const x = pj - d;
      l += ((x + r * (0.32 + 0.1 * ns)) * 0.9 + ns * 0.05 * x * x - l) * K_CAT;
      f[w7] = l;
      g[w7] = ahead(f, 0, w, la, STEEP);
      to[i] = ahead(g, 0, w, lb, STEEP);
    }
    this.bl[j] = fin(l);
    this.pop[j] = q < 1e-6 ? 0 : q;
    this.pop2[j] = r;
  }

  private out = [new Float64Array(SUB), new Float64Array(SUB)];

  /** both banks meet in the silencer with its bypass flap and leave through the tail pipes */
  private silencer(
    o: number,
    w0: number,
    nz: number,
    yb: number,
    sumA: number,
    sumB: number,
    gOut: number,
    cA: number,
    cG: number,
  ) {
    const { cf, cb, yf, tf, tb, exh, bl2 } = this,
      yB = this.yb,
      [b0, b1] = this.bb,
      [o0, o1] = this.out;
    let { sCh, sCb, sEnd, sRad, sN, sM, sDc } = this,
      m0 = bl2[0],
      m1 = bl2[1];
    for (let i = 0; i < SUB; i++) {
      const w = w0 + i,
        w6 = w & 63,
        w7 = w & 127,
        ns = NOISE[(nz + i) & NOISE_MASK],
        L = o0[i],
        Rr = o1[i];
      // inlet and outlet
      const cIn = cb[(w - L_CH) & 63],
        yIn = yB[(w - L_BP) & 63],
        pa = 2 * sumA * (Y_C * (1.2 * L + 0.8 * Rr) + Y_CH * cIn + yb * yIn);
      m0 += ((pa - L) * 0.3 - m0) * 0.55;
      m1 += ((pa - Rr) * 0.3 - m1) * 0.55;
      b0[w7] = m0;
      b1[w7] = m1;
      sCh += (pa - cIn - sCh) * cA;
      cf[w6] = sCh * cG;
      yf[w6] = (pa - yIn) * 0.97;
      const cO = cf[(w - L_CH) & 63],
        yO = yf[(w - L_BP) & 63],
        tB = tb[(w - L_T) & 63],
        pb2 = 2 * sumB * (Y_CH * cO + yb * yO + Y_T * tB);
      sCb += (pb2 - cO - sCb) * cA;
      cb[w6] = sCb * cG;
      yB[w6] = (pb2 - yO) * 0.97;
      tf[w6] = pb2 - tB;
      // open end: lows reflect, highs leave. What leaves is flow, and the ear hears its rate of change.
      const t = tf[(w - L_T) & 63];
      sEnd += (t - sEnd) * K_END;
      const back = -0.96 * sEnd;
      tb[w6] = back;
      const U = t - back;
      sN += (ns - sN) * K_JET;
      sM += (sN - sM) * K_JET;
      const rad = U + sM * (JET * U * U + 0.7 * JET * (U < 0 ? -U : U));
      sRad += (rad - sRad) * K_RAD;
      let y = rad - sRad;
      sDc += (y - sDc) * 0.0008;
      y -= sDc;
      exh[o + i] = y * gOut;
    }
    bl2[0] = fin(m0);
    bl2[1] = fin(m1);
    this.sCh = fin(sCh);
    this.sCb = fin(sCb);
    this.sEnd = fin(sEnd);
    this.sRad = fin(sRad);
    this.sN = sN;
    this.sM = sM;
    this.sDc = fin(sDc);
  }

  /** Six throttles into two plenum halves (even and odd cylinders), each breathing through its own duct. One flap joins
   *  the halves above idle: the growl of their breathing in turns (order 1.5) stays 8 dB or more under the firing
   *  order. A second one takes volume away towards the top: the resonance climbs with the engine and the intake howls
   *  all the way to the limiter instead of peaking at 7000. */
  private intake(o: number, w0: number, rth: number, thr: number) {
    const { rf, rb, pl, sD, sI, itk, rnd } = this,
      [f0, f1] = this.df,
      [b0, b1] = this.db,
      nz = (rnd.s >>> 6) & NOISE_MASK;
    rnd.next();
    const kr = 1 / (1 + rth),
      a = (rth - 1) * kr,
      hiss = (0.05 + 0.25 * thr) * 0.06,
      couple = 0.004 + 0.014 * smooth(1900, 2700, this.rpm),
      vol = C_PL * (1 + 2.2 * smooth(6800, 8900, this.rpm));
    let sIn = this.sIn,
      p0 = pl[0],
      p1 = pl[1],
      d0 = sD[0],
      d1 = sD[1],
      i0 = sI[0],
      i1 = sI[1];
    for (let i = 0; i < SUB; i++) {
      const w = w0 + i,
        w7 = w & 127,
        dx = (p0 - p1) * couple;
      p0 -= dx;
      p1 += dx;
      let out = 0;
      {
        const x = rf[(w - LR[0]) & 127],
          y = rf[256 + ((w - LR[2]) & 127)],
          z = rf[512 + ((w - LR[4]) & 127)],
          t = p0 * kr,
          X = x * a + t,
          Y = y * a + t,
          Z = z * a + t,
          q = x - X + (y - Y) + (z - Z);
        rb[w7] = X;
        rb[256 + w7] = Y;
        rb[512 + w7] = Z;
        const s = (w - LD[0]) & 127,
          back = b0[s],
          go = p0 - back + NOISE[(nz + i) & NOISE_MASK] * hiss * q * q,
          e = f0[s];
        f0[w7] = go;
        p0 += vol * (q - Y_D * (go - back));
        d0 += (e - d0) * K_DUCT;
        const r = -0.62 * d0,
          U = e - r;
        b0[w7] = r;
        i0 += (U - i0) * K_AIR;
        out = (U - i0) * 1.12;
      }
      {
        const x = rf[128 + ((w - LR[1]) & 127)],
          y = rf[384 + ((w - LR[3]) & 127)],
          z = rf[640 + ((w - LR[5]) & 127)],
          t = p1 * kr,
          X = x * a + t,
          Y = y * a + t,
          Z = z * a + t,
          q = x - X + (y - Y) + (z - Z);
        rb[128 + w7] = X;
        rb[384 + w7] = Y;
        rb[640 + w7] = Z;
        const s = (w - LD[1]) & 127,
          back = b1[s],
          go = p1 - back + NOISE[(nz + i + 9001) & NOISE_MASK] * hiss * q * q,
          e = f1[s];
        f1[w7] = go;
        p1 += vol * (q - Y_D * (go - back));
        d1 += (e - d1) * K_DUCT;
        const r = -0.62 * d1,
          U = e - r;
        b1[w7] = r;
        i1 += (U - i1) * K_AIR;
        out += (U - i1) * 0.88;
      }
      sIn += (out - sIn) * 0.55;
      itk[o + i] = sIn * 26;
    }
    pl[0] = fin(p0);
    pl[1] = fin(p1);
    sD[0] = fin(d0);
    sD[1] = fin(d1);
    sI[0] = fin(i0);
    sI[1] = fin(i1);
    this.sIn = fin(sIn);
  }

  /** valve gear, combustion thud, chain and gear whine, starter motor */
  private block(o: number, rpm: number, thr: number) {
    const { tick, thud, buf, mech, rnd } = this,
      nz = (rnd.s >>> 4) & NOISE_MASK;
    rnd.next();
    buf.fill(0);
    const s = rpm / 9000,
      gt = 0.05 + 0.75 * s * s,
      idle = 1 - smooth(1000, 3000, rpm);
    if (this.on && rpm > 300) {
      if (rnd.uni() < 0.02 * idle) tick[rnd.int(SUB)] += 0.8 * rnd.uni();
      this.mTick.block(tick, buf, SUB, 0.5 * gt + 0.05 * idle);
      this.mThud.block(thud, buf, SUB, 0.18 * (0.35 + 0.65 * s));
    }
    const rev = rpm / 60 / SR,
      g = TEETH[clamp(this.gear < 0 ? 0 : this.gear, 0, 7) | 0],
      load = 0.3 + 0.7 * Math.pow(Math.abs(this.torque), 0.6),
      wa = 0.03 * smooth(1200, 6000, rpm) * load,
      ca = 0.008 * smooth(1500, 7500, rpm),
      wb = 0.022 * smooth(3, 18, this.v) * load,
      ring = (this.v * FINAL) / SR;
    let a = this.wph,
      b = this.wph2,
      c = this.wph3,
      wh = this.whine;
    const st = this.starting >= 0 && this.starting < 0.55 ? 1 : 0;
    let sp = this.sph;
    for (let i = 0; i < SUB; i++) {
      const nx = NOISE[(nz + i) & NOISE_MASK];
      wh += (nx - wh) * 0.002;
      a += rev * g;
      b += rev * 21.5;
      c += ring;
      // the octave above each gear comes from cos 2x = 1 - 2 sin x sin x
      const fm = wh * 1.2,
        s1 = sint(a + fm),
        s2 = sint(c + fm);
      let y = wa * (s1 + 0.32 - 0.64 * s1 * s1) + wb * (s2 + 0.32 - 0.64 * s2 * s2) + ca * sint(b + fm);
      if (st) {
        sp += (rpm * 2.1) / SR;
        y += 0.03 * (sint(sp) + 0.6 * sint(2 * sp + 0.1) + 0.5 * sint(3 * sp)) * (0.7 + 0.5 * nx) + 0.02 * nx;
      }
      mech[o + i] = buf[i] + y + nx * 0.004 * s;
    }
    this.wph = a % 1;
    this.wph2 = b % 1;
    this.wph3 = c % 1;
    this.whine = wh;
    this.sph = sp % 1;
    if (!this.dog.quiet) this.dog.block(null, mech.subarray(o, o + SUB), SUB);
  }

  private reset() {
    for (const b of [
      this.pf,
      this.pb,
      this.rf,
      this.rb,
      ...this.bf,
      ...this.bb,
      this.cf,
      this.cb,
      this.yf,
      this.yb,
      this.tf,
      this.tb,
      ...this.df,
      ...this.db,
    ])
      b.fill(0);
    this.P.fill(1);
    this.pl.fill(0);
    this.lf.fill(0);
    this.lb.fill(0);
    this.lri.fill(0);
    this.exh.fill(0);
    this.itk.fill(0);
  }
}
