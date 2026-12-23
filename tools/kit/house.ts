/** Porches, stoops, gables and front yards of Toronto houses. Sizes are nominal; see geo.ts. */
import { arc, by, Geo, MID, mix, R1, range, type C, type P3, type V3 } from './geo.ts';

export interface Model {
  size: V3;
  n: number;
  /** metres where LOD 0, 1, 2 end */
  far: number[];
  /** casts sun shadows up to here */
  shadow: number;
  /** for the baked occlusion: there is a wall behind (z = 0), a floor below (y = 0) */
  wall?: boolean;
  ground?: boolean;
  reach?: number;
  /** smallest value the largest side will have, for the culling sphere */
  least: number;
  build(g: Geo): void;
}

const WHITE = 0.78,
  IRON: [number, number, number] = [0.028, 0.028, 0.03];

/** outline of a sawn scroll, share of depth and height, from the wall at the bottom to the top edge */
export const SCROLL: [number, number][] = [
  [0, 0],
  [0.2, 0],
  [0.36, 0.035],
  [0.45, 0.11],
  [0.43, 0.21],
  [0.34, 0.3],
  [0.35, 0.42],
  [0.48, 0.54],
  [0.7, 0.65],
  [0.91, 0.76],
  [1, 0.87],
  [1, 1],
  [0, 1],
];

const SCROLL1: [number, number][] = [
  [0, 0],
  [0.36, 0.03],
  [0.43, 0.2],
  [0.35, 0.4],
  [0.95, 0.8],
  [1, 1],
  [0, 1],
];

export const scroll = (g: Geo) => (g.hi ? SCROLL : SCROLL1);
const sq = (g: Geo, r: number, y0: C, y1: C, skip = '') => g.box(-r, r, y0, y1, -r, r, skip);

export const house: Record<string, Model> = {
  /** porch post, origin at the centre of its foot, y = height */
  post: {
    size: [1, 2.6, 1],
    n: 1,
    far: [26, 90, 240],
    shadow: 110,
    ground: true,
    least: 1.4,
    build(g) {
      g.opt('square', () => {
        g.m('wood_painted', 'paint');
        sq(g, 0.062, 0, R1, g.mid ? 'tb' : 'tb');
        if (!g.mid) return;
        sq(g, 0.088, 0, 0.17, 'b');
        sq(g, 0.076, 0.17, 0.195, 'b');
        sq(g, 0.098, [1, -0.06], R1, '');
        sq(g, 0.078, [1, -0.1], [1, -0.06], 't');
        if (g.hi) sq(g, 0.074, [1, -0.34], [1, -0.31]);
      });
      g.opt('turned', () => {
        g.m('wood_painted', 'paint');
        if (!g.mid) return void sq(g, 0.05, 0, R1, 'tb');
        sq(g, 0.066, 0, 0.72, 'b');
        sq(g, 0.066, [1, -0.42], R1, '');
        const h = (t: number): C => [t, 0.72 * (1 - t) - 0.42 * t];
        g.lathe(
          0,
          0,
          g.hi
            ? [
                [0.05, h(0)],
                [0.064, h(0.02)],
                [0.05, h(0.045)],
                [0.036, h(0.075)],
                [0.055, h(0.13)],
                [0.063, h(0.22)],
                [0.055, h(0.36)],
                [0.043, h(0.6)],
                [0.035, h(0.84)],
                [0.05, h(0.87)],
                [0.036, h(0.9)],
                [0.036, h(0.93)],
                [0.062, h(0.96)],
                [0.05, h(1)],
              ]
            : [
                [0.05, h(0)],
                [0.04, h(0.08)],
                [0.06, h(0.22)],
                [0.036, h(0.84)],
                [0.055, h(1)],
              ],
          g.L(12, 6, 4),
        );
      });
      g.opt('tuscan', () => {
        g.m('wood_painted', 'paint', WHITE);
        const s = g.L(20, 10, 5);
        if (g.mid) {
          sq(g, 0.175, 0, 0.06, 'b');
          sq(g, 0.18, [1, -0.065], R1);
          g.lathe(
            0,
            0,
            g.hi
              ? [
                  [0.155, 0.06],
                  [0.166, 0.085],
                  [0.155, 0.115],
                  [0.142, 0.125],
                  [0.138, 0.15],
                  [0.14, [0.33, 0]],
                  [0.131, [0.62, 0]],
                  [0.112, [1, -0.24]],
                  [0.124, [1, -0.225]],
                  [0.124, [1, -0.205]],
                  [0.112, [1, -0.195]],
                  [0.112, [1, -0.13]],
                  [0.13, [1, -0.115]],
                  [0.158, [1, -0.066]],
                ]
              : [
                  [0.158, 0.06],
                  [0.14, 0.14],
                  [0.138, [0.4, 0]],
                  [0.112, [1, -0.2]],
                  [0.155, [1, -0.066]],
                ],
            s,
          );
        } else
          g.lathe(
            0,
            0,
            [
              [0.142, 0],
              [0.12, R1],
            ],
            s,
          );
      });
      // brick pier up to the railing and the tapered column that stands on it: two instances, so that both keep their
      // proportions
      g.opt('pier', () => {
        g.m('brick_red', 'wall', 1, 'brick');
        sq(g, 0.21, 0, [1, -0.08], 'tb');
        g.m('limestone', 'trim');
        sq(g, 0.265, [1, -0.08], R1);
        if (g.hi) sq(g, 0.235, [1, -0.11], [1, -0.08], 't');
      });
      g.opt('taper', () => {
        g.m('wood_painted', 'paint');
        const a = 0.15,
          b = 0.105;
        for (const [x, z] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const c = (r: number, y: C, s: number): P3 => (x ? [x * r, y, s * r] : [s * r, y, z * r]);
          g.poly([c(a, 0, -1), c(a, 0, 1), c(b, [1, -0.05], 1), c(b, [1, -0.05], -1)], [x, 0, z]);
        }
        if (!g.mid) return;
        sq(g, 0.17, 0, 0.09, 'b');
        sq(g, 0.155, [1, -0.06], R1);
        if (g.hi) sq(g, 0.125, [1, -0.14], [1, -0.115]);
      });
      g.opt('lace', () => {
        g.m('metal_dark', 'paint', 1);
        const w = 0.125;
        if (!g.mid) {
          g.m('metal_dark', 'paint', 1, 'iron');
          g.poly(
            [
              [-w, 0, 0],
              [w, 0, 0],
              [w, R1, 0],
              [-w, R1, 0],
            ],
            [0, 0, 1],
            [-1, 1, 1, -1],
          );
          return;
        }
        for (const s of [-1, 1]) g.box(s * w - 0.009, s * w + 0.009, 0, R1, -0.009, 0.009, 'tb');
        for (const y of [0.05, [0.5, 0], [1, -0.05]] as C[])
          g.box(-w, w, by(y, -0.006), by(y, 0.006), -0.008, 0.008, 'lr');
        if (g.hi) {
          const M = 6;
          for (let i = 0; i < M; i++) {
            const c = (t: number): C => mix(0.05, [1, -0.05], (i + t) / M),
              s = i % 2 ? 1 : -1,
              P = (x: number, t: number): P3 => [x * w * s, c(t), 0];
            g.tube(
              [
                P(0.1, 0.42),
                P(-0.25, 0.36),
                P(-0.42, 0.22),
                P(-0.05, 0.08),
                P(0.5, 0.12),
                P(0.86, 0.32),
                P(0.5, 0.5),
                P(-0.5, 0.5),
                P(-0.86, 0.68),
                P(-0.5, 0.88),
                P(0.05, 0.92),
                P(0.42, 0.78),
                P(0.25, 0.64),
                P(-0.1, 0.58),
              ],
              0.0065,
              4,
            );
          }
        } else {
          g.m('metal_dark', 'paint', 1, 'iron');
          g.poly(
            [
              [-w, 0, 0],
              [w, 0, 0],
              [w, R1, 0],
              [-w, R1, 0],
            ],
            [0, 0, 1],
            [-1, 1, 1, -1],
          );
        }
      });
      g.opt('pole', () => {
        g.m('metal_dark', 'paint');
        g.lathe(
          0,
          0,
          [
            [0.038, 0],
            [0.038, R1],
          ],
          g.L(10, 6, 4),
        );
        if (g.hi) {
          sq(g, 0.08, 0, 0.012, 'b');
          sq(g, 0.08, [1, -0.012], R1, '');
        }
      });
    },
  },

  /** railing or fence, x along, y = height, centred on z = 0. N = pickets */
  rail: {
    size: [1.7, 0.92, 1],
    n: 14,
    far: [24, 80, 200],
    shadow: 55,
    ground: true,
    least: 0.9,
    build(g) {
      const cutout = (y0: C, y1: C, wide: number) => g.row(0, R1, y0, y1, 0, wide);
      const wood = (turned: boolean) => {
        g.m('wood_painted', 'paint');
        if (!g.mid) {
          g.m('wood_painted', 'paint', 1, 'pickets');
          cutout(0.05, R1, 0.045);
          return;
        }
        g.box(0, R1, [1, -0.05], R1, -0.045, 0.045);
        g.box(0, R1, [1, -0.1], [1, -0.05], -0.026, 0.026, 'tlr');
        g.box(0, R1, 0.09, 0.15, -0.026, 0.026, 'lr');
        if (g.hi)
          g.rep(1, 24, () =>
            turned
              ? g.lathe(
                  [0.5, 0],
                  0,
                  [
                    [0.017, 0.15],
                    [0.017, 0.22],
                    [0.026, 0.24],
                    [0.014, 0.27],
                    [0.03, [0.36, 0]],
                    [0.02, [0.55, 0]],
                    [0.013, [1, -0.27]],
                    [0.024, [1, -0.24]],
                    [0.017, [1, -0.22]],
                    [0.017, [1, -0.1]],
                  ],
                  7,
                )
              : g.box([0.5, -0.0175], [0.5, 0.0175], 0.15, [1, -0.1], -0.0175, 0.0175, 'tb'),
          );
        else {
          g.m('wood_painted', 'paint', 1, 'pickets');
          cutout(0.15, [1, -0.1], turned ? 0.042 : 0.035);
        }
      };
      g.opt('picket', () => wood(false));
      g.opt('turned', () => wood(true));
      g.opt('iron', () => {
        g.m('metal_dark', 'paint');
        if (g.mid) {
          g.box(0, R1, [1, -0.014], R1, -0.021, 0.021);
          g.box(0, R1, 0.085, 0.099, -0.014, 0.014, 'lr');
          g.box(0, R1, [1, -0.13], [1, -0.118], -0.012, 0.012, 'lr');
        }
        if (g.hi)
          g.rep(1, 24, k => {
            g.box([0.5, -0.0065], [0.5, 0.0065], 0.085, [1, -0.014], -0.0065, 0.0065, 'tb');
            if (k % 3 === 1) g.ball([[0.5, 0], [0.5, 0], 0], [0.02, 0.026, 0.02], 6, 3);
          });
        else {
          g.m('metal_dark', 'paint', 1, 'pickets');
          cutout(0.05, R1, 0.014);
        }
      });
      g.opt('spear', () => {
        g.m('metal_dark', 'paint');
        if (g.mid) {
          g.box(0, R1, [1, -0.2], [1, -0.175], -0.02, 0.02, 'lr');
          g.box(0, R1, 0.1, 0.125, -0.02, 0.02, 'lr');
          for (const x of [0, 1]) {
            g.box([x, -0.024], [x, 0.024], 0, [1, 0.02], -0.024, 0.024, 'b');
            if (g.hi) g.ball([[x, 0], [1, 0.05], 0], 0.036, 8, 5);
          }
        }
        if (g.hi)
          g.rep(1, 24, () => {
            g.box([0.5, -0.008], [0.5, 0.008], 0.03, [1, -0.09], -0.008, 0.008, 'tb');
            const y0: C = [1, -0.1],
              y1: C = [1, -0.07];
            for (const [a, b] of [
              [1, 0],
              [0, 1],
              [-1, 0],
              [0, -1],
            ]) {
              const c: P3 = [[0.5, a * 0.02], y1, b * 0.02],
                d: P3 = [[0.5, -b * 0.02], y1, a * 0.02];
              g.poly([c, d, [[0.5, 0], R1, 0]], [a - b, 0.4, a + b]);
              g.poly([c, d, [[0.5, 0], y0, 0]], [a - b, -0.6, a + b]);
            }
          });
        else {
          g.m('metal_dark', 'paint', 1, 'pickets');
          cutout(0.03, [1, -0.02], 0.018);
        }
      });
      g.opt('board', () => {
        g.m('wood', 'paint', 1, g.mid ? 'none' : 'planks');
        if (g.mid)
          g.rep(1, 24, k =>
            g.box(
              [0, 0.004],
              [1, -0.004],
              0.04 + (k % 3) * 0.006,
              [1, -0.03 - (k % 4) * 0.004],
              -0.011,
              0.011,
              g.hi ? 'b' : 'btlr',
            ),
          );
        else g.box(0, R1, 0, R1, -0.012, 0.012, 'b');
        if (!g.mid) return;
        g.box(0, R1, [1, -0.03], [1, 0.008], -0.045, 0.045);
        for (const y of [0.22, [1, -0.3]] as C[]) g.box(0, R1, y, by(y, 0.085), -0.05, -0.011, 'lr');
        g.box(-0.045, 0.045, 0, [1, 0.03], -0.1, -0.011, 'b');
      });
      g.opt('steel', () => {
        g.m('metal_dark', 'paint');
        g.box(0, R1, [1, -0.02], R1, -0.025, 0.025);
        for (const x of [0, 1]) g.box([x, -0.02], [x, 0.02], 0, R1, -0.02, 0.02, 'b');
        if (g.mid)
          for (const i of range(6)) {
            const y: C = [0.12 + i * 0.135, 0];
            g.hi
              ? g.rod([0, y, 0], [R1, y, 0], 0.007, 5)
              : g.box(0, R1, by(y, -0.006), by(y, 0.006), -0.006, 0.006, 'lr');
          }
      });
      g.opt('glass', () => {
        g.m('steel', 'fixed', 0.5);
        g.box(0, R1, [1, -0.03], R1, -0.022, 0.022);
        if (g.mid) for (const x of [0, 1]) g.box([x, -0.02], [x, 0.02], 0, R1, -0.02, 0.02, 'b');
        g.m('steel', 'fixed', [0.1, 0.13, 0.13], 'glass').bare();
        g.box(0.03, [1, -0.03], 0.08, [1, -0.05], -0.006, 0.006, 'tblr');
      });
      // patio fence: level cedar boards on black posts
      g.opt('slat', () => {
        const B = 6,
          y = (t: number): C => mix(0.09, [1, -0.035], t);
        g.m('wood', 'paint');
        if (g.mid)
          for (const i of range(B)) {
            g.tint(0.86 + 0.07 * ((i * 3) % 5));
            g.box(0.003, [1, -0.003], y(i / B), by(y((i + 1) / B), -0.02), -0.01, 0.012, g.hi ? '' : 'lrk');
          }
        else g.m('wood', 'paint', 1, 'planks').turn().box(0, R1, 0.09, [1, -0.035], -0.01, 0.012, 'b');
        if (g.mid) {
          g.tint(1);
          g.box(0, R1, [1, -0.035], R1, -0.06, 0.035, g.hi ? '' : 'lr');
        }
        g.m('metal_dark', 'fixed', 0.03);
        for (const x of g.mid ? [0, 1] : [0])
          g.box([x, x ? -0.055 : 0], [x, x ? 0 : 0.055], 0, [1, -0.035], -0.07, -0.01, 'bt');
      });
      // bulbs on a wire from post to post, y = height of its ends. They burn while the sign in the low bits of the seed
      // does
      g.opt('lights', () => {
        const n = g.L(14, 8, 4),
          B = 9,
          P = (t: number, d = 0): P3 => [[t, 0], [1, -0.88 * t * (1 - t) - d], 0];
        if (g.mid) {
          g.m('metal_dark', 'fixed', 0.02).bare();
          g.tube(
            range(n + 1).map(i => P(i / n)),
            0.005,
            3,
            false,
            false,
          );
        }
        for (const i of range(B)) {
          const t = (i + 0.5) / B;
          if (g.hi) {
            g.m('metal_dark', 'fixed', 0.03).bare();
            g.rod(P(t), P(t, 0.05), 0.013, 6);
          }
          g.m('metal_dark', 'sign', 1, 'lamp').bare();
          g.ball(P(t, 0.078), [0.028, 0.034, 0.028], g.L(8, 5, 4), g.L(5, 3, 2));
        }
      });
      // holiday lights: N bulbs on a tight wire at y = 0, or on short strands like icicles. They grow a little with the
      // distance and end as a faint line
      const holiday = (drop: (k: number) => number) => {
        if (!g.mid) {
          g.m('metal_dark', 'paint', 0.16, 'bulb').bare();
          g.box(0, R1, -0.075 - drop(1), -0.035, -0.012, 0.012, 'lr');
          return;
        }
        g.m('metal_dark', 'paint', 1, 'bulb').bare();
        g.rep(1, 24, k => {
          const y = -0.05 - drop(k);
          g.hi
            ? g.ball([[0.5, 0], y, 0], [0.014, 0.03, 0.014], 5, 3)
            : g.box([0.5, -0.018], [0.5, 0.018], y - 0.028, y + 0.028, -0.018, 0.018, 'tb');
        });
        if (!g.hi) return;
        g.m('metal_dark', 'fixed', 0.03).bare();
        g.box(0, R1, -0.004, 0.004, -0.004, 0.004, 'lr');
        g.rep(1, 24, k => {
          if (drop(k)) g.box([0.5, -0.002], [0.5, 0.002], -0.03 - drop(k), 0, -0.002, 0.002, 'tb');
        });
      };
      g.opt('string', () => holiday(() => 0));
      g.opt('icicle', () => holiday(k => [0, 0.17, 0.36, 0.08, 0.26, 0.45, 0.13][k % 7]));
      // LED strip under a handrail
      g.opt('strip', () => {
        const w = g.L(0.007, 0.011, 0.022);
        g.m('metal_dark', 'paint', g.L(0.34, 0.22, 0.11), 'bulb').bare();
        g.box(0, R1, -2 * w, 0, -w, w, g.hi ? '' : 'lr');
      });
    },
  },

  /** a flight of N steps. Origin at the foot, z runs toward the house, y = height, z = run */
  steps: {
    size: [1.35, 0.78, 1.15],
    n: 4,
    far: [30, 160],
    shadow: 60,
    ground: true,
    least: 0.9,
    build(g) {
      g.opt('wood', () => {
        g.rep(6, 8, k => {
          g.m('wood_painted', 'accent');
          g.box(-0.03, [1, 0.03], [1, -0.038], R1, -0.028, [1, 0.004], g.hi ? 'k' : 'kb');
          g.m('wood_painted', 'paint', 0.95);
          g.poly(
            [
              [0, 0, 0.004],
              [R1, 0, 0.004],
              [R1, [1, -0.03], 0.004],
              [0, [1, -0.03], 0.004],
            ],
            [0, 0, -1],
          );
          if (g.mid)
            for (const x of [0, 1])
              g.poly(
                [
                  [[x, 0], [-k, 0], 0.004],
                  [[x, 0], [-k, 0], R1],
                  [[x, 0], [1, -0.03], R1],
                  [[x, 0], [1, -0.03], 0.004],
                ],
                [x ? 1 : -1, 0, 0],
              );
        });
      });
      g.opt('stone', () =>
        g.rep(6, 8, k => {
          g.m('concrete', 'fixed', [0.36, 0.345, 0.32]);
          g.poly(
            [
              [0, 0, 0],
              [R1, 0, 0],
              [R1, R1, 0],
              [0, R1, 0],
            ],
            [0, 0, -1],
          );
          g.poly(
            [
              [0, R1, 0],
              [R1, R1, 0],
              [R1, R1, R1],
              [0, R1, R1],
            ],
            [0, 1, 0],
          );
          for (const x of [0, 1])
            g.poly(
              [
                [[x, 0], [-k, 0], 0],
                [[x, 0], [-k, 0], R1],
                [[x, 0], R1, R1],
                [[x, 0], R1, 0],
              ],
              [x ? 1 : -1, 0, 0],
            );
        }),
      );
      g.opt('skirt', () => {
        g.m('brick_red', 'wall', 1, 'brick');
        for (const x of [0, 1]) {
          const a: C = [x, x ? 0 : -0.2],
            b: C = [x, x ? 0.2 : 0];
          g.box(a, b, 0, [1, 0.02], 0, R1, 'bk');
          g.m('concrete', 'fixed', [0.4, 0.38, 0.35]);
          g.box(by(a, -0.03), by(b, 0.03), [1, 0.02], [1, 0.1], -0.03, R1, 'k');
          g.m('brick_red', 'wall', 1, 'brick');
        }
      });
    },
  },

  /** porch floor, origin at the wall; y = floor height, z = depth */
  deck: {
    size: [2.6, 0.78, 1.9],
    n: 1,
    far: [32, 180],
    shadow: 50,
    wall: true,
    ground: true,
    least: 1.2,
    build(g) {
      // floor boards run from the wall to the street, so that rain runs off along them
      const lip = 0.045;
      g.opt('wood', () => {
        g.m('wood_painted', 'accent', 1, 'planks');
        const Z: C[] = g.mid ? [0, [0.1, 0], [0.45, 0], [1, lip]] : [0, [1, lip]];
        for (let i = 0; i + 1 < Z.length; i++)
          g.poly(
            [
              [[0, -lip], R1, Z[i]],
              [[1, lip], R1, Z[i]],
              [[1, lip], R1, Z[i + 1]],
              [[0, -lip], R1, Z[i + 1]],
            ],
            [0, 1, 0],
          );
        g.m('wood_painted', 'accent');
        g.box([0, -lip], [1, lip], [1, -0.035], R1, 0, [1, lip], g.hi ? 'tk' : 'tkb');
        g.m('wood_painted', 'paint');
        g.box(0, R1, [1, -0.23], [1, -0.035], 0, R1, 'tkb');
      });
      g.opt('lattice', () => {
        if (g.mid) {
          g.m('soil', 'fixed', 0.02).bare();
          g.box(0.12, [1, -0.12], 0, [1, -0.2], 0, [1, -0.12], 'tkb');
          g.m('wood_painted', 'paint');
          for (const x of [0, 1])
            g.box([x, x ? -0.1 : 0], [x, x ? 0 : 0.1], 0, [1, -0.22], [1, -0.1], [1, -0.004], 'tb');
          g.box(0, R1, 0.02, 0.1, [1, -0.03], [1, -0.006], 'lr');
        }
        g.m('wood_painted', 'paint', 1, 'lattice');
        const y1: C = [1, -0.22];
        g.poly(
          [
            [0, 0.02, [1, -0.02]],
            [R1, 0.02, [1, -0.02]],
            [R1, y1, [1, -0.02]],
            [0, y1, [1, -0.02]],
          ],
          [0, 0, 1],
        );
        for (const x of [0, 1])
          g.poly(
            [
              [[x, x ? -0.01 : 0.01], 0.02, 0],
              [[x, x ? -0.01 : 0.01], 0.02, R1],
              [[x, x ? -0.01 : 0.01], y1, R1],
              [[x, x ? -0.01 : 0.01], y1, 0],
            ],
            [x ? 1 : -1, 0, 0],
          );
      });
      g.opt('brick', () => {
        g.m('brick_red', 'wall', 1, 'brick');
        g.box(0.03, [1, -0.03], 0, [1, -0.11], 0, [1, -0.03], 'tkb');
        g.m('concrete', 'fixed', [0.4, 0.385, 0.355]);
        g.box([0, -lip], [1, lip], [1, -0.11], R1, 0, [1, lip], 'k');
      });
      g.opt('stone', () => {
        g.m('concrete', 'fixed', [0.33, 0.315, 0.29]);
        g.box(0, R1, 0, R1, 0, R1, 'kb');
      });
    },
  },

  /** porch roof. Origin at the wall, y = 0 is the underside of the beam, size y = rise of the roof above the cornice, z
   *  = depth to the outside of the posts */
  porch: {
    size: [2.6, 0.7, 1.9],
    n: 12,
    far: [34, 110, 300],
    shadow: 130,
    wall: true,
    reach: 1.4,
    least: 1.4,
    build(g) {
      const B = 0.24,
        F = 0.13,
        ov = 0.24,
        top = B + F;
      const trim = () => {
        // beam on three sides, ceiling, moulded cornice with mitred corners
        g.m('wood_painted', 'trim');
        g.box(0, R1, 0, B, [1, -0.13], R1, 'tk');
        for (const x of [0, 1]) g.box([x, x ? -0.13 : 0], [x, x ? 0 : 0.13], 0, B, 0, [1, -0.13], x ? 'tkf' : 'tkf');
        g.m('wood_painted', 'paint', 0.8, 'planks').turn();
        g.poly(
          [
            [0.13, B - 0.05, 0],
            [[1, -0.13], B - 0.05, 0],
            [[1, -0.13], B - 0.05, [1, -0.13]],
            [0.13, B - 0.05, [1, -0.13]],
          ],
          [0, -1, 0],
        );
        g.m('wood_painted', 'trim');
        const prof = g.hi
          ? [
              [0, B - 0.03],
              [0.05, B - 0.02],
              [0.06, B + 0.03],
              [0.12, B + 0.05],
              [0.18, B + 0.085],
              [ov, B + 0.095],
              [ov, top],
            ]
          : g.mid
            ? [
                [0, B - 0.03],
                [0.06, B + 0.03],
                [ov, B + 0.09],
                [ov, top],
              ]
            : [
                [0, B - 0.02],
                [ov, B + 0.06],
                [ov, top],
              ];
        for (let i = 0; i + 1 < prof.length; i++) {
          const [a, y0] = prof[i],
            [b, y1] = prof[i + 1],
            ny = a === b ? 0 : -1;
          g.poly(
            [
              [[0, -a], y0, [1, a]],
              [[1, a], y0, [1, a]],
              [[1, b], y1, [1, b]],
              [[0, -b], y1, [1, b]],
            ],
            [0, ny, 1],
          );
          g.poly(
            [
              [[0, -a], y0, 0],
              [[0, -a], y0, [1, a]],
              [[0, -b], y1, [1, b]],
              [[0, -b], y1, 0],
            ],
            [-1, ny, 0],
          );
          g.poly(
            [
              [[1, a], y0, [1, a]],
              [[1, a], y0, 0],
              [[1, b], y1, 0],
              [[1, b], y1, [1, b]],
            ],
            [1, ny, 0],
          );
        }
      };
      const e = ov + 0.02,
        y0 = top,
        Y: C = [1, top];
      g.opt('flat', () => {
        trim();
        g.m('roof_membrane', 'paint');
        g.poly(
          [
            [[0, -ov], y0, [1, ov]],
            [[1, ov], y0, [1, ov]],
            [[1, ov], y0 + 0.05, 0],
            [[0, -ov], y0 + 0.05, 0],
          ],
          [0, 1, 0],
        );
        for (const x of [0, 1])
          g.poly(
            [
              [[x, x ? ov : -ov], y0, 0],
              [[x, x ? ov : -ov], y0, [1, ov]],
              [[x, x ? ov : -ov], y0 + 0.05, 0],
            ],
            [x ? 1 : -1, 0, 0],
          );
      });
      g.opt('hip', () => {
        trim();
        g.m('roof_shingle', 'paint');
        const a: P3 = [[0, -e], y0, [1, e]],
          b: P3 = [[1, e], y0, [1, e]],
          c: P3 = [[0.76, 0], Y, 0],
          d: P3 = [[0.24, 0], Y, 0];
        g.poly([a, b, c, d], [0, 1, 1]);
        g.poly([[[0, -e], y0, 0], a, d], [-1, 1, 0]);
        g.poly([b, [[1, e], y0, 0], c], [1, 1, 0]);
        if (g.mid) {
          g.tint(0.8);
          g.bar(a, d, 0.12, 0.03);
          g.bar(b, c, 0.12, 0.03);
        }
        g.m('metal_dark', 'fixed', 0.2);
        if (g.hi) g.box([0.22, 0], [0.78, 0], by(Y, -0.02), by(Y, 0.09), 0, 0.02, 'kb');
      });
      g.opt('shed', () => {
        trim();
        g.m('roof_shingle', 'paint');
        g.poly(
          [
            [[0, -e], y0, [1, e]],
            [[1, e], y0, [1, e]],
            [[1, e], Y, 0],
            [[0, -e], Y, 0],
          ],
          [0, 1, 1],
        );
        g.m('wood_painted', 'trim');
        for (const x of [0, 1])
          g.poly(
            [
              [[x, x ? ov : -ov], y0, 0],
              [[x, x ? ov : -ov], y0, [1, ov]],
              [[x, x ? ov : -ov], Y, 0],
            ],
            [x ? 1 : -1, 0, 0],
          );
      });
      g.opt('gable', () => {
        trim();
        const a = 0.3;
        g.m('roof_shingle', 'paint');
        for (const s of [0, 1])
          g.poly(
            [
              [[s, s ? e : -e], y0, 0],
              [[s, s ? e : -e], y0, [1, a]],
              [[0.5, 0], Y, [1, a]],
              [[0.5, 0], Y, 0],
            ],
            [s ? 1 : -1, 1, 0],
          );
        g.m('wood_painted', 'trim');
        for (const s of [0, 1]) {
          const E: C = [s, s ? e : -e],
            f = (z: C) =>
              [
                [E, y0 - 0.06, z],
                [E, y0 + 0.03, z],
                [MID, by(Y, 0.035), z],
                [MID, by(Y, -0.12), z],
              ] as P3[];
          g.poly(f([1, a]), [0, 0, 1]);
          if (g.mid)
            g.poly(
              [
                [E, y0 - 0.06, [1, a]],
                [MID, by(Y, -0.12), [1, a]],
                [MID, by(Y, -0.12), [1, 0.02]],
                [E, y0 - 0.06, [1, 0.02]],
              ],
              [s ? -1 : 1, -1, 0],
            );
        }
        g.m('roof_shingle', 'trim', 0.8);
        g.poly(
          [
            [[0, -0.05], y0 + 0.02, [1, 0.02]],
            [[1, 0.05], y0 + 0.02, [1, 0.02]],
            [MID, by(Y, -0.04), [1, 0.02]],
          ],
          [0, 0, 1],
        );
      });
      g.opt('alu', () => {
        g.m('metal_panel', 'paint', 1, 'stripes');
        const t: C = [0.55, 0.12],
          s = 0.16,
          n = g.L(18, 6, 1);
        for (let i = 0; i < n; i++) {
          const x = (k: number): C => [(i + k) / n, 0],
            lift = g.mid && i % 2 ? 0.025 : 0;
          g.poly(
            [
              [x(0), 0.09 + lift, [1, 0.22]],
              [x(1), 0.09 + lift, [1, 0.22]],
              [x(1), by(t, lift), 0],
              [x(0), by(t, lift), 0],
            ],
            [0, 1, 0.3],
          );
          g.poly(
            [
              [x(0), 0.075, [1, 0.22]],
              [x(1), 0.075, [1, 0.22]],
              [x(1), by(t, -0.015), 0],
              [x(0), by(t, -0.015), 0],
            ],
            [0, -1, -0.3],
          );
          g.poly(
            g.hi
              ? [
                  [x(0), 0.1 + lift, [1, 0.225]],
                  [x(0), 0.1 - s, [1, 0.225]],
                  [x(0.25), 0.1 - s - 0.045, [1, 0.225]],
                  [x(0.75), 0.1 - s - 0.045, [1, 0.225]],
                  [x(1), 0.1 - s, [1, 0.225]],
                  [x(1), 0.1 + lift, [1, 0.225]],
                ]
              : [
                  [x(0), 0.1, [1, 0.225]],
                  [x(0), 0.08 - s, [1, 0.225]],
                  [x(1), 0.08 - s, [1, 0.225]],
                  [x(1), 0.1, [1, 0.225]],
                ],
            [0, 0, 1],
          );
        }
        for (const x of [0, 1]) {
          const q: P3[] = [
            [[x, 0], 0.1 - s, [1, 0.22]],
            [[x, 0], 0.1, [1, 0.22]],
            [[x, 0], t, 0],
            [[x, 0], by(t, -s), 0],
          ];
          g.poly(q, [x ? 1 : -1, 0, 0]);
          g.poly(
            q.map(p => [by(p[0], x ? -0.01 : 0.01), p[1], p[2]] as P3),
            [x ? -1 : 1, 0, 0],
          );
        }
        g.m('metal_dark', 'paint');
        g.box(0, R1, 0, 0.06, [1, -0.05], R1);
      });
      g.opt('frieze', () => {
        g.m('wood_painted', 'trim');
        if (!g.mid) return;
        const h = 0.27;
        g.box(0.05, [1, -0.05], -h, -h + 0.035, [1, -0.085], [1, -0.045], 'lr');
        if (g.hi)
          g.rep(1, 32, () =>
            g.lathe(
              [0.5, 0],
              [1, -0.065],
              [
                [0.009, -h + 0.03],
                [0.009, -h + 0.07],
                [0.019, -h + 0.11],
                [0.009, -h + 0.15],
                [0.016, -h + 0.18],
                [0.009, -h + 0.2],
                [0.009, 0],
              ],
              6,
            ),
          );
        else {
          g.m('wood_painted', 'trim', 1, 'pickets');
          g.row(0, R1, -h + 0.03, 0, [1, -0.065], 0.022);
        }
        g.m('wood_painted', 'trim');
        for (const x of [0, 1]) {
          const s = x ? -1 : 1,
            q = arc(0.36, -0.36, 0.33, 180, 90, g.L(8, 4, 2)).map(
              ([a, b]) => [[x, s * (a + 0.07)], b - h + 0.36 - 0.36 + 0.02] as [C, C],
            );
          g.sweep(
            2,
            [[[x, s * 0.07], -h - 0.36], ...q, [[x, s * 0.44], -h + 0.015], [[x, s * 0.07], -h + 0.015]],
            [1, -0.085],
            [1, -0.05],
          );
        }
      });
      g.opt('dentil', () => {
        if (!g.hi) return;
        g.m('wood_painted', 'trim');
        g.rep(1, 32, () => {
          for (const t of [0.25, 0.75]) g.box([t, -0.022], [t, 0.022], B - 0.055, B - 0.02, R1, [1, 0.045], 'kt');
        });
      });
    },
  },

  /** bargeboards of a street gable. x from eave to eave, y = rise to the apex, z = 0 the plane of the roof's front
   *  edge */
  gable: {
    size: [3.2, 2.3, 1],
    n: 1,
    far: [40, 130, 300],
    shadow: 90,
    least: 2,
    build(g) {
      const D = 0.27,
        T = 0.045,
        P = (t: number, dy: number, s: number): [C, C] => {
          const x = 0.5 * t;
          return [
            [s ? 1 - x : x, (s ? 0.12 : -0.12) * (1 - t)],
            [t, dy - 0.06 * (1 - t)],
          ];
        };
      const board = (low: (s: number) => [C, C][], front: number) => {
        for (const s of [0, 1])
          g.sweep(2, [P(0, 0.05, s), P(1, 0.05, s), ...low(s)], front - T, front, { caps: g.mid ? 'ab' : 'b' });
      };
      const straight = (s: number): [C, C][] => [P(1, -D, s), P(0, -D, s)];
      g.opt('plain', () => {
        g.m('wood_painted', 'trim');
        board(straight, 0.05);
        if (!g.mid) return;
        for (const s of [0, 1]) g.sweep(2, [P(0, 0.07, s), P(1, 0.07, s), P(1, 0, s), P(0, 0, s)], 0.05, 0.085);
        if (g.hi)
          for (const s of [0, 1])
            g.sweep(2, [P(0, -D + 0.05, s), P(1, -D + 0.05, s), P(1, -D, s), P(0, -D, s)], 0.05, 0.065);
      });
      g.opt('scallop', () => {
        g.m('wood_painted', 'trim');
        if (!g.mid) return board(straight, 0.05);
        const K = 8,
          h = 0.13;
        board(
          s => [
            P(1, -D, s),
            ...range(K).flatMap(i => {
              const a = 1 - i / K,
                b = 1 - (i + 1) / K,
                q = g.L(5, 2, 1);
              return range(q)
                .map(j => {
                  const u = (j + 1) / (q + 1);
                  return P(a + (b - a) * u, -D - h * Math.sin(u * Math.PI) * (i % 2 ? 0.55 : 1), s);
                })
                .concat([P(b, -D, s)]);
            }),
          ],
          0.05,
        );
        for (const s of [0, 1]) g.sweep(2, [P(0, 0.07, s), P(1, 0.07, s), P(1, 0, s), P(0, 0, s)], 0.05, 0.085);
      });
      g.opt('rosette', () => {
        if (!g.hi) return;
        g.m('wood_painted', 'trim', 0.92);
        for (const s of [0, 1])
          for (const i of range(6)) {
            const t = 0.12 + i * 0.14,
              [x, y] = P(t, -0.13, s),
              q = arc(0, 0, 0.055, 0, 360, 8).slice(0, 8);
            g.sweep(
              2,
              q.map(([a, b]) => [by(x, a), by(y, b)] as [C, C]),
              0.05,
              0.068,
              { caps: 'b' },
            );
          }
      });
      g.opt('truss', () => {
        g.m('wood_painted', 'trim');
        if (!g.mid) return;
        const y: C = [0.62, 0];
        g.box([0.5, -0.05], [0.5, 0.05], [0.5, 0], [1, -0.08], 0, 0.05, 'k');
        g.box([0.31, 0.02], [0.69, -0.02], y, by(y, 0.09), -0.01, 0.04, 'k');
        for (const s of [-1, 1]) {
          const q = arc(0, 0, 1, 0, 90, g.L(6, 3, 1));
          g.sweep(
            2,
            [
              ...q.map(
                ([a, b]) =>
                  [
                    [0.5 + s * 0.17 * (1 - b), s * 0.05],
                    [0.62 + 0.24 * (1 - a), 0],
                  ] as [C, C],
              ),
              ...q
                .map(
                  ([a, b]) =>
                    [
                      [0.5 + s * 0.17 * (1 - b), s * 0.05],
                      [0.62 + 0.24 * (1 - a), 0.07],
                    ] as [C, C],
                )
                .reverse(),
            ],
            0,
            0.035,
          );
        }
      });
      g.opt('sunburst', () => {
        g.m('wood_painted', 'trim', 0.8);
        const y0 = 0.6,
          a: P3[] = [
            [[0.5 * y0, 0.1], [y0, 0], -0.02],
            [[1 - 0.5 * y0, -0.1], [y0, 0], -0.02],
            [MID, [1, -0.1], -0.02],
          ];
        g.poly(a, [0, 0, 1]);
        g.m('wood_painted', 'trim');
        if (!g.mid) return;
        g.box([0.5 * y0, 0.02], [1 - 0.5 * y0, -0.02], [y0, -0.09], [y0, 0], -0.03, 0.04, 'k');
        if (g.hi)
          for (const i of range(9)) {
            const t = (i + 0.5) / 9,
              x = 0.5 * y0 + (1 - y0) * t,
              k = 1 - Math.abs(2 * t - 1);
            g.bar(
              [[0.5 + (t - 0.5) * 0.06, 0], [y0, 0.02], 0],
              [[0.5 + (x - 0.5) * 0.55, 0], [y0 + (1 - y0) * (0.28 + 0.62 * k), -0.06], 0],
              0.028,
              0.03,
            );
          }
      });
      g.opt('finial', () => {
        if (!g.mid) return;
        g.m('wood_painted', 'trim');
        g.box([0.5, -0.045], [0.5, 0.045], [1, -0.55], [1, 0.12], 0.02, 0.11, 'b');
        g.lathe(
          MID,
          0.065,
          g.hi
            ? [
                [0, [1, -0.76]],
                [0.03, [1, -0.73]],
                [0.045, [1, -0.68]],
                [0.02, [1, -0.62]],
                [0.05, [1, -0.58]],
                [0.045, [1, -0.54]],
              ]
            : [
                [0, [1, -0.74]],
                [0.045, [1, -0.66]],
                [0.045, [1, -0.54]],
              ],
          g.L(8, 5, 3),
        );
        g.lathe(
          MID,
          0.065,
          g.hi
            ? [
                [0.045, [1, 0.12]],
                [0.055, [1, 0.15]],
                [0.025, [1, 0.19]],
                [0.045, [1, 0.27]],
                [0.02, [1, 0.38]],
                [0, [1, 0.55]],
              ]
            : [
                [0.05, [1, 0.12]],
                [0.04, [1, 0.27]],
                [0, [1, 0.55]],
              ],
          g.L(8, 5, 3),
        );
      });
    },
  },

  /** what stands in front of a bare dormer. `front`: x, y = the upright face, N sashes. `gable`, `hip`: a second piece
   *  on top of it, y = rise, z = depth to the end of the ridge (hip: half the width), y = 0 the eaves; it lies a hand
   *  above the roof of the building and reaches over its edges */
  dormer: {
    size: [1.7, 1.25, 1],
    n: 2,
    far: [45, 130, 320],
    shadow: 110,
    least: 1.2,
    build(g) {
      g.opt('front', () => {
        g.m('wood_painted', 'trim', 0.93);
        g.poly(
          [
            [0, 0, 0.012],
            [R1, 0, 0.012],
            [R1, R1, 0.012],
            [0, R1, 0.012],
          ],
          [0, 0, 1],
        );
        g.m('wood_painted', 'trim');
        if (g.mid) {
          for (const x of [0, 1]) g.box([x, x ? -0.1 : -0.02], [x, x ? 0.02 : 0.1], 0, R1, 0, 0.045, 'ktb');
          g.box([0, -0.07], [1, 0.07], -0.03, 0.035, 0, 0.13, 'k');
          g.box([0, -0.02], [1, 0.02], [1, -0.13], [1, -0.02], 0, 0.06, 'k');
        }
        g.rep(1, 4, () => {
          const a: C = [0, 0.13],
            b: C = [1, -0.13],
            y0 = 0.075,
            y1: C = [1, -0.17],
            m = mix(y0, y1, 0.5);
          g.m('wood_painted', 'fixed', 1, 'glass').bare();
          g.poly(
            [
              [a, y0, 0.02],
              [b, y0, 0.02],
              [b, y1, 0.02],
              [a, y1, 0.02],
            ],
            [0, 0, 1],
            [0, 0, 1, 1],
          );
          if (!g.mid) return;
          g.m('wood_painted', 'trim', 0.9);
          for (const [x, s] of [
            [a, 1],
            [b, -1],
          ] as const)
            g.box(s > 0 ? x : by(x, -0.05), s > 0 ? by(x, 0.05) : x, y0, y1, 0.02, 0.05, 'ktb');
          g.box(a, b, by(m, -0.022), by(m, 0.022), 0.02, 0.055, 'klr');
          g.box(a, b, y0, y0 + 0.06, 0.02, 0.045, 'klrb');
          g.box(a, b, by(y1, -0.045), y1, 0.02, 0.055, 'klrt');
          if (g.hi) g.box([0.5, -0.011], [0.5, 0.011], y0, y1, 0.02, 0.038, 'ktb');
        });
      });
      const ov = 0.15,
        up = 0.03,
        low = -0.1,
        F = 0.17,
        roofing = () => g.m('roof_shingle', 'paint'),
        trim = () => g.m('wood_painted', 'trim');
      g.opt('gable', () => {
        trim();
        g.tint(0.93);
        g.poly(
          [
            [0, 0, 0.012],
            [R1, 0, 0.012],
            [MID, R1, 0.012],
          ],
          [0, 0, 1],
        );
        g.tint(1);
        if (g.mid) g.box([0, -0.1], [1, 0.1], -0.03, 0.055, 0, F - 0.02, 'k');
        for (const s of [0, 1]) {
          const E: C = [s, s ? ov : -ov],
            o: V3 = [s ? 1 : -1, 1.2, 0],
            zb: C = [-1, 0];
          roofing();
          g.poly(
            [
              [E, low + up, F],
              [MID, [1, up], F],
              [MID, [1, up], zb],
              [E, low + up, zb],
            ],
            o,
          );
          trim();
          g.poly(
            [
              [E, low - 0.09, F],
              [E, low + up, F],
              [MID, [1, up], F],
              [MID, [1, -0.115], F],
            ],
            [0, 0, 1],
          );
          if (!g.mid) continue;
          g.poly(
            [
              [E, low - 0.09, F],
              [MID, [1, -0.115], F],
              [MID, [1, -0.115], 0],
              [E, low - 0.09, 0],
            ],
            [s ? -0.7 : 0.7, -1, 0],
          );
          g.poly(
            [
              [E, low - 0.09, F],
              [E, low + up, F],
              [E, low + up, zb],
              [E, low - 0.09, zb],
            ],
            [s ? 1 : -1, 0, 0],
          );
          if (g.hi)
            g.sweep(
              2,
              [
                [E, low + up],
                [MID, [1, up]],
                [MID, [1, up - 0.05]],
                [E, low + up - 0.05],
              ],
              F,
              F + 0.03,
              { caps: 'b' },
            );
        }
      });
      g.opt('hip', () => {
        const e = ov + 0.05,
          y0 = -0.02,
          a: P3 = [[0, -e], y0, e],
          b: P3 = [[1, e], y0, e],
          top = (z: C): P3 => [MID, [1, up], z],
          far: C = [-3, 0];
        trim();
        g.box([0, -e], [1, e], y0 - 0.13, y0, far, e, 'ktb');
        if (g.mid)
          g.poly(
            [
              [[0, -e], y0 - 0.13, 0],
              [[1, e], y0 - 0.13, 0],
              [[1, e], y0 - 0.13, e],
              [[0, -e], y0 - 0.13, e],
            ],
            [0, -1, 0],
          );
        roofing();
        g.poly([a, b, top([-1, 0])], [0, 1, 1]);
        g.poly([[[0, -e], y0, far], a, top([-1, 0]), top(far)], [-1, 1, 0]);
        g.poly([b, [[1, e], y0, far], top(far), top([-1, 0])], [1, 1, 0]);
        if (g.hi) {
          g.tint(0.8);
          g.bar(a, top([-1, 0]), 0.1, 0.03);
          g.bar(b, top([-1, 0]), 0.1, 0.03);
        }
      });
      // sawn scrolls beside the window, for mansard storeys
      g.opt('console', () => {
        if (!g.mid) return;
        trim();
        for (const s of [0, 1]) {
          const x = (d: number): C => [s, s ? d : -d];
          g.sweep(
            2,
            g.hi
              ? [
                  [x(0), 0.02],
                  [x(0.24), 0.02],
                  [x(0.27), 0.1],
                  [x(0.2), 0.17],
                  [x(0.12), 0.2],
                  [x(0.1), 0.34],
                  [x(0.13), 0.44],
                  [x(0.09), 0.55],
                  [x(0), 0.6],
                ]
              : [
                  [x(0), 0.02],
                  [x(0.25), 0.02],
                  [x(0.11), 0.24],
                  [x(0), 0.6],
                ],
            0,
            0.05,
            { caps: 'b' },
          );
        }
      });
    },
  },

  /** hedges and shrubs: x, y, z = size */
  hedge: {
    size: [1.8, 1, 0.7],
    n: 1,
    far: [16, 60, 200],
    shadow: 60,
    ground: true,
    least: 0.5,
    build(g) {
      type Shape = (u: number, v: number) => { p: P3; n: V3 };
      const h = (a: number, b: number) => {
        const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
        return s - Math.floor(s);
      };
      // a pointed leaf from c, up to `lift` above the surface and leaning out of it (or upwards, as the fans of a cedar
      // do)
      const leaf = (c: P3, n: V3, i: number, s: number, lift: number, up: number) => {
        const t: V3 = [h(i, 1) - 0.5 + n[0] * 0.2, h(i, 2) - 0.25 + n[1] * 0.2 + up, h(i, 3) - 0.5 + n[2] * 0.2],
          l = Math.hypot(...t) || 1,
          d = t.map(x => (x / l) * s) as V3,
          w: V3 = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]],
          z = Math.hypot(...w) || 1,
          k = (0.4 * s) / z,
          e0 = lift * h(i, 4) ** 1.4,
          o = (a: number, b: number, e: number): P3 =>
            [0, 1, 2].map(q => by(c[q], d[q] * a + w[q] * b * k + n[q] * (e0 + e))) as unknown as P3;
        const m = n.map((x, q) => x + (h(i, 5 + q) - 0.5) * 1.2) as V3,
          y = Math.hypot(...m),
          nn = m.map(x => x / y) as V3,
          deep = 0.72 + 0.4 * (e0 / (lift || 1));
        g.tint([deep * (0.75 + 0.45 * h(i, 9)), deep * (0.8 + 0.4 * h(i, 10)), deep * (0.65 + 0.5 * h(i, 11))]);
        const a = g.v(o(0, 0, 0), nn, 0, 3),
          b = g.v(o(0.5, 1, 0.006), nn, 1, 3),
          e = g.v(o(1.1, 0, 0.014), nn, 1, 3),
          f = g.v(o(0.5, -1, 0.006), nn, 1, 3);
        g.quad(a, b, e, f);
      };
      const skin = (
        f: Shape,
        core: Shape,
        nu: number,
        nv: number,
        leaves: number,
        s: number,
        lift: number,
        up = 0,
        even = (u: number, v: number) => [u, 1 - (1 - v) ** 0.9],
      ) => {
        g.m('grass', 'paint', g.hi ? 0.26 : g.mid ? 0.45 : 0.62, 'bush').bare();
        g.sheet(
          nu,
          nv,
          (u, v) => core(u, v).p,
          (u, v) => core(u, v).n,
          { axis: 3, aux: () => 1 },
        );
        if (leaves)
          g.both(() => {
            g.m('grass', 'paint', 1, 'leaf');
            for (let i = 0; i < leaves; i++) {
              const [u, v] = even(h(i, 20), h(i, 21)),
                q = f(u, v);
              leaf(q.p, q.n, i, s * (0.7 + 0.6 * h(i, 22)), lift, up);
            }
          });
      };
      // shrub: a lumpy crown that sits on the ground; spire: the pyramid cedar beside many doors
      const round =
        (k: number): Shape =>
        (u, v) => {
          const t = u * Math.PI * 2,
            a = (0.18 + 0.82 * v) * Math.PI,
            y = -Math.cos(a),
            s = Math.sin(a),
            r =
              k * (0.43 + 0.05 * Math.sin(3 * t + 1.1) * Math.sin(4 * y + 0.6) + 0.04 * Math.sin(5 * t + 2.3 + 3 * y));
          return {
            p: [
              [0.5 + Math.cos(t) * s * r, 0],
              [0.02 + (k * (y + 0.844) * (0.94 + 0.1 * s * Math.sin(2 * t + 0.7))) / 1.844, 0],
              [0.5 + Math.sin(t) * s * r, 0],
            ],
            n: [Math.cos(t) * s, y, Math.sin(t) * s],
          };
        };
      const spire =
        (k: number): Shape =>
        (u, v) => {
          const t = u * Math.PI * 2,
            r =
              k *
              0.45 *
              Math.min(1, 0.6 + v * 5) *
              (1 - v) ** 0.7 *
              (1 + 0.1 * Math.sin(3 * t + 9 * v) + 0.06 * Math.sin(7 * t - 14 * v));
          return {
            p: [
              [0.5 + Math.cos(t) * r, 0],
              [0.02 + 0.96 * v * (0.96 + 0.04 * k), 0],
              [0.5 + Math.sin(t) * r, 0],
            ],
            n: [Math.cos(t) * 0.94, 0.34, Math.sin(t) * 0.94],
          };
        };
      g.opt('hedge', () => {
        const N = 24,
          clip: Shape = (u, v) => {
            // around the outline and over the top
            const a = u * 4,
              i = Math.min(3, Math.floor(a)),
              t = a - i,
              r = 0.07,
              top = v > 0.62,
              k = top ? (v - 0.62) / 0.38 : 0,
              side = [
                [t, 1],
                [1, 1 - t],
                [1 - t, 0],
                [0, t],
              ][i],
              nr: V3 = (
                [
                  [0, 0, 1],
                  [1, 0, 0],
                  [0, 0, -1],
                  [-1, 0, 0],
                ] as V3[]
              )[i],
              q = [side[0] + (0.5 - side[0]) * k, side[1] + (0.5 - side[1]) * k],
              w = (h(Math.round(u * N * 4) % (N * 4), Math.round(v * 40)) - 0.5) * r,
              y = top ? 1 : v / 0.62;
            return {
              p: [
                [q[0], nr[0] * w * (1 - k)],
                [y, top ? w * 0.6 : 0],
                [q[1], nr[2] * w * (1 - k)],
              ],
              n: top && k > 0.05 ? [0, 1, 0] : nr,
            };
          };
        skin(clip, clip, g.L(32, 16, 4), g.L(9, 5, 3), g.L(1900, 280, 0), g.hi ? 0.062 : 0.13, 0.035, 0, (u, v) => {
          const x = (u * 2) % 1;
          return [
            (u < 0.5 ? 0 : 0.5) + (x < 0.72 ? x / 0.72 : 1 + (x - 0.72) / 0.28) / 4,
            v < 0.8 ? v * 0.775 : 1 - 0.38 * Math.sqrt(5 * (1 - v)),
          ];
        });
      }); // as many leaves per area on the long sides as on the ends and on top
      // close up the leaves stand in front of a dark inside, farther off the inside carries the colour (its own leaves
      // are drawn, FX_BUSH)
      g.opt('ball', () =>
        skin(
          round(1),
          round(g.hi ? 0.84 : g.mid ? 0.9 : 0.97),
          g.L(18, 10, 6),
          g.L(10, 6, 4),
          g.L(2100, 200, 0),
          g.hi ? 0.06 : 0.13,
          g.hi ? 0.03 : 0.06,
        ),
      );
      g.opt('spire', () =>
        skin(
          spire(1),
          spire(g.hi ? 0.8 : g.mid ? 0.88 : 0.97),
          g.L(14, 8, 5),
          g.L(12, 6, 4),
          g.L(1500, 200, 0),
          g.hi ? 0.075 : 0.17,
          0.035,
          0.75,
        ),
      );
      g.opt('flowers', () => {
        if (!g.mid) return;
        g.m('grass', 'fixed', 1, 'flowers').bare();
        const f = round(1);
        for (let i = 0; i < g.L(60, 22, 0); i++) {
          const q = f(h(i, 31), 0.4 + 0.6 * h(i, 32)),
            c = [0, 1, 2].map(k => by(q.p[k], q.n[k] * 0.055)),
            s = g.hi ? 0.028 : 0.05;
          g.both(() => {
            const e = range(5).map(
              k =>
                [
                  by(c[0], Math.cos(k * 1.2566) * s),
                  by(c[1], Math.sin(k * 2.1) * 0.008),
                  by(c[2], Math.sin(k * 1.2566) * s),
                ] as P3,
            );
            g.poly(
              e,
              [q.n[0] * 0.4, 1, q.n[2] * 0.4],
              e.map(() => h(i, 36)),
            );
          });
        }
      });
    },
  },

  /** front walk (slab) and low garden wall or curb under a fence; origin at a corner, lies on the ground */
  walk: {
    size: [1.2, 0.05, 4],
    n: 4,
    far: [60, 130],
    shadow: 0,
    least: 1,
    build(g) {
      g.opt('slab', () => {
        g.m('sidewalk', 'fixed', [0.36, 0.35, 0.33]);
        g.rep(4, 12, () => g.box(0, R1, -0.12, R1, [0, 0.006], [1, -0.006], g.hi ? 'b' : 'bk'));
      });
      g.opt('curb', () => {
        g.m('concrete', 'fixed', [0.33, 0.32, 0.3]);
        g.box(0, R1, -0.2, R1, 0, R1, 'b');
      });
      g.opt('step', () => {
        g.m('limestone', 'fixed', [0.36, 0.34, 0.3]);
        g.box(0, R1, -0.2, R1, 0, R1, 'b');
      });
    },
  },

  /** window box or porch-rail planter: x = length. `trough` stands on the ground: y = height with its grass, z =
   *  depth */
  flowers: {
    size: [1.1, 0.4, 0.26],
    n: 1,
    far: [22, 70, 130],
    shadow: 40,
    wall: true,
    least: 0.8,
    build(g) {
      const h = (a: number, b: number) => {
        const s = Math.sin(a * 91.7 + b * 47.3) * 23421.631;
        return s - Math.floor(s);
      };
      g.opt('trough', () => {
        const top: C = [0.5, 0];
        g.m('wood', 'paint', 1, 'planks').turn();
        g.box(0, R1, 0.02, top, 0, R1, 'bt');
        if (g.mid) {
          g.m('metal_dark', 'fixed', 0.03);
          for (const x of [0, 1])
            g.box([x, x ? -0.05 : -0.006], [x, x ? 0.006 : 0.05], 0, by(top, 0.006), -0.006, [1, 0.006], 'b');
          g.box(0, R1, by(top, -0.03), by(top, 0.012), -0.01, [1, 0.01], 'b');
        }
        g.m('grass', 'fixed', 1, 'leaf').bare();
        g.both(() => {
          for (let i = 0; i < g.L(150, 44, 12); i++) {
            const w = g.L(0.007, 0.014, 0.035),
              x: C = [0.05 + 0.9 * h(i, 21), 0],
              z: C = [0.15 + 0.7 * h(i, 22), 0],
              dx = (h(i, 23) - 0.5) * 0.34,
              dz = (h(i, 24) - 0.5) * 0.3,
              y1: C = [0.72 + 0.28 * h(i, 25), 0],
              m = mix(top, y1, 0.6),
              dry = h(i, 26);
            g.tint([0.06 + 0.1 * dry, 0.1 + 0.05 * dry, 0.03]);
            g.poly(
              [
                [by(x, -w), top, z],
                [by(x, w), top, z],
                [by(x, w + dx * 0.4), m, by(z, dz * 0.4)],
                [by(x, dx), y1, by(z, dz)],
                [by(x, dx * 0.4 - w), m, by(z, dz * 0.4)],
              ],
              [0, 0.3, 1],
            );
          }
        });
      });
      g.opt('box', () => {
        g.m('wood_painted', 'paint');
        g.box(0, R1, 0, 0.17, 0.01, R1, 'k');
        if (g.hi) for (const x of [0.12, 0.88]) g.box([x, -0.012], [x, 0.012], -0.12, 0, 0.01, [0.7, 0], 'tk');
        g.m('grass', 'fixed', [0.05, 0.11, 0.025], 'leaf');
        g.both(() => {
          for (let i = 0; i < g.L(90, 24, 0); i++) {
            const s = g.hi ? 0.055 : 0.1,
              x: C = [0.04 + 0.92 * h(i, 1), 0],
              z: C = [h(i, 2) ** 0.7 * 1.15, 0],
              y: C = [0.42 + 0.58 * h(i, 3) - (h(i, 4) < 0.3 ? 0.5 : 0), 0],
              a = h(i, 5) * 6.28,
              n: V3 = [h(i, 6) - 0.5, 1, 0.6];
            g.tint([0.03 + 0.05 * h(i, 7), 0.08 + 0.09 * h(i, 8), 0.02 + 0.02 * h(i, 9)]);
            const c = Math.cos(a) * s,
              d = Math.sin(a) * s,
              q: P3[] = [
                [x, y, z],
                [by(x, c - d * 0.4), by(y, 0.02), by(z, d + c * 0.4)],
                [by(x, 2 * c), by(y, -0.01), by(z, 2 * d)],
                [by(x, c + d * 0.4), by(y, 0.02), by(z, d - c * 0.4)],
              ];
            g.poly(q, n, [0, 1, 1, 1]);
          }
        });
      });
      g.opt('bloom', () => {
        g.m('grass', 'fixed', 1, 'flowers').bare();
        g.both(() => {
          for (let i = 0; i < g.L(46, 16, 0); i++) {
            const s = g.hi ? 0.024 : 0.045,
              x: C = [0.03 + 0.94 * h(i, 11), 0],
              z: C = [0.2 + h(i, 12), 0],
              y: C = [0.5 + 0.55 * h(i, 13) - (h(i, 14) < 0.35 ? 0.45 : 0), 0],
              q = range(5).map(
                k =>
                  [
                    by(x, Math.cos(k * 1.2566) * s),
                    by(y, Math.sin(k * 1.2566) * s * 0.7),
                    by(z, Math.sin(k * 1.2566) * s * 0.7),
                  ] as P3,
              );
            g.poly(
              q,
              [0, 0.6, 1],
              q.map(() => h(i, 15)),
            );
          }
        });
      });
    },
  },

  /** patio umbrella, origin at the foot of its pole: x z = span, y = height of the tip */
  umbrella: {
    size: [2.4, 2.75, 2.4],
    n: 1,
    far: [30, 100, 240],
    shadow: 120,
    ground: true,
    reach: 1,
    least: 1.8,
    build(g) {
      const cloth = () => g.m('stucco', 'paint', 1, 'fabric').bare(),
        wood = () => g.m('wood', 'fixed', [0.3, 0.2, 0.11]),
        E = -0.64;
      wood();
      g.lathe(
        0,
        0,
        [
          [0.025, 0.05],
          [0.025, [1, -0.03]],
        ],
        g.L(10, 6, 4),
      );
      if (g.mid) {
        g.m('concrete', 'fixed', 0.09);
        g.box(-0.25, 0.25, 0, 0.07, -0.25, 0.25, 'b');
        g.m('metal_dark', 'fixed', 0.04);
        g.lathe(
          0,
          0,
          [
            [0.04, 0.07],
            [0.04, 0.42],
          ],
          g.L(10, 6, 4),
        );
      }
      // four faces that sag a little between the ribs, a hand of cloth hanging from the edge
      g.opt('square', () => {
        const n = g.L(6, 3, 1);
        cloth();
        g.both(() => {
          for (const [x, z] of [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ]) {
            const P = (u: number, t: number): P3 => {
              const d = 0.5 * (1 - t),
                s = (u - 0.5) * (1 - t);
              return [
                [x * d + z * s, 0],
                [1, E * (1 - t) - 0.05 * Math.sin(u * Math.PI) * Math.sin(t * Math.PI)],
                [z * d - x * s, 0],
              ];
            };
            g.sheet(n, n, P, [x, 1.4, z]);
            if (g.mid)
              g.sway(() =>
                g.sheet(
                  g.L(8, 3, 1),
                  1,
                  (u, v) => {
                    const q = P(u, 0);
                    return [by(q[0], x * 0.01), by(q[1], -0.17 * v), by(q[2], z * 0.01)];
                  },
                  [x, 0, z],
                  { aux: (_, v) => v * 0.6 },
                ),
              );
          }
        });
        if (g.hi) {
          wood();
          for (const x of [-1, 1])
            for (const z of [-1, 1]) {
              g.rod(
                [0, [1, -0.05], 0],
                [
                  [0.49 * x, 0],
                  [1, E - 0.03],
                  [0.49 * z, 0],
                ],
                0.009,
                4,
              );
              g.rod(
                [0, [1, -1.05], 0],
                [
                  [0.25 * x, 0],
                  [1, E * 0.5 - 0.04],
                  [0.25 * z, 0],
                ],
                0.008,
                4,
              );
            }
        }
      });
      g.opt('folded', () => {
        cloth();
        g.lathe(
          0,
          0,
          g.hi
            ? [
                [0.03, [1, -1.6]],
                [0.1, [1, -1.5]],
                [0.085, [1, -1.1]],
                [0.065, [1, -1]],
                [0.09, [1, -0.85]],
                [0.07, [1, -0.3]],
                [0.03, R1],
              ]
            : [
                [0.09, [1, -1.55]],
                [0.03, R1],
              ],
          g.L(9, 6, 4),
          { crease: 60 },
        );
      });
    },
  },
};
