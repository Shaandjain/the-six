/** M03 BLOOR-SHUTTLE. Line 1 is down, eleven hundred people wait for a bus, and this car has one seat. Four passengers,
 *  each with a rule of their own. The subway has been running since the second trip. Nobody tells the driver, but it
 *  can be seen: the entrances along Yonge are lit again, people come up their stairs, and the platform empties 137 at a
 *  time. */
import type { MissionDef, MissionRun } from '../api';
import { quat, type Vec3 } from '../../core/math';
import {
  begin,
  beside,
  cargo,
  crew,
  daylight,
  detour,
  field,
  film,
  guide,
  hub,
  kiosk,
  night,
  par,
  placard,
  resting,
  rider,
  ring,
  stand,
  swap,
  titled,
  visit,
  type Crew,
  type Role,
} from './parts_a';
import { lamp, of, onCar, rgb } from './parts_b';
import {
  aboard,
  around,
  chat,
  curb,
  figure,
  inOrder,
  onGround,
  readout,
  sign,
  standing,
  still,
  words,
  type Draw,
} from './parts_c';
import { board, quiet, walk } from './parts_world';
import type { Run } from './run';
import { mmss } from './run_cost';
import { clamp } from './run_math';
import { flat } from './run_route';
import { dossier, type Line } from './run_talk';

const HARJ: Role = { style: 'office', seed: 152, temp: 6, want: { body: 0, old: false, right: null } },
  FARAH: Role = { style: 'office', seed: 226, temp: 6, want: { body: 1, old: false, right: null } };

const ABERNATHY: Role = { style: 'visitor', seed: 365, temp: 6, want: { body: 0, old: true, right: null } },
  TALIA: Role = { style: 'night', seed: 591, temp: 6, want: { body: 1, old: false, right: null } },
  DATE: Role = { style: 'night', seed: 214, temp: 6, want: { body: 0, old: false, right: null } };

const KINDS = ['office', 'shop', 'home', 'campus', 'visitor', 'night', 'market'] as const,
  anyone = (i: number): Role => ({
    style: KINDS[i % 7],
    seed: 5200 + i * 47,
    temp: 6,
    want: { right: i % 3 === 0 ? 'phone' : i % 7 === 4 ? 'bag' : null },
  });

const SEATS = [HARJ, FARAH, ABERNATHY, TALIA],
  TO = ['UNION', 'COLLEGE', 'KING', 'BLOOR'],
  /** seconds of interview */
  TALK = 45,
  /** what a sight is worth to him */
  CREDIT = 5;

const AGAIN = ['From the top. “Hi. I’m Farah. I’m told I’m calm.”', '“Hi, I’m Farah, and I work well under honking.”'];

const SIGHTS: { at: string; tag: string; name: string; lines: Line[] }[] = [
  {
    at: 'sankofa-square',
    tag: 'Square',
    name: 'Sankofa Square',
    lines: [
      ['MR. ABERNATHY', 'There was a record shop here, with two great records turning on the front.'],
      ['BEV', 'They saved the sign. It’s on a roof now, advertising itself.'],
    ],
  },
  {
    at: 'yonge-theatres',
    tag: 'Theatres',
    name: 'The theatres',
    lines: [['MR. ABERNATHY', 'I saw my wife here for the first time. She was one row ahead, with somebody else.']],
  },
  {
    at: 'bay-windows',
    tag: 'Windows',
    name: 'The old store windows',
    lines: [
      ['MR. ABERNATHY', 'There were trains in that window, every Christmas.'],
      ['BEV', 'The trains are fine. It’s the store that left.'],
    ],
  },
];

// ---------------------------------------------------------------- what there is to read
const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  c.fillStyle = '#ffcf1f';
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
  c.fillStyle = '#141416';
  words(c, ['1'], x - r, y - r * 0.8, 2 * r, 1.6 * r, { lead: 1 });
};

const STATION =
  (name: string): Draw =>
  (c, W, H) => {
    c.fillStyle = '#17181a';
    c.fillRect(0, 0, W, H);
    disc(c, H * 0.62, H / 2, H * 0.36);
    c.fillStyle = '#f4f1e8';
    words(c, [name], H * 1.25, H * 0.12, W - H * 1.6, H * 0.76, { weight: 600 });
  };

/** what the line has to say about itself: a verdict, and rows with something amber at the end */
const NOTICE =
  (head: string, hue: string, rows: [string, string][]): Draw =>
  (c, W, H) => {
    c.fillStyle = '#0c0c0e';
    c.fillRect(0, 0, W, H);
    const h = H * 0.28,
      k = (H - h * 1.1) / rows.length;
    disc(c, h * 0.62, h * 0.56, h * 0.4);
    c.fillStyle = hue;
    words(c, [head], h * 1.2, h * 0.14, W - h * 1.45, h * 0.84, { lead: 1 });
    rows.forEach(([a, b], i) => {
      const y = h * 1.1 + k * (i + 0.5);
      c.font = `600 ${k * 0.72}px "Archivo Narrow", "Arial Narrow", sans-serif`;
      c.textBaseline = 'middle';
      c.fillStyle = '#f0ece0';
      c.textAlign = 'left';
      c.fillText(a, W * 0.04, y, W * 0.56);
      c.fillStyle = '#ffb02e';
      c.textAlign = 'right';
      c.fillText(b, W * 0.96, y, W * 0.4);
    });
  };

const BLIND: Draw = (c, W, H) => {
  c.fillStyle = '#060504';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffb02e';
  words(c, ['SHUTTLE BUS'], W * 0.03, H * 0.04, W * 0.94, H * 0.92, { lead: 1 });
};

const STOP: Draw = (c, W, H) => {
  c.fillStyle = '#f4f3ee';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#b3202c';
  c.fillRect(0, 0, W, H * 0.44);
  c.fillStyle = '#f4f3ee';
  words(c, ['SHUTTLE'], 3, 2, W - 6, H * 0.4);
  c.fillStyle = '#17181a';
  words(c, ['STOPS HERE'], 4, H * 0.48, W - 8, H * 0.2);
  words(c, ['more or less'], 8, H * 0.72, W - 16, H * 0.16, { weight: 500 });
};

/** the side of a box, and a marker that was nearly empty */
const CARDBOARD =
  (to: string): Draw =>
  (c, W, H) => {
    const M = { font: '"Marker Felt", "Comic Sans MS", "Archivo Narrow", sans-serif', weight: 700, lead: 1 };
    c.fillStyle = '#b68d5b';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(84,56,26,.17)';
    c.lineWidth = 0.14;
    for (let x = 0.5; x < W; x += 0.8) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, H);
      c.stroke();
    }
    c.fillStyle = 'rgba(70,44,18,.22)';
    c.fillRect(W * 0.7, 0, 0.35, H);
    c.fillStyle = c.strokeStyle = '#15120e';
    words(c, ['SHUTTLE'], 2, 1, W * 0.67, H * 0.58, M);
    words(c, [`to ${to}`], 5, H * 0.58, W * 0.6, H * 0.36, M);
    c.save();
    c.translate(W * 0.855, H * 0.5);
    c.rotate(-0.08);
    words(c, ['1', 'seat'], -9, -10, 18, 19, { ...M, lead: 0.95 });
    c.lineWidth = 0.55;
    c.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = 0.4 + i * 0.172,
        r = 1 + 0.03 * Math.sin(i * 0.9);
      c.lineTo(Math.cos(a) * 11.6 * r, Math.sin(a) * 11.4 * r);
    }
    c.stroke();
    c.restore();
  };

/** A paper transfer, torn off at the top and punched at the minute the trains began to run again. */
const TRANSFER: Draw = (c, W, H) => {
  c.beginPath();
  c.moveTo(0, H);
  for (let i = 0; i <= 18; i++) c.lineTo((W * i) / 18, 0.18 + 0.16 * Math.sin(i * 2.7));
  c.lineTo(W, H);
  c.clip();
  c.fillStyle = '#efe2bf';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#b3202c';
  c.fillRect(0, 0.9, W, 2.5);
  c.fillStyle = '#efe2bf';
  words(c, ['TRANSFER'], 0.5, 1.15, W - 1, 2);
  disc(c, 1.75, 5.2, 1.1);
  c.fillStyle = c.strokeStyle = '#1d1b18';
  words(c, ['BLOOR', 'UNION'], 3.2, 3.9, W - 3.7, 2.7, { lead: 1.05 });
  c.lineWidth = 0.05;
  c.strokeRect(0.6, 7.2, W - 1.2, 6);
  const row = (y: number, all: string[]) =>
    all.forEach((t, i) =>
      words(c, [t], 0.6 + ((W - 1.2) * i) / all.length, y, (W - 1.2) / all.length, 0.95, { weight: 600 }),
    );
  row(7.5, ['1', '2', '3', '4', '5', '6']);
  row(9, ['7', '8', '9', '10', '11', '12']);
  row(11.4, ['00', '15', '30', '41', '45']);
  words(c, ['GOOD FOR ONE TRIP'], 0.7, 14, W - 1.4, 1.1);
  words(c, ['by train'], 0.7, 15.3, W - 1.4, 1.3, { weight: 500 });
  words(c, ['No. 1099'], 0.7, 17.7, W - 1.4, 1.1, { weight: 500 });
  c.globalCompositeOperation = 'destination-out';
  for (const [x, y] of [
    [0.6 + ((W - 1.2) * 4.5) / 6, 8],
    [0.6 + ((W - 1.2) * 3.5) / 5, 11.9],
  ]) {
    c.beginPath();
    c.arc(x, y, 0.34, 0, 7);
    c.fill();
  }
};

// ---------------------------------------------------------------- Yonge Street at a quarter to six
/** A shuttle bus that goes nowhere. The model knows only real routes, so our word hangs a finger in front of its
 *  displays. */
function shuttle(s: MissionRun, pos: Vec3, yaw: number, seed: number, says: ('front' | 'back')[], doors = false) {
  const { actor } = standing(s, { kind: 'bus', seed, sign: 8, pos, yaw, hazards: true, lights: true }),
    L = actor.length / 2,
    at = around(pos, yaw),
    q = quat.fromYaw(yaw);
  if (doors) actor.state.doors = 1;
  for (const f of says) {
    const front = f === 'front';
    sign(s, { w: front ? 1.62 : 0.8, h: front ? 0.23 : 0.2, kind: 'lit', draw: night(BLIND) }).put(
      front ? at(0, 2.64, L - 0.369) : at(0, 2.6, -L - 0.005),
      front ? quat.mul(quat.mul(q, quat.fromYaw(Math.PI)), quat.axis([1, 0, 0], 0.26)) : q,
    );
  }
}

/** An entrance of the subway on the sidewalk, its back against the wall where one is close, and nothing where there is
 *  no room. Shut and dark; or lit, with a chime from below and people on the stairs. */
function entrance(s: MissionRun, folk: Crew, pos: Vec3, inward: number, name: string, open: boolean) {
  const { ctx } = s,
    at = around(pos, inward),
    wall = ctx.physics.ray(at(0, 1.4, 0), [-Math.sin(inward), 0, -Math.cos(inward)], 9, ['building'])?.dist ?? 9;
  if (wall < 1.9) return;
  const deep = wall < 4.2 ? 0.55 : 1.2,
    K = kiosk(s, {
      pos: onGround(s, at(0, 0, Math.min(2.4, wall - 2 * deep - 0.1))),
      yaw: inward,
      title: STATION(name),
      shutter: !open,
      deep,
    });
  if (!open) return;
  let t = 0.5,
    n = 0,
    rung = false;
  s.onUpdate(dt => {
    if (!rung && flat(ctx.player.pos, pos) < 45) {
      rung = true;
      ctx.audio.play('chime', { pos: K.at(0, -2, 2), gain: 0.6 });
    }
    if (n > 15 || (t -= dt) > 0) return;
    t = 1.3 + ((n * 0.618) % 1);
    const side = n % 2 ? 1 : -1;
    folk.go(
      folk.enter(anyone(60 + n), K.at(0.3 * side, 0, 0.35), inward + Math.PI),
      [K.at(0.35 * side, 0, -1.2), K.at(side * (5 + (n % 3) * 1.5), 0, -0.9 - 0.3 * (n % 2))],
      1.3,
      true,
    );
    n++;
  });
}

// ---------------------------------------------------------------- the mission
const M03: MissionDef = {
  ...dossier('M03'),
  // eleven hundred people and what they are waiting for; then the first of them gets in
  intro(m) {
    const a = begin(m),
      d = around(a.curb, a.yaw);
    return film(
      m,
      titled([
        {
          t: 1.9,
          from: { pos: d(-1.9, 1.5, -7.6), look: d(1.6, 1.25, 8), fov: 37 },
          to: { pos: d(-1.6, 1.5, -6.9), look: d(1.7, 1.25, 8), fov: 37 },
        },
        {
          t: 2,
          local: true,
          from: { pos: [3.6, 1.5, -6.4], look: [1.4, 1, 0.8], fov: 35 },
          to: { pos: [3.3, 1.48, -6], look: [1.5, 1, 0.8], fov: 35 },
        },
      ]),
    );
  },
  // she finds him where a bus stands still, he finds what the city owes him, and nobody is waiting any more
  outro(m) {
    const { curb, yaw } = ring(m, 'M03d'),
      d = around(curb, yaw);
    return film(m, [
      {
        t: 3.6,
        from: { pos: d(4.7, 1.5, 5.6), look: d(1.9, 1.15, -12), fov: 33 },
        to: { pos: d(4.5, 1.5, 4.9), look: d(1.9, 1.15, -12), fov: 33 },
      },
      {
        t: 3.4,
        local: true,
        from: { pos: [0.56, 1.56, -1.78], look: [0.3, 0.94, -0.77], fov: 27 },
        to: { pos: [0.48, 1.44, -1.52], look: [0.3, 0.94, -0.77], fov: 27 },
      },
      {
        t: 60,
        from: resting({ pos: d(-4.6, 1.8, -9.5), look: d(4.4, 1.6, 3.6), fov: 38 }),
        to: resting({ pos: d(-5.6, 2.3, -11.5), look: d(4.4, 1.6, 3.6), fov: 38 }),
      },
    ]);
  },
  async run(m) {
    const LEGS = ['M03a', 'M03b', 'M03c', 'M03d'],
      L = par(m, LEGS, 8693, 0, 40),
      { ctx } = m,
      C = m.clock,
      H = ctx.hud,
      car = ctx.player,
      first = m.fresh && (m as Run).ses.tries === 1,
      start = begin(m),
      [union, college, king, end] = LEGS.map(l => ring(m, l)),
      folk = crew(m),
      ride = rider(m),
      talk = TALK * m.pace;
    daylight(m, 0.04);
    quiet(m, 1.35);
    C.limit = 535 * m.pace;
    let trip = 1;
    /** who stands at the curb at the end of a trip */
    const next: Record<number, number> = {},
      soon = (d: number) => () => m.left > 0 && m.left < d;
    /** what she has said, how often she started over, what he has seen */
    const T = { said: 0, again: 0, seen: [false, false, false] };
    m.use({ save: () => structuredClone(T), load: (s: typeof T) => void Object.assign(T, s) });

    // on the back of the car, for whoever is still looking for a shuttle
    const HANG: Vec3 = [0, 1.155, 2.27],
      card = sign(m, { w: 0.96, h: 0.27, draw: CARDBOARD(TO[0]) }),
      glow = lamp(m, onCar(m, 0, 1.52, 2.8), 9, [1, 0.94, 0.85], 1.6);
    aboard(m, (p, q) => {
      card.put(p(HANG), q);
      glow.pos = p([0, 1.52, 2.8]);
    });
    cargo(
      m,
      'cardboard',
      b => {
        b.box([0, 0, -0.004], [0.48, 0.135, 0.003], of('paper', 0.92), rgb(0xa57d4d));
        for (const x of [-0.32, 0.3]) b.box([x, 0.14, 0.0016], [0.026, 0.05, 0.0008], of('plain', 0.3), rgb(0xc9ccc8));
      },
      [{ at: HANG }],
    );
    /** a new passenger: on the seat, on the cardboard, in the city */
    const now = (k: number) => {
      trip = k;
      ride.seat(SEATS[k - 1]);
      card.draw(CARDBOARD(TO[k - 1]));
    };

    // ---- the places, as they are when the car comes by
    visit(
      m,
      start.curb,
      260,
      s => {
        const b = field(s, start.curb, start.yaw),
          e = field(s, end.curb, end.yaw),
          early = trip < 2;
        shuttle(s, b(0, 28), start.yaw, 3, early ? ['back'] : []);
        shuttle(s, b(0.1, 42.5), start.yaw, 5, early ? [] : ['front']);
        shuttle(s, e(0, -30), end.yaw, 8, early ? ['front'] : ['front', 'back'], !early);
        entrance(s, folk, b(2.9, 17), start.yaw - Math.PI / 2, 'BLOOR', !early);
        entrance(s, folk, e(6.2, -1.5), end.yaw - Math.PI / 2, 'BLOOR', !early);
        if (!early) {
          placard(s, {
            w: 2.3,
            h: 1.4,
            up: 1.6,
            pos: e(5.2, 7.6),
            yaw: end.yaw - 0.15,
            draw: NOTICE('REGULAR SERVICE', '#58d07c', [
              ['Since', '5:41 PM'],
              ['Next train', '2 min'],
              ['Shuttle', 'sorry'],
            ]),
          });
          return;
        }
        let min = 14,
          t = 9;
        const says = () =>
            NOTICE('NO SERVICE', '#ff5a3c', [
              ['Bloor – Union', 'shuttle'],
              ['Next shuttle', `${min} min`],
              ['Waiting', '1,100'],
            ]),
          sheet = placard(s, { w: 2.3, h: 1.4, up: 1.75, pos: b(3.6, 9.2), yaw: start.yaw - 0.1, draw: says() });
        s.onUpdate(dt => {
          if ((t -= dt) < 0) {
            t = 11;
            min++;
            sheet.draw(says());
          }
        });
        const lit = b(3.2, 7.2);
        lamp(s, [lit[0], lit[1] + 3.4, lit[2]], 120, [1, 0.86, 0.66], 11);
        for (let i = 0; i < 34; i++) {
          const a = -6.5 + i * 0.98 + 0.3 * Math.sin(i * 2.4),
            at = Math.abs(a - 9.2) < 1.9 ? 5.9 : a > 14 && a < 20 ? 3.2 + 0.8 * (i % 3) : [5.9, 4.7, 3.6][i % 3];
          stand(
            s,
            anyone(i),
            b(at + 0.25 * Math.sin(i * 5.1), a),
            start.yaw + (i % 5 === 2 ? Math.PI / 2 : Math.PI) + 0.5 * Math.sin(i * 1.7),
          );
        }
      },
      true,
    );
    visit(m, union.curb, 230, s => {
      const u = field(s, union.curb, union.yaw);
      entrance(s, folk, u(2.6, -7), union.yaw - Math.PI / 2, 'UNION', false);
      placard(s, {
        w: 1.9,
        h: 1.1,
        up: 1.7,
        pos: u(4.9, 5.2),
        yaw: union.yaw - 0.1,
        draw: NOTICE('NO SERVICE', '#ff5a3c', [
          ['To Bloor', 'shuttle'],
          ['Next', '22 min'],
        ]),
      });
      for (let i = 0; i < 9; i++)
        stand(
          s,
          anyone(40 + i),
          u(2.9 + 0.3 * Math.sin(i * 3.3), -3.6 - i * 0.95),
          union.yaw + Math.PI + 0.4 * Math.sin(i * 2.1),
        );
      next[1] = stand(s, FARAH, u(3, 3.1), union.yaw + 2.2);
    });
    visit(m, college.curb, 230, s => {
      const c = field(s, college.curb, college.yaw);
      entrance(s, folk, c(2.3, -6), college.yaw - Math.PI / 2, 'COLLEGE', trip > 1);
      if (trip === 2) next[2] = stand(s, ABERNATHY, c(2.9, 3), college.yaw + 2.2, { wave: true });
    });
    visit(m, king.curb, 230, s => {
      const k = field(s, king.curb, king.yaw);
      entrance(s, folk, k(5.2, 1.5), king.yaw - Math.PI / 2, 'KING', trip > 1);
      if (trip === 3) next[3] = stand(s, TALIA, k(3.1, 3), king.yaw + 2.2);
    });
    const way = m.course('M03a'),
      [w, d, q] = inOrder(m, way, ['yonge-wellesley', 'dundas-yonge', 'yonge-queen']);
    for (const [name, at, side] of [
      ['WELLESLEY', w + 26, 1],
      ['DUNDAS', d + 28, -1],
      ['QUEEN', q + 28, 1],
    ] as const)
      visit(m, way.at(at).pos, 230, s => {
        const p = curb(s, way, at, side, 1.1),
          r = curb(s, way, at + 14, 1, 0.55);
        if (p) entrance(s, folk, p.pos, p.yaw + Math.PI, name, trip > 1);
        if (!r) return;
        board(s, {
          pos: [r.pos[0], r.pos[1] + 2.3, r.pos[2]],
          yaw: r.yaw - Math.PI / 2,
          w: 0.5,
          h: 0.62,
          draw: STOP,
          post: true,
        });
        if (trip < 2)
          for (let i = 0; i < 5; i++)
            stand(
              s,
              anyone(20 + at + i),
              onGround(s, around(r.pos, r.yaw)(0.9 + i * 0.75, 0, -0.5 - 0.5 * (i % 2))),
              r.yaw + 0.5 * Math.sin(i * 2),
              { wave: i === 0 },
            );
      });

    // ---- how many are left: nobody can drive that fast
    const platform = readout(m, 'platform'),
      bar = readout(m, 'passenger');
    let left = 1100;
    m.onUpdate(() => {
      if (trip > 1 && m.left > 0) {
        const trains = Math.floor(((trip - 2 + clamp(1 - m.left / L[trip - 1])) / 3) * 8.99),
          n = Math.round(1099 * (1 - trains / 8));
        if (n !== left) {
          left = n;
          ctx.audio.play('tick');
        }
      }
      platform(`${left.toLocaleString('en-CA')} left`, left / 1100);
    });

    // ---- the trips
    ride.seat(first ? null : HARJ);
    await m.stage('Harj to Union', async () => {
      const b = field(m, start.curb, start.yaw),
        u = field(m, union.curb, union.yaw);
      C.failText = 'They have started walking. It is faster';
      guide(m, { bend: detour([28, 42.5].map(a => ({ at: b(0, a), right: -3.2, length: 13 }))) });
      if (first) {
        const he = folk.enter(HARJ, b(2.9, -1.9), start.yaw + 2.2),
          door = b(1.75, -0.1);
        m.on({ after: 1.75 }, () => walk(m, he, door, start.yaw + Math.PI / 2));
        m.on({ after: 2.7 }, () => {
          folk.go(he, door, 9);
          ride.seat(HARJ);
          ctx.audio.play('door', { pos: door });
        });
      }
      m.cue('start');
      m.cue('Harj in');
      chat(m, 'five forty-three', { left: 0.62 }, [
        ['HARJ', 'If I miss the 5:43 there’s a 5:58. If I miss the 5:58 I live here now.'],
      ]);
      chat(m, 'at union', { when: soon(300) }, [
        ['BEV', 'Arriving at Union. Union Station. Doors open on the right. There’s only the one.'],
      ]);
      m.cue('Harj out', { when: soon(45) });
      await m.drive('M03a', { stop: true, arriving: 'Stop at the doors' });
      m.cue('Harj out');
      m.cue('counter 1,099');
      await swap(m, {
        ride,
        folk,
        out: [HARJ, id => folk.go(id, [u(3, 7.5), u(12, 9.5)], 3.4)],
        in: [FARAH, next[1] ?? 0],
        then: () => {
          left = 1099;
          card.draw(CARDBOARD(TO[1]));
        },
      });
    });
    now(2);

    await m.stage('Farah to College. No horn.', async () => {
      const c = field(m, college.curb, college.yaw);
      let cool = 0,
        late = 0;
      m.cue('Farah');
      const again = () => {
        if (T.again > 2 || T.said < 1 || T.said >= talk || ctx.time < cool) return;
        cool = ctx.time + 2.5;
        T.said = 0;
        const n = T.again++;
        if (n) void m.say('FARAH', AGAIN[n - 1]);
        else void m.cue('horn');
        H.toast(
          'She starts over',
          n < 2 ? 'Horns, near misses and dents all count' : 'From now on she talks over everything',
          3.5,
        );
      };
      for (const on of ['horn', 'near-miss', 'collision']) m.on({ on, nth: 0 }, again);
      m.onUpdate(dt => {
        if (C.running) T.said = Math.min(talk, T.said + dt);
        bar('Interview', T.said / talk, ctx.time < cool);
      });
      chat(m, 'five years', { when: () => T.said > talk * 0.4 }, [
        ['FARAH', '“In five years I see myself on Line 1. Moving.”'],
      ]);
      chat(m, 'questions', { when: () => T.said > talk * 0.8 }, [
        ['FARAH', '“Do you have any questions for us?” Yes. How did you get here?'],
      ]);
      chat(m, 'at college', { when: soon(300) }, [['BEV', 'Arriving at College. College Station.']]);
      await m.drive('M03b', { stop: true, arriving: 'Stop at the doors' });
      if (T.said < talk) {
        still(m);
        m.advice.wait = true;
        m.objective('She is not finished');
        chat(m, 'proactive', {}, [['FARAH', 'One second. I’m at the part where I’m proactive.']]);
        m.onUpdate(dt => {
          late += dt;
        });
        await m.until(() => T.said >= talk || late > 12 * m.pace);
        still(m, false);
        m.advice.wait = false;
      }
      bar(null);
      chat(m, 'how did I sound', {}, [
        ['FARAH', 'How did I sound?'],
        ['BEV', 'On time, dear. That’s most of it.'],
      ]);
      await swap(m, {
        ride,
        folk,
        out: [FARAH, id => folk.go(id, [c(2.6, 6), c(3, 17)], 1.6, true)],
        in: [ABERNATHY, next[2] ?? 0],
        then: () => card.draw(CARDBOARD(TO[2])),
      });
    });
    now(3);

    await m.stage('Mr. Abernathy to King. Slowly past the good bits.', async () => {
      const k = field(m, king.curb, king.yaw),
        C3 = m.course('M03c'),
        rest = inOrder(
          m,
          C3,
          SIGHTS.map(q => q.at),
        ).map(s => C3.length - s);
      let told = -1,
        slow = false;
      C.failText = 'She took the subway. It seems it is running';
      m.cue('Abernathy');
      m.onUpdate(() => {
        const i = m.left > 0 ? rest.findIndex(r => m.left > r - 40) : -1,
          q = SIGHTS[i],
          d = q ? m.left - rest[i] : 999,
          v = Math.abs(car.speed) * 3.6,
          fresh = !!q && !T.seen[i],
          near = fresh && d < 80;
        if (near !== slow) {
          slow = near;
          m.advice.cap = near ? 10.3 : undefined;
        }
        if (told >= 0 && i !== told && m.left > 0) {
          if (!T.seen[told]) chat(m, 'missed', {}, [['MR. ABERNATHY', 'Was that it? It used to take longer.']], 6);
          told = -1;
        }
        if (!q || d > 170) {
          bar(null);
          return;
        }
        if (told !== i) {
          told = i;
          if (fresh) H.toast(q.name, `Under 40 km/h, and he gives you ${CREDIT} seconds back`, 4.5);
        }
        bar(q.tag, 1 - Math.max(0, d) / 170, near && v > 40);
        if (fresh && d < 45 && v < 40) {
          T.seen[i] = true;
          C.penalty -= CREDIT * m.pace;
          H.toast(`${q.name}, seen`, `−${CREDIT} s`, 3);
          ctx.audio.play('skill');
          chat(m, q.at, {}, q.lines, 12);
        }
      });
      m.cleanup(() => {
        m.advice.cap = undefined;
      });
      chat(m, 'at king', { when: soon(170) }, [['BEV', 'Arriving at King. King Station.']]);
      await m.drive('M03c', { stop: true, arriving: 'Stop at the doors' });
      bar(null);
      chat(m, 'all different', {}, [
        ['MR. ABERNATHY', 'It’s all different. I like it very much.'],
        ['BEV', 'Give it a week. It’ll be different again.'],
      ]);
      await swap(m, {
        ride,
        folk,
        out: [ABERNATHY, id => folk.go(id, [k(2.6, -4), k(9, -10)], 0.9, true)],
        in: [TALIA, next[3] ?? 0],
        then: () => card.draw(CARDBOARD(TO[3])),
      });
    });
    now(4);

    await m.stage('Talia to Bloor', async () => {
      const e = field(m, end.curb, end.yaw),
        rest = () => Math.max(0, C.limit! - C.t - C.penalty),
        whole = rest();
      C.failText = 'She took the subway. It seems it is running';
      guide(m, { bend: detour([{ at: e(0, -30), right: -3.2, length: 13 }]) });
      let there = false;
      m.onUpdate(() => {
        if (!there) bar(`Date ${mmss(rest())}`, rest() / whole, rest() < 30);
      });
      m.cue('Talia');
      chat(m, 'nearly clear', { left: 0.55 }, [
        ['BEV', 'Platform’s nearly clear, driver. I don’t know how you’re doing it.'],
      ]);
      chat(m, 'sees bloor', { left: 0.2 }, [
        ['TALIA', 'He says he can see Bloor. He’s been able to see it since five.'],
      ]);
      await m.drive('M03d', { stop: true, arriving: 'Stop at the doors' });
      there = true;
      bar(null);
      ride.seat(null);
      ctx.audio.play('door', { pos: car.pos });
      for (const [who, from, to, yaw] of [
        [TALIA, beside(m, 1.75, 0.1), e(2.7, -9.6), end.yaw + Math.PI],
        [DATE, e(2.4, -24.2), e(2.7, -10.8), end.yaw],
      ] as const) {
        const id = stand(m, who, from, yaw),
          f = figure(m, id);
        if (f) f.pace = 1.45;
        walk(m, id, to, yaw);
      }
      // like a parking ticket, but the other way round
      const paper = sign(m, { w: 0.09, h: 0.2, draw: TRANSFER }),
        tilt = quat.mul(quat.mul(quat.fromYaw(Math.PI), quat.axis([1, 0, 0], -1.075)), quat.axis([0, 0, 1], 0.14));
      aboard(m, (p, r) => paper.put(p([0.3, 0.933, -0.764]), quat.mul(r, tilt)));
      lamp(m, onCar(m, 0.8, 1.9, -1.7), 26, [1, 0.93, 0.82], 2.6);
      const n = T.seen.filter(Boolean).length;
      m.finish({
        lines: [
          ['Moved by you', '4'],
          ['Moved by the subway', '1,099'],
          ['Farah started over', ['never', 'once', 'twice', 'three times'][T.again]],
          ['Sights, seen slowly', `${n} of 3`],
        ],
      });
      await m.cue('end');
      await m.wait(1.5);
    });
  },
};

export default M03;
