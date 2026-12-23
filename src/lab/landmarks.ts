/** lab/landmarks.html: landmarks at their true place among the City massing.
 *  view=<name>            fixed viewpoints below (street, skyline, islands, riverdale, ...)
 *  cam=x,y,z,tx,ty,tz,fov any other camera
 *  at=<landmark id>       orbit one: az=degrees (0 = from the south, 90 = from the east), dist=m, eye=height above its ground, aim=0..1 up its height
 *  groups=a,b,c           which index files to read (example = the worked example)
 *  ctx=a|b|none           neighbourhood written by tools/landmarks/context.py, none = flat ground at ground=y        lm=id,id   load only these landmarks
 *  mods=sky,gi,post       other render modules to switch on, all of them by default when they exist (mods=none for the bare engine)
 *  open=1.5               stops the camera may open up at night: the lab has no street lamps, so the meter would brighten it far beyond a lit street
 */
import { lab, num, params } from './harness';
import { packLoad } from '../core/pack';
import { packOct, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { WorldMeshBuilder } from '../render/statics';
import type { Renderer } from '../render/renderer';
import { installLandmarks, type LandmarksApi } from '../landmarks';

const VIEWS: Record<string, number[]> = {
  // camera x y z, target x y z, vertical field of view
  simcoe: [-486, 5, 1019, -566.7, 54.4, 986.8, 72.5],
  base: [-790.5, 9.9, 955, -708.8, 52.6, 916.2, 57],
  under: [-712, 9.6, 934, -730, 330, 921.5, 60],
  front: [-503, 7.4, 741, -720, 176, 916, 74],
  pod: [-560, 214, 1020, -732, 349, 921, 13],
  islands: [-420, 2.6, 2950, -330, 170, 900, 24],
  riverdale: [2230, 27, -640, 0, 120, 600, 26],
  aerial: [60, 420, 1900, -420, 120, 880, 45],
  gardiner: [-1250, 14, 1010, -700, 90, 930, 50],
};

const MODS: Record<string, () => Promise<unknown>> = {
  sky: () => import('../sky').then(m => (r: Renderer) => m.installSky(r)),
  gi: () => import('../gi').then(m => (r: Renderer) => m.installGi(r)),
  post: () =>
    import('../post').then(m => (r: Renderer) => {
      m.installPost(r).exposure.maxOpen = num('open', 1.5);
    }),
};

async function context(r: Renderer, name: string, api: LandmarksApi) {
  const p = await packLoad(`/lab/landmarks/${name}.pack`),
    v = p.arrays.v as Uint32Array,
    idx = p.arrays.i as Uint32Array,
    b = p.arrays.b as Uint32Array,
    f = new Float32Array(v.buffer, v.byteOffset, v.length);
  const inside = (x: number, z: number, q: [number, number][]) => {
    let c = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++)
      if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0])
        c = !c;
    return c;
  };
  const cut = api.replaced.footprints.map(({ ring }) => ({
      ring,
      x0: Math.min(...ring.map(q => q[0])),
      x1: Math.max(...ring.map(q => q[0])),
      z0: Math.min(...ring.map(q => q[1])),
      z1: Math.max(...ring.map(q => q[1])),
    })),
    chunks = new Map<string, number[]>();
  for (let k = 0; k < b.length; k += 5) {
    if (b[k] && api.replaced.buildings.has(b[k])) continue;
    const key = `${b[k] ? 1 : k + 'g'}_${b[k + 1]}_${b[k + 2]}`;
    if (!chunks.has(key)) chunks.set(key, []);
    const list = chunks.get(key)!;
    for (let i = b[k + 3]; i < b[k + 3] + b[k + 4]; i += 3) {
      if (b[k]) {
        // buildings that share one massing id are cut by outline, walls tested half a metre behind their face
        const [A, B, C] = [idx[i] * 8, idx[i + 1] * 8, idx[i + 2] * 8],
          at = (o: number, a: number) => f[o + a] - f[A + a],
          nx = at(B, 1) * at(C, 2) - at(B, 2) * at(C, 1),
          ny = at(B, 2) * at(C, 0) - at(B, 0) * at(C, 2),
          nz = at(B, 0) * at(C, 1) - at(B, 1) * at(C, 0),
          s = 0.5 / (Math.hypot(nx, ny, nz) || 1);
        const x = (f[A] + f[B] + f[C]) / 3 - nx * s,
          z = (f[A + 2] + f[B + 2] + f[C + 2]) / 3 - nz * s;
        if (cut.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inside(x, z, q.ring))) continue;
      }
      list.push(i);
    }
  }
  for (const tris of chunks.values()) {
    if (!tris.length) continue;
    const map = new Map<number, number>(),
      I: number[] = [],
      V: number[] = [],
      min: Vec3 = [1e9, 1e9, 1e9],
      max: Vec3 = [-1e9, -1e9, -1e9];
    for (const o of tris)
      for (let i = o; i < o + 3; i++) {
        const s = idx[i];
        let t = map.get(s);
        if (t === undefined) {
          t = map.size;
          map.set(s, t);
          V.push(s);
          for (let a = 0; a < 3; a++) {
            min[a] = Math.min(min[a], f[s * 8 + a]);
            max[a] = Math.max(max[a], f[s * 8 + a]);
          }
        }
        I.push(t);
      }
    const out = new Uint32Array(V.length * 8);
    V.forEach((s, i) => out.set(v.subarray(s * 8, s * 8 + 8), i * 8));
    r.statics.add({
      surface: 'world_basic',
      vertices: out,
      indices: new Uint32Array(I),
      min,
      max,
      hf: true,
      tag: 'context',
    });
  }
}

function plane(r: Renderer, y: number) {
  const b = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    v = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([x, z]) => b.vert(x * 900, y, z * 900, up, x * 900, z * 900, MAT.sidewalk));
  b.quad(v[0], v[1], v[2], v[3]);
  r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'ground' });
}

lab(async page => {
  const { r } = page,
    mods = params.get('mods');
  for (const m of mods === 'none' ? [] : (mods ?? 'sky,gi,post').split(','))
    try {
      ((await MODS[m]()) as (r: Renderer) => unknown)(r);
    } catch (e) {
      console.warn(`module ${m} is not ready: ${(e as Error).message}`);
    }
  const api = installLandmarks(r, undefined, params.get('groups')?.split(','));
  await api.ready;
  const ctx = params.get('ctx') ?? 'a',
    flat = () => plane(r, num('ground', 0));
  if (ctx === 'none') flat();
  else
    await context(r, ctx, api).catch(() => {
      console.warn(`no neighbourhood, so flat ground: run tools/landmarks/context.py ${ctx}`);
      flat();
    });
  const aim = () => {
    const L = params.has('at') && api.get(params.get('at')!);
    if (L) {
      const { min, max } = L.bounds,
        h = max[1] - min[1],
        w = Math.max(max[0] - min[0], max[2] - min[2]),
        a = (num('az', 0) * Math.PI) / 180,
        d = num('dist', Math.max(w * 1.2, h * 1.6)),
        c: Vec3 = [(min[0] + max[0]) / 2, min[1] + h * num('aim', 0.45), (min[2] + max[2]) / 2];
      r.camera.pos = [c[0] + Math.sin(a) * d, min[1] + num('eye', 1.7), c[2] + Math.cos(a) * d];
      r.camera.target = c;
    } else {
      const v = params.get('cam')?.split(',').map(Number) ?? VIEWS[params.get('view') ?? 'front'] ?? VIEWS.front;
      r.camera.pos = [v[0], v[1], v[2]];
      r.camera.target = [v[3], v[4], v[5]];
      if (!params.has('fov') && v[6]) r.camera.fovY = (v[6] * Math.PI) / 180;
    }
  };
  aim();
  page.reuse = ['view', 'at', 'az', 'dist', 'eye', 'aim'];
  page.view = aim;
  Object.assign(window, { __lm: api });
});
