/** M10 CHESTERFIELD. A loveseat on the wing: it hangs on two straps, the straps hang on how you drive, and the freight
 *  elevator belongs to the Hendersons at four. */
import type { MissionDef, MissionRun } from '../api';
import { clamp, damp, lerp, quat, v3, type Quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import {
  above,
  along,
  beyond,
  carton,
  closing,
  copies,
  facing,
  film,
  lamp,
  lathe,
  mishap,
  of,
  onCar,
  parked,
  pillow,
  rails,
  raise,
  reads,
  rgb,
  scene,
  seat,
  sheet,
  shots,
  side,
  stopAt,
  table,
  things,
  tube,
  wave,
  type Skin,
} from './parts_b';
import { comfort } from './parts';
import { board, dress, person, street, type Frame, type Owner } from './parts_world';
import { carG, seeded } from './run_math';
import { dossier } from './run_talk';

/** The dossier starts at 3:52:30. That is enough in an empty city, but not behind the 505 with its doors open. */
const START = 3 * 3600 + 51 * 60 + 30,
  CALL = 3 * 3600 + 57 * 60,
  LIMIT = 510,
  LOSS = 12,
  CINCH = 35;

/** The car stops short of the corner at Cherry, and the lobby door is a few metres further on, so that the car hides
 *  neither the couch nor eleven Hendersons. */
const CORNER = 26,
  DOOR = 4,
  door = (m: MissionRun) => {
    const W = along(m, 'M10');
    return { W, f: W.at(W.way.length - CORNER) };
  };

// ---------------------------------------------------------------- the couch, 1.6 m wide, front at -z
const CLOTH = 0xd2c19c;

function loveseat(b: MeshBuilder) {
  const mat = of('floral', 0.88, 0.35),
    color = rgb(CLOTH),
    low = (_: number, v: number) => rgb(CLOTH, 0.5 + 0.5 * v),
    wood = { mat: of('plain', 0.38), color: rgb(0x3d2516), seg: 14 },
    seam: Skin = { mat: of('cloth', 0.8, 0.2), color: rgb(0x8d6a4a) },
    tilt = quat.axis([1, 0, 0], 0.13);
  pillow(b, [0, 0.21, 0.02], [0.67, 0.115, 0.37], 0.035, 0.008, { mat, color: low, n: 8 });
  for (const s of [-1, 1])
    pillow(b, [s * 0.3, 0.385, -0.065], [0.295, 0.075, 0.315], 0.055, 0.035, { mat, color, n: 8 });
  pillow(b, [0, 0.62, 0.27], [0.65, 0.27, 0.1], 0.095, 0.035, { mat, color, n: 12, q: tilt });
  for (let i = 0; i < 9; i++) {
    const x = -0.48 + i * 0.12,
      y = i % 2 ? 0.56 : 0.69;
    pillow(
      b,
      v3.add([0, 0.62, 0.27], quat.rot(tilt, [x, y - 0.62, -0.133 + Math.abs(x) * 0.03])),
      [0.014, 0.014, 0.008],
      0.0075,
      0,
      { ...seam, n: 2 },
    );
  } // buttons in two rows
  for (const s of [-1, 1]) {
    pillow(b, [s * 0.725, 0.3, 0], [0.065, 0.21, 0.37], 0.035, 0.004, { mat, color: low, n: 6 });
    tube(
      b,
      [
        [s * 0.745, 0.545, -0.395, 0],
        [s * 0.745, 0.545, -0.39, 0.08],
        [s * 0.745, 0.545, -0.37, 0.1],
        [s * 0.745, 0.545, 0, 0.1],
        [s * 0.745, 0.55, 0.33, 0.1],
        [s * 0.745, 0.55, 0.36, 0.08],
        [s * 0.745, 0.55, 0.365, 0],
      ],
      { mat, color, seg: 22, steps: 30 },
    );
    tube(
      b,
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * 2 * Math.PI;
        return [s * 0.745 + Math.cos(a) * 0.084, 0.545 + Math.sin(a) * 0.084, -0.387, 0.005];
      }),
      { ...seam, seg: 6, steps: 36, hint: [0, 0, 1] },
    );
    for (const z of [-0.3, 0.3])
      lathe(
        b,
        [s * 0.66, 0, z],
        [
          [0, 0.015],
          [0.02, 0.02],
          [0.05, 0.029],
          [0.097, 0.036],
        ],
        wood,
      );
  }
  tube(
    b,
    [
      [-0.66, 0.107, -0.352, 0.006],
      [0, 0.107, -0.36, 0.006],
      [0.66, 0.107, -0.352, 0.006],
    ],
    { ...seam, seg: 6, steps: 8 },
  );
  pillow(b, [0.43, 0.6, 0.07], [0.17, 0.165, 0.045], 0.04, 0.05, {
    mat: of('cloth', 0.9, 0.3),
    color: rgb(0x8e3427),
    n: 6,
    q: quat.mul(quat.axis([1, 0, 0], 0.3), quat.axis([0, 0, 1], 0.25)),
  });
}

const WEB = 0xd9651f;

/** two orange straps over arms and seat, a ratchet on each, and a moving blanket hung over the wing like a towel over a
 *  rail */
function straps(b: MeshBuilder) {
  for (const z of [-0.2, 0.13]) {
    tube(
      b,
      [
        [-0.82, -0.09, z],
        [-0.835, 0.25, z],
        [-0.85, 0.5, z],
        [-0.745, 0.655, z],
        [-0.62, 0.52, z],
        [-0.5, 0.475, z],
        [0, 0.462, z],
        [0.5, 0.475, z],
        [0.62, 0.52, z],
        [0.745, 0.655, z],
        [0.85, 0.5, z],
        [0.835, 0.25, z],
        [0.82, -0.09, z],
      ].map(p => [...p, 0.003]),
      { mat: of('strap', 0.62), color: rgb(WEB), seg: 8, steps: 60, flat: 8, hint: [0, 0, 1] },
    );
    b.box([-0.848, 0.2, z], [0.011, 0.055, 0.032], of('plain', 0.35, 0.9), rgb(0xa9acae));
    b.box([-0.862, 0.235, z], [0.006, 0.05, 0.02], of('plain', 0.35, 0.9), rgb(0x55595c));
  }
  sheet(
    b,
    30,
    20,
    (u, v) => {
      const x = (u * 2 - 1) * 0.86,
        s = (1 - v * 2) * 0.43,
        d = Math.max(0, Math.abs(s) - 0.24);
      return [
        x,
        0.09 - d * 0.97,
        Math.sign(s) * (Math.min(Math.abs(s), 0.24) + d * (0.22 + 0.16 * Math.sin(x * 19 + s * 5))),
      ];
    },
    {
      mat: of('cloth', 0.95, 0.2),
      color: (u, v) => rgb(Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1)) > 0.94 ? 0x8f9aa8 : 0x31456b),
    },
  );
}

const ribbon = (b: MeshBuilder) =>
  tube(
    b,
    [
      [0, 0, 0, 0.003],
      [0, -0.02, 0.16, 0.003],
      [0, 0.01, 0.34, 0.003],
      [0, -0.03, 0.55, 0.003],
    ],
    { mat: of('strap', 0.62), color: rgb(WEB), seg: 8, steps: 16, flat: 8 },
  );

interface Load {
  /** 0..100 */
  strap: number;
  /** on the car, in the air, or standing somewhere */
  on: 'car' | 'air' | 'street';
  stand(pos: Vec3, yaw: number): void;
  leave(): void;
}

/** Rides on the wing with its back to the wind and a pair of feet on either side of it. The softer the straps, the more
 *  it leans, slides and tries to fly. */
function load(m: MissionRun): Load {
  const p = m.ctx.player,
    sofa = copies(m, 'loveseat', 1, loveseat),
    web = copies(m, 'loveseat-straps', 1, straps),
    ends = copies(m, 'strap-end', 2, ribbon),
    flap = (p as { driver?: { drsManual: boolean } }).driver;
  let t = 0,
    roll = 0,
    rate = 0,
    pitch = 0,
    slip = 0,
    pos: Vec3 = [0, 0, 0],
    q: Quat = quat.identity(),
    vel: Vec3 = [0, 0, 0],
    spin = 0;
  const L: Load = {
    strap: 100,
    on: 'car',
    stand(at, yaw) {
      L.on = 'street';
      pos = at;
      q = quat.fromYaw(yaw);
      sofa.put(0, pos, q);
      web.hide(0);
      ends.hide(0);
      ends.hide(1);
    },
    leave() {
      L.on = 'air';
      vel = v3.add(v3.scale(p.vel, 0.6), [0, 2.2, 0]);
      web.hide(0);
    },
  };
  m.use({
    update(dt) {
      t += dt;
      if (flap?.drsManual) {
        flap.drsManual = false;
        m.ctx.hud.toast('DRS locked', 'There is a couch on it', 2);
      } // the flap is what it stands on
      if (L.on === 'air') {
        vel[1] -= 9.81 * dt;
        pos = v3.mad(pos, vel, dt);
        const y = m.ctx.city.ground(pos[0], pos[2], pos[1]).y + 0.1;
        if (pos[1] < y) {
          pos[1] = y;
          if (vel[1] < -1.5) m.ctx.audio.play('wood', { pos, gain: 1 });
          vel = [vel[0] * Math.exp(-2.4 * dt), Math.max(0, -vel[1] * 0.25), vel[2] * Math.exp(-2.4 * dt)];
          spin = damp(spin, 0, 5, dt);
        } else spin = damp(spin, 2.6, 6, dt);
        q = quat.norm(quat.mul(quat.mul(quat.fromYaw(spin * 0.5 * dt), q), quat.axis([1, 0, 0], -spin * dt)));
        sofa.put(0, pos, q);
        return;
      }
      if (L.on !== 'car') return;
      const loose = 1 - L.strap / 100,
        wind = clamp((Math.abs(p.speed) * 3.6 - 20) / 50),
        g = carG(p);
      rate += ((-g.right * (0.015 + 0.2 * loose) - roll) * lerp(170, 45, loose) - rate * lerp(18, 4, loose)) * dt;
      roll = clamp(roll + rate * dt, -0.25, 0.25);
      pitch = damp(pitch, loose * (0.17 * wind + 0.05 * g.along) + Math.sin(t * 21) * 0.014 * loose * wind, 9, dt);
      slip = damp(slip, loose * 0.2 * Math.sin(t * 0.35), 1.2, dt);
      q = quat.mul(
        p.quat,
        quat.mul(quat.fromYaw(Math.PI + slip), quat.mul(quat.axis([1, 0, 0], -pitch), quat.axis([0, 0, 1], roll))),
      );
      pos = onCar(m, slip * 0.5, 1.17 + 0.25 * pitch, 1.985);
      sofa.put(0, pos, q);
      web.put(0, pos, q);
      for (const s of [0, 1])
        ends.put(
          s,
          v3.add(pos, quat.rot(q, [-0.862, 0.17, s ? 0.13 : -0.2])),
          quat.mul(
            p.quat,
            quat.mul(
              quat.fromYaw((s ? 0.3 : -0.2) * (1 - wind) + Math.sin(t * (14 + s * 3)) * 0.35 * wind),
              quat.axis([1, 0, 0], lerp(1.35, 0.12 + 0.2 * Math.sin(t * 17 + s), wind)),
            ),
          ),
        );
    },
    save: () => L.strap,
    load: s => {
      L.strap = s;
      roll = rate = pitch = slip = 0;
    },
  });
  return L;
}

// ---------------------------------------------------------------- moving day
const lampstand = (b: MeshBuilder) => {
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0.14],
      [0.02, 0.135],
      [0.03, 0.014],
      [1.36, 0.012],
    ],
    { mat: of('plain', 0.35, 0.8), color: rgb(0x9a7b3e), seg: 16 },
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [1.28, 0.2],
      [1.56, 0.12],
      [1.561, 0.115],
    ],
    { mat: of('cloth', 0.9, 0.3), color: rgb(0xe3cf9e), seg: 24 },
  );
};

const mattress = (b: MeshBuilder) => {
  const q = quat.axis([1, 0, 0], 0.2);
  pillow(b, [0, 0.98, 0.18], [0.7, 0.98, 0.11], 0.07, 0.02, {
    mat: of('cloth', 0.9, 0.15),
    color: (u, v) => rgb((Math.floor(u * 24) + Math.floor(v * 32)) % 7 ? 0xdcd8cc : 0xb9c2cf),
    n: 14,
    q,
  });
};

/** cartons as people really pile them: not quite straight, the heavy ones at the bottom */
const pile = (n: number, seed: number) => (b: MeshBuilder) => {
  const r = seeded(seed),
    top = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const k = i % 3,
      h: Vec3 = [0.2 + r() * 0.07, 0.13 + r() * 0.07, 0.18 + r() * 0.05];
    if (top[k] > 1) continue;
    carton(
      b,
      [(k - 1) * 0.53 + (r() - 0.5) * 0.06, top[k] + h[1], (r() - 0.5) * 0.08],
      h,
      [0xb08a5b, 0xa9824f, 0xbd9868][Math.floor(r() * 3)],
    );
    top[k] += 2 * h[1] + 0.003;
  }
};

/** Kensington, half past the last minute */
function porch(m: Owner, f: Frame) {
  const y = facing(f),
    k = f.width / 2;
  things(m, 'pile-9', pile(9, 5), [{ pos: side(f, 1.3, 2.7), yaw: y + 0.1 }], [0.8, 0.5, 0.25]);
  things(m, 'pile-5', pile(5, 11), [{ pos: side(f, 1.6, -2.8), yaw: y - 0.2 }]);
  things(m, 'mattress', mattress, [{ pos: side(f, 2.3, 4.6), yaw: y }]);
  things(m, 'lampstand', lampstand, [{ pos: side(f, 1.25, 1.55), yaw: 0 }]);
  dress(m, [{ type: 'bags', pos: side(f, 1.1, -4.6), yaw: y }]);
  board(m, {
    pos: above(f, k + 1.02, 2.9, 0.34),
    yaw: reads(f) + 0.1,
    w: 0.42,
    h: 0.24,
    draw(c, W, H) {
      c.fillStyle = '#efe9da';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#1b1b1b';
      c.font = "9px 'Marker Felt', 'Chalkboard SE', cursive";
      c.fillText('KITCHEN', 3, 11);
      c.font = "5.5px 'Marker Felt', 'Chalkboard SE', cursive";
      c.fillText('(mostly spoons)', 3, 19);
    },
  });
  person(m, side(f, 0.75, 0.6), y - 0.3, { look: 'student', wave: true });
  person(m, side(f, 0.95, 1.5), y + 0.4, { look: 'tourist' });
}

/** a truck with its hazards on at the other curb, and half a household beside it */
function neighbours(m: Owner, f: Frame, seed: number, sameWay: boolean) {
  const x = -(f.width / 2),
    y = f.yaw - Math.PI / 2;
  parked(m, {
    kind: seed % 2 ? 'boxtruck' : 'cargovan',
    seed,
    pos: f.put(x + 1.35, 0),
    yaw: f.yaw + (sameWay ? 0 : Math.PI),
    hazards: true,
  });
  things(m, `pile-${6 + (seed % 2)}`, pile(6 + (seed % 2), seed * 7), [{ pos: f.put(x - 1.2, -5.2), yaw: y + 0.1 }]);
  things(m, 'lampstand', lampstand, [{ pos: f.put(x - 1.1, -6.6), yaw: 0 }]);
  if (seed % 2) things(m, 'mattress', mattress, [{ pos: f.put(x - 1.7, 1.5), yaw: y }]);
  person(m, f.put(x - 0.9, -4), f.yaw + 0.6, { look: 'worker' });
  person(m, f.put(x - 1.5, -3.4), f.yaw + 2.4, { look: seed % 2 ? 'student' : 'office' });
}

const BRONZE = 0x7a5630;

/** Dundas and McCaul: an elephant who has sat down, upholstered from trunk to foot and cast in bronze. Our own; it only
 *  shares the material with the real one. */
function elephant(b: MeshBuilder) {
  const mat = of('plain', 0.36, 0.92),
    mix = (t: number) => {
      const c = (s: number) => Math.round(lerp((BRONZE >> s) & 255, (0x4d5f50 >> s) & 255, t));
      return (c(16) << 16) | (c(8) << 8) | c(0);
    },
    color = (u: number, v: number) =>
      rgb(mix(clamp(0.3 - v * 0.5 + 0.18 * Math.sin(u * 21 + v * 13))), 0.72 + 0.28 * v),
    S = { mat, color },
    T = { ...S, seg: 22 };
  b.box([0, 0.05, -0.1], [1.75, 0.05, 2], of('paper', 0.9), rgb(0x8f8d88));
  pillow(b, [0, 0.55, 0.45], [1.02, 0.42, 0.85], 0.18, 0.07, { ...S, n: 10 });
  // a deep sofa stood on end
  pillow(b, [0, 1.62, 0.72], [0.86, 0.95, 0.48], 0.3, 0.14, { ...S, n: 12, q: quat.axis([1, 0, 0], 0.1) });
  for (let i = 0; i < 8; i++)
    for (const y of [1.15, 1.55, 1.95]) {
      const x = -0.52 + (i % 4) * 0.35 + (y === 1.55 ? 0.17 : 0);
      if (i < 4)
        pillow(b, [x, y, 0.1 + (y - 1.62) * 0.1 + x * x * 0.25], [0.035, 0.035, 0.02], 0.018, 0, { ...S, n: 2 });
    }
  for (const s of [-1, 1]) {
    tube(
      b,
      [
        [s * 0.72, 0.62, 0.5, 0.36],
        [s * 0.86, 0.56, -0.2, 0.36],
        [s * 0.94, 0.48, -0.85, 0.32],
        [s * 0.96, 0.44, -1.35, 0.31],
        [s * 0.96, 0.44, -1.46, 0.27],
        [s * 0.96, 0.44, -1.47, 0],
      ],
      { ...T, steps: 34 },
    );
    // legs straight out like a rolled arm, a round cushion for a sole
    pillow(b, [s * 0.96, 0.45, -1.5], [0.25, 0.25, 0.07], 0.06, 0.05, { ...S, n: 6 });
    tube(
      b,
      [
        [s * 0.66, 2.2, 0.55, 0.2],
        [s * 0.82, 1.85, 0.2, 0.25],
        [s * 0.86, 1.35, -0.25, 0.23],
        [s * 0.76, 1.02, -0.68, 0.21],
        [s * 0.7, 0.98, -0.95, 0.2],
        [s * 0.7, 0.98, -1.02, 0],
      ],
      { ...T, steps: 30 },
    );
    pillow(b, [s * 1.0, 3.02, 0.42], [0.52, 0.62, 0.075], 0.07, 0.1, {
      ...S,
      n: 8,
      q: quat.mul(quat.fromYaw(s * -0.42), quat.axis([0, 0, 1], s * 0.12)),
    }); // back cushions for ears
    tube(
      b,
      [
        [s * 0.27, 2.62, -0.42, 0.06],
        [s * 0.32, 2.36, -0.72, 0.055],
        [s * 0.3, 2.28, -0.98, 0.035],
        [s * 0.27, 2.3, -1.1, 0],
      ],
      { ...T, seg: 12, steps: 14 },
    );
    pillow(b, [s * 0.3, 3.0, -0.5], [0.05, 0.06, 0.03], 0.028, 0, { ...S, n: 2, color: rgb(0x2a1d10) });
  }
  pillow(b, [0, 2.95, 0.12], [0.55, 0.5, 0.55], 0.26, 0.1, { ...S, n: 10 });
  pillow(b, [0, 3.28, -0.18], [0.42, 0.2, 0.3], 0.16, 0.05, { ...S, n: 8 });
  const P: number[][] = [
    [0, 2.78, -0.35, 0.25],
    [0, 2.42, -0.78, 0.21],
    [0, 1.9, -1.02, 0.18],
    [0.02, 1.42, -1.12, 0.155],
    [0.12, 1.06, -1.3, 0.135],
    [0.3, 0.98, -1.55, 0.115],
    [0.46, 1.16, -1.7, 0.1],
    [0.5, 1.22, -1.71, 0],
  ];
  tube(b, P, { ...T, steps: 60 });
  for (let i = 1; i < 9; i++) {
    const t = i / 9.6,
      f = t * 7,
      a = Math.floor(f),
      e = f - a,
      c = P[a].map((v, k) => lerp(v, P[a + 1][k], e));
    pillow(b, [c[0], c[1], c[2]], [c[3] * 1.03, 0.022, c[3] * 1.03], 0.02, 0, {
      ...S,
      n: 6,
      q: quat.axis([1, 0, 0], lerp(-0.9, 0.9, t)),
    });
  } // seams around the bolsters
}

const HENDERSONS = [
  'grandpa',
  'grandma',
  'party',
  'office',
  'kid',
  'kid',
  'student',
  'worker',
  'kid',
  'tourist',
  'runner',
] as const;

function piano(b: MeshBuilder) {
  const black = of('plain', 0.18),
    wood = rgb(0x1c1210),
    steel = of('plain', 0.4, 0.8);
  b.box([0, 0.74, 0.1], [0.74, 0.6, 0.2], black, wood);
  b.box([0, 1.35, 0.09], [0.76, 0.016, 0.225], black, wood);
  b.box([0, 0.77, -0.24], [0.74, 0.03, 0.14], black, wood);
  b.box([0, 0.825, -0.25], [0.66, 0.012, 0.075], of('plain', 0.25), rgb(0xf1ede2));
  b.box([0, 0.93, -0.125], [0.7, 0.09, 0.01], black, wood);
  b.box([0, 1.13, -0.11], [0.5, 0.12, 0.008], black, rgb(0x2a1b16));
  for (let i = 0; i < 36; i++)
    if (![2, 6].includes(i % 7))
      b.box([-0.64 + i * 0.0366, 0.842, -0.225], [0.009, 0.008, 0.045], of('plain', 0.3), rgb(0x0c0c0c));
  for (const s of [-1, 1]) {
    b.box([s * 0.7, 0.45, -0.3], [0.04, 0.31, 0.04], black, wood);
    b.box([s * 0.7, 0.16, -0.1], [0.045, 0.03, 0.29], black, wood);
  }
  b.box([0, 0.12, 0], [0.62, 0.012, 0.24], of('bamboo', 0.7), rgb(0x9b7b4e));
  for (const x of [-0.5, 0.5])
    for (const z of [-0.18, 0.18])
      tube(
        b,
        [
          [x - 0.018, 0.055, z, 0],
          [x - 0.016, 0.055, z, 0.055],
          [x + 0.016, 0.055, z, 0.055],
          [x + 0.018, 0.055, z, 0],
        ],
        { mat: steel, color: rgb(0x3a3c3e), seg: 12, steps: 8 },
      ); // on a dolly
}

/** Front and Cherry: the concierge, his rope, and the next booking, all eleven of them */
function lobby(m: Owner, f: Frame) {
  const k = f.width / 2,
    y = facing(f),
    r = seeded(19),
    at = (back: number, ahead: number) => side(f, back, DOOR + ahead);
  things(
    m,
    'lobby-carpet',
    b => {
      b.box([0, 0.006, 0], [0.75, 0.006, 1.9], of('cloth', 0.95, 0.4), rgb(0x541a20));
      for (const x of [-0.95, 0.95])
        for (const z of [-1.4, 1.2]) {
          lathe(
            b,
            [x, 0, z],
            [
              [0, 0.16],
              [0.015, 0.155],
              [0.03, 0.026],
              [0.92, 0.026],
              [0.93, 0.04],
              [0.97, 0.035],
              [0.985, 0],
            ],
            { mat: of('plain', 0.2, 0.95), color: rgb(0xc6a14b), seg: 18 },
          );
        }
      for (const x of [-0.95, 0.95])
        tube(
          b,
          [
            [x, 0.88, -1.4, 0.016],
            [x, 0.68, -0.6, 0.016],
            [x, 0.65, -0.1, 0.016],
            [x, 0.7, 0.45, 0.016],
            [x, 0.88, 1.2, 0.016],
          ],
          { mat: of('cloth', 0.7, 0.5), color: rgb(0x6d1522), seg: 9, steps: 22 },
        );
    },
    [{ pos: at(2.2, 1.6), yaw: y }],
  );
  board(m, {
    pos: above(f, k + 0.55, DOOR + 3.6, 1.25),
    yaw: f.yaw + 0.25,
    w: 0.62,
    h: 0.78,
    post: true,
    draw(c, W, H) {
      c.fillStyle = '#17191c';
      c.fillRect(0, 0, W, H);
      c.strokeStyle = '#c6a14b';
      c.lineWidth = 0.6;
      c.strokeRect(2, 2, W - 4, H - 4);
      c.fillStyle = '#e9e2cf';
      c.textAlign = 'center';
      c.font = '7px Didot, Georgia, serif';
      c.fillText('FREIGHT ELEVATOR', W / 2, 14, W * 0.84);
      c.font = '5.4px Helvetica, Arial, sans-serif';
      c.textAlign = 'left';
      ['3:30  Suite 1907', '4:00  Henderson (11)', '5:30  Henderson, piano'].forEach((t, i) =>
        c.fillText(t, 7, 28 + i * 11, W * 0.8),
      );
    },
  });
  things(m, 'piano', piano, [{ pos: at(2.1, 9.6), yaw: y }], [0.78, 0.68, 0.32]);
  things(m, 'pile-8', pile(8, 23), [{ pos: at(2.4, 6.4), yaw: y }]);
  parked(m, { kind: 'boxtruck', seed: 12, pos: f.put(1.35 - k, DOOR + 7), yaw: f.yaw + Math.PI, hazards: true });
  HENDERSONS.forEach((look, i) =>
    person(
      m,
      at(0.9 + (i % 3) * 0.62 + r() * 0.3, 5.2 + i * 0.72 + r() * 0.25 + (i > 6 ? 1.4 : 0)),
      f.yaw + Math.PI - 0.2 + (r() - 0.5) * 0.9,
      { look, wave: i === 4 },
    ),
  );
  return person(m, at(1.15, 2.6), y + 0.2, { look: 'office' });
}

// ---------------------------------------------------------------- it does not fit
const laptop = (b: MeshBuilder) => {
  const alu = of('plain', 0.35, 0.8);
  b.box([0, 0.008, 0], [0.155, 0.007, 0.11], alu, rgb(0xb9bbbe));
  b.box([0, 0.0155, -0.01], [0.135, 0.001, 0.05], of('plain', 0.5), rgb(0x232527));
  const q = quat.axis([1, 0, 0], -0.35),
    p = (x: number, y: number, z: number): Vec3 => v3.add([0, 0.012, -0.11], quat.rot(q, [x, y, z]));
  for (const [z, m, c, h] of [
    [-0.004, alu, 0xb9bbbe, 0.108],
    [0.002, of('glow', 0.4, 0.05), 0xcfe0f2, 0.098],
  ] as const) {
    const v = (
      [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([x, y]) =>
      b.vert(p(x * h * 1.42, 0.006 + y * h * 2, z), quat.rot(q, [0, 0, z > 0 ? 1 : -1]), [x, y], m, rgb(c)),
    );
    if (z > 0) b.quad(v[0], v[1], v[2], v[3]);
    else b.quad(v[1], v[0], v[3], v[2]);
  }
};

async function lounge(m: MissionRun, f: Frame, L: Load, concierge: number) {
  const E = closing(m),
    k = f.width / 2,
    y = facing(f),
    at = side(f, 2.25, DOOR + 1.3),
    eye = (right: number, ahead: number, up: number) => above(f, k + right, DOOR + ahead, up),
    q = quat.fromYaw(y),
    on = (x: number, h: number, z: number): Vec3 => v3.add(at, quat.rot(q, [x, h, z]));
  // 1. on the wing, and the two of them looking at it
  const theo = person(m, side(f, 0.5, -3.1), y + 0.4, { look: 'student' }),
    anais = person(m, side(f, 0.6, -2.1), y + 0.1, { look: 'tourist' });
  film(m, [
    {
      t: 2.2,
      from: { pos: above(f, k + 1.9, 2.6, 1.75), target: onCar(m, 0.1, 1.45, 1.8), fov: 36 },
      to: { pos: above(f, k + 1.6, 2, 1.8), target: onCar(m, 0.1, 1.5, 1.9), fov: 34 },
    },
  ]);
  const said = m.cue('arrive');
  await E.wait(1.9);
  // 2. in front of the door it was meant for
  L.stand(on(0, 0.012, 0), y);
  seat(m, theo, on(-1.25, 0, -0.5), y - 1.1, false);
  seat(m, anais, on(-1.55, 0, 0.35), y - 1.3, false);
  film(m, [
    {
      t: 4,
      from: { pos: eye(-2.4, 3.4, 1.42), target: on(-0.1, 0.72, 0), fov: 42 },
      to: { pos: eye(-2, 3.1, 1.42), target: on(-0.1, 0.75, 0), fov: 40 },
    },
  ]);
  await said;
  await E.wait(0.7);
  // 3. the man with the clipboard
  film(m, [
    {
      t: 3.5,
      from: { pos: eye(-1.1, 1.1, 1.55), target: eye(1.25, 2.75, 1.42), fov: 30 },
      to: { pos: eye(-0.9, 1.2, 1.55), target: eye(1.25, 2.75, 1.45), fov: 28 },
    },
  ]);
  await m.cue('+4 s');
  await E.wait(0.7);
  // 4. two weeks later
  m.sky({ hour: 19.1 });
  things(
    m,
    'lounge',
    b => {
      b.box([0, 0.005, -0.25], [1.35, 0.005, 0.95], of('cloth', 0.95, 0.4), rgb(0x2f4a4d));
      b.box([0, 0.0105, -0.25], [1.25, 0.001, 0.85], of('cloth', 0.95, 0.4), rgb(0x8fa39a));
    },
    [{ pos: on(0, 0.012, 0), yaw: y }],
  );
  things(m, 'lampstand', lampstand, [{ pos: on(1.12, 0.015, 0.2), yaw: 0 }]);
  things(
    m,
    'side-table',
    b => {
      table(b, 0.26, 0.22, 0.5, of('plain', 0.3), 0xe8e6e0);
      lathe(
        b,
        [0.08, 0.5, 0.05],
        [
          [0, 0.03],
          [0.09, 0.04],
          [0.091, 0.034],
          [0.07, 0],
        ],
        { mat: of('paper', 0.6), color: rgb(0xf0ede6), seg: 16 },
      );
    },
    [{ pos: on(-1.15, 0.015, 0), yaw: y }],
  );
  lamp(m, on(1.12, 1.45, 0.2), 110, [1, 0.74, 0.44], 7);
  seat(m, theo, on(-0.31, 0, -0.02), y + 0.05);
  seat(m, anais, on(0.31, 0, -0.02), y - 0.08);
  seat(m, concierge, on(1.75, 0, -0.1), y + 0.5, false);
  things(m, 'laptop', laptop, [
    { pos: on(-0.31, 0.57, -0.42), yaw: y + Math.PI + 0.05 },
    { pos: on(0.31, 0.57, -0.42), yaw: y + Math.PI - 0.08 },
  ]);
  for (const x of [-0.31, 0.31]) lamp(m, on(x, 0.8, -0.36), 7, [0.75, 0.87, 1], 1.6);
  board(m, {
    pos: on(-1.72, 1.3, -0.25),
    yaw: reads(f) - 0.15,
    w: 0.56,
    h: 0.42,
    post: true,
    draw(c, W, H) {
      c.fillStyle = '#f4f3ef';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#1c2a2b';
      c.textAlign = 'center';
      c.font = 'bold 7.6px Helvetica, Arial, sans-serif';
      c.fillText('CO-WORKING', W / 2, 13, W * 0.86);
      c.fillText('LOUNGE', W / 2, 22, W * 0.86);
      c.font = '4.6px Helvetica, Arial, sans-serif';
      c.fillText('Residents only', W / 2, 30.5);
      c.fillText('Two hours, one cushion', W / 2, 36.5, W * 0.86);
    },
  });
  film(m, [
    {
      t: 6,
      from: { pos: eye(-2.4, 1.9, 1.3), target: on(-0.15, 0.72, 0), fov: 44 },
      to: { pos: eye(-3.3, 2.2, 1.45), target: on(-0.15, 0.8, 0), fov: 44 },
    },
  ]);
  await E.wait(0.8);
  await m.cue('end, as a notice');
  await E.wait(3.2);
}

const M10: MissionDef = {
  ...dossier('M10'),
  medals: { gold: 420, silver: 465, bronze: LIMIT },
  // the load from the side it wants to leave by, then who is waiting for the elevator
  intro(m) {
    const { f } = door(m),
      eye = (right: number, ahead: number, up: number) => above(f, f.width / 2 + right, DOOR + ahead, up);
    return shots(m, [
      {
        t: 2.1,
        local: true,
        from: { pos: [3.1, 1.75, 4.6], target: [0, 1.45, 1.85], fov: 38 },
        to: { pos: [2.1, 1.9, 5.3], target: [0, 1.45, 1.85], fov: 36 },
      },
      {
        t: 1.9,
        from: { pos: eye(-2.6, 0.2, 1.6), target: eye(1.7, 6.8, 1.05), fov: 44 },
        to: { pos: eye(-2.4, 0.9, 1.6), target: eye(1.7, 7, 1.05), fov: 41 },
      },
    ]);
  },
  async run(m) {
    const { ctx } = m,
      p = ctx.player,
      { W, f: home } = door(m),
      running = () => m.clock.running,
      L = load(m),
      track = rails(m),
      gone = () => L.on !== 'car';
    comfort(m, { limit: 0.5, hold: 0.2, event: 'jolt', rest: 1.2 });
    raise(m, 1);
    wave(m);
    scene(m, W.start.pos, s => porch(s, W.start), true);
    const front = scene(m, home.pos, s => lobby(s, home), true),
      art = m.at('dundas-mccaul', 'university-dundas').pos;
    scene(m, art, s => {
      const f = street(s, 'dundas-mccaul', 'university-dundas');
      things(
        s,
        'elephant',
        elephant,
        [{ pos: f.put(f.width / 2 + 3.7, -15), yaw: facing(f) + 0.35, size: 1.12 }],
        [1.9, 1.7, 2.2],
      );
    });
    if (W.way.length > 3000)
      for (const [s, n, same] of [
        [850, 3, 0],
        [2650, 4, 1],
        [3420, 5, 0],
        [4060, 6, 0],
      ]) {
        const f = W.at(s);
        scene(m, f.pos, o => neighbours(o, f, n, !!same));
      }
    m.clock.limit = LIMIT * m.pace;
    m.clock.failText = 'Four o’clock. The Hendersons have the elevator';
    m.clock.show = t => {
      const s = START + t / m.pace;
      return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    };
    m.meter('Straps', () => L.strap, { max: 100, warn: 40, failAt: -1 });
    let out = 0,
      rest = 0,
      held = 0,
      shown = false,
      low = false,
      bump = 0,
      told = false;
    const lose = (why: string) => {
      if (!running() || gone()) return;
      L.strap = Math.max(0, L.strap - LOSS);
      ctx.hud.toast(why, `Straps −${LOSS} %`, 2);
      ctx.audio.play('wood', { gain: 0.6 });
    };
    m.on({ on: 'track', nth: 0 }, e => {
      if (e.kmh > 30) lose('Streetcar tracks');
    });
    m.on({ on: 'jolt', nth: 0 }, () => lose('It slid'));
    m.on({ on: 'collision', nth: 0 }, e => {
      if (e.speed > 2.5) lose('That was felt upstairs');
    });
    m.onUpdate(dt => {
      if (!running() || gone()) return;
      const kmh = Math.abs(p.speed) * 3.6;
      if (kmh > 50) L.strap = Math.max(0, L.strap - (6 / m.pace) * dt);
      out = kmh > 50 ? out + dt : 0;
      rest -= dt;
      if (out > 0.5 && rest <= 0) {
        rest = 14;
        m.signal('over');
      }
      bump -= dt;
      if (bump <= 0 && kmh > 20 && Math.abs(p.accel[1]) > 7) {
        bump = 1.5;
        lose('That was a pothole');
      }
      // standing: hold the key and the ratchet takes in 35 % every three seconds
      const can = kmh < 1.5 && L.strap < 96,
        on = can && ctx.input.held('interact');
      if (can !== shown) {
        shown = can;
        m.hint(can ? 'interact' : null, 'Hold to tighten the straps');
      }
      if (on) {
        const a = Math.floor(held / 0.42);
        held += dt;
        L.strap = Math.min(100, L.strap + (CINCH / 3) * dt);
        if (Math.floor(held / 0.42) !== a) ctx.audio.play('metal', { gain: 0.35, rate: 1.5 + held * 0.08 });
        if (held > 0.8 && !told) {
          told = true;
          m.signal('tighten');
        }
      } else held = 0;
      if (L.strap < 45 !== low && (L.strap < 45 || L.strap > 62)) {
        low = !low;
        m.objective(low ? 'Stop to tighten the straps' : "Under 50. It's a couch.");
      }
      m.advice.cap = (track.ahead < 42 ? 27 : 48.5) / 3.6;
      m.advice.wait = L.strap < (m.advice.wait ? 66 : 34);
      m.advice.press = m.advice.wait && can ? 'interact' : null;
      if (L.strap <= 0) off();
    });
    /** it gets off: over the back of the car and down the street */
    const off = () => {
      L.leave();
      ctx.audio.play('whoosh');
      const eye = onCar(m, 4.6, 1.5, 2.2);
      mishap(
        m,
        [
          {
            t: 2,
            from: { pos: eye, target: onCar(m, 0, 1.3, 1.2), fov: 48 },
            to: { pos: eye, target: onCar(m, 0.2, 0.9, -2.6), fov: 44 },
          },
        ],
        2,
        'The loveseat got off early',
      );
    };

    m.cue('start');
    m.cue('+8 s', { after: 8 });
    m.cue('over 50', { on: 'over' });
    m.cue('tighten', { on: 'tighten' });
    m.cue('McCaul', { near: 'dundas-mccaul', r: 75 });
    m.cue('3:57', { when: () => m.clock.t + m.clock.penalty >= (CALL - START) * m.pace });
    // University is two streets: the plain corner lies on the northbound one, and the way there would end in a U-turn
    const south = m.at('university-dundas', 'university-adelaide').pos;
    await m.stage("Under 50. It's a couch.", () =>
      m.drive(beyond(W.way, 'university-adelaide'), {
        via: ['nassau-spadina', 'dundas-spadina', 'dundas-mccaul', south, 'university-adelaide'],
      }),
    );
    await m.stage("Under 50. It's a couch.", () => {
      L.strap = m.fresh ? L.strap : Math.max(L.strap, 50);
      low = false;
      return stopAt(m, W.way, CORNER, ['adelaide-sherbourne', 'sherbourne-front'], 'Stop at the lobby');
    });
    m.finish({ lines: [['Straps', `${Math.round(L.strap)} %`]] });
    await m.until(() => front.value !== null);
    await lounge(m, home, L, front.value!);
  },
};

export default M10;
