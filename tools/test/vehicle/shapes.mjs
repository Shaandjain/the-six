/** Street furniture: the outline of every model at bumper height (15 cm to 1 m) next to the shape the collision world
 *  gives it (src/physics/shapes.ts).
 *  node tools/test/vehicle/shapes.mjs            what is off by more than 12 cm
 *  node tools/test/vehicle/shapes.mjs all        everything, one line per variant */
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import './headless.mjs';

const { packRead } = await import('../../../src/core/pack.ts'),
  { outline } = await import('../../../src/physics/shapes.ts'),
  all = process.argv[2] === 'all';

const raw = fs.readFileSync('public/props/props.pack'),
  b = raw[0] === 0x1f ? gunzipSync(raw) : raw,
  { meta, arrays } = packRead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
  V = new Float32Array(arrays.v.buffer, arrays.v.byteOffset, arrays.v.byteLength / 4),
  I = arrays.i;

/** the part of a triangle between two heights */
const slab = tri => {
  let P = tri;
  for (const [s, h] of [
    [1, 0.15],
    [-1, 1],
  ]) {
    const out = [];
    P.forEach((a, k) => {
      const c = P[(k + 1) % P.length],
        da = s * (a[1] - h),
        dc = s * (c[1] - h);
      if (da >= 0) out.push(a);
      if (da * dc < 0) out.push(a.map((v, j) => v + ((c[j] - v) * da) / (da - dc)));
    });
    P = out;
  }
  return P;
};

const reg = new Map(JSON.parse(fs.readFileSync('data/props.json', 'utf8')).props.map(p => [p.name, p])),
  f = (a, b) => `${a.toFixed(2)}..${b.toFixed(2)}`.padEnd(13);

let bad = 0;

for (const m of meta.models) {
  const p = reg.get(m.name);
  if (!p || p.breakSpeed === 0) continue;
  const O = outline(m.name, p.radius);
  m.variants.forEach((v, k) => {
    const r = v.solid[0];
    if (!r) return;
    const e = [1e9, -1e9, 1e9, -1e9];
    for (let t = r.first; t < r.first + r.count; t += 3)
      for (const q of slab(
        [0, 1, 2].map(j => {
          const o = (r.base + I[t + j]) * 8;
          return [V[o], V[o + 1], V[o + 2]];
        }),
      )) {
        e[0] = Math.min(e[0], q[0]);
        e[1] = Math.max(e[1], q[0]);
        e[2] = Math.min(e[2], q[2]);
        e[3] = Math.max(e[3], q[2]);
      }
    if (e[0] > e[1]) return;
    const off = O ? Math.max(...e.map((x, i) => Math.abs(x - O[i]))) : 0;
    if (off > 0.12) bad++;
    if (!all && off <= 0.12) return;
    console.log(
      `${m.name.padEnd(20)} ${k}  model x ${f(e[0], e[1])} z ${f(e[2], e[3])}  collider ${O ? `x ${f(O[0], O[1])} z ${f(O[2], O[3])}` : 'none'.padEnd(32)}  ${p.breakSpeed < 0 ? 'fixed' : 'breaks at ' + p.breakSpeed}  off by ${off.toFixed(2)}`,
    );
  });
}

console.log(`${bad} outlines are off by more than 12 cm`);
process.exit(0);
