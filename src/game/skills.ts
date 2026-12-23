/** Skills and the chain that ties them together (docs/research/game-feel.md 12; labels from docs/research/missions.md
 *  6). `Chain` is the arithmetic, `Skills` watches the driving and feeds it. Sends 'skill' and 'chain' for the HUD,
 *  pays experience when a chain is banked. */
import type { Bus, Ctx, Events, TrafficAgent } from './api';
import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import { XP, type Save } from './progress';
import type { Rules, StopLine } from './missions/rules';

type Kind = Events['skill']['kind'];

const KMH = 3.6,
  DEG = Math.PI / 180;

/** four combinations that pay once in a chain: every group needs one of its labels */
const COMBOS: [name: string, needs: string[][]][] = [
  ['The commute', [['Mirror, signal, merge'], ['Excuse me'], ['Green wave']]],
  ['Queen Street special', [['Please move back'], ['Pylon gate'], ['Made the yellow']]],
  [
    'Lower Simcoe',
    [['Loose gravel', 'Late for brunch', "That's a Kensington U-turn", 'Rail slick'], ['Under the Gardiner']],
  ],
  ['Polite and quick', [['Doors. Good.'], ['Off the line']]],
];

// ---------------------------------------------------------------- the chain
export class Chain {
  base = 0;
  count = 0;
  left = 0;
  kinds = new Set<string>();
  private repeats = 0;
  private cut = 0;
  private flat = 0;
  private beat = 0;
  private last = '';
  private lastAt = new Map<string, number>();
  private combos = new Set<string>();
  /** x7 instead of x5 while a rush-hour song plays */
  rush = false;
  private frozen = 0;

  constructor(
    private bus: Bus,
    private save: Save,
    private now: () => number,
  ) {}

  get on() {
    return this.count > 0;
  }

  get mult() {
    return clamp(
      1 + 0.25 * Math.max(0, this.kinds.size - 1 - this.flat) + 0.05 * this.repeats - this.cut,
      1,
      this.rush ? 7 : 5,
    );
  }

  /** seconds until it banks: five, three and a half once it is worth something */
  get max() {
    return 5 - 1.5 * clamp((this.mult - 1) / 2);
  }

  /** `label` is what the screen shows, `id` what counts as the same skill (a route number may follow the label) */
  add(label: string, kind: Kind, points: number, id = label) {
    const t = this.now();
    if (t - (this.lastAt.get(id) ?? -9) < 0.8) return;
    this.lastAt.set(id, t);
    if (this.kinds.has(id)) this.repeats++;
    else this.kinds.add(id);
    this.base += points;
    this.count++;
    this.last = label;
    this.left = this.max;
    this.bus.emit('skill', { kind, points, label });
    this.send('run');
    this.save.stat(`skill:${id}`);
    for (const [name, needs] of COMBOS)
      if (!this.combos.has(name) && needs.every(g => g.some(x => this.kinds.has(x)))) {
        this.combos.add(name);
        this.add(name, 'clean', 1000);
      }
  }

  private send(state: Events['chain']['state']) {
    this.beat = 0.1;
    this.bus.emit('chain', {
      base: this.base,
      mult: this.mult,
      left: Math.max(0, this.left),
      max: this.max,
      count: this.count,
      state,
      last: this.last,
    });
  }

  /** `hold`: drifting, in a draft, in the air, waiting where one has to wait. Waiting counts for 20 seconds at most. */
  update(dt: number, hold: boolean) {
    if (!this.on) return;
    this.frozen = hold ? this.frozen + dt : 0;
    if (!hold || this.frozen > 20) this.left -= dt;
    if (this.left <= 0) this.bank();
    else if ((this.beat -= dt) <= 0) this.send('run');
  }

  graze() {
    if (!this.on) return;
    this.left *= 0.5;
    this.cut = Math.min(this.cut + 0.25, 4);
    this.send('graze');
  }

  /** the multiplier falls back to one, the points stay */
  flatten() {
    this.flat = Math.max(0, this.kinds.size - 1);
    this.repeats = 0;
    this.cut = 0;
    if (this.on) this.send('graze');
  }

  bank() {
    if (!this.on) return;
    const total = this.base * this.mult;
    this.left = 0;
    this.send('bank');
    this.save.gain(Math.min(XP.chain, total / 100));
    this.save.best('best chain', Math.round(total));
    this.save.stat('chains');
    this.clear();
  }

  lose() {
    if (!this.on) return;
    this.left = 0;
    this.send('lost');
    this.clear();
  }

  private clear() {
    this.base = this.count = this.left = this.repeats = this.cut = this.flat = this.frozen = 0;
    this.kinds.clear();
    this.combos.clear();
  }
}

// ---------------------------------------------------------------- what counts as what
const PYLON = /^(cone|barrel|delineator)$/,
  SMASH: [RegExp, string, number][] = [
    [/^(cone|barrel|delineator|bin|bin_res|bags)$/, 'Cone of shame', 50],
    [/^(hoarding|fence_construction|barrier_wood)$/, 'Community consultation', 100],
    [/^(patio|picnic_table|umbrella_beach|muskoka_chair)$/, "Patio season's over", 100],
  ];

/** fires each step once while something goes on: 1 s, 2 s, 3.5 s of drift ... */
class Steps {
  t = 0;
  private i = 0;

  constructor(
    private at: number[],
    private f: (i: number) => void,
  ) {}

  update(dt: number, on: boolean) {
    if (!on) {
      this.t = 0;
      this.i = 0;
      return;
    }
    this.t += dt;
    while (this.i < this.at.length && this.t >= this.at[this.i]) this.f(this.i++);
  }
}

interface Gate {
  a: [number, number];
  b: [number, number];
  at: number;
}

export class Skills {
  readonly chain: Chain;
  /** drifting, in a draft, in the air right now */
  busy = { drift: false, draft: false, air: false, wait: false };
  private hit = -9;
  private poke = -9;
  private off: (() => void)[] = [];
  private near: TrafficAgent[] = [];
  private tick = 0;
  private seen = new Map<number, number>();
  private miss: { t: number; side: number; gap: number } | null = null;
  private cars: { t: number; side: number; id: number }[] = [];
  private trams = 0;
  private smashed = 0;
  private drift: Steps;
  private burn: Steps;
  private revs: Steps;
  private fast: Steps[];
  private clean = 0;
  private cleanStep = 0;
  private alone = 0;
  private wobble = 0;
  private slick = 0;
  private air = 0;
  private lane = 0;
  private merges = 0;
  private signal = { side: 0, t: 0 };
  private tow = { t: 0, id: -1, out: 0 };
  private gates = new Map<string, Gate[]>();
  private row = 0;
  private rowAt = 0;
  private gate: { t: number } | null = null;
  private from: Vec3 = [0, 0, 0];
  private greens = 0;
  private flash = -99;
  private alley = 0;
  private stop: { light: number; t: number; go: number } | null = null;
  private atDoors: number | null = null;
  private wave = 0;
  private park = 0;
  private stood = 0;
  private still = 0;
  private block: { since: number; horn: boolean } | null = null;
  private yield = new Map<number, { t: number; right: boolean }>();
  private person = 0;
  private kindAt = -99;

  constructor(
    private ctx: Ctx,
    private save: Save,
    private rules: Rules,
  ) {
    const C = (this.chain = new Chain(ctx.bus, save, () => ctx.time)),
      p = ctx.player;
    this.drift = new Steps([1, 2, 3.5, 6], i =>
      C.add(
        ...(
          [
            ['Loose gravel', 'drift', 100],
            ['Late for brunch', 'drift', 250],
            ["That's a Kensington U-turn", 'drift', 500],
            ["That's a Kensington U-turn", 'drift', 1000],
          ] as [string, Kind, number][]
        )[i],
      ),
    );
    this.burn = new Steps([2, 4], i => C.add('Burnout', 'drift', i ? 250 : 100));
    this.revs = new Steps([2], () => {
      const t = /^(York|Bay|Yonge) /.test(rules.road) && p.pos[2] > 780 && p.pos[2] < 960;
      C.add(t ? 'Rail tunnel' : 'Under the Gardiner', 'speed', t ? 250 : 100);
    });
    this.fast = [
      ['Leaving early to beat traffic', 100],
      ['Parkway, moving', 250],
      ['Must be a long weekend', 500],
    ].map(([l, n]) => new Steps([3], () => C.add(l as string, 'speed', n as number)));
    const on = ctx.bus.on;
    this.off = [
      on('collision', e => this.contact(e)),
      on('near-miss', e => this.close(e)),
      on('dodge', () => {
        C.lose();
        this.clean = 0;
      }),
      on('reset', () => C.lose()),
      on('rewind', e => {
        if (e.on) C.lose();
      }),
      on('teleport', () => this.moved()),
      on('rush-hour', e => {
        C.rush = e.on;
      }),
      on('prop-hit', e => this.smash(e)),
      on('horn', () => {
        if (this.block) this.block.horn = true;
      }),
      on('tile', e => this.pylons(e.key, e.live ? e.tile : null)),
    ];
  }

  dispose() {
    for (const f of this.off) f();
  }

  private moved() {
    this.from = [...this.ctx.player.pos];
    this.rules.reset();
    this.stop = null;
    this.block = null;
    this.miss = null;
    this.tow = { t: 0, id: -1, out: 0 };
    this.greens = 0;
    this.yield.clear();
  }

  /** 50 experience and a skill, not more than twice a minute */
  kind(label: string) {
    if (this.ctx.time - this.kindAt < 30) return;
    this.kindAt = this.ctx.time;
    this.save.gain(XP.kind);
    this.save.stat('kind acts');
    this.chain.add(label, 'clean', 250);
  }

  // ---------------------------------------------------------------- events
  private contact(e: Events['collision']) {
    if (e.other === 'ground') return;
    const t = this.ctx.time,
      dv = Math.max(e.impulse / this.ctx.player.mass, e.other === 'person' ? 9 : 0);
    if (dv < 1 || Math.hypot(e.pos[0] - this.ctx.player.pos[0], e.pos[2] - this.ctx.player.pos[2]) > 6) return;
    if (e.other !== 'prop') {
      this.clean = this.cleanStep = 0;
      this.alley = 0;
    }
    if (t - this.hit < 0.6) return;
    this.hit = t;
    if (dv >= 4) this.chain.lose();
    else if (e.other !== 'prop') this.chain.graze();
  }

  private smash(e: Events['prop-hit']) {
    this.poke = this.ctx.time;
    this.row = 0;
    this.gate = null;
    const s = SMASH.find(([r]) => r.test(e.type));
    if (!s) return;
    if (!this.chain.on) this.smashed = 0;
    this.chain.add(s[1], 'smash', s[2]);
    if (++this.smashed === 10) this.chain.add('Cone season', 'smash', 1000);
  }

  private close(e: Events['near-miss']) {
    if (e.other === 'person') return;
    const C = this.chain,
      t = this.ctx.time,
      gap = e.gap ?? 0.8,
      closing = (e.closing ?? 9) * KMH,
      v = e.speed * KMH,
      side = e.side ?? 1,
      id = e.agent ?? -1;
    if (t - (this.seen.get(id) ?? -9) < 3) return;
    this.seen.set(id, t);
    if (this.seen.size > 60) for (const [k, q] of this.seen) if (t - q > 3) this.seen.delete(k);
    if (e.other === 'streetcar') {
      const a = this.ctx.traffic.agents.find(a => a.id === id);
      if (gap > 1.2 || a?.doors || (a && Math.hypot(a.vel[0], a.vel[2]) * KMH < 10)) return;
      if (!C.on) {
        this.trams = 0;
        this.cars = [];
      }
      const other = this.cars.find(q => q.side !== side && t - q.t < 10 && q.id !== id);
      C.add(
        a?.route ? `Please move back · ${a.route}` : 'Please move back',
        'streetcar-slalom',
        250,
        'Please move back',
      );
      if (other) C.add('Short turn', 'streetcar-slalom', 1000);
      if (++this.trams === 3) C.add('Nothing, then three', 'streetcar-slalom', 1000);
      this.cars.push({ t, side, id });
      if (this.cars.length > 4) this.cars.shift();
      return;
    }
    if (v < 50 || closing < 30 || gap > 0.9) return;
    const k = closing > 120 ? 2 : 1,
      M = this.miss;
    if (e.oncoming) return C.add('Wrong way, eh', 'near-miss', 250);
    if (M && t - M.t < 0.6 && M.side !== side) {
      this.miss = null;
      const both = Math.max(M.gap, gap) < 0.5;
      C.add(both ? 'SORRY' : 'Sorry, sorry', 'near-miss', both ? 1000 : 500);
      return;
    }
    this.miss = { t, side, gap };
    C.add(gap < 0.5 ? 'Sorry' : 'Excuse me', 'near-miss', (gap < 0.5 ? 250 : 100) * k);
  }

  /** called by the rules watcher for every stop line that is crossed */
  crossed(l: StopLine) {
    const C = this.chain,
      { ctx } = this;
    if (l.state === 2) {
      if (this.greens >= 0) this.greens++;
      if (this.greens === 3) C.add('Green wave', 'clean', 500);
      if (this.greens >= 5) {
        C.add('Green wave', 'clean', 1000);
        this.greens = 0;
      }
      return;
    }
    this.greens = 0;
    if (l.state === 1) {
      if (Math.abs(ctx.player.speed) > 6) C.add('Made the yellow', 'speed', 100);
      return;
    }
    ctx.bus.emit('red-light', { road: l.road });
    if (ctx.time - this.flash > 60) {
      this.flash = ctx.time;
      ctx.bus.emit('toast', { title: 'That one still has a camera', icon: 'camera', seconds: 2 });
    }
    ctx.audio.play('photo-shutter');
    C.flatten();
  }

  /** passed open doors */
  passedDoors() {
    this.atDoors = null;
    this.chain.lose();
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    const { ctx, rules, chain: C } = this,
      p = ctx.player,
      v = Math.abs(p.speed),
      kmh = v * KMH,
      B = this.busy,
      angle = Math.abs(p.driftAngle) / DEG;
    if (dt <= 0) return;
    if ((this.tick -= dt) <= 0) {
      this.tick = 0.1;
      this.near = ctx.traffic.near(p.pos, 45);
      this.traffic(0.1, kmh);
      this.merge(kmh);
    }
    // sideways
    if (angle > 12 && angle < 100 && kmh > 35 && p.airborne < 0.1) this.wobble = 0.25;
    else this.wobble -= dt;
    B.drift = this.wobble > 0 && kmh > 25;
    this.drift.update(dt, B.drift);
    const rail = p.wheels.reduce((n, w) => n + (w.tag === 'rail' ? 1 : 0), 0),
      wet = ctx.r.env.weather.wetness > 0.3;
    if (wet && rail >= 2 && angle > 8 && kmh > 25) this.slick = 3;
    else if (this.slick > 0) {
      this.slick -= dt;
      if (angle > 60 || kmh < 15) this.slick = 0;
      else if (angle < 3) {
        this.slick = 0;
        C.add('Rail slick', 'drift', 250);
      }
    }
    this.burn.update(dt, kmh < 10 && p.wheels.some(w => w.contact && w.slipRatio > 1));
    this.fast.forEach((f, i) => f.update(dt, kmh > [150, 200, 250][i]));
    this.revs.update(dt, p.rpm > 7000 && kmh > 20 && ctx.city.covered(p.pos));
    // off the ground: counted when it lands
    B.air = p.airborne > 0.15;
    if (p.airborne > this.air) this.air = p.airborne;
    else if (p.airborne < 0.02 && this.air > 0) {
      const a = this.air;
      this.air = 0;
      if (a > 0.4)
        C.add(
          a > 1 ? 'Cleared for the island' : a > 0.7 ? "The Dome's open" : 'Mind the gap',
          'air',
          a > 1 ? 500 : a > 0.7 ? 250 : 100,
        );
      if (a > 0.4) this.save.best('longest jump', Math.round(a * 100) / 100);
    }
    if (rules.cls === 6 && kmh > 45) {
      this.alley += v * dt;
      if (this.alley > 80) {
        this.alley = -1e6;
        C.add('Laneway', 'clean', 500);
      }
    } else if (rules.cls !== 6) this.alley = 0;
    if (kmh < 25) this.greens = 0;
    this.start(kmh);
    this.waiting(dt, v);
    this.throughGates(kmh);
    this.parking(dt, v);
    B.wait =
      v < 0.5 &&
      ((rules.ahead !== null && rules.ahead.state === 0 && rules.ahead.dist < 45) ||
        (rules.doors !== null && rules.doors.dist < 12));
    this.still = v < 0.3 && !B.wait ? this.still + dt : 0;
    if (this.still > 0.6) C.bank();
    C.update(dt, B.drift || B.draft || B.air || B.wait);
    this.from[0] = p.pos[0];
    this.from[1] = p.pos[1];
    this.from[2] = p.pos[2];
  }

  /** in the traffic: clean driving, the draft, letting somebody in */
  private traffic(dt: number, kmh: number) {
    const { ctx, chain: C } = this,
      p = ctx.player,
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      t = ctx.time,
      moving = this.near.filter(a => a.kind !== 'cyclist' && a.kind !== 'courier');
    let close = false,
      tow: TrafficAgent | null = null;
    for (const a of moving) {
      const dx = a.pos[0] - p.pos[0],
        dz = a.pos[2] - p.pos[2],
        ahead = -dx * s - dz * c,
        right = dx * c - dz * s,
        gap = Math.abs(ahead) - a.half[2] - p.dims.length / 2,
        av = Math.hypot(a.vel[0], a.vel[2]),
        along = Math.cos(a.yaw - p.yaw) > 0.8;
      if (Math.hypot(dx, dz) < 30 && av > 2) close = true;
      if (along && ahead > 0 && Math.abs(right) < 1.1 && gap > 4 && gap < 14 && kmh > 80) tow = a;
      if (this.tow.out > 0 && a.id === this.tow.id && ahead < -1) {
        this.tow.out = 0;
        C.add('Pulled out', 'speed', 500);
      }
      // it wants into this lane and gets in, in front of us
      if (along && kmh < 70 && ahead > 1 && gap < 25) {
        const side = a.indicator ?? 0,
          y = this.yield.get(a.id);
        if (!y && ((side === -1 && right > 1.7 && right < 5) || (side === 1 && right < -1.7 && right > -5)) && av > 0.3)
          this.yield.set(a.id, { t, right: right > 0 });
        else if (y && t - y.t > 9) this.yield.delete(a.id);
        else if (y && Math.abs(right) < 1 && t - this.hit > 5) {
          this.yield.delete(a.id);
          if (gap > 2) this.kind(a.kind === 'bus' ? 'He waved' : 'They waved');
        }
      } else if (ahead < 0) this.yield.delete(a.id);
    }
    if (close) this.alone = 0;
    else this.alone += dt;
    if (kmh > 40 && close) {
      this.clean += dt;
      const i = this.cleanStep;
      if (i < 3 && this.clean >= [10, 30, 60][i]) {
        this.cleanStep++;
        C.add(['Signalled', 'Shoulder checked', 'Let someone in'][i], 'clean', [100, 250, 500][i]);
        if (i === 2) this.clean = this.cleanStep = 0;
      }
    } else if (this.alone > 6) this.clean = this.cleanStep = 0;
    const T = this.tow;
    this.busy.draft = tow !== null;
    if (tow) {
      T.t += dt;
      T.id = tow.id;
      T.out = 0;
      if (T.t >= 1.5 && T.t - dt < 1.5) C.add('Tucked in', 'clean', 100);
    } else {
      if (T.t >= 1.5) T.out = 3;
      T.t = 0;
      T.out -= dt;
    }
  }

  /** a lane change the way the handbook wants it, on the Gardiner and the DVP */
  private merge(kmh: number) {
    const { ctx } = this,
      p = ctx.player,
      S = this.signal,
      ind = p.indicators;
    if (ind && ind === S.side) S.t += 0.1;
    else {
      S.side = ind;
      S.t = 0;
    }
    if (this.rules.cls !== 0) {
      this.lane = -1;
      return;
    }
    const h = ctx.city.nearestLane(p.pos[0], p.pos[2], p.pos[1], p.yaw, 4);
    if (!h) return;
    const was = this.lane;
    this.lane = h.lane.id;
    if (was < 0 || was === h.lane.id || kmh < 80) return;
    const old = ctx.city.lanes[was],
      side = old?.left === h.lane.id ? 1 : old?.right === h.lane.id ? -1 : 0;
    if (!side || S.side !== side || S.t < 1) return;
    const s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    for (const a of this.near) {
      const dx = a.pos[0] - p.pos[0],
        dz = a.pos[2] - p.pos[2],
        ahead = -dx * s - dz * c,
        right = dx * c - dz * s;
      if (
        Math.sign(right) === -side &&
        Math.abs(right) < 3.6 &&
        ahead < 2 &&
        -ahead - a.half[2] - p.dims.length / 2 < 12
      )
        return;
      if (ahead < 0 && ahead > -35 && a.braking && Math.abs(right) < 2) return;
    }
    if (!this.chain.on) this.merges = 0;
    this.chain.add('Mirror, signal, merge', 'clean', 100);
    if (++this.merges === 5) this.chain.add('Can merge', 'clean', 1000);
  }

  /** green light to 60 km/h in under 2.6 seconds */
  private start(kmh: number) {
    const { ctx, rules } = this,
      A = rules.ahead,
      t = ctx.time;
    if (kmh < 1.5 && A && A.dist < 14 && A.state === 0) this.stop = { light: A.signal, t: -1, go: -1 };
    const S = this.stop;
    if (!S) return;
    if (S.t < 0 && A && A.signal === S.light && A.state === 2) S.t = A.since;
    if (S.t < 0) {
      if (kmh > 8) this.stop = null;
      return;
    }
    if (S.go < 0 && kmh > 2) {
      S.go = t;
      if (t - S.t > 0.6) this.stop = null;
    }
    if (t - S.t > 2.6) this.stop = null;
    else if (kmh >= 60) {
      this.stop = null;
      this.chain.add('Off the line', 'speed', 100);
    }
  }

  /** standing still for a good reason: open doors, people on the crosswalk, a driver ahead who sleeps through a green
   *  light */
  private waiting(dt: number, v: number) {
    const { ctx, rules } = this,
      p = ctx.player,
      D = rules.doors,
      A = rules.ahead,
      t = ctx.time;
    if (v < 0.3 && D && D.dist > 1.6 && D.dist < 9) this.atDoors = D.car.id;
    else if (this.atDoors !== null && v > 1.5) {
      const a = ctx.traffic.agents.find(a => a.id === this.atDoors);
      this.atDoors = null;
      if (a && !a.doors) this.kind('Doors. Good.');
    }
    if (v < 0.5 && !(A && A.state === 0 && A.dist < 12)) {
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      if ((this.wave -= dt) <= 0) {
        this.wave = 0.2;
        const on = ctx.people.near(p.pos, 12).some(q => {
          const dx = q.pos[0] - p.pos[0],
            dz = q.pos[2] - p.pos[2],
            ahead = -dx * s - dz * c,
            right = dx * c - dz * s;
          return ahead > 2.4 && ahead < 9 && Math.abs(right) < 2.2;
        });
        if (on) this.person += 0.2;
        else if (this.person > 0 && this.person < 1.2) this.person = 0;
      }
    } else if (v > 2) {
      if (this.person >= 1.2) this.kind('After you');
      this.person = 0;
    }
    const blocked =
      v < 0.5 &&
      A !== null &&
      A.dist < 40 &&
      this.near.some(
        a =>
          Math.hypot(a.vel[0], a.vel[2]) < 0.5 &&
          Math.hypot(a.pos[0] - p.pos[0], a.pos[2] - p.pos[2]) < 14 &&
          a.half[2] > 1.2,
      );
    if (blocked && A!.state === 2) {
      if (!this.block && t - A!.since < 1) this.block = { since: t, horn: false };
    } else if (this.block) {
      if (A && A.state !== 2 && v < 0.5 && !this.block.horn && t - this.block.since > 8) this.kind('Growth');
      this.block = null;
    }
  }

  // ---------------------------------------------------------------- pylons and parking
  /** Pairs of pylons a car just fits through. `at` = seconds until it counts again. Call with null when they are
   *  gone. */
  pylons(id: string, t: { propTypes: string[]; props: ArrayLike<number> } | null) {
    this.gates.delete(id);
    if (!t) return;
    const P: [number, number][] = [];
    t.propTypes.forEach((n, i) => {
      if (PYLON.test(n)) P.push([t.props[i * 4], t.props[i * 4 + 2]]);
    });
    if (P.length < 2 || P.length > 900) return;
    const G: Gate[] = [];
    P.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length && P[j][0] - P[i][0] < 3.2; j++) {
        const d = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
        if (d > 2.1 && d < 3.2) G.push({ a: P[i], b: P[j], at: -99 });
      }
    if (G.length) this.gates.set(id, G);
  }

  private throughGates(kmh: number) {
    const t = this.ctx.time,
      p = this.ctx.player.pos,
      q = this.from;
    if (this.gate && t - this.gate.t > 0.3) {
      this.gate = null;
      if (t - this.poke > 0.5) {
        this.row = t - this.rowAt < 6 ? this.row + 1 : 1;
        this.rowAt = t;
        this.chain.add('Pylon gate', 'clean', 250);
        if (this.row === 5) {
          this.row = 0;
          this.chain.add('Zipper merge', 'clean', 1000);
        }
      }
    }
    if (kmh < 60 || !this.gates.size) return;
    for (const G of this.gates.values())
      for (const g of G) {
        if (Math.abs(g.a[0] - p[0]) > 6 || Math.abs(g.a[1] - p[2]) > 6 || t - g.at < 8) continue;
        const o = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) =>
            (bx - ax) * (cz - az) - (bz - az) * (cx - ax),
          [ax, az] = g.a,
          [bx, bz] = g.b;
        if (
          o(ax, az, bx, bz, p[0], p[2]) * o(ax, az, bx, bz, q[0], q[2]) < 0 &&
          o(p[0], p[2], q[0], q[2], ax, az) * o(p[0], p[2], q[0], q[2], bx, bz) < 0
        ) {
          g.at = t;
          this.gate = { t };
        }
      }
  }

  /** parallel parking: how close to the curb, how short the gap, how long it took */
  private parking(dt: number, v: number) {
    if (v * KMH > 15) {
      this.park = 0;
      this.stood = -1;
    } else if (this.stood >= 0 || v > 0.2) this.park += dt;
    if (v > 0.15) {
      if (this.stood < 0) this.stood = 0;
      return;
    }
    if (this.stood < 0 || (this.stood += dt) < 0.5) return;
    this.stood = -1;
    if (this.park > 8.5) return;
    const c = this.curb();
    if (c && c.gap < 7.2 && c.curb < 0.4) this.chain.add('Curb spot', 'clean', 1000);
    this.park = 99;
  }

  /** the gap the car stands in: metres from the vehicle in front to the one behind, and from the tyres to the curb on
   *  the right. null: no gap */
  curb(): { gap: number; curb: number } | null {
    const { player: p, physics, city } = this.ctx,
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      o: Vec3 = [p.pos[0], p.pos[1] + 0.6, p.pos[2]],
      f = physics.ray(o, [-s, 0, -c], 9, ['car']),
      b = physics.ray(o, [s, 0, c], 9, ['car']);
    if (!f || !b) return null;
    const y = city.ground(p.pos[0], p.pos[2], p.pos[1]).y,
      w = p.dims.width / 2;
    for (let d = 0; d < 1.2; d += 0.05)
      if (city.ground(p.pos[0] + c * (w + d), p.pos[2] - s * (w + d), y).y > y + 0.07)
        return { gap: f.dist + b.dist, curb: d };
    return null;
  }
}
