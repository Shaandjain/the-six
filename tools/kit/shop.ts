/** Main-street fronts: cornices, consoles, parapets, awnings, signs, fire escapes and the small things people screw to
 *  a wall. */
import { arc, by, Geo, MID, mix, R1, range, type C, type P3, type V3 } from './geo.ts';
import { scroll, type Model } from './house.ts';

const DARK = 0.03,
  GALV: [number, number, number] = [0.42, 0.43, 0.44];

const S = (v: number): C => [v, 0];

export const shop: Record<string, Model> = {
  /** cornice of a roof line. x along, y and z in shares of its height and projection: the same divisions as `cornice()`
   *  in the facade shader. N = brackets */
  cornice: {
    size: [6.2, 0.95, 0.36],
    n: 10,
    far: [42, 120, 300],
    shadow: 150,
    wall: true,
    reach: 0.8,
    least: 2,
    build(g) {
      const run = (p: [number, number][], o = {}) =>
        g.sweep(
          0,
          p.map(([z, y]) => [S(z), S(y)] as [C, C]),
          0,
          R1,
          { open: true, ...o },
        );
      g.opt('mould', () => {
        g.m('wood_painted', 'trim');
        run(
          g.hi
            ? [
                [0, 0.56],
                [0.55, 0.56],
                [0.55, 0.6],
                [0.62, 0.61],
                [0.62, 0.7],
                [0.67, 0.72],
                [0.73, 0.735],
                [0.8, 0.755],
                [0.87, 0.785],
                [0.92, 0.82],
                [0.94, 0.86],
                [1, 0.87],
                [1, 0.965],
                [0, 1],
              ]
            : g.mid
              ? [
                  [0, 0.57],
                  [0.62, 0.58],
                  [0.62, 0.71],
                  [0.8, 0.755],
                  [0.94, 0.86],
                  [1, 0.87],
                  [1, 0.965],
                  [0, 1],
                ]
              : [
                  [0, 0.57],
                  [0.62, 0.58],
                  [1, 0.82],
                  [1, 0.97],
                  [0, 1],
                ],
        );
        if (g.mid) g.box(0, R1, 0, S(0.075), 0, 0.045, 'k');
        if (g.hi) g.box(0, R1, S(0.075), S(0.11), 0, 0.03, 'kb');
      });
      g.opt('bracket', () => {
        g.m('wood_painted', 'trim');
        g.rep(1, 32, () => {
          const w = 0.07;
          if (!g.mid) return void g.box([0.5, -w], [0.5, w], S(0.2), S(0.58), 0, S(0.5), 'kt');
          g.sweep(
            0,
            scroll(g).map(([z, y]) => [S(z * 0.6), S(0.1 + y * 0.47)] as [C, C]),
            [0.5, -w],
            [0.5, w],
            { open: true, crease: g.hi ? 50 : 0 },
          );
          if (g.hi) {
            g.box([0.5, -w - 0.018], [0.5, w + 0.018], S(0.545), S(0.585), 0, S(0.655), 'k');
            g.sweep(
              0,
              scroll(g)
                .slice(4)
                .map(([z, y]) => [S(z * 0.6 + 0.02), S(0.1 + y * 0.47)] as [C, C]),
              [0.5, -0.022],
              [0.5, 0.022],
              { open: true },
            );
            for (const [a, b] of [
              [S(0.02), [0.5, -w - 0.05]],
              [[0.5, w + 0.05], S(0.98)],
            ] as [C, C][]) {
              g.box(a, b, S(0.2), S(0.23), 0, 0.022, 'k');
              g.box(a, b, S(0.49), S(0.52), 0, 0.022, 'k');
              g.box(a, by(a, 0.03), S(0.23), S(0.49), 0, 0.022, 'ktb');
              g.box(by(b, -0.03), b, S(0.23), S(0.49), 0, 0.022, 'ktb');
            }
          }
        });
      });
      g.opt('corbel', () => {
        g.m('brick_red', 'wall', 0.93, 'brick');
        if (!g.mid) return;
        g.rep(1, 63, () => {
          const w = 0.105;
          if (g.hi) {
            g.box([0.5, -w], [0.5, w], S(0.35), S(0.43), 0, S(0.16), 'k');
            g.box([0.5, -w], [0.5, w], S(0.43), S(0.5), 0, S(0.29), 'k');
            g.box([0.5, -w], [0.5, w], S(0.5), S(0.57), 0, S(0.42), 'kt');
          } else g.box([0.5, -w], [0.5, w], S(0.36), S(0.57), 0, S(0.34), 'kt');
        });
        g.m('brick_red', 'wall', 1, 'brick');
        g.box(0, R1, S(0.26), S(0.3), 0, 0.03, 'k');
      });
      g.opt('dentil', () => {
        if (!g.hi) return;
        g.m('wood_painted', 'trim');
        g.rep(1, 32, () => {
          for (const t of [1, 3, 5, 7]) g.box([t / 8, -0.026], [t / 8, 0.026], S(0.475), S(0.555), 0, S(0.42), 'kt');
        });
      });
      g.opt('stone', () => {
        g.m('limestone', 'trim');
        run(
          g.hi
            ? [
                [0, 0.3],
                [0.12, 0.3],
                [0.12, 0.42],
                [0.2, 0.45],
                [0.3, 0.5],
                [0.34, 0.54],
                [0.84, 0.55],
                [0.84, 0.74],
                [0.87, 0.75],
                [0.89, 0.8],
                [0.94, 0.86],
                [0.99, 0.9],
                [1, 0.92],
                [1, 0.97],
                [0, 1],
              ]
            : g.mid
              ? [
                  [0, 0.3],
                  [0.12, 0.3],
                  [0.12, 0.42],
                  [0.34, 0.54],
                  [0.84, 0.55],
                  [0.84, 0.74],
                  [1, 0.92],
                  [1, 0.97],
                  [0, 1],
                ]
              : [
                  [0, 0.3],
                  [0.34, 0.54],
                  [0.84, 0.55],
                  [1, 0.97],
                  [0, 1],
                ],
        );
        g.box(0, R1, 0, S(0.07), 0, 0.05, 'k');
        if (g.hi) g.rep(1, 32, () => g.box([0.5, -0.09], [0.5, 0.09], S(0.45), S(0.548), S(0.1), S(0.74), 'kt'));
      });
      g.opt('box', () => {
        g.m('metal_panel', 'trim');
        g.box(0, R1, 0, R1, 0, R1, 'k');
      });
    },
  },

  /** cornice above a shop window with consoles at its ends and lamps over the sign. y = 0 at the top of the sign
   *  band */
  front: {
    size: [6, 0.3, 0.28],
    n: 4,
    far: [38, 110, 300],
    shadow: 90,
    wall: true,
    reach: 0.7,
    least: 2,
    build(g) {
      g.opt('mould', () => {
        g.m('wood_painted', 'sign');
        g.sweep(
          0,
          (g.hi
            ? [
                [0, 0],
                [0.3, 0],
                [0.3, 0.14],
                [0.42, 0.18],
                [0.55, 0.26],
                [0.68, 0.4],
                [0.74, 0.55],
                [0.86, 0.58],
                [0.86, 0.8],
                [1, 0.84],
                [1, 0.95],
                [0, 1.12],
              ]
            : g.mid
              ? [
                  [0, 0],
                  [0.3, 0],
                  [0.7, 0.45],
                  [0.86, 0.58],
                  [1, 0.84],
                  [1, 0.95],
                  [0, 1.12],
                ]
              : [
                  [0, 0],
                  [1, 0.8],
                  [1, 0.95],
                  [0, 1.12],
                ]
          ).map(([z, y]) => [S(z), S(y)] as [C, C]),
          0,
          R1,
          { open: true },
        );
      });
      g.opt('plain', () => {
        g.m('metal_panel', 'sign').bare();
        g.box(0, R1, 0, 0.09, 0, S(0.55), 'k');
      });
      g.opt('console', () => {
        if (!g.mid) return;
        g.m('wood_painted', 'sign');
        for (const x of [0, 1]) {
          const a: C = [x, x ? -0.21 : 0.01],
            b: C = [x, x ? -0.01 : 0.21],
            y = (t: number): C => [t > 0.98 ? 1 : 0, t > 0.98 ? 0 : -0.62 + t * 0.62];
          g.sweep(
            0,
            scroll(g).map(([z, t]) => [[0.08 + z * 0.9, 0], y(t)] as [C, C]),
            a,
            b,
            { open: true, crease: g.hi ? 50 : 0 },
          );
          g.box(by(a, -0.03), by(b, 0.03), S(0.95), [1.12, 0.05], 0, S(1.12), 'k');
          g.box(a, b, -2.3, -0.6, 0, 0.055, 'kt');
          if (g.hi) {
            g.box(by(a, 0.045), by(b, -0.045), -2.1, -0.8, 0.055, 0.075, 'k');
            g.sweep(
              0,
              scroll(g)
                .slice(4)
                .map(([z, t]) => [[0.08 + z * 0.9, 0.025], y(t)] as [C, C]),
              by(a, 0.07),
              by(b, -0.07),
              { open: true },
            );
            g.box(by(a, -0.02), by(b, 0.02), -2.42, -2.28, 0, 0.09, 'k');
          }
        }
      });
      g.opt('lamps', () => {
        if (!g.mid) return;
        g.rep(1, 12, () => {
          const x: C = [0.5, 0],
            o = (y: number, z: number): P3 => [x, y, z];
          g.m('metal_dark', 'fixed', DARK);
          g.tube(
            g.hi
              ? [o(0.42, 0.02), o(0.5, 0.05), o(0.62, 0.16), o(0.68, 0.32), o(0.65, 0.48), o(0.55, 0.58), o(0.44, 0.6)]
              : [o(0.42, 0.02), o(0.66, 0.25), o(0.55, 0.58), o(0.44, 0.6)],
            0.011,
            g.L(6, 4, 3),
          );
          if (g.hi)
            g.lathe(
              x,
              0.0,
              [
                [0.05, 0.39],
                [0.05, 0.45],
              ],
              8,
            );
          g.lathe(
            x,
            0.6,
            g.hi
              ? ([
                  [0.03, 0.45],
                  [0.035, 0.42],
                  [0.06, 0.39],
                  [0.12, 0.33],
                  [0.155, 0.29],
                  [0.15, 0.288],
                  [0.115, 0.325],
                  [0.05, 0.38],
                ].reverse() as [number, number][])
              : [
                  [0.155, 0.29],
                  [0.04, 0.44],
                ],
            g.L(14, 8, 5),
          );
          g.m('metal_dark', 'fixed', [1, 0.72, 0.42], 'lamp').bare();
          if (g.hi) g.ball([x, 0.335, 0.6], 0.038, 8, 5);
          else
            g.poly(
              range(6).map(i => [by(x, Math.cos(i * 1.047) * 0.13), 0.3, 0.6 + Math.sin(i * 1.047) * 0.13] as P3),
              [0, -1, 0],
            );
        });
      });
    },
  },

  /** what stands on a parapet: stepped, curved or pointed brick gables with stone coping. Origin at the wall face, y =
   *  0 the parapet top; it reaches 0.27 m back */
  crown: {
    size: [6, 0.95, 0.3],
    n: 1,
    far: [60, 280],
    shadow: 150,
    least: 2,
    reach: 0.8,
    build(g) {
      const T = -0.27,
        up = (p: [C, C][], cope: [number, number][]) => {
          g.m('brick_red', 'wall', 1, 'brick');
          g.sweep(2, p, T, 0.0);
          g.m('limestone', 'trim');
          for (const [i, j] of cope) {
            const a = p[i],
              b = p[j],
              n = 0.075;
            g.sweep(
              2,
              [
                [a[0], a[1]],
                [b[0], b[1]],
                [b[0], by(b[1], n)],
                [a[0], by(a[1], n)],
              ],
              T - 0.04,
              0.05,
            );
          }
        };
      g.opt('step', () => {
        const p: [C, C][] = [
          [S(0.18), 0],
          [S(0.18), S(0.45)],
          [S(0.34), S(0.45)],
          [S(0.34), R1],
          [S(0.66), R1],
          [S(0.66), S(0.45)],
          [S(0.82), S(0.45)],
          [S(0.82), 0],
        ];
        up(p, [
          [1, 2],
          [3, 4],
          [5, 6],
        ]);
      });
      g.opt('arch', () => {
        const q = arc(0, 0, 1, 180, 0, g.L(18, 10, 6)).map(([a, b]) => [S(0.5 + a * 0.26), S(b)] as [C, C]),
          p: [C, C][] = q;
        up(
          p,
          range(q.length - 1).map(i => [i, i + 1]),
        );
        if (g.hi) {
          g.m('limestone', 'trim');
          g.sweep(
            2,
            arc(0, 0, 0.2, 0, 360, 16)
              .slice(0, 16)
              .map(
                ([a, b]) =>
                  [
                    [0.5, a],
                    [0.42, b],
                  ] as [C, C],
              ),
            0,
            0.03,
          );
        }
      });
      g.opt('pediment', () => {
        g.m('brick_red', 'wall', 1, 'brick');
        g.sweep(
          2,
          [
            [S(0.22), 0],
            [MID, R1],
            [S(0.78), 0],
          ],
          T,
          0,
        );
        g.m('wood_painted', 'trim');
        for (const s of [0, 1]) {
          const a: C = [s ? 0.8 : 0.2, 0];
          g.sweep(
            2,
            [
              [a, 0],
              [MID, [1, 0.03]],
              [MID, [1, 0.17]],
              [a, 0.14],
            ],
            T - 0.02,
            0.13,
          );
          if (g.hi)
            g.sweep(
              2,
              [
                [a, 0.14],
                [MID, [1, 0.17]],
                [MID, [1, 0.21]],
                [a, 0.18],
              ],
              T - 0.02,
              0.17,
            );
        }
        g.box(S(0.19), S(0.81), -0.04, 0.09, 0, 0.13, 'k');
      });
      g.opt('pier', () => {
        for (const x of [0, 1]) {
          const a: C = [x, x ? -0.36 : 0],
            b: C = [x, x ? 0 : 0.36];
          g.m('brick_red', 'wall', 1, 'brick');
          g.box(a, b, -0.02, 0.34, T, 0.03, 'b');
          g.m('limestone', 'trim');
          g.box(by(a, -0.04), by(b, 0.04), 0.34, 0.43, T - 0.04, 0.07);
          if (g.mid) {
            const c = mix(a, b, 0.5),
              z = T / 2;
            const q: P3[] = [
              [by(a, -0.02), 0.43, 0.05],
              [by(b, 0.02), 0.43, 0.05],
              [by(b, 0.02), 0.43, T - 0.02],
              [by(a, -0.02), 0.43, T - 0.02],
            ];
            for (const i of range(4))
              g.poly(
                [q[i], q[(i + 1) % 4], [c, 0.52, z]],
                (
                  [
                    [0, 1, 1],
                    [1, 1, 0],
                    [0, 1, -1],
                    [-1, 1, 0],
                  ] as V3[]
                )[i],
              );
          }
        }
      });
      g.opt('ball', () => {
        if (!g.mid) return;
        g.m('limestone', 'trim');
        for (const x of [0, 1]) {
          const c: C = [x, x ? -0.18 : 0.18];
          g.lathe(
            c,
            T / 2,
            [
              [0.05, 0.48],
              [0.05, 0.56],
              [0.08, 0.58],
            ],
            g.L(10, 6, 4),
          );
          g.ball([c, 0.7, T / 2], 0.14);
        }
      });
    },
  },

  /** awning over a shop window. y = 1 at the wall, y = 0 the front bar, z = projection. The front flap hangs 0.24 m
   *  below */
  awning: {
    size: [4.2, 0.95, 1.15],
    n: 5,
    far: [32, 100, 320],
    shadow: 150,
    wall: true,
    reach: 1.1,
    least: 1.6,
    build(g) {
      const V = 0.25,
        nu = g.L(20, 8, 1),
        sag = (u: number) => (g.mid ? 0.022 * Math.sin(u * Math.PI * 4) ** 2 : 0);
      const slope = (flapTop: number) => {
        g.both(() => {
          g.m('stucco', 'sign', 1, 'cloth');
          g.sheet(
            nu,
            g.L(5, 2, 1),
            (u, v) => [S(u), [1 - v, (-sag(u) - 0.02) * Math.sin(v * Math.PI)], [v, 0.02 * (1 - v)]],
            [0, 1, 0.6],
            { axis: 2 },
          );
          g.m('stucco', 'sign', 1, 'valance');
          g.sway(() =>
            g.sheet(
              nu,
              1,
              (u, v) => [S(u), flapTop - V * v, [1, (g.mid ? 0.012 * Math.sin(u * 40) : 0) * v + 0.004]],
              [0, 0, 1],
              { axis: 2, aux: (_, v) => v },
            ),
          );
        });
      };
      g.opt('shed', () => {
        slope(0);
        g.both(() => {
          g.m('stucco', 'sign', 0.94, 'cloth');
          for (const x of [0, 1])
            g.poly(
              [
                [[x, 0], 0, 0.02],
                [[x, 0], 0, R1],
                [[x, 0], R1, 0.02],
              ],
              [x ? 1 : -1, 0, 0],
            );
          g.m('stucco', 'sign', 0.94, 'cloth');
          g.sway(() => {
            for (const x of [0, 1])
              g.poly(
                [
                  [[x, 0], -V, 0.02],
                  [[x, 0], -V, R1],
                  [[x, 0], 0, R1],
                  [[x, 0], 0, 0.02],
                ],
                [x ? 1 : -1, 0, 0],
                [1, 1, 0, 0],
              );
          });
        });
        if (!g.mid) return;
        g.m('steel', 'fixed', 0.45);
        g.box(0.01, [1, -0.01], -0.02, 0.015, [1, -0.035], [1, -0.002], 'lr');
        for (const x of g.hi ? [0, 0.25, 0.5, 0.75, 1] : [0, 1]) {
          const a: C = [x, x === 0 ? 0.02 : x === 1 ? -0.02 : 0];
          g.rod([a, [1, -0.05], 0.03], [a, -0.01, [1, -0.03]], 0.012, 4);
          g.rod([a, 0, 0.03], [a, 0, [1, -0.03]], 0.012, 4);
        }
      });
      g.opt('open', () => {
        slope(-0.03);
        if (g.mid) {
          g.m('metal_panel', 'fixed', 0.55);
          g.box(-0.02, [1, 0.02], -0.045, 0.02, [1, -0.05], [1, 0.0]);
          g.box(-0.03, [1, 0.03], [1, -0.05], [1, 0.11], 0, 0.17, 'k');
        }
      });
      g.opt('arms', () => {
        if (!g.mid) return;
        g.m('metal_panel', 'fixed', 0.5);
        for (const x of [0.12, 0.88]) {
          const e: P3 = [
            [x, x < 0.5 ? 0.32 : -0.32],
            [0.42, -0.02],
            [0.5, 0],
          ];
          g.bar([S(x), [1, -0.06], 0.1], e, 0.035, 0.06);
          g.bar(e, [S(x), -0.02, [1, -0.05]], 0.03, 0.05);
        }
      });
      g.opt('scallop', () => {
        if (!g.mid) return;
        g.m('stucco', 'sign', 1, 'valance');
        g.both(() =>
          g.sway(() => {
            const K = g.L(16, 10, 0);
            for (let i = 0; i < K; i++) {
              const q = arc(0, 0, 1, 180, 360, g.L(5, 2, 1)).map(
                ([a, b]) => [S((i + 0.5 + a * 0.5) / K), -V + 0.002 + b * 0.075, [1, 0.005]] as P3,
              );
              g.poly(
                q,
                [0, 0, 1],
                q.map(() => 1),
              );
            }
          }),
        );
      });
      g.opt('dome', () => {
        g.both(() => {
          g.m('stucco', 'sign', 1, 'cloth');
          const na = g.L(16, 8, 5);
          g.sheet(
            na,
            g.L(6, 3, 2),
            (u, v) => {
              const a = (1 - u) * Math.PI,
                b = (v * Math.PI) / 2,
                k = Math.sin(b),
                rib = g.hi ? 1 - 0.02 * Math.sin(u * Math.PI * 6) ** 2 : 1;
              return [S(0.5 + 0.5 * Math.cos(a) * k * rib), S(Math.cos(b) * rib), S(Math.sin(a) * k * rib)];
            },
            (u, v) => {
              const a = (1 - u) * Math.PI,
                b = (v * Math.PI) / 2;
              return [Math.cos(a) * Math.sin(b), Math.cos(b) + 0.05, Math.sin(a) * Math.sin(b)];
            },
            { axis: 2 },
          );
          g.m('stucco', 'sign', 1, 'valance');
          g.sway(() =>
            g.sheet(
              na,
              1,
              (u, v) => {
                const a = (1 - u) * Math.PI;
                return [S(0.5 + 0.5 * Math.cos(a)), -0.2 * v, S(Math.sin(a))];
              },
              u => [Math.cos((1 - u) * Math.PI), 0, Math.sin((1 - u) * Math.PI)],
              { axis: 2, aux: (_, v) => v },
            ),
          );
        });
      });
    },
  },

  /** sign with two faces. Its own frame: x width, y height, z thickness around 0; the placement turns it out of the
   *  wall (wall at x = 0) or lays it flat on it */
  sign: {
    size: [0.9, 1.3, 0.2],
    n: 14,
    far: [45, 160, 420],
    shadow: 70,
    least: 0.7,
    reach: 0.4,
    build(g) {
      const f = S(0.5),
        b = S(-0.5),
        face = (pts: [C, C][], e: number) => {
          g.m('stucco', 'fixed', 1, 'sign').bare();
          g.poly(
            pts.map(([x, y]) => [x, y, by(f, e)] as P3),
            [0, 0, 1],
            pts.map(() => 1),
          );
          g.poly(
            pts.map(([x, y]) => [x, y, by(b, -e)] as P3),
            [0, 0, -1],
            pts.map(() => -1),
          );
        },
        r = 0.028;
      g.opt('box', () => {
        g.m('metal_panel', 'sign').bare();
        g.box(0, R1, 0, R1, b, f, g.hi ? 'fk' : '');
        if (g.hi)
          for (const [z, s] of [
            [f, 1],
            [b, -1],
          ] as const) {
            const e = by(z, s * 0.012),
              k = s > 0 ? 'k' : 'f',
              [z0, z1] = s > 0 ? [z, e] : [e, z];
            g.box(0, R1, 0, r, z0, z1, k);
            g.box(0, R1, [1, -r], R1, z0, z1, k);
            g.box(0, r, r, [1, -r], z0, z1, k + 'tb');
            g.box([1, -r], R1, r, [1, -r], z0, z1, k + 'tb');
          }
        face(
          [
            [r, r],
            [[1, -r], r],
            [
              [1, -r],
              [1, -r],
            ],
            [r, [1, -r]],
          ],
          g.hi ? 0.002 : 0.003,
        );
      });
      g.opt('round', () => {
        const n = g.L(32, 18, 10),
          c = arc(0.5, 0.5, 0.5, 0, 360, n).slice(0, n);
        g.m('metal_panel', 'sign').bare();
        g.sweep(
          2,
          c.map(([x, y]) => [S(x), S(y)] as [C, C]),
          b,
          f,
          { crease: 60 },
        );
        face(
          arc(0.5, 0.5, 0.455, 0, 360, n)
            .slice(0, n)
            .map(([x, y]) => [S(x), S(y)] as [C, C]),
          0.003,
        );
      });
      g.opt('flat', () => {
        g.m('wood_painted', 'sign');
        g.box(0, R1, 0, R1, -0.02, 0.03, 'k');
        if (g.mid) {
          const w = 0.045;
          g.box(0, R1, 0, w, 0.03, 0.06, 'k');
          g.box(0, R1, [1, -w], R1, 0.03, 0.06, 'k');
          g.box(0, w, w, [1, -w], 0.03, 0.06, 'ktb');
          g.box([1, -w], R1, w, [1, -w], 0.03, 0.06, 'ktb');
        }
        g.m('stucco', 'fixed', 1, 'sign').bare();
        g.poly(
          [
            [0.04, 0.04, 0.032],
            [[1, -0.04], 0.04, 0.032],
            [[1, -0.04], [1, -0.04], 0.032],
            [0.04, [1, -0.04], 0.032],
          ],
          [0, 0, 1],
          [1, 1, 1, 1],
        );
      });
      g.opt('arm', () => {
        g.m('metal_dark', 'fixed', DARK);
        for (const y of [
          [0, 0.12],
          [1, -0.12],
        ] as C[])
          g.box(-0.22, 0, by(y, -0.02), by(y, 0.02), -0.02, 0.02, 'r');
        if (g.mid) {
          g.box(-0.24, -0.2, 0, R1, -0.045, 0.045, '');
          if (g.hi) g.rod([-0.22, [1, 0.55], 0], [[0.8, 0], R1, 0], 0.008, 4);
        }
      });
      g.opt('hang', () => {
        g.m('metal_dark', 'fixed', DARK);
        g.box(-0.2, [1, 0.04], [1, 0.14], [1, 0.165], -0.0125, 0.0125);
        g.box(-0.22, -0.19, [1, -0.12], [1, 0.32], -0.03, 0.03);
        if (!g.mid) return;
        for (const x of [0.1, 0.9]) g.box([x, -0.006], [x, 0.006], [1, 0], [1, 0.14], -0.006, 0.006, 'tb');
        if (g.hi) {
          g.tube(
            [
              [-0.19, [1, 0.3], 0],
              [-0.1, [1, 0.29], 0],
              [0, [1, 0.24], 0],
              [0.05, [1, 0.17], 0],
            ],
            0.007,
            5,
          );
          const q = range(12).map(i => {
            const a = i * 0.62,
              k = 0.075 * (1 - i / 14);
            return [-0.1 + Math.cos(a) * k, [1, 0.215 + Math.sin(a) * k], 0] as P3;
          });
          g.tube(q, 0.006, 4);
          g.ball([[1, 0.05], [1, 0.153], 0], 0.024, 8, 5);
        }
      });
      g.opt('neon', () => {
        if (!g.mid) return;
        g.m('metal_dark', 'sign', 1, 'lamp').bare();
        for (const [z, s] of [
          [f, 1],
          [b, -1],
        ] as const) {
          const e = by(z, s * 0.03),
            k = 0.075;
          g.tube(
            [
              [k, k, e],
              [[1, -k], k, e],
              [[1, -k], [1, -k], e],
              [k, [1, -k], e],
            ],
            0.0085,
            g.L(6, 4, 3),
            true,
          );
        }
      });
      g.opt('tall', () => {
        if (!g.mid) return;
        g.m('metal_dark', 'fixed', [1, 0.74, 0.4], 'lamp').bare();
        g.rep(2, 30, () =>
          g.hi
            ? g.ball([[1, 0.02], MID, 0], 0.032, 7, 4)
            : g.box([1, 0], [1, 0.045], [0.5, -0.028], [0.5, 0.028], -0.028, 0.028, 'l'),
        );
      });
    },
  },

  /** one storey of a fire escape: landing at y = 0, y = storey height, z = depth */
  escape: {
    size: [3.3, 3.35, 1.05],
    n: 12,
    far: [34, 90, 280],
    shadow: 130,
    wall: true,
    least: 2.4,
    build(g) {
      const M = () => g.m('metal_dark', 'paint'),
        zA: C = 0.12,
        zB: C = R1,
        flat = (a: P3, b: P3, h = 0.045, w = 0.01) => g.bar(a, b, w, h),
        H = 1.02;
      const guard = (p: P3, q: P3) => {
        for (const y of g.mid ? [H, 0.52] : [H]) flat([p[0], y, p[2]], [q[0], y, q[2]], 0.04, 0.012);
        if (g.hi)
          for (const i of range(9)) {
            const t = (i + 0.5) / 9,
              x = mix(p[0], q[0], t),
              z = mix(p[2], q[2], t);
            g.box(by(x, -0.006), by(x, 0.006), 0, H, by(z, -0.006), by(z, 0.006), 'tb');
          }
      };
      g.opt('deck', () => {
        M();
        g.box(0, R1, -0.09, 0, [1, -0.012], R1);
        g.box(0, R1, -0.09, 0, 0.08, 0.092);
        for (const x of [0, 1]) g.box([x, x ? -0.012 : 0], [x, x ? 0 : 0.012], -0.09, 0, 0.08, R1);
        if (g.hi) for (const x of [0.33, 0.66]) g.box([x, -0.005], [x, 0.005], -0.05, -0.01, 0.08, R1, 't');
        g.m('metal_dark', 'paint', 1, 'grate');
        g.poly(
          [
            [0, -0.004, 0.09],
            [R1, -0.004, 0.09],
            [R1, -0.004, R1],
            [0, -0.004, R1],
          ],
          [0, 1, 0],
        );
        M();
        for (const x of [0, 1]) {
          for (const z of [zA, zB] as C[])
            g.box([x, -0.016], [x, 0.016], -0.02, H + 0.01, by(z, -0.016), by(z, 0.016), 'b');
          guard([S(x), 0, zA], [S(x), 0, zB]);
          if (g.mid) flat([S(x), -0.62, 0.02], [S(x), -0.08, [0.82, 0]], 0.05, 0.012);
        }
        guard([0, 0, zB], [R1, 0, zB]);
      });
      g.opt('flight', () => {
        M();
        const x0 = 0.16,
          x1 = 0.86,
          z = (k: number): C => [k ? 0.96 : 0.52, 0];
        for (const k of [0, 1]) flat([S(x0), 0, z(k)], [S(x1), R1, z(k)], 0.17, 0.012);
        g.rep(2, 24, k => {
          void k;
        });
        const T = g.L(13, 7, 0);
        for (let i = 1; i < T; i++) {
          const t = i / T,
            x = x0 + (x1 - x0) * t;
          g.box([x, -0.02], [x, 0.17], [t, -0.012], [t, 0.002], z(0), z(1), g.hi ? 'k' : 'kbl');
        }
        for (const k of g.mid ? [0, 1] : [1]) {
          flat([S(x0), 0.92, z(k)], [S(x1), [1, 0.92], z(k)], 0.035, 0.012);
          if (g.mid)
            for (const t of [0, 0.33, 0.66, 1])
              g.box(
                [x0 + (x1 - x0) * t, -0.01],
                [x0 + (x1 - x0) * t, 0.01],
                [t, 0],
                [t, 0.92],
                by(z(k), -0.01),
                by(z(k), 0.01),
                'tb',
              );
        }
      });
      const ladder = (x: number, y0: C, y1: C, z: C) => {
        M();
        for (const s of [-1, 1])
          g.box([x, s * 0.2 - 0.02], [x, s * 0.2 + 0.02], y0, y1, by(z, -0.006), by(z, 0.006), 'tb');
        const K = g.L(9, 5, 0);
        for (const i of range(K)) {
          const y = mix(y0, y1, (i + 0.5) / K);
          g.hi
            ? g.rod([[x, -0.2], y, z], [[x, 0.2], y, z], 0.01, 5)
            : g.box([x, -0.2], [x, 0.2], by(y, -0.01), by(y, 0.01), by(z, -0.008), by(z, 0.008), 'lr');
        }
      };
      g.opt('drop', () => ladder(0.08, -2.3, 1.05, [1, 0.05]));
      g.opt('top', () => {
        ladder(0.9, 0, [1, 1.2], 0.16);
        if (g.hi)
          for (const s of [-0.2, 0.2])
            g.tube(
              [
                [[0.9, s], [1, 1.2], 0.16],
                [[0.9, s], [1, 1.35], 0.08],
                [[0.9, s], [1, 1.36], -0.12],
                [[0.9, s], [1, 1.2], -0.32],
              ],
              0.018,
              5,
            );
      });
    },
  },

  /** small things on walls, all in metres; origin on the wall. ac: bottom centre of the window opening */
  wall: {
    size: [1, 1, 1],
    n: 1,
    far: [26, 75, 150],
    shadow: 40,
    wall: true,
    least: 1,
    build(g) {
      g.opt('ac', () => {
        g.m('metal_panel', 'fixed', [0.56, 0.54, 0.49]);
        const w = 0.31,
          h = 0.4,
          z = 0.42;
        g.box(-w, w, 0.02, h, -0.12, z, 'k');
        g.m('metal_dark', 'fixed', 0.09, 'louvre');
        g.poly(
          [
            [-w + 0.03, 0.06, z + 0.002],
            [w - 0.03, 0.06, z + 0.002],
            [w - 0.03, h - 0.04, z + 0.002],
            [-w + 0.03, h - 0.04, z + 0.002],
          ],
          [0, 0, 1],
        );
        if (g.mid) {
          for (const s of [-1, 1])
            g.poly(
              [
                [s * (w + 0.002), 0.08, 0.1],
                [s * (w + 0.002), 0.08, z - 0.05],
                [s * (w + 0.002), h - 0.08, z - 0.05],
                [s * (w + 0.002), h - 0.08, 0.1],
              ],
              [s, 0, 0],
            );
          g.m('wood_painted', 'fixed', 0.5);
          for (const s of [-1, 1]) g.box(s < 0 ? -w - 0.24 : w, s < 0 ? -w : w + 0.24, 0.02, h, -0.1, -0.07, 'k');
          g.m('metal_dark', 'fixed', 0.12);
          for (const s of [-1, 1]) g.bar([s * 0.2, -0.28, 0], [s * 0.2, 0.01, z - 0.08], 0.02, 0.02);
        }
      });
      g.opt('ac2', () => {
        g.m('metal_panel', 'fixed', [0.4, 0.39, 0.36]);
        g.box(-0.52, 0.52, 0, 0.4, 0, 0.13, 'k');
        g.m('metal_dark', 'fixed', 0.12, 'louvre');
        g.poly(
          [
            [-0.5, 0.02, 0.132],
            [0.5, 0.02, 0.132],
            [0.5, 0.38, 0.132],
            [-0.5, 0.38, 0.132],
          ],
          [0, 0, 1],
        );
      });
      const dish = (r: number, c: V3) => {
        const n = norm3([0.35, 0.62, 0.7]),
          t = norm3([0.7, 0, -0.35]),
          u: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]],
          P = (a: number, k: number): P3 => {
            const x = Math.cos(a) * k * r,
              y = Math.sin(a) * k * r * 1.08,
              d = 0.22 * r * (k * k - 1);
            return [0, 1, 2].map(i => c[i] + t[i] * x + u[i] * y + n[i] * d) as unknown as P3;
          };
        g.m('metal_panel', 'fixed', [0.42, 0.42, 0.43]);
        g.both(() =>
          g.sheet(g.L(18, 10, 6), g.L(4, 2, 1), (a, b) => P(a * Math.PI * 2, 0.02 + b * 0.98), n, {
            closed: true,
            axis: 2,
          }),
        );
        if (!g.mid) return;
        g.m('metal_dark', 'fixed', 0.16);
        const f = [0, 1, 2].map(i => c[i] + n[i] * r * 0.95 - u[i] * r * 0.25) as V3,
          e = [0, 1, 2].map(i => c[i] - u[i] * r * 1.0) as V3;
        g.bar(e, f, 0.02, 0.025);
        g.box(f[0] - 0.03, f[0] + 0.03, f[1] - 0.03, f[1] + 0.03, f[2] - 0.05, f[2] + 0.02);
      };
      g.opt('dish', () => {
        dish(0.32, [0.1, 0.42, 0.52]);
        if (!g.mid) return;
        g.m('steel', 'fixed', 0.4);
        g.tube(
          [
            [0, 0, 0.01],
            [0, 0.02, 0.2],
            [0.04, 0.2, 0.34],
            [0.08, 0.36, 0.42],
          ],
          0.021,
          g.L(6, 4, 3),
        );
        g.box(-0.07, 0.07, -0.09, 0.09, 0, 0.015, 'k');
      });
      g.opt('lamp', () => {
        g.m('metal_dark', 'fixed', DARK);
        g.box(-0.05, 0.05, -0.02, 0.13, 0, 0.02, 'k');
        g.tube(
          [
            [0, 0.08, 0.02],
            [0, 0.14, 0.09],
            [0, 0.1, 0.13],
          ],
          0.009,
          5,
        );
        g.box(-0.065, 0.065, 0.09, 0.105, 0.065, 0.195);
        g.box(-0.055, 0.055, -0.13, -0.115, 0.075, 0.185);
        if (g.hi)
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ])
            g.box(
              a * 0.05 - 0.005,
              a * 0.05 + 0.005,
              -0.12,
              0.095,
              0.13 + b * 0.05 - 0.005,
              0.13 + b * 0.05 + 0.005,
              'tb',
            );
        g.m('metal_dark', 'fixed', [1, 0.74, 0.44], 'lamp').bare();
        g.box(-0.046, 0.046, -0.115, 0.09, 0.084, 0.176, 'tb');
      });
      g.opt('hood', () => {
        g.m('steel', 'fixed', GALV);
        g.sweep(
          0,
          [
            [0, 0.02],
            [0.2, -0.08],
            [0.2, 0.0],
            [0.03, 0.26],
            [0, 0.26],
          ],
          -0.17,
          0.17,
          { open: true },
        );
        g.m('metal_dark', 'fixed', 0.03);
        g.poly(
          [
            [-0.15, 0.03, 0.01],
            [0.15, 0.03, 0.01],
            [0.15, -0.07, 0.19],
            [-0.15, -0.07, 0.19],
          ],
          [0, -1, 0],
        );
      });
      g.opt('meter', () => {
        g.m('metal_dark', 'fixed', [0.3, 0.31, 0.31]);
        g.box(-0.14, 0.14, -0.2, 0.2, 0, 0.13, 'k');
        g.rod([0, 0.2, 0.05], [0, 1.6, 0.05], 0.028);
        if (g.mid) {
          g.m('metal_dark', 'fixed', [0.33, 0.34, 0.33]);
          g.sweep(
            2,
            arc(0, 0.04, 0.085, 0, 360, g.L(16, 10, 6))
              .slice(0, g.L(16, 10, 6))
              .map(p => p as [number, number]),
            0.13,
            0.23,
            { caps: 'b' },
          );
        }
      });
      g.opt('camera', () => {
        if (!g.mid) return;
        g.m('metal_panel', 'fixed', 0.6);
        g.box(-0.03, 0.03, -0.03, 0.03, 0, 0.1, 'k');
        g.box(-0.035, 0.035, -0.09, -0.02, 0.04, 0.26);
        g.m('metal_dark', 'fixed', 0.01);
        g.box(-0.028, 0.028, -0.083, -0.027, 0.26, 0.262, 'k');
      });
      g.opt('box', () => {
        g.m('metal_dark', 'fixed', [0.24, 0.245, 0.24]);
        g.box(-0.2, 0.2, -0.28, 0.28, 0, 0.15, 'k');
        if (g.mid) g.rod([0.1, 0.28, 0.06], [0.1, 1.9, 0.06], 0.016, 5);
      });
      // cylinder that lights a pier upwards and downwards, origin at its middle
      g.opt('wash', () => {
        g.m('metal_dark', 'fixed', [0.05, 0.043, 0.036]);
        g.lathe(
          0,
          0.14,
          [
            [0.06, -0.17],
            [0.06, 0.17],
          ],
          g.L(16, 9, 5),
        );
        if (g.mid) g.box(-0.03, 0.03, -0.05, 0.05, 0, 0.09, 'k');
        g.m('metal_dark', 'fixed', [1, 0.78, 0.5], 'lamp').bare();
        for (const s of [-1, 1]) {
          const n = g.L(12, 8, 5);
          g.poly(
            range(n).map(
              i => [Math.cos((i / n) * 6.2832) * 0.05, s * 0.162, 0.14 + Math.sin((i / n) * 6.2832) * 0.05] as P3,
            ),
            [0, s, 0],
          );
        }
      });
      // fir wreath with a red bow, for doors in December
      g.opt('wreath', () => {
        const n = g.L(18, 10, 6);
        g.m('stucco', 'fixed', [0.02, 0.048, 0.02], 'leaf').bare();
        g.tube(
          arc(0, 0, 0.2, 0, 360, n)
            .slice(0, n)
            .map(([x, y]) => [x, y, 0.055] as P3),
          g.hi ? range(n).map(i => 0.052 + 0.014 * (i % 2)) : 0.058,
          g.L(7, 5, 3),
          true,
        );
        if (!g.mid) return;
        g.m('stucco', 'fixed', [0.4, 0.012, 0.018]).bare();
        for (const s of [-1, 1]) {
          g.poly(
            [
              [0, -0.2, 0.118],
              [s * 0.105, -0.145, 0.13],
              [s * 0.105, -0.245, 0.13],
            ],
            [0, 0, 1],
          );
          g.poly(
            [
              [0, -0.2, 0.115],
              [s * 0.025, -0.36, 0.11],
              [s * 0.085, -0.345, 0.11],
            ],
            [0, 0, 1],
          );
        }
        g.box(-0.018, 0.018, -0.218, -0.182, 0.1, 0.13, 'k');
      });
    },
  },

  /** pipes. down: y = length, N = straps; gutter: x = length; duct: y = length, N = joints */
  pipe: {
    size: [1, 6, 1],
    n: 4,
    far: [30, 100, 180],
    shadow: 60,
    wall: true,
    least: 2,
    build(g) {
      g.opt('down', () => {
        g.m('metal_panel', 'paint', 0.95);
        const a = 0.045,
          z0 = 0.03,
          z1 = 0.1;
        g.box(-a, a, 0.16, [1, -0.3], z0, z1, 'tb');
        if (!g.mid) return;
        g.bar([0, 0.18, 0.065], [0, 0.04, 0.22], 0.09, 0.07);
        g.bar([0, [1, -0.32], 0.065], [0, [1, 0], 0.3], 0.09, 0.07);
        if (g.hi) {
          for (const x of [-0.022, 0.022]) g.box(x - 0.008, x + 0.008, 0.18, [1, -0.32], z1, z1 + 0.006, 'ktb');
          g.rep(2, 12, () => g.box(-0.062, 0.062, MID, [0.5, 0.03], 0, z1 + 0.012, 'k'));
        }
      });
      g.opt('gutter', () => {
        g.m('metal_panel', 'paint', 0.95);
        g.both(() => {
          for (const [p, q, n] of [
            [
              [0, 0],
              [0.085, 0],
              [0, -1, 0],
            ],
            [
              [0.085, 0],
              [0.095, 0.045],
              [0, -0.2, 1],
            ],
            [
              [0.095, 0.045],
              [0.125, 0.085],
              [0, -1, 1],
            ],
            [
              [0.125, 0.085],
              [0.125, 0.115],
              [0, 0, 1],
            ],
          ] as [number[], number[], V3][])
            g.poly(
              [
                [0, p[1], p[0]],
                [R1, p[1], p[0]],
                [R1, q[1], q[0]],
                [0, q[1], q[0]],
              ],
              n,
            );
        });
        if (g.mid)
          for (const x of [0, 1])
            g.sweep(
              0,
              [
                [0, 0],
                [0.085, 0],
                [0.095, 0.045],
                [0.125, 0.085],
                [0.125, 0.115],
                [0, 0.115],
              ],
              [x, x ? -0.004 : 0],
              [x, x ? 0 : 0.004],
            );
      });
      g.opt('duct', () => {
        g.m('steel', 'fixed', GALV);
        const r = 0.17,
          z = 0.24,
          s = g.L(16, 9, 5);
        g.lathe(
          0,
          z,
          [
            [r, 0],
            [r, R1],
          ],
          s,
        );
        if (g.hi)
          g.rep(2, 12, () =>
            g.lathe(
              0,
              z,
              [
                [r, 0.02],
                [r + 0.012, 0.024],
                [r + 0.012, 0.05],
                [r, 0.054],
              ],
              s,
            ),
          );
        if (g.mid) {
          g.tube(
            [
              [0, 0.02, z],
              [0, -0.16, z - 0.03],
              [0, -0.24, z - 0.26],
            ],
            r,
            s,
          );
          g.lathe(
            0,
            z,
            [
              [r, R1],
              [r + 0.05, [1, 0.04]],
              [r + 0.16, [1, 0.12]],
              [r + 0.2, [1, 0.3]],
              [r + 0.08, [1, 0.46]],
              [0, [1, 0.5]],
            ],
            s,
          );
        }
      });
      g.opt('conduit', () => {
        g.m('metal_dark', 'fixed', 0.2);
        g.box(-0.014, 0.014, 0, R1, 0.01, 0.038, 'tbk');
      });
    },
  },

  /** timber or metal bay window hung on an upper floor; N storeys, y = all of them, z = depth. Its openings follow the
   *  usual window heights of a storey */
  oriel: {
    size: [2.5, 3.35, 0.78],
    n: 1,
    far: [40, 130, 320],
    shadow: 130,
    wall: true,
    reach: 0.8,
    least: 2,
    build(g) {
      const A: C[] = [0, S(0.22), S(0.78), R1],
        Z: C[] = [0, R1, R1, 0],
        N3: V3[] = [
          [-0.82, 0, 0.58],
          [0, 0, 1],
          [0.82, 0, 0.58],
        ],
        ring = (o: number): [C, C][] => [
          [by(0, -o), 0],
          [
            [0.22, -o * 0.5],
            [1, o],
          ],
          [
            [0.78, o * 0.5],
            [1, o],
          ],
          [[1, o], 0],
        ];
      const band = (y0: C, y1: C, o: number, o1 = o, skip = '') => {
        const a = ring(o),
          b = ring(o1);
        for (let i = 0; i < 3; i++)
          g.poly(
            [
              [a[i][0], y0, a[i][1]],
              [a[i + 1][0], y0, a[i + 1][1]],
              [b[i + 1][0], y1, b[i + 1][1]],
              [b[i][0], y1, b[i][1]],
            ],
            [N3[i][0], o1 > o ? -0.6 : o1 < o ? 0.6 : 0, N3[i][2]],
          );
        if (!skip.includes('t'))
          g.poly(
            b.map(p => [p[0], y1, p[1]] as P3),
            [0, 1, 0],
          );
        if (!skip.includes('b'))
          g.poly(
            a.map(p => [p[0], y0, p[1]] as P3),
            [0, -1, 0],
          );
      };
      g.opt('body', () =>
        g.rep(2, 3, () => {
          const y0 = 0.235,
            y1 = 0.855;
          g.m('wood_painted', 'paint');
          band(0, S(y0), 0, 0, 'tb');
          band(S(y1), R1, 0, 0, 'tb');
          band(S(y0 - 0.025), S(y0), 0.035);
          if (g.hi) band(S(0.955), S(0.985), 0.03);
          for (let i = 0; i < 3; i++) {
            const P = (t: number, dt: number, y: C, d: number): P3 => {
                const a = mix(A[i], A[i + 1], t),
                  z = mix(Z[i], Z[i + 1], t),
                  k: V3 = i === 1 ? [1, 0, 0] : i ? [0.58, 0, -0.82] : [0.58, 0, 0.82];
                return [by(a, k[0] * dt - N3[i][0] * d), y, by(z, k[2] * dt - N3[i][2] * d)];
              },
              f = 0.075,
              q = (t0: number, d0: number, t1: number, d1: number, a: C, b: C, d: number) =>
                g.poly([P(t0, d0, a, d), P(t1, d1, a, d), P(t1, d1, b, d), P(t0, d0, b, d)], N3[i]);
            g.m('wood_painted', 'paint');
            q(0, 0, 0, f, S(y0), S(y1), 0);
            q(1, -f, 1, 0, S(y0), S(y1), 0);
            if (g.hi) {
              g.poly([P(0, f, S(y0), 0), P(0, f, S(y0), 0.07), P(0, f, S(y1), 0.07), P(0, f, S(y1), 0)], [1, 0, 0.2]);
              g.poly(
                [P(1, -f, S(y0), 0), P(1, -f, S(y0), 0.07), P(1, -f, S(y1), 0.07), P(1, -f, S(y1), 0)],
                [-1, 0, 0.2],
              );
              g.poly([P(0, f, S(y1), 0), P(1, -f, S(y1), 0), P(1, -f, S(y1), 0.07), P(0, f, S(y1), 0.07)], [0, -1, 0]);
            }
            g.m('steel', 'fixed', 1, 'glass').bare();
            const w = g.mid ? 0.07 : 0.004;
            g.poly(
              [P(0, f * 0.9, S(y0), w), P(1, -f * 0.9, S(y0), w), P(1, -f * 0.9, S(y1), w), P(0, f * 0.9, S(y1), w)],
              N3[i],
              [0, 1, 1, 0],
            );
            if (!g.mid) continue;
            g.m('wood_painted', 'paint', 0.95);
            const s = 0.045;
            q(0, f, 1, -f, S(0.535), [0.535, s], 0.035);
            if (g.hi) {
              q(0, f, 0, f + s, S(y0), S(y1), 0.05);
              q(1, -f - s, 1, -f, S(y0), S(y1), 0.05);
              q(0, f, 1, -f, S(y0), [y0, s * 1.4], 0.05);
              q(0, f, 1, -f, [y1, -s], S(y1), 0.05);
            }
            if (i === 1) q(0.5, -0.04, 0.5, 0.04, S(y0), S(y1), 0.02);
            if (g.hi) {
              g.m('wood_painted', 'accent');
              const a = S(0.045),
                b = S(0.19);
              q(0, f, 1, -f, a, b, -0.012);
              g.m('wood_painted', 'paint', 0.9);
              q(0, f + 0.05, 1, -f - 0.05, [0.045, 0.045], [0.19, -0.045], -0.02);
            }
          }
        }),
      );
      g.opt('crown', () => {
        g.m('wood_painted', 'trim');
        band([1, -0.03], [1, 0.05], 0.05, 0.08);
        band([1, 0.05], [1, 0.16], 0.13, 0.2);
        band([1, 0.16], [1, 0.22], 0.22);
      });
      g.opt('hip', () => {
        g.m('wood_painted', 'trim');
        band([1, -0.02], [1, 0.07], 0.09, 0.14);
        g.m('copper', 'paint');
        const a = ring(0.17),
          t: P3[] = [
            [S(0.12), [1, 0.62], 0],
            [S(0.34), [1, 0.62], 0.02],
            [S(0.66), [1, 0.62], 0.02],
            [S(0.88), [1, 0.62], 0],
          ];
        for (let i = 0; i < 3; i++)
          g.poly(
            [[a[i][0], [1, 0.07], a[i][1]], [a[i + 1][0], [1, 0.07], a[i + 1][1]], t[i + 1], t[i]],
            [N3[i][0], 0.8, N3[i][2]],
          );
      });
      g.opt('base', () => {
        g.m('wood_painted', 'trim');
        band(-0.07, 0.03, 0.04, 0.07);
        if (!g.mid) return;
        g.m('wood_painted', 'paint', 0.92);
        const a = ring(-0.02),
          H = [-0.07, -0.16, -0.3, -0.42],
          K = [1, 0.86, 0.5, 0.06];
        for (let j = 0; j < 3; j++)
          for (let i = 0; i < 3; i++) {
            const q = (e: number, l: number): P3 => [
              mix([0.5, 0], a[e][0], 0.35 + 0.65 * K[l]),
              H[l],
              mix(0, a[e][1], K[l]),
            ];
            g.poly([q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)], [N3[i][0], -0.7, N3[i][2]]);
          }
      });
    },
  },
};

function norm3(a: V3): V3 {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
}
