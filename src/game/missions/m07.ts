/** M07 VAUGHAN METROPOLITAN COTTAGE. The Friday of a long weekend, twenty past three, in three movements: forty cones
 *  that nobody collected, a second each; everybody who left early to beat the traffic; and then the Parkway, which
 *  moves. The key is still on its hook by the door, back where this began. So is the propane, on the sidewalk, for
 *  whoever looks. */
import type { Lane, MissionDef, MissionRun } from '../api';
import { quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import {
  begin,
  cargo,
  cones,
  crew,
  daylight,
  field,
  film,
  flow,
  guide,
  jam,
  onto,
  par,
  resting,
  rider,
  stand,
  streetsOf,
  titled,
  tracks,
  whereabouts,
  WING,
  type Role,
} from './parts_a';
import { carton, copies, lathe, nest, of, parked, pillow, rgb, scene, sheet, things, tube } from './parts_b';
import { around, chat, figure, onGround, readout, sign, words, type Draw } from './parts_c';
import { bar as beam, board, dress, walk } from './parts_world';
import type { Run } from './run';
import { clamp, smoothstep } from './run_math';
import { Path } from './run_route';
import { dossier } from './run_talk';

const WES: Role = { style: 'home', seed: 952, temp: 19, want: { body: 0, old: false, right: null } },
  /** cones, and metres from one bend of their line to the next but one */
  N = 40,
  WAVE = 420;

// ---------------------------------------------------------------- what they take along
const RED = rgb(0xb3261e),
  WHITE = rgb(0xf0eee8),
  ORANGE = rgb(0xe8621f);

/** A cooler, half a metre wide, standing on its foot point. */
function cooler(b: MeshBuilder) {
  const shell = of('plain', 0.38);
  pillow(b, [0, 0.15, 0], [0.26, 0.15, 0.165], 0.035, 0.004, { mat: shell, color: RED });
  pillow(b, [0, 0.33, 0], [0.27, 0.034, 0.175], 0.022, 0.006, { mat: shell, color: WHITE });
  b.box([0, 0.302, 0], [0.258, 0.006, 0.163], shell, rgb(0x5c1410));
  tube(
    b,
    [
      [-0.272, 0.22, 0, 0.011],
      [-0.285, 0.36, 0, 0.011],
      [-0.2, 0.41, 0, 0.011],
      [0.2, 0.41, 0, 0.011],
      [0.285, 0.36, 0, 0.011],
      [0.272, 0.22, 0, 0.011],
    ],
    { mat: shell, color: WHITE, seg: 10, steps: 24, hint: [0, 0, 1] },
  );
}

/** A crate of corn, two strapped layers of it, husks on. */
function corn(b: MeshBuilder) {
  const wood = (i: number) => rgb([0xb99364, 0xa9834f, 0xc4a274][i % 3]),
    W = 0.31,
    D = 0.2,
    mat = of('plain', 0.82);
  for (let i = 0; i < 3; i++) {
    const y = 0.035 + i * 0.066;
    for (const z of [-D, D]) b.box([0, y, z], [W, 0.027, 0.006], mat, wood(i + (z > 0 ? 1 : 0)));
    for (const x of [-W, W]) b.box([x, y, 0], [0.006, 0.027, D], mat, wood(i + 1));
  }
  for (const x of [-W + 0.02, W - 0.02])
    for (const z of [-D + 0.016, D - 0.016]) b.box([x, 0.1, z], [0.012, 0.1, 0.01], mat, wood(2));
  b.box([0, 0.012, 0], [W, 0.006, D], mat, wood(1));
  for (let i = 0; i < 17; i++) {
    const top = i > 8,
      x = (top ? -0.21 : -0.24) + (top ? i - 9 : i) * 0.06,
      y = top ? 0.215 : 0.17,
      a = 0.13 * Math.sin(i * 4.1),
      e = i % 2 ? -1 : 1,
      at = (z: number, r: number) => [x + a * z, y + 0.012 * Math.sin(i + z * 9), z * e, r];
    tube(b, [at(-0.215, 0.007), at(-0.17, 0.013), at(-0.1, 0.029), at(0.02, 0.032), at(0.1, 0.026), at(0.135, 0.02)], {
      mat: of('plain', 0.62),
      color: (u, v) =>
        rgb(v > 0.86 ? 0xa9b56a : i % 3 ? 0x6f9a3c : 0x82a648, 0.72 + 0.28 * Math.abs(Math.sin(u * 19 + i))),
      seg: 12,
      steps: 14,
    });
    tube(b, [at(0.07, 0.021), at(0.16, 0.019), at(0.2, 0.012), at(0.212, 0.001)], {
      mat: of('plain', 0.4),
      color: (u, v) => rgb(0xf0c63c, 0.62 + 0.38 * Math.abs(Math.sin(u * 25) * Math.cos(v * 26))),
      seg: 14,
      steps: 12,
    });
    tube(b, [at(0.13, 0.008), at(0.205, 0.005), at(0.235, 0.001)], {
      mat: of('plain', 0.9),
      color: rgb(0x7d5a34),
      seg: 6,
      steps: 5,
    });
  }
}

/** A canoe on its way north, lying on a roof the way they do: 4.9 metres, keel up. */
function canoe(b: MeshBuilder) {
  const at = (u: number, v: number): Vec3 => {
    const t = u * 2 - 1,
      e = Math.max(0, 1 - Math.abs(t) ** 2.7),
      a = v * Math.PI,
      w = 0.44 * e ** 0.8,
      low = -0.17 * t ** 4;
    return [-Math.cos(a) * w, low + (0.33 + 0.1 * t ** 4) * Math.sin(a) ** 0.72, t * 2.45];
  };
  sheet(b, 40, 14, (u, v) => at(u, v), {
    mat: of('plain', 0.34),
    color: (_, v) => (Math.abs(v - 0.5) > 0.47 ? rgb(0xb08a55) : 0xffffffff),
  });
  for (const z of [-0.75, 0.75]) b.box([0, -0.035, z], [0.56, 0.018, 0.03], of('plain', 0.5, 0.5), rgb(0x25282a));
  for (const z of [-0.75, 0.75]) {
    const P = Array.from({ length: 13 }, (_, i) => {
      const q = at((z / 2.45 + 1) / 2, i / 12);
      return [q[0] * 1.015, q[1] + 0.006, z, 0.007];
    });
    tube(b, P, { mat: of('strap', 0.7), color: ORANGE, seg: 6, steps: 24, hint: [0, 0, 1] });
  }
}

/** Twenty pounds of propane, full, valve up. */
function tank(b: MeshBuilder) {
  const paint = { mat: of('plain', 0.42), color: rgb(0xe9e7e0), seg: 28 };
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0.112],
      [0.045, 0.112],
      [0.05, 0.13],
      [0.085, 0.152],
      [0.12, 0.156],
      [0.29, 0.156],
      [0.325, 0.15],
      [0.36, 0.126],
      [0.385, 0.07],
      [0.392, 0],
    ],
    paint,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.355, 0.108],
      [0.455, 0.108],
      [0.456, 0.1],
      [0.36, 0.1],
    ],
    paint,
  );
  tube(
    b,
    [
      [0, 0.385, 0, 0.018],
      [0, 0.44, 0, 0.018],
    ],
    { mat: of('plain', 0.3, 0.9), color: rgb(0xb08d45), seg: 10, steps: 1 },
  );
  tube(
    b,
    [
      [0, 0.445, 0, 0.034],
      [0, 0.462, 0, 0.034],
    ],
    { mat: of('plain', 0.5), color: rgb(0x2257a0), seg: 12, steps: 1 },
  );
}

// ---------------------------------------------------------------- what there is to read
const ENDED: Draw = (c, W, H) => {
  c.fillStyle = '#f07c13';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#17181a';
  c.lineWidth = 2.4;
  c.strokeRect(5, 5, W - 10, H - 10);
  c.fillStyle = '#17181a';
  words(c, ['WORK ENDED', '18 MONTHS EARLY'], 14, 12, W - 28, H * 0.62);
  words(c, ['Cones to follow'], 14, H * 0.7, W - 28, H * 0.2, { weight: 600 });
};

/** amber lamps on a pitch of seven centimetres */
const MOVING: Draw = (c, W, H) => {
  c.fillStyle = '#0b0b0a';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffb12e';
  words(c, ['DVP NORTHBOUND', 'MOVING WELL', 'BEYOND STEELES'], W * 0.03, H * 0.04, W * 0.94, H * 0.92, {
    weight: 700,
  });
  c.strokeStyle = '#0b0b0a';
  c.lineWidth = 1.7;
  c.beginPath();
  for (let x = 0; x <= W; x += 7) {
    c.moveTo(x, 0);
    c.lineTo(x, H);
  }
  for (let y = 0; y <= H; y += 7) {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }
  c.stroke();
};

const HOOKS: Draw = (c, W, H) => {
  c.fillStyle = '#c69c66';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(96,58,24,.28)';
  c.lineWidth = 0.09;
  for (let i = 0; i < 9; i++) {
    c.beginPath();
    for (let x = 0; x <= W; x += 2) c.lineTo(x, H * (0.06 + i * 0.115) + 0.22 * Math.sin(x * 0.13 + i * 1.7));
    c.stroke();
  }
  c.fillStyle = '#41260f';
  for (const [t, x] of [
    ['BIKE', 10],
    ['CAR', 30],
    ['COTTAGE', 50],
  ] as const)
    words(c, [t], x - 8.4, H * 0.1, 16.8, H * 0.42, { size: 2.6 });
};

// ---------------------------------------------------------------- places
/** A message board over the Parkway on one leg beside it, `leg` metres to the right of `pos`. */
function gantry(m: MissionRun, pos: Vec3, yaw: number, leg: number) {
  const steel = of('plain', 0.42, 0.75),
    grey = rgb(0x9da3a5),
    end = -3.2,
    n = 14;
  things(
    m,
    `gantry ${leg}`,
    b => {
      tube(
        b,
        [
          [leg, -0.6, 0, 0.27],
          [leg, 3.4, 0, 0.23],
          [leg, 7.5, 0, 0.18],
        ],
        { mat: steel, color: grey, seg: 18, steps: 2, hint: [0, 0, 1] },
      );
      for (const y of [5.75, 7.15])
        for (const z of [-0.34, 0.34]) beam(b, [leg, y, z], [end, y, z], 0.05, 0.05, steel, grey);
      for (let i = 0; i < n; i++) {
        const x0 = leg + ((end - leg) * i) / n,
          x1 = leg + ((end - leg) * (i + 1)) / n;
        for (const z of [-0.34, 0.34])
          beam(b, [x0, i % 2 ? 7.15 : 5.75, z], [x1, i % 2 ? 5.75 : 7.15, z], 0.032, 0.032, steel, grey);
        for (const y of [5.75, 7.15]) beam(b, [x0, y, -0.34], [x0, y, 0.34], 0.03, 0.03, steel, grey);
      }
      b.box([1.6, 6.45, 0.62], [3.95, 1.24, 0.2], of('plain', 0.55, 0.3), rgb(0x1a1c1d));
      b.box([1.6, 7.72, 0.72], [3.95, 0.03, 0.34], of('plain', 0.55, 0.3), rgb(0x1a1c1d));
    },
    [{ pos, yaw }],
  );
  sign(m, { w: 7.5, h: 2.15, kind: 'lit', draw: MOVING, pos: around(pos, yaw)(1.6, 6.45, -0.835), yaw });
}

/** The hook by the door, in Liberty Village, with the afternoon coming in through a window. It hangs in the air for as
 *  long as somebody looks and faces the sun. Returns points around the middle of the rail. */
function hall(s: MissionRun, pos: Vec3) {
  const sun = s.ctx.r.env.sunDir ?? [0.6, 0.7, 0.4],
    yaw = Math.atan2(sun[0], sun[2]) + 0.72,
    at = around(pos, yaw),
    k = 2.1 / Math.max(0.2, sun[0] * Math.sin(yaw) + sun[2] * Math.cos(yaw)),
    x = (sun[0] * Math.cos(yaw) - sun[2] * Math.sin(yaw)) * k + 0.1,
    y = sun[1] * k - 0.06,
    brass = { mat: of('plain', 0.28, 0.95), color: rgb(0xc79a45) },
    steel = { mat: of('plain', 0.25, 0.95), color: rgb(0xc3c7c9) };
  things(
    s,
    `hall ${x.toFixed(2)} ${y.toFixed(2)}`,
    b => {
      const wall = of('plain', 0.9),
        trim = of('plain', 0.45),
        pale = rgb(0xe6dfd0),
        white = rgb(0xf4f1ea);
      b.box([-0.5, 0, -0.06], [1.6, 1.7, 0.05], wall, pale);
      b.box([0.56, 0, 0.004], [0.055, 1.7, 0.018], trim, white);
      b.box([1.05, 0, -0.02], [0.44, 1.7, 0.02], trim, rgb(0x3d5548));
      b.box([-0.62, -0.02, -0.004], [0.04, 0.062, 0.006], trim, white);
      b.box([-0.62, -0.02, 0.004], [0.008, 0.016, 0.008], trim, white);
      // the window the light comes through: four panes in a wall that nobody sees
      for (const q of [-1, 1]) {
        b.box([x + q * 1.42, y, 2.1], [1, 2.4, 0.03], wall, pale);
        b.box([x, y + q * 1.52, 2.1], [0.45, 0.95, 0.03], wall, pale);
      }
      b.box([x, y, 2.1], [0.024, 0.6, 0.03], trim, white);
      b.box([x, y, 2.1], [0.45, 0.024, 0.03], trim, white);
      b.box([0, 0, 0.004], [0.31, 0.055, 0.014], of('plain', 0.6), rgb(0xb98e58));
      for (const h of [-0.2, 0, 0.2])
        tube(
          b,
          [
            [h, -0.02, 0.018, 0.0035],
            [h, -0.024, 0.04, 0.0035],
            [h, -0.042, 0.052, 0.0035],
            [h, -0.05, 0.044, 0.0035],
            [h, -0.044, 0.036, 0.003],
          ],
          { ...brass, seg: 8, steps: 20, hint: [1, 0, 0] },
        );
      const loop = (cx: number, cy: number, r: number, t: number, o: typeof brass) =>
          tube(
            b,
            Array.from({ length: 17 }, (_, i) => [
              cx + Math.sin((i / 8) * Math.PI) * r,
              cy + Math.cos((i / 8) * Math.PI) * r,
              0.045,
              t,
            ]),
            { ...o, seg: 8, steps: 40, hint: [0, 0, 1] },
          ),
        key = (cx: number, cy: number, o: typeof brass, size: number) => {
          loop(cx, cy, 0.0105 * size, 0.0032 * size, o);
          b.box([cx, cy - 0.034 * size, 0.045], [0.0032 * size, 0.024 * size, 0.0013], o.mat, o.color);
          for (const i of [0, 1, 2])
            b.box(
              [cx + 0.005 * size, cy - (0.044 + i * 0.006) * size, 0.045],
              [0.003 * size, 0.0018 * size, 0.0012],
              o.mat,
              o.color,
            );
        };
      loop(-0.2, -0.062, 0.011, 0.0011, steel);
      key(-0.198, -0.083, steel, 0.8);
      loop(0.2, -0.066, 0.015, 0.0013, steel);
      key(0.194, -0.093, brass, 1.25);
      // on a float, because it has been in the lake before
      tube(
        b,
        [
          [0.21, -0.078, 0.047, 0.0016],
          [0.224, -0.094, 0.049, 0.0016],
          [0.23, -0.108, 0.05, 0.0016],
        ],
        { mat: of('plain', 0.8), color: WHITE, seg: 6, steps: 10, hint: [0, 0, 1] },
      );
      tube(
        b,
        [
          [0.23, -0.104, 0.05, 0.002],
          [0.23, -0.107, 0.05, 0.015],
          [0.231, -0.118, 0.05, 0.0185],
          [0.232, -0.152, 0.05, 0.0185],
          [0.233, -0.163, 0.05, 0.015],
          [0.233, -0.166, 0.05, 0.002],
        ],
        { mat: of('plain', 0.75), color: ORANGE, seg: 18, steps: 20, hint: [0, 0, 1] },
      );
    },
    [{ pos, yaw }],
  );
  sign(s, { w: 0.6, h: 0.1, draw: HOOKS, pos: at(0, 0, -0.0188), yaw });
  return at;
}

// ---------------------------------------------------------------- the mission
interface Way {
  /** a point along the way, metres right of it and above it */
  at(s: number, right?: number, up?: number): Vec3;
  /** first and last cone, and where their line runs */
  from: number;
  to: number;
  swing(s: number): number;
  /** the message board */
  sign: number;
  /** the hook */
  hook: ReturnType<typeof hall> | null;
}

const ways = new WeakMap<MissionRun, Way>();

const M07: MissionDef = {
  ...dossier('M07'),
  // he brings what he brings and leaves what he leaves; then the first obstacle, and what is promised behind the last
  // one
  intro(m) {
    const a = begin(m),
      d = around(a.curb, a.yaw),
      { at, sign: g, swing } = ways.get(m)!,
      s = ways.get(m)!.from + 0.52 * (ways.get(m)!.to - ways.get(m)!.from);
    return film(
      m,
      titled([
        {
          t: 1.35,
          from: { pos: d(4.1, 1.3, 5.6), look: d(1.4, 1.02, -0.6), fov: 36 },
          to: { pos: d(3.9, 1.28, 5.2), look: d(1.4, 1.02, -0.6), fov: 36 },
        },
        {
          t: 1.35,
          from: { pos: at(s, swing(s) - 1.5, 0.8), look: at(s + 60, 0, 5.4), fov: 42 },
          to: { pos: at(s + 7, swing(s + 7) - 1.5, 0.8), look: at(s + 67, 0, 5.4), fov: 42 },
        },
        {
          t: 1.3,
          from: { pos: at(g - 31, -1.6, 1.6), look: at(g, 1.4, 5.5), fov: 32 },
          to: { pos: at(g - 26, -1.6, 1.7), look: at(g, 1.4, 5.5), fov: 32 },
        },
      ]),
    );
  },
  // the board was right; he answers the phone; the hook; he finds something good about it
  outro(m) {
    const { at, sign: g, hook } = ways.get(m)!,
      h = hook ?? ((r: number, u: number, a: number) => at(g, r, u + a));
    return film(m, [
      {
        t: 3,
        from: { pos: at(g - 25, -2.4, 1.2), look: at(g, 1.2, 4.3), fov: 40 },
        to: { pos: at(g - 21, -2.4, 1.3), look: at(g, 1.2, 4.3), fov: 40 },
      },
      {
        t: 3.4,
        local: true,
        from: { pos: [-0.2, 1.07, -0.5], look: [0.37, 0.84, 0.28], fov: 46 },
        to: { pos: [-0.17, 1.06, -0.47], look: [0.37, 0.84, 0.28], fov: 46 },
      },
      {
        t: 3.8,
        from: { pos: h(0.3, 0.05, -0.74), look: h(0.1, -0.045, 0), fov: 27 },
        to: { pos: h(0.27, 0.02, -0.56), look: h(0.15, -0.06, 0), fov: 27 },
      },
      {
        t: 3,
        local: true,
        from: { pos: [-0.13, 1.03, -0.42], look: [0.38, 0.93, 0.28], fov: 34 },
        to: { pos: [-0.12, 1.03, -0.4], look: [0.38, 0.93, 0.28], fov: 34 },
      },
      {
        t: 60,
        local: true,
        from: resting({ pos: [-3.4, 1.5, 7.4], look: [0, 0.9, -1.5], fov: 38 }),
        to: resting({ pos: [-4.4, 2.3, 9.6], look: [0, 0.9, -1.5], fov: 38 }),
      },
    ]);
  },
  async run(m) {
    par(m, ['M07'], 950, 10876);
    const { ctx } = m,
      { city } = ctx,
      clock = m.clock,
      car = ctx.player,
      S = streetsOf(m),
      first = m.fresh && (m as Run).ses.tries === 1,
      C = m.course('M07'),
      P = new Path(C.pts),
      me = whereabouts(m, P),
      rooms = S.beside(P),
      [west, spadina, tower, jarvis, don, end] = [
        'gardiner-west',
        'gardiner-spadina',
        'gardiner-tower',
        'gardiner-jarvis',
        'gardiner-don-valley',
        'dvp-gantry',
      ].map(p => C.near(p));
    clock.limit = 357 * m.pace;
    daylight(m, 0.1);
    const start = begin(m),
      ride = rider(m),
      folk = crew(m),
      kmh = () => Math.abs(car.speed) * 3.6;
    const at: Way['at'] = (s, right = 0, up = 0) => {
        const p = C.at(s, right).pos;
        return [p[0], p[1] + up, p[2]];
      },
      from = west + 0.06 * (spadina - west),
      to = spadina - 0.06 * (spadina - west),
      swing = (s: number) => {
        const [lo, hi] = rooms(s);
        return clamp(Math.min(-lo, hi) - 0.1, 0, 3.4) * Math.sin(((s - from) / WAVE) * 2 * Math.PI);
      },
      way: Way = { at, from, to, swing, sign: end - 4, hook: null };
    ways.set(m, way);

    // Officially this carriageway is still closed between Dufferin and Spadina: everybody else gets on there. The other
    // one is full, and the Parkway is not.
    const before = S.fitted ? null : S.stretch(P.at(west + 60), 1500, 0, P.yaw(west + 60)),
      share = (l: Lane) => {
        const e = l.edge < 0 ? null : city.edges[l.edge];
        if (!e || e.cls > 1) return null;
        const q = new Path(l.pts),
          p = q.at(q.length / 2),
          y = q.yaw(q.length / 2),
          on = (L: Path) => {
            const f = L.find(p[0], p[2]),
              a = L.at(f.s);
            return f.d < 24 && Math.abs(a[1] - p[1]) < 5 && Math.cos(L.yaw(f.s) - y) > 0.7 ? f.s : -1;
          };
        const s = on(P);
        return s >= 0 ? (s < jarvis + 700 ? 0 : 0.2) : before && on(before) >= 0 ? 0 : e.cls ? null : 1.6;
      };
    flow(m, share);
    for (let s = west - 200; s < west + 900; s += 25) ctx.traffic.clearAround(P.at(s), 13);
    const K = cones(
        m,
        Array.from({ length: N }, (_, i) => {
          const s = from + ((to - from) * i) / (N - 1);
          return at(s, swing(s));
        }),
      ),
      lanes = tracks(rooms, spadina, jarvis + 700),
      J = jam(m, { path: P, me, from: spadina + 40, to: jarvis + 30, lanes });
    // half of the city on its way north, with everything it owns on the roof
    const boats = copies(m, 'canoe', 8, canoe),
      boxes = copies(m, 'roof-box', 8, b => {
        pillow(b, [0, 0.2, 0], [0.4, 0.19, 0.98], 0.16, 0.03, { mat: of('plain', 0.3), color: rgb(0x191b1d) });
        for (const z of [-0.55, 0.55]) b.box([0, -0.01, z], [0.54, 0.016, 0.028], of('plain', 0.5, 0.5), rgb(0x25282a));
      }),
      HULLS = [0x8f1f1c, 0x1f5a3a, 0xc9962b, 0x27506e].map(c => rgb(c));
    let boat = 1e9;
    m.onUpdate(() => {
      let b = 0,
        x = 0,
        r = 0;
      boat = 1e9;
      for (const { actor: a, kind } of J.cars) {
        if (kind !== 'suv' && kind !== 'van') continue;
        const i = r++,
          on = (h: number): Vec3 => [a.pos[0], a.pos[1] + a.spec.half[1] * 2 + h, a.pos[2]],
          q = quat.fromYaw(a.yaw);
        if (i % 3 === 0 && b < 8) {
          boats.put(b, on(0.08), q, 1, { tint: HULLS[b % 4] });
          b++;
          boat = Math.min(boat, Math.hypot(a.pos[0] - car.pos[0], a.pos[2] - car.pos[2]));
        } else if (i % 3 === 1 && x < 8) boxes.put(x++, on(0.05), q);
      }
      while (b < 8) boats.hide(b++);
      while (x < 8) boxes.hide(x++);
    });
    board(m, { pos: at(from - 95, 8.2, 2.7), yaw: C.at(from - 95).yaw, w: 2.6, h: 1.7, draw: ENDED, post: true });
    dress(
      m,
      [0, 1, 2, 3, 4, 5].map(i => ({ type: 'barrel', pos: at(from - 40 + i * 9, 6.2 - i * 0.35) })),
    );
    gantry(m, at(way.sign), C.at(way.sign).yaw, 10.6);

    // what fits into this car: corn on the wing, a cooler on his knees. What does not, stays where it is
    const strap = of('strap', 0.7);
    cargo(
      m,
      'corn',
      b => {
        corn(b);
        for (const x of [-0.17, 0.17]) {
          for (const z of [-0.208, 0.208]) b.box([x, 0.09, z], [0.013, 0.12, 0.0015], strap, ORANGE);
          b.box([x, -0.03, 0], [0.013, 0.0015, 0.208], strap, ORANGE);
        }
      },
      [{ at: [0, WING.y, WING.z] }],
    );
    const lap = cargo(m, 'cooler', cooler, [{ at: [0.36, 0.52, -0.08] }], first ? 0 : 1);
    ride.seat(first ? null : WES);
    scene(
      m,
      start.curb,
      s => {
        const f = field(s, start.curb, start.yaw),
          pile = f(3.35, 2.3),
          q = around(pile, start.yaw + 0.25);
        things(
          s,
          'moving-boxes',
          b => {
            carton(b, [0, 0.2, 0], [0.27, 0.2, 0.22]);
            carton(b, [0.05, 0.53, 0.02], [0.24, 0.13, 0.19], 0xa87f4c);
          },
          [{ pos: pile, yaw: start.yaw + 0.25 }],
          [0.27, 0.33, 0.22],
        );
        things(s, 'propane', tank, [{ pos: q(0.05, 0.66, 0), yaw: 1 }]);
        dress(s, [
          { type: 'muskoka_chair', pos: f(4.3, 3.6), yaw: start.yaw + 2 },
          { type: 'muskoka_chair', pos: f(4.5, 0.9), yaw: start.yaw + 1.3 },
        ]);
        const suv = parked(s, { kind: 'suv_large', seed: 12, pos: f(-0.1, -9.6), yaw: start.yaw, hazards: true }),
          up = suv.spec.half[1] * 2,
          p = f(-0.1, -9.6);
        things(s, 'canoe', canoe, [{ pos: [p[0], p[1] + up + 0.08, p[2]], yaw: start.yaw, color: HULLS[1] }]);
        stand(s, { style: 'visitor', seed: 771, temp: 19 }, f(1.7, -8.2), start.yaw + 2.4);
        stand(s, { style: 'home', seed: 1330, temp: 19 }, f(2.5, -10.4), start.yaw - 0.4);
      },
      true,
    );

    /** seconds above 195 km/h on the Parkway */
    const T = { held: 0 },
      bar = readout(m, 'leave');
    m.use({
      save: () => T.held,
      load: (h: number) => {
        T.held = h;
      },
    });
    guide(m, { hwy: true });
    await m.stage('Leave', async () => {
      clock.failText = 'They have eaten. It was fine. There was no corn';
      if (first) {
        const f = field(m, start.curb, start.yaw),
          he = folk.enter(WES, f(3, -2.1), start.yaw + 2.2),
          door = f(1.75, -0.1),
          box = copies(m, 'cooler', 1, cooler),
          g = figure(m, he);
        if (g) g.arms = 'o_push';
        m.onUpdate(() => {
          const h = figure(m, he);
          if (h) box.put(0, around([h.x, h.y, h.z], h.yaw)(0, 0.84, 0.36), quat.fromYaw(h.yaw));
          else box.hide(0);
        });
        m.on({ after: 0.2 }, () => walk(m, he, door, start.yaw + Math.PI / 2));
        m.on({ after: 1.6 }, () => {
          folk.go(he, door, 9);
          ride.seat(WES);
          lap.keep(1);
          ctx.audio.play('door', { pos: door });
        });
      }
      m.cue('start');
      m.cue('ramp', { near: 'lake-shore-ramp', r: 90 });
      m.cue('cones', { when: () => me.s > from - 280 });
      chat(m, 'twenty cones', { when: () => K.hit >= 20 }, [
        ['WES', 'Are we allowed to do that?'],
        ['BEV', 'Eighteen months ago, no.'],
      ]);
      m.on({ on: 'cone', nth: 0 }, () => {
        clock.penalty -= m.pace;
        ctx.audio.play('tick');
        if (K.hit === N) {
          ctx.audio.play('skill');
          ctx.hud.toast('All forty', 'Now it is finished', 4);
        } else if (K.hit === 1) ctx.hud.toast('One cone, one second', 'Nobody will miss them. That is the problem', 4);
      });
      guide(m, { bend: onto(P, s => (s > from - 70 && s < to + 30 ? swing(s) : null)) });
      let slow = false;
      m.onUpdate(() => {
        const on = me.s > from - 400 && me.s < to + 60;
        bar(on ? `Cones ${K.hit}/${N}` : null, K.hit / N);
        if (me.s > spadina - 230 !== slow) {
          slow = !slow;
          m.advice.cap = slow ? 21 : undefined;
        }
      });
      m.cleanup(() => {
        m.advice.cap = undefined;
        bar(null);
      });
      await m.drive('gardiner-spadina', {
        via: ['dufferin-british-columbia', 'lake-shore-ramp', 'gardiner-west'],
        radius: 22,
      });
    });

    await m.stage('Leave properly', async () => {
      // what a driver sees: the lane with the most room, and how fast that room ends
      let lane = lanes.reduce((b, q, k) => (Math.abs(q.at - me.right) < Math.abs(lanes[b].at - me.right) ? k : b), 0),
        t = 0,
        s0 = me.s,
        r0 = me.right,
        cap = 21;
      guide(m, { bend: onto(P, s => r0 + (lanes[lane].at - r0) * smoothstep(0, 1, clamp((s - s0) / 46))) });
      m.onUpdate(dt => {
        if ((t -= dt) > 0 || m.left <= 0) return;
        t = 0.4;
        const R = J.room(me.s),
          worth = (k: number) => Math.min(R[k].free, 130) + R[k].speed * 4 - (k === lane ? 0 : 14);
        let best = lane,
          v = lanes[lane].to - me.s > 150 ? worth(lane) : -99;
        for (const k of [lane - 1, lane + 1])
          if (lanes[k] && me.s > lanes[k].from && lanes[k].to - me.s > 160 && R[k].free > 5 && worth(k) > v) {
            v = worth(k);
            best = k;
          }
        const turn = best !== lane;
        if (turn) {
          lane = best;
          s0 = me.s;
          r0 = me.right;
        }
        let want = Math.round(clamp(R[lane].speed + (R[lane].free - 7) / 3.4, 4, 36) * 2) / 2;
        if (turn && Math.abs(want - cap) < 0.5) want = cap + 0.5;
        m.advice.cap = cap = want;
      });
      m.cleanup(() => {
        m.advice.cap = undefined;
      });
      m.cue('CN Tower', { when: () => me.s > tower - 420 });
      m.cue('Jarvis', { when: () => me.s > jarvis - 340 });
      chat(m, 'nice canoe', { when: () => me.s > spadina + 150 && boat < 13 }, [
        ['WES', 'Nice canoe.'],
        ['BEV', 'It isn’t going anywhere either.'],
      ]);
      await m.drive('gardiner-jarvis', { via: ['gardiner-tower'], radius: 22 });
    });

    await m.stage('This is the Parkway moving', async () => {
      m.onUpdate(dt => {
        const v = kmh(),
          on = me.s > don && m.left > 0;
        if (on && v > 195 && clock.running) T.held += dt;
        bar(on ? `200 for ${Math.floor(T.held)} s` : null, v / 200);
      });
      m.cue('DVP, over 150 km/h', { when: () => me.s > don && kmh() > 150 });
      chat(m, 'trees', { when: () => T.held > 7 }, [['WES', 'I usually know these trees by name.']]);
      chat(
        m,
        'past Barrie',
        { when: () => me.s > don + 0.52 * (end - don) },
        [
          ['DANI', 'We’re past Barrie. The dog says hello.'],
          ['WES', 'When did you leave?'],
          ['DANI', 'Two.'],
        ],
        10,
      );
      await m.drive('dvp-gantry', { via: ['gardiner-don-valley', 'dvp-viaduct'], radius: 22 });
      bar(null);
      const set = nest(m),
        e = C.at(end);
      way.hook = hall(set.on, around(e.pos, e.yaw)(70, 38, 40));
      m.finish({
        lines: [
          ['Cones collected', `${K.hit} of ${N}`],
          ['At 200 on the Parkway', `${Math.round(T.held)} s`],
          ['Still to go', '148 km, and 24 for the key'],
        ],
      });
      m.on({ after: 10.4 }, () => set.strike());
      void m.cue('arrive');
      await m.wait(4);
      void m.cue('+4 s');
      await m.cue('end');
      await m.wait(1.5);
    });
  },
};

export default M07;
