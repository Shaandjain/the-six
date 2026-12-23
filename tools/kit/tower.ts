/** Balconies with what people keep on them, entrance canopies, loading docks and scaffolding. */
import { by, Geo, MID, mix, R1, range, type C, type P3, type V3 } from './geo.ts';
import type { Model } from './house.ts';

type RGB = [number, number, number];

const GALV: RGB = [0.42, 0.43, 0.44],
  GUARD = 1.07;

const pole = (g: Geo, x: C, z: C, y0: C, y1: C, r: number, skip = 'tb') =>
  g.box(by(x, -r), by(x, r), y0, y1, by(z, -r), by(z, r), skip);

/** ring of thin tube in the plane x = const */
const wheel = (g: Geo, x: number, y: number, z: number, r: number, t: number, n: number) =>
  g.tube(
    range(n).map(i => [x, y + Math.sin((i / n) * 6.2832) * r, z + Math.cos((i / n) * 6.2832) * r] as P3),
    t,
    g.L(5, 3, 3),
    true,
  );

const disc = (g: Geo, x: C, y: C, z: C, r: number, up = -1) => {
  const n = g.L(12, 7, 4);
  g.poly(
    range(n).map(i => [by(x, Math.cos((i / n) * 6.2832) * r), y, by(z, Math.sin((i / n) * 6.2832) * r)] as P3),
    [0, up, 0],
  );
};

export const tower: Record<string, Model> = {
  /** One balcony. Origin at the wall, y = 0 on its floor; x = width, y = slab thickness, z = depth, N = panels of the
   *  front. The guard is 1.07 high everywhere; its sheets carry the FX `guard`: the shader makes them glass, frosted
   *  glass, pickets or a solid panel after the option of the instance. */
  balcony: {
    size: [3.2, 0.2, 1.6],
    n: 3,
    far: [38, 130, 430],
    shadow: 220,
    wall: true,
    reach: 1.3,
    least: 2.4,
    build(g) {
      const top = GUARD - 0.045,
        z: C = [1, -0.045];
      g.m('concrete', 'trim');
      g.box(0, R1, [-1, 0], 0, 0, R1, 'kb');
      g.m('concrete', 'trim', 1, 'soffit');
      g.poly(
        [
          [0, [-1, 0], 0],
          [R1, [-1, 0], 0],
          [R1, [-1, 0], R1],
          [0, [-1, 0], R1],
        ],
        [0, -1, 0],
      );
      if (g.hi) {
        g.m('metal_dark', 'fixed', 0.09);
        g.box(0.02, [1, -0.02], [-1, -0.004], [-1, 0], [1, -0.06], [1, -0.04], 'tlr');
      }
      g.m('steel', 'paint', 1, 'guard').bare();
      g.poly(
        [
          [0.02, 0.06, z],
          [[1, -0.02], 0.06, z],
          [[1, -0.02], top, z],
          [0.02, top, z],
        ],
        [0, 0, 1],
        [0, 1, 1, 0],
      );
      if (g.mid) {
        g.m('metal_dark', 'paint');
        g.box(0.02, [1, -0.02], top, GUARD, [1, -0.072], [1, -0.02], g.hi ? '' : 'klr');
        if (g.hi) {
          g.box(0.02, [1, -0.02], 0.05, 0.09, [1, -0.06], [1, -0.03], 'lr');
          g.rep(1, 14, () => pole(g, [1, 0], [1, -0.055], 0, top, 0.02));
          pole(g, 0.02, [1, -0.055], 0, top, 0.02);
        }
      }
      for (const [name, x] of [
        ['left', 0.03],
        ['right', [1, -0.03]],
      ] as [string, C][])
        g.opt(name, () => {
          if (g.mid) {
            g.m('metal_dark', 'paint');
            g.box(by(x, -0.025), by(x, 0.025), top, GUARD, 0, [1, -0.072], g.hi ? 'kf' : 'kfb');
            if (g.hi) g.box(by(x, -0.014), by(x, 0.014), 0.05, 0.09, 0, [1, -0.06], 'kf');
          }
          g.m('steel', 'paint', 1, 'guard').bare();
          g.poly(
            [
              [x, 0.06, 0],
              [x, 0.06, z],
              [x, top, z],
              [x, top, 0],
            ],
            [1, 0, 0],
            [0, 1, 1, 0],
          );
        });
      g.opt('solid', () => {
        g.m('concrete', 'paint');
        g.box(0, R1, 0, 0.94, [1, -0.1], [1, 0.02], g.mid ? 'b' : 'kb');
        if (g.hi) {
          g.m('metal_dark', 'fixed', 0.05);
          g.rep(1, 14, () => g.box([1, -0.006], [1, 0.006], 0, 0.94, [1, 0.018], [1, 0.0215], 'ktb'));
        }
      });
      // frosted screen to the neighbour, on the right-hand end
      g.opt('screen', () => {
        g.m('metal_dark', 'paint');
        if (g.mid) {
          pole(g, R1, [1, -0.14], 0, 2, 0.025);
          g.box([1, -0.02], [1, 0.02], 1.95, 2, 0, [1, -0.14], 'k');
        }
        g.m('steel', 'fixed', [0.42, 0.5, 0.5]).bare();
        g.both(() =>
          g.poly(
            [
              [R1, 0.1, 0.02],
              [R1, 0.1, [1, -0.16]],
              [R1, 1.95, [1, -0.16]],
              [R1, 1.95, 0.02],
            ],
            [1, 0, 0],
          ),
        );
      });
      g.opt('lamp', () => {
        if (g.mid) {
          g.m('metal_dark', 'fixed', [1, 0.86, 0.66], 'soffit').bare();
          const n = g.L(12, 7, 4);
          g.poly(
            range(n).map(
              i =>
                [
                  [0.5, Math.cos((i / n) * 6.2832) * 0.11],
                  [-1, -0.012],
                  [0.4, Math.sin((i / n) * 6.2832) * 0.11],
                ] as P3,
            ),
            [0, -1, 0],
            range(n).map(() => 2),
          );
        }
      });
    },
  },

  /** things on balconies, porches and patios; metres, origin on the floor, front toward +z */
  stuff: {
    size: [1, 1, 1],
    n: 1,
    far: [22, 70, 130],
    shadow: 28,
    ground: true,
    least: 1,
    build(g) {
      g.opt('chair', () => {
        g.m('metal_dark', 'paint');
        const w = 0.25;
        for (const x of [-w, w]) {
          g.tube(
            [
              [x, 0, 0.24],
              [x, 0.4, 0.22],
              [x, 0.42, -0.2],
              [x, 0.86, -0.3],
            ],
            0.013,
            g.L(6, 4, 3),
          );
          if (g.mid)
            g.tube(
              [
                [x, 0, -0.27],
                [x, 0.4, -0.2],
              ],
              0.013,
              g.L(6, 4, 3),
            );
          if (g.hi)
            g.tube(
              [
                [x, 0.4, 0.22],
                [x, 0.62, 0.2],
                [x, 0.63, -0.24],
              ],
              0.012,
              5,
            );
        }
        g.m('wood', 'paint');
        if (g.hi) {
          for (const i of range(5)) g.box(-w, w, 0.42, 0.438, -0.19 + i * 0.085, -0.12 + i * 0.085);
          for (const i of range(4)) {
            const y = 0.5 + i * 0.09,
              z = -0.215 - i * 0.02;
            g.poly(
              [
                [-w, y, z + 0.012],
                [w, y, z + 0.012],
                [w, y + 0.07, z - 0.004],
                [-w, y + 0.07, z - 0.004],
              ],
              [0, 0, 1],
            );
            g.poly(
              [
                [-w, y, z],
                [w, y, z],
                [w, y + 0.07, z - 0.016],
                [-w, y + 0.07, z - 0.016],
              ],
              [0, 0, -1],
            );
          }
        } else {
          g.box(-w, w, 0.41, 0.44, -0.2, 0.22);
          g.both(() =>
            g.poly(
              [
                [-w, 0.5, -0.21],
                [w, 0.5, -0.21],
                [w, 0.84, -0.29],
                [-w, 0.84, -0.29],
              ],
              [0, 0, 1],
            ),
          );
        }
      });
      g.opt('table', () => {
        g.m('metal_dark', 'paint');
        g.lathe(
          0,
          0,
          [
            [0.31, 0.7],
            [0.32, 0.71],
            [0.32, 0.728],
            [0, 0.73],
          ],
          g.L(20, 10, 6),
        );
        if (g.mid)
          g.lathe(
            0,
            0,
            [
              [0.31, 0.7],
              [0, 0.699],
            ],
            g.L(20, 10, 6),
          );
        g.lathe(
          0,
          0,
          [
            [0.2, 0],
            [0.19, 0.02],
            [0.03, 0.05],
            [0.025, 0.7],
          ],
          g.L(10, 6, 4),
        );
      });
      g.opt('plant', () => {
        g.m('stucco', 'fixed', [0.5, 0.21, 0.11]);
        g.lathe(
          0,
          0,
          g.hi
            ? [
                [0.12, 0],
                [0.165, 0.25],
                [0.185, 0.25],
                [0.185, 0.31],
                [0.16, 0.31],
                [0.155, 0.27],
              ]
            : [
                [0.12, 0],
                [0.18, 0.31],
              ],
          g.L(14, 8, 5),
        );
        if (g.mid) {
          g.m('soil', 'fixed', 0.03);
          disc(g, 0, 0.285, 0, 0.155, 1);
        }
        g.m('wood', 'fixed', [0.07, 0.13, 0.035], 'leaf').bare();
        const n = g.L(34, 18, 8);
        for (const i of range(n)) {
          const a = i * 2.4,
            up = 0.35 + 0.75 * ((i * 0.618) % 1),
            l = 0.16 + 0.1 * ((i * 0.37) % 1),
            r = 0.03 + 0.17 * ((i * 0.73) % 1),
            c = Math.cos(a),
            s = Math.sin(a),
            w = g.L(0.04, 0.055, 0.1),
            y = 0.28 + up * 0.55;
          g.tint([0.05 + 0.05 * ((i * 0.29) % 1), 0.11 + 0.07 * ((i * 0.51) % 1), 0.03]);
          g.poly(
            [
              [c * r, y, s * r],
              [c * (r + l * 0.5) - s * w, y + l * 0.45, s * (r + l * 0.5) + c * w],
              [c * (r + l), y + l * 0.3, s * (r + l)],
              [c * (r + l * 0.5) + s * w, y + l * 0.45, s * (r + l * 0.5) - c * w],
            ],
            [0, 1, 0],
          );
        }
      });
      g.opt('bike', () => {
        const R = 0.34,
          b = 0.52,
          n = g.L(22, 12, 8),
          F = (z: number, y: number): P3 => [0, y, z];
        g.m('metal_dark', 'fixed', 0.02);
        for (const z of [-b, b]) {
          wheel(g, 0, R, z, R - 0.015, 0.017, n);
          if (g.hi)
            for (const i of range(9)) {
              const a = i * 0.698;
              g.rod(
                [0, R + Math.sin(a) * 0.02, z + Math.cos(a) * 0.02],
                [0, R + Math.sin(a) * (R - 0.03), z + Math.cos(a) * (R - 0.03)],
                0.0022,
                3,
              );
            }
        }
        g.m('metal_dark', 'paint');
        const t = 0.016,
          s = g.L(6, 4, 3);
        g.tube([F(-b, R), F(-0.1, 0.3), F(0.36, 0.78), F(-0.2, 0.82), F(-0.1, 0.3)], t, s);
        g.tube([F(-b, R), F(-0.2, 0.82)], t * 0.7, s);
        g.tube([F(b, R), F(0.34, 0.9)], t, s);
        if (g.mid) {
          g.m('metal_dark', 'fixed', 0.03);
          g.tube(
            [
              [-0.27, 1, 0.24],
              [-0.2, 0.99, 0.35],
              [0.2, 0.99, 0.35],
              [0.27, 1, 0.24],
            ],
            0.012,
            s,
          );
          g.box(-0.06, 0.06, 0.9, 0.95, -0.34, -0.12);
          g.rod(F(-0.2, 0.82), F(-0.23, 0.92), 0.012);
          g.rod([-0.12, 0.2, -0.05], [0.12, 0.4, -0.15], 0.01, 4);
        }
      });
      g.opt('bbq', () => {
        g.m('metal_dark', 'fixed', 0.04);
        for (const x of [-0.28, 0.28]) for (const z of [-0.18, 0.18]) pole(g, x, z, 0, 0.72, 0.016);
        if (g.mid) g.box(-0.29, 0.29, 0.14, 0.17, -0.19, 0.19);
        g.box(-0.3, 0.3, 0.68, 0.84, -0.23, 0.23);
        g.m('metal_dark', 'fixed', [0.035, 0.035, 0.037]);
        g.sweep(
          0,
          range(g.L(9, 5, 4)).map(i => {
            const a = (i / (g.L(9, 5, 4) - 1)) * Math.PI;
            return [Math.cos(a) * 0.23, 0.84 + Math.sin(a) * 0.23] as [number, number];
          }),
          -0.3,
          0.3,
          { crease: 40 },
        );
        if (!g.mid) return;
        g.m('steel', 'fixed', 0.5);
        for (const x of [-0.5, 0.31]) g.box(x, x + 0.19, 0.8, 0.825, -0.2, 0.2);
        if (g.hi) {
          g.rod([-0.2, 0.93, 0.27], [0.2, 0.93, 0.27], 0.011);
          for (const x of [-0.2, -0.07, 0.07, 0.2]) g.box(x - 0.018, x + 0.018, 0.74, 0.776, 0.23, 0.255);
        }
      });
      g.opt('box', () => {
        g.m('metal_panel', 'paint');
        g.box(-0.6, 0.6, 0.03, 0.55, -0.28, 0.28, 'tb');
        g.box(-0.62, 0.62, 0.55, 0.62, -0.3, 0.3);
        if (g.hi) for (const y of [0.16, 0.29, 0.42]) g.box(-0.602, 0.602, y, y + 0.012, 0.279, 0.286, 'kb');
      });
      g.opt('bin', () => {
        g.m('metal_panel', 'paint');
        const a = 0.25,
          b = 0.3,
          h = 0.98;
        for (const [x, z] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const c = (r: number, y: number, s: number): P3 => (x ? [x * r, y, s * r * 1.15] : [s * r, y, z * r * 1.15]);
          g.poly([c(a, 0.06, -1), c(a, 0.06, 1), c(b, h, 1), c(b, h, -1)], [x, 0, z]);
        }
        g.box(-b - 0.02, b + 0.02, h, h + 0.05, -b * 1.15 - 0.03, b * 1.15 + 0.05);
        if (g.hi) {
          g.box(-b + 0.03, b - 0.03, h + 0.05, h + 0.075, -b * 1.15 + 0.03, b * 1.15 - 0.03, 'b');
          g.m('metal_dark', 'fixed', 0.02);
          g.rod([-0.2, h, -b * 1.15 - 0.07], [0.2, h, -b * 1.15 - 0.07], 0.014);
        }
        g.m('metal_dark', 'fixed', 0.02);
        if (g.mid)
          for (const x of [-0.22, 0.2])
            g.sweep(
              0,
              range(g.L(12, 7, 5)).map(i => {
                const n = g.L(12, 7, 5),
                  t = (i / n) * 6.2832;
                return [-0.27 + Math.cos(t) * 0.13, 0.13 + Math.sin(t) * 0.13] as [number, number];
              }),
              x,
              x + 0.04,
              { crease: 50 },
            );
      });
      // cloth over the guard: hangs on the outside, origin on the floor below the top rail
      g.opt('towel', () => {
        g.m('stucco', 'paint').bare();
        g.both(() =>
          g.sway(() => {
            const w = 0.42;
            g.sheet(
              g.L(6, 3, 2),
              g.L(8, 4, 2),
              (u, v) => {
                const t = v * 1.3,
                  y = t < 0.35 ? GUARD - 0.35 + t : t < 0.45 ? GUARD + 0.012 : GUARD - (t - 0.45),
                  z = t < 0.35 ? -0.06 : t < 0.45 ? -0.05 + (t - 0.35) * 0.9 : 0.045;
                return [(u - 0.5) * 2 * w, y, z + 0.012 * Math.sin(u * 9) * (t < 0.35 || t > 0.45 ? 1 : 0)];
              },
              (_, v) => (v < 0.3 ? [0, 0, -1] : [0, 0.2, 1]),
              { aux: (_, v) => Math.max(0, v - 0.4) * 0.5 },
            );
          }),
        );
      });
    },
  },

  /** entrance canopy, origin at the wall; y = 0 is its underside, x = width, z = depth, y = height of the underside
   *  above the pavement (for the posts). N = lamps or glass bays */
  canopy: {
    size: [5, 3.2, 2.4],
    n: 3,
    far: [50, 160, 320],
    shadow: 200,
    wall: true,
    reach: 1.5,
    least: 2.4,
    build(g) {
      g.opt('slab', () => {
        g.m('metal_panel', 'paint');
        g.box(0, R1, 0, 0.34, 0, R1, g.mid ? 'kb' : 'k');
        if (!g.mid) return;
        g.m('metal_panel', 'fixed', 0.5);
        g.poly(
          [
            [0, 0, 0],
            [R1, 0, 0],
            [R1, 0, R1],
            [0, 0, R1],
          ],
          [0, -1, 0],
        );
        g.m('metal_dark', 'fixed', 0.1);
        g.box(-0.012, [1, 0.012], 0.34, 0.37, 0, [1, 0.012], 'kb');
        if (g.hi) g.box(-0.006, [1, 0.006], 0.03, 0.045, 0, [1, 0.006], 'k');
      });
      g.opt('glass', () => {
        g.m('metal_dark', 'paint');
        g.box(0, R1, 0, 0.16, [1, -0.08], R1, g.mid ? '' : 'k');
        g.box(0, R1, 0, 0.16, 0, 0.08, 'k');
        g.rep(1, 12, () => g.box([0, -0.035], [0, 0.035], 0, 0.16, 0.08, [1, -0.08], 'kf'));
        g.box([1, -0.035], [1, 0.035], 0, 0.16, 0.08, [1, -0.08], 'kf');
        g.m('steel', 'fixed', [0.1, 0.14, 0.14], 'guard').bare();
        g.poly(
          [
            [0, 0.175, 0],
            [R1, 0.175, 0],
            [R1, 0.175, [1, 0.05]],
            [0, 0.175, [1, 0.05]],
          ],
          [0, 1, 0],
          [3, 3, 3, 3],
        );
      });
      g.opt('rods', () => {
        g.m('steel', 'fixed', 0.4);
        for (const x of [
          [0.12, 0],
          [0.88, 0],
        ] as C[]) {
          g.rod([x, 0.2, [0.85, 0]], [x, 1.7, 0], 0.016, g.L(6, 4, 3));
          if (g.hi) {
            g.box(by(x, -0.06), by(x, 0.06), 1.62, 1.78, 0, 0.02, 'k');
            g.box(by(x, -0.05), by(x, 0.05), 0.16, 0.24, by([0.85, 0], -0.05), by([0.85, 0], 0.05), 'b');
          }
        }
      });
      g.opt('posts', () => {
        g.m('metal_dark', 'paint');
        for (const x of [0.2, [1, -0.2]] as C[]) {
          g.lathe(
            x,
            [1, -0.2],
            [
              [0.07, [-1, 0]],
              [0.07, 0],
            ],
            g.L(14, 8, 5),
          );
          if (g.hi) g.box(by(x, -0.13), by(x, 0.13), [-1, 0], [-1, 0.02], [1, -0.33], [1, -0.07], 'b');
        }
      });
      // fabric vault from the door to the curb
      g.opt('vault', () => {
        g.m('stucco', 'sign', 1, 'cloth').bare();
        const n = g.L(14, 8, 5),
          P = (u: number, z: C): P3 => [[0.5 - 0.5 * Math.cos(u * Math.PI), 0], 0.02 + 0.85 * Math.sin(u * Math.PI), z];
        g.both(() => {
          g.sheet(
            n,
            1,
            (u, v) => P(u, v ? R1 : 0),
            u => [-Math.cos(u * Math.PI), Math.sin(u * Math.PI), 0],
          );
          g.poly(
            range(n + 1).map(i => P(i / n, R1)),
            [0, 0, 1],
          );
          g.m('stucco', 'sign', 1, 'valance').bare();
          for (const x of [0, 1])
            g.poly(
              [
                [[x, 0], 0.02, 0],
                [[x, 0], 0.02, R1],
                [[x, 0], -0.2, R1],
                [[x, 0], -0.2, 0],
              ],
              [x ? 1 : -1, 0, 0],
              [-1, -1, -1, -1],
            );
          g.m('stucco', 'sign', 1, 'valance');
          g.poly(
            [
              [0, 0.02, R1],
              [R1, 0.02, R1],
              [R1, -0.24, R1],
              [0, -0.24, R1],
            ],
            [0, 0, 1],
            [0, 0, 0, 0],
          );
        });
        if (g.mid) {
          g.m('steel', 'fixed', 0.55);
          for (const x of [0.02, [1, -0.02]] as C[])
            g.lathe(
              x,
              [1, -0.03],
              [
                [0.028, [-1, 0]],
                [0.028, 0],
              ],
              g.L(10, 6, 4),
            );
        }
      });
      g.opt('lamps', () => {
        if (!g.mid) return;
        g.rep(1, 12, () => {
          for (const z of [
            [0.3, 0],
            [0.75, 0],
          ] as C[]) {
            g.m('metal_dark', 'fixed', [1, 0.9, 0.74], 'lamp').bare();
            disc(g, MID, -0.006, z, 0.075);
            if (g.hi) {
              g.m('steel', 'fixed', 0.4);
              g.lathe(
                MID,
                z,
                [
                  [0.105, 0],
                  [0.1, -0.012],
                  [0.075, -0.008],
                ],
                12,
              );
            }
          }
        });
      });
    },
  },

  /** loading dock, origin bottom left of the door opening (dock height), x y = opening, z out */
  dock: {
    size: [2.8, 3, 0.4],
    n: 1,
    far: [45, 140],
    shadow: 70,
    wall: true,
    reach: 1,
    least: 2.4,
    build(g) {
      g.opt('frame', () => {
        g.m('metal_dark', 'paint');
        for (const x of [-0.12, R1] as C[]) g.box(x, by(x, 0.12), 0, [1, 0.12], 0, 0.05, 'kb');
        g.box(0, R1, R1, [1, 0.12], 0, 0.05, 'klr');
      });
      g.opt('bumper', () => {
        g.m('soil', 'fixed', 0.018);
        for (const x of [0.05, [1, -0.3]] as C[]) g.box(x, by(x, 0.25), -0.52, -0.06, 0, 0.14, 'k');
        if (!g.mid) return;
        g.m('steel', 'fixed', [0.2, 0.19, 0.18]);
        g.box(0.1, [1, -0.1], -0.03, 0.012, -0.02, 0.32, 'k');
        if (g.hi)
          for (const x of [0.05, [1, -0.3]] as C[])
            for (const y of [-0.44, -0.16]) g.box(by(x, 0.09), by(x, 0.16), y, y + 0.05, 0.135, 0.142, 'k');
      });
      g.opt('shelter', () => {
        g.m('soil', 'fixed', 0.03);
        for (const [x0, x1] of [
          [-0.32, 0.12],
          [
            [1, -0.12],
            [1, 0.32],
          ],
        ] as [C, C][])
          g.box(x0, x1, -0.1, [1, 0.3], 0, 0.55, 'k');
        g.box(0.12, [1, -0.12], [1, -0.1], [1, 0.3], 0, 0.55, 'klr');
        if (!g.mid) return;
        g.m('metal_panel', 'fixed', [0.62, 0.42, 0.02]);
        for (const x of [-0.12, [1, 0.06]] as C[]) g.box(x, by(x, 0.06), 0.3, [1, -0.3], 0.55, 0.556, 'k');
      });
      g.opt('bollard', () => {
        g.m('metal_dark', 'fixed', [0.62, 0.4, 0.02]);
        for (const x of [-0.45, [1, 0.45]] as C[])
          g.lathe(
            x,
            0.7,
            g.mid
              ? [
                  [0.08, 0],
                  [0.08, 0.98],
                  [0.06, 1.03],
                  [0, 1.05],
                ]
              : [
                  [0.08, 0],
                  [0.05, 1.05],
                ],
            g.L(12, 7, 5),
          );
      });
      // side stair up to the dock: x = 0 is the lower end
      g.opt('steps', () => {
        g.m('concrete', 'fixed', [0.33, 0.315, 0.29]);
        for (const i of range(6)) g.box(-1.75 + i * 0.28, -0.07, -1.2 + i * 0.2, -1 + i * 0.2, 0, 0.9, 'kb');
        if (!g.mid) return;
        g.m('metal_dark', 'fixed', [0.62, 0.4, 0.02]);
        g.tube(
          [
            [-1.7, -1.1, 0.86],
            [-1.7, -0.1, 0.86],
            [-0.35, 0.95, 0.86],
            [-0.1, 0.95, 0.86],
            [-0.1, 0, 0.86],
          ],
          0.021,
          g.L(6, 4, 3),
        );
        g.tube(
          [
            [-1.7, -0.6, 0.86],
            [-0.35, 0.45, 0.86],
            [-0.1, 0.45, 0.86],
          ],
          0.018,
          g.L(6, 4, 3),
        );
      });
    },
  },

  /** one bay and lift of tube scaffolding, origin at the wall on the left standard, x = bay, y = lift, z = depth; the
   *  walkway below is `roof` with `hoard` */
  scaffold: {
    size: [2.1, 2, 1.2],
    n: 1,
    far: [45, 150, 400],
    shadow: 160,
    least: 1.9,
    reach: 1,
    build(g) {
      const r = 0.024,
        s = g.L(7, 4, 3),
        z0: C = 0.25,
        z1: C = [1, 0.25];
      g.opt('bay', () => {
        g.m('steel', 'fixed', GALV);
        for (const x of [0, R1] as C[])
          for (const z of [z0, z1]) g.mid ? g.rod([x, 0, z], [x, R1, z], r, s) : pole(g, x, z, 0, R1, r);
        for (const y of [
          [1, -0.12],
          [0.5, 0],
        ] as C[]) {
          g.rod([0, y, z1], [R1, y, z1], r, s);
          if (g.mid) {
            g.rod([0, y, z0], [R1, y, z0], r, s);
            for (const x of [0, R1] as C[]) g.rod([x, y, z0], [x, y, z1], r, s);
          }
        }
        if (g.mid) {
          g.rod([0, 0.1, z1], [R1, [1, -0.15], z1], r * 0.8, s);
          g.rod([R1, 0.1, z1], [0, [1, -0.15], z1], r * 0.8, s);
        }
      });
      g.opt('deck', () => {
        const tone: RGB = [0.33, 0.25, 0.16];
        if (g.hi) {
          g.m('wood', 'fixed', tone);
          for (const i of range(5))
            g.box(
              -0.08,
              [1, 0.08],
              [1, -0.05 + (i % 2) * 0.004],
              [1, -0.008 + (i % 2) * 0.004],
              mix(z0, z1, i / 5),
              by(mix(z0, z1, (i + 1) / 5), -0.008),
            );
        } else {
          g.m('wood', 'fixed', tone, 'planks').turn();
          g.box(0, R1, [1, -0.05], [1, -0.006], z0, z1);
        }
        if (g.mid) g.m('wood', 'fixed', tone).box(0, R1, R1, [1, 0.15], by(z1, -0.04), z1);
      });
      g.opt('net', () => {
        g.m('stucco', 'paint', 1, 'screen').bare();
        const n = g.L(8, 4, 2);
        g.sway(() =>
          g.sheet(
            n,
            g.L(5, 3, 1),
            (u, v) => [[u, 0], [v, 0], by(z1, 0.04 + 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI))],
            [0, 0, 1],
            { aux: (u, v) => 0.6 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) },
          ),
        );
      });
      // covered walkway over the pavement: joists, plywood, timber fence toward the road
      g.opt('roof', () => {
        g.m('wood', 'fixed', [0.42, 0.32, 0.2], 'planks').turn();
        g.box(-0.02, [1, 0.02], [1, 0], [1, 0.05], 0, [1, 0.5]);
        g.m('wood_painted', 'paint');
        g.box(-0.02, [1, 0.02], [1, 0.05], [1, 0.75], [1, 0.46], [1, 0.5]);
        if (!g.mid) return;
        g.m('wood', 'fixed', [0.36, 0.27, 0.17]);
        g.rep(1, 4, () => g.box([0.5, -0.045], [0.5, 0.045], [1, -0.19], R1, 0.02, [1, 0.45], 't'));
        g.m('metal_dark', 'fixed', [1, 0.95, 0.82], 'lamp').bare();
        g.box([0.5, -0.3], [0.5, 0.3], [1, -0.24], [1, -0.2], [0.5, -0.04], [0.5, 0.04], 't');
      });
      g.opt('hoard', () => {
        g.m('wood_painted', 'paint');
        g.box(0, R1, 0.05, 1.1, [1, 0.3], [1, 0.33], g.mid ? '' : 'k');
        if (g.mid) for (const y of [0.05, 1.08]) g.box(0, R1, y, y + 0.09, [1, 0.27], [1, 0.36], 'lr');
      });
    },
  },
};
