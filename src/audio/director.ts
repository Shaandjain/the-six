/** Turns the state of the game into what the mixer needs, once per picture. Knows nothing about Web Audio, so tests run
 *  it in Node. */
import type { Vec3 } from '../core/math';
import type { Ctx } from '../game/api';
import { ALIAS } from './catalogue';
import { CityLife } from './citylife';
import { F, FRAME, WHEEL, type Cmd, type ToAudio } from './dsp/protocol';
import { TAG } from './dsp/road';
import { Rand, clamp, fin, smooth } from './dsp/util';
import { Sources, type Opts } from './sources';
import { Surround } from './surround';
import { PARTS, VIEWS, dB, viewOf } from './views';

/** slider position to level: the default position is the reference mix, the end of the slider about 4 dB above it */
const fader = (v: number, ref: number) => Math.pow(clamp(v) / ref, 1.8),
  ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/** sounds that deserve a breath of silence before them */
const CHORD = new Set(['gold', 'silver', 'bronze']),
  BREATH = 0.4;

export class Director {
  readonly src = new Sources();
  readonly place: Surround;
  readonly life: CityLife;
  readonly cmds: Cmd[] = [];
  /** level of the music, set by the radio: 1 in the car */
  musicLevel = 1;
  /** which slider rules the music now */
  musicBus: 'radio' | 'music' = 'radio';
  /** which horn the car has, an id from the catalogue */
  hooter = 'horn';
  private f = new Float32Array(FRAME);
  private r = new Rand(77);
  private cuts = 1;
  private lv = { ...VIEWS.chase };
  private ear: Vec3 = [0, 0, 0];
  private earV: Vec3 = [0, 0, 0];
  private mode = '';
  private view = '';
  private duckT = 0;
  private duckA = 0;
  private duckNow = 0;
  private hushT = 0;
  private still = 0;
  private carIn = 0;
  private tape = false;
  private due: { at: number; id: string; pos: Vec3 | null; o: Opts }[] = [];
  private travel = [-1, -1, -1, -1];
  private air = 0;
  private on = false;
  private started = false;
  private horn = false;
  private rung = 0;
  private clackT = 0;
  private knockT = 0;
  private knocked = 0;
  private passT = 0;
  private draft = 0;

  constructor(
    private ctx: Ctx,
    private send: (m: ToAudio) => void,
  ) {
    this.place = new Surround(ctx);
    this.life = new CityLife(ctx, this.src);
    const { bus } = ctx,
      c = this.cmds,
      jump = () => {
        this.cuts++;
        this.place.reset();
        this.travel.fill(-1);
      };
    bus.on('gear', e => c.push({ t: 'shift', from: e.from, to: e.to, load: ctx.player.throttle }));
    bus.on('rev-limit', () => c.push({ t: 'limit' }));
    bus.on('backfire', () => c.push({ t: 'bang', a: 0.7 + 0.4 * this.r.uni() }));
    bus.on('surface', e => {
      if (e.to === 'rail' && this.clackT <= 0) {
        this.clackT = 0.05;
        c.push({ t: 'clack', a: 0.25 + 0.75 * clamp(Math.abs(ctx.player.speed) / 22) });
      }
    });
    bus.on('horn', e => {
      this.horn = e.on;
    });
    bus.on('teleport', jump);
    bus.on('reset', jump);
    bus.on('rewind', e => {
      this.tape = e.on;
    });
    this.src.hidden = p => {
      const e = this.ear,
        d: Vec3 = [p[0] - e[0], Math.max(p[1] - e[1], -0.5) + 0.6, p[2] - e[2]],
        l = Math.hypot(...d);
      return Math.hypot(d[0], d[2]) > 9 && !!ctx.physics.ray(e, [d[0] / l, d[1] / l, d[2] / l], l - 1.5, ['building']);
    };
    this.place.onPass = (at, d, len) => this.pass(at, d, len);
    this.life.onPass = (at, d, len, v, vel, lead) => this.pass(at, d, len, v, vel, lead);
    this.place.onRoof = into => {
      const { pos: p, speed } = ctx.player,
        v = Math.abs(speed);
      if (v > 8)
        this.src.play('whoosh', [p[0], p[1] + 4, p[2]], { p: [v, 2, into ? 0.14 : 0.05], vel: ctx.player.vel });
    };
  }

  /** somebody speaks: 0.35 is a normal line, music 6 dB down, engine and city 3 dB */
  duck(seconds: number, amount: number) {
    this.duckT = Math.max(this.duckT, seconds);
    this.duckA = clamp(amount);
  }

  /** hold the breath: everything but the interface almost silent for a moment */
  hush(seconds: number) {
    this.hushT = Math.max(this.hushT, seconds);
  }

  /** what other modules ask for */
  play(id: string, pos: Vec3 | null, o: Opts) {
    if (pos && (ALIAS[id] ?? id) === 'chime') id = 'horn-chime'; // doors that stand somewhere, not the interface
    if (id === 'horn' && o.rate && o.rate < 0.6) {
      id = 'ship-horn';
      o.rate /= 0.42;
    } // so deep a horn carries across the harbour
    if (id === 'honk') {
      this.life.mute = this.src.now + 6;
      o.p ??= [this.r.int(3), 1 + this.r.int(3)];
    }
    if (CHORD.has(id)) {
      this.hush(BREATH + 0.12);
      this.due.push({ at: this.src.now + BREATH, id, pos, o });
    } else this.src.play(id, pos, o);
  }

  /** the audio thread has just come alive: hand everything over and let the car come in from nothing */
  wake() {
    this.src.resend();
    this.carIn = 0;
  }

  /** a rush of air: something `d` metres away goes by at `v` m/s for `len` seconds, starting in `lead` seconds */
  private pass(at: Vec3, d: number, len: number, v = Math.abs(this.ctx.player.speed), vel?: Vec3, lead = 0.08) {
    if (this.passT > 0 || v < 11 || d > 4) return;
    this.passT = 0.05;
    this.src.play('whoosh', at, { p: [v, d, len, lead], vel });
  }

  update(dt: number, real: number) {
    const { ctx, f, src } = this,
      { player: P } = ctx,
      env = ctx.r.env,
      w = env.weather,
      live = dt > 0,
      slow = live ? clamp(dt / Math.max(real, 1e-4), 0, 1.2) : 0,
      { mode } = ctx,
      title = mode === 'title',
      v = Math.abs(P.speed);
    src.now += real;
    this.duckT -= real;
    this.hushT -= real;
    this.clackT -= real;
    this.passT -= real;
    for (let i = 0; i < this.due.length; i++)
      if (this.due[i].at <= src.now) {
        const q = this.due.splice(i--, 1)[0];
        src.play(q.id, q.pos, q.o);
      }
    const fwd: Vec3 = [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)];
    this.levels(live, real);
    const right = this.listen(real, v),
      tail = this.car(live, slow, fwd, v, dt);
    this.wind(live, slow, fwd, v, real);
    // ---- surroundings
    f[F.rain] = w.rain;
    if (live || title || mode === 'photo') {
      this.place.update(f, real, P.pos, fwd, live ? P.speed : 0, tail, this.ear, right);
      this.life.update(live ? real * slow : title ? real : 0, this.ear, {
        pos: P.pos,
        fwd,
        speed: P.speed,
        vel: P.vel,
      });
    }
    f[F.hum] = this.life.hum;
    if (this.horn && live) {
      const b = (P.dims?.wheelbase ?? 2.457) / 2 + 0.6,
        at: Vec3 = [P.pos[0] + fwd[0] * b, P.pos[1] + 0.5, P.pos[2] + fwd[2] * b],
        o = { vel: P.vel };
      if (this.hooter === 'horn-chime') {
        if (src.now > this.rung) {
          this.rung = src.now + 1.9;
          src.play('horn-chime', at, o);
        }
      } else {
        src.keep('horn', this.hooter, at, o);
        if (this.hooter === 'horn-arena') src.keep('horn2', this.hooter, at, { ...o, rate: 1.26 });
      }
    }
    src.look();
    this.mode = mode;
    for (let i = 0; i < FRAME; i++) if (!(Math.abs(f[i]) < 1e7)) f[i] = 0;
    const m: ToAudio = { frame: f.slice(), ops: src.flush() };
    if (this.cmds.length) m.cmds = this.cmds.splice(0);
    this.send(m);
  }

  /** Loudness of every part: settings, the table for this camera, and what the game is doing. */
  private levels(live: boolean, real: number) {
    const { ctx, f, lv } = this,
      { settings: S, mode, camera } = ctx,
      quiet = mode === 'boot' || mode === 'title',
      menu = mode === 'pause' || mode === 'map',
      photo = mode === 'photo',
      V = viewOf(camera.mode),
      k = camera.mode === this.view ? ease(real, 0.12) : camera.mode === 'cockpit' || this.view === 'cockpit' ? 1 : 0;
    for (const p of PARTS) lv[p] += (V[p] - lv[p]) * k;
    const talk = this.duckT > 0 ? this.duckA : 0,
      calm = this.hushT > 0 ? 1 : 0,
      drive = live && !quiet ? 1 : 0;
    this.duckNow += (talk - this.duckNow) * ease(real, talk > this.duckNow ? 0.03 : 0.15);
    this.still += (calm - this.still) * ease(real, calm ? 0.06 : 0.3);
    this.carIn += (drive - this.carIn) * ease(real, drive ? 0.4 : 0.08);
    const back = dB(-8.6 * this.duckNow) * (1 - 0.94 * this.still),
      car = fader(S.engine, 0.9) * back * this.carIn,
      city = fader(S.ambience, 0.8) * back,
      ts = clamp(ctx.timeScale || 1, 0.1, 1);
    f[F.master] = fader(S.master, 0.8);
    f[F.ui] = 1;
    f[F.exhaust] = lv.exhaust * car * this.place.boost;
    f[F.intake] = lv.intake * car;
    f[F.gears] = lv.gears * car;
    f[F.roll] = lv.roll * car;
    f[F.slip] = lv.slip * car;
    f[F.wind] = lv.wind * car;
    f[F.echo] = lv.echo * car;
    f[F.hits] = lv.hits * city;
    f[F.city] = lv.city * city * (mode === 'boot' ? 0 : 1);
    f[F.radio] =
      (this.musicBus === 'radio' ? fader(S.radio, 0.6) * lv.radio : fader(S.music, 0.6)) *
      this.musicLevel *
      dB(-17 * this.duckNow) *
      (1 - 0.94 * this.still) *
      (menu ? 0.75 : 1);
    f[F.inside] = camera.mode === 'cockpit' && !quiet ? 1 : 0;
    // slow motion drops in pitch and goes dull, the tape of a rewind sits behind a door, menus put us in the next room
    f[F.warp] = Math.pow(ts, 0.65);
    const door = this.tape ? 800 : menu ? 480 : photo ? 7600 : 20000 * Math.pow(ts, 1.7);
    f[F.door] = door;
    f[F.behind] = this.tape ? dB(-8) : menu ? 0.28 : photo ? 0.75 : 1;
    f[F.dial] = this.tape ? 800 : menu ? 1700 : photo ? 20000 : Math.min(20000, door * 1.6);
  }

  /** where the ear is, how it is turned and how fast it moves. Returns its right-hand direction */
  private listen(real: number, v: number): Vec3 {
    const { f, ctx } = this,
      cam = ctx.r.camera,
      e = cam.pos,
      look = cam.fwd,
      was = this.ear,
      m = ctx.camera.mode,
      far = Math.hypot(e[0] - was[0], e[1] - was[1], e[2] - was[2]) > 6 + v * real * 3;
    if (
      far ||
      cam.cut ||
      m !== this.view ||
      (ctx.mode !== this.mode && (ctx.mode === 'photo' || this.mode === 'photo'))
    ) {
      this.cuts++;
      this.earV = [0, 0, 0];
    } else {
      const k = Math.min(1, real * 14),
        i = 1 / Math.max(real, 0.004);
      for (let a = 0; a < 3; a++) this.earV[a] += (clamp((e[a] - was[a]) * i, -150, 150) - this.earV[a]) * k;
    }
    this.view = m;
    this.ear = [e[0], e[1], e[2]];
    f[F.cut] = this.cuts;
    const l = Math.hypot(look[0], look[2]) || 1,
      right: Vec3 = [-look[2] / l, 0, look[0] / l];
    f.set(e, F.ear);
    f.set(this.earV, F.earV);
    f.set(right, F.right);
    f.set(
      [
        right[1] * look[2] - right[2] * look[1],
        right[2] * look[0] - right[0] * look[2],
        right[0] * look[1] - right[1] * look[0],
      ],
      F.up,
    );
    f.set(look, F.fwd);
    return right;
  }

  /** engine, wheels and where they sit: tail pipes 1.05 m behind the rear axle, air intakes above and behind it.
   *  Returns the tail pipe */
  private car(live: boolean, slow: number, fwd: Vec3, v: number, dt: number): Vec3 {
    const { ctx, f } = this,
      { player: P } = ctx,
      w = ctx.r.env.weather,
      half = (P.dims?.wheelbase ?? 2.457) / 2,
      at = (b: number, y: number): Vec3 => [P.pos[0] - fwd[0] * b, P.pos[1] + y, P.pos[2] - fwd[2] * b],
      tail = at(half + 1.05, 0.35);
    f.set(tail, F.tail);
    f.set(at(half + 0.6, 1.05), F.intakeAt);
    f.set(at(0, 0.2), F.hub);
    f.set([P.vel[0] * slow, P.vel[1] * slow, P.vel[2] * slow], F.carV);
    f.set(fwd, F.carF);
    f[F.rpm] = P.rpm;
    f[F.redline] = P.redline;
    f[F.throttle] = P.clutch < 0.4 ? P.throttle * 0.85 : P.throttle;
    f[F.torque] = P.throttle > 0.05 ? P.throttle : -0.3 * clamp(P.rpm / 9000);
    f[F.gear] = P.reversing ? 0 : P.gear;
    f[F.on] = P.engineOn ? 1 : 0;
    f[F.flap] = -1;
    if (live && ctx.mode !== 'title') {
      if (P.engineOn && !this.on && v < 1) this.cmds.push({ t: 'start', cold: this.started ? 0.15 : 1 });
      this.on = P.engineOn;
      this.started ||= this.on;
    }
    f[F.v] = v * slow;
    f[F.wet] = w.wetness * (1 - w.snow);
    f[F.snow] = w.snow * 0.8;
    f[F.deck] = ctx.city.ground(P.pos[0], P.pos[2], P.pos[1] + 0.5).deck ? 1 : 0;
    f[F.brake] = P.brake;
    if (live) this.wheels(dt, v);
    if (this.air > 0.25 && P.airborne === 0) this.cmds.push({ t: 'hit', a: clamp(0.35 + this.air * 0.8) });
    this.air = P.airborne;
    return tail;
  }

  /** air over the car: its own speed plus the wind, less of it but rougher behind a truck, bus or streetcar */
  private wind(live: boolean, slow: number, fwd: Vec3, v: number, real: number) {
    const { ctx, f } = this,
      { player: P } = ctx,
      { wind } = ctx.r.env,
      wx = P.vel[0] * slow - wind.dir[0] * wind.speed,
      wz = P.vel[2] * slow - wind.dir[1] * wind.speed,
      along = wx * fwd[0] + wz * fwd[2],
      side = -wx * fwd[2] + wz * fwd[0];
    let wake = 0;
    f[F.airV] = Math.hypot(wx, wz) * smooth(1, 9, v);
    f[F.airYaw] = v > 5 ? Math.atan2(side, Math.max(4, Math.abs(along))) : 0;
    f[F.drs] = P.drs;
    if (live)
      for (const a of ctx.traffic.agents) {
        if (a.kind !== 'truck' && a.kind !== 'bus' && a.kind !== 'streetcar') continue;
        const dx = a.pos[0] - P.pos[0],
          dz = a.pos[2] - P.pos[2],
          ahead = dx * fwd[0] + dz * fwd[2] - a.half[2],
          off = Math.abs(dx * fwd[2] - dz * fwd[0]);
        if (ahead > 0 && ahead < 26 && off < 2.6)
          wake = Math.max(wake, (1 - ahead / 26) * smooth(2.6, 1, off) * smooth(9, 22, v));
      }
    this.draft += (wake - this.draft) * Math.min(1, real * 3);
    f[F.draft] = this.draft;
  }

  /** slip as a multiple of the slip at peak grip, sliding speed, and knocks read from how fast the suspension moves:
   *  one per blow, however long the wheel goes on bouncing */
  private wheels(dt: number, v: number) {
    const { f, ctx } = this,
      P = ctx.player;
    let knock = 0;
    P.wheels.forEach((q, i) => {
      if (i > 3) return;
      const o = F.wheels + i * WHEEL.n,
        R = i < 2 ? 0.35 : 0.367,
        sy = Math.tan(clamp(fin(q.slipAngle), -1.4, 1.4)),
        lx = Math.abs(q.omega) * R - v,
        ly = sy * Math.max(v, 1);
      f[o] = TAG[q.tag] ?? 0;
      f[o + 1] = q.load;
      f[o + 2] = Math.hypot(q.slipRatio / 0.108, sy / (i < 2 ? 0.128 : 0.118));
      f[o + 3] = q.contact ? Math.hypot(lx, ly) * smooth(0.02, 0.09, Math.hypot(q.slipRatio, sy)) : 0;
      f[o + 4] = clamp(q.slipRatio, -1, 3);
      f[o + 5] = q.contact ? 1 : 0;
      f[o + 6] = q.temp;
      const was = this.travel[i],
        rate = was < 0 ? 0 : Math.abs(q.travel - was) / Math.max(dt, 0.004);
      this.travel[i] = q.travel;
      if (rate > 3.2) knock = Math.max(knock, clamp((rate - 2.6) / 14));
    });
    this.knockT -= dt;
    if (knock > 0.05 && v > 1 && (this.knockT <= 0 || knock > this.knocked * 1.6)) {
      this.knockT = 0.09;
      this.knocked = knock;
      this.cmds.push({ t: 'hit', a: knock });
    }
    const w = ctx.r.env.weather;
    if (w.puddles > 0.1 && v > 6 && this.r.uni() < w.puddles * v * dt * 0.05)
      this.cmds.push({ t: 'water', a: clamp(v / 30) * (0.5 + 0.5 * this.r.uni()) });
  }
}
