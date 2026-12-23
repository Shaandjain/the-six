/** M02 NEVILLE PARK (EVENTUALLY). The 501 is the clock: it leaves Bathurst, keeps its timetable through the diversion
 *  and opens its doors three times. Be parked in front of it before it does, with whatever the class is still missing:
 *  forms, lunches, a teacher. Every second you are early counts. */
import type { MissionDef, MissionRun } from '../api';
import { clamp, quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import {
  cargo,
  crew,
  cut,
  daylight,
  field,
  film,
  heed,
  par,
  rails,
  resting,
  rider,
  ring,
  stand,
  streetcar,
  streetsOf,
  swap,
  titled,
  WING,
  type Role,
  type Shot,
} from './parts_a';
import { carton, of, patch, rgb, things } from './parts_b';
import { aboard, around, readout, sign, words, type Draw } from './parts_c';
import type { Tram } from './parts_cars';
import { dress, walk, type Thing } from './parts_world';
import { mmss } from './run_cost';
import { Path } from './run_route';
import { dossier } from './run_talk';

/** seconds after the start at which the 501 leaves Bathurst, and at which it opens its doors at River */
const HOLD = 20,
  RIVER = 537,
  KIDS = 26;

const OBI: Role = { style: 'campus', seed: 1052, temp: 9, want: { body: 1, old: false, right: null } },
  PETRESCU: Role = { style: 'office', seed: 1126, temp: 9, want: { body: 0, old: true, right: null } },
  COOK: Role = { style: 'market', seed: 1239, temp: 9, want: { body: 1, old: false, right: null } },
  GUEST: Role = { style: 'office', seed: 139, temp: 6, want: { body: 0, old: false, right: 'cup' } };

const kid = (i: number): Role => ({ style: 'home', seed: 9000 + i * 37, want: { kid: true, right: null } });

// ---------------------------------------------------------------- what is made for it
const FORM: Draw = (c, W, H) => {
  c.fillStyle = '#6b4a2c';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#f7f4e6';
  c.fillRect(W * 0.05, H * 0.07, W * 0.9, H * 0.9);
  c.fillStyle = '#9aa0a4';
  c.fillRect(W * 0.33, H * 0.015, W * 0.34, H * 0.07);
  c.fillStyle = '#22252b';
  words(c, ['PERMISSION'], W * 0.1, H * 0.11, W * 0.8, H * 0.1);
  words(c, ['to look at water'], W * 0.1, H * 0.21, W * 0.8, H * 0.055, { weight: 500 });
  c.fillRect(W * 0.1, H * 0.285, W * 0.8, H * 0.004);
  c.font = `500 ${H * 0.036}px "Archivo Narrow", "Arial Narrow", sans-serif`;
  c.textAlign = 'left';
  ['Name of child', 'Allergies', 'Opinions', 'Signed'].forEach((s, i) => {
    const y = 0.36 + i * 0.08;
    c.fillText(s, W * 0.1, H * y);
    c.fillRect(W * 0.44, H * (y + 0.016), W * 0.46, H * 0.003);
  });
  c.strokeStyle = '#1b3f9c';
  c.lineWidth = 0.18;
  c.beginPath();
  for (let i = 0; i < 60; i++) {
    const t = i / 59;
    c.lineTo(W * (0.46 + t * 0.36), H * (0.595 - 0.022 * Math.sin(t * 21) * (1 - t * 0.6) - 0.012 * Math.sin(t * 6)));
  }
  c.stroke();
  words(c, ['Copy 1 of 26'], W * 0.1, H * 0.88, W * 0.8, H * 0.04, { weight: 500 });
};

const CLOSED: Draw = (c, W, H) => {
  c.fillStyle = '#f39200';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#141414';
  c.lineWidth = 1.6;
  c.strokeRect(2.4, 2.4, W - 4.8, H - 4.8);
  c.fillStyle = '#141414';
  words(c, ['SIDEWALK', 'CLOSED'], 6, 6, W - 12, H * 0.52);
  words(c, ['USE OTHER SIDE'], 6, H * 0.62, W - 12, H * 0.26);
};

const TEMPORARY: Draw = (c, W, H) => {
  c.fillStyle = '#f6f5f0';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#0b6b3a';
  c.fillRect(0, 0, W, H * 0.2);
  c.fillStyle = '#1a1c1e';
  words(c, ['TEMPORARY', 'CONDITION'], 10, H * 0.24, W - 20, H * 0.46);
  words(c, ['since May 2023'], 10, H * 0.76, W - 20, H * 0.13, { weight: 500 });
};

/** a lunch in a paper bag, 19 cm, the top folded over twice */
function lunch(b: MeshBuilder) {
  const mat = of('paper', 0.92),
    W = 0.058,
    D = 0.038,
    H = 0.165;
  for (let k = 0; k < 4; k++)
    patch(
      b,
      6,
      6,
      (u, v) => {
        const a = (k * Math.PI) / 2,
          side = k % 2,
          pinch = 1 - 0.75 * v ** 3,
          X = (u * 2 - 1) * (side ? D * pinch : W),
          Z = (side ? W : D * pinch) + 0.0035 * Math.sin(u * 11 + v * 9 + k * 2);
        return [X * Math.cos(a) + Z * Math.sin(a), v * H, Z * Math.cos(a) - X * Math.sin(a)];
      },
      { mat, color: (_, v) => rgb(0xffffff, 0.55 + 0.45 * v) },
    );
  b.box([0, H + 0.004, 0.004], [W + 0.001, 0.013, 0.0085], mat, 0xffe6e6e6);
}

/** thirteen in a row, two rows on the wing; the last to be loaded is the one that says "no beige", and it goes to the
 *  middle */
const SHELF = Array.from({ length: KIDS }, (_, i) => {
  const k = i === 6 ? KIDS - 1 : i === KIDS - 1 ? 6 : i;
  return {
    at: [((k % 13) - 6) * 0.133, WING.y + 0.012, WING.z + (k < 13 ? -0.05 : 0.046)] as Vec3,
    q: quat.fromYaw(0.13 * Math.sin(i * 7.3)),
    tint: rgb(i === KIDS - 1 ? 0x19b8b4 : [0xb48c5c, 0xa97f4f, 0xbd9767, 0xae8856][i % 4]),
  };
});

/** Queen Street east of Bay, shut since 2023: concrete, hoarding, and what is written on it */
function queenIsClosed(m: MissionRun, near: Vec3) {
  const { edges, nodes } = m.ctx.city,
    d = (n: number) => Math.hypot(nodes[n].pos[0] - near[0], nodes[n].pos[2] - near[2]),
    e = edges.find(e => e.lanes === 0 && /^Queen/.test(e.name) && e.length > 30 && Math.min(d(e.a), d(e.b)) < 45);
  if (!e) return;
  const back = d(e.b) < d(e.a),
    P = new Path(e.pts),
    s = 13,
    yaw = P.yaw(back ? P.length - s : s) + (back ? Math.PI : 0),
    f = field(m, P.at(back ? P.length - s : s), yaw),
    w = e.width / 2 + 2.6;
  const row = (type: string, step: number, ahead: number): Thing[] => {
    const n = Math.round((2 * w) / step);
    return Array.from({ length: n }, (_, i) => ({ type, pos: f(-w + step * (i + 0.5), ahead), yaw }));
  };
  dress(m, [
    ...row('barrier_jersey', 3, 0),
    ...row('hoarding', 4.8, 3.2),
    { type: 'cone', pos: f(-w + 0.6, -1.7) },
    { type: 'cone', pos: f(w - 1, -1.5) },
    { type: 'barrel', pos: f(1.6, -1.4) },
    { type: 'toilet_portable', pos: f(-w + 2.2, 5.4), yaw: yaw + Math.PI },
  ]);
  for (const [right, up, W, H, draw] of [
    [-w + 1.6, 1.75, 1.2, 0.75, CLOSED],
    [w - 1.6, 1.75, 1.2, 0.75, CLOSED],
    [-0.4, 1.85, 2.7, 1.2, TEMPORARY],
  ] as const) {
    const p = f(right, 3.05);
    sign(m, { w: W, h: H, draw, pos: [p[0], p[1] + up, p[2]], yaw });
  }
}

// ---------------------------------------------------------------- the mission
const trams = new WeakMap<MissionRun, Tram>();

/** the 501 comes in, seen from across the tracks: `r` is where the car stands */
const arrival = (r: { curb: Vec3; yaw: number }, t: number): Shot => {
  const d = around(r.curb, r.yaw);
  return {
    t,
    from: { pos: d(-9.2, 1.3, 1.5), look: d(-2.2, 1.45, -13), fov: 40 },
    to: { pos: d(-8.4, 1.3, 0.4), look: d(-2.0, 1.45, -13), fov: 40 },
  };
};

const M02: MissionDef = {
  ...dossier('M02'),
  // the forms, and who is waiting for them
  intro(m) {
    const a = trams.get(m)!.actor,
      d = around(a.pos, a.yaw),
      L = a.length / 2,
      f = field(m, a.pos, a.yaw),
      out = [
        stand(m, OBI, f(3.3, L - 2.6), a.yaw - 0.9, { wave: true }),
        ...[0, 1, 2, 3].map(i => stand(m, kid(i), f(2.7 + 0.35 * (i % 2), L - 9.5 - i * 0.62), a.yaw + 1.4)),
      ];
    m.on({ after: 14 }, () => {
      for (const id of out) m.ctx.people.despawn(id);
    });
    const seat: Shot['from'] = { pos: [2.05, 1.32, -0.7], look: [0.36, 0.75, 0.26], fov: 24 };
    return film(
      m,
      titled([
        { t: 1.5, local: true, from: seat, to: { ...seat, pos: [1.92, 1.29, -0.78] } },
        {
          t: 2.4,
          from: { pos: d(6.2, 1.35, L + 8.5), look: d(0.6, 1.75, L - 5), fov: 38 },
          to: { pos: d(5.4, 1.35, L + 7), look: d(0.9, 1.7, L - 5), fov: 38 },
        },
      ]),
    );
  },
  // along the class, two by two, to the one who is too tall for it
  outro(m) {
    const a = trams.get(m)!.actor,
      d = around(a.pos, a.yaw),
      L = a.length / 2,
      x = 2.55,
      end = L - 1.5 - 13 * 0.82;
    return film(m, [
      {
        t: 5.4,
        from: { pos: d(x + 2.5, 1.12, L - 2.5), look: d(x, 0.95, L - 4.2), fov: 34 },
        to: { pos: d(x + 2.5, 1.12, end + 3.4), look: d(x, 1.0, end + 1.6), fov: 34 },
      },
      { t: 60, from: resting({ pos: d(x + 1.7, 1.42, end + 2.5), look: d(x, 1.33, end), fov: 27 }) },
    ]);
  },
  async run(m) {
    par(m, ['M02a', 'M02b', 'M02c', 'M02d', 'M02e'], 7599);
    daylight(m, 0.1);
    m.clock.show = null;
    const { ctx } = m,
      H = ctx.hud,
      S = streetsOf(m),
      rings = ['M02a', 'M02c', 'M02e'].map(l => ring(m, l));
    const C = rails(
        m,
        [
          [[-1950, 0, 40], 'E'],
          ['queen-spadina', 'E'],
          ['york-queen', 'S'],
          ['adelaide-church', 'E'],
          ['queen-river', 'E'],
        ],
        ['bathurst-queen', 'queen-spadina', 'adelaide-church', 'queen-river'],
      ),
      line = new Path(C.pts),
      after = (p: ArrayLike<number>, s: number) => line.find(p[0], p[2], s, 0, 1e9).s;
    // it stops eleven metres behind the ring, so that nobody has to drive past an open door to leave
    let s = 40;
    const stops = rings.map((r, i) => ({
        s: (s = after(r.curb, s) - 11),
        id: ['spadina', 'church', 'river'][i],
        dwell: i < 2 ? 16 : 900,
      })),
      york = S.fitted ? (stops[0].s + stops[1].s) / 2 : after(S.where('york-queen'), stops[0].s);
    const T = streetcar(m, {
        course: C,
        stops,
        from: 40,
        hold: HOLD * m.pace,
        pace: (stops[2].s - 40) / ((RIVER - HOLD) * m.pace),
        sign: 0,
        route: '501',
      }),
      folk = crew(m),
      ride = rider(m),
      leads: number[] = [],
      bar = readout(m, 'tram');
    trams.set(m, T);
    let next = 0,
      told = '';

    // the load: a clipboard in the passenger seat, later 26 bags on the wing under three elastic cords
    const lean = quat.mul(quat.fromYaw(-0.6), quat.axis([1, 0, 0], 0.32)),
      form = sign(m, { w: 0.23, h: 0.31, draw: FORM }),
      pile = cargo(
        m,
        'forms',
        b => {
          for (let i = 0; i < 6; i++)
            b.box(
              [0.0022 * (i % 2), 0, 0.004 + i * 0.0045],
              [0.105, 0.142, 0.0018],
              of('paper', 0.9),
              rgb(0xf3f0e2, 1 - 0.05 * i),
            );
        },
        [{ at: [0.36, 0.72, 0.262], q: lean }],
      );
    const bags = cargo(m, 'lunch', lunch, SHELF, 0),
      cords = cargo(
        m,
        'cords',
        b => {
          for (const z of [-0.09, 0, 0.088])
            b.box([0, WING.y + 0.1, WING.z + z], [0.9, 0.004, 0.005], of('strap', 0.7), rgb(0xe8431f));
        },
        [{ at: [0, 0, 0] }],
        0,
      );
    let forms = true;
    aboard(m, (at, q) =>
      form.put(forms ? at([0.36, 0.72, 0.262]) : [0, -500, 0], quat.mul(quat.mul(q, lean), quat.fromYaw(Math.PI))),
    );
    const load = (paper: boolean, food: number) => {
      forms = paper;
      pile.keep(paper ? 1 : 0);
      bags.keep(food);
      cords.keep(food > 12 ? 1 : 0);
    };

    let passed = false;
    m.on({ on: 'doors' }, () => {
      passed = true;
    });
    m.onUpdate(() => {
      if (!m.clock.running) return;
      if (passed) m.fail('You passed an open door. Children were watching.');
      const d = Math.max(0, T.due(next)),
        from = next ? stops[next - 1].s : 40,
        late = d < 15,
        t = `501 in ${mmss(d)}`;
      if (t !== told) {
        told = t;
        H.timer(t, late);
      }
      bar('501', clamp((T.s - from) / (stops[next].s - from)), late);
    });
    m.cue('start');
    m.cue('+5 s', { after: 5 });
    m.cue('+7 s', { after: 7 });
    m.cue('near streetcar', { when: () => m.clock.t > 3 && T.dist < 25 });
    m.cue('streetcar turns at York', { when: () => T.s > york });

    /** Nobody has to watch the seconds until the doors open: the 501 comes in at once, and then somebody is at the
     *  window. */
    const meet = async (i: number, window: (t: number) => [number, () => void][]) => {
      m.clock.t += Math.max(0, T.due(i) - 2.2);
      ctx.traffic.clearAround(rings[i].curb, 36);
      const { yaw } = rings[i],
        side = field(m, ctx.player.pos, ctx.player.yaw),
        door = () => field(m, T.actor.pos, T.actor.yaw)(2.1, T.actor.length / 2 - 2.6);
      let obi = 0;
      await cut(
        m,
        [
          arrival(rings[i], 2.7),
          {
            t: 2.5,
            local: true,
            from: { pos: [3.6, 1.5, -4.6], look: [0.9, 0.98, 1.4], fov: 37 },
            to: { pos: [3.3, 1.48, -4.2], look: [1.0, 0.98, 1.4], fov: 37 },
          },
        ],
        [
          [
            2.2,
            () => {
              ctx.audio.play('chime', { pos: door() });
              void m.say('Operator', ['Spadina.', 'Church.'][i]);
            },
          ],
          [
            2.7,
            () => {
              obi = folk.enter(OBI, side(2.7, -2.9), yaw);
              walk(m, obi, side(1.6, -0.2), yaw + Math.PI / 2);
            },
          ],
          ...window(2.7),
          [
            5.15,
            () => {
              load(false, 0);
              folk.go(obi, door());
            },
          ],
        ],
      );
    };
    /** One leg against the 501: seconds ahead of it, or -1 when it was there first. */
    const race = async (i: number, title: string, leg: string, hand: () => Promise<void>) => {
      next = i;
      leads[i] = await m.stage(title, async () => {
        heed(m);
        const there = m.drive(leg, { stop: true, arriving: 'Stop in the ring, before it does' }).then(() => true),
          made = await Promise.race([there, m.until(() => T.due(i) <= 0).then(() => false)]),
          lead = T.due(i);
        if (made && lead > 0) {
          await hand();
          return lead;
        }
        if (leads.some(l => l < 0)) m.fail('Missed it twice. They have stopped waving');
        H.toast(
          'The 501 was there first',
          i < 2 ? 'Once more and that was the field trip' : 'They are waiting. Loudly.',
          5,
        );
        ctx.audio.play('warn');
        // late at River: nobody has to pass its doors to get there, behind it will do
        if (i === 2) {
          let close = false;
          const told = () => m.objective('Stop behind it. He can walk');
          told();
          await Promise.race([
            there,
            m.until(() => {
              if (!close && m.left < 150) {
                close = true;
                told();
              }
              return T.dist < 32 && Math.abs(ctx.player.speed) < 0.5;
            }),
          ]);
        }
        return -1;
      });
      if (i < 2) next = i + 1;
    };

    await race(0, 'Forms: beat the 501 to Spadina', 'M02a', () =>
      meet(0, t => [
        [
          t + 1.1,
          () => {
            load(false, 0);
            ctx.audio.play('pickup');
          },
        ],
      ]),
    );
    load(leads[0] < 0, 0);
    await m.stage('Pick up 26 lunches', async () => {
      const r = ring(m, 'M02b'),
        f = field(m, r.curb, r.yaw);
      stand(m, COOK, f(3.2, -3.2), r.yaw + 1.9, { wave: true });
      things(
        m,
        'crates',
        b => {
          carton(b, [0, 0.16, 0], [0.26, 0.16, 0.2]);
          carton(b, [0.02, 0.48, 0.01], [0.26, 0.16, 0.2], 0xa87f50);
          carton(b, [0.62, 0.16, 0.05], [0.26, 0.16, 0.2], 0xb89262);
        },
        [{ pos: f(3.5, -4.6), yaw: r.yaw + 1.4 }],
      );
      heed(m);
      await m.drive('M02b', { stop: true, arriving: 'Stop where the crates are' });
      m.cue('lunches');
      await cut(
        m,
        [
          {
            t: 2.1,
            local: true,
            from: { pos: [2.5, 1.86, 4.7], look: [0.1, 1.36, 2.0], fov: 33 },
            to: { pos: [2.1, 1.84, 4.5], look: [0.05, 1.38, 2.0], fov: 33 },
          },
          {
            t: 1.3,
            local: true,
            from: { pos: [-0.5, 1.56, 3.15], look: [0.02, 1.41, 2.05], fov: 26 },
            to: { pos: [-0.42, 1.55, 3.05], look: [0.02, 1.41, 2.05], fov: 26 },
          },
        ],
        [
          ...Array.from({ length: 13 }, (_, k): [number, () => void] => [
            0.2 + k * 0.125,
            () => {
              bags.keep(2 * k + 2);
              if (k % 2) ctx.audio.play('soft', { gain: 0.4, rate: 1.5 });
            },
          ]),
          [2.05, () => load(forms, KIDS)],
        ],
      );
    });
    load(leads[0] < 0, KIDS);
    await race(1, 'Lunches: beat it to Church', 'M02c', () =>
      meet(1, t => [
        [
          t,
          () => {
            const side = field(m, ctx.player.pos, ctx.player.yaw),
              { yaw } = rings[1];
            for (const i of [0, 1, 2])
              walk(
                m,
                folk.enter(kid(i), side(2.6 + i * 0.5, -5.6 - i), yaw),
                side(1.5 - i * 0.9, -3 - (i % 2) * 0.35),
                yaw,
              );
          },
        ],
        ...Array.from({ length: 13 }, (_, k): [number, () => void] => [
          t + 0.9 + k * 0.1,
          () => bags.keep(KIDS - 2 * k - 2),
        ]),
      ]),
    );
    load(false, leads[1] < 0 ? KIDS : 0);
    await m.stage('Collect Mr. Petrescu at Bay', async () => {
      const r = ring(m, 'M02d'),
        he = stand(m, PETRESCU, field(m, r.curb, r.yaw)(3.3, 2.6), r.yaw - 0.6);
      queenIsClosed(m, S.where('bay-queen'));
      heed(m);
      await m.drive('M02d', { stop: true, arriving: 'He is by the hoarding, counting' });
      m.cue('Bay');
      await swap(m, { ride, folk, in: [PETRESCU, he] });
    });
    ride.seat(PETRESCU);
    await race(2, 'Teacher: beat it to River', 'M02e', async () => {
      m.clock.t += Math.max(0, T.due(2) - 2.2);
      ctx.traffic.clearAround(rings[2].curb, 36);
      await cut(
        m,
        [arrival(rings[2], 3)],
        [
          [
            2.2,
            () => {
              ctx.audio.play('chime', { pos: T.actor.pos });
              void m.say('Operator', 'River.');
            },
          ],
        ],
      );
    });

    // everybody out, two by two, along the open doors; he counts them once more from the outside
    ride.seat(null);
    const a = T.actor,
      f = field(m, a.pos, a.yaw),
      row = (k: number) => a.length / 2 - 1.5 - k * 0.82,
      x = 2.55;
    for (let i = 0; i < KIDS; i++)
      stand(
        m,
        kid(i),
        f(x + (i % 2 ? 0.52 : 0), row(i >> 1) + 0.06 * Math.sin(i * 5)),
        a.yaw - 1.45 + 0.35 * Math.sin(i * 3.1),
      );
    stand(m, GUEST, f(x + 0.1, row(13)), a.yaw - 1.5);
    stand(m, OBI, f(x + 1.6, row(-1)), a.yaw + 2.2);
    walk(m, stand(m, PETRESCU, f(x + 1.35, row(0)), a.yaw + Math.PI), f(x + 1.3, row(12)), a.yaw + 1.9);
    const word = (l: number) => (l < 0 ? 'missed' : `${Math.round(l / m.pace)} s ahead`);
    m.finish({
      score: leads.reduce((a, l) => a + Math.max(0, l), 0) / m.pace,
      lines: [
        ['Forms at Spadina', word(leads[0])],
        ['Lunches at Church', word(leads[1])],
        ['Teacher at River', word(leads[2])],
        ['Head count', '27 of 26'],
      ],
    });
    await m.cue('River');
    await m.wait(3);
    await m.cue('+3 s');
    await m.cue('end');
    await m.wait(1.5);
  },
};

export default M02;
