/** Every car lane of the city against what a car would meet there: holes, steps, walls, parapets, street furniture and
 *  trees in the way. No GPU; tile by tile, so it needs little memory (about a minute). Motorways and main streets come
 *  first in every list, back lanes and driveways last.
 *  node tools/test/vehicle/lanes.mjs [--city test] [--list 30 places per kind] [--only x0,z0,x1,z1] */
import fs from 'node:fs';
import { game, outline } from './headless.mjs';

const opt = {},
  a = process.argv.slice(2);

for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];

globalThis.fetch = async u => {
  const f = 'public' + String(u).split('?')[0];
  return fs.existsSync(f)
    ? new Response(fs.readFileSync(f), {
        headers: { 'content-type': f.endsWith('json') ? 'application/json' : 'application/octet-stream' },
      })
    : new Response(null, { status: 404 });
};

const src = p => import(new URL('../../../src/' + p, import.meta.url)),
  base = '/city' + (opt.city ? '_' + opt.city : ''),
  { loadCity } = await src('city/data.ts'),
  { Roads } = await src('city/query.ts'),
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

const D = await loadCity(base),
  roads = new Roads(D.edges, D.lanes),
  REG = new Map(JSON.parse(fs.readFileSync('data/props.json', 'utf8')).props.map(p => [p.name, p])),
  T = 256,
  SIDE = 0.9 /* half a car */,
  box = opt.only?.split(',').map(Number);

self.onmessage({
  data: {
    base,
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

// name and class of a lane; a lane across an intersection counts as the smaller of the two streets it joins
const CLS = [
    'motorway',
    'ramp',
    'primary',
    'secondary',
    'tertiary',
    'local street',
    'lane',
    'driveway',
    'parking aisle',
    'pedestrian',
    'path',
  ],
  before = new Map();

for (const l of D.lanes) for (const n of l.next) before.set(n, l);

const street = l => {
  const e = l.edge < 0 ? null : D.edges[l.edge];
  if (e) return { cls: e.cls, name: `${e.name || 'unnamed'}${e.layer ? `, layer ${e.layer}` : ''}` };
  const ends = [before.get(l.id), D.lanes[l.next[0]]]
    .map(q => q && D.edges[q.edge])
    .filter(Boolean)
    .sort((a, b) => b.cls - a.cls);
  return {
    cls: ends[0]?.cls ?? 9,
    name: `junction of ${[...new Set(ends.map(e => e.name || 'unnamed'))].join(' and ')}`,
  };
};

// samples every two metres, sorted by tile
const by = new Map(),
  drive = l => l.kind === 'car' || l.kind === 'mixed',
  RAIL = 0.76; /* from the middle of a track to the middle of a rail */

let km = 0;

for (const l of D.lanes) {
  const track = l.kind === 'mixed' || l.kind === 'streetcar';
  if (!drive(l) && !track) continue;
  const p = l.pts,
    on = street(l);
  let run = null;
  for (let i = 3; i < p.length; i += 3) {
    const dx = p[i] - p[i - 3],
      dy = p[i + 1] - p[i - 2],
      dz = p[i + 2] - p[i - 1],
      L = Math.hypot(dx, dz),
      n = Math.max(1, Math.round(L / 2));
    if (L < 0.05) continue;
    if (drive(l)) km += L / 1000;
    for (let k = 0; k < n; k++) {
      const t = k / n,
        x = p[i - 3] + dx * t,
        z = p[i - 1] + dz * t,
        u = ((x % T) + T) % T,
        w = ((z % T) + T) % T;
      if (Math.min(u, w, T - u, T - w) < 0.6) continue; /* a tile ends here, the other half of the road is next door */
      const key = `${Math.floor(x / T)}_${Math.floor(z / T)}`;
      run = {
        x,
        y: p[i - 2] + dy * t,
        z,
        dx: dx / L,
        dz: dz / L,
        long: Math.min(2, L / n),
        rise: dy / L,
        on,
        track,
        car: drive(l),
        before: run,
      };
      let s = by.get(key);
      if (!s) by.set(key, (s = []));
      s.push(run);
    }
  }
}

const found = { hole: [], step: [], rail: [], wall: [], structure: [], furniture: [], tree: [] },
  note = (kind, x, y, z, { name, cls }, what, size) => {
    const s = found[kind].find(
      s => s.name === name && s.what === what && Math.hypot(s.x1 - x, s.z1 - z) < 25 && Math.abs(s.y - y) < 4,
    );
    if (s) {
      s.n++;
      s.x1 = x;
      s.z1 = z;
      s.size = Math.max(s.size, size);
    } else found[kind].push({ x, y, z, x1: x, z1: z, name, cls, what, size, n: 1 });
  };

const g = await game({ ground: () => {} }),
  P = g.phys;

let missing = 0;

for (const t of D.index.tiles) {
  const { ix, iz } = t,
    pts = by.get(`${ix}_${iz}`);
  if (!pts || (box && (ix * T > box[2] || ix * T + T < box[0] || iz * T > box[3] || iz * T + T < box[1]))) continue;
  const keys = [],
    props = [];
  for (const kind of ['near', 'lod']) {
    const o = (await ask({ kind, ix, iz, file: true }))[kind];
    if (!o) {
      if (kind === 'near') missing++;
      continue;
    }
    const c = o.chunks,
      h = c.head;
    for (let q = 0; q < h.length; q += 8) {
      const k = kind + q;
      keys.push(k);
      P.addStatic(
        k,
        c.verts.subarray(h[q + 1], h[q + 1] + h[q + 2]),
        c.idx.subarray(h[q + 3], h[q + 3] + h[q + 4]),
        'asphalt',
        ['ground', 'building', 'other'][h[q]],
      );
    }
    for (let i = 0; i < (o.props?.types.length ?? 0); i++) {
      const p = REG.get(D.index.propTypes[o.props.types[i]]),
        [x, y, z, yaw] = o.props.pos.subarray(i * 4, i * 4 + 4),
        O = p?.breakSpeed && outline(p.name, p.radius);
      if (O)
        props.push([
          x,
          y,
          z,
          yaw,
          O,
          p.breakSpeed < 0 || p.breakSpeed > 8 ? p.name : p.name + ' (gives way)',
          'furniture',
        ]);
    }
    if (o.trees)
      for (let i = 0; i < o.trees.tp.length; i += 5) {
        const [x, y, z, h] = o.trees.tp.subarray(i, i + 5),
          r = h * 0.0135;
        if (h > 3.5) props.push([x, y, z, 0, [-r, r, -r, r], 'tree', 'tree']);
      }
  }
  P.flush([ix * T + 128, 0, iz * T + 128], 1e4);
  for (const s of pts) {
    const h = P.ray([s.x, s.y + 1.2, s.z], [0, -1, 0], 4, ['ground']);
    s.g = h ? h.pos[1] : null;
    if (s.track && h)
      for (const o of [-RAIL, RAIL]) {
        const r = P.ray([s.x - s.dz * o, s.y + 2, s.z + s.dx * o], [0, -1, 0], 4, ['ground']),
          up = r ? r.pos[1] - s.g : 0;
        if (Math.abs(up) > 0.04)
          note('rail', s.x, s.y, s.z, s.on, up > 0 ? 'rail above the road' : 'rail below the road', Math.abs(up));
      }
    if (!s.car) continue;
    if (!h) {
      note('hole', s.x, s.y, s.z, s.on, 'nothing to drive on', 9);
      continue;
    }
    const off = s.g - s.y;
    if (Math.abs(off) > 0.35)
      note(
        'hole',
        s.x,
        s.y,
        s.z,
        s.on,
        off < 0 ? 'the road is lower than the lane' : 'the road is higher than the lane',
        Math.abs(off),
      );
    const b = s.before;
    if (b?.g != null && Math.hypot(b.x - s.x, b.z - s.z) < 3) {
      const jump = Math.abs(s.g - b.g - b.rise * b.long);
      if (jump > 0.1 && Math.abs(off) < 0.35) note('step', s.x, s.y, s.z, s.on, 'step', jump);
    }
    for (const o of [-SIDE, 0, SIDE])
      for (const up of [0.5, 1.1]) {
        const q = P.ray([s.x - s.dz * o, s.g + up, s.z + s.dx * o], [s.dx, s.rise, s.dz], s.long, ['building']);
        if (q && Math.abs(q.normal[1]) < 0.6)
          note(
            q.kind === 'building' ? 'wall' : 'structure',
            q.pos[0],
            q.pos[1],
            q.pos[2],
            s.on,
            q.kind === 'building' ? 'building' : 'parapet, girder or pier',
            1,
          );
      }
  }
  for (const [x, y, z, yaw, [x0, x1, z0, z1], what, kind] of props) {
    const c = Math.cos(yaw),
      q = Math.sin(yaw),
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2,
      X = x + cx * c + cz * q,
      Z = z - cx * q + cz * c,
      L = roads.lane(X, Z, y, undefined, 9);
    if (!L || !drive(L.lane) || Math.abs(L.pos[1] - y) > 1.5) continue;
    const rx = Math.cos(L.yaw),
      rz = -Math.sin(L.yaw),
      v = [
        [x0, z0],
        [x0, z1],
        [x1, z0],
        [x1, z1],
      ].map(([a, d]) => L.off + ((a - cx) * c + (d - cz) * q) * rx + ((d - cz) * c - (a - cx) * q) * rz);
    if (Math.min(...v) < SIDE && Math.max(...v) > -SIDE) note(kind, X, y, Z, street(L.lane), what, 1);
  }
  for (const k of keys) P.removeStatic(k);
}

console.log(`${base} ${D.index.stamp}: ${km.toFixed(0)} km of car lanes, ${missing} tiles without detail`);

const TITLE = {
  hole: 'no road, or more than 35 cm off the lane',
  step: 'steps of more than 10 cm',
  rail: 'rails more than 4 cm off the road',
  wall: 'buildings in the way',
  structure: 'parapets, girders or piers in the way',
  furniture: 'furniture in the way',
  tree: 'trees in the way',
};

for (const [k, l] of Object.entries(found)) {
  const per = {},
    main = l.filter(s => s.cls < 6).length;
  console.log(`${TITLE[k]}: ${l.length} places, ${main} of them on streets, the rest in lanes and driveways`);
  if (k === 'furniture') {
    for (const s of l) if (s.cls < 6) per[s.what] = (per[s.what] ?? 0) + s.n;
    console.log(
      '  on streets: ' +
        Object.entries(per)
          .sort((a, b) => b[1] - a[1])
          .map(([a, b]) => `${a} ${b}`)
          .join(', '),
    );
  }
  for (const s of l
    .sort(
      (a, b) =>
        a.cls - b.cls ||
        (k === 'hole'
          ? b.n - a.n
          : k === 'step' || k === 'rail'
            ? b.size - a.size
            : Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)),
    )
    .slice(0, +(opt.list ?? 30)))
    console.log(
      `  ${CLS[s.cls]} ${s.x.toFixed(0)},${s.z.toFixed(0)}${s.n > 1 ? ` .. ${s.x1.toFixed(0)},${s.z1.toFixed(0)}` : ''} y ${s.y.toFixed(1)} ${s.name}: ${s.what}${k === 'hole' ? ` for ${s.n * 2} m${s.size < 9 ? `, up to ${s.size.toFixed(1)} m` : ''}` : k === 'step' || k === 'rail' ? ` ${(s.size * 100).toFixed(0)} cm` : ''}`,
    );
}

process.exit(0);
