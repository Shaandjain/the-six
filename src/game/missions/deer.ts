/** White-tailed deer of the Rosedale ravine: they graze, look up, walk across, and leave in long jumps with the tail
 *  up. Rigid pieces on joints, no skinning; whoever uses them moves `pos`, `yaw` and `v` and calls draw() every frame.
 */
import type { Quat, Vec3 } from '../../core/math';
import { quat, v3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import { copies, of, pillow, rgb, tube, type TubeOptions } from './parts_b';
import type { Owner } from './parts_world';
import { clamp, damp, lerp, smoothstep } from './run_math';

export interface Beast {
  pos: Vec3;
  yaw: number;
  /** m/s */
  v: number;
  /** 0 head up .. 1 grazing, eased */
  down: number;
  /** head to the left, radians, eased */
  look: number;
  /** 1 = alarmed: the white tail goes up */
  flag: number;
  shown: boolean;
  /** a buck in October */
  antlers: boolean;
  size: number;
}

const COAT = 0x6f5843,
  SPINE = 0x4d3b2c,
  WHITE = 0xd9d0c2,
  DARK = 0x2a211b,
  HORN = 0xb09a78,
  HOOF = 0x1b1714;

const mix = (a: number, b: number, t: number) => {
  const k = clamp(t),
    f = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

const FUR = of('cloth', 0.85, 0.35),
  HARD = of('plain', 0.55),
  WET = of('plain', 0.12);

/** a coat that is dark along the back and white below; u = 0 is on top */
const coat = (white: number) => (u: number) => {
  const low = Math.abs(u - 0.5) * 2;
  return rgb(mix(mix(COAT, SPINE, smoothstep(0.86, 1, low)), WHITE, smoothstep(white + 0.12, white - 0.06, low)));
};

const limb = (b: MeshBuilder, P: number[][], color: TubeOptions['color'], o: Partial<TubeOptions> = {}) =>
  tube(b, P, { mat: FUR, seg: 9, hint: [0, 0, -1], color, ...o });

const body = (b: MeshBuilder) =>
  tube(
    b,
    [
      [0, 0.9, 0.56, 0],
      [0, 0.91, 0.53, 0.09],
      [0, 0.89, 0.43, 0.165],
      [0, 0.86, 0.24, 0.185],
      [0, 0.84, 0, 0.19],
      [0, 0.835, -0.2, 0.205],
      [0, 0.86, -0.36, 0.185],
      [0, 0.9, -0.48, 0.12],
      [0, 0.92, -0.53, 0],
    ],
    { mat: FUR, seg: 18, steps: 30, flat: 1.14, color: coat(0.2) },
  );

/** neck, head and ears, around the root of the neck */
function head(b: MeshBuilder) {
  tube(
    b,
    [
      [0, -0.05, 0.1, 0.06],
      [0, 0.04, 0.02, 0.125],
      [0, 0.2, -0.1, 0.098],
      [0, 0.36, -0.17, 0.076],
      [0, 0.48, -0.19, 0.066],
      [0, 0.55, -0.18, 0],
    ],
    {
      mat: FUR,
      seg: 14,
      steps: 22,
      flat: 1.2,
      hint: [0, 0.3, 1],
      color: (u, v) => rgb(mix(COAT, WHITE, smoothstep(0.62, 0.8, Math.abs(u - 0.5) * 2) * smoothstep(0.35, 0.75, v))),
    },
  );
  tube(
    b,
    [
      [0, 0.53, -0.1, 0],
      [0, 0.535, -0.13, 0.06],
      [0, 0.53, -0.2, 0.077],
      [0, 0.505, -0.29, 0.06],
      [0, 0.475, -0.38, 0.041],
      [0, 0.46, -0.44, 0.036],
      [0, 0.455, -0.468, 0],
    ],
    {
      mat: FUR,
      seg: 14,
      steps: 24,
      flat: 1.08,
      color: (u, v) =>
        rgb(v > 0.93 ? HOOF : mix(v > 0.82 ? WHITE : COAT, WHITE, smoothstep(0.35, 0.15, Math.abs(u - 0.5) * 2))),
    },
  );
  for (const k of [-1, 1]) {
    tube(
      b,
      [
        [k * 0.045, 0.575, -0.13, 0.02],
        [k * 0.09, 0.63, -0.115, 0.043],
        [k * 0.14, 0.69, -0.105, 0.036],
        [k * 0.175, 0.735, -0.1, 0],
      ],
      {
        mat: FUR,
        seg: 10,
        steps: 12,
        flat: 0.32,
        hint: [0, 0, -1],
        color: u => rgb(Math.abs(u - 0.5) > 0.3 ? mix(WHITE, COAT, 0.45) : COAT),
      },
    );
    pillow(b, [k * 0.064, 0.545, -0.225], [0.014, 0.016, 0.018], 0.0135, 0, { mat: WET, color: rgb(0x0b0806), n: 2 });
  }
}

const antlers = (b: MeshBuilder) => {
  for (const k of [-1, 1]) {
    const horn = (P: number[][]) =>
      limb(b, P, rgb(HORN), { mat: HARD, seg: 7, steps: P.length * 4, hint: [0, 0.2, 1] });
    horn([
      [k * 0.035, 0.58, -0.15, 0.014],
      [k * 0.1, 0.7, -0.09, 0.013],
      [k * 0.19, 0.8, -0.12, 0.011],
      [k * 0.2, 0.87, -0.23, 0.008],
      [k * 0.17, 0.9, -0.31, 0],
    ]);
    horn([
      [k * 0.05, 0.62, -0.13, 0.009],
      [k * 0.06, 0.69, -0.19, 0],
    ]);
    horn([
      [k * 0.13, 0.735, -0.095, 0.009],
      [k * 0.135, 0.88, -0.13, 0],
    ]);
    horn([
      [k * 0.195, 0.825, -0.16, 0.008],
      [k * 0.21, 0.96, -0.2, 0],
    ]);
  }
};

const L1 = 0.36,
  L2 = 0.4;

const thigh = (b: MeshBuilder) =>
  limb(
    b,
    [
      [0, 0.08, 0, 0],
      [0, 0.05, 0, 0.06],
      [0, -0.08, 0, 0.07],
      [0, -0.22, 0, 0.043],
      [0, -L1, 0, 0.026],
      [0, -L1 - 0.02, 0, 0],
    ],
    u => rgb(mix(COAT, WHITE, u > 0.2 && u < 0.3 ? 0.35 : 0)),
    { steps: 16 },
  );

const shin = (b: MeshBuilder) =>
  limb(
    b,
    [
      [0, 0.02, 0, 0],
      [0, 0.005, 0, 0.026],
      [0, -0.12, 0, 0.017],
      [0, -0.3, 0, 0.015],
      [0, -L2 + 0.05, -0.012, 0.021],
      [0, -L2 + 0.005, -0.03, 0.024],
      [0, -L2, -0.03, 0],
    ],
    (_, v) => rgb(v > 0.86 ? HOOF : mix(COAT, DARK, v * 0.4)),
    { steps: 18 },
  );

const tail = (b: MeshBuilder) =>
  tube(
    b,
    [
      [0, 0.02, -0.02, 0.02],
      [0, -0.05, 0.035, 0.042],
      [0, -0.16, 0.055, 0.045],
      [0, -0.26, 0.05, 0],
    ],
    {
      mat: FUR,
      seg: 10,
      steps: 14,
      flat: 0.5,
      hint: [0, 0, 1],
      color: u => rgb(Math.abs(u - 0.5) < 0.27 ? WHITE : COAT),
    },
  );

/** joints: hind left and right, front left and right; and when each of them steps, as a share of a stride: walking,
 *  jumping */
const JOINT: Vec3[] = [
    [-0.1, 0.77, 0.4],
    [0.1, 0.77, 0.4],
    [-0.1, 0.76, -0.34],
    [0.1, 0.76, -0.34],
  ],
  WALK = [0, 0.5, 0.25, 0.75],
  JUMP = [0, 0.05, 0.55, 0.6],
  X: Vec3 = [1, 0, 0];

export function deer(m: Owner, n: number): { all: Beast[]; draw(dt: number): void } {
  const B = copies(m, 'deer', n, body),
    H = copies(m, 'deer-head', n, head),
    A = copies(m, 'deer-antlers', n, antlers),
    T = copies(m, 'deer-tail', n, tail),
    U = copies(m, 'deer-thigh', n * 4, thigh),
    S = copies(m, 'deer-shin', n * 4, shin);
  const all = Array.from({ length: n }, (): Beast => ({
      pos: [0, -60, 0],
      yaw: 0,
      v: 0,
      down: 0,
      look: 0,
      flag: 0,
      shown: true,
      antlers: false,
      size: 1,
    })),
    own = all.map(() => ({ step: 0, down: 0, look: 0, flag: 0, swing: 0, jump: 0 }));
  return {
    all,
    draw(dt) {
      all.forEach((d, i) => {
        const o = own[i],
          hidden = !d.shown,
          run = smoothstep(3.2, 5.5, d.v),
          k = d.size;
        o.down = damp(o.down, d.down, 3, dt);
        o.look = damp(o.look, d.look, 5, dt);
        o.flag = damp(o.flag, d.flag, 7, dt);
        o.swing = damp(o.swing, clamp(d.v / 1.1), 8, dt);
        o.jump = damp(o.jump, run, 6, dt);
        o.step = (o.step + (d.v * dt) / lerp(1.15, 4.2, run)) % 1;
        const ph = o.step * 2 * Math.PI,
          hop = o.jump * Math.max(0, Math.sin(ph - 0.6)) * 0.42,
          pitch = o.jump * 0.17 * Math.cos(ph - 0.6),
          q = quat.mul(quat.fromYaw(d.yaw), quat.axis(X, pitch)),
          at = (p: Vec3): Vec3 =>
            v3.add(
              [d.pos[0], d.pos[1] + hop + 0.012 * o.swing * (1 - o.jump) * Math.sin(ph * 2), d.pos[2]],
              quat.rot(q, v3.scale(p, k)),
            );
        const put = (C: typeof B, j: number, p: Vec3, r: Quat, size: number | Vec3 = k, hide = hidden) =>
          C.put(j, p, r, size, { hidden: hide });
        put(B, i, at([0, 0, 0]), q);
        const neck = quat.mul(
            q,
            quat.mul(
              quat.fromYaw(o.look * (1 - o.down * 0.6)),
              quat.axis(X, -1.85 * o.down - 0.25 * o.jump + 0.05 * Math.sin(ph) * o.swing),
            ),
          ),
          root = at([0, 0.93, -0.4]);
        put(H, i, root, neck);
        put(A, i, root, neck, k, hidden || !d.antlers);
        put(T, i, at([0, 0.96, 0.52]), quat.mul(q, quat.axis(X, 2.5 * o.flag)));
        JOINT.forEach((J, l) => {
          const hind = l < 2,
            a = ph + 2 * Math.PI * lerp(WALK[l], JUMP[l], o.jump),
            amp = lerp(0.42, 0.85, o.jump) * o.swing,
            hip = Math.cos(a) * amp + (hind ? -0.12 : 0.02),
            knee = Math.max(0, -Math.sin(a)) * lerp(0.75, 1.35, o.jump) * o.swing + (hind ? -0.16 : 0),
            r1 = quat.mul(q, quat.axis(X, hip)),
            r2 = quat.mul(q, quat.axis(X, hip - knee)),
            p = at(J),
            fat = hind ? 1.5 : 1.05;
          put(U, i * 4 + l, p, r1, [k * fat * 0.9, k, k * fat]);
          put(S, i * 4 + l, v3.add(p, quat.rot(r1, [0, -L1 * k, 0])), r2);
        });
      });
    },
  };
}
