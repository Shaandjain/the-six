/** M14 FLURRIES: two centimetres. Three plows are stuck on three hills, and beside you sits the one person in the city
 *  who is not impressed. Snow leaves a third of the grip, the lane behind a plow gives most of it back, and whoever
 *  stops on a hill slides down it. Each plow goes to work as soon as Shauna has had a word with it. By the third one it
 *  rains. */
import type { MissionCourse, MissionDef, MissionRun } from '../api';
import { clamp, damp, quat, smoothstep, v3, type Quat, type Vec3 } from '../../core/math';
import { SURFACES } from '../../physics/surfaces';
import type { MeshBuilder } from '../../render/instances';
import {
  around,
  cast,
  chat,
  copies,
  core,
  curb,
  figure,
  glance,
  honest,
  lamp,
  lasting,
  lathe,
  level,
  onGround,
  painter,
  patch,
  pebble,
  pilotLine,
  place,
  readout,
  rgb,
  room,
  shots,
  sign,
  standing,
  still,
  stuff,
  tube,
  words,
  type Copies,
  type Draw,
  type Shot,
} from './parts_c';
import { Actor } from './parts_cars';
import { person, quiet } from './parts_world';
import { seeded, wrapPi } from './run_math';
import { flat, headingTo, Path } from './run_route';
import { dossier } from './run_talk';

/** grip as a share of a dry street, where 1 is the 1.5 g these tyres can do: on two centimetres of snow, on the same on
 *  a hill, in a lane that a plow has cleared */
const GRIP = { snow: 0.21, hill: 0.165, plowed: 0.47 };

/** where the nose of a plow waits, metres along its street, and where you stop behind it: far enough around the corner
 *  to stand before you slide into it; how fast it works, m/s; its lane is clear this far to each side of the middle */
const AT = 44,
  STOP = AT - 21,
  WORKS = 13.5,
  HALF = 1.65;

/** cars that somebody has given up on: metres along the street and to the right of the lane, how far they have turned,
 *  and how far to the side one has to go to get past */
interface Given {
  s: number;
  right: number;
  turn: number;
  kind: string;
  seed: number;
  color: number;
  give: number;
}

const GIVEN: Record<'A' | 'B' | 'D', Given[]> = {
  A: [
    { s: 92, right: 0.5, turn: -0.5, kind: 'suv_compact', seed: 8, color: 0x55595c, give: -3.5 },
    { s: 205, right: -3.5, turn: 0.65, kind: 'hatch', seed: 5, color: 0x8c1518, give: 0 },
    { s: 292, right: 0.35, turn: 0.28, kind: 'sedan_mid', seed: 12, color: 0xa9adb0, give: -3.5 },
  ],
  B: [
    { s: 1325, right: 3.1, turn: -0.5, kind: 'sedan_compact', seed: 4, color: 0x1c3355, give: -0.55 },
    { s: 1492, right: -2, turn: 0.5, kind: 'suv_large', seed: 9, color: 0xf1f2f0, give: 2 },
  ],
  D: [
    { s: 300, right: -4, turn: 0.8, kind: 'minivan', seed: 6, color: 0x23548f, give: 0 },
    { s: 560, right: 4.4, turn: -0.45, kind: 'pickup', seed: 3, color: 0x5e1016, give: 0 },
  ],
};

/** metres along Davenport where one can still buy kale */
const KALE = 352;

type Frame = (right: number, up: number, ahead: number) => Vec3;

/** like around(), but heights count from the ground there: these are hills */
const hilly = (m: MissionRun, q: { pos: Vec3; yaw: number }): Frame => {
  const k = around(q.pos, q.yaw);
  return (right, up, ahead) => {
    const g = onGround(m, k(right, 0.5, ahead));
    return [g[0], g[1] + up, g[2]];
  };
};

/** The three drives, and the street in front of each plow. The third one stands across from where you stop and looks up
 *  the hill. The squeezed test city has no hills and sends the first plow the other way: there they go where you go. */
function ways(m: MissionRun) {
  const small = core(m).streets.fitted,
    [A, B, D] = ['M14a', 'M14b', 'M14c'].map(r => m.course(r)),
    up: number[] = [];
  for (let s = 0; s < 170; s += 3) up.push(...D.at(D.length - s, -3.6).pos);
  return {
    small,
    A,
    B,
    D,
    one: small ? B : m.course(['bathurst-davenport', 'avenue-davenport']),
    two: small ? D : m.course(['avenue-edmund', 'avenue-davenport', [-446, 0, -2420]]),
    three: new Path(up),
  };
}

type Ways = ReturnType<typeof ways>;

// ---------------------------------------------------------------- plows
type Plow = ReturnType<typeof plow>;

/** It tries by itself until somebody has had a word with it. Then it works, and what it has been over stays clear. */
function plow(
  m: MissionRun,
  path: Path,
  o: { s: number; end: number; /** waits politely instead of digging itself in */ calm?: boolean },
) {
  const { ctx } = m,
    actor = new Actor(ctx, { kind: 'garbage', seed: 14, color: 0xe2761b }),
    L = actor.spec.half[2],
    pose = (actor as unknown as { poses: { pos: Vec3; q: Quat }[] }).poses[0],
    at = (p: Vec3): Vec3 => v3.add(pose.pos, quat.rot(pose.q, p));
  const blade = copies(m, 'plow-blade', 1, moldboard),
    dome = copies(m, 'plow-beacon', 1, beacon, false),
    sweep = lamp(m, {
      type: 'spot',
      pos: [0, -99, 0],
      dir: [0, -0.16, -1],
      color: [1, 0.5, 0.06],
      intensity: 5000,
      radius: 36,
      inner: 0.1,
      outer: 0.42,
    });
  const engine = ctx.audio.loop('truck', { gain: 0 }),
    steel = ctx.audio.loop('scrape', { gain: 0 });
  let t = 0,
    spin = 0,
    down = 0,
    puff = 0;
  m.cleanup(() => {
    engine.stop();
    steel.stop();
    actor.remove();
  });
  Object.defineProperty(actor.state, 'wheelSpin', { get: () => spin, set() {} });
  const P = {
    actor,
    path,
    /** a point of the truck: right, up, back from its middle */
    at,
    /** its nose, metres along the street */
    s: o.s,
    v: 0,
    going: false,
    go() {
      P.going = true;
      ctx.audio.play('whoosh', { pos: at([0, 1, 0]), rate: 1.7, gain: 0.6 });
    },
    /** the part of the street it has cleared */
    lane: (): [number, number] => (P.going ? [o.s + 0.9, P.s + 0.9] : [0, 0]),
    clear(s: number): boolean {
      const [a, b] = P.lane();
      return s > a && s < b;
    },
  };
  const step = (dt: number) => {
    t += dt;
    puff -= dt;
    const eye = ctx.r.camera?.pos ?? ctx.player.pos,
      far = flat(eye, pose.pos),
      gas = P.going || o.calm ? 0 : 2.5 + 3.5 * Math.max(0, Math.sin(t * 1.9)),
      bare = (ctx.r.env.weather?.snow ?? 1) < 0.25; // he has been at it for an hour
    if (P.going) {
      const want = Math.min(WORKS, (o.end - P.s) * 0.4, (room(m, path.at(P.s), path.yaw(P.s), actor) - 6) * 0.7);
      P.v = clamp(want, Math.max(0, P.v - 3.5 * dt), P.v + 1.5 * dt);
      P.s += P.v * dt;
    }
    spin += ((P.v + gas) * dt) / actor.spec.wheelRadius;
    down = damp(down, P.going ? 1 : 0, 5, dt);
    if (!actor.tumble(dt)) actor.along(path, P.s, 0, P.v, dt);
    blade.put(0, at([0, 0.3 * (1 - down), -L - 0.85]), quat.mul(pose.q, quat.fromYaw(-0.42)));
    // the lamp goes round: a glow from behind, and blinding for a moment when it looks at you
    const a = t * 8.4,
      top = at([0, 3.02, 1.2 - L]),
      k = Math.round(255 * (0.4 + 0.6 * Math.max(0, Math.cos(a - Math.atan2(eye[0] - top[0], eye[2] - top[2]))) ** 10));
    dome.put(0, top, pose.q, 1, (0xff000000 | (k << 16) | (k << 8) | k) >>> 0);
    sweep.pos = v3.add(top, [0, 0.1, 0]);
    sweep.dir = v3.norm([Math.sin(a), -0.16, Math.cos(a)]);
    sweep.on = far < 260;
    if (puff <= 0 && far < 140) {
      puff = 0.05;
      if (gas > 3)
        for (const x of [-0.95, 0.95])
          ctx.fx.debris(at([x, 0.06, 2.9]), 'snow', 0.03 * gas, quat.rot(pose.q, [0, 1.4, gas * 0.7]));
      if (P.v > 1)
        if (bare) {
          const x = ((t * 7.3) % 3) - 1.5;
          ctx.fx.sparks(at([x, 0.03, -L - 0.85 + x * 0.44]), [0, 1, 0], 0.6);
        } else ctx.fx.debris(at([1.45, 0.45, -L - 0.4]), 'snow', 0.035 * P.v, quat.rot(pose.q, [2.6, 1.3, -P.v * 0.5]));
    }
    engine.set({ pos: pose.pos, gain: far < 220 ? 0.6 + 0.07 * gas : 0, rate: 0.85 + 0.09 * gas + 0.02 * P.v });
    steel.set({ pos: at([0, 0.1, -L - 0.8]), gain: down * clamp(P.v / 7) * (bare ? 0.9 : 0.5) });
  };
  step(1e-3);
  m.use({
    update: step,
    save: () => [P.going, P.s, P.v],
    load([g, s, v]) {
      P.going = g;
      P.s = s;
      P.v = v;
    },
  });
  return P;
}

/** 0..1: how much of a hill a slope is; and the grip on the snow there */
const icy = (slope: number) => smoothstep(0.03, 0.065, Math.abs(slope)),
  white = (hill: number) => GRIP.snow + (GRIP.hill - GRIP.snow) * hill;

/** What is under the tyres. The physics has one table for the whole city, so it is told what holds where the car is
 *  right now; behind rain it is the old table again. */
function winter(m: MissionRun, plows: Plow[]) {
  const { ctx } = m,
    kept = SURFACES.map(r => ({ ...r })),
    I = {
      /** how often a hill has won */
      slid: 0,
      /** and is winning now */
      back: false,
      grip: GRIP.snow,
      /** 1 snow, 0 the rain has washed it away */
      cover: 1,
      clear: false,
      steep: 0,
      /** has a plow been here, give or take `r` metres */
      swept: (p: Vec3, r: number) =>
        plows.some(q => {
          if (!q.going) return false;
          const f = q.path.find(p[0], p[2]);
          return f.d < r && q.clear(f.s);
        }),
    };
  let armed = false,
    left = 0;
  m.cleanup(() => kept.forEach((r, i) => Object.assign(SURFACES[i], r)));
  const step = (dt: number) => {
    const p = ctx.player,
      n = ctx.city.ground(p.pos[0], p.pos[2], p.pos[1] + 0.4).n,
      up = (n[0] * Math.sin(p.yaw) + n[2] * Math.cos(p.yaw)) / n[1],
      snow = ctx.r.env.weather?.snow ?? 0.8;
    I.cover = smoothstep(0.1, 0.5, snow);
    I.steep = icy(up);
    I.clear = I.swept(p.pos, HALF);
    // the hill only takes those who had a run and gave it up: whoever has slid may start again from where he is
    if (p.speed > 3.5) armed = true;
    if (
      armed &&
      !I.back &&
      Math.abs(p.speed) < 0.6 &&
      Math.abs(p.angVel[1]) < 0.3 &&
      up > 0.04 &&
      !I.clear &&
      I.cover > 0.5 &&
      m.clock.running
    ) {
      armed = false;
      I.back = true;
      I.slid++;
      left = 11;
      m.signal('slid');
    }
    if (I.back && ((left -= dt) < 0 || up < 0.034 || p.speed > 3.5 || I.clear)) I.back = false;
    I.grip = I.back ? up * 0.1 : I.clear ? GRIP.plowed : white(I.steep);
    const w = I.cover,
      set = (i: number, g: number) => {
        const r = SURFACES[i],
          k = kept[i];
        r.dry = k.dry + (g - k.dry) * w;
        r.wet = k.wet + (g - k.wet) * w;
        r.roll = k.roll + ((I.back ? 0.004 : 0.018) - k.roll) * w;
      };
    for (const i of [0, 1, 11]) set(i, I.grip);
    // paint and steel glaze over first, says the physics. Today they are as white as the rest
    for (const i of [2, 3, 8]) set(i, Math.max(0.02, (I.grip - 0.16 * snow) / Math.max(0.2, 1 - snow)));
  };
  step(0);
  m.use({
    update: step,
    save: () => I.slid,
    load(n) {
      I.slid = n;
    },
  });
  return I;
}

/** Two centimetres on a street that the city keeps wet and black by itself: curb to curb, in pieces of 48 m that are
 *  made when somebody comes near, with the lane a plow has been through. It begins `back` metres behind the start of
 *  the street. */
function carpet(m: MissionRun, C: MissionCourse, name: string, end: number, p?: Plow, back = 0) {
  if (!painter(m)) return;
  const { ctx } = m,
    { city } = ctx,
    SIZE = 48,
    made: { c: Copies; o: Vec3 }[] = [],
    INNER = [-2.3, -2.1, -1.95, -1.8, -1.62, -0.8, 0, 0.8, 1.58, 1.76, 1.9, 2.02, 2.2, 2.45],
    first = C.at(0),
    before = around(first.pos, first.yaw),
    own = lasting(m);
  const at = (s: number) => (s < 0 ? { pos: before(0, 0, s), yaw: first.yaw } : C.at(Math.min(s, C.length))),
    build = (i: number, o: Vec3) => (b: MeshBuilder) => {
      let mid = -3,
        w = 13,
        n = 0;
      for (let j = 0; j <= SIZE; j++) {
        const s = i * SIZE + j - back,
          q = at(s),
          x = Math.cos(q.yaw),
          z = Math.sin(q.yaw),
          h = city.nearestRoad(q.pos[0], q.pos[2], q.pos[1], 20);
        if (h && Math.abs(Math.cos(h.yaw - q.yaw)) > 0.93) {
          mid = (h.pos[0] - q.pos[0]) * x - (h.pos[2] - q.pos[2]) * z;
          w = h.edge.width;
        }
        const l = mid - w / 2 + 0.06,
          r = mid + w / 2 - 0.06,
          X = [0, 0.35, 1, 2, 3, 4, 5]
            .map(k => (k < 2 ? l + k : l + 0.35 + ((-2.3 - l - 0.35) * (k - 1)) / 6))
            .concat(
              INNER,
              [1, 2, 3, 4].map(k => 2.45 + ((r - 0.35 - 2.45) * k) / 4),
              r,
            )
            .map(v => clamp(v, l, r));
        n = X.length;
        for (const v of X) {
          const a = q.pos[0] + x * v,
            c = q.pos[2] - z * v,
            g = city.ground(a, c, q.pos[1] + 0.5),
            edge = Math.min(v - l, r - v, s + back, end - s) > 0.3 ? 255 : 0;
          b.vert([a - o[0], g.y + 0.012 - o[1], c - o[2]], g.n, [v, j], 0, (0xff000000 | edge) >>> 0, [x, 0, -z]);
        }
        if (j)
          for (let k = 0; k < n - 1; k++) {
            const e = b.n - 2 * n + k;
            b.quad(e, e + 1, e + 1 + n, e + n);
          }
      }
    };
  m.onUpdate(() => {
    const eye = ctx.r.camera?.pos ?? ctx.player.pos;
    let fresh = false;
    for (let i = 0; i * SIZE - back < end; i++) {
      if (!made[i]) {
        const o = at((i + 0.5) * SIZE - back).pos;
        if (fresh || Math.min(flat(o, ctx.player.pos), flat(o, eye)) > 330) continue;
        fresh = true;
        made[i] = { c: copies(own, `snow-${name}-${i}`, 1, build(i, o), false, 'mission_snow'), o };
      }
      const [a, b] = p ? p.lane() : [0, 0],
        to = (v: number, k: number) => Math.round(clamp((v - i * SIZE + back + k) / (SIZE + 2)) * 255);
      made[i].c.put(0, made[i].o, quat.identity(), 1, ((to(b, 0) << 24) | 0xffff00 | to(a, 2)) >>> 0);
    }
  });
}

// ---------------------------------------------------------------- everybody else
/** an articulated bus that has met itself: the picture of every first snow in this city */
function jackknife(m: MissionRun, k: Frame, yaw: number) {
  const a = new Actor(m.ctx, { kind: 'bus_artic', seed: 7 }),
    poses = (a as unknown as { poses: { pos: Vec3; q: Quat }[] }).poses,
    hinge = k(-10.1, 0, 0),
    nose = k(-10.1 + 10.55 * Math.sin(0.42), 0, -10.55 * Math.cos(0.42)),
    tail = k(-10.1 + 8.05 * Math.sin(0.5), 0, 8.05 * Math.cos(0.5)),
    F = v3.lerp(hinge, nose, 0.5),
    B = v3.lerp(hinge, tail, 0.5),
    y0 = headingTo(hinge, nose),
    y1 = headingTo(tail, hinge);
  Object.defineProperty(a.state, 'brake', { get: () => false, set() {} });
  a.state.indicator = 2;
  a.state.doors = 1;
  const step = (dt: number) => {
    poses[1] = { pos: B, q: level(m, B, y1) };
    a.place(F, y0, 0, dt, level(m, F, y0));
  };
  step(1e-3);
  m.use({ update: step, dispose: () => a.remove() });
  for (const [i, r, s] of [
    [0, -13, -7.4],
    [1, -12.7, -8.6],
    [2, -13.2, -9.7],
    [3, -12.6, -11],
    [4, -13, 2],
  ]) {
    const g = figure(
      m,
      person(m, k(r, 0, s), yaw - Math.PI / 2 + (i - 2) * 0.3, {
        look: ['office', 'student', 'nurse', 'home', 'tourist'][i],
      }),
    );
    if (g) g.stance = i % 2 ? 'phone' : 'wait';
  } // nobody is surprised
}

/** What two centimetres do: cars at angles, a bus across the street, a line for bread, and the city's official
 *  position. */
function given(m: MissionRun, W: Ways) {
  const { ctx } = m,
    near = (p: Vec3, r = 90) => flat(ctx.player.pos, p) < r,
    cars = (['A', 'B', 'D'] as const).map(r =>
      GIVEN[r].map(g => {
        const q = W[r].at(g.s, g.right),
          pos = onGround(m, q.pos),
          yaw = q.yaw + g.turn,
          c = standing(m, {
            kind: g.kind,
            seed: g.seed,
            color: g.color,
            hazards: true,
            lights: true,
            pos,
            yaw,
          } as Parameters<typeof standing>[1]);
        let told = false;
        m.onUpdate(() => {
          if (!told && near(pos, 170)) {
            told = true;
            c.to(onGround(m, pos), yaw);
            ctx.traffic.clearAround(pos, 45);
          }
        });
        return { ...c, pos, yaw };
      }),
    ); // nobody queues behind a car that nobody sits in
  const bus = W.A.at(338);
  jackknife(m, hilly(m, bus), bus.yaw);
  ctx.traffic.clearAround(bus.pos, 60);
  // somebody is taking his floor mats seriously
  const stuck = cars[0][2],
    k = hilly(m, stuck),
    mats = copies(m, 'floor-mat', 3, b => {
      pebble(b, [0, 0.008, 0], [0.24, 0.008, 0.34], 0.12, stuff('plain', 0.85), rgb(0x1a1a1c));
      for (let i = -4; i <= 4; i++)
        b.box([i * 0.045, 0.017, 0], [0.008, 0.003, 0.28], stuff('plain', 0.8), rgb(0x232326));
    }),
    Q = level(m, stuck.pos, stuck.yaw);
  let spin = 0,
    puff = 0;
  Object.defineProperty(stuck.actor.state, 'wheelSpin', { get: () => spin, set() {} });
  for (const i of [0, 1]) mats.put(i, k(i ? 0.78 : -0.76, 0.012, -1.86), quat.mul(Q, quat.fromYaw(i * 0.3)));
  mats.put(2, k(-0.95, 0.93, -2.78), quat.mul(Q, quat.axis([1, 0, 0], 0.25)));
  const him = figure(m, person(m, k(-0.95, 0, -3.18), stuck.yaw, { look: 'office' }));
  if (him) him.arms = 'o_push';
  m.onUpdate(dt => {
    spin += dt * 26;
    if ((puff -= dt) > 0 || !near(stuck.pos)) return;
    puff = 0.09;
    for (const x of [-0.78, 0.78]) ctx.fx.debris(k(x, 0.05, -1.9), 'snow', 0.07, quat.rot(Q, [0, 1, 2.6]));
  });
  // the tree has made it further than the car
  const tree = cars[0][0],
    T = level(m, tree.pos, tree.yaw);
  copies(m, 'roof-tree', 1, fir).put(0, v3.add(tree.pos, quat.rot(T, [0, tree.actor.spec.half[1] * 2 + 0.2, 0.1])), T);
  const board = curb(m, W.A, 36, 1, 1.5);
  if (board) {
    const yaw = board.yaw - Math.PI / 2 + 0.22;
    place(m, 'message-trailer', trailer, board.pos, yaw);
    sign(m, { w: 2.2, h: 1.24, kind: 'lit', draw: EVENT, pos: around(board.pos, yaw)(0, 2.3, -0.075), yaw });
  }
  const shop = curb(m, W.one, KALE, 1, 1.9);
  if (shop) {
    const yaw = shop.yaw - Math.PI / 2 + 0.2,
      f = around(shop.pos, yaw);
    place(
      m,
      'bread-posts',
      b => {
        for (const s of [-1, 1]) b.box([s * 1.42, 1.1, 0], [0.03, 1.1, 0.03], stuff('plain', 0.8), rgb(0x8a6b48));
      },
      shop.pos,
      yaw,
    );
    sign(m, { w: 2.9, h: 1.05, draw: BREAD, pos: f(0, 1.62, -0.04), yaw });
    for (let i = 0; i < 7; i++) {
      const g = figure(
        m,
        person(m, onGround(m, f(1.1 - (i % 2) * 0.14, 0.3, 2.2 + i * 0.95)), yaw + 0.15 * ((i % 3) - 1), {
          look: ['home', 'office', 'grandma', 'student', 'worker', 'nurse', 'home'][i],
        }),
      );
      if (g) g.stance = i % 3 ? 'wait' : 'phone';
    }
  }
}

const EVENT: Draw = (c, W, H) => {
  c.fillStyle = '#070604';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffa51f';
  words(c, ['SNOW EVENT', '2 CM', 'STAY HOME'], W * 0.05, H * 0.07, W * 0.9, H * 0.86, { weight: 800, lead: 1.02 });
  c.fillStyle = 'rgba(7,6,4,.75)';
  for (let x = 0; x < W; x += 2.2) c.fillRect(x, 0, 0.5, H);
  for (let y = 0; y < H; y += 2.2) c.fillRect(0, y, W, 0.5);
};

const BREAD: Draw = (c, W, H) => {
  c.fillStyle = '#e9e2cf';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#a32018';
  words(c, ['NO BREAD. NO MILK.'], W * 0.05, H * 0.08, W * 0.9, H * 0.4, { weight: 800 });
  c.fillStyle = '#2f5a2a';
  words(c, ['WE HAVE KALE'], W * 0.05, H * 0.47, W * 0.9, H * 0.44, { weight: 800 });
};

const SCALE: Draw = (c, W, H) => {
  c.fillStyle = '#d9b679';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#2a1c10';
  for (let i = 0; i <= 300; i++)
    c.fillRect(0, H - i / 10 - 0.02, i % 10 ? (i % 5 ? 0.45 : 0.7) : 1.05, i % 10 ? 0.03 : 0.05);
  for (let i = 1; i < 30; i++) words(c, [`${i}`], W * 0.42, H - i - 0.88, W * 0.5, 0.82, { weight: 700, lead: 1 });
};

/** a school ruler, stuck in next to the curb where it starts: it says two */
function ruler(m: MissionRun, A: MissionCourse) {
  const q = curb(m, A, 7, 1, 0.75),
    pos = q?.pos ?? onGround(m, A.at(7, 3).pos),
    yaw = A.at(7).yaw;
  return { pos, yaw, k: hilly(m, { pos, yaw }) };
}

// ---------------------------------------------------------------- things
/** as wide as the lane and curved, so that what it takes rolls off to the right; two sticks show the driver where it
 *  ends */
function moldboard(b: MeshBuilder) {
  const W = 1.7,
    H = 0.98,
    bow = (v: number) => 0.17 * Math.sin(v * Math.PI * 0.86) - 0.12 * v * v,
    paint = stuff('plain', 0.4),
    dark = rgb(0x26282a),
    steel = stuff('metal', 0.45),
    black = stuff('plain', 0.55);
  patch(
    b,
    12,
    10,
    (u, v) => [(0.5 - u) * 2 * W, 0.05 + v * H, bow(v)],
    paint,
    (_, v) => rgb(0xf0a818, 0.5 + 0.5 * v),
  );
  patch(b, 12, 10, (u, v) => [(u - 0.5) * 2 * W, 0.05 + v * H, bow(v) + 0.03], paint, rgb(0xd18a10));
  b.box([0, 0.075, -0.006], [W, 0.075, 0.012], steel, rgb(0x9a9c9e));
  tube(
    b,
    [
      [-W, H + 0.05, bow(1), 0.035],
      [W, H + 0.05, bow(1), 0.035],
    ],
    paint,
    rgb(0xf0a818),
    10,
  );
  for (let i = 0; i < 6; i++) {
    const x = (i / 5 - 0.5) * 1.92 * W;
    tube(
      b,
      [
        [x, 0.1, 0.07, 0.03],
        [x, 0.55, bow(0.5) + 0.07, 0.04],
        [x, 1, bow(1) + 0.05, 0.03],
      ],
      black,
      dark,
      8,
      [0, 0, 1],
    );
  }
  for (const s of [-1, 1]) {
    tube(
      b,
      [
        [s * 0.42, 0.4, 0.2, 0.05],
        [s * 0.42, 0.62, 1.1, 0.05],
      ],
      black,
      dark,
      10,
    );
    tube(
      b,
      [
        [s * (W - 0.05), 0.9, 0.04, 0.012],
        [s * (W - 0.05), 1.72, 0.04, 0.012],
        [s * (W - 0.05), 1.73, 0.04, 0],
      ],
      stuff('plain', 0.4),
      rgb(0xff5a1e),
      8,
      [0, 0, 1],
    );
  }
}

const beacon = (b: MeshBuilder) => {
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0],
      [0.1, 0],
      [0.1, 0.05],
      [0.085, 0.055],
    ],
    stuff('plain', 0.5),
    rgb(0x1b1b1d),
    20,
  );
  lathe(
    b,
    [0, 0.05, 0],
    [
      [0.085, 0],
      [0.083, 0.1],
      [0.06, 0.15],
      [0, 0.165],
    ],
    stuff('light', 1, 0.72),
    rgb(0xff8a0a),
    20,
  );
};

/** netted, on its side: thinner at the end where the star would go */
function fir(b: MeshBuilder) {
  const r = seeded(24),
    green = stuff('cloth', 0.95, 0.4);
  tube(
    b,
    [
      [0, 0, 1.05, 0],
      [0, 0, 1, 0.2],
      [0.01, 0.02, 0.55, 0.27],
      [0, 0.01, -0.2, 0.21],
      [0, 0, -0.9, 0.12],
      [0, 0, -1.35, 0],
    ],
    green,
    (u, v) => rgb([0x20402a, 0x2a5233, 0x18341f][Math.floor((u * 37 + v * 53) % 3)], 0.7 + 0.3 * r()),
    18,
  );
  tube(
    b,
    [
      [0, 0, 1, 0.045],
      [0, 0, 1.22, 0.045],
      [0, 0, 1.225, 0],
    ],
    stuff('varnish', 0.8),
    rgb(0x6b4a2c),
    10,
  );
  for (const z of [0.6, -0.35]) {
    const w = z > 0 ? 0.3 : 0.24;
    tube(
      b,
      [
        [-0.55, -0.18, z, 0.012],
        [-w, 0.12, z, 0.012],
        [0, w + 0.01, z, 0.012],
        [w, 0.12, z, 0.012],
        [0.55, -0.18, z, 0.012],
      ],
      stuff('plain', 0.6),
      rgb(0xc8342a),
      6,
      [0, 0, 1],
    );
  }
}

/** two wheels, a drawbar, a mast, and the city's opinion */
function trailer(b: MeshBuilder) {
  const orange = stuff('plain', 0.45),
    O = rgb(0xe8641b),
    black = rgb(0x111214),
    grey = rgb(0x8d9093),
    steel = stuff('metal', 0.5);
  b.box([0, 0.5, 0], [0.75, 0.06, 0.55], orange, O);
  b.box([0, 0.72, 0], [0.42, 0.18, 0.32], orange, O);
  b.box([0, 1.2, 0], [0.05, 0.55, 0.05], steel, grey);
  b.box([0, 2.3, 0], [1.16, 0.68, 0.07], stuff('plain', 0.5), black);
  tube(
    b,
    [
      [0, 0.5, 0.5, 0.035],
      [0, 0.42, 1.5, 0.035],
    ],
    steel,
    grey,
    8,
  );
  for (const s of [-1, 1]) {
    tube(
      b,
      [
        [s * 0.8, 0.3, 0, 0],
        [s * 0.801, 0.3, 0, 0.3],
        [s * 0.97, 0.3, 0, 0.3],
        [s * 0.971, 0.3, 0, 0],
      ],
      stuff('plain', 0.8),
      black,
      20,
      [0, 0, 1],
    );
    tube(
      b,
      [
        [s * 0.7, 0.02, -0.5, 0.025],
        [s * 0.7, 0.5, -0.5, 0.025],
      ],
      steel,
      grey,
      8,
      [0, 0, 1],
    );
  }
}

/** All of the snow of one front yard. The mitten is a left one. */
function snowman(b: MeshBuilder) {
  const I = quat.identity(),
    snow = stuff('snow', 0.9, 0.25),
    white = rgb(0xffffff),
    coal = stuff('plain', 0.8),
    black = rgb(0x141414),
    stick = stuff('varnish', 0.8),
    wood = rgb(0x5c4030),
    red = rgb(0xb3261e),
    wool = stuff('cloth', 0.95, 0.4);
  pebble(b, [0, 0.075, 0], [0.105, 0.09, 0.105], 0.97, snow, white, I, 28, 18);
  pebble(b, [0.004, 0.205, 0], [0.078, 0.07, 0.078], 0.97, snow, white, I, 26, 16);
  pebble(b, [-0.003, 0.305, 0], [0.056, 0.053, 0.056], 0.97, snow, white, I, 24, 14);
  for (const s of [-1, 1]) {
    pebble(b, [s * 0.02 - 0.003, 0.318, -0.052], [0.006, 0.006, 0.005], 0.9, coal, black, I, 8, 6);
    tube(
      b,
      [
        [s * 0.07, 0.215, 0, 0.004],
        [s * 0.13, 0.25, -0.01, 0.0035],
        [s * 0.185, 0.262 + s * 0.02, -0.02, 0.002],
      ],
      stick,
      wood,
      6,
    );
    tube(
      b,
      [
        [s * 0.13, 0.25, -0.01, 0.003],
        [s * 0.15, 0.285, 0, 0.0015],
      ],
      stick,
      wood,
      5,
    );
  }
  for (let i = 0; i < 3; i++)
    pebble(
      b,
      [0.004, 0.17 + i * 0.03, -0.079 + Math.abs(i - 1) * 0.004],
      [0.005, 0.005, 0.004],
      0.9,
      coal,
      black,
      I,
      8,
      6,
    );
  tube(
    b,
    [
      [-0.003, 0.303, -0.05, 0.0095],
      [-0.001, 0.301, -0.085, 0.005],
      [0, 0.299, -0.112, 0],
    ],
    stuff('plain', 0.6),
    rgb(0xe8721c),
    10,
  );
  pebble(b, [-0.003, 0.366, 0.004], [0.046, 0.034, 0.05], 0.85, wool, red, quat.axis([1, 0, 0], 0.15), 20, 12);
  pebble(b, [-0.05, 0.363, 0], [0.016, 0.024, 0.017], 0.9, wool, red, quat.axis([0, 0, 1], 0.7), 12, 8);
  pebble(b, [-0.003, 0.341, 0.002], [0.056, 0.012, 0.058], 0.7, wool, rgb(0x8e1c16), I, 20, 8);
}

// ---------------------------------------------------------------- for the test pilot
/** He thinks that every street is flat and has half its grip. Here he hears what the next hundred and fifty metres of
 *  his line really allow: corners, cars at an angle, the end of the drive, and a brake that does little on the way
 *  down. */
function prudent(m: MissionRun, ice: ReturnType<typeof winter>, way: ReturnType<typeof dodge>) {
  const { gps } = core(m),
    STEP = 3;
  let cap = 99,
    tick = 0,
    last: Path | null = null,
    at = 0;
  m.cleanup(() => {
    m.advice.cap = undefined;
  });
  m.onUpdate(dt => {
    const P = way.lane,
      c = m.ctx.player.pos;
    if ((tick -= dt) > 0 || !P) return;
    tick = 0.2;
    at = P.find(
      c[0],
      c[2],
      last ? (at * P.length) / last.length : (gps.along * P.length) / Math.max(1, gps.path?.length ?? 1),
      40,
      120,
    ).s;
    last = P;
    let v2 = 1e4;
    for (let d = 150; d >= 0; d -= STEP) {
      // from there back to here
      const s = at + d;
      if (s > P.length + STEP) continue;
      const p = P.at(s),
        up = (P.at(s + 8)[1] - P.at(Math.max(0, s - 8))[1]) / 16,
        g = (ice.cover * (ice.swept(p, 5) ? GRIP.plowed : white(icy(up))) + (1 - ice.cover) * 0.7) * 1.5 * 9.81,
        bend = Math.abs(wrapPi(P.yaw(s + 2, 5) - P.yaw(Math.max(0, s - 7), 5))) / 9;
      v2 = Math.min(
        v2 + 2 * STEP * Math.max(0.4, 0.5 * g + 9.81 * up),
        (0.55 * g) / Math.max(bend, 1e-4),
        P.length - s < 4 ? 0.5 : 1e4,
        way.spots.some(q => flat(q, p) < 48) ? 150 : 1e4,
      );
    }
    const want = Math.max(1.5, Math.sqrt(v2));
    if (Math.abs(want - cap) > 0.6) {
      cap = want;
      m.advice.cap = cap < 60 ? cap : undefined;
    }
  });
}

/** Which cars have been given up, and that a plow may be passed on the left as long as the street is wide. On snow it
 *  takes forty metres to change a lane. */
function dodge(
  m: MissionRun,
  C: MissionCourse,
  list: Given[],
  p?: Plow,
  until = 0,
): { /** where he has to go round something */ spots: Vec3[]; /** the lane he follows */ lane: Path | null } {
  const spots = list.map(g => C.at(g.s).pos),
    way = { spots: spots.filter((_, i) => list[i].give), lane: null as Path | null };
  let by = false,
    at: number[] = [];
  const line = pilotLine(m, (s, L, P) => {
    if (P !== way.lane) {
      way.lane = P;
      at = spots.map(q => {
        const f = P.find(q[0], q[2]);
        return f.d < 12 ? f.s : -999;
      });
    }
    return list.reduce(
      (r, g, i) => r + g.give * (1 - smoothstep(8, 48, Math.abs(s - at[i]))),
      by ? -3.5 * clamp((L - s) / 40) : 0,
    );
  });
  if (p)
    m.onUpdate(() => {
      const q = m.ctx.player.pos,
        f = p.path.find(q[0], q[2]),
        now = f.d < 12 && f.s < until && p.v > 5 && p.s - p.actor.length - f.s < 32 && f.s - p.s < 14;
      if (now !== by) {
        by = now;
        line.again();
      }
    });
  return way;
}

/** Nobody can be asked to stop for a red light on a hill where nobody can start again: it turns as the car comes. */
function waved(m: MissionRun) {
  const { ctx } = m,
    { signals } = ctx.city,
    was = new Map<number, number>();
  m.cleanup(() => {
    for (const [i, o] of was) signals[i].offset = o;
  });
  m.onUpdate(() => {
    const R = core(m).rules.ahead;
    if (!R || R.state === 2 || R.dist > 75) return;
    const S = signals[R.signal];
    if (!was.has(R.signal)) was.set(R.signal, S.offset);
    S.offset = ctx.time - S.groups[R.group].green[0] - 0.1;
  });
}

// ---------------------------------------------------------------- the mission
const M14: MissionDef = {
  ...dossier('M14'),
  intro(m) {
    // how much is down, what it has done to a plow, and to everybody else
    const W = ways(m),
      r = ruler(m, W.A).k,
      k = hilly(m, { pos: W.one.at(AT - 9.7).pos, yaw: W.one.at(AT - 5).yaw }),
      h = hilly(m, W.A.at(W.small ? 60 : 176));
    return shots(m, [
      { s: 1.3, from: r(0.08, 0.1, -0.36), to: r(0.06, 0.1, -0.3), look: r(-0.01, 0.07, 0), fov: 30 },
      { s: 1.3, from: k(3.2, 0.5, -2.6), to: k(3, 0.55, -2), look: k(0, 1.3, 3.4), fov: 48 },
      { s: 1.4, from: h(-1.7, 0.9, 0), to: h(-1.7, 1.1, 6), look: h(-3.4, 1.4, 90), fov: 40 },
    ]);
  },
  outro(m) {
    // the last plow goes to work, and what is left of the emergency
    const [x, y, z, yaw, a, b, c, turn] = m.state.end as number[],
      e = hilly(m, { pos: [x, y, z], yaw }),
      f = hilly(m, { pos: [a, b, c], yaw: turn });
    return shots(m, [
      { s: 6.8, from: e(-1.7, 0.5, -8.5), to: e(-1.75, 0.55, -8), look: e(-3.3, 1.3, 14), fov: 42 },
      {
        s: 36,
        from: f(-0.35, 0.3, 1.15),
        to: f(-2.2, 6.5, 7.5),
        look: f(0.12, 0.24, 0),
        lookTo: f(0.5, 0.6, -5),
        fov: 34,
        fovTo: 46,
      },
    ]);
  },
  async run(m) {
    honest(m);
    const { ctx } = m,
      W = ways(m),
      { small, A, B, D } = W,
      k = small ? A.length / 375 : 1,
      along = (C: MissionCourse) => {
        const P = new Path(C.pts);
        let s = 0;
        return () => {
          const p = ctx.player.pos,
            f = P.find(p[0], p[2], s, 60, 200);
          if (f.d < 45) s = f.s;
          return s;
        };
      },
      shut = () => ctx.audio.play('thud', { pos: around(ctx.player.pos, ctx.player.yaw)(1, 0.8, 0), gain: 0.8 });
    m.sky({ weather: 'snow' });
    m.sky({ hour: 17.3, seconds: 400 });
    quiet(m, 0.13);
    m.clock.limit = 504 * m.pace;
    m.clock.failText = 'It melted on its own';
    const one = plow(m, new Path(W.one.pts), { s: AT, end: W.one.length - 14 }),
      two = plow(m, new Path(W.two.pts), { s: AT, end: W.two.length - 14 }),
      three = plow(m, W.three, { s: 12, end: 160, calm: true }),
      ice = winter(m, [one, two]),
      show = readout(m, 'grip');
    if (!small) {
      carpet(m, A, 'a', A.length, undefined, 12);
      carpet(m, W.one, 'b', 1150, one);
      carpet(m, W.two, 'd', 850, two);
      given(m, W);
    }
    const two2 = ruler(m, A);
    sign(m, { w: 0.032, h: 0.3, draw: SCALE, pos: [two2.pos[0], two2.pos[1] + 0.15, two2.pos[2]], yaw: two2.yaw });
    place(
      m,
      'two-centimetres',
      b =>
        pebble(
          b,
          [0, 0, 0.02],
          [0.55, 0.02, 0.4],
          0.9,
          stuff('snow', 0.9, 0.1),
          rgb(0xffffff),
          quat.identity(),
          40,
          12,
        ),
      two2.pos,
      two2.yaw,
    );
    m.onUpdate(() => {
      const rain = ice.cover < 0.4;
      show(
        !m.clock.running
          ? null
          : ice.back
            ? 'Sliding back'
            : rain
              ? 'Rain'
              : ice.clear
                ? 'Plowed'
                : ice.steep > 0.5
                  ? 'Slippery'
                  : 'Snow',
        rain ? 1 : ice.grip / 0.5,
        ice.back,
      );
    });
    chat(m, 'slid', { on: 'slid' }, [['SHAUNA', 'Take a run at it this time.']], 5);
    chat(m, 'slid2', { when: () => ice.slid > 1 }, [['SHAUNA', 'So. We live here.']], 5);
    /** The clock stands, she gets out, and it takes as long as it takes. `act` gets the ground behind the plow and
     *  around the car. */
    const word = (p: Plow, act: (tail: Frame, car: Frame) => Promise<void>) =>
      m.stage('Wait for the plow', async () => {
        m.clock.running = false;
        still(m);
        shut();
        await act(
          hilly(m, { pos: p.path.at(p.s - p.actor.length), yaw: p.actor.yaw }),
          hilly(m, { pos: ctx.player.pos, yaw: ctx.player.yaw }),
        );
        if (!p.going) p.go();
        shut();
        still(m, false);
        m.clock.running = true;
      });
    const behind = (c: Frame, s: number): Shot => ({
        s,
        from: c(-2.7, 1.45, -6.4),
        to: c(-2.45, 1.5, -5.6),
        look: c(0.5, 1.1, 16),
        fov: 48,
      }),
      goal = (C: MissionCourse) => C.at(STOP).pos,
      stop = { stop: true, radius: 11, arriving: 'Stop behind the plow' };

    m.cue('start');
    m.cue('+6 s', { after: 6 });
    await m.stage("Don't stop on the hill", async () => {
      const s = along(A);
      m.cue('hill', { when: () => s() > 135 * k });
      m.cue('abandoned car', { when: () => s() > 250 * k });
      waved(m);
      prudent(m, ice, dodge(m, A, small ? [] : GIVEN.A));
      await m.drive(small ? 'M14a' : goal(W.one), { via: small ? [] : ['bathurst-davenport'], ...stop });
    });
    await word(one, async (t, c) => {
      // wheels, a push, a road
      const her = cast(m, 'shauna', t(0.62, 0, -0.48), one.actor.yaw, { arms: 'o_push' });
      m.on({ after: 2.4 }, () => one.go());
      m.on({ after: 5.8 }, () => {
        her.pose('idle');
        her.at(c(1.4, 0, 6), ctx.player.yaw + Math.PI);
        her.to(c(1.6, 0, 0.3), ctx.player.yaw + Math.PI / 2);
      });
      void m.cue('plow 1').catch(() => {});
      await glance(
        m,
        [
          { s: 2.6, from: t(3.1, 0.42, -2), to: t(2.8, 0.45, -1.7), look: t(0.4, 0.95, 1.8), fov: 48 },
          { s: 3.2, from: t(2.75, 0.5, 26), to: t(2.8, 0.55, 25.3), look: t(0, 1.4, 11), fov: 36 },
          behind(c, 3.2),
        ],
        1.2,
      );
      her.remove();
    });
    await m.stage('Second plow: top of Poplar Plains', async () => {
      const s = along(B),
        Q = B.length / 1877;
      m.cue('Davenport', { when: () => s() > 235 * Q });
      chat(m, 'polite', { after: 3 }, [['SHAUNA', 'He only wanted somebody to tell him it was all right.']], 6);
      chat(m, 'steep', { when: () => s() > 1120 * Q }, [['SHAUNA', 'This is the steep one. Same advice.']], 8);
      chat(
        m,
        'bold',
        { when: () => one.v > 5 && s() > one.s + 6 && s() < 1000 },
        [['SHAUNA', "You've passed the plow, my love. Nobody passes the plow."]],
        6,
      );
      waved(m);
      prudent(m, ice, dodge(m, B, small ? [] : GIVEN.B, one, 860 * Q));
      await m.drive(small ? 'M14b' : goal(W.two), {
        via: small ? [] : ['davenport-poplar-plains', 'poplar-plains-edmund', 'avenue-edmund'],
        ...stop,
      });
    });
    await word(two, async (t, c) => {
      // this one is not stuck
      const her = cast(m, 'shauna', t(-1.85, 0, 8.5), two.actor.yaw - Math.PI / 2, { stance: 'talk' });
      m.on({ after: 5.4 }, () => two.go());
      m.on({ after: 7 }, () => {
        her.pose('idle');
        her.at(c(1.4, 0, 5), ctx.player.yaw + Math.PI);
        her.to(c(1.6, 0, 0.3), ctx.player.yaw + Math.PI / 2);
      });
      void core(m).talk.say(
        [
          ['SHAUNA', "What's wrong with this one?"],
          ['BEV', "He says he's waiting for the plow."],
          ['SHAUNA', "He's sitting in the plow."],
        ],
        { prio: 1, ttl: 12 },
      );
      await glance(
        m,
        [
          { s: 5.4, from: t(-5, 1.55, 12.4), to: t(-4.5, 1.6, 11.8), look: t(-1.2, 1.6, 8.2), fov: 40 },
          { s: 3.6, from: t(-1.2, 2.7, -9), to: t(-1, 2.9, -7.6), look: t(0, 1.5, 40), fov: 42 },
          behind(c, 2),
        ],
        1.2,
      );
      her.remove();
    });
    await m.stage('Last plow: bottom of Park Road', async () => {
      const s = along(D),
        Q = D.length / 2094;
      m.sky({ weather: 'snow' });
      m.on({ when: () => s() > 760 * Q }, () => m.sky({ weather: 'rain', seconds: 16 }));
      chat(
        m,
        'army',
        { when: () => s() > 1330 * Q },
        [
          ['BEV', 'In ninety-nine the mayor called in the army for this.'],
          ['SHAUNA', 'How much was it?'],
          ['BEV', 'A metre. In two weeks.'],
          ['SHAUNA', "That's a Tuesday."],
        ],
        16,
      );
      prudent(m, ice, dodge(m, D, [], two, 700 * Q));
      await m.drive(D.at(D.length - 26).pos, {
        via: small ? [] : ['avenue-davenport', 'church-davenport', 'church-park'],
        stop: true,
        radius: 9,
        arriving: 'Stop at the plow',
      });
    });

    const p = ctx.player,
      e = hilly(m, { pos: p.pos, yaw: p.yaw }),
      q = curb(m, D, D.length - 21, 1, 1.2),
      foot = q?.pos ?? e(3.6, 0, 5),
      turn = q?.yaw ?? p.yaw + Math.PI / 2,
      f = hilly(m, { pos: foot, yaw: turn }),
      man = copies(m, 'snowman', 1, snowman),
      S = quat.fromYaw(turn);
    let t = 0;
    m.state.end = [...p.pos, p.yaw, ...foot, turn];
    m.onUpdate(dt => {
      t += dt;
      const gone = clamp(t / 45);
      man.put(0, foot, quat.mul(S, quat.axis([0, 0, 1], 0.12 * gone)), [
        1 + 0.1 * gone,
        1 - 0.4 * gone,
        1 + 0.1 * gone,
      ]);
    });
    cast(m, 'shauna', f(0.75, 0, -0.35), turn + 1.1, { arms: 'o_pocket' });
    m.finish({
      lines: [
        ['Snow', '2 cm'],
        ['Plows', '3 of 3'],
        ['Slid back', ice.slid ? `${ice.slid} ${ice.slid > 1 ? 'times' : 'time'}` : 'Not once'],
      ],
    });
    m.on({ after: 1.2 }, () => three.go());
    await m.wait(1.6);
    await m.cue('plow 3');
    await m.wait(1);
    await m.cue('end');
    await m.wait(4.5);
  },
};

export default M14;
