/** M15 LAST CAR: ten past three, Queen Street, rain. First part: get past the 301 and be standing at a stop when it
 *  opens its doors. Second part: do nothing. The bass is on the next car, which has been behind you since Spadina, and
 *  it comes to whoever stays where he is. The medal is the time to the first pair of open doors. */
import type { MissionCourse, MissionDef, MissionRun } from '../api';
import { clamp, quat, v3, type Quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import {
  aim,
  around,
  cast,
  chat,
  copies,
  core,
  curb,
  glance,
  honest,
  lamp,
  lasting,
  onGround,
  patch,
  pebble,
  pilotLine,
  railcar,
  readout,
  rgb,
  shots,
  stuff,
  tube,
  type Somebody,
} from './parts_c';
import { Timetable, type Actor, type Halt } from './parts_cars';
import { dress, person, type Thing } from './parts_world';
import { flat, Path } from './run_route';
import { dossier } from './run_talk';

interface Stop extends Halt {
  name: string;
}

/** Metres from Spadina, seconds after the start at which the doors open, seconds they stay open: 31 km/h on average, at
 *  Dufferin after 162 s. At night the car skips the stops where nobody stands. */
const FROM = 1290,
  HALTS: [name: string, s: number, at: number, dwell: number][] = [
    ['Ossington Avenue', 1828, 46.5, 9],
    ['Dovercourt Road', 2132, 86.5, 11],
    ['Abell Street', 2345, 122.5, 7],
    ['Dufferin Street', 2657, 161.5, 10.5],
  ];

/** it will not be hurried by more than this, m/s; where the second car keeps out of sight behind the driver, m */
const CRUISE = 14.5,
  SHY = 240;

// ---------------------------------------------------------------- the two cars
const NIGHT = { route: '301', to: 'QUEEN to Long Branch' };

/** The one you chase: keeps its timetable, by its own watch. Whoever stands on the rails holds it up; it rings, and
 *  opens its doors right there when a stop is near. */
function first(m: MissionRun, path: Path, H: Stop[]) {
  const { ctx } = m,
    T = new Timetable(H, H[0].s - (HALTS[0][1] - FROM) * (H[3].s / HALTS[3][1]), 0, 1.35),
    car = railcar(m, path, { ...NIGHT, seed: 301 }),
    last = H[H.length - 1];
  let t = 0,
    on = false,
    stay = 0,
    held = 0,
    bell = 0,
    was = -1;
  const N = {
    actor: car.actor,
    s: T.from,
    v: 0,
    /** the stop where its doors are open, else -1 */
    stop: -1,
    /** it has left the last one */
    gone: false,
    get t() {
      return t;
    },
    /** it stays for at least so many seconds more */
    stayFor(s: number) {
      stay = Math.max(stay, s);
    },
  };
  const step = (dt: number) => {
    on ||= m.clock.running;
    stay -= dt;
    bell -= dt;
    const p = ctx.player,
      now = T.at(t),
      f = path.find(p.pos[0], p.pos[2], Math.max(0, now.s - 60), 100, 160),
      room = f.d < 2.3 && f.s > now.s ? f.s - now.s - p.dims.length / 2 - 1.8 : 99;
    const rate =
      !on || (stay > 0 && now.stop >= 0) ? 0 : now.v > 0.05 ? Math.min(1, Math.sqrt(4 * Math.max(0, room)) / now.v) : 1;
    t += dt * rate;
    held = rate < 0.06 && room < 2 && on ? held + dt : 0;
    if (held > 0.2 && bell <= 0 && now.stop < 0) {
      bell = 3.5;
      ctx.audio.play('gong', { pos: car.actor.pos });
    }
    N.s = now.s;
    N.v = now.v * rate;
    N.stop = now.stop >= 0 ? now.stop : held > 0.7 ? H.findIndex(h => Math.abs(h.s - now.s) < 36) : -1;
    N.gone = t > last.at + last.dwell;
    car.put(N.s, N.v, N.stop >= 0, dt);
    if (N.stop !== was) {
      if (N.stop < 0 && was >= 0) ctx.audio.play('gong', { pos: car.actor.pos, gain: 0.7 });
      was = N.stop;
    }
  };
  step(1e-3);
  m.use({
    update: step,
    save: () => [t, stay],
    load([a, b]) {
      t = a;
      stay = b;
      on = true;
    },
  });
  return N;
}

/** The one behind you. It hangs back until there is somebody to pick up, then it comes, in its own time. */
function second(m: MissionRun, path: Path, front: { s: number; actor: Actor }) {
  const { ctx } = m,
    car = railcar(m, path, { ...NIGHT, seed: 302 });
  let v = 0;
  const N = {
    actor: car.actor,
    poses: car.poses,
    s: -70,
    /** where it is wanted, and in how many seconds */
    goal: null as { s: number; left: number } | null,
    /** it stands there with open doors */
    here: false,
    leave: false,
  };
  const step = (dt: number) => {
    const p = ctx.player,
      f = path.find(p.pos[0], p.pos[2]),
      nose = p.dims.length / 2;
    let want = 0,
      rem = 1e3;
    if (N.leave) {
      N.here = false;
      want = 11;
    } else if (N.goal) {
      const G = N.goal;
      G.left -= dt;
      rem = Math.min(
        G.s - N.s,
        front.s - front.actor.length - 4 - N.s,
        f.d < 2.3 && f.s > N.s ? f.s - nose - 2.5 - N.s : 1e3,
      );
      want = Math.min(rem > 450 ? 24 : CRUISE + 1, rem / Math.max(1.5, G.left - 5), Math.sqrt(2.2 * Math.max(0, rem)));
    } else if (f.s > SHY) want = clamp((f.s - SHY - N.s) * 0.12, 0, CRUISE);
    v += clamp(want - v, -1.7 * dt, 1.2 * dt);
    if (N.goal && !N.leave && rem < 0.25) {
      v = 0;
      if (!N.here) {
        N.here = true;
        ctx.audio.play('gong', { pos: car.actor.pos, gain: 0.8 });
      }
    }
    N.s = Math.min(path.length, N.s + v * dt);
    car.put(N.s, v, N.here, dt);
  };
  step(1e-3);
  m.use({
    update: step,
    save: () => [N.s, v, N.goal],
    load([s, w, g]) {
      N.s = s;
      v = w;
      N.goal = g;
      N.here = false;
    },
  });
  return N;
}

// ---------------------------------------------------------------- the passenger
/** Half the width of a double bass at a height, metres: lower bout, waist, upper bout, shoulders */
const OUTLINE: [y: number, w: number][] = [
  [0.1, 0.02],
  [0.115, 0.15],
  [0.17, 0.27],
  [0.27, 0.335],
  [0.38, 0.342],
  [0.5, 0.3],
  [0.6, 0.235],
  [0.66, 0.222],
  [0.74, 0.223],
  [0.8, 0.245],
  [0.88, 0.264],
  [0.98, 0.262],
  [1.06, 0.225],
  [1.14, 0.15],
  [1.2, 0.075],
  [1.235, 0.03],
];

const outline = (v: number): [number, number] => {
  const n = OUTLINE.length - 1,
    x = clamp(v) * n,
    i = Math.min(n - 1, Math.floor(x)),
    f = x - i,
    P = (k: number) => OUTLINE[Math.max(0, Math.min(n, k))],
    [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)],
    q = (k: 0 | 1) =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * f +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
  return [q(0), Math.max(0.004, q(1))];
};

function bass(b: MeshBuilder) {
  const top = stuff('varnish', 0.22, 0.25),
    flame = stuff('varnish', 0.2, 1),
    ebony = stuff('plain', 0.35),
    honey = rgb(0xb5642a),
    dark = rgb(0x7a3a17),
    black = rgb(0x17120f),
    D = 0.1;
  const plate = (s: 1 | -1, mat: number, color: number) =>
    patch(
      b,
      22,
      48,
      (u, v) => {
        const [y, w] = outline(v),
          x = u * 2 - 1,
          a = 1 - x * x;
        return [x * w * -s, y, s * (D + 0.034 * Math.sqrt(Math.max(0, a)) * Math.min(1, w / 0.12))];
      },
      mat,
      (u, v) => {
        const [, w] = outline(v);
        return rgb(color, 0.55 + 0.45 * clamp((1 - Math.abs(u * 2 - 1)) * w * 18));
      },
    );
  plate(-1, top, 0xb5642a);
  plate(1, flame, 0x9a4c1e);
  for (const s of [-1, 1])
    patch(
      b,
      48,
      3,
      (u, v) => {
        const [y, w] = outline(s > 0 ? u : 1 - u);
        return [s * w * 0.985, y, (v * 2 - 1) * D];
      },
      flame,
      dark,
    );
  const F = -D - 0.03;
  for (const s of [-1, 1])
    tube(
      b,
      [
        [s * 0.075, 0.76, F, 0.009],
        [s * 0.1, 0.74, F, 0.006],
        [s * 0.098, 0.68, F, 0.007],
        [s * 0.115, 0.61, F + 0.002, 0.007],
        [s * 0.128, 0.56, F + 0.004, 0.006],
        [s * 0.15, 0.55, F + 0.008, 0.009],
      ],
      ebony,
      black,
      6,
      [0, 0, 1],
    ); // f holes
  tube(
    b,
    [
      [0, 1.2, -0.05, 0.03],
      [0, 1.24, -0.06, 0.026],
      [0, 1.6, -0.085, 0.02],
      [0, 1.68, -0.09, 0.024],
      [0, 1.77, -0.07, 0.02],
    ],
    flame,
    dark,
    12,
    [0, 0, 1],
  );
  pebble(b, [0, 1.795, -0.075], [0.028, 0.036, 0.04], 0.9, flame, honey); // neck and scroll
  pebble(b, [0, 1.3, -0.118], [0.026, 0.4, 0.008], 0.2, ebony, black);
  pebble(b, [0, 0.6, F - 0.055], [0.062, 0.075, 0.008], 0.25, stuff('plain', 0.6), rgb(0xd8b27a));
  pebble(b, [0, 0.33, F - 0.03], [0.035, 0.12, 0.01], 0.3, ebony, black); // fingerboard, bridge, tailpiece
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.026;
    tube(
      b,
      [
        [x * 0.7, 0.44, F - 0.04, 0.0016],
        [x, 0.672, F - 0.066, 0.0016],
        [x * 0.55, 1.7, -0.13, 0.0014],
      ],
      stuff('metal', 0.3),
      rgb(0xc9c4b8),
      5,
      [0, 0, 1],
    );
    tube(
      b,
      [
        [(i % 2 ? 1 : -1) * 0.02, 1.68 + (i >> 1) * 0.04, -0.08, 0.004],
        [(i % 2 ? 1 : -1) * 0.075, 1.685 + (i >> 1) * 0.04, -0.08, 0.004],
        [(i % 2 ? 1 : -1) * 0.085, 1.69 + (i >> 1) * 0.04, -0.08, 0.01],
        [(i % 2 ? 1 : -1) * 0.095, 1.69 + (i >> 1) * 0.04, -0.08, 0.003],
      ],
      stuff('metal', 0.3),
      rgb(0xcaa85a),
      6,
      [0, 1, 0],
    );
  }
  tube(
    b,
    [
      [0, 0, 0, 0.003],
      [0, 0.03, 0, 0.005],
      [0, 0.12, 0, 0.005],
    ],
    stuff('metal', 0.25),
    rgb(0xd0d2d4),
    8,
    [0, 0, 1],
  );
}

/** Where it sits, in the frame of the first module: second window on the right, on the seat, looking out, tired. */
const SEAT: Vec3 = [0.84, 0.87, 2.1],
  LEAN = quat.mul(quat.fromYaw(-Math.PI / 2 + 0.3), quat.axis([0, 0, 1], 0.09));

const M15: MissionDef = {
  ...dossier('M15'),
  intro(m) {
    // what has to be caught, what nobody looks at, and the street in between
    const C = m.course(['queen-spadina', 'queen-dufferin'], { rails: true }),
      k = core(m).streets.fitted ? C.length / 2657 : 1,
      a = C.at(FROM * k),
      back = around(a.pos, a.yaw);
    return shots(m, [
      { s: 1.7, from: back(2.6, 1.15, -44), to: back(2.3, 1.3, -40.5), look: back(0, 1.9, -20), fov: 30 },
      { s: 1.0, from: [-0.9, 0.62, -6.4], to: [-0.6, 0.66, -6.0], look: [0.3, 1.15, 6], fov: 40, local: true },
      { s: 1.2, from: [2.5, 1.0, 3.9], to: [1.7, 1.45, 5.0], look: [-0.7, 1.25, -14], fov: 44, local: true },
    ]);
  },
  outro(m) {
    // the window seat; everybody says goodnight; an empty street
    const [x, y, z, yaw] = m.state.window as number[],
      w = around([x, y, z], yaw),
      f = around(m.ctx.player.pos, m.ctx.player.yaw);
    return shots(m, [
      { s: 6.5, from: w(-1.9, 0.2, 3.1), to: w(-0.9, 0.15, 2.3), look: w(0.05, -0.12, 0), fov: 36 },
      { s: 9, from: f(4.6, 1.5, 9.5), to: f(3.9, 1.7, 8), look: f(-2.4, 1.6, -4.5), fov: 44 },
      { s: 34, from: f(-1.4, 2.2, -11), to: f(-1.8, 7.5, -19), look: f(-1.2, 1.4, 14), fov: 42 },
    ]);
  },
  async run(m) {
    honest(m);
    const { ctx } = m,
      H = ctx.hud,
      M = core(m),
      small = M.streets.fitted,
      C = m.course(small ? ['queen-spadina', 'queen-dufferin'] : ['queen-spadina', 'queen-dufferin', [-4500, 0, 5]], {
        rails: true,
      }),
      k = small ? C.length / 2657 : 1,
      path = new Path(C.pts),
      show = readout(m, 'car');
    const stops: Stop[] = HALTS.map(([name, s, at, dwell]) => ({
        name,
        s: s * k,
        at: at * m.pace,
        dwell: dwell * m.pace,
        id: name,
      })),
      one = first(m, path, stops),
      two = second(m, path, one),
      me = () => path.find(ctx.player.pos[0], ctx.player.pos[2]),
      still = () => Math.abs(ctx.player.speed) < 0.6;
    /** the place at the curb beside the front doors */
    const place = (i: number) => {
        const q = curb(m, C, stops[i].s - 3.2, 1, -1.35);
        return {
          pos: q && Math.abs(q.s - stops[i].s) < 9 ? q.pos : C.at(stops[i].s - 3, 3.2).pos,
          yaw: C.at(stops[i].s).yaw,
        };
      },
      there = (s: number) => {
        const f = me();
        return f.d < 9.5 && f.s > s - 15 && f.s < s + 45 && still();
      };
    // nobody else runs a streetcar this way tonight
    m.onUpdate(() => {
      for (const a of ctx.traffic.agents)
        if (
          a.kind === 'streetcar' &&
          a.id < 90000 &&
          Math.cos(a.yaw - C.at(100).yaw) > 0.3 &&
          Math.abs(a.pos[2] - C.at(100).pos[2]) < 60
        ) {
          ctx.traffic.clearAround(a.pos, 0.1);
          break;
        }
    });
    scene(m, C, stops, k, two);
    const T = (t: number) => ({ when: () => m.clock.t > t * Math.min(1, m.pace) });
    m.cue('start');
    m.cue('+12 s', T(12));
    m.cue('+22 s', T(22));
    m.cue('open doors', { when: () => m.clock.running && !!M.rules.doors && M.rules.doors.dist < 28 });
    chat(
      m,
      'beside',
      {
        when: () => {
          const f = me();
          return m.clock.running && f.d < 9 && f.s > one.s - 14 && f.s < one.s + 3;
        },
      },
      [
        ['JUN', "I can't see him."],
        ['BEV', "He'll be sitting down, love."],
      ],
      4,
    );

    const caught = await m.stage('Get ahead of the 301', async () => {
      const A = aim(m, { stop: true, radius: 9 });
      let i = -1,
        round = false,
        said = 'Get ahead of the 301';
      const line = pilotLine(
        m,
        (s, L) => (round ? -3.5 * clamp(s / 14) * clamp((L - s - 30) / 30) : 0) + 3.1 * clamp((s - L + 26) / 20),
      );
      m.onUpdate(() => {
        const p = me().s,
          late = (h: Stop) =>
            p > h.s + 42 ||
            h.at + h.dwell - 1.5 < one.t ||
            (h.s - p > 10 && (h.s - p) / (h.at + h.dwell - 1.5 - one.t) > 23),
          n = Math.max(
            i,
            stops.findIndex((h, j) => j === stops.length - 1 || !late(h)),
          );
        if (n !== i) {
          i = n;
          const q = place(i);
          A.set(q.pos, q.yaw);
        }
        const gap = one.s - one.actor.length - p - 2.3,
          lead = p - 2.3 - one.s,
          go = gap < 75 && lead < 14;
        if (go !== round) {
          round = go;
          line.again();
        }
        m.advice.wait =
          (A.there && one.stop < 0) ||
          (!!M.rules.doors && M.rules.doors.dist < ctx.player.speed ** 2 / 10 + 5 && !round);
        const text = lead > 0 && stops[i].s - p < 170 ? `Stop at ${stops[i].name}` : 'Get ahead of the 301';
        if (text !== said) m.objective((said = text));
        show(
          gap > 0 ? `301 ${Math.round(gap / 10) * 10} m` : lead > 0 ? 'You are ahead' : 'Beside it',
          clamp(1 - Math.max(0, gap) / FROM),
          i === stops.length - 1,
        );
        if (one.gone) m.fail('The 301 left Dufferin');
      });
      await m.until(() => one.stop >= 0 && there(one.stop < 0 ? 0 : Math.max(stops[one.stop].s, one.s)));
      return one.stop;
    });
    show(null);
    const own = lasting(m);
    let at = caught,
      waited = 0,
      went = false,
      jun: Somebody | null = null;
    m.clock.running = false;
    await m.stage('Wait.', async () => {
      const home = [...ctx.player.pos] as Vec3,
        f = me(),
        side = around(home, ctx.player.yaw),
        pole = curb(m, C, stops[at].s - 1.5, 1, 0.9),
        A = aim(m, { stop: true, radius: 16 });
      jun = cast(own, 'jun', onGround(m, side(1.75, 0.2, 0.3)), ctx.player.yaw - Math.PI / 2, { umbrella: true });
      m.advice.wait = true;
      one.stayFor(6.5);
      if (pole)
        m.on({ after: 0.6 }, () => jun?.to(onGround(m, around(pole.pos, pole.yaw)(-0.9, 0.2, -0.2)), pole.yaw + 0.9));
      const D = stops[at].s - two.s;
      two.goal = { s: Math.max(stops[at].s, f.s - 40), left: clamp(D / CRUISE + 8, 42, 62) };
      m.onUpdate(dt => {
        m.clock.running = false;
        waited += dt;
        const p = me();
        if (!went && flat(ctx.player.pos, home) > 24 && !two.here) {
          went = true;
          m.clock.running = true;
          m.penalty(60, 'Went looking');
          m.clock.running = false;
          A.set(place(at).pos, place(at).yaw);
        }
        if (went) {
          const n = stops.findIndex((h, j) => j >= at && (p.s < h.s + 42 || j === stops.length - 1));
          if (n !== at && two.s < stops[at].s - 60) {
            at = n;
            const q = place(at);
            A.set(q.pos, q.yaw);
            two.goal!.s = stops[at].s;
            two.goal!.left = Math.max(two.goal!.left, 12);
          }
        } // whoever has gone on waits at the next stop: it comes there as well
        const looking = ctx.input.held('lookBack');
        m.hint(!two.here && waited > 16 && !looking ? 'lookBack' : null, 'See if it is coming');
      });
      chat(
        m,
        'looking',
        { when: () => ctx.input.held('lookBack') && waited > 12 && two.goal!.s - two.s > 330 },
        [['BEV', "Looking won't bring it, driver. We had that studied."]],
        6,
      );
      chat(
        m,
        'another',
        { when: () => waited > 27 && !went && two.goal!.s - two.s > 300 },
        [
          ['JUN', 'How do you know there is another one?'],
          ['BEV', "There's always another one. That's the complaint."],
        ],
        8,
      );
      chat(
        m,
        'light',
        { when: () => two.goal!.s - two.s < 230 && waited > 20 },
        [
          ['JUN', 'Is that a light?'],
          ['BEV', "One light, that's a streetcar. Two is somebody lost."],
        ],
        6,
      );
      chat(
        m,
        'went',
        { when: () => went },
        [['BEV', "Where are you off to? It's behind you, driver. It's always behind you."]],
        8,
      );
      const talk = (async () => {
        await m.cue('catch');
        await m.wait(3);
        await m.cue('+3 s');
      })();
      talk.catch(() => {});
      // the camera has time to look around, the driver may take it back whenever he likes
      const idle = (async () => {
        await m.until(() => one.stop < 0 && waited > 9);
        await m.wait(4.5);
        if (went || two.here) return;
        const q = C.at(stops[at].s),
          w = around(q.pos, q.yaw);
        await glance(m, [
          { s: 7, from: w(4.2, 0.55, -9), to: w(4.0, 0.7, -7.2), look: w(-0.6, 1.5, 40), fov: 34 },
          { s: 7.5, from: w(-3.4, 1.35, 13), to: w(-3.2, 1.5, 11.6), look: w(1.6, 1.3, -30), fov: 32 },
        ]);
      })();
      idle.catch(() => {});
      await m.until(() => two.here && still() && flat(ctx.player.pos, C.at(two.s).pos) < 60);
    });
    await m.wait(0.7);
    const g = two.poses[0],
      seat = v3.add(g.pos, quat.rot(g.q, v3.add(SEAT, [0, 0.95, 0])));
    m.state.window = [...seat, two.actor.yaw - Math.PI / 2];
    m.hint(null);
    m.finish({
      lines: [
        ['Doors', stops[caught].name],
        ['Then you waited', `${Math.round(waited)} s`],
      ],
    });
    await m.cue('second car');
    const door = around(C.at(two.s).pos, C.at(two.s).yaw),
      him = jun as Somebody | null;
    him?.to(onGround(m, door(1.75, 0.3, -2.2)), two.actor.yaw + Math.PI / 2);
    await m.cue('end');
    him?.remove();
    await m.wait(0.8);
    two.leave = true;
    ctx.audio.play('gong', { pos: two.actor.pos });
    await m.wait(5);
  },
};

/** The bass in its seat, the poles where the night car stops, and who else is up at ten past three. */
function scene(m: MissionRun, C: MissionCourse, stops: Stop[], k: number, car: { poses: { pos: Vec3; q: Quat }[] }) {
  const { ctx } = m,
    things: Thing[] = [],
    add = (type: string, s: number, back: number, turn = 0, name?: [string, string]) => {
      const q = curb(m, C, s, 1, back);
      if (q) things.push({ type, pos: q.pos, yaw: q.yaw + turn, name });
      return q;
    };
  const friend = copies(m, 'double-bass', 1, bass, false),
    sit = () => {
      const p = car.poses[0];
      friend.put(0, v3.add(p.pos, quat.rot(p.q, SEAT)), quat.mul(p.q, LEAN));
    };
  sit();
  m.onUpdate(sit);
  for (const h of stops) {
    add('sign_ttc', h.s - 1.5, 0.55, -Math.PI / 2, ['301 501', h.name]);
    add('bin', h.s - 9, 1);
    add('news_box', h.s - 11, 0.9);
    add('news_box', h.s - 11.7, 0.9);
  }
  // somebody has to eat. The vendor packs up at four
  const cart = add('hotdog_cart', 34 * k, 1.7);
  if (cart) {
    const at = around(cart.pos, cart.yaw);
    person(m, onGround(m, at(0.2, 0.3, -1)), cart.yaw, { look: 'cook', umbrella: true });
    m.cleanup(ctx.fx.steam(at(0.3, 1.2, 0), 0.5));
    lamp(m, { pos: at(0, 2.1, 0.2), color: [1, 0.78, 0.5], intensity: 160, radius: 9 });
  }
  // the only other passenger looks through the garbage first
  const guest = add('raccoon', stops[2].s - 7.6, 1.1, 0.8);
  if (guest)
    m.on({ when: () => flat(ctx.player.pos, guest.pos) < 30 }, () =>
      ctx.audio.play('raccoon', { pos: guest.pos, gain: 0.7 }),
    );
  for (const s of [420, 980, 1490, 1960]) {
    const q = C.at(s * k, -1.6),
      up = onGround(m, q.pos);
    m.cleanup(ctx.fx.steam([up[0], up[1] + 0.05, up[2]], 1));
  } // the street breathes
  dress(m, things);
}

export default M15;
