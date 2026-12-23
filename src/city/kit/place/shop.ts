/** Main streets: cornices, awnings, gooseneck lamps, parapet gables, oriels, fire escapes, window units and pipes.
 *  Signs: shopsigns.ts. Sizes and shares: docs/research/facades.md sections 6 (F07, F18, F19), 7 and 8, photos in
 *  .cache/refs/facades. */
import { hash01, hash2, hashU32, rng } from '../../../core/rng';
import { openingAt } from '../../facades/layout';
import { FAMILY, FLAG, KIND, OPEN, SHOPBIT, SIGN } from '../../facades/model';
import { TRADE, type ShopPlace } from '../../facades/shops';
import { flagged, frameOf, solidAt, type Site, type Wall } from '../site';
import {
  C,
  clamp,
  downspout,
  Frame,
  hex,
  hoursOf,
  ink,
  opts,
  pick,
  plainWall,
  shade,
  weighted,
  windows,
  type Kit,
  type RGB,
} from './common';
import { shopLights } from './glow';
import { patio } from './patio';
import { broken, moreSigns, type Maker } from './shopsigns';
import { habit } from './streets';

/** cloth, letters, stripes: section 7 of the dossier (A1 to A7) */
const CLOTH: readonly (readonly [readonly [number, number, number?], number])[] = [
  [[0x272728, 0xf0ede4], 33],
  [[0x274b38, 0xf0e8d0], 12],
  [[0x612730, 0xf0e2c0], 11],
  [[0xa03030, 0xffffff], 8],
  [[0xa03030, 0xffffff, 0xe6e3da], 8],
  [[0xc57930, 0x2a1c10], 5],
  [[0xd9d6cc, 0x2b2b2b], 6],
  [[0x8b8e90, 0xffffff], 5],
  [[0x243a5e, 0xffffff], 4],
  [[0x274b38, 0xf0e8d0, 0xe6e3da], 3],
  [[0x2a2a2b, 0xffffff, 0xd9d6cc], 5],
];

/** a grocer or café is likelier to have an awning than a bank. The rest makes up for fronts that are too low for one */
const CLOTHED = (t: number) =>
  t === TRADE.bank || t === TRADE.gallery
    ? 0.4
    : t === TRADE.grocer || t === TRADE.cafe || t === TRADE.restaurant
      ? 1.5
      : 1.15;

const old = (s: Site) => s.era <= 3;
/** height of the cornice over a sign band that ends at y */
const capOf = (s: Site, y: number) => clamp((s.plan.G - y) / 1.12, 0.12, 0.4);

/** Everything that hangs on one storefront. */
export function storefront(s: Site, k: Kit, p: ShopPlace, n: number) {
  const q = p.design;
  if (p.trade === TRADE.none || p.trade === TRADE.lobby || p.trade === TRADE.door || p.trade === TRADE.loading) return;
  const r = rng(hash2(s.seed, n * 7 + 3)),
    f = new Frame(k.pen, p.pos[0], p.pos[2], p.dir[0], p.dir[1]),
    base = s.base,
    top = s.plan.G,
    H = habit(k.street(s.b), k.hood(s.b)),
    hours = hoursOf(p),
    vacant = p.trade === TRADE.vacant,
    modern = (q.bits & SHOPBIT.modern) > 0;
  const make: Maker = o =>
    (k.signs.add(k.tile, {
      font: q.font,
      layout: 0,
      light: 0,
      glow: 0,
      hours,
      ...o,
      text: o.text ?? '',
      building: s.b,
    }) &
      0x3ffff) >>>
    0;
  // cornice over the sign band with its consoles, goosenecks that light a painted sign
  const lamps = q.sign === SIGN.spots && r() < 0.8;
  if (!modern || lamps) {
    const parts = Math.max(1, Math.round(p.w / 12)),
      L = p.w / parts,
      id =
        make({ w: 1, h: 1, ground: q.wood, ink: hex(0xffd9a0) }) |
        (modern ? opts('front', 'plain') : opts('front', 'mould')) |
        (!modern && q.pier > 0.15 && old(s) && r() < 0.55 ? opts('front', 'console') : 0) |
        (lamps ? opts('front', 'lamps') : 0);
    const tall = capOf(s, q.band1);
    for (let i = 0; i < parts; i++) {
      f.put('front', i * L, base + q.band1, 0.01, L, tall, 0.27, ink(q.wood, clamp(Math.round(L / 1.25), 1, 12)), id);
      if (lamps) f.lamp((i + 0.5) * L, base + q.band1 + 0.3, 1, [1, 0.8, 0.55], 70, 6.5, hours);
    }
    if (!modern && !vacant) shopLights(s, p, f, base + q.band1 + tall);
  }
  // awning: from the top of the glass down to 2.35 m above the pavement
  const drop = clamp(q.band0 - q.pave - 2.35, 0, 1.1);
  let out = 0;
  // the cut-off corner of the shop beside it: its door, perhaps its blade sign
  if (p.trade === TRADE.entrance) return void moreSigns(s, k, p, f, r, H, hours, make, 0);
  if (!vacant && drop > 0.42 && r() < H.awning * CLOTHED(p.trade) * (modern ? 0.7 : 1)) {
    const [cloth, text, stripe] = weighted(r, CLOTH),
      pieces = Math.max(1, Math.round(p.w / 5.2)),
      m = q.pier * 0.6,
      w = (p.w - 2 * m) / pieces,
      kind = weighted(r, [
        ['shed', modern ? 3 : 6],
        ['open', 3.4],
        ['dome', 0.5],
      ] as const);
    out = 0.9 + 0.55 * r();
    for (let i = 0; i < pieces; i++) {
      const id = make({
        text: r() < 0.62 && i === pieces >> 1 ? q.name : '',
        w,
        h: 0.24,
        ground: shade(hex(cloth), r, 0.18),
        ink: hex(text),
        second: stripe === undefined ? undefined : hex(stripe),
        line: stripe === undefined ? 0 : 0.15 + 0.05 * r(),
        flap: 0.13 + 0.02 * r(),
      });
      f.put(
        'awning',
        m + i * w + 0.03,
        base + q.band0 - drop,
        0.02,
        w - 0.06,
        drop,
        out,
        ink(C.white, Math.max(2, Math.round(w / 0.8))),
        id |
          (kind === 'open'
            ? opts('awning', 'open', 'arms')
            : kind === 'dome'
              ? opts('awning', 'dome')
              : opts('awning', 'shed')) |
          (kind !== 'open' && r() < 0.3 ? opts('awning', 'scallop') : 0),
      );
    }
  }
  if (vacant) {
    if (r() < 0.5) lease(f, p.w, base + q.band0, make, r);
    return;
  }
  k.pen.outside(() => patio(s, k, p, n, out));
  moreSigns(s, k, p, f, r, H, hours, make, out);
}

/** For-lease board across an empty window */
function lease(f: Frame, w: number, y: number, make: Maker, r: () => number) {
  const W = Math.min(2.4, w * 0.5),
    id = make({
      text: r() < 0.6 ? 'FOR LEASE' : 'RETAIL FOR LEASE',
      w: W,
      h: 0.7,
      ground: hex(pick(r, [0xf1efe8, 0xc22a22, 0x1d4a7e])),
      ink: hex(0x151515),
      font: 0,
      line: 0.02,
    });
  f.put('sign', (w - W) * (0.2 + 0.6 * r()), y - 1.7, 0.05, W, 0.7, 0.05, ink(C.white), id | opts('sign', 'flat'));
}

/** The wall above the shops: cornice, what stands on the parapet, oriel, pipes and units. */
export function* mainFront(s: Site, k: Kit): Generator<void> {
  const r = rng(hash2(s.seed, 877)),
    b = s.b,
    st = s.style,
    plain = plainWall(s),
    flat = !flagged(s, 'pitched_roof') && !flagged(s, 'mansard'),
    row = s.cls === 'shop_row';
  if (flat) yield* cornices(s, k, r);
  for (const w of s.fronts) {
    if (w.len < 1.6 || w.shop) continue;
    const f = frameOf(k.pen, w),
      top = s.base + w.top,
      main = w.out > -1.2;
    if (!flat || !main || w.len < 3.2 || w.len > 16 || !row || !old(s)) continue;
    const q = r(),
      T = ink(st.wall as RGB, 1, plain);
    if (q < 0.34)
      f.put(
        'crown',
        0,
        top - 0.01,
        0,
        w.len,
        0.55 + 0.5 * r(),
        1,
        T,
        b |
          opts(
            'crown',
            weighted(r, [
              ['pediment', 3],
              ['step', 2.2],
              ['arch', 1.6],
            ] as const),
          ) |
          (r() < 0.4 ? opts('crown', 'pier') : 0) |
          (r() < 0.12 ? opts('crown', 'ball') : 0),
      );
    else if (q < 0.62)
      f.put(
        'crown',
        0,
        top - 0.01,
        0,
        w.len,
        0.5,
        1,
        T,
        b | opts('crown', 'pier') | (r() < 0.15 ? opts('crown', 'ball') : 0),
      );
  }
  const w = s.fronts.filter(q => q.out > -1.2 && !q.shop && q.g.nf > 0).sort((a, c) => c.len - a.len)[0];
  if (!w) return;
  const f = frameOf(k.pen, w),
    paint: RGB = r() < 0.7 ? shade(st.trim as RGB, r) : pick(r, [C.black, C.green, C.white, C.brown, C.red]);
  let taken = -1;
  if (
    row &&
    s.era <= 2 &&
    !s.board &&
    !flagged(s, 'front_bay') &&
    w.g.n >= 1 &&
    w.g.w > 1.35 &&
    w.len > 3.6 &&
    r() < 0.17
  ) {
    // timber oriel over the shop
    // its foot hangs .42 m under its floor and must stay above the cornice of the shop
    const i = Math.floor(w.g.n / 2),
      o = openingAt(s.plan, w, w.g, i, 0);
    if (o) {
      const W = clamp(2 * (w.g.w - (o.u1 - o.u0) / 2 - 0.1), 1.7, 2.7),
        N = w.g.nf >= 2 && r() < 0.6 ? 2 : 1,
        F = s.plan.F,
        up = clamp(Math.max(0, ...s.shops.map(p => p.design.band1 + capOf(s, p.design.band1))) + 0.45 - w.g.g, 0, 0.7);
      taken = i;
      f.put(
        'oriel',
        w.g.m + (i + 0.5) * w.g.w - W / 2,
        s.base + w.g.g + up,
        0,
        W,
        F * N - up,
        0.72 + 0.12 * r(),
        ink(paint, N),
        b | opts('oriel', 'body', 'base') | opts('oriel', N < w.g.nf || r() < 0.5 ? 'hip' : 'crown'),
      );
    }
  }
  fittings(s, w, f, r, taken);
  if (row || s.cls === 'walkup') {
    const u = r() < 0.5 ? 0.14 : w.len - 0.14;
    if (r() < 0.75)
      downspout(
        f,
        u,
        s.base + (s.shops.length ? s.plan.G : 0) + 0.15,
        s.base + w.top - s.plan.parapet - 0.25,
        r() < 0.6 ? C.black : shade(pick(r, [C.brown, C.white, C.galv]), r),
        b,
      );
  }
}

/** Cornices on every street wall that has a drawn one, in the same place and with the same divisions (`cornice()` in
 *  the facade shader). When none is missing the drawn ones can go. */
export function* cornices(s: Site, k: Kit, r: () => number): Generator<void> {
  const st = s.style,
    P = s.plan.parapet,
    pc = st.cornice,
    civic = s.plan.family === FAMILY.civic;
  if (pc < 0.12 || P < (civic ? 0.3 : 0.2)) return;
  let any = 0;
  const high = !civic && P > 0.75 && hash01(hashU32((Math.imul(s.b, 2654435761) + s.plan.seed16) | 0) ^ 3, 9) < 0.45,
    h = civic ? Math.min(P * 0.75, 1.3) : high ? P * 0.55 : P,
    bracket = !civic && (st.flags & FLAG.bracket) > 0,
    corbel = !civic && (st.flags & FLAG.corbel) > 0,
    stone = civic || /ashlar|stonePanel|precast/.test(st.skin),
    step = stone && !bracket ? 0.7 : bracket ? 0.62 : 0.42,
    more = bracket && r() < 0.5,
    fine = r() < 0.6,
    toothed = r() < 0.4;
  for (const w of s.fronts) {
    if (w.shop || (w.bottom ?? 0) > w.top - 1) continue;
    if (++any % 12 === 0) yield;
    const f = frameOf(k.pen, w); // a shop window has its own (`front`)
    // the mesh already has a deep block under the parapet: brackets stand in front of it, the moulding caps it
    const block = s.bands.find(e => {
      const u = (e.x - w.x) * w.dx + (e.z - w.z) * w.dz,
        d = (e.x - w.x) * w.nx + (e.z - w.z) * w.nz;
      return (
        e.hi - e.lo > 0.35 &&
        e.w > 1.6 &&
        d > 0.15 &&
        d < 0.6 &&
        Math.abs(e.rx * w.dx + e.rz * w.dz) > 0.98 &&
        u < w.len - 0.5 &&
        u + e.w > 0.5 &&
        Math.abs(e.hi - s.base - w.top) < 1.2
      );
    });
    if (block) {
      const n = Math.max(1, Math.ceil(block.w / 19)),
        L = block.w / n,
        g = new Frame(k.pen, block.x, block.z, block.rx, block.rz),
        H = (block.hi - block.lo) / 0.9,
        brick = corbel && fine;
      for (let i = 0; i < n; i++)
        g.put(
          'cornice',
          i * L,
          block.hi - H + 0.03,
          -0.01,
          L,
          H,
          brick ? 0.2 : 0.28,
          ink(st.trim as RGB, clamp(Math.round(L / (brick ? 0.36 : 0.56)), 1, brick ? 60 : 32)),
          s.b |
            opts('cornice', 'mould', brick ? 'corbel' : 'bracket') |
            (!brick && toothed ? opts('cornice', 'dentil') : 0),
        );
      continue;
    }
    const [a, b] = corners(s, w),
      u0 = a ? -pc : 0,
      W = w.len - u0 + (b ? pc : 0),
      y = s.base + w.top - (high ? P + 0.15 : P),
      pieces = Math.max(1, Math.ceil(W / (step * (corbel && !bracket ? 60 : 32)))),
      L = W / pieces,
      o =
        opts('cornice', stone ? 'stone' : 'mould') |
        (bracket ? opts('cornice', 'bracket') : corbel ? opts('cornice', 'corbel') : 0) |
        (more ? opts('cornice', 'dentil') : 0);
    for (let i = 0; i < pieces; i++)
      f.put(
        'cornice',
        u0 + i * L,
        y,
        0,
        L,
        h,
        pc,
        ink(st.trim as RGB, clamp(Math.round(L / step), 1, corbel && !bracket ? 60 : 32)),
        s.b | o,
      );
  }
  if (any) k.pen.swap.cornice.add(s.b);
}

/** Does the building turn away from the street at the left and right end of a wall? Cornices then run on by their own
 *  depth, so that two of them meet in a corner. */
function corners(s: Site, w: Wall): [boolean, boolean] {
  const x1 = w.x + w.dx * w.len,
    z1 = w.z + w.dz * w.len;
  let a = false,
    b = false;
  for (const q of s.walls) {
    if (q === w || q.kind === KIND.party || q.top < w.top - 1.5) continue;
    const t = q.dx * w.nx + q.dz * w.nz;
    if (t < -0.3 && Math.abs(q.x - x1) + Math.abs(q.z - z1) < 0.06) b = true;
    else if (t > 0.3 && Math.abs(q.x + q.dx * q.len - w.x) + Math.abs(q.z + q.dz * q.len - w.z) < 0.06) a = true;
  }
  return [a, b];
}

/** Window units, a dish, a kitchen duct: what tenants add to an upper wall. */
export function fittings(s: Site, w: Wall, f: Frame, r: () => number, skip = -1) {
  const share = /office|glass|condo|hotel|hospital|modern|bank|industrial/.test(s.cls)
      ? s.era <= 3
        ? 0.03
        : 0
      : s.era <= 4
        ? 0.1
        : 0.012,
    b = s.b;
  if (share)
    for (const o of windows(s, w, 0))
      if (o.bay !== skip && o.kind === OPEN.window && o.u1 - o.u0 > 0.62 && o.u1 - o.u0 < 2.2 && r() < share)
        f.put('wall', (o.u0 + o.u1) / 2, s.base + o.v0, 0, 1, 1, 1, ink(C.pale), b | opts('wall', 'ac'));
}

/** Rear and side walls: fire escape, duct, meters, units, a painted or framed advertisement where a wall rises above
 *  its neighbour. */
export function* sides(s: Site, k: Kit): Generator<void> {
  const r = rng(hash2(s.seed, 911)),
    b = s.b,
    food = s.shops.some(p => p.trade === TRADE.restaurant || p.trade === TRADE.bar || p.trade === TRADE.grocer);
  let escape =
      s.levels >= 3 &&
      s.levels <= 8 &&
      s.era <= 4 &&
      r() < (s.cls === 'warehouse' ? 0.5 : s.cls === 'walkup' ? 0.3 : 0.2),
    duct = food && r() < 0.5,
    ad = r() < 0.3;
  let n = 0;
  for (const w of [...s.walls].sort((a, c) => c.len - a.len)) {
    if (w.front || w.shop) continue;
    if (++n % 4 === 0) yield;
    const f = frameOf(k.pen, w),
      low = w.bottom ?? 0,
      clear = (u: number, d: number, y: number) => !solidAt(s, f.px(u, d), f.pz(u, d), y);
    if (w.kind === KIND.flank) {
      fittings(s, w, f, r);
      if (escape && low < 1 && w.len > 4.4 && w.g.nf >= 1 && clear(w.len / 2, 1, s.base + 4)) {
        fireEscape(s, f, w, Math.min(w.len - 3.7, Math.max(0.3, w.len * (0.2 + 0.5 * r()))), r);
        escape = false;
      }
      if (duct && w.len > 2 && low < 1 && w.top < 24) {
        const u = 0.5 + (w.len - 1) * r();
        f.put(
          'pipe',
          u,
          s.base + 2.6,
          0,
          1,
          w.top + 0.9 - 2.6,
          1,
          ink(C.galv, clamp(Math.round((w.top - 1.7) / 1.2), 2, 12)),
          b | opts('pipe', 'duct'),
        );
        duct = false;
      }
      if (low < 1 && w.len > 2.5 && r() < 0.4)
        f.put('wall', 0.4 + 0.4 * r(), s.base + 1.35, 0, 1, 1, 1, ink(C.pale), b | opts('wall', 'meter'));
      if (low < 1 && w.len > 2.5 && r() < 0.5)
        f.put(
          'wall',
          w.len * (0.3 + 0.5 * r()),
          s.base + 2.7,
          0,
          1,
          1,
          1,
          ink(C.pale),
          b | opts('wall', pick(r, ['hood', 'lamp', 'box', 'ac2'] as const)),
        );
    } else if (
      w.kind === KIND.party &&
      ad &&
      flagged(s, 'main_street') &&
      low > 3 &&
      w.top - low > 3.4 &&
      w.len > 6 &&
      w.len < 40
    ) {
      ad = false;
      billboard(
        s,
        k,
        f,
        0.6 + (w.len - 6) * 0.15 * r(),
        s.base + low + 0.5,
        0,
        Math.min(w.len - 1.2, 5.2 + 3 * r()),
        Math.min(w.top - low - 1.1, 3.8),
        r,
        false,
      );
    }
  }
}

function fireEscape(s: Site, f: Frame, w: Wall, u: number, r: () => number) {
  const g = w.g,
    F = s.plan.F,
    tint = ink(r() < 0.75 ? C.black : pick(r, [C.brown, C.green, C.galv]), 12),
    y0 = s.base + g.g;
  if (y0 - s.base > 5.5 || F < 2.4) return;
  const n = Math.min(g.nf, 7);
  for (let i = 0; i < n; i++)
    f.put(
      'escape',
      u,
      y0 + i * F,
      0.02,
      3.3,
      F,
      1.05,
      tint,
      s.b |
        (i < n - 1 ? opts('escape', 'deck', 'flight') : opts('escape', 'deck', 'top')) |
        (i === 0 ? opts('escape', 'drop') : 0),
    );
}

/** plain made-up advertisers and sayings, no real brand */
const ADS: readonly (readonly [string, number, number, number])[] = [
  ['NORTHBOUND LAGER', 0x1f4d3a, 0xf3e3b2, 7],
  ['SIXSIDE FM', 0xc8201c, 0xffffff, 0],
  ['HALO CONDOS', 0x101418, 0xf1e9d8, 2],
  ['COLD BREW, COLDER CITY', 0x2a1a12, 0xf3e6cf, 5],
  ['LAKE EFFECT', 0x2c5f86, 0xffffff, 7],
  ['RAVINE RUNNERS', 0xe8691b, 0x161616, 0],
  ['MIDNIGHT NOODLES', 0xf2c31b, 0xa3161a, 15],
  ['LAST CALL', 0x131313, 0xff5a4d, 14],
  ['NOW LEASING', 0xf0efea, 0x1b1b1b, 2],
  ['WINTER TIRES', 0xf4f1e8, 0xc2181b, 0],
  ['EVERY STOP COUNTS', 0xb01c22, 0xffffff, 1],
  ['GOOD COAT WEATHER', 0xdad3c4, 0x23303f, 3],
];

export function billboard(
  s: Site,
  k: Kit,
  f: Frame,
  u: number,
  y: number,
  d: number,
  w: number,
  h: number,
  r: () => number,
  roof: boolean,
) {
  const [text, ground, letters, font] = pick(r, ADS),
    hours = { seed: hash2(s.seed, 61), use: 0, open: 0 },
    id =
      k.signs.add(k.tile, {
        text: broken(text),
        font,
        w,
        h,
        layout: 0,
        ground: shade(hex(ground), r),
        light: 0.55 + 0.35 * r(),
        ink: hex(letters),
        glow: 0.95,
        line: r() < 0.3 ? 0.06 : 0,
        building: s.b,
        hours,
      }) & 0x3ffff,
    N = clamp(Math.round(w / 2.4), 2, 8);
  f.put(
    'board',
    u,
    y,
    d,
    w,
    h,
    1,
    ink(C.white, N),
    id | opts('board', 'frame', 'lamps') | (roof ? opts('board', 'post') : 0),
  );
  f.lamp(u + w / 2, y - 0.4, d + 2, [1, 0.94, 0.84], 160, 11, hours);
}
