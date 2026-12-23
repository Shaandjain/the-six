/** What is odd about some of the races (dossier section 6, last column): a bell, a streetcar with a head start, the
 *  subway, deer, fruit, and a sigh for every left turn. Each one sets its own scene and may hand back lines for the
 *  results card. */
import type { MissionRun } from '../api';
import type { Vec3 } from '../../core/math';
import { quat, v3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import type { Missions } from '.';
import { deer as herd } from './deer';
import type { Field } from './field';
import { tram } from './parts_cars';
import { copies, of, pillow, rgb } from './parts_b';
import { bar } from './parts_world';
import { clamp, seeded, wrapPi } from './run_math';
import { courseOf, flat, Path } from './run_route';

type Odd = (m: MissionRun, F: Field, M: Missions) => (() => [string, string][]) | void;
export const ODD: Record<string, Odd> = { R02: bell, R03: spadina, R04: subway, R06: ravine, R08: crates, R09: rights };

/** The market is closed on Sundays. Nobody told the bell. */
function bell(m: MissionRun) {
  const { audio, city } = m.ctx,
    at = city.poi('bay-king')?.pos;
  m.on({ when: () => m.clock.running }, () => audio.play('bell'));
  m.on({ near: 'bay-king', r: 110 }, () => audio.play('bell', at && { pos: at }));
}

/** The 510 on its own track: a minute ahead, 50 km/h and three stops. Nobody who drives properly sees it again after
 *  Dundas. */
function spadina(m: MissionRun, _F: Field, M: Missions) {
  const S = M.streets,
    { city } = m.ctx,
    a = S.where('spadina-queens-quay'),
    pts = S.track([a[0], 0, a[2] - 45], 0, S.where('harbord-spadina'));
  if (!pts) return;
  // where its three stops are: at the islands of the city, or 16 m before the crossing where there is none
  const C = courseOf(S, pts),
    P = new Path(pts),
    stops = (
      [
        ['King', [-1254, 0, 424]],
        ['Dundas', S.where('dundas-spadina')],
        ['Harbord', S.where('harbord-spadina')],
      ] as [string, Vec3][]
    ).map(([id, q], i) => {
      const near = city.stops
        .flatMap(t => {
          const l = city.lanes[t.lane];
          if (!l || t.kind !== 'streetcar') return [];
          const p = new Path(l.pts).at(t.s),
            f = P.find(p[0], p[2]);
          return f.d < 1.6 && flat(p, q) < 75 ? [{ s: f.s, d: flat(p, q) }] : [];
        })
        .sort((x, y) => x.d - y.d)[0];
      return { id, s: near?.s ?? P.find(q[0], q[2]).s - 16, dwell: i === 2 ? 600 : 14 };
    });
  const crossings: [string, number][] = [
      ['Lake Shore', 1223],
      ['Front', 747],
      ['King', 424],
      ['Queen', 52],
      ['Dundas', -433],
      ['College', -1212],
      ['Harbord', -1605],
    ],
    signs: readonly string[] = m.ctx.r.modules.vehicles?.signs ?? [],
    T = tram(m, {
      course: C,
      stops,
      from: 30,
      hold: -60,
      pace: 11.6,
      route: '510',
      sign: Math.max(
        0,
        signs.findIndex(s => s.startsWith('510')),
      ),
      seed: 510,
    });
  let caught = '';
  m.onUpdate(() => {
    if (caught || !m.clock.running) return;
    const p = m.ctx.player.pos,
      f = P.find(p[0], p[2]);
    if (f.d < 40 && f.s > T.s + 3) {
      caught = crossings.reduce((b, c) => (Math.abs(c[1] - p[2]) < Math.abs(b[1] - p[2]) ? c : b))[0];
      m.ctx.hud.toast('Passed the 510', `at ${caught}`, 1.8);
    }
  });
  return () => [['The 510', caught ? `passed at ${caught}` : 'got there first']] as [string, string][];
}

/** One of these is faster than the subway: where a train would be that left Broadview with the green light (minutes by
 *  timetable, est.) */
function subway(m: MissionRun) {
  const L: [string, number][] = [
    ['Castle Frank', 2],
    ['Sherbourne', 4],
    ['Bloor–Yonge', 6],
    ['Bay', 7],
    ['St. George', 9],
    ['Spadina', 10],
    ['Bathurst', 11.5],
  ];
  return () => [['Line 2', `next stop ${(L.find(l => l[1] * 60 > m.clock.t) ?? L[6])[0]}`]] as [string, string][];
}

/** Every turn is a right. A left is +10 s and a sigh. */
function rights(m: MissionRun, F: Field) {
  if (F.line.turns.some(t => t.left)) return; // a map without these streets: nobody can be asked for the impossible
  const p = m.ctx.player,
    log: [metres: number, heading: number][] = [],
    SIGHS = ['[sighs]', '[sighs again]', '[has stopped sighing]'];
  let n = 0,
    cool = 0,
    yaw = p.yaw,
    sum = 0,
    way = 0;
  m.onUpdate(dt => {
    const turn = wrapPi(p.yaw - yaw);
    yaw = p.yaw;
    way += Math.abs(p.speed) * dt;
    cool -= dt;
    if (Math.abs(turn) > 0.3) log.length = 0;
    else sum += turn; // a jump is a rewind, not a turn
    if (!log.length || way - log[log.length - 1][0] > 2) log.push([way, sum]);
    while (way - log[0][0] > 34) log.shift();
    if (!m.clock.running || cool > 0 || sum - log[0][1] < 1.13) return;
    cool = 9;
    log.length = 0;
    m.penalty(10, 'A left');
    void m.say('BEV', SIGHS[Math.min(n++, 2)]);
  });
  return () => [['Left turns', n ? String(n) : 'none']] as [string, string][];
}

// ---------------------------------------------------------------- Kensington, before anybody is up
const FRUIT: [string, number][] = [
    ['Mangoes', 0xf0a62c],
    ['Limes', 0x78b034],
    ['Papayas', 0xe08a36],
    ['Dragon fruit', 0xd23070],
    ['Oranges', 0xf28a1e],
    ['Avocados', 0x46542a],
    ['Tomatoes', 0xcc2e20],
    ['Plums', 0x5a2a4e],
    ['Lemons', 0xf2d23a],
    ['Apples', 0xb8322a],
  ],
  R = 0.052;

const ball =
  (r: number) =>
  (b: MeshBuilder, x = 0, y = 0, z = 0) =>
    pillow(b, [x, y, z], [r, r, r], r * 0.98, 0, { mat: of('plain', 0.38), color: rgb(0xffffff), n: 1 });

/** a crate of thin slats, 56 x 36 cm */
const box = (b: MeshBuilder) => {
  const W = 0xff8fb4d2,
    slat = (a: Vec3, c: Vec3, w: number, h: number) => bar(b, a, c, w, h, MAT.wood, W);
  for (const x of [-0.27, 0.27]) for (const z of [-0.17, 0.17]) slat([x, 0, z], [x, 0.27, z], 0.016, 0.016);
  for (const y of [0.05, 0.14, 0.23]) {
    for (const z of [-0.182, 0.182]) slat([-0.28, y, z], [0.28, y, z], 0.005, 0.034);
    for (const x of [-0.284, 0.284]) slat([x, y, -0.18], [x, y, 0.18], 0.005, 0.034);
  }
  for (let i = -3; i <= 3; i++) slat([i * 0.08, 0.02, -0.17], [i * 0.08, 0.02, 0.17], 0.034, 0.005);
};

const heap = (b: MeshBuilder) => {
  const rnd = seeded(9),
    f = ball(R);
  for (let l = 0; l < 2; l++)
    for (let i = 0; i < 5 - l; i++)
      for (let k = 0; k < 3 - l; k++)
        f(
          b,
          (i - (4 - l) / 2) * 0.103 + (rnd() - 0.5) * 0.01,
          0.185 + l * 0.078,
          (k - (2 - l) / 2) * 0.107 + (rnd() - 0.5) * 0.01,
        );
};

/** Ten crates of fruit beside the ideal line. Each one is worth two seconds, and there is only one of each. */
function crates(m: MissionRun, F: Field) {
  const { ctx } = m,
    p = ctx.player,
    L = F.line,
    lap = L.gates[4] ?? L.goal,
    N = FRUIT.length,
    gone = new Set<number>(),
    rnd = seeded(23);
  const at = FRUIT.map((_, i) => {
    let s = 26 + ((lap - 40) * (i + 0.5)) / N;
    for (const g of L.gates.slice(0, 5)) if (Math.abs(s - g) < 17) s = g + 17;
    const [lo, hi] = L.beside(s),
      x = i % 2 ? lo - 0.95 : hi + 0.95,
      a = L.path.at(s),
      y = L.path.yaw(s, 6),
      q: Vec3 = [a[0] + Math.cos(y) * x, a[1], a[2] - Math.sin(y) * x];
    q[1] = ctx.city.ground(q[0], q[2], a[1]).y;
    return { pos: q, yaw: y + (rnd() - 0.5) * 0.7 };
  });
  const B = copies(m, 'crate', N, box),
    H = copies(m, 'crate-fruit', N, heap),
    show = () =>
      at.forEach((c, i) => {
        const q = quat.fromYaw(c.yaw),
          hidden = gone.has(i);
        B.put(i, c.pos, q, 1, { hidden });
        H.put(i, c.pos, q, 1, { hidden, tint: rgb(FRUIT[i][1]) });
      });
  show();
  const still = (i: number) => ({
      pos: at[i].pos,
      vel: [0, 0, 0] as Vec3,
      yaw: at[i].yaw,
      half: [0.28, 0.15, 0.28] as Vec3,
    }),
    fence = () => {
      F.extra = at.flatMap((_, i) => (gone.has(i) ? [] : [still(i)]));
    };
  fence();
  // what was in it: seventy pieces that bounce, roll and stay where they end up
  const K = 70,
    loose = copies(m, 'fruit', K, b => ball(R)(b)),
    bits = Array.from({ length: K }, () => ({ p: [0, -50, 0] as Vec3, v: [0, 0, 0] as Vec3, t: 99, c: 0, floor: 0 }));
  let next = 0;
  const burst = (i: number) => {
    const c = at[i].pos;
    for (let k = 0; k < 13; k++) {
      const f = bits[next++ % K];
      f.p = [c[0] + (rnd() - 0.5) * 0.4, c[1] + 0.15 + rnd() * 0.25, c[2] + (rnd() - 0.5) * 0.3];
      f.v = [
        p.vel[0] * (0.35 + rnd() * 0.75) + (rnd() - 0.5) * 5,
        1.5 + rnd() * 4.5,
        p.vel[2] * (0.35 + rnd() * 0.75) + (rnd() - 0.5) * 5,
      ];
      f.t = 0;
      f.c = rgb(FRUIT[i][1]);
      f.floor = c[1] + R;
    }
    ctx.audio.play('wood', { pos: c, gain: 0.9 });
    ctx.fx.debris(c, 'dirt', 0.35, p.vel);
    ctx.input.rumble(0.35, 0.5, 90);
  };
  m.use({
    update(dt) {
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      at.forEach((q, i) => {
        if (gone.has(i)) return;
        const dx = q.pos[0] - p.pos[0],
          dz = q.pos[2] - p.pos[2];
        if (
          Math.abs(dx * c - dz * s) > p.dims.width / 2 + 0.24 ||
          Math.abs(dx * s + dz * c) > p.dims.length / 2 + 0.2 ||
          !m.clock.running
        )
          return;
        gone.add(i);
        burst(i);
        m.clock.penalty -= 2;
        ctx.hud.toast(FRUIT[i][0], '−2 s', 1.2);
        show();
        fence();
      });
      bits.forEach((f, i) => {
        if (f.t > 12) return;
        f.t += dt;
        f.v[1] -= 9.81 * dt;
        f.p = v3.mad(f.p, f.v, dt);
        if (f.p[1] < f.floor) {
          const hop = f.v[1] < -0.7,
            k = hop ? 0.82 : Math.exp(-1.1 * dt);
          f.p[1] = f.floor;
          f.v = [f.v[0] * k, hop ? -f.v[1] * 0.38 : 0, f.v[2] * k];
        }
        loose.put(i, f.p, [0, 0, 0, 1], 1, { tint: f.c });
      });
    },
    save: () => [...gone],
    load: (g: number[]) => {
      gone.clear();
      for (const i of g) gone.add(i);
      show();
      fence();
    },
  });
  return () => [['Fruit', `${gone.size} of ${N}`]] as [string, string][];
}

// ---------------------------------------------------------------- half past six in the ravine
/** Two families cross Rosedale Valley Road in the fog. Slow down and they walk on, politely; anybody who makes them
 *  jump pays five seconds and the chain. */
function ravine(m: MissionRun, F: Field, M: Missions) {
  const { ctx } = m,
    p = ctx.player,
    L = F.line,
    g0 = L.gates[1] ?? L.goal * 0.3,
    g1 = L.gates[2] ?? L.goal * 0.8,
    H = herd(m, 4),
    KMH50 = 14;
  let jumped = 0,
    polite = 0;
  // each pair: one that crosses and one that stays in the bushes
  const pairs = [0.36, 0.71].map((k, n) => {
    const s = g0 + (g1 - g0) * k,
      a = L.path.at(s),
      yaw = L.path.yaw(s, 8),
      side = n ? -1 : 1,
      w = (ctx.city.nearestRoad(a[0], a[2], a[1], 20)?.edge.width ?? 8) / 2,
      put = (x: number, ahead: number): Vec3 => {
        const q: Vec3 = [
          a[0] + Math.cos(yaw) * x - Math.sin(yaw) * ahead,
          a[1],
          a[2] - Math.sin(yaw) * x - Math.cos(yaw) * ahead,
        ];
        q[1] = ctx.city.ground(q[0], q[2], a[1]).y;
        return q;
      };
    const [one, two] = [H.all[n * 2], H.all[n * 2 + 1]];
    one.antlers = n === 0;
    two.size = 0.86;
    return { s, side, w, put, yaw, one, two, state: 0, t: 0 };
  });
  type Pair = (typeof pairs)[number];
  const rest = (q: Pair) => {
    const { one, two, side, w, yaw } = q;
    q.state = q.t = 0;
    one.pos = q.put(side * (w + 1.5), 0);
    one.yaw = yaw + side * 1.1;
    two.pos = q.put(side * (w + 4.2), 3);
    two.yaw = yaw - side * 0.5;
    for (const d of [one, two]) {
      d.v = d.flag = d.look = 0;
      d.down = 1;
      d.shown = true;
    }
  };
  pairs.forEach(rest);
  const go = (d: Pair['one'], to: Vec3, v: number, dt: number) => {
    const dx = to[0] - d.pos[0],
      dz = to[2] - d.pos[2],
      l = Math.hypot(dx, dz);
    d.v = l < 0.15 ? 0 : v;
    if (l < 0.15) return true;
    const k = Math.min(l, v * dt);
    d.yaw += clamp(wrapPi(Math.atan2(-dx, -dz) - d.yaw), -5 * dt, 5 * dt);
    d.pos = [d.pos[0] + (dx / l) * k, 0, d.pos[2] + (dz / l) * k];
    d.pos[1] = ctx.city.ground(d.pos[0], d.pos[2], to[1] + 1).y;
    return false;
  };
  m.use({
    update(dt) {
      let road = false;
      for (const q of pairs) {
        const gap = q.s - F.me,
          v = Math.abs(p.speed),
          { one, two, side, w } = q;
        q.t += dt;
        if (Math.abs(gap) > 260) continue;
        if (q.state === 0) {
          one.down = two.down = gap < 150 ? 0 : 1;
          if (
            gap < Math.max(95, v * 4) &&
            gap > 0 &&
            m.clock.running &&
            !F.racers.some(r => {
              const d = q.s - r.r.driver.s;
              return d > -6 && d < 60;
            })
          ) {
            q.state = 1;
            q.t = 0;
          }
        } else if (q.state === 1) {
          road = true;
          const there = go(one, q.put(side * 0.4, 0), 2.6, dt);
          one.look = side * (there ? 1.25 : 0.5);
          if (gap < -3) q.state = 2;
          else if (v < KMH50 && gap < 48) {
            q.state = 2;
            polite++;
            M.skills.kind('After you');
          } else if (gap < Math.max(15, v * 0.55)) {
            q.state = 3;
            q.t = 0;
            jumped++;
            m.penalty(5, 'A deer had to jump');
            ctx.bus.emit('dodge', { pos: [...one.pos], id: -1 });
          }
        }
        // politely across; or gone, in long jumps
        else if (q.state === 2) {
          road = gap > 0 && Math.abs(flat(one.pos, q.put(-side * (w + 6), -2))) > 6;
          if (go(one, q.put(-side * (w + 6), -2), 2.4, dt)) {
            one.down = 1;
            one.look = 0;
          } else one.look = side * 0.9;
        } else if (q.state === 3) {
          one.flag = two.flag = 1;
          if (go(one, q.put(-side * (w + 26), 7), Math.min(9.5, 3 + q.t * 9), dt)) one.shown = false;
          if (go(two, q.put(side * (w + 26), 12), 8, dt)) two.shown = false;
        }
      }
      m.advice.cap = road ? 11.5 : undefined;
      F.extra = pairs
        .filter(q => q.state === 1 || q.state === 2)
        .map(q => ({ pos: q.one.pos, vel: [0, 0, 0] as Vec3, yaw: q.one.yaw, half: [0.5, 0.6, 0.5] as Vec3 }));
      H.draw(dt);
    },
    save: () => pairs.map(q => [q.state, q.t]),
    load: (S: number[][]) => {
      pairs.forEach((q, i) => {
        rest(q);
        if (S[i][0] > 1) {
          q.one.shown = q.two.shown = false;
          q.state = 4;
        }
      });
    },
    /* 4: gone */ dispose() {
      m.advice.cap = undefined;
    },
  });
  return () =>
    [['Deer', jumped ? `${jumped} jumped` : polite ? 'crossed in peace' : 'did not notice you']] as [string, string][];
}
