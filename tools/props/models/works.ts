import { PAL_ID } from '../../../src/props/finishes.ts';
import { GLINT } from '../../../src/props/format.ts';
import { bez, Geo, type V2, type V3 } from '../geo.ts';
import { pane } from './furniture.ts';
import { ngon, range, rrect, type Model } from './parts.ts';

/** 0 the 70 cm cone of road crews: square black foot, one white collar. 1 small one without a collar */
const cone: Model = {
  variants: [5, 1],
  lod: [12, 36, 160],
  shadow: 30,
  build(g, v) {
    const h = v ? 0.46 : 0.7,
      r = v ? 0.1 : 0.135,
      at = (y: number) => r + ((0.03 - r) * (y - 0.05)) / (h - 0.05) + 0.0016,
      s = g.L(24, 12, 7),
      b = v ? 0.28 : 0.36;
    g.m(v ? 'orange' : 'black_matte').rbox([0, 0, 0], [b, 0.034, b], 0.03, 0.008);
    g.m('orange').lathe(
      [
        [r + 0.03, 0.03],
        [r + 0.004, 0.044],
        [r, 0.056],
        [0.03, h],
        [0.024, h + 0.006],
        [0.018, h - 0.03],
        [0, h - 0.03],
      ],
      { seg: s, crease: 35 },
    );
    if (!v) g.m('retro_white').cyl([0, 0.46, 0], at(0.46), 0.13, { r1: at(0.59), caps: '', b: 0, seg: s });
    g.post(0, 0, 0.18, h);
  },
};

/** amber battery lamp that clips on top of barrels and barricades, seen from both sides */
export function flasher(g: Geo, p: V3) {
  g.at(p, 0, () => {
    g.m('yellow_plastic').rbox([0, 0, 0], [0.17, 0.13, 0.09], 0.02, 0.008);
    for (const a of [0, 180])
      g.at([0, 0.225, 0], a, () => {
        g.m('sig_black').at([0, 0, -0.018], [-90, 0, 0], () =>
          g.cyl([0, 0, 0], 0.1, 0.02, { seg: g.L(20, 12, 8), b: 0.004 }),
        );
        g.flash(0).plate(ngon(g.L(20, 12, 8), 0.088), -0.045, 0.002, 'sig_black');
      });
  });
  g.glint([p[0], p[1] + 0.225, p[2]], [0, 0, 0], GLINT.AMBER_FLASH, 60);
}

/** Ontario drum: black with four orange reflective bands, moulded grip on top, heavy rubber ring. 1 carries an amber
 *  flasher */
const barrel: Model = {
  variants: [4, 2],
  lod: [14, 42, 220],
  shadow: 40,
  build(g, v) {
    const s = g.L(30, 14, 8),
      R = (y: number) => 0.182 - y * 0.0165,
      P: V2[] = [
        [0, 0.03],
        [0.186, 0.03],
      ];
    g.m('tyre').lathe(
      [
        [0.17, 0],
        [0.24, 0],
        [0.252, 0.025],
        [0.24, 0.07],
        [0.178, 0.086],
      ],
      { seg: s },
    );
    for (const y of [0.17, 0.35, 0.55, 0.75, 0.91])
      P.push([R(y), y - 0.014], [R(y) - 0.007, y - 0.004], [R(y) - 0.007, y + 0.008], [R(y), y + 0.018]);
    P.push([R(0.94), 0.935], [R(0.95) - 0.03, 0.955], [0, 0.955]);
    g.m('barrel_black').lathe(
      g.mid
        ? P
        : [
            [0.186, 0.05],
            [R(0.94), 0.94],
            [0, 0.95],
          ],
      { seg: s, crease: 40 },
    );
    g.m('retro_orange');
    for (const a of [0.2, 0.4, 0.6, 0.8])
      g.cyl([0, a, 0], R(a) + 0.0016, 0.1, { r1: R(a + 0.1) + 0.0016, caps: '', b: 0, seg: s });
    g.m('barrel_black');
    if (g.mid)
      g.tube(
        bez(
          [
            [-0.085, 0.945, 0],
            [-0.08, 1.02, 0],
            [0.08, 1.02, 0],
            [0.085, 0.945, 0],
          ],
          g.L(8, 4, 2),
        ),
        0.017,
        { seg: g.L(8, 5, 4), flat: 1.7 },
      );
    if (v) flasher(g, [0, 0.99, 0]);
    g.post(0, 0, 0.24, 1);
  },
};

const PROF = (h: number): V2[] => [
  [-0.3, 0],
  [0.3, 0],
  [0.3, 0.075],
  [0.18, 0.255],
  [0.085, h - 0.02],
  [0.065, h],
  [-0.065, h],
  [-0.085, h - 0.02],
  [-0.18, 0.255],
  [-0.3, 0.075],
];

/** precast barrier, 3 m along X. Second variant carries hazard tape and posters, third is the low curb of the bike
 *  lanes */
const jersey: Model = {
  variants: [4, 2, 2],
  lod: [18, 55, 300],
  shadow: 60,
  build(g, v) {
    const L = 2.96;
    if (v === 2) {
      g.at([0, 0, 0], [0, 90, 0], () => {
        const p: V2[] = [
          [-0.28, 0],
          [0.28, 0],
          [0.26, 0.2],
          [0.17, 0.42],
          [-0.17, 0.42],
          [-0.26, 0.2],
        ];
        for (const [a, b] of [
          [-1.48, -1.0],
          [-0.55, 0.55],
          [1.0, 1.48],
        ])
          g.m('conc').prismZ(p, a, b, { b: 0.02 });
        for (const [a, b] of [
          [-1.0, -0.55],
          [0.55, 1.0],
        ])
          g.prismZ(
            [
              [-0.268, 0.12],
              [0.268, 0.12],
              [0.26, 0.2],
              [0.17, 0.42],
              [-0.17, 0.42],
              [-0.26, 0.2],
            ],
            a,
            b,
            { b: 0.012 },
          );
      });
      for (const x of [-1.25, 1.25]) {
        g.when(3, 0b0011, () => {
          g.m('sig_black').cyl([x, 0.42, 0], 0.06, 0.02, { seg: g.L(12, 8, 5) });
          g.m('retro_white').cyl([x, 0.42, 0], 0.036, 0.72, { seg: g.L(12, 8, 5) });
        });
      }
      g.m('retro_orange');
      if (g.mid) for (const x of [-0.8, 0.8]) for (const s of [-1, 1]) g.box([x, 0.33, s * 0.213], [0.1, 0.05, 0.012]);
      for (const x of [-1, 0, 1]) g.post(x, 0, 0.28, 0.45);
      return;
    }
    g.m('conc').at([0, 0, 0], [0, 90, 0], () => {
      const k: V2[] = [
        [-0.3, 0.05],
        [0.3, 0.05],
        [0.3, 0.075],
        [0.18, 0.255],
        [0.085, 0.79],
        [0.065, 0.81],
        [-0.065, 0.81],
        [-0.085, 0.79],
        [-0.18, 0.255],
        [-0.3, 0.075],
      ];
      g.prismZ(PROF(0.81), -L / 2, -0.95, { b: 0.016 })
        .prismZ(k, -0.95, -0.55, { b: 0.01 })
        .prismZ(PROF(0.81), -0.55, 0.55, { b: 0.012 })
        .prismZ(k, 0.55, 0.95, { b: 0.01 })
        .prismZ(PROF(0.81), 0.95, L / 2, { b: 0.016 });
    });
    if (g.hi) {
      g.m('rusty');
      for (const s of [-1, 1])
        for (const y of [0.25, 0.6])
          g.at([s * (L / 2 + 0.01), y, 0], [0, 0, 0], () =>
            g.torus([0, 0, 0], 0.035, 0.008, 'y', { ring: 12, seg: 5 }),
          );
      for (const x of [-0.75, 0.75])
        g.tube(
          bez(
            [
              [x - 0.06, 0.8, 0],
              [x - 0.05, 0.87, 0],
              [x + 0.05, 0.87, 0],
              [x + 0.06, 0.8, 0],
            ],
            6,
          ),
          0.008,
          { seg: 5 },
        );
    }
    if (v === 1)
      for (const a of [0, 180])
        g.at([0, 0, 0], a, () => {
          g.art('barstripe').at([0, 0.62, -0.1185], [9.95, 0, 0], () =>
            g.panel([0, 0, 0], 2.8, 0.2, { uv: [0, 0, 1, 1] }),
          );
          if (g.mid)
            g.when(2, 0b0110, () =>
              g
                .artv('wheat', 'paper')
                .at([0.75, 0.42, -0.1535], [9.95, 0, 0], () => g.panel([0, 0, 0], 0.55, 0.18, { uv: [0, 0, 1, 0.5] })),
            );
        });
    if (g.mid) {
      g.m('retro_orange');
      for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) g.box([x, 0.835, s * 0.02], [0.1, 0.06, 0.02]);
    }
    for (const x of [-1.2, -0.6, 0, 0.6, 1.2]) g.post(x, 0, 0.26, 0.81);
  },
};

const sandbag = (g: Geo, p: V3, a: number) => {
  if (g.mid) g.at(p, a, () => g.m('sandbag').ball([0, 0.05, 0], [0.24, 0.065, 0.14], { seg: g.L(12, 7, 5), y0: -0.8 }));
};

/** board barricade with sign and lamps; second variant is the orange diamond on its folding stand */
const board: Model = {
  variants: [3, 2],
  lod: [14, 42, 220],
  shadow: 40,
  build(g, v) {
    if (v) {
      g.m('galv');
      for (const s of [-1, 1]) {
        g.rod([s * 0.06, 0.55, 0.02], [s * 0.6, 0.02, -0.4], 0.013, { seg: g.L(8, 5, 3) }).rod(
          [s * 0.06, 0.55, 0.02],
          [s * 0.6, 0.02, 0.45],
          0.013,
          { seg: g.L(8, 5, 3) },
        );
      }
      g.box([0, 0.85, 0.02], [0.035, 1.5, 0.03], 0.004);
      if (g.mid) g.box([0, 1.45, 0.012], [1, 0.03, 0.012]);
      g.at([0, 1.36, -0.004], [0, 0, 45], () => {
        g.artv('work');
        g.plate(rrect(0.76, 0.76, 0.05, g.L(3, 2, 1)), 0, 0.004, 'alu');
      });
      // two flags on dowels that stick out of the mast behind the sign, bags across the rear legs
      if (g.mid)
        g.when(1, 0b0111, () => {
          for (const s of [-1, 1])
            g.at([0, 1.58, 0.035], [0, 0, -s * 34], () => {
              g.m('ply').rod([0, 0, 0], [0, 0.78, 0], 0.008, { seg: g.L(6, 4, 3) });
              g.cloth('orange', 0, 3)
                .panel([s * 0.158, 0.62, 0], 0.3, 0.3)
                .at([s * 0.158, 0.62, 0.001], 180, () => g.panel([0, 0, 0], 0.3, 0.3));
            });
        });
      for (const s of [-1, 1]) sandbag(g, [s * 0.49, 0.075, 0.365], s * 51);
      g.post(0, 0, 0.4, 1.9);
      return;
    }
    for (const s of [-1, 1]) {
      const x = s * 0.95;
      g.m('galv');
      g.rod([x, 0.02, -0.34], [x, 1.08, -0.02], 0.02, { seg: g.L(8, 5, 4) }).rod(
        [x, 0.02, 0.34],
        [x, 1.08, 0.02],
        0.02,
        { seg: g.L(8, 5, 4) },
      );
      if (g.mid) g.rod([x, 0.35, -0.24], [x, 0.35, 0.24], 0.012, { seg: 6 });
      sandbag(g, [x, 0.01, 0.36], 90);
      sandbag(g, [x, 0.01, -0.36], 85);
    }
    // the boards lie against the outside of the legs, which lean 16.8 degrees
    for (const a of [0, 180])
      for (const [y, z] of [
        [0.96, -0.1],
        [0.6, -0.209],
      ])
        g.at([0, 0, 0], a, () =>
          g.at([0, y, z], [16.8, 0, 0], () => {
            g.m('ply').box([0, 0, 0.012], [2.4, 0.2, 0.022], 0, '-z');
            g.art('barstripe').panel([0, 0, 0], 2.4, 0.2);
          }),
        );
    g.when(0, 0b0111, () => {
      g.artv('closed').at([0, 0.78, -0.163], [16.8, 0, 0], () => g.panel([0, 0, 0], 0.76, 0.475, { back: 'alu' }));
    });
    g.when(1, 0b1011, () => flasher(g, [0.95, 1.08, 0]));
    g.when(1, 0b0110, () => flasher(g, [-0.95, 1.08, 0]));
    for (const x of [-0.9, 0, 0.9]) g.post(x, 0, 0.2, 1.1);
  },
};

/** 3 m temporary fence panel on rubber feet, some with netting or a site notice */
const fence: Model = {
  variants: [4, 2],
  lod: [16, 50, 250],
  shadow: 50,
  build(g, v) {
    const W = 2.98,
      H = 1.86,
      y0 = 0.11,
      s = g.L(10, 6, 4);
    g.m('galv')
      .tube(
        [
          [-W / 2, y0, 0],
          [W / 2, y0, 0],
        ],
        0.019,
        { seg: s },
      )
      .tube(
        [
          [-W / 2, H, 0],
          [W / 2, H, 0],
        ],
        0.019,
        { seg: s },
      );
    for (const x of [-W / 2, 0, W / 2]) g.rod([x, 0.02, 0], [x, H + 0.03, 0], x ? 0.021 : 0.016, { seg: s });
    g.rod([-W / 2, 0.9, 0], [W / 2, 0.9, 0], 0.012, { seg: s });
    pane(g, [W / 2, y0, 0.003], [-W / 2, y0, 0.003], H - y0, 'glass_mesh');
    for (const x of [-W / 2, W / 2]) {
      g.m(v ? 'orange' : 'rubber').rbox([x, 0, 0], [0.22, 0.13, 0.66], 0.03, 0.012);
      if (g.hi) for (const y of [0.55, 1.5]) g.m('galv_old').box([x, y, 0], [0.09, 0.035, 0.06], 0.005);
    }
    if (v)
      pane(g, [W / 2 - 0.02, y0 + 0.03, -0.022], [-W / 2 + 0.02, y0 + 0.03, -0.022], H - y0 - 0.05, 'glass_screen');
    g.when(2, 0b0001, () => {
      g.artv('closed').panel([0.4, 1.35, -0.03], 0.6, 0.375, { back: 'alu' });
    });
    g.when(2, 0b0100, () => g.art('danger').panel([-0.5, 1.3, -0.03], 0.4, 0.3, { back: 'alu' }));
    if (g.hi)
      g.when(3, 0b0010, () => {
        g.m('orange').tube(
          range(9).map((i): V3 => [-1.4 + i * 0.35, 1.0 - (i & 1) * 0.05, -0.028]),
          0.006,
          { seg: 4 },
        );
      });
    for (const x of [-1.2, -0.4, 0.4, 1.2]) g.post(x, 0, 0.16, 1.86);
  },
};

/** 4.8 m of plywood hoarding. First variant roofs the sidewalk: the wall stands at +Z, posts at the curb (-Z), lamps
 *  under the deck */
const hoarding: Model = {
  variants: [2, 3],
  lod: [22, 70, 300],
  shadow: 90,
  reach: 1.4,
  build(g, v) {
    const W = 4.8,
      H = v ? 2.44 : 2.7,
      z = v ? 0 : 1.05;
    for (const i of range(2)) {
      const x = -W / 4 + (i * W) / 2;
      g.pal('ply_paint', PAL_ID.hoard).box([x, H / 2 + 0.03, z], [W / 2 - 0.004, H, 0.02], 0, '-y');
    }
    if (g.mid) {
      g.m('ply');
      for (const x of [-2.36, -1.2, 0, 1.2, 2.36]) g.box([x, H / 2, z + 0.055], [0.04, H, 0.09]);
      for (const y of [0.12, H * 0.5, H - 0.05]) g.box([0, y, z + 0.055], [W, 0.09, 0.04]);
      if (v)
        for (const x of [-1.2, 1.2])
          g.at([x, 0, z + 0.1], [0, 0, 0], () => g.rod([0, H * 0.72, 0], [0, 0.03, 1.1], 0.045, { seg: 4 }));
    }
    g.when(0, 0b0110, () => {
      g.artv('hoard', 'sheeting').panel([0, H * 0.53, z - 0.0112], W - 0.02, (W - 0.02) * 0.4);
    });
    for (const [mask, x, y] of [
      [0b1001, 1.15, 1.35],
      [0b0001, -1, 1.3],
    ])
      g.when(0, mask, () => {
        g.artv('wheat', 'paper').panel([x, y, z - 0.0115], 1.9, 1.27);
      });
    g.art('notice').panel([-W / 2 + 0.5, 1.6, z - 0.0125], 0.45, 0.59);
    if (g.mid) g.when(3, 0b0011, () => g.artv('closed').panel([-0.2, 2.15, z - 0.0125], 0.5, 0.31));
    if (v) {
      g.m('wood_grey').box([0, H + 0.05, z], [W, 0.04, 0.12]);
      g.post(-1.8, z, 0.5, 2.4).post(-0.6, z, 0.5, 2.4).post(0.6, z, 0.5, 2.4).post(1.8, z, 0.5, 2.4);
      return;
    }
    const zp = -1.05;
    for (const x of [-2.25, 0, 2.25]) {
      g.m('ply').box([x, 1.32, zp], [0.14, 2.64, 0.14], 0.006);
      if (g.mid) {
        g.art('barstripe');
        for (const a of [0, 90, 180, 270])
          g.at([x, 0.75, zp], [0, a, 90], () => g.panel([0, 0, -0.0712], 0.9, 0.14, { uv: [0, 0, 0.5, 1] }));
      }
      g.m('conc_old').box([x, 0.12, zp], [0.5, 0.24, 0.5], 0.02);
      if (g.mid) {
        g.m('ply');
        g.rod([x, 2.1, zp], [x, 2.62, zp + 0.55], 0.04, { seg: 4 });
      }
    }
    g.m('ply').box([0, 2.7, zp], [W, 0.2, 0.09], 0.004).box([0, 2.7, 1.0], [W, 0.2, 0.09], 0.004);
    if (g.mid) for (const i of range(9)) g.box([-W / 2 + 0.1 + i * 0.575, 2.72, -0.02], [0.05, 0.14, 2.0]);
    g.box([0, 2.82, 0], [W, 0.025, 2.4], 0);
    g.pal('ply_paint', PAL_ID.hoard).box([0, 3.02, -1.2], [W, 0.72, 0.02], 0).box([0, 3.02, 1.2], [W, 0.72, 0.02], 0);
    g.artv('hoard', 'sheeting').panel([0, 3.02, -1.2115], 4.7, 0.66, { uv: [0, 0.3, 1, 0.65] });
    for (const x of [-1.2, 1.2]) {
      if (g.mid)
        g.m('sig_black')
          .cyl([x, 2.54, 0.1], 0.05, 0.08, { seg: 8 })
          .torus([x, 2.47, 0.1], 0.055, 0.004, 'y', { seg: 4 });
      g.glow(1).ball([x, 2.48, 0.1], 0.04, { seg: g.L(10, 6, 4) });
      g.light({ pos: [x, 2.46, 0.1], cd: 60, k: 5000, radius: 6, size: 0.05, on: 'street' });
      g.glint([x, 2.46, 0.1], [0, 0, 0], GLINT.CASE, 40);
    }
    if (g.hi) {
      g.m('cable').tube(
        range(9).map((i): V3 => [-2.4 + i * 0.6, 2.61 - (i & 1) * 0.04, 0.12]),
        0.006,
        { seg: 4 },
      );
    }
    for (const x of [-2.25, 0, 2.25]) g.post(x, zp, 0.12, 2.8);
    for (const x of [-1.8, -0.6, 0.6, 1.8]) g.post(x, z + 0.3, 0.45, 2.7);
  },
};

export const works: Record<string, Model> = {
  cone,
  barrel,
  barrier_jersey: jersey,
  barrier_wood: board,
  fence_construction: fence,
  hoarding,
};
