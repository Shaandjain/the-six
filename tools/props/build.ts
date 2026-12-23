/** node tools/props/build.ts [name,name...] [--quiet]   builds every model of data/props.json (names only limit what is printed)
 *  -> public/props/props.pack: vertices, indices, glyph sheet and the PropsMeta described in src/props/format.ts. Baked
 *  occlusion is cached by geometry hash in .cache/stage/props. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { packOct, toHalf } from '../../src/core/math.ts';
import { packRead, packWrite, type PackArray } from '../../src/core/pack.ts';
import { FINISHES } from '../../src/props/finishes.ts';
import type { MeshRec, ModelRec, PropsMeta, RegionRec, VariantRec } from '../../src/props/format.ts';
import type { BakeJob } from './bake.ts';
import { Geo, regions } from './geo.ts';
import { MODELS, type Model } from './models/index.ts';

const root = path.resolve(import.meta.dirname, '../..'),
  stage = path.join(root, '.cache/stage/props'),
  out = path.join(root, 'public/props'),
  cache = path.join(stage, 'ao');

fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const registry = JSON.parse(fs.readFileSync(path.join(root, 'data/props.json'), 'utf8')).props as {
  name: string;
  far: number;
}[];

const only = process.argv[2]?.split(',').filter(q => q && !q.startsWith('--')),
  quiet = process.argv.includes('--quiet');

/** written by art.ts */
const art: { regions: RegionRec[]; size: number; layers: number } = JSON.parse(
  fs.readFileSync(path.join(stage, 'art.json'), 'utf8'),
);

regions.push(...art.regions.map(r => r.name));
const known = regions.length;

// ---- the models: every variant at three levels
const missing: string[] = [],
  recs: { name: string; m: Model; far: number; v: Geo[][] }[] = [];

for (const p of registry) {
  const m = MODELS[p.name];
  if (!m) {
    missing.push(p.name);
    continue;
  }
  const v = (m.variants ?? [1]).map((_, k) =>
    ([0, 1, 2] as const).map(l => {
      const g = new Geo(l, k);
      m.build(g, k);
      return g;
    }),
  );
  for (const g of v.flat())
    if (g.P.some(x => !Number.isFinite(x))) throw new Error(`${p.name}: variant ${g.variant} has broken coordinates`);
  recs.push({ name: p.name, m, far: p.far, v });
}

// ---- baked occlusion, in a few workers, only for shapes that are new
interface Job {
  key: string;
  g: Geo;
  reach: number;
}

const hash = (g: Geo, reach: number) => {
  const h = createHash('sha1').update('v5' + reach + g.lod + (g.S.includes(2) ? 'fur' : ''));
  return h
    .update(new Float32Array(g.P))
    .update(new Float32Array(g.N))
    .update(new Uint32Array(g.I))
    .update(new Uint32Array(g.M.map(w => w >>> 24)))
    .digest('hex');
};

const aoOf = new Map<Geo, Uint8Array>();

const jobs = recs.flatMap(({ m: { reach = 0.8 }, v }) =>
  v
    .flat()
    .filter(g => g.I.length)
    .map((g): Job => ({ key: hash(g, reach), g, reach })),
);

const used = new Set(jobs.map(j => j.key)),
  file = (key: string) => path.join(cache, key);

for (const f of fs.readdirSync(cache)) if (!used.has(f)) fs.unlinkSync(file(f));

const todo = jobs.filter(({ key, g }) => {
  const have = fs.existsSync(file(key));
  if (have) aoOf.set(g, new Uint8Array(fs.readFileSync(file(key))));
  return !have;
});

if (todo.length) {
  const t0 = Date.now(),
    n = Math.min(4, availableParallelism(), todo.length);
  todo.sort((a, b) => b.g.n - a.g.n);
  let i = 0;
  await Promise.all(
    Array.from(
      { length: n },
      () =>
        new Promise<void>((done, fail) => {
          const w = new Worker(new URL('./bake.ts', import.meta.url));
          let cur: Job;
          const next = () => {
            if (i >= todo.length) {
              void w.terminate();
              return done();
            }
            cur = todo[i++];
            const { g, reach } = cur;
            const job: BakeJob = {
              P: new Float32Array(g.P),
              N: new Float32Array(g.N),
              I: new Uint32Array(g.I),
              S: new Uint8Array(g.S),
              M: new Uint32Array(g.M),
              rays: [56, 40, 28][g.lod],
              reach,
            };
            w.postMessage(job);
          };
          w.on('error', fail);
          w.on('message', (r: Uint8Array) => {
            aoOf.set(cur.g, r);
            fs.writeFileSync(file(cur.key), r);
            next();
          });
          next();
        }),
    ),
  );
  if (!quiet) console.log(`baked ${todo.length} meshes in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

// ---- 32-byte vertices, opaque and glass split, welded
const V: Uint32Array[] = [],
  X: Uint32Array[] = [],
  glassIds = new Set(FINISHES.flatMap(([k], i) => (k.startsWith('glass') ? [i] : [])));

let nv = 0,
  ni = 0;

function emit(g: Geo, glass: boolean): MeshRec | null {
  const f = new Float32Array(8),
    u = new Uint32Array(f.buffer),
    map = new Map<string, number>(),
    vs: number[] = [],
    ix: number[] = [],
    ao = aoOf.get(g)!;
  for (let t = 0; t < g.I.length; t += 3) {
    if (glassIds.has(g.M[g.I[t]] & 255) !== glass) continue;
    for (let k = 0; k < 3; k++) {
      const i = g.I[t + k];
      f[0] = g.P[i * 3];
      f[1] = g.P[i * 3 + 1];
      f[2] = g.P[i * 3 + 2];
      u[3] = packOct(g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]);
      u[4] = packOct(g.T[i * 3], g.T[i * 3 + 1], g.T[i * 3 + 2]);
      u[5] = (toHalf(g.U[i * 2]) | (toHalf(g.U[i * 2 + 1]) << 16)) >>> 0;
      u[6] = (Math.round(Math.min(1, g.W[i]) * 255) | (ao[i * 2 + 1] << 8) | (ao[i * 2] << 24)) >>> 0;
      u[7] = g.M[i];
      const key = u.join();
      let id = map.get(key);
      if (id === undefined) {
        map.set(key, (id = map.size));
        vs.push(...u);
      }
      ix.push(id);
    }
  }
  if (!ix.length) return null;
  const rec = { first: ni, count: ix.length, base: nv, verts: map.size };
  V.push(new Uint32Array(vs));
  X.push(new Uint32Array(ix));
  nv += map.size;
  ni += ix.length;
  return rec;
}

const models = recs.map(({ name, m, far, v }): ModelRec => ({
  name,
  lod: [m.lod?.[0] ?? 18, m.lod?.[1] ?? 60, Math.min(far, m.lod?.[2] ?? far)],
  shadow: m.shadow ?? 60,
  variants: v.map((a, k): VariantRec => {
    const { lights, attach, lines, glints, posts, heads, label } = a[0],
      solid = a.map(g => emit(g, false)),
      glass = a.map(g => emit(g, true));
    return {
      weight: (m.variants ?? [1])[k],
      tag: m.tags?.[k],
      solid,
      glass,
      lights,
      attach,
      lines,
      glints,
      posts,
      heads,
      label,
    };
  }),
}));

if (missing.length) console.warn('no model yet:', missing.join(' '));
if (regions.length > known) console.warn('regions without artwork:', regions.slice(known).join(' '));

// ---- the file
const cat = (a: Uint32Array[], n: number) => {
  const o = new Uint32Array(n);
  let k = 0;
  for (const x of a) {
    o.set(x, k);
    k += x.length;
  }
  return o;
};

const glyphs = packRead(
  new Uint8Array(gunzipSync(fs.readFileSync(path.join(stage, 'glyphs.pack')))).buffer as ArrayBuffer,
);

const arrays: Record<string, PackArray> = { v: cat(V, nv * 8), i: cat(X, ni), glyph: glyphs.arrays.sdf };

const meta: PropsMeta = {
  models,
  regions: regions.map((name, i) => art.regions[i] ?? { name, layer: 0, x: 0, y: 0, w: 4, h: 4, n: 1, retro: 0 }),
  artSize: art.size,
  artLayers: art.layers,
  font: glyphs.meta,
};

const pack = gzipSync(packWrite(meta, arrays), { level: 6 });
fs.writeFileSync(path.join(out, 'props.pack'), pack);

if (!quiet)
  for (const m of models) {
    if (only?.length && !only.includes(m.name)) continue;
    console.log(
      m.name.padEnd(20),
      m.variants.map(v => v.solid.map((s, l) => ((s?.count ?? 0) + (v.glass[l]?.count ?? 0)) / 3).join('/')).join('  '),
    );
  }

console.log(
  `${models.length} models, ${models.reduce((a, m) => a + m.variants.length, 0)} variants, ${(nv / 1e3).toFixed(0)}k vertices, ${(ni / 3e3).toFixed(0)}k triangles, ` +
    `${(pack.length / 1e6).toFixed(2)} MB`,
);
