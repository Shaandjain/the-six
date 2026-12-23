/** Style library: from a building record to everything the shaders need to know about its looks.
 *  Numbers come from docs/research/facades.md (section numbers in brackets); letters like B2 or S10 are the names of
 *  its palette (4.1). Neighbours differ, rows match: random draws come from two streams, `a` shared by houses that were
 *  built together and `b` for this building alone. One entry in CLASSES per class of data/building_classes.json. */
import table from '../../../data/building_classes.json';
import { hash2, pick, rng, weighted } from '../../core/rng';
import { MAT } from '../../materials/table';
import { USES, type Use } from '../../render/hours';
import { BuildingLayout } from '../../render/structs';
import { FacadeXLayout, FAMILY, FLAG, GUARD, INSIDE, ROOF, SASH, SKIN, type Family, type Skin } from './model';
import type { Plan } from './layout';

export type RGB = [number, number, number];
type R = () => number;

export interface Style {
  family: Family;
  /** nominal bay width m */
  W: number;
  /** window: share of bay width, of storey height, sill height share, depth of the glass behind the wall m */
  winW: number;
  winH: number;
  sill: number;
  reveal: number;
  /** wall = what a camera sees from 20 m: bricks, joints and soot together */
  parapet: number;
  wall: RGB;
  skin: Skin;
  base: Skin;
  /** scanned material whose grain the stone skins borrow */
  stone: string;
  /** painted wood and metal: cornices, brackets, bargeboards */
  trim: RGB;
  /** sills, lintels, belts; rock = split face */
  dress: RGB;
  rock: boolean;
  /** flank and rear walls */
  side: RGB;
  sideSkin: Skin;
  /** second wall colour: spandrels, arches, balcony fronts */
  accent: RGB;
  accentRough: number;
  /** glass: transmitted tint, reflectance 0..1 -> F0 .04...30 */
  glass: RGB;
  refl: number;
  frame: RGB;
  frameW: number;
  roof: RGB;
  roofType: number;
  /** trims stand proud, cornice projection, mullion or pier depth, pier width */
  proj: number;
  cornice: number;
  depth: number;
  pierW: number;
  /** arch rise / half width, sill and lintel height, overhang of both */
  arch: number;
  sillH: number;
  lintelH: number;
  over: number;
  /** panes across and up, bar width, SASH type; pane tilt, bow, roller-wave slopes; dirt 0..1 */
  nx: number;
  ny: number;
  bar: number;
  sash: number;
  tilt: number;
  bow: number;
  wave: number;
  dirt: number;
  /** INSIDE type, share of windows with a covering, radiance of a white wall in a lit room, depth of the rooms, which
   *  row of render/hours.ts switches the lamps, how this building differs from that average */
  inside: number;
  blinds: number;
  lamp: number;
  roomD: number;
  use: Use;
  lit: number;
  balcony: number;
  guard: number;
  pattern: number;
  /** thickness of the slab edge one sees */
  slab: number;
  every: number;
  stack: number;
  podium: number;
  flags: number;
}

/** What the library reads of a building; fields as in buildings.pack. */
export interface BuildingRec {
  cls: string;
  H: number;
  eave: number;
  levels: number;
  era: number;
  /** wall hint name */
  hint: string;
  plinth: number;
  gf: number;
  fh: number;
  seed: number;
  /** equal for houses built together */
  row: number;
  storefronts?: boolean;
  balconies?: boolean;
  main?: boolean;
}

// ---- walls (4.1): albedo of the whole wall and how far its luminance ranges between buildings of the kind
interface Wall {
  c: RGB;
  lo: number;
  hi: number;
  skin: Skin;
  stone: string;
}

const wall = (skin: Skin, stone: string, c: RGB, lo: number, hi: number): Wall => ({ c, lo, hi, skin, stone });

const WALL = {
  B1: wall('brick', 'brick_red', [0.392, 0.178, 0.097], 0.17, 0.24),
  B2: wall('brick', 'brick_red', [0.291, 0.102, 0.073], 0.1, 0.19),
  B3: wall('brick', 'brick_red', [0.278, 0.119, 0.075], 0.12, 0.17),
  B4: wall('brick', 'brick_red', [0.265, 0.148, 0.105], 0.12, 0.2),
  B5: wall('brick', 'brick_buff', [0.485, 0.297, 0.172], 0.28, 0.35),
  B6: wall('brick', 'brick_buff', [0.3, 0.195, 0.12], 0.15, 0.25),
  B7: wall('brick', 'brick_red', [0.441, 0.155, 0.063], 0.19, 0.23),
  B8: wall('brick', 'brick_dark', [0.209, 0.103, 0.056], 0.09, 0.14),
  B9: wall('brick', 'brick_buff', [0.415, 0.366, 0.308], 0.33, 0.41),
  B10: wall('brick', 'brick_dark', [0.055, 0.047, 0.043], 0.035, 0.08),
  P1: wall('brickPainted', 'brick_painted', [0.64, 0.6, 0.48], 0.5, 0.65),
  P2: wall('brickPainted', 'brick_painted', [0.7, 0.69, 0.66], 0.55, 0.78),
  P3: wall('brickPainted', 'brick_painted', [0.026, 0.026, 0.028], 0.02, 0.03),
  P4: wall('brickPainted', 'brick_painted', [0.346, 0.069, 0.03], 0.1, 0.15),
  P5: wall('brickPainted', 'brick_painted', [0.42, 0.05, 0.04], 0.1, 0.25),
  P6: wall('brickPainted', 'brick_painted', [0.065, 0.372, 0.384], 0.25, 0.32),
  P7: wall('brickPainted', 'brick_painted', [0.13, 0.17, 0.205], 0.12, 0.22),
  ochre: wall('brickPainted', 'brick_painted', [0.5, 0.33, 0.1], 0.25, 0.4),
  P10: wall('stucco', 'stucco', [0.42, 0.385, 0.32], 0.3, 0.5),
  clay: wall('stucco', 'stucco', [0.42, 0.27, 0.17], 0.2, 0.35),
  white: wall('clapboard', 'wood_painted', [0.66, 0.64, 0.6], 0.5, 0.7),
  cream: wall('clapboard', 'wood_painted', [0.58, 0.52, 0.38], 0.4, 0.58),
  slate: wall('clapboard', 'wood_painted', [0.17, 0.215, 0.245], 0.12, 0.28),
  teal: wall('clapboard', 'wood_painted', [0.08, 0.26, 0.26], 0.14, 0.3),
  cedar: wall('clapboard', 'wood', [0.26, 0.155, 0.085], 0.1, 0.24),
  S1: wall('ashlar', 'limestone', [0.56, 0.515, 0.425], 0.44, 0.58),
  S2: wall('ashlar', 'limestone', [0.47, 0.42, 0.335], 0.36, 0.48),
  S5: wall('rubble', 'limestone', [0.27, 0.235, 0.185], 0.18, 0.3),
  S6: wall('rubble', 'limestone', [0.25, 0.13, 0.09], 0.12, 0.2),
  S7: wall('stonePanel', 'granite', [0.19, 0.072, 0.056], 0.07, 0.12),
  S8: wall('stonePanel', 'granite', [0.27, 0.265, 0.26], 0.2, 0.33),
  S9: wall('stonePanel', 'granite', [0.03, 0.03, 0.033], 0.02, 0.05),
  S10: wall('precast', 'precast', [0.46, 0.45, 0.38], 0.38, 0.5),
  S11: wall('precast', 'precast', [0.62, 0.62, 0.6], 0.5, 0.7),
  S12: wall('precast', 'precast', [0.215, 0.16, 0.115], 0.13, 0.22),
  S13: wall('concrete', 'concrete', [0.394, 0.351, 0.277], 0.28, 0.4),
  S15: wall('concrete', 'concrete', [0.36, 0.325, 0.27], 0.26, 0.38),
  S16: wall('block', 'concrete', [0.361, 0.307, 0.233], 0.2, 0.35),
  M1: wall('metalPanel', 'metal_dark', [0.065, 0.067, 0.072], 0.05, 0.12),
  M3: wall('metalPanel', 'metal_panel', [0.55, 0.535, 0.56], 0.45, 0.6),
  M4: wall('metalPanel', 'metal_panel', [0.72, 0.72, 0.71], 0.62, 0.76),
  M9: wall('corrugated', 'metal_panel', [0.52, 0.52, 0.5], 0.3, 0.6),
} satisfies Record<string, Wall>;

type W = keyof typeof WALL;
type Mix = readonly (readonly [W, number])[];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const range = (r: R, a: number, b: number) => a + (b - a) * r();
const chance = (r: R, p: number) => r() < p;
const when = (c: boolean, f: number) => (c ? f : 0);
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

const blend = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** the same paint from another tin: k = spread of the level, a tenth of that in hue */
const vary = (c: RGB, r: R, k = 0.12): RGB => {
  const t = 1 + (r() - 0.5) * 2 * k,
    h = () => 1 + (r() - 0.5) * 0.08;
  return [c[0] * t * h(), c[1] * t, c[2] * t * h()];
};

const tone = (w: Wall, r: R): RGB =>
  mul([w.c[0] * range(r, 0.95, 1.05), w.c[1], w.c[2] * range(r, 0.95, 1.05)], range(r, w.lo, w.hi) / lum(w.c));

const S4: RGB = [0.531, 0.456, 0.404],
  M5: RGB = [0.56, 0.56, 0.555],
  M6: RGB = [0.1, 0.07, 0.045],
  M2: RGB = [0.022, 0.022, 0.024],
  WHITE: RGB = [0.7, 0.69, 0.66],
  CREAM: RGB = [0.62, 0.57, 0.44],
  BLACK: RGB = [0.026, 0.026, 0.028],
  GREEN: RGB = [0.02, 0.05, 0.035],
  WINE: RGB = [0.175, 0.039, 0.04],
  BROWN: RGB = [0.1, 0.055, 0.033],
  GREY: RGB = [0.2, 0.205, 0.21];

const TRIM = (r: R): RGB =>
  vary(
    weighted(r, [
      [CREAM, 3],
      [WHITE, 2.6],
      [BLACK, 1.4],
      [GREEN, 1.3],
      [WINE, 1],
      [BROWN, 0.8],
      [GREY, 0.7],
    ] as const),
    r,
    0.15,
  );

const FRAME = (r: R): RGB =>
  vary(
    weighted(r, [
      [WHITE, 55],
      [CREAM, 15],
      [BLACK, 10],
      [BROWN, 10],
      [GREEN, 5],
      [GREY, 5],
    ] as const),
    r,
    0.12,
  );

const ALU = (r: R): RGB =>
  vary(
    weighted(r, [
      [M5, 45],
      [WALL.M1.c, 35],
      [WALL.M4.c, 10],
      [M6, 10],
    ] as const),
    r,
    0.15,
  );

const SHINGLES = (r: R): RGB =>
  vary(
    weighted(r, [
      [[0.06, 0.06, 0.062], 75],
      [[0.095, 0.075, 0.06], 15],
      [[0.05, 0.075, 0.06], 6],
    ] as [RGB, number][]),
    r,
    0.3,
  );

/** (5.1) transmitted tint and reflectance */
const GLASS = {
  old: [[0.88, 0.9, 0.88], 0.15],
  clear: [[0.79, 0.82, 0.79], 0.3],
  shop: [[0.9, 0.91, 0.9], 0.15],
  lowE: [[0.66, 0.71, 0.68], 0.3],
  green: [[0.54, 0.63, 0.59], 0.42],
  blue: [[0.36, 0.49, 0.55], 0.54],
  neutral: [[0.38, 0.43, 0.44], 0.38],
  bronze: [[0.5, 0.41, 0.3], 0.14],
  grey: [[0.34, 0.35, 0.36], 0.16],
  mirror: [[0.15, 0.19, 0.21], 1],
} satisfies Record<string, [RGB, number]>;

const pane = (k: keyof typeof GLASS, r: R): Pick<Style, 'glass' | 'refl'> => ({
  glass: vary(GLASS[k][0] as RGB, r, 0.06),
  refl: Math.min(1, (GLASS[k][1] as number) * range(r, 0.88, 1.12)),
});

/** (5.2) slopes in rad; a negative wave is the ripple of tempered glass, a positive one the waviness of old cylinder
 *  glass */
const FLAT = {
  unitised: { tilt: 0.0025, bow: 0.003, wave: -0.002 },
  window: { tilt: 0.003, bow: 0.003, wave: -0.0015 },
  sixties: { tilt: 0.007, bow: 0.004, wave: -0.003 },
  mirror: { tilt: 0.005, bow: 0.004, wave: -0.002 },
  sash: { tilt: 0.003, bow: 0.003, wave: 0 },
};

const BASE: Style = {
  family: 'retail',
  W: 1.75,
  winW: 0.56,
  winH: 0.6,
  sill: 0.24,
  reveal: 0.12,
  parapet: 0.8,
  wall: WALL.B3.c,
  skin: 'brick',
  base: 'brick',
  stone: 'limestone',
  trim: CREAM,
  dress: S4,
  rock: false,
  side: WALL.B3.c,
  sideSkin: 'brick',
  accent: WALL.B5.c,
  accentRough: 0.85,
  glass: [0.79, 0.82, 0.79],
  refl: 0.3,
  frame: WHITE,
  frameW: 0.08,
  roof: [0.1, 0.1, 0.095],
  roofType: ROOF.tar,
  proj: 0.06,
  cornice: 0.32,
  depth: 0.1,
  pierW: 0.36,
  arch: 0.3,
  sillH: 0.15,
  lintelH: 0.3,
  over: 0.17,
  nx: 1,
  ny: 2,
  bar: 0.045,
  sash: SASH.hung,
  ...FLAT.sash,
  dirt: 0.75,
  inside: INSIDE.home,
  blinds: 0.75,
  lamp: 0.4,
  roomD: 4.2,
  use: 'flat',
  lit: 1,
  balcony: 0,
  guard: GUARD.glass,
  pattern: 0,
  slab: 0.2,
  every: 0,
  stack: 0,
  podium: 0,
  flags: 0,
};

type Make = (a: R, b: R, q: BuildingRec) => Partial<Style>;

/** Which walls answer to a hint of the city data, by era: brick went from soft reds over brown to orange and grey. */
function hinted(hint: string, era: number): Mix | null {
  const old = era < 4;
  switch (hint) {
    case 'red_brick':
      return era < 2
        ? [
            ['B2', 4],
            ['B3', 3],
            ['B1', 3],
          ]
        : era < 4
          ? [
              ['B4', 4],
              ['B3', 4],
              ['B2', 2],
            ]
          : era < 6
            ? [
                ['B7', 5],
                ['B3', 3],
                ['B8', 2],
              ]
            : [
                ['B2', 4],
                ['B3', 4],
                ['B7', 2],
              ];
    case 'buff_brick':
      return old
        ? [
            ['B5', 5],
            ['B6', 5],
          ]
        : [
            ['B9', 6],
            ['B5', 4],
          ];
    case 'dark_brick':
      return old
        ? [
            ['B8', 6],
            ['B3', 3],
            ['B10', 1],
          ]
        : era < 7
          ? [
              ['B8', 7],
              ['B10', 3],
            ]
          : [
              ['B10', 8],
              ['B8', 2],
            ];
    case 'painted_brick':
      return PAINTED;
    case 'limestone':
    case 'terracotta':
      return [
        ['S1', 1],
        ['S2', 1],
      ];
    case 'sandstone':
      return [
        ['S5', 1],
        ['S6', 1],
      ];
    case 'granite':
      return [
        ['S8', 5],
        ['S7', 4],
        ['S9', 1],
      ];
    case 'precast':
      return [
        ['S10', 4],
        ['S11', 3],
        ['S12', 3],
      ];
    case 'concrete':
      return [
        ['S13', 6],
        ['S15', 4],
      ];
    case 'stucco':
      return [
        ['P10', 7],
        ['clay', 1.5],
      ];
    case 'siding':
      return [
        ['white', 3],
        ['cream', 2],
        ['slate', 2.5],
        ['teal', 0.5],
      ];
    case 'wood':
      return [['cedar', 1]];
    case 'metal_panel':
      return [
        ['M3', 5],
        ['M4', 4],
      ];
    case 'dark_metal':
      return [['M1', 1]];
    default:
      return null;
  }
}

const PAINTED: Mix = [
  ['P1', 7],
  ['P3', 6],
  ['P7', 4],
  ['P2', 4],
  ['P4', 2],
  ['P5', 1],
  ['P6', 1],
  ['ochre', 1],
];

type Clad = Pick<Style, 'wall' | 'skin' | 'base' | 'stone' | 'side' | 'sideSkin' | 'dress'> & {
  id: W;
  bare: boolean;
  light: boolean;
};

/** Front and side of a building. `any` = the families' own colour draw (end of 4.1); r decides, so a row that shares r
 *  shares its brick. Behind an old front stands darker common brick; painted fronts mostly stop at the corner, some
 *  sides were stuccoed or sided later. */
function clad(q: BuildingRec, any: Mix, r: R, b: R, twoFaced = q.era < 4): Clad {
  const id = weighted(r, (hinted(q.hint, q.era) ?? any) as [W, number][]),
    w: Wall = WALL[id],
    c = tone(w, r),
    bare = w.skin === 'brick',
    soft = w.skin === 'stucco' || w.skin === 'clapboard';
  let side = c,
    sideSkin: Skin = w.skin;
  if (twoFaced && (bare || w.skin === 'brickPainted')) {
    const t = b(),
      common = blend(
        tone(
          weighted(b, [
            [WALL.B3, 6],
            [WALL.B2, 2],
            [WALL.B8, 2],
          ] as const),
          b,
        ),
        [0.14, 0.12, 0.1],
        0.25,
      );
    if (t < 0.12) {
      side = tone(WALL.P10, b);
      sideSkin = 'stucco';
    } else if (t < 0.18) {
      side = tone(b() < 0.5 ? WALL.white : WALL.slate, b);
      sideSkin = 'clapboard';
    } else if (bare || t < 0.78) {
      side = mul(common, range(b, 0.75, 1));
      sideSkin = 'brick';
    }
  }
  return {
    id,
    bare,
    light: lum(c) > 0.24,
    wall: c,
    skin: w.skin,
    base: w.skin,
    stone: w.stone,
    side,
    sideSkin,
    dress: bare || w.skin === 'brickPainted' || soft ? tone({ ...WALL.S2, c: S4, lo: 0.36, hi: 0.5 }, b) : mul(c, 1.08),
  };
}

/** the part of Clad that a style takes over */
const put = ({ wall, skin, base, stone, side, sideSkin, dress }: Clad) => ({
  wall,
  skin,
  base,
  stone,
  side,
  sideSkin,
  dress,
});

const buffOrRed = (c: Clad, r: R): RGB => tone(c.light ? WALL.B2 : WALL.B5, r);

const ROW: Mix = [
  ['B3', 20],
  ['B2', 14],
  ['B1', 12],
  ['B4', 8],
  ['B5', 7],
  ['B6', 5],
];

const shopRow: Make = (a, b, q) => {
  // the row shares its brick; a third of the owners painted or stuccoed theirs since
  const own = q.hint === 'any' ? b() : 0,
    c = own > 0.66 ? clad(q, own > 0.92 ? [['P10', 1]] : PAINTED, b, b) : clad(q, ROW, a, b),
    plain = q.era >= 3 ? chance(a, 0.7) : q.era === 2 && chance(a, 0.35),
    two = !plain && c.bare && chance(a, 0.4),
    crown = a(),
    pair = plain || (q.era === 2 && chance(a, 0.7)) || chance(a, 0.15);
  const trim = TRIM(b),
    same = !c.bare && chance(b, 0.4);
  return {
    ...put(c),
    family: 'retail',
    W: pair ? range(a, 2.4, 3) : range(a, 1.55, 1.95),
    winW: pair ? range(a, 0.52, 0.6) : range(a, 0.5, 0.57),
    winH: plain || pair ? range(a, 0.42, 0.5) : range(a, 0.57, 0.63),
    sill: plain || pair ? 0.27 : range(a, 0.18, 0.22),
    accent: two ? buffOrRed(c, a) : c.wall,
    trim,
    dress: same ? c.wall : c.dress,
    rock: q.era === 2 || chance(a, 0.4),
    frame: FRAME(b),
    parapet: plain ? range(a, 0.7, 1) : range(a, 0.85, 1.3),
    cornice: plain ? 0.07 : range(a, 0.3, 0.55),
    arch: range(a, 0.12, 0.34),
    lintelH: pair && !plain ? 0.31 : 0.27,
    over: 0.17,
    nx: pair ? 2 : 1,
    ny: chance(b, 0.8) ? 2 : 1,
    flags:
      (plain ? 0 : crown < 0.42 ? FLAG.corbel : crown < 0.86 ? FLAG.bracket : 0) |
      (plain || pair
        ? FLAG.roughLintel
        : chance(a, 0.45)
          ? FLAG.archUpper
          : chance(a, 0.4)
            ? FLAG.archTop
            : FLAG.roughLintel) |
      when(two, FLAG.contrastArch) |
      when(!plain && chance(a, 0.5), FLAG.piers) |
      when(chance(a, 0.35), FLAG.bands) |
      when(!plain && !pair && chance(a, 0.2), FLAG.hood) |
      when(chance(b, 0.3), FLAG.graffiti) |
      when(q.era < 4, FLAG.oldGlass),
  };
};

const tower = (o: Partial<Style>): Partial<Style> => ({
  family: 'curtain',
  W: 1.5,
  winW: 1,
  winH: 0.7,
  sill: 0.06,
  reveal: 0,
  parapet: 1,
  skin: 'metalPanel',
  base: 'metalPanel',
  sideSkin: 'metalPanel',
  stone: 'granite',
  frameW: 0.065,
  depth: 0.06,
  ...FLAT.unitised,
  dirt: 0.1,
  inside: INSIDE.office,
  blinds: 0.6,
  lamp: 1.1,
  roomD: 9,
  use: 'officeNew',
  nx: 1,
  ny: 1,
  sash: SASH.fixed,
  roofType: ROOF.gravel,
  roof: [0.3, 0.28, 0.25],
  ...o,
});

const office = (o: Partial<Style>): Partial<Style> => ({
  family: 'office',
  W: 2.8,
  winW: 0.6,
  winH: 0.48,
  sill: 0.23,
  reveal: 0.22,
  parapet: 1.1,
  frame: GREY,
  frameW: 0.055,
  nx: 1,
  ny: 1,
  sash: SASH.fixed,
  ...FLAT.sixties,
  dirt: 0.5,
  inside: INSIDE.office,
  blinds: 0.2,
  lamp: 1.05,
  roomD: 8,
  use: 'officeOld',
  sillH: 0,
  lintelH: 0,
  cornice: 0,
  roofType: ROOF.gravel,
  roof: [0.3, 0.28, 0.25],
  ...o,
});

const condo = (o: Partial<Style>): Partial<Style> => ({
  family: 'condo',
  W: 1.15,
  winW: 0.96,
  winH: 0.84,
  sill: 0.04,
  reveal: 0.04,
  parapet: 1.2,
  skin: 'metalPanel',
  base: 'stonePanel',
  stone: 'granite',
  frameW: 0.09,
  ...FLAT.window,
  dirt: 0.2,
  inside: INSIDE.home,
  blinds: 0.9,
  lamp: 0.42,
  roomD: 6,
  use: 'condo',
  nx: 1,
  ny: 1,
  sash: SASH.casement,
  balcony: 1.6,
  slab: 0.22,
  stack: 6,
  cornice: 0,
  sillH: 0,
  lintelH: 0,
  depth: 0.05,
  roofType: ROOF.gravel,
  roof: [0.3, 0.29, 0.27],
  ...o,
});

const house = (o: Partial<Style>, b: R, q: BuildingRec): Partial<Style> => ({
  family: 'house',
  W: 1.95,
  winW: 0.5,
  winH: 0.58,
  sill: 0.21,
  parapet: 0,
  cornice: 0.12,
  frame: FRAME(b),
  trim: TRIM(b),
  roof: SHINGLES(b),
  roofType: chance(b, 0.06) ? ROOF.metal : ROOF.shingle,
  blinds: 0.85,
  lamp: 0.38,
  use: 'house',
  roomD: 4,
  ...o,
  flags: (o.flags ?? 0) | when(q.era < 4, FLAG.oldGlass),
});

const inset = { sillH: 0, lintelH: 0 };

export const CLASSES: Record<string, Make> = {
  glass_office: (_, b, q) => {
    // F02: thin caps, spandrels of the same glass a little darker, mirror only in the 1970s and 80s
    const old = q.era <= 5,
      mirror = old && chance(b, 0.33),
      g = pane(
        mirror
          ? 'mirror'
          : old
            ? pick(b, ['bronze', 'grey', 'grey'] as const)
            : weighted(b, [
                ['blue', 5],
                ['neutral', 3.5],
                ['lowE', 1.5],
              ] as const),
        b,
      ),
      kind = weighted(b, [
        ['flush', 4],
        ['caps', 4.5],
        ['fins', old ? 0 : 1.5],
      ] as const);
    return tower({
      ...g,
      ...(mirror ? FLAT.mirror : old ? FLAT.sixties : FLAT.unitised),
      accent: mirror
        ? mul(g.glass, 0.5)
        : vary(
            weighted(b, [
              [[0.065, 0.067, 0.072], 4],
              [[0.1, 0.13, 0.15], 4],
              [[0.3, 0.32, 0.33], 2],
            ] as [RGB, number][]),
            b,
            0.2,
          ),
      accentRough: 0.06,
      frame: kind === 'fins' ? vary(pick(b, [WHITE, M5, WALL.M1.c]), b) : ALU(b),
      frameW: kind === 'flush' ? 0.045 : 0.065,
      W: range(b, 1.4, 1.6),
      winH: old ? 0.58 : range(b, 0.66, 0.76),
      sill: old ? 0.19 : 0.04,
      depth: { flush: 0.012, caps: range(b, 0.03, 0.08), fins: range(b, 0.2, 0.4) }[kind],
      use: old ? 'officeOld' : 'officeNew',
      lamp: range(b, 0.95, 1.25),
      flags:
        when(kind === 'fins', FLAG.fins) |
        when(!old && q.H > 90 && chance(b, 0.4), FLAG.crown) |
        when(q.H > 70 && chance(b, 0.4), FLAG.louvre),
    });
  },
  // F03: I-beams that close up into solid black along the street, satin paint
  black_steel: (_, b, q) =>
    tower({
      ...pane('bronze', b),
      ...FLAT.sixties,
      accent: M2,
      accentRough: 0.38,
      frame: M2,
      W: 1.5,
      winH: 0.69,
      sill: 0.08,
      depth: 0.18,
      frameW: 0.12,
      use: 'officeOld',
      blinds: 0.25,
      lamp: range(b, 1, 1.25),
      every: chance(b, 0.5) ? 4 : 0,
      flags: when(q.H > 60, FLAG.louvre),
    }),
  precast_office: (_, b, q) => {
    const c = clad(
        q,
        [
          ['S10', 30],
          ['S11', 20],
          ['S12', 15],
          ['S8', 15],
          ['S1', 10],
          ['S7', 5],
          ['B8', 5],
        ],
        b,
        b,
      ),
      kind = weighted(b, [
        ['ribbon', 4],
        ['piers', 3],
        ['punched', 3],
      ] as const),
      g = pane(
        weighted(b, [
          ['bronze', 4],
          ['grey', 4],
          ['mirror', q.era === 5 ? 2 : 0],
          ['neutral', 1],
        ] as const),
        b,
      );
    const o = {
      ...put(c),
      ...g,
      accent: chance(b, 0.5) ? c.wall : vary(pick(b, [[0.39, 0.29, 0.16], M2, M6, [0.1, 0.13, 0.15]] as RGB[]), b),
      accentRough: 0.45,
      frame: vary(pick(b, [M5, M6, WALL.M1.c, M2]), b),
      trim: c.wall,
    };
    return office(
      kind === 'ribbon'
        ? {
            ...o,
            W: 1.5,
            winW: 1,
            winH: range(b, 0.42, 0.52),
            sill: 0.24,
            reveal: range(b, 0.08, 0.35),
            depth: 0.05,
            flags: FLAG.ribbon,
          }
        : kind === 'piers'
          ? {
              ...o,
              W: range(b, 1.6, 3),
              winW: 0.6,
              winH: 0.46,
              sill: 0.23,
              reveal: 0.42,
              depth: 0.32,
              proj: 0.3,
              flags: FLAG.piers,
            }
          : {
              ...o,
              W: range(b, 2.4, 3.4),
              winW: range(b, 0.55, 0.66),
              winH: range(b, 0.46, 0.54),
              sill: 0.22,
              reveal: range(b, 0.2, 0.5),
            },
    );
  },
  limestone_bank: (_, b, q) => {
    const c = clad(
        q,
        [
          ['S1', 45],
          ['S2', 35],
          ['S8', 10],
          ['B9', 10],
        ],
        b,
        b,
        true,
      ),
      brick = c.bare;
    return office({
      ...put(c),
      family: 'civic',
      base: brick ? 'ashlar' : c.skin,
      ...(brick ? {} : { side: chance(b, 0.6) ? mul(tone(WALL.B9, b), 0.8) : c.side, sideSkin: 'brick' as Skin }),
      ...pane('old', b),
      ...FLAT.sash,
      accent: tone(WALL.S1, b),
      W: range(b, 2.7, 3.1),
      winW: range(b, 0.42, 0.5),
      winH: 0.56,
      sill: 0.22,
      reveal: 0.36,
      parapet: 1.5,
      cornice: range(b, 0.5, 1),
      trim: brick ? tone(WALL.S1, b) : mul(c.wall, 1.04),
      dress: brick ? tone(WALL.S1, b) : mul(c.wall, 1.06),
      frame: vary(pick(b, [M6, BLACK, GREEN]), b),
      nx: 2,
      ny: 6,
      sash: SASH.grid,
      bar: 0.035,
      sillH: 0.18,
      lintelH: 0.32,
      over: 0.08,
      arch: 1,
      dirt: 0.55,
      blinds: 0.35,
      flags: FLAG.bracket | FLAG.bands | FLAG.keystone | FLAG.archGround | when(chance(b, 0.4), FLAG.piers),
    });
  },
  warehouse: (_, b, q) => {
    const c = clad(
        q,
        [
          ['B3', 30],
          ['B2', 25],
          ['B1', 15],
          ['B4', 10],
          ['B5', 5],
          ['B6', 5],
          ['P2', 6],
          ['P4', 4],
        ],
        b,
        b,
        false,
      ),
      piers = chance(b, 0.6),
      frame = q.era >= 3 || (q.levels > 5 && chance(b, 0.6));
    return {
      ...put(c),
      family: 'warehouse',
      base: frame || chance(b, 0.2) ? 'ashlar' : c.skin,
      accent: tone(WALL.S2, b),
      W: frame ? range(b, 4.4, 5.4) : range(b, 3, 3.7),
      winW: frame ? 0.76 : range(b, 0.58, 0.68),
      winH: frame ? 0.6 : range(b, 0.58, 0.66),
      sill: 0.21,
      reveal: 0.2,
      parapet: range(b, 0.8, 1.2),
      cornice: 0.14,
      trim: vary(pick(b, [GREY, BLACK, S4]), b),
      rock: chance(b, 0.6),
      frame: vary(
        weighted(b, [
          [BLACK, 45],
          [GREEN, 25],
          [CREAM, 20],
          [BROWN, 10],
        ] as const),
        b,
      ),
      nx: frame ? 6 : pick(b, [4, 5]),
      ny: pick(b, [5, 6]),
      bar: 0.03,
      sash: SASH.grid,
      ...pane(chance(b, 0.5) ? 'old' : 'clear', b),
      arch: range(b, 0.14, 0.26),
      sillH: 0.2,
      lintelH: 0.33,
      over: 0.06,
      inside: INSIDE.loft,
      use: 'loft',
      lamp: 0.75,
      roomD: 8,
      blinds: 0.4,
      pierW: range(b, 0.6, 0.9),
      depth: 0.12,
      dirt: 0.85,
      roof: [0.1, 0.1, 0.095],
      flags:
        when(piers, FLAG.piers) |
        when(!frame && !(piers && chance(b, 0.6)), FLAG.archUpper) |
        FLAG.corbel |
        FLAG.oldGlass |
        when(chance(b, 0.3), FLAG.graffiti),
    };
  },
  shop_row: shopRow,
  bay_gable: (a, b, q) => {
    const own = q.hint === 'any' ? b() : 0,
      c =
        own > 0.75
          ? clad(
              q,
              own > 0.92
                ? [['P10', 1]]
                : [
                    ['P2', 3],
                    ['P7', 4],
                    ['P1', 3],
                  ],
              b,
              b,
            )
          : clad(
              q,
              [
                ['B2', 28],
                ['B3', 22],
                ['B1', 12],
                ['B5', 13],
              ],
              a,
              b,
            );
    return house(
      {
        ...put(c),
        accent: c.bare && chance(a, 0.75) ? buffOrRed(c, a) : c.wall,
        W: 1.6,
        winW: 0.54,
        winH: 0.6,
        sill: 0.2,
        arch: range(a, 0.14, 0.45),
        sillH: 0.13,
        lintelH: 0.28,
        rock: true,
        flags: FLAG.archUpper | FLAG.contrastArch | FLAG.bands | FLAG.gableTrim,
      },
      b,
      q,
    );
  },
  annex_house: (a, b, q) => {
    const c = clad(
      q,
      [
        ['B2', 35],
        ['B1', 25],
        ['B3', 25],
        ['B4', 15],
      ],
      a,
      b,
    );
    return house(
      {
        ...put(c),
        base: chance(a, 0.6) ? 'rubble' : c.skin,
        accent: tone(WALL.S6, a),
        dress: chance(a, 0.6) ? tone(WALL.S6, a) : c.dress,
        rock: true,
        W: 2.35,
        winW: 0.5,
        winH: 0.54,
        arch: 1,
        flags:
          when(chance(a, 0.5), FLAG.archTop) |
          FLAG.archGround |
          FLAG.gableTrim |
          FLAG.roughLintel |
          when(chance(a, 0.5), FLAG.bands),
      },
      b,
      q,
    );
  },
  cottage: (a, b, q) => {
    const c = clad(
        q,
        [
          ['white', 12],
          ['cream', 8],
          ['slate', 9],
          ['teal', 4],
          ['P10', 12],
          ['B2', 15],
          ['B3', 15],
          ['B5', 15],
          ['P1', 5],
          ['P7', 5],
        ],
        b,
        b,
      ),
      brick = c.bare || c.skin === 'brickPainted';
    return house(
      {
        ...put(c),
        W: 2.1,
        winW: 0.4,
        winH: 0.56,
        sill: 0.22,
        ...(brick ? { lintelH: 0.24, over: 0.12 } : { ...inset, sillH: 0.08, over: 0.05 }),
        dress: brick ? c.dress : WHITE,
        flags: when(chance(a, 0.4), FLAG.gableTrim),
      },
      b,
      q,
    );
  },
  foursquare: (a, b, q) => {
    const c = clad(
      q,
      [
        ['B4', 35],
        ['B3', 30],
        ['B2', 15],
        ['B8', 10],
        ['P2', 4],
        ['P1', 2],
        ['B5', 4],
      ],
      a,
      b,
    );
    return house(
      {
        ...put(c),
        accent: tone(WALL.S2, a),
        trim: vary(
          weighted(b, [
            [CREAM, 4],
            [WHITE, 5],
            [GREEN, 1],
            [BROWN, 1],
          ] as const),
          b,
        ),
        W: 2.9,
        winW: chance(a, 0.5) ? 0.56 : 0.38,
        winH: 0.5,
        sill: 0.27,
        nx: 2,
        sillH: 0.15,
        lintelH: 0.3,
        over: 0.18,
        rock: true,
        flags: FLAG.roughLintel,
      },
      b,
      q,
    );
  },
  walkup: (a, b, q) => {
    const c = clad(
      q,
      [
        ['B3', 35],
        ['B4', 20],
        ['B8', 20],
        ['B5', 15],
        ['B2', 10],
      ],
      a,
      b,
    );
    return {
      ...put(c),
      family: 'retail',
      accent: tone(WALL.S2, a),
      trim: tone(WALL.S2, a),
      W: range(a, 2.6, 3),
      winW: range(a, 0.5, 0.62),
      winH: 0.5,
      sill: 0.25,
      parapet: range(a, 0.7, 1.2),
      cornice: 0.1,
      frame: FRAME(b),
      nx: 2,
      ny: 2,
      lintelH: q.era >= 4 ? 0 : 0.28,
      sillH: q.era >= 4 ? 0.08 : 0.14,
      reveal: 0.1,
      use: 'slab',
      blinds: 0.92,
      flags:
        FLAG.bands | when(q.era < 4 && chance(a, 0.5), FLAG.quoins) | when(q.era < 4, FLAG.roughLintel | FLAG.oldGlass),
    };
  },
  slab_apartment: (_, b, q) => {
    const c = clad(
      q,
      [
        ['B5', 15],
        ['B9', 15],
        ['B8', 20],
        ['P2', 15],
        ['S10', 15],
        ['S13', 10],
        ['B7', 10],
      ],
      b,
      b,
      false,
    );
    return condo({
      ...put(c),
      accent: vary(pick(b, [WHITE, [0.55, 0.47, 0.4], WALL.S13.c, [0.27, 0.42, 0.49], [0.47, 0.42, 0.33]] as RGB[]), b),
      accentRough: 0.75,
      trim: tone(WALL.S13, b),
      W: range(b, 2.9, 3.4),
      winW: range(b, 0.56, 0.66),
      winH: 0.55,
      sill: 0.31,
      reveal: 0.1,
      frameW: 0.055,
      ...pane('clear', b),
      ...FLAT.sash,
      frame: vary(pick(b, [M5, M5, WHITE, M6]), b),
      nx: 2,
      balcony: range(b, 1.5, 1.8),
      guard: weighted(b, [
        [GUARD.solid, 45],
        [GUARD.picket, 35],
        [GUARD.glass, 20],
      ] as const),
      slab: range(b, 0.15, 0.18),
      stack: pick(b, [2, 2, 3]),
      dirt: 0.65,
      use: 'slab',
      blinds: 0.95,
      flags: when(chance(b, 0.6), FLAG.longBalcony),
    });
  },
  glass_condo: (_, b, q) => {
    const t =
        q.era >= 7
          ? weighted(b, [
              ['green', 2],
              ['blue', 4],
              ['neutral', 4],
            ] as const)
          : weighted(b, [
              ['green', 7],
              ['blue', 2],
              ['neutral', 1],
            ] as const),
      edge = weighted(b, [
        ['bare', 45],
        ['clad', 35],
        ['tall', 20],
      ] as const),
      frame = vary(
        weighted(b, [
          [WALL.M1.c, 55],
          [M5, 25],
          [WALL.M4.c, 15],
          [M6, 5],
        ] as const),
        b,
      ),
      trim = tone(
        edge === 'bare'
          ? WALL.S13
          : weighted(b, [
              [WALL.M3, 5],
              [WALL.M1, 2],
              [WALL.M4, 3],
            ] as const),
        b,
      );
    return condo({
      ...pane(t, b),
      wall: trim,
      side: trim,
      sideSkin: 'metalPanel',
      accent: vary(chance(b, 0.6) ? WALL.M1.c : [0.12, 0.15, 0.17], b, 0.3),
      accentRough: 0.12,
      frame,
      trim,
      W: range(b, 1, 1.27),
      slab: { bare: range(b, 0.2, 0.25), clad: 0.36, tall: range(b, 0.6, 0.68) }[edge],
      guard: weighted(b, [
        [GUARD.glass, 70],
        [GUARD.frosted, 20],
        [GUARD.solid, 10],
      ] as const),
      balcony: range(b, 1.5, 1.8),
      stack: pick(b, [3, 6, 6, 7]),
      pattern: Math.floor(range(b, 0, 4)),
      podium: q.H > 40 ? range(b, 8, 16) : 0,
      flags: FLAG.windowWall | when(chance(b, 0.25), FLAG.longBalcony) | when(q.H > 100 && chance(b, 0.6), FLAG.crown),
    });
  },
  podium_condo: (a, b, q) => {
    const g = CLASSES.glass_condo(a, b, q),
      c = clad(
        q,
        [
          ['B2', 15],
          ['B3', 10],
          ['B10', 20],
          ['S1', 12],
          ['S10', 13],
          ['S8', 15],
          ['S9', 5],
          ['M1', 10],
        ],
        b,
        b,
        false,
      );
    return { ...g, ...put(c), trim: g.trim, podium: q.gf + q.fh * Math.round(range(b, 2, 6)), pierW: 0.7 };
  },
  modern_retail: (_, b, q) => {
    const c = clad(
      q,
      [
        ['S8', 12],
        ['S9', 8],
        ['S10', 14],
        ['P10', 14],
        ['M1', 25],
        ['M4', 10],
        ['B10', 10],
        ['B8', 7],
      ],
      b,
      b,
      false,
    );
    return office({
      ...put(c),
      W: range(b, 1.6, 2.4),
      winW: chance(b, 0.6) ? 1 : 0.86,
      winH: 0.62,
      sill: 0.14,
      reveal: 0.08,
      depth: 0.06,
      frame: vary(pick(b, [BLACK, WALL.M1.c, M5]), b),
      ...pane('lowE', b),
      ...FLAT.window,
      parapet: 1.1,
      inside: INSIDE.hall,
      use: 'shop',
      lamp: 1.4,
      blinds: 0.2,
      accent: c.wall,
      trim: c.wall,
      roofType: ROOF.membrane,
      roof: [0.4, 0.4, 0.39],
      flags: when(chance(b, 0.6), FLAG.ribbon),
    });
  },
  institutional_stone: (_, b, q) => {
    const c = clad(
        q,
        [
          ['S5', 30],
          ['S6', 20],
          ['S1', 10],
          ['S2', 10],
          ['B2', 18],
          ['B5', 12],
        ],
        b,
        b,
        false,
      ),
      buff = tone(WALL.S2, b);
    return {
      ...put(c),
      family: 'civic',
      accent: buff,
      trim: vary(pick(b, [BROWN, GREEN, CREAM]), b),
      dress: buff,
      W: range(b, 3, 4.2),
      winW: range(b, 0.36, 0.46),
      winH: 0.54,
      sill: 0.25,
      reveal: 0.4,
      parapet: 1.1,
      cornice: range(b, 0.25, 0.5),
      frame: vary(pick(b, [WHITE, BROWN, GREEN, BLACK]), b),
      ...pane('old', b),
      nx: 2,
      ny: 3,
      bar: 0.05,
      sillH: 0.2,
      lintelH: 0.32,
      over: 0.1,
      arch: chance(b, 0.5) ? 1 : 0.35,
      inside: INSIDE.hall,
      use: 'campus',
      lamp: 0.8,
      roomD: 8,
      blinds: 0.5,
      roofType: ROOF.slate,
      roof: [0.11, 0.115, 0.125],
      flags:
        FLAG.quoins |
        FLAG.bands |
        FLAG.keystone |
        FLAG.oldGlass |
        when(chance(b, 0.5), FLAG.archTop) |
        when(chance(b, 0.4), FLAG.archGround) |
        FLAG.corbel,
    };
  },
  institutional_modern: (_, b, q) => {
    if (q.hint === 'glass' || (q.era >= 6 && q.hint === 'any' && chance(b, 0.45)))
      return tower({
        ...pane(pick(b, ['lowE', 'neutral', 'green'] as const), b),
        accent: [0.2, 0.22, 0.23],
        frame: ALU(b),
        inside: INSIDE.hall,
        use: 'campus',
        lamp: 0.95,
        W: range(b, 1.4, 2),
      });
    const c = clad(
        q,
        [
          ['S13', 35],
          ['S15', 30],
          ['B8', 20],
          ['S16', 10],
          ['S12', 5],
        ],
        b,
        b,
        false,
      ),
      ribbon = chance(b, 0.45),
      slot = !ribbon && chance(b, 0.4);
    return office({
      ...put(c),
      ...pane(pick(b, ['grey', 'bronze', 'clear'] as const), b),
      accent: c.wall,
      W: ribbon ? 1.5 : range(b, 2.4, 4.4),
      winW: ribbon ? 1 : slot ? 0.22 : range(b, 0.36, 0.55),
      winH: ribbon ? range(b, 0.3, 0.4) : slot ? 0.8 : range(b, 0.36, 0.5),
      sill: slot ? 0.08 : 0.26,
      reveal: range(b, 0.3, 0.8),
      depth: ribbon ? 0.05 : 0.25,
      inside: INSIDE.hall,
      use: 'campus',
      lamp: 0.85,
      blinds: 0.5,
      dirt: 0.95,
      trim: c.wall,
      flags: ribbon ? FLAG.ribbon : when(!slot && chance(b, 0.5), FLAG.piers),
    });
  },
  church: (_, b, q) => {
    const c = clad(
        q,
        [
          ['B5', 25],
          ['B2', 20],
          ['B6', 10],
          ['S5', 25],
          ['S6', 10],
          ['S2', 10],
        ],
        b,
        b,
        false,
      ),
      buff = tone(WALL.S2, b);
    return {
      ...put(c),
      family: 'civic',
      accent: buff,
      trim: vary(pick(b, [BROWN, CREAM, GREEN]), b),
      dress: buff,
      W: range(b, 3.4, 4.4),
      winW: 0.36,
      winH: 0.72,
      sill: 0.16,
      reveal: 0.45,
      parapet: 0,
      cornice: 0.14,
      frame: tone(WALL.S2, b),
      frameW: 0.09,
      ...pane('grey', b),
      nx: 2,
      ny: 5,
      bar: 0.05,
      arch: 1.7,
      sillH: 0.24,
      lintelH: 0.3,
      inside: INSIDE.dark,
      use: 'campus',
      lit: 0.2,
      roofType: ROOF.slate,
      roof: [0.1, 0.105, 0.115],
      pierW: 0.55,
      proj: 0.25,
      flags: FLAG.archUpper | FLAG.archGround | FLAG.pointed | FLAG.piers | FLAG.stainedGlass | FLAG.bands,
    };
  },
  industrial: (_, b, q) => {
    const c = clad(
        q.hint === 'metal_panel' ? { ...q, hint: 'any' } : q,
        q.hint === 'metal_panel'
          ? [['M9', 1]]
          : [
              ['B3', 20],
              ['B8', 25],
              ['B7', 10],
              ['M9', 30],
              ['S16', 15],
            ],
        b,
        b,
        false,
      ),
      metal = c.skin === 'corrugated';
    return {
      ...put(c),
      base: metal ? 'block' : c.skin,
      family: 'warehouse',
      accent: metal ? tone(WALL.S16, b) : tone(WALL.B8, b),
      W: range(b, 4.5, 6),
      winW: 0.6,
      winH: 0.42,
      sill: 0.42,
      reveal: 0.12,
      frame: vary(pick(b, [GREEN, BLACK, GREY]), b),
      ...pane('old', b),
      nx: 5,
      ny: 4,
      bar: 0.03,
      sash: SASH.grid,
      sillH: metal ? 0 : 0.12,
      lintelH: metal ? 0 : 0.18,
      inside: INSIDE.loft,
      use: 'loft',
      lit: 0.5,
      lamp: 0.7,
      roomD: 14,
      blinds: 0.05,
      parapet: 0.7,
      cornice: 0.05,
      pierW: 0.6,
      dirt: 1,
      flags: when(!metal, FLAG.piers) | FLAG.oldGlass | when(chance(b, 0.5), FLAG.graffiti),
    };
  },
  laneway_garage: (_, b, q) => {
    const c = clad(
      q,
      [
        ['S16', 30],
        ['B3', 20],
        ['P10', 20],
        ['cedar', 14],
        ['white', 8],
        ['M9', 8],
      ],
      b,
      b,
      false,
    );
    return {
      ...put(c),
      family: 'utility',
      accent: vary(
        weighted(b, [
          [WHITE, 40],
          [CREAM, 20],
          [BROWN, 15],
          [[0.26, 0.2, 0.13], 15],
          [GREEN, 5],
          [GREY, 5],
        ] as [RGB, number][]),
        b,
      ),
      trim: vary(pick(b, [WHITE, BROWN, GREY]), b),
      W: 3.3,
      winW: 0.4,
      winH: 0.4,
      sill: 0.4,
      parapet: 0.15,
      cornice: 0.05,
      inside: INSIDE.dark,
      dirt: 1,
      roofType: chance(b, 0.5) ? ROOF.shingle : ROOF.tar,
      roof: SHINGLES(b),
      flags: when(chance(b, 0.7), FLAG.graffiti),
    };
  },
  parking: (_, b, q) => {
    const c = clad(
      q,
      [
        ['S13', 85],
        ['B8', 15],
      ],
      b,
      b,
      false,
    );
    return {
      ...put(c),
      family: 'utility',
      W: range(b, 5, 7.5),
      winW: 1,
      winH: 0.52,
      sill: 0.36,
      reveal: 0.35,
      parapet: 1.05,
      cornice: 0,
      inside: INSIDE.dark,
      dirt: 1,
      accent: WALL.S13.c,
      trim: c.wall,
      roofType: ROOF.membrane,
      roof: [0.24, 0.235, 0.225],
      flags: FLAG.open,
    };
  },
  hospital: (_, b, q) => {
    if (q.hint === 'glass' || (q.era >= 6 && q.hint === 'any' && chance(b, 0.5)))
      return tower({
        ...pane(pick(b, ['blue', 'green', 'lowE'] as const), b),
        accent: vary(
          pick(b, [
            [0.42, 0.43, 0.42],
            [0.12, 0.3, 0.42],
            [0.45, 0.3, 0.05],
          ] as RGB[]),
          b,
        ),
        accentRough: 0.25,
        frame: M5,
        inside: INSIDE.hall,
        use: 'hospital',
        lamp: 0.95,
        blinds: 0.6,
        depth: range(b, 0.03, 0.3),
        flags: when(chance(b, 0.4), FLAG.fins),
      });
    const c = clad(
      q,
      [
        ['S10', 22],
        ['S1', 10],
        ['B9', 22],
        ['B8', 16],
      ],
      b,
      b,
      false,
    );
    return office({
      ...put(c),
      ...pane(pick(b, ['grey', 'clear', 'bronze'] as const), b),
      accent: c.wall,
      W: range(b, 1.4, 1.7),
      winW: 1,
      winH: 0.42,
      sill: 0.22,
      reveal: 0.12,
      depth: 0.05,
      inside: INSIDE.hall,
      use: 'hospital',
      lamp: 0.9,
      blinds: 0.6,
      trim: c.wall,
      flags: FLAG.ribbon,
    });
  },
  school: (_, b, q) => {
    const c = clad(
        q,
        [
          ['B2', 35],
          ['B3', 35],
          ['B4', 20],
          ['B8', 10],
        ],
        b,
        b,
        false,
      ),
      stone = tone(WALL.S2, b);
    return {
      ...put(c),
      family: 'civic',
      accent: stone,
      trim: vary(pick(b, [CREAM, WHITE, GREEN]), b),
      dress: stone,
      W: range(b, 3.4, 4.4),
      winW: 0.7,
      winH: 0.58,
      sill: 0.24,
      reveal: 0.18,
      parapet: 1.1,
      cornice: 0.18,
      frame: FRAME(b),
      nx: 3,
      ny: 2,
      bar: 0.07,
      sillH: 0.18,
      lintelH: 0.26,
      inside: INSIDE.hall,
      use: 'campus',
      lit: 0.4,
      lamp: 0.9,
      blinds: 0.6,
      roomD: 8,
      flags: FLAG.bands | FLAG.oldGlass | when(chance(b, 0.5), FLAG.quoins) | when(chance(b, 0.4), FLAG.archGround),
    };
  },
  hotel: (_, b, q) => {
    const c = clad(
      q,
      [
        ['S10', 25],
        ['S11', 15],
        ['S12', 15],
        ['B8', 15],
        ['S8', 12],
        ['P10', 10],
        ['S13', 8],
      ],
      b,
      b,
      false,
    );
    return office({
      ...put(c),
      ...pane(pick(b, ['bronze', 'grey', 'clear'] as const), b),
      W: range(b, 3.3, 3.9),
      winW: range(b, 0.44, 0.56),
      winH: 0.55,
      sill: 0.21,
      reveal: range(b, 0.12, 0.3),
      accent: c.wall,
      inside: INSIDE.home,
      use: 'hotel',
      blinds: 0.98,
      lamp: 0.32,
      roomD: 6,
      trim: c.wall,
      flags: when(chance(b, 0.4), FLAG.piers),
    });
  },
  theatre: (a, b, q) => ({
    ...shopRow(a, b, q),
    W: 3,
    winW: 0.4,
    arch: 1,
    cornice: 0.6,
    flags: FLAG.bracket | FLAG.archUpper | FLAG.piers | FLAG.keystone | FLAG.contrastArch,
    accent: tone(WALL.S1, b),
    inside: INSIDE.dark,
  }),
  townhouse: (a, b, q) => {
    const co = q.era <= 5,
      c = clad(
        q,
        co
          ? [
              ['B3', 25],
              ['B8', 35],
              ['B7', 25],
              ['P10', 15],
            ]
          : [
              ['B2', 18],
              ['B3', 14],
              ['B10', 26],
              ['P10', 20],
              ['cedar', 8],
              ['M1', 8],
            ],
        a,
        b,
        false,
      );
    return house(
      {
        ...put(c),
        W: 2.4,
        winW: 0.62,
        winH: 0.56,
        sill: 0.2,
        sillH: 0.07,
        lintelH: 0,
        over: 0,
        dress: chance(a, 0.5) ? c.wall : vary(GREY, a),
        nx: 2,
        ny: 1,
        sash: SASH.casement,
        frame: vary(co ? pick(a, [M5, WHITE, BROWN]) : pick(a, [BLACK, BLACK, WHITE, M5]), a),
        dirt: 0.4,
        parapet: 0.5,
        cornice: 0.04,
        reveal: 0.08,
        roofType: ROOF.membrane,
        roof: [0.4, 0.4, 0.39],
      },
      b,
      q,
    );
  },
  mansard_row: (a, b, q) => {
    const own = q.hint === 'any' ? b() : 0,
      c =
        own > 0.72
          ? clad(
              q,
              own > 0.93
                ? [['P10', 1]]
                : [
                    ['P1', 3],
                    ['P2', 3],
                    ['P7', 2],
                    ['teal', 1],
                  ],
              b,
              b,
            )
          : clad(
              q,
              [
                ['B2', 35],
                ['B3', 25],
                ['B5', 40],
              ],
              a,
              b,
            );
    return house(
      {
        ...put(c),
        accent: c.bare ? buffOrRed(c, a) : c.wall,
        W: 1.75,
        winW: 0.5,
        winH: 0.6,
        sill: 0.2,
        arch: range(a, 0.2, 0.45),
        cornice: 0.32,
        lintelH: 0.27,
        roofType: ROOF.slate,
        roof: vary([0.11, 0.115, 0.125], a),
        flags: FLAG.archUpper | FLAG.contrastArch | FLAG.bracket | FLAG.bands,
      },
      b,
      q,
    );
  },
  midrise_condo: (_, b, q) => {
    const c = clad(
      q,
      [
        ['B10', 22],
        ['B2', 13],
        ['B3', 12],
        ['M1', 23],
        ['M4', 15],
        ['S10', 15],
      ],
      b,
      b,
      false,
    );
    return condo({
      ...put(c),
      W: range(b, 2.6, 3.6),
      winW: range(b, 0.72, 0.84),
      winH: 0.78,
      sill: 0.06,
      reveal: 0.15,
      frameW: 0.06,
      ...pane('lowE', b),
      frame: vary(
        weighted(b, [
          [WALL.M1.c, 6],
          [BLACK, 3],
          [M5, 1.5],
        ] as const),
        b,
      ),
      nx: pick(b, [2, 3]),
      balcony: range(b, 1.2, 1.7),
      guard: weighted(b, [
        [GUARD.glass, 70],
        [GUARD.picket, 30],
      ] as const),
      stack: pick(b, [1, 1, 2]),
      slab: 0.24,
      accent: vary([0.12, 0.125, 0.13], b),
      trim: tone(WALL.S13, b),
      flags: when(chance(b, 0.45), FLAG.frameGrid),
    });
  },
  small_office: (_, b, q) => {
    const c = clad(
        q,
        [
          ['B7', 15],
          ['B8', 20],
          ['B9', 20],
          ['B5', 15],
          ['P10', 15],
          ['S16', 5],
          ['S10', 10],
        ],
        b,
        b,
        q.era < 4,
      ),
      ribbon = q.era >= 4 && chance(b, 0.6);
    return office({
      ...put(c),
      W: ribbon ? range(b, 1.05, 1.25) : range(b, 2.3, 3),
      winW: ribbon ? 1 : 0.54,
      winH: ribbon ? 0.41 : 0.44,
      sill: 0.25,
      reveal: 0.1,
      depth: 0.05,
      ...pane(q.era < 4 ? 'old' : pick(b, ['clear', 'grey', 'bronze'] as const), b),
      ...FLAT.sash,
      frame: vary(
        weighted(b, [
          [M5, 6],
          [M6, 2],
          [WHITE, 2],
          [WALL.M1.c, 1],
        ] as const),
        b,
      ),
      nx: ribbon ? 1 : 2,
      accent: c.wall,
      sillH: ribbon ? 0.06 : 0.09,
      dress: ribbon ? mul(M5, 0.8) : c.dress,
      trim: vary(GREY, b, 0.4),
      dirt: 0.8,
      blinds: 0.6,
      use: 'officeOld',
      lit: 0.55,
      lamp: 0.85,
      roofType: ROOF.tar,
      roof: [0.1, 0.1, 0.095],
      flags: ribbon ? FLAG.ribbon : FLAG.bands,
    });
  },
  utility: (_, b, q) => {
    const c = clad(
      q,
      [
        ['B3', 30],
        ['B5', 25],
        ['B8', 25],
        ['S16', 20],
      ],
      b,
      b,
      false,
    );
    return {
      ...put(c),
      family: 'utility',
      trim: tone(WALL.S13, b),
      W: 4,
      winW: 0.3,
      winH: 0.4,
      sill: 0.4,
      parapet: 0.6,
      cornice: 0.08,
      inside: INSIDE.dark,
      dirt: 0.9,
      accent: vary([0.12, 0.16, 0.14], b),
    };
  },
};

export const CLASS_NAMES = (table.classes as { name: string }[]).map(c => c.name);
export const HINTS = (table.walls as { name: string }[]).map(c => c.name);
const BIT = Object.fromEntries((table.flags as string[]).map((n, i) => [n, 2 ** i])) as Record<string, number>;

export function styleOf(q: BuildingRec): Style {
  const a = rng(hash2(q.row, 91)),
    b = rng(hash2(q.seed, 17)),
    s: Style = { ...BASE, ...(CLASSES[q.cls] ?? CLASSES.small_office)(a, b, q) };
  // two buildings of a kind never have the same evening; before 1930 bricks were bigger and bonded with header rows
  s.lit *= range(b, 0.75, 1.25);
  s.flags |= when(q.era > 3 || (q.era === 3 && chance(a, 0.5)), FLAG.modernBrick) | when(!!q.storefronts, FLAG.shops);
  return s;
}

export const planOf = (s: Style, q: BuildingRec): Plan => ({
  family: FAMILY[s.family],
  F: q.fh,
  G: q.plinth + q.gf,
  lift: q.plinth,
  W: s.W,
  winW: s.winW,
  winH: s.winH,
  sill: s.sill,
  parapet: s.parapet,
  seed16: q.seed & 0xffff,
  stack: s.balcony > 0 ? s.stack : 0,
  long: !!(s.flags & FLAG.longBalcony),
  balcony: s.balcony,
  slab: s.slab,
  guard: s.guard,
});

const BF = BuildingLayout.size / 4,
  XF = FacadeXLayout.size / 4,
  words = <T extends string>(o: Record<T, number>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (v as number) / 4])) as Record<T, number>;

const bo = words(BuildingLayout.offsets),
  xo = words(FacadeXLayout.offsets);

export interface Placement {
  base: number;
  cx: number;
  cz: number;
  ax: number;
  az: number;
  ex: number;
  ez: number;
}

/** CPU images of the two GPU tables, one record per building. */
export class StyleTable {
  readonly b: Float32Array<ArrayBuffer>;
  readonly x: Float32Array<ArrayBuffer>;
  readonly plans: Plan[] = [];
  readonly styles: Style[] = [];
  private bu: Uint32Array;
  private xu: Uint32Array;

  constructor(readonly count: number) {
    this.b = new Float32Array(count * BF);
    this.x = new Float32Array(count * XF);
    this.bu = new Uint32Array(this.b.buffer);
    this.xu = new Uint32Array(this.x.buffer);
  }

  /** Switches a flag of a building that is on the GPU already; returns the word to upload, or null when nothing
   *  changed */
  flag(i: number, bit: number, on: boolean): { at: number; words: Uint32Array<ArrayBuffer> } | null {
    const o = i * XF + xo.ids,
      was = this.xu[o],
      now = (on ? was | bit : was & ~bit) >>> 0;
    if (i >= this.count || now === was) return null;
    this.xu[o] = now;
    return { at: o * 4, words: this.xu.slice(o, o + 1) };
  }

  /** height of the building's base in the world */
  base(i: number) {
    return this.b[i * BF + bo.dims];
  }

  set(i: number, q: BuildingRec, at: Placement) {
    const s = styleOf(q),
      p = planOf(s, q),
      o = i * BF,
      x = i * XF,
      B = this.b,
      X = this.x;
    this.plans[i] = p;
    this.styles[i] = s;
    B.set([at.base, q.H, p.F, p.G], o + bo.dims);
    B.set([s.W, s.winW, s.winH, s.reveal], o + bo.bay);
    B.set([s.sill, s.parapet, s.lit, p.seed16 / 65536], o + bo.misc);
    B.set([...s.wall, at.cx], o + bo.wallTint);
    B.set([...s.trim, at.cz], o + bo.trimTint);
    B.set([...s.glass, s.refl], o + bo.glass);
    B.set([at.ax, at.az, at.ex, at.ez], o + bo.axis);
    const m = means(s, p);
    B.set([...m.avg, m.glass], o + bo.avg);
    B.set([...m.night, m.shop], o + bo.night);
    this.bu.set([p.family, MAT[s.stone] ?? MAT.limestone, USES.indexOf(s.use), s.flags], o + bo.ids);
    X.set([...s.frame, s.frameW], x + xo.frame);
    X.set([...s.accent, s.accentRough], x + xo.accent);
    X.set([...s.roof, s.roofType], x + xo.roof);
    X.set([s.proj, s.cornice, s.depth, s.pierW], x + xo.shape);
    X.set([s.arch, s.sillH, s.lintelH, s.over], x + xo.arch);
    X.set([...s.side, SKIN[s.sideSkin]], x + xo.side);
    X.set([...s.dress, s.rock ? SKIN.rock : SKIN.trim], x + xo.dress);
    X.set([s.nx, s.ny, s.bar, s.sash], x + xo.sash);
    X.set([s.tilt, s.bow, s.wave, s.dirt], x + xo.pane);
    X.set([s.inside, s.blinds, s.lamp, s.roomD], x + xo.inside);
    X.set([s.balcony, s.guard, s.pattern, s.slab], x + xo.balcony);
    X.set([q.plinth, s.every, s.stack, s.podium], x + xo.grid);
    this.xu.set([s.flags, SKIN[s.skin], SKIN[s.base], Math.max(0, CLASS_NAMES.indexOf(q.cls))], x + xo.ids);
  }
}

/** What bounce light and distant reflections see of a whole facade: mean albedo, share of glass, radiance of the
 *  windows if every room were lit (rays multiply it by the share that is), and of the ground floor front. A measured
 *  picture of the shader is the yardstick: a window returns about .05 by day, and the lit average is a good third of a
 *  white wall in the room. */
export function means(s: Style, p: Plan): { avg: RGB; glass: number; night: RGB; shop: number } {
  const g = Math.min(0.92, s.winW * s.winH),
    t = 0.06,
    avg = s.wall.map(
      (w, i) => (1 - g - t) * (s.family === 'curtain' ? s.accent[i] : w) + t * s.trim[i] + g * 0.05,
    ) as RGB,
    office = s.inside !== INSIDE.home,
    T = s.glass,
    k = s.inside === INSIDE.dark ? 0 : g * s.lamp * 0.34;
  return {
    avg,
    glass: g,
    night: [k * T[0] * (office ? 1.12 : 1.4), k * T[1], k * T[2] * (office ? 0.8 : 0.5)],
    shop: s.flags & FLAG.shops ? 0.5 : p.family <= FAMILY.condo ? 0.6 : k * 0.5,
  };
}

/** One style table for the arrays of buildings.pack. */
export function tableFromPack(a: Record<string, ArrayLike<number>>): StyleTable {
  const n = a.cls.length,
    t = new StyleTable(n),
    rows = rowsOf(a),
    opt = (k: string, i: number, d: number) => (a[k] ? a[k][i] : d);
  for (let i = 0; i < n; i++) {
    const c = table.classes[a.cls[i]] ?? table.classes[28],
      gf = opt('gf', i, 0) || Math.min(c.ground, a.height[i] * 0.9),
      fh = opt('fh', i, 0) || c.floor,
      f = a.flags[i];
    t.set(
      i,
      {
        cls: c.name,
        H: a.height[i],
        eave: opt('eave', i, a.height[i]),
        levels: a.levels[i],
        era: a.era[i],
        hint: HINTS[a.wall[i]] ?? 'any',
        plinth: opt('plinth', i, c.plinth),
        gf,
        fh,
        seed: a.seed[i],
        row: rows[i],
        main: !!(f & BIT.main_street),
        storefronts: !!(f & BIT.has_storefront),
        balconies: !!(f & BIT.balconies),
      },
      { base: a.base[i], cx: a.cx[i], cz: a.cz[i], ax: a.ax[i], az: a.az[i], ex: a.ex[i], ez: a.ez[i] },
    );
  }
  return t;
}

/** The random seed of the houses that were built together: `row` of the pack, or worked out from attached neighbours of
 *  the same class, storeys and eaves height. */
function rowsOf(a: Record<string, ArrayLike<number>>): Uint32Array {
  const n = a.cls.length;
  if (a.row)
    return Uint32Array.from({ length: n }, (_, i) => (a.row[i] === 0xffffffff ? a.seed[i] : hash2(a.row[i], 131)));
  const up = Uint32Array.from({ length: n }, (_, i) => i),
    cells = new Map<number, number[]>(),
    key = (x: number, z: number) => Math.floor(x / 24) * 65536 + Math.floor(z / 24),
    find = (i: number) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
  const joined = (i: number) => a.flags[i] & BIT.attached,
    size = (i: number) => (a.eave ?? a.height)[i];
  for (let i = 0; i < n; i++)
    if (joined(i)) {
      const k = key(a.cx[i], a.cz[i]);
      const l = cells.get(k);
      if (l) l.push(i);
      else cells.set(k, [i]);
    }
  for (let i = 0; i < n; i++)
    if (joined(i))
      for (let dx = -1; dx < 2; dx++)
        for (let dz = -1; dz < 2; dz++)
          for (const j of cells.get(key(a.cx[i] + dx * 24, a.cz[i] + dz * 24)) ?? [])
            if (
              j > i &&
              a.cls[j] === a.cls[i] &&
              a.levels[j] === a.levels[i] &&
              Math.abs(size(i) - size(j)) < 0.6 &&
              Math.hypot(a.cx[i] - a.cx[j], a.cz[i] - a.cz[j]) <
                Math.min(a.ex[i], a.ez[i]) + Math.min(a.ex[j], a.ez[j]) + 1.5
            )
              up[find(j)] = find(i);
  return up.map((_, i) => a.seed[find(i)]);
}
