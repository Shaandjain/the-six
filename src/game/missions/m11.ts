/** M11 MAS CAMP. The queen's head is 2.6 metres across and the car is not: above 45 the wind takes feathers, every
 *  mirror and pole takes ten percent, and the queen has long since taken the streetcar. */
import type { MissionDef, MissionRun, RayHit } from '../api';
import { clamp, lerp, quat, v3, type Vec3 } from '../../core/math';
import {
  above,
  along,
  beyond,
  carton,
  clearway,
  closing,
  copies,
  facing,
  film,
  lathe,
  mishap,
  of,
  onCar,
  parked,
  patch,
  plumes,
  reader,
  rgb,
  scene,
  shed,
  shots,
  side,
  stopAt,
  table,
  things,
  wave,
  costumes,
  type Costume,
} from './parts_b';
import { gauge } from './parts';
import { Actor, tram } from './parts_cars';
import { board, crowd, dress, person, type Frame, type Owner, type Thing } from './parts_world';
import { mmss } from './run_cost';
import { seeded } from './run_math';
import { Path } from './run_route';
import { dossier } from './run_talk';

const LIMIT = 450,
  PAR = 340,
  FEWEST = 50,
  WIDE = 0.35;

const IBIS = [0xc3101e, 0xd8241b, 0x9e0b19],
  SEA = [0x0f9c98, 0x0d6f96, 0x35c4ab],
  SUN = [0xefa313, 0xf7c93c, 0xdd6a16],
  ORCHID = [0x8e2a93, 0xc2479f, 0x5b2a86];

/** metres ahead of the car where the scarlet section stands, with a gap in the middle */
const ROW = 12.5;

// ---------------------------------------------------------------- what is in the car
interface Head {
  /** feathers come off on one side */
  strip(side: number, n: number): void;
  /** it is where it belongs */
  delivered: boolean;
}

/** A fan out of both windows, as wide as the street allows, the rest of it across the back of the cabin. `left` =
 *  percent that is still there. */
function headpiece(m: MissionRun, left: () => number): Head {
  const p = m.ctx.player,
    r = seeded(11),
    N = 74,
    C = 12,
    P = plumes(m, N + C),
    loose = shed(m, 44);
  let t = 0;
  const F = Array.from({ length: N + C }, (_, i) => {
    const color = IBIS[Math.floor(r() * 3)],
      rank = r();
    if (i >= N) {
      const x = lerp(-0.52, 0.52, (i - N) / (C - 1));
      return {
        root: [x, 0.82, 0.5 + r() * 0.08] as Vec3,
        dir: v3.norm([x * 0.8, 1, 0.15]),
        len: 0.36 + r() * 0.08,
        free: 0,
        color,
        rank,
      };
    }
    const s = i % 2 ? 1 : -1,
      a = lerp(-0.32, 1.32, ((i >> 1) + r() * 0.8) / (N / 2));
    return {
      root: [s * 0.6, 0.97 + 0.14 * r(), lerp(-0.12, 0.42, r())] as Vec3,
      dir: [s * Math.cos(a), Math.sin(a), 0.05 + 0.3 * r()] as Vec3,
      len: Math.min(0.98, 0.7 / Math.max(0.3, Math.cos(a))) * (0.84 + 0.16 * r()),
      free: 1,
      color,
      rank,
    };
  });
  const H: Head = {
    delivered: false,
    strip(s, n) {
      for (let k = 0; k < n; k++)
        loose.drop(
          onCar(m, s * lerp(0.95, 1.25, r()), lerp(1, 1.5, r()), 0.3),
          v3.add(v3.scale(p.vel, 0.45), quat.rot(p.quat, [s * 1.4, 0.9, 0])),
          0.4 + 0.2 * r(),
          IBIS[k % 3],
        );
    },
  };
  m.onUpdate(dt => {
    t += dt;
    const wind = clamp(Math.abs(p.speed) / 19.4),
      q = p.quat,
      face = quat.rot(q, [0, 0.15, -1]); // they lie down with the wind and never keep still in it
    F.forEach((f, i) => {
      const back = f.free * wind * (0.75 + 0.22 * Math.sin(t * (8 + f.rank * 6) + i));
      P.put(
        i,
        v3.add(p.pos, quat.rot(q, f.root)),
        quat.rot(q, v3.norm([f.dir[0], f.dir[1] - 0.25 * back, f.dir[2] + back])),
        face,
        f.len,
        f.color,
        0.1 + 0.9 * f.free * wind,
        H.delivered || f.rank * 100 > left(),
      );
    });
  });
  return H;
}

/** The strip beside the body that is all feathers. Mirrors, poles and walls in it count, but nobody hears a crash: they
 *  go through it like fingers. */
function brush(m: MissionRun, hit: (side: 1 | -1, what: RayHit['kind']) => void) {
  const { ctx } = m,
    p = ctx.player,
    half = p.dims.width / 2;
  let rest = 0;
  m.advice.right = WIDE;
  m.onUpdate(dt => {
    const v = Math.hypot(p.vel[0], p.vel[2]);
    rest -= dt;
    if (rest > 0 || v < 1.5 || !m.clock.running) return;
    const dir: Vec3 = [p.vel[0] / v, 0, p.vel[2] / v];
    for (const s of [1, -1] as const)
      for (const [x, y] of [
        [0.08, 1],
        [0.2, 1.12],
        [0.32, 1.25],
      ]) {
        const h = ctx.physics.ray(onCar(m, s * (half + x), y, 0.1), dir, v * dt + 0.3, ['building', 'prop', 'car']);
        if (h) {
          rest = 1.2;
          hit(s, h.kind);
          return;
        }
      }
  });
}

// ---------------------------------------------------------------- Bathurst and College, eight in the morning
/** what a costume wears while nobody is in it */
const DUMMY = [
  [0, 0.17],
  [0.02, 0.165],
  [0.03, 0.017],
  [0.84, 0.017],
  [0.85, 0.1],
  [0.98, 0.15],
  [1.16, 0.135],
  [1.4, 0.165],
  [1.46, 0.055],
  [1.53, 0.05],
  [1.59, 0.085],
  [1.69, 0.094],
  [1.78, 0.066],
  [1.82, 0],
] as const;

const fan = (colors: number[], radius: number, n = 17): Costume => ({ colors, radius, n });

/** The camp has moved out onto the sidewalk, because it no longer fits inside. */
function camp(m: Owner, f: Frame) {
  const yaw = facing(f),
    k = f.width / 2,
    box = side(f, 1.5, -3.4),
    r = seeded(4);
  things(
    m,
    'camp-table',
    b => {
      table(b, 0.95, 0.38, 0.74, of('plain', 0.45), 0xe4e4e0);
      const tub = (x: number, z: number, c: number) =>
          lathe(
            b,
            [x, 0.74, z],
            [
              [0, 0.036],
              [0.05, 0.042],
              [0.051, 0.037],
              [0.04, 0.036],
              [0.0401, 0],
            ],
            { mat: of('plain', 0.3, 0.5), color: rgb(c), seg: 16 },
          ),
        reel = (x: number, z: number, c: number) => {
          lathe(
            b,
            [x, 0.74, z],
            [
              [0, 0.05],
              [0.006, 0.05],
              [0.007, 0.036],
              [0.05, 0.036],
              [0.051, 0.05],
              [0.057, 0.05],
              [0.058, 0],
            ],
            { mat: of('cloth', 0.5, 0.8), color: rgb(c), seg: 20 },
          );
        };
      [
        [-0.8, -0.2, 0xc9a02c],
        [-0.7, -0.1, 0xb01622],
        [-0.6, -0.22, 0xd8d8d8],
        [-0.78, 0.05, 0x1d8f8b],
        [-0.5, -0.08, 0xc9a02c],
      ].forEach(([x, z, c]) => tub(x, z, c));
      [
        [0.55, 0.2, 0xb01622],
        [0.7, 0.18, 0xc9a02c],
        [0.62, 0.05, 0xb01622],
      ].forEach(([x, z, c]) => reel(x, z, c));
      lathe(
        b,
        [0.05, 0.74, 0],
        [
          [0, 0.115],
          [0.055, 0.125],
          [0.056, 0.119],
          [0.001, 0.109],
        ],
        { mat: of('plain', 0.25, 1), color: rgb(0xd2a63a), seg: 30 },
      );
      b.box([0.32, 0.755, -0.2], [0.085, 0.014, 0.018], of('plain', 0.5), rgb(0x20304a));
      b.box([0.26, 0.755, -0.16], [0.014, 0.013, 0.05], of('plain', 0.5), rgb(0x20304a));
      // a crown without its plumes, and the glue gun
      b.box([0.42, 0.757, -0.2], [0.022, 0.006, 0.007], of('plain', 0.4), rgb(0xd9742a));
    },
    [{ pos: side(f, 1.95, 2.9), yaw }],
    [0.95, 0.38, 0.38],
  );
  things(
    m,
    'camp-dummy',
    b => lathe(b, [0, 0, 0], DUMMY, { mat: of('cloth', 0.85, 0.2), color: rgb(0xcbb58f), seg: 22 }),
    [
      { pos: side(f, 2, 5.4), yaw },
      { pos: side(f, 2.1, -5.9), yaw: yaw + 0.15 },
    ],
  );
  costumes(m, [
    { pos: side(f, 2, 5.4), yaw, wear: fan(SEA, 1.02, 19) },
    { pos: side(f, 2.1, -5.9), yaw: yaw + 0.15, wear: fan(SUN, 0.95, 17) },
  ]);
  things(
    m,
    'feather-box',
    b => {
      const h: Vec3 = [0.3, 0.2, 0.22],
        mat = of('paper', 0.88);
      for (const s of [-1, 1]) {
        b.box([s * h[0], h[1], 0], [0.004, h[1], h[2]], mat, rgb(0xb08a5b));
        b.box([0, h[1], s * h[2]], [h[0], h[1], 0.004], mat, rgb(0xb08a5b));
        patch(b, 1, 1, (u, v) => [s * (h[0] + v * 0.16), 2 * h[1] - v * 0.07, (u * 2 - 1) * h[2] * -s], {
          mat,
          color: rgb(0xb8936a),
        });
      }
      b.box([0, 0.02, 0], [h[0], 0.01, h[2]], mat, rgb(0x6d5334));
    },
    [{ pos: box, yaw: yaw + 0.2 }],
    [0.3, 0.2, 0.22],
  );
  const P = plumes(m, 16);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28,
      d = r() * 0.17;
    P.put(
      i,
      v3.add(box, [Math.cos(a) * d, 0.08, Math.sin(a) * d]),
      v3.norm([Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55]),
      [Math.cos(a + 1.3), 0, Math.sin(a + 1.3)],
      0.44 + r() * 0.16,
      IBIS[i % 3],
      0.12,
    );
  }
  things(
    m,
    'camp-cartons',
    b => {
      carton(b, [0, 0.17, 0], [0.32, 0.17, 0.25]);
      carton(b, [0.03, 0.5, 0.02], [0.28, 0.155, 0.22], 0xa9824f);
      carton(b, [-0.62, 0.15, 0.05], [0.26, 0.15, 0.2], 0xbd9868);
    },
    [{ pos: side(f, 2.4, -2.1), yaw: yaw - 0.1 }],
    [0.6, 0.33, 0.25],
  );
  board(m, {
    pos: above(f, k + 0.95, 7.7, 0.98),
    yaw: f.yaw + 0.35,
    w: 0.74,
    h: 1.02,
    post: true,
    draw(c, W, H) {
      c.fillStyle = '#f7c21a';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#b3121d';
      c.fillRect(0, 0, W, H * 0.3);
      c.textAlign = 'center';
      c.fillStyle = '#fff6df';
      c.font = "bold 19px Impact, 'Arial Narrow', sans-serif";
      c.fillText('MAS CAMP', W / 2, H * 0.215, W * 0.88);
      c.fillStyle = '#2a1408';
      c.font = 'bold 8.2px Helvetica, Arial, sans-serif';
      c.fillText('BAND 14', W / 2, H * 0.42);
      c.fillText('“SCARLET IBIS”', W / 2, H * 0.52, W * 0.86);
      c.font = '6.6px Helvetica, Arial, sans-serif';
      ['Costume pick-up:', 'Friday, 6 to 9 pm.', 'It is Saturday.'].forEach((t, i) =>
        c.fillText(t, W / 2, H * (0.67 + i * 0.1), W * 0.86),
      );
    },
  });
  things(
    m,
    'camp-stool',
    b => {
      lathe(
        b,
        [0, 0, 0],
        [
          [0, 0.17],
          [0.02, 0.165],
          [0.03, 0.02],
          [0.42, 0.02],
          [0.43, 0.16],
          [0.47, 0.165],
          [0.48, 0.13],
          [0.481, 0],
        ],
        { mat: of('plain', 0.4, 0.4), color: rgb(0x2b2d30), seg: 20 },
      );
    },
    [{ pos: side(f, 2.7, 1.3), yaw }],
  );
  person(m, side(f, 0.6, 0.2), yaw + 0.1, { look: 'grandma', wave: true });
  person(m, side(f, 1.25, 3.3), f.yaw - Math.PI / 2, { look: 'party' });
  person(m, side(f, 2.7, 1.3), yaw + 0.5, { look: 'student', sit: true }); // three people, no sleep
}

// ---------------------------------------------------------------- on the way
/** Bathurst and Queen: two of the band wait for the streetcar, and nobody looks up from anything */
function waiting(m: Owner, f: Frame) {
  const yaw = facing(f),
    at = [side(f, 1.3, 0), side(f, 1.2, 2.3)];
  costumes(m, [
    { pos: at[0], yaw: yaw + 0.1, wear: fan(SUN, 0.95) },
    { pos: at[1], yaw: yaw - 0.1, wear: fan(SEA, 1) },
  ]);
  at.forEach((p, i) => person(m, p, yaw + 0.1 - i * 0.2, { look: 'party' }));
  reader(m, side(f, 1.1, -1.5), yaw - 0.4, 'office', 71, 0);
  reader(m, side(f, 1.4, 4.1), yaw + 0.3, 'campus', 72);
  person(m, side(f, 1.8, -3), yaw + 0.9, { look: 'grandpa' });
}

/** somebody is always digging up Bathurst: barrels along the curb, and the lane that is left is just wide enough */
const works = (m: Owner, W: ReturnType<typeof along>, s: number) => {
  const at = (d: number, right: number) => W.way.at(s + d, right).pos;
  dress(m, [
    ...Array.from({ length: 9 }, (_, i): Thing => ({ type: 'barrel', pos: at(i * 4, 1.95 + 0.06 * (i % 2)) })),
    { type: 'barrier_wood', pos: at(-3, 3.1), yaw: W.way.at(s).yaw },
    { type: 'rolloff_bin', pos: at(16, 4.6), yaw: W.way.at(s).yaw },
  ]);
  person(m, at(6, 3.4), W.way.at(s).yaw + 1.2, { look: 'worker' });
  person(m, at(7.5, 3.9), W.way.at(s).yaw - 1.5, { look: 'worker' });
};

/** before the gates: two volunteers who hold the street shut for everybody but the queen's head */
function marshals(m: Owner, W: ReturnType<typeof along>, s: number) {
  const g = W.way.at(s),
    at = (right: number, d = 0) => W.way.at(s + d, right).pos;
  dress(
    m,
    [2.35 + 1.15, 2.35 + 3.45, -2.35 - 1.15, -2.35 - 3.45].map(x => ({
      type: 'crowd_barrier',
      pos: at(x),
      yaw: g.yaw,
    })),
  );
  person(m, at(3.2, -1.3), g.yaw + Math.PI + 0.4, { look: 'worker', wave: true });
  person(m, at(-3.4, -1.2), g.yaw + Math.PI - 0.4, { look: 'worker' });
}

/** Somebody on a window seat in the middle of a streetcar wears a crown with all its plumes, as much of it as fits
 *  under the ceiling. The seats are where tools/vehicles/streetcar.py puts them. */
function aboard(m: Owner, a: Actor): () => void {
  const N = 13,
    P = plumes(m, N),
    C = copies(m, 'crown', 1, b =>
      lathe(
        b,
        [0, 0, 0],
        [
          [0, 0.092],
          [0.075, 0.106],
          [0.076, 0.1],
          [0.001, 0.087],
        ],
        { mat: of('plain', 0.25, 1), color: rgb(0xd2a63a), seg: 28 },
      ),
    );
  return () => {
    const q = quat.fromYaw(a.yaw),
      head = v3.add(a.pos, quat.rot(q, [0.97, 1.73, -0.63])),
      face = quat.rot(q, [0.97, 0.1, 0.22]),
      wind = clamp(a.speed / 14, 0.1, 1);
    C.put(0, head, q);
    for (let i = 0; i < N; i++) {
      const k = ((i / (N - 1)) * 2 - 1) * 1.35,
        d = quat.rot(q, [0.22 * Math.sin(k), Math.cos(k), -0.97 * Math.sin(k)]);
      P.put(i, v3.mad(v3.add(head, [0, 0.035, 0]), d, 0.07), d, face, 0.46 + 0.18 * Math.cos(k), IBIS[i % 3], wind);
    }
  };
}

// ---------------------------------------------------------------- Princes' Boulevard
const speaker = (b: Parameters<typeof carton>[0]) => {
  const box = of('plain', 0.75),
    black = rgb(0x17181a);
  for (let y = 0; y < 3; y++)
    for (const x of [-0.56, 0.56]) {
      b.box([x, 0.52 + y * 1.03, 0], [0.54, 0.5, 0.4], box, black);
      for (const [dy, R] of [
        [-0.12, 0.3],
        [0.31, 0.11],
      ])
        patch(
          b,
          24,
          3,
          (u, v) => {
            const a = u * 2 * Math.PI,
              q = R * (1 - v * 0.75);
            return [x + Math.cos(a) * q, 0.52 + y * 1.03 + dy + Math.sin(a) * q, -0.401 - 0.012 * Math.cos(v * 3)];
          },
          { mat: of('plain', 0.45), color: (_, v) => rgb(v < 0.2 ? 0x55585c : 0x2a2c2f) },
        );
    }
};

/** Band 14, three sections deep from curb to curb. They look at whoever brings the head; the gap in the first row is
 *  for the queen. */
function band(m: Owner, f: Frame) {
  const back = f.yaw + Math.PI,
    r = seeded(14),
    who: { pos: Vec3; yaw: number; wear: Costume }[] = [],
    room = Math.min(7, f.width / 2 - 0.6);
  [
    [ROW, IBIS, 7],
    [ROW + 3.4, SEA, 6],
    [ROW + 6.8, SUN, 7],
    [ROW + 10.2, ORCHID, 6],
  ].forEach(([a, colors, n], k) => {
    for (let i = 0; i < (n as number); i++)
      if (k || i !== 3)
        who.push({
          pos: f.put(lerp(-room, room, i / ((n as number) - 1)) + (r() - 0.5) * 0.3, (a as number) + (r() - 0.5) * 0.7),
          yaw: back + (r() - 0.5) * 0.3,
          wear: fan(colors as number[], 0.86 + 0.16 * r(), k ? 13 : 17),
        });
  });
  costumes(m, who);
  who.forEach((w, i) => person(m, w.pos, w.yaw, { look: 'party', wave: i % 4 === 1 }));
  // the music truck, and a wall of it on either side
  parked(m, { kind: 'boxtruck', seed: 21, color: 0xe9e6dd, pos: f.put(0, ROW + 21), yaw: f.yaw });
  things(
    m,
    'speakers',
    speaker,
    [
      { pos: f.put(-3.1, ROW + 16), yaw: back - 0.12 },
      { pos: f.put(3.1, ROW + 16), yaw: back + 0.12 },
    ],
    [1.1, 1.55, 0.4],
  );
  board(m, {
    pos: above(f, 0, ROW + 16.6, 3.75),
    yaw: f.yaw,
    w: 5.4,
    h: 1,
    draw(c, W, H) {
      c.fillStyle = '#b3121d';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#f7c21a';
      c.fillRect(0, H * 0.9, W, H * 0.1);
      c.textAlign = 'center';
      c.fillStyle = '#fff6df';
      c.font = "italic bold 30px Georgia, 'Times New Roman', serif";
      c.fillText('Marva Joseph presents', W / 2, H * 0.36, W * 0.7);
      c.fillStyle = '#f7c21a';
      c.font = "bold 44px Impact, 'Arial Narrow', sans-serif";
      c.fillText('SCARLET IBIS', W / 2, H * 0.8);
    },
  });
  dress(
    m,
    [-1, 1].flatMap(s =>
      Array.from({ length: 11 }, (_, i): Thing => ({
        type: 'crowd_barrier',
        pos: f.put(s * (f.width / 2 + 0.5), ROW - 7 + i * 2.35),
        yaw: f.yaw + Math.PI / 2,
      })),
    ),
  );
  for (const s of [-1, 1]) crowd(m, f.put(s * (f.width / 2 + 3.6), ROW + 4), 5.5, 15);
  let t = 0;
  m.onUpdate(dt => {
    if ((t -= dt) < 0) {
      t = 1.5;
      m.ctx.traffic.clearAround(f.put(0, ROW + 9), 17);
    }
  }); // the street is theirs today
}

/** She has been standing in her place since ten past eight, reading her phone. */
const kezia = (m: Owner, f: Frame) => {
  const pos = f.put(0, ROW - 0.4),
    yaw = f.yaw + Math.PI;
  costumes(m, [{ pos, yaw, wear: fan(IBIS, 0.62, 9) }]);
  return reader(m, pos, yaw, 'night', 8);
};

async function reunion(m: MissionRun, f: Frame, H: Head) {
  const { ctx } = m,
    E = closing(m),
    lens = (right: number, ahead: number, up: number, tr: number, ta: number, tu: number, fov: number) => ({
      pos: above(f, right, ahead, up),
      target: above(f, tr, ta, tu),
      fov,
    });
  // 1. the whole band looks at the car
  film(m, [
    {
      t: 4,
      from: lens(-2.6, ROW - 1.6, 1.75, f.width / 2 - 1.6, -0.5, 1, 40),
      to: lens(-1.5, ROW - 2.8, 1.67, f.width / 2 - 1.7, -0.3, 1.05, 36),
    },
  ]);
  await E.wait(1.6);
  const said = m.cue('text');
  await E.line('took the');
  // 2. twenty minutes ago on Fleet Street: it comes past, and then beside the window where nobody looks up
  const rail = m.course(['fort-york-fleet', 'fleet'], { rails: true }),
    path = new Path(rail.pts),
    car = new Actor(ctx, { kind: 'streetcar', sign: 7, route: '511', seed: 5 }),
    wear = aboard(m, car),
    V = 6.5;
  let s = 48;
  m.cleanup(() => car.remove());
  m.onUpdate(dt => {
    s += V * dt;
    car.along(path, s, 0, V, dt);
    wear();
  });
  const eye = v3.add(rail.at(s + 3, 5.2).pos, [0, 1.55, 0]),
    aim = (d: number) => v3.add(rail.at(d - 15).pos, [0, 1.85, 0]);
  ctx.traffic.clearAround(eye, 45);
  film(m, [{ t: 5, from: { pos: eye, target: aim(s), fov: 38 }, to: { pos: eye, target: aim(s + V * 5), fov: 38 } }]);
  await E.line('whole');
  const beside = (d: number) => ({
    pos: v3.add(rail.at(d - 13, 4.4).pos, [0, 1.95, 0] as Vec3),
    target: aim(d),
    fov: 34,
  });
  film(m, [{ t: 6, from: beside(s), to: beside(s + V * 6) }]);
  await said;
  await E.wait(0.4);
  // 3. the queen of the band, in all of it but the head
  film(m, [
    {
      t: 2.6,
      from: lens(1.2, ROW - 3.3, 1.5, 0, ROW - 0.4, 1.42, 30),
      to: lens(0.85, ROW - 2.7, 1.5, 0, ROW - 0.4, 1.46, 28),
    },
  ]);
  await E.wait(2.3);
  // 4. and the head
  H.delivered = true;
  costumes(m, [{ pos: f.put(0, ROW - 0.4), yaw: f.yaw + Math.PI, wear: fan(IBIS, 1.32, 37) }]);
  film(m, [
    { t: 6, from: lens(-2.2, ROW - 7.4, 1.05, 0.1, ROW, 1.75, 34), to: lens(-1.6, ROW - 9.4, 1.1, 0.1, ROW, 1.95, 37) },
  ]);
  await E.wait(0.7);
  await m.cue('end');
  await E.wait(1.4);
}

const M11: MissionDef = {
  ...dossier('M11'),
  // how far it sticks out, and the gap it is for
  intro(m) {
    const { end: f } = along(m, 'M11');
    return shots(m, [
      {
        t: 2,
        local: true,
        from: { pos: [1.3, 1.3, -5.4], target: [0, 1.05, 0], fov: 32 },
        to: { pos: [0.3, 1.2, -5.7], target: [0, 1.08, 0], fov: 31 },
      },
      {
        t: 2,
        from: { pos: above(f, -1.4, ROW - 9.5, 1.6), target: above(f, 0, ROW + 2, 1.5), fov: 42 },
        to: { pos: above(f, -0.3, ROW - 6.6, 1.5), target: above(f, 0, ROW + 2, 1.45), fov: 38 },
      },
    ]);
  },
  async run(m) {
    const { ctx } = m,
      p = ctx.player,
      W = along(m, 'M11'),
      limit = LIMIT * m.pace,
      running = () => m.clock.running,
      F = gauge(m, { label: 'Feathers', start: 100, hi: 45, warn: 70, rate: v => (v > 45 ? -2 / m.pace : 0) }),
      H = headpiece(m, () => F.value);
    let blown = 0,
      flip = 1,
      bald = false;
    brush(m, (s, what) => {
      F.value = Math.max(0, F.value - 10);
      H.strip(s, 9);
      ctx.audio.play('soft', { gain: 0.8, rate: 1.3 });
      ctx.hud.toast(what === 'car' ? 'Somebody’s mirror' : what === 'prop' ? 'A pole' : 'A wall', 'Feathers −10 %', 2);
    });
    m.on({ on: 'red-lane', nth: 0 }, () => m.penalty(10, 'Streetcar lane'));
    wave(m);
    scene(m, W.start.pos, s => camp(s, W.start), true);
    scene(m, W.end.pos, s => band(s, W.end), true);
    const queen = scene(m, W.end.pos, s => kezia(s, W.end));
    if (W.way.length > 3000) {
      const q = W.way.near('bathurst-queen') - 24,
        d = W.way.near('bathurst-king') + 60,
        g = W.way.near('princes-gates') - 38;
      scene(m, W.way.at(q).pos, s => waiting(s, W.at(q)));
      scene(m, W.way.at(d).pos, s => works(s, W, d));
      scene(m, W.way.at(g).pos, s => marshals(s, W, g));
    }
    // a 511 runs ahead of you all the way down Bathurst, with something scarlet in its window
    const rail = m.course(['bathurst-college', 'bathurst-fort-york'], { rails: true }),
      T = tram(m, {
        course: rail,
        stops: [{ s: rail.length - 10, id: 'fort-york' }],
        from: 150,
        hold: 3,
        pace: 7.4,
        sign: 7,
        route: '511',
        seed: 5,
      }),
      wear = aboard(m, T.actor);
    m.onUpdate(wear);
    clearway(m, T.actor);
    m.clock.limit = limit;
    m.clock.failText = 'The judges have seen the band. Without a queen';
    m.clock.show = t => `Judges ${mmss(Math.max(0, limit - t))}`;
    m.onUpdate(dt => {
      if (!running()) return;
      if (Math.abs(p.speed) * 3.6 > 45 && (blown += dt) > 0.28) {
        blown = 0;
        H.strip((flip = -flip), 1);
      }
      if (F.value < FEWEST && !bald) {
        bald = true;
        H.strip(1, 12);
        H.strip(-1, 12);
        mishap(
          m,
          [
            {
              t: 2.2,
              local: true,
              from: { pos: [2.5, 1.35, -3.6], target: [0.2, 1.05, 0.1], fov: 40 },
              to: { pos: [3.1, 1.5, -3], target: [0.2, 1.05, 0.2], fov: 40 },
            },
          ],
          2.2,
          'Half of it is on Bathurst Street',
        );
      }
    });

    m.cue('start');
    m.cue('+7 s', { after: 7 });
    m.cue('Queen', { near: 'bathurst-queen', r: 80 });
    m.cue('red lanes', { on: 'red-lane' });
    m.cue('over 45', { on: 'over' });
    m.cue('Fort York', { near: 'bathurst-fort-york', r: 110 });
    await m.stage('Under 45. Mind the width.', () =>
      m.drive(beyond(W.way, 'bathurst-fort-york'), { via: ['bathurst-queen', 'bathurst-fort-york'] }),
    );
    await m.stage('Under 45. Mind the width.', () => {
      if (!m.fresh) F.value = Math.max(F.value, 65);
      return stopAt(m, W.way, 0, ['fort-york-fleet', 'fleet', 'strachan-princes'], 'Stop at the band');
    });
    const n = Math.round((100 - F.value) * 2.4);
    m.finish({
      score: F.value,
      cap: m.clock.t + m.clock.penalty > PAR * m.pace ? 'silver' : undefined,
      lines: [['Left on Bathurst Street', n ? `${n} feathers` : 'nothing']],
    });
    await m.until(() => queen.value !== null);
    await reunion(m, W.end, H);
  },
};

export default M11;
