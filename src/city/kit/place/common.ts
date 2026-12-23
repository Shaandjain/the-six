/** Things several kinds of building share: railings, stairs, pipes, wall units, and what the ground in front of a wall
 *  is like. */
import { clamp } from '../../../core/math';
import { hash2, hashU32, pick, weighted } from '../../../core/rng';
import { USES, type Use } from '../../../render/hours';
import type { FacadesApi } from '../../facades';
import { openingAt, type Opening } from '../../facades/layout';
import { OPEN } from '../../facades/model';
import { TRADE, type ShopPlace } from '../../facades/shops';
import { opts, OPTIONS } from '../format';
import { Frame, hex, ink, luma, mixRGB, type Pen, type RGB } from '../pen';
import { solidAt, type GroundAt, type Site, type Wall } from '../site';
import type { Hours, SignBook } from '../signs';

export interface Kit {
  tile: string;
  pen: Pen;
  signs: SignBook;
  ground: GroundAt;
  facades: FacadesApi;
  /** names of a building's street and neighbourhood, '' = unknown */
  street: (b: number) => string;
  hood: (b: number) => string;
  /** metres from a point to the edge of the nearest walkway */
  walks: (x: number, z: number) => number;
}

/** The signs, lamps and bulbs of a shop go off together with its window: these are the numbers of the facade shader. */
export function hoursOf(p: ShopPlace): Hours {
  const seed = hash2(p.slot, 5),
    d = p.design as ShopPlace['design'] & { use?: Use; early?: number },
    late = p.trade === TRADE.restaurant || p.trade === TRADE.bar || p.trade === TRADE.entertainment;
  return {
    seed,
    use: USES.indexOf(d.use ?? (late ? 'bar' : 'shop')),
    open: (hashU32(seed) / 4294967296) * (d.early ?? 1),
  };
}

/** kinds of railing and fence; strings of bulbs share their piece but hang through bulbs() */
type Rail = Exclude<(typeof OPTIONS)['rail'][number], 'string' | 'icicle' | 'strip'>;

export const C = {
  white: hex(0xe6e3d9),
  cream: hex(0xd8ccae),
  green: hex(0x2c4637),
  black: hex(0x191a1b),
  brown: hex(0x4b3526),
  grey: hex(0x7c8083),
  pale: hex(0xb9bab6),
  red: hex(0x642822),
  blue: hex(0x3a5364),
  cedar: hex(0x8a5a35),
  galv: hex(0xa3a6a8),
  slate: hex(0x4a4d52),
};

export const flat = (a: number, b: number, t: number) => a + (b - a) * t;

/** the same shade a little lighter or darker, so that no two houses match exactly */
export const shade = (c: RGB, r: () => number, k = 0.12): RGB => {
  const f = 1 + (r() - 0.5) * 2 * k;
  return [clamp(c[0] * f, 0, 0.84), clamp(c[1] * f, 0, 0.84), clamp(c[2] * f, 0, 0.84)];
};

export const plainWall = (s: Site) => !/^brick$/.test(s.style.skin);

const PAVED = new Set(['asphalt', 'concrete', 'cobble', 'paint', 'rail', 'metal']);

export interface Yard {
  /** from the wall to the pavement, m (0 = the wall stands on the pavement) */
  depth: number;
  y: (d: number) => number;
  /** nothing known about the ground */
  blind: boolean;
  /** concrete instead of a garden */
  paved: boolean;
}

/** Walks from a wall towards the street and reports where the pavement begins. Concrete before the edge of a walkway
 *  still belongs to the house. */
export function survey(k: Kit, f: Frame, u: number, y: number, max = 15): Yard {
  const ys: number[] = [],
    step = 0.5;
  let depth = max,
    blind = false,
    last = y,
    hard = 0;
  for (let i = 0; i <= max / step; i++) {
    const d = 0.4 + i * step,
      x = f.px(u, d),
      z = f.pz(u, d),
      g = k.ground(x, z, last + 0.6);
    if (!g) {
      blind = i === 0;
      break;
    }
    last = g.y;
    ys.push(g.y);
    const firm = PAVED.has(g.tag),
      gap = firm && g.tag !== 'asphalt' ? k.walks(x, z) : 0;
    if (!firm) continue;
    if (gap > 0.15 && gap < 6) {
      hard++;
      continue;
    } // 6 = no walkway near: then all paving counts
    if (i === 0) {
      depth = 0;
      break;
    }
    if (depth === max) {
      depth = i === 1 ? 0 : d - step * 0.5;
      if (i > 1) break;
    }
  }
  const at = (d: number) => {
    if (!ys.length) return y;
    const q = clamp((d - 0.4) / step, 0, ys.length - 1),
      i = Math.floor(q);
    return ys[i] + ((ys[i + 1] ?? ys[i]) - ys[i]) * (q - i);
  };
  return { depth: blind ? 0 : depth, y: at, blind, paved: hard * 2 > ys.length };
}

const PITCH: Record<Rail, number> = {
    picket: 0.115,
    turned: 0.125,
    iron: 0.12,
    board: 0.145,
    spear: 0.125,
    steel: 1,
    glass: 1,
    slat: 1,
    lights: 1,
  },
  SPAN: Partial<Record<Rail, number>> = { steel: 1.5, glass: 1.5, slat: 1.8, lights: 4.6 };

/** Railing from a to b at distance d in front of the wall (or outwards when b is a distance): split so that no piece is
 *  longer than the model can fill. */
export function rail(
  f: Frame,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  d: number,
  h: number,
  kind: Rail,
  tint: RGB,
  b: number,
) {
  const L = u1 - u0;
  if (L < 0.12) return;
  const n = Math.max(1, Math.ceil(L / (SPAN[kind] ?? 2.4))),
    w = L / n;
  for (let i = 0; i < n; i++)
    f.put(
      'rail',
      u0 + i * w,
      y0 + ((y1 - y0) * i) / n,
      d,
      w,
      h,
      1,
      ink(tint, clamp(Math.round(w / PITCH[kind]), 2, 24)),
      b | opts('rail', kind),
      0,
      (y1 - y0) / n,
    );
}

/** the same at right angles to the wall, from distance d0 out to d1 */
export function sideRail(
  f: Frame,
  u: number,
  d0: number,
  d1: number,
  y0: number,
  y1: number,
  h: number,
  kind: Rail,
  tint: RGB,
  b: number,
) {
  rail(new Frame(f.pen, f.px(u, d0), f.pz(u, d0), -f.rz, f.rx), 0, d1 - d0, y0, y1, 0, h, kind, tint, b);
}

/** Stairs down from a floor at distance d. Returns how far they reach. */
export function stairs(
  f: Frame,
  u: number,
  w: number,
  top: number,
  ground: number,
  d: number,
  o: { stone?: boolean; skirt?: boolean; tint: RGB; b: number; plain?: boolean },
) {
  const rise = top - ground;
  if (rise < 0.1) return 0;
  const n = clamp(Math.round(rise / 0.185), 1, 8),
    run = n * (o.stone ? 0.3 : 0.27);
  f.put(
    'steps',
    u + w / 2,
    ground,
    d + run,
    w,
    rise,
    run,
    ink(o.tint, n, o.plain),
    o.b | (o.skirt ? opts('steps', 'stone', 'skirt') : opts('steps', o.stone ? 'stone' : 'wood')),
    2,
  );
  return run;
}

export function downspout(f: Frame, u: number, y0: number, y1: number, tint: RGB, b: number) {
  if (y1 - y0 > 1.5)
    f.put(
      'pipe',
      u,
      y0,
      0,
      1,
      y1 - y0,
      1,
      ink(tint, clamp(Math.round((y1 - y0) / 1.8), 2, 12)),
      b | opts('pipe', 'down'),
    );
}

/** Openings of a wall that are windows and not hidden behind another part of the building. */
export function windows(s: Site, w: Wall, from = 0): Opening[] {
  const out: Opening[] = [];
  for (let k = Math.max(from, w.g.k0); k < w.g.nf; k++)
    for (let i = 0; i < w.g.n; i++) {
      const o = openingAt(s.plan, w, w.g, i, k);
      if (!o || o.kind !== OPEN.window) continue;
      const u = (o.u0 + o.u1) / 2;
      if (!solidAt(s, w.x + w.dx * u + w.nx * 0.35, w.z + w.dz * u + w.nz * 0.35, s.base + (o.v0 + o.v1) / 2))
        out.push(o);
    }
  return out;
}

const TOYS = [
  hex(0xc23a2a),
  hex(0x2f5d8a),
  hex(0x3f7a4a),
  hex(0xd8a320),
  hex(0x8d8f90),
  hex(0x27282a),
  hex(0x7b4a2e),
  hex(0xb9bab6),
];

/** One to three things on a floor between u0 and u1, d0 to d1 in front of the wall. */
export function clutter(
  f: Frame,
  u0: number,
  u1: number,
  y: number,
  d0: number,
  d1: number,
  b: number,
  r: () => number,
  guard = -1,
) {
  const w = u1 - u0;
  if (w < 1.3 || d1 - d0 < 0.7) return;
  const at = (o: Parameters<typeof opts<'stuff'>>[1], u: number, d: number, face: number, tint: RGB) => {
      const a = f.rx * Math.cos(face) - f.rz * Math.sin(face),
        c = f.rx * Math.sin(face) + f.rz * Math.cos(face);
      f.pen.put('stuff', f.px(u, d), y, f.pz(u, d), a, c, 1, 1, 1, ink(tint), b | opts('stuff', o));
    },
    mid = (d0 + d1) / 2,
    col = pick(r, TOYS);
  const kind = r();
  if (kind < 0.45) {
    const u = u0 + 0.6 + (w - 1.2) * r();
    at('chair', u - 0.45, mid, -0.5 - 0.4 * r(), col);
    if (w > 2) {
      at('table', u + 0.2, mid, 0, C.black);
      at('chair', u + 0.85, mid, 0.6 + 0.4 * r(), col);
    }
  } else if (kind < 0.62) at('bike', u0 + 0.5 + (w - 1) * r(), mid + 0.1, Math.PI / 2 + 0.1 * r(), col);
  else if (kind < 0.75) at('box', u0 + 0.8 + (w - 1.6) * r(), d0 + 0.35, 0, shade(C.brown, r));
  else if (kind < 0.86) at('bbq', u0 + 0.7 + (w - 1.4) * r(), mid, 0, C.black);
  for (let i = r() < 0.45 ? 1 + Math.floor(2.5 * r()) : 0; i > 0; i--)
    f.pen.only(r() < 0.2 ? 'always' : 'warm', () =>
      at('plant', u0 + 0.25 + (w - 0.5) * r(), d1 - 0.28, 6 * r(), C.brown),
    );
  if (guard >= 0 && r() < 0.07)
    f.put(
      'stuff',
      u0 + 0.6 + (w - 1.2) * r(),
      y,
      guard,
      1,
      1,
      1,
      ink(shade(pick(r, TOYS), r)),
      b | opts('stuff', 'towel'),
    );
}

/** Window or railing box: full of flowers in summer, bare soil in winter. */
export function flowerBox(f: Frame, u: number, y: number, d: number, w: number, tint: RGB, b: number) {
  const put = (o: number) => f.put('flowers', u, y, d, w, 0.4, 0.24, ink(tint), b | o);
  f.pen.only('warm', () => put(opts('flowers', 'box', 'bloom')));
  f.pen.only('cold', () => put(opts('flowers', 'box')));
}

/** the three carts every house in Toronto has: recycling, garbage, and the small green one */
export function bins(f: Frame, u: number, y: number, d: number, b: number, r: () => number) {
  for (const [i, c] of [
    [0, 0x1f4a86],
    [1, 0x35373a],
    [2, 0x2c6637],
  ] as const)
    if (r() < 0.85)
      f.put(
        'stuff',
        u + i * 0.72,
        y,
        d,
        i === 2 ? 0.72 : 1,
        i === 2 ? 0.82 : 1,
        i === 2 ? 0.72 : 1,
        ink(hex(c)),
        b | opts('stuff', 'bin'),
      );
}

/** Paint of porches and wooden trim: mostly the colour of the building's own trim. */
export const woodPaint = (s: Site, r: () => number): RGB => {
  const t = s.style.trim as RGB;
  return r() < 0.62
    ? shade(t, r, 0.06)
    : shade(
        weighted(r, [
          [C.white, 5],
          [C.cream, 2],
          [C.green, 0.8],
          [C.black, 0.8],
          [C.brown, 0.9],
          [C.grey, 0.7],
          [C.red, 0.5],
          [C.blue, 0.4],
        ] as const),
        r,
      );
};

export const ironPaint = (r: () => number): RGB =>
  weighted(r, [
    [C.black, 7],
    [C.white, 1.2],
    [C.green, 0.8],
    [C.brown, 0.6],
  ] as const);

export { clamp, hex, ink, luma, mixRGB, opts, pick, weighted, Frame, type RGB };
