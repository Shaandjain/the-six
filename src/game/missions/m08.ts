/** M08 GREEN BIN. A passenger who is asleep: the speed band is his bed, the circle on the minimap is as far as the law
 *  lets him go, and at the end he does what the city says he cannot. */
import type { MissionDef, MissionRun } from '../api';
import { clamp, damp, lerp, quat, smoothstep, v3, type Vec3 } from '../../core/math';
import { gauge, type Gauge } from './parts';
import {
  above,
  act,
  beyond,
  circle,
  closing,
  copies,
  critter,
  film,
  frameOf,
  lamp,
  lathe,
  limb,
  mishap,
  of,
  onCar,
  patch,
  pillow,
  rgb,
  scene,
  shots,
  spline,
  stopAt,
  things,
  tube,
  wave,
  type Critter,
} from './parts_b';
import { board, dress, street, type Frame, type Owner } from './parts_world';
import { mmss } from './run_cost';
import { seeded } from './run_math';
import { dossier } from './run_talk';

const LAW = 1000,
  NAP = 390,
  GREEN = 0x326a40,
  DARK = 0x234c2f;

/** where the car stops: a few lengths before the park gate, because across from the gate itself there is a crossing and
 *  no sidewalk for the carts */
const BEFORE = 16,
  gate = (m: MissionRun): Frame => {
    const way = m.course('M08'),
      z = way.at(way.length - BEFORE);
    return street(m, z.pos, z.yaw);
  };

/** the carts stand on the other sidewalk, this far from the middle of the street and this far ahead of the car */
const row = (f: Frame) => -(f.width / 2 + 0.95),
  AHEAD = 5;

// ---------------------------------------------------------------- the bin that raccoons cannot open
export interface Bin {
  pos: Vec3;
  yaw: number;
  /** a point in its frame: x right, y up, front at -z */
  at(x: number, y: number, z: number): Vec3;
  /** lid and dial, 0 shut .. 1 */
  set(open: number, turn: number): void;
}

export function greenBin(m: Owner, pos: Vec3, yaw: number): Bin {
  const q0 = quat.fromYaw(yaw),
    at = (x: number, y: number, z: number) => v3.add(pos, quat.rot(q0, [x, y, z])),
    mat = of('plain', 0.52),
    hinge = at(0, 0.875, 0.235);
  things(
    m,
    'green-cart',
    b => {
      for (let k = 0; k < 4; k++)
        patch(
          b,
          6,
          8,
          (u, v) => {
            const a = (k * Math.PI) / 2,
              t = 0.82 + 0.18 * v,
              hx = 0.225 * t,
              hz = 0.25 * t,
              X = (u * 2 - 1) * (k % 2 ? hz : hx),
              Z = (k % 2 ? hx : hz) + 0.006 * Math.cos(u * Math.PI * 2 - Math.PI);
            return [X * Math.cos(a) + Z * Math.sin(a), 0.07 + v * 0.79, Z * Math.cos(a) - X * Math.sin(a)];
          },
          { mat, color: (_, v) => rgb(GREEN, 0.55 + 0.45 * v) },
        );
      b.box([0, 0.85, 0], [0.24, 0.022, 0.265], mat, rgb(GREEN));
      b.box([0, 0.5, -0.232], [0.13, 0.11, 0.004], mat, rgb(DARK));
      b.box([0, 0.075, 0], [0.18, 0.012, 0.2], mat, rgb(DARK, 0.5));
      b.box([0, 0.86, 0.285], [0.17, 0.018, 0.018], mat, rgb(DARK));
      for (const s of [-1, 1])
        tube(
          b,
          [
            [s * 0.2 - 0.03, 0.1, 0.2, 0],
            [s * 0.2 - 0.026, 0.1, 0.2, 0.085],
            [s * 0.2 - 0.02, 0.1, 0.2, 0.1],
            [s * 0.2 + 0.02, 0.1, 0.2, 0.1],
            [s * 0.2 + 0.026, 0.1, 0.2, 0.085],
            [s * 0.2 + 0.03, 0.1, 0.2, 0],
          ],
          { mat: of('plain', 0.75), color: rgb(0x141414), seg: 18, steps: 15 },
        );
    },
    [{ pos, yaw }],
    [0.24, 0.45, 0.27],
  );
  const lid = copies(m, 'green-cart-lid', 1, b => {
    pillow(b, [0, 0.03, -0.24], [0.245, 0.032, 0.265], 0.02, 0.03, { mat, color: rgb(GREEN) });
    b.box([0, 0.002, -0.512], [0.09, 0.024, 0.012], mat, rgb(DARK));
  });
  const dial = copies(m, 'green-cart-dial', 1, b => {
    lathe(
      b,
      [0, 0, 0],
      [
        [0, 0.056],
        [0.02, 0.052],
        [0.0205, 0],
      ],
      { mat: of('plain', 0.45), color: rgb(0x1f2320) },
    );
    b.box([0, 0.028, 0], [0.047, 0.011, 0.01], of('plain', 0.45), rgb(0x343a35));
  });
  // the city's instructions, on the front
  board(m, {
    pos: at(0, 0.66, -0.252),
    yaw: yaw + Math.PI,
    w: 0.22,
    h: 0.11,
    draw(c, W, H) {
      c.fillStyle = '#e9ede4';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#2c5a2c';
      c.textAlign = 'center';
      c.font = `bold ${H * 0.36}px Helvetica, Arial, sans-serif`;
      c.fillText('ORGANICS', W / 2, H * 0.46, W * 0.9);
      c.font = `${H * 0.2}px Helvetica, Arial, sans-serif`;
      c.fillText('Turn dial to open', W / 2, H * 0.8, W * 0.9);
    },
  });
  const B: Bin = {
    pos,
    yaw,
    at,
    set(open, turn) {
      const q = quat.mul(q0, quat.axis([1, 0, 0], clamp(open) * 1.9));
      lid.put(0, hinge, q);
      dial.put(0, v3.add(hinge, quat.rot(q, [0, 0.081, -0.4])), quat.mul(q, quat.fromYaw(turn * 1.57)));
    },
  };
  B.set(0, 0);
  return B;
}

const STEP = 0.29;

/** Collection day on the shop side of Queen: a row of carts, one of them with a milk crate in front of it. */
export function curbside(m: Owner, f: Frame): Bin {
  const x = row(f),
    yaw = f.yaw - Math.PI / 2,
    bin = greenBin(m, f.put(x, AHEAD), yaw);
  things(
    m,
    'milk-crate',
    b => {
      // upside down, the grid of its floor on top
      const mat = of('plain', 0.5),
        c = rgb(0x2b57a5),
        W = 0.165,
        H = STEP / 2,
        w = 0.007;
      for (const y of [0.012, H, STEP - 0.012])
        for (const s of [-1, 1]) {
          b.box([0, y, s * W], [W, 0.012, w], mat, c);
          b.box([s * W, y, 0], [w, 0.012, W], mat, c);
        }
      for (let i = -2; i <= 2; i++) {
        const t = (i / 2) * W;
        for (const s of [-1, 1]) {
          b.box([t, H, s * W], [0.012, H, w], mat, c);
          b.box([s * W, H, t], [w, H, 0.012], mat, c);
        }
        b.box([t, STEP - 0.006, 0], [0.01, 0.006, W], mat, c);
        b.box([0, STEP - 0.006, t], [W, 0.006, 0.01], mat, c);
      }
    },
    [{ pos: bin.at(0, 0, -0.47), yaw: yaw + 0.12 }],
  );
  dress(m, [
    { type: 'bin_res', pos: f.put(x, AHEAD + 2.5), yaw },
    { type: 'bin_res', pos: f.put(x - 0.05, AHEAD + 3.3), yaw: yaw + 0.15 },
    { type: 'bags', pos: f.put(x + 0.1, AHEAD + 4.4), yaw },
    { type: 'bin_res', pos: f.put(x, AHEAD + 5.6), yaw: yaw - 0.1 },
  ]);
  lamp(m, above(f, x + 1.1, AHEAD - 1.3, 3.4), 85, [1, 0.8, 0.56], 12);
  lamp(m, above(f, 0, AHEAD - 2, 7.5), 700, [1, 0.82, 0.6], 26);
  return bin; // a shop window and the lamp over the street
}

// ---------------------------------------------------------------- the passenger
interface Bed {
  /** he has got up */
  free: boolean;
}

/** What shows of him while he sleeps under the hood: his tail in the right outlet and breakfast beside it, a hand in
 *  the left one when the draught gets up, and the rest of him when he has had enough. */
function sleeper(m: MissionRun, calm: Gauge, him: Critter): Bed {
  const p = m.ctx.player,
    bed: Bed = { free: false },
    tail = limb(m, 'tail'),
    arm = limb(m, 'arm'),
    pitch = (a: number) => quat.axis([1, 0, 0], a);
  let t = 0,
    hand = 0,
    up = 0;
  const bagel = copies(m, 'half-bagel', 1, b => {
    // baked brown on top, paler below, sesame, and the two ends where he stopped
    const r = seeded(8);
    tube(
      b,
      Array.from({ length: 11 }, (_, i) => [
        Math.cos((i / 10) * Math.PI) * 0.037,
        0.016,
        Math.sin((i / 10) * Math.PI) * 0.037,
        i % 10 ? 0.019 : 0,
      ]),
      {
        mat: of('plain', 0.5),
        color: (u, v) => {
          const up = Math.cos(u * 6.283);
          return rgb(v < 0.07 || v > 0.93 ? 0xe2cda0 : up > 0.1 ? 0x8e4a18 : up > -0.55 ? 0xa86226 : 0xc4934f);
        },
        flat: 0.85,
        seg: 18,
        steps: 48,
      },
    );
    for (let i = 0; i < 46; i++) {
      const a = (0.1 + 0.8 * r()) * Math.PI,
        u = (r() - 0.5) * 1.9,
        R = 0.037 + Math.sin(u) * 0.0192,
        c: Vec3 = [Math.cos(a) * R, 0.016 + Math.cos(u) * 0.0165, Math.sin(a) * R],
        q = quat.mul(quat.axis([Math.sin(a), 0, -Math.cos(a)], u), quat.fromYaw(r() * 3.1));
      patch(
        b,
        6,
        4,
        (s, t) => {
          const w = -s * 2 * Math.PI,
            k = Math.sin(t * Math.PI);
          return v3.add(
            c,
            quat.rot(q, [Math.cos(w) * k * 0.0011, -Math.cos(t * Math.PI) * 0.0008, Math.sin(w) * k * 0.0021]),
          );
        },
        { mat: of('plain', 0.55), color: rgb(0xe9d9b0) },
      );
    }
  });
  m.onUpdate(dt => {
    t += dt;
    const kmh = Math.abs(p.speed) * 3.6,
      wind = clamp(kmh / 90),
      q = p.quat;
    hand = damp(hand, !bed.free && kmh > 60 ? 1 : 0, 5, dt);
    up = damp(up, !bed.free && calm.value < 30 ? 1 : 0, 3, dt);
    bagel.put(0, onCar(m, 0.37, 0.745, -1.52), quat.mul(q, quat.mul(pitch(-0.27), quat.fromYaw(0.6))), 1.25);
    tail.put(
      onCar(m, 0.27, 0.735, -1.62),
      quat.mul(q, quat.mul(quat.fromYaw(Math.sin(t * 1.1) * 0.12 + Math.sin(t * 11) * 0.1 * wind), pitch(-0.62))),
      { tail: 0.1 + 0.3 * wind },
      bed.free,
    );
    arm.put(
      onCar(m, -0.27, lerp(0.56, 0.74, hand), -1.6),
      quat.mul(q, pitch(-2.35 + 0.3 * Math.sin(t * 5))),
      { busy: 0.35 },
      hand < 0.05 || up > 0.3,
    );
    if (bed.free) return;
    him.shown = up > 0.04;
    if (!him.shown) return; // head and shoulders out of the outlet, looking at whoever drives like this
    Object.assign(him.pose, {
      rear: 1,
      stride: 0,
      look: Math.sin(t * 0.9) * 0.5,
      nod: 0.15 + 0.1 * Math.sin(t * 1.7),
      reach: 0.25,
    });
    him.pos = onCar(m, -0.27, lerp(0.06, 0.37, up), -1.66);
    him.show(quat.mul(q, quat.fromYaw(Math.PI - 0.15)));
  });
  return bed;
}

/** The bad end: out through the vent, over the windshield with a souvenir, along the roof and off the wing. */
const WAY = [
  [0.3, 0.45, -1.7],
  [0.28, 0.78, -1.45],
  [0.2, 0.95, -0.95],
  [0.1, 1.27, -0.15],
  [0, 1.3, 0.5],
  [0, 1.15, 1.3],
  [0.3, 1.27, 1.95],
  [0.9, 0.1, 3.2],
];

function leaves(m: MissionRun, him: Critter, bed: Bed) {
  const { ctx } = m,
    p = ctx.player,
    P = him.pose,
    wiper = copies(m, 'wiper', 1, b => {
      b.box([0, 0, 0], [0.25, 0.006, 0.009], of('plain', 0.5), rgb(0x16181a));
      b.box([0, -0.01, 0], [0.25, 0.006, 0.002], of('plain', 0.8), rgb(0x0c0c0c));
      b.box([0, 0.012, 0], [0.05, 0.008, 0.012], of('plain', 0.4), rgb(0x2a2d30));
    });
  let loud = false;
  bed.free = him.shown = true;
  ctx.audio.play('raccoon');
  mishap(
    m,
    [
      {
        t: 2.6,
        local: true,
        from: { pos: [-2.4, 1.35, -4.3], target: [0.1, 0.95, -1], fov: 38 },
        to: { pos: [-3, 1.5, -3.6], target: [0.1, 1.1, 0.9], fov: 42 },
      },
    ],
    2.7,
    'He left through the vent and took a wiper',
    (t, dt) => {
      const u = clamp((t - 0.25) / 2.3),
        a = spline(WAY, u) as Vec3,
        d = v3.norm(v3.sub(spline(WAY, Math.min(1, u + 0.015)) as Vec3, spline(WAY, Math.max(0, u - 0.015)) as Vec3)),
        q = quat.mul(p.quat, frameOf(v3.norm([-d[0] * d[1], 1 - d[1] * d[1], -d[2] * d[1]]), v3.scale(d, -1)));
      P.step += dt * 24;
      P.stride = 1;
      P.rear = 0;
      P.nod = 0.2;
      him.pos = onCar(m, a[0], a[1], a[2]);
      him.show(q);
      wiper.put(0, v3.add(him.pos, quat.rot(q, [0, 0.25, -0.37])), q, 1, { hidden: u < 0.34 });
      if (u > 0.34 && !loud) {
        loud = true;
        ctx.audio.play('metal', { gain: 0.6 });
      }
    },
  );
}

// ---------------------------------------------------------------- the closing scene
async function release(m: MissionRun, f: Frame, bin: Bin, him: Critter) {
  const { ctx } = m,
    p = ctx.player,
    P = him.pose,
    E = closing(m),
    x = row(f),
    into = bin.yaw + Math.PI;
  let said = false;
  void m.cue('arrive').then(
    () => (said = true),
    () => {},
  );
  const go = (to: Vec3, speed: number) =>
      act(m, dt => {
        const left = him.walk(to, speed, dt);
        him.show();
        return E.skip || left < 0.06;
      }),
    take = (s: number, f: (t: number) => void) => {
      let t = 0;
      return act(m, dt => {
        t = Math.min(1, t + dt / s);
        f(t);
        him.show();
        return E.skip || t >= 1;
      });
    };
  const hop = (to: Vec3, s: number, up: number) => {
    const a = him.pos,
      y = Math.atan2(a[0] - to[0], a[2] - to[2]);
    return take(s, t => {
      him.pos = [lerp(a[0], to[0], t), lerp(a[1], to[1], t) + up * Math.sin(Math.PI * t), lerp(a[2], to[2], t)];
      him.yaw = y;
      P.stride = 1;
    });
  };
  // 1. out of the hood, a look at the neighbourhood
  him.shown = true;
  Object.assign(P, { rear: 0.9, stride: 0, look: 0, nod: 0.1, reach: 0, busy: 0, tail: 0.2 });
  him.yaw = p.yaw + 0.5;
  ctx.traffic.clearAround(f.put(0, 3), 45);
  film(m, [
    {
      t: 2.7,
      local: true,
      from: { pos: [-2, 1.25, -3.5], target: [-0.1, 0.94, -1.55], fov: 30 },
      to: { pos: [-2.4, 1.2, -3.1], target: [-0.4, 0.9, -1.55], fov: 30 },
    },
  ]);
  await take(0.9, t => {
    him.pos = onCar(m, -0.28, lerp(0.3, 0.75, smoothstep(0, 0.8, t)), -1.62);
    P.rear = lerp(0.9, 0.15, smoothstep(0.5, 1, t));
  });
  await take(1, t => {
    P.look = Math.sin(t * 6.28) * 0.95;
    P.rear = 0.15 * (1 - t);
  });
  P.look = 0;
  await go(onCar(m, -0.72, 0.79, -1.5), 1.1);
  const land = onCar(m, -1.6, 0, -1.9);
  await hop([land[0], ctx.city.ground(land[0], land[2], p.pos[1]).y, land[2]], 0.36, 0.12);
  ctx.audio.play('soft', { pos: him.pos, gain: 0.4 });
  // 2. across the street, seen from between the carts, with one look back at the car
  ctx.traffic.clearAround(f.put(0, 3), 45);
  film(m, [
    {
      t: 5.5,
      from: { pos: above(f, x - 1.7, AHEAD - 2.3, 0.52), target: above(f, 1.2, 0.8, 0.45), fov: 38 },
      to: { pos: above(f, x - 1.6, AHEAD - 2.1, 0.5), target: above(f, -2, 2.4, 0.35), fov: 38 },
    },
  ]);
  await go(f.put(-0.7, 2.4), 4.2);
  await take(0.8, t => {
    P.stride = Math.max(0, 1 - t * 5);
    P.look = 1.35 * Math.sin(Math.PI * t);
  });
  P.look = 0;
  await go(bin.at(-0.12, 0, -1.25), 4.2);
  // 3. at the bin: up on the crate, both hands on the dial
  film(m, [
    {
      t: 9,
      from: { pos: above(f, x + 0.95, AHEAD - 2.2, 0.88), target: bin.at(0, 0.72, -0.3), fov: 32 },
      to: { pos: above(f, x + 0.8, AHEAD - 1.95, 0.95), target: bin.at(0, 0.8, -0.2), fov: 30 },
    },
  ]);
  await hop(bin.at(0, STEP, -0.33), 0.38, 0.12);
  him.yaw = into;
  await take(0.5, t => {
    P.stride = 0;
    P.rear = smoothstep(0, 1, t);
    P.reach = 0.75 * t;
    P.nod = -0.1 * t;
  });
  P.busy = 1;
  let t = 0;
  await act(m, dt => {
    t += dt;
    bin.set(0, 0.5 - 0.5 * Math.cos(t * 4.2));
    P.look = 0.2 * Math.sin(t * 2.3);
    him.show();
    return E.skip || (said && t > 0.7);
  });
  // 4. it is open, and so is he
  ctx.audio.play('wood', { pos: bin.pos, gain: 0.6 });
  P.busy = 0.2;
  P.look = 0;
  let told: Promise<void> | null = null;
  await take(0.75, t => {
    bin.set(smoothstep(0, 1, t), 1);
    P.reach = lerp(0.75, 1, t);
    P.nod = 0.25 * t;
    if (t > 0.6) told ??= m.cue('end');
  });
  told ??= m.cue('end');
  ctx.audio.play('raccoon', { pos: bin.pos, gain: 0.7 });
  const q0 = quat.fromYaw(into),
    dive = (t: number) => {
      // over the rim, then head first; the tail stays outside
      const up = smoothstep(0, 0.4, t),
        tip = smoothstep(0.25, 0.8, t),
        a = -1.75 * tip,
        q = quat.mul(q0, quat.axis([1, 0, 0], a)),
        c = v3.lerp(v3.lerp(bin.at(0, STEP + 0.3, -0.36), bin.at(0, 0.95, -0.27), up), bin.at(0, 0.83, 0.02), tip);
      P.rear = 1 - up;
      P.reach = 1 - 0.6 * tip;
      P.nod = 0.25 + 0.4 * tip;
      P.tail = lerp(0.2, 0.75, tip);
      him.pos = v3.sub(c, quat.rot(q, [0, 0.24, 0.02]));
      him.show(q);
    };
  let s = 0;
  await act(m, dt => {
    s += dt;
    dive(Math.min(1, s / 1.15));
    P.stride = 0.5;
    P.step += dt * 9;
    return E.skip || s > 3.4;
  });
  await told;
}

const M08: MissionDef = {
  ...dossier('M08'),
  // what sleeps in the hood, then the lock on the other end of the way
  intro(m) {
    const f = gate(m),
      x = row(f);
    return shots(m, [
      {
        t: 2,
        local: true,
        from: { pos: [1.55, 1.3, -3.1], target: [0.26, 0.77, -1.45], fov: 25 },
        to: { pos: [1.2, 1.2, -2.85], target: [0.27, 0.77, -1.45], fov: 25 },
      },
      {
        t: 2,
        from: { pos: above(f, x + 1.7, AHEAD - 1.3, 1.25), target: above(f, x, AHEAD, 0.8), fov: 36 },
        to: { pos: above(f, x + 1.3, AHEAD - 1.05, 1.2), target: above(f, x, AHEAD, 0.85), fov: 33 },
      },
    ]);
  },
  async run(m) {
    const { ctx } = m,
      p = ctx.player,
      f = gate(m),
      home = m.at('home').pos,
      limit = NAP * m.pace,
      running = () => m.clock.running,
      him = critter(m),
      calm = gauge(m, {
        label: 'Calm',
        start: 70,
        lo: 40,
        hi: 60,
        warn: 35,
        rate: v => (v > 60 ? -8 : v < 40 ? -4 : 3) / m.pace,
      }),
      bed = sleeper(m, calm, him);
    wave(m);
    const corner = scene(m, f.put(row(f), AHEAD), s => curbside(s, f), true);
    // a small test city stretches the way, so the law has to stretch too
    circle(m, home, Math.max(LAW, v3.dist(home, f.pos) * 1.15));
    m.clock.limit = limit;
    m.clock.failText = 'He woke up by himself';
    m.clock.show = t => `Nap ${mmss(Math.max(0, limit - t))}`;
    const startle = (n: number, why: string) => {
      calm.value = Math.max(0, calm.value - n);
      ctx.hud.toast(why, `−${n} calm`, 2);
      ctx.audio.play('raccoon', { gain: 0.8 });
    };
    m.on({ on: 'horn', nth: 0, when: running }, () => startle(15, 'He heard that'));
    m.on({ on: 'near-miss', nth: 0, when: running }, () => startle(10, 'He felt that go by'));
    m.on({ on: 'collision', nth: 0, when: running }, e => {
      if (e.speed > 2.5) startle(15, 'He rolled over');
    });
    m.on({ on: 'over', nth: 0 }, () => ctx.audio.play('raccoon', { gain: 0.45 }));
    let gone = false;
    m.onUpdate(() => {
      if (!gone && calm.value <= 0 && running()) {
        gone = true;
        leaves(m, him, bed);
      }
    });
    if (m.fresh) {
      let on = true;
      const off = ctx.fx.steam(onCar(m, 0.1, 0.8, -1.5), 0.5),
        end = () => {
          if (on) {
            on = false;
            off();
          }
        };
      m.cleanup(end);
      m.onUpdate(() => {
        if (Math.abs(p.speed) > 1) end();
      });
    }

    m.cue('start');
    m.cue('+8 s', { after: 8 });
    m.cue('+14 s', { after: 14 });
    m.cue('dashcam', { after: 24 });
    m.cue('over 60', { on: 'over' });
    m.cue('under 40', { on: 'under', when: () => m.clock.t > 16 });
    m.cue('Queen W', { near: 'bathurst-queen', r: 70 });
    await m.stage("40 to 60. It's sleeping.", () =>
      m.drive(beyond(m.course('M08'), 'bremner-spadina'), {
        via: ['lake-shore-harbour', 'lake-shore-rees', 'rees-bremner', 'bremner-spadina'],
      }),
    );
    await m.stage('Release it inside the circle', () => {
      if (!m.fresh) calm.value = Math.max(calm.value, 35);
      return stopAt(
        m,
        m.course('M08'),
        BEFORE,
        ['spadina-richmond', 'richmond-bathurst', 'bathurst-queen'],
        'Stop at the park gate',
      );
    });
    bed.free = true;
    m.finish({ score: calm.value, lines: [['Belongings', 'half a bagel']] });
    await m.until(() => !!corner.value);
    await release(m, f, corner.value!, him);
  },
};

export default M08;
