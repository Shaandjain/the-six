import { PAL_ID } from '../../../src/props/finishes.ts';
import type { Geo, V2, V3 } from '../geo.ts';
import { bagBlob, stickers } from './furniture.ts';
import { range, rrect, type Model } from './parts.ts';

/** Things that stand in a row at the curb: litter bins, bike rings, letter boxes, parking pay machines. Proportions
 *  from street photos of 2025 and 2026. */
/** horizontal rounded-rectangle section at height y, for lofts */
const ring4 = (g: Geo, y: number, w: number, d: number, r = 0.035, z = 0): V3[] =>
  rrect(w, d, r, g.L(4, 2, 1)).map(([a, b]) => [a, y, z - b] as V3);

/** the wide black steel bin of the last years: pressed dots on two doors, smooth grey band, three sloping openings */
function binWide(g: Geo) {
  const w = 1.28,
    d = 0.62,
    zf = -d / 2;
  g.m('black_matte').box([0, 0.045, 0.01], [w - 0.1, 0.05, d - 0.12], 0, '-y');
  g.m('black').box([0, 0.36, 0.006], [w - 0.012, 0.58, d - 0.012], 0.008);
  for (const s of [-1, 1]) g.m('bin_black').box([(s * w) / 4, 0.345, zf - 0.002], [w / 2 - 0.014, 0.53, 0.022], 0.006);
  if (g.mid) for (const s of [-1, 1]) g.box([(s * w) / 2, 0.345, 0], [0.014, 0.53, d - 0.06], 0.005);
  g.m('char').box([0, 0.7, 0], [w + 0.018, 0.115, d + 0.018], 0.006);
  g.m('black').box([0, 0.812, 0], [w, 0.11, d], 0.005);
  // hopper: the front leans back 23 degrees under a thin lid with a rounded rear edge
  const y0 = 0.866,
    y1 = 1.12,
    lean = 0.108,
    prof: V2[] = [
      [d / 2, y0],
      [zf, y0],
      [zf + lean, y1],
      [zf + lean - 0.012, y1 + 0.004],
      [zf + lean - 0.012, y1 + 0.022],
      [d / 2 - 0.09, y1 + 0.022],
      [d / 2 - 0.03, y1 - 0.01],
      [d / 2, y1 - 0.07],
    ];
  g.at([0, 0, 0], [0, 90, 0], () =>
    g.prismZ(
      prof.map(([z, y]) => [-z, y] as V2),
      -w / 2,
      w / 2,
      { b: 0.006, crease: 34 },
    ),
  );
  for (const i of range(3))
    g.at([(i - 1) * -0.412, 1.012, zf + 0.0606], [23, 0, 0], () => {
      g.m('void').panel([0, 0, -0.0012], 0.36, 0.17);
      if (!g.mid) return;
      g.m('black');
      for (const s of [-1, 1])
        g.box([0, s * 0.092, -0.006], [0.39, 0.016, 0.016], 0.003).box(
          [s * 0.188, 0, -0.006],
          [0.016, 0.17, 0.016],
          0.003,
        );
      g.box([0, 0.055, 0.004], [0.35, 0.05, 0.012], 0.002);
    });
  if (g.mid) {
    for (const i of range(3))
      g.at([(i - 1) * -0.412, 0.893, zf + 0.0105], [23, 0, 0], () =>
        g.art(i === 2 ? 'binlab1' : 'binlab0', 'black').panel([0, 0, -0.0012], 0.12, 0.045),
      );
    g.art('binicons', 'black').panel([-0.38, 0.812, zf - 0.0012], 0.24, 0.07);
    g.art('butts', 'black').panel([0.45, 0.7, zf - 0.0102], 0.09, 0.05);
    g.m('stainless').box([0.08, 0.7, zf - 0.012], [0.03, 0.03, 0.008], 0.003);
  }
  stickers(g, 'black', zf - 0.0135, [
    [0.36, 0.5, 0.12, 5],
    [-0.2, 0.42, 0.1, 6],
    [-0.45, 0.28, 0.16, 4],
  ]);
}

/** the older moulded bin: silver-grey barrel with dots, dark band, pale green hood */
function binHood(g: Geo) {
  const s = (y: number, w: number, d: number, z = 0) => ring4(g, y, w, d, 0.1, z);
  g.m('steel_dark').cyl([0, 0, 0], 0.16, 0.08, { caps: '' });
  g.m('bin_grey').loft([s(0.06, 0.52, 0.42), s(0.12, 0.58, 0.47), s(0.45, 0.68, 0.54), s(0.76, 0.73, 0.57)]);
  g.m('char').loft([s(0.755, 0.745, 0.585), s(0.865, 0.75, 0.59)]);
  g.m('grey').loft([s(0.86, 0.73, 0.57), s(0.93, 0.73, 0.57)]);
  g.m('void').loft([s(0.92, 0.64, 0.46, 0.01), s(1.1, 0.64, 0.46, 0.01)], { caps: false });
  if (g.mid) {
    g.m('grey');
    for (const k of [-1, 1]) g.box([k * 0.335, 1.0, 0.03], [0.035, 0.2, 0.46], 0.012);
    g.box([0, 1.0, 0.26], [0.66, 0.2, 0.03], 0.01);
  }
  for (const a of [0, 180]) g.at([0, 0.81, 0], a, () => g.art('binlab0', 'char').panel([0, 0, -0.2962], 0.26, 0.095));
  g.art('gb', 'grey').panel([0.17, 0.895, -0.2862], 0.1, 0.05);
  const hood = (u: number, t: number): V3 => {
    const c = 2 * u - 1,
      e = 2 * t - 1;
    return [
      c * 0.415 * (1 - 0.05 * e * e),
      1.085 + 0.15 * Math.sin((0.1 + 0.82 * t) * Math.PI) - 0.055 * c ** 4,
      (t - 0.5) * 0.76 - 0.02,
    ];
  };
  g.m('lid_green').patch(g.L(12, 7, 4), g.L(12, 7, 4), (u, t) => hood(1 - u, t), { two: true, thick: 0.014 });
  if (g.hi) {
    const rim = range(25).map(i => {
      const a = i / 24;
      return a < 0.5 ? hood(a * 2, 0) : hood(1, (a - 0.5) * 2);
    });
    g.tube(rim, 0.009, { seg: 6 });
  }
}

const bin: Model = {
  variants: [4, 3],
  lod: [16, 50, 200],
  shadow: 50,
  build(g, v) {
    v ? binHood(g) : binWide(g);
    if (g.hi)
      g.when(4, 0b0010, () => {
        const y = v ? 1.23 : 1.142;
        g.m('paper').cyl([0.2, y, 0.03], 0.036, 0.11, { r1: 0.045, seg: 12 });
        if (!v)
          g.pal('paint', PAL_ID.news).at([-0.05, y + 0.033, 0.09], [90, 30, 0], () =>
            g.cyl([0, 0, 0], 0.033, 0.12, { seg: 12 }),
          );
      });
    if (g.mid) g.when(5, 0b0001, () => bagBlob(g, [v ? 0.6 : 0.86, 0, 0.02], 0.25, 3));
    g.post(-0.3, 0, 0.35, 1.2).post(0.3, 0, 0.35, 1.2);
  },
};

/** post and ring: galvanised pipe with a cast cap, flat cast ring bolted through at top and bottom */
const ring: Model = {
  lod: [12, 36, 120],
  shadow: 30,
  build(g) {
    g.m('galv').cyl([0, -0.02, 0], 0.031, 0.95, { caps: '', seg: g.L(16, 8, 5) });
    g.m('alu_dull').lathe(
      [
        [0.034, 0.9],
        [0.036, 0.925],
        [0.036, 0.945],
        [0.031, 0.956],
        [0, 0.958],
      ],
      { seg: g.L(16, 8, 5) },
    );
    g.m('ring_cast').at([0, 0.62, 0], [90, 0, 0], () =>
      g.lathe(
        [
          [0.196, -0.011],
          [0.24, -0.011],
          [0.244, -0.007],
          [0.244, 0.007],
          [0.24, 0.011],
          [0.196, 0.011],
          [0.193, 0],
          [0.196, -0.011],
        ],
        { seg: g.L(44, 22, 12), crease: 40 },
      ),
    );
    if (g.mid)
      for (const s of [-1, 1])
        g.at([0, 0.62 + s * 0.219, 0], [90, 0, 0], () => {
          g.m('ring_cast').cyl([0, -0.04, 0], 0.036, 0.08, { seg: g.L(18, 8, 5), b: 0.006 });
          if (g.hi) g.m('stainless').cyl([0, -0.048, 0], 0.011, 0.096, { seg: 6 });
        });
    if (g.hi) g.artv('tag', 'galv').panel([0, 0.28, -0.0325], 0.05, 0.05);
    g.post(0, 0, 0.05, 0.95);
  },
};

/** red street letter box: ribbed base, parcel drawer under the lid, blue band, codes all over */
function letterBox(g: Geo) {
  const w = 0.57,
    d = 0.56,
    zf = -d / 2,
    yb = 0.4;
  g.m('grey').box([0, yb / 2, 0], [w - 0.02, yb, d - 0.02], 0, '-y');
  if (g.mid)
    for (const a of [0, 90, 180, 270])
      g.at([0, yb / 2, 0], a, () => {
        for (const i of range(6)) g.box([-0.22 + i * 0.088, 0, zf + 0.004], [0.052, yb - 0.02, 0.02], 0.004, '+z');
      });
  g.art('mailwrap', 'post_red');
  for (const s of [-1, 1])
    g.at([0, 0.865, 0], s * 90, () => g.panel([0, 0, -w / 2], d - 0.03, 0.9, { uv: [0, 0, 0.62, 1] }));
  g.at([0, 0.865, 0], 180, () => g.panel([0, 0, zf], w - 0.03, 0.9, { uv: [0.3, 0, 0.93, 1] }));
  g.m('post_red').box([0, 1.317, 0], [w, 0.012, d], 0.005, '-y');
  for (const x of [-1, 1])
    for (const z of [-1, 1]) g.box([x * (w / 2 - 0.0085), 0.865, z * (d / 2 - 0.0085)], [0.019, 0.9, 0.019], 0.004);
  // front: rim, drawer recess, notice strip, band, door
  g.art('mailwrap', 'post_red').panel([0, 1.29, zf], w - 0.03, 0.05, { uv: [0, 0.1, 0.9, 0.18] });
  for (const s of [-1, 1]) g.panel([s * 0.258, 1.16, zf], 0.026, 0.21, { uv: [0.1, 0.1, 0.14, 0.45] });
  g.m('void').panel([0, 1.215, zf + 0.05], 0.5, 0.11);
  g.m('post_red').box([0, 1.262, zf + 0.026], [0.5, 0.006, 0.052]);
  g.box([0, 1.222, zf - 0.008], [0.46, 0.03, 0.026], 0.006).box([0, 1.14, zf + 0.028], [0.5, 0.05, 0.05], 0.004);
  g.m('stainless').at([0, 1.115, zf - 0.004], [24, 0, 0], () => {
    g.box([0, 0, 0], [0.49, 0.075, 0.008], 0.002);
    if (g.mid)
      g.art('mailtimes', 'sheeting').panel([0.1, 0, -0.0052], 0.13, 0.055).panel([-0.12, 0, -0.0052], 0.13, 0.055);
  });
  g.art('mailfront', 'post_red').panel([0, 0.985, zf - 0.002], 0.49, 0.153);
  g.m('post_red').box([0, 0.66, zf + 0.006], [0.512, 0.49, 0.016], 0.005);
  g.art('mailwrap', 'post_red').panel([0, 0.66, zf - 0.0026], 0.5, 0.478, { uv: [0.05, 0.12, 0.8, 0.84] });
  if (g.mid) {
    g.m('post_red').box([0.16, 0.845, zf - 0.008], [0.12, 0.062, 0.022], 0.004);
    g.m('white').box([0.16, 0.838, zf - 0.02], [0.09, 0.022, 0.004]);
    g.m('sig_black')
      .box([0, 0.906, zf + 0.002], [0.51, 0.006, 0.01])
      .at([0.16, 0.7, zf - 0.003], [-90, 0, 0], () => g.cyl([0, 0, 0], 0.012, 0.008, { seg: 10 }));
  }
  stickers(g, 'post_red', zf - 0.0038, [
    [-0.17, 0.55, 0.09, 5],
    [0.14, 0.76, 0.08, 6],
  ]);
}

const mailbox: Model = {
  variants: [2, 3],
  lod: [15, 45, 180],
  shadow: 45,
  build(g, v) {
    for (const x of v ? [-0.292, 0.292] : [0]) {
      g.at([x, 0, 0], 0, () => letterBox(g));
      g.post(x, 0, 0.33, 1.3);
    }
  },
};

/** parking pay machine: black tapered body, putty-coloured face, funnel that carries the solar panel, round green P on
 *  the sides */
const pay: Model = {
  lod: [13, 40, 140],
  shadow: 35,
  build(g) {
    const s = (y: number, w: number, d: number, r = 0.035) => ring4(g, y, w, d, r);
    g.m('black_matte').loft([s(0, 0.345, 0.325), s(1.3, 0.31, 0.285)], { caps: false });
    g.m('black').loft([
      s(1.298, 0.33, 0.305),
      s(1.318, 0.385, 0.36, 0.05),
      s(1.365, 0.39, 0.365, 0.05),
      s(1.395, 0.35, 0.325, 0.05),
    ]);
    g.loft([
      s(1.39, 0.16, 0.14),
      s(1.45, 0.19, 0.17),
      s(1.52, 0.31, 0.27),
      s(1.6, 0.52, 0.44, 0.06),
      s(1.65, 0.56, 0.48, 0.06),
    ]);
    g.m('solar').box([0, 1.653, 0], [0.5, 0.012, 0.42], 0.004);
    g.at([0, 1.0, -0.1502], [0.88, 0, 0], () => {
      g.m('steel_dark').box([0, 0, 0.002], [0.245, 0.49, 0.012], 0.004);
      g.art('pay').panel([0, 0, -0.0048], 0.23, 0.46);
    });
    if (g.mid) {
      g.m('black').box([0, 0.42, -0.1572], [0.24, 0.52, 0.01], 0.004);
      g.m('sig_black').box([0, 0.72, -0.1535], [0.08, 0.035, 0.008], 0.003);
    }
    for (const a of [-90, 90])
      g.at([0, 0, 0], a, () => {
        g.art('gp', 'black_matte').at([0, 1.13, -0.1592], [0.8, 0, 0], () => g.panel([0, 0, 0], 0.19, 0.19));
        g.art('paylabel').at([0, 0.76, -0.164], [0.8, 0, 0], () => g.panel([0, 0, 0], 0.115, 0.48));
      });
    stickers(g, 'black_matte', -0.1625, [[0.03, 0.42, 0.12, 0]]);
    g.post(0, 0, 0.19, 1.6);
  },
};

export const curb: Record<string, Model> = { bin, bike_ring: ring, mailbox, pay_station: pay };
