/** The free city between two missions. This file owns the frame: scenes that exist only while the car is near, marks
 *  for the map, light, weather and season, the radio's small talk, the edge of the map. What there is to do has files
 *  of its own in src/game/missions: gord (speed traps), stunts (zones, drifts, jumps), finds, jokes, races, showcases,
 *  errands, opening. */
import type { Ctx, MissionDef, MissionMark, MissionPart, MissionPlace, WeatherName } from './api';
import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import type { Missions } from './missions';
import type { Owner } from './missions/parts_world';
import { foot, type Spot } from './missions/run_route';
import { Radio } from './missions/radio';

/** Something that stands somewhere: built when the car comes near, cleared when it is gone. */
export interface Scene {
  id: string;
  pos: Vec3;
  /** metres at which it appears, default 260 */
  near?: number;
  /** looked at when it would appear, and every few seconds while it stands */
  when?(): boolean;
  make(o: Owner): void;
}

export interface RoamPart {
  /** every frame of free driving, never during a mission */
  update?(dt: number): void;
  /** every frame behind the title */
  title?(dt: number): void;
  marks?(): MissionMark[];
  scenes?: Scene[];
  /** things that start from a ring on the road */
  defs?: MissionDef[];
  /** a mission begins or ends */
  pause?(on: boolean): void;
  dispose?(): void;
}

/** Owner of whatever a scene builds. */
export class Stand implements Owner {
  private parts: MissionPart[] = [];
  private offs: (() => void)[] = [];

  constructor(
    readonly ctx: Ctx,
    private M: Missions,
  ) {}

  use<T extends MissionPart>(part: T): T {
    this.parts.push(part);
    return part;
  }

  cleanup(f: () => void) {
    this.offs.push(f);
  }

  at(p: MissionPlace, toward?: MissionPlace) {
    const s = this.M.streets;
    return s.spot(p, toward === undefined ? undefined : s.where(toward));
  }

  onUpdate(f: (dt: number) => void) {
    const p: MissionPart = { update: f };
    this.parts.push(p);
    return () => {
      const i = this.parts.indexOf(p);
      if (i >= 0) this.parts.splice(i, 1);
    };
  }

  update(dt: number) {
    for (const p of [...this.parts]) p.update?.(dt);
  }

  close() {
    for (const p of this.parts.reverse()) safely(() => p.dispose?.());
    for (const f of this.offs.reverse()) safely(f);
    this.parts = [];
    this.offs = [];
  }
}

export const safely = (f: () => void) => {
  try {
    f();
  } catch (e) {
    console.error('[roam]', e);
  }
};

type File = { create(R: Roam): RoamPart };

const FILES = import.meta.glob(['./missions/{gord,stunts,finds,jokes,races,showcases,errands,opening}.ts']) as Record<
  string,
  () => Promise<File>
>;

export class Roam {
  readonly ctx: Ctx;
  parts: RoamPart[] = [];
  /** places of the dossier that are not on this map */
  readonly missing: string[] = [];
  private scenes: Scene[] = [];
  private up = new Map<Scene, { o: Stand; check: number }>();
  private scan = 0;
  private wasBusy = false;
  readonly radio: Radio;
  readonly sky: Sky;

  constructor(readonly M: Missions) {
    this.ctx = M.ctx;
    this.radio = new Radio(M);
    this.sky = new Sky(M);
  }

  private files: [string, File][] = [];

  /** a file that does not load costs its own events only */
  async load() {
    for (const f of Object.keys(FILES).sort())
      try {
        this.files.push([f, await FILES[f]()]);
      } catch (e) {
        console.error(`[roam] ${f} does not load`, e);
      }
  }

  /** once the streets are there */
  open() {
    for (const [f, m] of this.files)
      try {
        this.parts.push(m.create(this));
      } catch (e) {
        console.error(`[roam] ${f}`, e);
      }
    this.scenes = this.parts.flatMap(p => p.scenes ?? []);
    this.M.extra.push(...this.parts.flatMap(p => p.defs ?? []));
    const n = this.missing.length;
    if (n)
      console.info(
        `[roam] ${n} place${n > 1 ? 's are' : ' is'} not on this map${n < 12 ? `: ${this.missing.join(', ')}` : ''}`,
      );
  }

  marks() {
    return this.parts.flatMap(p => p.marks?.() ?? []);
  }

  title(dt: number) {
    for (const p of this.parts) p.title?.(dt);
  }

  /** The street at a point of the dossier, or null when the map does not reach that far. `road`: this one and no other,
   *  where several run side by side or on top of each other. */
  snap(name: string, x: number, z: number, yaw?: number, road?: RegExp, max = 70): Spot | null {
    let best = max;
    for (const e of this.ctx.city.edges) {
      if (e.cls > 7 || (road && !road.test(e.name))) continue;
      const p = e.pts,
        n = p.length;
      if (Math.min(Math.hypot(p[0] - x, p[2] - z), Math.hypot(p[n - 3] - x, p[n - 1] - z)) > best + e.length) continue;
      best = Math.min(best, foot(p, x, z).d);
    }
    if (best >= max) {
      this.missing.push(name);
      return null;
    }
    return this.M.streets.spot([x, 0, z], yaw, road);
  }

  /** things may only appear or vanish where nobody looks, except behind a fade */
  update(dt: number) {
    const { M, ctx } = this,
      busy = !!M.active;
    if (busy !== this.wasBusy) {
      this.wasBusy = busy;
      for (const p of this.parts) safely(() => p.pause?.(busy));
    }
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.5;
      this.stage();
    }
    for (const u of this.up.values()) u.o.update(dt);
    if (busy) return;
    for (const p of this.parts) p.update?.(dt);
    this.sky.update(dt);
    this.radio.update(dt);
    this.edge(dt);
  }

  private stage() {
    const p = this.ctx.player.pos;
    for (const s of this.scenes) {
      const d = Math.hypot(s.pos[0] - p[0], s.pos[2] - p[2]),
        near = s.near ?? 260,
        u = this.up.get(s);
      if (u) {
        if (d > near + 60 || ((u.check -= 0.5) <= 0 && ((u.check = 4), s.when && !s.when() && d > 120))) {
          u.o.close();
          this.up.delete(s);
        }
      } else if (d < near && (!s.when || s.when())) {
        const o = new Stand(this.ctx, this.M);
        this.up.set(s, { o, check: 4 });
        safely(() => s.make(o));
      }
    }
  }

  /** the car was put somewhere else behind a fade */
  moved() {
    this.scan = 0;
  }

  dispose() {
    for (const u of this.up.values()) u.o.close();
    this.up.clear();
    for (const p of this.parts) p.dispose?.();
  }

  private warned = 0;

  /** The map ends somewhere. Bev says so before the road does. */
  private edge(dt: number) {
    const { city, player: p, hud } = this.ctx,
      b = city.bounds,
      x = p.pos[0],
      z = p.pos[2],
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      t = 3.5 * Math.max(6, Math.abs(p.speed)),
      ex = x - s * t,
      ez = z - c * t,
      out = ex < b.min[0] + 40 || ex > b.max[0] - 40 || ez < b.min[1] + 40 || ez > b.max[1] - 40;
    this.warned -= dt;
    if (!out || this.warned > 0) return;
    this.warned = 45;
    hud.toast('End of the line', 'Nothing we drew beyond here. Turn round', 5);
    this.ctx.audio.play('warn');
  }
}

// ---------------------------------------------------------------- light, weather and season
type Shares = Partial<Record<WeatherName, number>>;

/** how often each kind of weather comes up, by season (game-feel.md 13.4) */
const SHARES: Record<'summer' | 'autumn' | 'december' | 'winter', Shares> = {
  summer: { clear: 55, cloudy: 25, rain: 12, wet: 8 },
  autumn: { clear: 35, cloudy: 30, rain: 20, wet: 10, fog: 5 },
  december: { overcast: 45, cloudy: 25, clear: 15, wet: 10, fog: 5 },
  winter: { overcast: 34, cloudy: 18, clear: 13, wet: 7, fog: 3, snow: 25 },
};

class Sky {
  private left = 500;
  private seed = 1;
  /** what comes next, known ninety seconds before it does: the weather beacon at University and Queen may ask */
  next: WeatherName | null = null;
  constructor(private M: Missions) {}

  private season(): Shares {
    const d = this.M.ctx.r.env.doy,
      cold = d > 330 || d < 75;
    return cold
      ? this.M.done('M14')
        ? SHARES.winter
        : SHARES.december
      : d > 120 && d < 258
        ? SHARES.summer
        : SHARES.autumn;
  }

  /** A change every six to ten minutes, forty to ninety seconds long. Rain is the only weather that leaves another one
   *  behind: wet streets. */
  update(dt: number) {
    const W = this.M.ctx.weather;
    this.left -= dt;
    if (this.left < 90 && !this.next) this.next = this.choose(W.name);
    if (this.left > 0) return;
    const n = this.next ?? 'clear';
    this.next = null;
    this.left = 360 + this.rnd() * 240;
    if (n !== W.name) W.set(n, 40 + this.rnd() * 50);
  }

  private choose(now: WeatherName): WeatherName {
    if (now === 'rain') return 'wet';
    if (now === 'snow' && !this.M.done('M14')) return 'overcast';
    const S = this.season(),
      names = (Object.keys(S) as WeatherName[]).filter(n => n !== now),
      sum = names.reduce((a, n) => a + S[n]!, 0);
    let x = this.rnd() * sum;
    return names.find(n => (x -= S[n]!) <= 0) ?? 'clear';
  }

  private rnd() {
    this.seed = (this.seed * 16807 + Math.floor(this.M.ctx.time * 60)) % 2147483647;
    return this.seed / 2147483647;
  }
}

/** 1 near 0, 0 beyond r: for things that fade with distance */
export const close = (d: number, r: number) => clamp(1 - d / r);
