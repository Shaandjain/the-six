import { PAL_ID } from '../../../src/props/finishes.ts';
import { GLINT, KIND } from '../../../src/props/format.ts';
import { bez, Geo, norm, type V2, type V3 } from '../geo.ts';
import { bicycle } from './bike.ts';
import { fillet, range, rrect, type Model } from './parts.ts';

/** loose leaves over an ellipsoid (or half of one), so that shrubs have a broken outline */
export function foliage(
  g: Geo,
  c: V3,
  r: V3,
  n: number,
  size: number,
  fin = 'leaf',
  o: { y0?: number; seed?: number; core?: number } = {},
) {
  const y0 = o.y0 ?? -0.2;
  let s = o.seed ?? 7;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296,
    k = o.core ?? 0.86;
  g.m(fin).ball(c, [r[0] * k, r[1] * k, r[2] * k], { seg: g.L(16, 10, 7), y0 });
  const m = g.L(n, Math.round(n * 0.4), Math.round(n * 0.14)),
    z = g.L(size, size * 1.5, size * 2.4);
  for (let i = 0; i < m; i++) {
    const y = y0 + (1 - y0) * R(),
      a = R() * 6.283,
      h = Math.sqrt(Math.max(0, 1 - y * y)),
      d: V3 = [Math.cos(a) * h, y, Math.sin(a) * h],
      q = 0.8 + 0.26 * R(),
      p: V3 = [c[0] + d[0] * r[0] * q, c[1] + d[1] * r[1] * q, c[2] + d[2] * r[2] * q],
      t = norm([R() - 0.5, R() * 0.9 - 0.2, R() - 0.5]),
      b = norm([d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]]),
      w = z * (0.7 + 0.6 * R()),
      nn = norm([d[0], d[1] + 0.35, d[2]]);
    const e = (u: number, v: number): V3 => [
        p[0] + t[0] * u + b[0] * v,
        p[1] + t[1] * u + b[1] * v,
        p[2] + t[2] * u + b[2] * v,
      ],
      uv = (u: number, v: number): V2 => [p[0] + u, p[2] + v];
    g.leaf([e(-w, 0), e(0, -w * 0.45), e(w, 0), e(0, w * 0.45)], nn, [uv(-w, 0), uv(0, -w), uv(w, 0), uv(0, w)]);
  }
}

/** bent sheet of glass; both faces are drawn by the forward pass without culling */
export const pane = (g: Geo, a: V3, b: V3, h: number, fin = 'glass') => {
  g.m(fin);
  const n = norm([b[2] - a[2], 0, a[0] - b[0]]),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]),
    q = [
      g.v(a, n, [0, h]),
      g.v(b, n, [l, h]),
      g.v([b[0], b[1] + h, b[2]], n, [l, 0]),
      g.v([a[0], a[1] + h, a[2]], n, [0, 0]),
    ];
  g.quad(q[0], q[1], q[2], q[3]);
};

/** a few stickers and tags on a flat face that looks toward -Z; base = finish of the surface below. Each spot x, y,
 *  size, seed axis shows one of two pictures or nothing */
export function stickers(g: Geo, base: string, z: number, spots: [number, number, number, number][]) {
  if (g.hi)
    spots.forEach(([x, y, s, axis], i) => {
      for (const k of [0, 1])
        g.when(axis, 1 << ((i + k) & 3), () =>
          g
            .art('tag' + ((axis + 3 * k) % 6), base)
            .at([x, y, z], [0, 0, (((i + k) * 37) % 50) - 25], () => g.panel([0, 0, 0], s, s)),
        );
    });
}

/** Transit shelter 3.5 x 1.6 m, open toward -Z: four posts, two fat tubes with round caps, flat curved ribs under an
 *  arched green glass roof, glass at the back and one end, advertising case at the other, bench. Slot 0 = street name
 *  on the blue strip */
const shelter: Model = {
  variants: [3, 2],
  lod: [26, 80, 400],
  shadow: 90,
  reach: 1.2,
  build(g, v) {
    const W = 3.5,
      Z = 0.46,
      T = 2.58,
      zb = 0.52,
      ad = W / 2 - 0.16;
    const arch = (t: number, dy = 0): V3 => [0, 2.66 + 0.225 * (1 - (2 * t - 1) ** 2) + dy, (t - 0.5) * 1.62],
      at = (x: number, p: V3): V3 => [x, p[1], p[2]];
    g.m('alu_dull');
    for (const x of [-1.28, 1.02])
      for (const z of [-Z, Z]) {
        g.cyl([x, 0, z], 0.057, T, { caps: '', seg: g.L(18, 10, 5) });
        if (g.mid)
          g.lathe(
            [
              [0.135, 0],
              [0.13, 0.02],
              [0.09, 0.055],
              [0.06, 0.075],
            ],
            { at: [x, 0, z], seg: g.L(20, 12, 6), crease: 70 },
          );
      }
    for (const z of [-Z, Z]) {
      g.rod([-W / 2, T, z], [W / 2, T, z], 0.062, { seg: g.L(18, 10, 5) });
      if (g.mid)
        for (const e of [-1, 1]) {
          g.m('grey_light').rod([e * (W / 2 - 0.01), T, z], [e * (W / 2 + 0.025), T, z], 0.088, {
            seg: g.L(20, 12, 6),
          });
          g.m('alu_dull');
        }
    }
    // flat ribs stand on edge under the glass, small pads between them carry the panes
    const n = g.L(12, 7, 3);
    for (const x of g.L([-1.62, -0.57, 0.5, 1.6], [-1.62, -0.57, 0.5, 1.6], [-1.6, 1.6]))
      for (const s of [-1, 1])
        g.patch(n, 1, (a, b) => {
          const p = arch(s > 0 ? 1 - a : a, -0.012 - (1 - b) * (0.05 + 0.05 * Math.sin(a * Math.PI)));
          return at(x + s * 0.007, p);
        });
    if (g.mid)
      for (const x of [-1.62, -0.57, 0.5, 1.6])
        for (const t of [0.2, 0.8]) g.cyl([x, T + 0.04, (t - 0.5) * 1.62], 0.018, 0.13, { seg: 6, caps: '' });
    g.m('glass_roof').patch(
      3,
      g.L(12, 7, 3),
      (a, b) => {
        const p = arch(1 - b);
        return [(a - 0.5) * (W + 0.1), p[1], p[2]];
      },
      { uv: (a, b) => [a * W, b * 1.7] },
    );
    g.m('alu_dull');
    if (g.mid) for (const t of [0, 1]) g.rod(at(-W / 2 - 0.05, arch(t)), at(W / 2 + 0.05, arch(t)), 0.012, { seg: 5 });
    // glass on clamps with two white safety lines and the blue strip, 15 cm above the ground
    const glass = (a: V3, b: V3) => {
      pane(g, a, b, 2.2);
      if (!g.mid) return;
      for (const q of [0.12, 0.88])
        for (const y of [a[1] + 0.02, a[1] + 2.16])
          g.m('alu').box(
            [a[0] + (b[0] - a[0]) * q, y, a[2] + (b[2] - a[2]) * q],
            a[2] === b[2] ? [0.07, 0.09, 0.034] : [0.034, 0.09, 0.07],
            0.006,
          );
    };
    for (const i of range(3)) glass([-1.5 + (i + 1) * 0.93 - 0.012, 0.15, zb], [-1.5 + i * 0.93, 0.15, zb]);
    glass([-1.62, 0.15, -0.15], [-1.62, 0.15, zb - 0.03]);
    for (const a of [0, 180])
      g.at([-0.105, 0, zb], a, () => {
        if (g.mid) {
          g.m('white');
          for (const y of [1, 1.04]) g.box([0, y, -0.003], [2.78, 0.012, 0.002]);
        }
        g.m('sign_blue').box([0, 2.21, -0.003], [2.78, 0.15, 0.003], 0, '+z');
        g.text(0).panel([0.85, 2.21, -0.0048], 0.7, 0.15).panel([-0.85, 2.21, -0.0048], 0.7, 0.15);
      });
    // advertising case, both sides lit
    g.at([ad, 0, 0], 90, () => {
      g.m('grey_light').rbox([0, 0.2, 0], [1.35, 2, 0.2], 0.05, 0.012);
      g.m('steel_dark').box([0, 0.1, 0], [1.1, 0.2, 0.13]);
      for (const a of [0, 180])
        g.at([0, 1.22, 0], a, () => {
          g.ad().panel([0, 0, -0.1008], 1.2, 1.8);
          if (g.mid) {
            g.m('steel_dark');
            for (const s of [-1, 1])
              g.box([s * 0.61, 0, -0.103], [0.024, 1.84, 0.012], 0.004).box(
                [0, s * 0.912, -0.103],
                [1.24, 0.024, 0.012],
                0.004,
              );
          }
        });
      g.glint([0, 1.22, -0.12], [0, 0, -1], GLINT.CASE, 260).glint([0, 1.22, 0.12], [0, 0, 1], GLINT.CASE, 260);
    });
    for (const s of [-1, 1])
      g.light({
        pos: [ad + s * 0.14, 1.3, 0],
        dir: [s, -0.1, 0],
        cd: 210,
        k: 5500,
        radius: 8,
        inner: 0.5,
        outer: 1.45,
        size: 0.6,
        on: 'street',
      });
    g.at([-1.03, 1.5, zb - 0.03], 0, () => {
      g.m('alu_dull').box([0, 0, 0.012], [0.62, 0.92, 0.022], 0.006);
      g.art('map0').panel([0, 0, -0.0012], 0.58, 0.88);
    });
    // bench: dark slats on one oval pedestal, chrome hoops against lying down
    g.at([0.2, 0, 0.2], 0, () => {
      g.m('ply_dark');
      const k = g.L(5, 4, 1);
      for (const i of range(k)) g.box([0, 0.44, -0.18 + ((i + 0.5) * 0.4) / k], [1.4, 0.03, 0.4 / k - 0.012], 0.005);
      g.m('alu_dull').lathe(
        [
          [0.15, 0],
          [0.15, 0.02],
          [0.1, 0.05],
          [0.08, 0.2],
          [0.1, 0.38],
          [0.17, 0.425],
        ],
        { sx: 1.7, sz: 0.85, seg: g.L(20, 12, 6), crease: 60 },
      );
      if (g.mid) {
        g.box([0, 0.42, 0.02], [1.2, 0.02, 0.09]);
        if (v)
          for (const x of [-0.45, 0, 0.45])
            g.m('chrome').tube(
              fillet(
                [
                  [x, 0.45, -0.15],
                  [x, 0.63, -0.15],
                  [x, 0.63, 0.16],
                  [x, 0.45, 0.16],
                ],
                0.07,
                3,
              ),
              0.013,
              { seg: g.L(7, 5, 4) },
            );
      }
    });
    if (g.mid) {
      g.when(5, 0b1010, () =>
        g.artv('flyer', 'paper').at([0.7, 1.4, zb - 0.006], 4, () => g.panel([0, 0, 0], 0.216, 0.28)),
      );
      g.glow(5).at([-0.1, T - 0.066, Z], [-90, 0, 0], () => g.panel([0, 0, 0], 2.1, 0.035));
    }
    g.light({
      pos: [-0.1, T - 0.1, 0.1],
      dir: [0, -1, 0],
      cd: 90,
      k: 4000,
      radius: 5,
      inner: 0.8,
      outer: 1.5,
      size: 0.4,
      on: 'street',
    });
    g.post(ad, -0.35, 0.3, 2.3).post(ad, 0.35, 0.3, 2.3).post(-1.28, Z, 0.12, 2.5).post(-0.2, Z, 0.12, 2.3);
  },
};

const bench: Model = {
  variants: [3, 3, 2],
  lod: [14, 45, 160],
  shadow: 40,
  build(g, v) {
    const n = 6;
    if (v === 0) {
      // city standard: black steel slats, curled arms
      g.m('black');
      for (const i of range(n))
        g.box([0, 0.455 + (i === 0 ? -0.008 : 0), -0.2 + i * 0.075], [1.72, 0.014, 0.055], 0.004);
      for (const i of range(5)) {
        const t = i / 4;
        g.at([0, 0.52 + t * 0.34, 0.197 + t * 0.112], [18, 0, 0], () => g.box([0, 0, 0], [1.72, 0.055, 0.014], 0.004));
      }
      for (const x of [-0.8, 0, 0.8]) {
        if (g.lod === 2 && !x) continue;
        g.tube(
          fillet(
            [
              [x, 0, -0.22],
              [x, 0.44, -0.2],
              [x, 0.44, 0.22],
              [x, 0, 0.3],
            ],
            0.05,
            g.L(4, 2, 1),
          ),
          0.022,
          { seg: g.L(8, 5, 4) },
        ).tube(
          fillet(
            [
              [x, 0.44, 0.2],
              [x, 0.9, 0.35],
            ],
            0.05,
            2,
          ),
          0.02,
          { seg: g.L(8, 5, 4) },
        );
        if (g.mid)
          g.tube(
            bez(
              [
                [x, 0.44, -0.2],
                [x, 0.75, -0.34],
                [x, 0.68, 0.05],
                [x, 0.66, 0.28],
              ],
              g.L(9, 5, 3),
            ),
            0.016,
            { seg: g.L(8, 5, 4) },
          );
        if (g.hi) for (const z of [-0.22, 0.3]) g.cyl([x, 0, z], 0.045, 0.012, { seg: 10 });
      }
    } else if (v === 1) {
      // concrete ends with wood planks
      for (const x of [-0.78, 0.78])
        g.m('conc_old').at([x, 0, 0], 0, () =>
          g.at([0, 0, 0], [0, 90, 0], () =>
            g.prismZ(
              [
                [-0.26, 0],
                [0.32, 0],
                [0.4, 0.86],
                [0.3, 0.86],
                [0.2, 0.42],
                [-0.26, 0.4],
              ].map(([z, y]) => [z, y] as V2),
              -0.06,
              0.06,
              { b: 0.012 },
            ),
          ),
        );
      for (const i of range(4))
        g.pal('wood_paint', PAL_ID.patio).box([0, 0.44, -0.2 + i * 0.115], [1.78, 0.042, 0.1], 0.006);
      for (const i of range(2))
        g.at([0, 0.6 + i * 0.16, 0.22 + i * 0.036], [12.8, 0, 0], () => g.box([0, 0, 0], [1.78, 0.13, 0.038], 0.006));
    } else {
      // granite block with a timber top
      g.m('granite').box([0, 0.2, 0], [1.9, 0.4, 0.46], 0.012, '-y');
      g.m('cedar');
      for (const i of range(4)) g.box([0, 0.43, -0.17 + i * 0.113], [1.3, 0.045, 0.1], 0.006);
    }
    if (g.mid)
      g.when(4, 0b0001, () => {
        g.m('paper').cyl([0.42, 0.475, 0.02], 0.034, 0.1, { r1: 0.043, seg: 12 });
      });
    g.post(-0.5, 0, 0.3, 0.8).post(0.5, 0, 0.3, 0.8);
  },
};

/** knotted garbage bag */
export function bagBlob(g: Geo, c: V3, r: number, seed: number) {
  const n = g.L(16, 10, 7),
    m = g.L(10, 6, 4),
    h = (i: number) => {
      const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
  g.pal('bag', PAL_ID.bag).patch(
    n,
    m,
    (u, w) => {
      const a = -u * 2 * Math.PI,
        t = w,
        k = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.92)) ** 0.72,
        i = Math.round(u * n) % n,
        wr = 1 + 0.11 * Math.sin(a * 5 + seed) * t + 0.13 * (h(i * 7 + Math.round(t * m) * 13) - 0.5);
      return [
        c[0] + Math.cos(a) * r * k * wr,
        c[1] + r * 1.5 * (1 - (1 - t) ** 1.35) * (0.94 + 0.1 * h(i + 31)) - 0.004,
        c[2] + Math.sin(a) * r * k * wr * 0.92,
      ];
    },
    { closed: true, uv: (u, w) => [u * 2, w] },
  );
  if (g.mid) {
    const y = c[1] + r * 1.46;
    g.tube(
      [
        [c[0], y - 0.03, c[2]],
        [c[0] + 0.01, y + 0.03, c[2]],
        [c[0] + 0.05, y + 0.09, c[2] + 0.02],
      ],
      [0.03, 0.014, 0.034],
      { seg: g.L(8, 5, 4) },
    ).tube(
      [
        [c[0], y + 0.02, c[2]],
        [c[0] - 0.05, y + 0.075, c[2] - 0.03],
      ],
      [0.014, 0.03],
      { seg: g.L(7, 5, 4) },
    );
  }
}

const parked: Model = {
  variants: [4, 3, 2],
  lod: [12, 34, 120],
  shadow: 30,
  build(g, v) {
    g.at([0, 0, 0], [3, 0, 0], () =>
      bicycle(g, { style: v === 1 ? 'city' : v === 2 ? 'wreck' : 'road', frame: () => g.pal('paint', PAL_ID.bike) }),
    );
    if (g.mid && v !== 2)
      g.m('black').tube(
        fillet(
          [
            [-0.12, 0.62, 0.06],
            [-0.12, 0.62, -0.1],
            [-0.02, 0.62, -0.1],
            [-0.02, 0.62, 0.06],
          ],
          0.045,
          3,
        ),
        0.009,
        { seg: 6 },
      );
    g.post(-0.35, 0, 0.3, 1).post(0.35, 0, 0.3, 1);
  },
};

/** dock: tapered cast wedge with a wheel slot on the bike side (-Z) and a black head */
function dock(g: Geo, x: number) {
  g.at([x, 0.035, 0], 0, () => {
    const s = (y: number, w: number, z0: number, z1: number): V3[] =>
      rrect(w, z1 - z0, 0.03, g.L(2, 1, 1)).map(([a, b]) => [a, y, -(b - (z0 + z1) / 2)] as V3);
    g.m('dock_grey').loft([s(0, 0.2, -0.17, 0.2), s(0.32, 0.17, -0.12, 0.16), s(0.76, 0.14, -0.08, 0.1)], {
      caps: true,
    });
    if (g.mid) {
      g.m('sig_black').box([0, 0.77, -0.02], [0.146, 0.07, 0.2], 0.01).box([0, 0.72, -0.1], [0.1, 0.1, 0.05], 0.006);
      g.m('dock_dark').box([0, 0.24, -0.17], [0.075, 0.44, 0.09], 0.01);
    }
    if (g.hi) {
      g.m('alu').box([0.045, 0.79, -0.122], [0.03, 0.012, 0.006]);
      g.glow(3).panel([-0.04, 0.785, -0.1225], 0.012, 0.006);
    }
  });
}

const station: Model = {
  variants: [3, 3, 2],
  lod: [18, 55, 250],
  shadow: 60,
  reach: 0.7,
  build(g, v) {
    const n = [7, 9, 11][v],
      W = n * 0.62 + 1.5,
      x0 = -W / 2 + 1.45;
    g.m('dock_plate').box([0, 0.018, 0.02], [W, 0.036, 0.52], 0.006, '-y');
    if (g.hi) {
      g.m('rusty');
      for (let x = -W / 2 + 0.7; x < W / 2; x += 1.24) g.box([x, 0.037, 0.02], [0.012, 0.002, 0.52]);
    }
    for (const i of range(n)) {
      const x = x0 + (i + 0.5) * 0.62;
      dock(g, x);
      const a = [0, 2, 4, 1, 3][i % 5],
        m = [0b1110, 0b1011, 0b0111, 0b1101, 0b0110][(i * 3) % 5],
        e = i % 2 === 1;
      // about two thirds of the docks hold a bike; every other one is an orange electric
      g.when(a, m, () => {
        g.at([x, 0, -0.62], [0, -90, 0], () =>
          bicycle(g, { style: 'share', e, frame: () => g.m(e ? 'ebike_orange' : 'black') }),
        );
      });
    }
    // terminal with solar panel, then the map case
    g.at([-W / 2 + 1.05, 0.036, 0.03], 0, () => {
      const s = (y: number, w: number, d: number): V3[] => rrect(w, d, 0.03, 2).map(([a, b]) => [a, y, -b] as V3);
      g.m('dock_dark').loft([s(0, 0.4, 0.36), s(1.62, 0.3, 0.26)]);
      if (g.mid) {
        g.m('dock_grey').at([0.17, 0.8, 0], [0, 0, 1.8], () => g.box([0, 0, 0], [0.035, 1.62, 0.31], 0.008));
        g.kind('lens', KIND.SCREEN, 3).at([0, 1.22, -0.147], [1.8, 0, 0], () => g.panel([0, 0, 0], 0.17, 0.12));
        g.art('paylabel').at([0, 0.9, -0.157], [1.8, 0, 0], () =>
          g.panel([0, 0, 0], 0.13, 0.27, { uv: [0, 0.2, 1, 0.72] }),
        );
      }
      g.m('char').tube(
        bez(
          [
            [0, 1.6, 0.02],
            [0, 2.15, 0.02],
            [-0.42, 2.2, 0.02],
            [-0.42, 2.92, 0.02],
          ],
          g.L(12, 7, 4),
        ),
        0.034,
        { seg: g.L(10, 6, 4) },
      );
      for (const s of [-1, 1]) {
        g.at([-0.42 + s * 0.36, 2.98, 0.02], [6, 0, s * 9], () => {
          g.m('dock_dark').box([0, -0.012, 0], [0.7, 0.03, 0.5], 0.006);
          g.m('solar').box([0, 0.006, 0], [0.66, 0.012, 0.46]);
        });
      }
    });
    g.at([-W / 2 + 0.3, 0, 0.03], 0, () => {
      g.m('black').box([0, 1.16, 0], [0.96, 1.72, 0.16], 0.012).box([0, 0.2, 0], [0.8, 0.36, 0.12], 0.01);
      g.m('dock_grey');
      for (const s of [-1, 1]) g.box([s * 0.49, 1.16, 0], [0.025, 1.74, 0.17], 0.006);
      g.art('dockmap', 'poster').panel([0, 1.16, -0.0812], 0.86, 1.5, { uv: [0, 0, 1, 1] });
      g.at([0, 1.12, 0], 180, () => g.ad().panel([0, 0, -0.0812], 0.84, 1.42));
    });
    for (const k of range(4)) g.post(-W / 2 + (k + 0.5) * (W / 4), 0, 0.35, 1);
  },
};

const relay: Model = {
  lod: [14, 42, 160],
  shadow: 45,
  build(g) {
    const w = 0.62,
      d = 0.56;
    g.m('relay_green').rbox([0, 0.05, 0], [w, 1.12, d], 0.012, 0.006);
    g.at([0, 1.17, 0], 0, () =>
      g.prismZ(
        [
          [-w / 2 - 0.015, 0],
          [w / 2 + 0.015, 0],
          [w / 2 + 0.015, 0.03],
          [0, 0.16],
          [-w / 2 - 0.015, 0.03],
        ],
        -d / 2 - 0.015,
        d / 2 + 0.015,
        { b: 0.006 },
      ),
    );
    g.m('conc').box([0, 0.02, 0], [w + 0.1, 0.06, d + 0.1], 0.008, '-y');
    if (g.mid) {
      g.m('relay_green').box([0, 0.62, -d / 2 - 0.006], [w - 0.07, 1, 0.014], 0.004);
      g.m('steel_dark').box([w * 0.36, 0.66, -d / 2 - 0.02], [0.03, 0.12, 0.02], 0.005);
      for (const y of [0.25, 0.98]) g.cyl([-w / 2 + 0.03, y, -d / 2 - 0.014], 0.01, 0.1, { seg: 8 });
    }
    stickers(g, 'relay_green', -d / 2 - 0.0145, [
      [-0.12, 0.85, 0.24, 0],
      [0.12, 0.45, 0.2, 1],
      [0.02, 1.0, 0.14, 2],
      [-0.14, 0.35, 0.16, 3],
    ]);
    g.at([0, 0, 0], 90, () =>
      stickers(g, 'relay_green', -w / 2 - 0.0015, [
        [0.05, 0.75, 0.3, 4],
        [-0.1, 0.4, 0.2, 5],
      ]),
    );
    g.post(0, 0, 0.4, 1.3);
  },
};

/** one honour box: pedestal or legs, sloped hood, window with today's front page */
function newsBox(g: Geo, x: number, k: number, kind: number) {
  g.at([x, 0, 0], [0, (k - 1) * 5, 0], () => {
    const w = 0.43,
      d = 0.4,
      y0 = kind ? 0.42 : 0.12,
      h = kind ? 0.66 : 0.92,
      paint = () => g.pal('paint', PAL_ID.news, k * 3 + 1);
    if (kind) {
      g.m('steel_dark')
        .cyl([0, 0, 0.02], 0.04, 0.44, { seg: g.L(12, 8, 4) })
        .box([0, 0.015, 0.02], [0.34, 0.03, 0.34], 0.006);
    } else {
      paint();
      for (const s of [-1, 1]) g.box([s * (w / 2 - 0.02), 0.06, 0], [0.04, 0.12, d], 0);
    }
    paint();
    g.at([0, y0, 0], [0, 90, 0], () =>
      g.prismZ(
        [
          [d / 2, 0],
          [d / 2, h],
          [d / 2 - 0.06, h + 0.05],
          [-d / 2 + 0.16, h + 0.05],
          [-d / 2, h - 0.08],
          [-d / 2, 0],
        ].map(([z, y]) => [z, y] as V2),
        -w / 2,
        w / 2,
        { b: 0.012, crease: 25 },
      ),
    );
    g.artv('news', 'poster').panel([0, y0 + h * 0.6, -d / 2 - 0.004], 0.31, 0.36);
    if (g.mid) {
      g.m('steel_dark');
      for (const s of [-1, 1])
        g.box([s * 0.165, y0 + h * 0.6, -d / 2 - 0.007], [0.02, 0.4, 0.014], 0.003).box(
          [0, y0 + h * 0.6 + s * 0.19, -d / 2 - 0.007],
          [0.35, 0.02, 0.014],
          0.003,
        );
      g.m('stainless').box([0, y0 + h * 0.6 + 0.215, -d / 2 - 0.02], [0.16, 0.022, 0.03], 0.005);
    }
    if (g.hi && kind) {
      g.m('steel_dark').box([0, y0 + h + 0.12, 0.05], [0.14, 0.17, 0.12], 0.012);
      g.m('stainless').box([0.02, y0 + h + 0.14, -0.012], [0.03, 0.05, 0.006]);
    }
  });
}

const news: Model = {
  variants: [3, 3, 2],
  lod: [13, 38, 140],
  shadow: 35,
  build(g, v) {
    const n = [2, 3, 1][v];
    for (const k of range(n)) {
      const x = (k - (n - 1) / 2) * 0.5;
      if (g.lod === 2) {
        g.pal('paint', PAL_ID.news, k * 3 + 1).box([x, 0.6, 0], [0.42, 1.0, 0.38], 0, '-y');
        g.artv('news', 'poster').panel([x, 0.78, -0.192], 0.31, 0.36);
      } else newsBox(g, x, k, (k + v) & 1);
    }
    if (n > 1 && g.hi)
      g.m('steel_dark').tube(
        bez(
          [
            [-0.5, 0.18, 0.2],
            [-0.2, 0.05, 0.26],
            [0.2, 0.05, 0.26],
            [0.5, 0.18, 0.2],
          ],
          8,
        ),
        0.007,
        { seg: 5 },
      );
    for (const k of range(n)) g.post((k - (n - 1) / 2) * 0.5, 0, 0.25, 1.1);
  },
};

/** 0 the old barrel in a black sleeve with a black bonnet, 1 the newer plain cylinder with a big cap toward the road.
 *  Always yellow */
const hydrant: Model = {
  variants: [3, 2],
  lod: [14, 40, 160],
  shadow: 35,
  reach: 0.4,
  build(g, v) {
    const s = g.L(26, 14, 8),
      side = (y: number, a: number, f: () => void) => g.at([0, y, 0], [-90, a, 0], f);
    if (!v) {
      g.m('barrel_black').lathe(
        [
          [0.095, 0],
          [0.095, 0.11],
          [0.125, 0.135],
          [0.125, 0.37],
          [0.133, 0.378],
          [0.133, 0.396],
          [0.12, 0.405],
          [0.09, 0.4],
        ],
        { seg: s, crease: 40 },
      );
      g.m('hyd_yellow').lathe(
        [
          [0.092, 0.39],
          [0.0725, 0.655],
          [0.085, 0.665],
          [0.118, 0.68],
          [0.12, 0.7],
          [0.12, 0.745],
          [0.11, 0.765],
          [0.078, 0.775],
          [0.078, 0.8],
        ],
        { seg: s, crease: 34 },
      );
      g.m('barrel_black').lathe(
        [
          [0.082, 0.8],
          [0.0825, 0.828],
          [0.066, 0.832],
          [0.063, 0.868],
          [0.042, 0.895],
          [0.02, 0.905],
          [0.02, 0.94],
          [0, 0.942],
        ],
        { seg: s, crease: 34 },
      );
      if (g.hi)
        for (const i of range(6)) {
          const a = (i * Math.PI) / 3;
          g.m('rusty').cyl([Math.cos(a) * 0.073, 0.826, Math.sin(a) * 0.073], 0.0085, 0.016, { seg: 6 });
        }
      for (const a of [-90, 90])
        side(0.72, a, () => {
          g.m('hyd_yellow').cyl([0, 0.1, 0], 0.042, 0.035, { seg: g.L(16, 10, 6), caps: '' });
          g.m('hyd_yellow')
            .cyl([0, 0.13, 0], 0.05, 0.045, { seg: g.L(18, 10, 6), b: 0.008 })
            .cyl([0, 0.172, 0], 0.017, 0.025, { seg: 5 });
        });
      if (g.hi) {
        g.m('rusty');
        for (const i of range(9))
          g.at(
            [0.17 - i * 0.008, 0.66 - Math.sin((i / 8) * Math.PI) * 0.07, -0.02 - i * 0.008],
            [0, i & 1 ? 90 : 0, 0],
            () => g.torus([0, 0, 0], 0.012, 0.003, 'z', { ring: 8, seg: 4 }),
          );
      }
    } else {
      g.m('hyd_yellow').lathe(
        [
          [0.13, 0],
          [0.13, 0.025],
          [0.1, 0.03],
          [0.1, 0.56],
          [0.112, 0.565],
          [0.112, 0.595],
          [0.1, 0.6],
          [0.1, 0.74],
          [0.085, 0.78],
          [0.045, 0.795],
          [0.022, 0.798],
          [0.022, 0.835],
          [0, 0.836],
        ],
        { seg: s, crease: 40 },
      );
      g.m('hyd_blue').cyl([0, 0.655, 0], 0.1012, 0.04, { seg: s, caps: '', b: 0 });
      if (g.hi)
        for (const i of range(8)) {
          const a = (i * Math.PI) / 4;
          g.m('rusty').cyl([Math.cos(a) * 0.114, 0.024, Math.sin(a) * 0.114], 0.009, 0.016, { seg: 6 });
        }
      side(0.47, 0, () => {
        g.m('hyd_yellow').cyl([0, 0.08, 0], 0.062, 0.05, { seg: s, caps: '' });
        g.m('barrel_black').cyl([0, 0.125, 0], 0.075, 0.05, { seg: s, b: 0.01 });
        if (g.mid) for (const x of [-1, 1]) g.box([x * 0.07, 0.15, 0], [0.03, 0.045, 0.035], 0.006);
      });
      for (const a of [-90, 90])
        side(0.5, a, () => {
          g.m('hyd_yellow')
            .cyl([0, 0.085, 0], 0.04, 0.04, { seg: g.L(16, 10, 6), caps: '' })
            .cyl([0, 0.12, 0], 0.048, 0.035, { seg: g.L(18, 10, 6), b: 0.008 })
            .cyl([0, 0.152, 0], 0.016, 0.022, { seg: 5 });
        });
    }
    g.post(0, 0, 0.18, 0.85);
  },
};

const bollard: Model = {
  variants: [3, 2, 2],
  lod: [12, 36, 140],
  shadow: 30,
  build(g, v) {
    if (v === 0) {
      g.m('black')
        .cyl([0, 0, 0], 0.075, 0.9, { caps: '' })
        .lathe(
          [
            [0.075, 0.9],
            [0.09, 0.905],
            [0.09, 0.93],
            [0.075, 0.94],
            [0.06, 0.985],
            [0.03, 1.005],
            [0, 1.01],
          ],
          { crease: 34 },
        )
        .cyl([0, 0, 0], 0.1, 0.05, { b: 0.012 });
      g.m('retro_white').cyl([0, 0.74, 0], 0.0758, 0.07, { caps: '', b: 0 });
    } else if (v === 1)
      g.m('stainless').cyl([0, 0, 0], 0.057, 0.95, { b: 0.012 }).cyl([0, 0, 0], 0.085, 0.012, { b: 0.003 });
    else {
      g.m('yellow_plastic').cyl([0, 0, 0], 0.085, 0.96, { caps: '' }).ball([0, 0.96, 0], 0.085, { y0: 0 });
      g.m('black_matte')
        .cyl([0, 0.7, 0], 0.0858, 0.08, { caps: '', b: 0 })
        .cyl([0, 0.45, 0], 0.0858, 0.08, { caps: '', b: 0 });
    }
    g.post(0, 0, 0.09, 1);
  },
};

/** flexible post on a black foot: 0 white at bike lanes and platforms, 1 yellow with black bands on King and
 *  Portland */
const delineator: Model = {
  variants: [3, 2],
  lod: [14, 40, 160],
  shadow: 30,
  build(g, v) {
    const s = g.L(16, 9, 5);
    g.m('sig_black').cyl([0, 0, 0], 0.13, 0.035, { r1: 0.1, b: 0.008, seg: g.L(18, 10, 6) });
    g.m(v ? 'yellow_plastic' : 'white').cyl([0, 0.03, 0], 0.04, 0.95, { seg: s, caps: 't', b: 0.012 });
    for (const [y, h] of v
      ? [
          [0.6, 0.06],
          [0.8, 0.06],
        ]
      : [
          [0.62, 0.1],
          [0.78, 0.1],
        ])
      g.m(v ? 'barrel_black' : 'retro_white').cyl([0, y, 0], 0.0412, h, { caps: '', b: 0, seg: s });
    g.post(0, 0, 0.05, 0.95);
  },
};

const planter: Model = {
  variants: [3, 2, 2],
  lod: [16, 48, 200],
  shadow: 45,
  reach: 0.6,
  build(g, v) {
    if (v === 0) {
      g.m('conc').lathe(
        [
          [0, 0],
          [0.42, 0],
          [0.45, 0.04],
          [0.6, 0.5],
          [0.62, 0.56],
          [0.62, 0.6],
          [0.55, 0.6],
          [0.53, 0.52],
          [0, 0.52],
        ],
        { seg: g.L(32, 16, 9), crease: 30 },
      );
      g.m('soil').cyl([0, 0.5, 0], 0.54, 0.03, { seg: 14, caps: 't' });
      foliage(g, [0, 0.52, 0], [0.55, 0.3, 0.55], 420, 0.045, 'flower', { y0: 0.05 });
    } else if (v === 1) {
      g.m('conc').rbox([0, 0, 0], [1.5, 0.55, 0.62], 0.03, 0.012, { caps: 'b' });
      for (const s of [-1, 1])
        g.box([0, 0.56, s * 0.275], [1.5, 0.05, 0.07], 0.01).box([s * 0.715, 0.56, 0], [0.07, 0.05, 0.48], 0.01);
      g.m('soil').box([0, 0.5, 0], [1.38, 0.06, 0.5]);
      for (const i of range(3))
        foliage(g, [-0.46 + i * 0.46, 0.6, 0], [0.32, 0.36, 0.28], 200, 0.05, 'hedge', { seed: 11 + i * 5 });
    } else {
      g.m('cedar');
      for (const y of [0.1, 0.24, 0.38])
        for (const s of [-1, 1])
          g.box([0, y, s * 0.29], [1.3, 0.13, 0.035], 0.005).box([s * 0.65, y, 0], [0.035, 0.13, 0.61], 0.005);
      g.m('soil').box([0, 0.4, 0], [1.26, 0.04, 0.55]);
      foliage(g, [-0.3, 0.45, 0], [0.34, 0.42, 0.26], 210, 0.055, 'leaf', { seed: 3 });
      foliage(g, [0.32, 0.45, 0], [0.32, 0.25, 0.26], 260, 0.04, 'flower', { seed: 9 });
    }
    g.post(-0.3, 0, 0.4, 0.8).post(0.3, 0, 0.4, 0.8);
  },
};

const treeGuard: Model = {
  variants: [2, 2],
  lod: [10, 28, 100],
  shadow: 15,
  reach: 0.25,
  build(g, v) {
    if (!v) {
      // cast grate in two halves around the trunk
      const S = 0.6;
      g.m('soil').box([0, -0.02, 0], [S * 2, 0.02, S * 2]);
      g.m('iron');
      for (const s of [-1, 1])
        g.box([0, 0.004, s * (S - 0.02)], [S * 2, 0.03, 0.04], 0.004).box(
          [s * (S - 0.02), 0.004, 0],
          [0.04, 0.03, S * 2 - 0.08],
          0.004,
        );
      if (g.mid) {
        g.torus([0, 0.004, 0], 0.24, 0.018, 'y', { ring: g.L(28, 14, 8), seg: 5 });
        const n = g.L(40, 20, 8);
        for (const i of range(n)) {
          const a = (i / n) * 2 * Math.PI,
            c = Math.cos(a),
            t = Math.sin(a),
            l = (S - 0.03) / Math.max(Math.abs(c), Math.abs(t));
          g.at([0, 0.005, 0], (-a * 180) / Math.PI, () => g.box([(0.25 + l) / 2, 0, 0], [l - 0.25, 0.022, 0.02]));
        }
      }
    } else {
      g.m('soil').box([0, -0.005, 0], [1.4, 0.05, 1.4]);
      g.m('black');
      for (const a of [0, 90, 180, 270])
        g.at([0, 0, 0], a, () => {
          g.box([0, 0.36, -0.72], [1.46, 0.02, 0.035], 0.004);
          if (g.mid)
            for (const i of range(g.L(15, 8, 4)))
              g.cyl([-0.7 + (i * 1.4) / (g.L(15, 8, 4) - 1), 0, -0.72], 0.007, 0.36, { seg: 5, caps: '' });
        });
    }
  },
};

const cabinet: Model = {
  variants: [3, 2, 1],
  lod: [16, 50, 160],
  shadow: 45,
  build(g, v) {
    const w = v === 2 ? 1.12 : 0.76,
      d = 0.5,
      h = v === 2 ? 1.68 : 1.5,
      y0 = 0.12;
    g.m('conc').box([0, 0.05, 0], [w + 0.16, 0.14, d + 0.16], 0.015, '-y');
    const F = 'alu_cab';
    g.m(F).rbox([0, y0, 0], [w, h - 0.05, d], 0.015, 0.006);
    g.box([0, y0 + h - 0.02, -0.012], [w + 0.05, 0.05, d + 0.06], 0.012);
    if (v === 1)
      for (const a of [0, 90, 180, 270])
        g.at([0, y0 + h / 2 - 0.03, 0], a, () =>
          g.artv('cab', F).panel([0, 0, -(a % 180 ? w : d) / 2 - 0.0012], (a % 180 ? d : w) - 0.02, h - 0.1),
        );
    if (g.mid) {
      if (v !== 1) g.m(F).box([0, y0 + h / 2 - 0.02, -d / 2 - 0.007], [w - 0.06, h - 0.13, 0.016], 0.005);
      g.m('steel_dark').box([w * 0.36, y0 + h * 0.52, -d / 2 - 0.026], [0.03, 0.16, 0.025], 0.006);
      g.m('stainless');
      for (const y of [0.35, 1.2]) g.cyl([-w / 2 + 0.03, y0 + y, -d / 2 - 0.018], 0.011, 0.12, { seg: 8 });
      g.m('sig_black');
      for (const i of range(5)) g.box([0, y0 + 0.16 + i * 0.03, -d / 2 - 0.016], [w * 0.4, 0.009, 0.006]);
    }
    if (g.hi) {
      g.art('cabtag').panel([-w * 0.2, y0 + h - 0.18, -d / 2 - 0.0165], 0.1, 0.06);
    }
    if (v !== 1)
      stickers(g, F, -d / 2 - 0.0158, [
        [0.12, 1.1, 0.2, 0],
        [-0.16, 0.75, 0.24, 1],
        [0.1, 0.62, 0.16, 2],
        [-0.1, 1.28, 0.12, 3],
      ]);
    g.at([0, 0, 0], 180, () =>
      stickers(g, F, -d / 2 - 0.0014, [
        [0.1, 1.0, 0.3, 4],
        [-0.14, 0.7, 0.22, 5],
      ]),
    );
    g.post(0, 0, 0.42, h);
  },
};

const hydroBox: Model = {
  lod: [18, 55, 160],
  shadow: 50,
  reach: 0.9,
  build(g) {
    const w = 1.25,
      d = 1.05,
      h = 1.1;
    g.m('conc_old').box([0, 0.06, 0], [w + 0.35, 0.16, d + 0.4], 0.02, '-y');
    g.m('hydro_green').rbox([0, 0.14, 0.02], [w, h, d], 0.015, 0.008);
    g.at([0, 0.14 + h, 0], [0, 90, 0], () =>
      g.prismZ(
        [
          [d / 2 + 0.05, 0],
          [d / 2 + 0.05, 0.05],
          [0.08, 0.11],
          [-d / 2 - 0.05, 0.05],
          [-d / 2 - 0.05, 0],
        ].map(([z, y]) => [z, y] as V2),
        -w / 2 - 0.03,
        w / 2 + 0.03,
        { b: 0.008 },
      ),
    );
    if (g.mid) {
      for (const s of [-1, 1]) g.box([s * w * 0.247, 0.7, -d / 2 + 0.012], [w * 0.47, h - 0.12, 0.02], 0.005);
      g.m('steel_dark').box([0.03, 0.72, -d / 2 - 0.012], [0.04, 0.16, 0.03], 0.006);
      g.m('hydro_green');
      for (const s of [-1, 1])
        for (const i of range(9))
          g.at([s * (w / 2 + 0.002), 0.35 + i * 0.045, 0.1], 0, () => g.box([0, 0, 0], [0.018, 0.02, 0.62], 0.003));
    }
    g.art('danger').panel([-0.3, 1.0, -d / 2 - 0.0005], 0.2, 0.15);
    g.art('polenum0').panel([0.32, 1.02, -d / 2 - 0.0005], 0.07, 0.18);
    stickers(g, 'hydro_green', -d / 2 - 0.0005, [
      [0.3, 0.6, 0.3, 0],
      [-0.32, 0.55, 0.26, 1],
    ]);
    g.post(-0.3, 0, 0.5, 1.3).post(0.3, 0, 0.5, 1.3);
  },
};

/** glass booth in blue trim, or the later open pedestal */
const phone: Model = {
  variants: [3, 2],
  lod: [18, 55, 160],
  shadow: 50,
  reach: 0.9,
  build(g, v) {
    if (!v) {
      const w = 0.9,
        h = 2.2;
      g.m('alu_dull');
      for (const x of [-1, 1])
        for (const z of [-1, 1]) g.box([(x * (w - 0.05)) / 2, h / 2, (z * (w - 0.05)) / 2], [0.05, h, 0.05], 0.006);
      g.box([0, 0.03, 0], [w, 0.06, w], 0.01);
      g.m('tele_blue').box([0, h - 0.08, 0], [w + 0.04, 0.2, w + 0.04], 0.015);
      for (const a of [0, 90, 180, 270])
        g.at([0, h - 0.08, 0], a, () =>
          g.lit('phone').panel([0, 0, -w / 2 - 0.0212], 0.6, 0.13, { uv: [0.06, 0.045, 0.94, 0.2] }),
        );
      for (const a of [90, 180, 270])
        g.at([0, 0, 0], a, () => {
          const z = -w / 2 + 0.02;
          pane(g, [0.4, 0.28, z], [-0.4, 0.28, z], 1.72, 'glass');
          g.m('alu_dull').box([0, 1.05, z], [0.82, 0.035, 0.03], 0.004).box([0, 0.26, z], [0.82, 0.035, 0.03], 0.004);
        });
      g.at([0, 0, 0], 0, () => {
        pane(g, [-0.02, 0.28, -w / 2 + 0.03], [-0.4, 0.28, -w / 2 + 0.03], 1.72);
      });
      g.at([0, 1.35, 0.33], 0, () => {
        g.m('steel_dark').box([0, 0, 0.02], [0.42, 0.66, 0.1], 0.01);
        g.art('phone', 'alu').panel([0, 0.02, -0.0315], 0.4, 0.52);
        handset(g, -0.12, 0.03);
      });
      g.light({ pos: [0, h - 0.2, 0], cd: 26, k: 5000, radius: 3.5, size: 0.3, on: 'sign' });
      g.glint([0, h - 0.08, 0], [0, 0, 0], GLINT.AD, 40);
    } else {
      g.m('steel_dark').box([0, 0.62, 0.1], [0.12, 1.24, 0.1], 0.01).box([0, 0.015, 0.08], [0.34, 0.03, 0.3], 0.006);
      g.m('tele_blue');
      for (const s of [-1, 1])
        g.at([s * 0.29, 1.55, -0.02], [0, 90, 0], () =>
          g.prismZ(
            [
              [0.2, -0.38],
              [0.2, 0.42],
              [-0.24, 0.42],
              [-0.24, 0.05],
              [-0.06, -0.38],
            ],
            -0.012,
            0.012,
            { b: 0.004 },
          ),
        );
      g.box([0, 1.98, -0.01], [0.62, 0.06, 0.46], 0.012);
      g.lit('phone').panel([0, 1.9, -0.215], 0.54, 0.1, { uv: [0.06, 0.045, 0.94, 0.2] });
      g.at([0, 1.52, 0.1], 0, () => {
        g.m('steel_dark').box([0, 0, 0.04], [0.56, 0.8, 0.12], 0.01);
        g.art('phone', 'alu').panel([0, 0, -0.0215], 0.4, 0.52);
        handset(g, -0.12, 0.02);
      });
    }
    g.post(0, 0, v ? 0.3 : 0.45, 2.2);
  },
};

function handset(g: Geo, x: number, z: number) {
  if (!g.mid) return;
  g.m('sig_black').tube(
    bez(
      [
        [x, 0.15, z - 0.075],
        [x, 0.09, z - 0.12],
        [x, -0.03, z - 0.12],
        [x, -0.1, z - 0.075],
      ],
      g.L(8, 4, 2),
    ),
    [0.026, 0.017, 0.016, 0.017, 0.026],
    { seg: g.L(8, 5, 4) },
  );
  if (g.hi)
    g.m('stainless').tube(
      bez(
        [
          [x, -0.12, z - 0.07],
          [x, -0.42, z - 0.16],
          [x + 0.16, -0.4, z - 0.1],
          [x + 0.14, -0.2, z - 0.05],
        ],
        12,
      ),
      0.006,
      { seg: 5 },
    );
}

export const furniture: Record<string, Model> = {
  shelter,
  bench,
  bike_parked: parked,
  bikeshare_station: station,
  relay_box: relay,
  news_box: news,
  hydrant,
  bollard,
  delineator,
  planter,
  tree_guard: treeGuard,
  signal_cabinet: cabinet,
  hydro_box: hydroBox,
  phone_booth: phone,
};
