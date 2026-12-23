import type { Renderer } from '../render/renderer';
import { MeshBuilder, type Block } from '../render/instances';
import { WorldMeshBuilder } from '../render/statics';
import type { LightDesc } from '../render/lights';
import { genMips } from '../gpu/textures';
import { packOct, quat, v3, type Quat, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { rng } from '../core/rng';
import { addDowntown } from './downtown';

/** Test set for the post module: Bay Street from Queens Quay side to Queen, with everything that is hard to resolve:
 *  overhead wires, poles, lane dashes, railings, lettering, moving cars with spinning wheels, lamps. Bay's centre line
 *  is nearly straight between z = 520 and z = 100. */
export const bayX = (z: number) => -12.4 - (3.1 * (520 - z)) / 420;
const UP = packOct(0, 1, 0);

function tube(b: WorldMeshBuilder, p: Vec3, q: Vec3, r: number, mat: number, tint: number, seg = 6) {
  const d = v3.norm(v3.sub(q, p)),
    a = v3.norm(v3.cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    c = v3.cross(d, a),
    id: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2,
      n = v3.add(v3.scale(a, Math.cos(t)), v3.scale(c, Math.sin(t))),
      N = packOct(...n),
      o = v3.scale(n, r);
    id.push(
      b.vert(p[0] + o[0], p[1] + o[1], p[2] + o[2], N, 0, 0, mat, tint),
      b.vert(q[0] + o[0], q[1] + o[1], q[2] + o[2], N, 0, 0, mat, tint),
    );
  }
  for (let i = 0; i < seg; i++) b.quad(id[i * 2], id[i * 2 + 2], id[i * 2 + 3], id[i * 2 + 1]);
}

const WORDS = [
  'BAY ST',
  'KING ST W',
  'ADELAIDE ST W',
  'RICHMOND ST W',
  'QUEEN ST W',
  'PATH',
  'Espresso & Bagels',
  'NO STOPPING 7am-9am',
  'Union Station',
  'One Way',
  'BIKES EXCEPTED',
  'Dry Cleaning',
  'OPEN 24 HOURS',
  'Parking $4 / 30 min',
  'Fresh Sushi',
  'TELLER HOURS',
];

function signAtlas(d: GPUDevice) {
  const c = new OffscreenCanvas(1024, 2048),
    g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  WORDS.forEach((w, i) => {
    const y = i * 128,
      dark = i % 3 !== 1;
    g.fillStyle = dark ? ['#123a7a', '#0c5c3a', '#1b1b1d'][i % 3 === 0 ? ((i / 3) % 3) | 0 : 2] : '#f2f0ea';
    g.fillRect(0, y, 1024, 128);
    g.fillStyle = dark ? '#fff' : '#141414';
    g.font = `600 ${w.length > 14 ? 72 : 92}px Helvetica`;
    g.fillText(w, 512, y + 68, 990);
  });
  const t = d.createTexture({
    label: 'lab-signs',
    size: [1024, 2048],
    format: 'rgba8unorm-srgb',
    mipLevelCount: 8,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  d.queue.copyExternalImageToTexture({ source: c }, { texture: t }, [1024, 2048]);
  genMips(d, t);
  return t;
}

/** A covered stretch of Bay from z = 330 to 250, for the way exposure follows from light into dark and out again. */
export function addUnderpass(r: Renderer) {
  const b = new WorldMeshBuilder(),
    c = bayX(290),
    W = 9,
    H = 5.2,
    face = (p: Vec3[], n: Vec3) => {
      const N = packOct(...n),
        v = p.map(q => b.vert(q[0], q[1], q[2], N, q[2], q[0] + q[1], MAT.concrete, 0xffb8b4ae));
      b.quad(v[0], v[1], v[2], v[3]);
    };
  for (const [y, n] of [
    [H, -1],
    [H + 1.2, 1],
  ] as const)
    face(
      n < 0
        ? [
            [c - W, y, 330],
            [c - W, y, 250],
            [c + W, y, 250],
            [c + W, y, 330],
          ]
        : [
            [c - W, y, 330],
            [c + W, y, 330],
            [c + W, y, 250],
            [c - W, y, 250],
          ],
      [0, n, 0],
    );
  for (const s of [-1, 1]) {
    const x = c + s * W,
      q: Vec3[] = [
        [x, 0, 330],
        [x, 0, 250],
        [x, H + 1.2, 250],
        [x, H + 1.2, 330],
      ];
    face(s < 0 ? [q[1], q[0], q[3], q[2]] : q, [-s, 0, 0]);
    face(s < 0 ? q : [q[1], q[0], q[3], q[2]], [s, 0, 0]);
  }
  for (const [z, n] of [
    [330, 1],
    [250, -1],
  ] as const) {
    const q: Vec3[] = [
      [c - W, H, z],
      [c + W, H, z],
      [c + W, H + 1.2, z],
      [c - W, H + 1.2, z],
    ];
    face(n > 0 ? q : [q[1], q[0], q[3], q[2]], [0, 0, n]);
  }
  r.statics.add({ surface: 'lab_plain', ...b.build(), hf: true, tag: 'underpass' });
}

export function addRain(r: Renderer, drops = 9000) {
  const R = rng(9),
    b = new WorldMeshBuilder();
  for (let i = 0; i < drops; i++) {
    const p: Vec3 = [R(), R(), R()],
      v = [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) => b.vert(p[0], p[1], p[2], UP, x, y, 0, 0));
    b.quad(v[0], v[1], v[2], v[3]);
  }
  r.surfaces.register({
    name: 'lab_rain',
    code: '/src/lab/post_rain.surface.wgsl',
    vertex: 'world',
    passes: ['forward'],
  });
  r.statics.add({
    surface: 'lab_rain',
    ...b.build(),
    min: [-1e4, -1e3, -1e4],
    max: [1e4, 1e3, 1e4],
    shadow: false,
    cube: false,
  });
}

export interface Car {
  x: number;
  z: number;
  v: number;
  dir: 1 | -1;
  tint: number;
  brake?: boolean;
}

export interface TestSet {
  cars: Car[];
  /** place every moving thing for scene time t */
  pose(t: number, player?: { pos: Vec3; yaw: number; roll?: number; dist: number }): void;
}

export async function buildSet(r: Renderer): Promise<TestSet> {
  const d = r.gpu.device;
  r.surfaces.register({
    name: 'world_basic',
    code: '/src/lab/post_town.surface.wgsl',
    vertex: 'world',
    passes: ['gbuffer', 'shadow', 'hf', 'cube'],
  });
  r.surfaces.register({
    name: 'lab_plain',
    code: '/src/surfaces/world_basic.surface.wgsl',
    vertex: 'world',
    passes: ['gbuffer', 'shadow'],
  });
  r.surfaces.register({
    name: 'lab_mesh',
    code: '/src/lab/post_mesh.surface.wgsl',
    vertex: 'mesh',
    instanced: true,
    passes: ['gbuffer', 'shadow'],
  });
  const sl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] }),
    sg = d.createBindGroup({ layout: sl, entries: [{ binding: 0, resource: signAtlas(d).createView() }] });
  r.surfaces.register({
    name: 'lab_sign',
    code: '/src/lab/post_sign.surface.wgsl',
    vertex: 'world',
    passes: ['gbuffer', 'shadow'],
    group3: { layout: sl, group: () => sg },
  });
  await addDowntown(r);
  const R = rng(3),
    b = new WorldMeshBuilder(),
    dash = new WorldMeshBuilder(),
    sign = new WorldMeshBuilder(),
    lamps: LightDesc[] = [],
    heads = new MeshBuilder(),
    steel = 0xff46484a;
  for (let z = 520; z > 40; z -= 9)
    for (const s of [-1, 1]) {
      const x = bayX(z) + s * 3.5,
        v = [
          [-0.05, 0],
          [0.05, 0],
          [0.05, -3],
          [-0.05, -3],
        ].map(([dx, dz]) => dash.vert(x + dx, 0, z + dz, UP, x + dx, z + dz, MAT.paint_white, 0xffffffff));
      dash.quad(v[0], v[1], v[2], v[3]);
    }
  // crosswalk bars and a bike lane line
  for (let i = 0; i < 9; i++) {
    const z = 300,
      x = bayX(z) - 6.6 + i * 1.6,
      v = [
        [0, 0],
        [0.6, 0],
        [0.6, -3.2],
        [0, -3.2],
      ].map(([dx, dz]) => dash.vert(x + dx, 0, z + dz, UP, x + dx, z + dz, MAT.paint_white, 0xffffffff));
    dash.quad(v[0], v[1], v[2], v[3]);
  }
  // overhead: contact wires with a little sag between span wires, poles on both sides
  const H = 5.7,
    N = 5;
  for (let z = 520; z > 40; z -= 32) {
    const c = bayX(z),
      n = bayX(z - 32);
    for (const s of [-1, 1]) {
      tube(b, [c + s * 8.6, 0, z], [c + s * 8.6, 8.4, z], 0.1, MAT.steel, steel, 10);
      tube(b, [c + s * 8.6, 7.1, z], [c + s * 1.7, H + 0.12, z], 0.005, MAT.steel, 0xff202020, 4);
      for (let i = 0; i < N; i++) {
        const at = (k: number): Vec3 => [c + (n - c) * k + s * 1.7, H - 0.28 * k * (1 - k), z - 32 * k];
        tube(b, at(i / N), at((i + 1) / N), 0.006, MAT.steel, 0xff202020, 4);
      }
      const lx = c + s * 6.3;
      tube(b, [c + s * 8.6, 8.2, z], [lx, 8.4, z], 0.035, MAT.steel, steel, 6);
      lamps.push({
        type: 'spot',
        pos: [lx, 8.3, z],
        dir: [0, -1, 0],
        color: [1, 0.86, 0.66],
        intensity: 4200,
        radius: 28,
        inner: 0.7,
        outer: 1.3,
        street: true,
      });
      heads.box([lx, 8.36, z], [0.3, 0.05, 0.12], MAT.steel, 0xff303030);
      const y = 8.305,
        q = [
          [-0.26, -0.1],
          [0.26, -0.1],
          [0.26, 0.1],
          [-0.26, 0.1],
        ].map(([dx, dz]) => heads.vert([lx + dx, y, z + dz], [0, -1, 0], [120, 0], MAT.steel | 0x10000, 0xffb8dcff));
      heads.quad(q[0], q[1], q[2], q[3]);
    }
    tube(b, [c - 1.7, H + 0.12, z], [c + 1.7, H + 0.12, z], 0.005, MAT.steel, 0xff202020, 4);
  }
  // railings beside the sidewalk
  for (const [z0, z1, s] of [
    [420, 380, 1],
    [330, 312, 1],
    [250, 215, -1],
  ] as const) {
    for (let z: number = z0; z > z1; z -= 0.12)
      tube(b, [bayX(z) + s * 7.9, 0.15, z], [bayX(z) + s * 7.9, 1.05, z], 0.008, MAT.steel, 0xff303236, 4);
    for (const y of [0.2, 1.07])
      tube(b, [bayX(z0) + s * 7.9, y, z0], [bayX(z1) + s * 7.9, y, z1], 0.02, MAT.steel, 0xff303236, 6);
  }
  // sign boards facing traffic
  let k = 0;
  for (let z = 500; z > 50; z -= 17) {
    const s = k & 1 ? 1 : -1,
      w = k % 3 ? 2.4 : 3.6,
      h = w / 8,
      x = bayX(z) + s * (k % 3 ? 7.4 : 9.4),
      y = k % 3 ? 3.1 : 4.6,
      i = k % WORDS.length,
      v0 = i / 16,
      v1 = (i + 1) / 16,
      e = k % 5 === 2 ? 6 : 0;
    const q = [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, h],
      [-w / 2, h],
    ].map(([dx, dy], c) =>
      sign.vert(x + dx, y + dy, z, packOct(0, 0, 1), c === 1 || c === 2 ? 1 : 0, c < 2 ? v1 : v0, 0, e * 100),
    );
    sign.quad(q[0], q[1], q[2], q[3]);
    tube(b, [x, 0, z - 0.06], [x, y + h, z - 0.06], 0.035, MAT.steel, steel, 6);
    k++;
  }
  r.statics.add({ surface: 'lab_plain', ...b.build(), tag: 'wires' });
  r.statics.add({ surface: 'decal_basic', ...dash.build(), shadow: false, cube: false });
  r.statics.add({ surface: 'lab_sign', ...sign.build(), cube: false });
  r.lights.groups.add(lamps);
  const add = (m: MeshBuilder) => r.instances.addMesh(...(Object.values(m.build()) as [Float32Array, Uint32Array])),
    type = (name: string, m: MeshBuilder, max = 700) =>
      r.instances.defineType({ name, parts: [{ surface: 'lab_mesh', lods: [{ mesh: add(m), maxDist: max }] }] });
  const hb = r.instances.addBlock(type('lab-heads', heads, 2000), 1);
  r.instances.set(hb, 0, [0, 0, 0], quat.identity(), 1, 0xffffffff, 100);
  r.instances.commit(hb);
  // a car that reads as a car: body, glasshouse, lamps; wheels with five spokes so their blur can be judged
  const body = new MeshBuilder(),
    PT = MAT.steel | 0x20000,
    white = 0xffffffff;
  body.box([0, 0.62, 0], [0.92, 0.3, 2.25], PT, white);
  body.box([0, 0.62, 2.0], [0.86, 0.22, 0.32], MAT.rubber, 0xff202020);
  body.box([0, 1.08, 0.25], [0.74, 0.22, 1.1], MAT.steel, 0xff2a2624);
  body.box([0, 1.31, 0.3], [0.68, 0.03, 0.85], PT, white);
  body.box([0, 1.22, 2.05], [0.85, 0.02, 0.16], MAT.carbon, 0xff181818);
  for (const s of [-1, 1]) body.box([s * 0.6, 1.0, 2.05], [0.03, 0.22, 0.1], MAT.carbon, 0xff181818);
  const lamp = (
    m: MeshBuilder,
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    L: number,
    col: number,
    f: 1 | -1,
  ) => {
    const q = [
      [-hx, -hy],
      [hx, -hy],
      [hx, hy],
      [-hx, hy],
    ].map(([dx, dy]) => m.vert([x + dx * f, y + dy, z], [0, 0, f], [L, 0], MAT.steel | 0x10000, col));
    m.quad(q[0], q[1], q[2], q[3]);
  };
  const tail = new MeshBuilder(),
    front = new MeshBuilder();
  for (const s of [-1, 1]) {
    lamp(tail, s * 0.66, 0.78, 2.33, 0.22, 0.035, 30, 0xff1808ff, 1);
    lamp(front, s * 0.68, 0.7, -2.26, 0.11, 0.07, 900, 0xfffff0e6, -1);
  }
  lamp(tail, 0, 0.86, 2.33, 0.4, 0.012, 24, 0xff1808ff, 1);
  const wheel = new MeshBuilder();
  {
    const q = quat.axis([0, 0, 1], Math.PI / 2),
      tyre = new MeshBuilder();
    tyre.cylinder([0, -0.13, 0], 0.34, 0.34, 0.26, 28, MAT.rubber, 0xff1c1c1c);
    for (let i = 0; i < tyre.n; i++) {
      const o = i * 8,
        p = quat.rot(q, [tyre.f[o], tyre.f[o + 1], tyre.f[o + 2]]);
      tyre.f[o] = p[0];
      tyre.f[o + 1] = p[1];
      tyre.f[o + 2] = p[2];
    }
    const seg = 28,
      ring = (x: number, s: number) => {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2,
            c = Math.cos(a),
            n = Math.sin(a),
            P = (u: number, w: number): Vec3 => [x, u * c - w * n, u * n + w * c],
            q4 = [P(0.02, -0.035), P(0.25, -0.022), P(0.25, 0.022), P(0.02, 0.035)].map(p =>
              wheel.vert(p, [s, 0, 0], [0, 0], MAT.steel, 0xffd0d0d0),
            );
          if (s > 0) wheel.quad(q4[0], q4[1], q4[2], q4[3]);
          else wheel.quad(q4[3], q4[2], q4[1], q4[0]);
        }
      };
    for (let i = 0; i < tyre.n; i++) {
      const o = i * 8,
        a = ((Math.min(i, 57) >> 1) / seg) * Math.PI * 2;
      void a;
      const p: Vec3 = [tyre.f[o], tyre.f[o + 1], tyre.f[o + 2]],
        side = Math.abs(p[0]) > 0.129 && i >= (seg + 1) * 2;
      wheel.vert(p, side ? [Math.sign(p[0]), 0, 0] : v3.norm([0, p[1], p[2]]), [0, 0], MAT.rubber, 0xff1c1c1c);
    }
    const off = wheel.n - tyre.n;
    for (const i of tyre.idx) wheel.idx.push(i + off);
    ring(0.134, 1);
    ring(-0.134, -1);
  }
  const n = 9,
    T = {
      body: type('lab-car', body),
      tail: type('lab-tail', tail),
      front: type('lab-front', front),
      wheel: type('lab-wheel', wheel),
    },
    B: Record<string, Block> = {
      body: r.instances.addBlock(T.body, n, true),
      tail: r.instances.addBlock(T.tail, n, true),
      front: r.instances.addBlock(T.front, n, true),
      wheel: r.instances.addBlock(T.wheel, n * 4, true),
    };
  const tints = [0xff1a1ad0, 0xffe8e8e8, 0xff303030, 0xffa05020, 0xff909498, 0xff101010, 0xffc8c8d0, 0xff2050a0],
    cars: Car[] = Array.from({ length: n - 1 }, (_, i) => ({
      dir: i & 1 ? 1 : -1,
      x: (i & 1 ? -1 : 1) * (i % 4 < 2 ? 1.8 : 5.2),
      z: 470 - i * 47 - R() * 12,
      v: 9 + R() * 5,
      tint: tints[i],
      brake: i % 4 === 0,
    }));
  const beams: LightDesc[] = Array.from({ length: n }, () => ({
    type: 'spot',
    pos: [0, -50, 0],
    dir: [0, 0, -1],
    color: [1, 0.95, 0.88],
    intensity: 16000,
    radius: 55,
    inner: 0.12,
    outer: 0.42,
    on: false,
  }));
  for (const l of beams) r.lights.dynamic.add(l);
  const put = (i: number, pos: Vec3, q: Quat, tint: number, dist: number, brake: boolean) => {
    const I = r.instances,
      night = r.env.streetLights,
      on = night > 0.05;
    I.set(B.body, i, pos, q, 1, tint);
    I.set(B.tail, i, pos, q, 1, white, brake ? 100 : on ? 22 : 2);
    I.set(B.front, i, pos, q, 1, white, on ? 100 : 12);
    for (let w = 0; w < 4; w++) {
      const o = quat.rot(q, [w & 1 ? 0.82 : -0.82, 0.34, w & 2 ? 1.35 : -1.35]);
      I.set(B.wheel, i * 4 + w, v3.add(pos, o), quat.mul(q, quat.axis([1, 0, 0], -dist / 0.34)), 1);
    }
    beams[i].on = on;
    beams[i].pos = v3.add(pos, quat.rot(q, [0, 0.7, -2.4]));
    beams[i].dir = v3.norm(quat.rot(q, [0, -0.09, -1]));
  };
  return {
    cars,
    pose(t, player) {
      cars.forEach((c, i) => {
        const z = c.z + c.dir * c.v * t;
        put(i, [bayX(z) + c.x, 0, z], quat.fromYaw(c.dir > 0 ? Math.PI : 0), c.tint, c.v * t, !!c.brake);
      });
      if (player)
        put(
          n - 1,
          player.pos,
          quat.mul(quat.fromYaw(player.yaw), quat.axis([0, 0, 1], player.roll ?? 0)),
          0xffd8d8dc,
          player.dist,
          false,
        );
      else put(n - 1, [0, -80, 0], quat.identity(), white, 0, false);
    },
  };
}
