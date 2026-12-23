import { PAL_ID } from '../../../src/props/finishes.ts';
import { GLINT } from '../../../src/props/format.ts';
import { bez, Geo, norm, type V2, type V3 } from '../geo.ts';
import { umbrella } from './food.ts';
import { pane } from './furniture.ts';
import { range, rrect, type Model } from './parts.ts';

/** wide-armed cedar chair: raked seat, fan back with round slat ends */
const muskoka: Model = {
  variants: [3, 1],
  lod: [16, 48, 150],
  shadow: 40,
  build(g, v) {
    const paint = () => (v ? g.m('cedar') : g.pal('wood_paint', PAL_ID.chair));
    paint();
    const b = 0.004;
    for (const s of [-1, 1]) {
      g.box([s * 0.29, 0.27, -0.42], [0.032, 0.54, 0.1], b);
      g.at([s * 0.255, 0.23, 0.0], [17, 0, 0], () => g.box([0, 0, 0.05], [0.028, 0.12, 1.02], b));
      g.at([s * 0.345, 0.56, -0.06], [0, s * 3, 0], () => {
        g.box([0, 0, 0], [0.145, 0.024, 0.86], 0.008);
      });
      if (g.mid) g.box([s * 0.31, 0.49, -0.42], [0.03, 0.11, 0.07], b);
    }
    const k = g.L(7, 7, 1);
    for (const i of range(k))
      g.at([0, 0.4 - (i * 0.155) / 6 - 0.0, -0.44 + (i * 0.52) / 6], [17, 0, 0], () =>
        g.box([0, 0, 0], [0.56, 0.02, k > 1 ? 0.078 : 0.55], b),
      );
    g.at([0, 0.24, 0.1], [27, 0, 0], () => {
      const n = g.L(6, 6, 1);
      for (const i of range(n)) {
        const x = n > 1 ? (i - 2.5) * 0.098 : 0,
          h = n > 1 ? 0.92 - Math.abs(i - 2.5) ** 2 * 0.026 : 0.9,
          w = n > 1 ? 0.088 : 0.56;
        if (g.hi)
          g.at([x, 0, 0], [0, 0, -(i - 2.5) * 1.1], () =>
            g.prismZ(
              [
                [-w / 2, 0],
                [w / 2, 0],
                ...range(7).map((q): V2 => [
                  Math.cos((q * Math.PI) / 6) * (w / 2),
                  h + Math.sin((q * Math.PI) / 6) * w * 0.42,
                ]),
              ],
              0,
              0.02,
              { b: 0.003 },
            ),
          );
        else g.box([x, h / 2, 0.01], [w, h, 0.02]);
      }
      g.box([0, 0.36, 0.034], [0.68, 0.075, 0.026], b);
    });
    if (g.mid) g.box([0, 0.545, 0.3], [0.72, 0.06, 0.03], b);
    g.post(0, 0, 0.36, 0.9);
  },
};

const beachUmbrella: Model = {
  lod: [22, 70, 250],
  shadow: 70,
  build(g) {
    umbrella(g, [0, 0, 0], 1.45, 2.55, { palette: PAL_ID.pink, pole: 'white', valance: 0.1, rise: 0.42, poleR: 0.032 });
    g.m('white').cyl([0, 0, 0], 0.12, 0.03, { seg: g.L(18, 10, 6) });
    g.post(0, 0, 0.07, 2.5);
  },
};

const picnic: Model = {
  variants: [3, 1],
  lod: [16, 48, 120],
  shadow: 40,
  build(g, v) {
    const W = 1.83;
    if (v) {
      g.m('conc').rbox([0, 0.68, 0], [1.9, 0.08, 0.8], 0.06, 0.014);
      for (const s of [-1, 1]) {
        g.box([s * 0.5, 0.34, 0], [0.16, 0.68, 0.5], 0.02);
        g.rbox([0, 0.4, s * 0.68], [1.7, 0.07, 0.3], 0.05, 0.012)
          .box([-0.5, 0.2, s * 0.68], [0.14, 0.4, 0.24], 0.014)
          .box([0.5, 0.2, s * 0.68], [0.14, 0.4, 0.24], 0.014);
      }
    } else {
      g.m('wood_grey');
      const n = g.L(5, 5, 1);
      for (const i of range(n)) g.box([0, 0.74, n > 1 ? (i - 2) * 0.145 : 0], [W, 0.038, n > 1 ? 0.137 : 0.72], 0.004);
      for (const s of [-1, 1]) {
        for (const i of range(2)) g.box([0, 0.44, s * (0.62 + i * 0.145)], [W, 0.038, 0.137], 0.004);
        for (const x of [-0.62, 0.62]) {
          g.rod([x, 0.72, s * 0.24], [x, 0.0, s * 0.72], 0.052, { seg: 4, caps: false });
        }
      }
      for (const x of [-0.62, 0.62])
        g.box([x + 0.05, 0.4, 0], [0.038, 0.09, 1.5], 0.003).box([x + 0.05, 0.7, 0], [0.038, 0.09, 0.7], 0.003);
    }
    for (const x of [-0.6, 0.6]) g.post(x, 0, 0.6, 0.8);
  },
};

/** galvanised W-beam on steel posts, 4 m along X, face toward -Z */
const rail: Model = {
  lod: [22, 70, 300],
  shadow: 50,
  build(g) {
    const W = 4,
      pr: V2[] = [
        [0.0, 0.392],
        [-0.028, 0.4],
        [-0.082, 0.43],
        [-0.083, 0.462],
        [-0.03, 0.505],
        [-0.02, 0.548],
        [-0.03, 0.59],
        [-0.083, 0.634],
        [-0.082, 0.666],
        [-0.028, 0.696],
        [0, 0.704],
      ];
    const n = g.L(10, 5, 5),
      pt = (t: number): V2 => {
        const f = t * (pr.length - 1),
          i = Math.min(pr.length - 2, Math.floor(f)),
          k = f - i;
        return [pr[i][0] + (pr[i + 1][0] - pr[i][0]) * k, pr[i][1] + (pr[i + 1][1] - pr[i][1]) * k];
      };
    g.m('galv').patch(
      1,
      n,
      (u, v) => {
        const [z, y] = pt(v);
        return [(0.5 - u) * (W + 0.03), y, z - 0.09];
      },
      { two: true, uv: (u, v) => [u * W, v * 0.4] },
    );
    for (const x of [-1, 1]) {
      g.m('galv_old')
        .box([x, 0.3, 0.06], [0.1, 0.72, 0.012])
        .box([x - 0.045, 0.3, 0.06], [0.01, 0.72, 0.15])
        .box([x + 0.045, 0.3, 0.06], [0.01, 0.72, 0.15]);
      g.m('wood_grey').box([x, 0.55, -0.045], [0.15, 0.35, 0.1], 0.006);
      if (g.hi) {
        g.m('galv').box([x, 0.55, -0.112], [0.05, 0.09, 0.01], 0.003);
        g.bolt([x, 0.55, -0.116], [0, 0, -1], 0.014, 0.012);
      }
    }
    if (g.mid) {
      g.m('retro_orange').box([1, 0.62, -0.18], [0.012, 0.07, 0.05]);
    }
    for (const x of [-1.5, -0.5, 0.5, 1.5]) g.post(x, 0, 0.14, 0.75);
  },
};

const ironFence: Model = {
  variants: [3, 1],
  lod: [14, 40, 140],
  shadow: 30,
  build(g, v) {
    const W = 3,
      n = g.L(24, 24, 8),
      s = g.L(6, 4, 3);
    g.m('black');
    for (const y of v ? [0.1, 0.95] : [0.14, 0.86]) g.box([0, y, 0], [W, 0.012, 0.036]);
    for (const i of range(n)) {
      const x = -W / 2 + ((i + 0.5) * W) / n;
      g.box([x, v ? 0.5 : 0.52, 0], [g.L(0.014, 0.014, 0.03), v ? 0.9 : 0.96, 0.014]);
      if (g.hi && !v)
        g.at([x, 1.0, 0], 0, () =>
          g.lathe(
            [
              [0.007, 0],
              [0.016, 0.015],
              [0.018, 0.035],
              [0.0, 0.09],
            ],
            { seg: 4, crease: 20 },
          ),
        );
    }
    for (const x of [-W / 2, W / 2]) {
      g.box([x, 0.55, 0], [0.05, 1.1, 0.05], 0.004);
      if (g.mid) g.ball([x, 1.13, 0], 0.035, { seg: g.L(12, 7, 5) });
    }
    if (g.hi && !v)
      for (const i of range(12))
        g.torus([-W / 2 + (i + 0.5) * (W / 12), 0.79, 0], 0.052, 0.006, 'z', { ring: 14, seg: s });
    for (const x of [-1.2, -0.4, 0.4, 1.2]) g.post(x, 0, 0.1, 1.1);
  },
};

const woodFence: Model = {
  variants: [2, 2],
  lod: [14, 40, 140],
  shadow: 35,
  build(g, v) {
    const W = 3,
      n = g.L(20, 20, 1),
      r = (i: number) => {
        const x = Math.sin(i * 91.7 + v * 7) * 4375.85;
        return x - Math.floor(x);
      };
    g.m(v ? 'wood_grey' : 'cedar');
    if (n === 1) g.box([0, 0.76, 0], [W, 1.46, 0.02]);
    else
      for (const i of range(n)) {
        const h = 1.42 + (v ? 0.05 * r(i) : 0),
          x = -W / 2 + ((i + 0.5) * W) / n;
        g.at([x, 0.04, 0], [0, 0, (r(i + 40) - 0.5) * (v ? 1.6 : 0.5)], () =>
          v && g.hi
            ? g.prismZ(
                [
                  [-0.07, 0],
                  [0.07, 0],
                  [0.07, h - 0.04],
                  [0.04, h],
                  [-0.04, h],
                  [-0.07, h - 0.04],
                ],
                -0.009,
                0.009,
              )
            : g.box([0, h / 2, 0], [0.142, h, 0.018], 0.002),
        );
      }
    if (g.mid) for (const y of [0.3, 1.2]) g.box([0, y, 0.032], [W, 0.085, 0.036], 0.003);
    for (const x of [-W / 2, W / 2]) g.box([x, 0.77, 0.045], [0.09, 1.54, 0.09], 0.006);
    if (!v) g.box([0, 1.49, 0.01], [W, 0.028, 0.12], 0.004);
    for (const x of [-1.2, -0.4, 0.4, 1.2]) g.post(x, 0, 0.12, 1.5);
  },
};

const hedge: Model = {
  lod: [16, 48, 160],
  shadow: 45,
  reach: 0.4,
  build(g) {
    const W = 2.04,
      H = 1.08,
      D = 0.62;
    g.m('hedge').rbox([0, 0.03, 0], [W - 0.06, H - 0.05, D - 0.06], 0.14, 0.06);
    let s = 5;
    const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296,
      n = g.L(1500, 420, 110),
      z = g.L(0.03, 0.055, 0.11),
      faces: [V3, V3, V3, number][] = [
        [[0, H / 2, -D / 2], [W / 2, 0, 0], [0, H / 2, 0], W * H],
        [[0, H / 2, D / 2], [W / 2, 0, 0], [0, H / 2, 0], W * H],
        [[0, H, 0], [W / 2, 0, 0], [0, 0, D / 2], W * D * 1.3],
        [[W / 2, H / 2, 0], [0, 0, D / 2], [0, H / 2, 0], D * H],
        [[-W / 2, H / 2, 0], [0, 0, D / 2], [0, H / 2, 0], D * H],
      ],
      A = faces.reduce((a, f) => a + f[3], 0);
    for (const [c, e, f, ar] of faces) {
      const o = norm([c[0], c[1] - H / 2, c[2]]);
      for (let i = 0; i < (n * ar) / A; i++) {
        const a = R() * 2 - 1,
          b = R() * 2 - 1,
          k = (R() - 0.62) * 0.06,
          p: V3 = [0, 1, 2].map(j => c[j] + e[j] * a + f[j] * b + o[j] * k) as V3,
          t = norm([R() - 0.5, R() - 0.4, R() - 0.5]),
          q = norm([o[1] * t[2] - o[2] * t[1], o[2] * t[0] - o[0] * t[2], o[0] * t[1] - o[1] * t[0]]),
          w = z * (0.7 + R() * 0.7),
          nn = norm([o[0] + (R() - 0.5) * 0.8, o[1] + R() * 0.7, o[2] + (R() - 0.5) * 0.8]),
          at = [
            [-w, 0],
            [0, -w * 0.5],
            [w, 0],
            [0, w * 0.5],
          ];
        g.leaf(
          at.map(([x, y]) => [p[0] + t[0] * x + q[0] * y, p[1] + t[1] * x + q[1] * y, p[2] + t[2] * x + q[2] * y]),
          nn,
          at.map(([x, y]) => [p[0] + x * 2, p[1] + p[2] + y * 2]),
        );
      }
    }
    for (const x of [-0.7, 0, 0.7]) g.post(x, 0, 0.3, 1.1);
  },
};

/** pole with a flag that streams from it in the wind */
const flag: Model = {
  variants: [5, 1],
  lod: [26, 85, 300],
  shadow: 80,
  build(g, v) {
    const H = 9;
    g.m('white').lathe(
      [
        [0.075, 0],
        [0.072, 2],
        [0.045, H],
      ],
      { seg: g.L(16, 9, 5) },
    );
    g.m('stainless').ball([0, H + 0.06, 0], 0.075, { seg: g.L(14, 8, 5) });
    g.m('galv_old').cyl([0, 0, 0], 0.16, 0.05, { b: 0.01 });
    if (g.hi) {
      g.m('cable').rod([0.09, 1.2, 0], [0.06, H - 0.05, 0], 0.004, { seg: 4 });
      g.m('alu').box([0.095, 1.2, 0], [0.05, 0.16, 0.025], 0.004);
    }
    const w = v ? 1.5 : 1.8,
      h = w / 2;
    g.artv('flag', 'canvas_art', 1);
    g.patch(g.L(18, 10, 5), g.L(6, 4, 2), (a, b) => [0.06 + a * w, H - 0.14 - (1 - b) * h, 0], {
      two: true,
      thick: 0.0005,
    });
    g.line([0, 0, 0], [0, H, 0], 0.06, 0.045, 'white');
    g.post(0, 0, 0.1, H);
  },
};

/** bronze on granite: a figure in a long coat, or a looped abstract form */
const statue: Model = {
  variants: [3, 2],
  lod: [22, 70, 250],
  shadow: 80,
  reach: 1.2,
  build(g, v) {
    const s = (n: number) => g.L(n, Math.round(n * 0.55), Math.round(n * 0.32));
    g.m('granite').box([0, 0.09, 0], [2.0, 0.18, 2.0], 0.015, '-y').box([0, 0.27, 0], [1.6, 0.2, 1.6], 0.015);
    g.m('granite_red').box([0, 0.98, 0], [1.12, 1.24, 1.12], 0.014);
    g.m('granite').box([0, 1.65, 0], [1.3, 0.12, 1.3], 0.03);
    g.art('plaque', 'bronze').panel([0, 1.05, -0.5615], 0.62, 0.42);
    const y0 = 1.71;
    g.m('bronze');
    g.box([0, y0 + 0.03, 0], [0.86, 0.06, 0.86], 0.01);
    if (v) {
      const n = g.L(72, 36, 18),
        pts: V3[] = range(n).map(i => {
          const a = (i / n) * 2 * Math.PI;
          return [
            (0.62 + 0.24 * Math.cos(3 * a)) * Math.cos(2 * a),
            1.0 + 0.42 * Math.sin(3 * a) + 0.32 * Math.cos(2 * a + 1),
            (0.62 + 0.24 * Math.cos(3 * a)) * Math.sin(2 * a) * 0.62,
          ];
        });
      g.at([0, y0 + 0.05, 0], 0, () => {
        g.tube(
          pts,
          range(n).map(i => 0.12 + 0.055 * Math.sin((i / n) * 4 * Math.PI)),
          { closed: true, seg: g.L(14, 9, 6) },
        );
        g.cyl([0, 0, 0], 0.2, 0.42, { r1: 0.1, seg: s(20) });
      });
      g.post(0, 0, 0.9, 4);
      return;
    }
    g.at([0, y0 + 0.06, 0], 0, () => {
      for (const k of [-1, 1]) {
        g.tube(
          [
            [k * 0.13, 0.02, k * 0.04],
            [k * 0.125, 0.5, k * 0.03],
            [k * 0.11, 0.95, 0],
          ],
          [0.075, 0.09, 0.115],
          { seg: s(14) },
        );
        g.at([k * 0.14, 0, k * 0.04 - 0.07], k * 8, () =>
          g.ball([0, 0.045, 0], [0.075, 0.07, 0.17], { seg: s(14), y0: -0.6 }),
        );
      }
      const coat = (u: number, t: number): V3 => {
        const a = -u * 2 * Math.PI,
          prof = [
            [0.4, 0.29],
            [0.37, 0.27],
            [0.3, 0.225],
            [0.265, 0.2],
            [0.29, 0.21],
            [0.33, 0.225],
            [0.35, 0.2],
            [0.19, 0.14],
          ],
          f = t * (prof.length - 1),
          i = Math.min(prof.length - 2, Math.floor(f)),
          k = f - i,
          sm = k * k * (3 - 2 * k),
          rx = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * sm,
          rz = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * sm,
          fold = 1 + (0.055 * Math.sin(a * 9 + 1) + 0.035 * Math.sin(a * 5)) * (1 - t) ** 1.2,
          open =
            Math.exp(-((Math.abs(((a + Math.PI / 2 + 9 * Math.PI) % (2 * Math.PI)) - Math.PI) / 0.12) ** 2)) * 0.03;
        return [Math.cos(a) * rx * fold, 0.42 + t * 1.36, Math.sin(a) * rz * (fold + open) + 0.02 * (1 - t)];
      };
      g.patch(s(44), s(18), coat, { closed: true, uv: (u, t) => [u * 1.8, 1 - t] });
      for (const k of [-1, 1]) {
        const el: V3 = k > 0 ? [0.44, 1.18, 0.06] : [-0.42, 1.2, 0.02],
          ha: V3 = k > 0 ? [0.4, 0.86, -0.08] : [-0.12, 1.32, -0.27];
        g.tube(
          bez([[k * 0.27, 1.6, 0], [k * 0.38, 1.58, 0.02], [el[0], el[1] + 0.2, el[2]], el], s(7)),
          [0.115, 0.112, 0.1, 0.092, 0.086, 0.08, 0.08, 0.08],
          { seg: s(14) },
        )
          .ball([k * 0.27, 1.605, 0], [0.13, 0.112, 0.116], { seg: s(16) })
          .ball(el, 0.082, { seg: s(12) })
          .tube([el, [(el[0] + ha[0]) / 2, (el[1] + ha[1]) / 2, (el[2] + ha[2]) / 2 - 0.02], ha], [0.08, 0.07, 0.055], {
            seg: s(12),
          });
        g.ball(ha, [0.05, 0.07, 0.045], { seg: s(10) });
      }
      g.at([0.41, 0.74, -0.09], [10, 14, 4], () => g.box([0, 0, 0], [0.05, 0.26, 0.19], 0.008));
      if (g.mid) {
        g.tube(
          [
            [-0.13, 1.74, -0.13],
            [-0.09, 1.55, -0.21],
            [-0.02, 1.25, -0.215],
          ],
          [0.045, 0.035, 0.012],
          { seg: 7 },
        ).tube(
          [
            [0.13, 1.74, -0.13],
            [0.09, 1.55, -0.21],
            [0.02, 1.25, -0.215],
          ],
          [0.045, 0.035, 0.012],
          { seg: 7 },
        );
      }
      g.ball([0, 1.7, 0.01], [0.24, 0.1, 0.14], { seg: s(20) })
        .cyl([0, 1.74, 0], 0.075, 0.16, { seg: s(14) })
        .ball([0, 1.99, -0.01], [0.105, 0.145, 0.125], { seg: s(20) })
        .ball([0, 2.06, 0.03], [0.118, 0.105, 0.125], { seg: s(18) });
      if (g.mid) {
        g.ball([0, 1.99, -0.13], [0.016, 0.03, 0.022], { seg: 8 })
          .ball([0, 1.9, -0.075], [0.07, 0.085, 0.06], { seg: s(14) })
          .box([0, 2.03, -0.115], [0.13, 0.014, 0.03], 0.005);
        for (const k of [-1, 1]) g.ball([k * 0.108, 1.985, 0.005], [0.014, 0.035, 0.024], { seg: 8 });
      }
    });
    g.post(0, 0, 0.9, 4);
  },
};

/** granite basin with a raised bowl and falling water */
const fountain: Model = {
  lod: [30, 90, 300],
  shadow: 80,
  reach: 1.2,
  build(g) {
    const s = g.L(56, 28, 14);
    g.m('granite').lathe(
      [
        [3.0, 0],
        [3.0, 0.08],
        [2.86, 0.1],
        [2.84, 0.42],
        [2.98, 0.46],
        [2.98, 0.56],
        [2.52, 0.56],
        [2.5, 0.5],
        [2.5, 0.2],
      ],
      { seg: s, crease: 24 },
    );
    g.kind('water', 14, 1).cyl([0, 0.42, 0], 2.51, 0.006, { seg: s, caps: 't' });
    g.m('limestone').lathe(
      [
        [0.5, 0.2],
        [0.46, 0.55],
        [0.26, 0.66],
        [0.2, 0.85],
        [0.22, 1.0],
        [0.5, 1.08],
        [0.98, 1.2],
        [1.06, 1.28],
        [1.02, 1.31],
        [0.94, 1.24],
        [0, 1.2],
      ],
      { seg: s, crease: 26 },
    );
    g.kind('water', 14, 1).cyl([0, 1.26, 0], 0.97, 0.006, { seg: s, caps: 't' });
    g.m('limestone').lathe(
      [
        [0.14, 1.2],
        [0.1, 1.5],
        [0.2, 1.56],
        [0.38, 1.62],
        [0.4, 1.66],
        [0.34, 1.65],
        [0, 1.62],
      ],
      { seg: g.L(32, 16, 9), crease: 26 },
    );
    const jet = (r0: number, y0: number, r1: number, y1: number, k = 6) =>
      g.m('glass_jet').patch(
        g.L(36, 20, 12),
        g.L(k, 4, 2),
        (u, v) => {
          const a = -u * 2 * Math.PI,
            t = 1 - v,
            r = r0 + (r1 - r0) * Math.sqrt(t),
            y = y0 + (y1 - y0) * t;
          return [Math.cos(a) * r, y, Math.sin(a) * r];
        },
        { closed: true, uv: (u, v) => [u * 6.28 * r1, (1 - v) * Math.abs(y1 - y0)] },
      );
    jet(0.41, 1.66, 0.72, 1.28);
    jet(1.06, 1.29, 1.5, 0.44);
    for (const i of range(g.L(8, 8, 4))) {
      const a = (i / g.L(8, 8, 4)) * 2 * Math.PI;
      g.at([Math.cos(a) * 2.2, 0.43, Math.sin(a) * 2.2], (-a * 180) / Math.PI + 90, () => {
        g.m('glass_jet').tube(
          bez(
            [
              [0, 0, 0],
              [0, 0.9, 0.15],
              [0, 1.1, 0.75],
              [0, 0.9, 1.15],
            ],
            g.L(9, 5, 3),
          ),
          [0.012, 0.02, 0.028, 0.04, 0.05],
          { seg: g.L(6, 4, 3), caps: false },
        );
      });
    }
    g.m('glass_jet').tube(
      [
        [0, 1.62, 0],
        [0, 1.95, 0],
        [0, 2.2, 0],
      ],
      [0.03, 0.04, 0.012],
      { seg: 6, caps: false },
    );
    for (const i of range(4)) {
      const a = (i / 4) * 6.283;
      g.light({
        pos: [Math.cos(a) * 1.9, 0.46, Math.sin(a) * 1.9],
        dir: [-Math.cos(a) * 0.5, 0.86, -Math.sin(a) * 0.5],
        cd: 220,
        k: 3200,
        radius: 5,
        inner: 0.3,
        outer: 0.9,
        size: 0.1,
        on: 'sign',
      });
    }
    for (const i of range(10)) {
      const a = (i / 10) * 6.283;
      g.post(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0.5, 0.56);
    }
    g.post(0, 0, 0.6, 1.6);
  },
};

/** poster panel 6.1 x 3.05 m on a single post, or twin panels in a V on a steel frame for roofs; lamps on arms below */
const billboard: Model = {
  variants: [2, 2],
  lod: [60, 200, 700],
  shadow: 150,
  reach: 1.5,
  build(g, v) {
    const W = 6.1,
      H = 3.05,
      face = (p: V3, a: number, id: number) =>
        g.at(p, a, () => {
          g.m('steel_dark').box([0, H / 2, 0.09], [W + 0.16, H + 0.16, 0.16], 0.012);
          if (g.mid) {
            g.m('white');
            for (const s of [-1, 1])
              g.box([0, H / 2 + s * (H / 2 + 0.05), -0.02], [W + 0.2, 0.09, 0.07], 0.006).box(
                [s * (W / 2 + 0.05), H / 2, -0.02],
                [0.09, H + 0.2, 0.07],
                0.006,
              );
          }
          g.board(id ? 'boardb' : 'board').panel([0, H / 2, -0.004], W, H);
          if (g.mid) {
            g.m('galv').box([0, -0.12, -0.55], [W, 0.03, 0.5]);
            for (const i of range(4)) {
              const x = -W / 2 + 0.8 + (i * (W - 1.6)) / 3;
              g.m('steel_dark').tube(
                [
                  [x, -0.1, 0],
                  [x, -0.14, -0.9],
                  [x, 0.02, -1.2],
                ],
                0.022,
                { seg: g.L(7, 5, 3) },
              );
              g.m('grey').at([x, 0.06, -1.24], [38, 0, 0], () => g.box([0, 0, 0], [0.4, 0.09, 0.2], 0.012));
            }
          }
          if (g.hi) {
            g.m('steel_dark');
            for (const i of range(7)) g.box([-W / 2 + 0.3 + i * 0.92, H / 2, 0.24], [0.06, H, 0.14]);
          }
          for (const x of [-1.6, 1.6])
            g.light({
              pos: [x, -0.2, -1.5],
              dir: [0, 0.62, 0.78],
              cd: 620,
              k: 5000,
              radius: 8,
              inner: 0.7,
              outer: 1.2,
              size: 0.4,
              on: 'sign',
            });
          g.glint([0, H / 2, -0.05], [0, 0, -1], GLINT.AD, 1500);
        });
    if (!v) {
      g.m('galv_old')
        .cyl([0, 0, 0.25], 0.26, 5.8, { seg: g.L(26, 14, 8) })
        .cyl([0, 0, 0.25], 0.42, 0.06, { b: 0.01 });
      g.m('steel_dark').box([0, 5.7, 0.28], [4.6, 0.3, 0.2], 0.01);
      face([0, 5.85, 0], 0, 0);
      g.line([0, 0, 0.25], [0, 5.8, 0.25], 0.26);
      g.post(0, 0.25, 0.3, 6);
    } else {
      g.m('steel_dark');
      for (const x of [-2.6, -0.9, 0.9, 2.6]) {
        g.rod([x, 0, -0.1 + Math.abs(x) * 0.28], [x, 1.9, -0.1 + Math.abs(x) * 0.28], 0.06, { seg: g.L(8, 5, 4) }).rod(
          [x, 0, 2.4],
          [x, 3.9, 0.3 + Math.abs(x) * 0.28],
          0.05,
          { seg: g.L(8, 5, 4) },
        );
        if (g.mid) g.rod([x, 0.1, 2.3], [x, 1.8, Math.abs(x) * 0.28], 0.03, { seg: 5 });
      }
      g.box([0, 0.06, 2.4], [6, 0.14, 0.14]).box([0, 0.06, 0.4], [6, 0.14, 0.14]);
      face([-3.2, 1.95, 0.85], 15, 0);
      face([3.2, 1.95, 0.85], -15, 1);
      for (const x of [-2.6, 0, 2.6]) g.post(x, 0.6, 0.3, 5);
    }
  },
};

/** two towers with roofs, bridge, slide, net and a rubber floor */
const playground: Model = {
  lod: [26, 80, 250],
  shadow: 70,
  reach: 1.2,
  build(g) {
    const s = g.L(14, 8, 5);
    g.m('rubber_red').cyl([0, -0.02, 0], 4.3, 0.035, { seg: g.L(40, 22, 12), caps: 't' });
    const tower = (x: number, y: number, roof: string) => {
      for (const a of [-0.65, 0.65])
        for (const b of [-0.65, 0.65]) {
          g.m('hyd_blue').cyl([x + a, 0, b], 0.055, y + 1.75, { seg: s, caps: 't' });
        }
      g.m('steel_dark').box([x, y, 0], [1.4, 0.07, 1.4], 0.01);
      g.m(roof);
      for (const a of [0, 90, 180, 270])
        g.at([x, y + 1.7, 0], a, () =>
          g.flat(
            [
              [0.85, 0, -0.85],
              [-0.85, 0, -0.85],
              [0, 0.72, 0],
            ],
            norm([0, 0.85, -0.72]),
          ),
        );
      g.at([x, y + 1.7, 0], 0, () =>
        g.flat(
          [
            [-0.85, -0.001, -0.85],
            [0.85, -0.001, -0.85],
            [0.85, -0.001, 0.85],
            [-0.85, -0.001, 0.85],
          ],
          [0, -1, 0],
        ),
      );
      g.m('yellow_plastic');
      if (g.mid) g.box([x, y + 0.45, 0.66], [1.2, 0.75, 0.03], 0.01);
    };
    tower(-1.5, 1.25, 'post_red');
    tower(1.4, 1.6, 'green_p');
    g.m('steel_dark').box([-0.05, 1.32, 0], [1.6, 0.05, 0.8]);
    g.m('yellow_plastic');
    for (const z of [-0.42, 0.42]) {
      g.rod([-0.85, 2.05, z], [0.75, 2.35, z], 0.022, { seg: g.L(8, 5, 4) });
      if (g.mid)
        for (const i of range(8))
          g.rod([-0.75 + i * 0.2, 1.33, z], [-0.75 + i * 0.2, 2.06 + i * 0.037, z], 0.011, { seg: 5 });
    }
    const sl = (u: number, v: number): V3 => {
      const t = 1 - v,
        y = 1.62 - 1.42 * (t * t * (3 - 2 * t)) * 0.985,
        w = (0.5 - u) * 0.62,
        e = Math.abs(u - 0.5) * 2;
      return [1.4 + w, y + (e > 0.72 ? (e - 0.72) * 0.75 : 0), -0.7 - t * 2.5];
    };
    g.m('post_red').patch(g.L(8, 6, 4), g.L(14, 8, 4), sl, { two: true, thick: 0.02 });
    g.m('steel_dark').rod([1.4, 0, -2.4], [1.4, 0.55, -2.4], 0.04, { seg: s });
    g.m('cable');
    if (g.mid)
      for (const i of range(6)) {
        g.rod([-2.15, 1.25, -0.6 + i * 0.24], [-3.3, 0.02, -0.75 + i * 0.3], 0.012, { seg: 5 });
        g.rod(
          [-2.15 - i * 0.2, 1.25 - i * 0.215, -0.6 - i * 0.022],
          [-2.15 - i * 0.2, 1.25 - i * 0.215, 0.6 + i * 0.022],
          0.012,
          { seg: 5 },
        );
      }
    g.m('steel_dark');
    for (const i of range(5))
      g.rod([1.15, 0.3 + i * 0.28, 0.72 + (4 - i) * 0.09], [1.65, 0.3 + i * 0.28, 0.72 + (4 - i) * 0.09], 0.018, {
        seg: g.L(8, 5, 3),
      });
    for (const x of [1.13, 1.67]) g.rod([x, 0, 1.18], [x, 1.62, 0.68], 0.025, { seg: g.L(8, 5, 4) });
    g.m('stainless').tube(
      [
        [-1.5, 0, -1.25],
        [-1.5, 2.6, -1.25],
        [-1.5, 2.75, -1.1],
        [-1.5, 2.75, -0.65],
      ],
      0.024,
      { seg: g.L(10, 6, 4) },
    );
    for (const x of [-1.5, 1.4]) g.post(x, 0, 0.9, 3.4);
    g.post(1.4, -1.8, 0.45, 1);
  },
};

// ---- on the water, bow toward -Z, y = 0 is the waterline
const hull = (
  g: Geo,
  L: number,
  B: number,
  top: number,
  low: number,
  fin: () => void,
  o: { bow?: number; stern?: number; fore?: number } = {},
) => {
  const st = (u: number) => u,
    hb = (t: number) =>
      B *
      0.5 *
      Math.min(1, (o.bow ?? 1.9) * Math.max(0, t) ** 0.72 * (1 - 0.42 * t)) *
      (t > 0.8 ? 1 - (t - 0.8) * (o.stern ?? 0.9) : 1),
    sheer = (t: number) => top * (1 + (o.fore ?? 0.42) * (1 - t) ** 2.2),
    side = (sg: number) =>
      g.patch(
        g.L(20, 12, 6),
        g.L(7, 4, 2),
        (u, v) => {
          const t = sg > 0 ? 1 - st(u) : st(u),
            k = v ** 0.62,
            y = low + (sheer(t) - low) * v,
            rake = (1 - v) * 0.09 * L * (1 - t) ** 3;
          return [sg * hb(t) * (0.12 + 0.88 * k), y, -L / 2 + t * L + rake];
        },
        { uv: (u, v) => [u * L, -v * top] },
      );
  fin();
  side(1);
  side(-1);
  const n = g.L(16, 10, 5),
    e = (k: number): V3 => [hb(1) * (0.12 + 0.88 * k ** 0.62), low + (sheer(1) - low) * k, L / 2];
  const ks = range(n).map(i => i / (n - 1));
  g.flat(
    [
      ...ks.map(e),
      ...[...ks].reverse().map(k => {
        const p = e(k);
        return [-p[0], p[1], p[2]] as V3;
      }),
    ],
    [0, 0, 1],
  );
  return { hb, sheer };
};

const boat: Model = {
  variants: [4, 2, 2],
  lod: [40, 130, 600],
  shadow: 110,
  reach: 1.4,
  build(g, v) {
    const L = v === 2 ? 7.2 : 8.6,
      B = v === 2 ? 2.6 : 2.8,
      top = v === 2 ? 0.95 : 0.85,
      { hb, sheer } = hull(g, L, B, top, -0.35, () => g.pal('gelcoat', PAL_ID.hull), {}),
      n = g.L(16, 10, 5),
      deck = (y: number, k: number, z0: number, z1: number, fin: string) => {
        g.m(fin).patch(
          2,
          n,
          (a, b) => {
            const z = z0 + (z1 - z0) * b,
              t = (z + L / 2) / L;
            return [(0.5 - a) * 2 * hb(t) * k, sheer(t) + y, z];
          },
          { uv: (a, b) => [a * B, b * L] },
        );
      };
    g.m('white');
    deck(-0.03, 0.99, L / 2, -L / 2 + 0.03, 'white');
    const z = (t: number) => -L / 2 + t * L;
    g.m('antifoul');
    if (g.mid)
      for (const s of [-1, 1])
        g.tube(
          range(g.L(17, 10, 5)).map(i => {
            const t = 0.02 + (i / (g.L(17, 10, 5) - 1)) * 0.98;
            return [s * (hb(t) + 0.012), sheer(t) - 0.02, z(t)] as V3;
          }),
          0.028,
          { seg: g.L(6, 4, 3) },
        );
    if (v === 2) {
      // runabout with windscreen and outboard
      g.m('white').rbox([0, top + 0.02, z(0.38)], [1.7, 0.32, 2.0], 0.3, 0.05);
      pane(g, [0.75, top + 0.32, z(0.5)], [-0.75, top + 0.32, z(0.5)], 0.42, 'glass_dark');
      g.m('stainless').tube(
        [
          [0.78, top + 0.3, z(0.52)],
          [0.76, top + 0.78, z(0.52)],
          [-0.76, top + 0.78, z(0.52)],
          [-0.78, top + 0.3, z(0.52)],
        ],
        0.018,
        { seg: g.L(8, 5, 4) },
      );
      g.m('dock_dark')
        .box([0.4, top + 0.12, z(0.72)], [0.55, 0.5, 0.5], 0.05)
        .box([-0.4, top + 0.12, z(0.72)], [0.55, 0.5, 0.5], 0.05);
      g.pal('canvas', PAL_ID.umbrella).box([0, top + 1.35, z(0.7)], [1.8, 0.05, 1.7], 0.02);
      g.m('stainless');
      for (const s of [-1, 1])
        for (const t of [0.58, 0.82]) g.rod([s * 0.85, top, z(t)], [s * 0.85, top + 1.33, z(t)], 0.014, { seg: 5 });
      g.m('sig_black').rbox([0, 0.35, L / 2 + 0.16], [0.42, 0.95, 0.5], 0.1, 0.05);
      g.post(0, 0, 1.4, 1.5);
      return;
    }
    g.m('white').at([0, 0, 0], 0, () => {
      const c = (t: number, w: number, y: number): V3[] =>
        rrect(w, 0.4, 0.1, g.L(3, 2, 1)).map(([a, b]) => [a, top + 0.12 + b + y, z(t)] as V3);
      g.loft([c(0.68, 1.55, 0.05), c(0.48, 1.45, 0.03), c(0.3, 0.95, 0.0), c(0.25, 0.7, -0.12)].reverse(), {
        caps: true,
      });
    });
    g.m('glass_dark');
    if (g.mid)
      for (const s of [-1, 1])
        for (const t of [0.42, 0.54]) {
          const x = s * (t < 0.5 ? 0.665 : 0.752);
          g.at([x, top + 0.18, z(t)], s > 0 ? -90 : 90, () => g.panel([0, 0, -0.012], 0.62, 0.14));
        }
    g.m('teak');
    g.box([0, top - 0.02, z(0.84)], [1.35, 0.06, 2.3], 0.02);
    if (g.mid) {
      g.m('dock_dark').box([0, top - 0.06, z(0.84)], [0.7, 0.1, 1.9]);
      g.m('stainless')
        .torus([0, top + 0.55, z(0.9)], 0.4, 0.013, 'z', { ring: g.L(26, 14, 8), seg: 5 })
        .rod([0, top, z(0.9)], [0, top + 0.55, z(0.9)], 0.04, { seg: 7 });
    }
    const mast: V3 = [0, top + 0.15, z(0.42)],
      tip: V3 = [0, 10.6, z(0.43)];
    g.m('alu').rod(mast, tip, 0.062, { r1: 0.042, seg: g.L(12, 7, 4) });
    g.line([0, top, mast[2]], tip, 0.06, 0.042, 'alu');
    const boom: V3 = [0, top + 0.95, z(0.83)];
    g.rod([0, top + 1.0, mast[2]], boom, 0.045, { seg: g.L(10, 6, 4) });
    g.pal('canvas', PAL_ID.umbrella).tube(
      range(7).map((i): V3 => [0, top + 1.12 - i * 0.012, mast[2] + 0.05 + (i / 6) * (boom[2] - mast[2] - 0.2)]),
      [0.17, 0.16, 0.145, 0.13, 0.12, 0.11, 0.09],
      { seg: g.L(12, 7, 4), flat: 0.62 },
    );
    g.m('alu').rod([-0.75, 6.3, mast[2]], [0.75, 6.3, mast[2]], 0.018, { seg: 5 });
    g.m('stainless');
    const w = g.L(0.0035, 0.006, 0.01),
      stay = (a: V3, b: V3) => g.rod(a, b, w, { seg: g.L(4, 3, 3), caps: false });
    if (g.mid) {
      stay([0, sheer(0), z(0.02)], tip);
      stay([0, top, L / 2 - 0.05], tip);
      for (const s of [-1, 1]) {
        stay([s * 1.3, top, mast[2] + 0.1], [s * 0.75, 6.3, mast[2]]);
        stay([s * 0.75, 6.3, mast[2]], tip);
        stay([s * 1.28, top, mast[2] - 0.2], [0, 6.2, mast[2]]);
      }
    }
    if (g.hi) {
      for (const s of [-1, 1]) {
        for (const t of [0.12, 0.3, 0.5, 0.7, 0.9])
          g.rod([s * hb(t) * 0.94, sheer(t), z(t)], [s * hb(t) * 0.94, sheer(t) + 0.6, z(t)], 0.011, { seg: 5 });
        for (const h of [0.35, 0.59])
          g.tube(
            [0.12, 0.3, 0.5, 0.7, 0.9].map((t): V3 => [s * hb(t) * 0.94, sheer(t) + h, z(t)]),
            0.003,
            { seg: 4 },
          );
      }
      g.m('white');
      for (const t of [0.35, 0.6]) g.ball([hb(t) + 0.1, 0.45, z(t)], [0.1, 0.26, 0.1], { seg: 10 });
    }
    if (v === 1) g.pal('canvas', PAL_ID.umbrella).box([0, top + 1.0, z(0.8)], [1.9, 0.05, 1.6], 0.02);
    g.glint(tip, [0, 0, 0], GLINT.AD, 6);
    g.post(0, 0, 1.5, 1.6);
  },
};

/** double-ended island ferry, 36 m: black hull, white decks, big open windows, wheelhouse at each end, one funnel */
const ferry: Model = {
  lod: [120, 400, 1500],
  shadow: 200,
  reach: 2.5,
  build(g) {
    const L = 36,
      B = 9.6,
      hw = (t: number) => (B / 2) * (1 - Math.abs(t) ** 3.4 * 0.72),
      n = g.L(28, 18, 8),
      side = (
        sg: number,
        y0: number,
        y1: number,
        k0: number,
        k1: number,
        l0: number,
        l1: number,
        fin: string,
        uv = 1,
      ) =>
        g.m(fin).patch(
          n,
          1,
          (u, v) => {
            const t = (sg > 0 ? -1 : 1) * (1 - 2 * u),
              l = l0 + (l1 - l0) * v,
              k = k0 + (k1 - k0) * v;
            return [sg * hw(t) * k, y0 + (y1 - y0) * v, -t * (l / 2)];
          },
          { uv: (u, v) => [u * L * uv, -v * (y1 - y0)] },
        ),
      lid = (y: number, k: number, l: number, fin: string, up = 1) =>
        g.m(fin).patch(
          n,
          2,
          (u, v) => {
            const t = 1 - 2 * u;
            return [(v - 0.5) * 2 * hw(t) * k * -up, y, t * (l / 2)];
          },
          { uv: (u, v) => [u * l, v * B] },
        );
    for (const s of [-1, 1]) {
      side(s, -0.7, 1.55, 0.86, 1, L - 2.6, L, 'hull_black');
      side(s, 1.55, 1.8, 1.012, 1.012, L + 0.15, L + 0.15, 'post_red');
      side(s, 1.8, 2.75, 1, 1, L, L, 'white');
      side(s, 2.75, 4.25, 0.965, 0.965, L - 1.2, L - 1.2, 'win_dark');
      side(s, 4.25, 4.75, 1, 1, L, L, 'white');
    }
    lid(1.8, 0.99, L, 'dock_plate');
    lid(4.75, 1, L, 'dock_plate');
    lid(4.25, 0.99, L, 'white', -1);
    const m = g.L(17, 17, 9);
    g.m('white');
    for (const s of [-1, 1])
      for (const i of range(m)) {
        const t = -0.94 + (i * 1.88) / (m - 1);
        g.box([s * hw(t) * 0.985, 3.5, -t * (L / 2)], [0.12, 1.5, 0.22]);
      }
    // upper deck: rail, posts, canopy, cabin with windows
    for (const s of [-1, 1]) {
      for (const y of g.mid ? [5.15, 5.5, 5.85] : [5.85])
        g.m('white').tube(
          range(g.L(21, 13, 7)).map(i => {
            const t = -1 + (2 * i) / (g.L(21, 13, 7) - 1);
            return [s * hw(t) * 0.97, y, -t * (L / 2 - 0.1)] as V3;
          }),
          y > 5.8 ? 0.035 : 0.018,
          { seg: g.L(6, 4, 3) },
        );
      if (g.mid)
        for (const i of range(25)) {
          const t = -0.98 + (i * 1.96) / 24;
          g.rod(
            [s * hw(t) * 0.97, 4.75, -t * (L / 2 - 0.1)],
            [s * hw(t) * 0.97, i % 3 ? 5.85 : 7.4, -t * (L / 2 - 0.1)],
            i % 3 ? 0.014 : 0.045,
            { seg: g.L(6, 4, 3) },
          );
        }
    }
    g.m('white').prism(rrect(7.9, 25, 2, g.L(4, 3, 2)), 7.4, 7.55, { b: 0.03 });
    g.m('white').rbox([0, 4.75, 0], [4.4, 1.0, 14], 0.4, 0.01, { caps: '' });
    g.m('win_dark').rbox([0, 5.75, 0], [4.34, 0.95, 13.94], 0.4, 0, { caps: '' });
    g.m('white').rbox([0, 6.7, 0], [4.4, 0.72, 14], 0.4, 0.01, { caps: '' });
    g.m('steel_dark');
    for (const s of [-1, 1])
      for (const i of range(g.L(9, 9, 0)))
        g.m('wood_paint').box([s * 3.0, 5.0, -5.2 + i * 1.3], [0.9, 0.42, 0.4], 0.01);
    for (const s of [-1, 1])
      g.at([0, 7.55, s * 9.4], s > 0 ? 180 : 0, () => {
        g.m('white').rbox([0, 0, 0], [3.4, 0.95, 2.7], 0.5, 0.01, { caps: '' });
        g.m('win_dark').rbox([0, 0.95, 0], [3.34, 0.85, 2.64], 0.5, 0, { caps: '' });
        g.m('white').rbox([0, 1.8, 0], [3.8, 0.16, 3.1], 0.6, 0.03);
        if (g.mid) for (const i of range(7)) g.box([-1.5 + i * 0.5, 1.37, -1.33], [0.06, 0.85, 0.04]);
        g.m('white').rod([0, 1.95, 0.6], [0, 4.6, 0.6], 0.05, { seg: 6 });
        g.light({ pos: [0, 0.7, -1.7], cd: 90, k: 3600, radius: 14, size: 0.4, on: 'sign' });
      });
    g.at([0, 7.55, 0], 0, () => {
      g.m('sig_black').rbox([0, 0, 0], [1.6, 3.1, 2.3], 0.75, 0.05);
      g.m('post_red').rbox([0, 1.7, 0], [1.63, 0.7, 2.33], 0.76, 0, { caps: '' });
      g.m('steel_dark').cyl([0, 3.1, 0.3], 0.3, 0.5).cyl([0, 3.1, -0.4], 0.22, 0.4);
    });
    g.art('hull', 'white');
    for (const s of [-1, 1])
      for (const z of [-9, 9])
        g.at([0, 2.28, z], s > 0 ? -90 : 90, () => g.panel([0, 0, -hw(Math.abs(z) / 18) - 0.03], 4.4, 0.825));
    g.m('orange');
    if (g.mid)
      for (const s of [-1, 1])
        for (const i of range(4))
          g.at([s * 3.6, 7.9, -4.5 + i * 3], [0, 0, 90], () => g.cyl([0, -0.55, 0], 0.32, 1.1, { seg: g.L(12, 8, 5) }));
    for (const z of [-12, -6, 0, 6, 12]) {
      g.glow(5).box([0, 4.2, z], [3, 0.05, 0.3]);
      for (const s of [-1, 1]) g.light({ pos: [s * 3.2, 4.0, z], cd: 70, k: 3600, radius: 9, size: 0.6, on: 'sign' });
    }
    for (const s of [-1, 1]) for (const z of [-14, -7, 0, 7, 14]) g.glint([s * 4.9, 3.5, z], [s, 0, 0], GLINT.WARM, 60);
    g.line([0, 9.4, 10], [0, 12.2, 10], 0.05, 0.05, 'white').line([0, 9.4, -10], [0, 12.2, -10], 0.05, 0.05, 'white');
    for (const z of [-14, -7, 0, 7, 14]) g.post(0, z, 4.6, 8);
  },
};

export const park: Record<string, Model> = {
  muskoka_chair: muskoka,
  umbrella_beach: beachUmbrella,
  picnic_table: picnic,
  guardrail: rail,
  fence_iron: ironFence,
  fence_wood: woodFence,
  hedge,
  flag_pole: flag,
  statue,
  fountain,
  billboard,
  playground,
  boat,
  ferry,
};
