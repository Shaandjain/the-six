/** Flat roofs: machines, vents, antennas, water tanks, flagpoles, billboards and aircraft lights. Counts and sizes:
 *  docs/research/facades.md section 8. */
import { hash2, rng } from '../../../core/rng';
import { TRADE } from '../../facades/shops';
import { flagged, frameOf, solidAt, wallNear, type Site } from '../site';
import { billboard } from './shop';
import { C, clamp, hex, ink, opts, pick, plainWall, shade, weighted, type Kit, type RGB } from './common';

interface Spot {
  x: number;
  z: number;
  /** m to the nearest wall or parapet */
  free: number;
  /** m behind the front of the building */
  back: number;
}

interface Roof {
  y: number;
  area: number;
  spots: Spot[];
}

/** Places on a flat roof with nothing above them, on a grid along the axes of the building. */
function* survey(s: Site, y: number): Generator<void, Roof> {
  const step = clamp(Math.sqrt(s.ex * s.ez * 4) / 7, 1.1, 6),
    nx = Math.max(1, Math.floor((2 * s.ex) / step)),
    nz = Math.max(1, Math.floor((2 * s.ez) / step)),
    spots: Spot[] = [],
    front = s.fronts.reduce((m, w) => Math.max(m, w.x * s.fx + w.z * s.fz), -1e9);
  for (let i = 0; i < nx; i++, yield)
    for (let j = 0; j < nz; j++) {
      const a = ((i + 0.5) / nx - 0.5) * 2 * s.ex,
        c = ((j + 0.5) / nz - 0.5) * 2 * s.ez,
        x = s.cx + s.ax * a - s.az * c,
        z = s.cz + s.az * a + s.ax * c;
      if (solidAt(s, x, z, y - 0.3) && !solidAt(s, x, z, y + 0.4))
        spots.push({
          x,
          z,
          free: Math.min(wallNear(s, x, z, y + 0.35), wallNear(s, x, z, y - 0.3)),
          back: front - x * s.fx - z * s.fz,
        });
    }
  return { y, area: spots.length * ((4 * s.ex * s.ez) / (nx * nz)), spots };
}

export function* roofs(s: Site, k: Kit): Generator<void> {
  if (!s.roofs.length || flagged(s, 'pitched_roof')) return;
  const r = rng(hash2(s.seed, 733)),
    levels: Roof[] = [],
    b = s.b;
  for (const y of [...s.roofs].sort((a, b) => b - a).slice(0, 4)) {
    const q = yield* survey(s, y);
    if (q.area > 5) levels.push(q);
  }
  if (!levels.length) return;
  const main = levels.reduce((a, q) => (q.area > a.area ? q : a)),
    top = levels[0],
    used: { x: number; z: number; r: number; y: number }[] = [],
    tone = ink(shade(pick(r, [C.pale, C.pale, C.galv, C.cream, C.grey]), r));
  /** puts a piece of size w x d on a free place, long side along or across the building; false = no room */
  const put = (
    q: Roof,
    piece: 'plant' | 'bits' | 'tank' | 'mast',
    w: number,
    h: number,
    d: number,
    tint: number,
    o: number,
    near?: (p: Spot) => number,
  ) => {
    const R = Math.hypot(w, d) / 2,
      ok = q.spots.filter(
        p =>
          p.free > R * 0.8 + 0.15 && used.every(u => u.y !== q.y || Math.hypot(u.x - p.x, u.z - p.z) > u.r + R + 0.3),
      );
    if (!ok.length) return false;
    const p = near ? ok.reduce((a, c) => (near(c) < near(a) ? c : a)) : pick(r, ok),
      across = r() < 0.5,
      rx = across ? -s.az : s.ax,
      rz = across ? s.ax : s.az;
    used.push({ x: p.x, z: p.z, r: R, y: q.y });
    if (piece === 'bits') k.pen.put('bits', p.x, q.y, p.z, rx, rz, 1, 1, 1, tint, b | o);
    else
      k.pen.put(
        piece,
        p.x - (rx * w) / 2 + (rz * d) / 2,
        q.y,
        p.z - (rz * w) / 2 - (rx * d) / 2,
        rx,
        rz,
        w,
        h,
        d,
        tint,
        b | o,
      );
    return true;
  };
  const bits = (o: Parameters<typeof opts<'bits'>>[1], n = 1, q = main, near?: (p: Spot) => number) => {
      for (let i = 0; i < n; i++) put(q, 'bits', 0.6, 1, 0.6, tone, opts('bits', o), near);
    },
    unit = (w: number, h: number, d: number, q = main) =>
      put(q, 'plant', w, h, d, (tone & 0xffffff) | (clamp(Math.round(w / 1.6), 1, 4) << 24), opts('plant', 'unit')),
    some = (p: number) => r() < p,
    per = (m2: number, q = main) => Math.min(8, Math.floor(q.area / m2 + r()));
  const food = s.shops.some(p => p.trade === TRADE.restaurant || p.trade === TRADE.bar || p.trade === TRADE.grocer),
    edge = (p: Spot) => p.back;
  switch (s.cls) {
    case 'shop_row':
    case 'mansard_row':
    case 'small_office':
    case 'walkup':
    case 'limestone_bank':
      if (some(0.55)) put(main, 'plant', 0.95, 0.85, 0.95, tone, opts('plant', 'condenser'));
      if (food || some(0.12)) put(main, 'plant', 0.9, 1, 0.9, tone, opts('plant', 'fan'));
      if (main.area > 60 && some(0.5)) unit(2.2, 1.5, 1.6);
      if (main.area > 180) for (let i = per(260); i > 0; i--) unit(2.4, 1.6, 2);
      if (some(0.45)) bits('hatch');
      if (some(0.2)) bits('skylight');
      bits('stack', some(0.5) ? 2 : 1);
      if (some(0.4)) bits(some(0.5) ? 'gooseneck' : 'vent');
      if (some(0.16)) bits(some(0.6) ? 'dish' : 'aerial', 1, main, edge);
      break;
    case 'warehouse':
      for (let i = per(260); i > 0; i--) unit(2.2 + 1.2 * r(), 1.5 + 0.4 * r(), 2);
      bits('skylight', per(140));
      bits('stack', 2);
      if (some(0.5)) bits('gooseneck', 2);
      if (some(0.5)) put(main, 'plant', 4 + 3 * r(), 0.85, 0.5, ink(C.galv, 5), opts('plant', 'duct'));
      if (s.era <= 3 && s.levels >= 3 && main.area > 150 && some(0.16))
        put(top.area > 25 ? top : main, 'tank', 3, 6.2, 3, ink(C.brown), opts('tank', 'barrel'));
      break;
    case 'modern_retail':
    case 'school':
    case 'theatre':
    case 'institutional_modern':
    case 'institutional_stone':
    case 'church':
      if (s.cls === 'church') break;
      for (let i = per(300); i > 0; i--) unit(3 + 1.8 * r(), 1.9, 2.3);
      bits('vent', per(260));
      if (some(0.5)) put(main, 'plant', 5 + 3 * r(), 0.9, 0.6, ink(C.galv, 6), opts('plant', 'duct'));
      bits('skylight', per(420));
      break;
    case 'hospital':
    case 'podium_condo':
    case 'hotel':
    case 'midrise_condo':
      if (main.area > 200 && some(0.6))
        put(main, 'plant', 7 + 4 * r(), 2.4, 5, ink(shade(st(s), r)), opts('plant', 'screen'));
      for (let i = per(350); i > 0; i--) unit(3 + 2 * r(), 2, 2.4);
      if (top.area > 60) put(top, 'plant', 5, 2.6, 2.8, tone, opts('plant', 'tower'));
      bits('vent', per(300));
      break;
    case 'slab_apartment':
      put(main, 'plant', 5, 2, 2.2, tone, opts('plant', 'unit'));
      bits('vent', per(120));
      for (let i = 4 + Math.floor(5 * r()); i > 0; i--) mast(top, 'cell', 3.6 + 1.2 * r());
      break;
    case 'industrial':
      bits('turbine', per(70));
      for (let i = per(420); i > 0; i--) unit(2.6, 1.7, 2.2);
      break;
    case 'utility':
    case 'laneway_garage':
    case 'parking':
      break;
    default: // office and condo towers
      for (let i = Math.min(4, per(260, top)); i > 0; i--)
        put(top, 'plant', 5.5, 3.6, 3.4, tone, opts('plant', 'tower'));
      if (levels.length > 1 && main !== top) {
        for (let i = per(420); i > 0; i--) unit(3.4 + 2 * r(), 2.2, 2.6);
        if (some(0.5)) put(main, 'plant', 8, 2.6, 5, ink(shade(st(s), r)), opts('plant', 'screen'));
      }
      if (s.height > 45)
        for (let i = 2 + Math.floor(3 * r()); i > 0; i--) mast(top, some(0.5) ? 'whip' : 'cell', 4 + 4 * r());
  }
  function mast(q: Roof, o: 'whip' | 'cell' | 'light' | 'lattice', h: number, near?: (p: Spot) => number) {
    put(
      q,
      'mast',
      0.5,
      h,
      0.5,
      ink(C.grey, clamp(Math.round(h / 0.6), 3, 24)),
      opts('mast', o),
      near ?? (p => p.free + 3 * r()),
    );
  }
  // steady red lights in pairs on everything over 45 m
  if (s.height > 45)
    for (const sgn of [-1, 1]) mast(top, 'light', 1, p => sgn * ((p.x - s.cx) * s.ax + (p.z - s.cz) * s.az));
  if (/bank|institutional|school|hotel|theatre/.test(s.cls) && some(s.cls === 'hotel' ? 0.8 : 0.4)) {
    const h = 6 + 2 * r();
    put(
      main,
      'mast',
      0.5,
      h,
      0.5,
      ink(C.white),
      opts('mast', 'flag'),
      p => p.back + 0.6 * Math.abs((p.x - s.cx) * -s.fz + (p.z - s.cz) * s.fx),
    );
  }
  // billboards face the street from low roofs on the loudest streets
  const loud: Record<string, number> = {
      'Downtown Yonge': 0.3,
      Chinatown: 0.16,
      'Queen West': 0.08,
      'Entertainment District': 0.12,
      'Kensington Market': 0.05,
      'Garden District': 0.1,
      'West Queen West': 0.05,
    },
    w = s.fronts.filter(q => q.out > -1 && !q.shop).sort((a, c) => c.len - a.len)[0];
  if (
    w &&
    flagged(s, 'main_street') &&
    s.height < 18 &&
    w.len > 6.5 &&
    Math.abs(main.y - s.base - w.top) < 1.8 &&
    some(loud[k.hood(b)] ?? 0.02)
  ) {
    const W = clamp(w.len - 1.2, 5, 10),
      H = clamp(W * (0.42 + 0.2 * r()), 2.8, 5);
    billboard(s, k, frameOf(k.pen, w), (w.len - W) / 2, main.y + 2.65, -1.4, W, H, r, true);
  }
  if (
    /shop_row|mansard_row|walkup|small_office/.test(s.cls) &&
    !flagged(s, 'chimney_modelled') &&
    s.era <= 3 &&
    w &&
    some(0.6)
  ) {
    // brick chimney at the lot line
    const f = frameOf(k.pen, w),
      right = r() < 0.5,
      u = right ? w.len - 0.62 : 0.08,
      back = -(2.4 + 4 * r()),
      up = w.top + 0.55 + 0.7 * r(),
      x = f.px(u + 0.27, back + 0.45),
      z = f.pz(u + 0.27, back + 0.45);
    if (solidAt(s, x, z, main.y - 0.3) && !solidAt(s, x, z, s.base + up - 0.2))
      f.put(
        'chimney',
        u,
        s.base + up,
        back + 0.95,
        0.95,
        s.base + up - main.y + 0.3,
        0.54,
        ink(s.style.wall as RGB, 1, plainWall(s)),
        b |
          opts(
            'chimney',
            'stack',
            'cap',
            weighted(r, [
              ['pot1', 2],
              ['pot2', 3],
              ['flue', 2],
            ] as const),
          ),
        3,
      );
  }
}

const st = (s: Site): RGB => {
  const c = s.style.trim as RGB;
  return c[0] + c[1] + c[2] < 0.3 ? hex(0x8f9294) : c;
};
