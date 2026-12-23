import { lab, params, num } from './harness';
import { extras } from './extras';
import { axes, type View } from './views_stage';
import { packLoad } from '../core/pack';
import type { Renderer } from '../render/renderer';
import type { StaticMesh } from '../render/statics';
import type { Vec3 } from '../core/math';

/** Buildings lab. ?view=<name> or &photo=<id of data/views.json> (same spot, lens and hour as that photo) or &cam=...
 *  &mode=plaster|class|kind|uv|shops|walls|era|rows|roofs &lod=1  &r=<tiles around the target>  &far=1 (city beyond the
 *  play area), &far=2 (only the skyline meshes)  &skin=facade (the real facade shader) All of these but skin can change
 *  from picture to picture of one shot.mjs call without loading the page again. Data: public/lab/buildings, written by
 *  tools/city/buildings.py lab [view ...] */
export const VIEWS: Record<string, [number, number, number, number, number, number]> = {
  queen_west: [-1440, 0, 50, -1700, 8, 43],
  king_bay: [118, 0, 430, -200, 40, 430],
  bay_north: [-14, 0, 90, -20, 32, -160],
  wellington: [-700, 0, 585, -380, 26, 584],
  chinatown: [-1246, 0, -560, -1264, 9, -330],
  kensington: [-1513, 0, -640, -1513, 6, -800],
  kensington_ave: [-1406, 0, -470, -1407, 6, -620],
  carlton: [1396, 0, -953, 1450, 6, -962],
  cabbagetown: [1546, 0, -1120, 1541, 5, -1240],
  palmerston: [-2095, 0, -1400, -2098, 6, -1540],
  annex: [-1172, 0, -2140, -1174, 7, -2290],
  cityplace: [-1180, 0, 1004, -1480, 40, 1010],
  yonge: [179, 0, -300, 181, 14, -40],
  yonge_wellesley: [165, 0, -1360, 150, 9, -1440],
  gooderham: [640, 0, 568, 480, 16, 602],
  air_queen: [-1500, 90, 260, -1640, 5, 20],
  air_cabbage: [1500, 75, -1060, 1580, 5, -1260],
  air_core: [-520, 260, 980, 40, 60, 380],
  air_kensington: [-1380, 90, -560, -1530, 5, -740],
  air_condo: [-900, 210, 1500, -1350, 60, 1020],
};

const MODES = ['plaster', 'class', 'kind', 'uv', 'shops', 'walls', 'era', 'rows', 'roofs'],
  T = 256;

type Arrays = Record<string, Uint32Array>;

const box = (v: Uint32Array) => {
  const f = new Float32Array(v.buffer, v.byteOffset, v.length),
    min: Vec3 = [1e9, 1e9, 1e9],
    max: Vec3 = [-1e9, -1e9, -1e9];
  for (let k = 0; k < f.length; k += 8)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], f[k + a]);
      max[a] = Math.max(max[a], f[k + a]);
    }
  return { min, max };
};

/** Registers the false-colour surface; the function returned switches its mode. */
function falseColours(r: Renderer, B: Record<string, any>) {
  const d = r.gpu.device,
    n = B.cls.length,
    w = new Uint32Array(n * 2 + 2);
  for (let i = 0; i < n; i++) {
    w[i * 2 + 2] = B.cls[i] | (B.era[i] << 8) | (B.wall[i] << 16);
    w[i * 2 + 3] = B.row[i];
  }
  const buf = d.createBuffer({ size: w.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  d.queue.writeBuffer(buf, 0, w);
  const layout = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }],
    }),
    group = d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: buf } }] });
  r.surfaces.register({
    name: 'bld_debug',
    code: '/src/lab/buildings.surface.wgsl',
    vertex: 'world',
    passes: ['gbuffer', 'shadow', 'hf', 'cube'],
    group3: { layout, group: () => group },
  });
  return (mode: string) => d.queue.writeBuffer(buf, 0, new Uint32Array([Math.max(0, MODES.indexOf(mode)), 0]));
}

/** eye and target; heights of the named views are above the ground of the loaded tiles, those of a photo above sea
 *  level */
async function viewpoint(r: Renderer): Promise<{ c: number[]; photo: boolean }> {
  const id = params.get('photo'),
    v = id ? ((await (await fetch('/data/views.json')).json()) as View[]).find(q => q.id === id) : undefined;
  if (!v)
    return {
      c: params.get('cam')?.split(',').map(Number) ?? VIEWS[params.get('view') ?? 'queen_west'] ?? VIEWS.queen_west,
      photo: false,
    };
  r.camera.fovY = v.fovY;
  r.env.hour = v.hour;
  r.env.doy = v.doy;
  const { fwd } = axes(v);
  return { c: [...v.pos, ...v.pos.map((p, k) => p + fwd[k] * 200)], photo: true };
}

lab(async L => {
  const { r } = L,
    real = params.get('skin') === 'facade',
    B = (await r.track(packLoad('/lab/buildings/records.pack'))).arrays as Record<string, any>,
    have = new Set<string>((await (await fetch('/lab/buildings/index.json')).json()) as string[]);
  const facades: any = real ? (await import('../city/facades')).installFacades(r) : null,
    surface = real ? 'facade' : 'bld_debug',
    paint = real ? facades.setBuildings(B) : falseColours(r, B);
  // what is on the GPU, by '<tile>:<lod>' or 'far:<kind>'
  const held = new Map<string, { meshes: StaticMesh[]; ground?: Float32Array }>();
  const load = async (key: string) => {
    const [name, kind] = key.split(':'),
      a = (await packLoad(`/lab/buildings/${name}.pack`)).arrays as Arrays,
      meshes: StaticMesh[] = [];
    if (name === 'far') {
      for (const [v, i] of kind === '2'
        ? [
            [a.fv, a.fi],
            [a.sv, a.si],
          ]
        : [[a.fv, a.fi]])
        meshes.push(
          r.statics.add({ surface, vertices: v, indices: i, ...box(v), hf: false, shadow: false, tag: 'far' }),
        );
      held.set(key, { meshes });
      return;
    }
    const [v, i] = kind === '1' ? [a.cv, a.ci] : [a.bv, a.bi];
    meshes.push(
      r.statics.add({
        surface: 'world_basic',
        vertices: a.gv,
        indices: a.gi,
        ...box(a.gv),
        hf: true,
        shadow: false,
        tag: 'ground',
      }),
    );
    if (v?.length) {
      const b = box(v);
      if (real) facades.prepareWalls(v, a.sb ? { sb: a.sb, sp: a.sp, sn: a.sn, first: 0 } : undefined);
      meshes.push(r.statics.add({ surface, vertices: v, indices: i, ...b, hf: true, tag: 'buildings' }));
    }
    held.set(key, { meshes, ground: new Float32Array(a.gv.buffer, a.gv.byteOffset, a.gv.length) });
  };
  const go = async () => {
    if (!real) paint(params.get('mode') ?? 'plaster');
    const { c, photo } = await viewpoint(r),
      air = !photo && c[1] > 40,
      reach = num('r', air ? 2 : 3),
      far = num('far', 0),
      want = new Set<string>(),
      ix = Math.floor((c[0] + c[3]) / 2 / T),
      iz = Math.floor((c[2] + c[5]) / 2 / T);
    if (far) want.add(`far:${far}`);
    if (far !== 2)
      for (let x = ix - reach; x <= ix + reach; x++)
        for (let z = iz - reach; z <= iz + reach; z++)
          if (have.has(`${x}_${z}`)) want.add(`${x}_${z}:${num('lod', 0)}`);
    for (const [k, h] of held)
      if (!want.has(k)) {
        h.meshes.forEach(m => r.statics.remove(m));
        held.delete(k);
      }
    await r.track(Promise.all([...want].filter(k => !held.has(k)).map(load)));
    let eye = 0,
      near = 1e9;
    for (const { ground: f } of held.values())
      if (f)
        for (let k = 0; k < f.length; k += 8) {
          const d = (f[k] - c[0]) ** 2 + (f[k + 2] - c[2]) ** 2;
          if (d < near) {
            near = d;
            eye = f[k + 1];
          }
        }
    const lift = !photo && (c[1] === 0 || air) ? eye : 0;
    r.camera.pos = [c[0], c[1] + lift + (!photo && c[1] === 0 ? 1.6 : 0), c[2]];
    r.camera.target = [c[3], c[4] + lift, c[5]];
  };
  await go();
  await extras(r);
  L.reuse = ['view', 'photo', 'mode', 'lod', 'r', 'far'];
  L.view = go;
});
