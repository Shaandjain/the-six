/** M06 EIREANN QUAY. A clock on the ferry gate, a clock on the train doors, and between them three letters. The gate
 *  stands in front of the wrong airport: his boarding pass says so. It rides on the wing behind you from the first
 *  metre on, under the strap of his suitcase, for whoever looks. */
import type { MissionDef, MissionPlace, MissionRun } from '../api';
import { quat, type Quat, type Vec3 } from '../../core/math';
import {
  beside,
  cargo,
  carryOn,
  crew,
  crossing,
  cut,
  daylight,
  field,
  film,
  hop,
  kiosk,
  meets,
  par,
  placard,
  rails,
  resting,
  rider,
  ring,
  setPace,
  stand,
  streetsOf,
  titled,
  trolleys,
  vanish,
  WING,
  type Crosser,
  type Kiosk,
  type Role,
  type Shot,
} from './parts_a';
import { above, copies, lamp, of, onCar, paperBag, parked, rgb, scene, things } from './parts_b';
import { aboard, around, figure, readout, sign, words, type Draw } from './parts_c';
import { bar as beam, dress, street, walk, type Frame, type Owner } from './parts_world';
import { mmss } from './run_cost';
import { clamp, smoothstep } from './run_math';
import { headingTo, Path, type Spot } from './run_route';
import { dossier } from './run_talk';

/** seconds after the start at which the ferry's gate drops, and seconds after that at which the train closes its
 *  doors */
const FERRY = 201,
  TRAIN = 130,
  RED = rgb(0xa8281e),
  /** a carry-on that stands on its wheels, laid on its back across the car */
  FLAT: Quat = [-0.5, -0.5, -0.5, 0.5];

const GILLES: Role = { style: 'visitor', seed: 826, temp: -1, want: { body: 0, old: false, right: null } },
  STAFF: Role = { style: 'work', seed: 61, temp: 13, want: { body: 0, old: false, right: null } };

const TINTS = [0x2b3a55, 0x8d9296, 0x1f2224, 0x5d2b45, 0xb78a2f, 0x33514a, 0x73716c].map(c => rgb(c));

const traveller = (i: number): Role => ({
  style: i % 3 ? 'visitor' : 'office',
  seed: 6100 + i * 53,
  temp: 2,
  want: { right: i % 4 === 1 ? 'phone' : i % 4 === 3 ? 'cup' : null },
});

// ---------------------------------------------------------------- what there is to read
/** a line of a timetable: words on the left, the number on the right */
const row = (c: CanvasRenderingContext2D, W: number, y: number, size: number, a: string, b: string, hot = false) => {
  c.font = `600 ${size}px "Archivo Narrow", "Arial Narrow", sans-serif`;
  c.textBaseline = 'middle';
  c.fillStyle = '#dfe9f2';
  c.textAlign = 'left';
  c.fillText(a, W * 0.05, y);
  c.fillStyle = hot ? '#ff5a3c' : '#ffd23c';
  c.textAlign = 'right';
  c.fillText(b, W * 0.95, y);
};

const TIMETABLE =
  (title: string, code: string, rows: [string, string][], hot: boolean): Draw =>
  (c, W, H) => {
    c.fillStyle = '#0a2036';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#17517c';
    c.fillRect(0, 0, W, H * 0.25);
    c.fillStyle = '#f2f5f7';
    words(c, [title], W * 0.04, H * 0.035, W * 0.66, H * 0.18, { weight: 600 });
    c.fillStyle = '#ffd23c';
    c.beginPath();
    c.roundRect(W * 0.755, H * 0.04, W * 0.2, H * 0.17, H * 0.02);
    c.fill();
    c.fillStyle = '#0a2036';
    words(c, [code], W * 0.765, H * 0.045, W * 0.18, H * 0.16);
    const h = (H * 0.72) / rows.length;
    rows.forEach(([a, b], i) => row(c, W, H * 0.27 + h * (i + 0.5), h * 0.8, a, b, hot && i === rows.length - 1));
  };

const TITLE =
  (text: string): Draw =>
  (c, W, H) => {
    c.fillStyle = '#10324f';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#f2f5f7';
    words(c, [text], W * 0.03, H * 0.08, W * 0.94, H * 0.84, { weight: 600 });
  };

const SHUT: Draw = (c, W, H) => {
  c.fillStyle = '#f39200';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#141414';
  c.lineWidth = 1.5;
  c.strokeRect(2.6, 2.6, W - 5.2, H - 5.2);
  c.fillStyle = '#141414';
  words(c, ['TUNNEL CLOSED'], 7, 7, W - 14, H * 0.3);
  words(c, ['ELECTRICAL'], 7, H * 0.36, W - 14, H * 0.2);
  words(c, ['Take the ferry.', 'Sorry.'], 7, H * 0.58, W - 14, H * 0.34, { weight: 500 });
};

/** Printed at home, 28 by 17 centimetres, because the one on the phone "might not have worked, and then where would we
 *  be". The right margin is empty: that is where the strap holds it. */
const PASS: Draw = (c, W, H) => {
  c.fillStyle = '#fbfbf7';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#15171a';
  words(c, ['BOARDING PASS'], 0.7, 0.5, 9.4, 1.7, { weight: 600 });
  words(c, ['ARSENAULT, GILLES'], 12.6, 0.5, 11.4, 1.7, { weight: 600 });
  for (const y of [2.6, 11.5]) c.fillRect(0.8, y, 23.3, 0.12);
  words(c, ['YYZ'], 0.5, 3.2, 11.6, 7.8);
  words(c, ['YQM'], 15.7, 4.6, 8.3, 5.2);
  c.fillRect(12.6, 7.0, 1.6, 0.5);
  c.beginPath();
  c.moveTo(15.2, 7.25);
  c.lineTo(13.8, 6.2);
  c.lineTo(13.8, 8.3);
  c.fill();
  for (const [a, b, x] of [
    ['BOARDS', '07:25', 0.8],
    ['SEAT', '14B', 6.6],
    ['BAGS', 'one, sorry', 10.6],
  ] as const) {
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.font = '500 1.1px "Archivo Narrow", sans-serif';
    c.fillText(a, x, 13);
    c.font = '700 2px "Archivo Narrow", sans-serif';
    c.fillText(b, x, 15.3, 9.6);
  }
  for (let i = 0, x = 21; x < 24; i++) {
    const w = 0.1 + 0.16 * ((i * 7919) % 3);
    c.fillRect(x, 12.3, w, 3.5);
    x += w + 0.12 + 0.08 * ((i * 31) % 3);
  }
};

const DULSE: Draw = (c, W, H) => {
  c.fillStyle = '#f3eddc';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#5a1630';
  words(c, ['DULSE'], 0.5, 0.4, W - 1, H * 0.5);
  c.fillStyle = '#2c2a26';
  words(c, ['Product of the', 'Bay of Fundy'], 0.8, H * 0.54, W - 1.6, H * 0.4, { weight: 500 });
};

// ---------------------------------------------------------------- the slip
interface Gate {
  /** 0 up .. 1 down */
  want: number;
  /** what the board says */
  read(left: number): void;
}

/** the arm across the lane, 1.6 seconds from up to down, with red lamps that blink when it means it */
function barrier(s: Owner, f: Frame, ahead: number): { want: number; soon: boolean } {
  const W = f.width / 2,
    L = W + 0.35,
    n = 13,
    p = f.put(W + 0.5, ahead),
    hinge: Vec3 = [p[0], p[1] + 0.94, p[2]],
    G = { want: 0, soon: false },
    dark = rgb(0x24282b),
    paint = of('plain', 0.45);
  let now = 0,
    t = 0;
  things(
    s,
    'gate-post',
    b => {
      b.box([0.24, 0.55, 0], [0.17, 0.55, 0.15], of('plain', 0.5, 0.2), rgb(0xd99b16));
      b.box([0.24, 1.12, 0], [0.19, 0.025, 0.17], of('plain', 0.5), dark);
    },
    [{ pos: p, yaw: f.yaw }],
    [0.42, 0.55, 0.2],
  );
  const arm = copies(s, 'gate-arm', 1, b => {
      for (let i = 0; i < n; i++)
        b.box([-(i + 0.5) * (L / n), 0, 0.05], [L / n / 2, 0.055, 0.02], paint, rgb(i % 2 ? 0xf4f2ec : 0xc4122f));
      b.box([0.32, 0, 0.05], [0.32, 0.1, 0.05], paint, dark);
    }),
    bulbs = copies(s, 'gate-bulb', 3, b =>
      b.box([0, 0, 0], [0.045, 0.045, 0.045], of('glow', 0.5, 0.7), rgb(0xff2410)),
    );
  s.onUpdate(dt => {
    t += dt;
    now += clamp(G.want - now, -0.62 * dt, 0.62 * dt);
    const Q = quat.mul(quat.fromYaw(f.yaw), quat.axis([0, 0, 1], -1.36 * (1 - smoothstep(0, 1, now)))),
      lit = (G.soon || G.want > 0) && (t * 1.9) % 1 < 0.5;
    arm.put(0, hinge, Q);
    for (const i of [0, 1, 2]) {
      const r = quat.rot(Q, [-L * (0.3 + 0.33 * i), 0.1, 0.05]);
      bulbs.put(i, [hinge[0] + r[0], hinge[1] + r[1], hinge[2] + r[2]], Q, 1, { tint: lit ? 0xffffffff : 0xff181818 });
    }
  });
  return G;
}

/** The ferry of the props sleeps at this hour. This one has a timetable: its windows (measured on the model) and the
 *  lamps on its decks are lit. */
function ferry(s: Owner, pos: Vec3, yaw: number) {
  const at = around(pos, yaw),
    half = (z: number) => 4.65 * (1 - (Math.abs(z) / 19.13) ** 3.42);
  dress(s, [{ type: 'ferry', pos, yaw }]);
  things(
    s,
    'ferry-light',
    b => {
      const warm = of('glow', 0.4, 0.03),
        k = rgb(0xffdcaa);
      for (const x of [-1, 1]) {
        for (let i = 0; i < 14; i++) {
          const z = -17.4 + i * 2.485;
          beam(b, [x * half(z), 3.5, z], [x * half(z + 1.24), 3.5, z + 1.24], 0.02, 0.62, warm, k);
        }
        for (let i = 0; i < 8; i++) b.box([x * 2.18, 6.22, -5.6 + i * 1.6], [0.02, 0.4, 0.66], warm, k);
        for (const z of [-9.4, 9.4]) {
          b.box([x * 1.68, 8.92, z], [0.02, 0.36, 0.8], warm, k);
          b.box([0, 8.92, z + x * 1.33], [1.1, 0.36, 0.02], warm, k);
        }
      }
    },
    [{ pos, yaw }],
  );
  for (const z of [-13, 0, 13]) for (const x of [-1, 1]) lamp(s, at(x * 4.6, 4.7, z), 110, [1, 0.82, 0.58], 15);
}

/** The end of Eireann Quay: the gate and its board, the tunnel that is shut, whoever has read the sign, and the longest
 *  ferry ride in the world that is not. */
function slip(s: MissionRun, r: Spot, real: boolean): Gate {
  const f = street(s, r),
    W = f.width / 2,
    arm = barrier(s, f, 15),
    bags = trolleys(s, 7),
    rows = (left: number): [string, string][] => [
      ['Ferry', '121 m'],
      ['Every', '15 min'],
      left > 0 ? ['Gate closes', mmss(left)] : ['Gate', 'closed'],
    ];
  let told = -9;
  const board = placard(s, {
      w: 2.5,
      h: 1.5,
      up: 1.95,
      pos: f.put(W + 2.5, 17),
      yaw: f.yaw - 0.16,
      draw: TIMETABLE('ISLAND AIRPORT', 'YTZ', rows(FERRY), false),
    }),
    house = kiosk(s, { pos: f.put(-W - 4.4, 18), yaw: f.yaw + 0.5, title: TITLE('TUNNEL TO TERMINAL'), shutter: true });
  sign(s, { w: 1.3, h: 1.0, draw: SHUT, pos: house.at(0, 1.4, -0.06), yaw: f.yaw + 0.5 });
  lamp(s, house.at(0, 2.7, -1.6), 90, [1, 0.86, 0.66], 9);
  lamp(s, above(f, W + 1.6, 11.6, 4.6), 260, [1, 0.88, 0.72], 14);
  lamp(s, above(f, W + 2.2, 15.4, 2.6), 40, [0.72, 0.86, 1], 7);
  lamp(s, above(f, W + 0.4, 18.5, 3.2), 200, [1, 0.9, 0.76], 12);
  if (real) ferry(s, [-1821, -2.4, 1635], -2.735);
  dress(s, [
    { type: 'barrier_wood', pos: house.at(-1.1, 0, -1.5), yaw: f.yaw + 0.45 },
    { type: 'barrier_wood', pos: house.at(1.4, 0, -1.4), yaw: f.yaw + 0.62 },
    { type: 'gull', pos: house.at(-1.3, 2.98, 1), yaw: 2 },
    { type: 'gull', pos: house.at(0.6, 2.98, 0.6), yaw: 4.4 },
    ...[-1, 0, 1, 2].map(i => ({ type: 'bollard', pos: f.put(W + 0.7, 19 + i * 1.6) })),
  ]);
  stand(s, STAFF, f.put(W + 2.6, 13.2), f.yaw + 2.1);
  for (let i = 0; i < 7; i++)
    bags.give(
      i,
      stand(
        s,
        traveller(i),
        f.put(-W - 1.35 + 0.16 * Math.sin(i * 5), 13.2 - i * 1.2),
        f.yaw + 0.25 * Math.sin(i * 2.7),
      ),
      TINTS[i],
    );
  parked(s, { kind: 'taxi', seed: 7, pos: f.put(-2.7, 26), yaw: f.yaw + Math.PI, hazards: true });
  return {
    get want() {
      return arm.want;
    },
    set want(v) {
      arm.want = v;
    },
    read(left) {
      const n = Math.ceil(left);
      arm.soon = n < 20;
      if (n === told) return;
      told = n;
      board.draw(TIMETABLE('ISLAND AIRPORT', 'YTZ', rows(n), n < 20));
    },
  };
}

/** Queens Quay. The 509 has stood beside you at its stop and sets off when you want to turn across its rails; behind
 *  the rails runs the trail, and it won an award. */
function queensQuay(m: MissionRun, s: MissionRun, runs: (id: number, to: Vec3) => void) {
  const C = new Path(m.course('M06a').pts),
    rail = new Path(
      rails(
        m,
        [
          [[-1700, 0, 1336], 'W'],
          [[-1880, 0, 1312], 0.67],
        ],
        [],
      ).pts,
    ),
    { city } = m.ctx,
    L = C.length;
  const trail = [
      [-1694, 1348],
      [-1705, 1350],
      [-1718, 1355],
      [-1751, 1377],
      [-1757, 1380],
      [-1770, 1384],
      [-1783, 1392],
      [-1791, 1398],
      [-1800, 1404],
      [-1809, 1406],
      [-1826, 1408],
      [-1835, 1428],
    ].flatMap(([x, z]) => [x, city.ground(x, z, 2).y, z]),
    back = Array.from({ length: trail.length / 3 }, (_, i) =>
      trail.slice(trail.length - 3 - i * 3, trail.length - i * 3),
    ).flat(),
    path = new Path(trail);
  const bike = (after: number, seed: number, way: number[]): Crosser => ({
    kind: seed % 2 ? 'cyclist' : 'courier',
    seed,
    way,
    at: meets(C, new Path(way), L - 150, L - 100),
    speed: 5.2,
    after,
    back: way === trail ? 46 : 20,
    bell: 'bike-bell',
  });
  crossing(s, 340, [
    {
      kind: 'streetcar',
      sign: 7,
      route: '509',
      seed: 4,
      way: rail.pts,
      at: meets(C, rail, L - 170, L - 120),
      speed: 8,
      after: 1.4,
      back: 54,
      bell: 'gong',
    },
    bike(-3.2, 11, trail),
    bike(0.4, 24, trail),
    bike(2.6, 35, back),
  ]);
  for (const i of [0, 1, 2]) {
    const p = path.at(8 + i * 3.4),
      q = path.at(118 - i * 5);
    runs(stand(s, { style: 'run', seed: 640 + i * 17, temp: 4 }, p, headingTo(p, q)), q);
  }
}

// ---------------------------------------------------------------- the mission
interface Places {
  slip: Spot;
  union: Spot;
}

const places = new WeakMap<MissionRun, Places>();

const M06: MissionDef = {
  ...dossier('M06'),
  // the clue, for whoever reads luggage; then the gate, its clock, and the ferry behind it
  intro(m) {
    const f = street(m, places.get(m)!.slip);
    return film(
      m,
      titled([
        {
          t: 1.6,
          local: true,
          from: { pos: [0.9, 1.8, 4.3], look: [0.03, 1.45, 2.1], fov: 26 },
          to: { pos: [0.4, 1.66, 3.6], look: [0.02, 1.45, 2.1], fov: 26 },
        },
        {
          t: 2.4,
          from: { pos: above(f, 1.8, 2.6, 1.35), look: above(f, 7, 17, 2.4), fov: 40 },
          to: { pos: above(f, 2.3, 4.4, 1.4), look: above(f, 7.2, 17, 2.4), fov: 40 },
        },
      ]),
    );
  },
  // he is sorry, then he is gone, and then somebody looks at the seat
  outro(m) {
    const { union: u } = places.get(m)!,
      d = around(u.curb, u.yaw),
      /* over the top of the door: the bag stands low */ seat = (k: number): Shot['from'] => ({
        pos: [1.4 - 0.1 * k, 1.86, -0.06 - 0.06 * k],
        look: [0.36, 0.55, 0.24],
        fov: 27,
      }),
      wide = (k: number) => resting({ pos: d(-3.6 - k, 1.7 + k * 0.4, -8.5 - k), look: d(5.4, 1.5, 0.6), fov: 38 });
    return film(m, [
      {
        t: 3.6,
        from: { pos: d(9.1, 1.5, 5.6), look: d(3.4, 1.15, 0), fov: 34 },
        to: { pos: d(9.3, 1.5, 5.0), look: d(4.4, 1.15, 0), fov: 34 },
      },
      { t: 3.8, local: true, from: seat(0), to: seat(1) },
      { t: 60, from: wide(0), to: wide(3) },
    ]);
  },
  async run(m) {
    const S = streetsOf(m),
      { ctx } = m,
      C = m.clock,
      car = ctx.player,
      station: MissionPlace = S.fitted ? 'york-front' : [-292, 0, 764],
      back: MissionPlace[] = ['ferry-slip', 'dan-leckie-queens-quay', 'lake-shore-harbour', 'york-harbour', station];
    const [there, on] = par(m, ['M06a', back], 6034),
      pace = m.pace,
      scale = (d: number, dossier: number) => (Math.abs(d / dossier - 1) < 0.06 ? 1 : d / dossier),
      gateIn = FERRY * scale(there, 3706),
      doorsIn = TRAIN * scale(on, 2328);
    const at = ring(m, 'M06a'),
      union = ring(m, back),
      folk = crew(m),
      ride = rider(m),
      bar = readout(m, 'gate');
    places.set(m, { slip: at, union });
    ride.seat(GILLES);
    // it is still night when he gets in, and the lake turns grey behind the ferry
    daylight(m, 0.13);
    const quay = scene(m, at.curb, s => slip(s, at, !S.fitted), true),
      hall = scene(m, union.curb, s => {
        const g = field(s, union.curb, union.yaw),
          K: Kiosk = kiosk(s, { pos: g(9.2, 0.6), yaw: union.yaw - Math.PI / 2, title: TITLE('TRAIN TO PEARSON') }),
          bags = trolleys(s, 5),
          rows = (left: number): [string, string][] => [
            ['Every', '15 min'],
            ['Takes', '28 min'],
            left > 0 ? ['Doors close', mmss(left)] : ['Doors', 'closed'],
          ],
          T = placard(s, {
            w: 1.7,
            h: 1.1,
            up: 1.7,
            pos: g(5.6, 8),
            yaw: union.yaw - 0.12,
            draw: TIMETABLE('TO PEARSON', 'YYZ', rows(TRAIN), false),
          });
        let told = -9;
        for (const i of [0, 1, 2, 3, 4]) {
          const id = stand(
            s,
            traveller(i + 9),
            g([5.2, 6.4, 4.3, 7.4, 3.3][i], [3.6, 4.4, -3.2, -4.6, -7.5][i]),
            union.yaw - [1.7, 4, 1.4, 1.1, 0.2][i],
          );
          bags.give(i, id, TINTS[(i + 2) % 7]);
        }
        const q = g(4.7, 6.6);
        lamp(s, [q[0], q[1] + 2.4, q[2]], 40, [0.7, 0.85, 1], 6);
        parked(s, { kind: 'taxi', seed: 3, pos: g(0.1, 14), yaw: union.yaw, hazards: true });
        return {
          K,
          read(left: number) {
            const n = Math.ceil(left);
            if (n !== told) {
              told = n;
              T.draw(TIMETABLE('TO PEARSON', 'YYZ', rows(n), n < 20));
            }
          },
        };
      });

    // On the wing: his case, flat so that nobody has to look around it, two straps around both, and the pass under one
    // of them. On the seat, afterwards: thanks.
    const y = WING.y + 0.112,
      z = WING.z,
      strap = of('strap', 0.7),
      box = copies(m, 'carry-on', 1, b => carryOn(b)),
      belt = cargo(
        m,
        'case-straps',
        b => {
          for (const x of [-0.205, 0.137]) {
            for (const s of [-1, 1]) b.box([x, y - 0.018, z + s * 0.198], [0.014, 0.133, 0.0015], strap, rgb(0xe8431f));
            for (const h of [y + 0.115, y - 0.151]) b.box([x, h, z], [0.014, 0.0015, 0.198], strap, rgb(0xe8431f));
          }
        },
        [{ at: [0, 0, 0] }],
      ),
      pass = sign(m, { w: 0.28, h: 0.17, draw: PASS });
    const sack = cargo(
        m,
        'dulse',
        b => paperBag(b, [0, 0, 0]),
        [{ at: [0.36, 0.5, 0.26], q: quat.fromYaw(2.08), size: 0.62 }],
        0,
      ),
      label = sign(m, { w: 0.12, h: 0.08, draw: DULSE });
    let left = false;
    aboard(m, (p, q) => {
      if (left) box.hide(0);
      else box.put(0, p([-0.3, y, z]), quat.mul(q, FLAT), 1, { tint: RED });
      pass.put(left ? [0, -500, 0] : p([0.015, y, z + 0.1945]), q);
      label.put(
        left ? p([0.36 + Math.sin(2.08) * 0.062, 0.6, 0.26 + Math.cos(2.08) * 0.062]) : [0, -500, 0],
        quat.mul(q, quat.fromYaw(2.08)),
      );
    });

    const rest = () => (C.limit ?? 0) - C.t - C.penalty;
    let read = false,
      train = false,
      gone = false;
    m.onUpdate(() => {
      const t = rest(),
        G = quay.value,
        U = hall.value;
      if (G) {
        G.want = read || (C.limit !== undefined && t < 1.4) ? 1 : 0;
        G.read(read ? 0 : C.limit === undefined ? gateIn : t);
      }
      if (U) {
        U.read(train ? t : doorsIn);
        U.K.open = train && (t < 0.6 || gone) ? 0 : 1;
      }
      bar(
        C.limit === undefined || left || m.left <= 0 ? null : `${train ? 'Doors' : 'Gate'} ${mmss(t)}`,
        t / (train ? doorsIn : gateIn),
        t < 20,
      );
    });
    m.cue('start');
    m.cue('+6 s', { after: 6 });
    m.cue('Spadina Crescent', { near: 'spadina-crescent', r: 170 });

    setPace(m, pace, there);
    const ferry = await m.stage('Catch the ferry: 121 m, leaves every 15 min', async () => {
      C.limit = gateIn;
      C.failText = 'The gate is down. The next ferry is in 15 minutes. His flight is in 14';
      m.cue('Queens Quay', { near: 'dan-leckie-queens-quay', r: 130 });
      if (!S.fitted) {
        const go: [number, Vec3][] = [];
        scene(m, [-1790, 2, 1385], s => queensQuay(m, s, (id, to) => go.push([id, to])));
        m.on({ when: () => m.left > 0 && m.left < 330 }, () => {
          for (const [id, to] of go) {
            const p = figure(m, id);
            if (p) p.pace = 3.1;
            walk(m, id, to, p?.yaw ?? 0);
          }
        });
      }
      await m.drive('M06a', { stop: true, arriving: 'Stop at the gate' });
      C.running = false;
      return rest();
    });
    setPace(m, pace, there + on);
    const dawn = () => {
      if (ctx.r.env.hour < 6.8) m.sky({ hour: 6.95 });
    };

    await m.stage('Read the boarding pass', async () => {
      const off = m.onUpdate(() => {
          C.running = false;
        }),
        f = street(m, at),
        W = f.width / 2,
        lane = W - 2.6;
      dawn();
      C.limit = undefined;
      // out for his suitcase, which is where the pass is
      ride.seat(null);
      const he = folk.enter(GILLES, beside(m, 1.75, 0.1), car.yaw - Math.PI / 2);
      ctx.audio.play('door', { pos: car.pos });
      walk(m, he, beside(m, 1.42, 1.55), car.yaw + Math.PI / 2);
      lamp(m, onCar(m, 1, 2.3, 3), 70, [1, 0.95, 0.88], 3.8);
      await m.press('interact', 'Read the boarding pass');
      void m.cue('slip');
      await cut(
        m,
        [
          {
            t: 3.6,
            local: true,
            from: { pos: [0.1, 1.58, 3.2], look: [0.015, y, 2.26], fov: 21 },
            to: { pos: [0.05, 1.54, 2.98], look: [0.015, y, 2.26], fov: 21 },
          },
          {
            t: 2.8,
            from: { pos: above(f, -0.8, 21.4, 1.5), look: above(f, 2.4, 10, 1.15), fov: 34 },
            to: { pos: above(f, -0.5, 20.8, 1.5), look: above(f, 2.5, 10, 1.15), fov: 34 },
          },
          {
            t: 2.8,
            from: { pos: above(f, lane - 1.6, 8.6, 1.62), look: above(f, lane + 30, 51, 3.4), fov: 30 },
            to: { pos: above(f, lane - 1.45, 8.9, 1.62), look: above(f, lane + 30, 51, 3.4), fov: 30 },
          },
          {
            t: 0.9,
            local: true,
            from: { pos: [-1.72, 0.66, 1.25], look: [-1.02, 0.7, -3], fov: 33 },
            to: { pos: [-1.7, 0.64, 0.95], look: [-1.02, 0.7, -3], fov: 33 },
          },
        ],
        [
          [
            3.5,
            () => {
              hop(m, he, f.put(lane, 9.4), f.yaw);
              walk(m, he, f.put(lane, 13), f.yaw);
              const p = figure(m, he);
              if (p) p.wave = true;
            },
          ],
          [
            3.9,
            () => {
              read = true;
              ctx.audio.play('chime', { pos: f.put(W, 15) });
              void m.cue('+3 s');
            },
          ],
          [
            6.4,
            () => {
              hop(m, he, f.put(lane, 13), f.yaw - 0.5);
              const p = figure(m, he);
              if (p) p.wave = false;
              ctx.audio.play('horn', { pos: f.put(W + 40, 80), rate: 0.42 });
              void m.cue('+5 s');
            },
          ],
          [
            9.3,
            () => {
              vanish(m, he);
              ride.seat(GILLES);
            },
          ],
          [9.7, () => ctx.audio.play('door', { pos: car.pos })],
        ],
      );
      off();
    });
    read = true;
    ride.seat(GILLES);

    await m.stage('Union. The train. Go.', async () => {
      train = true;
      C.limit = C.t + C.penalty + doorsIn;
      C.failText = 'The doors have closed. The next train is in 15 minutes, and so is everything else';
      dawn();
      // the clock starts when the car has turned round, or when there was time enough for it
      ctx.hud.toast(`${mmss(doorsIn)} to the train`, 'Turn round first. That part is free.');
      let t = 0;
      const turn = m.onUpdate(dt => {
        t += dt;
        C.running = Math.cos(car.yaw - at.yaw) < -0.9 || t > 14;
        if (C.running) turn();
      });
      m.cue('Harbour St', { near: 'lake-shore-harbour', r: 90 });
      await m.drive(station, { via: back.slice(1, -1), stop: true, arriving: 'Stop at the doors' });
      const spare = rest();
      left = true;
      ride.seat(null);
      belt.keep(0);
      sack.keep(1);
      const he = folk.enter(GILLES, beside(m, 1.75, 0.1), car.yaw - 1.2),
        hand = trolleys(m, 1),
        door = hall.value?.K.at(0, 0, 0.9) ?? beside(m, 9, 0);
      hand.give(0, he, RED);
      ctx.audio.play('door', { pos: car.pos });
      folk.go(he, door, 1.45);
      const p = figure(m, he);
      if (p) p.wave = true;
      const sec = (t: number) => `${Math.round(t / pace)} s to spare`;
      m.finish({
        lines: [
          ['Ferry gate', sec(ferry)],
          ['Train doors', sec(spare)],
          ['Airports', 'two, it turns out'],
          ['On the seat', 'dulse, one bag'],
        ],
      });
      m.on({ after: 5.4 }, () => {
        gone = true;
      });
      await m.cue('end');
      await m.wait(2.4);
    });
  },
};

export default M06;
