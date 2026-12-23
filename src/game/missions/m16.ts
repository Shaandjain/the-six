/** M16 FORMERLY: directions by what used to be there. No line, no arrows, and a GPS that gives up first. At the right
 *  corner the old sign comes back for as long as it takes to turn. A hundred points: five for every jolt over 0.35 g,
 *  ten for every wrong turn. Under forty she takes the bus. */
import type { MissionDef, MissionRun } from '../api';
import { clamp, damp, quat, type Vec3 } from '../../core/math';
import { comfort } from './parts';
import {
  around,
  cast,
  chat,
  core,
  curb,
  honest,
  inOrder,
  onGround,
  readout,
  shots,
  sign,
  softly,
  standing,
  words,
  type Draw,
  type Sign,
} from './parts_c';
import { dress, person } from './parts_world';
import { flat } from './run_route';
import { dossier, type Line } from './run_talk';

const JOLT = 0.35,
  FEE = { jolt: 5, turn: 10 },
  LOST = 40;

/** in front of the doors of Union Station, on the north side of Front Street */
const STATION: Vec3 = [-196, 0, 737];

interface Leg {
  say: string;
  /** the corner that counts, and how far behind it the leg ends */
  to: string;
  on: number;
  via?: string[];
  /** what the telephone finds */
  search: [string, string];
  talk: Line[];
}

const LEGS: Leg[] = [
  {
    say: "Right at Honest Ed's",
    to: 'bathurst-bloor',
    on: 45,
    search: ["No results for Honest Ed's", 'Did you mean: 800 rental suites?'],
    talk: [['BEV', "That's Bathurst and Bloor, driver. For the rest of us."]],
  },
  {
    say: 'Right at Stollerys',
    to: 'yonge-bloor',
    on: 45,
    search: ['No results for Stollerys', 'Did you mean: a hole?'],
    talk: [
      ['DORES', 'Now straight, straight, straight. At Stollerys you turn right.'],
      ['BEV', "That's a crane, Dores."],
      ['DORES', 'It was a very good store. You will see it.'],
    ],
  },
  {
    say: 'Left for the hockey',
    to: 'yonge-college',
    on: 45,
    search: ['No results for the hockey', 'Did you mean: groceries?'],
    talk: [
      ['DORES', 'My priest said, never go on Yonge Street.'],
      ['BEV', 'Did you go?'],
      ['DORES', 'Every Friday. It was on the way to the bank.'],
    ],
  },
  {
    say: "Right, and right, and back to Sam's",
    to: 'yonge-gould',
    on: 25,
    via: ['church-carlton', 'church-gerrard', 'gerrard-yonge'],
    search: ["No results for Sam's", 'Did you mean: a student centre?'],
    talk: [
      ['DORES', 'Right at the church, and right again where the parking lot is.'],
      ['BEV', "It's a tower now."],
      ['DORES', "It's parking with people."],
    ],
  },
  {
    say: "Past Simpson's",
    to: 'yonge-queen',
    on: 45,
    search: ["No results for Simpson's", 'Did you mean: for lease?'],
    talk: [['DORES', "Now straight. We go past Simpson's. I have no money with me, so don't stop."]],
  },
];

// ---------------------------------------------------------------- what used to be there
const GOLD = '#ffd66b',
  RED = '#ff5a36',
  WHITE = '#fff3d8';

/** a row of light bulbs along a frame, centimetres */
const lamps = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number, r: number) => {
  c.fillStyle = '#f0f';
  const n = Math.round((2 * (w + h)) / step);
  for (let i = 0; i < n; i++) {
    let d = (i / n) * 2 * (w + h),
      p: [number, number];
    if (d < w) p = [x + d, y];
    else if ((d -= w) < h) p = [x + w, y + d];
    else if ((d -= h) < w) p = [x + w - d, y + h];
    else p = [x, y + h - (d - w)];
    c.beginPath();
    c.arc(p[0], p[1], r, 0, 7);
    c.fill();
  }
};

/** letters as tubes of light: a bright edge and hardly anything inside */
const neon = (
  c: CanvasRenderingContext2D,
  rows: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  line: number,
  o: Parameters<typeof words>[6] = {},
) => {
  c.save();
  c.globalAlpha = 0.28;
  c.fillStyle = color;
  words(c, rows, x, y, w, h, o);
  c.globalAlpha = 1;
  c.strokeStyle = color;
  words(c, rows, x, y, w, h, { ...o, stroke: line });
  c.restore();
};

const BARGAINS: Draw = (c, W, H) => {
  lamps(c, W * 0.03, H * 0.05, W * 0.94, H * 0.9, 24, 6.5);
  lamps(c, W * 0.065, H * 0.11, W * 0.87, H * 0.78, 24, 5);
  neon(c, ['HONEST'], W * 0.1, H * 0.13, W * 0.8, H * 0.4, GOLD, 9, {
    weight: 900,
    font: '"Arial Black", Arial, sans-serif',
  });
  neon(c, ["ED'S"], W * 0.1, H * 0.48, W * 0.8, H * 0.4, RED, 11, {
    weight: 900,
    font: '"Arial Black", Arial, sans-serif',
  });
};

/** a hatter's script, and the suit he wore three times */
const SUITS: Draw = (c, W, H) => {
  c.strokeStyle = GOLD;
  c.lineWidth = 4;
  c.strokeRect(W * 0.015, H * 0.04, W * 0.97, H * 0.92);
  neon(c, ['Stollerys'], W * 0.29, H * 0.1, W * 0.67, H * 0.52, WHITE, 5, {
    weight: 'italic 700',
    font: 'Georgia, serif',
  });
  neon(c, ["MEN'S WEAR"], W * 0.36, H * 0.68, W * 0.53, H * 0.17, GOLD, 2.4, { weight: 700, font: 'Georgia, serif' });
  c.save();
  c.translate(W * 0.145, H * 0.5);
  c.scale(H / 300, H / 300);
  c.lineWidth = 6;
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = WHITE;
  const P = (d: string) => c.stroke(new Path2D(d));
  P('M0 -112 q0 -18 14 -18 q14 0 14 14 q0 10 -28 22');
  P('M0 -94 L-74 -58 L-84 96 L-54 100 L-50 -6 M0 -94 L74 -58 L84 96 L54 100 L50 -6');
  P('M-52 0 L-52 118 L-4 118 L0 26 L-30 -80 M52 0 L52 118 L4 118 L0 26 L30 -80');
  P('M-30 -80 L-46 -40 L-30 -34 L0 26 M30 -80 L46 -40 L30 -34 L0 26');
  P('M-7 -88 L7 -88 L4 -74 L10 0 L0 14 L-10 0 L-4 -74 Z');
  c.beginPath();
  c.arc(-10, 56, 3, 0, 7);
  c.arc(-10, 84, 3, 0, 7);
  c.stroke();
  c.restore();
};

const HOCKEY =
  (arrow: boolean): Draw =>
  (c, W, H) => {
    const x = arrow ? W * 0.24 : W * 0.04,
      w = W * 0.96 - x;
    lamps(c, x, H * 0.08, w, H * 0.84, 22, 5.5);
    neon(c, ['HOCKEY'], x + w * 0.05, H * 0.12, w * 0.9, H * 0.42, WHITE, 8, { weight: 900 });
    neon(c, [arrow ? 'TONIGHT' : 'TONIGHT 8:00'], x + w * 0.07, H * 0.55, w * 0.86, H * 0.32, RED, 6, { weight: 800 });
    if (!arrow) return;
    c.fillStyle = '#f0f';
    const dot = (px: number, py: number) => {
      c.beginPath();
      c.arc(W * px, H * py, 6.5, 0, 7);
      c.fill();
    };
    for (let i = 0; i < 7; i++) {
      dot(0.03 + i * 0.03, 0.5);
      if (i < 5) {
        dot(0.03 + i * 0.022, 0.5 - i * 0.085);
        dot(0.03 + i * 0.022, 0.5 + i * 0.085);
      }
    }
  };

/** Two big records, going around. The label is off centre on purpose: otherwise nobody could see them turn */
const RECORD: Draw = (c, W, H) => {
  const R = W * 0.48;
  c.translate(W / 2, H / 2);
  c.lineWidth = 9;
  c.strokeStyle = RED;
  c.beginPath();
  c.arc(0, 0, R, 0, 7);
  c.stroke();
  c.lineWidth = 2.2;
  c.strokeStyle = WHITE;
  for (let i = 0; i < 6; i++) {
    c.globalAlpha = 0.75 - i * 0.07;
    c.beginPath();
    c.arc(0, 0, R * (0.88 - i * 0.075), 0, 7);
    c.stroke();
  }
  c.globalAlpha = 0.5;
  c.fillStyle = WHITE;
  for (const a of [0.3, 0.3 + Math.PI]) {
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, R * 0.9, a, a + 0.34);
    c.closePath();
    c.fill();
  }
  c.globalAlpha = 1;
  c.strokeStyle = GOLD;
  c.lineWidth = 8;
  c.beginPath();
  c.arc(0, 0, R * 0.36, 0, 7);
  c.stroke();
  c.fillStyle = GOLD;
  words(c, ['BABY'], -R * 0.27, -R * 0.3, R * 0.54, R * 0.26, { weight: 900 });
  c.beginPath();
  c.arc(0, R * 0.06, R * 0.035, 0, 7);
  c.fill();
};

const RECORDS: Draw = (c, W, H) => {
  lamps(c, W * 0.03, H * 0.1, W * 0.94, H * 0.8, 21, 5.5);
  neon(c, ['RECORDS'], W * 0.07, H * 0.14, W * 0.86, H * 0.72, WHITE, 7, { weight: 900 });
};

/** the window at Christmas: a tree, a train that goes nowhere else, and snow that stays on its side of the glass */
const WINDOW: Draw = (c, W, H) => {
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = GOLD;
  c.lineWidth = 7;
  c.strokeRect(W * 0.02, H * 0.03, W * 0.96, H * 0.94);
  c.lineWidth = 2;
  c.strokeRect(W * 0.045, H * 0.07, W * 0.91, H * 0.86);
  c.strokeStyle = '#a8e6b4';
  c.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const y = H * (0.2 + i * 0.135),
      w = W * (0.055 + i * 0.03);
    c.beginPath();
    c.moveTo(W * 0.3, y - H * 0.08);
    c.lineTo(W * 0.3 - w, y + H * 0.1);
    c.lineTo(W * 0.3 + w, y + H * 0.1);
    c.closePath();
    c.stroke();
    c.fillStyle = '#f0f';
    for (let k = 0; k <= i + 1; k++) {
      c.beginPath();
      c.arc(W * 0.3 - w + (2 * w * k) / (i + 1), y + H * 0.1, 4.5, 0, 7);
      c.fill();
    }
  }
  c.fillStyle = GOLD;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 2 * Math.PI - Math.PI / 2,
      r = i % 2 ? 6 : 15;
    c.lineTo(W * 0.3 + Math.cos(a) * r, H * 0.115 + Math.sin(a) * r);
  }
  c.fill();
  c.strokeStyle = WHITE;
  c.lineWidth = 3.4;
  c.beginPath();
  c.ellipse(W * 0.6, H * 0.8, W * 0.3, H * 0.055, 0, 0, 7);
  c.stroke();
  c.strokeStyle = RED;
  c.lineWidth = 4.5;
  const y = H * 0.79;
  for (let i = 0; i < 4; i++) {
    const x = W * (0.47 + i * 0.095);
    if (i) c.strokeRect(x, y - 26, W * 0.075, 20);
    else {
      c.strokeRect(x, y - 24, W * 0.05, 18);
      c.strokeRect(x + W * 0.05, y - 38, W * 0.028, 32);
      c.beginPath();
      c.moveTo(x + 9, y - 24);
      c.lineTo(x + 7, y - 40);
      c.stroke();
    }
    for (const k of [0.015, 0.058]) {
      c.beginPath();
      c.arc(x + W * k, y - 3, 5, 0, 7);
      c.stroke();
    }
  }
  c.fillStyle = WHITE;
  for (let i = 0; i < 70; i++) {
    c.globalAlpha = 0.35 + 0.6 * ((i * 0.618) % 1);
    c.beginPath();
    c.arc(
      W * (0.06 + 0.88 * ((i * 0.7549) % 1)),
      H * (0.09 + 0.8 * ((i * 0.5698) % 1)),
      1.4 + 1.8 * ((i * 0.31) % 1),
      0,
      7,
    );
    c.fill();
  }
  c.globalAlpha = 1;
};

/** November 1961: a coat that was somebody else's, one suitcase, and the chicken */
const ARRIVED: Draw = (c, W, H) => {
  c.scale(W / 100, H / 190);
  c.lineJoin = c.lineCap = 'round';
  const fill = (d: string, color: string, a: number) => {
      c.globalAlpha = a;
      c.fillStyle = color;
      c.fill(new Path2D(d));
      c.globalAlpha = 1;
    },
    line = (d: string, color = WHITE, w = 1.5) => {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.stroke(new Path2D(d));
    };
  const coat = 'M42 45 C34 48 29 54 28 64 L24 128 C32 133 58 134 68 128 L64 64 C63 53 57 47 50 45 Z',
    scarf = 'M46 12 C36 12 32 22 34 32 C34 38 38 43 46 44 C54 43 58 37 58 31 C59 20 56 12 46 12 Z',
    legs = 'M38 131 L37 174 L31 179 L41 180 L43 175 L45 132 M50 132 L51 174 L50 180 L60 179 L55 174 L57 131',
    bag = 'M2 122 h26 a2 2 0 0 1 2 2 v28 a2 2 0 0 1 -2 2 h-26 a2 2 0 0 1 -2 -2 v-28 a2 2 0 0 1 2 -2 Z',
    hen = 'M62 78 C70 70 82 72 86 79 C91 74 95 68 96 74 C97 84 90 94 78 94 C68 94 61 88 62 78 Z';
  fill(coat, GOLD, 0.34);
  fill(scarf, RED, 0.4);
  fill(bag, GOLD, 0.45);
  fill(hen, WHITE, 0.6);
  fill('M41 21 C38 24 38 33 42 37 C46 40 51 38 53 33 C54 28 53 22 49 20 C46 19 43 19 41 21 Z', WHITE, 0.5);
  line(coat);
  line(scarf, RED);
  line(legs);
  line(bag, GOLD, 1.8);
  line(hen);
  line('M9 122 v-5 h12 v5 M0 131 h30 M0 146 h30', GOLD, 1.4);
  line(
    'M31 58 C22 76 17 94 15 115 M62 57 C68 66 72 74 74 80 M46 45 L46 130 M46 62 h.1 M46 80 h.1 M46 98 h.1 M38 46 L46 58 L54 46',
    WHITE,
    1.4,
  );
  line('M62 78 C58 74 58 68 62 66 C67 64 70 68 69 73 M58 70 L54 72 L58 73', WHITE, 1.4);
  line('M60 66 L61 61 L63 65 L65 61 L66 66', RED, 1.6);
  c.fillStyle = RED;
  c.beginPath();
  c.arc(62, 69, 0.9, 0, 7);
  c.fill();
  line('M72 80 C77 84 84 84 88 80 M70 94 L69 101 M78 94 L79 101', GOLD, 1.3);
  line('M43 29 h1.6 M50 28 h1.6 M46 35 C47.5 36 49.5 36 51 35', RED, 1.1);
};

interface Ghost {
  s: Sign;
  at: Vec3;
  yaw: number;
  corner: Vec3;
  r: number;
  a: number;
  /** radians a second */
  turn: number;
}

/** They come back while somebody is close who knows them, and in the intro where the camera is. */
function ghosts(m: MissionRun, C: Way) {
  const { ctx } = m,
    all: Ghost[] = [];
  let t = 0;
  m.use({
    update(dt) {
      t += dt;
      const p = ctx.player.pos,
        eye = ctx.camera.mode === 'scripted' ? ctx.r.camera?.pos : null;
      for (const g of all) {
        g.a = damp(g.a, flat(p, g.corner) < g.r || (eye && flat(eye, g.corner) < g.r) ? 1 : 0, 2.2, dt);
        g.s.opacity(g.a * 0.92);
        if (g.turn && g.a > 0.01) g.s.put(g.at, quat.mul(quat.fromYaw(g.yaw), quat.axis([0, 0, 1], -g.turn * t)));
      }
    },
  });
  /** at a corner of the route, metres to the right, up and ahead of somebody who arrives there; `face` turns it towards
   *  the street */
  const put = (
    corner: string,
    [right, up, ahead]: Vec3,
    w: number,
    h: number,
    draw: Draw,
    o: { face?: number; turn?: number; r?: number } = {},
  ) => {
    const s = C.near(corner),
      q = C.at(s).pos,
      yaw = C.at(s - 25).yaw,
      g = onGround(m, around(q, yaw)(right, 0, ahead)),
      at: Vec3 = [g[0], g[1] + up, g[2]],
      face = yaw + (o.face ?? 0);
    all.push({
      s: sign(m, { w, h, draw, kind: 'memory', pos: at, yaw: face }),
      at,
      yaw: face,
      corner: q,
      r: o.r ?? 60,
      a: 0,
      turn: o.turn ?? 0,
    });
    return at;
  };
  return put;
}

/** the whole way, and how far along it her corners are: she goes round one block, so the nearest point alone would not
 *  do */
interface Way {
  length: number;
  at(s: number, right?: number): { pos: Vec3; yaw: number };
  near(corner: string): number;
}

function route(m: MissionRun): Way {
  const stops = LEGS.flatMap(l => [...(l.via ?? []), l.to]),
    C = m.course(
      core(m).streets.fitted
        ? 'M16'
        : [
            'bathurst-college',
            ...stops.filter(p => p !== 'yonge-gould' && p !== 'yonge-queen'),
            'yonge-front',
            STATION,
          ],
    ),
    s = inOrder(m, C, stops);
  return { length: C.length, at: C.at, near: p => s[stops.indexOf(p)] };
}

const M16: MissionDef = {
  ...dossier('M16'),
  intro(m) {
    // a corner like any other, and what she sees there
    const C = route(m),
      s = C.near('bathurst-bloor'),
      a = C.at(s - 25),
      w = around(C.at(s).pos, a.yaw),
      g = onGround(m, w(2, 0, -44));
    return shots(m, [
      { s: 1.0, from: [-3.6, 0.85, -4.4], to: [-3.1, 0.95, -3.9], look: [0.3, 0.95, 0], fov: 38, local: true },
      {
        s: 1.9,
        from: [g[0], g[1] + 1.7, g[2]],
        to: around([g[0], g[1] + 1.7, g[2]], a.yaw)(-0.6, 0.2, 4),
        look: w(-9, 6.5, -6),
        fov: 42,
      },
      { s: 1.1, from: [2.5, 1.5, 6.6], to: [1.5, 1.6, 5.8], look: [-0.3, 1.5, -20], fov: 48, local: true },
    ]);
  },
  outro(m) {
    // over her shoulder; from the other side of sixty-five years; and the one they forgot
    const [x, y, z, yaw] = m.state.then as number[],
      then = around([x, y, z], yaw),
      f = around(m.ctx.player.pos, m.ctx.player.yaw),
      now = m.state.now as Vec3 | undefined,
      d = now ? around(now, yaw + Math.PI) : f;
    return shots(m, [
      { s: 6, from: d(1.1, 1.85, -2.9), to: d(0.85, 1.75, -2.4), look: then(0, 1.35, 0), fov: 34 },
      { s: 6.5, from: then(-1.5, 1.5, -3.2), to: then(-0.95, 1.55, -2.8), look: d(0, 1.2, 0), fov: 36 },
      { s: 34, from: f(24, 2.2, -14), to: f(30, 9, -26), look: f(-26, 6.5, 14), fov: 50 },
    ]);
  },
  async run(m) {
    honest(m);
    const { ctx } = m,
      H = ctx.hud,
      M = core(m),
      small = M.streets.fitted,
      C = route(m),
      P = { points: 100, jolts: 0, turns: 0 },
      show = readout(m, 'dores'),
      G = comfort(m, { limit: JOLT, event: 'jolt' }),
      was = ghosts(m, C);
    m.use({
      save: () => ({ ...P }),
      load: (s: typeof P) => {
        Object.assign(P, s);
      },
    });
    m.score = 100;
    softly(m, 52);
    const cost = (n: number, why: string) => {
      P.points -= n;
      m.score = P.points;
      H.toast(why, `${n} points`, 2.5);
      ctx.audio.play('warn', { gain: 0.6 });
      if (P.points < LOST) m.fail('Dores took the bus');
    };
    m.on({ on: 'jolt', nth: 0, when: () => m.clock.running }, () => {
      P.jolts++;
      cost(FEE.jolt, 'Too rough');
    });
    m.on({ on: 'off-route', nth: 0, when: () => m.clock.running }, () => {
      P.turns++;
      void m.cue('wrong turn');
      if (M.gps) M.gps.line = true;
      cost(FEE.turn, 'Wrong turn');
    }); // from here even the telephone knows the way back
    m.onUpdate(() => show(m.clock.running ? `Dores ${P.points}` : null, G.g / JOLT, G.g > JOLT * 0.85));
    chat(m, 'jolt', { on: 'jolt' }, [['DORES', "Slowly. I'm older than this pavement."]], 5);
    chat(
      m,
      'jolt3',
      { when: () => P.jolts >= 3 },
      [['DORES', 'I had a nephew who drove like this. He sells insurance now.']],
      5,
    );
    chat(
      m,
      'turn2',
      { when: () => P.turns >= 2 },
      [['DORES', 'This I have never seen. I was not missing anything.']],
      6,
    );

    was('bathurst-bloor', [-14.5, 8.4, -9], 9, 5.6, BARGAINS, { face: -0.35 });
    was('yonge-bloor', [13.5, 7.6, -7], 8.4, 3.3, SUITS, { face: 0.4 });
    was('yonge-college', [-13, 6.4, 9], 7.6, 3.1, HOCKEY(true), { face: -0.3 });
    was('church-carlton', [-11, 6.2, -50], 5.6, 2.7, HOCKEY(false), { face: -0.35, r: 78 });
    was('yonge-gould', [-13.4, 11.2, -7], 4.9, 4.9, RECORD, { face: -0.45, turn: 1.5, r: 70 });
    was('yonge-gould', [-10.6, 15.0, -9.5], 4.9, 4.9, RECORD, { face: -0.45, turn: 1.5, r: 70 });
    was('yonge-gould', [-11.7, 7.3, -7.5], 5.6, 1.5, RECORDS, { face: -0.45, r: 70 });
    was('yonge-queen', [10.5, 2.3, 15], 5.4, 3.4, WINDOW, { face: 0.5, r: 70 });
    // they still sell peanuts in there
    const nuts = curb(m, C, C.near('church-carlton') - 62, -1, 1.8);
    if (nuts) {
      dress(m, [{ type: 'hotdog_cart', pos: nuts.pos, yaw: nuts.yaw }]);
      person(m, onGround(m, around(nuts.pos, nuts.yaw)(0.2, 0.3, -1)), nuts.yaw, { look: 'grandpa' });
    }
    // the station: cabs that wait for a train, with a space behind them
    const over = curb(m, C, C.length - 6, -1, 4.2),
      gate = C.at(C.length);
    if (!small)
      for (let i = 0; i < 2; i++)
        standing(m, {
          kind: 'taxi',
          seed: 11 + i,
          pos: onGround(m, around(gate.pos, gate.yaw)(0.3, 0.3, 14 + i * 7)),
          yaw: gate.yaw,
          lights: true,
        });

    m.cue('start');
    m.cue('Bloor', { near: 'bathurst-bloor', r: 58 });
    m.cue('Yonge & Bloor', { near: 'yonge-bloor', r: 60 });
    m.cue('Carlton', { near: 'church-carlton', r: 105 });
    m.cue('Gould', { near: 'yonge-gould', r: 72 });
    m.cue('Queen', { near: 'yonge-queen', r: 72 });
    for (const [i, l] of LEGS.entries())
      await m.stage(l.say, async () => {
        m.on({ after: i ? 4 : 13 }, () => H.toast(...l.search, 4));
        chat(m, `leg${i}`, { after: i ? 11 : 19 }, l.talk, 30);
        const s = C.near(l.to) + l.on;
        await m.drive(C.at(s).pos, { via: [...(l.via ?? []), l.to], line: false, marker: null, radius: 17 });
      });
    await m.stage('The station', async () => {
      m.on({ after: 3 }, () => H.toast('Union Station', '1 result', 4));
      chat(
        m,
        'bank',
        { after: 9 },
        [
          ['DORES', 'In that bank they called me Doris for thirty years.'],
          ['BEV', 'What did you call them?'],
          ['DORES', 'In Portuguese.'],
        ],
        20,
      );
      await m.drive(small ? 'bay-front' : STATION, {
        via: small ? ['yonge-front'] : ['yonge-front', 'bay-front'],
        stop: true,
        radius: 11,
        line: false,
      });
    });

    // she gets out. Across the street somebody is just arriving
    const p = ctx.player,
      side = around(p.pos, p.yaw),
      here = onGround(m, side(3.4, 0.3, 1.2)),
      there = over ? over.pos : onGround(m, side(-14, 0.3, 0)),
      look = over ? over.yaw + Math.PI : p.yaw + Math.PI / 2,
      dores = cast(m, 'dores', onGround(m, side(1.7, 0.3, 0.2)), look);
    dores.to(here, look);
    const young = sign(m, {
        w: 1.02,
        h: 1.94,
        draw: ARRIVED,
        kind: 'memory',
        pos: [there[0], there[1] + 0.98, there[2]],
        yaw: look,
      }),
      fade = { to: 1, a: 0 };
    m.onUpdate(dt => {
      fade.a = damp(fade.a, fade.to, fade.to ? 1.1 : 0.7, dt);
      young.opacity(fade.a);
    });
    m.state.then = [there[0], there[1], there[2], look + Math.PI];
    m.state.now = here;
    m.finish({
      score: clamp(P.points, 0, 100),
      lines: [
        ['Jolts', String(P.jolts)],
        ['Wrong turns', String(P.turns)],
      ],
    });
    await m.wait(1.2);
    await m.cue('Union');
    await m.wait(1);
    await m.cue('end');
    fade.to = 0;
    await m.wait(3.5);
  },
};

export default M16;
