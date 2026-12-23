/** Parts that several models share: pole fittings, lamp heads, signal heads, sign plates. */
import { arc, bez, fillet, Geo, mix, ngon, range, rrect, type V2, type V3 } from '../geo.ts';
import { GLINT, TEXT_STYLE } from '../../../src/props/format.ts';

export interface Model {
  /** relative weights, the builder runs once per variant. Weight 0 = only where src/props/districts.ts asks for its
   *  tag */
  variants?: number[];
  /** look of each variant, by the names districts.ts uses */
  tags?: string[];
  lod?: [number, number, number?];
  /** shadow distance m */
  shadow?: number;
  /** occlusion ray length m */
  reach?: number;
  build(g: Geo, v: number): void;
}

/** lamp codes for KIND.LAMP: luminance and colour are looked up in the shader (LAMP_LUM in prop.surface.wgsl) */
export const LAMP = {
  LED: 0,
  REFRACTOR: 1,
  ACORN: 2,
  GLOBE: 3,
  PED: 4,
  STRIP: 5,
  WARM: 6,
  BULB: 7,
  DROP: 8,
  /** add this and the colour is that of the street's light source, see SOURCE in src/props/format.ts */
  STREET: 16,
} as const;

// ---- fittings of poles
/** anchored steel base: plate, nuts, hand-hole cover */
export function poleBase(g: Geo, r: number, plate = r * 3.1) {
  if (!g.mid) return;
  g.m('galv_old').box([0, 0.016, 0], [plate, 0.032, plate], 0.006, '-y');
  if (g.hi)
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const p: V3 = [x * plate * 0.38, 0.03, z * plate * 0.38];
        g.m('rusty').cyl(p, 0.022, 0.028, { seg: 6 }).cyl([p[0], 0.05, p[2]], 0.011, 0.035, { seg: 6 });
      }
}

export const handHole = (g: Geo, r: number, y = 0.5) => {
  if (g.hi)
    g.at([0, y, r - 0.004], 0, () => {
      g.m('galv_old').prismZ(rrect(0.1, 0.26, 0.03, 3), 0, 0.012, { b: 0.003 });
      g.bolt([0, 0.11, 0.011], [0, 0, 1], 0.007);
      g.bolt([0, -0.11, 0.011], [0, 0, 1], 0.007);
    });
};

/** black herringbone anti-poster wrap with stainless bands, taped flyers */
export function wrap(g: Geo, r: number, h: number, o: { flyers?: boolean; y0?: number } = {}) {
  const y0 = o.y0 ?? 0.04;
  g.m('wrap').cyl([0, y0, 0], r + 0.006, h, {
    caps: g.mid ? 't' : '',
    rings: g.mid ? [0.12, 0.5, h * 0.5] : [],
    b: 0.002,
  });
  if (!g.mid) return;
  g.m('stainless');
  for (const y of g.hi ? [0.3, h * 0.5, h - 0.06] : [h - 0.06])
    g.cyl([0, y0 + y, 0], r + 0.0085, 0.02, { caps: '', b: 0 });
  if (o.flyers !== false) flyers(g, r + 0.0085, 1.15);
}

/** paper taped round a pole of radius r at eye height; how many shows depends on the seed */
export function flyers(g: Geo, r: number, y: number) {
  const sheet = (a0: number, y1: number, w: number, h: number, name: string) => {
    // the middle of each chord touches the pole, so nothing of the paper sinks into it
    const n = g.L(5, 2, 1),
      da = w / r,
      R = r / Math.cos(da / 2 / n);
    g.artv(name, 'paper').patch(n, 1, (u, v) => {
      const a = a0 + (0.5 - u) * da;
      return [Math.sin(a) * R, y1 + (v - 0.5) * h, -Math.cos(a) * R];
    });
  };
  g.when(5, 0b1110, () => sheet(0.3, y + 0.2, 0.216, 0.28, 'flyer'));
  g.when(5, 0b1100, () => sheet(1.9, y + 0.05, 0.216, 0.28, 'flyerb'));
  g.when(5, 0b1000, () => {
    sheet(0.55, y + 0.5, 0.216, 0.28, 'flyerb');
    sheet(-1.7, y + 0.3, 0.14, 0.216, 'flyer');
  });
}

/** metal strap clamp around a pole */
export const band = (g: Geo, y: number, r: number, h = 0.03, fin = 'stainless') => {
  if (g.mid) g.m(fin).cyl([0, y, 0], r + 0.004, h, { caps: 'tb', b: 0 });
};

/** electrical box strapped to a pole, on the given side angle (0 = front) */
export function poleBox(g: Geo, r: number, y: number, a: number, s: V3, fin = 'grey_light') {
  g.at([0, y, 0], a, () => {
    g.m(fin).box([0, 0, -r - s[2] / 2 - 0.01], s, 0.008);
    if (!g.hi) return;
    g.m('galv')
      .box([0, s[1] * 0.3, -r - 0.005], [s[0] * 0.5, 0.03, 0.02])
      .box([0, -s[1] * 0.3, -r - 0.005], [s[0] * 0.5, 0.03, 0.02]);
    g.m('cable').tube(
      fillet(
        [
          [s[0] * 0.2, -s[1] / 2, -r - s[2] / 2],
          [s[0] * 0.2, -s[1] / 2 - 0.12, -r - s[2] / 2],
          [0.02, -s[1] / 2 - 0.3, -r - 0.012],
          [0.02, -s[1] / 2 - 1.1, -r - 0.012],
        ],
        0.06,
        2,
      ),
      0.009,
      { seg: 5, caps: false },
    );
  });
}

/** conduit riser on the back of a pole */
export const conduit = (g: Geo, r: number, y0: number, y1: number, a = 160, cr = 0.022) => {
  if (g.mid)
    g.at([0, 0, 0], a, () => {
      g.m('galv_old').cyl([0, y0, -r - cr], cr, y1 - y0, { seg: g.L(8, 5, 4), caps: 't' });
      if (!g.hi) return;
      g.m('cable').tube(
        [
          [0, y1, -r - cr],
          [0, y1 + 0.12, -r - cr - 0.02],
          [0, y1 + 0.2, -r],
        ],
        0.009,
        { seg: 5 },
      );
      for (let y = y0 + 0.5; y < y1; y += 1.4) g.m('stainless').box([0, y, -r - cr * 0.6], [cr * 3.2, 0.02, cr * 2.9]);
    });
};

// ---- lamps
/** flat LED road luminaire with its slip-fitter at the origin, reaching out along -Z */
export function ledHead(g: Geo, len = 0.64, fin = 'grey_light') {
  const w = 0.29,
    sec = (z: number, k: number, t: number, y = 0): V3[] =>
      rrect(w * k, t, Math.min(t * 0.45, 0.03), g.L(2, 1, 1)).map(([x, yy]) => [x, yy + y, z] as V3);
  if (!g.mid) {
    g.m(fin).box([0, 0, -len / 2], [w * 0.92, 0.075, len]);
    g.at([0, -0.041, -len * 0.62], [-90, 0, 0], () => g.lamp(LAMP.LED | LAMP.STREET).panel([0, 0, 0], 0.2, 0.3));
    return;
  }
  g.m(fin).loft(
    [
      sec(0.02, 0.36, 0.075),
      sec(-0.12, 0.42, 0.085),
      sec(-0.2, 0.96, 0.085, 0.004),
      sec(-len * 0.8, 1, 0.07, 0.006),
      sec(-len, 0.86, 0.045, 0.006),
    ].reverse(),
  );
  if (g.hi) {
    for (const i of range(9)) g.box([-0.1 + i * 0.025, 0.052, -len * 0.6], [0.006, 0.026, len * 0.42]);
    g.m('sig_black').cyl([0, 0.045, -0.13], 0.04, 0.012, { seg: 12 });
    g.m('grey').cyl([0, 0.055, -0.13], 0.036, 0.055, { seg: 12, b: 0.008 });
  }
  g.at([0, -0.04, -len * 0.62], [-90, 0, 0], () => {
    g.m('grey').prismZ(rrect(0.24, len * 0.56, 0.02, 2), 0, 0.012);
    g.lamp(LAMP.LED | LAMP.STREET).panel([0, 0, -0.002], 0.21, len * 0.5);
  });
}

const snout = (g: Geo) => {
  const n = g.L(14, 8, 6);
  return (z: number, w: number, lo: number, hi: number): V3[] =>
    range(n).map((i): V3 => {
      const a = (i / n) * 2 * Math.PI,
        t = Math.sin(a);
      return [Math.cos(a) * w, t > 0 ? t * hi : t * lo, z];
    });
};

/** cobra head with a prismatic glass bowl. Slip-fitter at the origin, reaches out along -Z */
export function bowlHead(g: Geo) {
  const sec = snout(g);
  g.m('alu_dull').loft([
    sec(-0.7, 0.05, 0.02, 0.03),
    sec(-0.66, 0.13, 0.035, 0.07),
    sec(-0.45, 0.16, 0.04, 0.1),
    sec(-0.25, 0.13, 0.045, 0.1),
    sec(-0.1, 0.06, 0.045, 0.06),
    sec(0.02, 0.045, 0.04, 0.045),
  ]);
  g.at([0, -0.035, -0.46], 0, () =>
    g.lamp(LAMP.REFRACTOR | LAMP.STREET).lathe(
      [
        [0, -0.14],
        [0.06, -0.135],
        [0.105, -0.1],
        [0.128, -0.045],
        [0.132, 0],
      ],
      { crease: 80, seg: g.L(20, 12, 7), sz: 1.4 },
    ),
  );
}

/** slim cobra head with a flat lens, of the later decorative poles */
export function slimHead(g: Geo, fin: string, l = 0.66) {
  const sec = snout(g);
  g.m(fin).loft([
    sec(-l, 0.04, 0.012, 0.016),
    sec(-l * 0.94, 0.12, 0.02, 0.036),
    sec(-l * 0.6, 0.152, 0.024, 0.056),
    sec(-l * 0.3, 0.1, 0.026, 0.058),
    sec(-0.09, 0.045, 0.034, 0.042),
    sec(0.02, 0.038, 0.034, 0.038),
  ]);
  g.at([0, -0.026, -l * 0.64], [-90, 0, 0], () =>
    g.lamp(LAMP.REFRACTOR | LAMP.STREET).panel([0, 0, 0], 0.21, l * 0.46),
  );
}

/** the lamp of the old city: cast bell hood over a clear glass drop with the bulb showing, hangs from the origin */
export function teardrop(g: Geo) {
  const s = g.L(22, 12, 7),
    P: V2[] = [
      [0, -0.565],
      [0.05, -0.56],
      [0.098, -0.52],
      [0.132, -0.44],
      [0.152, -0.33],
      [0.158, -0.215],
    ];
  g.m('hood_grey').lathe(
    [
      [0.15, -0.222],
      [0.176, -0.222],
      [0.18, -0.205],
      [0.172, -0.165],
      [0.146, -0.105],
      [0.1, -0.06],
      [0.062, -0.035],
      [0.05, 0],
      [0.05, 0.05],
      [0.03, 0.062],
      [0, 0.064],
    ],
    { seg: s, crease: 38 },
  );
  if (!g.hi) return void g.lamp(LAMP.DROP | LAMP.STREET).lathe(P, { crease: 80, seg: s });
  g.m('globe').lathe(
    [
      [0, -0.2],
      [0.15, -0.222],
    ],
    { seg: s },
  );
  g.m('glass').lathe(P, { crease: 80, seg: s });
  g.lamp(LAMP.BULB | LAMP.STREET).cyl([0, -0.46, 0], 0.024, 0.17, { seg: 10, b: 0.01 });
  g.m('galv_old').cyl([0, -0.29, 0], 0.03, 0.08, { seg: 10 });
  for (const i of range(4))
    g.at([0, 0, 0], i * 90 + 45, () =>
      g.tube(
        P.map(([r, y]): V3 => [0, y - 0.004, -r - 0.006]),
        0.0028,
        { seg: 4, caps: false },
      ),
    );
  g.torus([0, -0.4, 0], 0.149, 0.0028, 'y', { ring: 24, seg: 4 });
}

/** S-curved bracket of the teardrop: dips a little, sweeps up and ends in a cast elbow with a spike. Returns the
 *  hanging point */
export function swanArm(
  g: Geo,
  y0: number,
  rise: number,
  reach: number,
  r: number,
  paint: () => void,
  far = 'galv',
): V3 {
  const tip: V3 = [0, y0 + rise, -reach],
    bend: V3 = [0, y0 + rise * 0.96, -reach * 0.8],
    n = g.L(16, 8, 4);
  const p = [
    ...bez([[0, y0, -r * 0.7], [0, y0 - 0.05, -reach * 0.3], [0, y0 + rise * 0.55, -reach * 0.52], bend], n),
    ...bez([bend, [0, y0 + rise * 1.13, -reach * 0.9], [0, y0 + rise * 1.12, -reach], tip], g.L(7, 4, 2)).slice(1),
  ];
  paint();
  g.tube(
    p,
    p.map((_, i) => 0.03 - (0.007 * i) / p.length),
    { seg: g.L(9, 6, 4) },
  );
  if (g.mid) {
    g.m('hood_grey').cyl([0, tip[1] - 0.02, -reach], 0.036, 0.1, { r1: 0.03, seg: 10 });
    band(g, y0 - 0.03, r, 0.06, 'galv_old');
    g.m('galv_old').box([0, y0, -r - 0.02], [0.08, 0.2, 0.06], 0.01);
  }
  if (g.hi) g.m('hood_grey').cyl([0, tip[1] + 0.07, -reach], 0.014, 0.12, { r1: 0.003, seg: 8 });
  const m = p[Math.round(n * 0.6)];
  g.line(p[0], m, 0.03, 0.03, far).line(m, p[n], 0.027, 0.027, far).line(p[n], tip, 0.025, 0.025, far);
  return tip;
}

/** Road light in the colour of the street's light source. By itself an LED of 14000 lm, two thirds of it straight down
 *  and the rest in a batwing along the street: 36 lx under the lamp, .015 scene units on asphalt. Old lamps throw
 *  rounder. p = lens position */
export function roadLight(g: Geo, p: V3, o: { cd?: number; radius?: number; wing?: number; outer?: number } = {}) {
  g.light({
    pos: p,
    dir: [0, -1, -0.06],
    side: [1, 0, 0],
    cd: o.cd ?? 2600,
    src: true,
    radius: o.radius ?? 36,
    inner: 1.02,
    outer: o.outer ?? 1.4,
    wing: o.wing ?? 1.6,
    size: 0.12,
    on: 'street',
  }).glint(p, [0, -1, 0], GLINT.STREET, 700);
}

/** throw of the bowl, of the acorn with its clear glass, and of flat lenses */
export const BOWL = { cd: 2800, radius: 36, wing: 1.35 } as const,
  TEAR = { cd: 1900, radius: 34, wing: 0.9, outer: 1.5 } as const,
  FLAT = { cd: 2700, radius: 36, wing: 1.3 } as const;

// ---- traffic signals
/** cut-away visor: long on top, open below, housing colour outside and black inside */
const visor = (g: Geo, r: number, len: number, fin: string) => {
  const n = g.L(16, 8, 5),
    f =
      (rr: number) =>
      (u: number, v: number): V3 => {
        const a = (-38 + 256 * u) * (Math.PI / 180),
          k = 0.5 + 0.5 * Math.sin(a);
        return [-Math.cos(a) * rr, Math.sin(a) * rr, -(1 - v) * len * (0.3 + 0.7 * k)];
      };
  g.m(fin).patch(n, 1, f(r), { uv: (u, v) => [u * r * 4.4, -v * len] });
  g.m('sig_black').patch(n, 1, (u, v) => f(r - 0.003)(1 - u, v));
};

/** plain: 300 mm red over 200 mm amber and green. big: three of 300 mm. arrow: a fourth one for left turns. tram: black
 *  column of four 200 mm */
export type HeadStyle = 'plain' | 'big' | 'arrow' | 'tram';

/** size of the section, lens colour (3 = arrow, -1 = blank) */
const SECT: Record<HeadStyle, [number, 0 | 1 | 2 | 3 | -1][]> = {
  plain: [
    [0.345, 0],
    [0.25, 1],
    [0.25, 2],
  ],
  big: [
    [0.345, 0],
    [0.345, 1],
    [0.345, 2],
  ],
  arrow: [
    [0.345, 0],
    [0.345, 1],
    [0.345, 2],
    [0.345, 3],
  ],
  tram: [
    [0.24, 0],
    [0.24, 1],
    [0.24, 2],
    [0.24, -1],
  ],
};

export const headHeight = (s: HeadStyle) => SECT[s].reduce((a, q) => a + q[0], 0);

/** signal head facing -Z with its lower edge at the origin. Head ids: 0 and 1 vehicles, 2 streetcars; the arrow of head
 *  n is id n + 4 */
export function signalHead(g: Geo, id: number, style: HeadStyle = 'plain', board = style !== 'tram') {
  const H = headHeight(style),
    body = style === 'tram' ? 'sig_black' : 'sig_yellow',
    seg = g.L(20, 12, 8);
  let y = H;
  if (board)
    g.at([0, H / 2, 0], 0, () => {
      // backboard with the brighter reflective border of the newer ones
      const w = 0.595,
        h = H + 0.25,
        o = rrect(w, h, 0.05, g.L(4, 2, 1));
      g.m('sig_retro').prismZ(o, 0, 0.004, { caps: 'b' });
      g.m('sig_yellow')
        .prismZ(o, 0.0038, 0.004, { caps: 't' })
        .prismZ(rrect(w - 0.15, h - 0.15, 0.01, 1), -0.0012, -0.0002, { caps: 'b' });
    });
  for (const [h, c] of SECT[style]) {
    const big = h > 0.3,
      R = big ? 0.15 : 0.1,
      zl = -0.0945;
    y -= h;
    const cy = y + h / 2;
    g.m(body).box([0, cy, 0.005], [h - 0.006, h - 0.006, 0.17], 0.018, g.hi ? '' : '+z');
    if (g.mid)
      g.at([0, cy, -0.081], 0, () => g.prismZ(rrect(h - 0.03, h - 0.03, 0.03, 3), -0.012, 0, { b: 0.005, caps: 'b' }));
    g.m('sig_black').at([0, cy, zl], [-90, 0, 0], () =>
      g.cyl([0, 0, 0], R + 0.008, 0.003, { seg: g.L(24, 14, 8), caps: 't', b: 0 }),
    );
    if (c === -1) g.m('void');
    else g.lens(c === 3 ? id + 4 : id, c);
    if (g.hi)
      g.patch(
        16,
        3,
        (u, v) => {
          const a = -u * 2 * Math.PI,
            r = R * (1 - v);
          return [Math.cos(a) * r, cy + Math.sin(a) * r, zl - 0.004 - 0.022 * (1 - (1 - v) ** 2)];
        },
        { closed: true, uv: (_u, _v, p) => [0.5 - (p[0] / R) * 0.5, 0.5 - ((p[1] - cy) / R) * 0.5] },
      );
    else
      g.plate(
        ngon(seg, R, 180 / seg).map(([a, b]): V2 => [a, b + cy]),
        zl - 0.005,
        0.001,
        'sig_black',
      );
    g.at([0, cy, zl], 0, () => visor(g, R + 0.012, big ? 0.27 : 0.19, body));
    if (g.hi) {
      g.m(body);
      for (const s of [-1, 1]) g.box([s * (h / 2), cy + h * 0.28, -0.07], [0.02, 0.05, 0.03], 0.004);
      g.box([0, cy, 0.098], [h * 0.7, h * 0.7, 0.02], 0.008);
    }
    if (c >= 0 && c < 3)
      g.glint(
        [0, cy, -0.12],
        [0, -0.05, -1],
        [GLINT.RED, GLINT.YELLOW, GLINT.GREEN][c] | (id << 4),
        big ? [365, 910, 475][c] : [165, 410, 215][c],
      );
  }
  if (g.mid) g.m(body).cyl([0, H, 0.01], 0.03, 0.05, { seg: 8 }).cyl([0, -0.03, 0.01], 0.03, 0.03, { seg: 8 });
  g.head(id, style === 'tram' ? 'tram' : 'car');
  if (style === 'arrow') g.head(id + 4, 'left');
}

/** walking-person and countdown head: yellow body, black doors and square visors, facing -Z, centre between the two
 *  sections */
export function pedHead(g: Geo, id: number) {
  const w = 0.335,
    V = 0.17;
  g.head(id, 'ped');
  for (const k of [0, 1] as const) {
    const y = k ? -w / 2 : w / 2;
    g.m('sig_yellow').box([0, y, 0.03], [w, w - 0.004, 0.18], 0.014);
    g.m('sig_black').box([0, y, -0.066], [w - 0.012, w - 0.014, 0.02], 0.006, '+z');
    g.ped(id, k).panel([0, y, -0.0775], w - 0.05, w - 0.05);
    if (!g.mid) continue;
    g.m('sig_black').box([0, y + w / 2 - 0.016, -0.076 - V / 2], [w - 0.02, 0.004, V]);
    for (const s of [-1, 1]) g.box([s * (w / 2 - 0.012), y + 0.035, -0.076 - V * 0.36], [0.004, w - 0.1, V * 0.72]);
  }
}

/** push button with its small sign, on the front of a pole of radius r */
export function pushButton(g: Geo, r: number, a: number) {
  if (g.mid)
    g.at([0, 1.05, 0], a, () => {
      g.m('sig_yellow').rbox([0, -0.12, -r - 0.045], [0.13, 0.28, 0.08], 0.025, 0.008);
      g.m('stainless').at([0, -0.03, -r - 0.086], [-90, 0, 0], () =>
        g.cyl([0, 0, 0], 0.026, 0.012, { seg: 12, b: 0.004 }),
      );
      g.art('push').panel([0, 0.09, -r - 0.0857], 0.09, 0.08);
      g.art('pushsign').panel([0, 0.33, -r - 0.012], 0.127, 0.197, { back: 'alu' });
    });
}

// ---- signs
/** rectangular traffic sign, front toward -Z, rounded corners, centre at c */
export function sign(
  g: Geo,
  art: string,
  c: V3,
  w: number,
  h: number,
  o: { variants?: boolean; back?: string; r?: number } = {},
) {
  g.at(c, 0, () => {
    o.variants ? g.artv(art) : g.art(art);
    g.plate(rrect(w, h, o.r ?? 0.04, g.L(4, 2, 1)), 0, 0.003, o.back ?? 'alu');
    g.bolt([0, h * 0.38, -0.001], [0, 0, -1], 0.007, 0.004).bolt([0, -h * 0.38, -0.001], [0, 0, -1], 0.007, 0.004);
  });
}

/** square sign post of perforated galvanised tube, set straight into the sidewalk */
export const signPost = (g: Geo, h: number, r = 0.0225) => {
  g.m('galv_perf').box([0, h / 2 - 0.05, 0], [r * 2, h + 0.1, r * 2], 0, '-y');
  if (g.hi) g.m('galv_old').box([0, 0.1, 0], [r * 2 + 0.012, 0.3, r * 2 + 0.012], 0.003, '-y');
  g.line([0, 0, 0], [0, h, 0], r);
};

/** current street-name sign: arched plate with a raised blue band through it, house number below and the neighbourhood
 *  above. Leaves the post at the origin along +X, both faces alike. The plate is white or bare metal by axis 6, or
 *  always white for use inside another when() */
export function nameSign(g: Geo, slot: 0 | 1, y: number, small = false, white = false) {
  const [W, He, Hc, b0, b1] = small ? [0.762, 0.307, 0.37, 0.065, 0.238] : [0.965, 0.377, 0.455, 0.076, 0.294],
    n = g.L(12, 6, 2),
    hb = b1 - b0,
    T = 0.028;
  const outline: V2[] = [
    [W / 2, 0],
    ...range(n + 1).map((i): V2 => {
      const t = 1 - (2 * i) / n;
      return [(t * W) / 2, He + (Hc - He) * (1 - t * t)];
    }),
    [-W / 2, 0],
  ];
  const both = (f: () => void) => {
    for (const a of [0, 180]) g.at([0, 0, 0], a, f);
  };
  const plate = (fin: string) => {
    g.m(fin).prismZ(outline, -0.0015, 0.0015);
    both(() => {
      g.text(2, fin).panel([0, (b1 + He + 0.012) / 2, -0.0019], W * 0.62, He - b1 - 0.006);
      g.artv('hnum', fin).panel([0, b0 / 2 + 0.002, -0.0019], 0.13, b0 * 0.84);
    });
  };
  g.at([W / 2 + 0.075, y, 0], 0, () => {
    if (white) plate('white');
    else {
      g.when(6, 0b0011, () => plate('white'));
      g.when(6, 0b1100, () => plate('sign_silver'));
    }
    g.m('sign_blue').box([0, (b0 + b1) / 2, 0], [W + 0.008, hb, T], 0, '-z+z');
    both(() => g.text(slot).panel([0, (b0 + b1) / 2, -T / 2], W + 0.008, hb));
    if (g.mid) {
      g.m('sign_blue').box([0, b0 - 0.004, 0], [W + 0.008, 0.009, T + 0.012]);
      g.m('alu');
      for (const s of [-1, 1]) g.box([s * (W / 2 + 0.006), (b0 + b1) / 2, 0], [0.004, hb + 0.004, T + 0.004]);
    }
  });
  g.m('sign_blue').box([0.055, y + (b0 + b1) / 2, 0], [0.07, hb * 0.5, 0.024], 0.004);
  if (g.mid)
    for (const k of [-1, 1]) g.m('alu_dull').box([0, y + (b0 + b1) / 2 + k * hb * 0.3, 0], [0.062, 0.03, 0.062], 0.004);
}

/** flat blue plate with a white border as it hangs on signal arms, bare metal behind */
export const armSign = (g: Geo, slot: number, w: number, h: number) =>
  g.text(slot, 'sign_blue', TEXT_STYLE.BORDER).plate(rrect(w, h, 0.02, g.L(3, 1, 1)), 0, 0.003, 'alu');

export { arc, fillet, mix, ngon, range, rrect };
