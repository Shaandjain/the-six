import { packLoad, type PackArray } from '../../core/pack';
import { quat, type Vec3 } from '../../core/math';
import { rng } from '../../core/rng';
import { MAT } from '../../materials/table';
import { StructData } from '../../gpu/layout';
import type { Block } from '../../render/instances';
import { MeshBuilder } from '../../render/instances';
import type { LightDesc } from '../../render/lights';
import type { Renderer } from '../../render/renderer';
import { WorldMeshBuilder } from '../../render/statics';
import { BuildingLayout } from '../../render/structs';

/** The lab city: real downtown massing plus everything indirect light feeds on in the game (building records, lit
 *  windows, lamps, cars, canopies). */
type Wall = { albedo: Vec3; glass: number; floor: number };

/** linear diffuse albedo, share of the wall that is window, storey height */
const WALLS: Record<string, Wall> = {
  brick_red: { albedo: [0.27, 0.105, 0.065], glass: 0.24, floor: 3.4 },
  brick_buff: { albedo: [0.4, 0.3, 0.18], glass: 0.24, floor: 3.4 },
  brick_dark: { albedo: [0.14, 0.085, 0.065], glass: 0.24, floor: 3.4 },
  limestone: { albedo: [0.45, 0.41, 0.34], glass: 0.28, floor: 4 },
  stucco: { albedo: [0.55, 0.52, 0.46], glass: 0.22, floor: 3.2 },
  precast: { albedo: [0.42, 0.4, 0.37], glass: 0.42, floor: 3.9 },
  metal_panel: { albedo: [0.5, 0.51, 0.53], glass: 0.5, floor: 3.9 },
  granite: { albedo: [0.27, 0.22, 0.2], glass: 0.4, floor: 4 },
  metal_dark: { albedo: [0.045, 0.043, 0.04], glass: 0.62, floor: 3.9 },
};

const GROUND = new Set([MAT.asphalt, MAT.sidewalk, MAT.curb, MAT.paint_yellow, MAT.paint_white]),
  X0 = -620,
  Z0 = -560,
  W = 1240,
  H = 1460;

export interface Car {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  color: Vec3;
}

export interface Town {
  buildings: number;
  lamps: LightDesc[];
  cars: Car[];
  step(dt: number): void;
}

/** Group a chunk's triangles into buildings: walls of one material that share corners, then upper tiers and roofs into
 *  the walls they sit on. */
function segment(v: Uint32Array, i: Uint32Array) {
  const f = new Float32Array(v.buffer, v.byteOffset, v.length),
    n = i.length / 3,
    up = new Int32Array(n).map((_, k) => k),
    find = (a: number) => {
      while (up[a] !== a) a = up[a] = up[up[a]];
      return a;
    };
  const mat = (t: number) => v[i[t * 3] * 8 + 6],
    corner = new Map<number, number>(),
    key = (o: number, m: number) => ((Math.round(f[o] * 4) + 8192) * 16384 + Math.round(f[o + 2] * 4) + 8192) * 64 + m;
  const roofs: number[] = [],
    walls: number[] = [];
  for (let t = 0; t < n; t++) {
    const m = mat(t);
    if (GROUND.has(m)) continue;
    (m === MAT.roof_gravel ? roofs : walls).push(t);
  }
  for (const t of walls)
    for (let c = 0; c < 3; c++) {
      const k = key(i[t * 3 + c] * 8, mat(t)),
        q = corner.get(k);
      if (q === undefined) corner.set(k, t);
      else up[find(t)] = find(q);
    }
  type G = {
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    y0: number;
    y1: number;
    mat: number;
    tris: number[];
    id: number;
  };
  const groups = new Map<number, G>();
  const grow = (g: G, t: number) => {
    for (let c = 0; c < 3; c++) {
      const o = i[t * 3 + c] * 8;
      g.x0 = Math.min(g.x0, f[o]);
      g.x1 = Math.max(g.x1, f[o]);
      g.y0 = Math.min(g.y0, f[o + 1]);
      g.y1 = Math.max(g.y1, f[o + 1]);
      g.z0 = Math.min(g.z0, f[o + 2]);
      g.z1 = Math.max(g.z1, f[o + 2]);
    }
    g.tris.push(t);
  };
  const fresh = (m: number): G => ({
    x0: 1e9,
    x1: -1e9,
    z0: 1e9,
    z1: -1e9,
    y0: 1e9,
    y1: -1e9,
    mat: m,
    tris: [],
    id: 0,
  });
  for (const t of walls) {
    const r = find(t);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = fresh(mat(t))));
    grow(g, t);
  }
  const all = [...groups.values()],
    base = all.filter(g => g.y0 < 2),
    area = (g: G) => (g.x1 - g.x0) * (g.z1 - g.z0),
    under = (x: number, z: number, y: number, m?: number) =>
      base
        .filter(
          g =>
            (m === undefined || g.mat === m) &&
            x > g.x0 - 0.5 &&
            x < g.x1 + 0.5 &&
            z > g.z0 - 0.5 &&
            z < g.z1 + 0.5 &&
            y > g.y0 + 1,
        )
        .sort((a, b) => area(a) - area(b))[0];
  for (const g of all)
    if (g.y0 >= 2) {
      const b = under((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2, g.y1, g.mat);
      if (b) for (const t of g.tris) grow(b, t);
      else {
        g.y0 = 0;
        base.push(g);
      }
    }
  for (const t of roofs) {
    const o = [0, 1, 2].map(c => i[t * 3 + c] * 8),
      g = under((f[o[0]] + f[o[1]] + f[o[2]]) / 3, (f[o[0] + 2] + f[o[1] + 2] + f[o[2] + 2]) / 3, f[o[0] + 1] + 2);
    if (g) grow(g, t);
  }
  return base;
}

export async function addTown(r: Renderer): Promise<Town> {
  const d = r.gpu.device,
    p = await r.track(packLoad('/lab/downtown.pack')),
    names = Object.fromEntries(Object.entries(MAT).map(([k, m]) => [m, k])),
    R = rng(11),
    rec: StructData<typeof BuildingLayout.fields>[] = [];
  r.surfaces.register({
    name: 'gi_town',
    code: '/src/gi/lab/town.surface.wgsl',
    vertex: 'world',
    hfFn: true,
    passes: ['gbuffer', 'shadow', 'hf', 'cube'],
    defines: { MAT_ASPHALT: MAT.asphalt + 'u', MAT_YELLOW: MAT.paint_yellow + 'u' },
  });
  const road = new Uint8Array(W * H);
  p.meta.chunks.forEach((c: { min: Vec3; max: Vec3 }, k: number) => {
    const raw = p.arrays['v' + k] as PackArray,
      v = new Uint32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4),
      i = p.arrays['i' + k] as Uint32Array,
      f = new Float32Array(v.buffer, v.byteOffset, v.length);
    for (const g of segment(v, i)) {
      const w = WALLS[names[g.mat]] ?? WALLS.precast,
        h = g.y1 - g.y0,
        tall = h > 24,
        s = new StructData(BuildingLayout),
        seed = R(),
        shop = h > 5 ? (tall ? 5.5 : 4.2) : 0,
        wy = tall ? 0.72 : 0.55,
        wx = Math.min(0.95, w.glass / wy),
        k3 = 0.85 + 0.3 * R(),
        a = w.albedo.map(x => x * k3) as Vec3;
      const lit = tall ? 0.55 : 0.5,
        L = tall ? 2 : 1.4,
        on = w.glass * lit * L,
        warm = tall ? [1, 0.94, 0.8] : [1.15, 0.95, 0.62];
      s.set('dims', g.y0, h, w.floor, shop);
      s.set('bay', tall ? 1.6 + R() * 1.6 : 1.9 + R(), wx, wy, 0.15);
      s.set('misc', 0.25, 0.6, lit, seed);
      s.set('wallTint', a[0], a[1], a[2], 0);
      s.set('trimTint', 1, 1, 1, 0);
      s.set('glass', 0.7, 0.8, 0.85, 0.35);
      s.set(
        'avg',
        a[0] * (1 - w.glass) + 0.03 * w.glass,
        a[1] * (1 - w.glass) + 0.035 * w.glass,
        a[2] * (1 - w.glass) + 0.04 * w.glass,
        w.glass,
      );
      s.set('night', on * warm[0], on * warm[1], on * warm[2], R() < 0.8 ? (tall ? 0.7 : 0.6 + 1.6 * R()) : 0.04);
      s.set('axis', 1, 0, (g.x1 - g.x0) / 2, (g.z1 - g.z0) / 2);
      rec.push(s);
      for (const t of g.tris) for (let c = 0; c < 3; c++) v[i[t * 3 + c] * 8 + 7] = rec.length;
    }
    for (let t = 0; t < i.length; t += 3)
      if (v[i[t] * 8 + 6] === MAT.asphalt) {
        // rasterise the roadway, to find curbs
        const q = [0, 1, 2].map(c => [f[i[t + c] * 8] - X0, f[i[t + c] * 8 + 2] - Z0]),
          lo = [0, 1].map(a => Math.max(0, Math.floor(Math.min(...q.map(x => x[a]))))),
          hi = [0, 1].map(a => Math.ceil(Math.max(...q.map(x => x[a])))),
          e = (a: number[], b: number[], x: number, y: number) =>
            (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
        for (let y = lo[1]; y <= Math.min(H - 1, hi[1]); y++)
          for (let x = lo[0]; x <= Math.min(W - 1, hi[0]); x++) {
            const s = [
              e(q[0], q[1], x + 0.5, y + 0.5),
              e(q[1], q[2], x + 0.5, y + 0.5),
              e(q[2], q[0], x + 0.5, y + 0.5),
            ];
            if (s.every(k => k >= 0) || s.every(k => k <= 0)) road[y * W + x] = 1;
          }
      }
    r.statics.add({ surface: 'gi_town', vertices: v, indices: i, min: c.min, max: c.max, hf: true, tag: 'downtown' });
  });
  const bytes = new Uint8Array(BuildingLayout.size * Math.max(1, rec.length));
  rec.forEach((s, k) => bytes.set(new Uint8Array(s.buf), k * BuildingLayout.size));
  const buf = d.createBuffer({
    label: 'buildings',
    size: bytes.length,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  d.queue.writeBuffer(buf, 0, bytes);
  r.setBuildings(buf);

  // ---- street lamps on both curbs of the main streets, staggered every 30 m
  const isRoad = (x: number, z: number) => road[Math.floor(z - Z0) * W + Math.floor(x - X0)] === 1,
    streets: [number, number, number, number][] = [
      [-13, 720, -14, 70],
      [-60, 0, -62, -540],
      [-600, 430, 600, 430],
      [-600, 51, 600, 51],
      [183, 800, 183, -540],
      [-600, 137, 600, 137],
      [-600, 283, 600, 283],
      [-600, 580, 480, 580],
      [-600, -404, 220, -404],
      [283, 280, 279, -100],
    ];
  const lamps: LightDesc[] = [],
    poles: [number, number, number][] = [];
  for (const [ax, az, bx, bz] of streets) {
    const len = Math.hypot(bx - ax, bz - az),
      dx = (bx - ax) / len,
      dz = (bz - az) / len;
    for (let s = 8, side = 1; s < len; s += 15, side = -side) {
      const cx = ax + dx * s,
        cz = az + dz * s,
        nx = -dz * side,
        nz = dx * side;
      if (!isRoad(cx, cz)) continue;
      let w = 0;
      while (w < 20 && isRoad(cx + nx * w, cz + nz * w)) w += 0.5;
      if (w > 13 || w < 3) continue;
      const x = cx + nx * (w + 0.8),
        z = cz + nz * (w + 0.8);
      poles.push([x, z, Math.atan2(nz, -nx)]);
      lamps.push({
        type: 'spot',
        pos: [x - nx * 2.2, 7.9, z - nz * 2.2],
        dir: [0, -1, 0],
        color: [1, 0.8, 0.56],
        intensity: 3000,
        radius: 30,
        inner: 0.9,
        outer: 1.35,
        size: 0.15,
        street: true,
      });
    }
  }
  const pm = new MeshBuilder();
  pm.cylinder([0, 0, 0], 0.1, 0.06, 8, 12, MAT.steel, 0xff505050);
  pm.box([1.1, 8, 0], [1.1, 0.04, 0.04], MAT.steel, 0xff505050);
  pm.box([2.2, 7.96, 0], [0.35, 0.05, 0.14], MAT.steel, 0xff303030);
  const inst = r.instances,
    mesh = (m: MeshBuilder) => {
      const b = m.build();
      return inst.addMesh(b.vertices, b.indices);
    },
    pole = inst.addBlock(
      inst.defineType({
        name: 'gi_pole',
        parts: [{ surface: 'mesh_basic', lods: [{ mesh: mesh(pm), maxDist: 500 }] }],
      }),
      poles.length,
    );
  poles.forEach(([x, z, a], k) => inst.set(pole, k, [x, 0.15, z], quat.fromYaw(a), 1));
  inst.commit(pole);
  r.lights.groups.add(lamps);

  // ---- cars: a parked row and traffic on Bay and King, box occluders for all of them
  const cm = new MeshBuilder(),
    body = 0xffffffff,
    dark = 0xff202020;
  cm.box([0, 0.62, 0], [0.92, 0.3, 2.25], MAT.stucco, body);
  cm.box([0, 1.12, 0.2], [0.76, 0.24, 1.15], MAT.metal_dark, 0xff303030);
  cm.box([0, 1.38, 0.2], [0.74, 0.03, 1.05], MAT.stucco, body);
  for (const x of [-0.8, 0.8]) for (const z of [-1.4, 1.4]) cm.box([x, 0.33, z], [0.13, 0.33, 0.33], MAT.rubber, dark);
  for (const x of [-0.6, 0.6]) {
    cm.box([x, 0.72, 2.26], [0.2, 0.06, 0.01], MAT.steel | 0x10000, 0xff101060);
    cm.box([x, 0.66, -2.26], [0.18, 0.07, 0.01], MAT.steel | 0x10000, 0xffb0c0d0);
  }
  const paint: Vec3[] = [
      [0.75, 0.75, 0.74],
      [0.02, 0.02, 0.022],
      [0.35, 0.36, 0.37],
      [0.45, 0.03, 0.02],
      [0.03, 0.08, 0.3],
      [0.12, 0.12, 0.13],
    ],
    cars: Car[] = [],
    srgb = (c: Vec3) => {
      const b = c.map(x => Math.round(255 * Math.min(1, (x / 0.55) ** (1 / 2.2))));
      return (0xff000000 | (b[2] << 16) | (b[1] << 8) | b[0]) >>> 0;
    };
  const lane = (x: number, z: number, yaw: number, speed: number) => {
    if (isRoad(x, z)) cars.push({ x, z, yaw, speed, color: paint[Math.floor(R() * paint.length)] });
  };
  for (let z = 700; z > 80; z -= 17 + R() * 26) {
    lane(-11.8, z, 0, 11);
    lane(-16.4, z - 9, Math.PI, 11);
  }
  for (let x = -580; x < 580; x += 19 + R() * 30) {
    lane(x, 426.5, Math.PI / 2, 9);
    lane(x + 7, 433.5, -Math.PI / 2, 9);
    lane(x + 3, 134, -Math.PI / 2, 12);
  }
  for (let z = 380; z > -300; z -= 21 + R() * 30) {
    lane(180, z, Math.PI, 8);
    lane(186.5, z + 6, 0, 8);
  }
  for (const [z, color] of [
    [396, paint[3]],
    [389.5, paint[0]],
    [382, paint[4]],
    [370, paint[1]],
  ] as const)
    cars.push({ x: -8.9, z, yaw: 0, speed: 0, color }); // parked where view=car looks
  const ct = inst.defineType({
      name: 'gi_car',
      parts: [{ surface: 'mesh_basic', lods: [{ mesh: mesh(cm), maxDist: 600 }] }],
    }),
    cb: Block = inst.addBlock(ct, cars.length, true);

  // ---- entrance canopies: thin overhead slabs, open on three sides
  const w = new WorldMeshBuilder();
  for (const [x, z, hx, hz] of [
    [-27.5, 398, 2.2, 7],
    [0.4, 455, 2, 9],
    [-29, 96, 2.4, 10],
    [60, 420.5, 9, 1.8],
  ] as const)
    slab(w, [x, 4.35, z], [hx, 0.18, hz], MAT.metal_dark);
  r.statics.add({ surface: 'world_basic', ...w.build(), hf: true, tag: 'deck' });
  return {
    buildings: rec.length,
    lamps,
    cars,
    step: dt =>
      cars.forEach((c, k) => {
        c.x -= Math.sin(c.yaw) * c.speed * dt;
        c.z -= Math.cos(c.yaw) * c.speed * dt;
        inst.set(cb, k, [c.x, 0, c.z], quat.fromYaw(c.yaw), 1, srgb(c.color));
        r.boxes.push({
          pos: [c.x, 0.76, c.z],
          yaw: c.yaw,
          half: [0.92, 0.66, 2.25],
          color: c.color.map(x => x * 0.7 + 0.01) as Vec3,
        });
      }),
  };
}

/** Axis-aligned box as static world geometry. */
export function slab(b: WorldMeshBuilder, c: Vec3, h: Vec3, mat: number, tint = 0) {
  const m = new MeshBuilder();
  m.box(c, h, mat);
  const o = b.n;
  for (let k = 0; k < m.n; k++)
    b.vert(
      m.f[k * 8],
      m.f[k * 8 + 1],
      m.f[k * 8 + 2],
      m.u[k * 8 + 3],
      m.f[k * 8] + m.f[k * 8 + 2],
      -m.f[k * 8 + 1],
      mat,
      tint,
    );
  for (let k = 0; k < m.idx.length; k += 3) b.tri(o + m.idx[k], o + m.idx[k + 1], o + m.idx[k + 2]);
}
