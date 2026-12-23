/** What missions M02, M03, M05, M06 and M07 need beyond the shared parts: the length that is really driven, rails no
 *  car may follow, films with cuts, people who get in and out, parking signs and the bays under them, cones that count,
 *  a traffic jam with gaps in it. Without a renderer nothing is drawn and everything still counts. Hand-made shapes and
 *  signs that move come from parts_b.ts and parts_c.ts: a third set of the same helpers would help nobody. */
import type { CameraKey, Lane, MissionCourse, MissionPart, MissionPlace, MissionRun } from '../api';
import type { Quat, Vec3 } from '../../core/math';
import { quat } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import type { People } from '../../people';
import type { Style } from '../../people/looks';
import type { Person } from '../../people/sim';
import { STYLES } from '../autopilot';
import type { Missions } from './index';
import type { Run } from './run';
import { goldTime } from './run_cost';
import { clamp, damp, seeded, smoothstep } from './run_math';
import { flat, foot, headingTo, Path, routes, smoothPath, type Spot, type Streets } from './run_route';
import { aside, copies, lamp, nest, of, onCar, pillow, rgb, things, tube } from './parts_b';
import { around, figure, onGround, sign, type Draw, type Sign } from './parts_c';
import { Actor, tram, type Tram } from './parts_cars';
import { dress, walk, type Owner } from './parts_world';

export const hub = (m: MissionRun) => m.ctx.missions as Missions;
export const streetsOf = (m: MissionRun): Streets => hub(m).streets;
/** top of the rear wing in the car's frame: the only shelf this car has */
export const WING = { y: 1.335, z: 2.06 };

/** Points on the ground around a place: metres to the right and ahead of somebody who stands there and looks along
 *  `yaw` */
export const field = (m: Owner, pos: Vec3, yaw: number) => {
  const at = around(pos, yaw);
  return (right: number, ahead: number): Vec3 => onGround(m, at(right, 0, ahead));
};

// ---------------------------------------------------------------- the way
/** The city as this mission drives it: metres from stand to stand on the loaded map against the dossier's, as the
 *  factor for every time and rate (1 within 6 %). Call it first. The missions module measures from corner to corner
 *  instead, and a line that has to end on a certain corner may run around the block for it: up to 20 % too much.
 *  `still`: seconds that a smaller map does not shorten, for people who get out and in. Returns the metres of every
 *  leg. */
export function par(m: MissionRun, legs: (string | MissionPlace[])[], city: number, fast = 0, still = 0): number[] {
  pilotLine(m);
  const S = streetsOf(m),
    E = m.ctx.city.edges,
    L: number[] = [];
  let from: Spot | null = null,
    now = 0;
  for (const leg of legs) {
    const ids = typeof leg === 'string' ? routes[leg].via : leg,
      W = ids.map(p => S.where(p)),
      n = ids.length - 1,
      to = S.stand(ids[n], headingTo(W[n - 1], W[n]));
    from ??= S.stand(ids[0], headingTo(W[0], W[1]), true);
    const plan = S.plan(
      from.curb,
      from.yaw,
      to,
      ids.slice(1, -1).map(p => S.spot(p)),
    );
    if (!plan) throw new Error(`no way through ${ids.join(', ')}`);
    const hwy = plan.steps.reduce((a, st) => a + (E[st >> 1].cls === 0 ? E[st >> 1].length : 0), 0);
    now += goldTime(Math.max(0, plan.route.length - hwy), hwy);
    L.push(plan.route.length);
    from = to;
  }
  const q = (now + still) / (goldTime(city, fast) + still);
  setPace(
    m,
    Math.abs(q - 1) < 0.06 ? 1 : q,
    L.reduce((a, d) => a + d, 0),
  );
  return L;
}

/** the factor for times and rates, and the metres of the whole mission (they decide whether a retry can still be
 *  won) */
export function setPace(m: MissionRun, q: number, length: number) {
  const ses = (m as Run).ses as { pace: number; length: number };
  m.pace = ses.pace = q;
  ses.length = length;
}

/** The day clock runs half an hour in a minute of driving: a mission that is about one hour of the day slows it down.
 *  `rate` in hours per minute */
export function daylight(m: MissionRun, rate: number) {
  const W = m.ctx.weather,
    was = W.dayRate;
  W.dayRate = rate;
  m.cleanup(() => {
    W.dayRate = was;
  });
}

/** where the car stands when the mission begins */
export function begin(m: MissionRun): Spot {
  const S = streetsOf(m),
    [a, b] = routes[(m as Run).def.routes![0]].via;
  return S.stand(a, headingTo(S.where(a), S.where(b)), true);
}

/** where the car will stand at the end of a leg: the same place as m.drive() with `stop` */
export function ring(m: MissionRun, leg: string | MissionPlace[]): Spot {
  const S = streetsOf(m),
    ids = typeof leg === 'string' ? routes[leg].via : leg,
    n = ids.length - 1;
  return S.stand(ids[n], headingTo(S.where(ids[n - 1]), S.where(ids[n])));
}

/** where line `b` crosses line `a` between two of its metres */
export function meets(a: Path, b: Path, from: number, to: number): Vec3 {
  let best = a.at(from),
    bd = 1e9;
  for (let s = from; s <= to; s += 0.5) {
    const p = a.at(s),
      f = b.find(p[0], p[2]);
    if (f.d < bd) {
      bd = f.d;
      best = b.at(f.s);
    }
  }
  return best;
}

const YAW = { N: 0, W: Math.PI / 2, S: Math.PI, E: -Math.PI / 2 };

/** A line on the streetcar's rails through these places, each passed in the given direction (or heading): the diversion
 *  of the 501 runs down York against the one-way, where no car's route can go. On the small test map the places `small`
 *  instead, by the way a car takes. */
export function rails(m: MissionRun, via: [MissionPlace, keyof typeof YAW | number][], small: string[]): MissionCourse {
  const S = streetsOf(m),
    L = m.ctx.city.lanes;
  if (S.fitted) return m.course(small, { rails: true });
  const own = (l: Lane) => l.kind === 'streetcar' || l.kind === 'mixed';
  // links in a crossing have no street, but neither has a right-of-way beside one: that one is long
  const at = ([p, d]: (typeof via)[number]) => {
    const w = S.where(p);
    let best = -1,
      bd = 40,
      s = 0;
    for (const l of L) {
      if (!own(l) || (l.edge < 0 && (l.kind !== 'streetcar' || l.length < 60))) continue;
      const f = foot(l.pts, w[0], w[2]);
      if (f.d < bd && Math.cos(new Path(l.pts).yaw(f.s) - (typeof d === 'number' ? d : YAW[d])) > 0.8) {
        bd = f.d;
        best = l.id;
        s = f.s;
      }
    }
    if (best < 0) throw new Error(`no rails at ${p}`);
    return { id: best, s };
  };
  const way = (a: number, b: number): number[] => {
    const best = new Map([[a, 0]]),
      prev = new Map<number, number>(),
      open = new Set([a]);
    while (open.size) {
      let i = -1;
      for (const k of open) if (i < 0 || best.get(k)! < best.get(i)!) i = k;
      open.delete(i);
      if (i === b) break;
      for (const n of L[i].next) {
        if (!own(L[n])) continue;
        const c = best.get(i)! + L[n].length;
        if (c < (best.get(n) ?? 1e9)) {
          best.set(n, c);
          prev.set(n, i);
          open.add(n);
        }
      }
    }
    const out: number[] = [];
    for (let q = b; q !== a; q = prev.get(q)!) {
      if (!prev.has(q)) throw new Error(`the rails end before lane ${b}`);
      out.push(q);
    }
    return out.reverse();
  };
  const V = via.map(at),
    ids = [V[0].id];
  for (let i = 1; i < V.length; i++) ids.push(...way(V[i - 1].id, V[i].id));
  const raw: number[] = [];
  ids.forEach((id, i) => {
    const P = new Path(L[id].pts),
      s0 = i ? 0 : V[0].s;
    if (!i) raw.push(...P.at(s0));
    for (let k = 0; k < P.n; k++)
      if (P.s[k] > s0 + 0.5 || (i && !k)) raw.push(P.pts[k * 3], P.pts[k * 3 + 1], P.pts[k * 3 + 2]);
  });
  const pts = smoothPath(raw, 2.5, 3),
    P = new Path(pts);
  return {
    pts,
    length: P.length,
    at(s, right = 0) {
      const yaw = P.yaw(s),
        p = P.at(s);
      return { pos: [p[0] + Math.cos(yaw) * right, p[1], p[2] - Math.sin(yaw) * right], yaw };
    },
    near: p => {
      const w = S.where(p);
      return P.find(w[0], w[2]).s;
    },
  };
}

type Bend = (line: Path) => ArrayLike<number>;
const BENDS = new WeakMap<MissionRun, Set<Bend>>();

/** The line the test pilot follows can be bent; and where it begins behind him he turns round at walking pace, or he
 *  would go round the block. */
function pilotLine(m: MissionRun) {
  const { streets, gps } = hub(m),
    S = streets as { lanePath?: Streets['lanePath'] },
    own = Object.prototype.hasOwnProperty.call(S, 'lanePath'),
    old = S.lanePath!,
    bends = new Set<Bend>(),
    car = m.ctx.player;
  let round = false;
  BENDS.set(m, bends);
  S.lanePath = (plan, o) => {
    const all = old.call(streets, plan, o);
    if (plan !== gps.plan || o?.kinds || !bends.size) return all;
    let L = new Path(all);
    for (const b of bends) L = new Path(b(L));
    return Float32Array.from(L.pts);
  };
  m.cleanup(() => {
    if (own) S.lanePath = old;
    else delete S.lanePath;
  });
  m.onUpdate(() => {
    const P = m.left > 0 ? gps.path : null,
      back = !!P && Math.cos(P.yaw(gps.along + 3) - car.yaw) < 0;
    if (back !== round) {
      round = back;
      m.advice.cap = back ? 5 : undefined;
    }
  });
}

/** expressway speeds of the test pilot, m/s: 155, 187 and 223 km/h */
const HWY = { careful: 43, quick: 52, fast: 62 };

/** What a driver sees and the test pilot (src/game/autopilot.ts) has to be told: `bend` changes the line it follows,
 *  `hwy` tells it that an expressway is no city street. Nobody else is affected. Belongs into the pilot: advice.path,
 *  and caps by class of road. */
export function guide(m: MissionRun, o: { bend?: Bend; hwy?: boolean }) {
  const { bend } = o,
    bends = BENDS.get(m)!;
  if (bend) {
    bends.add(bend);
    m.cleanup(() => bends.delete(bend));
  }
  if (o.hwy) {
    const caps = STYLES as unknown as Record<keyof typeof HWY, { cap: number }>,
      city = Object.entries(caps).map(([k, s]) => [k, s.cap] as const);
    let t = 0;
    const set = (fast: boolean) => {
      for (const [k, cap] of city) caps[k as keyof typeof HWY].cap = fast ? HWY[k as keyof typeof HWY] : cap;
    };
    m.onUpdate(dt => {
      if ((t -= dt) > 0) return;
      t = 0.25;
      const p = m.ctx.player.pos;
      set((m.ctx.city.nearestRoad(p[0], p[2], p[1], 20)?.edge.cls ?? 5) === 0);
    });
    m.cleanup(() => set(false));
  }
}

// ---------------------------------------------------------------- film
export interface Eye {
  pos: Vec3;
  look: Vec3;
  /** vertical degrees */
  fov?: number;
}

export interface Shot {
  /** seconds */
  t: number;
  from: Eye;
  /** the other end of the dolly; without it the camera stands */
  to?: Eye;
  /** both in the car's frame */
  local?: boolean;
}

/** Camera keys for shots with hard cuts between them. The renderer has to hear about every cut, or the old picture
 *  smears into the new one. */
export function film(m: MissionRun, shots: Shot[]): CameraKey[] {
  const keys: CameraKey[] = [],
    cuts: number[] = [],
    cam = m.ctx.r.camera;
  let T = 0,
    now = 0;
  for (const q of shots) {
    if (T) cuts.push(T);
    for (const [t, e] of [
      [T, q.from],
      [T + q.t, q.to ?? q.from],
    ] as const)
      keys.push({ t, pos: e.pos, target: e.look, fov: e.fov ?? 36, local: q.local, ease: 'linear' });
    T += q.t;
    if (!q.local && flat(q.from.pos, m.ctx.player.pos) > 100) void m.ctx.city.prefetch(q.from.pos);
  }
  cam.cut = true;
  const off = m.onUpdate(dt => {
    for (const c of cuts) if (now < c && now + dt >= c) cam.cut = true;
    now += dt;
    if (now > T) off();
  });
  return keys;
}

/** share of the picture that the title card covers from below while an intro runs */
const CARD = 0.285;

/** The same shots for an intro: what they look at moves up into the part of the picture that can be seen. */
export function titled(shots: Shot[]): Shot[] {
  const up = (e: Eye): Eye => {
    const d = Math.hypot(e.look[0] - e.pos[0], e.look[1] - e.pos[1], e.look[2] - e.pos[2]);
    return { ...e, look: [e.look[0], e.look[1] - CARD * d * Math.tan(((e.fov ?? 36) * Math.PI) / 360), e.look[2]] };
  };
  return shots.map(q => ({ ...q, from: up(q.from), to: q.to && up(q.to) }));
}

/** For the last shot, which stays: the card with the results covers the left 45 % of the picture, so what matters
 *  stands in the middle of the rest. */
export function resting(e: Eye): Eye {
  const a = Math.atan(0.42 * (16 / 9) * Math.tan(((e.fov ?? 36) * Math.PI) / 360)),
    x = e.look[0] - e.pos[0],
    z = e.look[2] - e.pos[2];
  return {
    ...e,
    look: [e.pos[0] + x * Math.cos(a) + z * Math.sin(a), e.look[1], e.pos[2] - x * Math.sin(a) + z * Math.cos(a)],
  };
}

/** A few seconds of film in the middle of a mission: the car is held, the clock runs on, also for whoever cuts it short
 *  (confirm, interact). `beats` happen at their second. */
export async function cut(m: MissionRun, shots: Shot[], beats: [at: number, f: () => void][] = []): Promise<void> {
  const { ctx, advice } = m,
    M = hub(m),
    I = ctx.input,
    todo = [...beats].sort((a, b) => a[0] - b[0]),
    T = shots.reduce((a, s) => a + s.t, 0),
    t0 = ctx.time,
    was = advice.wait;
  let t = 0;
  M.hold = 'stop';
  advice.wait = true;
  ctx.camera.script(film(m, shots));
  await m.until(() => {
    t = ctx.time - t0;
    while (todo.length && t >= todo[0][0]) todo.shift()![1]();
    return t >= T || (t > 0.6 && (I.pressed('confirm') || I.pressed('interact')));
  });
  for (const [, f] of todo) f();
  if (m.clock.running && t < T) m.clock.t += T - t;
  advice.wait = was;
  M.hold = 'none';
  if (ctx.camera.mode === 'scripted') ctx.camera.script([]);
}

// ---------------------------------------------------------------- people
/** a point on the ground beside the car: metres to its right and behind its middle */
export const beside = (m: MissionRun, right: number, back: number): Vec3 =>
  field(m, m.ctx.player.pos, m.ctx.player.yaw)(right, -back);

/** gone at once, whoever is watching: into the car, or on board */
export function vanish(m: MissionRun, id: number) {
  const P = m.ctx.people as Partial<People> & MissionRun['ctx']['people'],
    f = figure(m, id);
  if (f && P.remove) P.remove(f);
  else P.despawn(id);
}

/** stands there now, without the walk */
export function hop(m: Owner, id: number, pos: Vec3, yaw?: number) {
  const f = figure(m, id);
  if (!f) return;
  f.x = f.gx = pos[0];
  f.z = f.gz = pos[2];
  if (yaw !== undefined) f.yaw = f.gyaw = yaw;
}

/** Somebody we will meet again: the outfit follows from the seed and from the temperature it was picked for. */
export interface Role {
  style: Style;
  seed: number;
  /** deg C, the weather's by default */
  temp?: number;
  want?: Parameters<People['make']>[6];
}

function summon(m: Owner, r: Role, pos: Vec3, yaw: number): number {
  const P = m.ctx.people as Partial<People>,
    q = onGround(m, pos),
    p = P.make?.(q[0], q[1], q[2], yaw, r.style, r.seed, r.want, r.temp);
  if (!p) return 0;
  p.fixed = true;
  return p.id;
}

/** puts them there for as long as the scene lasts */
export function stand(m: Owner, r: Role, pos: Vec3, yaw: number, o: { wave?: boolean } = {}): number {
  const id = summon(m, r, pos, yaw),
    f = figure(m, id);
  if (f) {
    f.wave = !!o.wave;
    m.cleanup(() => m.ctx.people.despawn(id));
  }
  return id;
}

/** People who go on when their stage is over. Made once, outside the stages. */
export interface Crew {
  enter(r: Role, pos: Vec3, yaw: number): number;
  /** walks there, from point to point, `pace` in m/s; then is gone, or mixes with the others on the sidewalk if he
   *  `stays` */
  go(id: number, to: Vec3 | Vec3[], pace?: number, stays?: boolean): void;
}

export function crew(m: MissionRun): Crew {
  interface March {
    t: number;
    way: Vec3[];
    pace: number;
    stays: boolean;
  }
  const all = new Map<number, March>(),
    P = m.ctx.people,
    step = (id: number, q: March) => {
      const f = figure(m, id),
        to = q.way.shift();
      if (!f || !to) return false;
      const from: Vec3 = [f.x, f.y, f.z];
      f.pace = q.pace;
      walk(m, id, to, headingTo(from, to));
      q.t = flat(from, to) / q.pace + (q.way.length ? -0.25 : 0.4);
      return true;
    };
  m.use({
    update(dt) {
      for (const [id, q] of all)
        if ((q.t -= dt) <= 0 && !step(id, q)) {
          all.delete(id);
          if (q.stays) P.despawn(id);
          else vanish(m, id);
        }
    },
    dispose() {
      for (const id of all.keys()) P.despawn(id);
    },
  });
  return {
    enter(r, pos, yaw) {
      const id = summon(m, r, pos, yaw);
      if (id) all.set(id, { t: 1e9, way: [], pace: 1, stays: false });
      return id;
    },
    go(id, to, pace = 1.2, stays = false) {
      if (!id) return;
      const q = { t: 0, way: (typeof to[0] === 'number' ? [to] : [...to]) as Vec3[], pace, stays };
      if (step(id, q)) all.set(id, q);
    },
  };
}

/** root of somebody who sits on the passenger seat, in the car's frame: his eyes are where the driver's are, on the
 *  other side */
const SEAT: Vec3 = [0.36, -0.19, 0.3];

export interface Rider {
  seat(who: Role | null): void;
}

/** Somebody on the passenger seat, for whoever looks through a window. The people module knows streets and no cars, and
 *  pushes whoever is inside one out of it. So it is told that this figure hangs high above the roof, and only the
 *  record it draws from says where it is. Belongs into the people module: spawn(..., { aboard: car }). */
export function rider(m: MissionRun): Rider {
  const P = m.ctx.people as Partial<People> & MissionRun['ctx']['people'],
    car = m.ctx.player,
    was = P.update,
    near = P.near;
  let f: Person | null = null,
    now: Role | null = null,
    t = 0,
    i = 0,
    head = 0;
  const out = () => {
    if (f) P.remove!(f);
    f = now = null;
  };
  if (!P.make || !was) return { seat() {} };
  // nobody on the street, for whoever asks who stands beside the car
  P.near = (q, r) => near.call(P, q, r).filter(o => o.id !== f?.id);
  P.update = (dt, real) => {
    const g = P.gpu,
      all = P.sim?.all,
      q = onCar(m, ...SEAT);
    if (f) {
      f.x = q[0];
      f.y = q[1] + 60;
      f.z = q[2];
      f.yaw = car.yaw;
    }
    was.call(P, dt, real);
    if (!f || !g || !all) return;
    // now and then a look out of the window, or at whoever drives like that
    if (dt > 0 && (t -= dt) < 0) {
      t = 1.2 + ((i * 7) % 5);
      i++;
    }
    head = damp(head, [0, -0.75, 0.1, 0.5, 0, -0.35][i % 6], 4, dt);
    const o = all.indexOf(f) * (g.rec.length / all.length);
    g.rec.set([...q, car.yaw], o);
    g.rec[o + 19] = 0;
    g.rec[o + 20] = head;
    g.rec[o + 21] = -0.04;
  };
  m.cleanup(() => {
    out();
    P.update = was;
    P.near = near;
  });
  return {
    seat(who) {
      if (who === now) return;
      out();
      if (!who || !P.gpu) return;
      const p = P.make!(...car.pos, car.yaw, who.style, who.seed, { ...who.want, right: null }, who.temp);
      if (!p) return;
      Object.assign(p, { fixed: true, mode: 6 /* HELD, src/people/sim.ts */, seat: 1, stance: 'sit' });
      p.look.umbrella = p.look.pockets = false;
      P.dress!(p, p.look);
      f = p;
      now = who;
    },
  };
}

/** beside the driver's door, along the front wheel and up the street: what happens on the other side of the car cannot
 *  be seen from here */
const FLANK: Omit<Shot, 't'> = {
  local: true,
  from: { pos: [-1.72, 0.66, 1.25], look: [-1.02, 0.7, -3], fov: 33 },
  to: { pos: [-1.7, 0.64, 0.95], look: [-1.02, 0.7, -3], fov: 33 },
};

/** from the sidewalk ahead, back at the car and whoever walks there */
const CURB: Omit<Shot, 't'> = {
  local: true,
  from: { pos: [3.5, 1.5, -6.6], look: [1.5, 0.95, 0.6], fov: 34 },
  to: { pos: [3.1, 1.48, -6.3], look: [1.6, 0.95, 0.6], fov: 34 },
};

export interface Swap {
  ride: Rider;
  folk: Crew;
  /** gets out: who sits there, and where he goes */
  out?: [Role, (id: number, door: Vec3) => void];
  /** gets in: who, and the one who stands at the curb already */
  in?: [Role, number];
  /** while everybody is moving */
  then?: () => void;
}

/** One passenger leaves, the next one gets in, as seen from the street: two to four seconds, about as long as it
 *  takes. */
export async function swap(m: MissionRun, o: Swap): Promise<void> {
  const { ctx } = m,
    { ride, folk } = o,
    yaw = ctx.player.yaw,
    door = beside(m, 1.75, 0.1),
    beats: [number, () => void][] = [],
    shots: Shot[] = [],
    slam = () => ctx.audio.play('door', { pos: door });
  let t = 0;
  if (o.out) {
    const [who, go] = o.out;
    beats.push(
      [0.15, slam],
      [
        0.3,
        () => {
          ride.seat(null);
          go(folk.enter(who, door, yaw - Math.PI / 2), door);
        },
      ],
    );
    shots.push({ t: 0.9, ...FLANK });
    t += 0.9;
  }
  // whoever gets in has come closer while nobody looked
  if (o.in) {
    const [, id] = o.in;
    beats.push([
      t,
      () => {
        hop(m, id, beside(m, 3.1, -1.7), yaw + 2.2);
        walk(m, id, door, yaw + Math.PI / 2);
      },
    ]);
  }
  beats.push([t + 0.2, () => o.then?.()]);
  shots.push({ t: 1.5, ...CURB });
  t += 1.5;
  if (o.in) {
    const [who, id] = o.in;
    beats.push(
      [t + 0.2, slam],
      [
        t + 0.3,
        () => {
          vanish(m, id);
          ride.seat(who);
        },
      ],
    );
    shots.push({ t: 0.85, ...FLANK });
  }
  await cut(m, shots, beats);
}

/** Things that ride on the car, each in its place in the car's frame. `keep(n)` shows the first n of them. */
export interface Cargo {
  keep(n: number): void;
  readonly n: number;
}

export function cargo(
  m: MissionRun,
  name: string,
  build: (b: MeshBuilder) => void,
  at: { at: Vec3; q?: Quat; size?: number | Vec3; tint?: number }[],
  n = at.length,
): Cargo {
  const C = copies(m, name, at.length, build),
    p = m.ctx.player,
    L = {
      n,
      keep(k: number) {
        this.n = k;
      },
    },
    step = () =>
      at.forEach((c, i) => {
        if (i < L.n) C.put(i, onCar(m, ...c.at), c.q ? quat.mul(p.quat, c.q) : p.quat, c.size, { tint: c.tint });
        else C.hide(i);
      });
  step();
  m.onUpdate(step);
  return L;
}

/** A hard-shell carry-on, 56 by 38 by 22 centimetres, standing on its wheels, white where the tint goes. `out`: metres
 *  of handle for whoever pulls it. */
export function carryOn(b: MeshBuilder, out = 0) {
  const shell = { mat: of('plain', 0.36), color: 0xffffffff },
    dark = { mat: of('plain', 0.55), color: rgb(0x17181a) },
    steel = of('plain', 0.35, 0.85);
  for (const s of [-1, 1]) {
    pillow(b, [0, 0.315, s * 0.053], [0.19, 0.25, 0.05], 0.045, 0.003, shell);
    for (let i = -2; i <= 2; i++) pillow(b, [i * 0.066, 0.315, s * 0.102], [0.021, 0.2, 0.007], 0.007, 0, shell);
  }
  pillow(b, [0, 0.315, 0], [0.187, 0.247, 0.02], 0.02, 0, dark);
  tube(
    b,
    [
      [-0.07, 0.56, 0, 0.009],
      [-0.055, 0.59, 0, 0.009],
      [0.055, 0.59, 0, 0.009],
      [0.07, 0.56, 0, 0.009],
    ],
    { ...dark, seg: 8, steps: 12, hint: [0, 0, 1] },
  );
  for (const x of [-0.15, 0.15])
    for (const z of [-0.075, 0.075]) {
      b.box([x, 0.056, z], [0.015, 0.014, 0.018], dark.mat, dark.color);
      tube(
        b,
        [
          [x - 0.013, 0.025, z, 0.025],
          [x + 0.013, 0.025, z, 0.025],
        ],
        { ...dark, seg: 14, steps: 1 },
      );
      for (const s of [-1, 1]) b.box([x + s * 0.013, 0.025, z], [0.001, 0.016, 0.016], dark.mat, rgb(0x3a3c3f));
    }
  if (out) {
    for (const x of [-0.06, 0.06]) b.box([x, 0.56 + out / 2, -0.05], [0.007, out / 2, 0.005], steel, rgb(0xa6a9ab));
    b.box([0, 0.565 + out, -0.05], [0.078, 0.012, 0.013], dark.mat, dark.color);
  }
}

/** Carry-ons for people: upright beside whoever stands, tilted behind whoever walks, gone with them. */
export function trolleys(m: Owner, n: number): { give(i: number, id: number, tint: number): void } {
  const C = copies(m, 'trolley', n, b => carryOn(b, 0.42)),
    all: ({ id: number; tint: number; k: number; x: number; z: number } | null)[] = Array.from(
      { length: n },
      () => null,
    );
  m.onUpdate(dt =>
    all.forEach((c, i) => {
      const f = c && figure(m, c.id);
      if (!c || !f) {
        C.hide(i);
        return;
      }
      const v = dt > 0 ? Math.hypot(f.x - c.x, f.z - c.z) / dt : 0;
      c.x = f.x;
      c.z = f.z;
      c.k = damp(c.k, v > 0.25 ? 1 : 0, 6, dt);
      C.put(
        i,
        around([f.x, f.y, f.z], f.yaw)(0.38 - 0.1 * c.k, 0, -0.02 - 0.5 * c.k),
        quat.mul(quat.fromYaw(f.yaw), quat.axis([1, 0, 0], -0.6 * c.k)),
        1,
        { tint: c.tint },
      );
    }),
  );
  return {
    give(i, id, tint) {
      const f = figure(m, id);
      if (f) all[i] = { id, tint, k: 0, x: f.x, z: f.z };
    },
  };
}

// ---------------------------------------------------------------- what the city would have put there itself
/** a lit sheet turned down for the night: a sign, not a lamp */
export const night =
  (f: Draw): Draw =>
  (c, W, H) => {
    f(c, W, H);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = '#7c7c7c';
    c.fillRect(0, 0, W, H);
  };

/** A lit board on two legs, `up` metres off the ground. `yaw` is where somebody looks who reads it. */
export function placard(m: Owner, o: { w: number; h: number; up: number; pos: Vec3; yaw: number; draw: Draw }): Sign {
  const { w, h, up, pos, yaw } = o;
  things(
    m,
    `placard ${w} ${h} ${up}`,
    b => {
      const steel = of('plain', 0.45, 0.6),
        dark = rgb(0x23272a),
        top = up + h * 0.6;
      b.box([0, up + h / 2, -0.07], [w / 2 + 0.05, h / 2 + 0.05, 0.05], steel, dark);
      for (const x of [-0.36, 0.36]) b.box([x * w, top / 2, -0.13], [0.045, top / 2, 0.045], steel, dark);
    },
    [{ pos, yaw }],
    [w * 0.42, 1, 0.12],
  );
  const S = sign(m, { w, h, kind: 'lit', draw: night(o.draw), pos: around(pos, yaw)(0, up + h / 2, 0), yaw });
  return { ...S, draw: f => S.draw(night(f)) };
}

const HOUSE = { w: 2.2, d: 1.2, h: 2.9 };

export interface Kiosk {
  /** 0 shut .. 1 open: the leaves go there by themselves */
  open: number;
  /** a point metres to the right of the middle of the door, up, and into the house */
  at(right: number, up: number, ahead: number): Vec3;
}

/** A glass house over a stair, lit from inside: 4.4 by 2.4 metres, two sliding leaves in front. `pos` is the middle of
 *  its door, `yaw` where somebody looks who goes in. With `shutter` a steel curtain is down in front of the door, and
 *  the light is out. `deep`: half its depth, 0.55 where it leans against a wall. */
export function kiosk(
  m: Owner,
  o: { pos: Vec3; yaw: number; title: Draw; shutter?: boolean; open?: number; deep?: number },
): Kiosk {
  const { pos, yaw, shutter } = o,
    at = around(pos, yaw),
    { w, h } = HOUSE,
    d = o.deep ?? HOUSE.d,
    K: Kiosk = { open: o.open ?? 1, at },
    frame = of('plain', 0.42, 0.55),
    dark = rgb(0x24282b),
    milk = of('glow', 0.25, shutter ? 0 : 0.02),
    glass = rgb(shutter ? 0x39443f : 0xdce8e2);
  things(
    m,
    `kiosk ${d} ${!!shutter}`,
    b => {
      b.box([0, 0.02, 0], [w, 0.04, d], of('plain', 0.8), rgb(0x8d8b86));
      b.box([0, h + 0.05, 0.1], [w + 0.12, 0.06, d + 0.25], frame, dark);
      b.box([0, h - 0.27, d - 0.05], [w, 0.27, 0.05], frame, dark);
      b.box([0, 1.3, -d + 0.03], [w - 0.04, 1.25, 0.02], milk, rgb(shutter ? 0x55585a : 0xf2efe6));
      b.box([0, h - 0.32, 0], [w - 0.15, 0.015, d - 0.25], of('glow', 0.5, shutter ? 0 : 0.12), rgb(0xfff4e2));
      for (const s of [-1, 1]) {
        for (const z of [-d + 0.05, 0, d - 0.05]) b.box([s * (w - 0.05), h / 2, z], [0.05, h / 2, 0.05], frame, dark);
        b.box([s * 1.1, 1.2, d - 0.05], [0.045, 1.2, 0.045], frame, dark);
        b.box([s * (w - 0.05), 1.3, 0], [0.012, 1.22, d - 0.1], milk, glass);
        b.box([s * 1.62, 1.3, d - 0.05], [0.49, 1.22, 0.012], milk, glass);
        b.box([s * (w - 0.05), 1.05, 0], [0.03, 0.03, d - 0.1], frame, dark);
        b.box([s * 1.62, 1.05, d - 0.05], [0.49, 0.03, 0.03], frame, dark);
      }
      // the rail beside the stair, or the curtain in front of it
      if (!shutter)
        for (const x of [-0.75, 0.75])
          tube(
            b,
            [
              [x, 0.95, d - 0.35, 0.021],
              [x, 0.95, 0.5 - 0.58 * d, 0.021],
              [x, 0.55, 0.3 - d, 0.021],
            ],
            { mat: of('plain', 0.3, 0.9), color: rgb(0xb9bcbd), seg: 10, steps: 10 },
          );
      else {
        for (let i = 0; i < 25; i++)
          b.box(
            [0, 0.09 + i * 0.096, d - 0.03 + 0.012 * (i % 2)],
            [1.07, 0.046, 0.012],
            of('plain', 0.45, 0.6),
            rgb(i % 2 ? 0x9a9fa2 : 0x868b8e),
          );
      }
    },
    [{ pos: at(0, 0, d), yaw }],
    [w, h / 2, d],
  );
  sign(m, {
    w: 3.9,
    h: 0.42,
    kind: shutter ? 'paint' : 'lit',
    draw: shutter ? o.title : night(o.title),
    pos: at(0, h - 0.27, -0.012),
    yaw,
  });
  if (shutter) return K;
  const leaf = copies(m, 'kiosk-door', 2, b => {
      const g = of('plain', 0.07),
        k = rgb(0x1a2324);
      b.box([0, 1.2, 0], [0.5, 1.12, 0.008], g, k);
      for (const x of [-0.51, 0.51]) b.box([x, 1.2, 0], [0.03, 1.19, 0.02], frame, dark);
      for (const y of [0.05, 2.36]) b.box([0, y, 0], [0.52, 0.04, 0.02], frame, dark);
    }),
    q = quat.fromYaw(yaw);
  let now = K.open;
  m.onUpdate(dt => {
    now += clamp(K.open - now, -0.9 * dt, 0.9 * dt);
    for (const i of [0, 1]) leaf.put(i, at((i ? 1 : -1) * (0.54 + 1.03 * smoothstep(0, 1, now)), 0, 0.1), q);
  });
  lamp(m, at(0, 2.2, 0.75 * d), 70, [1, 0.93, 0.82], 8);
  lamp(m, at(0, 2.3, -1.1), 45, [1, 0.93, 0.82], 7);
  return K;
}

/** A place that is only there while the car is within `r` metres of it, and is built anew every time: the same corner
 *  can look different on the second visit. Belongs outside the stages. */
export function visit(m: MissionRun, at: Vec3, r: number, build: (s: MissionRun) => void, now = false) {
  const N = nest(m),
    car = m.ctx.player;
  let on = false,
    turn = 0;
  m.cleanup(() => {
    turn = -1;
  });
  const look = () => {
    const near = flat(car.pos, at) < (on ? r + 50 : r);
    if (near === on) return;
    on = near;
    const mine = ++turn;
    if (on)
      aside(
        m.ctx.city.prefetch(at).then(() => {
          if (mine === turn) build(N.on);
        }),
      );
    else N.strike();
  };
  if (now) look();
  m.onUpdate(look);
}

// ---------------------------------------------------------------- three places at the curb
export interface Slot {
  pos: Vec3;
  yaw: number;
}

export interface Curb {
  slots: Slot[];
  /** beside the last one, in the driving lane */
  lane: Vec3;
  /** the corner from which a car comes to them */
  from: Vec3;
  /** a point metres to the right of the middle of slot i and metres ahead of it */
  put(i: number, right: number, ahead: number): Vec3;
}

/** Places to park one behind the other in the parking lane closest to a place, or, for a car that stands there already,
 *  right in front of it; where a street has none, at the edge of its curb lane. */
export function curbside(
  m: MissionRun,
  place: MissionPlace | Spot,
  o: { n?: number; length?: number; gap?: number } = {},
): Curb {
  const { city } = m.ctx,
    S = streetsOf(m),
    me = typeof place === 'object' && 'curb' in place ? place : null,
    w = me ? around(me.curb, me.yaw)(4, 0, 30) : S.where(place as MissionPlace),
    n = o.n ?? 3,
    len = o.length ?? 6.6,
    gap = o.gap ?? 1.3,
    need = n * len + (n - 1) * gap;
  let best: Lane | null = null,
    bd = me ? 25 : 240,
    near = 0;
  for (const l of city.lanes) {
    if (l.kind !== 'parking' || l.length < need + 0.6) continue;
    const f = foot(l.pts, w[0], w[2]);
    if (f.d < bd && (!me || Math.cos(new Path(l.pts).yaw(f.s) - me.yaw) > 0.8)) {
      bd = f.d;
      best = l;
      near = f.s;
    }
  }
  const spot = me ?? S.spot(place as MissionPlace),
    edge = best ? best.edge : spot.edge,
    e = city.edges[edge],
    back = best ? best.dir < 0 : Math.cos(new Path(e.pts).yaw(spot.s) - spot.yaw) < 0;
  const drive = S.lanesOf(edge, back, undefined, best ? new Path(best.pts).at(best.length / 2) : spot.pos)[0];
  if (!best) near = foot(drive.pts, w[0], w[2]).s;
  const P = new Path(best ? best.pts : drive.pts),
    off = best ? 0 : 0.35,
    s0 = clamp(near - need / 2, 0.3, Math.max(0.3, P.length - need - 0.3));
  const slots = Array.from({ length: n }, (_, i): Slot => {
      const s = s0 + len / 2 + i * (len + gap),
        p = P.at(s),
        yaw = P.yaw(s, 3);
      return { pos: field(m, p, yaw)(off, 0), yaw };
    }),
    put = (i: number, right: number, ahead: number) => field(m, slots[i].pos, slots[i].yaw)(right, ahead),
    end = put(n - 1, 0, 3);
  return { slots, lane: foot(drive.pts, end[0], end[2]).pos, from: [...city.nodes[back ? e.b : e.a].pos], put };
}

/** The bays belong to the mission: cars that the city has parked there are gone, also those that arrive with a new
 *  tile. ctx.traffic.clearAround() only sends away what moves. */
export function clearBays(m: Owner, slots: Slot[]) {
  interface Kerb {
    rows: Map<string, { kinds: Uint8Array; xf: Float32Array; seeds: Uint32Array }>;
    solids: { at: ArrayLike<number>; body: { remove(): void } }[];
    set(key: string, r: { kinds: Uint8Array; xf: Float32Array; seeds: Uint32Array }): void;
  }
  const K = (m.ctx.traffic as { parts?: { parked?: unknown } }).parts?.parked as Kerb | undefined,
    inside = (x: number, z: number) => slots.some(s => Math.hypot(s.pos[0] - x, s.pos[2] - z) < 5.6);
  let t = 0;
  if (!K?.rows) return;
  m.onUpdate(dt => {
    if ((t -= dt) > 0) return;
    t = 0.4;
    for (const s of [...K.solids])
      if (inside(s.at[0], s.at[2])) {
        s.body.remove();
        K.solids.splice(K.solids.indexOf(s), 1);
      }
    for (const [key, r] of [...K.rows]) {
      const stays = [...r.seeds.keys()].filter(i => !inside(r.xf[i * 4], r.xf[i * 4 + 2]));
      if (stays.length < r.seeds.length)
        K.set(key, {
          kinds: Uint8Array.from(stays, i => r.kinds[i]),
          xf: Float32Array.from(stays.flatMap(i => [...r.xf.subarray(i * 4, i * 4 + 4)])),
          seeds: Uint32Array.from(stays, i => r.seeds[i]),
        });
    }
  });
}

/** The line of a lane around whatever stands in it: `right` metres beside it for the `length` of the thing, sixteen
 *  metres to get out and back in. For the test pilot's guide() */
export const detour =
  (list: { at: Vec3; right: number; length: number }[]): Bend =>
  line => {
    const S = list.map(q => ({ ...q, ...line.find(q.at[0], q.at[2]) })).filter(q => q.d < 6),
      out: number[] = [];
    if (!S.length) return line.pts;
    for (let k = 0; k < line.n; k++) {
      const s = line.s[k],
        y = line.yaw(s, 5);
      let r = 0;
      for (const q of S) {
        const v = q.right * (1 - smoothstep(4, 20, Math.abs(s - q.s) - q.length / 2));
        if (Math.abs(v) > Math.abs(r)) r = v;
      }
      out.push(line.pts[k * 3] + Math.cos(y) * r, line.pts[k * 3 + 1], line.pts[k * 3 + 2] - Math.sin(y) * r);
    }
    return out;
  };

/** the line of a lane, leaving it in an S for a place beside it; the last seven metres are straight */
export function into(line: Path, slot: Slot): number[] {
  const f = line.find(slot.pos[0], slot.pos[2]),
    a = line.at(f.s),
    yaw = line.yaw(Math.max(0, f.s - 2)),
    off = (slot.pos[0] - a[0]) * Math.cos(yaw) - (slot.pos[2] - a[2]) * Math.sin(yaw),
    s1 = Math.max(1, f.s - 7),
    s0 = Math.max(0, s1 - 12 - Math.abs(off) * 2.4),
    out: number[] = [];
  for (let k = 0; k < line.n && line.s[k] < s0; k++)
    out.push(line.pts[k * 3], line.pts[k * 3 + 1], line.pts[k * 3 + 2]);
  for (let k = 0; k <= 24; k++) {
    const s = s0 + ((f.s - s0) * k) / 24,
      p = line.at(s),
      y = line.yaw(s),
      r = off * smoothstep(0, 1, clamp((s - s0) / (s1 - s0)));
    out.push(p[0] + Math.cos(y) * r, p[1], p[2] - Math.sin(y) * r);
  }
  return out;
}

export interface Plate {
  /** the symbol on top: P in a green ring, P or the octagon in a red one with a slash */
  mark?: 'parking' | 'no-parking' | 'no-stopping';
  lines?: string[];
  /** which way the sign speaks */
  arrow?: -1 | 0 | 1;
  red?: boolean;
}

const RED = '#c4122f',
  GREEN = '#00794c',
  INK = '#141414',
  tall = (p: Plate) => 5.4 + (p.mark ? 19 : 0) + (p.lines?.length ?? 0) * 6.4 + (p.arrow !== undefined ? 6.4 : 0);

/** height of a stack in centimetres */
export const stack = (list: Plate[]) => list.reduce((a, p) => a + tall(p), 0);

/** Parking signs the way they hang here, one under the other, 30 cm wide. */
export function plates(c: CanvasRenderingContext2D, W: number, list: Plate[]) {
  let y = 0;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const p of list) {
    const h = tall(p),
      x = W / 2;
    c.fillStyle = '#f3f4f0';
    c.beginPath();
    c.roundRect(0.3, y + 0.3, W - 0.6, h - 1, 2.4);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 0.45;
    c.beginPath();
    c.roundRect(1.3, y + 1.3, W - 2.6, h - 3, 1.7);
    c.stroke();
    let t = y + 2.7;
    if (p.mark) {
      const q = t + 8.6;
      c.fillStyle = INK;
      if (p.mark === 'no-stopping') {
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2;
          c.lineTo(x + Math.cos(a) * 5.2, q + Math.sin(a) * 5.2);
        }
        c.fill();
      } else {
        c.font = '700 12.5px Helvetica, Arial, sans-serif';
        c.fillText('P', x + 0.2, q + 0.7);
      }
      c.lineWidth = 1.7;
      c.strokeStyle = p.mark === 'parking' ? GREEN : RED;
      c.beginPath();
      c.arc(x, q, 7.7, 0, 7);
      if (p.mark !== 'parking') {
        c.moveTo(x - 5.4, q - 5.4);
        c.lineTo(x + 5.4, q + 5.4);
      }
      c.stroke();
      t += 18.6;
    }
    c.fillStyle = p.red ? RED : p.mark === 'parking' ? GREEN : INK;
    for (const s of p.lines ?? []) {
      c.font = '700 5.5px "Helvetica Neue", Helvetica, Arial, sans-serif';
      c.fillText(s, x, t + 3.4, W - 5.5);
      t += 6.4;
    }
    if (p.arrow !== undefined) {
      const a = t + 2.8;
      c.strokeStyle = c.fillStyle = p.mark === 'parking' ? GREEN : p.mark || p.red ? RED : INK;
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(x - 9, a);
      c.lineTo(x + 9, a);
      c.stroke();
      for (const d of [-1, 1])
        if (p.arrow === 0 || p.arrow === d) {
          c.beginPath();
          c.moveTo(x + d * 12.5, a);
          c.lineTo(x + d * 8, a - 2.3);
          c.lineTo(x + d * 8, a + 2.3);
          c.fill();
        }
    }
    y += h;
  }
}

// ---------------------------------------------------------------- the 501
/** tram() with the manners of a streetcar in traffic. It stands with open doors until it leaves, looks into the mirror
 *  before it opens them again, slows down for whoever is on its rails and makes up for it afterwards. What has held it
 *  up for nine seconds is sent away when nobody can see it: its timetable is the timer of the mission. */
export function streetcar(m: MissionRun, o: Parameters<typeof tram>[1]): Tram {
  let part: MissionPart = {},
    k = 1;
  const { ctx } = m,
    p = ctx.player,
    T = tram(Object.create(m, { use: { value: (p: MissionPart) => (part = m.use(p)) } }) as MissionRun, o),
    path = new Path(o.course.pts),
    a = T.actor,
    leaves = (o.hold ?? 0) - 2;
  // the timetable says when; the driver says whether, and nobody who is already beside it gets a door opened in front
  // of him
  let at = true,
    free = true,
    shown = 1;
  const beside = () => {
    const dx = p.pos[0] - a.pos[0],
      dz = p.pos[2] - a.pos[2],
      c = Math.cos(a.yaw),
      s = Math.sin(a.yaw),
      right = dx * c - dz * s;
    return Math.abs(p.speed) > 2 && right > 0 && right < 7 && Math.abs(dx * s + dz * c) < a.length / 2 + 3;
  };
  Object.defineProperty(a.agent, 'doors', {
    enumerable: true,
    get: () => at && free,
    set: (v: boolean) => {
      v ||= m.clock.t < leaves;
      if (v && !at) free = false;
      at = v;
    },
  });
  Object.defineProperty(a.state, 'doors', { enumerable: true, get: () => shown, set() {} });
  m.use({
    update(dt) {
      if (at && !free) free = !beside();
      shown = damp(shown, a.agent.doors ? 1 : 0, 4, dt);
      if (T.stop >= 0 || T.speed < 0.2 || !m.clock.running) return;
      const q = path.at(T.s + 12),
        late = part.save!() as number;
      let gap = 99;
      for (const c of ctx.traffic.near(q, 24)) {
        if (c === a.agent) continue;
        const f = path.find(c.pos[0], c.pos[2], T.s, 4, 45);
        if (f.d < c.half[0] + 1.35 && f.s > T.s) gap = Math.min(gap, f.s - T.s - c.half[2]);
      }
      if (gap < 14 && late > 9 && T.dist > 130) ctx.traffic.clearAround(q, 12);
      k = damp(k, gap < 99 ? clamp((gap - 3) / 12) : late > 0 ? 1.12 : 1, 3, dt);
      if (late > 0 || k < 1) part.load!(Math.max(0, late + (1 - k) * dt));
    },
  });
  return T;
}

/** The test pilot only sees what is in its own lane. With streetcars about it has to know more: stay behind one that is
 *  about to open its doors, go past while it rolls. */
export function heed(m: MissionRun) {
  const { ctx, advice } = m,
    p = ctx.player,
    M = hub(m);
  m.onUpdate(() => {
    if (M.hold !== 'none') return;
    const v = Math.abs(p.speed),
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    let hold = false;
    for (const a of ctx.traffic.near(p.pos, (v * v) / 11.6 + 45)) {
      if (a.kind !== 'streetcar' || Math.cos(a.yaw - p.yaw) < 0.8) continue;
      const dx = a.pos[0] - p.pos[0],
        dz = a.pos[2] - p.pos[2],
        right = dx * c - dz * s,
        gap = -dx * s - dz * c - a.half[2] - p.dims.length / 2;
      if (
        right < 1.5 &&
        right > -6.5 &&
        gap > -2 &&
        gap < (v * v) / 11.6 + 8 &&
        (a.doors || (a.braking && Math.hypot(a.vel[0], a.vel[2]) > 0.25))
      )
        hold = true;
    }
    advice.wait = hold;
  });
  m.cleanup(() => {
    advice.wait = false;
  });
}

// ---------------------------------------------------------------- whoever crosses our way
export interface Crosser {
  kind: string;
  sign?: number;
  route?: string;
  seed?: number;
  color?: number;
  /** its way, and the place where ours crosses it */
  way: ArrayLike<number>;
  at: Vec3;
  /** m/s */
  speed: number;
  /** seconds it gets there after the player, if both go on like this */
  after: number;
  /** metres before that place where it waits for its turn */
  back: number;
  /** what it has to say to whoever stands in its way */
  bell: string;
}

/** Traffic that crosses where the player does and just when he gets there, whoever drives: on the way it hurries or
 *  dawdles a little to make that true. It stops and rings for a car on its line. Sets off when the player has `wakes`
 *  metres left. The test pilot only sees his own lane, so he is told to wait for whoever is about to pass. Belongs into
 *  a stage. */
export function crossing(m: MissionRun, wakes: number, list: Crosser[]) {
  const { ctx, advice } = m,
    p = ctx.player,
    G = hub(m).gps,
    all = list.map(o => {
      const path = new Path(o.way),
        x = path.find(o.at[0], o.at[2]).s;
      return { o, path, x, actor: new Actor(ctx, o), s: Math.max(1, x - o.back), v: 0, bell: 0, gone: false };
    });
  let on = false;
  m.use({
    update(dt) {
      on ||= m.left > 0 && m.left < wakes;
      const v = Math.abs(p.speed);
      let hold = false;
      for (const q of all) {
        const { o, path, actor } = q;
        if (q.gone || actor.tumble(dt)) continue;
        if (q.s > path.length - 1) {
          q.gone = true;
          actor.remove();
          continue;
        }
        const f = G.path?.find(o.at[0], o.at[2]),
          mine = f && f.d < 16 ? f.s - G.along : -99,
          rest = q.x - q.s;
        let want = on ? o.speed : 0;
        if (on && mine > 6 && rest > 4)
          want *= clamp(rest / o.speed / Math.max(0.4, mine / Math.max(v, 6.5) + 1 + o.after), 0.5, 1.4);
        const g = path.find(p.pos[0], p.pos[2], q.s, 0, 40),
          gap = g.s - q.s - 1.4;
        if (on && g.d < actor.spec.half[0] + 1.5 && gap > -1 && gap < (q.v * q.v) / 4 + 3) {
          want = 0;
          if ((q.bell -= dt) < 0) {
            q.bell = 1.8;
            ctx.audio.play(o.bell, { pos: actor.pos });
          }
        }
        q.v += clamp(want - q.v, -4.5 * dt, 1.4 * dt);
        q.s += q.v * dt;
        actor.along(path, q.s, 0, q.v, dt);
        const soon = (rest - 3) / Math.max(1, q.v),
          past = q.s - actor.length > q.x + 2.5;
        if (
          on &&
          !past &&
          mine > 1 &&
          mine < (v * v) / 11 + 10 &&
          soon < 3.5 &&
          (mine + 7) / Math.max(v, 5) > soon - 0.8
        )
          hold = true;
      }
      advice.wait = hold;
    },
    dispose() {
      advice.wait = false;
      for (const q of all) if (!q.gone) q.actor.remove();
    },
  });
}

// ---------------------------------------------------------------- an expressway
/** Where the player is on a line of ours, also after he took the last twenty seconds back: metres along it and to the
 *  right of it. */
export function whereabouts(m: MissionRun, P: Path): { s: number; right: number } {
  const car = m.ctx.player,
    w = { s: -1, right: 0 },
    step = () => {
      const [x, , z] = car.pos;
      let f = P.find(x, z, w.s, 80, 160);
      if (f.d > 40) f = P.find(x, z);
      const a = P.at(f.s),
        y = P.yaw(f.s, 6);
      w.s = f.s;
      w.right = (x - a[0]) * Math.cos(y) - (z - a[2]) * Math.sin(y);
    };
  step();
  m.onUpdate(step);
  return w;
}

/** How busy single lanes are, as a factor on what the traffic module finds normal for them; null leaves a lane as it
 *  is. TrafficApi knows one density for the whole city, but one carriageway can be closed and the other full. */
export function flow(m: Owner, share: (lane: Lane) => number | null) {
  const busy = (
    (m.ctx.traffic as { parts?: { crowd?: unknown } | null }).parts?.crowd as { busy?: Float32Array } | undefined
  )?.busy;
  if (!busy) return;
  const was = busy.slice();
  for (const l of m.ctx.city.lanes) {
    const k = share(l);
    if (k !== null) busy[l.id] = was[l.id] * k;
  }
  m.cleanup(() => busy.set(was));
}

/** The test pilot's line, moved over to `off(s)` metres right of a line of ours wherever that says something; `over`
 *  metres to get there and back. For guide() */
export const onto =
  (P: Path, off: (s: number) => number | null, over = 80): Bend =>
  line => {
    const out: number[] = [];
    let near = -1,
      w = -1,
      o = 0;
    for (let k = 0; k < line.n; k++) {
      const x = line.pts[k * 3],
        y = line.pts[k * 3 + 1],
        z = line.pts[k * 3 + 2],
        f = P.find(x, z, near, 40, 120),
        v = f.d < 25 ? off(f.s) : null;
      if (f.d < 25) near = f.s;
      if (v !== null) o = v;
      w = w < 0 ? (v === null ? 0 : 1) : clamp(w + ((v === null ? -1 : 1) * (line.s[k] - line.s[k - 1])) / over);
      if (!w) {
        out.push(x, y, z);
        continue;
      }
      const a = P.at(near),
        h = P.yaw(near, 6),
        t = smoothstep(0, 1, w);
      out.push(x + (a[0] + Math.cos(h) * o - x) * t, y, z + (a[2] - Math.sin(h) * o - z) * t);
    }
    return out;
  };

export interface Cones {
  hit: number;
  readonly n: number;
}

/** Cones that count: touching one signals 'cone' { i }. The body box of the car decides, so it works without a physics
 *  world too; where there is one they also fly. */
export function cones(m: MissionRun, at: Vec3[]): Cones {
  const C = { hit: 0, n: at.length },
    down = new Set<number>(),
    p = m.ctx.player;
  dress(
    m,
    at.map((pos, i) => ({ type: 'cone', pos, yaw: i })),
  );
  m.use({
    update(dt) {
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        W = p.dims.width / 2 + 0.2,
        L = p.dims.length / 2 + 0.2 + Math.abs(p.speed) * dt;
      at.forEach((q, i) => {
        const dx = q[0] - p.pos[0],
          dz = q[2] - p.pos[2];
        if (Math.abs(dx) > 9 || Math.abs(dz) > 9 || down.has(i) || Math.abs(q[1] - p.pos[1]) > 2) return;
        if (Math.abs(dx * c - dz * s) < W && Math.abs(dx * s + dz * c) < L) {
          down.add(i);
          C.hit = down.size;
          m.signal('cone', { i });
        }
      });
    },
    save: () => [...down],
    load: (s: number[]) => {
      down.clear();
      for (const i of s) down.add(i);
      C.hit = down.size;
    },
  });
  return C;
}

/** metres from one lane to the next */
export const LANE = 3.65;

export interface Track {
  /** metres right of the line */
  at: number;
  /** metres along it where this lane begins and ends */
  from: number;
  to: number;
}

/** The lanes beside a line between two of its metres. `rooms`: Streets.beside(line) */
export function tracks(rooms: (s: number) => [number, number], from: number, to: number): Track[] {
  const out: Track[] = [];
  for (let j = -3; j <= 3; j++) {
    const at = j * LANE;
    let a = -1;
    for (let s = from; s <= to + 12; s += 12) {
      const [lo, hi] = rooms(s),
        on = s <= to && at > lo - 0.4 && at < hi + 0.4;
      if (on && a < 0) a = s;
      if (!on && a >= 0) {
        if (s - a > 250) out.push({ at, from: a > from ? a + 40 : -1e9, to: s <= to ? s : 1e9 });
        a = -1;
      }
    }
  }
  return out;
}

interface Crawler {
  actor: Actor;
  kind: string;
  lane: number;
  /** of the front bumper */
  s: number;
  v: number;
  right: number;
  loose: boolean;
}

export interface Jam {
  /** metres to the next bumper ahead of s in every lane, and how fast it moves */
  room(s: number): { free: number; speed: number }[];
  readonly cars: readonly Crawler[];
}

/** Traffic that crawls, closes up and opens again between two points of a line. Slow waves run backwards through every
 *  lane, each a share of a wave apart, so there is always a lane that moves and never the same one for long. Where a
 *  lane ends its cars are let in next door. They are only there around the player, `me`, and stand close until he
 *  arrives. */
export function jam(
  m: MissionRun,
  o: {
    path: Path;
    me: { s: number; right: number };
    from: number;
    to: number;
    lanes: Track[];
    /** metres from bumper to bumper on average */
    every?: number;
    /** m/s in and between the waves */
    speed?: [number, number];
    seed?: number;
  },
): Jam {
  const { ctx } = m,
    { path, me, from, to, lanes } = o,
    every = o.every ?? 30,
    [lo, hi] = o.speed ?? [9, 26],
    rnd = seeded(o.seed ?? 7),
    cars: Crawler[] = [],
    own = new Set<unknown>(),
    KINDS = ['sedan', 'suv', 'suv', 'hatch', 'sedan', 'pickup', 'van', 'sedan', 'suv', 'truck'],
    BACK = 90,
    AHEAD = 430;
  let t = 0,
    up = false;
  /** traffic that is not ours, on our line: rear bumper, metres right of it, speed */
  let others: { s: number; right: number; v: number }[] = [];
  const J: Jam = {
    cars,
    room: s =>
      lanes.map(({ at }, k) => {
        let free = 400,
          speed = hi;
        const see = (rear: number, len: number, v: number) => {
          const d = rear - s - 2.3;
          if (d > -len - 5 && d < free) {
            free = Math.max(0, d);
            speed = v;
          }
        };
        for (const c of cars)
          if (c.lane === k || Math.abs(c.right - at) < 2) see(c.s - c.actor.length, c.actor.length, c.v);
        for (const q of others) if (Math.abs(q.right - at) < 2.2) see(q.s, 5, q.v);
        return { free, speed };
      }),
  };
  const open = (k: number, s: number, pad = 0) => s > lanes[k].from && s < lanes[k].to - pad;
  /** what the lane allows at this place now */
  const wave = (s: number, k: number) =>
    s > to
      ? 27
      : (me.s < from ? 0.3 : 1) *
        (lo + (hi - lo) * (0.5 + 0.5 * Math.sin(((s + t * 5.5) / 270 + k / lanes.length) * 2 * Math.PI)) ** 1.4);
  const put = (c: Crawler, s: number) => {
    c.s = s;
    c.v = wave(s, c.lane) * 0.8;
    c.right = lanes[c.lane].at + (rnd() - 0.5) * 0.3;
  };
  const fill = () => {
    const a = Math.max(from, me.s - BACK);
    lanes.forEach((_, k) => {
      for (let s = a + rnd() * every; s < Math.min(to, a + BACK + AHEAD); s += every * (0.75 + rnd() * 0.6))
        if (Math.abs(s - me.s) > 26 && open(k, s, 150)) {
          const kind = KINDS[(rnd() * KINDS.length) | 0],
            c: Crawler = {
              actor: new Actor(ctx, { kind, seed: (rnd() * 1e6) | 0 }),
              kind,
              lane: k,
              s,
              v: 0,
              right: 0,
              loose: false,
            };
          put(c, s);
          own.add(c.actor.agent);
          cars.push(c);
        }
    });
  };
  const clear = () => {
    for (const c of cars) c.actor.remove();
    cars.length = 0;
    own.clear();
    up = false;
  };
  // whoever took it back may now stand where one of them is
  m.cleanup(
    ctx.bus.on('rewind', e => {
      if (!e.on) clear();
    }),
  );
  m.use({
    update(dt) {
      t += dt;
      const p = ctx.player,
        on = me.s > from - 520 && me.s < to + 700 && Math.abs(me.right) < 25;
      if (!on) {
        if (up) clear();
        return;
      }
      if (!up) {
        up = true;
        fill();
      }
      others = [];
      for (const a of ctx.traffic.near(path.at(me.s + 60), 110))
        if (!own.has(a) && Math.abs(a.pos[1] - p.pos[1]) < 4) {
          const g = path.find(a.pos[0], a.pos[2], me.s, 60, 190);
          if (g.d > 16) continue;
          const b = path.at(g.s),
            y = path.yaw(g.s);
          others.push({
            s: g.s - a.half[2],
            right: (a.pos[0] - b[0]) * Math.cos(y) - (a.pos[2] - b[2]) * Math.sin(y),
            v: Math.hypot(a.vel[0], a.vel[2]),
          });
        }
      for (const c of cars) {
        const { actor } = c,
          len = actor.length;
        if (actor.tumble(dt)) {
          c.loose = true;
          continue;
        }
        if (c.loose) {
          c.loose = false;
          const g = path.find(actor.pos[0], actor.pos[2], c.s, 60, 120);
          c.s = g.s + len / 2;
          c.v = 0;
        }
        // behind the player for good: to the front of the queue, as long as there is one
        if (c.s < me.s - BACK) {
          let front = me.s + 120;
          for (const q of cars) if (q !== c && q.lane === c.lane) front = Math.max(front, q.s);
          front += every * (0.8 + rnd() * 0.5) + 6;
          if (front < Math.min(to, me.s + AHEAD + 60) && open(c.lane, front, 150)) put(c, front);
          else {
            actor.place([0, -200, 0], 0, 0, dt);
            continue;
          }
        }
        let gap = 200,
          lead = 30;
        const see = (rear: number, v: number) => {
          const d = rear - c.s;
          if (d > -2 && d < gap) {
            gap = d;
            lead = v;
          }
        };
        for (const q of cars)
          if (q !== c && q.s > c.s && (q.lane === c.lane || Math.abs(q.right - c.right) < 2))
            see(q.s - q.actor.length, q.v);
        for (const q of others) if (Math.abs(q.right - c.right) < 2) see(q.s, q.v);
        if (Math.abs(me.right - c.right) < 1.9) see(me.s - 2.3, Math.max(0, p.speed));
        let want = Math.min(wave(c.s, c.lane), Math.max(0, lead + (gap - 3 - c.v * 0.9) * 0.6));
        if (!open(c.lane, c.s, 170)) {
          const k = [c.lane - 1, c.lane + 1].find(
              n => lanes[n] && Math.abs(lanes[n].at - lanes[c.lane].at) < 4 && open(n, c.s, 200),
            ),
            room =
              k !== undefined &&
              !cars.some(q => q !== c && q.lane === k && q.s > c.s - len - 7 && q.s - q.actor.length < c.s + 5) &&
              !(Math.abs(me.right - lanes[k].at) < 2.2 && me.s > c.s - len - 9 && me.s < c.s + 8);
          if (room) c.lane = k;
          else want = Math.min(want, Math.sqrt(4 * Math.max(0, lanes[c.lane].to - 6 - c.s)));
        }
        c.v = Math.max(0, c.v + clamp((want - c.v) * 1.6, -6.5, 1.9) * dt);
        c.s += c.v * dt;
        c.right += clamp(lanes[c.lane].at - c.right, -1.2 * dt, 1.2 * dt);
        const F = path.at(c.s),
          B = path.at(c.s - len),
          y = headingTo(B, F),
          r = c.right;
        actor.place(
          [(F[0] + B[0]) / 2 + Math.cos(y) * r, (F[1] + B[1]) / 2, (F[2] + B[2]) / 2 - Math.sin(y) * r],
          y,
          c.v,
          dt,
          quat.mul(quat.fromYaw(y), quat.axis([1, 0, 0], Math.atan2(F[1] - B[1], len))),
        );
      }
    },
    dispose: clear,
  });
  return J;
}
