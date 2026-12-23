/** Lights people put up for the look of them.
 *  Holidays, end of November to the second week of January: strings of bulbs along eaves, gables, porches, shop
 *  cornices and balconies, wreaths on doors. All year: strings and LED strips on a few balconies, lamps that wash the
 *  piers of banks and converted warehouses. They burn while the signs of the city do, so also in the dark hour before a
 *  winter sunrise. */
import { hash2, rng } from '../../../core/rng';
import type { ShopPlace } from '../../facades/shops';
import { sleepy, type Season } from '../pen';
import { frameOf, type Site } from '../site';
import { C, clamp, Frame, ink, opts, pick, weighted, type Kit, type RGB } from './common';

const WARM: RGB = [1, 0.58, 0.26],
  COLD: RGB = [0.72, 0.85, 1],
  LED: RGB[] = [
    [0.35, 0.1, 1],
    [0.08, 0.2, 1],
    [0.08, 0.2, 1],
    [1, 0.08, 0.5],
    [1, 0.05, 0.03],
  ];

/** black = every bulb another colour */
const GLOW: readonly (readonly [RGB, number])[] = [
  [WARM, 10],
  [COLD, 3],
  [[0, 0, 0], 6],
  [[0.1, 0.28, 1], 1.2],
  [[1, 0.06, 0.03], 0.8],
];

/** Bulbs from one point of a wall to another. who = the building or home: its number says when they are switched off */
export function bulbs(
  f: Frame,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  d: number,
  kind: 'string' | 'icicle' | 'strip',
  glow: RGB,
  who: number,
  season: Season = 'lights',
) {
  const L = u1 - u0,
    gap = kind === 'icicle' ? 0.11 : 0.2,
    n = Math.max(1, Math.ceil(L / (gap * 23))),
    w = L / n;
  if (L < 0.5) return;
  f.pen.only(season, () => {
    for (let i = 0; i < n; i++)
      f.put(
        'rail',
        u0 + i * w,
        y0 + ((y1 - y0) * i) / n,
        d,
        w,
        1,
        1,
        sleepy(ink(glow, clamp(Math.round(w / gap), 2, 24))),
        (who & 0x3ffff) | opts('rail', kind),
        0,
        (y1 - y0) / n,
      );
  });
}

/** Decorates the roof of a house: about one in three takes part. Returns the colour of its lights for the porch, or
 *  null */
export function festive(s: Site, pen: Frame['pen']): RGB | null {
  const r = rng(hash2(s.b, 1225));
  if (r() > 0.32) return null;
  const glow = weighted(r, GLOW),
    kind = (glow === WARM || glow === COLD) && r() < 0.35 ? 'icicle' : 'string';
  if (r() > 0.62) return glow;
  for (const e of s.bands)
    if (e.hi - e.lo < 0.24 && -e.rz * s.fx + e.rx * s.fz > 0.8)
      // along the gutter
      bulbs(new Frame(pen, e.x, e.z, e.rx, e.rz), 0.04, e.w - 0.04, e.hi - 0.1, e.hi - 0.1, 0.145, kind, glow, s.b);
  for (const g of s.gables)
    if (g.front && g.w > 2) {
      const f = new Frame(pen, g.x, g.z, g.rx, g.rz),
        y = g.y - 0.07,
        top = y + g.rise;
      bulbs(f, 0, g.w / 2, y, top, 0.09, 'string', glow, s.b);
      bulbs(f, g.w / 2, g.w, top, y, 0.09, 'string', glow, s.b);
    }
  return glow;
}

export function wreath(s: Site, f: Frame) {
  const D = s.door!;
  if (rng(hash2(s.b, 1226))() < 0.34)
    f.pen.only('lights', () =>
      f.put('wall', D.u, s.base + D.lift + 1.52, 0.01, 1, 1, 1, ink(C.red), s.b | opts('wall', 'wreath')),
    );
}

/** one shop in six, along the edge of its cornice */
export function shopLights(s: Site, p: ShopPlace, f: Frame, y: number) {
  const r = rng(hash2(p.slot, 1225));
  if (r() < 0.16) bulbs(f, 0.08, p.w - 0.08, y, y, 0.29, 'string', r() < 0.6 ? WARM : weighted(r, GLOW), s.b);
}

/** On the handrail of a balcony, whatever the neighbours do: 3 % all year, 6 % more for the holidays. home = a number
 *  for the flat */
export function balconyLights(f: Frame, u0: number, u1: number, y: number, d: number, home: number, r: () => number) {
  const q = r();
  if (q < 0.022) bulbs(f, u0, u1, y, y, d, 'string', q < 0.017 ? WARM : COLD, home, 'always');
  else if (q < 0.03) bulbs(f, u0, u1, y - 0.05, y - 0.05, d - 0.02, 'strip', pick(r, LED), home, 'always');
  else if (q < 0.09) bulbs(f, u0, u1, y, y, d, 'string', weighted(r, GLOW), home);
}

/** Lamps at first-floor height that throw light up and down the piers of a stone front, or only up the brick of a
 *  converted warehouse (facades.md 9.4) */
export function washed(s: Site, k: Kit) {
  const brick = s.cls === 'warehouse' || s.cls === 'podium_condo',
    share = s.cls === 'limestone_bank' ? 0.25 : brick ? 0.12 : /institutional_stone|church/.test(s.cls) ? 0.1 : 0;
  if (rng(hash2(s.seed, 288))() > share) return;
  const hours = { seed: s.b, use: 0, open: 0 },
    up = brick ? 2.9 : 3.9,
    tone: RGB = [1, 0.74, 0.45];
  for (const w of s.fronts) {
    if (w.shop || w.len < 4 || (w.bottom ?? 0) > 1 || w.out < -1.5 || w.g.n < 2) continue;
    const f = frameOf(k.pen, w),
      step = Math.max(1, Math.ceil(2.6 / w.g.w)),
      y = (k.ground(f.px(w.len / 2, 1), f.pz(w.len / 2, 1), s.base + 1)?.y ?? s.base) + up;
    if (y > s.base + w.top - 2) continue;
    for (let i = 0; i <= w.g.n; i += step) {
      const u = clamp(w.g.m + i * w.g.w, 0.3, w.len - 0.3);
      f.put('wall', u, y, 0.02, 1, 1, 1, sleepy(ink(C.brown)), s.b | opts('wall', 'wash'));
      f.lamp(u, y + 0.2, 0.24, tone, 520, 11, hours, 1);
      if (!brick) f.lamp(u, y - 0.2, 0.24, tone, 300, 7, hours, -1);
    }
  }
}
