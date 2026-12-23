import { clamp, lerp } from '../core/math';

/** Share of rooms, shops and signs that are lit, by use and hour: the only place where the clock decides about
 *  artificial light in buildings. 17 h to 7 h: docs/research/facades.md section 9.1 (weekday, dark sky). 8 h to 16 h:
 *  estimates. Shaders read it as litShare(USE_..) from common/hours.wgsl. */
export const USES = [
  'condo',
  'condoDim',
  'slab',
  'slabDim',
  'house',
  'flat',
  'officeOld',
  'officeNew',
  'loft',
  'shop',
  'display',
  'bar',
  'sign',
  'hospital',
  'campus',
  'hotel',
] as const;

export type Use = (typeof USES)[number];

// percent at 0 h .. 23 h
const T: Record<Use, number[]> = {
  //          0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15  16  17  18  19  20  21  22  23
  condo: [21, 14, 8, 5, 4, 5, 13, 25, 24, 18, 15, 14, 14, 14, 14, 16, 20, 25, 33, 38, 40, 38, 34, 29],
  condoDim: [11, 7, 4, 3, 2, 5, 13, 25, 18, 12, 10, 9, 9, 9, 9, 10, 11, 13, 17, 20, 21, 20, 18, 15],
  slab: [18, 11, 7, 5, 4, 5, 13, 25, 24, 20, 18, 17, 17, 17, 17, 19, 23, 29, 38, 44, 46, 42, 36, 27],
  slabDim: [6, 4, 2, 2, 1, 5, 13, 25, 16, 10, 8, 7, 7, 7, 7, 8, 9, 10, 13, 15, 16, 15, 12, 9],
  house: [13, 8, 5, 4, 3, 5, 13, 25, 22, 16, 13, 12, 12, 12, 12, 14, 18, 24, 31, 36, 38, 34, 28, 21],
  flat: [7, 4, 3, 2, 1, 5, 13, 25, 16, 9, 7, 6, 6, 6, 6, 7, 8, 10, 13, 15, 16, 15, 13, 10],
  officeOld: [28, 25, 25, 25, 25, 25, 32, 60, 82, 92, 94, 94, 94, 94, 94, 94, 93, 90, 85, 70, 58, 50, 42, 34],
  officeNew: [12, 11, 11, 11, 10, 14, 18, 50, 76, 88, 90, 90, 90, 90, 90, 90, 90, 90, 80, 55, 40, 30, 22, 16],
  loft: [12, 10, 8, 9, 9, 10, 10, 25, 48, 70, 78, 80, 80, 80, 80, 80, 78, 75, 62, 46, 36, 30, 24, 18],
  shop: [6, 5, 4, 4, 4, 4, 14, 25, 48, 76, 93, 97, 97, 97, 97, 97, 97, 95, 88, 70, 50, 32, 18, 10],
  display: [35, 32, 28, 27, 27, 26, 26, 25, 25, 25, 25, 25, 26, 28, 32, 38, 46, 55, 55, 55, 55, 55, 48, 42],
  bar: [50, 42, 35, 4, 5, 7, 8, 10, 20, 30, 42, 68, 88, 90, 86, 82, 85, 90, 95, 100, 97, 95, 85, 65],
  sign: [50, 45, 43, 42, 42, 42, 42, 42, 50, 64, 76, 80, 80, 80, 80, 82, 86, 90, 90, 90, 90, 84, 72, 59],
  hospital: [42, 41, 41, 41, 40, 48, 55, 75, 86, 88, 88, 88, 88, 88, 88, 88, 87, 85, 81, 76, 72, 64, 55, 48],
  campus: [15, 14, 14, 13, 13, 12, 23, 35, 62, 80, 86, 86, 86, 86, 86, 85, 83, 80, 71, 62, 55, 48, 38, 28],
  hotel: [20, 15, 9, 9, 10, 10, 22, 36, 32, 24, 18, 16, 16, 16, 16, 18, 26, 35, 39, 42, 44, 46, 42, 32],
};

/** uses where people switch the light on because it gets dark; the rest burn by day as well */
const BY_DARKNESS = new Set<Use>(['condo', 'condoDim', 'slab', 'slabDim', 'house', 'flat', 'hotel', 'display']);

const at = (t: number[], h: number) => {
  h = ((h % 24) + 24) % 24;
  const i = Math.floor(h);
  return lerp(t[i], t[(i + 1) % 24], h - i) / 100;
};

/** 0 Sunday .. 6 Saturday. The game year is 2026. */
export const weekday = (doy: number) => (3 + Math.floor(doy)) % 7;

/** Fills out[0..15] in the order of USES. dark 0 full daylight .. 1 night. */
export function litShares(hour: number, doy: number, dark: number, out: Float32Array | number[]) {
  const early = hour < 5,
    day = weekday(early ? doy + 6 : doy),
    party = day === 5 || day === 6; // hours after midnight belong to the evening before
  const off = (d: number) => (d % 7 === 0 || d % 7 === 6 ? 0.4 : 1),
    office = early ? off(day) : lerp(off(day + 6), off(day), clamp((hour - 5) / 3, 0, 1));
  for (let i = 0; i < 16; i++) {
    const u = USES[i];
    let h = hour;
    if (party && (i < 6 || u === 'bar') && (hour >= 20 || hour < 6))
      h -= hour >= 20 ? Math.min(1, hour - 20) : Math.min(1, 6 - hour); // Friday and Saturday run an hour later
    let s = at(T[u], h);
    if (u === 'officeOld' || u === 'officeNew') s *= office;
    if (BY_DARKNESS.has(u)) s *= lerp(0.22, 1, clamp(dark, 0, 1));
    out[i] = s;
  }
  return out;
}

/** Mean share of lit windows over the whole city, for whoever draws an average instead of single windows. */
export const cityShare = (s: ArrayLike<number>) =>
  0.36 * (s[0] + 0.35 * s[1]) + 0.18 * (s[2] + 0.35 * s[3]) + 0.14 * s[4] + 0.17 * s[6] + 0.15 * s[7];
