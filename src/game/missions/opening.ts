/** The first minutes of a new game (docs/research/game-feel.md 16). Behind "Drive" the car is already rolling toward
 *  the city in the blue hour: three shots, then it is yours. One prompt at a time, one call on the phone, and M01
 *  begins where the road leads. No tutorial screen. Once per save; ?opening=1 plays it again. On a map without the
 *  Gardiner only the call is left. */
import type { Action, CameraKey, InputApi, Signal } from '../api';
import type { Vec3 } from '../../core/math';
import { Autopilot, Eyes } from '../autopilot';
import type { Roam, RoamPart } from '../roam';
import { RING } from './index';
import { Actor, Driver, type Other } from './parts_cars';
import { smoothstep } from './run_math';
import { flat, Path, type Spot } from './run_route';
import { BEV, text } from './run_talk';

/** where it leads; 8 December, 07:11, seventeen hundredths of an hour a minute. M01 is set at 7.7, and the clock waits
 *  for whoever is late */
const FIRST = 'M01',
  DAY = 342,
  DAWN = 7 + 11 / 60,
  LATEST = 7.69,
  RATE = 0.17;

/** m/s on the expressway and in town, and of the three who are slower */
const CRUISE = 100 / 3.6,
  TOWN = 13,
  SLOW = 78 / 3.6;

/** seconds at which the shots end: beside the front wheel, a long lens from the parapet, down into the driving view */
const CUTS = [2.2, 4.4, 5.8];
/** grid east, where the phone rings */
const CALL = -1695;
type Hands = InputApi & { idle?: number };

export function create(R: Roam): RoamPart {
  const { ctx, M } = R,
    W = ctx.weather,
    q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search),
    again = q.has('opening'),
    /** a test or a link to a place wants to see something else */
    asked = ['at', 'hour', 'doy', 'weather', 'bot', 'drive'].some(k => q.has(k));
  const start = R.snap('OPENING', -3159, 922, -1.49, /Gardiner/, 40),
    due = () => again || (!asked && !M.save.data.once.opening && M.finished === 0);
  let now: Opening | null = null,
    wait = 0,
    here = -99;
  const dawn = () => {
      ctx.r.env.doy = DAY;
      W.setHour(DAWN);
      if (W.name !== 'cloudy') W.set('cloudy', 0.01);
    },
    over = () => {
      M.save.first('opening');
      now?.end();
      now = null;
    };
  const off = [
    ctx.bus.on('mode', ({ from, to }) => {
      if (to === 'title') {
        now?.end();
        now = null;
        if (due()) {
          dawn();
          W.dayRate = 0;
        }
      } else if (to === 'drive' && !now && (from === 'title' || (again && from === 'boot')) && due()) {
        dawn();
        now = new Opening(R, start, ctx.time - here < 6);
      }
    }),
    ctx.bus.on('mission', ({ id, phase }) => {
      if (!now) return;
      if (phase === 'start') {
        if (id === FIRST) now.begun();
        else over();
      } else if (phase === 'complete' && id === FIRST) now.finished();
    }),
  ];
  return {
    // the place where it starts stays loaded while the film behind the title drives on
    title(dt) {
      if (start && due() && (wait -= dt) <= 0) {
        wait = 3;
        void ctx.city.prefetch(start.pos).then(() => {
          here = ctx.time;
        });
      }
    },
    update(dt) {
      if (now && !now.update(dt)) over();
    },
    dispose() {
      now?.end();
      for (const f of off) f();
    },
  };
}

class Opening {
  private t = 0;
  private act: 'wait' | 'film' | 'road' | 'mission' = 'wait';
  private shot = -1;
  private free = 0;
  private called = false;
  private won = false;
  private after = 0;
  private looks = 0;
  private over = false;
  private path: Path | null = null;
  private s = 0;
  private pilot: Autopilot;
  private eyes: Eyes | null = null;
  /** metres from its line to the lane it starts in, the middle one */
  private beside = 0;
  /** what the pilot still holds: its share of the wheel, and the pedals */
  private wheel = 0;
  private foot = false;
  private letting = false;
  private wrote = [9, 9, 9];
  private cars: { a: Actor; d: Driver }[] = [];
  private lights: { s: number; signal: Signal; group: number; turned: boolean }[] = [];
  private offsets = new Map<Signal, number>();
  private was: { rate: number; even: boolean; cars: number; people: number };
  private set: { rate: number; cars: number; people: number };

  constructor(
    private R: Roam,
    start: Spot | null,
    loaded: boolean,
  ) {
    const { ctx } = R,
      { weather: W, traffic: T, people: P } = ctx;
    this.pilot = new Autopilot(ctx);
    this.was = { rate: W.dayRate, even: W.even, cars: T.density, people: P.density };
    W.even = true;
    W.dayRate = RATE;
    T.density *= 0.67;
    P.density *= 0.85;
    this.set = { rate: RATE, cars: T.density, people: P.density };
    R.radio.rest(150);
    if (ctx.audio.station) (ctx.audio as { radio?: { tune?(dial: number): void } }).radio?.tune?.(0);
    void this.take(start, loaded);
  }

  /** Onto the expressway: with a cut when it is loaded, through black when it is not. */
  private async take(start: Spot | null, loaded: boolean) {
    const { ctx, M } = this.R,
      S = M.streets,
      first = M.def(FIRST),
      plan = start && first ? S.plan(start.pos, start.yaw, M.prepare(first).start) : null;
    if (!start || !plan) {
      this.act = 'road';
      return;
    }
    const P = new Path(S.lanePath(plan)),
      o = P.at(0),
      y = P.yaw(0, 6),
      fast = S.expressway(plan);
    if (!loaded) await ctx.travel(start.pos, start.yaw);
    if (this.over) return;
    ctx.traffic.clearAround(start.pos, 340);
    M.put(start.pos, start.yaw, CRUISE);
    this.path = P;
    this.pilot.follow(P.pts, {
      caps: u => (fast(u) ? CRUISE : TOWN),
      lateral: 4.5,
      braking: 3,
      reds: true,
      through: true,
      polite: false,
    });
    this.eyes = new Eyes(ctx, this.pilot, P);
    this.eyes.line.margin = 0.7;
    this.pilot.aside = this.beside = (start.pos[0] - o[0]) * Math.cos(y) - (start.pos[2] - o[2]) * Math.sin(y);
    let was = -1;
    for (const { s, at, lane: l } of S.lanesAlong(P))
      if (l && l.id !== was) {
        was = l.id;
        const signal = ctx.city.signals[l.signal];
        if (l.edge >= 0 && signal && l.stop >= 0 && !this.lights.some(q => q.signal === signal))
          this.lights.push({ s: s + l.length - at - l.stop, signal, group: l.group, turned: false });
      }
    // three who are slower and stay on the expressway: right lane, middle lane, right lane, a hand's breadth toward
    // you, with the left lane open beside them
    const on = S.plan(start.pos, start.yaw, S.spot([1300, 0, 970], -1.55, /Gardiner/)),
      road = on ? new Path(S.lanePath(on)) : P,
      room = S.beside(road);
    this.cars = [98, 190, 281].map((ahead, i) => {
      const d = new Driver(road, { cap: SLOW, lateral: 4, braking: 4 }),
        [lo, hi] = room(ahead);
      d.s = ahead;
      d.v = SLOW;
      d.rooms = room;
      d.right = d.lane = i === 1 ? (lo + hi) / 2 : hi - 1.1;
      return { d, a: new Actor(ctx, { kind: ['minivan', 'sedan_mid', 'pickup'][i], seed: 5 + i * 4 }) };
    });
    M.wheel = (I, again) => this.steer(I, again);
    this.wheel = 1;
    this.foot = true;
    this.act = 'film';
    this.others(1e-3);
  }

  /** false: it is over */
  update(dt: number): boolean {
    const { ctx, M } = this.R,
      p = ctx.player;
    if (this.act === 'wait') return true;
    this.t += dt;
    if (this.act === 'mission') return this.epilogue(dt);
    this.clock(ctx.r.env.hour < LATEST ? RATE : 0);
    if (this.path) {
      this.s = this.path.find(p.pos[0], p.pos[2], this.s, 30, 90).s;
      if (this.wheel > 0 || this.foot) {
        this.eyes!.line.lane = this.beside * (1 - smoothstep(1850, 2150, this.s));
        this.eyes!.look(dt);
        this.pilot.update(dt);
      }
      this.others(dt);
      this.signals();
    }
    if (this.act === 'film') {
      this.film();
      return true;
    }
    this.free += dt;
    this.handOver(dt);
    if (!this.called && (this.path ? p.pos[0] > CALL || this.free > 60 : this.free > 8)) {
      this.called = true;
      M.save.first('opening');
      void M.talk.say(text.opening.map(t => [BEV, t]));
      const m = M.marks.find(m => m.id === FIRST);
      if (m) M.setWaypoint(m.pos);
      ctx.weather.set('overcast', 60);
    }
    const o = M.offer;
    if (
      this.called &&
      o?.def.id === FIRST &&
      o.dist < RING.start &&
      Math.abs(p.speed) * 3.6 < 60 &&
      ctx.mode === 'drive'
    )
      void M.start(FIRST);
    return this.t < 600;
  }

  /** M01 is on: only the clock still belongs to the opening */
  begun() {
    if (this.called) this.R.M.setWaypoint(null);
    this.clear();
    this.act = 'mission';
    this.clock(RATE);
  }

  /** its result is there: the player's own clock, and the sun comes through */
  finished() {
    this.won = true;
    this.light();
    this.R.ctx.weather.set('cloudy', 40);
  }

  /** When the card is gone the map opens by itself, once, for six seconds. */
  private epilogue(dt: number): boolean {
    const { ctx } = this.R,
      I = ctx.input as Hands;
    if (!this.won || this.looks > 5) return false;
    if ((this.after += dt) < 1.4 + this.looks * 0.5) return true;
    this.looks++;
    press(I, 'map', false);
    setTimeout(() => {
      if (ctx.mode !== 'map') return;
      this.looks = 9;
      setTimeout(() => {
        if (ctx.mode === 'map' && (I.idle ?? 9) > 4) press(I, 'map', true);
      }, 6000);
    }, 250);
    return true;
  }

  // ---------------------------------------------------------------- three shots
  private film() {
    const { ctx, M } = this.R,
      C = ctx.camera,
      I = ctx.input,
      skip =
        ctx.settings.reduceMotion ||
        (this.t > 0.4 && (this.touched() || I.pressed('confirm') || I.pressed('interact'))),
      n = skip ? 3 : CUTS.filter(c => this.t >= c).length;
    if (n === this.shot) return;
    this.shot = n;
    if (n === 3) {
      if (skip && C.mode === 'scripted') C.script([]);
      this.act = 'road';
      M.prompt('throttle', 'Accelerate');
      return;
    }
    if (ctx.r.camera) ctx.r.camera.cut = true;
    C.script(this.keys(n));
    const one = text.stations[0],
      line = one.links.find(l => l.includes('seven-eleven'));
    if (n === 2 && line && ctx.audio.station === one.name) void M.talk.say([['PHILIPPA', line]], { prio: 0, ttl: 5 });
  }

  private keys(n: number): CameraKey[] {
    if (n === 0)
      return [
        { t: 0, pos: [1.75, 0.45, 0.95], target: [1.35, 0.8, -8], fov: 37.8, local: true },
        { t: 2.4, pos: [1.8, 0.48, 0.5], target: [1.3, 0.85, -8], fov: 37.8, local: true },
      ];
    if (n === 2)
      return [
        { t: 0, pos: [0.7, 5.6, 13], target: [0, 1.4, -10], fov: 40, local: true },
        { t: CUTS[2] - CUTS[1] - 0.02, pos: [0, 2.05, 5.7], target: [0, 1.1, -8], fov: 44, local: true },
      ];
    // from the edge of the road 80 m ahead, turning with the car
    const P = this.path!,
      at = (s: number, right: number, up: number): Vec3 => {
        const c = P.at(s),
          y = P.yaw(s, 6);
        return [c[0] + Math.cos(y) * right, c[1] + up, c[2] - Math.sin(y) * right];
      },
      pos = at(this.s + 80, 1.9, 1.15);
    return Array.from({ length: 10 }, (_, i) => ({
      t: i * 0.27,
      pos,
      target: at(this.s + CRUISE * i * 0.27, this.beside, 0.85),
      fov: 16,
    }));
  }

  // ---------------------------------------------------------------- from the pilot's hands into yours
  private pedal() {
    const I = this.R.ctx.input;
    return I.held('throttle' as Action) || I.held('brake' as Action);
  }

  private touched() {
    const I = this.R.ctx.input as Hands;
    return (
      this.pedal() ||
      I.held('steerLeft' as Action) ||
      I.held('steerRight' as Action) ||
      (I.device === 'gamepad' && (I.idle ?? 9) < 0.05)
    );
  }

  /** The wheel goes over within a second of the first touch, the speed stays until the first pedal. Nobody ever has to:
   *  the pilot knows the way. */
  private handOver(dt: number) {
    if (!this.wheel && !this.foot) return;
    const { M } = this.R;
    this.letting ||= this.touched();
    if (this.letting) this.wheel = Math.max(0, this.wheel - dt);
    if (this.foot && (this.pedal() || (this.wheel < 1 && Math.abs(this.pilot.error) > 12))) {
      this.foot = false;
      M.prompt(null);
    }
    if (!this.wheel && !this.foot) M.wheel = null;
  }

  /** After the player's own input was read, once a frame and `again` once a physics step. The step only writes while
   *  somebody touches something: what still stands there is ours. */
  private steer(I: InputApi, again: boolean) {
    const w = this.wrote,
      k = this.wheel;
    if (this.R.ctx.mode !== 'drive' || (again && I.steer === w[0] && I.throttle === w[1] && I.brake === w[2])) return;
    I.steer += (this.pilot.steer - I.steer) * k;
    if (this.foot) {
      I.throttle = this.pilot.throttle;
      I.brake = this.pilot.brake;
    }
    if (this.act === 'film') I.handbrake = 0;
    this.wrote = [I.steer, I.throttle, I.brake];
  }

  // ---------------------------------------------------------------- the road
  private others(dt: number) {
    const { ctx } = this.R,
      p = ctx.player,
      me: Other = {
        pos: p.pos,
        vel: p.vel,
        yaw: p.yaw,
        half: [p.dims.width / 2, p.dims.height / 2, p.dims.length / 2],
      };
    this.cars = this.cars.filter(({ a, d }) => {
      const was = a.loose > 0;
      if (!a.tumble(dt)) {
        if (was) d.resume(a.pos, 0);
        d.update(dt, [me, ...ctx.traffic.near(a.pos, 80).filter(o => o !== a.agent)], a.spec.half);
        a.place(d.point(), d.path.yaw(d.s, 6), d.v, dt);
      }
      if (flat(a.pos, p.pos) < 420 && d.s < d.path.length - 5) return true;
      a.remove();
      return false;
    });
  }

  /** The first light is green, this once. The next one turns yellow in front of your nose: stop or don't, both are
   *  right. After that nobody waits longer than five seconds, not today. */
  private signals() {
    const { ctx } = this.R,
      v = Math.abs(ctx.player.speed);
    for (const [i, l] of this.lights.entries()) {
      const left = l.s - this.s,
        S = l.signal,
        g = S.groups[l.group],
        mod = (x: number) => ((x % S.cycle) + S.cycle) % S.cycle;
      if (left < -6 || left > (i > 1 ? 60 : 260) || l.turned || (i < 2 && v < 3)) continue;
      if (!this.offsets.has(S)) this.offsets.set(S, S.offset);
      const on = mod(ctx.time - S.offset - g.green[0]),
        len = mod(g.green[1] - g.green[0]);
      if (i > 1) {
        if (on > len + g.yellow && on < S.cycle - 5) S.offset = ctx.time - g.green[0] + 5;
      } else if (i && left < v * 1.7) {
        l.turned = true;
        S.offset = ctx.time - g.green[1];
      } else if (on > len - 3) S.offset = ctx.time - g.green[0] - 1;
    }
  }

  // ---------------------------------------------------------------- and everything as it was
  /** The opening's own clock. A setting that was changed meanwhile counts from its end. */
  private clock(rate: number) {
    const W = this.R.ctx.weather;
    if (this.won) return;
    if (W.dayRate !== this.set.rate) this.was.rate = W.dayRate;
    W.dayRate = this.set.rate = rate;
  }

  private light() {
    const W = this.R.ctx.weather;
    W.even = this.was.even;
    if (W.dayRate === this.set.rate) W.dayRate = this.was.rate;
  }

  private clear() {
    const { M, ctx } = this.R;
    if (this.act === 'film' && ctx.camera.mode === 'scripted') ctx.camera.script([]);
    M.wheel = null;
    if (M.hint?.action === 'throttle') M.prompt(null);
    for (const { a } of this.cars) a.remove();
    this.cars = [];
    for (const [s, o] of this.offsets) s.offset = o;
    this.offsets.clear();
  }

  end() {
    if (this.over) return;
    this.over = true;
    this.clear();
    const { ctx } = this.R,
      { traffic: T, people: P } = ctx;
    if (ctx.mode !== 'title' && !this.won) this.light();
    ctx.weather.even = this.was.even;
    if (T.density === this.set.cars) T.density = this.was.cars;
    if (P.density === this.set.people) P.density = this.was.people;
  }
}

/** A key that nobody pressed. Everybody who asks in this frame hears yes; with `once` the first one who asks, whenever
 *  that is within half a second. */
function press(I: InputApi, a: Action, once: boolean) {
  const own = I.pressed,
    back = () => {
      if (I.pressed === mine) I.pressed = own;
    },
    mine = (b: Action) => {
      if (b !== a) return own.call(I, b);
      if (once) back();
      return true;
    };
  I.pressed = mine;
  setTimeout(back, once ? 500 : 0);
}
