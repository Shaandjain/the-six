/** lab/drive.html: the vehicle module by itself. Real downtown massing with colliders, a proving ground 3 km to the east, a stand-in box car.
 *  Drive it with the keyboard or a gamepad, or let a script press the keys:
 *  ?script=launch|slalom|curb|drift|flick|brake|wall|props|traffic|jump|town   &view=chase|chaseFar|hood|cockpit|bumper|cinematic   &take=kerb|end|track|wheel|lead|drone   &pad=1 start on the proving ground
 *  &eye=x,y,z&fov=40 watch from a point fixed to the car   &film=start,step,count   contact sheet of the run instead of the last frame   &tel=0 hides the read-out   &tc= &stability= &assist= &gearbox=manual &damage=0 as in Settings
 */
import { gamelab } from './gamelab';
import { num, params } from './harness';
import { KeyPilot, rounded, type KeySet } from './keypilot';
import { createCamera } from '../camera';
import { packLoad } from '../core/pack';
import { clamp, packOct, quat, type Vec3 } from '../core/math';
import type { Ctx, Module, VehicleBody } from '../game/api';
import { createInput } from '../game/input';
import { MAT, MATERIALS, SURFACE_TAGS } from '../materials/table';
import { createPhysics } from '../physics';
import { Player } from '../physics/player';
import type { World } from '../physics/world';
import { MeshBuilder } from '../render/instances';
import type { Renderer } from '../render/renderer';
import { WorldMeshBuilder } from '../render/statics';

const PX = 3000,
  up = packOct(0, 1, 0);

type Flat = { v: number[]; i: number[] };

/** Colliders for the massing: ground with a surface tag per triangle, everything else is wall. */
async function townColliders(w: World) {
  const p = await packLoad('/lab/downtown.pack'),
    tag = MATERIALS.map(m => (m.surface ? SURFACE_TAGS.indexOf(m.surface as any) : -1));
  p.meta.chunks.forEach((_: unknown, k: number) => {
    const u = p.arrays['v' + k] as Uint32Array,
      idx = p.arrays['i' + k] as Uint32Array,
      f = new Float32Array(u.buffer, u.byteOffset, u.length),
      n = u.length / 8,
      v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v[i * 3] = f[i * 8];
      v[i * 3 + 1] = f[i * 8 + 1];
      v[i * 3 + 2] = f[i * 8 + 2];
    }
    const g: number[] = [],
      t: number[] = [],
      b: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const s = tag[u[idx[i] * 8 + 6]];
      if (s >= 0) {
        g.push(idx[i], idx[i + 1], idx[i + 2]);
        t.push(s);
      } else b.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    if (g.length) w.addStatic('g' + k, v, new Uint32Array(g), new Uint8Array(t), 'ground');
    if (b.length) w.addStatic('b' + k, v, new Uint32Array(b), 'concrete', 'building');
  });
}

/** Flat asphalt with distance lines, an island with kerbs, a long kerb, a ramp and a wall. */
function provingGround(r: Renderer, w: World) {
  const b = new WorldMeshBuilder(),
    d = new WorldMeshBuilder(),
    c: Record<'asphalt' | 'concrete' | 'wall', Flat> = {
      asphalt: { v: [], i: [] },
      concrete: { v: [], i: [] },
      wall: { v: [], i: [] },
    };
  const quad = (p: Vec3[], m: number, to: Flat, tint = 0) => {
    const e = [0, 1, 2].map(k => p[1][k] - p[0][k]),
      g = [0, 1, 2].map(k => p[3][k] - p[0][k]),
      n: Vec3 = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]],
      l = Math.hypot(...n),
      N = packOct(n[0] / l, n[1] / l, n[2] / l),
      q = p.map(x =>
        b.vert(
          x[0],
          x[1],
          x[2],
          N,
          Math.abs(n[1] / l) > 0.5 ? x[0] : x[0] + x[2],
          Math.abs(n[1] / l) > 0.5 ? x[2] : -x[1],
          m,
          tint,
        ),
      );
    b.quad(q[0], q[1], q[2], q[3]);
    const o = to.v.length / 3;
    for (const x of p) to.v.push(...x);
    to.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (let x = PX - 200; x < PX + 200; x += 50)
    for (let z = 200; z > -2800; z -= 50)
      quad(
        [
          [x, 0, z],
          [x + 50, 0, z],
          [x + 50, 0, z - 50],
          [x, 0, z - 50],
        ],
        MAT.asphalt,
        c.asphalt,
      );
  const line = (x0: number, z0: number, x1: number, z1: number, m = MAT.paint_white) => {
    const q = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ].map(([x, z]) => d.vert(x, 0, z, up, x, z, m, 0xf0ffffff));
    d.quad(q[0], q[1], q[2], q[3]);
  };
  for (let z = 190; z > -2790; z -= 9)
    for (const x of [-7, -3.5, 0, 3.5, 7]) line(PX + x - 0.06, z, PX + x + 0.06, z - 3);
  for (let z = 100; z > -2790; z -= 100) line(PX - 40, z + 0.25, PX + 40, z - 0.25, MAT.paint_yellow);
  const slab = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    const e = 0.03,
      T: Vec3[] = [
        [x0 + e, h, z0 - e],
        [x1 - e, h, z0 - e],
        [x1 - e, h, z1 + e],
        [x0 + e, h, z1 + e],
      ],
      B: Vec3[] = [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ],
      M = B.map((q, i) => [q[0] * 0.6 + T[i][0] * 0.4, h - 0.025, q[2] * 0.6 + T[i][2] * 0.4] as Vec3);
    quad(T, MAT.sidewalk, c.concrete);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad([B[i], B[j], M[j], M[i]], MAT.curb, c.concrete);
      quad([M[i], M[j], T[j], T[i]], MAT.curb, c.concrete);
    }
  };
  slab(PX + 85, -40, PX + 115, -46, 0.15);
  slab(PX + 104, -110, PX + 112, -330, 0.15);
  quad(
    [
      [PX - 104, 0, -100],
      [PX - 96, 0, -100],
      [PX - 96, 0.9, -112],
      [PX - 104, 0.9, -112],
    ],
    MAT.concrete ?? MAT.sidewalk,
    c.concrete,
  );
  quad(
    [
      [PX - 96, 0, -112.01],
      [PX - 104, 0, -112.01],
      [PX - 104, 0.9, -112.01],
      [PX - 96, 0.9, -112.01],
    ],
    MAT.precast,
    c.concrete,
  );
  const wall = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    const P: [number, number][] = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    for (let i = 0; i < 4; i++) {
      const [a, e] = [P[i], P[(i + 1) % 4]];
      quad(
        [
          [a[0], 0, a[1]],
          [e[0], 0, e[1]],
          [e[0], h, e[1]],
          [a[0], h, a[1]],
        ],
        MAT.precast,
        c.wall,
      );
    }
    quad(
      [
        [x0, h, z0],
        [x1, h, z0],
        [x1, h, z1],
        [x0, h, z1],
      ],
      MAT.roof_gravel,
      c.wall,
    );
  };
  wall(PX + 150, 40, PX + 156, -260, 9);
  r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'pad' });
  r.statics.add({ surface: 'decal_basic', ...d.build(), shadow: false, cube: false });
  w.addStatic('pad', new Float32Array(c.asphalt.v), new Uint32Array(c.asphalt.i), 'asphalt', 'ground');
  w.addStatic('kerbs', new Float32Array(c.concrete.v), new Uint32Array(c.concrete.i), 'concrete', 'ground');
  w.addStatic('wall', new Float32Array(c.wall.v), new Uint32Array(c.wall.i), 'concrete', 'building');
}

/** Side profile of a rear-engined coupe pulled across the width, wing, wheels with spokes: enough to judge framing,
 *  roll and wheel motion. */
function boxCar(r: Renderer) {
  const I = r.instances,
    paint = 0xffb03810,
    dark = 0xff181818,
    mesh = (f: (b: MeshBuilder) => void) => {
      const b = new MeshBuilder();
      f(b);
      return I.addMesh(...(Object.values(b.build()) as [Float32Array, Uint32Array]));
    };
  const body = mesh(b => {
    const P: [number, number, number, number][] = [
      [-2.2, 0.16, 0.84, 0],
      [-2.27, 0.5, 0.82, 0],
      [-1.95, 0.7, 0.9, 0],
      [-1.0, 0.9, 0.93, 0],
      [-0.98, 0.92, 0.72, 1],
      [-0.12, 1.29, 0.58, 1],
      [0.42, 1.28, 0.58, 1],
      [1.25, 1.06, 0.66, 1],
      [1.3, 1.04, 0.95, 0],
      [2.1, 0.86, 0.92, 0],
      [2.28, 0.62, 0.9, 0],
      [2.24, 0.24, 0.86, 0],
    ];
    const N = P.length;
    for (let i = 0; i < N; i++) {
      const a = P[i],
        c = P[(i + 1) % N],
        ny = c[0] - a[0],
        nz = -(c[1] - a[1]),
        l = Math.hypot(ny, nz) || 1,
        n: Vec3 = [0, ny / l, nz / l],
        g = a[3] && c[3] ? dark : paint,
        q = [
          [-a[2], a[1], a[0]],
          [a[2], a[1], a[0]],
          [c[2], c[1], c[0]],
          [-c[2], c[1], c[0]],
        ].map(p => b.vert(p as Vec3, n, [p[0], p[2]], MAT.steel, g));
      b.quad(q[3], q[2], q[1], q[0]);
    }
    for (const s of [-1, 1]) {
      const low = P.filter(p => !p[3]),
        top = P.filter(p => p[3]);
      for (const [ring, col] of [
        [low, paint],
        [[[-1.0, 0.9, 0.93, 0], ...top, [1.3, 1.04, 0.95, 0]], dark],
      ] as const) {
        const m = b.vert(
            [s * (col === dark ? 0.7 : 0.94), col === dark ? 1.02 : 0.5, 0.1],
            [s, 0, 0],
            [0, 0],
            MAT.steel,
            col,
          ),
          f = b.n;
        for (const p of ring) b.vert([s * p[2], p[1], p[0]], [s, 0.05, 0], [p[0], p[1]], MAT.steel, col);
        for (let i = 0; i < ring.length; i++) {
          const x = f + i,
            y = f + ((i + 1) % ring.length);
          s > 0 ? b.tri(m, x, y) : b.tri(m, y, x);
        }
      }
    }
    b.box([0, 1.33, 2.02], [0.92, 0.018, 0.17], MAT.steel, dark);
    for (const s of [-1, 1]) {
      b.box([s * 0.92, 1.27, 2.02], [0.012, 0.1, 0.2], MAT.steel, dark);
      b.box([s * 0.42, 1.12, 1.95], [0.012, 0.2, 0.08], MAT.steel, dark);
      b.box([s * 0.68, 0.72, 2.262], [0.18, 0.035, 0.02], MAT.steel, 0xff2020e0);
      b.box([s * 0.66, 0.62, -2.14], [0.13, 0.06, 0.05], MAT.steel, 0xffffffff);
    }
  });
  const wheel = (rad: number, half: number) =>
    mesh(b => {
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2,
          y = Math.cos(a),
          z = Math.sin(a);
        b.vert([-half, y * rad, z * rad], [0, y, z], [0, a], MAT.asphalt, 0xff202020);
        b.vert([half, y * rad, z * rad], [0, y, z], [1, a], MAT.asphalt, 0xff202020);
      }
      for (let i = 0; i < n; i++) b.quad(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      for (const s of [-1, 1]) {
        const m = b.vert([s * half, 0, 0], [s, 0, 0], [0, 0], MAT.steel, 0xff303030),
          f = b.n;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2;
          b.vert([s * half, Math.cos(a) * rad, Math.sin(a) * rad], [s, 0, 0], [0, 0], MAT.asphalt, 0xff1c1c1c);
        }
        for (let i = 0; i < n; i++) s > 0 ? b.tri(m, f + i, f + i + 1) : b.tri(m, f + i + 1, f + i);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2,
            u: Vec3 = [0, Math.cos(a), Math.sin(a)],
            t: Vec3 = [0, -Math.sin(a), Math.cos(a)],
            w = 0.03,
            R = rad * 0.72,
            x = s * (half + 0.004),
            q = (
              [
                [0.03, -w],
                [R, -w],
                [R, w],
                [0.03, w],
              ] as const
            ).map(([p, e]) =>
              b.vert(
                [x, u[1] * p + t[1] * e, u[2] * p + t[2] * e],
                [s, 0, 0],
                [0, 0],
                MAT.steel,
                k ? 0xffd8d8d8 : 0xff30c0ff,
              ),
            );
          s > 0 ? b.quad(q[0], q[1], q[2], q[3]) : b.quad(q[3], q[2], q[1], q[0]);
        }
      }
    });
  const T = (name: string, m: any) =>
      I.addBlock(
        I.defineType({ name, parts: [{ surface: 'mesh_basic', lods: [{ mesh: m, maxDist: 900 }] }] }),
        name === 'boxcar' ? 1 : 2,
        true,
      ),
    B = T('boxcar', body),
    F = T('boxwheel-f', wheel(0.35, 0.137)),
    K = T('boxwheel-r', wheel(0.367, 0.167));
  return (p: Player) => {
    I.set(B, 0, p.pos, p.quat, 1);
    I.commit(B);
    p.wheels.forEach((w, i) => {
      const side = i & 1 ? 1 : -1,
        q = quat.mul(
          quat.mul(quat.mul(p.quat, quat.fromYaw(w.steer)), quat.axis([0, 0, 1], -side * w.camber)),
          quat.axis([1, 0, 0], -w.spin),
        );
      I.set(i < 2 ? F : K, i & 1, w.pos, q, 1);
    });
    I.commit(F);
    I.commit(K);
  };
}

/** Cones, posts and parked cars with bodies, drawn from their physics poses. */
function clutter(ctx: Ctx, w: World) {
  const r = ctx.r,
    I = r.instances,
    items: { id: number; pos: Vec3; yaw: number; block: any; i: number }[] = [],
    cars: { b: VehicleBody; i: number; vel: Vec3; pos: Vec3; yaw: number }[] = [],
    mesh = (f: (b: MeshBuilder) => void) => {
      const b = new MeshBuilder();
      f(b);
      return I.addMesh(...(Object.values(b.build()) as [Float32Array, Uint32Array]));
    };
  const type = (name: string, m: any) =>
      I.defineType({ name, parts: [{ surface: 'mesh_basic', lods: [{ mesh: m, maxDist: 600 }] }] }),
    cone = I.addBlock(
      type(
        'cone',
        mesh(b => {
          b.box([0, 0.02, 0], [0.19, 0.02, 0.19], 0, 0xff2050f0);
          b.cylinder([0, 0.03, 0], 0.13, 0.03, 0.68, 14, 0, 0xff2050f0);
        }),
      ),
      24,
      true,
    ),
    post = I.addBlock(
      type(
        'post',
        mesh(b => {
          b.cylinder([0, 0, 0], 0.08, 0.05, 6.5, 12, MAT.steel, 0xff808080);
          b.box([0.5, 6.4, 0], [0.5, 0.04, 0.05], MAT.steel, 0xff808080);
        }),
      ),
      10,
      true,
    ),
    bin = I.addBlock(
      type(
        'bin',
        mesh(b => b.box([0, 0.55, 0], [0.38, 0.55, 0.3], MAT.steel, 0xff706050)),
      ),
      8,
      true,
    ),
    box = I.addBlock(
      type(
        'parked',
        mesh(b => {
          b.box([0, -0.15, 0], [0.92, 0.42, 2.25], MAT.steel, 0xffc8c8c8);
          b.box([0, 0.45, 0.2], [0.76, 0.3, 1.15], MAT.steel, 0xff202020);
        }),
      ),
      10,
      true,
    );
  const add = (
    block: any,
    i: number,
    kind: string,
    pos: Vec3,
    yaw: number,
    radius: number,
    height: number,
    mass: number,
    breakSpeed: number,
  ) => items.push({ id: w.addProp({ type: kind, pos, yaw, radius, height, mass, breakSpeed }), pos, yaw, block, i });
  for (let i = 0; i < 12; i++) add(cone, i, 'cone', [PX + 60, 0, -60 - i * 18], 0, 0.17, 0.7, 3, 0.1);
  for (let i = 0; i < 6; i++)
    add(post, i, 'post_signal', [PX + 30 + (i % 3) * 1.6 - 1.6, 0, -120 - i * 24], 0.4, 0.08, 6.5, 160, 7);
  for (let i = 0; i < 6; i++)
    add(bin, i, 'bin', [PX + 30 + (i % 2) * 1.4 - 0.7, 0, -108 - i * 24], 0, 0.42, 1.1, 60, 1.5);
  for (let i = 0; i < 8; i++) {
    const pos: Vec3 = [PX - 60 + (i & 1 ? 3.4 : 0), 0.62, -60 - i * 14],
      yaw = i === 3 ? 1.2 : 0,
      b = ctx.physics.addVehicleBody([0.92, 0.62, 2.25], 1500);
    cars.push({ b, i, vel: i === 5 ? [0, 0, -6] : [0, 0, 0], pos, yaw });
    b.set(pos, quat.fromYaw(yaw), [0, 0, 0]);
  }
  return (h: number) => {
    for (const c of cars)
      if (!c.b.get().dynamic) {
        c.pos = [c.pos[0], c.pos[1], c.pos[2] + c.vel[2] * h];
        c.b.set(c.pos, quat.fromYaw(c.yaw), c.vel);
      }
    return () => {
      for (const t of items) {
        const p = w.propPose(t.id);
        I.set(t.block, t.i, p ? p.pos : t.pos, p ? p.q : quat.fromYaw(t.yaw), 1);
      }
      for (const c of cars) {
        const g = c.b.get();
        I.set(box, c.i, g.pos, g.q, 1);
      }
      for (const b of [cone, post, bin, box]) I.commit(b);
    };
  };
}

// ---------------------------------------------------------------- scripts: they press keys, nothing else
type Script = { at: [number, number, number]; kmh?: number; keys(t: number, p: Player): Partial<KeySet> };

const view = (p: Player) => ({
  x: p.pos[0],
  z: p.pos[2],
  yaw: Math.hypot(p.vel[0], p.vel[2]) > 3 ? Math.atan2(-p.vel[0], -p.vel[2]) : p.yaw,
  speed: Math.abs(p.speed),
  steerFor: (k: number) => p.steerFor(k),
});

const follow = (path: [number, number][], cap: (s: number) => number) => {
  const k = new KeyPilot(path, cap);
  return (_: number, p: Player) => (k.done ? { stop: p.speed > 0.5 } : k.step(view(p)));
};

/** Round the block in the right-hand lane: up Bay, along Adelaide, down Yonge, back on King, and up Bay again */
const block: [number, number][] = [
    [-5, 715],
    [-14.4, 285],
    [179.5, 284],
    [182.5, 426.5],
    [-11.5, 428],
    [-14.5, 284.5],
    [179.5, 284],
  ],
  hold = (t: number, l: [number, Partial<KeySet>][]) => {
    for (const [d, k] of l) {
      if (t < d) return k;
      t -= d;
    }
    return {};
  };

const SCRIPTS: Record<string, () => Script> = {
  launch: () => ({
    at: [PX, 60, 0],
    keys: t => (t < 1.2 ? { gas: true, stop: true } : t < 13 ? { gas: true } : { stop: t < 18 }),
  }),
  brake: () => ({ at: [PX, 60, 0], kmh: 200, keys: t => (t < 0.4 ? { gas: true } : { stop: t < 6 }) }),
  slalom: () => ({
    at: [PX + 60, 30, 0],
    kmh: 60,
    keys: follow(
      Array.from({ length: 300 }, (_, i) => {
        const z = 30 - i,
          k = clamp((-z - 42) / 18) * clamp((282 + z) / 18);
        return [PX + 60 + Math.sin(((-z - 51) / 18) * Math.PI) * 1.6 * k, z] as [number, number];
      }),
      () => num('kmh', 60) / 3.6,
    ),
  }),
  curb: () => ({
    at: [PX + 100, 20, 0],
    kmh: 60,
    keys: (t, p) =>
      p.pos[2] > -70
        ? { gas: p.speed < 16.7 }
        : p.pos[2] > -112
          ? { gas: p.speed < 16.7 }
          : p.pos[0] < PX + 105.5 && p.yaw > -0.13
            ? { gas: true, right: true }
            : { gas: p.speed < 18, left: p.yaw < -0.02 && p.pos[0] > PX + 104 },
  }),
  drift: () => ({
    at: [PX - 130, 60, 0],
    kmh: 62,
    keys: t =>
      hold(t, [
        [0.5, { gas: true }],
        [0.35, { left: true }],
        [0.3, { left: true, hand: true }],
        [3.4, { left: true, gas: true }],
        [2.6, { right: true, gas: true }],
        [2, { gas: true }],
        [2, { stop: true }],
      ]),
  }),
  flick: () => ({
    at: [PX - 130, 60, 0],
    kmh: 55,
    keys: t =>
      hold(t, [
        [0.5, { gas: true }],
        [0.2, { left: true }],
        [1.3, { left: true, hand: true }],
        [2.5, { gas: true }],
        [2, { stop: true }],
      ]),
  }),
  wall: () => ({ at: [PX + 137, 30, -0.2], kmh: 80, keys: t => ({ gas: t < 5, left: t > 2.2 && t < 2.7 }) }),
  props: () => ({ at: [PX + 30, 10, 0], kmh: 70, keys: t => ({ gas: t < 6 }) }),
  traffic: () => ({ at: [PX - 59, 10, 0], kmh: 70, keys: t => ({ gas: t < 3, stop: t > 4 }) }),
  jump: () => ({ at: [PX - 100, 20, 0], kmh: 100, keys: t => ({ gas: t < 3 }) }),
  town: () => {
    const path = rounded(block, 11),
      S = [0];
    for (let i = 1; i < path.length; i++)
      S.push(S[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return {
      at: [-5, 715, 0.022],
      keys: follow(path, s => {
        let v = num('kmh', 70) / 3.6;
        for (let k = 1; k + 8 < path.length; k += 9)
          /* nine points on every arc */ if (s < S[k + 8])
            v = Math.min(v, Math.sqrt(10.4 ** 2 + 2 * 6.5 * Math.max(0, S[k] - s)));
        return v;
      }),
    };
  },
};

const readout = document.createElement('div'),
  film = params.get('film')?.split(',').map(Number);

readout.style.cssText =
  'position:absolute;left:16px;bottom:14px;font:12px/1.45 ui-monospace,Menlo,monospace;color:#fff;text-shadow:0 1px 2px #000;white-space:pre;z-index:3';

if (film && navigator.webdriver) params.set('frames', String(Math.ceil((film[0] + film[1] * film[2]) * 60) + 4));

gamelab(async (ctx, L) => {
  const input = createInput(ctx);
  ctx.input = input;
  const phys = (ctx.physics = createPhysics(ctx)) as World,
    player = (ctx.player = new Player(ctx)),
    camera = (ctx.camera = createCamera(ctx)),
    name = params.get('script'),
    script = name ? (SCRIPTS[name] ?? SCRIPTS.town)() : null;
  const set = (ctx.settings = { ...ctx.settings } as any);
  /* a copy: the lab never writes into the player's saved settings */ for (const [q, k] of [
    ['tc', 'tc'],
    ['stability', 'stability'],
    ['assist', 'steeringAssist'],
    ['brakeassist', 'brakeAssist'],
    ['fovy', 'fov'],
    ['shake', 'shake'],
  ] as const)
    if (params.has(q)) set[k] = num(q, 1);
  set.gearbox = params.get('gearbox') ?? 'auto';
  set.damage = params.get('damage') !== '0';
  if (params.has('view')) camera.mode = params.get('view') as any;
  camera.film.only = params.get('take') as any;
  ctx.city.ground = (x, z, y = 40) => {
    const h = phys.ray([x, y + 1.2, z], [0, -1, 0], 60, ['ground']);
    return { y: h?.pos[1] ?? 0, n: h?.normal ?? [0, 1, 0], tag: h?.tag ?? 'asphalt', deck: false };
  };
  const at = script?.at ?? (params.has('pad') ? [PX, 60, 0] : (params.get('at') ?? '-12,415,0').split(',').map(Number));
  player.pos = [at[0], 0, at[1]];
  player.yaw = at[2] ?? 0;
  let draw: (p: Player) => void,
    step: ReturnType<typeof clutter>,
    t = 0,
    paint = () => {};
  const keys: [keyof KeySet, string][] = [
    ['left', 'KeyA'],
    ['right', 'KeyD'],
    ['gas', 'KeyW'],
    ['stop', 'KeyS'],
    ['hand', 'Space'],
  ];
  const lab: Module = {
    name: 'lab',
    fixed(h) {
      paint = step(h);
      if (!script || Math.round(t / h) % 2) {
        t += h;
        return;
      }
      t += h;
      const k = script.keys(t, player);
      for (const [n, code] of keys) k[n] ? input.press(code) : input.release(code);
    },
    update() {
      draw(player);
      paint();
      const e = params.get('eye')?.split(',').map(Number);
      if (e) {
        const c = ctx.r.camera,
          q = quat.fromYaw(player.yaw),
          o = quat.rot(q, [e[0], e[1], e[2]]);
        c.pos = [player.pos[0] + o[0], player.pos[1] + o[1], player.pos[2] + o[2]];
        c.target = [player.pos[0], player.pos[1] + 0.5, player.pos[2]];
        c.up = [0, 1, 0];
        c.fovY = num('fov', 40) / 57.3;
      } // fixed eye beside the car, for looking at wheels and roll
      if (params.get('tel') === '0') return;
      const p = player,
        c = p.car,
        R = c.R,
        a = p.accel,
        g = (k: number) => (a[0] * R[k] + a[1] * R[k + 1] + a[2] * R[k + 2]) / 9.81,
        bar = (x: number) => '#'.repeat(Math.round(clamp(x) * 10)).padEnd(10, '.');
      readout.textContent = `${Math.abs(p.speed * 3.6)
        .toFixed(0)
        .padStart(
          3,
        )} km/h  gear ${p.gear}  ${p.rpm.toFixed(0)} rpm   t ${t.toFixed(2)} s\nsteer ${ctx.input.steer.toFixed(2)}  wheel ${(p.wheels[0].steer * 57.3).toFixed(1)}  gas ${bar(p.throttle)} brake ${bar(p.brake)}\ng lat ${(-g(0)).toFixed(2)} long ${(-g(6)).toFixed(2)}   slip angle ${(p.driftAngle * 57.3).toFixed(0)}  drift ${p.driver.drift.toFixed(1)}  slide ${p.wheels.map(w => w.slide.toFixed(1)).join(' ')}\n${p.wheels.map(w => (w.load / 1000).toFixed(1) + 'kN').join(' ')}  ${p.wheels[0].tag}  ${c.absActive > 0.1 ? 'ABS ' : ''}${c.tcActive > 0.1 ? 'TC ' : ''}${p.drs > 0.5 ? 'DRS ' : ''}${p.airborne > 0 ? 'AIR ' : ''}${p.rewinding > 0 ? 'REWIND' : ''}  physics ${phys.stats.stepMs.toFixed(2)} ms/step  ${phys.stats.pieces}+${phys.stats.waiting} colliders`;
    },
  };
  if (film) contactSheet(L.r, film, () => t);
  const world: Module = {
    name: 'lab-world',
    async init() {
      provingGround(ctx.r, phys);
      if (params.get('town') !== '0') await townColliders(phys);
      draw = boxCar(ctx.r);
      step = clutter(ctx, phys);
      step(0)();
    },
  };
  const ready: Module = {
    name: 'lab-ready',
    init() {
      ctx.ui.append(readout);
      if (script?.kmh) player.teleport([at[0], 0, at[1]], at[2], script.kmh / 3.6);
      (window as any).__game = { ctx, player, phys, camera, input };
    },
  };
  return [input, phys, world, player, camera, lab, ready];
});

/** Copy the picture into a grid at fixed times, so motion can be judged from one screenshot. */
function contactSheet(r: Renderer, [t0, dt, n]: number[], time: () => number) {
  const proto = Object.getPrototypeOf(r),
    draw = proto.render,
    src = r.gpu.canvas as HTMLCanvasElement,
    cols = n <= 4 ? 2 : n <= 9 ? 3 : 4,
    rows = Math.ceil(n / cols),
    sheet = document.createElement('canvas'),
    c = sheet.getContext('2d')!;
  let k = 0;
  sheet.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9;display:none';
  document.body.append(sheet);
  proto.render = function (h: number) {
    draw.call(this, h);
    if (this !== r || k >= n || time() < t0 + k * dt) return;
    if (!k) {
      sheet.width = innerWidth * 2;
      sheet.height = innerHeight * 2;
    }
    const w = sheet.width / cols,
      hh = sheet.height / rows,
      x = (k % cols) * w,
      y = Math.floor(k / cols) * hh,
      s = Math.min(src.width / w, src.height / hh),
      sw = w * s,
      sh = hh * s;
    c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, x, y, w - 2, hh - 2);
    c.font = '20px ui-monospace,Menlo';
    c.fillStyle = '#fff';
    c.strokeStyle = '#000';
    c.lineWidth = 3;
    const label = `${time().toFixed(2)} s  ${readout.textContent!.slice(0, 26).trim()}`;
    c.strokeText(label, x + 10, y + 26);
    c.fillText(label, x + 10, y + 26);
    if (++k >= n) sheet.style.display = 'block';
  };
}
