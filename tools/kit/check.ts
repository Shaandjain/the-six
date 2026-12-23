/** node tools/kit/run.mjs check [all | ix_iz ...] [--where piece[.option]] [--doy 200] [--streets] [--again 3]   furnishes tiles and lists errors, odd sizes, pieces per type (all seasons) and per camera place on that day of the year, and time. No names = the places of src/lab/kit_views.ts.
 *  --again repeats every tile and keeps the shortest time of each step: use it to judge speed on a busy machine.
 *  --where lists cameras for `view`, 10 m in front of that piece, one every 60 m. --streets compares awnings and signs
 *  per street with table C of docs/research/streetscape.md. */
import { opts, type Piece } from '../../src/city/kit/format';
import { CELL, inSeason, STRIDE } from '../../src/city/kit/pen';
import { VIEWS } from '../../src/lab/kit_views';
import { Town, type Tile } from './town';

const names = process.argv.slice(2),
  take = (k: string, value = true) => {
    const i = names.indexOf('--' + k);
    return i < 0 ? '' : names.splice(i, value ? 2 : 1).pop()!;
  },
  [want, trait] = take('where').split('.'),
  mask = trait ? opts(want as Piece, trait as never) : 0,
  doy = Number(take('doy') || 200),
  again = Number(take('again') || 1),
  byStreet = take('streets', false) !== '',
  found: number[][] = [],
  T = new Town(),
  places = Object.entries(VIEWS).filter(([k]) => !k.startsWith('air_')),
  list =
    names[0] === 'all' ? T.keys : names.length ? names : [...new Set(places.flatMap(([, v]) => T.around(v[0], v[2])))];

const far = new Map(
    T.meta.types.map(t => [t.name as string, Math.max(...t.parts.flatMap(p => p.lods.map(l => l.far)))]),
  ),
  count = new Map<string, number>(),
  classes = new Map<string, number>(),
  errors = new Map<string, number>(),
  odd = new Map<string, number>(),
  steps: [number, string][] = [],
  ms: number[] = [],
  cells: { x: number; z: number; type: string; n: number }[] = [],
  streets = new Map<string, { shops: number; w: number; awnings: Set<string>; signs: number }>();

let lamps = 0,
  signs = 0,
  all = 0;

const note = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n),
  R = T.B.arrays,
  street = (b: number) => {
    const k = `${T.B.meta.strings[R.street?.[b]] || '?'} | ${T.hoods[R.hood[b]] ?? ''}`;
    let s = streets.get(k);
    if (!s) streets.set(k, (s = { shops: 0, w: 0, awnings: new Set(), signs: 0 }));
    return s;
  };

for (const key of list) {
  const best: number[] = [],
    who: string[] = [];
  let t!: Tile;
  for (let a = 1; a <= again; a++) {
    if (a > 1) T.forget(key);
    let i = 0;
    t = T.tile(key, {
      site: s => {
        if (a > 1) return;
        classes.set(s.cls, (classes.get(s.cls) ?? 0) + 1);
        for (const p of s.shops)
          if (p.trade > 0 && p.trade < 13 && p.trade !== 11) {
            const q = street(s.b);
            q.shops++;
            q.w += p.w;
          }
      },
      step: (q, s) => {
        best[i] = Math.min(best[i] ?? 1e9, q);
        who[i++] = `${s.cls} #${s.b} in ${key}`;
      },
      error: (e, cls, b) => {
        if (a === 1)
          note(
            errors,
            `${cls} #${b}: ${(e.stack ?? '')
              .split('\n')
              .slice(0, 2)
              .join(' ')
              .replace(/\(.*\//, '(')}`,
          );
      },
    });
  }
  const { pen, ground } = t;
  ms.push(best.reduce((x, y) => x + y, 0));
  best.forEach((q, i) => {
    if (q > 1) steps.push([q, who[i]]);
  });
  all += best.length;
  signs = Math.max(signs, T.signs.used);
  for (const c of pen.cells.values()) {
    lamps += c.lamps.length;
    for (const bag of c.bags.values()) {
      const type = bag.piece;
      note(count, type, bag.n);
      if (inSeason(bag.season, doy)) cells.push({ x: (c.x + 0.5) * CELL, z: (c.z + 0.5) * CELL, type, n: bag.n });
      for (let q = 0; q < bag.n; q++) {
        const o = q * STRIDE,
          m = bag.f,
          sx = Math.hypot(m[o], m[o + 8]),
          sy = m[o + 5],
          sz = Math.hypot(m[o + 2], m[o + 10]),
          g = ground(m[o + 3], m[o + 11], m[o + 7]),
          k = type === 'awning' || type === 'sign' ? T.specs.get(bag.u[o + 13] & 0x3ffff) : null;
        if (k) {
          const e = street(k.building);
          if (type === 'sign') e.signs++;
          else e.awnings.add(`${key} ${k.building} ${k.hours.seed}`);
        }
        if (![...m.subarray(o, o + 12)].every(Number.isFinite)) note(odd, type + ': not a number');
        else if (Math.max(sx, sz) > 45 || sy > 60 || Math.min(sx, sy, sz) < 0.02)
          note(odd, `${type}: size ${[sx, sy, sz].map(v => v.toFixed(1)).join(' x ')}`);
        if (g && m[o + 7] < g.y - 2.5) note(odd, type + ': far under the ground');
        const x = m[o + 3],
          z = m[o + 11],
          ux = m[o] / sx,
          uz = m[o + 8] / sx;
        if (
          type === want &&
          (bag.u[o + 13] & mask) >>> 0 === mask &&
          found.every(p => Math.hypot(p[3] - x, p[5] - z) > 60)
        )
          found.push([x - uz * 9 + ux * 5, 0, z + ux * 9 + uz * 5, x, 1.4, z]);
      }
    }
  }
  if (names[0] === 'all') T.forget(key);
}

const total = [...count.values()].reduce((x, y) => x + y, 0),
  top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);

ms.sort((a, b) => a - b);
steps.sort((a, b) => b[0] - a[0]);

console.log(
  `${ms.length} tiles, ${total} pieces, ${lamps} lamps, ${signs} signs at once; ms per tile median ${ms[ms.length >> 1].toFixed(1)} max ${ms[ms.length - 1].toFixed(1)}\n${top(
    count,
    99,
  )
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')}\nbuildings: ${top(classes, 99)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ')}`,
);

for (const [k, v] of places) {
  const near = cells.filter(c => Math.hypot(c.x - v[0], c.z - v[2]) - CELL * 0.71 < (far.get(c.type) ?? 0) + 10);
  if (near.length)
    console.log(`  ${k.padEnd(16)} ${near.reduce((s, c) => s + c.n, 0)} instances in ${near.length} blocks`);
}

if (byStreet)
  for (const [k, s] of [...streets].sort((a, b) => b[1].shops - a[1].shops).slice(0, 60))
    console.log(
      `  ${k.padEnd(48)} ${String(s.shops).padStart(4)} shops, awnings ${((100 * s.awnings.size) / s.shops).toFixed(0).padStart(3)} %, signs per 10 m ${((10 * (s.signs + s.shops)) / s.w).toFixed(1)} (${((10 * s.signs) / s.w).toFixed(1)} of them blades and boards)`,
    );

if (steps.length)
  console.log(
    `${steps.length} of ${all} steps over 1 ms: ` +
      steps
        .slice(0, 8)
        .map(([t, s]) => `${t.toFixed(1)} ${s}`)
        .join(', '),
  );

for (const [k, v] of top(errors, 20)) console.log(`ERROR x${v} ${k}`);
for (const [k, v] of top(odd, 25)) console.log(`odd x${v} ${k}`);

if (want)
  console.log(`${want} seen from ${found.map(p => p.map(q => +q.toFixed(1)).join(',')).join('  ') || 'nowhere'}`);

if (errors.size) process.exitCode = 1;
