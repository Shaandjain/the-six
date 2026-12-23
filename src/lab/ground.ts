import { lab, params } from './harness';
import { extras } from './extras';
import { MAT } from '../materials/table';
import { installMaterials } from '../materials';
import { packLoad } from '../core/pack';
import type { Renderer } from '../render/renderer';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, type Vec3 } from '../core/math';
import { addStreetPatch, CLS } from './street_patch';

/** Ground lab. ?view=<name> ?cls=local|secondary|lane... ?mat=asphalt_new ?look=tone,wear ?tracks=0 ?water=0..3
 *  ?with=sky,gi,post (other modules, when they exist) ?car=1 puts the player's car with its headlights on just below
 *  the camera (paint must light up)
 *  ?tile=-1_1,0_1 &at=x,z,yaw[,height[,pitch]] shows real city ground instead (&base=city_test/tiles for the test
 *  city), ?plain=1 draws the same triangles with the cheapest shader (to measure ours) */
export const VIEWS: Record<string, number[]> = {
  drive: [-20, 1.35, 5.0, 0, 0.6, 3.9],
  chase: [-21, 2.4, 1.7, 0, 0, 1.7],
  walk: [-6, 1.65, 9.2, 8, 0.2, 6.0],
  down: [-3, 2.2, 5.6, -1.2, -0.15, 4.6],
  curb: [-7, 0.9, 5.2, -4.2, -0.1, 7.2],
  high: [-20, 14, 20, 0, 0, 0],
  sun: [22, 1.35, 5.0, 0, 0.5, 4.4],
  lane: [9.8, 1.6, 26, 9.8, 0.3, 10],
  slab: [-10, 1.7, 4.6, -5, -0.1, 1.2],
};

const plain = params.has('plain') ? 'world_basic' : '';

/** open water around a quay: 0 lake 1 harbour 2 river 3 pool */
function addWater(r: Renderer, kind: number) {
  const b = new WorldMeshBuilder(),
    g = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    R = 9000,
    N = 24;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const f = (k: number) => {
        const t = (k / N) * 2 - 1;
        return Math.sign(t) * Math.abs(t) ** 4 * R;
      };
      b.vert(f(i), -0.2, f(j), up, f(i), f(j), kind);
      if (i && j) {
        const a = b.n - 1;
        b.quad(a, a - N - 1, a - N - 2, a - 1);
      }
    }
  const q = [
    [-30, 40],
    [30, 40],
    [30, 8],
    [-30, 8],
  ].map(([x, z]) => g.vert(x, 1.2, z, up, x, z, MAT.concrete, 0xff));
  g.quad(q[0], q[1], q[2], q[3]);
  const F = packOct(0, 0, -1),
    w = [
      [-30, -1],
      [30, -1],
      [30, 1.2],
      [-30, 1.2],
    ].map(([x, y]) => g.vert(-x, y, 8, F, -x, -y, MAT.concrete, 0xff));
  g.quad(w[0], w[1], w[2], w[3]);
  r.statics.add({ surface: 'water', ...b.build(), shadow: false });
  r.statics.add({ surface: 'ground', ...g.build(), hf: true });
}

/** real tiles; returns the ground height under (x, z) from the nearest vertex */
async function addTiles(r: Renderer, names: string[], base: string) {
  const pts: Float32Array[] = [];
  const part = (surface: string, v: Uint32Array | undefined, i: Uint32Array, more: object) => {
    if (!v?.length) return;
    const f = new Float32Array(v.buffer, v.byteOffset, v.length),
      min: Vec3 = [1e9, 1e9, 1e9],
      max: Vec3 = [-1e9, -1e9, -1e9];
    for (let k = 0; k < f.length; k += 8)
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], f[k + a]);
        max[a] = Math.max(max[a], f[k + a]);
      }
    if (surface === 'ground') pts.push(f.slice());
    if (plain && surface === 'ground') for (let k = 7; k < v.length; k += 8) v[k] = 0;
    r.statics.add({
      surface: plain && surface === 'ground' ? plain : surface,
      vertices: v,
      indices: i,
      min,
      max,
      ...more,
    });
  };
  for (const p of await Promise.all(names.map(t => packLoad(`/${base}/${t}.pack`)))) {
    const a = p.arrays as Record<string, Uint32Array>;
    part('ground', a.gv, a.gi, { hf: true });
    part('ground', a.dv, a.di, { hf: true });
    part('marking', a.mv, a.mi, { shadow: false, cube: false });
  }
  return (x: number, z: number) => {
    let best = 1e9,
      y = 0;
    for (const f of pts)
      for (let k = 0; k < f.length; k += 8) {
        const d = (f[k] - x) ** 2 + (f[k + 2] - z) ** 2;
        if (d < best) {
          best = d;
          y = f[k + 1];
        }
      }
    return y;
  };
}

/** low beams of a car standing 2 m ahead of the camera, and its position for the retroreflective paint */
function headlights(r: Renderer) {
  const p = r.camera.pos,
    t = r.camera.target,
    yaw = Math.atan2(p[0] - t[0], p[2] - t[2]),
    f: Vec3 = [-Math.sin(yaw), 0, -Math.cos(yaw)],
    c: Vec3 = [p[0] + f[0] * 2, p[1] - 1.35, p[2] + f[2] * 2];
  r.frame.set('carPos', c[0], c[1], c[2], yaw);
  r.lights.dynamic.clear();
  for (const s of [-0.7, 0.7])
    r.lights.dynamic.add({
      type: 'spot',
      pos: [c[0] + f[0] * 1.9 - f[2] * s, c[1] + 0.65, c[2] + f[2] * 1.9 + f[0] * s],
      dir: [f[0], -0.05, f[2]],
      color: [1, 0.93, 0.82],
      intensity: 14000,
      radius: 70,
      inner: 0.16,
      outer: 0.5,
    });
}

lab(async ({ r }) => {
  await installMaterials(r);
  const see = (p: Vec3, t: Vec3) => {
    r.camera.pos = p;
    r.camera.target = t;
    if (params.has('car')) headlights(r);
  };
  if (params.has('water')) {
    addWater(r, Number(params.get('water')));
    await extras(r);
    see([0, 3.2, 12], [0, 1.4, 0]);
    return;
  }
  if (params.has('tile')) {
    const H = await addTiles(r, params.get('tile')!.split(','), params.get('base') ?? 'city/tiles');
    await extras(r);
    const stand = (x: number, z: number, yaw = 0, h = 1.35, pitch = NaN) => {
      const a = (yaw * Math.PI) / 180,
        X = x - Math.sin(a) * 20,
        Z = z - Math.cos(a) * 20,
        y = H(x, z) + h;
      see([x, y, z], [X, Number.isNaN(pitch) ? H(X, Z) + h * 0.45 : y + 20 * Math.tan((pitch * Math.PI) / 180), Z]);
    };
    const [x, z, ...more] = (params.get('at') ?? '0,0').split(',').map(Number);
    stand(x, z, ...more);
    Object.assign(window, { stand });
    return;
  }
  addStreetPatch(
    r,
    (CLS as any)[params.get('cls') ?? 'secondary'],
    MAT[params.get('mat') ?? 'asphalt'],
    params.get('tracks') !== '0',
    plain || 'ground',
    params.get('look')?.split(',').map(Number) as [number, number] | undefined,
  );
  await extras(r);
  const v = VIEWS[params.get('view') ?? 'drive'] ?? VIEWS.drive;
  see([v[0], v[1], v[2]], [v[3], v[4], v[5]]);
});
