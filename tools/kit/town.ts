/** Loads the packed city in node and furnishes tiles with the rules of src/city/kit, for the tools in this folder. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { packRead, type Pack } from '../../src/core/pack';
import { prepareWalls } from '../../src/city/facades/layout';
import { ShopBook, type ShopPlace } from '../../src/city/facades/shops';
import { tableFromPack } from '../../src/city/facades/styles';
import type { KitMeta } from '../../src/city/kit/format';
import { furnish } from '../../src/city/kit/furnish';
import { Pen } from '../../src/city/kit/pen';
import type { Kit } from '../../src/city/kit/place/common';
import { CLASS, readSite, type GroundAt, type Site } from '../../src/city/kit/site';
import { SignBook, type SignSpec } from '../../src/city/kit/signs';
import { Walks } from '../../src/city/kit/walks';
import { MATERIALS } from '../../src/materials/table';

Object.assign(globalThis, { GPUBufferUsage: { STORAGE: 1, COPY_DST: 2 } });
export const ROOT = path.resolve(import.meta.dirname, '../..');

const load = (p: string): Pack => {
  const raw = fs.readFileSync(path.join(ROOT, 'public', p)),
    b = raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw;
  return packRead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

const gpu = { createBuffer: () => ({}), queue: { writeBuffer() {} } } as unknown as GPUDevice,
  strip = { x: 0, y: 0, w: 1, h: 1, aspect: 6, layer: 0 },
  atlas = { get: (_t: string, _f: number, cb: (s: typeof strip) => void) => cb(strip), release() {} } as any;

export interface Tile {
  key: string;
  ix: number;
  iz: number;
  arrays: Record<string, any>;
  words: Uint32Array;
  ground: GroundAt;
  pen: Pen;
  shops: ShopPlace[];
}

export class Town {
  readonly B = load('city/buildings.pack');
  readonly G = load('city/global.pack');
  readonly kit = load('kit/kit.pack');
  readonly meta = this.kit.meta as KitMeta;
  readonly table = tableFromPack(this.B.arrays);
  readonly hoods = Array.from(this.G.arrays.hood_name, i => this.G.meta.strings[i] as string);
  readonly keys = fs.readdirSync(path.join(ROOT, 'public/city/tiles')).map(f => f.replace('.pack', ''));
  readonly signs = new SignBook(gpu, atlas);
  readonly specs = new Map<number, SignSpec>();
  private books = new ShopBook(gpu, atlas, () => this.table);
  readonly walks = walksOf(this.G.arrays);

  constructor() {
    const add = this.signs.add.bind(this.signs);
    this.signs.add = (t, s) => {
      const i = add(t, s);
      this.specs.set(i, s);
      return i;
    };
  }

  street(b: number): string {
    return this.B.meta.strings[this.B.arrays.street?.[b] as number] ?? '';
  }

  around(x: number, z: number, r = 1) {
    const out: string[] = [];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const k = `${Math.floor(x / 256) + i}_${Math.floor(z / 256) + j}`;
        if (this.keys.includes(k)) out.push(k);
      }
    return out;
  }

  /** step() is called after every slice of work with its milliseconds, site() before a building is furnished */
  tile(
    key: string,
    on: {
      step?: (ms: number, s: Site) => void;
      site?: (s: Site) => void;
      error?: (e: Error, cls: string, b: number) => void;
    } = {},
  ): Tile {
    const [ix, iz] = key.split('_').map(Number),
      a = load(`city/tiles/${key}.pack`).arrays as Record<string, any>,
      words = new Uint32Array(a.bv ?? 0),
      first = a.sb
        ? this.books.add(
            key,
            a.sb,
            a.sp,
            Array.from(a.sn as Uint32Array, i => this.B.meta.strings[i]),
          )
        : undefined,
      R = this.B.arrays;
    if (words.length) prepareWalls(words, a.sb ? { sb: a.sb, sp: a.sp, first: first ?? 0 } : (null as any));
    const ground = heights(ix, iz, a.gv, a.gi),
      pen = new Pen(),
      shops = [...(this.books.tiles.get(key) ?? [])],
      kit: Kit = {
        tile: key,
        pen,
        signs: this.signs,
        ground,
        facades: { table: this.table } as any,
        street: b => this.street(b),
        hood: b => this.hoods[R.hood[b]] ?? '',
        walks: (x, z) => this.walks.gap(x, z),
      },
      n = words.length >> 3;
    for (let i = 0, e; i < n; i = e) {
      const b = words[i * 8 + 6] & 0x3ffff;
      e = i + 1;
      while (e < n && (words[e * 8 + 6] & 0x3ffff) === b) e++;
      try {
        const s = readSite(
          b,
          words.subarray(i * 8, e * 8),
          R,
          this.table.plans[b],
          this.table.styles[b],
          shops.filter(q => q.building === b),
        );
        if (!s) continue;
        on.site?.(s);
        const g = furnish(s, kit);
        for (let t = performance.now(); !g.next().done; t = performance.now()) on.step?.(performance.now() - t, s);
      } catch (x) {
        if (!on.error) throw x;
        on.error(x as Error, CLASS[R.cls[b]], b);
      }
    }
    return { key, ix, iz, arrays: a, words, ground, pen, shops };
  }

  forget(key: string) {
    this.signs.remove(key);
    this.books.remove(key);
  }
}

/** the walking network of global.pack without its crosswalks */
function walksOf(A: Record<string, any>) {
  const w = new Walks(),
    P = A.walk_pos as Float32Array,
    AB = A.walk_ab as Uint32Array;
  for (let i = 0; i < A.walk_kind.length; i++) {
    if (A.walk_kind[i] === 1) continue;
    const a = AB[i * 2] * 3,
      b = AB[i * 2 + 1] * 3;
    w.add(P[a], P[a + 2], P[b], P[b + 2], A.walk_width[i]);
  }
  return w;
}

/** ground height and surface on a grid of half metres */
function heights(ix: number, iz: number, gv = new Uint32Array(0), gi = new Uint32Array(0)): GroundAt {
  const N = 512,
    Y = new Float32Array(N * N).fill(NaN),
    tag = new Uint8Array(N * N),
    f = new Float32Array(gv.buffer, gv.byteOffset, gv.length),
    x0 = ix * 256,
    z0 = iz * 256;
  for (let t = 0; t < gi.length; t += 3) {
    const a = gi[t] * 8,
      b = gi[t + 1] * 8,
      c = gi[t + 2] * 8,
      ax = (f[a] - x0) * 2,
      az = (f[a + 2] - z0) * 2,
      bx = (f[b] - x0) * 2 - ax,
      bz = (f[b + 2] - z0) * 2 - az,
      cx = (f[c] - x0) * 2 - ax,
      cz = (f[c + 2] - z0) * 2 - az,
      det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-6) continue;
    const i0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))),
      i1 = Math.min(N - 1, Math.floor(ax + Math.max(0, bx, cx))),
      j0 = Math.max(0, Math.floor(az + Math.min(0, bz, cz))),
      j1 = Math.min(N - 1, Math.floor(az + Math.max(0, bz, cz)));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i + 0.5 - ax,
          z = j + 0.5 - az,
          u = (x * cz - z * cx) / det,
          v = (z * bx - x * bz) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        Y[j * N + i] = f[a + 1] + u * (f[b + 1] - f[a + 1]) + v * (f[c + 1] - f[a + 1]);
        tag[j * N + i] = gv[a + 6];
      }
  }
  return (x, z) => {
    const i = Math.floor((x - x0) * 2),
      j = Math.floor((z - z0) * 2),
      k = j * N + i;
    return i < 0 || j < 0 || i >= N || j >= N || Number.isNaN(Y[k])
      ? null
      : { y: Y[k], tag: MATERIALS[tag[k]]?.surface ?? 'asphalt' };
  };
}
