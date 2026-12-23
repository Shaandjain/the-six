/** What is seen through the windows of the city: shop displays, furniture, shelves, people. Painted once at start
 *  (stage.wgsl) into strips of 8 x 2.25 metres that wrap around, one per layer of a texture array. The facade shader
 *  only looks a strip up at the right depth behind the glass (interior.wgsl). Every strip is a list of things from back
 *  to front. */
import { hash2, pick, rng } from '../../core/rng';
import { registerInclude, shader } from '../../gpu/shader';
import { genMips, TU } from '../../gpu/textures';
import type { Renderer } from '../../render/renderer';
import type { SignAtlas } from './signs';

const W = 8,
  H = 2.25,
  PX = [1024, 256] as const,
  LEVELS = 9;

const THING = {
  block: 0,
  person: 1,
  sitter: 2,
  rail: 3,
  shelf: 4,
  bouquet: 5,
  crate: 6,
  bike: 7,
  chair: 8,
  lamp: 9,
  plant: 10,
  poster: 11,
  painting: 12,
  roast: 13,
  screen: 14,
  sofa: 15,
  vase: 16,
  curtain: 17,
  table: 18,
  cat: 19,
  guitar: 20,
} as const;

/** Words on posters, eight per theme: shop, food, market, health and services, bank and gym, empty shop */
const WORDS = [
  'SALE',
  '50% OFF',
  'NEW IN',
  'CLEARANCE',
  'GIFT CARDS',
  'FINAL SALE',
  'BUY 1 GET 1',
  'WINTER SALE',
  'TAKE OUT',
  'LUNCH SPECIAL',
  'FRESH DAILY',
  'WE DELIVER',
  'LICENSED',
  'BREAKFAST',
  'PATIO OPEN',
  'TRY OUR SOUP',
  'LOTTERY',
  'ATM INSIDE',
  'COLD DRINKS',
  'ICE',
  'PHONE CARDS',
  'MILK',
  'OPEN LATE',
  '2 FOR $5',
  'FLU SHOTS',
  'WALK-INS',
  'NOW HIRING',
  'SAME DAY',
  'PASSPORT PHOTOS',
  'BOOK TODAY',
  'OPEN SUNDAY',
  'SPECIAL',
  'JOIN NOW',
  'FREE MONTH',
  'LOW RATES',
  'FREE TRIAL',
  'GET STARTED',
  'NO FEES',
  'WELCOME',
  'NEW CLASSES',
  'FOR LEASE',
  'FOR RENT',
  'RETAIL SPACE',
  'FOR LEASE',
  'COMING SOON',
  'FOR LEASE',
  'STORE CLOSED',
  'WE MOVED',
];

type Put = (
  thing: keyof typeof THING,
  x: number,
  y: number,
  w: number,
  h: number,
  variant?: number,
  color?: number,
) => void;

interface Hand {
  put: Put;
  r: () => number;
  /** n places along the strip, a little out of step */
  along(n: number, f: (x: number, i: number) => void, loose?: number): void;
  wood(): number;
  cloth(): number;
}

const WOOD = [0x6b4a2f, 0x8a6a48, 0x3a2a1e, 0x4d3423, 0xb08d62],
  CLOTH = [0x5c6670, 0x7a7468, 0x2f3a46, 0x8a5a44, 0x44503f, 0xa39a88, 0x33302e, 0x6e3434],
  WHITE = 0xdedad2,
  BLACK = 0x1d1d20,
  STEEL = 0x9a9c9d;

const lamps = (k: Hand, n: number, w: number, y: number, variant: number, color = BLACK) =>
  k.along(n, x => k.put('lamp', x, y + 0.12 * k.r(), w, 0.9, variant, color), 0.1);

const crowd = (k: Hand, n: number, y = 0) => k.along(n, x => k.put('person', x, y, 0.6, 1.8), 1);

const posters = (k: Hand, n: number, w: number, h: number, y: number, theme: number, loose = 0.4) =>
  k.along(
    n,
    x => {
      const s = 0.85 + 0.3 * k.r();
      k.put('poster', x, y + 0.1 * k.r(), w * s, h * s, theme);
    },
    loose,
  );

/** group: strips to choose from */
const STRIPS: Record<string, ((k: Hand) => void)[]> = {
  // ---- shop windows: 0 = the board they stand on, right above the bulkhead
  clothes: [
    k => {
      posters(k, 2, 1, 1.45, 0.5, 0);
      k.along(4, (x, i) => {
        k.put('block', x, 0, 1.2, 0.1, 0, WHITE);
        k.put('person', x - 0.28, 0.1, 0.6, 1.75, 1);
        if (i % 2) k.put('person', x + 0.3, 0.1, 0.6, 1.75, 1);
        else {
          k.put('block', x + 0.36, 0.1, 0.42, 0.42, 0, WHITE);
          k.put('shelf', x + 0.36, 0.52, 0.4, 0.24, 15, WHITE);
        }
      });
    },
    k => {
      k.put('rail', 1.2, 0, 1.9, 1.6);
      k.put('rail', 5.1, 0, 1.6, 1.5);
      k.put('poster', 3, 0.7, 0.8, 1.1, 0);
      for (const x of [2.7, 3.35, 6.7]) k.put('person', x, 0, 0.6, 1.75, 1);
      k.put('chair', 6.1, 0, 0.6, 0.9, 0, k.wood());
      k.put('shelf', 7.5, 0, 0.8, 0.9, 25, k.wood());
      k.put('vase', 7.4, 0.9, 0.2, 0.35, 0, 0x8c4a2e);
      k.put('shelf', 4, 0, 0.8, 0.34, 10, k.wood());
    },
    k => {
      posters(k, 3, 0.7, 1, 0.9, 0);
      k.along(3, (x, i) => {
        k.put('shelf', x, 0, 1.3, [0.9, 1.3, 0.66][i], [25, 35, 20][i], WHITE);
        k.put('person', x + 1.05, 0, 0.6, 1.75, 1);
        if (i) k.put('person', x + 1.5, 0, 0.6, 1.75, 1);
      });
      k.put('screen', 1.3, 1.2, 0.9, 0.52, 1);
    },
  ],
  shoes: [
    k => {
      posters(k, 3, 0.75, 1, 1, 0);
      k.along(4, (x, i) => {
        k.put('shelf', x, 0, 1.7, i % 2 ? 0.98 : 0.66, i % 2 ? 30 : 20, i % 2 ? WHITE : k.wood());
        if (i % 2 === 0) k.put('vase', x - 0.4, 0.66, 0.3, 0.3, 0, 0x5a3220);
      });
    },
  ],
  books: [
    k => {
      k.along(4, (x, i) => {
        k.put('shelf', x, 0, 1.8, 0.62, 21, k.wood());
        for (let j = -2; j <= 2; j++)
          k.put(j % 2 ? 'poster' : 'painting', x + j * 0.35, 0.63, 0.28, 0.4 + 0.08 * k.r(), 0, k.cloth());
        if (i === 1) k.put('cat', x + 0.9, 0, 0.4, 0.34, 0, 0x4a3a2c);
      });
      posters(k, 2, 0.6, 0.85, 1.25, 0);
    },
  ],
  gifts: [
    k => {
      k.along(4, (x, i) => {
        k.put('shelf', x, 0, 1.5, i % 2 ? 1.05 : 0.7, i % 2 ? 36 : 24, i % 2 ? WHITE : k.wood());
        k.put('vase', x + 0.95, 0, 0.3, 0.62, 1, 0x2f5f66);
      });
      lamps(k, 5, 0.2, 1.55, 0);
    },
  ],
  living: [
    k => {
      k.put('painting', 1.4, 1.05, 1.1, 0.8, 1, k.wood());
      k.put('painting', 5.8, 1.1, 0.7, 0.9, 1, BLACK);
      k.put('sofa', 1.3, 0, 1.7, 0.8, 0, k.cloth());
      k.put('lamp', 2.5, 0, 0.42, 1.55, 2);
      k.put('table', 3.3, 0, 0.8, 0.5, 0, k.wood());
      k.put('vase', 3.3, 0.5, 0.2, 0.36, 1, 0xb8b2a4);
      k.put('chair', 4.3, 0, 0.8, 0.9, 1, k.cloth());
      k.put('plant', 5.1, 0, 0.8, 1.3);
      k.put('block', 6, 0, 1.2, 0.78, 3, k.wood());
      k.put('lamp', 5.7, 0.78, 0.3, 0.5, 2);
      k.put('vase', 6.3, 0.78, 0.22, 0.32, 0, 0x33505c);
      k.put('chair', 7.2, 0, 0.6, 0.9, 0, k.wood());
      lamps(k, 3, 0.36, 1.5, 1, 0x8c3b22);
    },
  ],
  bikes: [
    k => {
      k.put('shelf', 0.7, 0, 1.1, 1.7, 43, STEEL);
      posters(k, 2, 0.8, 1.1, 0.95, 0);
      k.put('bike', 2.3, 0, 1.8, 1, 0, 0x7a1a16);
      k.put('bike', 4.5, 0.55, 1.8, 1, 0, 0x1f3e5c);
      k.put('block', 4.5, 0, 1.3, 0.55, 0, BLACK);
      k.put('bike', 6.6, 0, 1.8, 1, 0, 0x2b2b2b);
      k.put('shelf', 7.7, 0, 0.7, 1.1, 30, STEEL);
    },
  ],
  music: [
    k => {
      const paint = () => pick(k.r, [0x8a3b12, 0xa8641c, 0x1a1a1c, 0x7c1614, 0xd6cdb6, 0x24465e, 0x5a2c12]);
      posters(k, 2, 0.5, 0.7, 1.3, 0);
      k.along(11, (x, i) => k.put('guitar', x, 1.12, 0.4, 0.98, i % 3 ? 1 : 0, paint()), 0.1);
      for (const x of [1.1, 5.2]) {
        k.put('block', x, 0, 0.66, 0.62, 0, 0x26221f);
        k.put('block', x, 0.62, 0.66, 0.24, 0, 0x4a3a2c);
      }
      for (const x of [0.35, 2.1, 2.8, 3.6, 4.3, 6.2, 6.9, 7.6])
        k.put('guitar', x, 0.04, 0.42, 1.04, x > 4 ? 1 : 0, paint());
    },
  ],
  flowers: [
    k => {
      k.put('block', 4, 0, 7.4, 0.5, 0, 0x6d5a44);
      k.along(10, x => k.put('bouquet', x, 0.5, 0.52, 0.85), 0.3);
      k.along(11, x => k.put('bouquet', x, 0, 0.5, 0.62), 0.3);
      k.put('plant', 0.2, 0, 0.9, 1.7);
      k.put('plant', 4.2, 0.5, 0.8, 1.2);
    },
  ],
  diner: [
    k => {
      k.along(
        4,
        (x, i) => {
          const c = k.wood();
          k.put('chair', x - 0.62, 0, 0.5, 0.9, 4, c);
          k.put('chair', x + 0.62, 0, 0.5, 0.9, 0, c);
          if (i !== 2) {
            k.put('sitter', x - 0.55, 0, 0.6, 1.3);
            if (i % 2 === 0) k.put('sitter', x + 0.55, 0, 0.6, 1.3, 1);
          }
          k.put('table', x, 0, 0.85, 0.74, 1, k.wood());
          k.put('plant', x + 1.02, 0, 0.5, 0.75);
        },
        0.05,
      );
      lamps(k, 4, 0.3, 1.62, 1, 0x2d2a26);
    },
    k => {
      posters(k, 2, 0.45, 0.62, 1.05, 8);
      k.along(
        5,
        x => {
          k.put('chair', x - 0.5, 0, 0.5, 0.9, 4, BLACK);
          k.put('table', x, 0, 0.7, 0.74, 1, WHITE);
        },
        0.1,
      );
      k.along(6, x => k.put('plant', x, 0, 0.5, 0.5 + 0.3 * k.r()), 0.5);
      lamps(k, 6, 0.2, 1.7, 0);
    },
  ],
  sill: [
    k => {
      k.along(9, x => k.put('plant', x, 0, 0.5, 0.42 + 0.3 * k.r()), 0.6);
      posters(k, 3, 0.36, 0.5, 1, 8);
      lamps(k, 4, 0.34, 1.6, 1, 0x7c2b1c);
    },
  ],
  curtain: [
    k => {
      k.along(4, x => k.put('curtain', x, 0, 1.95, 0.92, 0, 0xb5ab94), 0);
      lamps(k, 5, 0.24, 1.6, 0);
    },
  ],
  roast: [
    k => {
      k.put('person', 4, 0, 0.6, 1.75);
      k.put('block', 4, 0, 8, 0.42, 4, STEEL);
      k.put('roast', 1.7, 1.2, 3, 0.6);
      k.put('roast', 6, 1.2, 2.2, 0.6);
      posters(k, 3, 0.55, 0.75, 0.6, 8);
    },
  ],
  bar: [
    k => {
      k.put('shelf', 1.6, 0, 2.6, 0.36, 12, k.wood());
      posters(k, 3, 0.4, 0.55, 1, 0);
      k.along(
        4,
        (x, i) => {
          k.put('chair', x, 0, 0.4, 0.62, 3, k.wood());
          if (i % 2) k.put('sitter', x, 0.14, 0.6, 1.3, i > 2 ? 1 : 0);
        },
        0.5,
      );
      k.put('table', 5.2, 0, 3.4, 0.9, 0, k.wood());
      lamps(k, 5, 0.18, 1.6, 0);
    },
  ],
  cafe: [
    k => {
      k.along(
        6,
        (x, i) => {
          k.put('chair', x, 0, 0.4, 0.6, 3, k.wood());
          if (i % 3 !== 1) k.put('sitter', x, 0.1, 0.6, 1.3, i % 2);
        },
        0.3,
      );
      k.put('table', 2, 0, 3.7, 0.82, 0, k.wood());
      k.put('table', 6, 0, 3.7, 0.82, 0, k.wood());
      lamps(k, 4, 0.32, 1.6, 1, WHITE);
      k.put('plant', 4, 0.8, 0.4, 0.5);
    },
    k => {
      posters(k, 2, 0.5, 0.7, 1.1, 8);
      k.along(
        6,
        x => {
          k.put('block', x, 0, 1.1, 0.36, 0, k.wood());
          k.put('crate', x, 0.36, 0.95, 0.34, 8);
        },
        0.05,
      );
      k.put('plant', 1.4, 0.7, 0.5, 0.6);
      lamps(k, 6, 0.22, 1.65, 0);
    },
  ],
  fruit: [
    k => {
      posters(k, 5, 0.6, 0.8, 1.15, 16);
      k.along(11, x => k.put('crate', x, 0.42, 0.68, 0.36), 0.04);
      k.along(12, x => k.put('crate', x, 0, 0.62, 0.36), 0.04);
    },
    k => {
      k.along(4, x => k.put('shelf', x, 0, 1.7, 1.7, 40 + (k.r() < 0.5 ? 2 : 3), WHITE), 0.1);
      k.along(12, x => k.put('crate', x, 0, 0.62, 0.36), 0.04);
      posters(k, 3, 0.7, 0.9, 1.1, 16);
      k.along(3, x => k.put('bouquet', x, 0.05, 0.5, 0.7), 1);
    },
  ],
  variety: [
    k => {
      k.along(5, (x, i) => k.put('shelf', x, 0, 1.4, 1.4, i % 2 ? 42 : 43, STEEL), 0.05);
      posters(k, 7, 0.72, 0.95, 0.75, 16, 0.5);
      posters(k, 6, 0.36, 0.5, 0.15, 16, 0.8);
    },
  ],
  bank: [
    k => {
      k.along(2, x => k.put('poster', x, 0.05, 1.05, 1.9, 32));
      k.put('plant', 3.9, 0, 0.8, 1.35);
      k.put('plant', 7.7, 0, 0.8, 1.25);
    },
  ],
  pharmacy: [
    k => {
      k.along(3, (x, i) => {
        k.put('shelf', x, 0, 1.5, 1.5, 43, WHITE);
        k.put('poster', x + 1.3, 0.1, 0.85, 1.5, i === 1 ? 24 : 16);
      });
    },
  ],
  salon: [
    k => {
      posters(k, 3, 0.6, 0.85, 1.05, 24);
      k.along(3, (x, i) => {
        k.put('chair', x, 0.1, 0.8, 0.9, 1, BLACK);
        if (i) k.put('sitter', x, 0.05, 0.6, 1.3);
        if (i === 1) k.put('person', x + 0.55, 0, 0.6, 1.75);
      });
      k.put('plant', 0.4, 0, 0.7, 1.1);
      k.put('shelf', 5.4, 0, 0.9, 1.1, 32, WHITE);
    },
  ],
  cleaner: [
    k => {
      k.put('rail', 2, 0.35, 3, 1.75);
      k.put('rail', 6, 0.35, 2.6, 1.75);
      k.put('person', 4.1, 0, 0.6, 1.75);
      k.put('block', 4, 0, 8, 0.7, 2, 0x8d8676);
      k.put('poster', 7.6, 0.8, 0.5, 0.7, 24);
    },
  ],
  art: [
    k => {
      k.put('painting', 1.4, 0.45, 1.7, 1.35, 0, WHITE);
      k.put('painting', 4.1, 0.6, 1.1, 1.1, 1, BLACK);
      k.put('painting', 6.6, 0.5, 1.5, 1.2, 0, WHITE);
      for (const x of [2.8, 5.3]) {
        k.put('block', x, 0, 0.36, 0.95, 0, WHITE);
        k.put('vase', x, 0.95, 0.3, 0.46, 0, x < 4 ? 0x20303a : 0x8c4a2e);
      }
    },
    k => {
      k.put('painting', 0.9, 0.95, 0.9, 0.7, 1, 0x7a5a28);
      k.put('painting', 3.5, 1, 0.6, 0.75, 0, 0x7a5a28);
      k.put('painting', 5.6, 0.9, 1, 0.75, 1, 0x4a3018);
      k.along(4, (x, i) => {
        k.put('chair', x - 0.55, 0, 0.7, 0.9, i % 2, i % 2 ? k.cloth() : k.wood());
        k.put('table', x + 0.4, 0, 0.9, 0.7, 0, k.wood());
        k.put(i % 2 ? 'vase' : 'lamp', x + 0.55, 0.7, 0.26, 0.5, i % 2 ? 0 : 2, 0x35586a);
      });
      lamps(k, 2, 0.4, 1.6, 1, 0x7a5a28);
    },
  ],
  gym: [
    k => {
      k.along(3, x => k.put('person', x + 0.5, 0, 0.6, 1.75), 1);
      posters(k, 3, 1.3, 1.95, 0, 32, 0.1);
      k.put('plant', 2.6, 0, 0.7, 1);
    },
  ],
  // ---- further inside, 0 = the floor
  shopIn: [
    k => {
      k.along(
        4,
        (x, i) => (i % 2 ? k.put('shelf', x, 0, 1.3, 1.5, 45, k.wood()) : k.put('rail', x, 0, 1.6, 1.45)),
        0.1,
      );
      crowd(k, 3);
    },
    k => {
      k.along(4, x => k.put('shelf', x, 0, 1.5, 1.7, 40 + pick(k.r, [1, 3, 4, 6]), k.wood()), 0.1);
      k.put('person', 3, 0, 0.6, 1.8);
      k.put('block', 3.1, 0, 1.9, 1.02, 3, k.wood());
      k.put('screen', 3.5, 1.1, 0.4, 0.3, 1);
      k.put('person', 6.2, 0, 0.6, 1.8);
    },
  ],
  foodIn: [
    k => {
      k.put('person', 7.3, 0, 0.6, 1.8);
      k.along(4, (x, i) => {
        k.put('chair', x - 0.6, 0, 0.5, 0.9, 4, BLACK);
        k.put('chair', x + 0.6, 0, 0.5, 0.9, 0, BLACK);
        if (i !== 1) k.put('sitter', x - 0.55, 0, 0.6, 1.3);
        if (i !== 3) k.put('sitter', x + 0.55, 0, 0.6, 1.3, 1);
        k.put('table', x, 0, 0.8, 0.74, 1, k.wood());
      });
      lamps(k, 5, 0.26, 1.7, 0);
    },
    k => {
      k.put('shelf', 2.6, 0.9, 3.6, 1.1, 32, k.wood());
      for (const x of [1.4, 3.4]) k.put('person', x, 0, 0.6, 1.8);
      k.put('block', 2.6, 0, 4.6, 1.1, 1, k.wood());
      for (const x of [0.9, 1.7, 2.6, 3.5, 4.3]) k.put('chair', x, 0, 0.4, 0.74, 3, BLACK);
      k.put('sitter', 1.7, 0.25, 0.6, 1.3);
      k.put('sitter', 3.5, 0.25, 0.6, 1.3);
      k.put('table', 6.5, 0, 0.8, 0.74, 1, k.wood());
      k.put('sitter', 5.95, 0, 0.6, 1.3);
      lamps(k, 6, 0.3, 1.66, 1, 0x26231f);
    },
  ],
  marketIn: [
    k => {
      k.along(4, (x, i) => k.put('shelf', x, 0, 1.75, 1.85, i % 2 ? 52 : 53, WHITE), 0.04);
      crowd(k, 2);
    },
  ],
  counterIn: [
    k => {
      k.put('poster', 1.2, 1.2, 0.8, 0.9, 32);
      k.put('person', 2.4, 0, 0.6, 1.8);
      k.put('person', 5, 0, 0.6, 1.8);
      k.put('block', 3.4, 0, 4.4, 1.1, 1, k.wood());
      for (const x of [2.8, 4.4]) k.put('screen', x, 1.18, 0.44, 0.32, 1);
      k.put('chair', 6.6, 0, 0.8, 0.9, 1, k.cloth());
      k.put('chair', 7.5, 0, 0.8, 0.9, 1, k.cloth());
      k.put('plant', 0.4, 0, 0.8, 1.4);
    },
  ],
  home: [
    k => {
      k.put('painting', 1.6, 1.25, 0.9, 0.65, 1, BLACK);
      k.put('painting', 6.6, 1.2, 0.5, 0.7, 1, k.wood());
      k.put('sofa', 1.6, 0, 2, 0.86, 0, k.cloth());
      k.put('lamp', 2.95, 0, 0.44, 1.58, 2);
      k.put('plant', 3.8, 0, 0.9, 1.45);
      k.put('shelf', 5, 0, 1.1, 1.95, 51, k.wood());
      k.put('vase', 5.9, 0, 0.3, 0.6, 1, 0x5a4a38);
      k.put('chair', 6.9, 0, 0.8, 0.9, 1, k.cloth());
      k.put('lamp', 7.7, 0, 0.4, 1.5, 2);
    },
    k => {
      k.put('painting', 0.6, 1.2, 0.7, 0.9, 1, k.wood());
      k.put('chair', 1.6, 0, 0.5, 0.9, 4, k.wood());
      k.put('chair', 3.5, 0, 0.5, 0.9, 0, k.wood());
      k.put('sitter', 3.4, 0, 0.6, 1.3, 1);
      k.put('table', 2.5, 0, 1.6, 0.75, 0, k.wood());
      k.put('lamp', 2.5, 1.45, 0.46, 0.9, 1, 0xc9b48a);
      k.put('block', 5, 0, 1.4, 0.9, 3, k.wood());
      k.put('lamp', 4.6, 0.9, 0.32, 0.5, 2);
      k.put('vase', 5.4, 0.9, 0.22, 0.34, 1, 0xa9c0c4);
      k.put('plant', 6.5, 0, 0.8, 1.2);
      k.put('shelf', 7.4, 0, 0.9, 1.6, 46, WHITE);
    },
    k => {
      k.put('block', 1.6, 0, 1.8, 0.5, 2, WHITE);
      k.put('screen', 1.6, 0.68, 1.25, 0.72, 2);
      k.put('plant', 2.9, 0, 0.8, 1.5);
      k.put('chair', 3.8, 0, 0.8, 0.9, 1, k.cloth());
      k.put('painting', 4.6, 1.2, 0.5, 0.5, 0, WHITE);
      k.put('lamp', 5.2, 0, 0.42, 1.6, 2);
      k.put('shelf', 6.3, 0, 1.3, 1.9, 51, WHITE);
      k.put('plant', 7.5, 0, 0.7, 0.9);
    },
    k => {
      k.put('block', 1.8, 1.42, 2.6, 0.75, 1, WHITE);
      k.put('person', 1.1, 0, 0.6, 1.8);
      k.put('block', 1.8, 0, 2.6, 0.92, 1, WHITE);
      k.put('vase', 2.6, 0.92, 0.2, 0.3, 1, 0x7a8f5a);
      k.put('block', 3.6, 0, 0.72, 1.8, 2, STEEL);
      k.put('table', 5.6, 0, 1.4, 0.75, 0, k.wood());
      k.put('screen', 5.6, 0.9, 0.56, 0.34, 1);
      k.put('chair', 5.2, 0, 0.6, 1, 2, BLACK);
      k.put('lamp', 6.2, 0.75, 0.24, 0.45, 2);
      k.put('plant', 7.2, 0, 0.8, 1);
      lamps(k, 2, 0.26, 1.55, 0);
    },
  ],
  office: [
    k => {
      k.along(
        4,
        (x, i) => {
          k.put('chair', x - 0.1, 0, 0.6, 1.1, 2, BLACK);
          if (i % 2) k.put('sitter', x - 0.1, 0.08, 0.6, 1.3);
          k.put('table', x, 0, 1.6, 0.74, 0, WHITE);
          k.put('screen', x - 0.35, 0.92, 0.56, 0.35, 1);
          k.put('screen', x + 0.28, 0.92, 0.56, 0.35, 1);
        },
        0.1,
      );
      k.put('plant', 7.8, 0, 0.8, 1.35);
      k.put('person', 3.9, 0, 0.6, 1.8);
    },
    k => {
      k.put('screen', 1.8, 1, 1.7, 0.95, 1);
      for (const x of [0.6, 1.4, 2.2, 3]) k.put('chair', x, 0, 0.6, 1.1, 2, BLACK);
      for (const x of [0.65, 2.25, 3.05]) k.put('sitter', x, 0.08, 0.6, 1.3);
      k.put('table', 1.8, 0, 3.4, 0.74, 0, k.wood());
      k.put('person', 3.9, 0, 0.6, 1.8);
      k.along(3, x => k.put('block', 4.6 + x * 0.32, 0, 0.8, 1.25, 4, STEEL), 0);
      k.put('plant', 7.7, 0, 0.8, 1.6);
      k.put('plant', 5.4, 1.25, 0.4, 0.5);
    },
    k => {
      k.put('shelf', 1, 0, 1.7, 1.9, 51, WHITE);
      k.put('shelf', 4.6, 0, 1.2, 1.4, 43, STEEL);
      k.along(
        3,
        x => {
          k.put('chair', x + 0.5, 0, 0.6, 1.1, 2, 0x2c3a4a);
          k.put('table', x + 0.6, 0, 1.4, 0.74, 0, k.wood());
          k.put('screen', x + 0.7, 0.92, 0.6, 0.36, 1);
        },
        0.1,
      );
      k.put('person', 5.6, 0, 0.6, 1.8);
      k.put('plant', 7.6, 0, 0.7, 1.2);
    },
  ],
  hall: [
    k => {
      posters(k, 4, 0.7, 0.9, 1.1, 24);
      k.put('shelf', 0.8, 0, 1.4, 1.1, 31, WHITE);
      k.along(5, (x, i) => {
        k.put('chair', x + 0.4, 0, 0.5, 0.9, 0, 0x2f5a78);
        if (i % 2) k.put('sitter', x + 0.4, 0, 0.6, 1.25, 1);
        k.put('table', x, 0, 1.2, 0.72, 0, 0xb08d62);
      });
      k.put('person', 7.2, 0, 0.6, 1.8);
    },
  ],
  // ---- along the walls of shops
  goodsWall: [k => k.along(4, (x, i) => k.put('shelf', x, 0, 1.95, 2.1, [63, 62, 53, 64][i], k.wood()), 0)],
  clothesWall: [
    k =>
      k.along(
        4,
        (x, i) => {
          if (i % 2) k.put('shelf', x, 0, 1.2, 2.05, 65, WHITE);
          else {
            k.put('rail', x, 1.02, 2.2, 1.02);
            k.put('rail', x, 0, 2.2, 0.98);
          }
        },
        0,
      ),
  ],
  barWall: [
    k => {
      k.along(2, x => k.put('shelf', x, 0.95, 2.4, 1.15, 32, k.wood()));
      k.along(4, x => k.put('poster', x + 0.2, 1.1, 0.75, 0.95, 8), 0.2);
      k.put('block', 4, 0, 8, 0.95, 1, k.wood());
    },
  ],
  bookWall: [k => k.along(4, x => k.put('shelf', x, 0, 1.96, 2.15, 61, k.wood()), 0)],
  mealWall: [
    k => {
      k.put('block', 4, 0, 8, 0.98, 1, k.wood());
      k.along(
        5,
        (x, i) => {
          const w = 0.55 + 0.5 * k.r();
          k.put('painting', x, 1.15, w, 0.5 + 0.3 * k.r(), i % 2, i % 2 ? BLACK : k.wood());
        },
        0.3,
      );
      lamps(k, 5, 0.16, 1.72, 0);
    },
  ],
  mirrorWall: [
    k => {
      k.put('block', 4, 0.76, 8, 0.05, 0, WHITE);
      k.along(
        4,
        x => {
          k.put('block', x, 0.85, 0.86, 1.2, 0, 0x4a3a2c);
          k.put('block', x, 0.89, 0.78, 1.12, 0, 0xaebabd);
          k.put('shelf', x + 1, 1.05, 0.9, 0.9, 32, WHITE);
        },
        0,
      );
      lamps(k, 8, 0.12, 1.98, 0);
    },
  ],
  pictureWall: [
    k => {
      k.along(
        4,
        (x, i) => {
          const w = 0.8 + 0.8 * k.r();
          k.put('painting', x, 0.95 + 0.2 * k.r(), w, 0.7 + 0.45 * k.r(), i % 2, i % 3 ? BLACK : 0x7a5a28);
        },
        0.3,
      );
    },
  ],
  // ---- paper on the glass: 8 boards of 1 x 1 m (bottom), above them two rows of 16 sheets, half a metre apart
  paper: [
    k => {
      for (let i = 0; i < 8; i++) k.put('poster', i + 0.5, 0.18, 0.92, 0.7, 40 + 100);
      for (let i = 0; i < 32; i++)
        k.put(
          'poster',
          (i % 16) * 0.5 + 0.25,
          i < 16 ? 1.16 : 1.72,
          0.34 + 0.06 * k.r(),
          0.44 + 0.06 * k.r(),
          8 * (i % 4),
        );
    },
  ],
};

/** first strip and number of strips of every group */
export const STAGE = Object.fromEntries(
  (() => {
    let at = 0;
    return Object.entries(STRIPS).map(([k, l]) => {
      const e: [string, [number, number]] = [k, [at, l.length]];
      at += l.length;
      return e;
    });
  })(),
) as Record<string, [number, number]>;

/** a strip of that group */
export const stageOf = (group: string, r: () => number) => {
  const g = STAGE[group];
  return g[0] + Math.floor(r() * g[1]);
};

const snake = (k: string) => k.replace(/[A-Z]/g, c => '_' + c).toUpperCase();

registerInclude(
  'gen/stage',
  [
    `const STAGE_SIZE = vec2f(${W}., ${H}); const STAGE_PX = vec2f(${PX[0]}., ${PX[1]}.);`,
    ...Object.entries(THING).map(([k, v]) => `const THING_${snake(k)} = ${v}u;`),
    ...Object.entries(STAGE).map(([k, v]) => `const STAGE_${snake(k)} = vec2u(${v[0]}u, ${v[1]}u);`),
  ].join('\n'),
);

function listOf(recipe: (k: Hand) => void, seed: number): number[] {
  const r = rng(seed),
    out: number[] = [];
  recipe({
    r,
    put: (t, x, y, w, h, variant = 0, color = 0x808080) => {
      out.push(x, y, w, h, THING[t], Math.floor(r() * 0xffffff), variant, color);
    },
    along: (n, f, loose = 0.15) => {
      for (let i = 0; i < n; i++) f(((i + 0.5 + (r() - 0.5) * loose) * W) / n, i);
    },
    wood: () => pick(r, WOOD),
    cloth: () => pick(r, CLOTH),
  });
  return out;
}

export function bakeStage(r: Renderer, signs: SignAtlas): GPUTextureView {
  const d = r.gpu.device,
    lists = Object.values(STRIPS)
      .flat()
      .map((f, i) => listOf(f, hash2(i, 77))),
    S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    F = GPUShaderStage.FRAGMENT;
  const tex = d.createTexture({
    label: 'facadeStage',
    size: [PX[0], PX[1], lists.length],
    format: 'rgba8unorm-srgb',
    mipLevelCount: LEVELS,
    usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT,
  });
  const items = d.createBuffer({ label: 'stage items', size: 4 * lists.reduce((a, l) => a + l.length, 0), usage: S }),
    words = d.createBuffer({ label: 'stage words', size: WORDS.length * 32, usage: S }),
    at = d.createBuffer({
      label: 'stage strips',
      size: lists.length * 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  let n = 0;
  lists.forEach((l, i) => {
    d.queue.writeBuffer(items, n * 4, new Float32Array(l));
    d.queue.writeBuffer(at, i * 256, new Uint32Array([n / 8, l.length / 8, 0, 0]));
    n += l.length;
  });
  const layout = d.createBindGroupLayout({
    label: 'stage',
    entries: [
      { binding: 0, visibility: F, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: F, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: F, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } },
    ],
  });
  const s = shader(d, '/src/city/facades/stage.wgsl'),
    group = d.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: items } },
        { binding: 1, resource: { buffer: words } },
        { binding: 2, resource: { buffer: at, size: 16 } },
      ],
    });
  const lettering = WORDS.map(
    (w, i) =>
      new Promise<void>(ok =>
        signs.get(w, i % 3 ? 0 : 7, t => {
          d.queue.writeBuffer(words, i * 32, new Float32Array([t.x, t.y, t.w, t.h, t.layer, t.aspect, 0, 0]));
          ok();
        }),
      ),
  );
  const pipe = d.createRenderPipelineAsync({
    label: 'stage',
    layout: d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), layout] }),
    vertex: { module: s.module, entryPoint: 'vsFull' },
    fragment: { module: s.module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm-srgb' }] },
  });
  r.track(
    Promise.all([pipe, ...lettering])
      .then(([p]) => {
        for (let i = 0; i < lists.length; i++) {
          const e = d.createCommandEncoder({ label: 'stage' }),
            q = e.beginRenderPass({
              colorAttachments: [
                {
                  view: tex.createView({
                    dimension: '2d',
                    baseArrayLayer: i,
                    arrayLayerCount: 1,
                    baseMipLevel: 0,
                    mipLevelCount: 1,
                  }),
                  loadOp: 'clear',
                  storeOp: 'store',
                },
              ],
            });
          q.setPipeline(p);
          q.setBindGroup(0, r.globals.group(s.uses));
          q.setBindGroup(1, group, [i * 256]);
          q.draw(3);
          q.end();
          d.queue.submit([e.finish()]);
        }
        genMips(d, tex);
        WORDS.forEach((w, i) => signs.release(w, i % 3 ? 0 : 7));
        for (const b of [items, words, at]) b.destroy();
      })
      .catch(e => console.error('[stage] ' + e.message)),
  );
  return tex.createView({ dimension: '2d-array' });
}
