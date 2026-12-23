/** M12 WALL STREET (BAY). Three takes behind a camera van. The film camera looks back over your roof: the closer you
 *  are, the less of the city there is in the picture, and the 504 crosses King by its own timetable. Whoever drives off
 *  at the right moment and stays close has neither of them on film. The studio will not use a second of it. */
import type { MissionCourse, MissionDef, MissionPlace, MissionRun } from '../api';
import type { City } from '../../city';
import { clamp, lerp, quat, v3, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import type { Missions } from './index';
import {
  above,
  aside,
  closed,
  closing,
  copies,
  facing,
  film,
  frameOf,
  lamp,
  lathe,
  nest,
  of,
  parked,
  patch,
  pillow,
  reader,
  reads,
  rgb,
  scene,
  sheet,
  shots,
  side,
  table,
  things,
  type Skin,
} from './parts_b';
import { Actor, leader, type Driver, type Leader } from './parts_cars';
import {
  bar,
  board,
  crowd,
  dress,
  person,
  street,
  type Board,
  type Frame,
  type Owner,
  type Thing,
} from './parts_world';
import { mmss } from './run_cost';
import { seeded, smoothstep } from './run_math';
import { headingTo, Path } from './run_route';
import { dossier } from './run_talk';

/** seconds of film per take, km/h and metres that count, and the least anybody can make a film of */
const FILM = 30,
  SLOW = 70,
  FAST = 90,
  NEAR = 4,
  FAR = 20,
  FEWEST = 20;

/** the top of the tower. The lens takes in 68 degrees from top to bottom, eight by five. */
const POD: Vec3 = [-733.9, 354, 918.6],
  TAN = Math.tan((34 * Math.PI) / 180),
  WIDE = 1.6;

/** The tower only ever stands behind the car on Front, going east: so the second take goes round the other way. */
const TAKES: {
  ids: MissionPlace[];
  /** seconds between two streetcars */
  every: number;
  /** seconds until the first one sets off */
  first: number;
  road: string;
  task: string;
}[] = [
  {
    ids: ['bay-queen', 'bay-front', 'york-front', 'york-queen'],
    every: 26,
    first: 4,
    road: 'WALL ST',
    task: 'Stay on the camera van: 70 to 90, 4 to 20 m behind',
  },
  {
    ids: [[-430, 9, 741], 'bay-front', 'bay-queen'],
    every: 26,
    first: -4,
    road: 'WALL ST',
    task: 'Take 2, the other way round. Stay close',
  },
  {
    ids: ['bay-queen', 'bay-front', [-420, 9, 735]],
    every: 22,
    first: 4,
    road: 'LASALLE ST',
    task: 'Take 3. Same thing, but windier',
  },
];

// ---------------------------------------------------------------- what the lens sees
interface Lens {
  eye: Vec3;
  f: Vec3;
  r: Vec3;
  u: Vec3;
}

const lens = (eye: Vec3, f: Vec3): Lens => {
  const r = v3.norm(v3.cross(f, [0, 1, 0]));
  return { eye, f, r, u: v3.cross(r, f) };
};

/** metres to the right of the lens, above it and in front of it */
const into = (L: Lens, p: Vec3): Vec3 => {
  const d = v3.sub(p, L.eye);
  return [v3.dot(d, L.r), v3.dot(d, L.u), v3.dot(d, L.f)];
};

const framed = ([x, y, z]: Vec3) => z > 1 && Math.abs(y) < z * TAN && Math.abs(x) < z * TAN * WIDE;

// ---------------------------------------------------------------- the 504
const CRUISE = 9.5,
  SLOT = 14,
  RUN = 190;

interface Car504 {
  path: Path;
  cross: number;
  actor: Actor;
  s: number;
  v: number;
  next: number;
  on: boolean;
}

interface King {
  cars: Car504[];
  /** one of them is in this picture */
  shown(L: Lens): boolean;
  /** from when to when, in seconds from now, there will be one in the crossing */
  passes(): [number, number][];
}

/** The 504 crosses Bay now one way, now the other, whatever is being filmed there. `busy` = somebody will be in the
 *  crossing between those seconds: that is all it waits for. */
function king(m: MissionRun, every: number, first: number, busy: (from: number, to: number) => boolean): King {
  const line = (ids: MissionPlace[], i: number): Car504 => {
    const c = m.course(ids, { rails: true }),
      cross = c.near('bay-king');
    return {
      path: new Path(c.pts),
      cross,
      actor: new Actor(m.ctx, { kind: 'streetcar', sign: 3 - i, route: '504', seed: 11 + i }),
      s: cross - RUN,
      v: 0,
      next: first + i * every,
      on: false,
    };
  };
  const cars = [
      line([[-420, 9, 432], 'bay-king', 'yonge-king'], 0),
      line(['yonge-king', 'bay-king', [-420, 9, 428]], 1),
    ],
    long = cars[0].actor.length,
    pass = (2 * SLOT + long) / CRUISE;
  let t = 0;
  m.use({
    update(dt) {
      t += dt;
      for (const c of cars) {
        if (t >= c.next) {
          c.next += 2 * every;
          c.s = c.cross - RUN;
          c.v = CRUISE;
          c.on = true;
        }
        const wait = c.cross - SLOT - c.s,
          hold = c.on && wait > 0 && busy(wait / CRUISE, wait / CRUISE + pass),
          end = Math.min(c.path.length, c.cross + RUN) - c.s;
        const want = Math.min(
          c.on ? CRUISE : 0,
          hold ? Math.sqrt(3 * Math.max(0, wait - 0.5)) : CRUISE,
          Math.sqrt(3 * Math.max(0, end)),
        );
        c.v = clamp(want, c.v - 2.6 * dt, c.v + 1.1 * dt);
        c.s += c.v * dt;
        if (end < 0.5) c.on = false;
        c.actor.along(c.path, c.s, 0, c.v, dt);
      }
    },
    save: () => [t, ...cars.flatMap(c => [c.s, c.v, c.next, +c.on])],
    load(a: number[]) {
      t = a[0];
      cars.forEach((c, i) => {
        [c.s, c.v, c.next] = a.slice(1 + i * 4);
        c.on = !!a[4 + i * 4];
      });
    },
    dispose() {
      for (const c of cars) c.actor.remove();
    },
  });
  return {
    cars,
    shown: L =>
      cars.some(c =>
        [0, 8, 15, 22, 30].some(d => {
          if (Math.abs(c.s - d - c.cross) > SLOT) return false;
          const p = c.path.at(c.s - d),
            q = into(L, [p[0], p[1] + 2, p[2]]);
          return q[2] < 130 && framed(q);
        }),
      ),
    passes: () =>
      cars
        .flatMap(c => {
          const now = (c.cross - SLOT - c.s) / CRUISE,
            next = c.next - t + (RUN - SLOT) / CRUISE;
          return [...(c.on ? [now] : []), next, next + 2 * every].map((a): [number, number] => [a, a + pass]);
        })
        .filter(p => p[1] > 0),
  };
}

// ---------------------------------------------------------------- the camera van
const STEEL = of('plain', 0.35, 0.9),
  DULL = of('plain', 0.6),
  PIVOT: Vec3 = [0, 2.42, 3.55];

/** five by seven dots a letter, for what is stencilled on the van */
const DOTS: Record<string, number[]> = {
  D: [30, 17, 17, 17, 17, 17, 30],
  O: [14, 17, 17, 17, 17, 17, 14],
  N: [17, 25, 21, 19, 17, 17, 17],
  T: [31, 4, 4, 4, 4, 4, 4],
  F: [31, 16, 16, 30, 16, 16, 16],
  L: [16, 16, 16, 16, 16, 16, 31],
  W: [17, 17, 17, 21, 21, 27, 17],
};

function stencil(b: MeshBuilder, text: string, x: number, y: number, z: number, dot: number, color: number) {
  let at = x - (text.length * 6 - 1) * dot * 0.5;
  for (const ch of text) {
    DOTS[ch]?.forEach((row, j) => {
      for (let i = 0; i < 5; i++)
        if (row & (16 >> i))
          b.box([at + (i + 0.5) * dot, y - j * dot, z], [dot * 0.52, dot * 0.52, 0.001], DULL, color);
    });
    at += 6 * dot;
  }
}

/** An arm over the back doors, a camera hanging from it that keeps looking at the car, a red lamp while it rolls, and
 *  three lamps for the distance. */
function camcar(m: Owner, van: Actor) {
  const frame = copies(m, 'camcar', 1, b => {
    const pipe = rgb(0x8d9194),
      black = rgb(0x17181a);
    for (const x of [-0.78, 0.78]) {
      bar(b, [x, 2.63, -1.5], [x, 2.63, 2.8], 0.024, 0.024, STEEL, pipe);
      for (const z of [-1.4, 1.2, 2.6]) bar(b, [x, 2.46, z], [x, 2.63, z], 0.018, 0.018, STEEL, pipe);
    }
    for (const z of [-1.4, -0.1, 1.2, 2.6]) bar(b, [-0.86, 2.63, z], [0.86, 2.63, z], 0.02, 0.02, STEEL, pipe);
    lathe(
      b,
      [0, 2.63, 1.2],
      [
        [0, 0.26],
        [0.05, 0.26],
        [0.06, 0.13],
        [0.34, 0.13],
        [0.35, 0],
      ],
      { mat: DULL, color: black, seg: 20 },
    );
    bar(b, [0, 3.02, -0.5], [0, 3.02, 3.66], 0.055, 0.07, DULL, black);
    for (let i = 0; i < 6; i++)
      b.box([0, 3.0, -0.5 - i * 0.075], [0.19, 0.19, 0.033], DULL, rgb(i % 2 ? 0x2c2e31 : 0x222426));
    bar(b, [0, 3.0, 3.55], [0, 2.66, 3.55], 0.032, 0.032, STEEL, pipe);
    for (const x of [-0.8, 0.8]) {
      bar(b, [x, 2.63, 2.8], [x, 1.2, 3.14], 0.02, 0.02, STEEL, pipe);
      bar(b, [x, 1.2, 3.14], [x, 0.62, 3.06], 0.02, 0.02, STEEL, pipe);
    }
    bar(b, [-0.8, 1.2, 3.14], [0.8, 1.2, 3.14], 0.02, 0.02, STEEL, pipe);
    // chevrons over the bumper, and the one thing they ask of everybody but you
    const N = 14;
    for (let i = 0; i < N; i++) {
      const s = i < N / 2 ? 1 : -1,
        x = -0.84 + (i * 1.68) / N,
        w = 1.68 / N,
        y = 0.62,
        h = 0.34,
        k = 0.12 * s,
        q = (
          [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ] as const
        ).map(([X, Y]) =>
          b.vert(
            [clamp(X + ((Y - y) / h - 0.5) * k, -0.84, 0.84), Y, 3.045],
            [0, 0, 1],
            [0, 0],
            of('plain', 0.3),
            rgb(i % 2 ? 0xe9e7e0 : 0xb4161d),
          ),
        );
      b.quad(q[0], q[1], q[2], q[3]);
    }
    b.box([0, 1.78, 3.035], [0.62, 0.17, 0.006], DULL, rgb(0xf0b51a));
    stencil(b, 'DO NOT', 0, 1.9, 3.043, 0.019, rgb(0x111111));
    stencil(b, 'FOLLOW', 0, 1.745, 3.043, 0.019, rgb(0x111111));
    b.box([0, 1.42, 3.04], [0.4, 0.07, 0.014], DULL, black);
  });
  const head = copies(m, 'remote-head', 1, b => {
    // the lens looks along +Z
    const k = rgb(0x1a1b1e),
      grey = rgb(0x3a3d41);
    b.box([0, 0.2, -0.02], [0.17, 0.022, 0.05], DULL, grey);
    for (const x of [-0.155, 0.155]) {
      b.box([x, 0.08, -0.02], [0.018, 0.13, 0.04], DULL, grey);
      b.box([x * 1.16, 0, -0.02], [0.012, 0.045, 0.045], STEEL, rgb(0x9a9da0));
    }
    b.box([0, 0, -0.06], [0.085, 0.1, 0.16], DULL, k);
    b.box([0, 0.125, -0.02], [0.02, 0.028, 0.12], DULL, k);
    b.box([0.1, 0.02, -0.1], [0.012, 0.055, 0.075], DULL, rgb(0x0e0f10));
    for (const [z0, z1, r0, r1] of [
      [0.1, 0.17, 0.052, 0.052],
      [0.17, 0.25, 0.06, 0.06],
      [0.25, 0.3, 0.054, 0.058],
    ])
      patch(
        b,
        22,
        1,
        (u, v) => {
          const a = u * 2 * Math.PI,
            r = lerp(r0, r1, v);
          return [Math.cos(a) * r, Math.sin(a) * r, lerp(z0, z1, v)];
        },
        { mat: of('plain', 0.45, 0.3), color: k },
      );
    patch(
      b,
      22,
      4,
      (u, v) => {
        const a = u * 2 * Math.PI,
          r = 0.055 * (1 - v);
        return [Math.cos(a) * r, Math.sin(a) * r, 0.285 + 0.016 * v];
      },
      { mat: of('plain', 0.04), color: rgb(0x10142a) },
    );
    for (const [x, y, w, h] of [
      [0, 0.1, 0.14, 0.004],
      [0, -0.1, 0.14, 0.004],
      [0.14, 0, 0.004, 0.1],
      [-0.14, 0, 0.004, 0.1],
    ])
      b.box([x, y, 0.33], [w, h, 0.05], DULL, k);
    b.box([0, 0.128, 0.39], [0.15, 0.003, 0.055], DULL, k);
  });
  const lit = copies(m, 'van-lamp', 4, b => b.box([0, 0, 0], [0.048, 0.034, 0.008], of('glow', 0.4, 0.16), 0xffffffff));
  let f: Vec3 = quat.rot(quat.fromYaw(van.yaw), [0, 0, 1]);
  return {
    /** Turns the head a little further and returns what it sees. `far` -1 too close, 0 good, 1 too far. */
    aim(at: Vec3, dt: number, rolling: boolean, far: -1 | 0 | 1): Lens {
      const { pos, q } = van['poses'][0],
        put = (v: Vec3) => v3.add(pos, quat.rot(q, v)),
        back = quat.rot(q, [0, 0, 1]),
        eye = put(PIVOT),
        d = v3.norm(v3.sub(at, eye));
      f = v3.norm(v3.add(f, v3.scale(v3.sub(v3.dot(d, back) > 0.45 ? d : back, f), 1 - Math.exp(-7 * dt))));
      const L = lens(v3.mad(eye, f, 0.3), f),
        turn = frameOf(L.u, f);
      frame.put(0, pos, q);
      head.put(0, eye, turn);
      const on = (i: number, p: Vec3, r: typeof q, yes: boolean, c: number) =>
        lit.put(i, p, r, 1, { tint: yes ? rgb(c) : rgb(0x0c0c0c) });
      [0xff5a10, 0x2cff5a, 0xff1a10].forEach((c, i) => on(i, put([(i - 1) * 0.25, 1.42, 3.06]), q, far === 1 - i, c));
      on(3, v3.add(eye, quat.rot(turn, [0.05, 0.172, 0.1])), turn, rolling, 0xff1a10);
      return L;
    },
  };
}

// ---------------------------------------------------------------- one take
interface Shoot {
  k: number;
  way: MissionCourse;
  van: Leader;
  kings: King;
  L: Lens;
  /** seconds of film left, and of those that can be used */
  left: number;
  good: number;
  /** somebody has driven off; the camera rolls on the straights; it is over */
  action: boolean;
  rolling: boolean;
  cut: boolean;
  /** the van was hit; nobody has been behind it for a while */
  crash: boolean;
  lost: boolean;
  /** why this second is no use, '' = it is */
  why: string;
  gap: number;
  tower: boolean;
  tram: boolean;
  /** seconds until the van is at King, and whether nobody else will be */
  eta: number;
  clear(margin: number): boolean;
  /** set pieces for the monitor */
  extras: { pos: Vec3; yaw: number }[];
}

/** Seconds until the van is at `s` if nothing happens: its plan for the corners, its engine, eighty on the straight. */
function eta(D: Driver, s: number) {
  let v = D.v,
    t = 0;
  for (let x = D.s; x < s; x += 6) {
    const w = Math.min(D.want(x + 3), 22.2, Math.sqrt(v * v + 45));
    t += 12 / Math.max(1, v + w);
    v = w;
  }
  return t;
}

/** The parts of the way on which the camera rolls: straights, once the corner is out of the picture. */
function rolls(W: MissionCourse, k: number): [number, number][] {
  const c = W.near('bay-front'),
    y = W.near('york-front'),
    L = W.length;
  return [
    [
      [240, c - 62],
      [c + 72, y - 50],
      [y + 55, L],
    ],
    [
      [95, c - 62],
      [c + 62, L],
    ],
    [
      [90, c - 62],
      [c + 72, L - 20],
    ],
  ][k] as [number, number][];
}

/** gusts of the last take, 0..1: the van feels them too */
const gust = (t: number) => smoothstep(0.35, 0.9, Math.sin(t * 0.9) * 0.6 + Math.sin(t * 0.37 + 1) * 0.5);

function shoot(m: MissionRun, k: number): Shoot {
  const { ctx } = m,
    p = ctx.player,
    T = TAKES[k],
    way = m.course(T.ids, { side: 1 }),
    path = new Path(way.pts),
    K = way.near('bay-king'),
    zones = rolls(way, k),
    van = leader(m, { course: way, kmh: 90, from: 13, kind: 'cargovan', seed: 5, color: 0x14161a }),
    D = van.driver,
    rig = camcar(m, van.actor),
    half = van.actor.spec.half[2] + p.dims.length / 2;
  let me = 0,
    t = 0,
    alone = 0,
    look: Vec3 = [...p.pos];
  const busy = (a: number, b: number) => {
    const v = Math.abs(p.speed),
      her = K - 8 - D.s,
      mine = K - 6 - me,
      hit = (x: number) => x < b - 0.4 && x + 1.2 > a;
    return (
      S.action &&
      ((her > -16 && hit(eta(D, K - 8))) ||
        (mine > -14 && (v > 2 || mine < 6) && hit(Math.max(0, mine) / Math.max(v, 4))))
    );
  };
  const S: Shoot = {
    k,
    way,
    van,
    kings: king(m, T.every, T.first, busy),
    L: lens([0, 0, 0], [0, 0, 1]),
    left: FILM,
    good: 0,
    action: false,
    rolling: false,
    cut: false,
    crash: false,
    lost: false,
    why: '',
    gap: 8,
    tower: false,
    tram: false,
    eta: 99,
    extras: [],
    // it is in the picture from the moment the van is past until it is too small to matter
    clear(margin) {
      const e = S.eta;
      return S.kings.passes().every(([a, b]) => b + margin < e || a - margin > e + 6);
    },
  };
  m.use({
    update(dt) {
      t += dt;
      const kmh = Math.abs(p.speed) * 3.6,
        here = path.find(p.pos[0], p.pos[2], me, 40, 70);
      me = here.s;
      S.gap = D.s - me - half;
      alone = S.action && (S.gap > 70 || here.d > 30) ? alone + dt : 0;
      if (alone > 5) S.lost = true;
      if (!S.action && m.clock.running && kmh > 2 && (ctx.missions as Missions).hold === 'none') S.action = true;
      // whoever stays close gets a fast van, whoever falls back gets one that waits
      D.max =
        !S.action || S.cut
          ? 0
          : S.gap > 24
            ? Math.max(5, 19.2 - (S.gap - 24) * 0.35)
            : clamp(22.2 + (8 - S.gap) * 0.3 - (k === 2 ? 2 * gust(t) : 0), 19.2, 24.4);
      look = v3.add(p.pos, [0, 1.4, 0]);
      S.rolling = S.action && !S.cut && zones.some(([a, b]) => D.s > a && D.s < b);
      S.L = rig.aim(look, dt, S.rolling, S.gap < NEAR ? -1 : S.gap > FAR ? 1 : 0);
      S.eta = D.s < K ? eta(D, K) : -1;
      const q = into(S.L, POD);
      S.tower =
        framed(q) && !ctx.physics.ray(S.L.eye, v3.norm(v3.sub(POD, S.L.eye)), v3.dist(POD, S.L.eye) - 60, ['building']);
      S.tram = S.kings.shown(S.L);
      S.why =
        kmh < SLOW
          ? 'TOO SLOW'
          : kmh > FAST
            ? 'TOO FAST'
            : S.gap < NEAR
              ? 'TOO CLOSE'
              : S.gap > FAR
                ? 'TOO FAR BACK'
                : S.tower
                  ? 'TOWER IN SHOT'
                  : S.tram
                    ? 'STREETCAR IN SHOT'
                    : '';
      if (S.rolling) {
        S.left = Math.max(0, S.left - dt);
        if (!S.why) S.good += dt;
      }
      if (van.actor.loose > 0 && S.action) S.crash = true;
      if (S.action && (S.left <= 0 || D.s > way.length - 8 || S.crash || S.lost)) S.cut = true;
    },
    save: () => [S.left, S.good, +S.action, me, t],
    load([left, good, action, s, u]: number[]) {
      Object.assign(S, { left, good, action: !!action, cut: false, crash: false, lost: false });
      me = s;
      t = u;
      alone = 0;
    },
  });
  return S;
}

// ---------------------------------------------------------------- the director's monitor
/** half width, belt and roof of the car from tail to nose */
const BODY = [
  [2.28, 0.74, 0.62, 0.62],
  [1.35, 0.95, 0.96, 1.08],
  [0.7, 0.92, 0.95, 1.27],
  [0, 0.9, 0.94, 1.29],
  [-0.62, 0.92, 0.92, 1.0],
  [-1.1, 0.93, 0.86, 0.86],
  [-1.9, 0.84, 0.68, 0.68],
  [-2.28, 0.55, 0.5, 0.5],
];

/** radius of the tower by height */
const SPIRE = [
  [0, 17],
  [60, 12],
  [200, 8],
  [326, 6],
  [336, 16],
  [350, 18],
  [360, 12],
  [368, 6],
  [440, 4.5],
  [446, 7],
  [452, 4],
  [458, 2],
  [553, 0.6],
];

/** What the film camera sees, in the left column of the HUD: the city as grey boxes, what must not be in the picture in
 *  white and red. Under it the crossing at King in the seconds to come. */
function monitor(m: MissionRun, now: () => Shoot) {
  const col = typeof document === 'undefined' ? null : document.querySelector('.hud .nw');
  if (!col) return;
  const W = 360,
    H = 225,
    LINE = 50,
    el = document.createElement('canvas'),
    g = el.getContext('2d')!,
    k = 2,
    B = (m.ctx.city as Partial<City>).data?.buildings as Record<string, Float32Array> | undefined,
    near: number[] = [];
  el.width = W * k;
  el.height = (H + LINE) * k;
  el.style.cssText = 'width:36rem;display:block;margin-top:.8rem;border-radius:.4rem';
  col.append(el);
  m.cleanup(() => el.remove());
  if (B)
    for (let i = 0; i < B.cx.length; i++)
      if (
        Math.abs(B.cx[i] + 220) < 640 &&
        Math.abs(B.cz[i] - 370) < 640 &&
        B.height[i] > 6 &&
        Math.hypot(B.cx[i] - POD[0], B.cz[i] - POD[2]) > 60
      )
        near.push(i);
  const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(lerp(x, b[i], t))).join()})`,
    HAZE = [203, 207, 208],
    INK = '#0d0d0e',
    PAPER = '#f6f4ec',
    RED = '#c8202a',
    GREEN = '#00a34f',
    AMBER = '#f8c300';
  const text = (
    s: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'left',
    weight = 700,
  ) => {
    g.font = `${weight} ${size}px 'Six Text', Helvetica, Arial, sans-serif`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(s, x, y);
  };
  let L: Lens;
  const px = (q: Vec3) =>
    [W / 2 + ((q[0] / (q[2] * TAN * WIDE)) * W) / 2, H / 2 - ((q[1] / (q[2] * TAN)) * H) / 2] as const;
  /** a flat shape in the world, cut off where it passes behind the lens */
  const face = (P: Vec3[], fill: string) => {
    const Q = P.map(p => into(L, p)),
      C: Vec3[] = [];
    Q.forEach((a, i) => {
      const b = Q[(i + 1) % Q.length];
      if (a[2] > 0.4) C.push(a);
      if (a[2] > 0.4 !== b[2] > 0.4) {
        const t = (0.4 - a[2]) / (b[2] - a[2]);
        C.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), 0.4]);
      }
    });
    if (C.length < 3) return;
    g.beginPath();
    C.forEach((q, i) => {
      const [x, y] = px(q);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  /** an upright box; only the sides that can be seen, with a line at every third floor when it is close */
  const block = (
    c: Vec3,
    ax: number,
    az: number,
    ex: number,
    ez: number,
    h: number,
    paint: (light: number) => string,
    floors = false,
  ) => {
    for (const [nx, nz, tx, tz, n, t] of [
      [ax, az, -az, ax, ex, ez],
      [-ax, -az, az, -ax, ex, ez],
      [-az, ax, -ax, -az, ez, ex],
      [az, -ax, ax, az, ez, ex],
    ]) {
      const x = c[0] + nx * n,
        z = c[2] + nz * n;
      if ((L.eye[0] - x) * nx + (L.eye[2] - z) * nz <= 0) continue;
      const P = (s: number, y: number): Vec3 => [x + tx * t * s, c[1] + y, z + tz * t * s];
      face([P(-1, 0), P(1, 0), P(1, h), P(-1, h)], paint(0.5 + 0.5 * (nx * 0.55 - nz * 0.83)));
      if (floors)
        for (let y = 12; y < Math.min(h, 90); y += 12)
          face([P(-1, y), P(1, y), P(1, y + 0.5), P(-1, y + 0.5)], 'rgba(30,34,38,.16)');
    }
  };
  const draw = () => {
    const S = now(),
      c = m.ctx.player;
    L = S.L;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    const flat = Math.hypot(L.f[0], L.f[2]),
      ground = c.pos[1],
      hz = px(into(L, [L.eye[0] + (L.f[0] / flat) * 3000, ground, L.eye[2] + (L.f[2] / flat) * 3000]))[1],
      sky = g.createLinearGradient(0, hz - H, 0, hz);
    sky.addColorStop(0, '#8f999f');
    sky.addColorStop(1, '#d9dbd9');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#a6aaaa';
    g.fillRect(0, hz, W, H);
    // the road behind the van
    const at = (s: number, right: number): Vec3 => {
        const q = S.way.at(Math.max(0, s)),
          over = Math.min(0, s),
          y = q.yaw;
        return [
          q.pos[0] + Math.cos(y) * right - Math.sin(y) * over,
          q.pos[1],
          q.pos[2] - Math.sin(y) * right - Math.cos(y) * over,
        ];
      },
      s0 = S.van.driver.s - 2;
    for (let s = s0 - 300; s < s0; s += 12) {
      face([at(s, -8), at(s, 4.8), at(s + 12.2, 4.8), at(s + 12.2, -8)], '#62676b');
      face([at(s, -1.75), at(s, -1.5), at(s + 5, -1.5), at(s + 5, -1.75)], '#d8b64a');
    }
    const all: [number, () => void][] = [],
      far = (x: number, z: number) => Math.hypot(x - L.eye[0], z - L.eye[2]);
    if (B)
      for (const i of near) {
        const x = B.cx[i],
          z = B.cz[i],
          R = Math.hypot(B.ex[i], B.ez[i]),
          q = into(L, [x, L.eye[1], z]);
        if (q[2] < -R || q[2] > 800 || Math.abs(q[0]) > Math.max(0, q[2]) * TAN * WIDE + R * 1.7) continue;
        const dx = L.eye[0] - x,
          dz = L.eye[2] - z,
          a = B.ax[i],
          b = B.az[i],
          d = Math.hypot(
            Math.max(0, Math.abs(dx * a + dz * b) - B.ex[i]),
            Math.max(0, Math.abs(dz * a - dx * b) - B.ez[i]),
          );
        all.push([
          d,
          () => {
            const v = 1 - Math.exp(-d / 330);
            block(
              [x, B.base[i] - 3, z],
              a,
              b,
              B.ex[i],
              B.ez[i],
              B.height[i] + 3,
              l => mix([lerp(96, 168, l), lerp(101, 172, l), lerp(106, 174, l)], HAZE, v),
              d < 130,
            );
          },
        ]);
      }
    all.push([
      far(POD[0], POD[2]),
      () => {
        const P = SPIRE.map(([h, r]) => [r, h] as const),
          edge = (s: number) =>
            P.map(([r, h]): Vec3 => [POD[0] + L.r[0] * r * s, POD[1] - 345 + h, POD[2] + L.r[2] * r * s]);
        face([...edge(1), ...edge(-1).reverse()], '#fbfbf7');
      },
    ]);
    for (const t of S.kings.cars)
      for (const [a, b] of t.actor.spans) {
        const F = t.path.at(t.s - a),
          G = t.path.at(t.s - b),
          x = (F[0] + G[0]) / 2,
          z = (F[2] + G[2]) / 2,
          n = v3.norm([F[0] - G[0], 0, F[2] - G[2]]),
          h = (b - a) / 2 - 0.1;
        all.push([
          far(x, z),
          () => {
            block([x, F[1] + 0.3, z], n[0], n[2], h, 1.27, 3.3, l => mix([150, 18, 26], [226, 40, 48], l));
            block([x, F[1] + 1.5, z], n[0], n[2], h - 0.25, 1.29, 1, () => '#262b31');
          },
        ]);
      }
    for (const e of S.extras)
      all.push([
        far(e.pos[0], e.pos[2]),
        () => {
          const n = [-Math.sin(e.yaw), -Math.cos(e.yaw)];
          block([e.pos[0], e.pos[1] + 0.25, e.pos[2]], n[0], n[1], 2.3, 0.88, 0.7, l =>
            mix([176, 130, 20], [240, 188, 40], l),
          );
          block([e.pos[0], e.pos[1] + 0.95, e.pos[2]], n[0], n[1], 1.1, 0.72, 0.45, () => '#3a3e42');
        },
      ]);
    all.sort((a, b) => b[0] - a[0]).forEach(a => a[1]());
    // the star of the film
    const at3 = (x: number, y: number, z: number): Vec3 => v3.add(c.pos, quat.rot(c.quat, [x, y, z]));
    face([at3(-1.1, 0.01, 2.4), at3(1.1, 0.01, 2.4), at3(1.1, 0.01, -2.4), at3(-1.1, 0.01, -2.4)], 'rgba(20,22,24,.5)');
    for (let i = 0; i + 1 < BODY.length; i++) {
      const [z, w, b, r] = BODY[i],
        [z1, w1, b1, r1] = BODY[i + 1],
        glass = z <= 1.35 && z1 >= -1.1;
      for (const s of [-1, 1]) {
        face([at3(s * w, 0.2, z), at3(s * w1, 0.2, z1), at3(s * w1, b1, z1), at3(s * w, b, z)], '#c3c6c4');
        face(
          [at3(s * w, b, z), at3(s * w1, b1, z1), at3(s * w1 * 0.7, r1, z1), at3(s * w * 0.7, r, z)],
          glass ? '#23282d' : '#d2d5d2',
        );
      }
      face(
        [at3(-w * 0.7, r, z), at3(w * 0.7, r, z), at3(w1 * 0.7, r1, z1), at3(-w1 * 0.7, r1, z1)],
        glass && z < 0.5 ? '#1d2126' : '#ebecea',
      );
    }
    face([at3(-0.55, 0.2, -2.29), at3(0.55, 0.2, -2.29), at3(0.55, 0.5, -2.29), at3(-0.55, 0.5, -2.29)], '#3a3f44');
    for (const s of [-1, 1])
      face(
        [at3(s * 0.5, 0.52, -2.24), at3(s * 0.8, 0.58, -1.95), at3(s * 0.82, 0.66, -1.95), at3(s * 0.5, 0.6, -2.2)],
        '#ffffff',
      );
    // what a monitor says about itself
    const rec = S.rolling,
      blink = m.ctx.time % 1 < 0.6;
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 1;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const X = W / 2 + x * W * 0.45,
        Y = H / 2 + y * H * 0.44;
      g.beginPath();
      g.moveTo(X - x * 14, Y);
      g.lineTo(X, Y);
      g.lineTo(X, Y - y * 14);
      g.stroke();
    }
    const mark = (q: Vec3, r: number, s: string) => {
      const [x, y] = px(q),
        X = clamp(x, r + 4, W - r - 4),
        Y = clamp(y, r + 22, H - r - 30);
      g.strokeStyle = RED;
      g.lineWidth = 2.5;
      g.strokeRect(X - r, Y - r, 2 * r, 2 * r);
      g.fillStyle = RED;
      g.fillRect(X - r - 1.2, Y + r, 2 * r + 2.4, 13);
      text(s, X, Y + r + 10, 9.5, '#fff', 'center');
    };
    if (S.tower && S.action) mark(into(L, POD), 17, 'TOWER');
    g.fillStyle = 'rgba(10,11,12,.6)';
    g.fillRect(0, 0, W, 21);
    if (rec && blink) {
      g.beginPath();
      g.arc(13, 10.5, 4.5, 0, 7);
      g.fillStyle = '#ff3a34';
      g.fill();
    }
    text(rec ? 'REC' : S.cut ? 'CUT' : 'STBY', 22, 15, 12.5, rec ? '#ffb7b0' : '#c9ccca');
    text(`${TAKES[S.k].road}  TAKE ${S.k + 1}`, W / 2, 15, 12.5, PAPER, 'center');
    text(mmss(S.left), W - 9, 15, 12.5, PAPER, 'right');
    const free = S.action || S.clear(1.5),
      [say, back] = S.cut
        ? [`${Math.round(S.good)} usable seconds`, INK]
        : !S.action
          ? free
            ? ['King is clear. Go when you like', GREEN]
            : ['A 504 will be at King. Wait', '#b57700']
          : !rec
            ? ['The camera rolls on the straight', INK]
            : S.why
              ? [S.why, RED]
              : ['GOOD', GREEN];
    g.fillStyle = back;
    g.globalAlpha = back === INK ? 0.75 : 1;
    g.fillRect(0, H - 24, W, 24);
    g.globalAlpha = 1;
    text(say, W / 2, H - 7, 14, '#fff', 'center');
    g.restore();
    // King Street in the next forty seconds: a red bar is a streetcar, the other one is you
    g.fillStyle = INK;
    g.fillRect(0, H, W, LINE);
    const X = (s: number) => 44 + (clamp(s, 0, 40) * (W - 52)) / 40,
      strip = (y: number, a: number, b: number, color: string) => {
        if (b > 0 && a < 40) {
          g.fillStyle = color;
          g.fillRect(X(a), y, Math.max(2, X(b) - X(a)), 14);
        }
      };
    for (let s = 0; s <= 40; s += 10) {
      g.fillStyle = 'rgba(255,255,255,.22)';
      g.fillRect(X(s), H + 6, 1, 38);
    }
    text('504', 9, H + 20, 12, PAPER);
    text('YOU', 9, H + 39, 12, PAPER);
    for (const [a, b] of S.kings.passes()) strip(H + 9, a, b, RED);
    if (S.eta > 0) strip(H + 28, S.eta, S.eta + 6, S.clear(0) ? GREEN : AMBER);
  };
  let t = 0;
  m.onUpdate(dt => {
    if ((t -= dt) < 0) {
      t = 1 / 15;
      draw();
    }
  });
  return el;
}

// ---------------------------------------------------------------- what the truck had
/** A clapperboard on a stand. `yaw`: the way somebody looks who reads it. */
function slate(
  m: Owner,
  pos: Vec3,
  yaw: number,
  rows: () => [string, string, boolean?][],
): { clap(open: number): void; face: Board } {
  const q = quat.fromYaw(yaw),
    stick = copies(m, 'slate-stick', 2, b => {
      b.box([0.18, 0, -0.006], [0.18, 0.018, 0.006], DULL, rgb(0x101112));
      for (let i = -1; i < 9; i++)
        if (i % 2) {
          const v = (
            [
              [0, -1],
              [1, -1],
              [1.5, 1],
              [0.5, 1],
            ] as const
          ).map(([x, y]) =>
            b.vert([clamp((i + x) * 0.045, 0, 0.36), y * 0.018, 0.0005], [0, 0, 1], [0, 0], DULL, rgb(0xf2f0e8)),
          );
          b.quad(v[0], v[1], v[2], v[3]);
        }
    });
  const foot = m.ctx.city.ground(pos[0], pos[2], pos[1]).y,
    at = (x: number, y: number, z = 0): Vec3 => v3.add(pos, quat.rot(q, [x, y, z]));
  things(
    m,
    'slate-stand',
    b => {
      b.cylinder([0, 0, -0.02], 0.012, 0.012, 1, 10, STEEL, rgb(0xa4a7a9));
      for (let i = 0; i < 3; i++)
        bar(
          b,
          [0, 0.3, -0.02],
          [Math.cos(i * 2.1) * 0.3, 0.01, Math.sin(i * 2.1) * 0.3],
          0.008,
          0.008,
          STEEL,
          rgb(0xa4a7a9),
        );
      b.box([0, 1.13, -0.012], [0.18, 0.135, 0.007], DULL, rgb(0x141516));
    },
    [{ pos: [pos[0], foot, pos[2]], yaw, size: (pos[1] - foot) / 1.13 }],
  );
  const face = board(m, {
    pos,
    yaw,
    w: 0.36,
    h: 0.27,
    draw(c, W, H) {
      c.fillStyle = '#131415';
      c.fillRect(0, 0, W, H);
      c.strokeStyle = '#e9e6dc';
      c.lineWidth = 0.18;
      c.fillStyle = '#f1eee4';
      rows().forEach(([a, b, gone], i) => {
        const y = 0.6 + i * 4.35;
        c.strokeRect(0.7, y, W - 1.4, 4.1);
        c.font = '1.25px Helvetica, Arial, sans-serif';
        c.fillText(a, 1.2, y + 1.6);
        c.font = "3px 'Marker Felt', 'Comic Sans MS', Helvetica";
        const x = 8.6;
        c.fillText(b, x, y + 3.15, W - 10.4);
        if (gone) {
          c.lineWidth = 0.4;
          c.beginPath();
          c.moveTo(x - 0.4, y + 2.4);
          c.lineTo(x + Math.min(W - 10, c.measureText(b).width) + 0.4, y + 1.8);
          c.stroke();
          c.lineWidth = 0.18;
        }
      });
    },
  });
  const clap = (open: number) => {
    stick.put(0, at(-0.18, 0.153, 0.004), q);
    stick.put(1, at(-0.18, 0.19, 0.004), quat.mul(q, quat.axis([0, 0, 1], open * 0.42)));
  };
  clap(1);
  return { clap, face };
}

/** Four poles and a black roof, and under it everybody who is waiting for somebody else. `back`: the name on the
 *  chair. */
function village(m: Owner, f: Frame, people = true) {
  const yaw = facing(f),
    put = (back: number, ahead: number) => side(f, back, ahead);
  things(
    m,
    'canopy',
    b => {
      const H = 2.2,
        W = 1.45,
        o: Skin = { mat: of('cloth', 0.9, 0.08), color: rgb(0x202327) };
      for (const x of [-W, W])
        for (const z of [-W, W]) b.box([x, H / 2, z], [0.019, H / 2, 0.019], STEEL, rgb(0x9b9ea1));
      for (let k = 0; k < 4; k++) {
        const c = Math.cos((k * Math.PI) / 2),
          s = Math.sin((k * Math.PI) / 2),
          at = (x: number, y: number, z: number): Vec3 => [x * c + z * s, y, z * c - x * s];
        sheet(
          b,
          10,
          6,
          (u, v) => {
            const w = (W + 0.05) * (1 - v);
            return at((u * 2 - 1) * w, H + 0.8 * v ** 0.9 - 0.07 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), w);
          },
          o,
        );
        sheet(
          b,
          12,
          1,
          (u, v) =>
            at(
              (u * 2 - 1) * (W + 0.05),
              H - 0.24 * (1 - v) + 0.012 * Math.sin(u * 23) * (1 - v),
              W + 0.05 + 0.012 * Math.sin(u * 17) * (1 - v),
            ),
          o,
        );
      }
    },
    [{ pos: put(2.3, 9.4), yaw: f.yaw }],
  );
  things(
    m,
    'video-village',
    b => {
      // two monitors with hoods, a kettle of coffee, somebody's call sheet
      table(b, 0.8, 0.36, 0.76, DULL, 0x2a2c2f);
      for (const x of [-0.36, 0.34]) {
        b.box([x, 1.0, -0.06], [0.29, 0.19, 0.022], DULL, rgb(0x121314));
        b.box([x, 1.0, -0.04], [0.265, 0.165, 0.004], of('glow', 0.3, 0.045), rgb(x < 0 ? 0xb9c6cf : 0xa9b7c4));
        for (const s of [-1, 1]) b.box([x + s * 0.29, 1.0, 0.06], [0.003, 0.19, 0.11], DULL, rgb(0x0c0d0e));
        b.box([x, 1.19, 0.06], [0.29, 0.003, 0.11], DULL, rgb(0x0c0d0e));
        b.box([x, 0.79, -0.06], [0.09, 0.02, 0.07], DULL, rgb(0x1a1b1d));
      }
      lathe(
        b,
        [0.7, 0.76, 0.14],
        [
          [0, 0.07],
          [0.2, 0.066],
          [0.24, 0.05],
          [0.25, 0.02],
          [0.26, 0],
        ],
        { mat: STEEL, color: rgb(0xb9bcbe), seg: 20 },
      );
      b.box([-0.02, 0.763, 0.2], [0.11, 0.002, 0.15], of('paper', 0.9), rgb(0xe9e6db));
    },
    [{ pos: put(2.6, 9.9), yaw: f.yaw + Math.PI / 2 + 0.05 }],
    [0.8, 0.5, 0.36],
  );
  things(
    m,
    'directors-chair',
    b => {
      const wood = of('plain', 0.45),
        k = rgb(0x1b1917),
        cloth: Skin = { mat: of('cloth', 0.9, 0.15), color: rgb(0x24272b) };
      for (const x of [-0.27, 0.27]) {
        bar(b, [x, 0.03, -0.23], [x, 0.03, 0.23], 0.016, 0.02, wood, k);
        bar(b, [x, 0.65, -0.24], [x, 0.65, 0.22], 0.026, 0.012, wood, k);
        bar(b, [x, 0.44, -0.21], [x, 0.65, -0.21], 0.014, 0.018, wood, k);
        bar(b, [x, 0.44, 0.2], [x, 1.0, 0.23], 0.014, 0.018, wood, k);
      }
      for (const z of [-0.2, 0.2])
        for (const s of [-1, 1]) bar(b, [s * 0.27, 0.05, z], [-s * 0.27, 0.45, z], 0.012, 0.018, wood, k);
      sheet(b, 8, 4, (u, v) => [(u * 2 - 1) * 0.27, 0.46 - 0.035 * Math.sin(u * Math.PI), lerp(0.21, -0.21, v)], cloth);
      sheet(b, 8, 2, (u, v) => [(u * 2 - 1) * 0.27, lerp(0.8, 0.99, v), 0.225 + 0.025 * Math.sin(u * Math.PI)], cloth);
    },
    [{ pos: put(2.15, 7.2), yaw: f.yaw + Math.PI - 0.1 }],
  );
  const c = v3.add(put(2.15, 7.2), [0, 0.895, 0]),
    y = f.yaw - 0.1;
  board(m, {
    pos: [c[0] + Math.sin(y) * -0.262, c[1], c[2] + Math.cos(y) * -0.262],
    yaw: y + Math.PI,
    w: 0.46,
    h: 0.15,
    draw(g, W, H) {
      g.fillStyle = '#24272b';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#f0ede2';
      g.textAlign = 'center';
      g.font = 'bold 6.4px Helvetica, Arial, sans-serif';
      g.fillText('B. FENWICK', W / 2, 7.4, W * 0.9);
      g.font = '3.6px Helvetica, Arial, sans-serif';
      g.fillText('DIRECTOR', W / 2, 12.3);
    },
  });
  // a big lamp through a sheet, because the sun is not in the budget
  things(
    m,
    'silk',
    b => {
      for (const s of [-1, 1]) {
        bar(b, [s * 1.18, 0, 0], [s * 1.18, 2.7, 0], 0.017, 0.017, STEEL, rgb(0x9b9ea1));
        for (let i = 0; i < 3; i++)
          bar(
            b,
            [s * 1.18, 0.5, 0],
            [s * 1.18 + Math.cos(i * 2.1) * 0.45, 0.01, Math.sin(i * 2.1) * 0.45],
            0.01,
            0.01,
            STEEL,
            rgb(0x9b9ea1),
          );
        pillow(b, [s * 1.18, 0.1, 0.12], [0.16, 0.06, 0.1], 0.05, 0.02, {
          mat: of('cloth', 0.9),
          color: rgb(0x25282b),
          n: 3,
        });
      }
      const H = (u: number, v: number): Vec3 => [
        (u * 2 - 1) * 1.1,
        0.55 + v * 2.1,
        0.03 * Math.sin(u * 9) * Math.sin(v * 7),
      ];
      sheet(b, 14, 14, H, {
        mat: of('glow', 0.8, 0.12),
        color: (u, v) => {
          const k = 1 - 0.62 * smoothstep(0, 0.75, Math.hypot(u - 0.5, v - 0.42));
          return rgb((Math.round(255 * k) << 16) | (Math.round(243 * k) << 8) | Math.round(223 * k));
        },
      });
      for (const [x, y, w, h] of [
        [0, 0.55, 1.12, 0.016],
        [0, 2.65, 1.12, 0.016],
        [-1.11, 1.6, 0.016, 1.06],
        [1.11, 1.6, 0.016, 1.06],
      ])
        b.box([x, y, 0], [w, h, 0.016], STEEL, rgb(0x9b9ea1));
    },
    [{ pos: put(1.5, 13.4), yaw: yaw + 0.5 }],
    [1.2, 1.3, 0.3],
  );
  lamp(m, above(f, f.width / 2 + 0.7, 12.9, 1.9), 1500, [1, 0.93, 0.82], 17);
  things(
    m,
    'flight-cases',
    b => {
      for (const [x, y, z, w, h, d] of [
        [0, 0.3, 0, 0.45, 0.28, 0.3],
        [0.02, 0.8, 0.02, 0.4, 0.2, 0.28],
        [0.95, 0.24, 0.04, 0.36, 0.22, 0.28],
      ]) {
        b.box([x, y, z], [w, h, d], of('plain', 0.7), rgb(0x1c1d1f));
        for (const s of [-1, 1])
          for (const e of [-1, 1]) {
            b.box([x + s * w, y, z + e * d], [0.012, h + 0.004, 0.012], STEEL, rgb(0xb5b8ba));
            b.box([x, y + s * h, z + e * d], [w + 0.004, 0.012, 0.012], STEEL, rgb(0xb5b8ba));
          }
      }
    },
    [{ pos: put(3.6, 5.4), yaw }],
    [0.7, 0.5, 0.3],
  );
  dress(
    m,
    [3, 6, 9, 12, 15].map((a): Thing => ({ type: 'cone', pos: put(-0.35, a) })),
  );
  if (!people) return;
  person(m, put(1.9, 10.3), f.yaw - 0.9, { look: 'student' });
  person(m, put(2.9, 8.7), f.yaw - 0.2, { look: 'office' });
  person(m, put(3.1, 6.5), f.yaw + 2.6, { look: 'worker' });
  person(m, put(1.2, 14.9), yaw + 0.6, { look: 'worker' });
}

/** the two who talk to you, on the curb ahead of the car, turned to its window */
const cast = (m: Owner, f: Frame, ahead: number) => {
  const at = (back: number, d: number, turn: number) => {
    const p = side(f, back, d);
    return [p, headingTo(p, side(f, -1.8, 0)) + turn] as const;
  };
  reader(m, ...at(0.55, ahead, 0), 'office', 38, 0);
  person(m, ...at(0.75, ahead + 1.5, 0.12), { look: 'realtor' });
};

/** Iron railings, two green globes and a stair that is paint on plywood. From the other side: props. */
const entrance = (b: MeshBuilder) => {
  const green = rgb(0x1d4a34),
    iron = of('plain', 0.45, 0.4);
  for (let i = 0; i < 9; i++)
    b.box(
      [-1.5 + i * 0.36, 0.012 + 0.0005 * i, 0],
      [0.18, 0.01, 0.58],
      DULL,
      rgb([0x8d8f8c, 0x72746f, 0x5b5d59, 0x474946, 0x353736, 0x272928, 0x1b1c1c, 0x121313, 0x0b0b0b][i]),
    );
  for (let i = 0; i < 9; i++) b.box([-1.68 + i * 0.36, 0.026, 0], [0.018, 0.004, 0.58], DULL, rgb(0xb9b6a6));
  for (const [a, c] of [
    [
      [-1.7, 0.66],
      [1.8, 0.66],
    ],
    [
      [-1.7, -0.66],
      [1.8, -0.66],
    ],
    [
      [1.8, -0.66],
      [1.8, 0.66],
    ],
  ] as const) {
    for (const y of [0.16, 0.96]) bar(b, [a[0], y, a[1]], [c[0], y, c[1]], 0.02, 0.02, iron, green);
    const n = Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.14);
    for (let i = 0; i <= n; i++)
      b.box([lerp(a[0], c[0], i / n), 0.5, lerp(a[1], c[1], i / n)], [0.009, 0.46, 0.009], iron, green);
  }
  for (const z of [-0.66, 0.66]) {
    b.cylinder([-1.72, 0, z], 0.055, 0.045, 2.35, 14, iron, green);
    lathe(
      b,
      [-1.72, 2.35, z],
      [
        [0, 0.05],
        [0.03, 0.12],
        [0.1, 0.165],
        [0.17, 0.18],
      ],
      { mat: of('glow', 0.4, 0.11), color: rgb(0x55d07c), seg: 20 },
    );
    lathe(
      b,
      [-1.72, 2.52, z],
      [
        [0, 0.18],
        [0.08, 0.165],
        [0.14, 0.12],
        [0.18, 0],
      ],
      { mat: of('glow', 0.4, 0.16), color: rgb(0xf4f2df), seg: 20 },
    );
  }
  bar(b, [-1.72, 2.2, -0.66], [-1.72, 2.2, 0.66], 0.03, 0.03, iron, green);
  const pine = of('paper', 0.8, 0.5),
    w = rgb(0xc9a876);
  for (const z of [-0.5, 0.5]) {
    bar(b, [1.84, 0.95, z], [2.75, 0.03, z], 0.02, 0.045, pine, w);
    bar(b, [1.84, 0.03, z], [2.8, 0.03, z], 0.02, 0.045, pine, w);
    pillow(b, [2.6, 0.12, z], [0.17, 0.07, 0.24], 0.06, 0.02, { mat: of('cloth', 0.95), color: rgb(0x8d8a7c), n: 3 });
  }
};

/** orange and white, two and a half metres, in the way: the one thing every film about New York has */
const chimney = (b: MeshBuilder) => {
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0.46],
      [0.05, 0.46],
      [0.14, 0.3],
    ],
    { mat: DULL, color: rgb(0x3a3c3e), seg: 26 },
  );
  for (let i = 0; i < 8; i++)
    lathe(
      b,
      [0, 0.14 + i * 0.29, 0],
      [
        [0, 0.285],
        [0.285, 0.285],
        [0.29, 0.292],
      ],
      { mat: of('plain', 0.5), color: rgb(i % 2 ? 0xe8e5dc : 0xe0561b), seg: 26 },
    );
  lathe(
    b,
    [0, 2.4, 0],
    [
      [0, 0.292],
      [0.001, 0.24],
      [-0.4, 0.23],
    ],
    { mat: DULL, color: rgb(0x191a1b), seg: 26 },
  );
};

/** A street sign the way they have it there: `look` = the way somebody drives who reads it. */
const signpost = (m: Owner, pos: Vec3, look: number, name: () => string) =>
  board(m, {
    pos: [pos[0], pos[1] + 3.05, pos[2]],
    yaw: look,
    w: 1.02,
    h: 0.24,
    post: true,
    draw(c, W, H) {
      c.fillStyle = '#0b6b3a';
      c.fillRect(0, 0, W, H);
      c.strokeStyle = '#f4f3ea';
      c.lineWidth = 0.7;
      c.strokeRect(1.1, 1.1, W - 2.2, H - 2.2);
      c.fillStyle = '#f7f6ee';
      c.textAlign = 'center';
      c.font = "bold 16.5px 'Arial Narrow', Helvetica, Arial, sans-serif";
      c.fillText(name(), W / 2, 17.8, W - 8);
    },
  });

/** A big fan on wheels, and what it moves. Local -Z is where the wind goes. */
function fans(m: MissionRun, at: { pos: Vec3; yaw: number }[]) {
  const Y = 1.28,
    R = 0.74;
  things(
    m,
    'wind-machine',
    b => {
      const o: Skin = { mat: of('plain', 0.4, 0.5), color: rgb(0xd8b21c) };
      patch(
        b,
        40,
        10,
        (u, v) => {
          const a = u * 2 * Math.PI,
            c = v * 2 * Math.PI,
            r = R + 0.045 * Math.cos(c);
          return [Math.cos(a) * r, Y + Math.sin(a) * r, 0.16 * Math.sin(c)];
        },
        o,
      );
      for (const z of [-0.17, 0.17]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 2 * Math.PI;
          bar(
            b,
            [Math.cos(a) * 0.09, Y + Math.sin(a) * 0.09, z],
            [Math.cos(a) * R, Y + Math.sin(a) * R, z * 0.7],
            0.004,
            0.004,
            STEEL,
            rgb(0xb0b3b5),
          );
        }
      }
      b.box([0, Y, 0.1], [0.1, 0.1, 0.13], DULL, rgb(0x2a2c2e));
      for (const s of [-1, 1]) {
        bar(b, [s * 0.76, Y, 0], [s * 0.5, 0.1, 0.35], 0.022, 0.022, STEEL, rgb(0x8d9093));
        bar(b, [s * 0.76, Y, 0], [s * 0.5, 0.1, -0.35], 0.022, 0.022, STEEL, rgb(0x8d9093));
        bar(b, [s * 0.5, 0.1, -0.4], [s * 0.5, 0.1, 0.4], 0.025, 0.025, STEEL, rgb(0x8d9093));
      }
    },
    at,
    [0.75, 0.9, 0.35],
  );
  const blades = copies(m, 'wind-blades', at.length, b => {
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      sheet(
        b,
        2,
        5,
        (u, v) => {
          const r = lerp(0.09, R - 0.07, v),
            w = (u - 0.5) * lerp(0.1, 0.22, v),
            tw = lerp(0.9, 0.45, v);
          return [
            Math.cos(a) * r - Math.sin(a) * w * Math.cos(tw),
            Math.sin(a) * r + Math.cos(a) * w * Math.cos(tw),
            w * Math.sin(tw),
          ];
        },
        { mat: DULL, color: rgb(0x2e3134) },
      );
    }
  });
  let t = 0;
  // sheets of newspaper: they come out of the side streets, cross the road in jumps and are used again further on
  const N = 34,
    r = seeded(12),
    paper = copies(m, 'newspaper', N, b =>
      sheet(
        b,
        6,
        5,
        (u, v) => [(u - 0.5) * 0.4, 0.05 * Math.sin(u * 4 + v * 2.5) + 0.02 * Math.cos(v * 7), (v - 0.5) * 0.56],
        {
          mat: of('paper', 0.95),
          color: (u, v) => rgb(Math.floor(v * 26) % 2 && Math.abs(u - 0.5) > 0.03 ? 0xaeaba2 : 0xdedbd0),
        },
      ),
    ),
    P = Array.from({ length: N }, () => ({
      p: [0, -90, 0] as Vec3,
      v: [0, 0, 0] as Vec3,
      a: r() * 6.3,
      w: 2 + r() * 5,
      floor: 0,
    }));
  m.onUpdate(dt => {
    t += dt;
    at.forEach((f, i) =>
      blades.put(i, v3.add(f.pos, [0, Y, 0]), quat.mul(quat.fromYaw(f.yaw), quat.axis([0, 0, 1], t * 19 + i))),
    );
    const c = m.ctx.player,
      fx = -Math.sin(c.yaw),
      fz = -Math.cos(c.yaw),
      blow = 4 + 11 * gust(t);
    P.forEach((s, i) => {
      const dx = s.p[0] - c.pos[0],
        dz = s.p[2] - c.pos[2],
        ahead = dx * fx + dz * fz;
      if (ahead < -14 || Math.hypot(dx, dz) > 85) {
        const a = 8 + r() * 62,
          right = 4 + r() * 7,
          x = c.pos[0] + fx * a - fz * right,
          z = c.pos[2] + fz * a + fx * right;
        s.floor = m.ctx.city.ground(x, z, c.pos[1]).y;
        s.p = [x, s.floor + r() * 1.8, z];
        s.v = [0, 0, 0];
      }
      const low = s.p[1] < s.floor + 0.06,
        k = 1 - Math.exp(-(low ? 0.8 : 2.2) * dt),
        up = low ? (r() < dt * 2.2 * (blow / 9) ? 2 + r() * 2.6 : 0) : s.v[1] - 2.4 * dt;
      s.v = [
        s.v[0] + (fz * blow * 0.8 - fx * blow * 0.45 - s.v[0]) * k,
        clamp(up, -1.5, 5),
        s.v[2] + (-fx * blow * 0.8 - fz * blow * 0.45 - s.v[2]) * k,
      ];
      s.p = v3.mad(s.p, s.v, dt);
      if (s.p[1] < s.floor + 0.03) s.p[1] = s.floor + 0.03;
      s.a += s.w * dt * (low ? 0.15 : 1) * (blow / 7);
      paper.put(i, s.p, low ? quat.fromYaw(s.a * 0.3) : quat.mul(quat.fromYaw(s.a * 0.4), quat.axis([1, 0, 0.3], s.a)));
    });
  });
}

/** Bay Street from Queen to Front, dressed as somewhere else. `z` runs south; everything stays out of the inner
 *  lanes. */
function bay(m: MissionRun, W: MissionCourse, k: number): { pos: Vec3; yaw: number }[] {
  const at = (z: number) => {
      const p = W.at(W.near([-14, 9, z]));
      return street(m, p.pos, p.yaw);
    },
    cabs = [
      [1, 99],
      [1, 138],
      [-1, 112],
      [1, 197],
      [-1, 205],
      [1, 243],
      [1, 322],
      [-1, 334],
      [1, 396],
      [-1, 402],
      [1, 470],
      [-1, 482],
      [1, 548],
      [-1, 556],
      [-1, 628],
    ].map(([s, z]) => {
      const f = at(z);
      return { pos: f.put(s * (f.width / 2 - 1.1), 0), yaw: s > 0 ? f.yaw : f.yaw + Math.PI };
    });
  const block = (z: number, from: number, to: number, first: boolean) =>
    scene(
      m,
      at(z).pos,
      s => {
        cabs.forEach((c, i) => {
          const q = Math.abs(c.pos[2]);
          if (q >= from && q < to)
            parked(
              s,
              i % 5 === 3
                ? { kind: 'suv_large', seed: i, color: 0x0e0f11, ...c }
                : { kind: 'taxi', seed: i, color: 0xf4b40c, ...c },
            );
        });
        const r = seeded(k * 31 + z),
          set: Thing[] = [];
        // thirty bags of it, and in the second take nobody can find one
        if (k !== 1)
          for (const [e, y] of [
            [1, 108],
            [-1, 96],
            [1, 150],
            [-1, 146],
            [1, 213],
            [-1, 228],
            [1, 262],
            [1, 308],
            [-1, 316],
            [-1, 372],
            [1, 410],
            [1, 456],
            [-1, 505],
            [1, 562],
            [-1, 600],
            [1, 655],
          ])
            if (y >= from && y < to) {
              const f = at(y);
              for (let i = 0; i < 4; i++)
                set.push({
                  type: 'bags',
                  pos: f.put(e * (f.width / 2 + 0.35 + r() * 0.8), (i - 1.5) * 0.85 + r() * 0.4),
                  yaw: r() * 6.3,
                });
            }
        for (const [type, e, y, back] of [
          ['news_box', 1, 120, 0.5],
          ['news_box', 1, 121, 0.5],
          ['phone_booth', 1, 131, 0.9],
          ['hotdog_cart', 1, 190, 1.2],
          ['news_box', -1, 250, 0.5],
          ['phone_booth', -1, 390, 0.9],
          ['hotdog_cart', 1, 484, 1.2],
          ['news_box', 1, 556, 0.5],
          ['news_box', 1, 557, 0.5],
        ] as const)
          if (y >= from && y < to) {
            const f = at(y);
            set.push({ type, pos: f.put(e * (f.width / 2 + back), 0), yaw: e > 0 ? facing(f) : reads(f) });
          }
        dress(s, set);
        const smoke = [126, 226, 364, 574]
          .filter(y => y >= from && y < to)
          .map(y => ({ pos: at(y).put(at(y).width / 2 - 1.3, 0) }));
        if (smoke.length) things(s, 'steam-chimney', chimney, smoke, [0.3, 1.2, 0.3]);
        for (const c of smoke) s.cleanup(m.ctx.fx.steam(v3.add(c.pos, [0, 2.45, 0]), 1.6));
        if (first) {
          const f = at(172),
            g = at(286);
          signpost(s, side(f, 0.6, 0), f.yaw, () => TAKES[k].road);
          things(
            s,
            'subway-entrance',
            entrance,
            [{ pos: side(g, 1.5, 22), yaw: f.yaw + Math.PI / 2 }],
            [1.7, 0.5, 0.66],
          );
          board(s, {
            pos: above(g, g.width / 2 + 1.5, 20.2, 2.42),
            yaw: g.yaw,
            w: 1.24,
            h: 0.3,
            draw(c, w, h) {
              c.fillStyle = '#101112';
              c.fillRect(0, 0, w, h);
              c.fillStyle = '#f5f4ec';
              c.fillRect(0, 2, w, 0.8);
              c.textAlign = 'center';
              c.font = 'bold 13px Helvetica, Arial, sans-serif';
              c.fillText(TAKES[k].road, w / 2, 16.5, w * 0.9);
              c.font = '6.5px Helvetica, Arial, sans-serif';
              c.fillText('SUBWAY (NOT IN SERVICE)', w / 2, 25.5, w * 0.9);
            },
          });
        } else {
          const f = at(446);
          signpost(s, side(f, 0.6, 0), f.yaw, () => TAKES[k].road);
          for (const e of [-1, 1]) {
            dress(
              s,
              [-1.2, 1.2].map((a): Thing => ({
                type: 'crowd_barrier',
                pos: f.put(e * (f.width / 2 + 0.5), a + 12),
                yaw: f.yaw + Math.PI / 2,
              })),
            );
            crowd(s, f.put(e * (f.width / 2 + 2.2), 12), 2.2, 7);
          }
        }
        const y = first ? 191 : 485,
          f = at(y);
        person(s, f.put(f.width / 2 + 2.3, 0), facing(f), { look: 'cook' });
        person(s, f.put(f.width / 2 + 1.1, 1.6), facing(f) + 1.9, { look: 'office' });
      },
      true,
    );
  block(240, 0, 415, true);
  block(560, 415, 900, false);
  return cabs;
}

// ---------------------------------------------------------------- the mission
const SLATE = (k: number): [string, string, boolean?][] => [
  ['PROD.', k === 2 ? 'LASALLE STREET' : 'WALL STREET'],
  ['CITY', k === 2 ? 'CHICAGO' : 'NEW YORK'],
  ['SCENE', '14  EXT. DAWN'],
  ['TAKE', String(k + 1)],
  ['DIR.', 'B. Fenwick'],
  ['CAMERA', 'the van'],
];

/** the slate in front of the car, claps after `t` seconds and is gone when the shot is over */
function clap(m: MissionRun, k: number, t: number, end: number) {
  const c = m.ctx.player,
    N = nest(m),
    pos = v3.add(c.pos, quat.rot(c.quat, [0.1, 1.3, -3.5])),
    S = slate(N.on, pos, c.yaw + Math.PI, () => SLATE(k));
  let now = 0,
    done = false;
  const off = m.onUpdate(dt => {
    now += dt;
    S.clap(1 - smoothstep(t - 0.13, t, now));
    if (!done && now > t) {
      done = true;
      m.ctx.audio.play('wood', { pos, gain: 0.9, rate: 1.5 });
    }
    if (now > end) {
      N.strike();
      off();
    }
  });
}

const slateShot = (t: number) => ({
  t,
  local: true,
  from: { pos: [0.5, 1.36, -4.75] as Vec3, target: [0.05, 1.24, -3] as Vec3, fov: 25 },
  to: { pos: [0.42, 1.35, -4.6] as Vec3, target: [0.05, 1.25, -3] as Vec3, fov: 25 },
});

/** frames of street for the scenes at the three starts and at the end */
const starts = (m: MissionRun) =>
  TAKES.map(T => {
    const a = m.course(T.ids, { side: 1 }).at(0);
    return { a, f: street(m, a.pos, a.yaw) };
  });

let seen = 0;

const M12: MissionDef = {
  ...dossier('M12'),
  // the slate, the thing that must not be in the film, and the thing that films
  intro(m) {
    seen = 0;
    clap(m, 0, 0.8, 1.35);
    const y = m.ctx.city.ground(-96, 741, 9).y;
    return shots(m, [
      slateShot(1.3),
      {
        t: 1.35,
        from: { pos: [-96, y + 2.4, 741], target: [-140, y + 13, 750], fov: 56 },
        to: { pos: [-103, y + 2.4, 741], target: [-147, y + 14.5, 750], fov: 53 },
      },
      {
        t: 1.35,
        local: true,
        from: { pos: [1.5, 1.9, -7.3], target: [0, 2.2, -9.7], fov: 40 },
        to: { pos: [1.1, 1.75, -6.2], target: [0, 2.05, -9.7], fov: 42 },
      },
    ]);
  },
  async run(m) {
    const { ctx } = m,
      M = ctx.missions as Missions,
      S = nest(m),
      F = starts(m),
      wind = { ...ctx.r.env.wind };
    let T!: Shoot;
    m.state.takes ??= [];
    closed(m);
    m.cleanup(() => {
      ctx.r.env.wind = wind;
    });
    for (const on of ['red-light', 'red-lane', 'king', 'speeding']) m.on({ on, nth: 0 }, () => {});
    /** Another set of the same street, and everything back to one. */
    const build = (k: number) => {
      S.strike();
      const { a, f } = F[k],
        N = S.on;
      ctx.player.teleport([a.pos[0], ctx.city.ground(a.pos[0], a.pos[2], a.pos[1]).y, a.pos[2]], a.yaw);
      if (ctx.r.camera) ctx.r.camera.cut = true;
      T = shoot(N, k);
      T.extras = bay(N, T.way, k);
      scene(
        N,
        a.pos,
        s => {
          village(s, f);
          cast(s, f, 5.2);
          if (k === 1) {
            const p = { pos: f.put(-f.width / 2 + 1.5, 25), yaw: f.yaw + Math.PI };
            parked(s, { kind: 'garbage', seed: 3, hazards: true, ...p });
            person(s, f.put(-f.width / 2 - 0.8, 20.5), f.yaw + 2, { look: 'worker' });
          }
        },
        true,
      );
      if (k === 2) {
        const at = [-0.9, 118, 356, 520].map(d => {
          const p = T.way.at(Math.max(0, d)),
            g = street(m, p.pos, p.yaw);
          return { pos: side(g, 1.1, d < 0 ? 17 : 0), yaw: facing(g) + 0.5 };
        });
        fans(N, at);
        ctx.r.env.wind = { ...wind, speed: 14, gust: 1 };
        const e = T.way.at(T.way.length - 150);
        scene(N, e.pos, s => village(s, street(s, e.pos, e.yaw), false));
      } else ctx.r.env.wind = wind;
    };
    const total = () =>
      (m.state.takes as number[]).reduce((a, b) => a + b, 0) + ((m.state.takes as number[]).length > T.k ? 0 : T.good);
    build(0);
    monitor(m, () => T);
    m.meter('Usable film', total, { max: 90 });
    m.clock.show = () => (T.cut ? 'Cut' : `Take ${T.k + 1}   ${mmss(T.left)}`);

    m.cue('start');
    m.cue('+7 s', { after: 7 });
    m.cue('tower in frame', { when: () => T.rolling && T.tower });
    m.cue('streetcar in frame', { when: () => T.rolling && T.tram });
    const say = (line: string, when: () => boolean) => m.on({ when }, () => void m.say('RHIANNON', line));
    say('Closer, petal. It can smell doubt.', () => T.rolling && T.gap > FAR + 4);
    say('Lovely. One more metre and we’re married.', () => T.rolling && T.gap < 2.4 && T.gap > 0);
    say('That was the camera, petal. Never mind. It was Baz’s.', () => T.crash);
    say('That’s us on our own, then. Cut.', () => T.lost);
    let dawn = 0;
    m.onUpdate(dt => {
      dawn = T.action || M.hold !== 'none' ? 0 : dawn + dt;
    });
    say('Whenever you’re ready, petal. We only have the one dawn.', () => dawn > 40);
    for (const k of [0, 1, 2]) {
      if (k) {
        let done = false;
        const go = () => {
            if (!done) {
              done = true;
              build(k);
            }
          },
          off = ctx.bus.on('teleport', go),
          at = F[k].a;
        await m.travel(at.pos, v3.add(at.pos, [-Math.sin(at.yaw) * 40, 0, -Math.cos(at.yaw) * 40]));
        off();
        go();
      }
      await m.stage(TAKES[k].task, async () => {
        if (k > seen) {
          seen = k;
          await opening(m, k, F[k].f);
        }
        M.hold = 'none';
        let idle = 0;
        const W = T.way,
          go = (to: number, via: MissionPlace[], radius: number) =>
            m.drive(W.at(to).pos, { via, marker: null, radius });
        // down Bay first and round the corner after that: a line for both at once would lie in the curb lane, where the
        // taxis are
        aside(
          (k === 1 ? Promise.resolve() : go(W.near('bay-front') - 100, [], 25)).then(() =>
            go(W.length - 3, TAKES[k].ids.slice(1, -1), 4),
          ),
        );
        m.onUpdate(dt => {
          idle += dt;
          const v = T.van.driver.v;
          m.advice.wait = !T.action && idle < 28 && !T.clear(k === 1 ? 2.5 : 1.2);
          m.advice.cap = clamp(v + 0.45 * (T.gap - 6), T.action ? 1 : 3, 24.6);
        });
        await m.until(() => T.cut);
        M.hold = 'stop';
        m.advice.cap = m.advice.wait = undefined;
        ctx.audio.play('wood', { gain: 0.8, rate: 1.35 });
        ctx.hud.toast('Cut', `${Math.round(T.good)} usable seconds`, 2.4);
        (m.state.takes as number[])[k] = T.good;
        await m.wait(1.7);
      });
    }
    const sum = total(),
      t = (m.state.takes as number[]).map(x => Math.round(x));
    if (sum < FEWEST) m.fail(`${Math.round(sum)} usable seconds. That is a trailer`);
    m.finish({
      score: sum,
      lines: [
        ['Takes', `${t.join(' + ')} s`],
        ['In the finished film', '0 s'],
      ],
    });
    const e = T.way.at(T.way.length - 150);
    await wrap(m, street(m, e.pos, e.yaw));
  },
};

export default M12;

/** What has changed since the last take, before anybody drives. The van stands ten metres in front of the car, so every
 *  eye is on this side of it or at the curb. */
async function opening(m: MissionRun, k: number, f: Frame) {
  const { ctx } = m,
    C = closing(m),
    edge = f.width / 2,
    eye = (right: number, ahead: number, up: number, tr: number, ta: number, tu: number, fov: number) => ({
      pos: above(f, right, ahead, up),
      target: above(f, tr, ta, tu),
      fov,
    });
  (ctx.missions as Missions).hold = 'stop';
  m.advice.wait = true;
  if (k === 1) {
    film(m, [
      {
        t: 4,
        from: eye(edge - 1.7, 2.7, 1.5, edge - 0.1, 6.1, 1.4, 40),
        to: eye(edge - 1.4, 3.1, 1.52, edge, 6.1, 1.42, 37),
      },
    ]);
    const said = m.cue('take 2');
    await C.line('Where');
    await C.wait(2.4);
    film(m, [
      {
        t: 4,
        from: eye(edge - 0.6, 3, 1.5, -edge + 1.5, 24, 1.3, 40),
        to: eye(edge - 0.6, 3.5, 1.5, -edge + 1.5, 24, 1.3, 37),
      },
    ]);
    await C.line('Someone');
    await C.wait(1.6);
    aside(said);
  } else {
    let name = 'WALL ST';
    const at = side(f, 0.55, 8.6),
      S = signpost(m, at, f.yaw, () => name);
    film(m, [{ t: 4, from: eye(edge - 0.9, 4.9, 1.7, edge + 0.5, 8.6, 2.95, 30) }]);
    const said = m.cue('take 3');
    await C.line('Note');
    await C.wait(1.7);
    name = 'LASALLE ST';
    S.redraw();
    ctx.audio.play('metal', { pos: at, gain: 0.5 });
    await C.wait(1.1);
    film(m, [{ t: 4, from: eye(edge - 0.4, 14, 1.15, edge + 1.3, 17.2, 1.25, 46) }]);
    await C.wait(2.3);
    aside(said);
  }
  clap(m, k, 0.65, 1.3);
  film(m, [slateShot(1.4)]);
  await C.wait(1.25);
  ctx.camera.script([]);
}

/** Video village on Front Street, and behind it the only thing that could not be hidden. */
async function wrap(m: MissionRun, f: Frame) {
  const C = closing(m),
    edge = f.width / 2,
    eye = (right: number, ahead: number, up: number, tr: number, ta: number, tu: number, fov: number) => ({
      pos: above(f, right, ahead, up),
      target: above(f, tr, ta, tu),
      fov,
    }),
    N = nest(m);
  cast(m, f, 4.4);
  const spot = above(f, edge + 1.7, 3.1, 1.12);
  slate(N.on, spot, f.yaw, () => [
    ['PROD.', 'WALL STREET', true],
    ['PROD.', 'LASALLE STREET', true],
    ['PROD.', 'untitled Toronto thing'],
    ['CITY', 'NEW YORK', true],
    ['CITY', 'CHICAGO', true],
    ['CITY', 'Toronto (as itself)'],
  ]);
  // 1. the phone, 2. somebody who is not surprised, 3. what is left of the title
  film(m, [
    {
      t: 4,
      from: eye(edge - 1.3, 1.9, 1.55, edge + 0.6, 4.6, 1.5, 36),
      to: eye(edge - 1.1, 2.2, 1.55, edge + 0.6, 4.6, 1.52, 33),
    },
  ]);
  const said = m.cue('wrap');
  await C.line('Well');
  film(m, [
    {
      t: 3,
      from: eye(edge - 1.4, 4.4, 1.6, edge + 0.7, 5.9, 1.5, 30),
      to: eye(edge - 1.3, 4.5, 1.6, edge + 0.7, 5.9, 1.52, 28),
    },
  ]);
  await C.line('We can');
  film(m, [
    {
      t: 4,
      from: eye(edge + 1.6, 2.05, 1.2, edge + 1.7, 3.1, 1.12, 24),
      to: eye(edge + 1.62, 2.2, 1.19, edge + 1.7, 3.1, 1.12, 24),
    },
  ]);
  await said;
  await C.wait(1);
  // 4. five hundred and fifty-three metres of it
  N.strike();
  film(m, [
    {
      t: 6,
      from: eye(edge + 1.5, 1.4, 0.75, edge - 6, 12, 7.2, 62),
      to: eye(edge + 1.7, 0.6, 0.7, edge - 6.5, 12, 7.6, 62),
    },
  ]);
  await C.wait(1.2);
  await m.cue('end');
  await C.wait(2.2);
}
