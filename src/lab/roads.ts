/** lab/roads.html: the road compiler's own tiles (tools/city/ground_lab.py packs them into public/lab/roads/).
 *  ?view=<name in VIEWS>  or  ?at=x,z,yaw[,height,tilt]  (yaw in degrees, 0 = north, 90 = west; height above the
 *  ground) or the usual cam=
 *  ?range=350  how far tiles are loaded     ?mass=0  no buildings     ?only=gv,mv  subset of arrays     ?plain=1  cheap shaders     ?with=sky,gi,post  other render modules
 */
import { packLoad } from '../core/pack';
import type { Vec3 } from '../core/math';
import { installMaterials } from '../materials';
import type { Renderer } from '../render/renderer';
import { lab, num, params } from './harness';

/** x, z, yaw, height, tilt: driver's eye at intersections people know, then a few overviews */
export const VIEWS: Record<string, number[]> = {
  king_bay: [-16, 462, 0],
  queen_spadina: [-1290, 58, -90],
  front_bay: [-16, 772, 0],
  lakeshore_york: [-330, 1150, -90],
  queen_bay: [40, 3, 90],
  yonge_dundas: [176, -300, 0],
  king_spadina: [-1240, 470, 0],
  college_spadina: [-1240, -1010, 0],
  queens_quay_york: [-330, 1262, -90],
  university_queen: [-466, 60, 0],
};

const MODULES = import.meta.glob([
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
]) as Record<string, () => Promise<Record<string, (r: Renderer) => unknown>>>;

const DEG = Math.PI / 180,
  SURFACES: [string, string, object][] = [
    ['gv', 'ground', { hf: true }],
    ['dv', 'ground', { hf: true }],
    ['mv', 'marking', { shadow: false, cube: false }],
    ['wv', 'water', { hf: true, shadow: false }],
  ];

/** adds one mesh and returns its positions */
function add(r: Renderer, surface: string, v: Uint32Array, i: Uint32Array, more: object) {
  const f = new Float32Array(v.buffer, v.byteOffset, v.length),
    min: Vec3 = [1e9, 1e9, 1e9],
    max: Vec3 = [-1e9, -1e9, -1e9];
  for (let k = 0; k < f.length; k += 8)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], f[k + a]);
      max[a] = Math.max(max[a], f[k + a]);
    }
  r.statics.add({ surface, vertices: v, indices: i, min, max, ...more });
}

/** height of the lowest (or highest) triangle over (x, z) */
function heightAt(meshes: [Uint32Array, Uint32Array][], x: number, z: number, top = false) {
  let y = NaN;
  for (const [v, t] of meshes) {
    const f = new Float32Array(v.buffer, v.byteOffset, v.length);
    for (let k = 0; k < t.length; k += 3) {
      const a = t[k] * 8,
        b = t[k + 1] * 8,
        c = t[k + 2] * 8,
        d = (f[b] - f[a]) * (f[c + 2] - f[a + 2]) - (f[c] - f[a]) * (f[b + 2] - f[a + 2]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - f[a]) * (f[c + 2] - f[a + 2]) - (f[c] - f[a]) * (z - f[a + 2])) / d,
        w = ((f[b] - f[a]) * (z - f[a + 2]) - (x - f[a]) * (f[b + 2] - f[a + 2])) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) {
        const h = f[a + 1] + u * (f[b + 1] - f[a + 1]) + w * (f[c + 1] - f[a + 1]);
        if (isNaN(y) || (top ? h > y : h < y)) y = h;
      }
    }
  }
  return y;
}

lab(async ({ r }) => {
  await installMaterials(r);
  for (const m of (params.get('with') ?? '').split(',').filter(Boolean))
    await (await MODULES[`../${m}/index.ts`]())['install' + m[0].toUpperCase() + m.slice(1)](r);
  const v = params.get('at')?.split(',').map(Number) ?? VIEWS[params.get('view') ?? 'king_bay'] ?? VIEWS.king_bay,
    cam = params.get('cam')?.split(',').map(Number),
    [x, z] = cam ? [cam[0], cam[2]] : v,
    R = num('range', 350),
    only = params.get('only')?.split(','),
    near: [Uint32Array, Uint32Array][] = [];
  const jobs: Promise<void>[] = [],
    get = async (name: string) => {
      const q = await fetch(`/lab/roads/${name}.pack`, { method: 'HEAD' });
      return q.ok && !q.headers.get('content-type')?.includes('html')
        ? ((await packLoad(`/lab/roads/${name}.pack`)).arrays as Record<string, Uint32Array>)
        : null;
    };
  for (let ix = Math.floor((x - R) / 256); ix <= Math.floor((x + R) / 256); ix++)
    for (let iz = Math.floor((z - R) / 256); iz <= Math.floor((z + R) / 256); iz++) {
      jobs.push(
        get(`${ix}_${iz}`).then(a => {
          if (!a) return;
          for (const [k, surface, more] of SURFACES)
            if (a[k] && (!only || only.includes(k))) {
              const i = a[k[0] + 'i'];
              if (k === 'gv' || k === 'dv')
                if (Math.floor(x / 256) === ix && Math.floor(z / 256) === iz) near.push([a[k].slice(), i.slice()]);
              add(r, params.has('plain') ? (k === 'mv' ? 'decal_basic' : 'world_basic') : surface, a[k], i, {
                ...more,
                tag: k,
              });
            }
        }),
      );
      if (params.get('mass') !== '0')
        jobs.push(
          get(`mass_${ix}_${iz}`).then(a => {
            if (a?.v) add(r, 'world_basic', a.v, a.i, { hf: true, tag: 'mass' });
          }),
        );
    }
  await r.track(Promise.all(jobs));
  if (cam) return;
  const yaw = v[2] * DEG,
    tilt = (v[4] ?? -3) * DEG,
    y = (heightAt(near, x, z, params.has('deck')) || 0) + (v[3] ?? 1.35);
  r.camera.pos = [x, y, z];
  r.camera.target = [
    x - Math.sin(yaw) * 10 * Math.cos(tilt),
    y + 10 * Math.sin(tilt),
    z - Math.cos(yaw) * 10 * Math.cos(tilt),
  ];
});
