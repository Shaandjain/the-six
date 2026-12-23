/** What stands on roofs: chimney tops, vents, dishes, air handling, water tanks, masts, billboards. */
import { by, Geo, MID, mix, R1, range, type C, type P3, type V3 } from './geo.ts';
import type { Model } from './house.ts';

type RGB = [number, number, number];

const GALV: RGB = [0.42, 0.43, 0.44],
  CLAY: RGB = [0.5, 0.21, 0.11],
  S = (v: number): C => [v, 0];

/** right half of the maple leaf, in heights of the flag from its middle, tip first */
const LEAF = [
  [0, 0.417],
  [0.069, 0.281],
  [0.088, 0.275],
  [0.156, 0.315],
  [0.114, 0.095],
  [0.137, 0.084],
  [0.225, 0.178],
  [0.247, 0.127],
  [0.262, 0.119],
  [0.375, 0.143],
  [0.336, 0.024],
  [0.343, 0.007],
  [0.388, -0.014],
  [0.192, -0.172],
  [0.187, -0.188],
  [0.212, -0.254],
  [0.033, -0.223],
  [0.009, -0.243],
  [0.019, -0.423],
];

const post = (g: Geo, x: C, z: C, y0: C, y1: C, r = 0.03) =>
  g.box(by(x, -r), by(x, r), y0, y1, by(z, -r), by(z, r), 'tb');

export const roof: Record<string, Model> = {
  /** top of a brick chimney. Origin = corner of the stack, y = 0 its top; size x and z = the stack, y = how far down a
   *  stack of our own goes */
  chimney: {
    size: [0.95, 1, 0.5],
    n: 1,
    far: [60, 170, 420],
    shadow: 120,
    least: 0.9,
    reach: 0.5,
    build(g) {
      g.opt('stack', () => {
        g.m('brick_red', 'paint', 1, 'brick');
        g.box(0, R1, [-1, 0], 0, 0, R1, 'tb');
      });
      g.opt('cap', () => {
        const c = (o: number, a: number, b: number, skip = '') => g.box(-o, [1, o], a, b, -o, [1, o], skip);
        g.m('brick_red', 'paint', 1, 'brick');
        if (g.hi) {
          c(0.03, -0.22, -0.145, '');
          c(0.055, -0.145, -0.07, '');
          c(0.075, -0.07, 0.03, '');
        } else c(0.06, -0.18, 0.03, 't');
        g.m('concrete', 'fixed', [0.3, 0.29, 0.27]);
        const t: P3[] = [
            [0.06, 0.1, 0.06],
            [[1, -0.06], 0.1, 0.06],
            [[1, -0.06], 0.1, [1, -0.06]],
            [0.06, 0.1, [1, -0.06]],
          ],
          b: P3[] = [
            [-0.075, 0.03, -0.075],
            [[1, 0.075], 0.03, -0.075],
            [[1, 0.075], 0.03, [1, 0.075]],
            [-0.075, 0.03, [1, 0.075]],
          ];
        g.poly(t, [0, 1, 0]);
        if (g.mid)
          for (const i of range(4))
            g.poly(
              [b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]],
              (
                [
                  [0, 1, -1],
                  [1, 1, 0],
                  [0, 1, 1],
                  [-1, 1, 0],
                ] as V3[]
              )[i],
            );
      });
      const pot = (x: C, k: number) => {
        g.m('stucco', 'fixed', CLAY.map(v => v * k) as RGB);
        g.lathe(
          x,
          MID,
          g.hi
            ? [
                [0.135, 0.08],
                [0.135, 0.13],
                [0.115, 0.15],
                [0.1, 0.42],
                [0.105, 0.46],
                [0.13, 0.48],
                [0.13, 0.54],
                [0.085, 0.54],
                [0.08, 0.4],
              ]
            : [
                [0.13, 0.08],
                [0.1, 0.42],
                [0.13, 0.5],
                [0.1, 0.54],
                [0, 0.5],
              ],
          g.L(14, 8, 5),
        );
        if (g.hi) {
          g.m('soil', 'fixed', 0.01);
          g.lathe(
            x,
            MID,
            [
              [0.085, 0.4],
              [0, 0.4],
            ],
            8,
          );
        }
      };
      g.opt('pot1', () => pot(MID, 1));
      g.opt('pot2', () => {
        pot([0.27, 0], 1);
        pot([0.73, 0], 0.8);
      });
      g.opt('pot3', () => {
        pot([0.2, 0], 0.85);
        pot(MID, 1);
        pot([0.8, 0], 0.7);
      });
      g.opt('flue', () => {
        g.m('steel', 'fixed', GALV);
        g.lathe(
          MID,
          MID,
          [
            [0.09, 0.08],
            [0.09, 0.62],
          ],
          g.L(12, 8, 5),
        );
        if (g.mid)
          g.lathe(
            MID,
            MID,
            [
              [0.16, 0.66],
              [0.03, 0.78],
              [0, 0.785],
            ],
            g.L(12, 8, 5),
          );
        if (g.hi)
          for (const a of range(3))
            g.rod(
              [by(MID, Math.cos(a * 2.09) * 0.09), 0.6, by(MID, Math.sin(a * 2.09) * 0.09)],
              [by(MID, Math.cos(a * 2.09) * 0.11), 0.69, by(MID, Math.sin(a * 2.09) * 0.11)],
              0.006,
              3,
            );
      });
    },
  },

  /** small roof furniture in metres, origin on the roof */
  bits: {
    size: [1, 1, 1],
    n: 1,
    far: [45, 120, 280],
    shadow: 80,
    ground: true,
    least: 1,
    build(g) {
      const s = g.L(14, 8, 5);
      g.opt('vent', () => {
        g.m('steel', 'fixed', GALV);
        g.box(-0.22, 0.22, 0, 0.16, -0.22, 0.22, 'b');
        g.lathe(
          0,
          0,
          [
            [0.13, 0.16],
            [0.13, 0.36],
          ],
          s,
        );
        g.lathe(
          0,
          0,
          [
            [0.21, 0.32],
            [0.23, 0.38],
            [0.15, 0.45],
            [0, 0.47],
          ],
          s,
        );
      });
      g.opt('stack', () => {
        g.m('metal_dark', 'fixed', [0.16, 0.16, 0.165]);
        g.lathe(
          0,
          0,
          [
            [0.12, 0],
            [0.055, 0.12],
            [0.052, 0.46],
            [0.04, 0.46],
            [0, 0.4],
          ],
          g.L(10, 6, 4),
        );
      });
      g.opt('hatch', () => {
        g.m('metal_panel', 'fixed', 0.5);
        g.box(-0.45, 0.45, 0, 0.32, -0.5, 0.5, 'bt');
        g.m('metal_panel', 'fixed', 0.58);
        g.box(-0.49, 0.49, 0.3, 0.39, -0.54, 0.54);
      });
      g.opt('turbine', () => {
        g.m('steel', 'fixed', GALV);
        g.lathe(
          0,
          0,
          [
            [0.2, 0],
            [0.15, 0.04],
            [0.15, 0.3],
          ],
          s,
        );
        g.lathe(
          0,
          0,
          [
            [0.15, 0.3],
            [0.21, 0.36],
            [0.235, 0.46],
            [0.2, 0.57],
            [0.1, 0.64],
            [0, 0.65],
          ],
          g.L(18, 10, 5),
        );
        if (g.hi)
          for (const i of range(14)) {
            const a = (i / 14) * 6.283,
              c = Math.cos(a),
              d = Math.sin(a),
              e = Math.cos(a + 0.35),
              f = Math.sin(a + 0.35);
            g.poly(
              [
                [c * 0.2, 0.35, d * 0.2],
                [c * 0.255, 0.46, d * 0.255],
                [e * 0.255, 0.47, f * 0.255],
                [e * 0.21, 0.36, f * 0.21],
              ],
              [c, 0.2, d],
            );
          }
      });
      g.opt('gooseneck', () => {
        g.m('steel', 'fixed', GALV);
        g.box(-0.2, 0.2, 0, 0.1, -0.2, 0.2, 'b');
        g.tube(
          range(g.L(8, 5, 3)).map(i => {
            const n = g.L(8, 5, 3) - 1,
              t = i / n,
              a = Math.max(0, (t - 0.3) / 0.7) * Math.PI * 1.05;
            return (t <= 0.3 ? [0, 0.1 + t * 1.6, 0] : [0, 0.58 + Math.sin(a) * 0.17, 0.17 - Math.cos(a) * 0.17]) as P3;
          }),
          0.105,
          g.L(12, 7, 4),
        );
      });
      g.opt('skylight', () => {
        g.m('metal_dark', 'fixed', 0.1);
        g.box(-0.7, 0.7, 0, 0.2, -0.5, 0.5, 'bt');
        g.m('steel', 'fixed', [0.3, 0.34, 0.35], 'glass').bare();
        const y = 0.2,
          t = 0.36;
        g.poly(
          [
            [-0.7, y, 0.5],
            [0.7, y, 0.5],
            [0.5, t, 0],
            [-0.5, t, 0],
          ],
          [0, 1, 1],
          [0, 0, 1, 1],
        );
        g.poly(
          [
            [-0.7, y, -0.5],
            [0.7, y, -0.5],
            [0.5, t, 0],
            [-0.5, t, 0],
          ],
          [0, 1, -1],
          [0, 0, 1, 1],
        );
        for (const k of [-1, 1])
          g.poly(
            [
              [k * 0.7, y, -0.5],
              [k * 0.7, y, 0.5],
              [k * 0.5, t, 0],
            ],
            [k, 1, 0],
            [0, 0, 1],
          );
      });
      g.opt('dish', () => {
        g.m('metal_dark', 'fixed', 0.12);
        g.rod([0, 0, 0], [0, 0.95, 0], 0.03);
        if (g.mid)
          for (const i of range(3))
            g.rod([0, 0.6, 0], [Math.cos(i * 2.09) * 0.45, 0.01, Math.sin(i * 2.09) * 0.45], 0.015, 4);
        g.m('metal_panel', 'fixed', [0.5, 0.5, 0.5]);
        const n: V3 = [0, 0.55, 0.835],
          R = 0.48,
          P = (a: number, k: number): P3 => {
            const x = Math.cos(a) * k * R,
              y = Math.sin(a) * k * R,
              d = 0.3 * R * (k * k - 1);
            return [x, 1.15 + y * n[2] + n[1] * d, 0.12 - y * n[1] + n[2] * d];
          };
        g.both(() =>
          g.sheet(g.L(20, 10, 6), g.L(4, 2, 1), (a, b) => P(a * Math.PI * 2, 0.02 + b * 0.98), n, { closed: true }),
        );
        if (g.mid) {
          g.m('metal_dark', 'fixed', 0.1);
          g.bar([0, 0.8, 0.28], [0, 1.32, 0.52], 0.025, 0.025);
          g.box(-0.035, 0.035, 1.29, 1.36, 0.46, 0.56);
        }
      });
      g.opt('aerial', () => {
        g.m('steel', 'fixed', [0.36, 0.36, 0.37]);
        g.rod([0, 0, 0], [0, 2.7, 0], 0.018, g.L(6, 4, 3));
        g.bar([-0.75, 2.62, 0], [0.75, 2.62, 0], 0.02, 0.02);
        for (const i of range(g.L(9, 6, 3))) {
          const n = g.L(9, 6, 3),
            x = -0.72 + (i / (n - 1)) * 1.44,
            l = 0.75 - 0.42 * (i / (n - 1));
          g.bar([x, 2.62, -l], [x, 2.62, l], 0.011, 0.011);
        }
        if (g.mid)
          for (const i of range(3))
            g.rod([0, 1.7, 0], [Math.cos(i * 2.09) * 0.9, 0, Math.sin(i * 2.09) * 0.9], 0.004, 3);
      });
    },
  },

  /** machines on flat roofs, x y z = size */
  plant: {
    size: [2.6, 1.6, 2],
    n: 3,
    far: [70, 200, 560],
    shadow: 160,
    ground: true,
    least: 0.8,
    build(g) {
      const fan = (x: C, z: C, y: C, r: number) => {
        g.m('metal_panel', 'fixed', 0.36);
        g.lathe(
          x,
          z,
          [
            [r, y],
            [r, by(y, 0.14)],
            [r - 0.03, by(y, 0.14)],
            [r - 0.03, by(y, 0.06)],
          ],
          g.L(20, 12, 7),
        );
        g.m('metal_dark', 'fixed', 1, 'fan').bare();
        const n = g.L(16, 10, 6),
          q = range(n).map(
            i =>
              [
                by(x, Math.cos((i / n) * 6.283) * (r - 0.03)),
                by(y, 0.1),
                by(z, Math.sin((i / n) * 6.283) * (r - 0.03)),
              ] as P3,
          );
        g.poly(
          [...q],
          [0, 1, 0],
          q.map(() => r),
        );
      };
      const louvre = (a: P3, b: P3, c: P3, d: P3, out: V3) => {
        g.m('metal_dark', 'paint', 0.5, 'louvre');
        g.poly([a, b, c, d], out);
      };
      g.opt('unit', () => {
        g.m('metal_dark', 'fixed', 0.14);
        g.box(0.12, [1, -0.12], 0, 0.22, 0.12, [1, -0.12], 'tb');
        g.m('metal_panel', 'paint');
        g.box(0, R1, 0.22, R1, 0, R1, 'b');
        if (!g.mid) return;
        louvre(
          [0.12, 0.34, [1, 0.004]],
          [[0.42, 0], 0.34, [1, 0.004]],
          [
            [0.42, 0],
            [1, -0.14],
            [1, 0.004],
          ],
          [0.12, [1, -0.14], [1, 0.004]],
          [0, 0, 1],
        );
        louvre(
          [[1, 0.004], 0.34, 0.15],
          [[1, 0.004], 0.34, [1, -0.15]],
          [
            [1, 0.004],
            [1, -0.14],
            [1, -0.15],
          ],
          [[1, 0.004], [1, -0.14], 0.15],
          [1, 0, 0],
        );
        g.m('metal_panel', 'paint', 0.86);
        if (g.hi)
          for (const x of [0.48, 0.66, 0.84])
            g.box([x, -0.012], [x, 0.012], 0.24, [1, -0.03], [1, -0.002], [1, 0.012], 'ktb');
        g.box(-0.02, [1, 0.02], [1, -0.05], [1, 0.01], -0.02, [1, 0.02], 'b');
        g.rep(1, 4, () => fan(MID, MID, R1, 0.42));
        if (g.hi) {
          g.m('steel', 'fixed', GALV);
          g.tube(
            [
              [0.3, 0.1, [1, 0.05]],
              [0.3, 0.1, [1, 0.35]],
              [-0.3, 0.1, [1, 0.35]],
            ],
            0.045,
            6,
          );
        }
      });
      g.opt('condenser', () => {
        g.m('metal_dark', 'fixed', 0.12);
        for (const x of [0.08, [1, -0.08]] as C[]) g.box(by(x, -0.04), by(x, 0.04), 0, 0.12, 0, R1, 'tb');
        g.m('metal_panel', 'paint');
        g.box(0, R1, 0.12, R1, 0, R1, 'b');
        if (!g.mid) return;
        for (const [a, b, o] of [
          [
            [0.05, 0.2, [1, 0.003]],
            [[1, -0.05], 0.2, [1, 0.003]],
            [0, 0, 1],
          ],
          [
            [0.05, 0.2, -0.003],
            [[1, -0.05], 0.2, -0.003],
            [0, 0, -1],
          ],
          [
            [[1, 0.003], 0.2, 0.05],
            [[1, 0.003], 0.2, [1, -0.05]],
            [1, 0, 0],
          ],
          [
            [-0.003, 0.2, 0.05],
            [-0.003, 0.2, [1, -0.05]],
            [-1, 0, 0],
          ],
        ] as [P3, P3, V3][])
          louvre(a, b, [b[0], [1, -0.1], b[2]], [a[0], [1, -0.1], a[2]], o);
        fan(MID, MID, R1, 0.32);
      });
      g.opt('tower', () => {
        g.m('metal_dark', 'fixed', 0.13);
        for (const x of [0, 1]) for (const z of [0, 1]) post(g, [x, x ? -0.1 : 0.1], [z, z ? -0.1 : 0.1], 0, 0.6, 0.06);
        g.m('metal_panel', 'paint');
        g.box(0, R1, 0.6, [0.8, 0], 0, R1, '');
        if (g.mid) {
          louvre(
            [0.1, 0.75, [1, 0.01]],
            [[1, -0.1], 0.75, [1, 0.01]],
            [
              [1, -0.1],
              [0.5, 0],
              [1, 0.01],
            ],
            [0.1, [0.5, 0], [1, 0.01]],
            [0, 0, 1],
          );
          louvre(
            [0.1, 0.75, -0.01],
            [[1, -0.1], 0.75, -0.01],
            [[1, -0.1], [0.5, 0], -0.01],
            [0.1, [0.5, 0], -0.01],
            [0, 0, -1],
          );
        }
        g.m('metal_panel', 'paint', 0.9);
        const s = g.L(24, 14, 8),
          n = 2;
        for (const i of range(n)) {
          const x: C = [(i + 0.5) / n, 0];
          g.lathe(
            x,
            MID,
            [
              [0.95, [0.8, 0]],
              [0.86, [0.88, 0]],
              [0.92, R1],
              [0.86, R1],
              [0.8, [0.9, 0]],
            ],
            s,
          );
          g.m('metal_dark', 'fixed', 1, 'fan').bare();
          const q = range(s).map(
            k => [by(x, Math.cos((k / s) * 6.283) * 0.86), [0.93, 0], by(MID, Math.sin((k / s) * 6.283) * 0.86)] as P3,
          );
          g.poly(
            q,
            [0, 1, 0],
            q.map(() => 0.86),
          );
          g.m('metal_panel', 'paint', 0.9);
        }
      });
      g.opt('fan', () => {
        const s = g.L(18, 10, 6);
        g.m('steel', 'fixed', GALV);
        g.box(by(MID, -0.33), by(MID, 0.33), 0, 0.26, by(MID, -0.33), by(MID, 0.33), 'b');
        g.lathe(
          MID,
          MID,
          [
            [0.24, 0.26],
            [0.24, 0.44],
            [0.4, 0.46],
            [0.43, 0.6],
            [0.36, 0.74],
            [0.2, 0.8],
            [0, 0.82],
          ],
          s,
        );
        g.lathe(
          MID,
          MID,
          [
            [0.4, 0.46],
            [0, 0.47],
          ],
          s,
        );
      });
      g.opt('duct', () => {
        g.m('steel', 'fixed', GALV);
        g.box(0, R1, 0.35, R1, 0, R1, '');
        if (g.hi) g.rep(1, 12, () => g.box([0.5, -0.02], [0.5, 0.02], 0.33, [1, 0.02], -0.02, [1, 0.02], ''));
        g.box([1, -0.02], [1, 0.42], 0, [1, 0.02], -0.02, [1, 0.02], 'b');
        g.m('metal_dark', 'fixed', 0.12);
        if (g.mid)
          for (const x of [0.1, 0.5, 0.88])
            for (const z of [0.04, [1, -0.04]] as C[]) post(g, [x, 0], z, 0, 0.35, 0.025);
      });
      g.opt('screen', () => {
        g.m('metal_panel', 'paint');
        for (const [a, b, out] of [
          [
            [0, 0, R1],
            [R1, 0, R1],
            [0, 0, 1],
          ],
          [
            [R1, 0, 0],
            [0, 0, 0],
            [0, 0, -1],
          ],
          [
            [R1, 0, R1],
            [R1, 0, 0],
            [1, 0, 0],
          ],
          [
            [0, 0, 0],
            [0, 0, R1],
            [-1, 0, 0],
          ],
        ] as [P3, P3, V3][]) {
          g.both(() => {
            g.m('metal_panel', 'paint', 1, 'louvre');
            g.poly(
              [
                [a[0], 0.3, a[2]],
                [b[0], 0.3, b[2]],
                [b[0], R1, b[2]],
                [a[0], R1, a[2]],
              ],
              out,
            );
          });
          g.m('metal_dark', 'paint', 0.7);
          if (g.mid) for (const t of [0, 0.25, 0.5, 0.75]) post(g, mix(a[0], b[0], t), mix(a[2], b[2], t), 0, R1, 0.04);
        }
      });
    },
  },

  /** timber water tank on steel legs; x = z = diameter, y = total height, N hoops */
  tank: {
    size: [3, 6, 3],
    n: 7,
    far: [90, 260, 600],
    shadow: 260,
    ground: true,
    least: 3,
    build(g) {
      g.opt('barrel', () => {
        const s = g.L(28, 16, 9),
          a: C = [0.42, 0],
          b: C = [0.84, 0],
          q = (k: number, t: number, y: C): P3 => [
            [0.5 + 0.5 * k * Math.cos(t), 0],
            y,
            [0.5 + 0.5 * k * Math.sin(t), 0],
          ],
          ring = (k: number, y0: C, y1: C, k1 = k, up = 0) =>
            g.sheet(
              s,
              1,
              (u, v) => q(k + (k1 - k) * v, u * 6.2832, v ? y1 : y0),
              u => [Math.cos(u * 6.2832), up, Math.sin(u * 6.2832)],
              { closed: true, axis: 2 },
            );
        g.m('wood', 'fixed', [0.2, 0.155, 0.12], g.hi ? 'none' : 'planks');
        if (g.hi)
          for (const i of range(s)) {
            const t0 = (i / s) * 6.2832,
              t1 = ((i + 0.94) / s) * 6.2832;
            g.poly([q(0.98, t0, a), q(0.98, t1, a), q(0.94, t1, b), q(0.94, t0, b)], [Math.cos(t0), 0, Math.sin(t0)]);
          }
        else ring(0.98, a, b, 0.94);
        g.m('wood', 'fixed', [0.13, 0.1, 0.08]);
        g.poly(
          range(s).map(i => q(0.98, (i / s) * 6.2832, a)),
          [0, -1, 0],
        );
        g.m('metal_dark', 'fixed', [0.09, 0.075, 0.07]);
        if (g.mid)
          for (const i of range(7)) {
            const y = mix(a, b, 0.05 + (i / 6) ** 1.25 * 0.9),
              k = 0.99 - 0.035 * (i / 6);
            ring(k, by(y, -0.02), by(y, 0.02));
          }
        g.m('roof_membrane', 'fixed', [0.07, 0.07, 0.075]);
        ring(1.02, b, [0.99, 0], 0.03, 0.7);
        g.m('metal_dark', 'fixed', [0.07, 0.06, 0.055]);
        const L: [number, number][] = [
          [0.18, 0.18],
          [0.82, 0.18],
          [0.82, 0.82],
          [0.18, 0.82],
        ];
        L.forEach(([x, z], i) => {
          post(g, [x, 0], [z, 0], 0, [0.4, 0], 0.07);
          const [x1, z1] = L[(i + 1) % 4];
          g.bar(
            [
              [x, 0],
              [0.38, 0],
              [z, 0],
            ],
            [
              [x1, 0],
              [0.38, 0],
              [z1, 0],
            ],
            0.1,
            0.16,
          );
          if (g.mid) {
            g.bar(
              [
                [x, 0],
                [0.03, 0],
                [z, 0],
              ],
              [
                [x1, 0],
                [0.36, 0],
                [z1, 0],
              ],
              0.03,
              0.03,
            );
            g.bar(
              [
                [x, 0],
                [0.36, 0],
                [z, 0],
              ],
              [
                [x1, 0],
                [0.03, 0],
                [z1, 0],
              ],
              0.03,
              0.03,
            );
          }
        });
        if (g.hi)
          for (const i of range(5))
            g.box([0.08 + i * 0.21, -0.05], [0.08 + i * 0.21, 0.05], [0.4, 0], [0.42, 0], S(0.04), S(0.96), '');
        if (g.hi) {
          for (const x of [-0.2, 0.2]) g.box([0.5, x - 0.015], [0.5, x + 0.015], 0, b, [1, 0.1], [1, 0.13], 'tb');
          for (const i of range(16))
            g.box(
              [0.5, -0.2],
              [0.5, 0.2],
              [0.03 + i * 0.052, -0.012],
              [0.03 + i * 0.052, 0.012],
              [1, 0.1],
              [1, 0.125],
              'lr',
            );
        }
      });
    },
  },

  /** antennas and poles, y = height. lattice: N bays, x = z = width */
  mast: {
    size: [0.5, 8, 0.5],
    n: 12,
    far: [120, 350, 900],
    shadow: 160,
    ground: true,
    least: 3,
    build(g) {
      g.opt('lattice', () => {
        g.m('metal_dark', 'paint');
        const P = [
          [0, 0],
          [1, 0],
          [0.5, 0.866],
        ] as const;
        for (const [x, z] of P) g.box([x, -0.025], [x, 0.025], 0, R1, [z, -0.025], [z, 0.025], 'tb');
        if (g.mid)
          g.rep(2, 24, () =>
            P.forEach(([x, z], i) => {
              const [a, b] = P[(i + 1) % 3];
              g.bar([[x, 0], 0, [z, 0]], [[a, 0], R1, [b, 0]], 0.018, 0.018);
              if (g.hi) g.bar([[x, 0], 0, [z, 0]], [[a, 0], 0, [b, 0]], 0.018, 0.018);
            }),
          );
      });
      g.opt('whip', () => {
        g.m('metal_dark', 'fixed', 0.4);
        g.lathe(
          MID,
          MID,
          [
            [0.035, 0],
            [0.03, [0.5, 0]],
            [0.012, R1],
          ],
          g.L(8, 5, 3),
        );
      });
      g.opt('cell', () => {
        g.m('metal_dark', 'fixed', 0.3);
        g.lathe(
          MID,
          MID,
          [
            [0.05, 0],
            [0.05, [1, 0.1]],
          ],
          g.L(8, 5, 4),
        );
        for (const i of range(3)) {
          const a = i * 2.094,
            c = Math.cos(a),
            d = Math.sin(a),
            P = (u: number, y: C, w: number): P3 => [by(MID, c * u - d * w), y, by(MID, d * u + c * w)],
            q = (u: number, w: number, s: number): P3 => P(u, s ? [1, 0] : [1, -1.9], w);
          g.m('metal_panel', 'fixed', 0.62);
          const f = (e: [number, number], h: [number, number], o: V3) =>
            g.poly([q(e[0], e[1], 0), q(h[0], h[1], 0), q(h[0], h[1], 1), q(e[0], e[1], 1)], o);
          f([0.52, -0.15], [0.52, 0.15], [c, 0, d]);
          f([0.4, 0.15], [0.4, -0.15], [-c, 0, -d]);
          f([0.4, -0.15], [0.52, -0.15], [d, 0, -c]);
          f([0.52, 0.15], [0.4, 0.15], [-d, 0, c]);
          if (g.mid) {
            g.poly([q(0.4, -0.15, 1), q(0.52, -0.15, 1), q(0.52, 0.15, 1), q(0.4, 0.15, 1)], [0, 1, 0]);
            g.m('metal_dark', 'fixed', 0.25);
            for (const y of [-0.35, -1.55]) g.bar([MID, [1, y], MID], P(0.4, [1, y], 0), 0.03, 0.03);
          }
        }
      });
      g.opt('flag', () => {
        g.m('metal_panel', 'fixed', 0.62);
        g.lathe(
          MID,
          MID,
          [
            [0.05, 0],
            [0.028, R1],
          ],
          g.L(10, 6, 4),
        );
        if (g.mid) g.ball([MID, [1, 0.06], MID], 0.07);
        const H = 0.95,
          RED: RGB = [0.62, 0.01, 0.02],
          at = (x: number, y: number, d: number): P3 => [
            [0.5, 0.04 + x],
            [1, y],
            [0.5, 0.05 * Math.sin(x * 3.7) * x + d],
          ];
        g.both(() =>
          g.sway(() => {
            for (const [x0, x1, c] of [
              [0, 0.5, RED],
              [0.5, 1.5, [0.78, 0.78, 0.78]],
              [1.5, 2, RED],
            ] as [number, number, RGB][]) {
              g.m('stucco', 'fixed', c).bare();
              const w = (u: number) => (x0 + (x1 - x0) * u) * H;
              g.sheet(g.L(6, 3, 1), 1, (u, v) => at(w(u), -0.05 - H * v, 0), [0, 0, 1], {
                aux: u => w(u) * 1.4,
                axis: 3,
              });
            }
            if (!g.mid) return;
            g.m('stucco', 'fixed', RED).bare();
            const half = LEAF.filter((_, i) => g.hi || i % 2 === 0),
              leaf = [
                ...half,
                ...half
                  .slice(1)
                  .reverse()
                  .map(([x, y]) => [-x, y]),
              ];
            for (const d of [0.009, -0.009])
              g.poly(
                leaf.map(([x, y]) => at((1 + x) * H, -0.05 - H * (0.5 - y), d)),
                [0, 0, d],
                leaf.map(([x]) => (1 + x) * H * 1.4),
              );
          }),
        );
      });
      g.opt('light', () => {
        g.m('metal_dark', 'fixed', 0.2);
        g.rod([MID, 0, MID], [MID, 0.5, MID], 0.025);
        g.m('metal_dark', 'fixed', [1, 0.03, 0.015], 'lamp').bare();
        g.lathe(
          MID,
          MID,
          [
            [0.07, 0.5],
            [0.09, 0.56],
            [0.09, 0.68],
            [0.05, 0.74],
            [0, 0.75],
          ],
          g.L(10, 6, 5),
        );
      });
    },
  },

  /** billboard on a roof or wall. y = 0 lower edge of the panel, size x y = panel; the text is a KitSign record. N
   *  lamps */
  board: {
    size: [9, 4, 0.4],
    n: 4,
    far: [120, 350, 900],
    shadow: 260,
    least: 3,
    build(g) {
      g.opt('frame', () => {
        g.m('metal_dark', 'fixed', 0.09);
        g.box(0, R1, 0, R1, -0.12, 0.1, '');
        g.m('stucco', 'fixed', 1, 'sign').bare();
        g.poly(
          [
            [0.12, 0.12, 0.104],
            [[1, -0.12], 0.12, 0.104],
            [[1, -0.12], [1, -0.12], 0.104],
            [0.12, [1, -0.12], 0.104],
          ],
          [0, 0, 1],
          [1, 1, 1, 1],
        );
        if (!g.mid) return;
        g.m('wood', 'fixed', [0.24, 0.22, 0.2]);
        g.box(-0.1, [1, 0.1], -0.28, -0.22, 0.1, 0.8, '');
        g.m('metal_dark', 'fixed', 0.09);
        g.rep(1, 12, () => {
          g.bar([MID, -0.24, 0.8], [MID, -0.8, -0.05], 0.05, 0.05);
          g.box([0.5, -0.02], [0.5, 0.02], -0.22, 0.75, 0.76, 0.8, 'tb');
        });
        g.box(-0.1, [1, 0.1], 0.72, 0.75, 0.76, 0.8, '');
        if (g.hi) g.box(-0.1, [1, 0.1], 0.3, 0.33, 0.77, 0.79, '');
      });
      g.opt('post', () => {
        g.m('metal_dark', 'fixed', 0.09);
        g.rep(1, 12, () => {
          g.box([0.5, -0.09], [0.5, 0.09], -2.6, [1, -0.1], -0.32, -0.12, 't');
          if (!g.mid) return;
          g.bar([MID, [0.8, 0], -0.2], [MID, -2.55, -2.6], 0.09, 0.09);
          g.bar([MID, -1.2, -0.2], [MID, -2.55, -2.6], 0.06, 0.06);
        });
        if (g.mid) for (const y of [-0.9, -2]) g.box(0, R1, y, y + 0.07, -0.3, -0.24);
      });
      g.opt('lamps', () => {
        if (!g.mid) return;
        g.rep(1, 12, () => {
          g.m('metal_dark', 'fixed', 0.06);
          g.tube(
            [
              [MID, 0.05, 0.1],
              [MID, -0.12, 0.9],
              [MID, -0.12, 1.5],
            ],
            0.022,
            g.L(6, 4, 3),
          );
          g.box([0.5, -0.28], [0.5, 0.28], -0.2, -0.04, 1.42, 1.68, '');
          g.m('metal_dark', 'fixed', [1, 0.93, 0.8], 'lamp').bare();
          g.poly(
            [
              [[0.5, -0.24], -0.035, 1.46],
              [[0.5, 0.24], -0.035, 1.46],
              [[0.5, 0.24], -0.035, 1.62],
              [[0.5, -0.24], -0.035, 1.62],
            ],
            [0, 1, 0],
          );
        });
      });
    },
  },
};
