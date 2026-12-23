/** Finds every place on a street, ramp or motorway where a building or a parapet of the city data stands across a car
 *  lane, and writes the way through to src/physics/openings.json. The collision world takes that volume out of its
 *  walls (src/physics/openings.ts). Run it again after the city was packed anew. No GPU, about a minute.
 *  node tools/test/vehicle/openings.mjs [--dry 1] */
import fs from 'node:fs';
import { game } from './headless.mjs';

const dry = process.argv.includes('--dry');

globalThis.fetch = async u => {
  const f = 'public' + String(u).split('?')[0];
  return fs.existsSync(f)
    ? new Response(fs.readFileSync(f), {
        headers: { 'content-type': f.endsWith('json') ? 'application/json' : 'application/octet-stream' },
      })
    : new Response(null, { status: 404 });
};

const src = p => import(new URL('../../../src/' + p, import.meta.url)),
  { loadCity } = await src('city/data.ts'),
  { MAT, MATERIALS, SURFACE_TAGS } = await src('materials/table.ts');

const inbox = new Map();
globalThis.self = globalThis;

globalThis.postMessage = r => {
  inbox.get(r.id)(r);
  inbox.delete(r.id);
};

await src('city/tile.worker.ts');
let id = 0;

const ask = m =>
  new Promise(f => {
    m.id = ++id;
    inbox.set(m.id, f);
    self.onmessage({ data: m });
  });

const D = await loadCity('/city'),
  T = 256;

// look at the walls as they are in the data, without the ways cut last time
(await src('physics/openings.ts')).WAYS.length = 0;

self.onmessage({
  data: {
    base: '/city',
    stamp: D.index.stamp,
    tags: Uint8Array.from(MATERIALS, m => Math.max(0, SURFACE_TAGS.indexOf(m.surface ?? 'asphalt'))),
    mats: MAT,
    b: D.buildings,
    hidden: null,
    terrain: D.terrain,
    tiles: Int32Array.from(D.index.tiles.flatMap(t => [t.ix, t.iz])),
    plain: { ground: true, marks: true, walls: true, water: true },
    wallMat: new Uint8Array(64),
  },
});

// lanes of streets, ramps and motorways, one sample a metre; a lane across an intersection counts as the smaller of the
// two streets it joins
const before = new Map();
for (const l of D.lanes) for (const n of l.next) before.set(n, l);

const cls = l =>
  l.edge >= 0
    ? D.edges[l.edge].cls
    : Math.max(...[before.get(l.id), D.lanes[l.next[0]]].map(q => (q ? (D.edges[q.edge]?.cls ?? 0) : 0)));

const by = new Map(),
  all = [];

for (const l of D.lanes) {
  if ((l.kind !== 'car' && l.kind !== 'mixed') || cls(l) > 5) continue;
  const p = l.pts,
    line = [];
  line.cls = cls(l);
  let left = 0;
  for (let i = 3; i < p.length; i += 3) {
    const dx = p[i] - p[i - 3],
      dy = p[i + 1] - p[i - 2],
      dz = p[i + 2] - p[i - 1],
      L = Math.hypot(dx, dz);
    if (L < 0.02) continue;
    let s = left;
    for (; s < L; s++) {
      const t = s / L,
        q = {
          x: p[i - 3] + dx * t,
          y: p[i - 2] + dy * t,
          z: p[i - 1] + dz * t,
          dx: dx / L,
          dz: dz / L,
          rise: dy / L,
          hit: false,
          fast: line.cls < 2,
          name: D.edges[l.edge]?.name ?? 'junction',
        };
      line.push(q);
      const k = `${Math.floor(q.x / T)}_${Math.floor(q.z / T)}`;
      let b = by.get(k);
      if (!b) by.set(k, (b = []));
      b.push(q);
    }
    left = s - L;
  }
  all.push(line);
}

// a long wall is stored with the tile of its middle, so the neighbours have to be there as well; tiles go from west to
// east and leave when they are two columns behind
const g = await game({ ground: () => {} }),
  P = g.phys,
  have = new Set(D.index.tiles.map(t => `${t.ix}_${t.iz}`)),
  there = new Map();

const bring = async (ix, iz) => {
  const at = `${ix}_${iz}`;
  if (!have.has(at) || there.has(at)) return;
  const keys = [];
  there.set(at, { ix, keys });
  for (const kind of ['near', 'lod']) {
    const o = (await ask({ kind, ix, iz, file: true }))[kind];
    if (!o) continue;
    const c = o.chunks,
      h = c.head;
    for (let q = 0; q < h.length; q += 8) {
      if (!h[q]) continue;
      const k = `${at}:${kind}${q}`;
      keys.push(k);
      P.addStatic(
        k,
        c.verts.slice(h[q + 1], h[q + 1] + h[q + 2]),
        c.idx.slice(h[q + 3], h[q + 3] + h[q + 4]),
        'asphalt',
        h[q] === 1 ? 'building' : 'other',
      );
    }
  }
};

for (const { ix, iz } of [...D.index.tiles].sort((a, b) => a.ix - b.ix || a.iz - b.iz)) {
  const pts = by.get(`${ix}_${iz}`);
  if (!pts) continue;
  for (const [at, t] of [...there])
    if (t.ix < ix - 1) {
      for (const k of t.keys) P.removeStatic(k);
      there.delete(at);
    }
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) await bring(ix + a, iz + b);
  P.flush([ix * T + 128, 0, iz * T + 128], 1e5);
  for (const s of pts)
    if (s.fast)
      for (const d of [-1, 1]) {
        const h = P.ray([s.x, s.y + 0.6, s.z], [-s.dz * d, 0, s.dx * d], 1.5, ['building']);
        if (h && Math.abs(h.normal[1]) < 0.7) s.hit = true;
      } // a parapet that runs along inside the lane
  for (const s of pts)
    test: for (const o of [-1.25, -0.6, 0, 0.6, 1.25])
      for (const up of [0.4, 0.9, 1.4]) {
        const h = P.ray([s.x - s.dz * o, s.y + up, s.z + s.dx * o], [s.dx, s.rise, s.dz], 1.05, ['building']);
        if (h && Math.abs(h.normal[1]) < 0.7) {
          s.hit = true;
          break test;
        }
      }
}

// neighbouring hits become one way through, in straight pieces of at most 8 m, a little longer than the obstacle; on
// motorways a parapet runs into the lane at a flat angle, so the way is wider there and begins 35 m earlier
const out = [],
  places = [];

for (const line of all)
  for (let i = 0; i < line.length; i++) {
    if (!line[i].hit) continue;
    const fast = line.cls < 2,
      join = fast ? 45 : 6,
      more = fast ? 35 : 2,
      wide = fast ? [2.3] : [];
    let j = i,
      gap = 0;
    for (let k = i + 1; k < line.length && gap < join; k++)
      if (line[k].hit) {
        j = k;
        gap = 0;
      } else gap++;
    const a = Math.max(0, i - more),
      b = Math.min(line.length - 1, j + 1 + more);
    places.push(`${line[i].name} ${line[i].x.toFixed(0)},${line[i].z.toFixed(0)} for ${j - i + 1} m`);
    for (let k = a; k < b; k += 8) {
      const p = line[k],
        q = line[Math.min(b, k + 8)];
      out.push([p.x, p.y, p.z, q.x, q.y, q.z, ...wide].map(v => +v.toFixed(2)));
    }
    i = j;
  }

console.log(
  `${D.index.stamp}: ${places.length} places in ${all.length} lanes, ${out.length} pieces\n` + places.join('\n'),
);

if (!dry)
  fs.writeFileSync(
    'src/physics/openings.json',
    `{ "city": "${D.index.stamp}", "ways": [\n` + out.map(r => JSON.stringify(r)).join(',\n') + '\n] }\n',
  );

process.exit(0);
