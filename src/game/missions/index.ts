/** The missions module: what can be started where, the way into and out of a mission, retries, results, and the free
 *  city in between. One mission = one file `m01.ts` ... `m17.ts` in this folder with a default export; a file that does
 *  not load costs that mission and not the game. Races, errands and the rest come from src/game/roam.ts. */
import type { CameraKey, Ctx, InputApi, Medal, MissionApi, MissionDef, MissionMark, Route } from '../api';
import type { Vec3 } from '../../core/math';
import { MEDALS, Save } from '../progress';
import { Roam } from '../roam';
import { Skills } from '../skills';
import { flat, Gps, headingTo, routes, Streets, type Place, type Spot } from './run_route';
import { MissionFail, Run, Session, type Host, type Result } from './run';
import { BEV, Talk, text } from './run_talk';
import { ease, goldTime, show } from './run_cost';
import { Rules, RULES, type Rule } from './rules';
import { headingLerp } from './run_math';

const FILES = import.meta.glob('./m[0-9][0-9].ts', { import: 'default' }) as Record<string, () => Promise<MissionDef>>;
/** metres: card slides in, ring in which the key counts, ribbon and marker become visible */
export const RING = { card: 60, start: 14, show: 300 };
/** metres: a route that is shorter does not exist on the loaded (test) map */
const FOLDED = 150;

export interface Prepared {
  start: Spot;
  pace: number;
  length: number;
}

export class Missions implements MissionApi, Host {
  name = 'missions';
  list: MissionDef[] = [];
  active: MissionDef | null = null;
  waypoint: Vec3 | null = null;
  route: Route | null = null;
  along = 0;
  noLine = false;
  offer: MissionApi['offer'] = null;
  hint: MissionApi['hint'] = null;
  countdown: MissionApi['countdown'] = null;
  wantsInteract = false;
  marks: MissionMark[] = [];
  readonly streets: Streets;
  readonly gps: Gps;
  readonly talk: Talk;
  readonly rules: Rules;
  readonly skills: Skills;
  readonly roam: Roam;
  readonly save = new Save();
  run: Run | null = null;
  /** hands on the wheel that are not the player's: braked to a stop, or held on the line with the throttle free */
  hold: 'none' | 'stop' | 'line' = 'none';
  /** or somebody who drives along for a while: called after the player's own input was read, once a frame and `again`
   *  once a physics step */
  wheel: ((I: InputApi, again: boolean) => void) | null = null;
  /** more things to start, added by the free city (races, errands ...) */
  readonly extra: MissionDef[] = [];
  private starts = new Map<string, Spot>();
  private serial = 0;
  private own: Vec3 | null = null;
  private sleeps: { t: number; f: () => void }[] = [];
  private scan = 0;
  private ring: { id: string; m: { remove(): void } } | null = null;
  private off: (() => void)[] = [];
  private skip = false;
  private leave: (() => void) | null = null;

  constructor(readonly ctx: Ctx) {
    this.streets = new Streets(ctx);
    this.gps = new Gps(ctx, this.streets);
    this.talk = new Talk(ctx);
    this.rules = new Rules(ctx, this.streets, { rule: r => this.broken(r), line: l => this.skills.crossed(l) });
    this.skills = new Skills(ctx, this.save, this.rules);
    this.roam = new Roam(this);
    this.save.onRank = name => {
      ctx.hud.toast(name, 'New rank', 6);
      ctx.audio.play('news');
    };
  }

  get progress() {
    return this.save.data.rows as Record<string, { best?: number; medal?: Medal }>;
  }

  get xp() {
    return this.save.data.xp;
  }

  get rank() {
    return this.save.rank;
  }

  get souvenirs() {
    return this.save.data.souvenirs;
  }

  get stats() {
    return this.save.data.stats;
  }

  exportSave() {
    return this.save.text();
  }

  importSave(t: string) {
    const ok = this.save.import(t);
    if (ok) this.place();
    return ok;
  }

  resetSave() {
    this.save.reset();
    this.place();
  }

  async init() {
    this.list = (
      await Promise.all(
        Object.keys(FILES)
          .sort()
          .map(async f => {
            try {
              return await FILES[f]();
            } catch (e) {
              console.error(`[missions] ${f} does not load`, e);
              return null;
            }
          }),
      )
    ).filter(d => d !== null);
    const { ctx } = this,
      I = ctx.input,
      fixed = I.fixed?.bind(I),
      update = I.update?.bind(I);
    I.fixed = h => {
      fixed?.(h);
      this.hands(true);
    };
    I.update = (dt, real) => {
      update?.(dt, real);
      this.hands(false);
    };
    await this.roam.load();
    const go = () => {
      this.roam.open();
      this.place();
    };
    if (this.streets.ready) go();
    else {
      const off = ctx.bus.on('city', () => {
        off();
        go();
      });
      this.off.push(off);
    }
    this.off.push(ctx.bus.on('teleport', () => this.roam.moved()));
  }

  dispose() {
    this.quit();
    this.roam.dispose();
    this.skills.dispose();
    for (const f of this.off) f();
  }

  private hands(again: boolean) {
    const I = this.ctx.input;
    if (this.hold === 'none') return this.wheel?.(I, again);
    const v = Math.abs(this.ctx.player.speed);
    if (this.hold === 'line') {
      I.brake = 0;
      I.handbrake = 1;
      return;
    }
    I.throttle = 0;
    I.brake = v > 1 ? 0.75 : 0;
    I.handbrake = v > 1 ? 0 : 1;
  }

  // ---------------------------------------------------------------- places
  get all() {
    return [...this.list, ...this.extra];
  }

  def(id: string) {
    return this.all.find(d => d.id === id || d.slug === id);
  }

  done(id: string) {
    return (this.save.data.rows[id]?.n ?? 0) > 0;
  }

  get finished() {
    return this.list.filter(d => this.done(d.id)).length;
  }

  open(d: MissionDef) {
    return (d.unlockAt ?? 0) <= this.finished && (d.unlockAfter ?? []).every(i => this.done(i));
  }

  /** Every place the mission drives to: in a small test city they are squeezed onto the map together. */
  private placesOf(d: MissionDef): Place[] {
    return [...new Set<Place>([d.start, ...(d.routes ?? []).flatMap(r => routes[r]?.via ?? [])])];
  }

  /** Where it starts, how long it is, and the factor for its times: 1 in the city the dossier was measured in, on a
   *  smaller map as much as its route is shorter. */
  prepare(d: MissionDef): Prepared {
    const S = this.streets,
      R = (d.routes ?? []).map(r => routes[r]).filter(Boolean);
    S.fit(this.placesOf(d));
    const next = R[0]?.via.find(v => v !== d.start),
      start = S.stand(d.start, next ? headingTo(S.where(d.start), S.where(next)) : NaN, true);
    let now = 0,
      then = 0,
      length = 0;
    for (const r of R) {
      const m = S.measure(r.via),
        laps = r.laps ?? 1;
      now += goldTime(m.city, m.fast) * laps;
      length += (m.city + m.fast) * laps;
      const f = r.dfast ?? r.fast ?? 0;
      then += goldTime((r.d ?? r.m * laps) - f, f);
    }
    const q = then > 0 && now > 0 ? now / then : 1;
    return { start, pace: !S.fitted || Math.abs(q - 1) < 0.06 ? 1 : q, length };
  }

  /** The loaded (test) map has no streets for its route: nothing is left of it, or a corner lies where nobody can turn.
   *  To be asked after prepare(). */
  lacks(d: MissionDef) {
    const S = this.streets,
      R = d.routes ?? [];
    return S.fitted
      ? R.length > 0 && this.prepare(d).length < FOLDED
      : R.some(r => routes[r]?.via.slice(1, -1).some(v => !S.spot(v).nodes.length));
  }

  /** where everything starts; again whenever something opens */
  place() {
    if (!this.streets.ready) return;
    this.starts.clear();
    this.marks = [];
    for (const d of this.all) {
      try {
        const S = this.streets,
          first = routes[d.routes?.[0] ?? '']?.via.find(v => v !== d.start);
        S.fit(this.placesOf(d));
        if (this.lacks(d)) continue;
        const s = S.stand(d.start, first ? headingTo(S.where(d.start), S.where(first)) : NaN, true),
          r = this.save.data.rows[d.id];
        this.starts.set(d.id, s);
        this.marks.push({
          id: d.id,
          kind: d.kind ?? 'mission',
          title: d.title,
          pos: s.curb,
          done: this.done(d.id),
          medal: r?.medal,
          locked: !this.open(d),
        });
      } catch (e) {
        console.warn(`[missions] ${d.id} has no start: ${(e as Error).message}`);
      }
    }
    this.streets.fit(this.active ? this.placesOf(this.active) : []);
    this.marks.push(...this.roam.marks());
  }

  put(pos: Vec3, yaw: number, speed: number) {
    const { ctx } = this;
    ctx.player.teleport(pos, yaw, speed);
    if (ctx.r.camera) ctx.r.camera.cut = true;
    ctx.bus.emit('teleport', { pos, yaw });
  }

  prompt(a: NonNullable<MissionApi['hint']>['action'], t = '') {
    this.hint = a || t ? { action: a, text: t } : null;
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    const { ctx } = this;
    if (ctx.mode === 'boot' || dt <= 0) return;
    if (ctx.mode === 'title') return this.roam.title(dt);
    for (const s of [...this.sleeps])
      if ((s.t -= dt) <= 0) {
        this.sleeps.splice(this.sleeps.indexOf(s), 1);
        s.f();
      }
    if (this.run?.result && ctx.input.pressed('confirm')) this.talk.clear();
    if (this.skip && (ctx.input.pressed('confirm') || ctx.input.pressed('interact') || ctx.input.throttle > 0.5))
      this.leave?.();
    this.talk.update(dt);
    this.rules.update(dt);
    this.skills.update(dt);
    this.run?.update(dt);
    this.roam.update(dt);
    if (!this.active) this.look(dt);
    this.wantsInteract =
      (!this.active && !!this.offer && this.offer.dist < RING.start) ||
      this.hint?.action === 'interact' ||
      !!this.run?.listens('interact');
    if (this.run) {
      const g = this.gps;
      this.noLine = !g.line;
      this.route = g.line ? g.route : null;
      this.along = g.along;
      this.waypoint = g.line && g.target ? g.target.pos : null;
    }
  }

  private opinions = { n: 0, t: -999 };

  /** A traffic rule was broken. In a mission it costs seconds, unless its script listens for it; races and trials have
   *  a permit. In the free city only open doors matter: the chain is gone, and Bev says why, now and then. */
  private broken(r: Rule) {
    const { run, ctx } = this,
      R = RULES[r],
      line = R.lines[this.opinions.n++ % R.lines.length];
    if (r === 'doors') this.skills.passedDoors();
    if (run) {
      const kind = run.def.kind ?? 'mission';
      if (kind === 'race' || kind === 'trial' || !run.clock.running || run.over) return;
      const own = run.listens(r);
      run.signal(r);
      if (own || run.over) return;
      run.penalty(R.seconds, R.why);
      void this.talk.say([[BEV, line]], { prio: 2, ttl: 8 });
    } else if (r === 'doors' && ctx.time - this.opinions.t > 240) {
      this.opinions.t = ctx.time;
      void this.talk.say([[BEV, line]], { prio: 2, ttl: 8 });
    }
  }

  private sleep(t: number) {
    return new Promise<void>(f => this.sleeps.push({ t, f }));
  }

  setWaypoint(p: Vec3 | null) {
    this.own = p;
    if (!this.active) this.waypoint = p;
  }

  // ---------------------------------------------------------------- offers
  /** The nearest thing that can be started: ring on the road, card, hold the key. */
  private look(dt: number) {
    const { ctx } = this,
      p = ctx.player,
      near = this.offer;
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.2;
      let best: MissionDef | null = null,
        bd = RING.show;
      for (const d of this.all) {
        const s = this.starts.get(d.id);
        if (!s || !this.open(d)) continue;
        const r = flat(p.pos, s.curb);
        if (r < bd) {
          bd = r;
          best = d;
        }
      }
      if (best?.id !== this.ring?.id) {
        this.ring?.m.remove();
        this.ring = best
          ? { id: best.id, m: ctx.fx.marker(this.starts.get(best.id)!.curb, { kind: 'pickup', radius: 6 }) }
          : null;
      }
      if (best && bd < RING.card) {
        if (this.offer?.def !== best) {
          this.offer = { def: best, dist: bd, hold: 0 };
          ctx.bus.emit('mission', { id: best.id, phase: 'offer' });
          ctx.audio.play('offer');
        }
        this.offer.dist = bd;
      } else this.offer = null;
    }
    if (!near) return;
    const v = Math.abs(p.speed) * 3.6,
      inside = near.dist < RING.start && v < 60 && ctx.mode === 'drive';
    near.hold = inside && ctx.input.held('interact') ? near.hold + dt / 0.3 : 0;
    if (near.hold >= 1 || (inside && v < 5 && ctx.input.pressed('interact'))) void this.start(near.def.id);
  }

  // ---------------------------------------------------------------- the way in
  async start(id: string) {
    const d = this.def(id);
    if (!d) {
      console.warn(`[missions] there is no mission "${id}"`);
      return;
    }
    if (this.active) this.quit();
    await this.begin(d);
  }

  quit() {
    if (!this.active) return;
    const id = this.active.id;
    this.serial++;
    this.run?.abort(new MissionFail('quit'));
    this.free();
    this.ctx.bus.emit('mission', { id, phase: 'quit' });
  }

  restart(fromStart = false) {
    const r = this.run,
      d = this.active;
    if (!d) return;
    this.serial++;
    r?.abort(new MissionFail('quit'));
    this.home();
    void this.begin(d, r?.ses, fromStart);
  }

  /** hands, camera and light belong to the player again */
  private home() {
    const { ctx } = this;
    this.run?.end();
    this.hold = 'none';
    this.skip = false;
    this.countdown = null;
    ctx.player.control = 1;
    if (ctx.camera.mode === 'scripted') ctx.camera.script([]);
    this.run = null;
    this.route = null;
    this.noLine = false;
    this.hint = null;
  }

  private free() {
    this.home();
    this.active = null;
    this.waypoint = this.own;
    this.scan = 0.6;
    this.talk.clear();
    this.place();
  }

  private async begin(def: MissionDef, ses?: Session, fromStart = false) {
    const { ctx } = this,
      turn = ++this.serial,
      gone = () => turn !== this.serial,
      pl = ctx.player,
      again = ses !== undefined;
    this.active = def;
    this.offer = null;
    this.ring?.m.remove();
    this.ring = null;
    this.waypoint = null;
    this.hold = 'stop';
    const P = this.prepare(def),
      s = P.start;
    ses ??= new Session(def, P.pace, P.length);
    if (again) {
      ses.tries++;
      if (fromStart || ses.snap?.k === 0) ses.snap = null;
      else if (ses.snap) ses.patched = true;
    }
    const far = flat(pl.pos, ses.snap?.pos ?? s.curb) > 350;
    if (!again) {
      ctx.bus.emit('mission', { id: def.id, phase: 'start' });
      ctx.audio.play('start');
      if (!far) {
        for (let i = 0; i < 16 && Math.abs(pl.speed) > 1; i++) await this.sleep(0.1);
        if (gone()) return;
      }
      const e = ctx.r.env,
        change =
          Math.abs(headingLerp(e.hour, def.hour ?? e.hour, 24)) > 1.2 ||
          Math.abs(headingLerp(e.doy, def.doy ?? e.doy, 365)) > 12 ||
          (def.weather && def.weather !== ctx.weather.name);
      if (!far && change) {
        await ctx.hud.fade(1, 0.25);
        if (gone()) return void ctx.hud.fade(0, 0.2);
      }
      const light = () => {
        if (def.doy !== undefined) e.doy = def.doy;
        if (def.hour !== undefined) ctx.weather.setHour(def.hour);
        if (def.weather && def.weather !== ctx.weather.name) ctx.weather.set(def.weather, 0.01);
        if (def.temp !== undefined) (e as { temperature?: number }).temperature = def.temp;
      };
      if (far) {
        const off = ctx.bus.on('teleport', light);
        await ctx.travel(s.curb, s.yaw);
        off();
        light();
      } else {
        light();
        this.put(s.curb, s.yaw, 0);
      }
      if (!far && change) void ctx.hud.fade(0, 0.3);
    } else if (far) await ctx.travel(ses.snap?.pos ?? s.curb, ses.snap?.yaw ?? s.yaw);
    else if (!ses.snap) this.put(s.curb, s.yaw, 0);
    if (gone()) return;
    const run = (this.run = new Run(this, ses)),
      end = run.play(),
      timed = def.countdown ?? def.metric === 'time';
    if (!again) {
      const keys = def.intro?.(run) ?? OPENING;
      await this.shot(keys, Math.min(4, keys[keys.length - 1].t));
      if (gone()) return;
      if (timed) {
        this.hold = 'line';
        pl.control = 1;
        for (const n of [3, 2, 1] as const) {
          this.countdown = n;
          ctx.audio.play('count');
          await this.sleep(0.8);
          if (gone()) return;
        }
        this.countdown = 0;
        ctx.audio.play('go');
        void this.sleep(0.9).then(() => {
          if (this.countdown === 0) this.countdown = null;
        });
      }
    }
    this.hold = 'none';
    pl.control = 1;
    if (again || !timed) await Promise.race([run.until(() => Math.abs(pl.speed) > 0.6), run.wait(2.5)]).catch(() => {});
    if (!run.over && !run.result) run.clock.running = true;
    const out = await end;
    if (gone()) return;
    await (out instanceof MissionFail ? this.lost(def, ses, out, turn) : this.won(def, ses, run, out, turn));
  }

  private async shot(keys: CameraKey[], seconds: number) {
    const { ctx } = this;
    ctx.camera.script(keys);
    this.skip = false;
    const armed = this.sleep(0.4).then(() => {
      this.skip = true;
    });
    await Promise.race([
      this.sleep(seconds),
      new Promise<void>(f => {
        this.leave = f;
      }),
    ]);
    void armed;
    this.skip = false;
    this.leave = null;
    if (ctx.camera.mode === 'scripted') ctx.camera.script([]);
  }

  // ---------------------------------------------------------------- the way out
  /** called by the run at the moment the result is fixed: the medal at once, the table after the last word */
  finish() {
    const { ctx } = this,
      run = this.run!,
      r = run.result!,
      d = run.def;
    if (!ctx.settings.reduceMotion) ctx.slowMo(0.35, 0.5);
    this.hold = 'stop';
    ctx.camera.script(d.outro?.(run) ?? CLOSING);
    ctx.audio.play(r.medal ?? 'confirm');
    ctx.hud.toast(r.medal ? r.medal[0].toUpperCase() + r.medal.slice(1) : 'Done', show(d, r.score), 3);
  }

  private async won(def: MissionDef, ses: Session, run: Run, r: Result, turn: number) {
    const { ctx } = this,
      before = this.finished,
      old = this.save.data.rows[def.id]?.best,
      kind = (def.kind ?? 'mission') as 'mission' | 'race' | 'trial' | 'showcase' | 'errand',
      low = def.metric === 'time' || def.medals.gold < def.medals.bronze,
      paid = this.save.record(def.id, kind, { value: r.score, lower: low, medal: r.medal });
    ctx.bus.emit('mission', { id: def.id, phase: 'complete', reason: r.medal ?? '' });
    const cost = def.metric === 'time' || run.costs.list.some(c => c.s > 5) ? run.costs.top() : [],
      next = r.medal !== 'gold' ? MEDALS[r.medal ? MEDALS.indexOf(r.medal) - 1 : 2] : null;
    const lines: [string, string][] = [
      ...r.lines,
      ...cost,
      ...(next
        ? [
            [
              next[0].toUpperCase() + next.slice(1),
              show(def, def.medals[next] * (def.metric === 'time' ? run.pace * ease(ctx.settings).medals : 1)),
            ] as [string, string],
          ]
        : []),
      ...(old !== undefined ? [[paid.better ? 'New best, was' : 'Best', show(def, old)] as [string, string]] : []),
      ['Experience', `+${paid.xp.toLocaleString('en-CA')}`],
    ];
    const a = await ctx.hud.results({ title: r.title, medal: r.medal ?? undefined, lines });
    if (turn !== this.serial) return;
    if (a === 'retry') {
      this.home();
      await this.begin(def, new Session(def, ses.pace, ses.length), true);
      return;
    }
    const gifts = (def.reward ?? '').split('; ').filter(Boolean),
      thing = gifts.find(g => !g.startsWith('unlocks')),
      up = (t: string) => t[0].toUpperCase() + t.slice(1);
    if (paid.first && thing && this.save.souvenir(thing))
      ctx.hud.toast(
        up(thing),
        gifts
          .filter(g => g !== thing)
          .map(up)
          .join(' · ') || 'For the shelf in the garage',
        6,
      );
    this.free();
    this.suggest(before);
  }

  private async lost(def: MissionDef, ses: Session, f: MissionFail, turn: number) {
    const { ctx } = this;
    if (f.kind === 'quit') return this.free();
    ctx.bus.emit('mission', { id: def.id, phase: 'fail', reason: f.reason });
    ctx.audio.play('fail');
    this.hold = 'stop';
    const run = this.run!,
      stuck = run.hopeless || !ses.snap || ses.snap.k === 0;
    void this.talk.say([[BEV, text.fail[(ses.tries + this.finished) % text.fail.length]]]);
    await this.sleep(0.8);
    if (turn !== this.serial) return;
    const a = await ctx.hud.results({
      title: f.reason || 'That was it',
      lines: [...run.costs.top(), ['Again from', stuck ? 'the start' : 'the last stop']],
    });
    if (turn !== this.serial) return;
    this.home();
    if (a === 'retry') await this.begin(def, ses, stuck);
    else this.free();
  }

  /** What now: the nearest open ones, and always the option to do nothing in particular. */
  private suggest(before: number) {
    const p = this.ctx.player.pos,
      fresh = this.list.filter(d => (d.unlockAt ?? 0) > before && (d.unlockAt ?? 0) <= this.finished),
      open = this.list
        .filter(d => this.open(d) && !this.done(d.id) && this.starts.has(d.id))
        .sort((a, b) => flat(p, this.starts.get(a.id)!.pos) - flat(p, this.starts.get(b.id)!.pos))
        .slice(0, 2);
    if (fresh.length) this.ctx.hud.toast(`${fresh.length} new on the map`, fresh.map(d => d.title).join(' · '), 7);
    const km = (d: MissionDef) => `${(flat(p, this.starts.get(d.id)!.pos) / 1000).toFixed(1)} km`;
    if (open.length)
      this.ctx.hud.toast('Next', [...open.map(d => `${d.title}, ${km(d)}`), 'or just drive'].join(' · '), 8);
  }
}

/** From low beside the nose up along the street the car will take; and once around it while everybody has their last
 *  word. */
const OPENING: CameraKey[] = [
  { t: 0, pos: [2.6, 0.75, -5.2], target: [-0.3, 0.75, -0.4], fov: 34, local: true },
  { t: 3.2, pos: [3.4, 1.7, 4.4], target: [-0.6, 1.0, -9], fov: 42, local: true },
];

const CLOSING: CameraKey[] = [
  { t: 0, pos: [-5.4, 1.1, -5.6], target: [0, 0.8, -0.6], fov: 36, local: true },
  { t: 7, pos: [-7.2, 1.5, 1.5], target: [0, 0.8, 0], fov: 36, local: true },
  { t: 16, pos: [-6, 2.4, 7], target: [0, 0.9, -2], fov: 40, local: true },
  { t: 40, pos: [-6, 2.6, 7.6], target: [0, 0.9, -2], fov: 40, local: true },
];

export const createMissions = (ctx: Ctx) => new Missions(ctx);
