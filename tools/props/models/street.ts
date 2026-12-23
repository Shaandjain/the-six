import { bez, Geo, type V2, type V3 } from '../geo.ts';
import { TEXT_STYLE } from '../../../src/props/format.ts';
import {
  armSign,
  band,
  BOWL,
  bowlHead,
  conduit,
  fillet,
  flyers,
  handHole,
  headHeight,
  ledHead,
  nameSign,
  ngon,
  pedHead,
  poleBase,
  poleBox,
  pushButton,
  range,
  roadLight,
  rrect,
  sign,
  signalHead,
  signPost,
  swanArm,
  TEAR,
  teardrop,
  wrap,
  type HeadStyle,
  type Model,
} from './parts.ts';

// ---- wood utility pole
const pinInsulator = (g: Geo, p: V3) => {
  g.m('galv_old').cyl(p, 0.01, 0.1, { seg: 6, caps: '' });
  g.m('porcelain').lathe(
    [
      [0.0, 0.08],
      [0.03, 0.08],
      [0.055, 0.1],
      [0.05, 0.13],
      [0.032, 0.14],
      [0.05, 0.165],
      [0.042, 0.19],
      [0.026, 0.2],
      [0.034, 0.215],
      [0.03, 0.235],
      [0, 0.24],
    ],
    { seg: g.L(12, 7, 4), at: p, crease: 60 },
  );
  return g.wire([p[0], p[1] + 0.205, p[2]], 'prim', 0.0065);
};

function transformer(g: Geo, y: number, a: number) {
  g.at([0, y, 0], a, () => {
    const z = -0.41;
    g.m('can_grey').lathe(
      [
        [0, 0],
        [0.2, 0],
        [0.235, 0.03],
        [0.235, 0.82],
        [0.25, 0.83],
        [0.25, 0.87],
        [0.2, 0.94],
        [0.08, 0.98],
        [0, 0.985],
      ],
      { at: [0, 0, z], seg: g.L(26, 14, 8), crease: 45 },
    );
    if (g.mid) {
      g.m('galv_old').box([0, 0.66, -0.17], [0.12, 0.2, 0.07], 0.006).box([0, 0.18, -0.17], [0.12, 0.12, 0.07], 0.006);
      g.m('porcelain_grey').lathe(
        [
          [0.03, 0],
          [0.045, 0.03],
          [0.03, 0.06],
          [0.045, 0.09],
          [0.03, 0.12],
          [0.045, 0.15],
          [0.025, 0.19],
          [0, 0.2],
        ],
        { at: [0.08, 0.94, z], seg: g.L(12, 6, 4) },
      );
    }
    if (g.hi) {
      g.m('porcelain_grey');
      for (const x of [-0.09, 0, 0.09]) g.rod([x, 0.64, z - 0.22], [x, 0.64, z - 0.29], 0.022, { seg: 8 });
      g.m('cable');
      for (const x of [-0.09, 0, 0.09])
        g.tube(
          fillet(
            [
              [x, 0.64, z - 0.28],
              [x, 0.4, z - 0.33],
              [x + 0.2, -0.1, z - 0.1],
              [x * 0.3, -0.45, -0.17],
            ],
            0.1,
            3,
          ),
          0.009,
          { seg: 5, caps: false },
        );
      g.tube(
        bez(
          [
            [0.08, 1.14, z],
            [0.1, 1.5, z],
            [0.3, 1.5, -0.2],
            [0.45, 1.85, -0.05],
          ],
          8,
        ),
        0.005,
        { seg: 5, caps: false },
      );
      g.art('kva').panel([0, 0.42, z - 0.2355], 0.12, 0.09);
    }
  });
}

/** crossarm along X at height y with three pins, braces and through bolt */
const crossarm = (g: Geo, y: number, w: number, xs: number[]) => {
  g.m('wood_grey').box([0, y, -0.2], [w, 0.115, 0.09], 0.006);
  if (g.mid) {
    g.m('galv_old');
    for (const s of [-1, 1]) g.rod([s * w * 0.27, y - 0.05, -0.24], [0, y - 0.62, -0.15], 0.011, { seg: 4 });
    if (g.hi) g.rod([0, y, -0.27], [0, y, 0.18], 0.009, { seg: 6 });
  }
  g.line([-w / 2, y, -0.2], [w / 2, y, -0.2], 0.055, 0.055, 'wood_grey');
  for (const x of xs) pinInsulator(g, [x, y + 0.057, -0.2]);
};

/** 0 and 2 carry one and two transformers, 3 has post insulators instead of a crossarm. Axis 1 = street lamp: 0
 *  teardrop, 1 LED, 2 bowl, 3 none (set by src/props/districts.ts) */
const hydro: Model = {
  variants: [2, 5, 0.7, 3],
  lod: [20, 62, 110],
  shadow: 150,
  reach: 0.6,
  build(g, v) {
    const W = v === 1 ? 'pole_wood_dark' : 'pole_wood',
      R0 = 0.155,
      R1 = 0.085,
      H = 10.25,
      r = (y: number) => R0 + ((R1 - R0) * y) / H;
    g.m(W).cyl([0, -0.05, 0], R0, H + 0.05, {
      r1: R1,
      seg: g.L(16, 10, 6),
      caps: 't',
      b: 0.015,
      rings: g.mid ? [0.12, 0.6, 2, 4, 6, 8.5] : [],
    });
    g.line([0, 0, 0], [0, H, 0], R0, R1, W);
    g.post(0, 0, 0.17, H);
    if (v !== 3) crossarm(g, H - 0.25, 2.44, [-1.08, 0.42, 1.08]);
    else
      for (const [x, y] of [
        [0, H],
        [-0.24, H - 0.5],
        [0.24, H - 0.95],
      ]) {
        if (x) g.m('galv_old').rod([Math.sign(x) * 0.07, y - 0.03, 0], [x, y, 0], 0.014, { seg: 5 });
        pinInsulator(g, [x, y, 0]);
      }
    if (v === 0) transformer(g, 7.62, 0);
    if (v === 2) {
      transformer(g, 7.6, 90);
      transformer(g, 7.6, -90);
    }
    // neutral and secondary on spools, then telecom bundles with a splice case
    if (g.mid) {
      g.m('galv_old')
        .box([0, 7.25, r(7.2) + 0.01], [0.05, 0.42, 0.03])
        .box([0, 8.8, r(8.8) + 0.01], [0.05, 0.14, 0.03]);
      g.m('porcelain_grey');
      for (const y of [8.8, 7.36, 7.14])
        g.lathe(
          [
            [0.022, -0.04],
            [0.042, -0.035],
            [0.03, 0],
            [0.042, 0.035],
            [0.022, 0.04],
          ],
          { at: [0, y, r(y) + 0.055], seg: g.L(10, 6, 4) },
        );
      g.m('galv_old');
      for (const y of [6.3, 6, 5.65]) g.box([0, y, -r(y) - 0.012], [0.05, 0.09, 0.06], 0.004);
    }
    g.wire([0, 8.8, r(8.8) + 0.055], 'neut', 0.007)
      .wire([0, 7.36, r(7.36) + 0.055], 'sec', 0.0095)
      .wire([0, 7.14, r(7.14) + 0.055], 'sec', 0.0095)
      .wire([0, 6.3, -r(6.3) - 0.05], 'tel', 0.022)
      .wire([0, 6, -r(6) - 0.05], 'tel', 0.03)
      .wire([0, 5.65, -r(5.65) - 0.05], 'tel', 0.016)
      .wire([0, 7.22, r(7.2) + 0.07], 'drop', 0.011)
      .wire([0, 7.5, -r(7.5)], 'span', 0.0065);
    band(g, 7.48, r(7.5), 0.05, 'galv_old');
    if (g.hi) {
      const z = -r(5.6) - 0.09;
      g.m('sig_black').rod([-0.03, 5.28, z], [-0.02, 5.93, z], 0.07, { seg: 12 });
      g.m('cable').tube(
        [
          [-0.03, 5.93, z],
          [-0.02, 6, z + 0.02],
          [0, 6.03, z + 0.04],
        ],
        0.018,
        { seg: 6 },
      );
      // spare cable tied to the pole
      g.when(2, 0b0001, () => {
        g.tube(
          range(40).map(i => {
            const a = i * 0.5,
              k = 1 + 0.12 * Math.sin(i * 1.7);
            return [
              Math.cos(a) * 0.1 * k + 0.02,
              4.74 + Math.sin(a) * 0.19 * k,
              -r(4.8) - 0.02 - (i % 7) * 0.005,
            ] as V3;
          }),
          0.009,
          { seg: 5, caps: false },
        );
        g.m('sig_black').box([0.02, 4.92, -r(4.8) - 0.03], [0.03, 0.05, 0.06]);
      });
    }
    conduit(g, r(2.4), 0, v & 1 ? 6.7 : 3.1, 150, 0.035);
    if (g.hi) {
      g.m('sig_black').at([0, 0, 0], 60, () => g.box([0, 1.3, -r(0.6)], [0.045, 2.6, 0.016]));
      g.m('galv_old');
      for (const i of range(14)) {
        const y = 0.9 + ((i * 0.37) % 1.3);
        g.at([0, y, 0], i * 67, () => g.box([0, 0, -r(y) - 0.001], [0.014, 0.005, 0.006]));
      }
    }
    g.artv('polenum').panel([0, 2.2, -r(2.2) - 0.002], 0.075, 0.19, { back: 'alu' });
    flyers(g, r(1.1) + 0.001, 1.25);
    g.when(1, 0b0001, () => {
      const t = swanArm(g, 6.85, 0.95, 2.2, r(6.85), () => g.m('galv'));
      g.at(t, 0, () => teardrop(g));
      roadLight(g, [0, t[1] - 0.38, t[2]], TEAR);
    });
    for (const [mask, bowl] of [
      [0b0010, false],
      [0b0100, true],
    ] as const)
      g.when(1, mask, () => {
        const p = bez(
            [
              [0, 7.55, -0.08],
              [0, 8.4, -0.45],
              [0, 8.6, -1.2],
              [0, 8.6, -2.2],
            ],
            g.L(12, 6, 3),
          ),
          n = p.length - 1;
        g.m('galv').tube(p, 0.028, { seg: g.L(8, 5, 4) });
        g.line(p[0], p[n >> 1], 0.028).line(p[n >> 1], p[n], 0.028);
        if (bowl) {
          g.at(p[n], 0, () => bowlHead(g));
          roadLight(g, [0, 8.4, -2.66], BOWL);
        } else {
          g.at(p[n], [3, 0, 0], () => ledHead(g, 0.58));
          roadLight(g, [0, 8.55, -2.55]);
        }
      });
  },
};

/** pole of the streetcar overhead: 0 steel tube in three steps, 1 concrete */
const catenary: Model = {
  variants: [4, 1],
  tags: ['steel', 'conc'],
  lod: [20, 62, 105],
  shadow: 150,
  reach: 0.6,
  build(g, v) {
    const H = 9,
      r = (y: number) => (v ? 0.165 - 0.045 * (y / H) : y < 3.2 ? 0.148 : y < 6.2 ? 0.127 : 0.108);
    if (!v) {
      for (const [y0, y1] of [
        [0, 3.2],
        [3.2, 6.2],
        [6.2, H],
      ]) {
        g.pole().cyl([0, y0, 0], r(y0), y1 - y0, { caps: 't', rings: g.mid && !y0 ? [0.1, 0.5, 2.8] : [], b: 0.012 });
        g.line([0, y0, 0], [0, y1, 0], r(y0));
        if (g.mid && y1 < H)
          g.pole().lathe(
            [
              [r(y0), y1 - 0.01],
              [r(y1), y1 + 0.045],
            ],
            { crease: 60 },
          );
      }
      if (g.mid) g.m('galv_old').cyl([0, H - 0.01, 0], 0.115, 0.05, { b: 0.012 });
      wrap(g, r(0), 2.9);
    } else {
      g.m('conc_pole').cyl([0, -0.02, 0], 0.165, H, {
        r1: 0.12,
        caps: 't',
        rings: g.mid ? [0.1, 0.5, 2.8, 5] : [],
        b: 0.012,
      });
      g.line([0, 0, 0], [0, H, 0], 0.165, 0.12, 'conc_pole');
      flyers(g, r(1.1) + 0.001, 1.2);
    }
    for (const y of [7.5, 7.05]) {
      band(g, y, r(y), 0.06, 'galv_old');
      if (g.hi) g.m('galv_old').torus([0, y + 0.03, -r(y) - 0.03], 0.022, 0.007, 'x', { ring: 12, seg: 5 });
    }
    g.wire([0, 7.53, -r(7.5) - 0.03], 'span', 0.0065);
    if (g.mid) for (const y of [4.1, 5.2]) band(g, y, r(y));
    g.when(2, 0b0011, () => poleBox(g, r(4.4), 4.4, 180, [0.3, 0.52, 0.2], 'grey'));
    g.when(3, 0b0010, () => poleBox(g, r(3.6), 3.7, 90, [0.18, 0.24, 0.12]));
    conduit(g, r(0), 0, 6.6, 140);
    if (g.mid)
      g.artv('polenum').at([0, 3.6, 0], 28, () => g.panel([0, 0, -r(3.6) - 0.004], 0.075, 0.19, { back: 'alu' }));
    if (g.mid) g.when(4, 0b0001, () => sign(g, 'park', [0, 2.55, -r(2.5) - 0.012], 0.3, 0.45, { variants: true }));
    g.post(0, 0, 0.16, H);
  },
};

// ---- signals
/** ring clamp and outreach that carry a ped head beside the pole */
const pedArm = (g: Geo, id: number, r: number, y: number, a: number) =>
  g.at([0, 0, 0], a, () => {
    if (g.mid) {
      g.pole()
        .rod([0, y + 0.4, 0], [0.3, y + 0.4, 0], 0.022, { seg: g.L(8, 5, 4) })
        .rod([0, y - 0.4, 0], [0.3, y - 0.4, 0], 0.022, { seg: g.L(8, 5, 4) })
        .rod([0.3, y - 0.42, 0], [0.3, y + 0.42, 0], 0.024, { seg: g.L(8, 5, 4) });
      for (const s of [-0.4, 0.4]) band(g, y + s - 0.02, r, 0.045, 'galv_old');
    }
    g.at([0.3, y, -0.1], 0, () => pedHead(g, id));
  });

/** Built with heads toward -Z and the arm along +X, then turned: at yaw 0 the arm reaches -Z over the road and the
 *  heads face -X, the traffic they stop. Arms: 0 middle 3.7 m, 1 long with two big heads, 2 short. All heads hang with
 *  their lower edge at 4.9. Seed axes: 0 = 0 left-turn arrow (set by the placement when the signal has one), 1 near
 *  head for the cross street, 2 no-turn sign, 3 = 0 streetcar signals, 4 power box, 5 wrap and flyers, 6 walk-signal
 *  sign */
const LOW = 4.9;

const mast: Model = {
  variants: [3, 3, 2],
  lod: [24, 75, 125],
  shadow: 110,
  reach: 0.6,
  build: (g, v) => void g.at([0, 0, 0], 90, () => mastBody(g, v)),
};

function mastBody(g: Geo, v: number) {
  const R0 = 0.115,
    H = 7.3,
    r = (y: number) => R0 - 0.05 * (y / H),
    [L, rise] = [
      [3.7, 0.84],
      [5.5, 0.95],
      [2.4, 0.8],
    ][v],
    yb = 5.86,
    ya = yb - rise,
    a0 = v === 1 ? 0.076 : 0.0635;
  g.pole().cyl([0, 0, 0], R0, H, { r1: r(H), caps: 't', rings: g.mid ? [0.1, 0.5, 2.9, 4.6] : [], b: 0.01 });
  g.line([0, 0, 0], [0, H, 0], R0, r(H));
  if (g.mid) {
    g.m('galv_old').cyl([0, H - 0.005, 0], r(H) + 0.008, 0.05, { b: 0.015 });
    for (const y of [3.1, 4.15, 6.4]) band(g, y, r(y));
  }
  // three in four are wrapped, by the same axis as the flyers, so that every flyer sticks to a wrap, on the side
  // without push buttons
  poleBase(g, R0, 0.396);
  handHole(g, R0);
  g.when(5, 0b1110, () => wrap(g, R0 - 0.003, 2.4, { flyers: false }));
  g.at([0, 0, 0], -150, () => flyers(g, R0 + 0.0055, 1.19));
  g.at([0, 0, 0], 180, () => poleBox(g, r(3.3), 3.35, 0, [0.16, 0.26, 0.12]));
  conduit(g, r(3), 2.9, 5, 130);
  if (g.mid) {
    g.artv('tnum').panel([0, 3.42, -r(3.4) - 0.006], 0.053, 0.286, { back: 'alu' });
    g.when(6, 0b0010, () => sign(g, 'crosson', [0, 2.95, -r(3) - 0.012], 0.3, 0.44));
    g.when(4, 0b0011, () =>
      g.at([0, 0, 0], 215, () => {
        g.m('grey_light').box([0, 4.45, -r(4.4) - 0.17], [0.34, 0.6, 0.28], 0.012);
        g.art('p301').panel([0, 4.52, -r(4.4) - 0.3115], 0.2, 0.1);
        if (g.hi) g.m('steel_dark').box([0.13, 4.4, -r(4.4) - 0.315], [0.02, 0.09, 0.015], 0.003);
      }),
    );
  }
  // tapered arm: leaves the pole rising and flattens out, cast sleeve with two clamps at the pole
  const y = (x: number) => ya + rise * (1 - Math.max(0, 1 - (x - r(ya)) / (L - r(ya))) ** 1.7),
    ar = (x: number) => a0 + (0.0385 - a0) * (x / L),
    n = g.L(14, 7, 3),
    p = range(n + 1).map((i): V3 => {
      const x = 0.05 + ((L - 0.05) * i) / n;
      return [x, y(Math.max(x, r(ya))), 0];
    });
  g.pole(true).tube(
    p,
    p.map(q => ar(q[0])),
    { seg: g.L(12, 7, 4) },
  );
  const m = p[Math.round(n * 0.45)];
  g.line(p[0], m, a0, ar(m[0])).line(m, p[n], ar(m[0]), 0.0385);
  if (g.mid) {
    g.m('alu_dull').at([r(ya), ya, 0], [0, 0, 14], () =>
      g.rod([-0.03, 0, 0], [0.24, 0, 0], a0 + 0.012, { seg: g.L(12, 8, 6) }),
    );
    for (const s of [-0.13, 0.13]) band(g, ya + s - 0.02, r(ya), 0.045);
  }
  /** something hung on the arm: its foot at `low`, straps up to the arm */
  const hang = (x: number, low: number, f: () => void) => {
    g.at([x, low, -ar(x) - 0.125], 0, f);
    if (g.mid) g.m('alu_dull').box([x, y(x), -ar(x) - 0.012], [0.09, 0.15, 0.05], 0.006);
  };
  const heads = (x: number, style: HeadStyle) => {
    g.when(0, 0b1110, () => hang(x, LOW, () => signalHead(g, 0, style)));
    g.when(0, 0b0001, () => hang(x, LOW, () => signalHead(g, 0, 'arrow')));
  };
  const names = (x: number) => {
    g.at([x, y(x) - 0.085, -ar(x) - 0.022], 0, () => armSign(g, 0, 1.55, 0.33));
    if (g.mid) {
      g.m('alu_dull');
      for (const s of [-0.5, 0.5]) g.box([x + s, y(x + s), 0], [0.035, 0.21, ar(x) * 2 + 0.03], 0.004);
    }
  };
  const noTurn = (x: number) => {
    if (g.mid)
      g.when(2, 0b0110, () => {
        sign(g, 'turn', [x, y(x), -ar(x) - 0.02], 0.6, 0.6, { variants: true, r: 0.038 });
        g.m('alu_dull').box([x, y(x), 0], [0.035, 0.4, ar(x) * 2 + 0.03], 0.004);
      });
  };
  if (v === 0) {
    heads(L - 0.1, 'plain');
    names(1.4);
    noTurn(2.72);
  } else if (v === 2) {
    heads(L - 0.1, 'plain');
    names(1.08);
  } else {
    hang(1, LOW, () => signalHead(g, 0, 'big'));
    names(2.3);
    heads(3.8, 'big');
    g.when(3, 0b0001, () => {
      for (const x of [4.72, 5.32]) hang(x, LOW - 0.04, () => signalHead(g, 2, 'tram'));
      const y1 = y(5.02) + 0.45;
      sign(g, 'streetcarsig', [5.02, y1, -0.05], 0.6, 0.6, { r: 0.038 });
      if (g.mid) {
        g.m('alu_dull');
        for (const s of [-0.2, 0.2]) g.box([5.02 + s, y1 - 0.25, -0.02], [0.035, 0.62, 0.03]);
      }
    });
    g.when(3, 0b1110, () => sign(g, 'turn', [5.05, y(5.05), -ar(5.05) - 0.02], 0.6, 0.6, { variants: true, r: 0.038 }));
  }
  // near head on the pole for the cross street, on two short brackets, without a backboard
  g.when(1, 0b0011, () => {
    const b = 3.62,
      h = headHeight('plain');
    if (g.mid) for (const q of [b + 0.06, b + h - 0.06]) g.pole(true).rod([0, q, 0], [0, q, 0.36], 0.024, { seg: 6 });
    g.at([0, b, 0.37], [0, 90, 0], () => signalHead(g, 1, 'plain', false));
  });
  pedArm(g, 0, r(3), 3.1, 0);
  pedArm(g, 1, r(3), 3.1, -90);
  pushButton(g, R0 + 0.004, 18);
  pushButton(g, R0 + 0.004, -108);
  g.post(0, 0, 0.14, H);
}

/** far-left pole: 0 with a short arm toward the road, 1 low pole with the head on brackets. Axis 0 as on the mast, axis
 *  3 = side of the road it stands on (< 2: road at -X), set by the placement */
const pole: Model = {
  variants: [3, 2],
  lod: [24, 75, 125],
  shadow: 90,
  reach: 0.6,
  build(g, v) {
    const H = v ? 4.7 : 6.1,
      R0 = v ? 0.07 : 0.085,
      r = (y: number) => R0 - 0.03 * (y / H);
    g.pole().cyl([0, 0, 0], R0, H, { r1: r(H), caps: 't', rings: g.mid ? [0.1, 0.5, 2.4] : [], b: 0.01 });
    g.line([0, 0, 0], [0, H, 0], R0, r(H));
    poleBase(g, R0, 0.3);
    handHole(g, R0, 0.45);
    if (v) flyers(g, r(1.2) + 0.001, 1.3);
    else wrap(g, R0 - 0.002, 2.3, { flyers: false });
    if (g.mid) g.artv('tnum').panel([0, 2.62, -r(2.6) - 0.006], 0.053, 0.286, { back: 'alu' });
    const styles = (f: (s: HeadStyle) => void) => {
      g.when(0, 0b1110, () => f('plain'));
      g.when(0, 0b0001, () => f('arrow'));
    };
    if (v) {
      if (g.mid) for (const y of [3.5, 4.2]) g.pole(true).rod([0, y, 0], [0, y, -0.2], 0.022, { seg: 6 });
      styles(s => g.at([0, 3.42, -0.24], 0, () => signalHead(g, 0, s)));
    } else
      for (const side of [-1, 1]) {
        const p = bez(
            [
              [0, 5.35, 0],
              [side * 0.35, 5.55, 0],
              [side * 0.7, 5.86, 0],
              [side * 1.25, 5.88, 0],
            ],
            g.L(10, 5, 2),
          ),
          mask = side < 0 ? 0b0011 : 0b1100;
        g.when(3, mask, () => {
          g.pole(true).tube(
            p,
            p.map((_, i) => 0.05 - (0.012 * i) / p.length),
            { seg: g.L(10, 6, 4) },
          );
          g.line(p[0], p[p.length - 1], 0.045);
          if (g.mid) band(g, 5.33, r(5.3), 0.1, 'alu_dull');
          g.at([side * 1.15, LOW, -0.17], 0, () => signalHead(g, 0));
        });
      }
    if (!v)
      g.when(0, 0b0001, () => {
        if (g.mid) for (const y of [3.55, 4.4]) g.pole(true).rod([0, y, 0], [0, y, -0.2], 0.022, { seg: 6 });
        g.at([0, 3.42, -0.24], 0, () => signalHead(g, 0, 'arrow'));
      });
    // people crossing toward this corner: one head looks along the road, the other across it
    pedArm(g, 0, r(3), 3.1, 180);
    g.when(3, 0b0011, () => pedArm(g, 1, r(3), 3.1, 90));
    g.when(3, 0b1100, () => pedArm(g, 1, r(3), 3.1, -90));
    pushButton(g, R0 + 0.002, 195);
    g.post(0, 0, 0.09, H);
  },
};

// ---- signs
/** the old plate: white face in a black frame, hump with an acorn above, tab with the block number below */
const oldPlate = (g: Geo, slot: number, c: V3, a: number) =>
  g.at(c, a, () => {
    const w = 0.8,
      h = 0.19,
      shape = (d: number): [number, number][] => {
        const W = w / 2 + d,
          T = h / 2 + d;
        return [
          [W, -T],
          [W, T],
          [0.17, T],
          [0.1, T + 0.042],
          [-0.1, T + 0.042],
          [-0.17, T],
          [-W, T],
          [-W, -T],
          [-0.19, -T],
          [-0.135, -T - 0.07],
          [0.135, -T - 0.07],
          [0.19, -T],
        ];
      };
    if (g.mid) g.m('black').prismZ(shape(0.018), -0.013, 0.013, { b: 0.005 });
    for (const b of [0, 180])
      g.at([0, 0, 0], b, () => {
        g.m('white').plate(shape(0.001), -0.0138, 0.0006, 'black');
        g.text(slot, 'white').panel([0, -0.004, -0.0146], 0.77, 0.165);
        g.artv('blk', 'white').panel([0, -h / 2 - 0.028, -0.0146], 0.13, 0.065);
      });
    g.m('black').lathe(
      [
        [0.012, h / 2 + 0.055],
        [0.03, h / 2 + 0.07],
        [0.02, h / 2 + 0.082],
        [0.036, h / 2 + 0.1],
        [0.036, h / 2 + 0.115],
        [0.014, h / 2 + 0.145],
        [0, h / 2 + 0.152],
      ],
      { seg: g.L(14, 8, 5) },
    );
  });

/** two names, a along local x and b along local z: 0 arterial and 1 local size of the current plate, 2 the old acorn
 *  plate */
const street: Model = {
  variants: [2, 2, 3],
  tags: ['big', 'small', 'acorn'],
  lod: [18, 50, 130],
  shadow: 45,
  reach: 0.4,
  build(g, v) {
    if (v < 2) {
      const y = v ? 2.55 : 2.5;
      signPost(g, y + (v ? 0.36 : 0.45));
      nameSign(g, 0, y, v === 1);
      g.at([0, 0, 0], 90, () => nameSign(g, 1, y + 0.05, v === 1));
    } else {
      g.label = 'cast';
      g.m('black').cyl([0, 0, 0], 0.03, 3.12, { caps: 't', seg: g.L(12, 7, 4) });
      g.line([0, 0, 0], [0, 3.1, 0], 0.03, 0.03, 'black');
      if (g.mid) g.ball([0, 3.13, 0], 0.042, { seg: g.L(12, 7, 5) });
      oldPlate(g, 0, [0.46, 2.96, 0], 0);
      oldPlate(g, 1, [0, 2.58, 0.46], 90);
      if (g.mid) {
        g.m('black');
        for (const y of [2.88, 3.04]) g.box([0.04, y, 0], [0.08, 0.02, 0.03]);
        for (const y of [2.5, 2.66]) g.box([0, y, 0.04], [0.03, 0.02, 0.08]);
      }
    }
    g.post(0, 0, 0.03, 3);
  },
};

const stop: Model = {
  lod: [16, 50, 130],
  shadow: 45,
  reach: 0.4,
  build(g) {
    const R = 0.6 / 2 / Math.cos(Math.PI / 8);
    signPost(g, 2.62);
    g.at([0, 2.28, -0.034], 0, () => {
      g.art('stop').plate(ngon(8, R, 22.5), 0, 0.003);
      if (g.hi) {
        g.bolt([0, 0.22, 0], [0, 0, -1]);
        g.bolt([0, -0.22, 0], [0, 0, -1]);
      }
    });
    g.when(1, 0b0011, () => sign(g, 'allway', [0, 1.87, -0.034], 0.45, 0.15, { r: 0.02 }));
    // one in four carries the name of the street, when the placement gives one
    g.when(2, 0b0001, () => {
      signPost(g, 2.98);
      nameSign(g, 0, 2.62, true, true);
    });
    g.post(0, 0, 0.03, 2.6);
  },
};

const parking: Model = {
  lod: [14, 40, 90],
  shadow: 35,
  reach: 0.4,
  build(g) {
    signPost(g, 2.5);
    sign(g, 'park', [0, 2.26, -0.034], 0.3, 0.45, { variants: true });
    g.when(1, 0b1100, () => sign(g, 'parkb', [0, 1.78, -0.034], 0.3, 0.45, { variants: true }));
    g.when(2, 0b1000, () => sign(g, 'park', [0, 2.26, 0.034], 0.3, 0.45, { variants: true }));
    g.post(0, 0, 0.03, 2.5);
  },
};

const speed: Model = {
  lod: [14, 45, 110],
  shadow: 35,
  reach: 0.4,
  build(g) {
    signPost(g, 2.5);
    sign(g, 'speed', [0, 2.12, -0.034], 0.6, 0.75, { variants: true });
    g.post(0, 0, 0.03, 2.5);
  },
};

const oneway: Model = {
  lod: [14, 45, 110],
  shadow: 35,
  reach: 0.4,
  build(g) {
    signPost(g, 2.6);
    g.when(0, 0b0011, () => sign(g, 'onewayL', [0, 2.38, -0.034], 0.9, 0.3, { r: 0.03 }));
    g.when(0, 0b1100, () => sign(g, 'onewayR', [0, 2.38, -0.034], 0.9, 0.3, { r: 0.03 }));
    g.when(1, 0b0001, () => sign(g, 'noentry', [0, 1.9, -0.034], 0.6, 0.6, { r: 0.03 }));
    g.post(0, 0, 0.03, 2.6);
  },
};

/** transit stop: slim blade centred on a round pole, read by people and drivers coming along the street (faces +-X).
 *  Axis 0 = streetcar or bus picture, set from the first route number */
const ttc: Model = {
  lod: [16, 50, 130],
  shadow: 45,
  reach: 0.4,
  build: g =>
    void g.at([0, 0, 0], 90, () => {
      g.label = 'stop';
      g.m('galv').cyl([0, -0.02, 0], 0.03, 2.94, { caps: 't', seg: g.L(14, 8, 5) });
      g.line([0, 0, 0], [0, 2.9, 0], 0.03);
      if (g.mid) g.m('galv_old').cyl([0, 0, 0], 0.075, 0.012, { seg: 12 });
      const y = 2.37,
        h = 1.05;
      g.m('white').box([0, y, 0], [0.2, h, 0.066], 0, '-z+z');
      if (g.mid) {
        g.m('alu_dull');
        for (const e of [-1, 1]) g.box([0, y + e * (h / 2 + 0.004), 0], [0.202, 0.012, 0.07], 0.003);
      }
      for (const a of [0, 180])
        g.at([0, y, 0], a, () => {
          for (const k of [0, 1]) g.when(0, k ? 0b1100 : 0b0011, () => g.art('ttc' + k).panel([0, 0, -0.0332], 0.2, h));
          g.text(0, 'white', TEXT_STYLE.ROUTES).panel([0, h / 2 - (376 / 672) * h, -0.034], 0.198, 0.297);
        });
      if (g.mid)
        g.when(1, 0b0111, () => {
          g.m('grey').box([0, 1.36, -0.05], [0.24, 0.42, 0.03], 0.006);
          g.art('schedule').panel([0, 1.36, -0.0655], 0.215, 0.39);
        });
      g.post(0, 0, 0.04, 2.9);
    }),
};

/** expressway sign bridge over the direction of travel: posts at the sides, truss, big panel facing -Z */
const gantry: Model = {
  variants: [1, 1],
  lod: [40, 130, 900],
  shadow: 200,
  reach: 1.2,
  build(g, v) {
    const W = v ? 9.5 : 14.5,
      H = 7.4,
      x0 = v ? 0 : -W / 2,
      x1 = v ? W * 0.72 : W / 2,
      posts = v ? [0] : [x0, x1];
    g.label = 'gantry';
    for (const x of posts) {
      g.m('galv').cyl([x, 0, 0], 0.23, H, { r1: 0.19, caps: 't', rings: g.mid ? [0.4, 2] : [], b: 0.012 });
      g.m('conc').cyl([x, -0.05, 0], 0.55, 0.75, { b: 0.04, caps: 't' });
      g.post(x, 0, 0.5, H);
    }
    const y0 = 5.85,
      y1 = 6.95;
    g.m('galv');
    for (const [y, z] of [
      [y0, 0.3],
      [y1, 0.3],
      [y0, -0.3],
      [y1, -0.3],
    ])
      g.rod([x0, y, z], [x1, y, z], 0.055, { seg: g.L(8, 6, 4) });
    if (g.mid) {
      const n = Math.round((x1 - x0) / 1.15);
      for (const i of range(n)) {
        const a = x0 + ((x1 - x0) * i) / n,
          b = x0 + ((x1 - x0) * (i + 1)) / n;
        for (const z of [-0.3, 0.3])
          g.rod([a, i & 1 ? y1 : y0, z], [b, i & 1 ? y0 : y1, z], 0.028, { seg: g.L(6, 4, 3), caps: false });
        if (g.hi)
          g.rod([a, y1, -0.3], [a, y1, 0.3], 0.02, { seg: 4 }).rod([a, y0, -0.3], [a, y0, 0.3], 0.02, { seg: 4 });
      }
    }
    const panel = (cx: number, w: number, h: number, slot: number) => {
      g.at([cx, 6.55, -0.44], 0, () => {
        g.text(slot, 'sign_green', TEXT_STYLE.INSET).plate(rrect(w, h, 0.12, g.L(4, 2, 1)), 0, 0.03, 'alu_dull');
        if (g.mid) {
          g.m('alu');
          for (const s of range(4)) g.box([-w * 0.38 + s * w * 0.253, 0, 0.06], [0.07, h * 0.96, 0.06]);
          g.m('grey');
          for (const s of [-0.3, 0.3])
            g.box([s * w, -h / 2 - 0.12, -0.55], [0.38, 0.09, 0.16], 0.01).rod(
              [s * w, -h / 2 - 0.1, 0.02],
              [s * w, -h / 2 - 0.1, -0.5],
              0.018,
              { seg: 4 },
            );
        }
      });
    };
    if (v) panel(3.9, 5.2, 2.5, 0);
    else {
      panel(-3.5, 5.6, 2.6, 0);
      panel(3.4, 5.6, 2.6, 1);
    }
  },
};

export const streets: Record<string, Model> = {
  hydro_pole: hydro,
  catenary_pole: catenary,
  signal_mast: mast,
  signal_pole: pole,
  sign_street: street,
  sign_stop: stop,
  sign_parking: parking,
  sign_speed: speed,
  sign_oneway: oneway,
  sign_ttc: ttc,
  gantry,
};
