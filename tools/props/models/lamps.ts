import { bez, Geo, type V2, type V3 } from '../geo.ts';
import { GLINT } from '../../../src/props/format.ts';
import { foliage } from './furniture.ts';
import {
  band,
  BOWL,
  bowlHead,
  conduit,
  fillet,
  FLAT,
  flyers,
  handHole,
  LAMP,
  ledHead,
  ngon,
  poleBase,
  poleBox,
  range,
  roadLight,
  rrect,
  slimHead,
  swanArm,
  TEAR,
  teardrop,
  wrap,
  type Model,
} from './parts.ts';

// ---- poles
const steelPole = (g: Geo, h: number, r0: number, r1: number) => {
  g.pole().cyl([0, 0, 0], r0, h, { r1, caps: 't', rings: g.mid ? [0.1, 0.5, 2, h * 0.6] : [], b: 0.01 });
  if (g.mid) g.m('galv_old').cyl([0, h - 0.01, 0], r1 + 0.006, 0.04, { b: 0.012 });
  g.line([0, 0, 0], [0, h, 0], r0, r1);
};

const concPole = (g: Geo, h: number, r0: number, r1: number) => {
  g.m('conc_pole').cyl([0, -0.02, 0], r0, h + 0.02, {
    r1,
    caps: 't',
    rings: g.mid ? [0.1, 0.5, 2, h * 0.6] : [],
    b: 0.01,
  });
  g.line([0, 0, 0], [0, h, 0], r0, r1, 'conc_pole');
};

/** painted pole of any cross-section, cut near the ground so that baked shade stays there */
const mast = (g: Geo, fin: string, poly: V2[], r: number, h: number, taper: number, crease = 40) => {
  const ys = [0, 0.12, 0.6, 2.4, h],
    k = (y: number) => 1 - ((1 - taper) * y) / h;
  g.m(fin);
  ys.slice(1).forEach((y, i) =>
    g.prism(
      poly.map(([a, b]): V2 => [a * k(ys[i]), b * k(ys[i])]),
      ys[i],
      y,
      { caps: y === h ? 't' : '', taper: k(y) / k(ys[i]), crease },
    ),
  );
  g.line([0, 0, 0], [0, h, 0], r, r * taper, fin);
};

const round = (g: Geo, r: number) => ngon(g.L(18, 10, 6), r);

/** cast foot of the old posts, k = size */
const castBase = (g: Geo, F: string, k = 1) => {
  g.m(F).lathe(
    (
      [
        [0, 0],
        [0.2, 0],
        [0.2, 0.05],
        [0.17, 0.09],
        [0.165, 0.5],
        [0.185, 0.53],
        [0.185, 0.57],
        [0.13, 0.66],
        [0.1, 0.72],
        [0.105, 0.76],
        [0.08, 0.8],
      ] as V2[]
    ).map(([a, b]): V2 => [a * k, b * k]),
    { crease: 34, seg: g.L(24, 12, 6) },
  );
  if (g.hi)
    for (const i of range(8))
      g.at([0, 0, 0], i * 45, () => g.box([0, 0.29 * k, -0.163 * k], [0.055 * k, 0.32 * k, 0.018], 0.008));
};

const fluted = (g: Geo, r0: number, r1: number, y0: number, y1: number, fin: string) => {
  const n = g.L(16, 0, 0);
  g.m(fin);
  if (!n) return void g.cyl([0, y0, 0], r0, y1 - y0, { r1, caps: '', b: 0 });
  const poly: V2[] = range(n * 2).map(i => {
    const a = (i / (n * 2)) * 2 * Math.PI,
      r = r0 * (i & 1 ? 0.9 : 1);
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  g.prism(poly, y0, y1, { caps: '', taper: r1 / r0, crease: 80 });
};

// ---- arms; each returns its tip
/** rising arm that flattens out over the road */
function sweepArm(g: Geo, y0: number, y1: number, reach: number, r0 = 0.045, r1 = 0.028, r = 0.09, fin = ''): V3 {
  const p = bez(
    [
      [0, y0, -r * 0.8],
      [0, y0 + (y1 - y0) * 0.75, -reach * 0.22],
      [0, y1, -reach * 0.5],
      [0, y1, -reach],
    ],
    g.L(14, 7, 4),
  );
  (fin ? g.m(fin) : g.pole()).tube(
    p,
    p.map((_, i) => r0 + ((r1 - r0) * i) / (p.length - 1)),
    { seg: g.L(10, 6, 4) },
  );
  if (g.mid) {
    band(g, y0 - 0.02, r, 0.05, fin || 'galv_old');
    g.m(fin || 'galv_old').box([0, y0 + 0.02, -r - 0.02], [0.09, 0.16, 0.06], 0.01);
  }
  const m = p[Math.floor(p.length / 2)];
  g.line(p[0], m, r0, r1, fin || 'galv').line(m, p[p.length - 1], r1, r1, fin || 'galv');
  return p[p.length - 1];
}

/** straight arm leaving the pole at 45 degrees, one bend, then level into the lamp: the usual replacement of the last
 *  years */
function elbowArm(g: Geo, y0: number, rise: number, reach: number, r = 0.09): V3 {
  const p = fillet(
    [
      [0, y0, -r * 0.7],
      [0, y0 + rise, -r - rise * 1.05],
      [0, y0 + rise + 0.04, -reach],
    ],
    0.55,
    g.L(6, 3, 1),
  );
  g.pole().tube(p, 0.03, { seg: g.L(10, 6, 4) });
  if (g.mid) {
    band(g, y0 - 0.05, r, 0.05, 'galv_old');
    g.m('galv_old').box([0, y0, -r - 0.015], [0.08, 0.2, 0.06], 0.01);
  }
  g.line(p[0], p[p.length >> 1], 0.03).line(p[p.length >> 1], p[p.length - 1], 0.03);
  return p[p.length - 1];
}

/** right-angle arm of the black poles downtown: level, short, with a stay */
function squareArm(g: Geo, y: number, reach: number, r: number): V3 {
  g.pole().rod([0, y, 0], [0, y, -reach], 0.034, { seg: g.L(10, 6, 4) });
  g.line([0, y, 0], [0, y, -reach], 0.034);
  if (!g.mid) return [0, y, -reach];
  g.pole()
    .cyl([0, y - 0.13, 0], r + 0.012, 0.26, { b: 0.012 })
    .rod([0, y - 0.42, -r], [0, y - 0.03, -reach * 0.42], 0.013, { seg: 5 });
  return [0, y, -reach];
}

/** the old Toronto bracket: two curved pipes that meet at the lamp, forming a crescent */
function crescent(g: Geo, y: number, reach: number): V3 {
  const tip: V3 = [0, y + 0.42, -reach],
    n = g.L(14, 7, 4),
    a = bez([[0, y + 0.35, -0.08], [0, y + 0.95, -reach * 0.3], [0, y + 0.92, -reach * 0.8], tip], n),
    b = bez(
      [
        [0, y - 0.35, -0.08],
        [0, y + 0.05, -reach * 0.2],
        [0, y + 0.62, -reach * 0.42],
        [0, y + 0.8, -reach * 0.62],
      ],
      n,
    );
  g.pole()
    .tube(a, 0.026, { seg: g.L(8, 5, 4) })
    .tube(b, 0.02, { seg: g.L(8, 5, 4) });
  if (g.mid) for (const yy of [y + 0.35, y - 0.35]) band(g, yy - 0.03, 0.1, 0.06, 'galv_old');
  g.line(a[0], a[n >> 1], 0.026)
    .line(a[n >> 1], tip, 0.026)
    .line(b[0], b[n], 0.02);
  return tip;
}

/** wrought spiral in the plane of the arm, from angle a0 (0 = toward the road, 90 = up) and radius r0 inward */
const curl = (g: Geo, y: number, z: number, r0: number, r1: number, a0: number, turns: number, r = 0.01) => {
  const n = g.L(22, 11, 0);
  if (n)
    g.tube(
      range(n + 1).map((i): V3 => {
        const t = i / n,
          a = ((a0 + 360 * turns * t) * Math.PI) / 180,
          R = r0 + (r1 - r0) * t;
        return [0, y + Math.sin(a) * R, z - Math.cos(a) * R];
      }),
      r,
      { seg: g.L(6, 4, 3) },
    );
};

// ---- lamps and what else hangs on the poles
const led = (g: Geo, t: V3, fin?: string) => {
  g.at(t, [3, 0, 0], () => ledHead(g, 0.64, fin));
  roadLight(g, [0, t[1] - 0.05, t[2] - 0.4]);
};

const bowl = (g: Geo, t: V3) => {
  g.at(t, 0, () => bowlHead(g));
  roadLight(g, [0, t[1] - 0.2, t[2] - 0.46], BOWL);
};

const acornHead = (g: Geo, t: V3) => {
  g.at(t, 0, () => teardrop(g));
  roadLight(g, [0, t[1] - 0.38, t[2]], TEAR);
};

const slim = (g: Geo, t: V3, fin: string) => {
  g.at(t, [3, 0, 0], () => slimHead(g, fin));
  roadLight(g, [0, t[1] - 0.05, t[2] - 0.42], FLAT);
};

/** black bell shade with a finial and a clear drop below, hangs from the origin */
const bell = (g: Geo, k = 1) =>
  g.at(
    [0, 0, 0],
    0,
    () => {
      const seg = g.L(26, 14, 8);
      g.m('black').lathe(
        [
          [0.27, -0.6],
          [0.3, -0.605],
          [0.3, -0.585],
          [0.245, -0.52],
          [0.17, -0.38],
          [0.13, -0.24],
          [0.115, -0.15],
          [0.06, -0.11],
          [0.045, -0.02],
          [0.05, 0.02],
          [0.028, 0.06],
          [0.034, 0.09],
          [0.012, 0.13],
          [0, 0.24],
        ],
        { seg, crease: 34 },
      );
      g.lamp(LAMP.DROP | LAMP.STREET).lathe(
        [
          [0, -0.75],
          [0.08, -0.735],
          [0.15, -0.69],
          [0.18, -0.6],
        ],
        { seg, crease: 80 },
      );
    },
    k,
  );

/** Four-sided lantern with frosted panes, wider at the top, stepped roof and finial. Origin = top of the post, or the
 *  ring it hangs from */
function lantern(g: Geo, F: string, hangs = false) {
  const o = hangs ? -1.12 : 0;
  g.at([0, o, 0], 0, () => {
    const w0 = 0.115,
      w1 = 0.185,
      y0 = 0.27,
      y1 = 0.74;
    g.m(F)
      .lathe(
        hangs
          ? [
              [0, 0.1],
              [0.02, 0.13],
              [0.01, 0.16],
              [0.07, 0.22],
              [0.11, 0.24],
              [0, 0.24],
            ]
          : [
              [0.05, 0],
              [0.075, 0.04],
              [0.05, 0.1],
              [0.055, 0.16],
              [0.11, 0.22],
              [0.11, 0.24],
              [0, 0.24],
            ],
        { crease: 34, seg: g.L(20, 12, 6) },
      )
      .box([0, 0.255, 0], [0.26, 0.03, 0.26], 0.006);
    g.lamp(LAMP.ACORN | LAMP.STREET);
    for (const a of range(4))
      g.at([0, 0, 0], a * 90, () =>
        g.patch(1, 1, (u, k): V3 => {
          const w = w0 + (w1 - w0) * k;
          return [w * (1 - 2 * u), y0 + (y1 - y0) * k, -w];
        }),
      );
    g.m(F);
    if (g.mid)
      for (const a of range(4))
        g.at([0, 0, 0], a * 90, () => {
          g.rod([w0, y0, -w0], [w1, y1, -w1], 0.011, { seg: 4 });
          if (g.hi)
            g.rod([0, y0, -w0 - 0.002], [0, y1, -w1 - 0.002], 0.006, { seg: 4 }).rod(
              [-0.15, 0.53, -0.153],
              [0.15, 0.53, -0.153],
              0.006,
              { seg: 4 },
            );
        });
    g.box([0, 0.755, 0], [0.42, 0.03, 0.42], 0.008);
    g.at([0, 0.77, 0], 45, () =>
      g.lathe(
        [
          [0.285, 0],
          [0.2, 0.075],
          [0.11, 0.13],
          [0.1, 0.18],
          [0.12, 0.19],
          [0.05, 0.235],
          [0.02, 0.26],
          [0.03, 0.29],
          [0, 0.35],
        ],
        { crease: 20, seg: 4 },
      ),
    );
    g.line([0, 0.29, 0], [0, 0.74, 0], 0.14, 0.17, 'globe');
  });
}

/** round light without a shade, for the sidewalk */
const walkLight = (g: Geo, p: V3, cd: number, radius: number, size: number) =>
  g.light({ pos: p, cd, src: true, radius, size, on: 'street' }).glint(p, [0, 0, 0], GLINT.STREET, cd);

const ball = (g: Geo, F: string, p: V3, r: number) => {
  g.m(F).cyl([p[0], p[1] - r - 0.07, p[2]], 0.05, 0.09, { r1: 0.075, seg: g.L(14, 8, 5) });
  g.lamp(LAMP.GLOBE | LAMP.STREET).ball(p, r, { seg: g.L(24, 12, 8) });
};

/** small bracket on the back of a pole of radius r; f draws what stands at its end */
const backArm = (g: Geo, F: string, y: number, r: number, reach: number, f: () => void) => {
  const p = bez(
    [
      [0, y - 0.3, r * 0.8],
      [0, y - 0.38, reach * 0.6],
      [0, y - 0.26, reach],
      [0, y, reach],
    ],
    g.L(9, 5, 2),
  );
  g.m(F).tube(p, 0.017, { seg: g.L(8, 5, 4) });
  band(g, y - 0.33, r, 0.06, F);
  g.line(p[0], p[p.length - 1], 0.02, 0.02, F);
  g.at([0, y, reach], 0, f);
};

const walkGlobe = (g: Geo, F: string, y: number, r: number, R = 0.17) =>
  backArm(g, F, y - R - 0.05, r, 0.52, () => {
    ball(g, F, [0, R + 0.05, 0], R);
    walkLight(g, [0, R + 0.05, 0], 300, 16, R);
  });

/** street banners, on every second pole */
const banner = (g: Geo, y = 4.82, both = false) => {
  if (g.mid)
    g.when(3, 0b0011, () => {
      for (const s of both ? [1, -1] : [1]) {
        g.m('black')
          .rod([s * 0.08, y + 0.73, 0], [s * 0.82, y + 0.73, 0], 0.012, { seg: 6 })
          .rod([s * 0.08, y - 0.72, 0], [s * 0.82, y - 0.72, 0], 0.012, { seg: 6 });
        g.artv('banner', 'canvas')
          .panel([s * 0.46, y, 0], 0.66, 1.42)
          .at([s * 0.46, y, 0.001], 180, () => g.panel([0, 0, 0], 0.66, 1.42));
      }
    });
};

/** basket of summer flowers round a post */
const basket = (g: Geo, y: number, r: number) => {
  if (!g.mid) return;
  g.m('black').torus([0, y - r * 0.35, 0], r * 0.7, 0.01, 'y', { ring: 18, seg: 4 });
  foliage(g, [0, y, 0], [r, r * 0.95, r], 190, 0.06, 'flower', { y0: -0.75, seed: 5 });
};

/** The big street lamps, by the families of docs/research/streetscape.md 2.5 (letter = code of its table B). Tags are
 *  asked for by src/props/districts.ts. Axes: 1 what hangs on the back of an acorn pole (1 globe, 2 green lantern), 2
 *  power box, 3 banners, 5 flyers, 6 light source, 7 paint */
const FAMILY: [tag: string, weight: number, build: (g: Geo) => void][] = [
  // C: cobra heads. LED on a bent arm, on a swept arm, on a concrete pole
  [
    'led',
    4,
    g => {
      steelPole(g, 9.2, 0.115, 0.062);
      poleBase(g, 0.115);
      handHole(g, 0.115);
      wrap(g, 0.113, 2.7);
      led(g, elbowArm(g, 8.3, 0.95, 2.35, 0.07));
      box(g, 0.103);
      banner(g);
    },
  ],
  [
    'led',
    3,
    g => {
      steelPole(g, 9.2, 0.115, 0.062);
      poleBase(g, 0.115);
      handHole(g, 0.115);
      flyers(g, 0.1096, 1.2);
      led(g, sweepArm(g, 7.7, 9.45, 2, 0.045, 0.028, 0.072));
      box(g, 0.103);
      banner(g);
    },
  ],
  [
    'led',
    3,
    g => {
      concPole(g, 9.4, 0.15, 0.085);
      flyers(g, 0.1435, 1.2);
      conduit(g, 0.13, 0.1, 3.2);
      led(g, sweepArm(g, 7.9, 9.5, 2.2, 0.042, 0.028, 0.098));
      banner(g);
    },
  ],
  // C before the change to LED: bowl on the old bracket, or on a concrete pole
  [
    'cobra',
    2,
    g => {
      steelPole(g, 9.2, 0.115, 0.062);
      poleBase(g, 0.115);
      handHole(g, 0.115);
      wrap(g, 0.113, 2.7);
      bowl(g, crescent(g, 8.05, 2.1));
      box(g, 0.103);
      banner(g);
    },
  ],
  [
    'cobra',
    3,
    g => {
      concPole(g, 8.8, 0.15, 0.09);
      flyers(g, 0.1435, 1.2);
      conduit(g, 0.13, 0.1, 3.2);
      bowl(g, sweepArm(g, 7.5, 8.75, 2.5, 0.036, 0.028, 0.1, 'galv_old'));
      banner(g);
    },
  ],
  // A: glass acorn on a long curved arm, the default of the old city; concrete pole, sometimes steel
  [
    'acorn',
    4,
    g => {
      concPole(g, 9, 0.15, 0.09);
      flyers(g, 0.1435, 1.2);
      conduit(g, 0.13, 0.1, 3.2);
      acornHead(
        g,
        swanArm(g, 7.55, 1.05, 2.35, 0.1, () => g.m('alu_dull')),
      );
      back(g, 0.118);
      banner(g);
    },
  ],
  [
    'acorn',
    2,
    g => {
      steelPole(g, 8.6, 0.105, 0.062);
      poleBase(g, 0.105);
      handHole(g, 0.105);
      wrap(g, 0.103, 2.7);
      acornHead(
        g,
        swanArm(g, 7.35, 0.95, 2, 0.07, () => g.pole()),
      );
      back(g, 0.08);
      box(g, 0.093);
      banner(g);
    },
  ],
  // F: black tube with a level arm, financial district
  [
    'square',
    2,
    g => {
      steelPole(g, 8.9, 0.1, 0.07);
      castFoot(g);
      wrap(g, 0.099, 2.6, { flyers: false, y0: 0.45 });
      led(g, squareArm(g, 8.55, 1.7, 0.072), 'black');
      banner(g);
    },
  ],
  // B: oval aluminium mast of Bloor Street and the viaduct
  [
    'bloor',
    1,
    g => {
      mast(
        g,
        'alu',
        round(g, 0.114).map(([x, z]): V2 => [x * 0.78, z]),
        0.1,
        11.7,
        0.62,
        60,
      );
      handHole(g, 0.112, 0.9);
      g.m('alu').rod([0, 11.4, -0.05], [0, 11.6, -1.82], 0.045, { r1: 0.034, seg: g.L(10, 6, 4) });
      g.line([0, 11.4, -0.05], [0, 11.6, -1.82], 0.045, 0.034, 'alu');
      g.at([0, 11.6, -1.8], [3, 0, 0], () => slimHead(g, 'alu_dull', 0.78));
      roadLight(g, [0, 11.55, -2.3], { cd: 4600, radius: 46, wing: 1.7 });
      banner(g, 5.6);
    },
  ],
  // S: Spadina. Twelve-sided green pole, white tube with a wave across its top, white arm in one long curve
  [
    'wave',
    1,
    g => {
      mast(g, 'pole_teal', ngon(g.L(12, 12, 6), 0.142, 15), 0.14, 4.4, 1, 20);
      g.prism(ngon(g.L(12, 12, 6), 0.127, 15), 4.4, 6.75, { caps: 't', crease: 20 }).line(
        [0, 4.4, 0],
        [0, 6.75, 0],
        0.125,
        0.125,
        'pole_teal',
      );
      g.m('white')
        .cyl([0, 6.73, 0], 0.05, 1.3, { r1: 0.036, caps: 't' })
        .ball([0, 8.05, 0], 0.058, { seg: g.L(14, 8, 6) });
      if (g.mid)
        for (const [y, r] of [
          [4.38, 0.146],
          [6.72, 0.131],
        ])
          g.m('pole_teal').cyl([0, y, 0], r, 0.05, { b: 0.01 });
      const n = g.L(22, 11, 6),
        w = (t: number) => 7.86 - 0.1 * Math.sin(Math.PI * Math.min(1, Math.abs(t) * 1.12)) + 0.07 * t * t;
      g.m('white').tube(
        range(n + 1).map((i): V3 => {
          const t = (2 * i) / n - 1;
          return [0, w(t), t * 0.86];
        }),
        range(n + 1).map(i => 0.014 + 0.058 * Math.sqrt(1 - Math.abs((2 * i) / n - 1))),
        { seg: g.L(8, 6, 4), flat: 0.26, up: [1, 0, 0] },
      );
      const p = bez(
        [
          [0, 6.35, -0.165],
          [0, 7.6, -0.17],
          [0, 8.42, -0.55],
          [0, 8.24, -1.7],
        ],
        g.L(18, 9, 5),
      );
      g.m('white').tube(
        p,
        p.map((_, i) => 0.045 - (0.015 * i) / p.length),
        { seg: g.L(10, 6, 4) },
      );
      if (g.mid) for (const y of [6.42, 6.64]) g.box([0, y, -0.14], [0.055, 0.06, 0.08], 0.006);
      const m = p[p.length >> 1];
      g.line([0, 6.75, 0], [0, 8.05, 0], 0.05, 0.036, 'white')
        .line(p[0], m, 0.044, 0.038, 'white')
        .line(m, p[p.length - 1], 0.036, 0.03, 'white')
        .line([0, 7.84, -0.84], [0, 7.84, 0.84], 0.022, 0.022, 'white');
      slim(g, p[p.length - 1], 'white');
      flyers(g, 0.142, 1.2);
    },
  ],
  // D: Yonge between Queen and Gerrard. Black pole, flat disc over the road and a small one over the walk, pairs of
  // banners
  [
    'disc',
    1,
    g => {
      mast(g, 'black', round(g, 0.09), 0.09, 8.35, 0.8);
      poleBase(g, 0.09);
      const disc = (y: number, z: number, k: number) => {
        g.m('black').rod([0, y, 0], [0, y, z * 0.9], 0.026 * Math.sqrt(k), { seg: g.L(8, 5, 4) });
        g.at(
          [0, y, z * 1.12],
          0,
          () => {
            g.m('black').lathe(
              [
                [0, -0.03],
                [0.2, -0.032],
                [0.29, -0.012],
                [0.3, 0.004],
                [0.2, 0.05],
                [0.07, 0.075],
                [0, 0.08],
              ],
              { crease: 50, seg: g.L(26, 14, 8), sz: 1.3 },
            );
            g.lamp(LAMP.REFRACTOR | LAMP.STREET).lathe(
              [
                [0, -0.05],
                [0.12, -0.046],
                [0.19, -0.0325],
              ],
              { crease: 80, seg: g.L(24, 12, 8), sz: 1.3 },
            );
          },
          k,
        );
        g.line([0, y, 0], [0, y, z * 1.4], 0.03, 0.05, 'black');
      };
      disc(8.05, -1.5, 1);
      disc(4.75, 0.62, 0.62);
      roadLight(g, [0, 7.98, -1.7], FLAT);
      g.light({
        pos: [0, 4.7, 0.7],
        dir: [0, -1, 0],
        cd: 620,
        src: true,
        radius: 14,
        inner: 0.8,
        outer: 1.4,
        size: 0.1,
        on: 'street',
      });
      banner(g, 5.95, true);
    },
  ],
  // K: Church Street Village. Concrete pole, black scrolled arm, big bell
  [
    'bell',
    1,
    g => {
      concPole(g, 9, 0.14, 0.085);
      flyers(g, 0.1342, 1.2);
      const p = bez(
        [
          [0, 8.55, -0.07],
          [0, 8.5, -1.1],
          [0, 9.02, -1.5],
          [0, 9.05, -2.95],
        ],
        g.L(16, 8, 4),
      );
      g.m('black').tube(p, 0.029, { seg: g.L(9, 6, 4) });
      if (g.mid)
        g.tube(
          bez(
            [
              [0, 7.1, -0.09],
              [0, 7.5, -0.62],
              [0, 8, -0.16],
              [0, 8.54, -1.12],
            ],
            g.L(16, 8, 4),
          ),
          0.015,
          { seg: 5 },
        );
      curl(g, 8.33, -1.156, 0.21, 0.05, 100, -1.4, 0.012);
      curl(g, 7.1, -0.27, 0.18, 0.045, 180, 1.3, 0.012);
      for (const y of [7.05, 8.5]) band(g, y, 0.095, 0.07, 'black');
      g.line(p[0], p[p.length >> 1], 0.029, 0.029, 'black')
        .line(p[p.length >> 1], p[p.length - 1], 0.029, 0.029, 'black')
        .line([0, 8.35, -2.95], [0, 8.9, -2.95], 0.3, 0.08, 'black');
      g.at(p[p.length - 1], 0, () => bell(g, 1.22));
      roadLight(g, [0, 8.15, -2.95], BOWL);
      banner(g);
    },
  ],
  // U: University Avenue and Queen's Park. Acorn on a dark arm with scrolls
  [
    'scroll',
    1,
    g => {
      concPole(g, 9, 0.15, 0.09);
      conduit(g, 0.13, 0.1, 3.2);
      const t = swanArm(g, 7.6, 1, 2.3, 0.1, () => g.m('black'), 'black');
      g.m('black');
      curl(g, 7.84, -0.42, 0.2, 0.05, 200, -1.4, 0.013);
      curl(g, 8.2, -1.02, 0.15, 0.04, 200, -1.3, 0.011);
      acornHead(g, t);
      banner(g);
    },
  ],
  // R: Railway Lands. The mast itself bends over the road; globe for the walk
  [
    'rail',
    1,
    g => {
      const n = g.L(14, 7, 3),
        p: V3[] = [
          [0, 0, 0],
          [0, 0.12, 0],
          [0, 0.6, 0],
          [0, 2.4, 0],
          ...bez(
            [
              [0, 6.2, 0],
              [0, 8.4, 0],
              [0, 9.05, -0.7],
              [0, 9.15, -2.1],
            ],
            n,
          ),
        ],
        r = (q: V3) => 0.095 - 0.0043 * (q[1] - q[2] * 1.4);
      g.m('mast_blue').tube(p, p.map(r), { seg: g.L(16, 9, 5) });
      poleBase(g, 0.095);
      handHole(g, 0.093);
      const k = 4 + (n >> 1),
        e = p[p.length - 1];
      g.line(p[0], p[4], 0.095, 0.07, 'mast_blue')
        .line(p[4], p[k], 0.07, 0.055, 'mast_blue')
        .line(p[k], e, 0.055, 0.042, 'mast_blue');
      slim(g, e, 'mast_blue');
      walkGlobe(g, 'mast_blue', 3.8, 0.084, 0.16);
      banner(g, 5.4);
    },
  ],
  // Q, W: Queens Quay and the streets behind it. Slim taupe mast, level light bars to the road and to the walk
  [
    'quay',
    1,
    g => {
      mast(g, 'taupe', round(g, 0.08), 0.08, 7.25, 0.75);
      poleBase(g, 0.08);
      for (const [y, z, w] of [
        [7, -1.15, 0.13],
        [4.7, 0.75, 0.1],
      ]) {
        const l = Math.abs(z),
          s = Math.sign(z);
        g.m('taupe')
          .box([0, y, z / 2], [w * 0.5, 0.045, l], 0.008)
          .box([0, y - 0.006, z * 0.7], [w, 0.05, l * 0.6], 0.01);
        g.at([0, y - 0.0325, z * 0.7], [-90, 0, 0], () =>
          g.lamp(LAMP.REFRACTOR | LAMP.STREET).panel([0, 0, 0], w * 0.6, l * 0.5),
        );
        g.line([0, y, 0], [0, y, z], 0.03, 0.03, 'taupe');
        if (s > 0)
          g.light({
            pos: [0, y - 0.06, z * 0.7],
            dir: [0, -1, 0],
            cd: 620,
            src: true,
            radius: 14,
            inner: 0.8,
            outer: 1.4,
            size: 0.1,
            on: 'street',
          });
      }
      roadLight(g, [0, 6.95, -0.8], { ...FLAT, cd: 2100, radius: 32 });
      banner(g);
    },
  ],
  // L: Liberty Village. Black bishop's crook
  [
    'crook',
    1,
    g => {
      castBase(g, 'black', 1.2);
      fluted(g, 0.085, 0.055, 0.95, 5.7, 'black');
      const p: V3[] = [
        [0, 5.65, 0],
        ...range(g.L(15, 8, 4) + 1).map((i): V3 => {
          const a = (Math.PI * 1.06 * i) / g.L(15, 8, 4);
          return [0, 6.32 + Math.sin(a) * 0.56, -0.56 + Math.cos(a) * 0.56];
        }),
      ];
      g.m('black').tube(
        p,
        p.map((_, i) => 0.045 - (0.018 * i) / p.length),
        { seg: g.L(10, 6, 4) },
      );
      curl(g, 6.34, -0.56, 0.52, 0.09, 178, -0.95, 0.012);
      curl(g, 6.02, -0.18, 0.17, 0.04, 10, -1.2);
      if (g.mid)
        g.lathe(
          [
            [0.055, 5.62],
            [0.085, 5.66],
            [0.06, 5.72],
            [0.07, 5.76],
            [0.045, 5.8],
          ],
          { crease: 34, seg: g.L(16, 9, 6) },
        );
      g.line([0, 0, 0], [0, 5.7, 0], 0.09, 0.055, 'black')
        .line([0, 5.7, 0], [0, 6.75, -0.2], 0.045, 0.04, 'black')
        .line([0, 6.75, -0.2], [0, 6.2, -1.12], 0.04, 0.04, 'black');
      const e = p[p.length - 1];
      g.at([e[0], e[1] - 0.16, e[2]], 0, () => bell(g, 0.72));
      roadLight(g, [0, e[1] - 0.68, e[2]], { ...TEAR, radius: 26 });
    },
  ],
  // V: St. Lawrence and King East. Black post, lantern on a scrolled bracket, flower baskets
  [
    'vict',
    1,
    g => {
      castBase(g, 'black', 1.25);
      fluted(g, 0.09, 0.055, 0.98, 6.05, 'black');
      g.m('black').lathe(
        [
          [0.055, 6.03],
          [0.09, 6.08],
          [0.06, 6.16],
          [0.05, 6.3],
          [0.065, 6.36],
          [0.03, 6.44],
          [0.035, 6.5],
          [0, 6.72],
        ],
        { crease: 34, seg: g.L(16, 9, 6) },
      );
      const p = bez(
        [
          [0, 5.6, -0.05],
          [0, 6.1, -0.2],
          [0, 6.62, -0.45],
          [0, 6.42, -0.98],
        ],
        g.L(14, 7, 4),
      );
      g.tube(p, 0.024, { seg: g.L(8, 5, 4) }).rod([0, 6.2, -0.04], [0, 6.32, -0.62], 0.014, { seg: 5 });
      curl(g, 6.02, -0.4, 0.17, 0.04, 95, 1.3);
      const e = p[p.length - 1];
      g.at(e, 0, () => lantern(g, 'black', true), 1.18);
      roadLight(g, [0, e[1] - 0.75, e[2]], { ...TEAR, radius: 26 });
      g.line([0, 0, 0], [0, 6.3, 0], 0.1, 0.055, 'black').line(p[0], e, 0.026, 0.026, 'black');
      g.when(3, 0b0111, () => {
        basket(g, 3.75, 0.36);
      });
    },
  ],
  // X: Bathurst south of Herrick. Green-grey mast with collars
  [
    'mast',
    1,
    g => {
      mast(g, 'mast_green', round(g, 0.115), 0.115, 8.5, 0.62);
      g.m('mast_green').cyl([0, 0, 0], 0.16, 0.95, { r1: 0.145, b: 0.012, caps: 't', rings: g.mid ? [0.1, 0.4] : [] });
      if (g.mid) for (const y of [5.2, 7.35, 8.45]) g.cyl([0, y, 0], 0.115 - 0.0045 * y, 0.07, { b: 0.012 });
      slim(g, sweepArm(g, 7.4, 8.7, 2.1, 0.04, 0.03, 0.085, 'mast_green'), 'mast_green');
      flyers(g, 0.1098, 1.3);
      banner(g);
    },
  ],
];

/** strapped-on box, and what hangs on the back of an acorn pole */
const box = (g: Geo, r: number) => g.when(2, 0b0011, () => poleBox(g, r, 3.4, 90, [0.2, 0.3, 0.14]));

const back = (g: Geo, r: number) => {
  g.when(1, 0b0010, () => walkGlobe(g, 'alu_dull', 5.56, r));
  g.when(1, 0b0100, () =>
    backArm(g, 'acorn_green', 3.15, r + 0.02, 0.5, () => {
      lantern(g, 'acorn_green');
      walkLight(g, [0, 0.5, 0], 300, 16, 0.16);
    }),
  );
};

/** flared cast foot of the King Street poles */
const castFoot = (g: Geo) =>
  g.m('black').lathe(
    [
      [0, 0],
      [0.35, 0],
      [0.35, 0.05],
      [0.32, 0.08],
      [0.24, 0.2],
      [0.19, 0.34],
      [0.175, 0.42],
      [0.15, 0.45],
      [0, 0.45],
    ],
    { crease: 32, seg: g.L(26, 14, 8) },
  );

/** where a pole holds up streetcar wires and how thick it is there; the others do it at 7.05 m */
const HOOK: Record<string, [y: number, r: number]> = {
  wave: [6.1, 0.128],
  vict: [5.95, 0.057],
  rail: [6, 0.07],
  quay: [6.7, 0.062],
  crook: [5.55, 0.056],
  disc: [7.05, 0.075],
};

const cobra: Model = {
  variants: FAMILY.map(f => f[1]),
  tags: FAMILY.map(f => f[0]),
  lod: [20, 62, 105],
  shadow: 150,
  reach: 0.6,
  build(g, v) {
    const [y, r] = HOOK[FAMILY[v][0]] ?? [7.05, 0.096];
    FAMILY[v][2](g);
    g.wire([0, y, -r], 'span', 0.0065);
    band(g, y - 0.02, r, 0.05, 'galv_old');
    g.post(0, 0, 0.13, 8.8);
  },
};

const cobraDouble: Model = {
  variants: [1, 0, 0],
  tags: ['led', 'acorn', 'cobra'],
  lod: [20, 62, 105],
  shadow: 150,
  reach: 0.6,
  build(g, v) {
    steelPole(g, 9.7, 0.13, 0.085);
    poleBase(g, 0.13);
    handHole(g, 0.13);
    g.m('conc').cyl([0, -0.05, 0], 0.32, 0.22, { b: 0.03, caps: 't' });
    for (const a of [0, 180])
      g.at([0, 0, 0], a, () => {
        if (v === 1)
          return acornHead(
            g,
            swanArm(g, 8.7, 0.9, 1.9, 0.09, () => g.pole()),
          );
        const t = sweepArm(g, 8.3, 9.95, 2.4, 0.045, 0.028, 0.09);
        v ? bowl(g, t) : led(g, t);
      });
    g.post(0, 0, 0.14, 9.7);
  },
};

/** expressway edge, arm toward the lanes: 0 galvanised davit (Gardiner), 1 black square pole with a shoebox (Don
 *  Valley) */
const highway: Model = {
  variants: [1, 0],
  tags: ['davit', 'dvp'],
  lod: [24, 80, 130],
  shadow: 150,
  reach: 0.6,
  build(g, v) {
    const H = v ? 11 : 9.6,
      light = { cd: 5200, radius: 50, wing: 1.8 };
    if (v) {
      g.m('black').prism(rrect(0.17, 0.17, 0.02, g.L(3, 1, 1)), 0, H, { caps: 't' });
      g.line([0, 0, 0], [0, H, 0], 0.09, 0.09, 'black');
      poleBase(g, 0.13, 0.42);
      g.m('black')
        .box([0, H - 0.14, -0.28], [0.07, 0.12, 0.42], 0.006)
        .box([0, H - 0.12, -0.76], [0.45, 0.18, 0.6], 0.014);
      g.line([-0.2, H - 0.12, -0.76], [0.2, H - 0.12, -0.76], 0.11, 0.11, 'black');
      g.at([0, H - 0.212, -0.76], [-90, 0, 0], () => g.lamp(LAMP.REFRACTOR | LAMP.STREET).panel([0, 0, 0], 0.36, 0.48));
      roadLight(g, [0, H - 0.24, -0.76], light);
    } else {
      const p = fillet(
        [
          [0, H - 0.1, 0],
          [0, H + 1.35, -0.12],
          [0, H + 1.5, -2.5],
        ],
        1.35,
        g.L(8, 5, 2),
      );
      steelPole(g, H, 0.11, 0.07);
      poleBase(g, 0.11, 0.42);
      g.pole().tube(
        p,
        p.map((_, i) => 0.062 - (0.026 * i) / p.length),
        { seg: g.L(10, 6, 4) },
      );
      const m = p[Math.round(p.length * 0.62)];
      g.line(p[0], m, 0.055).line(m, p[p.length - 1], 0.04);
      g.at(p[p.length - 1], 0, () => bowlHead(g));
      roadLight(g, [0, H + 1.34, -2.95], light);
    }
    g.post(0, 0, 0.13, H);
  },
};

/** Yorkville: royal-blue eight-sided post with one big globe held by two straps, pink baskets */
function yorkPost(g: Geo) {
  const F = 'york_blue',
    o = (r: number) => ngon(8, r / Math.cos(Math.PI / 8), 22.5);
  g.m(F)
    .prism(o(0.2), 0, 0.09, { b: 0.012, crease: 20 })
    .prism(o(0.165), 0.09, 0.34, { caps: '', crease: 20 })
    .prism(o(0.165), 0.34, 0.95, { caps: '', taper: 0.72, crease: 20 })
    .prism(o(0.15), 0.95, 1.03, { b: 0.012, crease: 20 })
    .prism(o(0.098), 1.03, 3.72, { caps: '', taper: 0.88, crease: 20 })
    .prism(o(0.135), 3.7, 3.8, { b: 0.015, crease: 20 });
  g.lathe(
    [
      [0.1, 3.8],
      [0.075, 3.88],
      [0.12, 3.96],
      [0.17, 4.0],
      [0.17, 4.03],
      [0, 4.03],
    ],
    { crease: 34, seg: g.L(20, 12, 6) },
  );
  g.lamp(LAMP.GLOBE | LAMP.STREET).ball([0, 4.29, 0], 0.27, { seg: g.L(26, 14, 8) });
  if (g.mid)
    for (const a of [24, -24])
      g.m(F).at([0, 4.29, 0], [0, 35, a], () =>
        g.torus([0, 0, 0], 0.278, 0.013, 'x', { ring: g.L(30, 16, 8), seg: 5 }),
      );
  g.line([0, 0, 0], [0, 3.95, 0], 0.13, 0.09, F).line([0, 4.04, 0], [0, 4.54, 0], 0.26, 0.26, 'globe');
  walkLight(g, [0, 4.29, 0], 420, 22, 0.27);
  g.when(3, 0b0111, () => basket(g, 2.85, 0.5));
  g.post(0, 0, 0.2, 1).post(0, 0, 0.1, 4.4);
}

/** post-top lamps of the old quarters: 0 lantern with frosted panes, 1 acorn globe, 2 blue post of Yorkville */
const acorn: Model = {
  variants: [3, 1, 0],
  tags: ['lantern', 'acorn', 'blue'],
  lod: [16, 50, 85],
  shadow: 70,
  reach: 0.4,
  build(g, v) {
    if (v === 2) return yorkPost(g);
    const F = v ? 'acorn_green' : 'black',
      y = v ? 3.4 : 3.26;
    castBase(g, F);
    fluted(g, 0.074, 0.05, 0.79, y + 0.02, F);
    if (g.mid)
      g.m(F)
        .rod([-0.3, y - 0.15, 0], [0.3, y - 0.15, 0], 0.012, { seg: 6 })
        .ball([-0.3, y - 0.15, 0], 0.022)
        .ball([0.3, y - 0.15, 0], 0.022);
    if (!v) g.at([0, y, 0], 0, () => lantern(g, F));
    else {
      g.m(F).lathe(
        [
          [0.05, 3.4],
          [0.075, 3.44],
          [0.055, 3.5],
          [0.06, 3.6],
          [0.1, 3.68],
          [0.14, 3.74],
          [0.145, 3.78],
          [0.1, 3.78],
        ],
        { crease: 34, seg: g.L(20, 12, 6) },
      );
      g.line([0, 3.8, 0], [0, 4.25, 0], 0.15, 0.17, 'globe');
      g.lamp(LAMP.ACORN | LAMP.STREET).lathe(
        [
          [0.1, 3.78],
          [0.15, 3.84],
          [0.185, 3.96],
          [0.18, 4.08],
          [0.15, 4.2],
          [0.13, 4.26],
        ],
        { crease: 80, seg: g.L(24, 12, 7) },
      );
      g.m(F).lathe(
        [
          [0.13, 4.26],
          [0.15, 4.27],
          [0.145, 4.3],
          [0.11, 4.36],
          [0.05, 4.42],
          [0.025, 4.46],
          [0.03, 4.5],
          [0.02, 4.55],
          [0, 4.6],
        ],
        { crease: 40, seg: g.L(20, 12, 6) },
      );
    }
    g.line([0, 0, 0], [0, 3.5, 0], 0.08, 0.055, F);
    walkLight(g, [0, v ? 4.05 : 3.8, 0], 360, 19, 0.17);
    g.post(0, 0, 0.19, 0.9).post(0, 0, 0.08, 4.3);
  },
};

/** 0 cluster of five globes, 1 one cream globe on a fluted post (Palmerston Boulevard) */
const globe: Model = {
  variants: [1, 0],
  tags: ['cluster', 'single'],
  lod: [16, 50, 85],
  shadow: 70,
  reach: 0.5,
  build(g, v) {
    const F = 'black',
      H = v ? 2.52 : 3.44,
      seg = g.L(20, 12, 6);
    g.m(F).lathe(
      [
        [0, 0],
        [0.19, 0],
        [0.19, 0.06],
        [0.14, 0.12],
        [0.12, 0.5],
        [0.13, 0.54],
        [0.085, 0.62],
        [0.07, 0.7],
      ],
      { crease: 34, seg },
    );
    fluted(g, 0.066, 0.05, 0.69, H, F);
    g.post(0, 0, 0.19, 0.6);
    if (v) {
      g.m(F).lathe(
        [
          [0.05, H],
          [0.075, H + 0.03],
          [0.055, H + 0.07],
          [0.06, H + 0.1],
          [0, H + 0.1],
        ],
        { crease: 34, seg: g.L(16, 10, 6) },
      );
      ball(g, F, [0, 2.86, 0], 0.19);
      g.line([0, 0, 0], [0, 2.6, 0], 0.075, 0.05, F).line([0, 2.68, 0], [0, 3.04, 0], 0.18, 0.18, 'globe');
      walkLight(g, [0, 2.86, 0], 300, 17, 0.19);
      return void g.post(0, 0, 0.07, 3);
    }
    ball(g, F, [0, 3.98, 0], 0.18);
    g.m(F).cyl([0, 3.43, 0], 0.06, 0.32, { r1: 0.04, seg: g.L(14, 8, 5) });
    for (const i of range(4))
      g.at([0, 0, 0], i * 90 + 45, () => {
        g.m(F).tube(
          bez(
            [
              [0, 3.2, -0.04],
              [0, 3.05, -0.25],
              [0, 3.05, -0.48],
              [0, 3.22, -0.5],
            ],
            g.L(8, 4, 2),
          ),
          0.02,
          { seg: g.L(8, 5, 4) },
        );
        ball(g, F, [0, 3.47, -0.5], 0.16);
      });
    g.line([0, 0, 0], [0, 3.7, 0], 0.075, 0.05, F)
      .line([0, 3.8, 0], [0, 4.16, 0], 0.17, 0.17, 'globe')
      .line([0, 3.31, 0], [0, 3.62, 0], 0.5, 0.5, 'globe');
    walkLight(g, [0, 3.72, 0], 620, 22, 0.4);
    g.post(0, 0, 0.07, 4);
  },
};

const ped: Model = {
  variants: [2, 2],
  lod: [16, 50, 85],
  shadow: 70,
  reach: 0.4,
  build(g, v) {
    if (!v) {
      // waterfront: tall cedar mast on a steel shoe, slim LED arm
      g.m('steel_dark').cyl([0, 0, 0], 0.13, 0.34, { r1: 0.11, b: 0.01, caps: 't' });
      g.m('cedar').cyl([0, 0.3, 0], 0.095, 4.65, { r1: 0.065, caps: 't', rings: g.mid ? [0.05, 0.6] : [] });
      g.m('steel_dark')
        .cyl([0, 4.93, 0], 0.07, 0.04)
        .box([0, 4.6, -0.3], [0.05, 0.035, 0.56], 0.006)
        .box([0, 4.6, -0.78], [0.16, 0.03, 0.42], 0.008);
      g.at([0, 4.583, -0.78], [-90, 0, 0], () => g.lamp(LAMP.PED).panel([0, 0, 0], 0.12, 0.36));
      if (g.hi) for (const y of [4.52, 4.68]) band(g, y, 0.07, 0.03, 'steel_dark');
      g.line([0, 0, 0], [0, 4.95, 0], 0.1, 0.065, 'cedar').line([0, 4.6, 0], [0, 4.6, -0.95], 0.03, 0.03, 'steel_dark');
    } else {
      g.m('char').cyl([0, 0, 0], 0.075, 4.75, { r1: 0.06, caps: 't', rings: g.mid ? [0.1, 0.6] : [] });
      poleBase(g, 0.075);
      g.m('char').lathe(
        [
          [0, 4.72],
          [0.07, 4.74],
          [0.26, 4.8],
          [0.27, 4.83],
          [0.24, 4.87],
          [0, 4.9],
        ],
        { crease: 30, seg: g.L(28, 14, 8) },
      );
      g.lamp(LAMP.PED).lathe(
        [
          [0.08, 4.742],
          [0.25, 4.795],
        ],
        { seg: g.L(28, 14, 8) },
      );
      handHole(g, 0.075);
      g.line([0, 0, 0], [0, 4.8, 0], 0.075, 0.06, 'char').line([-0.26, 4.84, 0], [0.26, 4.84, 0], 0.04, 0.04, 'char');
    }
    const z = v ? 0 : -0.78;
    g.light({
      pos: [0, 4.55, z],
      dir: [0, -1, 0],
      cd: 900,
      k: v ? 4000 : 3000,
      radius: 18,
      inner: 0.9,
      outer: 1.38,
      size: 0.12,
      on: 'street',
    }).glint([0, 4.55, z], [0, -1, 0], v ? GLINT.LED : GLINT.WARM, 160);
    g.post(0, 0, 0.1, 4.9);
  },
};

export const lamps: Record<string, Model> = {
  lamp_cobra: cobra,
  lamp_cobra_double: cobraDouble,
  lamp_highway: highway,
  lamp_acorn: acorn,
  lamp_globe: globe,
  lamp_ped: ped,
};
