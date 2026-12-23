/** Builds public/kit/kit.pack from the models in this folder.   node tools/kit/build.ts [piece ...]   (names: only
 *  print their sizes) */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { packWrite } from '../../src/core/pack.ts';
import type { KitMeta, LodRec, PartRec, Piece, TypeRec } from '../../src/city/kit/format.ts';
import { LEAVE, OPTIONS } from '../../src/city/kit/format.ts';
import { bake } from './bake.ts';
import { Geo } from './geo.ts';
import { house, type Model } from './house.ts';
import { shop } from './shop.ts';
import { roof } from './roof.ts';
import { tower } from './tower.ts';

const models: Record<string, Model> = { ...house, ...shop, ...roof, ...tower },
  only = process.argv.slice(2),
  V: Uint32Array[] = [],
  I: Uint32Array[] = [],
  types: TypeRec[] = [],
  rows: string[] = [];

let nv = 0,
  ni = 0,
  t0 = performance.now();

for (const name of Object.keys(OPTIONS) as Piece[]) {
  const m = models[name];
  if (!m) {
    console.warn('no model for ' + name);
    continue;
  }
  if (only.length && !only.includes(name)) continue;
  const parts: PartRec[] = [
      { surface: 'kit', lods: [], shadow: m.shadow },
      { surface: 'kit_cut', lods: [], shadow: m.shadow },
    ],
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let off = 0;
  const line: string[] = [];
  m.far.forEach((far, lod) => {
    const g = new Geo(name, lod as 0 | 1 | 2, m.size, m.n);
    m.build(g);
    bake(g, m);
    const all = g.vertices();
    for (let i = 0; i < g.W.length; i++) {
      const rep = (g.W[i] >>> 13) & 7;
      for (let a = 0; a < 3; a++) {
        const s = rep & (1 << a) ? [0, 1] : [g.S[i * 3 + a]];
        for (const x of s) {
          lo[a] = Math.min(lo[a], x);
          hi[a] = Math.max(hi[a], x);
        }
      }
      off = Math.max(off, Math.hypot(g.O[i * 3], g.O[i * 3 + 1], g.O[i * 3 + 2]));
    }
    const way = LEAVE[name];
    if (lod === m.far.length - 1 && way !== undefined) {
      const f = new Float32Array(all.buffer);
      for (let i = 0; i < f.length; i += 8) {
        if (Math.max(Math.abs(f[i]), Math.abs(f[i + 1])) >= 32)
          throw new Error(`${name}: a share of 32 or more cannot carry its range`);
        f[i] += 64 * Math.round(far / 10);
        f[i + 1] += 64 * way;
      }
    }
    for (const p of [0, 1]) {
      // every surface gets its own compact mesh
      const id = new Map<number, number>(),
        idx: number[] = [];
      for (let t = 0; t < g.cut.length; t++)
        if (g.cut[t] === p)
          for (let c = 0; c < 3; c++) {
            const v = g.I[t * 3 + c];
            let k = id.get(v);
            if (k === undefined) id.set(v, (k = id.size));
            idx.push(k);
          }
      const v = new Uint32Array(id.size * 8);
      for (const [from, to] of id) v.set(all.subarray(from * 8, from * 8 + 8), to * 8);
      const rec: LodRec = { v0: nv, nv: id.size, i0: ni, ni: idx.length, far };
      V.push(v);
      I.push(new Uint32Array(idx));
      nv += rec.nv;
      ni += rec.ni;
      parts[p].lods.push(rec);
      line.push(String(idx.length / 3));
    }
  });
  const c = lo.map((x, a) => (x + hi[a]) / 2) as [number, number, number];
  types.push({
    name,
    center: c,
    radius: Math.hypot(...lo.map((x, a) => (hi[a] - x) / 2)) + off / m.least,
    parts: parts.filter(p => p.lods.some(l => l.ni)),
  });
  rows.push(`${name.padEnd(9)} triangles solid/cut per LOD ${line.join(' ')}`);
}

console.log(rows.join('\n'));

const join = (a: Uint32Array[], n: number) => {
  const o = new Uint32Array(n);
  let at = 0;
  for (const x of a) {
    o.set(x, at);
    at += x.length;
  }
  return o;
};

const meta: KitMeta = { version: 1, types },
  raw = packWrite(meta, { v: join(V, nv * 8), i: join(I, ni) }),
  gz = zlib.gzipSync(raw, { level: 9 });

if (!only.length) {
  fs.mkdirSync(new URL('../../public/kit/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../../public/kit/kit.pack', import.meta.url), gz);
}

console.log(
  `${types.length} types, ${nv} vertices, ${ni / 3} triangles, ${(raw.length / 1e6).toFixed(1)} MB, packed ${(gz.length / 1e6).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(1)} s`,
);
