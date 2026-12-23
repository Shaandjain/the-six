/** Smoke test of the game loop with stand-in modules: a box drives itself around downtown while the camera follows. */
import { gamelab } from './gamelab';
import { MeshBuilder } from '../render/instances';
import type { Module } from '../game/api';
import { v3, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';

gamelab(ctx => {
  const r = ctx.r,
    m = new MeshBuilder();
  m.box([0, 0.5, 0], [0.95, 0.35, 2.28], MAT.steel, 0xffb8620a);
  m.box([0, 1.05, 0.2], [0.72, 0.25, 1.1], MAT.steel, 0xff201810);
  const mesh = r.instances.addMesh(...(Object.values(m.build()) as [Float32Array, Uint32Array])),
    type = r.instances.defineType({
      name: 'boxcar',
      parts: [{ surface: 'mesh_basic', lods: [{ mesh, maxDist: 500 }], shadowDist: 120 }],
    }),
    b = r.instances.addBlock(type, 1, true);
  const drive: Module = {
    name: 'drive',
    fixed(h) {
      const p = ctx.player;
      p.speed += (14 - p.speed) * h * 0.4;
      p.pos = [p.pos[0] - Math.sin(p.yaw) * p.speed * h, 0, p.pos[2] - Math.cos(p.yaw) * p.speed * h];
    },
  };
  const cam: Module = {
    name: 'cam',
    update() {
      const p = ctx.player,
        bk: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
      r.camera.pos = v3.add(p.pos, [bk[0] * 6.4, 1.9, bk[2] * 6.4]);
      r.camera.target = v3.add(p.pos, [-bk[0] * 4, 0.9, -bk[2] * 4]);
      r.instances.set(b, 0, p.pos, p.quat, 1);
      r.boxes.push({
        pos: v3.add(p.pos, [0, 0.65, 0]),
        yaw: p.yaw,
        half: [0.95, 0.6, 2.28],
        color: [0.05, 0.12, 0.45],
      });
    },
  };
  return [drive, cam];
});
