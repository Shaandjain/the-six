/** M09 ST PATRICK. Eighteen soup dumplings that burst when the car does anything sudden, a clock that is somebody's
 *  break, and two parents who talk through their daughter. */
import type { MissionDef, MissionRun } from '../api';
import { quat, smoothstep, v3, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import type { Missions } from './index';
import {
  above,
  along,
  clearway,
  closing,
  facing,
  film,
  handover,
  lamp,
  lathe,
  of,
  paperBag,
  parasol,
  parked,
  patch,
  pillow,
  reads,
  rgb,
  scene,
  seat,
  shots,
  side,
  spline,
  table,
  things,
  tube,
  wave,
} from './parts_b';
import { comfort } from './parts';
import { tram } from './parts_cars';
import { board, dress, person, walk, type Frame, type Owner } from './parts_world';
import { mmss } from './run_cost';
import { dossier } from './run_talk';

const COUNT = 18,
  FEWEST = 6,
  BREAK = 420,
  PAR = { gold: 310, silver: 350, bronze: 400 }; // with room for one streetcar that opens its doors in front of you

/** the three doors of the evening, each the way the car stands in front of it */
const doors = (m: MissionRun) => {
  const a = along(m, 'M09a'),
    b = along(m, 'M09b');
  return { kitchen: a.start, shop: a.end, ward: b.end };
};

// ---------------------------------------------------------------- what they made
const BAMBOO = 0xc79f62;

/** a stack of bamboo steamers with a lid, 28 cm across */
function steamers(b: MeshBuilder, at: Vec3, n: number) {
  // bent strips round the sides, a weave only on the lid
  const mat = of('bamboo', 0.62),
    strip = of('paper', 0.55, 0.5),
    seg = 40;
  for (let i = 0; i < n; i++) {
    const y = at[1] + i * 0.066;
    lathe(
      b,
      [at[0], y, at[2]],
      [
        [0, 0.128],
        [0.002, 0.137],
        [0.056, 0.139],
        [0.06, 0.133],
        [0.0605, 0.118],
      ],
      { mat: strip, color: rgb(i % 2 ? BAMBOO : 0xbf955a), seg },
    );
    lathe(
      b,
      [at[0], y + 0.02, at[2]],
      [
        [0, 0.139],
        [0.001, 0.1425],
        [0.016, 0.1425],
        [0.017, 0.139],
      ],
      { mat: strip, color: rgb(0xa97f45), seg },
    );
  }
  const y = at[1] + n * 0.066;
  lathe(
    b,
    [at[0], y, at[2]],
    [
      [0, 0.139],
      [0.026, 0.14],
      [0.03, 0.132],
    ],
    { mat: strip, color: rgb(0xb98f52), seg },
  );
  patch(
    b,
    32,
    6,
    (u, v) => {
      const a = -u * 2 * Math.PI,
        r = 0.136 * (1 - v);
      return [at[0] + Math.cos(a) * r, y + 0.027 + 0.022 * Math.sin(v * 1.57), at[2] + Math.sin(a) * r];
    },
    { mat, color: rgb(0xc9a468) },
  );
  tube(
    b,
    [
      [at[0] - 0.03, y + 0.046, at[2], 0.005],
      [at[0] - 0.02, y + 0.07, at[2], 0.006],
      [at[0] + 0.02, y + 0.07, at[2], 0.006],
      [at[0] + 0.03, y + 0.046, at[2], 0.005],
    ],
    { mat, color: rgb(0x9a7038), seg: 8, steps: 10, hint: [0, 0, 1] },
  );
}

/** radius and height of a dumpling from the board up: a fat pouch, a neck, a knot */
const POUCH = [
  [0.017, 0],
  [0.0235, 0.004],
  [0.0245, 0.011],
  [0.021, 0.0185],
  [0.0125, 0.0245],
  [0.0062, 0.0275],
  [0.0066, 0.0305],
  [0.0035, 0.032],
  [0, 0.0322],
];

/** a raw dumpling: sixteen pleats that turn as they run up to the knot */
const dumpling = (b: MeshBuilder, at: Vec3) => {
  const fold = (u: number, v: number) => Math.cos(16 * u * 2 * Math.PI + v * 5);
  patch(
    b,
    64,
    12,
    (u, v) => {
      const [r0, y] = spline(POUCH, v),
        a = -u * 2 * Math.PI,
        r = r0 * (1 + 0.13 * smoothstep(0.2, 0.6, v) * fold(u, v));
      return [at[0] + Math.cos(a) * r, at[1] + y, at[2] + Math.sin(a) * r];
    },
    {
      mat: of('plain', 0.46),
      color: (u, v) => rgb(0xf0e7d5, 0.72 + 0.14 * v + 0.14 * smoothstep(0.2, 0.6, v) * fold(u, v)),
    },
  );
};

/** home-made chili oil, 10 cm high: what was fried lies at the bottom, the rest is red and clear */
function jar(b: MeshBuilder, at: Vec3) {
  lathe(
    b,
    at,
    [
      [0, 0],
      [0.001, 0.036],
      [0.01, 0.04],
      [0.03, 0.04],
    ],
    { mat: of('jar', 0.06), color: rgb(0x4a0d06), seg: 26 },
  );
  lathe(
    b,
    at,
    [
      [0.03, 0.04],
      [0.06, 0.04],
      [0.074, 0.034],
      [0.082, 0.031],
    ],
    { mat: of('jar', 0.06), color: rgb(0xa01c08), seg: 26 },
  );
  lathe(
    b,
    at,
    [
      [0.08, 0.033],
      [0.082, 0.034],
      [0.098, 0.034],
      [0.1, 0.033],
      [0.1005, 0],
    ],
    { mat: of('plain', 0.3, 1), color: rgb(0xc8a24a), seg: 26 },
  );
}

/** a take-out box with its lid a little open */
function box(b: MeshBuilder, at: Vec3, h: Vec3, open = 0) {
  const mat = of('paper', 0.7, 1),
    c = rgb(0xece7dc);
  b.box([at[0], at[1] + h[1], at[2]], h, mat, c);
  pillow(b, [at[0], at[1] + 2 * h[1] + 0.004 + open * 0.02, at[2]], [h[0] + 0.004, 0.005, h[2] + 0.004], 0.004, 0.004, {
    mat,
    color: rgb(0xf4f0e7),
    n: 3,
    q: quat.axis([1, 0, 0], open * 0.25),
  });
}

const stool = (b: MeshBuilder) => {
  const mat = of('plain', 0.42),
    color = rgb(0xb32018);
  lathe(
    b,
    [0, 0, 0],
    [
      [0.43, 0.15],
      [0.45, 0.158],
      [0.462, 0.15],
      [0.463, 0.03],
      [0.455, 0],
    ],
    { mat, color, seg: 20 },
  );
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      tube(
        b,
        [
          [x * 0.14, 0, z * 0.14, 0.013],
          [x * 0.115, 0.24, z * 0.115, 0.014],
          [x * 0.095, 0.44, z * 0.095, 0.017],
        ],
        { mat, color, seg: 8, steps: 5, hint: [0, 0, 1] },
      );
};

const bench = (b: MeshBuilder) => {
  const wood = of('paper', 0.68, 0.5),
    iron = of('plain', 0.45, 0.7),
    dark = rgb(0x23282b);
  for (let i = 0; i < 5; i++)
    b.box([0, 0.437, -0.19 + i * 0.09], [0.85, 0.014, 0.037], wood, rgb(i % 2 ? 0x8a6238 : 0x7f5931));
  for (let i = 0; i < 3; i++) b.box([0, 0.6 + i * 0.105, 0.225 + i * 0.022], [0.85, 0.038, 0.012], wood, rgb(0x845d34));
  for (const s of [-0.72, 0, 0.72]) {
    b.box([s, 0.41, 0], [0.022, 0.014, 0.21], iron, dark);
    b.box([s, 0.2, -0.17], [0.022, 0.2, 0.016], iron, dark);
    b.box([s, 0.2, 0.17], [0.022, 0.2, 0.016], iron, dark);
    b.box([s, 0.62, 0.265], [0.022, 0.22, 0.012], iron, dark);
  }
};

/** handwriting on a scrap of paper */
const note =
  (rows: string[], font: string, ink: string, size: number) => (c: CanvasRenderingContext2D, W: number, H: number) => {
    c.fillStyle = '#f3eedd';
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(120,150,190,.35)';
    for (let y = 2; y < H; y += 1.6) c.fillRect(0, y, W, 0.06);
    c.fillStyle = ink;
    c.save();
    c.translate(W * 0.07, 0);
    c.rotate(-0.035);
    rows.forEach((t, i) => {
      c.font = `${size}px ${font}`;
      c.fillText(t, 0, H * 0.36 + i * size * 1.25, W * 0.88);
    });
    c.restore();
  };

const HERS = "'Bradley Hand', 'Segoe Print', 'Snell Roundhand', cursive",
  HIS = "'Marker Felt', 'Chalkboard SE', 'Comic Sans MS', cursive";

// ---------------------------------------------------------------- three places at three in the morning
/** East Chinatown: a folding table under a parasol, steam, and Mrs. Lam, who has counted. */
function kitchen(m: Owner, f: Frame) {
  const yaw = facing(f),
    top = 0.74;
  things(
    m,
    'lam-table',
    b => {
      table(b, 0.85, 0.36, top, of('plain', 0.4), 0xd2d5d3);
      steamers(b, [-0.55, top, 0.02], 4);
      steamers(b, [-0.2, top, 0.08], 3);
      b.box([0.28, top + 0.008, 0.02], [0.24, 0.008, 0.2], of('bamboo', 0.7), rgb(0xb48b52));
      for (let i = 0; i < 5; i++)
        for (let k = 0; k < 4; k++) dumpling(b, [0.1 + i * 0.09, top + 0.016, -0.13 + k * 0.095]); // the next batch
      box(b, [0.68, top, -0.12], [0.09, 0.04, 0.09]);
      box(b, [0.68, top + 0.09, -0.12], [0.09, 0.04, 0.09]);
      paperBag(b, [0.68, top, 0.17]);
    },
    [{ pos: side(f, 1.75, 1.4), yaw }],
    [0.85, 0.37, 0.36],
  );
  things(m, 'lam-parasol', b => parasol(b, 1.35, k => (k % 2 ? 0xa8231c : 0xe6d9bf)), [
    { pos: side(f, 2.35, 1.3), yaw: yaw + 0.2 },
  ]);
  things(m, 'red-stool', stool, [
    { pos: side(f, 2.5, 0.2), yaw },
    { pos: side(f, 2.9, 2.6), yaw: 0.7 },
    { pos: side(f, 1.2, 3.1), yaw: 0.3 },
  ]);
  board(m, {
    pos: above(f, f.width / 2 + 1.37, 1.75, 0.45),
    yaw: reads(f),
    w: 0.62,
    h: 0.44,
    draw(c, W, H) {
      c.fillStyle = '#c4261d';
      c.fillRect(0, 0, W, H);
      c.strokeStyle = '#f0d9a0';
      c.lineWidth = 0.7;
      c.strokeRect(1.6, 1.6, W - 3.2, H - 3.2);
      c.fillStyle = '#f7e9c4';
      c.textAlign = 'center';
      c.font = "bold 15px 'PingFang TC', 'Songti TC', serif";
      c.fillText('小籠包', W / 2, H * 0.46);
      c.font = 'bold 6.4px Helvetica, Arial, sans-serif';
      c.fillText('SOUP DUMPLINGS', W / 2, H * 0.68, W * 0.86);
      c.font = '5.2px Helvetica, Arial, sans-serif';
      c.fillText('8 for $9 · cash', W / 2, H * 0.84);
    },
  });
  lamp(m, above(f, f.width / 2 + 1.95, 1.2, 1.92), 190);
  for (const a of [0.86, 1.2]) m.cleanup(m.ctx.fx.steam(above(f, f.width / 2 + 1.75, a, 1.06), 0.35));
  return person(m, side(f, 0.85, 0.3), yaw, { look: 'grandma' });
}

/** Spadina: Mr. Chau has been up since the shop closed. */
function shop(m: Owner, f: Frame) {
  const yaw = facing(f);
  things(
    m,
    'chau-stand',
    b => {
      table(b, 0.55, 0.3, 0.72, of('plain', 0.75), 0x8a5f36);
      for (const [x, z] of [
        [-0.42, -0.1],
        [-0.32, 0.04],
        [-0.22, -0.12],
        [-0.12, 0.02],
        [-0.02, -0.1],
        [-0.4, 0.14],
        [-0.2, 0.15],
      ] as const)
        jar(b, [x, 0.72, z]);
      paperBag(b, [0.32, 0.72, 0.04], 0xa9845a);
    },
    [{ pos: side(f, 1.7, 1.3), yaw }],
    [0.55, 0.36, 0.3],
  );
  things(m, 'red-stool', stool, [{ pos: side(f, 2.3, 0.4), yaw }]);
  lamp(m, above(f, f.width / 2 + 1.6, 0.9, 1.75), 120);
  return person(m, side(f, 0.8, 0.4), yaw, { look: 'grandpa' });
}

const SEAT = [2.5, 2.2] as const;

/** The staff door on Gerrard: a bench, a light that is never off, and Kit with fifty minutes of night behind her and
 *  six to go. */
function ward(m: Owner, f: Frame) {
  const yaw = facing(f),
    k = f.width / 2;
  things(m, 'ward-bench', bench, [{ pos: side(f, SEAT[0], SEAT[1]), yaw }], [0.85, 0.4, 0.28]);
  board(m, {
    pos: above(f, k + 0.6, 6.5, 2.05),
    yaw: f.yaw,
    w: 0.75,
    h: 0.6,
    post: true,
    draw(c, W, H) {
      c.fillStyle = '#12406b';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.font = 'bold 11px Helvetica, Arial, sans-serif';
      c.fillText('STAFF', W / 2, H * 0.32);
      c.fillText('ENTRANCE', W / 2, H * 0.54, W * 0.86);
      c.font = '6px Helvetica, Arial, sans-serif';
      c.fillText('Nights: ring once', W / 2, H * 0.8, W * 0.86);
    },
  });
  lamp(m, above(f, k + SEAT[0] - 0.4, SEAT[1] + 0.3, 2.9), 420, [0.86, 0.93, 1], 12);
  lamp(m, above(f, k + 0.9, 6.3, 2.9), 90, [0.86, 0.93, 1], 7);
  dress(m, [
    { type: 'bin', pos: side(f, 2.3, 4), yaw },
    { type: 'planter', pos: side(f, 2.4, -0.6), yaw },
  ]);
  parked(m, { kind: 'ambulance', seed: 4, pos: f.put(k - 1.25, 15), yaw: f.yaw });
  return person(m, side(f, SEAT[0], SEAT[1]), yaw, { look: 'nurse', sit: true });
}

// ---------------------------------------------------------------- one box for the other one, twice
async function window(m: MissionRun, f: Frame, kit: number) {
  const E = closing(m),
    yaw = facing(f),
    k = f.width / 2,
    at = side(f, SEAT[0], SEAT[1]),
    q = quat.fromYaw(yaw),
    on = (x: number, y: number, z: number): Vec3 => v3.add(at, quat.rot(q, [x, y, z]));
  // 1. at the window
  film(m, [
    {
      t: 3,
      from: { pos: above(f, k - 4.2, 4.2, 1.45), target: above(f, k + 0.3, -0.1, 1.2), fov: 34 },
      to: { pos: above(f, k - 3.8, 3.8, 1.45), target: above(f, k + 0.3, -0.1, 1.25), fov: 32 },
    },
  ]);
  const read = m.cue('arrive');
  await E.wait(2.6);
  // 2. the first bag, on the bench
  things(
    m,
    'for-him',
    b => {
      paperBag(b, [-0.02, 0, 0.1], 0xb58f62);
      box(b, [0.02, 0, -0.1], [0.1, 0.04, 0.08], 1);
    },
    [{ pos: on(-0.45, 0.452, 0), yaw: yaw + 0.12 }],
  );
  things(
    m,
    'for-her',
    b => {
      paperBag(b, [0, 0, 0.1], 0xa9845a);
      jar(b, [-0.055, 0, -0.08]);
      jar(b, [0.05, 0, -0.1]);
    },
    [{ pos: on(0.45, 0.452, 0), yaw: yaw - 0.1 }],
  );
  board(m, {
    pos: on(-0.455, 0.69, -0.008),
    yaw: reads(f) + 0.12,
    w: 0.2,
    h: 0.115,
    draw: note(['For him.', 'He forgets to eat.'], HERS, '#1f3d8f', 2.7),
  });
  board(m, {
    pos: on(0.462, 0.69, -0.006),
    yaw: reads(f) - 0.1,
    w: 0.2,
    h: 0.115,
    draw: note(['FOR HER.', 'NOT TOO SPICY.'], HIS, '#1a1a1a', 2.6),
  });
  const close = (x: number): { pos: Vec3; target: Vec3; fov: number } => ({
      pos: on(x * 0.92, 0.86, -0.95),
      target: on(x, 0.62, 0),
      fov: 27,
    }),
    push = (x: number) => ({ ...close(x), fov: 23.5 });
  seat(m, kit, side(f, 1.5, -1.2), yaw, false);
  film(m, [{ t: 4, from: close(-0.45), to: push(-0.45) }]);
  await read;
  await E.wait(0.5);
  // 3. and the second
  film(m, [{ t: 4, from: close(0.46), to: push(0.46) }]);
  await m.cue('+4 s');
  await E.wait(0.6);
  // 4. what is left of her break
  seat(m, kit, on(0, 0, 0), yaw);
  film(m, [
    {
      t: 8,
      from: {
        pos: above(f, k - 6.2, SEAT[1] + 2.6, 1.35),
        target: above(f, k + SEAT[0], SEAT[1] - 0.4, 1.05),
        fov: 30,
      },
      to: { pos: above(f, k - 5.6, SEAT[1] + 2.2, 1.3), target: above(f, k + SEAT[0], SEAT[1] - 0.2, 1), fov: 27 },
    },
  ]);
  await m.cue('end');
  await E.wait(1.2);
}

const M09: MissionDef = {
  ...dossier('M09'),
  // the steam, the wet rails between here and there, the bench where somebody is looking at her watch
  intro(m) {
    const { kitchen: a, ward: c } = doors(m),
      k = a.width / 2;
    return shots(m, [
      {
        t: 1.4,
        from: { pos: above(a, k + 0.75, 0.15, 1.2), target: above(a, k + 1.75, 1.05, 0.95), fov: 34 },
        to: { pos: above(a, k + 0.7, 0.45, 1.22), target: above(a, k + 1.75, 1.15, 0.95), fov: 34 },
      },
      {
        t: 1.2,
        from: { pos: above(a, -1, 7, 0.32), target: above(a, -1.6, 40, 1.2), fov: 32 },
        to: { pos: above(a, -1, 9, 0.32), target: above(a, -1.6, 40, 1.2), fov: 32 },
      },
      {
        t: 1.4,
        from: {
          pos: above(c, c.width / 2 - 3.6, SEAT[1] + 2.4, 1.3),
          target: above(c, c.width / 2 + SEAT[0], SEAT[1], 0.95),
          fov: 30,
        },
        to: {
          pos: above(c, c.width / 2 - 3.2, SEAT[1] + 2.1, 1.28),
          target: above(c, c.width / 2 + SEAT[0], SEAT[1], 0.95),
          fov: 28,
        },
      },
    ]);
  },
  async run(m) {
    const { ctx } = m,
      D = doors(m),
      limit = BREAK * m.pace,
      running = () => m.clock.running,
      rail = m.course(['gerrard-parliament', 'gerrard-broadview'], { rails: true });
    let n = COUNT;
    wave(m);
    scene(m, D.kitchen.pos, s => kitchen(s, D.kitchen), true);
    const stall = scene(m, D.shop.pos, s => shop(s, D.shop)),
      kit = scene(m, D.ward.pos, s => ward(s, D.ward), true);
    clearway(
      m,
      tram(m, {
        course: rail,
        stops: [{ s: rail.length - 12, id: 'broadview' }],
        from: Math.max(40, rail.near(D.kitchen.pos) - 62),
        pace: 8,
        sign: 6,
        route: '506',
        seed: 9,
      }).actor,
    ); // the night car stands in the intro and comes past at the start
    m.use({
      save: () => n,
      load: s => {
        n = s;
      },
    });
    comfort(m, { limit: 0.6, hold: 0.2, event: 'burst', rest: 0.8, label: () => `${n} of ${COUNT}` });
    m.clock.limit = limit;
    m.clock.failText = 'Her break is over';
    m.clock.show = t => `Break ${mmss(Math.max(0, limit - t))}`;
    m.on({ on: 'burst', nth: 0, when: running }, () => {
      n--;
      ctx.audio.play('splash', { gain: 0.35, rate: 1.5 });
      ctx.hud.toast(
        `${n} of ${COUNT}`,
        n > 14 ? 'One burst' : n > 9 ? 'The bag is getting warm' : 'It is mostly soup now',
        2,
      );
      if (n < FEWEST) m.fail('Five left. That is a snack, not a delivery');
    });
    m.on({ on: 'horn', nth: 0, road: 'University Avenue' }, () => m.penalty(10, 'Horn on Hospital Row'));

    m.cue('start');
    m.cue('+10 s', { after: 10 });
    m.cue('burst', { on: 'burst' });
    m.cue('University', { near: 'university-dundas', r: 70 });
    await m.stage('18 of 18', async () => {
      m.on({ after: 9 }, () => m.objective('Collect the chili oil'));
      await m.drive('M09a', { stop: true, arriving: 'Stop beside Mr. Chau' });
      const f = D.shop;
      void m.cue('Spadina');
      if (stall.value !== null) walk(m, stall.value, side(f, 0.4, -0.1), facing(f));
      await handover(m, f.pos, 2.2);
      ctx.audio.play('pickup');
    });
    if (stall.value !== null) walk(m, stall.value, side(D.shop, 1, 0.6), facing(D.shop));
    m.cue('+6 s', { after: 4 });
    await m.stage('Staff door on Gerrard', () => {
      m.onUpdate(() => {
        const g = (ctx.missions as Missions).gps,
          turned = g.path ? Math.cos(g.path.yaw(g.along + 4) - ctx.player.yaw) < 0.8 : false;
        m.advice.cap = turned ? 4.2 : 99;
      }); // whoever has to turn around here does it at walking pace
      m.on({ near: 'gerrard-elizabeth', r: 30, under: 32 }, () => {
        if (kit.value !== null) {
          seat(m, kit.value, side(D.ward, SEAT[0] - 0.7, SEAT[1] - 0.3), facing(D.ward), false);
          walk(m, kit.value, side(D.ward, 0.4, -0.1), facing(D.ward));
        }
      });
      return m.drive('M09b', { stop: true, arriving: 'Stop at the staff door' });
    });
    const t = (m.clock.t + m.clock.penalty) / m.pace,
      rest: [string, string][] = [['Her break', `${mmss(Math.max(0, limit - m.clock.t - m.clock.penalty))} left`]];
    m.finish(
      t > PAR.bronze
        ? { score: n, medal: null, lines: rest }
        : { score: n, cap: t <= PAR.gold ? undefined : t <= PAR.silver ? 'silver' : 'bronze', lines: rest },
    );
    await m.until(() => kit.value !== null);
    await window(m, D.ward, kit.value!);
  },
};

export default M09;
