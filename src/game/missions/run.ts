/** Runs one attempt at one mission. The mission is a plain async function (see m01.ts); this class is the `m` it talks
 *  to. Checkpoints: every `await m.stage(...)` is one. After a failure the whole function runs again with a new Run:
 *  set-up code rebuilds the parts, finished stages return their old result without running, and the stage that failed
 *  starts with the car, the clock, `m.state` and all parts as they were. */
import type {
  Action,
  Ctx,
  Medal,
  MissionAdvice,
  MissionClock,
  MissionCourse,
  MissionDef,
  MissionDrive,
  MissionPart,
  MissionPlace,
  MissionRun,
  MissionWhen,
  WeatherName,
} from '../api';
import type { Vec3 } from '../../core/math';
import { clamp, headingLerp } from './run_math';
import { MEDALS } from '../progress';
import { courseOf, flat, headingTo, places, routes, type Gps, type Streets } from './run_route';
import { Costs, ease, goldTime, medalFor, mmss, show } from './run_cost';
import { story, type Line, type Talk } from './run_talk';

export class MissionFail extends Error {
  constructor(
    readonly kind: 'fail' | 'quit',
    readonly reason = '',
  ) {
    super(`mission ${kind}: ${reason}`);
  }
}

export interface Result {
  score: number;
  medal: Medal | null;
  time: number;
  title: string;
  lines: [string, string][];
}

/** What the runner needs from the missions module */
export interface Host {
  ctx: Ctx;
  streets: Streets;
  gps: Gps;
  talk: Talk;
  /** the attempt that is on now: an old one that ends late must not clear its screen */
  run: Run | null;
  prompt(a: Action | null, text?: string): void;
  /** the result is fixed */
  finish(): void;
  /** place the car without a fade */
  put(pos: Vec3, yaw: number, speed: number): void;
}

interface Snap {
  k: number;
  pos: Vec3;
  yaw: number;
  speed: number;
  t: number;
  penalty: number;
  score: number;
  state: string;
  parts: unknown[];
  results: unknown[];
  counts: [string, number][];
  costs: string;
  driven: number;
}

/** What survives a retry: the checkpoint and what the player has already heard. */
export class Session {
  snap: Snap | null = null;
  tries = 1;
  /** a checkpoint was used: gold is off the table */
  patched = false;
  heard = new Set<string>();

  constructor(
    readonly def: MissionDef,
    readonly pace: number,
    readonly length: number,
  ) {}
}

interface Wait {
  test(dt: number): boolean;
  done(): void;
}

interface Trigger {
  w: MissionWhen;
  f(e: any): void;
  age: number;
  n: number;
  was: boolean;
}

class Scope {
  parts: MissionPart[] = [];
  waits = new Set<Wait>();
  triggers = new Set<Trigger>();
  offs: (() => void)[] = [];

  close() {
    this.waits.clear();
    this.triggers.clear();
    for (const p of this.parts.reverse()) quietly(() => p.dispose?.());
    for (const f of this.offs.reverse()) quietly(f);
    this.parts = [];
    this.offs = [];
  }
}

const quietly = (f: () => void) => {
  try {
    f();
  } catch (e) {
    console.error('[mission] clean-up', e);
  }
};

const EVENTS = ['near-miss', 'collision', 'red-light', 'speeding', 'dodge', 'prop-hit', 'reset'] as const;

export class Run implements MissionRun {
  readonly ctx: Ctx;
  readonly def: MissionDef;
  score = 0;
  state: Record<string, any> = {};
  fresh: boolean;
  pace: number;
  advice: MissionAdvice = {};
  left = 0;
  readonly clock: MissionClock;
  readonly costs: Costs;
  result: Result | null = null;
  /** ended, whatever the reason */
  over = false;
  /** the car has to stand here (for the pilot and for the cost of stopping) */
  goal: { pos: Vec3; stop: boolean; radius: number } | null = null;
  private scopes = [new Scope()];
  private k = 0;
  private results: unknown[] = [];
  private counts = new Map<string, number>();
  private calls = 0;
  private total = 0;
  private driven = 0;
  private text = '';
  private tick = 0;
  private stood = 0;
  private moved = false;
  private roadT = 0;
  private road = '';
  private tape: { t: number; pos: Vec3; clock: number; penalty: number; score: number; parts: unknown[] }[] = [];
  private kill!: (e: MissionFail) => void;
  private dead: Promise<never>;

  constructor(
    private host: Host,
    readonly ses: Session,
  ) {
    this.ctx = host.ctx;
    this.def = ses.def;
    this.fresh = ses.snap === null;
    this.pace = ses.pace;
    this.costs = new Costs(this.ctx);
    this.dead = new Promise((_, no) => (this.kill = no));
    this.dead.catch(() => {});
    this.clock = { t: 0, penalty: 0, running: false, show: this.def.metric === 'time' ? t => mmss(t, true) : null };
    const b = this.ctx.bus,
      off = this.scopes[0].offs;
    for (const k of EVENTS)
      off.push(
        b.on(k, (e: any) => {
          if (k === 'collision' && this.clock.running) this.costs.hit(e.other, e.speed);
          this.signal(k, e);
        }),
      );
    off.push(
      b.on('horn', e => {
        if (e.on) this.signal('horn', e);
      }),
      b.on('rewind', e => {
        if (!e.on) this.rewound();
      }),
    );
  }

  // ---------------------------------------------------------------- life
  /** Runs the script to its end. Never throws: a failure comes back as a value. */
  async play(): Promise<Result | MissionFail> {
    try {
      await Promise.race([this.def.run(this), this.dead]);
      this.finish();
      await this.wait(0.2);
      await this.until(() => !this.host.talk.busy);
      return this.result!;
    } catch (e) {
      if (e instanceof MissionFail) return e;
      console.error(`[mission ${this.def.id}]`, e);
      return new MissionFail('fail', 'This one broke. That is on us, not on you.');
    } finally {
      this.hush();
    }
  }

  abort(e: MissionFail) {
    if (!this.over) {
      this.over = true;
      this.kill(e);
    }
  }

  /** The last word is said: nothing is asked or shown any more, but whoever stands or drives there goes on doing so
   *  behind the card. */
  private hush() {
    this.over = true;
    this.kill(new MissionFail('quit'));
    for (const s of this.scopes) {
      s.waits.clear();
      s.triggers.clear();
    }
    for (const f of this.meterOffs) f();
    this.meterOffs.clear();
    const h = this.host,
      H = this.ctx.hud;
    if (h.run && h.run !== this) return;
    h.talk.clear();
    h.prompt(null);
    h.gps.set(null);
    this.goal = null;
    H.objective(null);
    H.timer(null);
  }

  /** The card is gone: everything the mission made disappears. */
  end() {
    if (this.ended) return;
    this.ended = true;
    if (!this.over) this.abort(new MissionFail('quit'));
    for (const s of this.scopes.reverse()) s.close();
    this.scopes = [new Scope()];
  }

  private ended = false;
  private meterOffs = new Set<() => void>();

  /** true while the script hurries through finished stages to the checkpoint */
  private get hurry() {
    return this.ses.snap !== null && this.k <= this.ses.snap.k && !this.inside;
  }

  private inside = false;

  private check() {
    if (this.over) throw new MissionFail('quit');
    if (this.hurry && ++this.calls > 5000)
      throw new Error('the script never reaches its checkpoint: a loop between stages has to end by itself');
  }

  private get scope() {
    return this.scopes[this.scopes.length - 1];
  }

  /** every promise handed out ends when the mission ends, and may be ignored */
  private guard<T>(p: Promise<T>): Promise<T> {
    const q = Promise.race([p, this.dead]);
    q.catch(() => {});
    return q;
  }

  private poll(test: (dt: number) => boolean): Promise<void> {
    return this.guard(new Promise(done => this.scope.waits.add({ test, done })));
  }

  update(dt: number) {
    if (this.ended || dt <= 0) return;
    const p = this.ctx.player,
      c = this.clock,
      g = this.host.gps,
      H = this.ctx.hud;
    if (this.over) {
      for (const s of this.scopes)
        for (const q of [...s.parts])
          try {
            q.update?.(dt);
          } catch {
            /* it wanted something from a mission that is over */
          }
      return;
    }
    try {
      if (c.running) {
        c.t += dt;
        this.costs.update(dt, (!!this.goal?.stop && flat(p.pos, this.goal.pos) < 30) || !!this.advice.wait);
      }
      g.update(dt);
      this.left = g.left;
      if (g.renewed > this.renewed) {
        this.renewed = g.renewed;
        this.signal('off-route');
      }
      if ((this.roadT -= dt) <= 0) {
        this.roadT = 0.25;
        this.road = this.ctx.city.nearestRoad(p.pos[0], p.pos[2], p.pos[1], 25)?.edge.name ?? '';
      }
      if (Math.abs(p.speed) < 0.3) {
        if (this.moved && (this.stood += dt) > 0.3) {
          this.moved = false;
          this.signal('stop');
        }
      } else {
        this.stood = 0;
        if (Math.abs(p.speed) > 3) this.moved = true;
      }
      if (this.ctx.input.pressed('interact')) this.signal('interact');
      for (const s of this.scopes) for (const q of [...s.parts]) q.update?.(dt);
      for (const s of this.scopes)
        for (const t of [...s.triggers]) {
          t.age += dt;
          if (t.w.on) continue;
          const now = this.holds(t);
          if (now && !t.was) {
            if (t.w.nth !== 0) s.triggers.delete(t);
            t.f(undefined);
          }
          t.was = now;
        }
      if (c.limit !== undefined && c.running && c.t + c.penalty >= c.limit) this.fail(c.failText ?? 'Out of time');
      for (const s of this.scopes)
        for (const w of [...s.waits])
          if (w.test(dt)) {
            s.waits.delete(w);
            w.done();
          }
      if ((this.tick -= dt) <= 0) {
        this.tick = 0.1;
        this.record();
        if (c.show && !this.result)
          H.timer(c.show(c.t + c.penalty), c.limit !== undefined && c.limit - c.t - c.penalty < 20);
      }
    } catch (e) {
      this.abort(
        e instanceof MissionFail
          ? e
          : (console.error(`[mission ${this.def.id}]`, e),
            new MissionFail('fail', 'This one broke. That is on us, not on you.')),
      );
    }
  }

  private renewed = 0;

  // ---------------------------------------------------------------- triggers
  private holds(t: Trigger): boolean {
    const w = t.w,
      p = this.ctx.player,
      v = Math.abs(p.speed) * 3.6,
      c = this.clock;
    return (
      (w.after === undefined || t.age >= w.after) &&
      (w.near === undefined || this.by(w.near, w.r ?? 45)) &&
      (w.left === undefined || (this.total > 0 && this.left / this.total <= w.left)) &&
      (w.secondsLeft === undefined || (c.limit !== undefined && c.limit - c.t - c.penalty <= w.secondsLeft)) &&
      (w.over === undefined || v > w.over) &&
      (w.under === undefined || v < w.under) &&
      (w.road === undefined || this.road.startsWith(w.road)) &&
      (w.when === undefined || w.when())
    );
  }

  /** Near a place. On a small map the mission's places are squeezed together and may lie beside the line: there it is
   *  enough to pass them. */
  private by(place: MissionPlace, r: number): boolean {
    const { streets: S, gps } = this.host,
      q = S.where(place);
    if (flat(this.ctx.player.pos, q) < r) return true;
    if (!S.fitted || !gps.path || typeof place !== 'string') return false;
    const f = gps.path.find(q[0], q[2]);
    return f.d < 260 && Math.abs(gps.along - f.s) < r;
  }

  on(when: MissionWhen, f: (e: any) => void) {
    this.check();
    const t: Trigger = { w: when, f, age: 0, n: 0, was: false },
      s = this.scope;
    s.triggers.add(t);
    return () => {
      s.triggers.delete(t);
    };
  }

  /** is anybody waiting for this event */
  listens(event: string) {
    return this.scopes.some(s => [...s.triggers].some(t => t.w.on === event));
  }

  signal(event: string, data?: any) {
    if (this.over) return;
    this.counts.set(event, (this.counts.get(event) ?? 0) + 1);
    for (const s of this.scopes)
      for (const t of [...s.triggers]) {
        if (t.w.on !== event || (t.w.side && data?.side !== (t.w.side === 'left' ? -1 : 1)) || !this.holds(t)) continue;
        t.n++;
        const nth = t.w.nth ?? 1;
        if (nth && t.n < nth) continue;
        if (nth) s.triggers.delete(t);
        t.f(data);
      }
  }

  // ---------------------------------------------------------------- words
  say(who: string, line: string, seconds?: number): Promise<void> {
    this.check();
    if (this.hurry) return Promise.resolve();
    return this.guard(this.host.talk.say([[who, line]], { seconds }).then(() => {}));
  }

  cue(name: string, when?: MissionWhen): Promise<void> {
    this.check();
    const lines: Line[] | undefined = story[this.def.id]?.lines[name],
      ses = this.ses;
    if (!lines) {
      console.warn(`[mission ${this.def.id}] the dossier has no cue "${name}"`);
      return Promise.resolve();
    }
    const go = (ttl: number): Promise<void> => {
      if (ses.heard.has(name)) return Promise.resolve();
      ses.heard.add(name);
      if (lines[0][0] === 'TO ALL RESIDENTS') {
        this.ctx.hud.toast(lines[0][0], lines[0][1], 9);
        return this.wait(3);
      }
      return this.host.talk.say(lines, { ttl }).then(() => {});
    };
    if (!when) return this.hurry ? (ses.heard.add(name), Promise.resolve()) : this.guard(go(60));
    if (ses.heard.has(name)) return Promise.resolve();
    return this.guard(new Promise(done => this.on(when, () => void go(when.near || when.on ? 15 : 40).then(done))));
  }

  objective(text: string, target?: Vec3) {
    this.check();
    if (this.hurry) return;
    this.text = text;
    this.ctx.hud.objective(text);
    if (target) this.host.gps.set(this.host.streets.spot(target));
  }

  hint(a: Action | null, text = '') {
    if (!this.hurry) this.host.prompt(a, text);
  }

  // ---------------------------------------------------------------- course of events
  async stage<T = void>(objective: string, f: () => Promise<T>): Promise<T> {
    this.check();
    if (this.inside) throw new Error('stages do not nest');
    const k = this.k,
      snap = this.ses.snap;
    if (snap && k < snap.k) {
      this.k++;
      this.results[k] = snap.results[k];
      return snap.results[k] as T;
    }
    this.inside = true;
    if (snap && k === snap.k) this.restore(snap);
    else this.ses.snap = this.snapshot(k);
    this.k++;
    const s = new Scope();
    this.scopes.push(s);
    this.objective(objective);
    if (k) {
      this.ctx.bus.emit('mission', { id: this.def.id, phase: 'stage', stage: k });
      if (!snap || k > snap.k) this.ctx.audio.play('checkpoint');
    }
    try {
      const r = await this.guard(f());
      this.results[k] = r;
      return r;
    } finally {
      this.inside = false;
      s.close();
      this.scopes.splice(this.scopes.indexOf(s), 1);
      this.goal = null;
      if (!this.over) {
        this.host.gps.set(null);
        this.host.prompt(null);
        this.total = 0;
      }
    }
  }

  private snapshot(k: number): Snap {
    const p = this.ctx.player,
      c = this.clock;
    return {
      k,
      pos: [...p.pos],
      yaw: p.yaw,
      speed: p.speed,
      t: c.t,
      penalty: c.penalty,
      score: this.score,
      state: JSON.stringify(this.state),
      parts: this.scopes[0].parts.map(q => copy(q.save?.())),
      results: this.results.slice(0, k),
      counts: [...this.counts],
      costs: JSON.stringify(this.costs.list),
      driven: this.driven,
    };
  }

  private restore(s: Snap) {
    const c = this.clock;
    this.host.put(s.pos, s.yaw, clamp(s.speed, 0, 14));
    c.t = s.t;
    c.penalty = s.penalty;
    this.score = s.score;
    this.state = JSON.parse(s.state);
    this.counts = new Map(s.counts);
    this.costs.list = JSON.parse(s.costs);
    this.driven = s.driven;
    this.tape = [];
    this.scopes[0].parts.forEach((q, i) => {
      if (s.parts[i] !== undefined) q.load?.(copy(s.parts[i]));
    });
  }

  /** The tape for the player's rewind: four times a second for 26 seconds. */
  private record() {
    const p = this.ctx.player,
      c = this.clock,
      t = this.ctx.time;
    if ((p as { rewinding?: number }).rewinding || t - (this.tape[this.tape.length - 1]?.t ?? -9) < 0.25) return;
    this.tape.push({
      t,
      pos: [...p.pos],
      clock: c.t,
      penalty: c.penalty,
      score: this.score,
      parts: this.scopes[0].parts.map(q => copy(q.save?.())),
    });
    if (this.tape.length > 104) this.tape.shift();
  }

  private rewound() {
    const p = this.ctx.player.pos;
    let b = -1,
      bd = 12;
    for (let i = this.tape.length - 1; i >= 0; i--) {
      const d = flat(this.tape[i].pos, p);
      if (d < bd) {
        bd = d;
        b = i;
      } else if (b >= 0 && d > bd + 15) break;
    }
    if (b < 0 || this.result) return;
    const q = this.tape[b],
      c = this.clock;
    c.t = q.clock;
    c.penalty = q.penalty;
    this.score = q.score;
    this.scopes[0].parts.forEach((x, i) => {
      if (q.parts[i] !== undefined) x.load?.(copy(q.parts[i]));
    });
    this.tape.length = b + 1;
    this.host.gps.relocate();
  }

  async drive(to: MissionPlace, o: MissionDrive = {}): Promise<void> {
    this.check();
    if (this.hurry) return;
    const { streets, gps } = this.host,
      { ctx } = this,
      row = typeof to === 'string' && !places[to] ? routes[to] : undefined,
      dest = row ? row.via[row.via.length - 1] : to,
      via = typeof o.via === 'string' ? routes[o.via].via.slice(1, -1) : (o.via ?? row?.via.slice(1, -1) ?? []);
    // a corner that is only passed counts from whichever street one comes, so it is the crossing that has to be reached
    // and not a point beside it
    const before = via.length ? streets.where(via[via.length - 1]) : ctx.player.pos,
      still = o.stop || o.curb,
      spot = still
        ? streets.stand(dest, headingTo(before, streets.where(dest)))
        : streets.spot(dest, headingTo(before, streets.where(dest))),
      last = !still && (o.gates || streets.goalNodes(spot).length) ? streets.gate(spot) : null,
      pos = last ? last.pos : o.stop || o.curb ? spot.curb : spot.pos,
      radius = Math.max(o.radius ?? (o.stop ? 8 : 14), last?.r ?? 0);
    const corners = via.map(v => streets.spot(v)),
      t0 = this.clock.t;
    gps.set(spot, corners, o.line !== false, o.gates);
    this.renewed = 0;
    this.total = this.left = gps.left;
    const goal = (this.goal = { pos, stop: !!o.stop, radius }),
      kind = o.marker === undefined ? (o.stop ? 'goal' : 'checkpoint') : o.marker,
      m = kind
        ? ctx.fx.marker(pos, {
            kind,
            radius: last ? last.wide : Math.max(3, radius - 2),
            yaw: last && gps.path ? gps.path.yaw(Math.max(0, gps.path.length - 14), 8) : spot.yaw,
          })
        : null;
    let told = !o.arriving;
    // gates stand in the crossing, square to the street one comes from; only the next one is there
    let s = 0;
    const G = o.gates
      ? corners.map(v => {
          const c = streets.corner(v),
            P = gps.path;
          if (P) s = P.pass(c.pos[0], c.pos[2], s);
          return { ...c, yaw: P ? P.yaw(Math.max(0, s - 14), 8) : v.yaw };
        })
      : [];
    let next = 0,
      gate: { remove(): void } | null = null;
    const hang = () => {
      gate?.remove();
      const g = G[next];
      gate = g && o.line !== false ? ctx.fx.marker(g.pos, { kind: 'gate', radius: g.wide, yaw: g.yaw }) : null;
    };
    hang();
    const off = () => {
      m?.remove();
      gate?.remove();
      gate = null;
      if (this.goal === goal) this.goal = null;
    };
    this.scope.offs.push(off);
    await this.poll(() => {
      const p = ctx.player,
        d = flat(p.pos, pos),
        g = G[next];
      if (g && flat(p.pos, g.pos) < g.r && Math.abs(p.pos[1] - g.pos[1]) < 6) {
        next++;
        gps.pass();
        hang();
        ctx.audio.play('checkpoint');
        this.signal('gate', { i: next - 1, n: G.length, t: this.clock.t - t0, road: g.road });
      }
      if (!told && this.left < 150) {
        told = true;
        this.objective(o.arriving!);
      }
      return next >= G.length && d < radius && Math.abs(p.pos[1] - pos[1]) < 5 && (!o.stop || Math.abs(p.speed) < 0.5);
    });
    this.driven += this.total;
    off();
    gps.set(null);
    if (told && o.arriving) this.objective(this.text);
    if (!o.stop) ctx.audio.play('checkpoint');
  }

  async reach(p: Vec3, radius: number, o: { stop?: boolean; marker?: 'checkpoint' | 'goal' | 'pickup' } = {}) {
    return this.drive(p, { radius, stop: o.stop, marker: o.marker });
  }

  async race(points: MissionPlace[], o: { laps?: number } = {}): Promise<number> {
    const t0 = this.clock.t,
      all = Array.from({ length: o.laps ?? 1 }, () => points).flat(),
      end = all.pop()!;
    await this.drive(end, { via: all, gates: true, marker: 'gate', radius: 16 });
    return this.clock.t - t0;
  }

  wait(seconds: number) {
    this.check();
    if (this.hurry) return Promise.resolve();
    let t = seconds;
    return this.poll(dt => (t -= dt) <= 0);
  }

  until(f: () => boolean) {
    this.check();
    return this.hurry ? Promise.resolve() : this.poll(() => f());
  }

  async press(a: Action, text: string, hold = 0, ready?: () => boolean) {
    this.check();
    if (this.hurry) return;
    const I = this.ctx.input;
    let h = 0;
    await this.poll(dt => {
      const ok = !ready || ready();
      this.host.prompt(ok ? a : null, text);
      this.advice.press = ok ? a : null;
      if (!ok) {
        h = 0;
        return false;
      }
      if (!hold) return I.pressed(a);
      h = I.held(a) ? h + dt : 0;
      return h >= hold;
    });
    this.advice.press = null;
    this.host.prompt(null);
  }

  async travel(to: MissionPlace, toward?: MissionPlace) {
    this.check();
    if (this.hurry) return;
    const s = this.at(to, toward),
      run = this.clock.running;
    this.clock.running = false;
    await this.guard(this.ctx.travel(s.pos, s.yaw));
    this.clock.running = run;
  }

  sky(o: { hour?: number; doy?: number; weather?: WeatherName; seconds?: number }) {
    this.check();
    const { r, weather } = this.ctx,
      T = this.hurry ? 0 : (o.seconds ?? 0);
    if (o.doy !== undefined) r.env.doy = o.doy;
    if (o.weather && o.weather !== weather.name) weather.set(o.weather, Math.max(0.01, T));
    if (o.hour === undefined) return;
    if (T <= 0) {
      weather.setHour(o.hour);
      return;
    }
    const h0 = r.env.hour,
      d = headingLerp(h0, o.hour, 24);
    let t = 0;
    this.onUpdate(dt => {
      if (t < T) {
        t = Math.min(T, t + dt);
        weather.setHour(h0 + (d * t) / T);
      }
    });
  }

  // ---------------------------------------------------------------- rules
  timer(seconds: number, label = '') {
    const c = this.clock,
      t = {
        left: seconds,
        add: (s: number) => {
          t.left += s;
        },
        stop: () => {
          off();
          this.ctx.hud.timer(null);
        },
      },
      off = this.onUpdate(dt => {
        t.left -= dt;
        this.ctx.hud.timer(`${label ? label + ' ' : ''}${mmss(t.left)}`, t.left < 15);
        if (t.left <= 0) {
          off();
          this.fail('Out of time');
        }
      });
    c.show = null;
    return t;
  }

  penalty(seconds: number, why: string) {
    this.check();
    if (!this.clock.running) return;
    this.clock.penalty += seconds;
    this.costs.add(why, seconds);
    this.signal('penalty', { seconds, why });
    this.ctx.hud.toast(why, `+${seconds} s`, 2.5);
    this.ctx.audio.play('warn');
  }

  private meters = 0;

  meter(
    label: string,
    value: () => number,
    o: { max?: number; warn?: number; failAt?: number; failText?: string } = {},
  ) {
    this.check();
    const id = `m${this.meters++}`,
      max = o.max ?? 1,
      H = this.ctx.hud,
      low = o.failAt !== undefined ? o.failAt < (o.warn ?? max / 2) : false;
    let shown = -1;
    const off = this.onUpdate(() => {
        const v = value(),
          warn = o.warn !== undefined && (low ? v <= o.warn : v >= o.warn),
          q = Math.round((v / max) * 200) + (warn ? 1000 : 0);
        if (q !== shown) {
          shown = q;
          H.meter(id, label, clamp(v / max), warn);
        }
        if (o.failAt !== undefined && this.clock.running && (low ? v <= o.failAt : v >= o.failAt))
          this.fail(o.failText ?? label);
      }),
      end = () => {
        off();
        this.meterOffs.delete(end);
        H.meter(id, null);
      };
    this.meterOffs.add(end);
    this.scope.offs.push(end);
    return end;
  }

  finish(o: { score?: number; medal?: Medal | null; cap?: Medal; title?: string; lines?: [string, string][] } = {}) {
    if (this.result) return;
    this.check();
    const c = this.clock,
      d = this.def,
      time = c.t + c.penalty,
      v = d.metric === 'time' ? time : (o.score ?? this.score);
    c.running = false;
    let medal = o.medal !== undefined ? o.medal : medalFor(d, v, this.pace * ease(this.ctx.settings).medals);
    if (medal === 'gold' && this.ses.patched) medal = 'silver';
    if (medal && o.cap && MEDALS.indexOf(medal) < MEDALS.indexOf(o.cap)) medal = o.cap;
    const lines: [string, string][] = [[d.metric === 'time' ? 'Time' : 'Result', show(d, v)]];
    if (d.metric !== 'time') lines.push(['Time', mmss(time, true)]);
    lines.push(...(o.lines ?? []));
    if (this.ses.patched && medal) lines.push(['Gold', 'needs one clean run']);
    this.result = { score: v, medal, time, title: o.title ?? d.title, lines };
    this.host.gps.set(null);
    this.goal = null;
    this.host.prompt(null);
    this.ctx.hud.timer(null);
    this.ctx.hud.objective(null);
    this.signal('finish');
    this.host.finish();
  }

  fail(reason: string): never {
    throw new MissionFail('fail', reason);
  }

  // ---------------------------------------------------------------- plumbing
  use<T extends MissionPart>(part: T): T {
    this.check();
    this.scope.parts.push(part);
    return part;
  }

  onUpdate(f: (dt: number) => void) {
    this.check();
    const s = this.scope,
      p: MissionPart = { update: f };
    s.parts.push(p);
    return () => {
      const i = s.parts.indexOf(p);
      if (i >= 0) s.parts[i] = {};
    };
  }

  cleanup(f: () => void) {
    this.check();
    this.scope.offs.push(f);
  }

  at(p: MissionPlace, toward?: MissionPlace) {
    const s = this.host.streets;
    return s.spot(p, toward === undefined ? undefined : s.where(toward));
  }

  course(via: string | MissionPlace[], o: { rails?: boolean; side?: number } = {}): MissionCourse {
    const S = this.host.streets,
      ids = typeof via === 'string' ? routes[via].via : via,
      n = ids.length - 1,
      W = ids.map(p => S.where(p)),
      from = S.stand(ids[0], headingTo(W[0], W[1]), true),
      to = S.stand(ids[n], headingTo(W[n - 1], W[n])),
      pl = S.plan(
        from.pos,
        from.yaw,
        to,
        ids.slice(1, -1).map(p => S.spot(p)),
      );
    if (!pl) throw new Error(`no way through ${ids.join(', ')}`);
    return courseOf(S, S.lanePath(pl, { side: o.side, kinds: o.rails ? 'streetcar mixed' : undefined }));
  }

  /** a retry from here cannot be won any more: too little time for the way that is left */
  get hopeless() {
    const s = this.ses.snap,
      c = this.clock;
    return (
      !!s &&
      s.k > 0 &&
      c.limit !== undefined &&
      s.t + s.penalty + goldTime(Math.max(0, this.ses.length - s.driven)) > c.limit
    );
  }
}

const copy = (v: unknown) => (v === undefined ? undefined : structuredClone(v));
