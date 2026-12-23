/** M05 ONE PLUS DEN. Four viewings, and an asking price that falls while you drive. At every address three bays, three
 *  posts with signs, and one of them is legal at this hour of this Thursday. In the wrong one an officer turns up after
 *  twelve seconds. The last address is the first one with other words on the board, and Desmond's mat is still there.
 */
import type { MissionDef, MissionRun } from '../api';
import { quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import {
  begin,
  cargo,
  clearBays,
  crew,
  curbside,
  cut,
  field,
  film,
  guide,
  heed,
  into,
  par,
  plates,
  setPace,
  stack,
  stand,
  streetsOf,
  titled,
  WING,
  type Curb,
  type Plate,
  type Role,
  type Shot,
} from './parts_a';
import { aside, carton, copies, of, patch, rgb, scene, things } from './parts_b';
import { around, readout, sign, words, type Draw } from './parts_c';
import { price } from './parts';
import { bar, bay, walk, type Owner } from './parts_world';
import { headingTo, routes } from './run_route';
import { dossier } from './run_talk';

const ASK = 519900,
  FLOOR = 428000,
  RATE = 250,
  TICKET = 5000,
  SQFT = 480,
  READ = 'Read the signs. One of these is legal.',
  WAIT = 'Desmond has decided to wait for 2028';

const PRI: Role = { style: 'office', seed: 47, want: { body: 1, old: false, right: 'phone' } },
  DESMOND: Role = { style: 'home', seed: 2028, want: { body: 0, old: false, right: null } },
  OFFICER: Role = { style: 'office', seed: 113, temp: 6, want: { body: 0, old: false, right: 'phone' } };

const usd = (v: number) => `$${Math.round(v).toLocaleString('en-CA')}`;

// ---------------------------------------------------------------- the signs
/** what one post says, on steel and in words; its arrow points at the bay behind it (1) or at the curb ahead of it
 *  (-1) */
interface Post {
  says: string;
  list: Plate[];
  legal?: boolean;
}

const DAN_LECKIE: Post[] = [
  { says: 'No parking 4–6 pm Mon–Fri', list: [{ mark: 'no-parking', lines: ['4 PM – 6 PM', 'MON – FRI'], arrow: 1 }] },
  {
    says: '1 hr 8 am–6 pm Mon–Sat',
    legal: true,
    list: [{ mark: 'parking', lines: ['1 HR', '8 AM – 6 PM', 'MON – SAT'], arrow: 1 }],
  },
  {
    says: 'Permit only 12:01–7 am, over: No standing 7–9 am, 4–6 pm Mon–Fri',
    list: [
      { mark: 'parking', lines: ['PERMIT ONLY', '12:01 – 7 AM'], arrow: 1 },
      { lines: ['NO', 'STANDING', '7 AM – 9 AM', '4 PM – 6 PM', 'MON – FRI'], red: true, arrow: 1 },
    ],
  },
];

const PORTLAND: Post[] = [
  {
    says: 'Commercial loading 7 am–4 pm',
    legal: true,
    list: [{ lines: ['COMMERCIAL', 'LOADING', '7 AM – 4 PM', 'MON – FRI'], arrow: 1 }],
  },
  { says: 'No stopping', list: [{ mark: 'no-stopping', lines: ['ANYTIME'], arrow: 1 }] },
  { says: 'Taxi stand', list: [{ lines: ['TAXI', 'STAND', '4 CABS'], red: true, arrow: 1 }] },
];

const LYNN_WILLIAMS: Post[] = [
  { says: 'Reserved car share', list: [{ mark: 'no-parking', lines: ['RESERVED', 'CAR SHARE'], arrow: 1 }] },
  {
    says: 'No parking 1st to 15th, Apr 1–Nov 30',
    legal: true,
    list: [{ mark: 'no-parking', lines: ['1ST TO 15TH', 'APR 1 – NOV 30'], arrow: 1 }],
  },
  { says: '2 hr', list: [{ mark: 'parking', lines: ['2 HR', '8 AM – 6 PM'], arrow: -1 }] },
];

/** Three metres of steel tube with the plates on top, half as large again as in the street: they are read from a car
 *  that lies very low. */
function post(m: Owner, pos: Vec3, yaw: number, list: Plate[]) {
  const h = (stack(list) * 1.5) / 100,
    d = around(pos, yaw);
  things(
    m,
    'sign-post',
    b => {
      b.cylinder([0, 0, 0], 0.03, 0.03, 3.3, 12, of('plain', 0.45, 0.8), rgb(0xa9adb0));
      b.cylinder([0, 3.3, 0], 0.031, 0.02, 0.02, 12, of('plain', 0.45, 0.8), rgb(0x8d9194));
    },
    [{ pos, yaw }],
  );
  sign(m, {
    w: 0.45,
    h,
    draw: c => {
      c.scale(1.5, 1.5);
      plates(c, 30, list);
    },
    pos: d(0, 3.24 - h / 2, -0.04),
    yaw,
  });
  // bare aluminium for whoever comes from the other side
  things(
    m,
    `sign-back-${Math.round(h * 100)}`,
    b => {
      for (const [x, y] of [
        [0.217, h / 2 - 0.045],
        [0.18, h / 2 - 0.012],
      ])
        b.box([0, 3.24 - h / 2, -0.034], [x, y, 0.0025], of('plain', 0.5, 0.7), rgb(0xb4b7b9));
    },
    [{ pos, yaw }],
  );
}

// ---------------------------------------------------------------- the condo
/** 480 square feet in metres: walls, doors [hinge, other end, side], thin lines for a counter, a tub and a balcony */
const WALLS = [
  [0, 0, 8.6, 0],
  [8.6, 0, 8.6, 0.9],
  [8.6, 4.3, 8.6, 5.2],
  [8.6, 5.2, 0, 5.2],
  [0, 5.2, 0, 1.3],
  [0, 0.4, 0, 0],
  [0, 1.5, 1.1, 1.5],
  [1.9, 1.5, 2.45, 1.5],
  [3.15, 1.5, 3.9, 1.5],
  [4.7, 1.5, 5.2, 1.5],
  [2.2, 1.5, 2.2, 5.2],
  [3.4, 1.5, 3.4, 3.1],
  [2.2, 3.1, 3.4, 3.1],
  [5.2, 1.5, 5.2, 5.2],
];

const DOORS = [
    [0, 0.4, 0, 1.3, -1],
    [1.1, 1.5, 1.9, 1.5, 1],
    [2.45, 1.5, 3.15, 1.5, -1],
    [3.9, 1.5, 4.7, 1.5, 1],
  ],
  THIN = [
    [2.3, 0.62, 5.6, 0.62],
    [5.6, 0.05, 5.6, 0.62],
    [0.1, 4.35, 1.75, 4.35],
    [1.75, 4.35, 1.75, 5.1],
    [8.6, 0.9, 9.5, 0.9],
    [9.5, 0.9, 9.5, 4.3],
    [9.5, 4.3, 8.6, 4.3],
    [8.55, 0.9, 8.55, 4.3],
    [8.65, 0.9, 8.65, 4.3],
  ];

/** words in the plan: [text, x, y, height in metres] */
type Label = [string, number, number, number];

interface Listing {
  cue: string;
  place: string;
  leg?: string;
  time: string;
  goal: string;
  posts: Post[];
  title: string;
  labels: Label[];
  mirror?: boolean;
  upside?: boolean;
  stamp?: string;
}

const LIST: Listing[] = [
  {
    cue: 'stop 1',
    place: 'fort-york-dan-leckie',
    time: '4:12 pm',
    goal: READ,
    posts: DAN_LECKIE,
    title: '1 + 1 + DEN',
    labels: [
      ['1', 6.9, 2.7, 1.1],
      ['+1', 4.3, 3.9, 0.8],
      ['DEN', 2.8, 2.3, 0.42],
      ['BATH', 1.1, 3.0, 0.42],
    ],
  },
  {
    cue: 'stop 2',
    place: 'portland-richmond',
    leg: 'M05a',
    time: '4:15 pm',
    goal: 'Viewing 2 of 4: Portland and Richmond',
    posts: PORTLAND,
    title: '1 + DEN',
    mirror: true,
    labels: [
      ['CHEF’S KITCHEN', 2.9, 1.06, 0.46],
      ['1', 6.9, 3.1, 1.1],
      ['DEN', 4.3, 3.9, 0.5],
      ['BATH', 1.1, 3.0, 0.42],
    ],
  },
  {
    cue: 'stop 3',
    place: 'east-liberty',
    leg: 'M05b',
    time: '4:18 pm',
    goal: 'Viewing 3 of 4: Liberty Village',
    posts: LYNN_WILLIAMS,
    title: '1, LAKE VIEW',
    upside: true,
    labels: [
      ['1', 6.9, 2.7, 1.1],
      ['STUDY', 4.3, 3.9, 0.45],
      ['BATH', 1.1, 3.0, 0.42],
      ['LAKE', 9.06, 4.75, 0.34],
    ],
  },
  {
    cue: 'stop 4',
    place: 'fort-york-dan-leckie',
    leg: 'M05c',
    time: '4:20 pm',
    goal: 'Viewing 4 of 4: a new listing',
    posts: DAN_LECKIE,
    title: '1 + 2',
    stamp: 'RELISTED',
    labels: [
      ['1', 6.9, 2.7, 1.1],
      ['+1', 4.3, 3.9, 0.8],
      ['+2', 2.8, 2.3, 0.6],
      ['BATH', 1.1, 3.0, 0.42],
    ],
  },
];

function plan(c: CanvasRenderingContext2D, x0: number, y0: number, k: number, l: Listing) {
  const X = (x: number) => x0 + k * (l.mirror ? 9.5 - x : x),
    Y = (y: number) => y0 + k * (l.upside ? 5.2 - y : y),
    lines = (all: number[][], w: number) => {
      c.lineWidth = w;
      c.beginPath();
      for (const [a, b, d, e] of all) {
        c.moveTo(X(a), Y(b));
        c.lineTo(X(d), Y(e));
      }
      c.stroke();
    };
  c.strokeStyle = c.fillStyle = '#17191b';
  c.lineCap = 'square';
  lines(THIN, 0.22);
  lines(WALLS, 0.95);
  c.lineWidth = 0.25;
  for (const [hx, hy, ex, ey, s] of DOORS) {
    const dx = ex - hx,
      dy = ey - hy;
    c.beginPath();
    c.moveTo(X(hx), Y(hy));
    for (let i = 0; i <= 10; i++) {
      const a = (1 - i / 10) * (Math.PI / 2),
        p = Math.cos(a),
        q = Math.sin(a) * s;
      c.lineTo(X(hx + dx * p - dy * q), Y(hy + dy * p + dx * q));
    }
    c.stroke();
  }
  for (const [t, x, y, h] of l.labels) words(c, [t], X(x) - 20, Y(y) - (h * k) / 2, 40, h * k, { lead: 1 });
}

/** the board on the sidewalk, 56 by 92 centimetres */
const listing =
  (l: Listing, now: number): Draw =>
  (c, W, H) => {
    c.fillStyle = '#fbfaf5';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#0d5f63';
    c.fillRect(0, 0, W, 17);
    c.fillStyle = '#fbfaf5';
    words(c, ['OPEN HOUSE'], 3, 2, W - 6, 9.5);
    words(c, ['PRI SANDHU-LECLAIR'], 6, 11.4, W - 12, 3.8, { weight: 500 });
    c.fillStyle = '#17191b';
    words(c, [l.title], 3, 19, W - 6, 13);
    plan(c, 3.6, 35, 5.15, l);
    c.fillStyle = '#17191b';
    words(c, [`${SQFT} SQ FT`], 4, 64, W - 8, 5.6, { weight: 500 });
    words(c, [usd(ASK)], 8, 70.2, W - 16, 5.4, { weight: 500 });
    c.fillStyle = '#c4122f';
    c.fillRect(W * 0.29, 72.8, W * 0.42, 0.55);
    words(c, [usd(Math.round(now / 100) * 100)], 4, 76.5, W - 8, 13);
    if (l.stamp) {
      c.save();
      c.translate(W / 2, 49);
      c.rotate(-0.26);
      c.strokeStyle = c.fillStyle = 'rgba(196,18,47,.92)';
      c.lineWidth = 1.1;
      c.strokeRect(-23, -6.5, 46, 13);
      words(c, [l.stamp], -21, -5, 42, 10);
      c.restore();
    }
  };

const SPOT =
  (sold: boolean): Draw =>
  (c, W, H) => {
    c.fillStyle = '#fbfaf5';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#0d5f63';
    c.lineWidth = 1.6;
    c.strokeRect(1.8, 1.8, W - 3.6, H - 3.6);
    c.fillStyle = '#17191b';
    words(c, ['PARKING SPOT'], 5, 5, W - 10, 9);
    words(c, ['14.5 m²'], 5, 14, W - 10, 15);
    words(c, ['SOLD SEPARATELY'], 7, 31, W - 14, 6.5, { weight: 500 });
    if (sold) {
      c.translate(W / 2, H / 2);
      c.rotate(-0.2);
      c.fillStyle = '#c4122f';
      c.fillRect(-25, -9, 50, 18);
      c.fillStyle = '#fbfaf5';
      words(c, ['SOLD'], -22, -8, 44, 16);
    }
  };

const DEN: Draw = (c, W, H) => {
  c.fillStyle = '#1d1a18';
  words(c, ['DEN'], 0, 0, W, H, { font: '"Marker Felt", "Comic Sans MS", "Archivo Narrow", sans-serif', weight: 400 });
};

/** A folding board: two panels with the same print, thirteen degrees off upright. `yaw` is where somebody looks who
 *  reads it from the front. */
function board(m: Owner, pos: Vec3, yaw: number, draw: Draw) {
  things(
    m,
    'open-house',
    b => {
      const white = of('plain', 0.42),
        frame = rgb(0xf2f1ec);
      for (const z of [-1, 1]) {
        bar(b, [0, 0.02, z * 0.235], [0, 0.985, z * 0.012], 0.011, 0.3, white, frame);
        for (const x of [-0.292, 0.292])
          bar(b, [x, 0.0, z * 0.243], [x, 0.99, z * 0.02], 0.013, 0.012, of('plain', 0.4, 0.7), rgb(0x8e9396));
      }
      b.box([0, 0.99, 0], [0.2, 0.01, 0.028], of('plain', 0.4, 0.7), rgb(0x8e9396));
    },
    [{ pos, yaw }],
    [0.3, 0.5, 0.24],
  );
  const sides = [yaw, yaw + Math.PI].map(y => {
    const s = sign(m, { w: 0.56, h: 0.92, draw });
    s.put(around(pos, y)(0, 0.507, -0.141), quat.mul(quat.fromYaw(y), quat.axis([1, 0, 0], -0.229)));
    return s;
  });
  return {
    draw(f: Draw) {
      for (const s of sides) s.draw(f);
    },
  };
}

/** A yoga mat, 61 centimetres of it, rolled up: a sheet of five millimetres that winds four and a half times around
 *  nothing, held by two bands. It lies along x. */
function yoga(b: MeshBuilder) {
  const L = 0.305,
    mat = of('cloth', 0.94, 0.1),
    T = 4.5,
    R = (t: number) => 0.014 + 0.047 * t,
    w = (t: number) => t * T * 2 * Math.PI,
    at = (x: number, r: number, t: number): Vec3 => [x, r * Math.cos(w(t)), r * Math.sin(w(t))];
  patch(b, 110, 1, (u, v) => at((v * 2 - 1) * L, R(u), u), { mat, color: rgb(0x5b3f8c) });
  for (const s of [-1, 1])
    patch(b, 110, 1, (u, v) => at(s * L, R(u) - 0.0052 * (s > 0 ? v : 1 - v), u), { mat, color: rgb(0x8f78bd) });
  for (const x of [-0.19, 0.19])
    patch(
      b,
      28,
      1,
      (u, v) => {
        const a = u * 2 * Math.PI;
        return [x + (v * 2 - 1) * 0.011, 0.0635 * Math.cos(a), 0.0635 * Math.sin(a)];
      },
      { mat: of('strap', 0.7), color: rgb(0x1d1d20) },
    );
}

// ---------------------------------------------------------------- the mission
interface Address {
  at: Curb;
  ok: number;
  board: Vec3;
  look: number;
}

const last = new WeakMap<MissionRun, Address>();

const address = (m: MissionRun, i: number): Address => {
  const at = curbside(m, i % 3 ? LIST[i].place : begin(m)),
    ok = LIST[i].posts.findIndex(p => p.legal);
  return { at, ok, board: at.put(ok, 3.05, 3.3), look: at.slots[ok].yaw - 0.5 };
};

/** the board and nothing else, slowly closer, with room for a subtitle below it */
const reading = (a: Address, t: number): Shot => {
  const d = around(a.board, a.look);
  return {
    t,
    from: { pos: d(0.12, 1.0, -2.2), look: d(0, 0.41, 0), fov: 35 },
    to: { pos: d(0.05, 0.94, -1.85), look: d(0, 0.41, 0), fov: 35 },
  };
};

const M05: MissionDef = {
  ...dossier('M05'),
  // three posts that disagree, and somebody who is sure that you can park here
  intro(m) {
    const a = address(m, 0),
      p = around(a.at.slots[0].pos, a.at.slots[0].yaw),
      f = around(a.at.slots[a.ok].pos, a.at.slots[a.ok].yaw);
    return film(
      m,
      titled([
        {
          t: 1.7,
          from: { pos: p(0.5, 1.5, -0.9), look: p(1.9, 3.0, 6), fov: 37 },
          to: { pos: p(0.7, 1.55, 0), look: p(1.9, 3.0, 6), fov: 37 },
        },
        {
          t: 2.3,
          from: { pos: f(-1.5, 1.4, -2.9), look: f(3.3, 0.9, 2.8), fov: 32 },
          to: { pos: f(-0.7, 1.35, -2), look: f(3.3, 0.9, 2.8), fov: 32 },
        },
      ]),
    );
  },
  // his mat, the new words on the board, and at last something he can afford to want
  outro(m) {
    const a = last.get(m)!,
      { pos, yaw } = a.at.slots[a.ok],
      f = around(pos, yaw);
    return film(m, [
      {
        t: 3.1,
        from: { pos: f(1.75, 0.62, 5.3), look: f(2.75, 0.88, 1.2), fov: 38 },
        to: { pos: f(1.85, 0.6, 5.0), look: f(2.75, 0.88, 1.2), fov: 38 },
      },
      reading(a, 3.6),
      {
        t: 60,
        from: { pos: f(-4.6, 2.9, 7.4), look: f(0.7, 0.5, 0.9), fov: 38 },
        to: { pos: f(-5.4, 3.4, 8.6), look: f(0.7, 0.5, 0.9), fov: 38 },
      },
    ]);
  },
  async run(m) {
    // from bay to bay, which is a little farther than from corner to corner: the price follows the metres that are
    // driven
    par(m, ['M05a', 'M05b', 'M05c'], 5423);
    const S = streetsOf(m),
      bays = LIST.map((_, i) => address(m, i).at),
      way = bays.map((b, i) =>
        i
          ? (S.plan(
              bays[i - 1].lane,
              bays[i - 1].slots[0].yaw,
              S.stand(b.lane, b.slots[0].yaw),
              [...routes[LIST[i].leg!].via.slice(1, -1), b.from].map(p => S.spot(p)),
            )?.route.length ?? 1800)
          : 30,
      );
    const from = (i: number) => way.slice(i).reduce((a, d) => a + d, 0),
      pace = from(0) / 5423,
      leg = (i: number) => {
        setPace(m, pace, from(i));
        return LIST[i].goal;
      };
    leg(0);
    const { ctx } = m,
      H = ctx.hud,
      car = ctx.player,
      C = m.clock,
      P = price(m, { start: ASK, perSecond: RATE, failBelow: FLOOR, failText: WAIT }),
      folk = crew(m),
      officer = readout(m, 'officer'),
      mat = cargo(m, 'mat', yoga, [{ at: [0, WING.y + 0.066, WING.z] }]);
    m.state.tickets = 0;
    // the second at which he gives up, as a limit: the numbers turn red in time, and a retry that can only end the same
    // way is not offered
    C.failText = WAIT;
    m.onUpdate(() => {
      C.limit = C.t + C.penalty + ((P.value - FLOOR) * m.pace) / RATE;
    });

    /** One address: read, park, look at it. Ends when the car stands in the legal bay. */
    const visit = async (i: number) => {
      const l = LIST[i],
        A = address(m, i),
        { slots } = A.at,
        S = slots[A.ok];
      m.sky({ hour: 16.2 + i * 0.045, seconds: 5 });
      last.set(m, A);
      const set = scene(
          m,
          S.pos,
          s => {
            // now that the street is there: once more, for its real height
            const { at, board: b, look } = address(m, i),
              f = (r: number, a: number) => at.put(A.ok, r, a),
              bays = at.slots.map((q, k) => bay(s, { id: k, pos: q.pos, yaw: q.yaw }));
            clearBays(s, at.slots);
            ctx.traffic.clearAround(S.pos, 26);
            l.posts.forEach((p, k) => post(s, at.put(k, 1.95, 3), at.slots[k].yaw - 0.12, p.list));
            const show = board(s, b, look, listing(l, P.value));
            stand(s, PRI, f(3.95, 2.2), S.yaw + 2.4, { wave: true });
            const mark = ctx.fx.marker(f(3, 0.4), { kind: 'pickup', radius: 1.3 });
            s.cleanup(() => mark.remove());
            const roll = copies(s, 'mat', 1, yoga),
              lean = () => {
                const p = around(b, look)(-0.42, 0.3, 0.06);
                roll.put(
                  0,
                  p,
                  quat.mul(
                    quat.mul(quat.fromYaw(look), quat.axis([0, 0, 1], Math.PI / 2 - 0.19)),
                    quat.axis([1, 0, 0], 0.6),
                  ),
                );
              };
            if (i === 3) lean();
            return { bays, show, lean };
          },
          i === 0,
        ),
        wrong = () => set.value?.bays.findIndex((b, k) => b.parked && k !== A.ok) ?? -1;
      heed(m);
      guide(m, { bend: line => into(line, S) });
      aside(
        m.drive(A.at.lane, {
          via: l.leg ? [...routes[l.leg].via.slice(1, -1), A.at.from] : [],
          stop: true,
          radius: 0,
          marker: null,
          arriving: READ,
        }),
      );
      m.on({ when: () => m.left < 150 }, () => H.toast(l.time, i ? 'Still Thursday' : 'Thursday, December 10', 3.5));

      // whoever rolls past slowly gets the sign read to him, and at walking pace the price waits; whoever stops under
      // the wrong one meets somebody who has read it
      let read = -1,
        stopped = -1,
        t = 0,
        who = 0,
        calm = false;
      const fined = new Set<number>();
      m.onUpdate(dt => {
        const slow = read >= 0 && Math.abs(car.speed) < 4;
        if (slow !== calm && (calm || C.running)) {
          calm = slow;
          C.running = !slow;
        }
        const near =
          Math.abs(car.speed) < 9
            ? slots.findIndex((q, k) => {
                const p = A.at.put(k, -2, 0.8);
                return Math.hypot(p[0] - car.pos[0], p[2] - car.pos[2]) < 4.6;
              })
            : -1;
        if (near !== read && set.value) {
          read = near;
          H.objective(
            near < 0
              ? READ
              : `Sign: “${l.posts[near].says}” ${l.posts[near].list.some(p => p.arrow === -1) ? '←' : '→'}`,
          );
        }
        const k = wrong();
        if (k !== stopped) {
          stopped = k;
          t = 0;
          const q = (r: number, a: number) => A.at.put(k < 0 ? 0 : k, r, a);
          if (k >= 0) {
            void m.cue('wrong bay');
            if (!fined.has(k)) {
              who ||= stand(m, OFFICER, q(3.2, -15.5), S.yaw);
              walk(m, who, q(1.95, -2.4), S.yaw + 0.5);
            }
          } else if (who) walk(m, who, q(3.2, -18), S.yaw + Math.PI);
        }
        const due = k >= 0 && !fined.has(k);
        if (due && (t += dt) > 12) {
          fined.add(k);
          P.value -= TICKET;
          m.state.tickets++;
          H.toast(`Ticket: −${usd(TICKET)}`, 'It comes off the asking price. Nobody asks why.', 5);
          ctx.audio.play('error');
        }
        officer(due ? `Officer in ${Math.ceil(12 - t)} s` : null, t / 12, t > 7);
      });
      await m.until(() => !!set.value?.bays[A.ok].parked);
      officer(null);
      H.objective(l.goal);
      set.value!.show.draw(listing(l, P.value));
      return { A, S, set: set.value!, f: (r: number, a: number) => A.at.put(A.ok, r, a) };
    };
    /** What can be seen of a condo from the sidewalk. The price stands still as long as somebody is looking at it. */
    const view = async (i: number) => {
      const { A, S, set, f } = await visit(i),
        e = around(S.pos, S.yaw),
        door = () => ctx.audio.play('door', { pos: car.pos });
      let he = 0;
      C.running = false;
      void m.cue(LIST[i].cue);
      await cut(
        m,
        [
          {
            t: 2.7,
            from: { pos: e(1.7, 1.35, 8.4), look: e(2.55, 1.0, 0.8), fov: 36 },
            to: { pos: e(1.8, 1.35, 7.6), look: e(2.55, 1.0, 0.8), fov: 36 },
          },
          reading(A, 3.2),
          {
            t: 0.9,
            local: true,
            from: { pos: [-1.72, 0.66, 1.25], look: [-1.02, 0.7, -3], fov: 33 },
            to: { pos: [-1.7, 0.64, 0.95], look: [-1.02, 0.7, -3], fov: 33 },
          },
        ],
        [
          [0.1, door],
          [
            0.3,
            () => {
              he = folk.enter(DESMOND, f(1.5, -0.2), S.yaw - 1.4);
              walk(m, he, f(2.75, 1.5), S.yaw - 0.35);
            },
          ],
          [
            1.5,
            () => {
              if (i === 0) {
                mat.keep(0);
                set.lean();
              }
            },
          ],
          [5.6, () => folk.go(he, f(1.5, -0.2))],
          [6.5, door],
        ],
      );
      C.running = true;
    };

    m.cue('start');
    await m.stage(leg(0), () => view(0));
    mat.keep(0);
    await m.stage(leg(1), () => {
      m.cue('driving', { after: 6 });
      return view(1);
    });
    await m.stage(leg(2), () => view(2));
    await m.stage(leg(3), async () => {
      const { S, f } = await visit(3),
        e = around(S.pos, S.yaw),
        nose = field(m, car.pos, car.yaw)(-0.35, car.dims.length / 2 + 0.55),
        spot = e(1.95, 0, 3.6),
        from = e(-5.4, 3.4, 8.6),
        yaw = headingTo(from, spot),
        n: number = m.state.tickets;
      walk(m, stand(m, DESMOND, f(1.5, -0.2), S.yaw - 1.4), f(2.7, 1.3), S.yaw - 0.3);
      things(m, 'den-box', b => carton(b, [0, 0.19, 0], [0.29, 0.19, 0.21]), [{ pos: nose, yaw }]);
      sign(m, { w: 0.36, h: 0.2, draw: DEN, pos: around(nose, yaw)(0, 0.17, -0.214), yaw });
      things(
        m,
        'spot-legs',
        b => {
          for (const x of [-0.2, 0.2])
            b.cylinder([x, 0, 0], 0.008, 0.008, 0.9, 8, of('plain', 0.4, 0.8), rgb(0x9a9c9e));
        },
        [{ pos: spot, yaw }],
      );
      const offer = sign(m, { w: 0.62, h: 0.42, draw: SPOT(false), pos: around(spot, yaw)(0, 0.76, -0.012), yaw });
      m.finish({
        score: P.value,
        lines: [
          ['Asking price in the morning', usd(ASK)],
          ['Per square foot', usd(P.value / SQFT)],
          ['Tickets', n ? `${n}, −${usd(n * TICKET)}` : 'none'],
          ['Viewed', 'three condos, four times'],
        ],
      });
      await m.cue('stop 4');
      await m.wait(0.6);
      await m.cue('+4 s');
      await m.wait(0.5);
      offer.draw(SPOT(true));
      ctx.audio.play('confirm');
      await m.cue('end');
      await m.wait(1.4);
    });
  },
};

export default M05;
