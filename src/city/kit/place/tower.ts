/** Balconies and what stands on them, entrance canopies, loading docks, scaffolding. Sizes: docs/research/facades.md
 *  sections 3.3 and 6. */
import { hash2, rng } from '../../../core/rng';
import { balconyAt, doorBay } from '../../facades/layout';
import { FAMILY, GUARD, KIND } from '../../facades/model';
import { TRADE } from '../../facades/shops';
import { flagged, frameOf, solidAt, type Site, type Wall } from '../site';
import { C, clamp, clutter, Frame, hex, ink, luma, opts, pick, shade, weighted, type Kit, type RGB } from './common';
import { balconyLights } from './glow';

/** The same bays and floors as `balconies()` in src/city/facades/balcony.wgsl. */
export function* balconies(s: Site, k: Kit): Generator<void> {
  const st = s.style,
    D = st.balcony;
  if (!(D > 0.3) || s.plan.stack <= 0) return;
  const F = s.plan.F,
    b = s.b,
    guard = (['glass', 'frosted', 'picket', 'solid'] as const)[st.guard] ?? 'glass',
    r = rng(hash2(s.seed, 555)),
    share = s.cls === 'slab_apartment' ? 0.55 : 0.33,
    tint = guard === 'solid' ? (st.accent as RGB) : (st.frame as RGB);
  for (const w of s.walls) {
    if ((w.kind !== KIND.street && w.kind !== KIND.flank) || w.shop || w.g.n < 2 || w.g.nf < 2) continue;
    yield;
    const f = frameOf(k.pen, w),
      g = w.g;
    for (let i = 0; i < g.n;) {
      const q = balconyAt(s.plan, w, g, i);
      if (!q || q[1] <= q[0]) {
        i++;
        continue;
      }
      i = q[1];
      k.pen.swap.balcony.add(b);
      const u0 = g.m + q[0] * g.w + 0.06,
        L = (q[1] - q[0]) * g.w - 0.12,
        parts = Math.max(1, Math.round(L / 7.6)),
        W = L / parts;
      if (L < 1) continue;
      for (let n = Math.max(1, Math.ceil(g.k0)); n < g.nf; n++)
        for (let p = 0; p < parts; p++) {
          const y = s.base + g.g + n * F,
            u = u0 + p * W;
          f.put(
            'balcony',
            u,
            y,
            0,
            W,
            st.slab,
            D,
            ink(tint, clamp(Math.round(W / (guard === 'solid' ? 2.7 : 1.35)), 1, 14)),
            b |
              opts('balcony', guard) |
              (p === 0 ? opts('balcony', 'left') : 0) |
              (p === parts - 1 ? opts('balcony', 'right') : opts('balcony', 'screen')) |
              (r() < 0.08 ? opts('balcony', 'lamp') : 0),
          );
          if (n < 9 && r() < share) clutter(f, u, u + W, y, 0.15, D - 0.15, b, r, D - 0.045);
          if (n < 40) balconyLights(f, u + 0.06, u + W - 0.06, y + 1.07, D + 0.02, hash2(b, n * 512 + i + p), r);
        }
      yield;
    }
  }
}

/** Canopy over the main entrance of a tower, block of flats or modern shop. */
export function entrance(s: Site, k: Kit) {
  const w =
    s.walls.find(q => q.door) ??
    s.fronts.filter(q => q.len > 5 && (q.bottom ?? 0) < 1).sort((a, c) => c.out - a.out)[0];
  if (!w || w.len < 3.4) return;
  const r = rng(hash2(s.seed, 321)),
    f = frameOf(k.pen, w),
    g = w.g,
    fam = s.plan.family,
    G = Math.min(s.plan.G, w.top),
    b = s.b;
  // the shops and the lobby on this wall: the canopy belongs to the lobby and never hangs over the sign of a shop
  const along = s.shops
      .map(p => ({
        p,
        u: (p.pos[0] - w.x) * w.dx + (p.pos[2] - w.z) * w.dz,
        d: Math.abs((p.pos[0] - w.x) * w.nx + (p.pos[2] - w.z) * w.nz),
      }))
      .filter(q => q.d < 1.5),
    lobby = along.find(q => q.p.trade === TRADE.lobby || q.p.trade === TRADE.door),
    u = lobby ? lobby.u + lobby.p.w / 2 : g.n ? g.m + (doorBay(s.plan, g) + 0.5) * g.w : w.len / 2;
  const old = s.cls === 'hotel' || (s.cls === 'walkup' && s.era <= 3),
    kind =
      s.cls === 'slab_apartment'
        ? 'posts'
        : old
          ? weighted(r, [
              ['vault', 3],
              ['slab', 2],
            ] as const)
          : fam === FAMILY.condo || fam === FAMILY.curtain
            ? weighted(r, [
                ['glass', 4],
                ['slab', 4],
              ] as const)
            : weighted(r, [
                ['slab', 4],
                ['glass', 1.4],
              ] as const),
    W = clamp((s.cls === 'walkup' ? 2.2 : 3.6) + 3 * r(), 1.8, w.len - 0.6),
    dep =
      kind === 'vault'
        ? 3.2 + 1.2 * r()
        : kind === 'posts'
          ? 3.4 + 1.6 * r()
          : s.cls === 'walkup'
            ? 1.1
            : 1.6 + 1.2 * r();
  const yard = k.ground(f.px(u, 1.2), f.pz(u, 1.2), s.base + 1)?.y ?? s.base,
    y = Math.max(
      yard + (s.cls === 'walkup' ? 2.5 : 2.9),
      Math.min(s.base + G - 0.7, yard + (s.cls === 'walkup' ? 2.7 : 4)),
    ),
    x = clamp(u - W / 2, 0.2, Math.max(0.2, w.len - W - 0.2));
  if (
    y > s.base + w.top - 0.4 ||
    solidAt(s, f.px(u, dep * 0.7), f.pz(u, dep * 0.7), y) ||
    along.some(
      q =>
        q !== lobby &&
        q.p.trade !== TRADE.none &&
        q.p.trade !== TRADE.lobby &&
        q.u < x + W - 0.4 &&
        q.u + q.p.w > x + 0.4,
    )
  )
    return;
  const tint: RGB =
      kind === 'glass'
        ? hex(0x2a2c2e)
        : luma(s.style.trim as RGB) > 0.05 && r() < 0.5
          ? (s.style.trim as RGB)
          : pick(r, [hex(0x2b2d2f), hex(0x8b8d8f), hex(0xd8d6cf)]),
    N = clamp(Math.round(W / 1.7), 1, 8);
  if (kind === 'vault') {
    const name = r() < 0.7 ? String(s.num || '') : '',
      cloth = pick(r, [0x274b38, 0x612730, 0x202225, 0x243a5e]),
      id =
        k.signs.add(k.tile, {
          text: name,
          font: 4,
          w: 1.9,
          h: 0.24,
          layout: 0,
          ground: hex(cloth),
          light: 0,
          ink: hex(0xf0e6cc),
          glow: 0,
          flap: 0.16,
          building: b,
          hours: { seed: s.seed, use: 0, open: 0 },
        }) & 0x3ffff;
    f.put('canopy', u - 0.95, y - 0.35, 0, 1.9, y - 0.35 - yard, dep, ink(C.black, 1), id | opts('canopy', 'vault'));
  } else
    f.put(
      'canopy',
      x,
      y,
      0,
      W,
      y - yard,
      dep,
      ink(tint, N),
      b |
        (kind === 'glass'
          ? opts('canopy', 'glass', 'rods')
          : kind === 'posts'
            ? opts('canopy', 'slab', 'posts', 'lamps')
            : opts('canopy', 'slab', 'lamps') | (dep > 2.2 ? opts('canopy', 'rods') : 0)),
    );
  f.lamp(u, y - 0.15, dep * 0.5, [1, 0.88, 0.7], s.cls === 'walkup' ? 45 : 150, 8);
}

/** Doors for lorries: at the pavement in downtown lanes, at dock height on industrial sites. */
export function docks(s: Site, k: Kit) {
  const b = s.b,
    r = rng(hash2(s.seed, 202));
  for (const p of s.shops)
    if (p.trade === TRADE.loading && p.w > 2.2) {
      const f = new Frame(k.pen, p.pos[0], p.pos[2], p.dir[0], p.dir[1]),
        W = Math.max(0.6, p.w - 0.5),
        H = Math.max(2, s.plan.G - 0.7);
      f.put('dock', 0.25, p.pos[1], 0, W, H, 1, ink(C.grey), b | opts('dock', 'frame', 'bollard'));
      f.put('wall', p.w / 2, p.pos[1] + H + 0.35, 0, 1, 1, 1, ink(C.pale), b | opts('wall', 'lamp'));
      if (r() < 0.5) f.lamp(p.w / 2, p.pos[1] + H + 0.2, 0.4, [1, 0.86, 0.66], 60, 8);
    }
  if (s.cls !== 'industrial' && s.cls !== 'warehouse') return;
  const w = s.walls
    .filter(q => q.kind === KIND.flank && (q.bottom ?? 0) < 0.5 && q.len > 6)
    .sort((a, c) => c.len - a.len)[0];
  if (!w || (s.cls === 'warehouse' && r() < 0.6)) return;
  const f = frameOf(k.pen, w),
    n = clamp(Math.floor((w.len - 1.5) / 4.2), 1, s.cls === 'industrial' ? 6 : 2),
    y = s.base + 1.2;
  for (let i = 0; i < n; i++)
    f.put(
      'dock',
      w.len / 2 + (i - n / 2) * 4.2 + 0.75,
      y,
      0,
      2.7,
      2.9,
      1,
      ink(C.grey),
      b |
        opts('dock', 'frame', 'bumper') |
        (s.cls === 'industrial' && r() < 0.6 ? opts('dock', 'shelter') : 0) |
        (i === 0 ? opts('dock', 'steps') : 0),
    );
}

export const scaffolded = (s: Site) =>
  flagged(s, 'under_construction') ||
  (/shop_row|walkup|limestone_bank|warehouse|mansard_row/.test(s.cls) &&
    flagged(s, 'main_street') &&
    s.height < 24 &&
    hash2(s.seed, 99) % 1000 < 38);

/** Tube scaffolding over the whole front with a covered walkway below. Towers get only the walkway: their fronts are
 *  worked on from hanging stages. */
export function scaffold(s: Site, k: Kit) {
  const r = rng(hash2(s.seed, 404)),
    b = s.b,
    net = r() < 0.65,
    tone = ink(shade(pick(r, [hex(0x3b6a4c), hex(0xd8d8d2), hex(0x2f4f77), hex(0x202224)]), r)),
    wood = ink(shade(pick(r, [hex(0x2d5a3f), hex(0x274a78), hex(0xcbb892), hex(0xd9d6cc)]), r), 3);
  for (const w of s.fronts as Wall[]) {
    if (w.out < -1 || w.len < 2.4 || w.shop) continue;
    const f = frameOf(k.pen, w),
      n = Math.max(1, Math.round(w.len / 2.2)),
      L = w.len / n,
      ground = k.ground(f.px(w.len / 2, 1.2), f.pz(w.len / 2, 1.2), s.base + 1)?.y ?? s.base,
      first = 2.7,
      lifts = s.height > 26 ? 0 : clamp(Math.ceil((s.base + w.top - ground - first) / 2), 1, 12);
    for (let i = 0; i < n; i++) {
      f.put('scaffold', i * L, ground, 0, L, first, 1.35, wood, b | opts('scaffold', 'bay', 'roof', 'hoard'));
      for (let j = 0; j < lifts; j++)
        f.put(
          'scaffold',
          i * L,
          ground + first + j * 2,
          0,
          L,
          2,
          1.1,
          tone,
          b | opts('scaffold', 'bay', 'deck') | (net ? opts('scaffold', 'net') : 0),
        );
    }
  }
}
