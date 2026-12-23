/** Reads the car's pack (docs/modules/car.md) and turns its groups {part}.{material}.{lod} into one mesh per moving
 *  part, level and draw class. */
import { packLoad, type Pack } from '../core/pack';
import { v3, type Vec3 } from '../core/math';
import { MeshBuilder, type MeshId } from '../render/instances';
import type { Renderer } from '../render/renderer';
import { dissolve } from './blur';
import { CLEAR, DISPLAYS, PLATE, RING, SPOKE, slotId, type Display } from './slots';

export interface Lamp {
  pos: Vec3;
  dir: Vec3;
}

/** public/car/<name>.json: where things turn, shine and show. Car space, metres, radians. */
export interface CarInfo {
  version: 1;
  name: string;
  /** camera distances up to which level 0, 1, 2 is drawn */
  lod: [number, number, number];
  /** left front, right front, left rear, right rear. part and hub are modelled for the right-hand side with the origin
   *  in the wheel centre and the axle along x */
  wheels: { part: string; hub: string; pos: Vec3; side: -1 | 1; radius: number; width: number }[];
  /** the disc faces have their holes modelled; otherwise the surface draws them */
  drilled?: boolean;
  flap: {
    part: string;
    pivot: Vec3;
    axis: Vec3;
    /** angle that lifts the trailing edge from the flat (DRS) to the high downforce position */
    up: number;
  };
  steering: { part?: string; pivot: Vec3; /** the column's angle to the horizontal */ tilt: number };
  eye: Vec3;
  lights: Record<'low' | 'high' | 'drl' | 'tail' | 'brake' | 'centre_brake' | 'turn_f' | 'turn_r' | 'reverse', Lamp>;
  /** number plates: middle of the face, its direction, width and height */
  plates: { pos: Vec3; normal: Vec3; size: [number, number] }[];
  /** flat faces the runtime draws on: corners top left, top right, bottom right, bottom left as the driver sees them */
  displays?: Partial<Record<Display, { quad: [Vec3, Vec3, Vec3, Vec3] }>>;
  /** pointers that are modelled, origin in the pivot, lying at zero. turn: radians about the axis per 1/min (rev) or
   *  per second (stopwatch). Without them the surface draws pointers */
  needles?: Partial<Record<'rev' | 'stopwatch', { part: string; pivot: Vec3; axis: Vec3; turn: number }>>;
}

/** solid: all opaque slots, clear: windows and lamp covers. The farthest level has its glass among the solid slots:
 *  nobody looks into a cabin from there */
export interface PartMesh {
  solid: (MeshId | null)[];
  clear: (MeshId | null)[];
  tris: number[];
}

export interface CarModel {
  info: CarInfo;
  parts: Map<string, PartMesh>;
  file: string;
  bytes: number;
}

async function find(names: string[]): Promise<{ file: string; pack: Pack; info: CarInfo }> {
  let last: unknown;
  for (const file of names)
    try {
      const [pack, j] = await Promise.all([packLoad(`/car/${file}.pack`), fetch(`/car/${file}.json`)]);
      return { file, pack, info: (await j.json()) as CarInfo };
    } catch (e) {
      last = e;
    }
  throw last;
}

/** joins groups of one part into a single mesh and writes the slot number into the vertex word */
function join(p: Pack, groups: [string, string][], mirror: boolean) {
  const V = groups.map(([g]) => p.arrays[g + '.v'] as Uint32Array),
    I = groups.map(([g]) => p.arrays[g + '.i'] as Uint32Array),
    nv = V.reduce((s, a) => s + a.length, 0),
    v = new Uint32Array(nv),
    ix = new Uint32Array(I.reduce((s, a) => s + a.length, 0)),
    f = new Float32Array(v.buffer),
    s16 = new Int16Array(v.buffer);
  let o = 0,
    k = 0;
  groups.forEach(([, slot], g) => {
    const a = V[g],
      base = o / 8,
      id = slotId(slot);
    if (id < 0) console.warn(`[car] unknown material ${slot}`);
    v.set(a, o);
    for (let i = o + 7; i < o + a.length; i += 8) v[i] = Math.max(0, id);
    const b = I[g];
    for (let i = 0; i < b.length; i++) ix[k + i] = b[i] + base;
    o += a.length;
    k += b.length;
  });
  if (mirror) {
    // octahedral vectors: the fold is symmetric in x, so negating the first number mirrors both halves
    for (let i = 0; i < nv; i += 8) {
      f[i] = -f[i];
      s16[i * 2 + 6] = -s16[i * 2 + 6];
      s16[i * 2 + 8] = -s16[i * 2 + 8];
    }
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i];
      ix[i] = ix[i + 1];
      ix[i + 1] = t;
    }
  }
  return { v, ix };
}

/** number plates, instruments and screens as flat faces with uv from the top left corner, half a millimetre in front of
 *  what is modelled there */
function faces(r: Renderer, info: CarInfo): PartMesh | null {
  const near = new MeshBuilder(),
    far = new MeshBuilder(),
    quad = (b: MeshBuilder, [tl, tr, br, bl]: Vec3[], slot: number) => {
      const n = v3.norm(v3.cross(v3.sub(bl, tl), v3.sub(br, tl))),
        t = v3.norm(v3.sub(tr, tl)),
        at = (p: Vec3, x: number, y: number) => b.vert(v3.mad(p, n, 0.0005), n, [x, y], slot, 0xffffffff, t);
      b.quad(at(tl, 0, 0), at(bl, 0, 1), at(br, 1, 1), at(tr, 1, 0));
    };
  for (const p of info.plates) {
    const n = v3.norm(p.normal),
      x = v3.norm(v3.cross([0, 1, 0], n)),
      y = v3.cross(n, x),
      c = (i: number, j: number) => v3.mad(v3.mad(p.pos, x, (i * p.size[0]) / 2), y, (j * p.size[1]) / 2),
      q = [c(-1, 1), c(1, 1), c(1, -1), c(-1, -1)];
    quad(near, q, PLATE);
    quad(far, q, PLATE);
  }
  for (const [k, slot] of Object.entries(DISPLAYS)) {
    const d = info.displays?.[k as Display];
    if (d) quad(near, d.quad, slot);
  }
  if (!near.n) return null;
  const add = (b: MeshBuilder) => {
    if (!b.n) return null;
    const m = b.build();
    return r.instances.addMesh(m.vertices, m.indices);
  };
  return {
    solid: [add(near), add(far), null],
    clear: [null, null, null],
    tris: [near.idx.length / 3, far.idx.length / 3, 0],
  };
}

export async function loadCar(r: Renderer, names: string[]): Promise<CarModel> {
  const { file, pack, info } = await find(names),
    parts = new Map<string, PartMesh>(),
    sets = new Map<string, [string, string, number][]>();
  for (const k of Object.keys(pack.arrays))
    if (k.endsWith('.v')) {
      const g = k.slice(0, -2),
        [part, slot, lod] = g.split('.');
      sets.get(part)?.push([g, slot, +lod]) ?? sets.set(part, [[g, slot, +lod]]);
    }
  const hubs = new Set(info.wheels.map(w => w.hub)),
    wheels = new Set(info.wheels.map(w => w.part)),
    wheel = slotId('wheel');
  for (const [part, list] of sets)
    for (const mirror of hubs.has(part) && !sets.has(part + '_left') ? [false, true] : [false]) {
      const m: PartMesh = { solid: [], clear: [], tris: [0, 0, 0] };
      for (let lod = 0; lod < 3; lod++)
        for (const kind of ['solid', 'clear'] as const) {
          const g = list
            .filter(x => x[2] === lod && (CLEAR.has(x[1]) && lod < 2) === (kind === 'clear'))
            .map(x => [x[0], x[1]] as [string, string]);
          if (!g.length) {
            m[kind].push(null);
            continue;
          }
          let { v, ix } = join(pack, g, mirror);
          m.tris[lod] += ix.length / 3;
          if (wheels.has(part) && kind === 'solid') {
            const s = dissolve(v, ix, wheel, SPOKE, RING);
            if (s) {
              v = s.v;
              ix = s.ix;
            }
          }
          m[kind].push(r.instances.addMesh(v, ix));
        }
      parts.set(mirror ? part + '_left' : part, m);
    }
  const f = faces(r, info);
  if (f) parts.set('faces', f);
  return { info, parts, file, bytes: Object.values(pack.arrays).reduce((s, a) => s + a.byteLength, 0) };
}
