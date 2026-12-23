/** Synthetic buildings of every class with exactly the vertex words and record arrays of the city tiles, so that the
 *  lab runs the same code path as the game. */
import table from '../../data/building_classes.json';
import { packOct } from '../core/math';
import { hash2, pick, rng, weighted } from '../core/rng';
import { WorldMeshBuilder } from '../render/statics';

type P = [number, number];

export interface Shop {
  name: string;
  kind: string;
  w?: number;
}

export interface Spec {
  cls: string;
  /** left end of the front seen from the street, and the front line */
  x: number;
  z: number;
  w: number;
  d: number;
  levels?: number;
  era?: number;
  hint?: string;
  seed?: number;
  shops?: Shop[];
  /** neighbours hide the side walls */
  left?: boolean;
  right?: boolean;
  roof?: 'flat' | 'front_gable' | 'side_gable' | 'hip' | 'mansard';
  bay?: boolean;
  tower?: { w: number; d: number; levels: number; round?: boolean };
  flags?: number;
}

const C = Object.fromEntries((table.classes as any[]).map(c => [c.name, c])),
  HINT = Object.fromEntries((table.walls as any[]).map(c => [c.name, c.id])),
  SHOP = Object.fromEntries((table.storefronts as any[]).map(c => [c.name, c.id]));

const FIELDS = [
  'base',
  'height',
  'cx',
  'cz',
  'ax',
  'az',
  'ex',
  'ez',
  'cls',
  'levels',
  'era',
  'seed',
  'flags',
  'wall',
  'name',
  'eave',
  'plinth',
  'gf',
  'fh',
  'fx',
  'fz',
  'num',
] as const;

export class Blocks {
  wb = new WorldMeshBuilder();
  rec = Object.fromEntries(FIELDS.map(k => [k, [] as number[]])) as Record<(typeof FIELDS)[number], number[]>;
  sb: number[] = [];
  sp: number[] = [];
  sn: number[] = [];
  strings = [''];
  private flip = 1;
  private id = 0;
  private b = 0;
  private y0 = 0.15;

  /** face -1: the building looks at -z instead of +z */
  add(s: Spec, face = 1): number {
    this.flip = face;
    this.id = 0;
    const c = C[s.cls],
      b = (this.b = this.rec.cls.length),
      R = rng(hash2(s.seed ?? b * 7 + 3, 5)),
      levels = s.levels ?? 3,
      gf = c.ground,
      fh = c.floor,
      pl = c.plinth,
      par = s.roof && s.roof !== 'flat' ? 0 : 0.9,
      eave = pl + gf + (levels - 1) * fh + 0.35 + par;
    const x0 = s.x,
      x1 = s.x + s.w,
      z1 = s.z,
      z0 = s.z - s.d,
      A: P = [x0, z1],
      B: P = [x1, z1],
      D: P = [x1, z0],
      E: P = [x0, z0],
      side = (hidden?: boolean) => (hidden ? 3 : 2);
    let H = eave;
    // front: shops cut the ground floor into pieces, the wall above is one piece
    const bayed = s.bay && s.w > 4;
    let front: P[] = [A, B];
    if (bayed) {
      const l = s.x + s.w * 0.1,
        r = l + Math.min(3.1, s.w * 0.55),
        o = 0.95;
      front = [A, [l, z1], [l + 0.75, z1 + o], [r - 0.75, z1 + o], [r, z1], B];
    }
    if (s.shops?.length) {
      const tot = s.shops.reduce((t, q) => t + (q.w ?? 1), 0);
      let x = x0;
      for (const q of s.shops) {
        const w = ((q.w ?? 1) / tot) * s.w,
          i = this.sb.length;
        this.wall([x, z1], [x + w, z1], -1.5, gf, gf, 1, SHOP[q.kind] ?? 1);
        this.sb.push(b);
        const p = this.turn([x, z1]);
        this.sp.push(p[0], this.y0, p[1], face, 0, w, gf, SHOP[q.kind] ?? 1);
        this.sn.push(this.str(q.name));
        void i;
        x += w;
      }
      this.wall(A, B, gf, eave, eave, 1);
    } else for (let i = 0; i + 1 < front.length; i++) this.wall(front[i], front[i + 1], -1.5, eave, eave, 1);
    this.wall(B, D, -1.5, eave, eave, side(s.right));
    this.wall(D, E, -1.5, eave, eave, 2);
    this.wall(E, A, -1.5, eave, eave, side(s.left));
    const roof = s.roof ?? 'flat',
      yr = eave - par,
      over = 0.35;
    if (roof === 'flat') {
      this.flat([...front, D, E], yr, 4);
      if (par) {
        const t = 0.3,
          a: P = [x0 + t, z1 - t],
          q: P = [x1 - t, z1 - t],
          e: P = [x1 - t, z0 + t],
          f: P = [x0 + t, z0 + t];
        for (const [m, n] of [
          [q, a],
          [e, q],
          [f, e],
          [a, f],
        ] as [P, P][])
          this.wall(m, n, yr, eave, eave, 5);
        for (const r of [
          [A, B, q, a],
          [B, D, e, q],
          [D, E, f, e],
          [E, A, a, f],
        ])
          this.flat(r, eave, 5);
      }
    } else if (roof === 'front_gable') {
      const xm = (x0 + x1) / 2,
        h = s.w * 0.42;
      H = eave + h;
      this.gable(A, B, eave, h);
      this.gable(D, E, eave, h);
      this.slope(
        [
          [x0 - over, z1 + over],
          [xm, z1 + over],
          [xm, z0 - over],
          [x0 - over, z0 - over],
        ],
        [eave - over * 0.84, eave + h, eave + h, eave - over * 0.84],
      );
      this.slope(
        [
          [xm, z1 + over],
          [x1 + over, z1 + over],
          [x1 + over, z0 - over],
          [xm, z0 - over],
        ],
        [eave + h, eave - over * 0.84, eave - over * 0.84, eave + h],
      );
    } else if (roof === 'side_gable') {
      const zm = (z0 + z1) / 2,
        h = s.d * 0.36;
      H = eave + h;
      this.gable(B, D, eave, h);
      this.gable(E, A, eave, h);
      this.slope(
        [
          [x0, z1 + over],
          [x1, z1 + over],
          [x1, zm],
          [x0, zm],
        ],
        [eave - over * 0.72, eave - over * 0.72, eave + h, eave + h],
      );
      this.slope(
        [
          [x1, z0 - over],
          [x0, z0 - over],
          [x0, zm],
          [x1, zm],
        ],
        [eave - over * 0.72, eave - over * 0.72, eave + h, eave + h],
      );
      if (bayed) {
        const [l, r] = [front[1][0], front[4][0]],
          w = r - l,
          g = w * 0.75,
          zf = z1 + 0.95,
          xm = (l + r) / 2;
        this.gable([l, zf], [r, zf], eave, g);
        this.slope(
          [
            [l - 0.25, zf + 0.3],
            [xm, zf + 0.3],
            [xm, zm],
            [l - 0.25, zm],
          ],
          [eave - 0.3, eave + g, eave + g, eave - 0.3],
        );
        this.slope(
          [
            [xm, zf + 0.3],
            [r + 0.25, zf + 0.3],
            [r + 0.25, zm],
            [xm, zm],
          ],
          [eave + g, eave - 0.3, eave - 0.3, eave + g],
        );
      }
    } else if (roof === 'hip') {
      const xm = (x0 + x1) / 2,
        zm = (z0 + z1) / 2,
        h = Math.min(s.w, s.d) * 0.36,
        k = Math.max(0, (s.d - s.w) / 2),
        f: P = [xm, zm + k],
        g: P = [xm, zm - k],
        o = 0.4,
        a: P = [x0 - o, z1 + o],
        q: P = [x1 + o, z1 + o],
        e: P = [x1 + o, z0 - o],
        t: P = [x0 - o, z0 - o],
        lo = eave - 0.25;
      H = eave + h;
      this.slope([a, q, f], [lo, lo, eave + h]);
      this.slope([q, e, g, f], [lo, lo, eave + h, eave + h]);
      this.slope([e, t, g], [lo, lo, eave + h]);
      this.slope([t, a, f, g], [lo, lo, eave + h, eave + h]);
    } else if (roof === 'mansard') {
      const o = 0.75,
        h = 2.7;
      H = eave + h;
      this.slope([A, B, [x1, z1 - o], [x0, z1 - o]], [eave, eave, H, H]);
      this.slope([D, E, [x0, z0 + o], [x1, z0 + o]], [eave, eave, H, H]);
      this.flat(
        [
          [x0, z1 - o],
          [x1, z1 - o],
          [x1, z0 + o],
          [x0, z0 + o],
        ],
        H,
        4,
      );
      for (const [m, n] of [
        [B, D],
        [E, A],
      ] as [P, P][])
        this.wall(m, n, eave, H, H, 3);
    }
    if (s.tower) {
      // point tower on a podium, set back from the street
      const t = s.tower,
        xm = (x0 + x1) / 2,
        zm = z1 - 3 - t.d / 2,
        top = yr + t.levels * fh + 1.2;
      H = top;
      let ring: P[] = [
        [xm - t.w / 2, zm + t.d / 2],
        [xm + t.w / 2, zm + t.d / 2],
        [xm + t.w / 2, zm - t.d / 2],
        [xm - t.w / 2, zm - t.d / 2],
      ];
      if (t.round) {
        const n = 28;
        ring = Array.from(
          { length: n },
          (_, i) =>
            [
              xm + (Math.cos((i / n) * 2 * Math.PI - 2.2) * t.w) / 2,
              zm - (Math.sin((i / n) * 2 * Math.PI - 2.2) * t.d) / 2,
            ] as P,
        );
        this.curved(ring, yr, top);
      } else for (let i = 0; i < 4; i++) this.wall(ring[i], ring[(i + 1) % 4], yr, top, top, i === 0 ? 1 : 2);
      this.flat(ring, top - 1, 4);
      const pw = t.w * 0.45,
        pd = t.d * 0.45,
        q: P[] = [
          [xm - pw / 2, zm + pd / 2],
          [xm + pw / 2, zm + pd / 2],
          [xm + pw / 2, zm - pd / 2],
          [xm - pw / 2, zm - pd / 2],
        ];
      for (let i = 0; i < 4; i++) this.wall(q[i], q[(i + 1) % 4], top - 1, top + 4.5, top + 4.5, 6);
      this.flat(q, top + 4.5, 4);
    }
    const ctr = this.turn([(x0 + x1) / 2, (z0 + z1) / 2]),
      f =
        (s.flags ?? 0) |
        (s.shops ? 2 | 8 : 0) |
        (s.left || s.right ? 1 << 6 : 0) |
        (s.left ? 1 << 20 : 0) |
        (s.right ? 1 << 21 : 0) |
        (s.cls.includes('condo') || s.cls === 'slab_apartment' ? 1 << 17 : 0);
    const v: Record<string, number> = {
      base: this.y0,
      height: H,
      cx: ctr[0],
      cz: ctr[1],
      ax: 1,
      az: 0,
      ex: s.w / 2,
      ez: s.d / 2,
      cls: c.id,
      levels: levels + (s.tower?.levels ?? 0),
      era: s.era ?? 1,
      seed: s.seed ?? hash2(b, 77),
      flags: f,
      wall: HINT[s.hint ?? 'any'],
      name: 0,
      eave,
      plinth: pl,
      gf,
      fh,
      fx: 0,
      fz: face,
      num: 100 + b * 2,
    };
    for (const k of FIELDS) this.rec[k].push(v[k]);
    void R;
    return b;
  }

  private str(s: string) {
    let i = this.strings.indexOf(s);
    if (i < 0) i = this.strings.push(s) - 1;
    return i;
  }

  private turn(p: P): P {
    return this.flip > 0 ? p : [-p[0], -p[1]];
  }

  private word(len: number, kind: number, shop = 0) {
    return (Math.min(4095, Math.round(len * 10)) | (kind << 12) | (shop << 16) | (this.id++ << 20)) >>> 0;
  }

  private wall(p0: P, p1: P, y0: number, y1: number, y1r: number, kind: number, shop = 0) {
    const a = this.turn(p0),
      b = this.turn(p1),
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      tx = (b[0] - a[0]) / len,
      tz = (b[1] - a[1]) / len,
      n = packOct(-tz, 0, tx),
      e = this.word(len, kind, shop),
      g = this.y0,
      w = this.wb;
    w.quad(
      w.vert(a[0], g + y0, a[1], n, 0, y0, this.b, e),
      w.vert(b[0], g + y0, b[1], n, len, y0, this.b, e),
      w.vert(b[0], g + y1r, b[1], n, len, y1r, this.b, e),
      w.vert(a[0], g + y1, a[1], n, 0, y1, this.b, e),
    );
  }

  private gable(p0: P, p1: P, y: number, h: number) {
    const a = this.turn(p0),
      b = this.turn(p1),
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = packOct(-(b[1] - a[1]) / len, 0, (b[0] - a[0]) / len),
      e = this.word(len, 0),
      g = this.y0,
      w = this.wb;
    w.tri(
      w.vert(a[0], g + y, a[1], n, 0, y, this.b, e),
      w.vert(b[0], g + y, b[1], n, len, y, this.b, e),
      w.vert((a[0] + b[0]) / 2, g + y + h, (a[1] + b[1]) / 2, n, len / 2, y + h, this.b, e),
    );
  }

  private curved(ring: P[], y0: number, y1: number) {
    // one wall around the tower, smooth normals
    const q = ring.map(p => this.turn(p)),
      n = q.length,
      L = q.map((p, i) => Math.hypot(q[(i + 1) % n][0] - p[0], q[(i + 1) % n][1] - p[1])),
      tot = L.reduce((a, b) => a + b, 0),
      e = this.word(tot, 1),
      w = this.wb,
      g = this.y0,
      cx = q.reduce((a, p) => a + p[0], 0) / n,
      cz = q.reduce((a, p) => a + p[1], 0) / n;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const a = q[i],
        b = q[(i + 1) % n],
        na = Math.hypot(a[0] - cx, a[1] - cz),
        nb = Math.hypot(b[0] - cx, b[1] - cz),
        A = packOct((a[0] - cx) / na, 0, (a[1] - cz) / na),
        B = packOct((b[0] - cx) / nb, 0, (b[1] - cz) / nb);
      w.quad(
        w.vert(a[0], g + y0, a[1], A, u, y0, this.b, e),
        w.vert(b[0], g + y0, b[1], B, u + L[i], y0, this.b, e),
        w.vert(b[0], g + y1, b[1], B, u + L[i], y1, this.b, e),
        w.vert(a[0], g + y1, a[1], A, u, y1, this.b, e),
      );
      u += L[i];
    }
  }

  private flat(ring: P[], y: number, kind: number) {
    const e = this.word(0, kind),
      n = packOct(0, 1, 0),
      v = ring.map(p => {
        const q = this.turn(p);
        return this.wb.vert(q[0], this.y0 + y, q[1], n, q[0], -q[1], this.b, e);
      });
    for (let i = 1; i + 1 < v.length; i++) this.wb.tri(v[0], v[i], v[i + 1]);
  }

  private slope(ring: P[], y: number[]) {
    const q = ring.map(p => this.turn(p)),
      p = q.map((a, i) => [a[0], this.y0 + y[i], a[1]]),
      U = [0, 1, 2].map(k => p[1][k] - p[0][k]),
      V = [0, 1, 2].map(k => p[2][k] - p[0][k]),
      n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]],
      l = Math.hypot(...n),
      N = n.map(k => k / l),
      s = Math.hypot(N[0], N[2]),
      up = [(-N[0] * N[1]) / s, s, (-N[2] * N[1]) / s],
      rt = [N[2] / s, 0, -N[0] / s],
      e = this.word(0, 4),
      w = this.wb,
      O = packOct(N[0], N[1], N[2]);
    const v = p.map(a =>
      w.vert(a[0], a[1], a[2], O, a[0] * rt[0] + a[2] * rt[2], a[0] * up[0] + a[1] * up[1] + a[2] * up[2], this.b, e),
    );
    for (let i = 1; i + 1 < v.length; i++) w.tri(v[0], v[i], v[i + 1]);
  }
}

export const SHOPS: Shop[] = [
  { name: 'Night Baker', kind: 'cafe' },
  { name: 'Lee Garden', kind: 'restaurant' },
  { name: 'Queen Dental', kind: 'service' },
  { name: 'Terroni', kind: 'restaurant' },
  { name: 'Black Market Vintage', kind: 'shop' },
  { name: 'Sonic Boom', kind: 'shop' },
  { name: 'The Cameron House', kind: 'bar' },
  { name: 'Kensington Fruit Market', kind: 'grocer' },
  { name: 'For Lease', kind: 'vacant' },
  { name: 'Type Books', kind: 'gallery' },
  { name: 'Jimmy’s Coffee', kind: 'cafe' },
  { name: 'Pharma Plus', kind: 'pharmacy' },
  { name: 'Horseshoe Tavern', kind: 'bar' },
  { name: 'Steve’s Music', kind: 'shop' },
  { name: 'Nails & Spa', kind: 'service' },
  { name: '華盛超級市場', kind: 'grocer' },
  { name: 'Dumpling House', kind: 'restaurant' },
  { name: 'Community Bank', kind: 'bank' },
  { name: 'Bar Raval', kind: 'bar' },
  { name: 'Rotate This', kind: 'shop' },
];

/** Typical dimensions and roofs per class. */
const SHAPE: Record<string, (r: () => number, i: number) => Partial<Spec>> = {
  glass_office: r => ({ w: 38 + r() * 14, d: 34, levels: 22 + Math.floor(r() * 22), era: pick(r, [5, 6, 7, 7]) }),
  black_steel: r => ({ w: 40 + r() * 20, d: 32, levels: 24 + Math.floor(r() * 24), era: 4 }),
  precast_office: r => ({ w: 32 + r() * 16, d: 28, levels: 9 + Math.floor(r() * 12), era: 5 }),
  limestone_bank: r => ({ w: 22 + r() * 14, d: 24, levels: 5 + Math.floor(r() * 7), era: 3 }),
  warehouse: r => ({ w: 24 + r() * 16, d: 26, levels: 4 + Math.floor(r() * 3), era: 2 }),
  shop_row: r => ({
    w: 5.2 + r() * 2.4,
    d: 16,
    levels: r() > 0.45 ? 3 : 2,
    era: weighted(r, [
      [1, 5],
      [2, 3],
      [3, 2],
    ] as const),
  }),
  bay_gable: () => ({ w: 5.4, d: 14, levels: 2, roof: 'side_gable', bay: true }),
  annex_house: r => ({ w: 8.6 + r() * 2, d: 14, levels: 2, roof: r() > 0.4 ? 'front_gable' : 'hip', era: 2 }),
  cottage: r => ({ w: 5.4 + r(), d: 10, levels: 1, roof: 'side_gable', era: 0 }),
  foursquare: r => ({ w: 7 + r(), d: 12, levels: 2, roof: 'hip', era: 2 }),
  walkup: r => ({ w: 16 + r() * 6, d: 18, levels: 3 + Math.floor(r() * 2), era: r() > 0.5 ? 3 : 4 }),
  slab_apartment: r => ({ w: 46 + r() * 12, d: 18, levels: 15 + Math.floor(r() * 9), era: 4 }),
  glass_condo: (r, i) => ({
    w: 34,
    d: 30,
    levels: 3,
    era: 7,
    tower: { w: 26, d: 24, levels: 22 + Math.floor(r() * 18), round: i % 3 === 1 },
  }),
  podium_condo: r => ({ w: 38, d: 30, levels: 4, era: 7, tower: { w: 25, d: 22, levels: 18 + Math.floor(r() * 18) } }),
  modern_retail: r => ({ w: 20 + r() * 14, d: 24, levels: 1 + Math.floor(r() * 3), era: 6 }),
  institutional_stone: r => ({ w: 26 + r() * 10, d: 20, levels: 3, roof: r() > 0.5 ? 'hip' : 'flat', era: 1 }),
  institutional_modern: r => ({ w: 32 + r() * 14, d: 24, levels: 5 + Math.floor(r() * 6), era: 5 }),
  church: () => ({ w: 15, d: 32, levels: 1, roof: 'front_gable', era: 1 }),
  industrial: r => ({ w: 34 + r() * 14, d: 24, levels: 1 + Math.floor(r() * 2), era: 3 }),
  laneway_garage: r => ({ w: 3.8 + r() * 3, d: 6, levels: 1, roof: r() > 0.6 ? 'front_gable' : 'flat', era: 4 }),
  parking: () => ({ w: 44, d: 30, levels: 6, era: 5 }),
  hospital: r => ({ w: 44, d: 26, levels: 8 + Math.floor(r() * 6), era: pick(r, [5, 7]) }),
  school: () => ({ w: 40, d: 18, levels: 3, era: 2 }),
  hotel: r => ({ w: 34, d: 20, levels: 14 + Math.floor(r() * 10), era: 5 }),
  theatre: () => ({ w: 18, d: 30, levels: 3, era: 2 }),
  townhouse: () => ({ w: 5, d: 11, levels: 3, era: 6 }),
  mansard_row: () => ({ w: 5.4, d: 13, levels: 2, roof: 'mansard', era: 1 }),
  midrise_condo: r => ({ w: 34, d: 24, levels: 7 + Math.floor(r() * 6), era: 7 }),
  small_office: r => ({ w: 16 + r() * 12, d: 20, levels: 3 + Math.floor(r() * 5), era: pick(r, [3, 4, 5]) }),
  utility: () => ({ w: 9, d: 8, levels: 1, era: 3 }),
};

const GAP: Record<string, number> = {
  shop_row: 0,
  bay_gable: 0,
  mansard_row: 0,
  townhouse: 0,
  annex_house: 2.4,
  foursquare: 1.8,
  cottage: 1.4,
  laneway_garage: 0.3,
};

/** n buildings of a class side by side, centred on x = 0, front line at z. Returns the row's half width. */
export function row(
  B: Blocks,
  cls: string,
  n: number,
  z: number,
  face: 1 | -1,
  seed = 1,
  xc = 0,
  shops = cls === 'shop_row' ||
    cls === 'modern_retail' ||
    cls === 'podium_condo' ||
    cls === 'theatre' ||
    cls === 'small_office',
): number {
  const r = rng(hash2(seed, cls.length * 31 + cls.charCodeAt(0))),
    items = Array.from({ length: n }, (_, i) => ({ cls, seed: hash2(seed * 131 + i, 9), ...SHAPE[cls](r, i) }) as Spec),
    gap = GAP[cls] ?? 9,
    tot = items.reduce((s, q) => s + q.w + gap, -gap);
  let x = xc - tot / 2;
  items.forEach((q, i) => {
    const k = Math.max(1, Math.round(q.w / 6));
    if (shops) q.shops = Array.from({ length: k }, (_, j) => SHOPS[hash2(seed * 17 + i * 5 + j, 3) % SHOPS.length]);
    B.add({ ...q, x, z, left: gap === 0 && i > 0, right: gap === 0 && i < n - 1 }, face);
    x += q.w + gap;
  });
  return tot / 2;
}

export const CLASS_LIST = Object.keys(SHAPE);
