/** Shop fronts: decides on the CPU how every storefront of a loaded tile looks, so that the shader, the awnings and
 *  blade signs of the kit module and the street lights at the door agree. All heights are metres above the base of the
 *  building (the v of its walls), all widths metres along the storefront from its left end. */
import { hash2, hashU32, pick, rng, weighted } from '../../core/rng';
import type { Vec3 } from '../../core/math';
import { USES, type Use } from '../../render/hours';
import { SHOPBIT, SIGN, ShopLayout } from './model';
import type { SignAtlas, Strip } from './signs';
import { stageOf } from './stage';
import type { RGB, StyleTable } from './styles';

/** ids as in data/building_classes.json `storefronts` */
export const TRADE = {
  none: 0,
  shop: 1,
  restaurant: 2,
  bar: 3,
  cafe: 4,
  grocer: 5,
  bank: 6,
  pharmacy: 7,
  service: 8,
  gallery: 9,
  vacant: 10,
  lobby: 11,
  entertainment: 12,
  door: 13,
  loading: 14,
  entrance: 15,
} as const;

export interface ShopDesign {
  name: string;
  /** index into FONTS */
  font: number;
  /** SIGN type */
  sign: number;
  band: RGB;
  ink: RGB;
  /** radiance of the lettering at night, scene units */
  glow: number;
  wood: RGB;
  bits: number;
  /** pavement, top of the bulkhead, top of the glass, bottom and top of the sign band */
  pave: number;
  bulk: number;
  glass: number;
  band0: number;
  band1: number;
  /** width of the end pilasters */
  pier: number;
  door: { u: number; half: number; depth: number };
  /** colour of the lamps and radiance of a white wall inside while it is open */
  kelvin: number;
  lamp: number;
  /** row of render/hours.ts that opens it, and how soon it closes compared with others of that row (below 1 = later) */
  use: Use;
  early: number;
  /** height of the lettering and its centre along the front */
  inkH: number;
  inkU: number;
  /** TRADE of what stands inside */
  goods: number;
  /** strips of the stage (stage.ts) in the window, inside and along the walls */
  show: number;
  inside: number;
  wall: number;
}

/** One storefront standing in the street. dir = unit vector to the right, seen from the street; pos = its lower left
 *  corner on the pavement. */
export interface ShopPlace {
  building: number;
  trade: number;
  pos: Vec3;
  dir: [number, number];
  w: number;
  h: number;
  /** the same number on every visit: seed of everything that is random about this shop */
  slot: number;
  /** where its record lies in the buffer at the moment */
  at: number;
  design: ShopDesign;
  strip: Strip | null;
}

const hex = (n: number): RGB =>
  [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return Math.min(0.82, c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }) as RGB;

const LUM = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** band and lettering that go together */
type Pair = [number, number];

const DARK: Pair[] = [
    [0x141414, 0xf2efe6],
    [0x1c1b1a, 0xe9c46a],
    [0x20262b, 0xffffff],
    [0x2b2420, 0xe8dcc0],
    [0x111111, 0xd9423a],
  ],
  LOUD: Pair[] = [
    [0xc8201c, 0xffe94a],
    [0xf2c31b, 0xc2181b],
    [0xc8201c, 0xffffff],
    [0xf4f1e8, 0xc2181b],
    [0x0c6b3c, 0xffffff],
    [0xf4f1e8, 0x13703f],
    [0x1d4fa3, 0xffffff],
    [0xf2c31b, 0x1a1a1a],
  ];

const SOFT: Pair[] = [
    [0x23402f, 0xefe6cf],
    [0x6d1f23, 0xf0e2c0],
    [0x1f3550, 0xf3ede0],
    [0xe9e3d3, 0x2c2a27],
    [0x3b5a63, 0xffffff],
    [0xb8563a, 0xfaf0dd],
    [0xd9d4c7, 0x7a2320],
    [0x274b46, 0xf0d9a8],
  ],
  CLEAN: Pair[] = [
    [0xf3f2ee, 0x1d4fa3],
    [0xf3f2ee, 0x1a1a1a],
    [0xe7e7e4, 0xb3202a],
    [0x2a7f8e, 0xffffff],
    [0xf3f2ee, 0x5b2a7a],
    [0x3d3d3f, 0xffffff],
  ];

const WOOD = [
    0x15161a, 0x15161a, 0x22302a, 0x2b2118, 0x4a1f1c, 0x1d2c3f, 0x5a4632, 0xd8d2c4, 0xe6dfcd, 0x3c3c3e, 0x8a8a88,
    0x6f7f5a, 0x2b9a94, 0xa8326a, 0xc9552b, 0xd9a52b,
  ],
  METAL = [0x8d8f90, 0x1a1a1c, 0x3a3026, 0x2b2d30];

/** Spadina from Queen to College and Dundas from Beverley to Bathurst, world metres */
const chinatown = (x: number, z: number) =>
  (Math.abs(x + 1250) < 120 && z > -750 && z < -50) || (Math.abs(z + 420) < 80 && x > -1700 && x < -850);

/** for storefronts the map has no name for: plain words, never a real business */
const WORDS: Record<number, string[]> = {
  1: [
    'Vintage',
    'Shoes',
    'Records',
    'Hardware',
    'Luggage',
    'Toys & Games',
    'Fabrics',
    'Cycle Works',
    'Furniture',
    'Jewellery',
    'Kitchen & Home',
    'Sporting Goods',
    'Outfitters',
    'Flowers',
  ],
  2: [
    'Noodle House',
    'Pizza',
    'Sushi',
    'Dumplings',
    'Grill',
    'Pho',
    'Roti',
    'Kitchen',
    'BBQ House',
    'Falafel',
    'Trattoria',
  ],
  3: ['Tavern', 'The Local', 'Taproom', 'Bar', 'Public House'],
  4: ['Coffee', 'Bakery', 'Espresso Bar', 'Tea Room', 'Donuts', 'Bubble Tea', 'Ice Cream'],
  5: ['Variety', 'Fruit Market', 'Convenience', 'Food Mart', 'Fish Market', 'Butcher', 'Fine Foods'],
  6: ['Credit Union', 'Money Exchange'],
  7: ['Pharmacy', 'Drug Mart'],
  8: [
    'Nails & Spa',
    'Barber Shop',
    'Dry Cleaners',
    'Hair Studio',
    'Dental',
    'Tailor',
    'Laundry',
    'Optical',
    'Phone Repair',
    'Massage',
    'Tattoo',
  ],
  9: ['Gallery', 'Books', 'Design', 'Antiques', 'Framing'],
  12: ['Fitness', 'Billiards', 'Karaoke', 'Yoga'],
};

/** lamp colours K, radiance of a white wall inside (dossier 9.3), row of render/hours.ts, how soon they close compared
 *  with others of that row */
const COLD = [
    [3500, 1],
    [4000, 4],
    [5000, 3],
    [6200, 2],
  ] as const,
  PLAIN = [
    [3000, 3],
    [3500, 2],
    [4000, 4],
    [5000, 1],
  ] as const,
  WARM = [
    [2700, 5],
    [3000, 4],
    [4000, 1],
  ] as const;

const LIFE: Record<number, [readonly (readonly [number, number])[], number, number, Use, number]> = {
  1: [PLAIN, 1.6, 3.2, 'shop', 1],
  2: [WARM, 0.25, 0.9, 'bar', 1],
  3: [
    [
      [2200, 2],
      [2400, 3],
      [2700, 2],
    ],
    0.09,
    0.3,
    'bar',
    0.8,
  ],
  4: [WARM, 0.9, 1.8, 'shop', 0.9],
  5: [COLD, 2.6, 4, 'shop', 0.5],
  6: [PLAIN, 1.2, 2, 'shop', 1.2],
  7: [COLD, 2.8, 4, 'shop', 0.55],
  8: [PLAIN, 1.4, 2.6, 'shop', 1],
  9: [PLAIN, 1.8, 3, 'shop', 1.15],
  10: [WARM, 0, 0, 'shop', 2],
  12: [WARM, 0.5, 1.4, 'bar', 0.9],
};

/** What stands in the window: the name of a shop decides, then its trade. Inside and along the walls it depends on the
 *  trade alone. */
const NAMED: [RegExp, string][] = [
  [/music|guitar|piano|audio/i, 'music'],
  [/shoe|sneaker|boot|luggage|leather/i, 'shoes'],
  [/book|record|vinyl|comic|games/i, 'books'],
  [/cycl|bike|sport|hardware|tool/i, 'bikes'],
  [/flower|floris|floral|plant|garden/i, 'flowers'],
  [/toy|gift|card|candy|jewel|party/i, 'gifts'],
  [/furnit|home|kitchen & |light|antique|design|interior|decor|fabric|framing/i, 'living'],
  [/bbq|roast|duck/i, 'roast'],
  [/clean|laundr|tailor/i, 'cleaner'],
];

const STOCK: Record<number, [shows: (readonly [string, number])[], inside: string, wall: string]> = {
  1: [
    [
      ['clothes', 6],
      ['gifts', 1.5],
      ['shoes', 1.5],
      ['living', 1.5],
      ['books', 1],
    ],
    'shopIn',
    'goodsWall',
  ],
  2: [
    [
      ['diner', 4],
      ['sill', 3],
      ['curtain', 1.5],
    ],
    'foodIn',
    'mealWall',
  ],
  3: [[['bar', 1]], 'foodIn', 'barWall'],
  4: [[['cafe', 1]], 'foodIn', 'barWall'],
  5: [
    [
      ['fruit', 3],
      ['variety', 2],
    ],
    'marketIn',
    'goodsWall',
  ],
  6: [[['bank', 1]], 'counterIn', 'pictureWall'],
  7: [[['pharmacy', 1]], 'marketIn', 'goodsWall'],
  8: [
    [
      ['salon', 3],
      ['cleaner', 1],
    ],
    'counterIn',
    'mirrorWall',
  ],
  9: [[['art', 1]], 'shopIn', 'pictureWall'],
  12: [[['gym', 1]], 'counterIn', 'mirrorWall'],
};

const PEOPLE = ['diner', 'cafe', 'bar', 'salon', 'cleaner', 'gym', 'roast'],
  WALLS: Record<string, string> = { clothes: 'clothesWall', books: 'bookWall' };

export function designShop(q: {
  name: string;
  trade: number;
  w: number;
  h: number;
  /** pavement above the building base */
  pave: number;
  seed: number;
  /** a front of before 1945 */
  old: boolean;
  /** in the foot of an office tower, bank or condo: the landlord allows metal frames and quiet signs only */
  sober?: boolean;
  /** where every front shouts: lit boxes in red, yellow and green */
  chinatown?: boolean;
  wall?: RGB;
}): ShopDesign {
  const r = rng(hash2(q.seed, 57)),
    k = q.trade,
    vacant = k === TRADE.vacant,
    old = q.old && r() < 0.8,
    loud =
      (k === TRADE.grocer ||
        (k === TRADE.restaurant && r() < 0.45) ||
        (k === TRADE.service && r() < 0.35) ||
        (!!q.chinatown && k !== TRADE.bar && r() < 0.65)) &&
      !q.sober,
    life = LIFE[k] ?? LIFE[1];
  const [band, ink] = pick(
    r,
    loud
      ? LOUD
      : k === TRADE.bar
        ? DARK
        : k === TRADE.bank
          ? [LOUD[4], LOUD[6], DARK[2], LOUD[2]]
          : k === TRADE.pharmacy || (k === TRADE.service && !q.sober)
            ? CLEAN
            : r() < 0.5 || q.sober
              ? DARK
              : SOFT,
  ).map(hex);
  const sign = vacant
    ? SIGN.unlit
    : k === TRADE.bar
      ? weighted(r, [
          [SIGN.neon, 4],
          [SIGN.spots, 3],
          [SIGN.halo, 1],
        ] as const)
      : loud
        ? weighted(r, [
            [SIGN.box, 6],
            [SIGN.letters, 3],
          ] as const)
        : k === TRADE.bank || k === TRADE.pharmacy
          ? weighted(r, [
              [SIGN.box, 3],
              [SIGN.letters, 4],
            ] as const)
          : k === TRADE.gallery
            ? weighted(r, [
                [SIGN.unlit, 2],
                [SIGN.spots, 3],
              ] as const)
            : old
              ? weighted(r, [
                  [SIGN.spots, 6],
                  [SIGN.halo, 1.5],
                  [SIGN.box, 1.5],
                  [SIGN.letters, 1.5],
                  [SIGN.neon, 0.6],
                ] as const)
              : weighted(r, [
                  [SIGN.letters, 5],
                  [SIGN.box, 3],
                  [SIGN.halo, 2.5],
                  [SIGN.spots, 2],
                ] as const);
  const font = vacant
    ? 0
    : pick(
        r,
        k === TRADE.bar
          ? [6, 5, 3, 14, 8, 17]
          : k === TRADE.bank
            ? [0, 4, 10]
            : k === TRADE.gallery
              ? [16, 2, 3, 4]
              : k === TRADE.cafe
                ? [6, 13, 2, 17, 5, 9, 16]
                : loud
                  ? [7, 11, 0, 15, 1, 9]
                  : k === TRADE.service || k === TRADE.pharmacy
                    ? [0, 15, 9, 10, 13]
                    : [2, 10, 1, 3, 5, 8, 14, 16, 6, 0, 4],
      );
  // heights from the top down: cornice, sign band, transom and glass, bulkhead
  const H = q.h - q.pave,
    tall = H > 4.4,
    bandH = Math.min(sign === SIGN.box ? 0.95 : 0.8, Math.max(0.42, H * (0.15 + 0.05 * r()))),
    band1 = Math.min(q.h - (old ? 0.2 : 0.08) - (tall ? 0.2 : 0), q.pave + (old ? 4.1 : 4.6)),
    band0 = band1 - bandH,
    bulk = q.pave + (k === TRADE.bank || !old ? 0.12 + 0.22 * r() : 0.36 + 0.3 * r()),
    glass = band0 - 0.06;
  const pier = Math.min(0.45, Math.max(0.14, q.w * (old ? 0.055 : 0.03))),
    inner = q.w - 2 * pier,
    half = q.w > 7.5 || (q.w > 4 && (k === TRADE.pharmacy || k === TRADE.bank)) ? 0.95 : Math.min(0.5, inner / 2 - 0.1),
    side = q.w < 3.6 || r() < 0.55,
    u = Math.min(
      q.w - pier - half - 0.08,
      Math.max(
        pier + half + 0.08,
        side
          ? r() < 0.5
            ? pier + half + 0.08 + 0.02 * inner
            : q.w - pier - half - 0.08 - 0.02 * inner
          : q.w * (0.4 + 0.2 * r()),
      ),
    );
  const transom = glass - q.pave > 2.65,
    name = q.name || (vacant ? 'For Lease' : pick(r, WORDS[k] ?? WORDS[1])),
    wood = hex(pick(r, !q.sober && (old || r() < 0.4) ? WOOD : METAL));
  const [shows, inside, along] = STOCK[k] ?? STOCK[1],
    show =
      k === TRADE.bar || k === TRADE.bank
        ? shows[0][0]
        : (NAMED.find(([re]) => re.test(name))?.[1] ??
          (k === TRADE.restaurant && q.chinatown && r() < 0.35 ? 'roast' : weighted(r, shows))),
    wall = WALLS[show] ?? along;
  const bits =
    (PEOPLE.includes(show) ? SHOPBIT.people : 0) |
    (vacant ? (r() < 0.75 ? SHOPBIT.papered : 0) | SHOPBIT.closed : 0) |
    (transom ? SHOPBIT.transom : 0) |
    (!vacant && r() < 0.36 ? SHOPBIT.shutter : 0) |
    ((k === TRADE.bar || k === TRADE.restaurant || k === TRADE.grocer || k === TRADE.service) && r() < 0.6
      ? SHOPBIT.neonOpen
      : 0) |
    (!old && q.wall && r() < 0.5 ? SHOPBIT.pierBrick : 0) |
    (old && r() < 0.3 ? SHOPBIT.tiled : 0) |
    (old ? 0 : SHOPBIT.modern);
  // by law no sign may be brighter than 300 cd/m2; tubes are, but they are thin
  const lit = sign === SIGN.box ? 1.3 : sign === SIGN.neon ? 10 : sign === SIGN.letters ? 2.3 : 0.4;
  return {
    name,
    font,
    sign,
    band: LUM(band) > 0.5 && sign === SIGN.box ? (band.map(v => v * 0.92) as RGB) : band,
    ink,
    glow: lit * (0.75 + 0.5 * r()),
    wood,
    bits,
    pave: q.pave,
    bulk,
    glass,
    band0,
    band1,
    pier,
    door: { u, half, depth: old && q.w > 3.4 ? 0.75 + 0.55 * r() : r() < 0.3 ? 0.6 : 0 },
    kelvin: weighted(r, life[0]) * (0.95 + 0.1 * r()),
    lamp: life[1] + (life[2] - life[1]) * r(),
    use: life[3],
    early: life[4],
    inkH: bandH * (sign === SIGN.box ? 0.86 : 0.78),
    inkU: q.w > 6 && r() < 0.25 ? 0.3 : 0.5,
    goods: k,
    show: stageOf(show, r),
    inside: stageOf(inside, r),
    wall: wall ? stageOf(wall, r) : 255,
  };
}

const F = ShopLayout.size / 4,
  o = Object.fromEntries(Object.entries(ShopLayout.offsets).map(([k, v]) => [k, v / 4])) as Record<
    keyof typeof ShopLayout.offsets,
    number
  >,
  NONE = 0xffff;

/** All storefronts of the loaded tiles. A tile gets one run of records, wherever there is room: nothing about a shop
 *  may depend on where that is. Slot 0 stands for walls whose shop is unknown, its lettering is the neon OPEN of every
 *  window. */
export class ShopBook {
  readonly buffer: GPUBuffer;
  readonly tiles = new Map<string, ShopPlace[]>();
  private free: [number, number][];
  private f = new Float32Array(F);
  private u = new Uint32Array(this.f.buffer);

  constructor(
    private d: GPUDevice,
    private atlas: SignAtlas,
    private table: () => StyleTable,
    /** a wall has 14 bits for its slot */
    readonly capacity = 16000,
  ) {
    this.buffer = d.createBuffer({
      label: 'shops',
      size: capacity * ShopLayout.size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.free = [[1, capacity]];
    const any = {
      ...designShop({ name: '', trade: TRADE.shop, w: 6, h: 4, pave: 0, seed: 7, old: true }),
      wood: hex(0x22302a),
    };
    this.write({
      building: 0,
      trade: TRADE.shop,
      pos: [0, 0, 0],
      dir: [1, 0],
      w: 6,
      h: 4,
      slot: 0,
      at: 0,
      design: any,
      strip: null,
    });
    atlas.get('OPEN', 9, s => {
      d.queue.writeBuffer(this.buffer, o.text * 4, new Float32Array([s.x, s.y, s.w, s.h]));
      d.queue.writeBuffer(this.buffer, o.ids * 4, new Uint32Array([s.layer]));
    });
  }

  /** Storefront records of a tile as in its pack (`sb`, `sp`) with their names. Returns `first` for prepareWalls: the
   *  slot of the first shop - 1. */
  add(
    tile: string,
    sb: ArrayLike<number>,
    sp: ArrayLike<number>,
    names: readonly (string | undefined)[],
  ): number | undefined {
    this.remove(tile);
    const n = sb.length,
      run = this.free.find(q => q[1] - q[0] >= n);
    if (!n || !run) {
      if (n) console.warn('[facades] no room for the shops of ' + tile);
      return undefined;
    }
    const first = run[0];
    run[0] += n;
    if (run[0] >= run[1]) this.free.splice(this.free.indexOf(run), 1);
    const T = this.table(),
      list: ShopPlace[] = [];
    // the cut-off corner with the door in it belongs to the shop beside it: same colours, same sign band, same hours
    const beside = (i: number) => {
      let best = i,
        d = 9;
      for (let j = 0; j < n; j++)
        if (sb[j] === sb[i] && sp[j * 8 + 7] < TRADE.lobby)
          for (const e of [0, sp[j * 8 + 5]]) {
            const D = Math.hypot(
              sp[j * 8] + sp[j * 8 + 3] * e - sp[i * 8],
              sp[j * 8 + 2] + sp[j * 8 + 4] * e - sp[i * 8 + 2],
            );
            if (D < d) {
              d = D;
              best = j;
            }
          }
      return best;
    };
    for (let i = 0; i < n; i++) {
      const q = i * 8,
        corner = sp[q + 7] === TRADE.entrance,
        o = corner ? beside(i) : i,
        b = sb[i],
        s = T.styles[b],
        P = T.plans[b],
        base = T.base(b),
        trade = corner && o !== i ? sp[o * 8 + 7] : sp[q + 7],
        w = sp[q + 5],
        h = sp[q + 6],
        pave = Math.min(1.5, Math.max(-1, sp[q + 1] - base)),
        top = P ? Math.max(P.G, pave + 2.4) : pave + h,
        seed = hash2(P?.seed16 ?? b, o * 7 + 3),
        street =
          !s || s.family === 'retail' || s.family === 'house' || s.family === 'warehouse' || s.family === 'utility';
      const place: ShopPlace = {
        building: b,
        trade,
        pos: [sp[q], sp[q + 1], sp[q + 2]],
        dir: [sp[q + 3], sp[q + 4]],
        w,
        h,
        slot: seed,
        at: first + i,
        strip: null,
        design: designShop({
          name: names[i] ?? '',
          trade,
          w,
          h: Math.min(top, pave + h + 0.6),
          pave,
          seed,
          old: !s || street,
          sober: !street,
          chinatown: chinatown(sp[q], sp[q + 2]),
          wall: s?.wall,
        }),
      };
      if (corner) {
        place.trade = TRADE.entrance;
        const D = place.design;
        D.door = { u: w / 2, half: Math.min(0.55, w / 2 - 0.3), depth: 0 };
        if (D.sign === SIGN.box) D.sign = SIGN.unlit;
        D.bits &= ~SHOPBIT.neonOpen;
      }
      list.push(place);
      this.write(place);
      if (!corner && (trade < TRADE.lobby || trade === TRADE.entertainment))
        this.atlas.get(place.design.name, place.design.font, t => {
          place.strip = t;
          if (this.tiles.get(tile) === list) this.write(place);
        });
    }
    this.tiles.set(tile, list);
    for (const p of list) if (p.strip) this.write(p);
    return first - 1;
  }

  remove(tile: string) {
    const l = this.tiles.get(tile);
    if (!l) return;
    this.tiles.delete(tile);
    for (const p of l)
      if (p.trade < TRADE.lobby || p.trade === TRADE.entertainment) this.atlas.release(p.design.name, p.design.font);
    this.free.push([l[0].at, l[0].at + l.length]);
    this.free.sort((a, b) => a[0] - b[0]);
    for (let i = this.free.length - 1; i > 0; i--)
      if (this.free[i][0] <= this.free[i - 1][1]) {
        this.free[i - 1][1] = this.free[i][1];
        this.free.splice(i, 1);
      }
  }

  private write(p: ShopPlace) {
    const { design: s, strip: t } = p,
      { f, u } = this,
      W = Math.min(p.w - 2 * s.pier - 0.2, 7.5),
      ih = t ? Math.min(s.inkH, W / t.aspect) : 0,
      seed = hash2(p.slot, 5);
    f.fill(0);
    f.set([...s.band, s.sign], o.band);
    f.set([...s.ink, s.glow], o.ink);
    f.set([...s.wood, s.pave], o.wood);
    if (t) f.set([t.x, t.y, t.w, t.h], o.text);
    f.set([ih, t ? ih * t.aspect : 0, p.w * s.inkU, (s.band0 + s.band1) / 2], o.size);
    f.set([s.bulk, s.glass, s.band0, s.band1], o.front);
    f.set([s.door.u, s.door.half, s.door.depth, s.pier], o.door);
    f.set([s.kelvin, s.lamp, USES.indexOf(s.use), (hashU32(seed) / 4294967296) * s.early], o.room);
    u.set(
      [t ? t.layer : NONE, (s.goods | (s.show << 8) | (s.inside << 16) | (s.wall << 24)) >>> 0, seed, s.bits],
      o.ids,
    );
    this.d.queue.writeBuffer(this.buffer, p.at * ShopLayout.size, f);
  }
}
