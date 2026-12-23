/** A race as an engine. Line: one drivable line through every corner of every lap, with its gates, its finish and the
 *  room to pass. Field: who drives it, who is where, who is first. The seven people of dossier section 6 and their
 *  habits live here too. races.ts and the errand PATIO SEASON use it. */
import type { Ctx, MissionPlace, MissionRun, TrafficAgent } from '../api';
import type { Vec3 } from '../../core/math';
import DATA from '../../../data/missions/events.json';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import { Racer, type Driver, type Other, type Rival } from './parts_cars';
import { bar, model } from './parts_world';
import { flat, headingTo, Path, type Streets } from './run_route';
import { clamp, wrapPi } from './run_math';

/** metres around the finish at which a race is over; metres of road behind it where everybody rolls out, on a street
 *  and on an expressway, where nobody stops */
export const FINISH = 16,
  ROLL = 260,
  ROLL_FAST = 900;

export interface Line {
  path: Path;
  /** metres along it where the race is over */
  goal: number;
  /** metres of every corner, all laps */
  gates: number[];
  /** room to the left (negative) and right of the line */
  beside(s: number): [number, number];
  /** on an expressway there */
  fast(s: number): boolean;
  turns: { s: number; left: boolean }[];
  /** stop lines with a signal */
  lights: { s: number; signal: number; group: number }[];
}

/** The corners of all laps. One right behind another is not a gate of its own, and on a map that is too small for the
 *  route only what lies at a crossing is one. */
export function rounds(S: Streets, ids: MissionPlace[], laps = 1): MissionPlace[] {
  const at = (p: MissionPlace, q: MissionPlace) => {
      const v = S.spot(p);
      return v.nodes.length > 0 && v.node !== S.spot(q).node && Math.abs(S.corner(v).pos[1] - v.pos[1]) < 5;
    },
    lap = ids.filter(
      (p, i) =>
        !i || i === ids.length - 1 || (flat(S.where(p), S.where(ids[i - 1])) > 60 && (!S.fitted || at(p, ids[i - 1]))),
    );
  return [...lap, ...Array.from({ length: laps - 1 }, () => lap.slice(1)).flat()];
}

let last: { key: string; of: unknown; line: Line } | null = null;

export function lineOf(S: Streets, ctx: Ctx, all: MissionPlace[]): Line {
  const { city } = ctx,
    key = `${all.join('|')} ${S.fitted}`;
  if (last?.key === key && last.of === city.edges) return last.line;
  const W = all.map(p => S.where(p)),
    n = all.length - 1,
    from = S.stand(all[0], headingTo(W[0], W[1]), true),
    end = S.spot(all[n], headingTo(W[n - 1], W[n])),
    via = all.slice(1, -1).map(p => S.spot(p)),
    way = S.plan(from.pos, from.yaw, end, via);
  if (!way) throw new Error(`no way through ${all.join(', ')}`);
  // the road goes on behind the finish; that of a lap is the next lap
  const plan = S.onward(
      way,
      city.edges[end.edge]?.cls === 0 ? ROLL_FAST : ROLL,
      all[n] === all[0] ? via[0] : undefined,
    ),
    path = new Path(S.lanePath(plan, { side: 0.6 }));
  let g = 0;
  const gates = via.map(v => {
    const c = S.corner(v).pos;
    return (g = path.pass(c[0], c[2], g + 5));
  });
  // over the line is who comes as close to it as the player has to
  const c = S.gate(end),
    r = Math.max(FINISH, c.r);
  let goal = path.pass(c.pos[0], c.pos[2], g + 5);
  while (goal > g + 5 && flat(path.at(goal), c.pos) < r) goal--;
  const A = S.lanesAlong(path),
    R = new Path(plan.route.pts),
    fast = S.expressway(plan),
    lights: Line['lights'] = [];
  let was = -1,
    t = 0;
  for (const { s, at, lane: l } of A)
    if (l && l.id !== was) {
      was = l.id;
      if (l.edge >= 0 && l.signal >= 0 && l.stop >= 0)
        lights.push({ s: s + l.length - at - l.stop, signal: l.signal, group: l.group });
    }
  const turns = plan.route.turns
      .filter(q => q.dir === 'left' || q.dir === 'right')
      .map(q => {
        const p = R.at(q.s);
        t = path.pass(p[0], p[2], t);
        return { s: t, left: q.dir === 'left' };
      }),
    line: Line = {
      path,
      goal: Math.max(20, goal),
      gates,
      beside: S.beside(path, A),
      fast: s => fast(s / path.length),
      turns,
      lights,
    };
  last = { key, of: city.edges, line };
  return line;
}

// ---------------------------------------------------------------- seven people
interface Person extends Rival {
  /** on the results card */
  call: string;
}

export const PEOPLE = {
  priya: {
    name: 'PRIYA',
    call: 'Priya',
    kind: 'sedan_mid',
    color: 0xf0f2f4,
    skill: 1,
    nerve: 0.4,
    seed: 11,
    launch: 0.12,
    trait: { braking: 0.72 },
  },
  derek: {
    name: 'DEREK FROM OAKVILLE',
    call: 'Derek',
    kind: 'pickup',
    color: 0xa81c1c,
    skill: 1,
    nerve: 0.7,
    seed: 23,
    launch: 0.5,
    trait: { cap: 1.08, lateral: 0.82 },
  },
  teresa: {
    name: 'TERESA AND MILO',
    call: 'Teresa and Milo',
    kind: 'hatch',
    color: 0xe6b412,
    skill: 1,
    nerve: 1,
    seed: 37,
    launch: 0.28,
  },
  stav: {
    name: 'BIG STAV',
    call: 'Big Stav',
    kind: 'sedan_compact',
    color: 0x141618,
    skill: 1,
    nerve: 0.9,
    seed: 41,
    launch: 0.34,
  },
  adewale: {
    name: 'MRS. ADEWALE',
    call: 'Mrs. Adewale',
    kind: 'minivan',
    color: 0x1f3d2e,
    skill: 1,
    nerve: 0.2,
    seed: 53,
    launch: 1.2,
    trait: { braking: 0.7 },
  },
  corey: {
    name: 'COREY',
    call: 'Corey',
    kind: 'suv_large',
    color: 0xc8ccd0,
    skill: 1,
    nerve: 0.6,
    seed: 61,
    launch: 0.42,
  },
  grey: {
    name: 'THE GREY HATCHBACK',
    call: 'The grey hatchback',
    kind: 'hatch',
    color: 0x74787c,
    skill: 1,
    nerve: 0.8,
    seed: 71,
    launch: 0,
  },
} satisfies Record<string, Person>;

export type Who = keyof typeof PEOPLE;

const LINES = Object.fromEntries(
    (DATA as { rivals: { name: string; line: string }[] }).rivals.map(r => [r.name, r.line]),
  ),
  /** Bathurst Street: Derek knows nothing west of it */
  BATHURST = -1900;

interface Entry {
  id: Who;
  who: Person;
  r: Racer;
  /** seconds after the start at every third metre of the line, if nobody is in the way */
  clock: Float32Array;
  /** what the others see of it */
  seen: Other;
}

type Habit = (q: Entry, F: Field) => void;

/** how much the line bends over the next metres, positive to the left */
const bend = (D: Driver, ahead: number) => wrapPi(D.path.yaw(D.s + ahead, 6) - D.path.yaw(D.s, 6)),
  blink = (q: Entry, side: -1 | 0 | 1) => {
    q.r.actor.state.indicator = side;
  };

const HABITS: Partial<Record<Who, Habit>> = {
  // wide in the corners, and lost as soon as he is west of Bathurst
  derek(q) {
    const { r } = q,
      D = r.driver,
      b = bend(D, 45),
      lost = r.actor.pos[0] < BATHURST;
    if (Math.abs(b) > 0.5 && !r.slipping) D.lane = Math.sign(b) * 1.5;
    r.mood = lost ? 0.9 : 1;
    blink(q, lost ? (r.t % 3 < 1.5 ? -1 : 1) : 0);
  },
  // the inside of the next corner belongs to him long before it comes
  stav(q, F) {
    const D = q.r.driver,
      t = F.turn(D.s, 170);
    if (t && !q.r.slipping) D.lane = D.room[t.left ? 0 : 1] * 0.85;
  },
  corey(q, F) {
    const t = F.turn(q.r.driver.s, 75);
    blink(q, t ? (t.left ? 1 : -1) : 0);
  },
  // Stops at every red light and signals every turn, as long as somebody is looking and nobody has to wait behind her.
  // Nobody ever sees her pass, and there she is at the next light again
  adewale(q, F) {
    const D = q.r.driver,
      gap = D.s - F.me,
      t = F.turn(D.s, 60),
      seen = Math.abs(gap) < 130,
      due = F.at(q, q.r.t),
      alone = ![F.me, ...F.racers.map(o => o.r.driver.s)].some(s => s < D.s && s > D.s - 45);
    blink(q, t ? (t.left ? -1 : 1) : 0);
    q.r.mood = seen ? 1 : clamp(1 + (due - D.s) / 120, 0.8, 1.3);
    if (seen) {
      const l = alone && F.line.lights.find(l => l.s > D.s + 1 && l.s < D.s + 90);
      if (l && F.m.ctx.city.signalState(l.signal, l.group) < 2 && (D.v * D.v) / 10 < l.s - D.s)
        D.max = Math.sqrt(8 * Math.max(0, l.s - D.s - 3));
    } else if (gap < 0 && due > F.me + 320 && due < F.line.goal - 200) {
      D.s = due;
      D.right = D.lane = F.line.beside(due)[1];
      F.m.ctx.traffic.clearAround(D.point(), 14);
    }
  },
  // Beside you, never ahead; in a turn and where the street has room for one he drops back and follows, and then he is
  // there again. Should he end up in front of you all the same, he drives on until he can make way
  grey(q, F) {
    const D = q.r.driver,
      v = Math.max(0, F.m.ctx.player.speed),
      [a, b] = F.line.beside(F.me),
      [c, d] = F.line.beside(F.me + v * 1.6),
      lo = Math.max(a, c),
      hi = Math.min(b, d),
      left = F.right - BY > lo - 0.3,
      right = F.right + BY < hi + 0.3,
      off = Math.abs(D.right - F.right),
      behind = D.s < F.me - 6.5,
      before = D.s > F.me && off < 2.4;
    if (F.side && (!(F.side < 0 ? left : right) || (!behind && !before && off < BY - 0.9))) F.side = 0;
    if (!F.side && (behind || before)) F.side = left ? -1 : right ? 1 : 0;
    const lane = F.right + BY * F.side;
    D.lane = F.side || behind ? lane : D.right;
    q.r.mood = 1.4;
    D.max = before
      ? Math.max(7, v + 2.5)
      : Math.max(0, v + (F.me - (F.side && (!behind || Math.abs(D.right - lane) < 0.7) ? 2.4 : 8.8) - D.s) * 1.5);
  },
};

/** metres between the middle of two cars side by side */
const BY = 3.1;

/** milo's work: an insulated bag with a strap, on the roof */
const bag = (b: MeshBuilder) => {
  b.box([0, 0.13, 0], [0.25, 0.13, 0.25], MAT.rubber, 0xff2424b8);
  b.box([0, 0.262, 0], [0.235, 0.012, 0.235], MAT.rubber, 0xff1c1c90);
  for (const x of [-0.14, 0.14]) bar(b, [x, 0.278, -0.26], [x, 0.278, 0.26], 0.018, 0.004, MAT.rubber, 0xffe8ecec);
  b.box([0, 0.15, -0.256], [0.1, 0.05, 0.006], MAT.paint_white);
};

export class Field {
  readonly racers: Entry[] = [];
  /** metres the player has driven along the line, and how far to the right of it he is */
  me = 0;
  right = 0;
  place: number;
  /** metres to the right of the player's car to the middle between the two columns of the grid */
  aisle: number;
  /** things on the road everybody keeps away from */
  extra: Other[] = [];
  /** the side of the player the grey hatchback is on, 0 behind him */
  side = 0;
  private gate = 0;
  private started = false;
  private home = 0;
  private half: Vec3;
  private tick = 0;
  private of: number;
  private late: boolean;

  /** `who`: fastest first; the first is home after `best` seconds, the last after `worst`. The grey hatchback stands
   *  beside the player, or turns up behind him on the way when the street is too narrow for that. */
  constructor(
    readonly m: MissionRun,
    readonly line: Line,
    who: Who[],
    best: number,
    worst: number,
  ) {
    const { ctx } = m,
      { path } = line,
      p = ctx.player,
      a = path.at(0),
      y = path.yaw(0, 6),
      [lo, hi] = line.beside(4),
      mine = (p.pos[0] - a[0]) * Math.cos(y) - (p.pos[2] - a[2]) * Math.sin(y),
      other = mine - 3.4 > lo - 0.4 ? mine - 3.4 : mine + 3.4 < hi + 0.4 ? mine + 3.4 : null,
      six = who.filter(w => w !== 'grey'),
      n = six.length,
      comes = n < who.length,
      grey = comes && other !== null;
    this.half = [p.dims.width / 2, p.dims.height / 2, p.dims.length / 2];
    this.aisle = other === null ? -2.1 : (other - mine) / 2;
    this.of = this.place = who.length + 1;
    this.late = comes && !grey;
    // two columns, the fastest in front, the player last; nine metres between two cars in the same column
    six.forEach((id, i) => {
      const k = n - i + (grey ? 1 : 0);
      this.add(
        id,
        other === null ? 9 * k : 4.5 * k,
        other !== null && k % 2 ? other : mine,
        best + (n < 2 ? 0 : ((worst - best) * i) / (n - 1)),
      );
    });
    if (grey) {
      this.add('grey', 0.4, other!, null);
      this.side = Math.sign(other! - mine);
    }
    const milo = this.racers.find(q => q.id === 'teresa'),
      roof = milo && model(m, 'pizza-bag', bag, [{ pos: [0, -200, 0] }]),
      top = () => {
        if (!milo) return;
        const A = milo.r.actor;
        roof!.move(0, A.loose > 0 ? [0, -200, 0] : [A.pos[0], A.pos[1] + A.spec.half[1] * 2 - 0.02, A.pos[2]], A.yaw);
      };
    m.on({ on: 'gate', nth: 0 }, () => {
      this.gate++;
    });
    this.step(1e-3);
    top();
    const hud = ctx.hud as { position?(n: number | null, of?: number): void };
    m.use({
      update: dt => {
        this.step(dt);
        top();
        if ((this.tick -= dt) < 0 && this.started && !this.home) {
          this.tick = 0.2;
          hud.position?.(this.place, this.of);
        }
      },
      save: () => [this.me, ...this.racers.map(q => q.r.save())],
      load: ([me, ...r]: [number, ...number[][]]) => {
        this.me = me;
        r.forEach((s, i) => this.racers[i].r.load(s));
      },
      dispose: () => {
        hud.position?.(null);
        for (const q of this.racers) q.r.remove();
      },
    });
  }

  /** `T` seconds to the finish, null for somebody without a plan of his own */
  private add(id: Who, s: number, column: number, T: number | null): Entry {
    const { line } = this,
      { path } = line,
      P: Person = PEOPLE[id],
      r = new Racer(this.m.ctx, P, new Path(path.pts), s, column, {
        cap: s => (line.fast(s) ? 66 : 38),
        lateral: 10,
        braking: 9.5,
        end: 0,
      }),
      D = r.driver,
      clock = new Float32Array(Math.ceil(path.length / 3) + 3),
      q: Entry = { id, who: P, r, clock, seen: r.actor.agent };
    D.rooms = line.beside;
    r.goal = line.goal;
    if (T !== null) r.pace = D.match(T - (P.launch ?? 0), s, line.goal);
    D.time(r.pace, s, path.length, clock);
    const habit = HABITS[id] as Habit | undefined;
    r.manner = () => (r.done ? this.rollOut(q) : habit?.(q, this));
    this.racers.push(q);
    return q;
  }

  /** the next corner within so many metres */
  turn(s: number, ahead: number) {
    return this.line.turns.find(t => t.s > s && t.s < s + ahead);
  }

  /** where somebody's plan says he is after t seconds */
  at(q: Entry, t: number): number {
    const C = q.clock;
    let a = 0,
      b = C.length - 3;
    while (a < b) {
      const c = (a + b) >> 1;
      if (C[c] < t) a = c + 1;
      else b = c;
    }
    return a * 3;
  }

  private step(dt: number) {
    const { m, line, racers } = this,
      { ctx } = m,
      p = ctx.player,
      P = line.path,
      f = P.find(p.pos[0], p.pos[2], this.me, 40, 120);
    this.started ||= m.clock.running;
    if (f.d < 45) {
      this.me = Math.min(f.s, (line.gates[this.gate] ?? P.length) + 8);
      const a = P.at(f.s),
        y = P.yaw(f.s, 6);
      this.right = (p.pos[0] - a[0]) * Math.cos(y) - (p.pos[2] - a[2]) * Math.sin(y);
    }
    if (this.late && this.me > 140) {
      this.late = false;
      const q = this.add('grey', this.me - 60, this.right, null);
      q.r.t = 1;
      q.r.driver.v = Math.max(8, p.speed);
    }
    const own = new Set<TrafficAgent>(racers.map(q => q.r.actor.agent)),
      y = P.yaw(this.me, 6),
      me: Other = {
        pos: p.pos,
        vel: p.vel,
        yaw: p.yaw,
        half: this.half,
        line:
          f.d < 14 && Math.abs(f.s - this.me) < 1
            ? { s: this.me, right: this.right, v: -p.vel[0] * Math.sin(y) - p.vel[2] * Math.cos(y) }
            : null,
      },
      share = this.me / line.goal;
    let ahead = 0;
    for (const q of racers) {
      const { actor, driver: D } = q.r,
        a = actor.agent;
      q.seen = {
        pos: a.pos,
        vel: a.vel,
        yaw: a.yaw,
        half: a.half,
        line: actor.loose > 0 ? null : { s: D.s, right: D.right, v: D.v },
      };
    }
    for (const q of racers) {
      const { r } = q,
        D = r.driver,
        mean = line.goal / Math.max(20, q.clock[Math.round(line.goal / 3)] || 20);
      r.update(
        dt,
        (D.s - this.me) / mean,
        share,
        [
          me,
          ...this.extra,
          ...ctx.traffic.near(r.actor.pos, 90).filter(a => !own.has(a)),
          ...racers.flatMap(o => (o === q ? [] : [o.seen])),
        ],
        this.started,
      );
      if (D.s > this.me && !(q.id === 'grey' && !r.done)) ahead++;
    }
    if (!this.home) this.place = 1 + ahead;
  }

  /** over the line: roll on and stop at the curb, one behind the other; on an expressway go on like everybody else
   *  there */
  private rolled: Entry[] = [];

  private rollOut(q: Entry) {
    if (!this.rolled.includes(q)) this.rolled.push(q);
    const { r } = q,
      D = r.driver,
      stop = D.path.length - 5 - 7.5 * this.rolled.indexOf(q),
      quick = this.line.fast(D.s);
    r.mood = 1;
    if (!quick) D.lane = this.line.beside(D.s)[1];
    D.max = Math.min(quick ? Math.max(28, 66 - 5 * (r.t - r.done)) : 99, Math.sqrt(9 * Math.max(0, stop - D.s)));
    blink(q, 0);
  }

  /** the car in front of the player, or the one behind him when he leads: "0.8 s behind Priya" */
  split(): string {
    const live = this.racers.filter(q => q.id !== 'grey').map(q => ({ q, d: q.r.driver.s - this.me })),
      ahead = live.filter(o => o.d > 0).sort((a, b) => a.d - b.d)[0],
      o = ahead ?? live.sort((a, b) => b.d - a.d)[0];
    if (!o) return '';
    const v = Math.max(9, ahead ? Math.abs(this.m.ctx.player.speed) : o.q.r.driver.v),
      t = Math.abs(o.d) / v;
    return `${t.toFixed(1)} s ${ahead ? 'behind' : 'ahead of'} ${o.q.who.call}`;
  }

  /** Place and the best three others, with the time each of them has or would have had. `mine` = seconds with
   *  penalties. */
  results(mine: number): [string, string][] {
    this.home = mine;
    const at = (q: Entry, s: number) => q.clock[clamp(Math.round(s / 3), 0, q.clock.length - 3)],
      T = this.racers
        .map(q => ({
          name: q.who.call,
          t:
            q.id === 'grey'
              ? mine + 0.2
              : q.r.done || q.r.t + Math.max(0.3, at(q, this.line.goal) - at(q, q.r.driver.s)),
        }))
        .sort((a, b) => a.t - b.t);
    this.place = 1 + T.filter(q => q.t < mine).length;
    return [
      ['Place', `${this.place} of ${this.of}`],
      ...T.slice(0, 3).map(({ name, t }): [string, string] => [
        name,
        `${t < mine ? '−' : '+'}${Math.abs(t - mine).toFixed(1)} s`,
      ]),
    ];
  }

  /** Somebody says something through the window before the start, and next time somebody else. */
  greet(turn: number) {
    const q = this.racers[turn % this.racers.length],
      { m } = this;
    if (!q) return;
    if (q.id !== 'priya') return void m.say(q.who.name, LINES[q.who.name].replace(/^"|"$/g, ''));
    const [ask, yes] = [...LINES[q.who.name].matchAll(/"([^"]+)"/g)].map(a => a[1]);
    void m.say((this.racers.find(o => o.id !== 'priya' && o.id !== 'grey') ?? q).who.name, ask);
    void m.say(q.who.name, yes);
  }
}
