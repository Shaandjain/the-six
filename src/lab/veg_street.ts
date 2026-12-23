import { packOct } from '../core/math';
import { rng, weighted } from '../core/rng';
import { MAT } from '../materials/table';
import type { Renderer } from '../render/renderer';
import { WorldMeshBuilder } from '../render/statics';
import { Blocks, row } from './facades_blocks';

/** A residential street like the Annex: 8.5 m of asphalt along x, curbs, grass boulevard with trees, sidewalk, front
 *  lawns and houses on both sides. Returns the building records (arrays as in buildings.pack), so that the lab dresses
 *  house fronts exactly like the game does. */
export const CURB = 4.25,
  WALK = [6.5, 8.2],
  FRONT = 14.2,
  LENGTH = 150;

export async function residentialStreet(
  r: Renderer,
): Promise<{
  records: Record<string, number[]>;
  ray: (o: number[], d: number[], max: number) => { pos: number[]; normal: number[] } | null;
  plant: (add: (name: string, x: number, z: number, dbh: number) => void) => void;
}> {
  const g = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    real = !!r.modules.materials,
    word = (edge: number, cls: number, wheel = 0, flags = 0) =>
      real
        ? (Math.min(255, Math.round(edge * 100)) | (cls << 8) | (Math.round(wheel * 255) << 16) | (flags << 24)) >>> 0
        : 0;
  const strip = (
    za: number,
    ya: number,
    zb: number,
    yb: number,
    mat: number,
    a: number,
    b: number,
    x0 = -LENGTH,
    x1 = LENGTH,
    uv?: (x: number, z: number) => [number, number],
  ) => {
    const n = Math.ceil((x1 - x0) / 12),
      hi = za > zb,
      [z0, y0, w0, z1, y1, w1] = hi ? [za, ya, a, zb, yb, b] : [zb, yb, b, za, ya, a],
      N = packOct(0, 1, (y1 - y0) / Math.max(0.01, z0 - z1));
    let p = -1,
      q = -1;
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n,
        V = (z: number, y: number, w: number) => {
          const [u, v] = uv ? uv(x, z) : [x, z];
          return g.vert(x, y, z, N, u, v, mat, w);
        },
        i = V(z0, y0, w0),
        j = V(z1, y1, w1);
      if (k) g.quad(p, i, j, q);
      p = i;
      q = j;
    }
  };
  const B = new Blocks(),
    left = [
      ['annex_house', 7],
      ['bay_gable', 8],
      ['foursquare', 5],
      ['annex_house', 6],
    ] as const,
    right = [
      ['bay_gable', 9],
      ['annex_house', 6],
      ['mansard_row', 5],
      ['foursquare', 6],
    ] as const;
  for (const [face, list] of [
    [1, left],
    [-1, right],
  ] as const) {
    let x = -LENGTH + 24;
    list.forEach(([cls, n], i) => {
      const half = row(new Blocks(), cls, n, 0, 1, i + 3);
      row(B, cls, n, -FRONT, face, i + 3, x + half);
      x += half * 2 + 3;
    });
  }
  for (const s of [-1, 1]) {
    const st = (x: number, z: number): [number, number] => [x, Math.abs(z) - CURB],
      hw = CURB;
    strip(0, -0.07, s * 1.95, -0.1, MAT.asphalt, word(2.55, 5, s > 0 ? 0 : 1), word(2.3, 5, s > 0 ? 1 : 0));
    strip(s * 1.95, -0.1, s * hw, -0.15, MAT.asphalt, word(2.3, 5, 0), word(0, 5, 0));
    {
      const F = packOct(0, 0, -s);
      let p = -1,
        q = -1;
      for (let k = 0; k <= 40; k++) {
        const x = -LENGTH + (LENGTH * 2 * k) / 40,
          i = g.vert(x, 0, s * hw, F, x, 0.15, MAT.curb, word(0, 9, 0, 64)),
          j = g.vert(x, -0.15, s * hw, F, x, 0, MAT.curb, word(0, 9, 0, 64));
        if (k) s > 0 ? g.quad(p, i, j, q) : g.quad(i, p, q, j);
        p = i;
        q = j;
      }
    }
    strip(s * hw, 0, s * (hw + 0.16), 0, MAT.curb, word(0, 9, 0, 64), word(0.16, 9, 0, 64), -LENGTH, LENGTH, st);
    strip(s * (hw + 0.16), 0, s * WALK[0], 0.04, MAT.grass, word(0.16, 255), word(2.25, 255));
    strip(
      s * WALK[0],
      0.04,
      s * WALK[1],
      0.07,
      MAT.sidewalk,
      word(2.25, 9, 0, 64),
      word(2.55, 9, 0, 64),
      -LENGTH,
      LENGTH,
      st,
    );
    // lawns, cut by a path to every front door
    let x = -LENGTH;
    B.rec.cx
      .map((c, i) => [c + B.rec.ex[i] * 0.45, B.rec.fz[i]])
      .filter(q => q[1] === -s)
      .map(q => q[0])
      .sort((a, b) => a - b)
      .forEach(c => {
        if (c - 0.6 > x + 0.3) {
          strip(s * WALK[1], 0.07, s * (FRONT + 14), 0.15, MAT.grass, word(2.55, 255), word(2.55, 255), x, c - 0.6);
          strip(s * WALK[1], 0.071, s * FRONT, 0.13, MAT.concrete, word(2.55, 9), word(2.55, 9), c - 0.6, c + 0.6);
          x = c + 0.6;
        }
      });
    strip(s * WALK[1], 0.07, s * (FRONT + 14), 0.15, MAT.grass, word(2.55, 255), word(2.55, 255), x, LENGTH);
    strip(s * (FRONT + 14), 0.15, s * 400, 0.15, MAT.grass, word(2.55, 255), word(2.55, 255));
  }
  r.statics.add({
    surface: r.surfaces.all.has('ground') ? 'ground' : 'world_basic',
    ...g.build(),
    hf: true,
    tag: 'ground',
  });
  try {
    const { installFacades } = await import('../city/facades'),
      F = installFacades(r),
      m = B.wb.build();
    F.setBuildings(B.rec);
    F.prepareWalls(new Uint32Array(m.vertices.buffer, m.vertices.byteOffset, m.vertices.length));
    r.statics.add({ surface: 'facade', ...m, hf: true, tag: 'houses' });
  } catch (e) {
    console.warn('[veg lab] houses need the facades module: ' + (e as Error).message);
  }
  /** the houses as plain boxes: enough for ivy to find a wall */
  const ray = (o: number[], d: number[], max: number) => {
    let best: { pos: number[]; normal: number[] } | null = null;
    const { cx, cz, ax, az, ex, ez, base, height } = B.rec;
    cx.forEach((c, i) => {
      let t0 = 0,
        t1 = max,
        N = [0, 0, 0];
      for (const [e, ux, uz] of [
        [ex[i], ax[i], az[i]],
        [ez[i], -az[i], ax[i]],
      ]) {
        const p = (o[0] - c) * ux + (o[2] - cz[i]) * uz,
          v = d[0] * ux + d[2] * uz;
        if (Math.abs(v) < 1e-6) {
          if (Math.abs(p) > e) t1 = -1;
          continue;
        }
        const s = Math.sign(v),
          a = (-e * s - p) / v;
        if (a > t0) {
          t0 = a;
          N = [-ux * s, 0, -uz * s];
        }
        t1 = Math.min(t1, (e * s - p) / v);
      }
      if (t0 > 0 && t0 < t1 && o[1] > base[i] && o[1] < base[i] + height[i]) {
        max = t0;
        best = { pos: o.map((q, k) => q + d[k] * t0), normal: N };
      }
    });
    return best;
  };
  return {
    records: B.rec,
    ray,
    plant: add => {
      const R = rng(21);
      for (const s of [-1, 1])
        for (let x = -LENGTH + 6; x < LENGTH; x += 7.5 + R() * 5) {
          if (R() < 0.12) continue;
          const name = weighted(R, [
              ['norway_maple', 26],
              ['silver_maple', 10],
              ['honey_locust', 14],
              ['little_leaf_linden', 10],
              ['red_maple', 11],
              ['oak', 9],
              ['elm', 7],
              ['ginkgo', 4],
              ['ivory_silk_lilac', 6],
              ['crabapple', 3],
            ] as const),
            dbh = 8 + 70 * R() ** 1.4;
          add(name, x, s * (5.35 + R() * 0.3), Math.min(dbh, 85));
        }
      // front gardens as tools/city/world_green.py plants them: a bed along the wall, now and then a small tree
      B.rec.cx.forEach((c, i) => {
        const f = B.rec.fz[i],
          z = B.rec.cz[i] + f * B.rec.ez[i];
        if (R() < 0.62)
          for (const u of [-0.8, -0.45, 0.8])
            if (R() < 0.7)
              add(
                weighted(R, [
                  ['shrub', 4],
                  ['boxwood', 5],
                  ['hydrangea', 5],
                  ['yew', 4],
                  ['burning_bush', 2],
                  ['spirea', 3],
                  ['flowers', 6],
                ] as const),
                c + B.rec.ex[i] * u,
                z + f * 0.8,
                5,
              );
        if (R() < 0.2)
          add(
            weighted(R, [
              ['japanese_maple', 5],
              ['magnolia', 4],
              ['serviceberry', 4],
              ['crabapple', 3],
            ] as const),
            c + B.rec.ex[i] * (R() - 0.5),
            z + f * 3,
            9,
          );
      });
    },
  };
}
