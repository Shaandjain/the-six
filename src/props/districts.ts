/** What a street looks like: family and light of its lamps, paint of the poles, kind of street-name plate. Lamps follow
 *  table B of docs/research/streetscape.md, the rest is read off photographs, see docs/research/street-kit.md sections
 *  4 and 16. */
import type { Ctx } from '../game/api';
import { hash2 } from '../core/rng';
import { SOURCE, SOURCE_AXIS } from './format';

/** tag: which variant a model should use (Model.tags in tools/props/models). bits: seed axes that a rule decides
 *  instead of chance */
export interface Look {
  tag?: string;
  bits?: readonly (readonly [axis: number, value: number])[];
}

/** 0 galvanised, 1 black with red arms, 2 teal, 3 black */
export type Paint = 0 | 1 | 2 | 3;

/** tag = lamp family, walk = what lights the sidewalk from the same pole: 1 globe, 2 green lantern; src = SOURCE */
export interface Lamp {
  tag: string;
  walk: number;
  src: number;
}

export interface Style {
  paint: Paint;
  lamp: Lamp;
  /** has streetcar signals */
  tram: boolean;
  /** arterial */
  major: boolean;
  name: string;
  hood: string;
}

// ---- lamps. Letters are those of table B: model tag, lamp for the walk, source of the white ones (old families burn
// metal halide, new ones are LED)
const { SODIUM, HALIDE, LED3, LED4 } = SOURCE;

const FAMILY: Record<string, readonly [tag: string, walk: number, white: number]> = {
  A: ['acorn', 0, HALIDE],
  Ag: ['acorn', 1, HALIDE],
  G: ['acorn', 2, HALIDE],
  D: ['disc', 0, HALIDE],
  K: ['bell', 0, HALIDE],
  L: ['crook', 0, HALIDE],
  S: ['wave', 0, HALIDE],
  U: ['scroll', 0, HALIDE],
  V: ['vict', 0, HALIDE],
  B: ['bloor', 0, LED4],
  C: ['led', 0, LED4],
  F: ['square', 0, LED4],
  Q: ['quay', 0, LED4],
  R: ['rail', 0, LED4],
  X: ['mast', 0, LED4],
};

/** section of a street: ends at this coordinate, families that share it, per cent of sodium and of neutral white lamps;
 *  the others are white */
type Row = readonly [to: number, lamps: string, sodium: number, neutral: number];
const END = 1e6;

/** axis 0: rows from west to east, by x; axis 1: from north to south, by z */
const STREETS: readonly (readonly [name: RegExp, axis: 0 | 1, ...rows: Row[]])[] = [
  [/^Queen Street W/, 0, [-1830, 'C', 81, 17], [-1256, 'Ag', 6, 28], [-400, 'Ag', 3, 25], [END, 'Ag', 8, 33]],
  [/^Queen Street E/, 0, [1480, 'Ag', 4, 11], [END, 'A', 11, 11]],
  [/^King Street W/, 0, [-1256, 'Ag', 12, 24], [-400, 'C', 36, 27], [END, 'F', 0, 50]],
  [/^King Street E/, 0, [END, 'V', 10, 29]],
  [/^Dundas Street W/, 0, [-1830, 'Ag/C', 80, 10], [-1256, 'A', 0, 11], [END, 'A', 0, 6]],
  [/^Dundas Street E/, 0, [1480, 'C/Ag', 35, 27], [END, 'A', 0, 28]],
  [/^College Street/, 0, [-1830, 'A', 36, 33], [-1256, 'Ag', 0, 21], [-400, 'Ag', 25, 56], [END, 'A/V', 43, 35]],
  [/^Carlton Street/, 0, [END, 'G', 30, 26]],
  [/^Bloor Street W/, 0, [-1830, 'B', 61, 22], [-1256, 'B', 77, 15], [-400, 'B', 100, 0], [END, 'B', 14, 71]],
  [/^Bloor Street E/, 0, [END, 'B', 73, 18]],
  [/Viaduct|^Danforth/, 0, [END, 'B', 76, 12]],
  [/^Front Street W/, 0, [END, 'R', 68, 28]],
  [/^Front Street E|^The Esplanade/, 0, [END, 'V', 28, 40]],
  [/^Wellington Street/, 0, [-1256, 'A', 38, 12], [-560, 'C', 42, 38], [END, 'F', 42, 38]],
  [/^Richmond Street/, 0, [-560, 'C/A', 3, 22], [225, 'F', 3, 22], [END, 'A', 3, 22]],
  [/^Adelaide Street/, 0, [-400, 'A/C', 5, 38], [225, 'F', 5, 38], [END, 'A', 5, 38]],
  [/^(Queens Quay|Harbour Street)/, 0, [END, 'Q', 22, 53]],
  [/^Lake Shore/, 0, [END, 'R/C', 25, 25]],
  [/^Fort York Boul/, 0, [END, 'R', 21, 38]],
  [/^(Bremner|Fleet)/, 0, [END, 'R', 78, 18]],
  [/^Mill Street/, 0, [END, 'A/V', 21, 0]],
  [/^(Liberty Street|Atlantic Avenue)/, 0, [END, 'L/A', 25, 12]],
  [/^(Yorkville Avenue|Cumberland Street)/, 0, [END, 'A', 65, 30]],
  [/Gardiner/, 0, [END, 'C', 57, 15]],
  [/^Don Valley/, 1, [END, 'C', 91, 7]],
  [/^Spadina/, 1, [-1010, 'S', 7, 36], [30, 'S', 6, 20], [END, 'S', 0, 24]],
  [/^(University Avenue|Queen's Park)/, 1, [30, 'U', 5, 20], [END, 'U', 0, 25]],
  [/^Avenue Road/, 1, [END, 'A', 17, 43]],
  [/^Bay Street/, 1, [30, 'A', 21, 26], [1086, 'F', 32, 16], [END, 'Q', 22, 53]],
  [/^York Street/, 1, [1086, 'F', 32, 16], [END, 'Q', 22, 53]],
  [
    /^Yonge Street/,
    1,
    [-640, 'Ag', 7, 20],
    [-362, 'D', 7, 20],
    [30, 'D', 23, 26],
    [1086, 'V', 14, 43],
    [END, 'Q', 22, 53],
  ],
  [/^Church Street/, 1, [-940, 'K', 72, 20], [40, 'V/A/C', 52, 27], [END, 'V', 28, 40]],
  [/^Jarvis Street/, 1, [END, 'Ag', 4, 29]],
  [/^Sherbourne Street/, 1, [END, 'Ag', 64, 14]],
  [/^Parliament Street/, 1, [-560, 'G', 67, 21], [END, 'Ag', 67, 21]],
  [/^Bathurst Street/, 1, [-1200, 'A', 14, 38], [END, 'X', 14, 38]],
  [/^Strachan/, 1, [END, 'A', 58, 42]],
  [/^Dufferin/, 1, [END, 'A', 14, 14]],
  [/^Ossington/, 1, [END, 'Ag', 0, 20]],
  [/^Broadview/, 1, [END, 'A', 16, 32]],
  [/^Augusta/, 1, [END, 'C', 45, 40]],
  [/^Palmerston Boul/, 1, [END, 'A', 12, 25]],
];

/** streets without a row of their own: by neighbourhood, then arterials and side streets of the old city */
const HOODS: readonly (readonly [RegExp, Row])[] = [
  [/Kensington/, [END, 'C', 80, 20]],
  [/Cabbagetown|Annex/, [END, 'A/C', 14, 43]],
  [/Yorkville/, [END, 'A', 65, 30]],
  [/Lawrence|Distillery/, [END, 'V', 21, 20]],
  [/Liberty/, [END, 'L', 25, 12]],
  [/CityPlace|Fort York|South Core/, [END, 'R', 40, 30]],
  [/Harbourfront|Bayfront|Inner Harbour/, [END, 'Q', 22, 53]],
  [/Financial/, [END, 'F', 20, 30]],
];

const MAJOR: Row = [END, 'A', 15, 30],
  SIDE: Row = [END, 'C', 64, 20];

const known = new Map<string, readonly [id: number, street: (typeof STREETS)[number] | undefined]>();

const street = (name: string) => {
  let s = known.get(name);
  if (!s)
    known.set(
      name,
      (s = [
        [...name].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7),
        STREETS.find(q => q[0].test(name)),
      ]),
    );
  return s;
};

export function lampAt(name: string, hood: string, major: boolean, x: number, z: number): Lamp {
  const [id, s] = street(name),
    at = s?.[1] ? z : x;
  const row =
      (s?.slice(2) as Row[] | undefined)?.find(r => at < r[0]) ??
      HOODS.find(h => h[0].test(hood))?.[1] ??
      (major ? MAJOR : SIDE),
    [, lamps, sodium, neutral] = row;
  // lamps are changed block by block, so neighbours agree
  const dice = (salt: number) => hash2(id + salt, Math.floor((x + z) / 110)) / 4294967296,
    mix = lamps.split('/'),
    code = mix[Math.floor(dice(1) * mix.length)];
  const [tag, walk, white] = FAMILY[code],
    p = dice(2) * 100,
    src = p < sodium ? SODIUM : p < sodium + neutral ? LED3 : white;
  return { tag: code === 'C' && src === SODIUM ? 'cobra' : tag, walk, src };
}

export const PLAIN: Style = {
  paint: 0,
  lamp: { tag: 'led', walk: 0, src: LED4 },
  tram: false,
  major: true,
  name: '',
  hood: '',
};

const BLACK = /^(Front|Wellington|Yonge) Street|^Queens Quay/,
  TEAL = /Spadina/,
  TRAMS = /Spadina|^Queens Quay|^(King|Church) Street/;

/** downtown core: black poles */
const core = (x: number, z: number) => x > -500 && x < 240 && z > 130 && z < 770;

const chance = (x: number, z: number, cell: number, salt: number) =>
  hash2(Math.floor(x / cell) + salt * 7919, Math.floor(z / cell)) / 4294967296;

export function styleAt(ctx: Ctx | undefined, x: number, z: number): Style {
  if (!ctx) return PLAIN;
  const e = ctx.city.nearestRoad(x, z, undefined, 40)?.edge,
    name = e?.name ?? '',
    hood = ctx.city.hoodAt(x, z),
    major = !!e && e.limit >= 40 && e.width > 9;
  const scramble = Math.abs(x - 225) < 60 && Math.abs(z + 362) < 60,
    kingWest = /^King Street/.test(name) && x < -500 && x > -1700;
  const paint = scramble ? 1 : TEAL.test(name) && z > -1100 ? 2 : core(x, z) || kingWest || BLACK.test(name) ? 3 : 0;
  return { paint, lamp: lampAt(name, hood, major, x, z), tram: TRAMS.test(name), major, name, hood };
}

/** poles that take the street's paint */
export const PAINTED = new Set([
  'signal_mast',
  'signal_pole',
  'crossover',
  'lamp_cobra',
  'lamp_cobra_double',
  'catenary_pole',
]);

/** the look of one prop. `lit` of a hydro pole = it carries a lamp */
export function lookOf(type: string, s: Style, x: number, z: number, lit = false): Look {
  const { tag, walk, src } = s.lamp,
    light = [SOURCE_AXIS, src] as const,
    paint = [7, s.paint] as const;
  // axis 5 = paper on the pole: hardly any downtown, where crews scrape it off
  const paper = core(x, z) ? [[5, chance(x, z, 2, 3) < 0.25 ? 1 : 0] as const] : [];
  switch (type) {
    case 'lamp_cobra':
      return { tag, bits: [tag === 'square' ? [7, 3] : paint, light, [1, walk], ...paper] };
    case 'lamp_cobra_double':
      return { tag: /acorn|scroll|wave/.test(tag) ? 'acorn' : src === SODIUM ? 'cobra' : 'led', bits: [paint, light] };
    case 'lamp_highway':
      return { tag: /Don Valley|Bayview/.test(s.name) ? 'dvp' : 'davit', bits: [light] };
    case 'lamp_globe':
      return { tag: /Palmerston/.test(s.name) ? 'single' : 'cluster', bits: [light] };
    case 'lamp_acorn': {
      const lantern = /Cabbagetown|Distillery|Lawrence|Rosedale/.test(s.hood) || chance(x, z, 300, 5) < 0.6;
      return { tag: /Yorkville/.test(s.hood) ? 'blue' : lantern ? 'lantern' : 'acorn', bits: [light] };
    }
    case 'hydro_pole':
      return { bits: [[1, !lit ? 3 : tag === 'led' ? 1 : tag === 'cobra' ? 2 : 0], light] };
    case 'catenary_pole':
      return { tag: /^College/.test(s.name) ? 'conc' : 'steel', bits: [paint] };
    case 'signal_mast':
      return { bits: [paint, [3, s.tram ? 0 : 1], ...paper] };
    case 'signal_pole':
    case 'crossover':
      return { bits: [paint, ...paper] };
    // about half of the corners keep the old plate, whole blocks at a time
    case 'sign_street':
      return { tag: chance(x, z, 260, 9) < 0.45 ? 'acorn' : s.major ? 'big' : 'small' };
    default:
      return {};
  }
}

/** colour of the neighbourhood name on street signs: 1 blue, 2 green, 3 red */
export const hoodInk = (hood: string) =>
  1 + (hash2(hood.length * 131 + (hood.charCodeAt(0) || 0), hood.charCodeAt(hood.length >> 1) || 0) % 3);
