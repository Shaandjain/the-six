/** Drives the real streets without a GPU: the city's own tile worker makes the colliders, the game's autopilot follows
 *  the road network, and this lists what the car felt.
 *  node tools/test/vehicle/streets.mjs "5,300;5,-400;700,-400" [--kmh 60] [--g 7 lateral m/s^2] [--city test] [--over 1.2] [--near x,z,metres = every step there] [--log metres]   points = x,z on the way, the first is the start
 */
import fs from 'node:fs';
import { game, DEG } from './headless.mjs';

const a = process.argv.slice(2),
  opt = {},
  way = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else way.push(...a[i].split(';').map(p => p.split(',').map(Number)));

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
  { Ground, Roads } = await src('city/query.ts'),
  { Router } = await src('city/route.ts'),
  { MAT, MATERIALS, SURFACE_TAGS } = await src('materials/table.ts'),
  { Autopilot } = await src('game/autopilot.ts');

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
  ground = new Ground(D.terrain, D.index),
  roads = new Roads(D.edges, D.lanes),
  router = new Router(D.lanes, D.edges, roads);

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

const y = (x, z) => ground.at(x, z).y,
  start = way[0],
  L = roads.lane(
    start[0],
    start[1],
    undefined,
    start[2] === undefined ? Math.atan2(start[0] - way[1][0], start[1] - way[1][1]) : start[2],
    60,
  );

if (!L) throw new Error('no lane near the start');

let from = [...L.pos],
  yaw = L.yaw,
  line = [];

for (const [x, z] of way.slice(1)) {
  const r = router.find(from, [x, y(x, z), z], yaw);
  if (!r) throw new Error(`no route to ${x},${z}`);
  line.push(...r.pts);
  const q = r.pts.slice(-6);
  from = [...q.slice(3)];
  yaw = Math.atan2(q[0] - q[3], q[2] - q[5]); /* no turning round on the spot */
}

// tiles within reach of the line
const T = 256,
  need = new Set();

for (let i = 0; i < line.length; i += 3)
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      need.add(`${Math.floor((line[i] + dx * 230) / T)}_${Math.floor((line[i + 2] + dz * 230) / T)}`);

const have = new Set(D.index.tiles.map(t => `${t.ix}_${t.iz}`)),
  REG = new Map(JSON.parse(fs.readFileSync('data/props.json', 'utf8')).props.map(p => [p.name, p])),
  solids = [],
  things = [],
  groves = [];

for (const k of need)
  if (have.has(k)) {
    const [ix, iz] = k.split('_').map(Number);
    for (const kind of ['near', 'lod']) {
      const r = await ask({ kind, ix, iz, file: true }),
        o = r[kind];
      if (!o) continue;
      if (kind === 'near') ground.set(ix, iz, { ground: o.ground, deck: o.deck, mask: o.mask, deckMask: o.deckMask });
      // street furniture and trees, as src/props hands them to the physics world
      if (o.trees) groves.push([k, o.trees.tp]);
      for (let i = 0; i < (o.props?.types.length ?? 0); i++) {
        const type = D.index.propTypes[o.props.types[i]],
          p = REG.get(type),
          [x, y, z, yaw] = o.props.pos.subarray(i * 4, i * 4 + 4);
        if (p?.breakSpeed)
          things.push({
            type,
            pos: [x, y, z],
            yaw,
            radius: p.radius,
            height: p.height,
            mass: p.mass,
            breakSpeed: p.breakSpeed,
          });
      }
      const c = o.chunks,
        h = c.head;
      for (let q = 0; q < h.length; q += 8)
        solids.push([
          `${kind}:${k}:${q}`,
          c.verts.subarray(h[q + 1], h[q + 1] + h[q + 2]),
          c.idx.subarray(h[q + 3], h[q + 3] + h[q + 4]),
          c.tags.subarray(h[q + 5], h[q + 5] + h[q + 4] / 3),
          ['ground', 'building', 'other'][h[q]],
        ]);
    }
  }

const near = opt.near?.split(',').map(Number),
  kmh = +(opt.kmh ?? 60),
  over = +(opt.over ?? 1.2),
  g = await game({
    pos: L.pos,
    yaw: L.yaw,
    ground: phys => {
      for (const s of solids) phys.addStatic(...s);
      for (const p of things) phys.addProp(p);
      for (const t of groves) phys.addTrees(...t);
    },
    city: {
      ground: (x, z, y) => ground.at(x, z, y),
      nearestLane: (x, z, y, yaw, max) => roads.lane(x, z, y, yaw, max),
      nearestRoad: (x, z, y, max) => roads.road(x, z, y, max),
    },
  });

g.player.teleport(L.pos, L.yaw);
const pilot = new Autopilot(g.ctx);
pilot.follow(line, { cap: kmh / 3.6, lateral: +(opt.g ?? 7), braking: 7 });

let last = null,
  worst = [],
  air = 0,
  far = 0,
  slip = 0,
  top = 0,
  m = 0,
  sq = 0,
  n = 0,
  deep = 0;

const tags = {},
  heard = {},
  cpu = process.cpuUsage(); // wall-clock time says little on a busy machine

const step = g.phys.fixed.bind(g.phys),
  slow = [];

g.phys.fixed = h => {
  const c = process.cpuUsage();
  step(h);
  const ms = process.cpuUsage(c).user / 1000,
    [x, , z] = g.car.p;
  if (ms > 2) slow.push([ms, x, z]);
};

g.ctx.bus.on('collision', e => {
  (heard[e.other] ??= []).push([e.pos[0].toFixed(0), e.pos[2].toFixed(0), e.speed.toFixed(1)].join(','));
});

g.ctx.bus.on('prop-hit', e => {
  (heard['and knocked over'] ??= []).push(`${e.type} ${e.pos[0].toFixed(0)},${e.pos[2].toFixed(0)}`);
});

g.run(
  +(opt.seconds ?? 600),
  () => {
    pilot.update(1 / 60);
    return pilot.done
      ? { stick: { brake: 1 } }
      : { stick: { steer: pilot.steer, throttle: pilot.throttle, brake: pilot.brake } };
  },
  g => {
    if (pilot.done && g.kmh < 1) {
      g.ctx.time = 1e9;
      return;
    }
    const p = g.car.p,
      up = g.axis(3);
    n++;
    sq += up * up;
    if (last) m += Math.hypot(p[0] - last[0], p[2] - last[2]);
    last = [p[0], p[1], p[2]];
    if (g.car.airTime > 0.05) air += 1 / 120;
    far = Math.max(far, Math.abs(pilot.error));
    slip = Math.max(slip, (Math.abs(g.beta) / DEG) * (g.kmh > 15));
    top = Math.max(top, g.kmh);
    for (const w of g.car.wheels) deep = Math.max(deep, w.s);
    if (near && Math.hypot(p[0] - near[0], p[2] - near[1]) < near[2])
      console.log(
        `${g.t.toFixed(3)} @${p[0].toFixed(2)},${p[2].toFixed(2)} ${g.kmh.toFixed(1)} km/h  g ahead ${g.lon.toFixed(2)} left ${g.lat.toFixed(2)} up ${up.toFixed(2)}  wheels cm ${g.car.wheels.map(w => (w.s * 100).toFixed(1) + (w.kerb > 1.4 ? '!' : '')).join(' ')}  nose up ${(g.pitch / DEG).toFixed(2)} lean ${(g.roll / DEG).toFixed(2)}  ${g.player.wheels.map(w => w.tag).join(' ')}`,
      );
    if (opt.log && m > (g.mark ?? 0)) {
      g.mark = m + +opt.log;
      const R = roads.road(p[0], p[2], p[1], 30);
      console.log(
        `${m.toFixed(0)} m @${p[0].toFixed(0)},${p[2].toFixed(0)} y ${(p[1] - 0.45).toFixed(1)} ${g.kmh.toFixed(0)} km/h ${R?.edge.name} ${R?.off.toFixed(1)} of ${R?.edge.width.toFixed(1)}: ${g.player.wheels.map(w => w.tag).join(' ')}`,
      );
    }
    for (const w of g.player.wheels) tags[w.tag] = (tags[w.tag] ?? 0) + 1;
    if (Math.abs(up) > over) {
      const w = worst.at(-1);
      if (w && Math.hypot(w.x - p[0], w.z - p[2]) < 6) {
        if (Math.abs(up) > Math.abs(w.g)) Object.assign(w, { g: up, x: p[0], z: p[2], kmh: g.kmh });
      } else worst.push({ g: up, x: p[0], z: p[2], kmh: g.kmh });
    }
  },
);

console.log(
  `${(m / 1000).toFixed(2)} km in ${(n / 120).toFixed(0)} s, top ${top.toFixed(0)} km/h, ${solids.length} colliders, ${things.length} props, ${groves.reduce((n, t) => n + t[1].length / 5, 0)} trees; vertical g RMS ${Math.sqrt(sq / n).toFixed(3)}, in the air ${air.toFixed(2)} s, deepest wheel ${(deep * 100).toFixed(1)} cm, off the line at most ${far.toFixed(2)} m, slip at most ${slip.toFixed(1)} deg, ${(process.cpuUsage(cpu).user / 1000 / n).toFixed(3)} ms of processor time per step, ${slow.length} of ${n} steps above 2 ms: ${slow
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5)
    .map(([ms, x, z]) => `${ms.toFixed(1)} @${x.toFixed(0)},${z.toFixed(0)}`)
    .join(' | ')}`,
);

console.log(
  'surfaces % ' +
    Object.entries(tags)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${((v / n / 4) * 100).toFixed(1)}`)
      .join(', '),
);

for (const [k, l] of Object.entries(heard)) console.log(`touched ${k} x${l.length}: ` + l.slice(0, 8).join(' | '));

console.log(
  `${worst.length} places above ${over} g: ` +
    worst
      .sort((a, b) => Math.abs(b.g) - Math.abs(a.g))
      .slice(0, 12)
      .map(w => `${w.g.toFixed(1)} g @${w.x.toFixed(1)},${w.z.toFixed(1)} at ${w.kmh.toFixed(0)}`)
      .join(' | '),
);

process.exit(0);
