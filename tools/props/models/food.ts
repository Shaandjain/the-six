import { PAL_ID } from '../../../src/props/finishes.ts';
import { GLINT } from '../../../src/props/format.ts';
import { bez, Geo, type V2, type V3 } from '../geo.ts';
import { bagBlob, foliage, pane } from './furniture.ts';
import { fillet, ngon, range, rrect, type Model } from './parts.ts';

/** octagonal canopy with hanging edge, ribs and pole. pal = palette id, or a two-colour pair of finishes for striped
 *  panels */
export function umbrella(
  g: Geo,
  p: V3,
  r: number,
  h: number,
  o: {
    palette?: number;
    n?: number;
    rise?: number;
    pole?: string;
    valance?: number;
    tilt?: number;
    poleR?: number;
    scallop?: boolean;
    stripe?: boolean;
  } = {},
) {
  const n = o.n ?? 8,
    rise = o.rise ?? r * 0.34,
    val = o.valance ?? 0.16,
    seg = g.L(n * 4, n * 2, n),
    edge = (a: number) => {
      const w = (2 * Math.PI) / n,
        k = ((a % w) + w) % w;
      return Math.cos(w / 2) / Math.cos(k - w / 2);
    },
    fold = (a: number) => Math.sin((((a * n) / (2 * Math.PI)) % 1) * Math.PI) ** 2;
  g.at(p, [o.tilt ?? 0, 0, 0], () => {
    const fr = (u: number, v: number): V3 => {
      const a = -u * 2 * Math.PI,
        q = Math.max(0.02, 1 - v),
        e = edge(-a) * r * q;
      return [Math.cos(a) * e, h - rise * q ** 1.25 - fold(-a) * 0.05 * r * q * v * 2, Math.sin(a) * e];
    };
    g.cloth('canvas', (o.palette ?? PAL_ID.umbrella) + 1, 3, o.stripe).patch(seg, g.L(6, 3, 2), fr, {
      closed: true,
      two: true,
      uv: (u, v) => [u * n, (1 - v) * 0.2],
    });
    if (val)
      g.patch(
        seg,
        1,
        (u, v) => {
          const a = -u * 2 * Math.PI,
            e = edge(-a) * r,
            dip = o.scallop ? 0.35 * val * Math.abs(Math.sin(u * n * 2 * Math.PI)) : 0;
          return [Math.cos(a) * e, h - rise - (1 - v) * val + (1 - v) * dip, Math.sin(a) * e];
        },
        { closed: true, two: true, uv: (u, v) => [u * n, 1 - v] },
      );
    if (g.hi) {
      g.m('steel_dark');
      for (const i of range(n)) {
        const a = (i / n) * 2 * Math.PI,
          c = Math.cos(a),
          s = Math.sin(a),
          e = r * 0.98;
        g.rod([c * 0.03, h - 0.06, s * 0.03], [c * e, h - rise - 0.012, s * e], 0.006, { seg: 4, caps: false }).rod(
          [c * 0.04, h - rise - 0.32, s * 0.04],
          [c * e * 0.5, h - rise * 0.6, s * e * 0.5],
          0.005,
          { seg: 4, caps: false },
        );
      }
    }
    g.m(o.pole ?? 'cedar').cyl([0, 0, 0], o.poleR ?? 0.022, h + 0.03, { seg: g.L(12, 7, 4), caps: 't' });
    if (g.mid) g.ball([0, h + 0.05, 0], 0.03, { seg: 8 });
  });
}

export function chair(g: Geo, p: V3, a: number, paint: () => void) {
  g.at(p, a, () => {
    if (g.lod === 2) {
      paint();
      g.box([0, 0.45, 0], [0.38, 0.03, 0.38]).box([0, 0.68, 0.18], [0.38, 0.35, 0.02]);
      return;
    }
    const s = g.L(7, 4, 3);
    paint();
    for (const x of [-0.18, 0.18]) {
      g.tube(
        [
          [x * 1.1, 0, 0.23],
          [x, 0.45, 0.17],
          [x, 0.84, 0.24],
        ],
        0.011,
        { seg: s },
      ).rod([x, 0.45, -0.17], [x * 1.12, 0, -0.21], 0.011, { seg: s });
      g.rod([x, 0.45, -0.17], [x, 0.45, 0.17], 0.01, { seg: s });
    }
    for (const i of range(g.L(6, 4, 3)))
      g.box([0, 0.456, -0.16 + (i * 0.32) / (g.L(6, 4, 3) - 1)], [0.38, 0.012, 0.042], 0.003);
    for (const y of [0.62, 0.72, 0.82]) g.box([0, y, 0.2 + (y - 0.62) * 0.14], [0.36, 0.05, 0.012], 0.003);
  });
}

export function cafeTable(g: Geo, p: V3, o: { square?: boolean; set?: boolean } = {}) {
  g.at(p, 0, () => {
    g.m('steel_dark')
      .cyl([0, 0.02, 0], 0.022, 0.7, { seg: g.L(10, 6, 4) })
      .cyl([0, 0, 0], 0.21, 0.025, { seg: g.L(20, 10, 6), r1: 0.19 });
    o.square
      ? g.m('cedar').box([0, 0.735, 0], [0.62, 0.028, 0.62], 0.006)
      : g.m('stainless').cyl([0, 0.72, 0], 0.32, 0.025, { seg: g.L(28, 14, 8), b: 0.005 });
    if (o.set !== false && g.hi) {
      g.m('paper').cyl([0.1, 0.749, 0.08], 0.034, 0.09, { r1: 0.04, seg: 10 });
      g.m('chrome').cyl([-0.09, 0.749, -0.06], 0.025, 0.1, { seg: 10 });
      g.m('steel_dark').box([0.0, 0.8, -0.14], [0.12, 0.1, 0.1], 0.01);
      g.m('white').cyl([-0.12, 0.749, 0.12], 0.1, 0.012, { seg: 16 });
    }
  });
}

/** tyre and dished rim; the dish looks toward -Z, or toward +Z with side 1 */
const wheel = (g: Geo, c: V3, r: number, w: number, side = -1) =>
  g.at(c, [-90 * side, 0, 0], () => {
    const s = g.L(28, 14, 8);
    g.m('tyre').lathe(
      [
        [r * 0.62, -w / 2],
        [r * 0.94, -w / 2],
        [r, -w * 0.36],
        [r, w * 0.36],
        [r * 0.94, w / 2],
        [r * 0.62, w / 2],
      ],
      { seg: s, crease: 55 },
    );
    g.m('alu')
      .lathe(
        [
          [0, -w * 0.42],
          [r * 0.3, -w * 0.46],
          [r * 0.34, -w * 0.3],
          [r * 0.58, -w * 0.28],
          [r * 0.64, -w * 0.48],
        ],
        { seg: s, crease: 40 },
      )
      .lathe(
        [
          [r * 0.64, w * 0.48],
          [r * 0.58, w * 0.3],
          [0, w * 0.3],
        ],
        { seg: s },
      );
  });

/** Hot dog stand facing -Z, vendor at +Z. 0 the usual one: red and yellow awning with a lit sign box on top, quilted
 *  stainless front, price board, canvas booth at one end. 1 older cart under a striped umbrella */
const hotdog: Model = {
  variants: [4, 1],
  lod: [16, 50, 220],
  shadow: 60,
  reach: 1,
  build(g, v) {
    const W = 1.9,
      D = 0.84,
      y0 = 0.34,
      H = 0.62,
      t = y0 + H + 0.03;
    g.m('stainless')
      .box([0, y0 + H / 2, 0], [W, H, D], 0.012)
      .box([0, y0 + H + 0.015, -0.02], [W + 0.08, 0.03, D + 0.16], 0.006);
    g.m('quilt').box([0, y0 + H / 2, -D / 2 - 0.004], [W - 0.05, H - 0.05, 0.01], 0.003);
    for (const x of [-0.72, 0.72]) for (const z of [-0.41, 0.41]) if (z < 0 || g.mid) wheel(g, [x, 0.2, z], 0.2, 0.08);
    if (g.mid) g.m('steel_dark').box([0, y0 - 0.04, 0], [W - 0.1, 0.05, D - 0.1]);
    g.art('bigdog').panel([-0.5, y0 + H * 0.52, -D / 2 - 0.0115], 0.74, 0.185);
    g.at([0.52, 0.02, -D / 2 - 0.16], [8, 0, 0], () => {
      g.m('post_red').box([0, 0.4, 0.012], [0.62, 0.8, 0.02], 0.004);
      g.artv('menu').panel([0, 0.41, 0], 0.5, 0.74);
    });
    // grill, steam table, sneeze guard, bottles, cans
    g.m('stainless')
      .box([0.42, t + 0.09, 0.08], [0.86, 0.18, 0.5], 0.01)
      .box([-0.5, t + 0.07, 0.08], [0.74, 0.14, 0.5], 0.01);
    if (g.mid) {
      g.m('iron').box([-0.5, t + 0.145, 0.08], [0.66, 0.02, 0.42], 0.004);
      for (const i of range(3))
        g.m('chrome')
          .box([0.14 + i * 0.28, t + 0.192, 0.08], [0.25, 0.024, 0.44], 0.01)
          .cyl([0.14 + i * 0.28, t + 0.204, 0.08], 0.012, 0.03, { seg: 8 });
    }
    if (g.hi)
      for (const i of range(9))
        g.m('sausage').rod([-0.78 + i * 0.07, t + 0.17, -0.05], [-0.78 + i * 0.07, t + 0.17, 0.13], 0.014, { seg: 7 });
    pane(g, [0.86, t, -0.3], [-0.86, t, -0.3], 0.34);
    if (g.mid) {
      g.m('stainless');
      for (const x of [-0.87, 0.87]) g.box([x, t + 0.17, -0.3], [0.02, 0.36, 0.03], 0.003);
      const col = ['yellow_plastic', 'post_red', 'yellow_plastic', 'green_p', 'post_red', 'white'],
        n = g.L(6, 4, 0);
      for (const i of range(n))
        g.m(col[i])
          .cyl([-0.62 + i * 0.13, t, -0.4], 0.03, 0.15, { seg: 9 })
          .cyl([-0.62 + i * 0.13, t + 0.15, -0.4], 0.026, 0.05, { r1: 0.004, seg: 9 });
      if (g.hi)
        for (const i of range(10))
          g.pal('paint', PAL_ID.news, i % 3).cyl(
            [0.3 + (i % 5) * 0.066, t, -0.44 + Math.floor(i / 5) * 0.066],
            0.031,
            0.12,
            { seg: 10 },
          );
    }
    g.m('hyd_blue').rbox([-1.32, 0, 0.15], [0.42, 0.38, 0.36], 0.04, 0.012);
    g.m('white').rbox([-1.32, 0.38, 0.15], [0.44, 0.07, 0.38], 0.04, 0.015);
    if (g.mid) {
      g.m('post_red').rbox([-1.28, 0.45, 0.17], [0.4, 0.3, 0.34], 0.04, 0.012);
      g.m('white').rbox([-1.28, 0.75, 0.17], [0.42, 0.06, 0.36], 0.04, 0.012);
      g.at([-1.45, 0, 0.85], 14, () => {
        g.m('steel_dark')
          .box([0, 0.26, 0], [0.5, 0.05, 0.34])
          .rod([-0.26, 0.48, -0.18], [0.26, 0.48, -0.18], 0.014, { seg: 5 })
          .rod([-0.26, 0.48, 0.18], [0.26, 0.48, 0.18], 0.014, { seg: 5 });
        g.m('post_red').box([-0.1, 0.24, 0], [0.26, 0.34, 0.3], 0.03);
        g.m('steel_dark').box([0.13, 0.2, 0], [0.18, 0.24, 0.28], 0.02);
      });
    }
    if (!v) {
      // frame, vinyl awning with a hanging front edge, sign box above, booth of red canvas
      const x0 = -1.32,
        x1 = 1.32,
        zf = -1.02,
        zr = 0.62,
        ye = 2.02,
        yr = 2.42;
      g.m('galv');
      for (const x of [x0 + 0.06, x1 - 0.06]) {
        for (const z of [-0.36, zr - 0.04])
          g.rod([x, 0, z], [x, z < 0 ? 2.22 : yr - 0.03, z], 0.016, { seg: g.L(8, 5, 4) });
        if (g.mid)
          g.rod([x, 1.55, -0.36], [x, ye, zf + 0.04], 0.012, { seg: 5 }).rod(
            [x, ye + 0.01, zf + 0.02],
            [x, yr - 0.03, zr - 0.04],
            0.013,
            { seg: 5 },
          );
      }
      const n = g.L(12, 6, 1),
        S = 11;
      g.cloth('canvas', 0, 0);
      const stripes = (k: number, paint: string) => {
        g.m(paint);
        for (const i of range(S))
          if (i % 2 === k) {
            const a = x0 + ((x1 - x0) * i) / S,
              b = x0 + ((x1 - x0) * (i + 1)) / S;
            g.patch(
              1,
              n,
              (u, w) => {
                const q = 1 - w;
                return [b + (a - b) * u, yr + (ye - yr) * q - 0.035 * Math.sin(q * Math.PI), zr + (zf - zr) * q];
              },
              { two: true, thick: 0.004 },
            ).patch(1, 1, (u, w) => [b + (a - b) * u, ye - 0.2 * (1 - w), zf - 0.004], { two: true, thick: 0.004 });
          }
      };
      stripes(0, 'vinyl_red');
      stripes(1, 'vinyl_yellow');
      g.at([0, 2.27, zf + 0.28], 0, () => {
        g.m('post_red').box([0, 0.24, 0], [1.62, 0.46, 0.2], 0.012);
        for (const a of [0, 180])
          g.at([0, 0.24, 0], a, () => {
            g.lit('hotsign').panel([0, 0, -0.1012], 1.54, 0.385);
            g.glint([0, 0, -0.12], [0, 0, -1], GLINT.AD, 120);
          });
        if (g.mid) {
          g.m('galv');
          for (const x of [-0.6, 0.6]) g.rod([x, -0.18, 0.05], [x, 0.03, 0], 0.014, { seg: 5 });
        }
      });
      g.at([1.62, 0, 0.1], 0, () => {
        g.m('vinyl_red').box([0, 1.1, 0], [0.62, 2.2, 0.95], 0.02, '-y');
        g.box([0, 2.23, 0], [0.7, 0.06, 1.03], 0.012);
        if (g.mid) {
          g.m('vinyl_yellow').box([0, 0.06, 0], [0.63, 0.12, 0.96]).box([0, 1.95, 0], [0.63, 0.1, 0.96]);
          g.m('win_dark').box([0.02, 1.45, -0.476], [0.42, 0.55, 0.004]);
        }
      });
      g.light({
        pos: [0, 2.1, -0.2],
        dir: [0, -1, 0.1],
        cd: 95,
        k: 3800,
        radius: 6,
        inner: 0.7,
        outer: 1.5,
        size: 0.4,
        on: 'sign',
      });
      if (g.mid) g.glow(5).at([0, 2.12, -0.2], [-90, 0, 0], () => g.panel([0, 0, 0], 1.1, 0.035));
    } else {
      umbrella(g, [0, t, 0.2], 1.35, 1.62, {
        palette: PAL_ID.stripe,
        pole: 'galv',
        valance: 0.2,
        scallop: true,
        stripe: true,
      });
      g.light({ pos: [0, t + 1.05, 0], cd: 45, k: 3500, radius: 5, size: 0.08, on: 'sign' });
      if (g.mid) g.glow(0).ball([0, t + 1.08, 0], 0.03, { seg: 8 });
      g.glint([0, t + 1.05, 0], [0, 0, 0], GLINT.WARM, 45);
    }
    if (g.mid)
      g.when(2, 0b0111, () => {
        for (const [x, z] of [
          [-1.7, -0.75],
          [1.95, -0.85],
        ])
          g.at([x, 0, z], 20, () => {
            g.m('orange')
              .rbox([0, 0, 0], [0.28, 0.03, 0.28], 0.02, 0.006)
              .lathe(
                [
                  [0.1, 0.03],
                  [0.026, 0.46],
                  [0, 0.46],
                ],
                { seg: g.L(16, 9, 5) },
              );
          });
      });
    g.post(-0.6, 0, 0.45, 1.3).post(0, 0, 0.45, 1.3).post(0.6, 0, 0.45, 1.3).post(1.62, 0.1, 0.45, 2.2);
  },
};

/** step van, nose toward +X, hatch toward -Z with a lit kitchen behind it; drawn 6.3 m long and scaled to 7 m */
const truck: Model = {
  lod: [24, 80, 300],
  shadow: 100,
  reach: 1.6,
  build: g => void g.at([0, 0, 0], 0, () => stepVan(g), 1.12),
};

function stepVan(g: Geo) {
  const X0 = -3.1,
    Z = 1.08,
    Y0 = 0.46,
    Y1 = 2.86,
    side: V2[] = [
      [X0, Y0],
      [2.75, Y0],
      [3.15, 0.56],
      [3.15, 1.2],
      [3.02, 1.34],
      [2.5, 1.42],
      [2.05, 2.5],
      [1.92, Y1],
      [X0, Y1],
    ],
    body = () => g.pal('paint', PAL_ID.truck);
  body();
  g.prismZ(side, -Z, Z, { b: 0.03, caps: 't', crease: 30 });
  // hatch side: panels around the opening
  const h = { a: -2.2, b: 0.55, c: 1.32, d: 2.22 },
    A = { x0: -2.98, x1: 1.72, y0: 0.72, y1: 2.6 },
    zf = -Z;
  g.flat(
    [
      [X0, Y0, zf],
      [X0, A.y0, zf],
      [3.15, A.y0, zf],
      [3.15, 0.56, zf],
      [2.75, Y0, zf],
    ].map(p => p as V3),
    [0, 0, -1],
  );
  g.flat(
    [
      [A.x1, A.y0, zf],
      [A.x1, Y1, zf],
      [1.92, Y1, zf],
      [2.05, 2.5, zf],
      [2.5, 1.42, zf],
      [3.02, 1.34, zf],
      [3.15, 1.2, zf],
      [3.15, A.y0, zf],
    ].map(p => p as V3),
    [0, 0, -1],
  );
  g.flat(
    [
      [X0, A.y1, zf],
      [X0, Y1, zf],
      [A.x1, Y1, zf],
      [A.x1, A.y1, zf],
    ].map(p => p as V3),
    [0, 0, -1],
  );
  g.flat(
    [
      [X0, A.y0, zf],
      [X0, A.y1, zf],
      [A.x0, A.y1, zf],
      [A.x0, A.y0, zf],
    ].map(p => p as V3),
    [0, 0, -1],
  );
  const sub = (x0: number, x1: number, y0: number, y1: number) => {
    const u = (x: number) => (A.x1 - x) / (A.x1 - A.x0),
      v = (y: number) => (A.y1 - y) / (A.y1 - A.y0);
    g.panel([(x0 + x1) / 2, (y0 + y1) / 2, zf], x1 - x0, y1 - y0, { uv: [u(x1), v(y1), u(x0), v(y0)] });
  };
  for (const k of range(3))
    g.when(6, [0b1001, 0b0010, 0b0100][k], () => {
      g.art('truckh' + k);
      sub(A.x0, h.a, A.y0, A.y1);
      sub(h.b, A.x1, A.y0, A.y1);
      sub(h.a, h.b, A.y0, h.c);
      sub(h.a, h.b, h.d, A.y1);
      g.art('truckm' + k).panel([h.b + 0.42, 1.72, zf - 0.012], 0.6, 0.9, { back: 'alu' });
      g.at([0, 0, 0], 180, () => g.art('truck' + k).panel([0.63, 1.66, -Z - 0.0015], 4.7, 1.88));
    });
  // kitchen: steel box, shelves, hood, warm tubes
  const kx = (h.a + h.b) / 2,
    kw = h.b - h.a,
    kd = 0.95;
  g.m('stainless');
  g.flat(
    [
      [h.a, h.c, zf + kd],
      [h.b, h.c, zf + kd],
      [h.b, h.d, zf + kd],
      [h.a, h.d, zf + kd],
    ].reverse() as V3[],
    [0, 0, -1],
  );
  g.flat(
    [
      [h.a, h.c, zf],
      [h.b, h.c, zf],
      [h.b, h.c, zf + kd],
      [h.a, h.c, zf + kd],
    ].reverse() as V3[],
    [0, 1, 0],
  );
  g.m('white').flat(
    [
      [h.a, h.d, zf],
      [h.a, h.d, zf + kd],
      [h.b, h.d, zf + kd],
      [h.b, h.d, zf],
    ].reverse() as V3[],
    [0, -1, 0],
  );
  g.flat(
    [
      [h.a, h.c, zf],
      [h.a, h.c, zf + kd],
      [h.a, h.d, zf + kd],
      [h.a, h.d, zf],
    ].reverse() as V3[],
    [1, 0, 0],
  );
  g.flat(
    [
      [h.b, h.c, zf],
      [h.b, h.d, zf],
      [h.b, h.d, zf + kd],
      [h.b, h.c, zf + kd],
    ].reverse() as V3[],
    [-1, 0, 0],
  );
  g.glow(5).at([kx, h.d - 0.012, zf + 0.42], [-90, 0, 0], () => g.panel([0, 0, 0], 1.6, 0.12));
  if (g.mid) {
    g.m('steel_dark').box([kx, 1.98, zf + 0.84], [kw * 0.9, 0.02, 0.2]);
    if (g.hi)
      for (const i of range(9))
        g.pal('paint', [PAL_ID.news, PAL_ID.umbrella, PAL_ID.truck][i % 3]).cyl(
          [h.a + 0.3 + i * 0.27, 1.99, zf + 0.84],
          0.04 + (i % 3) * 0.012,
          0.14,
          { seg: 9 },
        );
    g.m('iron').box([kx - 0.6, 1.4, zf + 0.68], [0.9, 0.16, 0.45], 0.01);
    g.m('stainless').box([kx + 0.7, 1.42, zf + 0.7], [0.7, 0.2, 0.4], 0.01);
  }
  g.m('stainless').box([kx, h.c - 0.03, zf - 0.17], [kw + 0.1, 0.03, 0.36], 0.006);
  if (g.mid)
    for (const x of [h.a + 0.2, h.b - 0.2])
      g.rod([x, h.c - 0.045, zf - 0.32], [x, h.c - 0.26, zf - 0.005], 0.01, { seg: 5 });
  body();
  g.at([kx, h.d + 0.04, zf - 0.01], [12, 0, 0], () => g.box([0, 0.02, -0.42], [kw + 0.12, 0.035, 0.86], 0.008));
  if (g.mid) {
    g.m('steel_dark');
    for (const x of [h.a, h.b]) g.rod([x, h.d - 0.25, zf], [x, h.d + 0.19, zf - 0.7], 0.012, { seg: 6 });
  }
  if (g.hi) {
    const col = ['post_red', 'yellow_plastic', 'green_p', 'white'];
    for (const i of range(4))
      g.m(col[i])
        .cyl([kx + 0.7 + i * 0.09, h.c - 0.015, zf - 0.22], 0.026, 0.15, { seg: 9 })
        .cyl([kx + 0.7 + i * 0.09, h.c + 0.135, zf - 0.22], 0.02, 0.045, { r1: 0.004, seg: 8 });
    g.m('steel_dark').box([kx - 0.9, h.c + 0.05, zf - 0.2], [0.16, 0.12, 0.12], 0.008);
  }
  // cab glass, mirrors, lights, bumper, wheels, roof gear
  g.m('glass_dark');
  g.flat(
    [
      [2.12, 2.36, -0.92],
      [2.12, 2.36, 0.92],
      [2.49, 1.47, 0.96],
      [2.49, 1.47, -0.96],
    ]
      .map(p => [p[0] + 0.012, p[1] + 0.005, p[2]] as V3)
      .reverse(),
    [0.92, 0.38, 0],
  );
  const side1: V2[] = [
    [1.76, 1.5],
    [2.36, 1.5],
    [2.02, 2.32],
    [1.76, 2.32],
  ];
  for (const s of [-1, 1])
    g.flat(
      (s > 0 ? side1 : [...side1].reverse()).map((p): V3 => [...p, s * (Z + 0.004)]),
      [0, 0, s],
    );
  g.m('sig_black');
  if (g.mid)
    for (const s of [-1, 1]) {
      g.rod([2.4, 1.6, s * Z], [2.62, 1.75, s * (Z + 0.2)], 0.014, { seg: 5 }).box(
        [2.64, 1.72, s * (Z + 0.23)],
        [0.06, 0.34, 0.2],
        0.02,
      );
    }
  g.m('steel_dark')
    .box([3.18, 0.52, 0], [0.12, 0.2, 2.06], 0.02)
    .box([X0 - 0.06, 0.5, 0], [0.14, 0.16, 2.06], 0.02);
  g.box([3.155, 0.98, 0], [0.02, 0.32, 1.1], 0.004);
  for (const s of [-1, 1]) {
    g.m('chrome').at([3.16, 0.98, s * 0.78], [0, 0, -90], () => g.cyl([0, 0, 0], 0.11, 0.03, { seg: g.L(18, 10, 7) }));
    g.m('white').at([3.19, 0.98, s * 0.78], [0, 0, -90], () => g.cyl([0, 0, 0], 0.09, 0.012, { seg: g.L(18, 10, 7) }));
    g.m('post_red').box([X0 - 0.012, 1.0, s * 0.9], [0.03, 0.26, 0.12], 0.006);
    for (const x of [-1.95, 2.0]) {
      const n = g.L(15, 9, 6),
        arch = range(n).map((i): V3 => {
          const a = (i * Math.PI) / (n - 1);
          return [-Math.cos(a) * 0.47, 0.45 + Math.sin(a) * 0.43, 0];
        });
      g.at([x, 0, s * (Z + 0.002)], s > 0 ? 180 : 0, () => {
        g.m('sig_black').flat(arch, [0, 0, -1]);
        if (g.mid) g.tube(arch, 0.018, { seg: g.L(6, 4, 3) });
      });
      wheel(g, [x, 0.38, s * (Z - 0.055)], 0.38, 0.22, s);
    }
  }
  g.m('stainless')
    .cyl([-1.5, Y1, 0.3], 0.16, 0.24, { seg: g.L(18, 10, 6) })
    .cyl([-1.5, Y1 + 0.24, 0.3], 0.24, 0.08, { r1: 0.1, seg: g.L(18, 10, 6) });
  g.m('white').box([-0.4, Y1 + 0.13, 0.2], [0.8, 0.26, 0.7], 0.02);
  if (g.mid) {
    g.m('white').cyl([-2.75, 0.5, Z + 0.17], 0.14, 0.5, { seg: 12 });
    g.m('orange_steel').box([-3.55, 0.28, 0.4], [0.5, 0.42, 0.42], 0.03);
  }
  for (const x of [-1.6, -0.1])
    g.light({
      pos: [x, h.d - 0.1, zf - 0.3],
      dir: [0, -0.7, -0.7],
      cd: 260,
      k: 3600,
      radius: 7,
      inner: 0.7,
      outer: 1.45,
      size: 0.4,
      on: 'sign',
    });
  g.glint([kx, 1.9, zf - 0.1], [0, 0, -1], GLINT.AD, 260);
  for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) g.post(x, 0, 1.18, 3.2);
}

/** curb-lane patio 6 x 2.2 m: open toward the sidewalk (-Z), rail and planters toward traffic (+Z) */
const patio: Model = {
  variants: [2, 2],
  lod: [20, 60, 250],
  shadow: 70,
  reach: 0.9,
  build(g, v) {
    const W = 6,
      D = 2.2,
      zb = D / 2,
      dk = 0.14,
      n = g.L(15, 8, 1);
    g.m(v ? 'cedar' : 'wood_grey');
    if (g.lod === 2) g.box([0, dk / 2, 0], [W, dk, D], 0, '-y');
    else {
      for (const i of range(n)) g.box([0, dk - 0.014, -zb + ((i + 0.5) * D) / n], [W, 0.028, D / n - 0.008], 0, '-y');
      g.box([0, dk / 2 - 0.01, zb - 0.02], [W, dk - 0.02, 0.04]).box(
        [0, dk / 2 - 0.01, -zb + 0.02],
        [W, dk - 0.02, 0.04],
      );
    }
    const wall = (x0: number, z0: number, x1: number, z1: number) => {
      const l = Math.hypot(x1 - x0, z1 - z0),
        a = (-Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI;
      g.at([(x0 + x1) / 2, dk, (z0 + z1) / 2], a, () => {
        const m = Math.max(2, Math.round(l / 1.5) + 1),
          k = v ? g.L(6, 4, 1) : Math.round(l / g.L(0.115, 0.23, 0.9));
        if (v) {
          g.m('cedar').box([0, 1.0, 0.01], [l + 0.06, 0.035, 0.13], 0.006);
          if (g.lod === 2) g.box([0, 0.48, 0], [l, 0.86, 0.03]);
          else for (const i of range(k)) g.box([0, 0.12 + (i * 0.84) / k, 0], [l, 0.84 / k - 0.018, 0.022], 0.003);
          for (const i of range(m)) g.box([-l / 2 + (i * l) / (m - 1), 0.5, 0.03], [0.07, 1.0, 0.07], 0.006);
        } else {
          g.m('black').box([0, 0.98, 0], [l, 0.03, 0.045], 0.005).box([0, 0.12, 0], [l, 0.025, 0.03]);
          for (const i of range(m)) g.box([-l / 2 + (i * l) / (m - 1), 0.5, 0], [0.045, 1.0, 0.045], 0.004);
          for (const i of range(k)) g.box([-l / 2 + ((i + 0.5) * l) / k, 0.55, 0], [0.014, 0.85, 0.014]);
        }
      });
    };
    wall(-W / 2 + 0.05, zb - 0.06, W / 2 - 0.05, zb - 0.06);
    for (const s of [-1, 1]) wall(s * (W / 2 - 0.05), -zb + 0.5, s * (W / 2 - 0.05), zb - 0.1);
    for (const s of [-1, 1]) {
      const x = s * (W / 2 + 0.33);
      g.pal('wood_paint', PAL_ID.patio).box([x, 0.3, 0.1], [0.5, 0.6, 1.9], 0.012, '-y');
      g.m('soil').box([x, 0.585, 0.1], [0.44, 0.04, 1.84]);
      foliage(g, [x, 0.62, -0.35], [0.26, 0.38, 0.48], 170, 0.055, s > 0 ? 'hedge' : 'leaf', { seed: 21 + s });
      foliage(g, [x, 0.62, 0.55], [0.26, 0.26, 0.46], 190, 0.042, 'flower', { seed: 33 + s });
      g.m('retro_orange');
      if (g.mid) g.box([x, 0.45, 1.056], [0.36, 0.06, 0.006]);
      g.m('retro_white').cyl([s * (W / 2 + 0.33), 0, zb + 0.18], 0.04, 0.95, { seg: g.L(12, 7, 5) });
      g.m('sig_black').cyl([s * (W / 2 + 0.33), 0, zb + 0.18], 0.1, 0.035, { seg: g.L(14, 8, 5), r1: 0.06 });
    }
    const paint = () => g.pal('paint', PAL_ID.patio);
    for (const [x, t] of [
      [-2.0, 0],
      [0, 1],
      [2.0, 2],
    ] as const) {
      cafeTable(g, [x, dk, 0.2], { square: !!v });
      chair(g, [x - 0.58, dk, 0.22 + t * 0.03], 90 + t * 7, paint);
      chair(g, [x + 0.6, dk, 0.16], -84 - t * 9, paint);
    }
    for (const x of [-1.0, 1.0])
      g.when(x < 0 ? 0 : 1, 0b0111, () => {
        umbrella(g, [x * 2, dk, 0.2], 1.25, 2.35, { n: 6, valance: 0.14 });
        g.m('steel_dark').cyl([x * 2, dk, 0.2], 0.24, 0.05, { seg: g.L(18, 9, 6) });
      });
    // string of bulbs on four posts
    g.when(2, 0b1110, () => {
      g.m('black');
      const top = 2.75,
        ps: V3[] = [
          [-W / 2 + 0.05, 0, zb - 0.06],
          [0, 0, zb - 0.06],
          [W / 2 - 0.05, 0, zb - 0.06],
        ];
      for (const p of ps) g.cyl(p, 0.022, top, { seg: g.L(8, 5, 4) });
      for (const i of [0, 1]) {
        const a: V3 = [ps[i][0], top - 0.03, ps[i][2]],
          b: V3 = [ps[i + 1][0], top - 0.03, ps[i + 1][2]];
        g.m('cable').cable(a, b, 0.22, 0.005, 10);
        const m = g.L(9, 5, 4);
        for (const j of range(m)) {
          const t = (j + 0.5) / m,
            p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] - 4 * 0.22 * t * (1 - t) - 0.05, a[2]];
          g.glow(0).ball(p, 0.028, { seg: g.L(8, 5, 4) });
        }
        g.light({
          pos: [(a[0] + b[0]) / 2, top - 0.3, a[2] - 0.05],
          cd: 38,
          k: 2400,
          radius: 6.5,
          size: 0.6,
          on: 'sign',
        });
        g.glint([(a[0] + b[0]) / 2, top - 0.2, a[2]], [0, 0, 0], GLINT.WARM, 30);
      }
    });
    g.when(3, 0b0101, () => {
      g.at([-0.9, 0, -zb - 0.55], 12, () => {
        for (const s of [-1, 1])
          g.at([0, 0, s * 0.02], [s * -12, 0, 0], () => {
            g.m('cedar');
            for (const x of [-0.29, 0.29]) g.box([x, 0.5, s * 0.2], [0.04, 1.0, 0.025]);
            g.artv('chalk', 'black').at([0, 0.56, s * 0.2], s < 0 ? 0 : 180, () =>
              g.panel([0, 0, -0.014], 0.54, 0.84, { back: 'black' }),
            );
          });
      });
    });
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) g.post(x, zb - 0.1, 0.35, 1.1);
    for (const s of [-1, 1]) g.post(s * (W / 2 + 0.3), 0, 0.5, 0.8);
  },
};

/** black bags in a heap, broken-down boxes, now and then an old chair */
const bags: Model = {
  variants: [3, 3, 2],
  lod: [12, 36, 120],
  shadow: 25,
  reach: 0.5,
  build(g, v) {
    const S: [number, number, number, number][][] = [
      [
        [0, 0, 0.27, 1],
        [0.4, 0.12, 0.23, 2],
        [-0.36, 0.05, 0.25, 3],
        [0.1, -0.3, 0.2, 4],
      ],
      [
        [-0.1, 0, 0.29, 5],
        [0.38, -0.05, 0.25, 6],
      ],
      [
        [-0.4, 0, 0.26, 7],
        [0.05, 0.1, 0.28, 8],
        [0.46, -0.05, 0.23, 9],
        [-0.15, -0.28, 0.2, 10],
        [0.2, 0.12, 0.2, 11],
      ],
    ];
    for (const [x, z, r, s] of S[v]) bagBlob(g, [x, s === 11 ? 0.32 : 0, z], r, s);
    g.when(4, 0b0110, () => {
      g.m('ply').at([-0.62, 0.2, 0.1], [0, 20, 12], () =>
        g.box([0, 0, 0], [0.05, 0.42, 0.5], 0.004).box([0.05, -0.02, 0.05], [0.04, 0.36, 0.42], 0.004),
      );
    });
    if (v === 1)
      g.when(5, 0b0011, () => {
        g.m('ply').at([-0.62, 0.17, -0.12], 25, () => g.box([0, 0, 0], [0.42, 0.34, 0.32], 0.004));
      });
    g.post(0, 0, 0.45, 0.6);
  },
};

/** wheeled carts: tall blue or grey one alone, or next to its small green neighbour */
function cart(g: Geo, x: number, w: number, d: number, h: number, a: number, paint: () => void) {
  g.at([x, 0, 0], a, () => {
    const s = (y: number, k: number, r = 0.05): V3[] =>
      rrect(w * k, d * k, r, g.L(3, 2, 1)).map(([p, q]) => [p, y, -q] as V3);
    paint();
    g.loft([s(0.03, 0.8), s(0.08, 0.84), s(h * 0.86, 0.97), s(h * 0.87, 1.04), s(h * 0.91, 1.04)], { caps: true });
    const lid = (u: number, v: number): V3 => {
      const z = d * 0.56 - v * d * 1.14,
        bow = Math.sin(v * Math.PI) * 0.05 + Math.sin(u * Math.PI) * 0.012;
      return [(0.5 - u) * w * 1.08, h * 0.915 + bow + 0.012 + (1 - v) * 0.03, z];
    };
    g.patch(g.L(6, 4, 2), g.L(7, 4, 2), (u, v) => lid(u, v), {});
    g.box([0, h * 0.915, 0], [w * 1.08, 0.025, d * 1.12], 0);
    if (g.mid) {
      g.rod([-w * 0.4, h * 0.95, d * 0.6], [w * 0.4, h * 0.95, d * 0.6], 0.015, { seg: 7 });
      for (const s2 of [-1, 1]) g.box([s2 * w * 0.4, h * 0.92, d * 0.55], [0.03, 0.06, 0.12], 0.006);
      g.box([0, h * 0.4, -d * 0.45], [w * 0.62, 0.02, 0.03], 0.004);
    }
    g.m('tyre');
    for (const s2 of [-1, 1])
      g.at([s2 * w * 0.43, 0.115, d * 0.4], [0, 0, 90], () =>
        g.cyl([0, -0.03, 0], 0.115, 0.06, { seg: g.L(18, 10, 6), b: 0.012 }),
      );
    if (g.hi) {
      g.m('white').panel([0, h * 0.68, -d * 0.475], w * 0.34, 0.09);
    }
  });
}

const binRes: Model = {
  variants: [3, 3, 2],
  lod: [13, 38, 140],
  shadow: 35,
  build(g, v) {
    const big = () => g.pal('plastic', PAL_ID.cart),
      green = () => g.m('cart_green');
    if (v === 0) cart(g, 0, 0.6, 0.66, 1.1, 0, big);
    if (v === 1) {
      cart(g, -0.3, 0.58, 0.64, 1.08, 4, big);
      cart(g, 0.36, 0.46, 0.5, 0.88, -7, green);
      g.post(0.36, 0, 0.25, 0.9);
    }
    if (v === 2) {
      cart(g, 0, 0.46, 0.5, 0.88, 0, green);
      if (g.mid) bagBlob(g, [-0.5, 0, 0.05], 0.22, 12);
    }
    g.post(v === 1 ? -0.3 : 0, 0, 0.32, 1.1);
  },
};

/** flush cover: round manhole with the ribbed city pattern, or the long grate over a cable vault */
const vent: Model = {
  variants: [3, 2],
  lod: [14, 40, 90],
  shadow: 5,
  reach: 0.15,
  build(g, v) {
    if (v) {
      g.m('sig_black').box([0, 0.0, 0], [1.5, 0.004, 0.72], 0, '-y');
      g.m('galv_old');
      const n = g.L(24, 12, 6);
      for (const z of [-0.37, 0.37]) g.box([0, 0.005, z], [1.56, 0.014, 0.03]);
      for (const x of [-0.765, 0, 0.765]) g.box([x, 0.005, 0], [0.03, 0.014, 0.74]);
      for (const i of range(n)) g.box([0, 0.006, -0.35 + (i * 0.7) / (n - 1)], [1.5, 0.01, 0.007]);
      return;
    }
    g.m('iron').lathe(
      [
        [0.4, 0],
        [0.4, 0.007],
        [0.37, 0.009],
        [0.365, 0.002],
        [0.35, 0.002],
        [0.345, 0.008],
        [0, 0.0085],
      ],
      { seg: g.L(40, 20, 12), crease: 20 },
    );
    if (!g.hi) return;
    for (const r of [0.31, 0.24, 0.17, 0.1])
      for (const i of range(Math.round(r * 52))) {
        const a = (i / Math.round(r * 52)) * 2 * Math.PI;
        g.at([Math.cos(a) * r, 0.0085, Math.sin(a) * r], (-a * 180) / Math.PI, () =>
          g.box([0, 0.001, 0], [0.034, 0.006, 0.05], 0.002, '-y'),
        );
      }
    g.m('sig_black');
    for (const s of [-1, 1]) g.box([s * 0.28, 0.0088, 0], [0.03, 0.001, 0.06]);
  },
};

export const food: Record<string, Model> = {
  hotdog_cart: hotdog,
  food_truck: truck,
  patio,
  bags,
  bin_res: binRes,
  steam_vent: vent,
};
