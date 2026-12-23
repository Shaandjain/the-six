/** Houses: porch or stoop at the front door, front yard, gables, eaves, chimneys and the small things people add.
 *  Sizes: docs/research/facades.md sections 3 and 6 (F08, F09, F21, F22) and the photos in .cache/refs/facades. */
import { flagged, frameOf, solidAt, wallNear, type Site } from '../site';
import {
  bins,
  C,
  clamp,
  clutter,
  downspout,
  flowerBox,
  Frame,
  ink,
  ironPaint,
  luma,
  opts,
  pick,
  plainWall,
  rail,
  shade,
  sideRail,
  stairs,
  survey,
  weighted,
  windows,
  woodPaint,
  type Kit,
  type RGB,
  type Yard,
} from './common';
import { bulbs, festive, wreath } from './glow';
import { sleepy } from '../pen';
import type { Hours } from '../signs';

type Post = 'square' | 'turned' | 'tuscan' | 'lace' | 'pole' | 'pier+tuscan' | 'pier+taper';
type Roof = 'flat' | 'hip' | 'gable' | 'alu' | 'shed';

interface Look {
  posts: readonly (readonly [Post, number])[];
  roofs: readonly (readonly [Roof, number])[];
  brick: number;
  stone: number;
  frieze: number;
  dentil: number;
  depth: [number, number];
  full: number;
  porch: number;
}

/** what the porches of each class look like, with weights */
const LOOK: Record<string, Look> = {
  bay_gable: {
    posts: [
      ['turned', 4],
      ['square', 3.4],
      ['lace', 1.6],
      ['pier+taper', 0.8],
    ],
    roofs: [
      ['flat', 4],
      ['shed', 2.6],
      ['hip', 1.6],
    ],
    brick: 0.18,
    stone: 0.12,
    frieze: 0.55,
    dentil: 0.15,
    depth: [1.5, 2],
    full: 1,
    porch: 0.78,
  },
  annex_house: {
    posts: [
      ['turned', 4],
      ['tuscan', 2],
      ['pier+tuscan', 2],
      ['square', 1.5],
    ],
    roofs: [
      ['hip', 3],
      ['gable', 3],
      ['flat', 3],
    ],
    brick: 0.45,
    stone: 0.25,
    frieze: 0.5,
    dentil: 0.3,
    depth: [1.8, 2.4],
    full: 0.5,
    porch: 0.85,
  },
  foursquare: {
    posts: [
      ['pier+tuscan', 4.5],
      ['pier+taper', 2.6],
      ['square', 1.6],
      ['tuscan', 1.4],
      ['lace', 0.7],
    ],
    roofs: [
      ['hip', 4.4],
      ['flat', 3],
      ['gable', 1.8],
      ['shed', 1],
    ],
    brick: 0.5,
    stone: 0.12,
    frieze: 0,
    dentil: 0.35,
    depth: [2.1, 2.5],
    full: 0.6,
    porch: 0.94,
  },
  cottage: {
    posts: [
      ['square', 3],
      ['turned', 3],
      ['lace', 1],
    ],
    roofs: [
      ['gable', 3],
      ['shed', 3],
      ['hip', 1],
    ],
    brick: 0.1,
    stone: 0.15,
    frieze: 0.45,
    dentil: 0,
    depth: [1.2, 1.6],
    full: 0.25,
    porch: 0.45,
  },
  mansard_row: {
    posts: [
      ['square', 2],
      ['turned', 2],
    ],
    roofs: [
      ['flat', 2],
      ['shed', 1],
    ],
    brick: 0.1,
    stone: 0.4,
    frieze: 0.4,
    dentil: 0.2,
    depth: [1.2, 1.5],
    full: 0.2,
    porch: 0.2,
  },
  townhouse: {
    posts: [
      ['square', 2],
      ['pole', 2],
    ],
    roofs: [
      ['flat', 4],
      ['gable', 1.4],
    ],
    brick: 0.35,
    stone: 0.5,
    frieze: 0,
    dentil: 0,
    depth: [1.1, 1.5],
    full: 0,
    porch: 0.35,
  },
};

export const HOUSES = new Set(Object.keys(LOOK));

export function house(s: Site, k: Kit) {
  const r = s.rnd,
    paint = woodPaint(s, r),
    glow = festive(s, k.pen);
  gables(s, k);
  dormers(s, k);
  eaves(s, k, paint);
  chimneys(s, k);
  addOns(s, k);
  if (!s.door || s.shops.length) return;
  // houses built as a row or pair share the kind of porch, each owner has painted it since
  const D = s.door,
    F = frameOf(k.pen, D.wall),
    q = seeded(s.row, 7),
    look = LOOK[s.cls],
    yard = survey(k, F, D.u, s.base + 0.6),
    floor = s.base + D.lift,
    y0 = yard.y(1.2);
  const wants = flagged(s, 'porch') ? 0.97 : s.flags & 0x3fff00 ? look.porch * 0.45 : look.porch,
    stepsRun = clamp((floor - y0) / 0.185, 0, 8) * 0.28,
    bay = D.wall.out > 0.35,
    hidden = D.to - D.from < (bay ? 0.75 : 1);
  if (hidden) return k.pen.outside(() => frontYard(s, k, F, yard, D.u, 0, r));
  // on the narrowest lots the door is in the front of the bay itself: steps, no porch
  const dep = Math.min(flat2(look.depth, q()), yard.blind ? 3 : yard.depth - Math.min(stepsRun, 1.2) - 0.25),
    out =
      !bay && q() < wants && dep > 1.05
        ? porch(s, k, F, yard, dep, paint, look, q, glow)
        : stoop(s, k, F, yard, look, q, paint);
  k.pen.outside(() => frontYard(s, k, F, yard, out.u, out.d, r));
}

const seeded = (a: number, b: number) => {
  let x = (a ^ Math.imul(b, 0x9e3779b1)) >>> 0;
  return () => {
    x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    const t = Math.imul(x ^ (x >>> 12), 0x297a2d39);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
};

const flat2 = (a: [number, number], t: number) => a[0] + (a[1] - a[0]) * t,
  bedtime = (s: Site): Hours => ({ seed: s.b, use: 0, open: 0 });

function doorLamp(s: Site, F: Frame) {
  const D = s.door!,
    side = D.to - D.o.u1 > 0.35 ? D.o.u1 + 0.2 : D.o.u0 - 0.2,
    y = s.base + D.lift + 1.85;
  F.put('wall', side, y, 0, 1, 1, 1, sleepy(ink(C.black)), s.b | opts('wall', 'lamp'));
  F.lamp(side, y - 0.02, 0.2, [1, 0.72, 0.42], 26, 6.5, bedtime(s));
  wreath(s, F);
}

/** Porch over the width of the free wall or half of it. Returns where its stairs end. */
function porch(
  s: Site,
  k: Kit,
  F: Frame,
  yard: Yard,
  dep: number,
  paint: RGB,
  look: Look,
  q: () => number,
  glow: RGB | null,
): { u: number; d: number } {
  const D = s.door!,
    P = s.plan,
    b = s.b,
    r = s.rnd,
    room = D.to - D.from,
    whole = room < 4.3 || q() < look.full,
    W = whole ? room - 0.12 : clamp(room * (0.42 + 0.14 * q()), 2.3, 3.8),
    u0 = whole ? D.from + 0.06 : clamp(D.u - W * (0.35 + 0.3 * q()), D.from + 0.05, D.to - W - 0.05),
    u1 = u0 + W;
  const floor = s.base + D.lift - 0.03,
    ground = Math.min(yard.y(dep), yard.y(dep + 0.6)) - 0.04,
    post = weighted(q, look.posts),
    pier = post.startsWith('pier'),
    lace = post === 'lace',
    roof: Roof = lace
      ? 'alu'
      : weighted(
          q,
          look.roofs.filter(x => x[0] !== 'gable' || W < 4.6),
        );
  // the roof must stay below the sills upstairs
  const sill = s.base + P.G + P.sill * P.F,
    beam = Math.min(floor + 2.3 + 0.2 * q(), sill - 0.62),
    rise = clamp(
      sill - 0.1 - beam - 0.37,
      0.12,
      roof === 'gable' ? Math.min(1.5, W * 0.36) : roof === 'alu' ? 0.55 : 0.85,
    ),
    head = beam - floor;
  if (head < 1.95 || floor - ground < 0.06) return stoop(s, k, F, yard, look, q, paint);
  const brick = q() < look.brick || pier,
    stone = !brick && q() < look.stone,
    frieze = q() < look.frieze && !pier && !lace,
    trim = ink(paint),
    wood = r() < 0.3 ? C.grey : paint;
  k.pen.put(
    'deck',
    F.px(u0, 0),
    ground,
    F.pz(u0, 0),
    F.rx,
    F.rz,
    W,
    floor - ground,
    dep,
    ink(wood, 1, plainWall(s)),
    b | (brick ? opts('deck', 'brick') : stone ? opts('deck', 'stone') : opts('deck', 'wood', 'lattice')),
  );
  const cover: RGB =
      roof === 'alu'
        ? weighted(r, [
            [C.green, 3],
            [C.red, 1.5],
            [C.brown, 2],
            [C.blue, 1],
          ] as const)
        : roof === 'flat'
          ? C.slate
          : shade(s.style.roof as RGB, r, 0.15),
    gap = 0.12;
  F.put(
    'porch',
    u0,
    beam,
    0,
    W,
    rise,
    dep,
    ink(cover, clamp(Math.round(W / 0.115), 6, 32)),
    b |
      opts('porch', roof) |
      (frieze ? opts('porch', 'frieze') : 0) |
      (q() < look.dentil ? opts('porch', 'dentil') : 0),
  );
  // stairs in front of the door, posts at the corners and beside the stairs
  const sw = clamp(W - 0.5, 0.95, 1.45),
    su = clamp(D.u, u0 + sw / 2 + 0.2, u1 - sw / 2 - 0.2),
    a = su - sw / 2,
    c = su + sw / 2,
    at = [u0 + gap, u1 - gap];
  for (const x of [a - 0.08, c + 0.08]) if (x - u0 > 1 && u1 - x > 1) at.push(x);
  at.sort((x, y) => x - y);
  for (let i = at.length - 1; i > 0; i--)
    if (at[i] - at[i - 1] > 3.1 && !(at[i - 1] < su && at[i] > su)) at.splice(i, 0, (at[i] + at[i - 1]) / 2);
  const pd = dep - (pier ? 0.2 : 0.1),
    low = 1.06,
    one = (u: number, d: number) => {
      if (pier) {
        F.put('post', u, floor, d, 1, low, 1, ink(paint, 1, plainWall(s)), b | opts('post', 'pier'));
        F.put(
          'post',
          u,
          floor + low,
          d,
          1,
          head - low,
          1,
          trim,
          b | opts('post', post === 'pier+tuscan' ? 'tuscan' : 'taper'),
        );
      } else
        F.put('post', u, floor, d, 1, head, 1, lace ? ink(ironPaint(q)) : trim, b | opts('post', post as 'square'));
    };
  for (const u of at) one(u, pd);
  if (post === 'square' || post === 'turned')
    for (const u of [u0 + gap, u1 - gap]) F.put('post', u, floor, 0.05, 1, head, 1, trim, b | opts('post', 'square'));
  // railings: between the posts except at the stairs, at both open ends, and down the stairs
  const kind = lace
      ? 'iron'
      : post === 'turned'
        ? weighted(q, [
            ['turned', 3],
            ['picket', 2],
          ] as const)
        : weighted(q, [
            ['picket', 5],
            ['iron', 1.6],
            ['turned', 1],
          ] as const),
    rc = kind === 'iron' ? ironPaint(q) : paint,
    h = 0.78 + 0.16 * q(),
    e = pier ? 0.2 : 0.06,
    railed = floor - ground > 0.45 || q() < 0.5;
  if (railed)
    for (let i = 0; i + 1 < at.length; i++) {
      const x0 = at[i] + e,
        x1 = at[i + 1] - e;
      if (x0 < c && x1 > a) {
        rail(F, x0, a, floor, floor, pd, h, kind, rc, b);
        rail(F, c, x1, floor, floor, pd, h, kind, rc, b);
      } else rail(F, x0, x1, floor, floor, pd, h, kind, rc, b);
    }
  if (railed)
    for (const u of [u0 + gap, u1 - gap])
      if (
        !solidAt(
          s,
          F.px(u, dep * 0.5) + F.rx * (u < su ? -0.5 : 0.5),
          F.pz(u, dep * 0.5) + F.rz * (u < su ? -0.5 : 0.5),
          floor + 1,
        )
      )
        sideRail(F, u, 0.08, pd - e, floor, floor, h, kind, rc, b);
  const run = stairs(F, su, sw, floor, yard.y(dep + 0.9), dep + 0.03, {
      stone: brick || stone,
      skirt: brick && q() < 0.5,
      tint: wood,
      b,
      plain: plainWall(s),
    }),
    foot = yard.y(dep + run);
  const steel = brick || stone ? 'iron' : kind,
    col = steel === 'iron' && kind !== 'iron' ? ironPaint(q) : rc;
  if (run > 0.7)
    for (const u of [a + 0.03, c - 0.03]) {
      const G = new Frame(k.pen, F.px(u, dep + run), F.pz(u, dep + run), F.rz, -F.rx);
      rail(G, 0, run, foot + 0.05, floor + 0.02, 0, h, steel, col, b);
      F.put(
        'post',
        u,
        foot,
        dep + run,
        1,
        h + 0.1,
        1,
        ink(col),
        b | opts('post', steel === 'iron' ? 'pole' : 'square'),
      );
    }
  if (glow) {
    bulbs(F, at[0], at[at.length - 1], beam - 0.01, beam - 0.01, pd + (pier ? 0.21 : 0.08), 'string', glow, b);
    if (railed && s.b % 5 < 2)
      for (const [x0, x1] of [
        [at[0] + e, a],
        [c, at[at.length - 1] - e],
      ])
        bulbs(F, x0, x1, floor + h, floor + h, pd + 0.05, 'string', glow, b);
  }
  doorLamp(s, F);
  if (r() < 0.62) {
    const left = su - u0 > u1 - su;
    clutter(F, left ? u0 + 0.2 : c + 0.15, left ? a - 0.15 : u1 - 0.2, floor, 0.15, pd - 0.25, b, r);
  }
  if (railed && r() < 0.16 && a - at[0] > 0.95)
    flowerBox(F, at[0] + 0.15, floor + h - 0.02, pd - 0.02, Math.min(a - at[0] - 0.3, 1.2), C.brown, b);
  return { u: su, d: dep + run };
}

/** Steps only, with an iron rail and sometimes a small roof on brackets. */
function stoop(
  s: Site,
  k: Kit,
  F: Frame,
  yard: Yard,
  look: Look,
  q: () => number,
  paint: RGB,
): { u: number; d: number } {
  const D = s.door!,
    floor = s.base + D.lift - 0.02,
    y0 = yard.y(0.8),
    w = clamp(D.o.u1 - D.o.u0 + 0.35, 1.05, Math.max(1.05, D.to - D.from)),
    land = floor - y0 > 0.5 && yard.depth > 1.6 ? 0.95 : 0.3;
  void look;
  if (floor - y0 > 0.12) {
    F.put(
      'deck',
      D.u - w / 2,
      y0 - 0.05,
      0,
      w,
      floor - y0 + 0.05,
      land,
      ink(C.pale, 1, plainWall(s)),
      s.b | opts('deck', 'stone'),
    );
    const run = stairs(F, D.u, w, floor, yard.y(land + 0.7), land, { stone: true, tint: C.pale, b: s.b }),
      foot = yard.y(land + run),
      col = ironPaint(q);
    if (floor - y0 > 0.5)
      for (const u of [D.u - w / 2 + 0.04, D.u + w / 2 - 0.04]) {
        sideRail(F, u, 0.05, land, floor, floor, 0.88, 'iron', col, s.b);
        rail(
          new Frame(k.pen, F.px(u, land + run), F.pz(u, land + run), F.rz, -F.rx),
          0,
          run,
          foot + 0.05,
          floor,
          0,
          0.88,
          'iron',
          col,
          s.b,
        );
      }
    doorLamp(s, F);
    if (q() < 0.4) hood(s, F, D.u, w, floor, paint, q);
    return { u: D.u, d: land + run };
  }
  doorLamp(s, F);
  if (q() < 0.4) hood(s, F, D.u, w, floor, paint, q);
  return { u: D.u, d: 0.3 };
}

function hood(s: Site, F: Frame, u: number, w: number, floor: number, paint: RGB, q: () => number) {
  const W = w + 0.35,
    y = Math.min(s.door!.o.v1 + s.base + 0.05, floor + 2.75),
    kind = weighted(q, [
      ['gable', 3],
      ['shed', 3],
      ['flat', 1],
    ] as const);
  F.put(
    'porch',
    u - W / 2,
    y,
    0,
    W,
    kind === 'gable' ? 0.55 : 0.4,
    0.55,
    ink(shade(s.style.roof as RGB, q), 6),
    s.b | opts('porch', kind),
  );
  void paint;
}

/** Walk from the stairs to the pavement, fence or hedge along the pavement, shrubs under the windows. */
function frontYard(s: Site, k: Kit, F: Frame, yard: Yard, su: number, from: number, r: () => number) {
  if (yard.blind || yard.depth < 1.4) return;
  const W = s.door!.wall,
    edge = yard.depth - 0.1;
  let lo = 0,
    hi = W.len;
  for (const w of s.fronts) {
    if (w.nx * W.nx + w.nz * W.nz < 0.9 || Math.abs(w.out - W.out) > 1.8) continue;
    const u = (w.x - F.x) * F.rx + (w.z - F.z) * F.rz;
    lo = Math.min(lo, u);
    hi = Math.max(hi, u + w.len);
  }
  if (hi - lo > 24) {
    lo = Math.max(lo, su - 6);
    hi = Math.min(hi, su + 6);
  }
  if (from < edge - 0.4 && from > 0 && !yard.paved) {
    const L = edge + 0.15 - from,
      n = Math.max(1, Math.round(L / 1.6)),
      w = 1.05 + 0.25 * r();
    for (let i = 0; i < n; i++) {
      const d0 = from + (L * i) / n - 0.02,
        d1 = from + (L * (i + 1)) / n,
        y0 = yard.y(d0) + 0.03,
        y1 = yard.y(d1) + 0.03;
      F.put(
        'walk',
        su - w / 2,
        y0,
        d0,
        w,
        0.03,
        d1 - d0,
        ink(C.pale, clamp(Math.round((d1 - d0) / 0.9), 1, 12)),
        s.b | opts('walk', 'slab'),
        0,
        0,
        y1 - y0,
      );
    }
  }
  // boundary: styles repeat along a row
  const q = seeded(s.row, 23),
    kind = weighted(q, [
      ['none', 3],
      ['spear', 3],
      ['iron', 1.6],
      ['picket', 1.2],
      ['hedge', 2.4],
      ['curb', 1],
    ] as const),
    y = (u: number) => k.ground(F.px(u, edge), F.pz(u, edge), yard.y(edge) + 0.5)?.y ?? yard.y(edge),
    own = r() < (yard.paved ? 0.55 : 0.8);
  if (kind !== 'none' && own && !(yard.paved && kind === 'hedge'))
    for (const [a, b] of [
      [lo + 0.04, su - 0.62],
      [su + 0.62, hi - 0.04],
    ]) {
      if (b - a < 1.1) continue;
      const n = Math.max(1, Math.round((b - a) / 2.2));
      for (let i = 0; i < n; i++) {
        // no stubs
        const u = a + ((b - a) * i) / n,
          v = a + ((b - a) * (i + 1)) / n,
          y0 = y(u),
          y1 = y(v),
          w = v - u;
        if (kind === 'hedge') {
          F.put(
            'hedge',
            u,
            Math.min(y0, y1) - 0.05,
            edge - 0.6,
            w + 0.05,
            0.75 + 0.5 * q(),
            0.55,
            ink(hedgeGreen(r)),
            s.b | opts('hedge', 'hedge'),
          );
          continue;
        }
        const base = kind === 'spear' || kind === 'curb' ? 0.16 : 0;
        if (base)
          F.put('walk', u, Math.min(y0, y1) + base, edge - 0.2, w, 0.12, 0.18, ink(C.pale), s.b | opts('walk', 'curb'));
        if (kind !== 'curb')
          rail(
            F,
            u,
            v,
            y0 + base - 0.02,
            y1 + base - 0.02,
            edge - 0.11,
            kind === 'picket' ? 0.85 : 0.82,
            kind,
            kind === 'picket' ? C.white : ironPaint(q),
            s.b,
          );
      }
    }
  if (r() < 0.3 && !flagged(s, 'attached_left'))
    sideRail(
      F,
      lo + 0.02,
      0.4,
      edge - 0.15,
      yard.y(0.4),
      yard.y(edge - 0.2),
      kind === 'picket' ? 0.85 : 1.1,
      kind === 'none' || kind === 'hedge' || kind === 'curb' ? 'board' : kind,
      kind === 'picket' ? C.white : kind === 'none' || kind === 'hedge' || kind === 'curb' ? C.cedar : C.black,
      s.b,
    );
  if (r() < 0.42)
    for (const u of [hi - 1.95, lo + 0.45])
      if (
        Math.abs(u + 0.7 - su) > 1.9 &&
        !solidAt(s, F.px(u, 0.5), F.pz(u, 0.5), s.base + 1) &&
        !solidAt(s, F.px(u + 1.4, 0.5), F.pz(u + 1.4, 0.5), s.base + 1) &&
        from < 0.6
      ) {
        bins(F, u, yard.y(0.6), 0.5, s.b, r);
        break;
      }
  // planting at the foot of the house, pots where everything is paved
  if (yard.paved) {
    for (let i = r() < 0.5 ? 1 + Math.floor(3 * r()) : 0; i > 0; i--) {
      const u = su + (r() < 0.5 ? -1 : 1) * (0.95 + 0.7 * r()),
        d = from + 0.1 + 0.3 * r();
      if (u > lo + 0.2 && u < hi - 0.2 && d < edge - 0.3 && !solidAt(s, F.px(u, d), F.pz(u, d), s.base + 1))
        k.pen.only(r() < 0.25 ? 'always' : 'warm', () =>
          F.put('stuff', u, yard.y(d), d, 1, 1, 1, ink(C.brown), s.b | opts('stuff', 'plant')),
        );
    }
    return;
  }
  const bay = s.fronts.filter(
      w => w.out > 0.4 && w.out < 2 && w.len > 0.9 && (w.bottom ?? 0) < 0.6 && w.nx * W.nx + w.nz * W.nz > 0.9,
    )[0],
    G = bay ? frameOf(k.pen, bay) : F,
    d0 = bay ? 0 : 0.05,
    span: [number, number] = bay ? [0, bay.len] : su > (lo + hi) / 2 ? [lo + 0.2, su - 1.6] : [su + 1.6, hi - 0.2],
    gy = (u: number, d: number) => k.ground(G.px(u, d), G.pz(u, d), yard.y(1) + 0.6)?.y ?? yard.y(d + 0.5);
  if (span[1] - span[0] > 0.7 && (bay || from < 0.5 || from > 2.4) && yard.depth - (bay?.out ?? 0) > 1.3) {
    const h = r();
    if (h < 0.28)
      G.put(
        'hedge',
        span[0],
        gy(span[0], 0.4) - 0.05,
        d0 + 0.12,
        span[1] - span[0],
        0.7 + 0.4 * r(),
        0.55,
        ink(hedgeGreen(r)),
        s.b | opts('hedge', 'hedge'),
      );
    else
      for (let i = 0, n = Math.floor(1 + r() * 3.5); i < n; i++) {
        const w = 0.55 + 0.6 * r(),
          u = span[0] + (span[1] - span[0] - w) * r(),
          d = d0 + 0.15 + 0.7 * r();
        if (d + w > yard.depth - (bay?.out ?? 0) - 0.3) continue;
        const y1 = gy(u + w / 2, d + w / 2) - 0.06,
          H = w * (0.75 + 0.5 * r()),
          col = ink(hedgeGreen(r)),
          shrub = (o: number) => G.put('hedge', u, y1, d, w, H, w, col, s.b | opts('hedge', 'ball') | o);
        if (r() < 0.35) {
          k.pen.only('warm', () => shrub(opts('hedge', 'flowers')));
          k.pen.only('cold', () => shrub(0));
        } else shrub(0);
      }
  }
  // a slim cedar at the far corner of the house, or one on each side
  if (r() < 0.2) {
    const both = r() < 0.35,
      H = 1.7 + 1.7 * r(),
      w = H * (0.3 + 0.08 * r()),
      col = ink(hedgeGreen(r));
    for (const u of [lo + 0.12, hi - 0.12 - w]
      .sort((a, b) => Math.abs(b - su) - Math.abs(a - su))
      .slice(0, both ? 2 : 1))
      if (
        Math.abs(u + w / 2 - su) > 1.5 &&
        ![0.2, w * 0.5, w].some(d => solidAt(s, F.px(u + w / 2, d + 0.2), F.pz(u + w / 2, d + 0.2), s.base + 1))
      )
        F.put('hedge', u, yard.y(0.5) - 0.05, 0.2, w, H, w, col, s.b | opts('hedge', 'spire'));
  }
}

/** Garages on the lanes behind the houses: a lamp over the door, carts beside it, a downpipe. */
export function lane(s: Site, k: Kit) {
  const w = [...s.fronts].sort((a, b) => b.len - a.len)[0],
    r = s.rnd;
  if (!w || w.len < 2.2) return;
  const f = frameOf(k.pen, w),
    y = k.ground(f.px(w.len / 2, 0.6), f.pz(w.len / 2, 0.6), s.base + 0.8)?.y ?? s.base,
    at = Math.min(s.base + w.top - 0.35, y + 2.75),
    side = r() < 0.5;
  if (r() < 0.6) {
    const u = r() < 0.5 ? w.len / 2 : side ? 0.3 : w.len - 0.3;
    const lamp = r() < 0.75;
    f.put('wall', u, at, 0, 1, 1, 1, sleepy(ink(C.pale)), s.b | opts('wall', lamp ? 'lamp' : 'camera'));
    if (lamp) f.lamp(u, at - 0.05, 0.25, [1, 0.74, 0.46], 34, 8, bedtime(s));
  }
  if (r() < 0.45) {
    const u = side ? 0.45 : w.len - 1.9;
    if (!solidAt(s, f.px(u, 0.5), f.pz(u, 0.5), y + 0.5)) k.pen.outside(() => bins(f, u, y, 0.45, s.b, r));
  }
  if (r() < 0.4) downspout(f, side ? w.len - 0.1 : 0.1, y, s.base + w.top - 0.05, C.white, s.b);
}

const hedgeGreen = (r: () => number): RGB =>
  pick(r, [
    [0.05, 0.095, 0.03],
    [0.065, 0.11, 0.03],
    [0.04, 0.075, 0.035],
    [0.085, 0.12, 0.035],
  ] as const);

/** Bargeboards on every roof edge that ends in a gable. */
export function gables(s: Site, k: Kit) {
  const q = seeded(s.row, 11),
    old = s.era < 3,
    fancy = old && (s.cls === 'bay_gable' || s.cls === 'annex_house' || s.cls === 'cottage' || s.cls === 'mansard_row'),
    board = fancy && q() < 0.42 ? 'scallop' : 'plain',
    fill = fancy
      ? weighted(q, [
          ['none', 4],
          ['truss', 2.4],
          ['sunburst', 1.4],
        ] as const)
      : q() < 0.12
        ? 'truss'
        : 'none',
    finial = fancy && q() < 0.34,
    rosette = fancy && board === 'plain' && q() < 0.4;
  for (const g of s.gables) {
    const main = g.front && g.w > 2;
    if (g.w < 1.2 || !(g.front || g.w < 6)) continue;
    k.pen.put(
      'gable',
      g.x,
      g.y,
      g.z,
      g.rx,
      g.rz,
      g.w,
      g.rise,
      1,
      ink(s.style.trim as RGB),
      s.b |
        opts('gable', main ? board : 'plain') |
        (main && fill !== 'none' ? opts('gable', fill) : 0) |
        (main && finial ? opts('gable', 'finial') : 0) |
        (main && rosette ? opts('gable', 'rosette') : 0),
    );
  }
}

/** Window, casing and roof edge of every dormer: three small sashes on a foursquare, one tall one with scrolls on a
 *  mansard. */
export function dormers(s: Site, k: Kit) {
  const q = seeded(s.row, 29),
    roof = ink(shade(s.style.roof as RGB, s.rnd, 0.1)),
    steep = flagged(s, 'mansard'),
    scroll = steep && q() < 0.55;
  for (const d of s.dormers) {
    const n = clamp(Math.round(d.w / (steep ? 1.25 : 0.85)), 1, 4),
      put = (y: number, h: number, z: number, o: number, tint: number) =>
        k.pen.put('dormer', d.x, y, d.z, d.rx, d.rz, d.w, h, z, tint, s.b | o);
    put(d.y, d.h, 1, opts('dormer', 'front') | (scroll ? opts('dormer', 'console') : 0), ink(C.white, n));
    put(d.y + d.h, d.rise, d.hip ? d.w / 2 : d.depth, opts('dormer', d.hip ? 'hip' : 'gable'), roof);
  }
}

/** Gutters on every eave board, one downpipe, bracketed eaves on the older classes. */
function eaves(s: Site, k: Kit, paint: RGB) {
  const r = s.rnd,
    col = weighted(r, [
      [C.white, 4],
      [C.brown, 2.5],
      [C.black, 1.5],
      [paint, 2],
    ] as const),
    bracket = s.style.cornice > 0.2 && s.era < 3,
    tint = ink(col);
  if (bracket && s.fronts.every(w => Math.abs(w.top - s.eave) < 0.6 || (w.bottom ?? 0) > w.top - 1))
    k.pen.swap.cornice.add(s.b);
  if (bracket)
    for (const w of s.fronts)
      if (Math.abs(w.top - s.eave) < 0.6)
        frameOf(k.pen, w).put(
          'cornice',
          0,
          s.base + w.top - 0.5,
          0,
          w.len,
          0.5,
          Math.min(s.style.cornice, 0.27),
          ink(s.style.trim as RGB, clamp(Math.round(w.len / 0.62), 2, 32)),
          s.b | opts('cornice', 'mould', 'bracket'),
        );
  let best: { f: Frame; u: number; y: number; k: number } | null = null;
  for (const e of s.bands) {
    if (e.hi - e.lo > 0.24) continue;
    const f = new Frame(k.pen, e.x, e.z, e.rx, e.rz),
      nx = -e.rz,
      nz = e.rx,
      front = nx * s.fx + nz * s.fz;
    f.put('pipe', 0, e.hi - 0.115, 0, e.w, 1, 1, tint, s.b | opts('pipe', 'gutter'));
    // the pipe comes down where a wall stands behind the end of the gutter, on the front or close to it
    for (const u of [0.35, e.w - 0.35]) {
      let d = 0;
      for (const q of [-0.2, -0.34, -0.5])
        if (solidAt(s, f.px(u, q), f.pz(u, q), s.base + 2.2)) {
          d = q;
          break;
        }
      if (!d || !solidAt(s, f.px(u, d), f.pz(u, d), e.lo - 0.4) || solidAt(s, f.px(u, 0.1), f.pz(u, 0.1), s.base + 2.2))
        continue;
      const door = s.door
          ? Math.hypot(
              f.px(u, 0) - s.door.wall.x - s.door.wall.dx * s.door.u,
              f.pz(u, 0) - s.door.wall.z - s.door.wall.dz * s.door.u,
            )
          : 4,
        score = front * 2 + Math.min(door, 3) * 0.4 + e.w * 0.02;
      if (front > -0.3 && (!best || score > best.k))
        best = { f: new Frame(k.pen, f.px(0, -0.3), f.pz(0, -0.3), e.rx, e.rz), u, y: e.hi - 0.05, k: score };
    }
  }
  if (best)
    downspout(
      best.f,
      best.u,
      k.ground(best.f.px(best.u, 0.3), best.f.pz(best.u, 0.3), s.base + 0.6)?.y ?? s.base,
      best.y,
      col,
      s.b,
    );
}

export function chimneys(s: Site, k: Kit) {
  const r = s.rnd;
  for (const c of s.stacks) {
    const n = c.w > 0.8 ? 1 + Math.floor(r() * 3) : 1,
      pots =
        r() < 0.72
          ? n === 1
            ? opts('chimney', 'pot1')
            : n === 2
              ? opts('chimney', 'pot1', 'pot2')
              : opts('chimney', 'pot1', 'pot2', 'pot3')
          : r() < 0.5
            ? opts('chimney', 'flue')
            : 0;
    k.pen.put(
      'chimney',
      c.x - (c.rx * c.w - c.rz * c.d) / 2,
      c.y,
      c.z - (c.rz * c.w + c.rx * c.d) / 2,
      c.rx,
      c.rz,
      c.w,
      1,
      c.d,
      ink(
        pick(r, [
          [0.36, 0.15, 0.075],
          [0.42, 0.2, 0.1],
          [0.4, 0.3, 0.18],
          [0.09, 0.06, 0.05],
        ] as const),
        1,
        plainWall(s),
      ),
      s.b | opts('chimney', 'cap') | pots,
    );
  }
}

/** Window units, dishes, meters, window boxes, a hatch of pipes on the roof. */
function addOns(s: Site, k: Kit) {
  const r = s.rnd;
  for (const w of s.walls) {
    if (w.kind > 2) continue;
    const F = frameOf(k.pen, w);
    for (const o of windows(s, w)) {
      const u = (o.u0 + o.u1) / 2,
        y = s.base + o.v0,
        wide = o.u1 - o.u0;
      if (r() < 0.035 && wide > 0.65 && wide < 1.5)
        F.put('wall', u, y + 0.03, 0, 1, 1, 1, ink(C.pale), s.b | opts('wall', 'ac'));
      else if (w.front && r() < 0.03 && wide > 0.7)
        flowerBox(F, o.u0, y - 0.12, 0, wide, pick(r, [C.white, C.black, C.green, C.brown]), s.b);
    }
  }
  const side = s.walls.find(w => w.kind === 2 && (w.bottom ?? 0) < 0.3 && w.len > 4) ?? s.fronts[0];
  if (side) {
    const F = frameOf(k.pen, side),
      u = side.kind === 2 ? (side.nx * s.fz - side.nz * s.fx > 0 ? side.len - 1.2 : 1.2) : side.len - 0.35;
    if (r() < 0.6 && !solidAt(s, F.px(u, 0.4), F.pz(u, 0.4), s.base + 1.5))
      F.put('wall', u, s.base + 1.55, 0, 1, 1, 1, ink(C.grey), s.b | opts('wall', 'meter'));
    if (r() < 0.13)
      F.put(
        'wall',
        clamp(side.len * r(), 0.5, side.len - 0.5),
        s.base + Math.min(side.top - 0.8, 6.2),
        0,
        1,
        1,
        1,
        ink(C.grey),
        s.b | opts('wall', 'dish'),
      );
  }
  for (const y of s.roofs)
    if (r() < 0.6) {
      const x = s.cx + (r() - 0.5) * s.ex,
        z = s.cz + (r() - 0.5) * s.ez;
      if (solidAt(s, x, z, y - 0.3) && !solidAt(s, x, z, y + 0.4) && wallNear(s, x, z, y - 0.3) > 0.9)
        k.pen.put(
          'bits',
          x,
          y,
          z,
          s.ax,
          s.az,
          1,
          1,
          1,
          ink(C.grey),
          s.b | opts('bits', luma(s.style.roof as RGB) > 0.2 ? 'vent' : 'stack'),
        );
    }
}
