/** The real car and physics in Node against fences, patio chairs, a hedge, a stoop and a scaffold of the kit:   node tools/kit/solid.mjs
 *  Prints for each what gave way, how far it flew and what became of the car. Exit code 1 when something light stood
 *  firm, something solid gave way, or a block was left behind. */
import { flat, game } from '../test/vehicle/headless.mjs';

const { Solids } = await import('../../src/city/kit/solid.ts'),
  { opts } = await import('../../src/city/kit/format.ts'),
  STRIDE = 14;

// piece, options, size, turned to face the wall, km/h, gives way
const CASES = [
  ['rail', opts('rail', 'iron'), [2, 0.95, 1], false, 40, true],
  ['rail', opts('rail', 'picket'), [2, 1, 1], false, 25, true],
  ['stuff', opts('stuff', 'chair'), [1, 1, 1], false, 30, true],
  ['stuff', opts('stuff', 'table'), [1, 1, 1], false, 24, true],
  ['umbrella', opts('umbrella', 'square'), [2.4, 2.75, 2.4], false, 30, true],
  ['hedge', opts('hedge', 'hedge'), [1.8, 1, 0.7], false, 40, true],
  ['flowers', opts('flowers', 'trough'), [1.1, 0.4, 0.3], false, 40, true],
  ['steps', opts('steps', 'stone'), [1.4, 0.8, 1.15], true, 20, false],
  ['deck', opts('deck', 'brick'), [2.6, 0.8, 1.9], false, 20, false],
  ['scaffold', opts('scaffold', 'bay'), [2.1, 2, 1.2], false, 30, false],
];

let bad = 0;

for (const [piece, seed, size, turned, kmh, light] of CASES) {
  const g = await game({ kmh, ground: flat() }),
    blocks = new Set();
  let hidden = 0,
    high = 0;
  const I = {
      addBlock: (type, n) => {
        const b = { type, n };
        blocks.add(b);
        return b;
      },
      removeBlock: b => blocks.delete(b),
      hide: (b, i, on) => {
        hidden += on ? 1 : 0;
      },
      set: (b, i, p) => {
        b.at = [...p];
      },
      commit() {},
      resetMotion() {},
    },
    S = new Solids({ instances: I }, g.ctx);
  const n = 3,
    f = new Float32Array(n * STRIDE),
    u = new Uint32Array(f.buffer),
    k = turned ? -1 : 1;
  for (let i = 0; i < n; i++) {
    f.set(
      [size[0] * k, 0, 0, (i - 1) * size[0] + (turned ? size[0] : 0), 0, size[1], 0, 0, 0, 0, size[2] * k, -12],
      i * STRIDE,
    );
    u[i * STRIDE + 13] = seed;
  } // three side by side across the road
  const l = { tile: 'test', piece, type: 1, x: 0, z: 0, n, f, u, block: {}, loose: true };
  S.add(l);
  for (let t = 0; t < 240; t++) {
    g.frame();
    S.update(1 / 60);
    high = Math.max(high, g.player.pos[1]);
  }
  const flew = [...blocks].map(b => Math.hypot(b.at[0], b.at[2] + 12)),
    stopped = g.player.pos[2] > -12.5 - size[2],
    left = blocks.size;
  S.remove(l);
  const ok =
    (light ? hidden > 0 && !stopped && flew.every(Number.isFinite) : hidden === 0 && stopped) &&
    blocks.size === 0 &&
    g.phys.stats.props === 0 &&
    !S.off;
  if (!ok) bad++;
  console.log(
    `${ok ? 'ok ' : 'BAD'} ${piece.padEnd(9)} at ${kmh} km/h: ${hidden} of ${n} gave way${left ? `, lie ${flew.map(d => d.toFixed(1)).join(' ')} m away` : ''}; car now ${g.kmh.toFixed(0)} km/h at ${(-g.player.pos[2]).toFixed(1)} m, highest ${high.toFixed(2)} m; heard ${
      [...new Set(g.heard('prop-hit').map(e => e.type))].join(' ') ||
      g
        .heard('collision')
        .slice(0, 1)
        .map(e => e.other)
        .join('') ||
      'nothing'
    }`,
  );
}

process.exit(bad ? 1 : 0);
