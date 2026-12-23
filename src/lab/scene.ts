import { lab } from './harness';
import { WorldMeshBuilder } from '../render/statics';
import { MeshBuilder } from '../render/instances';
import { packOct, quat, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { rng } from '../core/rng';

/** Synthetic street canyon: ground, box buildings, spheres of varying roughness, lamps. Exercises every engine path
 *  without city data. */
lab(async ({ r }) => {
  const b = new WorldMeshBuilder(),
    R = rng(7),
    up = packOct(0, 1, 0);
  const g = [
    [-300, 300],
    [300, 300],
    [300, -300],
    [-300, -300],
  ].map(([x, z]) => b.vert(x, 0, z, up, x, z, MAT.asphalt));
  b.quad(g[0], g[1], g[2], g[3]);
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number, tint = 0) => {
    const F = (n: Vec3, p: Vec3[]) => {
      const N = packOct(...n),
        v = p.map(q =>
          b.vert(q[0], q[1], q[2], N, n[1] ? q[0] : n[0] ? q[2] * -n[0] : q[0] * n[2], n[1] ? q[2] : -q[1], m, tint),
        );
      b.quad(v[0], v[1], v[2], v[3]);
    };
    F(
      [0, 1, 0],
      [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
    );
    F(
      [1, 0, 0],
      [
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
    );
    F(
      [-1, 0, 0],
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
    );
    F(
      [0, 0, 1],
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
    );
    F(
      [0, 0, -1],
      [
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
      ],
    );
  };
  for (const s of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const z = 60 - i * 26,
        h = 10 + R() * 50,
        w = 18 + R() * 8;
      box(
        s > 0 ? 14 : -14 - w,
        0,
        z - 24,
        s > 0 ? 14 + w : -14,
        h,
        z,
        [MAT.brick_red, MAT.brick_buff, MAT.limestone, MAT.precast, MAT.stucco][Math.floor(R() * 5)],
        i === 3 ? 0xff2030c0 : 0,
      );
    }
  const m = b.build();
  r.statics.add({ surface: 'world_basic', ...m, hf: true, tag: 'test' });
  const s = new MeshBuilder(),
    N = 32;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N * 2; i++) {
      const t = (j / N) * Math.PI,
        p = (i / N) * Math.PI,
        n: Vec3 = [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)];
      s.vert(n, n, [p * 2, t * 2], MAT.steel, 0xffffffff, [-Math.sin(p), 0, Math.cos(p)]);
    }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N * 2; i++) {
      const a = j * (N * 2 + 1) + i;
      s.quad(a, a + 1, a + N * 2 + 2, a + N * 2 + 1);
    }
  const sm = r.instances.addMesh(...(Object.values(s.build()) as [Float32Array, Uint32Array])),
    ty = r.instances.defineType({
      name: 'ball',
      parts: [{ surface: 'mesh_basic', lods: [{ mesh: sm, maxDist: 400 }] }],
    });
  const bl = r.instances.addBlock(ty, 7);
  for (let i = 0; i < 7; i++)
    r.instances.set(
      bl,
      i,
      [-6 + i * 2, 0.8, 20],
      quat.identity(),
      0.8,
      [0xffffffff, 0xff2030e0, 0xff30c040, 0xffe08030, 0xff20a0f0, 0xff808080, 0xff101010][i],
    );
  r.instances.commit(bl);
  const p = new MeshBuilder();
  p.cylinder([0, 0, 0], 0.09, 0.06, 7, 12, MAT.steel, 0xff606060);
  p.box([0.9, 7, 0], [0.9, 0.04, 0.04], MAT.steel, 0xff606060);
  p.box([1.8, 6.94, 0], [0.3, 0.05, 0.12], MAT.steel | 0x10000, 0xffb0d8ff);
  const pm = r.instances.addMesh(...(Object.values(p.build()) as [Float32Array, Uint32Array])),
    pt = r.instances.defineType({
      name: 'pole',
      parts: [{ surface: 'mesh_basic', lods: [{ mesh: pm, maxDist: 900 }] }],
    }),
    pb = r.instances.addBlock(pt, 24),
    L = [];
  for (let i = 0; i < 24; i++) {
    const sd = i & 1 ? 1 : -1,
      z = 55 - (i >> 1) * 26;
    r.instances.set(pb, i, [sd * 10, 0, z], quat.fromYaw(sd > 0 ? Math.PI : 0), 1);
    L.push({
      type: 'spot' as const,
      pos: [sd * 8.2, 6.8, z] as Vec3,
      dir: [0, -1, 0] as Vec3,
      color: [1, 0.78, 0.5] as Vec3,
      intensity: 2600,
      radius: 26,
      inner: 0.7,
      outer: 1.25,
      street: true,
    });
  }
  r.instances.commit(pb);
  r.lights.groups.add(L);
  const dc = new WorldMeshBuilder();
  for (let i = 0; i < 40; i++) {
    const z = 60 - i * 9,
      q = [
        [-0.07, z],
        [0.07, z],
        [0.07, z - 3],
        [-0.07, z - 3],
      ].map(([x, zz]) => dc.vert(x, 0, zz, up, x, zz, MAT.paint_white, 0xf0ffffff));
    dc.quad(q[0], q[1], q[2], q[3]);
  }
  r.statics.add({ surface: 'decal_basic', ...dc.build(), shadow: false, cube: false });
  const gt = r.instances.defineType({
      name: 'glassball',
      parts: [{ surface: 'glass_basic', lods: [{ mesh: sm, maxDist: 200 }], shadow: false }],
    }),
    gb = r.instances.addBlock(gt, 1, true);
  r.instances.set(gb, 0, [2.5, 1.1, 26], quat.identity(), 1.1, 0x30ffffff);
  r.camera.pos = [3, 1.7, 34];
  r.camera.target = [-0.5, 3.2, 0];
  return () => r.instances.set(gb, 0, [2.5, 1.1, 26], quat.identity(), 1.1, 0x30ffffff);
});
