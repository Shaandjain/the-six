/** Second round of the street kit: crossings, wayfinding, sidewalk trade, site equipment, tower cranes. */
import { PAL_ID } from '../../../src/props/finishes.ts';
import { GLINT } from '../../../src/props/format.ts';
import { Geo, norm, type V2, type V3 } from '../geo.ts';
import { foliage, pane } from './furniture.ts';
import { band, handHole, mix, poleBase, pushButton, range, sign, type Model } from './parts.ts';

const RAD = Math.PI / 180;

// ---- crossing
/** amber beacon facing -Z */
function beacon(g: Geo, p: V3, r = 0.15) {
  const seg = g.L(20, 12, 7);
  g.at(p, 0, () => {
    g.m('sig_yellow').at([0, 0, 0.04], [-90, 0, 0], () => g.cyl([0, 0, 0], r + 0.025, 0.12, { seg, b: 0.01 }));
    g.flash(0).at([0, 0, -0.082], [-90, 0, 0], () => g.cyl([0, 0, 0], r, 0.012, { seg, caps: 't', b: 0.004 }));
  }).glint([p[0], p[1], p[2] - 0.1], [0, 0, -1], GLINT.AMBER_FLASH, 120);
}

/** Pedestrian crossover. Stands and turns like a signal mast: arm along -Z, signs toward -X.
 *  0 old type, lit yellow box with a black X between two beacons. 1 new type, white signs with flashing bars and a
 *  small solar panel */
const crossover: Model = {
  variants: [3, 2],
  lod: [22, 70, 130],
  shadow: 90,
  reach: 0.6,
  build: (g, v) =>
    void g.at([0, 0, 0], 90, () => {
      const H = 6,
        L = v ? 3.6 : 4.4,
        r = (y: number) => 0.1 - 0.035 * (y / H),
        n = g.L(11, 6, 3);
      const arm = range(n).map((i): V3 => {
        const t = i / (n - 1);
        return [0.04 + (L - 0.04) * t, 5.74 - 0.62 * (1 - t) ** 1.8, 0];
      });
      g.pole().cyl([0, 0, 0], r(0), H, { r1: r(H), caps: 't', rings: g.mid ? [0.1, 0.5, 2.4] : [], b: 0.01 });
      g.tube(
        arm,
        arm.map((_, i) => 0.06 - (0.022 * i) / n),
        { seg: g.L(12, 7, 4) },
      );
      g.line([0, 0, 0], [0, H, 0], r(0), r(H))
        .line(arm[0], arm[n >> 1], 0.058)
        .line(arm[n >> 1], arm[n - 1], 0.045);
      poleBase(g, 0.1, 0.34);
      handHole(g, 0.1);
      band(g, 5, r(5), 0.12, 'alu_dull');
      if (v) {
        for (const [x, y] of [
          [L - 0.35, 5.62],
          [0, 2.75],
        ]) {
          sign(g, 'xingped', [x, y, -0.09], 0.6, 0.75);
          if (!g.mid) continue;
          g.m('sig_black').box([x, y - 0.46, -0.06], [0.62, 0.11, 0.05], 0.006);
          for (const k of [-1, 1]) g.flash(0).panel([x + k * 0.17, y - 0.46, -0.0855], 0.18, 0.07);
        }
        g.at([0, H + 0.18, 0], [-32, 0, 0], () => {
          g.m('steel_dark').box([0, 0, 0], [0.42, 0.03, 0.34], 0.004);
          g.m('solar').box([0, 0.017, 0], [0.4, 0.006, 0.32]);
        });
      } else {
        const x = L - 1.35,
          y = 5.25;
        g.m('steel_dark').box([x, y, -0.02], [1.8, 0.6, 0.24], 0.01);
        if (g.mid) for (const s of [-0.6, 0.6]) g.m('alu_dull').box([x + s, y + 0.38, 0], [0.05, 0.22, 0.05]);
        for (const a of [0, 180])
          g.at([x, y, -0.02], a, () =>
            g.lit('xover').panel([0, 0, -0.1212], 1.77, 0.59).glint([0, 0, -0.13], [0, 0, -1], GLINT.AD, 90),
          );
        for (const s of [-1, 1]) beacon(g, [x + s * 1.1, y, -0.05]);
        beacon(g, [0, 3.7, -r(3.7) - 0.08]);
        sign(g, 'xingped', [0, 2.75, -0.09], 0.6, 0.75);
        g.line([x - 0.9, y, 0], [x + 0.9, y, 0], 0.3, 0.3, 'sig_yellow').light({
          pos: [x, y - 0.32, 0],
          dir: [0, -1, 0],
          cd: 420,
          k: 4500,
          radius: 12,
          inner: 0.6,
          outer: 1.2,
          size: 0.4,
          on: 'street',
        });
      }
      pushButton(g, 0.104, 0);
      pushButton(g, 0.104, 180);
      g.post(0, 0, 0.12, H);
    }),
};

// ---- wayfinding
/** blade of 0.45 x 2.6 m: slanted mint header, directions, map, metal foot; both faces alike */
const pylon: Model = {
  lod: [14, 45, 250],
  shadow: 60,
  reach: 0.4,
  build(g) {
    const w = 0.45,
      y0 = 0.78,
      body: V2[] = [
        [-w / 2, y0],
        [w / 2, y0],
        [w / 2, 2.6],
        [-w / 2, 2.5],
      ];
    g.m('champagne')
      .box([0, y0 / 2, 0], [w, y0, 0.12], 0.008, '-y+y')
      .box([0, 0.012, 0], [w + 0.14, 0.024, 0.3], 0.006, '-y');
    g.m('char').prismZ(body, -0.06, 0.06, { caps: '' });
    for (const a of [0, 180])
      g.at([0, 0, 0], a, () =>
        g.artv('pylon').plate(a ? body.map(([x, y]): V2 => [-x, y]) : body, -0.0612, 0.001, 'char'),
      );
    if (g.mid) g.m('sig_black').box([0, y0, 0], [w + 0.002, 0.012, 0.122]);
    g.post(-0.14, 0, 0.12, 2.6).post(0.14, 0, 0.12, 2.6);
  },
};

/** city information slab: lit poster toward -Z, map at the back */
const pillar: Model = {
  lod: [18, 55, 300],
  shadow: 70,
  reach: 0.6,
  build(g) {
    g.m('char').rbox([0, 0.2, 0], [1.42, 2.4, 0.32], 0.05, 0.015);
    g.m('steel_dark').box([0, 0.1, 0], [1.2, 0.2, 0.22], 0, '-y');
    g.m('grey').box([0, 2.62, 0], [1.46, 0.06, 0.36], 0.012);
    for (const a of [0, 180])
      g.at([0, 1.43, 0], a, () => {
        (a ? g.art('map0') : g.ad()).panel([0, 0, -0.1612], 1.22, 1.83);
        if (!g.mid) return;
        g.m('alu');
        for (const s of [-1, 1])
          g.box([s * 0.62, 0, -0.163], [0.02, 1.87, 0.01]).box([0, s * 0.925, -0.163], [1.22, 0.02, 0.01]);
      });
    g.light({
      pos: [0, 1.4, -0.22],
      dir: [0, -0.1, -1],
      cd: 200,
      k: 5500,
      radius: 7,
      inner: 0.5,
      outer: 1.45,
      size: 0.6,
      on: 'street',
    }).glint([0, 1.4, -0.2], [0, 0, -1], GLINT.CASE, 260);
    for (const x of [-0.45, 0, 0.45]) g.post(x, 0, 0.24, 2.6);
  },
};

/** postering column under years of paper */
const column: Model = {
  lod: [16, 50, 220],
  shadow: 60,
  reach: 0.5,
  build(g) {
    const seg = g.L(36, 18, 10),
      R = 0.45;
    g.m('acorn_green')
      .cyl([0, 0, 0], R + 0.02, 0.2, { seg, b: 0.012, caps: 't' })
      .cyl([0, 0.2, 0], R, 1.98, { seg, caps: '' });
    g.m('black').lathe(
      [
        [R + 0.01, 2.16],
        [0.53, 2.18],
        [0.53, 2.24],
        [0.46, 2.3],
        [0.2, 2.4],
        [0.05, 2.44],
        [0.05, 2.52],
        [0, 2.54],
      ],
      { seg, crease: 35 },
    );
    /** sheet wrapped round the drum, its middle at angle a0 from -Z; the middle of each chord lies at radius r, so that
     *  nothing sinks into the drum */
    const paste = (a0: number, y: number, w: number, h: number, r: number, nu: number) => {
      const q = r / Math.cos(w / r / 2 / nu);
      g.patch(nu, 1, (u, v): V3 => {
        const a = a0 + ((u - 0.5) * w) / r;
        return [-Math.sin(a) * q, y + (v - 0.5) * h, -Math.cos(a) * q];
      });
    };
    for (const i of range(9)) {
      const row = Math.floor(i / 3),
        k = i % 3;
      g.art('wheat' + (i & 1), 'paper');
      paste(
        (k * 120 + row * 47) * RAD,
        0.63 + row * 0.6 + k * 0.012,
        0.92,
        0.613,
        R + 0.003 + k * 0.001,
        g.L(10, 6, 3),
      );
    }
    if (g.hi)
      for (const [i, [a, y]] of [
        [0.3, 1.55],
        [1.5, 1.2],
        [2.9, 1.5],
        [4.4, 1.3],
        [5.4, 1.6],
      ].entries())
        g.when(1 + (i % 3), i & 1 ? 0b0110 : 0b1101, () => {
          g.artv(i & 1 ? 'flyer' : 'flyerb', 'paper');
          paste(a, y, 0.216, 0.28, R + 0.0085, 3);
        });
    g.post(0, 0, 0.48, 2.5);
  },
};

// ---- sidewalk trade
const sandwich: Model = {
  lod: [12, 36, 110],
  shadow: 30,
  reach: 0.4,
  build(g) {
    for (const a of [0, 180])
      g.at([0, 0, 0], a, () =>
        g.at([0, 0.98, -0.012], [13, 0, 0], () => {
          g.m('steel_dark').box([0, -0.5, 0.008], [0.62, 1, 0.016], 0.004);
          g.artv('sand').panel([0, -0.47, -0.0008], 0.6, 0.9);
        }),
      );
    if (g.hi)
      for (const s of [-0.2, 0.2]) g.m('chrome').rod([s - 0.03, 0.985, 0], [s + 0.03, 0.985, 0], 0.01, { seg: 6 });
    g.post(0, 0, 0.3, 1);
  },
};

/** shallow wooden crate, tipped toward the customer: fruit, or a heap of greens */
function crate(g: Geo, n: number) {
  g.m('wood_grey').box([0, 0.055, 0.005], [0.5, 0.11, 0.36], 0.004, '-y+y');
  g.m('ply_dark').box([0, 0.06, 0.005], [0.48, 0.02, 0.34], 0, '-y');
  if (n % 5 === 4) return void foliage(g, [0, 0.11, 0], [0.22, 0.13, 0.15], 90, 0.05, 'leaf', { seed: n + 3, y0: 0 });
  g.pal('fruit', PAL_ID.fruit, n);
  if (!g.hi) return void g.box([0, 0.1, 0.005], [0.47, 0.07, 0.33], 0.02, '-y');
  const r = n % 4 === 1 ? 0.047 : 0.038,
    d = r * 2.05,
    nx = Math.floor(0.46 / d),
    nz = Math.floor(0.32 / d);
  for (const a of range(nx))
    for (const b of range(nz))
      g.ball(
        [
          (a - (nx - 1) / 2) * d + (b % 2) * 0.008,
          0.115 + 0.018 * Math.sin(a * 2.7 + b * 4.1 + n),
          (b - (nz - 1) / 2) * d,
        ],
        [r, r * (n % 3 ? 0.95 : 1.15), r],
        { seg: 10, rows: 6 },
      );
}

/** Greengrocer's steps, shop wall at +Z: crates on green turf, price cards, striped awning, buckets of flowers */
const fruit: Model = {
  lod: [13, 40, 200],
  shadow: 60,
  reach: 0.8,
  build(g) {
    const W = 2.7,
      x1 = W / 2 + 0.12,
      px = (i: number) => x1 * (i / 4 - 1),
      n = g.L(8, 5, 1);
    for (const i of range(3)) {
      const y = 0.42 + i * 0.22,
        z = -0.52 + i * 0.4;
      g.m('ply').box([0, y / 2, z], [W, y, 0.4], 0, '-y');
      g.m('turf')
        .box([0, y + 0.004, z], [W + 0.02, 0.014, 0.41], 0.003, '-y')
        .box([0, y - 0.09, z - 0.206], [W + 0.02, 0.2, 0.012], 0, '+z');
      for (const j of range(5)) {
        const k = i * 5 + j,
          x = -W / 2 + ((j + 0.5) * W) / 5;
        g.at([x, y + 0.012, z], [-12, ((k * 37) % 5) - 2, 0], () => crate(g, k));
        if (g.mid && k % 2 === 0)
          g.at([x + 0.12, y + 0.23, z - 0.1], [10, k * 9 - 40, 0], () =>
            g.art('price' + ((k >> 1) & 3), 'paper').panel([0, 0, 0], 0.16, 0.096, { back: 'paper' }),
          );
      }
    }
    for (const s of [-1, 1])
      g.m('galv').rod([s * (x1 - 0.04), 0, -0.86], [s * (x1 - 0.04), 2.18, -0.86], 0.016, { seg: g.L(8, 5, 4) });
    for (const i of range(8))
      g.m(i & 1 ? 'canvas_white' : 'canvas_green').patch(
        1,
        n,
        (u, w) => [
          px(i + 1) + (px(i) - px(i + 1)) * u,
          2.6 - 0.42 * (1 - w) - 0.03 * Math.sin(w * Math.PI),
          0.72 - 1.62 * (1 - w),
        ],
        { two: true, thick: 0.004 },
      );
    g.m('canvas_green').box([0, 2.09, -0.902], [2 * x1, 0.22, 0.006]);
    g.art('fruitsign', 'canvas_white').panel([0, 2.09, -0.9058], 1.41, 0.22);
    if (g.mid) {
      for (const i of range(4)) {
        const p: V3 = [x1 + 0.2 + (i & 1) * 0.27, 0, -0.55 + (i >> 1) * 0.32];
        g.m(i & 1 ? 'black_matte' : 'galv').cyl(p, 0.1, 0.27, { r1: 0.125, seg: g.L(14, 8, 5), caps: '' });
        foliage(g, [p[0], 0.36, p[2]], [0.16, 0.2, 0.16], 110, 0.04, 'flower', { seed: 40 + i, y0: -0.5 });
      }
      g.glow(5).at([0, 2.3, -0.2], [-90, 0, 0], () => g.panel([0, 0, 0], 1.6, 0.04));
    }
    g.light({
      pos: [0, 2.28, -0.25],
      dir: [0, -1, 0.1],
      cd: 120,
      k: 4000,
      radius: 6,
      inner: 0.7,
      outer: 1.5,
      size: 0.6,
      on: 'sign',
    });
    for (const x of [-1, 0, 1]) g.post(x, -0.1, 0.55, 1.2);
  },
};

// ---- sites and road works
/** yellow steel barrier of the track crews, 2.29 m along X */
const barrier: Model = {
  lod: [14, 42, 180],
  shadow: 35,
  reach: 0.4,
  build(g) {
    const W = 2.29,
      H = 1.14,
      seg = g.L(8, 5, 4),
      e = W / 2;
    g.m('sig_yellow')
      .tube(
        [
          [-e, 0.12, 0],
          [-e, H - 0.08, 0],
          [-e + 0.08, H, 0],
          [e - 0.08, H, 0],
          [e, H - 0.08, 0],
          [e, 0.12, 0],
        ],
        0.0165,
        { seg },
      )
      .rod([-e, 0.24, 0], [e, 0.24, 0], 0.0125, { seg })
      .rod([0, 0.24, 0], [0, H, 0], 0.0125, { seg });
    for (const x of [-e + 0.22, e - 0.22])
      g.tube(
        [
          [x, 0.02, -0.305],
          [x, 0.24, 0],
          [x, 0.02, 0.305],
        ],
        0.0125,
        { seg },
      );
    const wire = (a: V3, b: V3) => g.rod(a, b, 0.0032, { seg: 3, caps: false });
    if (g.mid)
      for (const x0 of [-e + 0.04, 0.04]) {
        const w = e - 0.08;
        for (const i of range(10)) {
          const x = x0 + ((i + 0.5) * w) / 10;
          wire([x, 0.25, 0], [x, H - 0.01, 0]);
        }
        for (const i of range(8)) wire([x0, 0.33 + i * 0.1, 0.004], [x0 + w, 0.33 + i * 0.1, 0.004]);
      }
    else pane(g, [e, 0.24, 0], [-e, 0.24, 0], H - 0.24, 'glass_mesh');
    g.when(1, 0b0001, () => sign(g, 'keepright', [0.4, 0.75, -0.03], 0.4, 0.5));
    for (const x of [-0.7, 0, 0.7]) g.post(x, 0, 0.3, 1.1);
  },
};

/** blue plastic cabin, door toward -Z */
const toilet: Model = {
  lod: [14, 45, 240],
  shadow: 60,
  reach: 0.6,
  build(g) {
    const w = 1.1,
      d = 1.16;
    g.m('grey').box([0, 0.07, 0], [w + 0.06, 0.14, d + 0.06], 0.012, '-y');
    g.m('loo_blue').rbox([0, 0.14, 0], [w, 1.98, d], 0.06, 0.01);
    if (g.mid) {
      for (const [a, z] of [
        [90, w / 2],
        [180, d / 2],
        [270, w / 2],
      ])
        g.at([0, 0, 0], a, () => {
          for (const i of range(5)) g.box([-0.4 + i * 0.2, 1.1, -z - 0.008], [0.09, 1.6, 0.02], 0.008);
        });
      g.box([0, 1.12, -d / 2 - 0.014], [0.76, 1.84, 0.028], 0.012);
      g.m('sig_black').box([0.31, 1.12, -d / 2 - 0.034], [0.05, 0.16, 0.02], 0.006);
      for (const i of range(4)) g.box([0, 1.88 + i * 0.03, -d / 2 - 0.029], [0.5, 0.012, 0.004]);
    }
    g.art('toilet').panel([-0.05, 1.42, -d / 2 - 0.0292], 0.26, 0.39);
    g.m('loo_roof')
      .patch(g.L(8, 5, 3), g.L(6, 4, 2), (u, v) => {
        const x = u * 2 - 1,
          z = v * 2 - 1;
        return [-x * (w / 2 + 0.03), 2.12 + 0.17 * (1 - x ** 4) * (1 - z ** 4) ** 0.6, z * (d / 2 + 0.03)];
      })
      .box([0, 2.115, 0], [w + 0.06, 0.05, d + 0.06], 0.008);
    g.m('steel_dark').cyl([0.38, 2.15, 0.4], 0.05, 0.3, { seg: g.L(12, 7, 4) });
    g.post(-0.2, 0, 0.42, 2.3).post(0.2, 0, 0.42, 2.3);
  },
};

/** open steel container, 6.7 m along X, heaped with rubble */
const rolloff: Model = {
  lod: [22, 70, 300],
  shadow: 90,
  reach: 1,
  build(g) {
    const L = 6.7,
      W = 2.4,
      y0 = 0.22,
      y1 = 1.8,
      slope = 0.28,
      paint = () => g.pal('skip', PAL_ID.skip);
    /** the four walls, k = 1 outside, -1 inside and set in by the thickness of the plate */
    const walls = (k: 1 | -1) => {
      const t = k > 0 ? 0 : 0.05,
        z = W / 2 - t,
        a = L / 2 - t,
        turn = (p: V3[]) => (k > 0 ? p : p.reverse());
      for (const s of [-1, 1]) {
        const p: V3[] = [
          [a, y0, s * z],
          [slope - a, y0, s * z],
          [-a, y1, s * z],
          [a, y1, s * z],
        ];
        g.flat(turn(s < 0 ? p : p.reverse()), [0, 0, s * k]);
      }
      g.flat(
        turn([
          [a, y0, z],
          [a, y0, -z],
          [a, y1, -z],
          [a, y1, z],
        ]),
        [k, 0, 0],
      );
      g.flat(
        turn([
          [slope - a, y0, -z],
          [slope - a, y0, z],
          [-a, y1, z],
          [-a, y1, -z],
        ]),
        norm([-k * (y1 - y0), -k * slope, 0]),
      );
    };
    paint();
    walls(1);
    walls(-1);
    for (const s of [-1, 1]) {
      g.box([0, y1, s * (W / 2 - 0.02)], [L + 0.06, 0.12, 0.12], 0.012)
        .box([s * (L / 2 - 0.03), y1, 0], [0.12, 0.12, W], 0.012)
        .box([0.1, y0 + 0.04, s * (W / 2 + 0.01)], [L - 0.5, 0.1, 0.09], 0.008);
      if (g.mid)
        for (const i of range(10))
          g.box(
            [-L / 2 + 0.5 + i * 0.62, (y0 + y1) / 2 + 0.02, s * (W / 2 + 0.03)],
            [0.09, y1 - y0 - 0.1, 0.07],
            0.008,
          );
    }
    if (g.mid) {
      g.m('steel_dark')
        .box([-L / 2 + 0.1, 0.9, 0], [0.12, 0.14, 0.3], 0.02)
        .box([L / 2 + 0.03, 1, 0.9], [0.05, 0.9, 0.06], 0.008);
      for (const s of [-1, 1])
        for (const x of [-L / 2 + 0.7, L / 2 - 0.35])
          g.at([x, 0.11, s * 0.8], [90, 0, 0], () => g.cyl([0, -0.09, 0], 0.11, 0.18, { seg: g.L(14, 9, 6) }));
    }
    for (const a of [0, 180])
      g.at([0, 1, 0], a, () => g.artv('haul', 'skip_mark').panel([0, 0, -W / 2 - 0.0675], 2.4, 0.6));
    g.m('rubble').flat(
      [
        [-L / 2 + 0.12, 1.42, W / 2 - 0.05],
        [L / 2 - 0.05, 1.3, W / 2 - 0.05],
        [L / 2 - 0.05, 1.3, -W / 2 + 0.05],
        [-L / 2 + 0.12, 1.42, -W / 2 + 0.05],
      ],
      [0, 1, 0],
    );
    let q = 5;
    const R = () => (q = (Math.imul(q, 1664525) + 1013904223) >>> 0) / 4294967296,
      kinds = ['conc_old', 'ply', 'rubble', 'galv_old', 'ply_dark'];
    // long pieces lie lengthwise, inside the walls
    for (const i of range(g.L(34, 16, 0))) {
      const k = i % 5,
        long = k !== 0 && k !== 2,
        turn: V3 = long ? [R() * 40 - 20, R() * 36 - 18, R() * 16 - 8] : [R() * 60 - 30, R() * 360, R() * 40 - 20];
      g.m(kinds[k]).at(
        [(R() - 0.5) * (L - (long ? 2.6 : 0.9)), 1.38 + R() * 0.32, (R() - 0.5) * (W - (long ? 1 : 0.6))],
        turn,
        () =>
          k === 3
            ? g.rod([-0.6, 0, 0], [0.6, 0, 0], 0.02, { seg: 5 })
            : long
              ? g.box([0, 0, 0], [1 + R(), 0.03, 0.18])
              : g.box([0, 0, 0], [0.3 + R() * 0.3, 0.12 + R() * 0.12, 0.25 + R() * 0.2], 0.012),
      );
    }
    for (const x of range(5)) g.post((x - 2) * 1.3, 0, 1.2, 1.85);
  },
};

/** steel plates over a trench on a ramp of cold asphalt: 0 one of 3 x 1.6 m, 1 two side by side */
const plates: Model = {
  variants: [2, 2],
  lod: [16, 48, 140],
  shadow: 6,
  reach: 0.15,
  build(g, v) {
    g.m('asphalt_patch').lathe(
      [
        [1.06, 0.001],
        [0.94, 0.012],
        [0, 0.013],
      ],
      { seg: 4, a0: 45, sx: v ? 3.68 : 2.22, sz: 1.25, crease: 1 },
    );
    for (const [x, a] of v
      ? [
          [-1.24, 0.6],
          [1.24, -0.8],
        ]
      : [[0, 0]])
      g.at([x, 0, 0], a, () => {
        const w = v ? 2.4 : 3;
        g.m('road_plate').box([0, 0.0125, 0], [w, 0.025, 1.6], 0, '-y');
        if (g.hi)
          for (const s of [-1, 1])
            g.m('sig_black').cyl([s * (w / 2 - 0.2), 0.0252, 0], 0.03, 0.0006, { seg: 10, b: 0, caps: 't' });
      });
  },
};

/** flexible speed sign on the centre line, both faces alike */
const flexSign: Model = {
  lod: [12, 40, 160],
  shadow: 30,
  reach: 0.4,
  build(g) {
    g.m('rubber').cyl([0, 0, 0], 0.17, 0.045, { r1: 0.12, b: 0.01, seg: g.L(20, 12, 7) });
    g.m('yellow_plastic')
      .rbox([0, 0.04, 0], [0.09, 0.34, 0.03], 0.012, 0)
      .rbox([0, 0.36, 0], [0.27, 0.82, 0.014], 0.006, 0.004);
    for (const a of [0, 180]) g.at([0, 0.77, 0], a, () => g.artv('flex').panel([0, 0, -0.0076], 0.255, 0.765));
    g.post(0, 0, 0.1, 1.15);
  },
};

// ---- tower cranes
/** Lattice between two points: chords, zigzag webs, and the same as thin lines for the far view. corner(t) = where the
 *  chords run around the axis, knots = where they change direction */
function truss(
  g: Geo,
  a: V3,
  b: V3,
  corner: (t: number) => V3[],
  n: number,
  rc: number,
  rd: number,
  fin: string,
  knots = [0, 1],
) {
  const at = (t: number, i: number): V3 => {
      const p = mix(a, b, t),
        c = corner(t)[i];
      return [p[0] + c[0], p[1] + c[1], p[2] + c[2]];
    },
    m = corner(0).length,
    N = g.L(n, n, n >> 1);
  g.m(fin);
  for (const i of range(m)) {
    const p = knots.map(t => at(t, i));
    g.tube(p, rc, { seg: g.L(6, 4, 3), caps: false });
    p.slice(1).forEach((q, k) => g.line(p[k], q, rc, rc, fin));
  }
  for (const j of range(N))
    for (const i of range(m)) {
      const e = (i + 1) % m,
        t0 = j / N,
        t1 = (j + 1) / N,
        [p, q] = j & 1 ? [at(t0, i), at(t1, e)] : [at(t0, e), at(t1, i)];
      g.rod(p, q, rd, { seg: g.L(4, 3, 3), caps: false });
      if (g.hi) g.rod(at(t0, i), at(t0, e), rd, { seg: 4, caps: false });
      if (i % 2 === 0) g.line(p, q, rd, rd, fin);
    }
}

/** Jib toward -Z. 0 red hammerhead with a peak, 1 tall cream flat-top, 2 white luffing crane with a red A-frame. The
 *  lattice gets thinner than a pixel early, so from 240 m on it is drawn as lines, which cover pixels evenly instead of
 *  flickering */
const crane: Model = {
  variants: [3, 2, 2],
  lod: [80, 150, 240],
  shadow: 240,
  reach: 0.4,
  build(g, v) {
    const H = [72, 94, 61][v],
      Y = H + 0.5,
      F = v === 1 ? 'crane_cream' : 'crane_red',
      w = v === 1 ? 1.15 : 1.05,
      square = (h: number): V3[] => [
        [-h, 0, -h],
        [h, 0, -h],
        [h, 0, h],
        [-h, 0, h],
      ];
    const lamp = (p: V3) => {
        g.glow(2).ball(p, 0.16, { seg: 8 });
        g.glint(p, [0, 0, 0], GLINT.BEACON, 32);
      },
      rope = (a: V3, b: V3, r: number) => {
        g.m('steel_dark').rod(a, b, r, { seg: 3, caps: false });
        g.line(a, b, r, r, 'steel_dark');
      };
    const hook = (x: number, top: number, y: number, z: number) => {
      for (const s of [-x, x]) rope([s, top, z], [s * 0.5, y + 0.5, z], 0.018);
      g.m('sig_yellow').box([0, y, z], [0.55, 1, 0.35], 0.04);
    };
    g.m('conc').box([0, 0.35, 0], [5, 0.7, 5], 0.03, '-y');
    truss(
      g,
      [0, 0.6, 0],
      [0, H, 0],
      () => square(w),
      Math.round(H / 2.6),
      0.095,
      0.042,
      ['crane_red', 'crane_cream', 'crane_white'][v],
    );
    if (g.hi) {
      const z = w - 0.25;
      g.m('galv_old');
      for (const x of [-0.2, 0.2]) g.rod([x, 1, z], [x, H, z], 0.02, { seg: 3, caps: false });
      for (const i of range(Math.round(H / 0.6) - 1))
        g.rod([-0.2, 1 + i * 0.6, z], [0.2, 1 + i * 0.6, z], 0.013, { seg: 3, caps: false });
    }
    g.m('crane_blue').cyl([0, H, 0], w + 0.35, 0.5, { seg: g.L(24, 14, 8), b: 0.03 });
    g.line([0, H, 0], [0, Y, 0], w + 0.3, w + 0.3, 'crane_blue');
    // cab beside the foot of the jib
    g.at([1.9, Y + 0.1, -1.6], 0, () => {
      g.m('crane_white').box([0, 1.1, 0], [1.4, 2.2, 1.9], 0.05);
      g.m('win_dark').box([0, 1.25, -0.6], [1.42, 1.3, 0.72]).box([0, 0.75, -0.94], [1.2, 1.2, 0.04]);
    });
    const board = (y: number, z: number, x: number, s: number) => {
      if (g.mid) for (const a of [90, -90]) g.at([0, y, z], a, () => g.art('craneco').panel([0, 0, -x], s, s * 0.1875));
    };
    if (v < 2) {
      const tip = v ? 64 : 58,
        back = 17,
        h = v ? 2.1 : 1.5,
        y0 = Y + 0.9,
        tri =
          (h0: number, k: number) =>
          (t: number): V3[] => [
            [-0.75, 0, 0],
            [0.75, 0, 0],
            [0, h0 * (1 - k * t), 0],
          ],
        hz = -tip * (v ? 0.55 : 0.68);
      truss(g, [0, y0, -1.2], [0, y0, -tip], tri(h, 0.35), 26, 0.075, 0.036, F);
      truss(g, [0, y0, 1.2], [0, y0, back], tri(1.1, 0), 7, 0.075, 0.036, F);
      g.m(F).box([0, y0 + 0.4, 0], [2, 1.9, 2.6], 0.05);
      g.m('conc').box([0, y0 - 0.9, back - 1.8], [1.5, 2.6, 2.6], 0.04);
      g.line([0, y0 - 2.2, back - 1.8], [0, y0 + 0.3, back - 1.8], 1, 1, 'conc');
      if (g.mid) g.m('steel_dark').box([0, y0 + 0.6, back - 5.2], [1.2, 1.1, 2], 0.03);
      board(y0 + 0.75, back * 0.45, 0.82, 6.4);
      g.m('steel_dark').box([0, y0 - 0.25, hz], [1.5, 0.35, 1.6], 0.03);
      hook(0.3, y0 - 0.3, y0 - (v ? 38 : 24), hz);
      lamp([0, y0 + h * 0.65 + 0.2, -tip]);
      lamp([0, y0 + 1.3, back]);
      if (v) return lamp([0, y0 + h + 0.2, -1.4]);
      const top = Y + 9.5;
      truss(g, [0, y0 + 1, 0], [0, top, 0], t => square(0.8 * (1 - 0.85 * t)), 4, 0.08, 0.04, F);
      lamp([0, top + 0.2, 0]);
      for (const z of [-tip * 0.38, -tip * 0.76, back * 0.92])
        rope([0, top - 0.2, 0], [0, y0 + (z < 0 ? h * (1 + (0.35 * z) / tip) : 1.05), z], 0.035);
    } else {
      const up = 58 * RAD,
        J = 48,
        foot: V3 = [0, Y + 1.4, -1.6],
        end: V3 = [0, foot[1] + Math.sin(up) * J, foot[2] - Math.cos(up) * J],
        peak: V3 = [0, Y + 9.4, 3];
      /** the jib tapers at both ends; its upper chords lie square to its slope */
      const sect = (t: number): V3[] => {
        const k = 0.35 + 0.65 * Math.min(1, 9 * Math.min(t, 1 - t)),
          y = Math.cos(up) * 1.3 * k,
          z = Math.sin(up) * 1.3 * k;
        return [
          [-0.7 * k, 0, 0],
          [0.7 * k, 0, 0],
          [0.7 * k, y, z],
          [-0.7 * k, y, z],
        ];
      };
      truss(g, foot, end, sect, 22, 0.075, 0.036, F, [0, 1 / 9, 8 / 9, 1]);
      g.m(F).box([0, Y + 0.7, 1.8], [2.2, 1.1, 7.4], 0.05);
      board(Y + 1.7, 2.2, 1.12, 4.8);
      for (const x of [-0.9, 0.9])
        for (const [z, r] of [
          [-0.6, 0.13],
          [3.9, 0.1],
        ]) {
          g.m(F).rod([x, Y + 1.2, z], peak, r, { seg: g.L(8, 5, 4) });
          g.line([x, Y + 1.2, z], peak, r, r, F);
        }
      g.m('conc').box([0, Y + 1.2, 5], [2.6, 2.4, 1.2], 0.04);
      g.line([0, Y, 5], [0, Y + 2.4, 5], 1.2, 1.2, 'conc');
      for (const x of [-0.25, 0.25]) rope([x, peak[1], peak[2]], mix(foot, end, 0.96), 0.02);
      hook(0.25, end[1] - 0.3, 21.5, end[2]);
      lamp([0, end[1] + 0.4, end[2]]);
      lamp([0, peak[1] + 0.3, peak[2]]);
    }
  },
};

/** the mast stands on all four corners of its footing */
const craneOnSite: Model = {
  ...crane,
  build(g, v) {
    crane.build(g, v);
    for (const x of [-1.2, 1.2]) for (const z of [-1.2, 1.2]) g.post(x, z, 1.3, 20);
  },
};

export const extras: Record<string, Model> = {
  crossover,
  pylon_to360: pylon,
  info_pillar: pillar,
  poster_column: column,
  sandwich_board: sandwich,
  fruit_stand: fruit,
  crowd_barrier: barrier,
  toilet_portable: toilet,
  rolloff_bin: rolloff,
  road_plate: plates,
  speed_sign_flex: flexSign,
  crane: craneOnSite,
};
