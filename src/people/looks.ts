/** Who somebody is and what they wear: body, face, hair and clothes from a seed, the air temperature, the place and the
 *  errand. Colours are sRGB. */
import { clamp } from '../core/math';
import { hashU32, pick, rng, weighted } from '../core/rng';
import type { Assets } from './assets';
import type { Attachment } from './gpu';

export type Style = 'office' | 'shop' | 'market' | 'night' | 'campus' | 'visitor' | 'home' | 'work' | 'run';

export interface Look {
  /** 0 man, 1 woman (children use the woman's build), 2 dog */
  body: 0 | 1 | 2;
  kid: boolean;
  old: boolean;
  /** height factor, girth, head size; standing height in metres */
  size: [number, number, number];
  tall: number;
  parts: Attachment[];
  /** walking clips that fit, first is the usual one */
  gait: string;
  /** m/s on an open sidewalk */
  pace: number;
  /** arm poses in use: what the hands hold */
  right: 'cup' | 'phone' | 'bag' | 'umbrella' | null;
  umbrella: boolean;
  pockets: boolean;
}

export interface Wear {
  /** air temperature in deg C */
  temp: number;
  rain: number;
  snow: number;
  /** worth sunglasses */
  sun: boolean;
  style: Style;
}

const c = (hex: string) => {
  const v = parseInt(hex, 16);
  return (0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0;
};

type W<T> = readonly (readonly [T, number])[];

const COTTON = 0,
  WOOL = 1,
  NYLON = 2,
  LEATHER = 3,
  DENIM = 4,
  HAIR = 5,
  PLASTIC = 6,
  PAPER = 7,
  METAL = 8,
  REFLECT = 9,
  SCREEN = 10;

const KNIT = 1,
  MELANGE = 2,
  PLAID = 3,
  STRIPES = 4,
  PIN = 5,
  BLOSSOM = 6,
  HERRING = 7;

/** the skin ends at a neckline; worn over the jacket: `tuck` moves it out */
const OPEN = 0x40000,
  OVER = 0x80000;

/** millimetres by which things move out to lie on a jacket that is thicker than the one they were cut for */
const OUT: Record<string, Record<string, number>> = {
  scarf: { hoodie: 14, blazer: 12, coat: 16, puffer: 21, parka: 26 },
  backpack: { tee: 6, shirt: 4, dress: 4, abaya: 6, hoodie: 13, blazer: 10, coat: 13, puffer: 20, parka: 26 },
  cross: { tee: 18, shirt: 18, dress: 16, abaya: 16, blazer: 24, hoodie: 28, coat: 26, puffer: 33, parka: 40 },
  vest: { tee: 6, shirt: 6, hoodie: 9, puffer: 14, parka: 40 },
  hijab: { tee: 10, shirt: 10, dress: 8, abaya: 10, hoodie: 20, blazer: 14 },
};

/** jackets with a high collar, and where it ends on a woman: headscarves go inside, long hair stays behind */
const COLLAR: Record<string, number> = { coat: 1.42, puffer: 1.455, parka: 1.44 };
/** pattern word, see people.surface.wgsl. size 0..15 around 4 = as drawn; bit 16 = also on sewn-on parts */
const pat = (cloth: number, kind = 0, size = 4, all = true) => kind | (size << 4) | (cloth << 8) | (all ? 0x10000 : 0);

// skin tone, hair colours and the face that goes with them, roughly by the census of the City of Toronto
interface Origin {
  face: string;
  tone: string[];
  hair: W<string>;
  eyes: string[];
  afro?: boolean;
  straight?: boolean;
}

const DARK: W<string> = [
    ['17130f', 6],
    ['231a14', 4],
  ],
  BROWN: W<string> = [
    ['2b1d14', 4],
    ['4a3222', 4],
    ['6b4a30', 2],
    ['8d6a45', 1.2],
    ['b8935f', 1],
    ['7a3b22', 0.4],
  ];

const ORIGINS: W<Origin> = [
  [
    {
      face: 'h1',
      tone: ['cfa38a', 'c6957a', 'd4ad97', 'bc896b', 'ae7b5b'],
      hair: BROWN,
      eyes: ['5a7a8c', '6b7a4a', '4b3522', '3a2a1c'],
    },
    46,
  ],
  [{ face: 'h5', tone: ['9c6d4b', '865a3c', '744a31', 'aa7d5a', '603d28'], hair: DARK, eyes: ['2a1a10'] }, 16],
  [{ face: 'h3', tone: ['cba182', 'c09474', 'b48663', 'cea88c'], hair: DARK, eyes: ['2a1a10'], straight: true }, 21],
  [
    {
      face: 'h2',
      tone: ['4e3223', '603f2b', '3e271b', '734c34', '302016'],
      hair: [['120e0c', 1]],
      eyes: ['24160e'],
      afro: true,
    },
    12,
  ],
  [{ face: 'h1', tone: ['a97a59', '996a4a', 'b98a69'], hair: DARK, eyes: ['2f1e12', '3a2a1c'] }, 9],
];

const GREY: W<string> = [
  ['8b8782', 3],
  ['b9b5ae', 3],
  ['dcd8d1', 2],
  ['5e5852', 2],
];

const OUTER: W<string> = [
  ['17181b', 9],
  ['2b2d32', 4],
  ['1b2436', 4],
  ['3d4030', 3],
  ['46362a', 1.5],
  ['6b6e72', 2],
  ['4a1f28', 0.8],
  ['25382e', 0.8],
  ['8b1f25', 0.8],
  ['c9b795', 0.7],
  ['294a63', 0.8],
];

const COAT: W<string> = [
  ['1a1a1d', 6],
  ['33353a', 4],
  ['ab8359', 3.2],
  ['1e273b', 3],
  ['7b7c7e', 2],
  ['d5c9b2', 0.8],
  ['5a2430', 0.6],
];

const SWEAT: W<string> = [
  ['1a1b1e', 6],
  ['85878a', 5],
  ['222c42', 3],
  ['5b2230', 1.4],
  ['2a4334', 1.3],
  ['d6cdb9', 1.5],
  ['1f4a8a', 1],
  ['4d3a68', 0.6],
  ['a8733a', 0.5],
];

const TEE: W<string> = [
  ['e9e7e1', 6],
  ['1b1c1f', 6],
  ['7e8083', 2.5],
  ['25304a', 2],
  ['5b6147', 1.2],
  ['8e2a2a', 1],
  ['c79a3c', 0.7],
  ['3f7576', 0.8],
  ['c8a3a0', 0.8],
  ['3a68a8', 0.8],
];

const SHIRT: W<string> = [
  ['eceae5', 5],
  ['a9c0da', 4],
  ['c9d5e2', 2],
  ['2a3348', 1.5],
  ['1d1e22', 1],
  ['d9c3c4', 0.8],
];

const DENIMS: W<string> = [
  ['1f283c', 5],
  ['394c6b', 4],
  ['17181c', 4],
  ['7d93ab', 1.6],
  ['4c4f54', 1.4],
];

const CHINOS: W<string> = [
  ['a08a67', 3],
  ['232b3c', 3],
  ['2d2f33', 3],
  ['4c4c38', 1.4],
  ['1a1b1e', 2],
  ['77797b', 1.2],
];

const SUIT = ['23252b', '1d2638', '3e4147', '17181b', '575a5e'],
  BRIGHT = ['c0392b', 'e0a526', '2f7f6d', '30619c', '8a3d6b', 'd87a4a', 'e8dfcf', '1f2a44', 'b33b52'];

const mix = (a: string, k: number) => {
  const f = (i: number) =>
    Math.round(clamp(parseInt(a.slice(i, i + 2), 16) * k, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return f(0) + f(2) + f(4);
};

const blend = (a: string, b: string, k: number) =>
  [0, 2, 4]
    .map(i =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** The city's mean afternoon high by day of year, with the night, the sky and a slow wander on top. */
export function airTemp(doy: number, hour: number, o: { rain: number; snowfall: number; overcast: number }): number {
  const mean = 13 - 13.8 * Math.cos(((doy - 27) / 365) * 2 * Math.PI),
    day = 4 * Math.cos(((hour - 15.5) / 24) * 2 * Math.PI) - 3;
  return o.snowfall > 0.05
    ? Math.min(-2, mean + day - 2)
    : mean + day - 3 * o.rain - 1.5 * o.overcast + 2.5 * Math.sin(doy * 1.7);
}

/** Air temperature at which people dress: nobody changes clothes for an hour of sun */
export function makeLook(
  a: Assets,
  seed: number,
  w: Wear,
  want: { body?: 0 | 1; kid?: boolean; old?: boolean; right?: Look['right']; empty?: boolean } = {},
): Look {
  const r = rng(seed),
    P = (p: number) => r() < p,
    T = w.temp + (r() - 0.5) * 5,
    style = w.style,
    kid = want.kid ?? false,
    old = want.old ?? (!kid && style !== 'run' && P(style === 'night' || style === 'campus' ? 0.02 : 0.13)),
    body: 0 | 1 = kid ? 1 : (want.body ?? (P(0.5) ? 1 : 0)),
    B = body ? '_F' : '_M';
  const o = weighted(r, ORIGINS),
    veil = !!body && !kid && (o.face === 'h5' || o.face === 'h1') && P(o.face === 'h5' ? 0.16 : 0.035),
    turban = !body && o.face === 'h5' && P(0.12),
    gauss = r() + r() + r() + r() - 2;
  const base = a.height[body],
    tall = kid
      ? 1.02 + 0.42 * r()
      : clamp((body ? 1.63 : 1.765) + gauss * 0.115 - (old ? 0.035 : 0), body ? 1.5 : 1.6, body ? 1.8 : 1.95),
    h = tall / base,
    girth = kid
      ? 0.96 + 0.06 * r()
      : clamp(1 + (r() + r() - 1) * 0.13 + (old ? 0.05 : 0), 0.9, 1.2) * (style === 'run' ? 0.95 : 1),
    head = kid ? 1.02 / Math.sqrt(h) + 0.06 : Math.pow(h, -0.6);
  const parts: Attachment[] = [],
    flesh = pick(r, o.tone),
    tone = c(flesh),
    white = old && P(0.85),
    hairHex = white ? weighted(r, GREY) : weighted(r, o.hair),
    hair = c(hairHex),
    dyed =
      !white && !!body && P(style === 'campus' || style === 'market' ? 0.09 : 0.03)
        ? c(pick(r, ['6b8f9c', 'a04a6a', '7a4aa0', 'c06a3a']))
        : hair;
  const add = (name: string, c0: number, p: number, x: Partial<Attachment> = {}, both = false) => {
    const m = a.mods[both ? name : name + B];
    if (m) parts.push({ mod: m, c0, c1: x.c1 ?? c0, c2: x.c2 ?? c0, pat: p, tuck: x.tuck, hide: x.hide, near: x.near });
    return !!m;
  };
  /** how matt a cloth is, 0..15; not from r(), or the people that missions picked by hand would change */
  const matt = (lo: number, hi: number) => (lo + (hashU32(seed ^ (hi * 0x9e3779)) % (hi - lo + 1))) << 12,
    out = (name: string) => (OUT[name][top] ?? 0) / 1000;
  const cold = T < 3,
    cool = T < 11,
    mild = T < 18,
    hot = T > 23,
    skin = (tuck?: number): Partial<Attachment> => ({ c1: hair, c2: c(pick(r, o.eyes)), tuck }),
    beard = !body && !kid ? (P(0.24) ? 2 : P(0.4) ? 1 : 0) : 0;
  // ---- top
  const y = (n: string) => a.mods[n + B]?.y[0] ?? 0;
  let top = 'tee',
    hem = 0,
    sleeves = false,
    legs = true,
    bottom = '',
    bc = '000000',
    color = '';
  const outer: W<string> =
    style === 'run'
      ? [[cool ? 'hoodie' : 'tee', 1]]
      : style === 'work'
        ? [[cold ? 'parka' : mild ? 'hoodie' : 'tee', 1]]
        : cold
          ? [
              ['parka', 4],
              ['puffer', kid ? 6 : 3.4],
              ['coat', kid ? 0 : style === 'office' ? 6 : 2.4],
              ['hoodie', style === 'campus' ? 0.6 : 0.15],
            ]
          : cool
            ? [
                ['coat', kid ? 0 : style === 'office' ? 5 : 2.2],
                ['puffer', 2.4],
                ['hoodie', style === 'office' ? 0.4 : 3],
                ['blazer', kid ? 0 : style === 'office' ? 2.5 : 0.4],
                ['parka', 0.6],
              ]
            : mild
              ? [
                  ['hoodie', style === 'office' ? 0.3 : 3.4],
                  ['shirt', 2.2],
                  ['blazer', kid ? 0 : style === 'office' ? 4 : 0.7],
                  ['tee', 1.2],
                  ['coat', kid || style !== 'office' ? 0.1 : 0.8],
                  ['dress', body && !kid ? 0.6 : 0],
                ]
              : [
                  ['tee', style === 'office' ? 0.7 : 5],
                  ['shirt', style === 'office' ? 4 : 1.4],
                  ['dress', body && !kid ? (style === 'night' ? 2.4 : 1.6) : 0],
                  ['blazer', kid || style !== 'office' ? 0 : hot ? 0.5 : 1.6],
                  ['hoodie', hot ? 0.05 : 0.7],
                ];
  top = veil && !cold && P(0.45) ? 'abaya' : weighted(r, outer);
  if (!a.mods[top + B]) top = 'hoodie';
  hem = y(top);
  const formal = top === 'blazer' || (style === 'office' && (top === 'coat' || top === 'shirt'));
  if (top === 'parka') {
    color = weighted(r, OUTER);
    add(top, c(color), pat(NYLON) | matt(6, 12), { c2: c(P(0.6) ? '8d7a63' : '3a3632'), hide: P(0.35) ? 1 << 2 : 0 });
  } else if (top === 'puffer') {
    color = weighted(r, kid || P(0.2) ? BRIGHT.map(b => [b, 1] as const) : OUTER);
    add(top, c(color), pat(NYLON) | matt(2, 9), { c2: c('55585c') });
  } else if (top === 'coat') {
    color = weighted(r, COAT);
    const t = P(0.18) ? HERRING : P(0.4) ? MELANGE : 0;
    add(top, c(color), pat(WOOL, t, 4), {
      c1: c(formal && P(0.5) ? 'e8e6e0' : weighted(r, SWEAT)),
      c2: c(mix(color, 0.55)),
    });
  } else if (top === 'blazer') {
    color = pick(r, SUIT);
    const tie = !body && P(style === 'office' ? 0.45 : 0.15);
    add(top, c(color), pat(WOOL, P(0.15) ? PIN : P(0.4) ? MELANGE : 0, 6, false), {
      c1: c(weighted(r, SHIRT)),
      c2: c(tie ? pick(r, ['6d1f2a', '223658', '2e5043', '3a3a40']) : mix(color, 0.6)),
      hide: tie ? 0 : 1 << (a.mods['blazer' + B]?.parts.tie ?? 4),
    });
  } else if (top === 'shirt') {
    const flannel = !formal && P(cool || mild ? 0.5 : 0.2),
      q = weighted(r, SHIRT);
    color = flannel ? pick(r, ['8a2323', '27424d', '2f4a34', '6b5136', '9a7a4a']) : q;
    add(top, c(color), pat(COTTON, flannel ? PLAID : P(0.18) ? PIN : 0, flannel ? 5 : 4), {
      c1: c(flannel ? pick(r, ['17181b', '1f2738', 'ddd6c6']) : mix(q, 0.72)),
      c2: c(flannel ? 'd9cfba' : 'dcdad4'),
    });
  } else if (top === 'hoodie') {
    color = style === 'work' ? pick(r, ['3a3d42', '1d2430', '6d6f72']) : weighted(r, SWEAT);
    add(top, c(color), pat(COTTON, P(0.45) ? MELANGE : 0), { c2: c(P(0.6) ? 'd8d5cd' : mix(color, 1.5)) });
  } else if (top === 'dress') {
    const f = P(0.5);
    color = f
      ? pick(r, ['23304a', '7a2a35', 'e4dccb', '2f4a3c', '1c1c20'])
      : pick(r, ['1b1b1f', '7c2430', '24324c', 'c08a35', '3c5a48', 'b9a58c', 'a34a3a']);
    add(top, c(color), pat(COTTON, f ? BLOSSOM : 0, 3 + Math.floor(r() * 5)), {
      c1: c(pick(r, ['e8d9c0', 'd9a0a0', 'e6c25a'])),
      c2: c(pick(r, ['7fa08a', 'c85a4a', 'f0ece2'])),
    });
    legs = false;
    sleeves = true;
  } else if (top === 'abaya') {
    color = pick(r, ['18181b', '1f2533', '3b3038', '4a4a42']);
    add(top, c(color), pat(COTTON), { c1: c(mix(color, 1.7)) });
    legs = false;
  } else {
    const s = P(0.16) ? STRIPES : 0;
    color =
      style === 'work'
        ? 'd9671e'
        : style === 'run'
          ? pick(r, ['2b6cb0', '1b1c1f', 'd94f30', '3fa07a', 'e9e7e1'])
          : weighted(r, TEE);
    add('tee', c(color), pat(COTTON, s, 4), {
      c1: c(s ? pick(r, ['f0ede6', '23304a']) : color),
      c2: c(!s && P(0.3) ? pick(r, ['e8e4da', '1c1d20', 'b9402f', 'd9b04a']) : color),
    });
    sleeves = true;
  }
  // ---- legs and feet
  const short = hot && style !== 'office' && style !== 'night' && P(style === 'run' ? 0.7 : 0.55),
    dressShoes = formal || (style === 'night' && P(0.3));
  if (legs) {
    bottom = short
      ? 'shorts'
      : style === 'run'
        ? body
          ? 'leggings'
          : 'joggers'
        : formal
          ? body
            ? P(0.5)
              ? 'skinny'
              : 'jeans'
            : 'chinos'
          : weighted(
              r,
              body
                ? [
                    ['jeans', 3],
                    ['skinny', 3],
                    ['leggings', kid ? 3 : style === 'office' ? 0.6 : 2],
                  ]
                : [
                    ['jeans', style === 'office' ? 1.5 : 5],
                    ['chinos', style === 'office' ? 5 : 1.8],
                    ['joggers', style === 'office' || style === 'work' ? 0 : 1.2],
                  ],
            );
    if (!a.mods[bottom + B]) bottom = 'jeans';
    const trousers = formal && !!body;
    bc =
      bottom === 'leggings'
        ? weighted(r, [
            ['151619', 8],
            ['26282d', 2],
            ['1e2740', 1],
            ['4a2230', 0.4],
          ])
        : bottom === 'joggers'
          ? weighted(r, [
              ['1b1c1f', 5],
              ['5c5e62', 3],
              ['1f2738', 2],
            ])
          : bottom === 'chinos' || bottom === 'shorts'
            ? top === 'blazer' && P(0.65)
              ? color
              : weighted(r, CHINOS)
            : trousers
              ? pick(r, SUIT)
              : weighted(r, DENIMS);
    add(
      bottom,
      c(bc),
      pat(
        bottom === 'leggings'
          ? NYLON
          : bottom === 'chinos' && formal
            ? WOOL
            : bottom === 'jeans' || bottom === 'skinny'
              ? DENIM
              : COTTON,
      ) | (bottom === 'leggings' ? matt(9, 13) : 0),
      {
        c1: c(
          bottom === 'joggers'
            ? P(0.4)
              ? 'dedcd6'
              : bc
            : bottom === 'leggings'
              ? P(0.15)
                ? '6a6c70'
                : bc
              : pick(r, ['17181a', '3a2517']),
        ),
        c2: c(bottom === 'joggers' ? 'd5d3cd' : '9a9a96'),
        tuck: hem > 0.55 ? hem : undefined,
      },
    );
  }
  if (!legs && top === 'dress' && (cool || mild) && P(0.7))
    add('leggings', c('17181b'), pat(NYLON) | matt(9, 13), { c1: c('17181b'), tuck: hem });
  else if ((!legs && top === 'dress') || bottom === 'shorts')
    add('leg', tone, 0, skin(bottom === 'shorts' ? y('shorts') : hem));
  const boots = style === 'work' || (cold ? P(0.72) : cool || w.rain > 0.2 ? P(0.35) : P(0.05)),
    shoe = boots ? 'boot' : dressShoes && P(0.75) ? 'oxford' : 'sneaker',
    sc =
      shoe === 'sneaker'
        ? weighted(r, [
            ['e6e4df', 5],
            ['1a1b1e', 4],
            ['73767a', 2],
            ['2a3a5a', 1],
            ['b04a3a', 0.5],
            ['c9b79c', 1],
          ])
        : shoe === 'boot'
          ? weighted(r, [
              ['17171a', 5],
              ['4a2f1f', 3],
              ['a87a48', style === 'work' ? 6 : 1.6],
            ])
          : weighted(r, [
              ['151518', 5],
              ['4a2a1a', 3],
              ['7a4a2c', 1],
            ]);
  add(shoe, c(sc), pat(shoe === 'sneaker' ? COTTON : LEATHER), {
    c1: c(
      shoe === 'sneaker' ? (P(0.75) ? 'e4e1da' : '1b1c1e') : shoe === 'boot' && sc === 'a87a48' ? 'c9a572' : '1a1816',
    ),
    c2: c(shoe === 'sneaker' ? (P(0.6) ? 'eeece6' : mix(sc, 0.5)) : mix(sc, 0.7)),
    tuck: shoe === 'boot' && ['jeans', 'chinos', 'joggers'].includes(bottom) ? 0.095 : undefined,
  });
  // ---- hands, head, hair, hat
  const gloves = T < 0 && P(0.6);
  if (sleeves) add('arm', tone, 0, skin(a.mods[top + B]?.cuff || undefined));
  else
    add(
      'hand',
      gloves ? c(pick(r, ['17181b', '2a2b2f', '4a3324'])) : tone,
      gloves ? pat(LEATHER) | 0x20000 | (10 << 12) : 0,
      gloves ? {} : skin(),
    );
  const face = old ? 'h4' : o.face,
    ring = ({ tee: 0.069, dress: 0.095, shirt: 0.066 } as Record<string, number | undefined>)[top];
  add(
    a.mods[face + B] ? face : 'h1',
    tone,
    ((beard ? 6 + 3 * beard : body || kid ? 1 : 3) << 12) | (ring ? OPEN : 0),
    skin(ring ? ring * (body ? 0.833 : 1) : 0.045 - (a.mods['hoodie' + B]?.y[1] ?? 1.5)),
  );
  const skull = parts[parts.length - 1],
    covered = () => {
      skull.hide = 1 << (skull.mod.parts.scalp ?? 31);
    };
  let hat = '';
  if (veil) hat = 'hijab';
  else if (turban) hat = 'turban';
  else if (style === 'work') hat = 'hardhat';
  else if (cold && top === 'parka' && P(0.22)) hat = 'hoodup';
  else if (T < 4 && P(kid ? 0.9 : 0.58)) hat = P(kid || body ? 0.45 : 0.12) ? 'pompom' : 'toque';
  else if (T > 8 && P(style === 'office' || style === 'night' ? 0.02 : T > 20 ? 0.2 : 0.11)) hat = 'cap';
  if (hat && !a.mods[hat + B]) hat = '';
  const hc =
    hat === 'hijab'
      ? pick(r, ['1a1a1d', 'c9b8a0', '6b7a86', '8a5560', '2c3a50', 'd6d0c6', '56614a'])
      : hat === 'turban'
        ? pick(r, ['1b1b1f', '1f3566', '7a2230', 'c9682a', 'e0ddd4', '2f4a3c'])
        : hat === 'hardhat'
          ? pick(r, ['e8c51f', 'eceae4', 'd9671e'])
          : hat === 'cap'
            ? weighted(r, [
                ['1b1c1f', 5],
                ['1f2f55', 3],
                ['24508f', 2],
                ['8c8674', 1],
                ['7a2026', 1],
              ])
            : hat === 'hoodup'
              ? color
              : weighted(r, [
                  ['1a1b1e', 5],
                  ['4c4f54', 3],
                  ['1f2a44', 2],
                  ['7a2230', 1.2],
                  ['c8bda6', 1.4],
                  ['b98a2f', 0.8],
                  ['a33a2a', 0.8],
                  ['3b5a48', 0.8],
                ]);
  if (hat)
    add(
      hat,
      c(hc),
      hat === 'hardhat'
        ? pat(PLASTIC)
        : hat === 'hoodup'
          ? pat(NYLON) | matt(6, 12)
          : hat === 'toque' || hat === 'pompom'
            ? pat(WOOL, KNIT, 3)
            : pat(COTTON) | (hat === 'hijab' && !COLLAR[top] ? OVER : 0),
      {
        c1: hat === 'pompom' ? c(P(0.5) ? 'd8d2c6' : hc) : hat === 'cap' && P(0.3) ? c(mix(hc, 0.5)) : c(hc),
        c2: c(P(0.6) ? '8d7a63' : '3a3632'),
        tuck: hat === 'hijab' ? (COLLAR[top] ? -COLLAR[top] : out(hat)) : undefined,
      },
    );
  if (hat === 'hoodup') {
    const j = parts[0];
    j.hide = (j.hide ?? 0) | (1 << j.mod.parts.hood) | (1 << j.mod.parts.fur);
  }
  const crown = base - 0.105,
    bald = !body && !kid && (old ? P(0.4) : P(0.07)),
    under = hat === 'hijab' || hat === 'turban' || hat === 'hoodup';
  if (!under && !bald) {
    const long = body
      ? weighted(
          r,
          o.afro
            ? [
                ['bun', 2],
                ['bigafro', 1.6],
                ['curly', 2],
                ['long', 2.2],
                ['pony', 1],
              ]
            : old
              ? [
                  ['bob', 4],
                  ['bun', 1],
                  ['short', 2],
                ]
              : [
                  ['long', 3.4],
                  ['longback', 2],
                  ['bob', 2],
                  ['pony', kid ? 4 : 2],
                  ['bun', 1],
                  ['topbun', 0.8],
                  ['curly', o.straight ? 0.1 : 1.1],
                ],
        )
      : weighted(
          r,
          o.afro
            ? [
                ['buzz', 4],
                ['afro', 2],
                ['crop', 3],
              ]
            : old
              ? [
                  ['thin', 4],
                  ['short', 2],
                  ['crop', 2],
                ]
              : [
                  ['short', 3],
                  ['side', 2.4],
                  ['crop', 2.4],
                  ['messy', 1.8],
                  ['buzz', 0.8],
                ],
        );
    const flat =
      hat && ['bigafro', 'topbun', 'bun', 'afro', 'messy'].includes(long)
        ? body
          ? 'bob'
          : 'crop'
        : long === 'long' && COLLAR[top]
          ? 'longback'
          : long;
    const x = { c1: tone, tuck: hat ? crown : undefined };
    if (!add(flat, dyed, pat(HAIR), x)) add(body ? 'long' : 'short', dyed, pat(HAIR), x);
    if (flat !== 'thin') covered();
  } else if (veil || turban) covered();
  if (beard === 2) add('beard', c(blend(hairHex, flesh, 0.16)), pat(HAIR), { c1: tone });
  if (!hat && P(style === 'run' || style === 'campus' ? 0.28 : 0.07))
    add('headphones', c(P(0.7) ? '1a1b1d' : 'e6e4de'), pat(PLASTIC), { c1: c('2b2c2f'), near: 2 });
  if (P(old ? 0.55 : 0.2) && !kid)
    add('glasses', c(P(0.7) ? '1c1b1b' : '6b4a2c'), pat(PLASTIC), {
      ...(T > 14 && P(0.4) && w.sun ? { c1: c('101114') } : { hide: 1 << 1 /* clear lenses are not seen */ }),
      near: 1,
    });
  // ---- things
  if ((cold ? P(0.42) : cool ? P(0.2) : false) && !veil && hat !== 'hoodup' && top !== 'parka') {
    const s = pick(r, ['7a2230', '1b1c1f', '6d6f73', 'c9b795', '27425e', 'a8453a', '40543f']);
    add('scarf', c(s), pat(WOOL, P(0.35) ? PLAID : KNIT, 3) | OVER, {
      c1: c(mix(s, 0.55)),
      c2: c(mix(s, 1.35)),
      tuck: out('scarf'),
    });
  }
  if (style === 'work')
    add('vest', c(P(0.6) ? 'd4e02a' : 'f0641e'), pat(REFLECT) | OVER, {
      c1: c('2a2b2d'),
      c2: c('c4c7c9'),
      tuck: out('vest'),
    });
  let right: Look['right'] =
    want.right !== undefined
      ? want.right
      : want.empty || style === 'run'
        ? null
        : P(style === 'office' ? 0.2 : 0.1)
          ? 'cup'
          : P(0.2)
            ? 'phone'
            : P(style === 'shop' || style === 'market' ? 0.4 : 0.12)
              ? 'bag'
              : null;
  const pack =
      !kid &&
      style !== 'run' &&
      P(style === 'campus' ? 0.6 : style === 'visitor' ? 0.45 : style === 'office' ? 0.22 : 0.14),
    cross = !pack && !!body && P(0.42);
  if (pack) {
    const s = weighted(r, [
      ['1b1c20', 5],
      ['2a3448', 2],
      ['4a4d52', 2],
      ['7a3a2a', 0.7],
      ['4d5a40', 1],
    ] as W<string>);
    add('backpack', c(s), pat(NYLON) | matt(6, 11) | OVER, {
      c1: c(mix(s, 0.7)),
      c2: c('6b6d70'),
      tuck: out('backpack'),
    });
  } else if (cross) {
    const s = pick(r, ['1a1a1c', '5a3a26', '8a6a48', '6a2a30', 'c9b59a']);
    add('cross', c(s), pat(LEATHER) | OVER, { c1: c(mix(s, 0.85)), c2: c('b59a5c'), tuck: out('cross') });
  }
  if (right === 'bag') {
    const paper = P(0.45),
      s = paper ? pick(r, ['b58f63', 'e6e2d8', '2a2b2e', 'd8b4b0']) : pick(r, ['ddd5c3', '2b2c30', '5b6b52', 'a34b3a']);
    if (style === 'office' && !body) add('brief', c('2a1d15'), pat(LEATHER), { c1: c('1a120d') });
    else add('tote', c(s), pat(paper ? PAPER : COTTON), { c1: c(mix(s, 0.8)) });
  }
  if (right === 'cup')
    add('cup', c(P(0.6) ? 'ece8df' : '7a2a26'), pat(PAPER), {
      c1: c('8a6a48'),
      c2: c(P(0.6) ? '1f1d1c' : 'e8e4da'),
      near: 2,
    });
  if (right === 'phone') add('phone', c('17181a'), pat(SCREEN), { c1: c('b9cbe0'), near: 2 });
  const umbrella = !kid && style !== 'run' && style !== 'work' && P(0.62);
  const gait = kid
      ? 'walk'
      : style === 'run'
        ? 'jog'
        : old
          ? 'old'
          : style === 'office'
            ? 'brisk'
            : body && dressShoes
              ? 'sway'
              : weighted(r, [
                  ['walk', 4],
                  ['brisk', 1.5],
                  ['stroll', style === 'visitor' || style === 'shop' || style === 'market' ? 4 : 1],
                  ['slouch', body ? 0.3 : style === 'campus' ? 2.5 : 1],
                  ['sway', body ? 1.8 : 0],
                ]),
    pace =
      style === 'run'
        ? 2.5 + r() * 0.7
        : (kid
            ? 1.15
            : old
              ? 0.85 + 0.2 * r()
              : {
                  office: 1.55,
                  shop: 1.12,
                  market: 1.05,
                  night: 1.2,
                  campus: 1.32,
                  visitor: 1.0,
                  home: 1.25,
                  work: 1.25,
                }[style]!) *
          (0.92 + 0.18 * r());
  return {
    body,
    kid,
    old,
    size: [h, girth, head],
    tall,
    parts,
    gait,
    pace,
    right,
    umbrella,
    pockets: !right && !gloves && cool && P(0.3),
  };
}

/** coat, back, belly, size from .. to (1 = Labrador), girth */
const DOGS: W<readonly [string, string, string, number, number, number]> = [
  [['dog', '1d1a18', '2a2420', 0.94, 1.05, 1.03], 3],
  [['dog', 'd3b684', 'ecdfc2', 0.92, 1.04, 1.05], 3],
  [['dog', '55371f', '6b4a34', 0.92, 1, 1], 1.4],
  [['dog', '8a5a30', 'e8dcc8', 0.6, 0.72, 1.1], 1.6],
  [['dog', 'e0d8c9', 'efe9de', 0.48, 0.58, 1.06], 1.6],
  [['dog', '39322d', 'b98a55', 0.98, 1.1, 0.97], 1.4],
  [['dog', '696c73', 'e6e4de', 0.86, 0.95, 1.06], 1],
  [['doodle', 'c59d6c', 'd9ba90', 0.7, 1, 1], 2.4],
  [['doodle', 'e9e0d0', 'f2ebdf', 0.48, 0.7, 1.05], 2.4],
  [['doodle', '2a2625', '38322f', 0.6, 1, 1], 1.4],
  [['doodle', '85827e', 'a5a29c', 0.5, 0.66, 1], 1.2],
];

export function dogLook(a: Assets, seed: number): Look {
  const r = rng(seed),
    [coat, back, belly, lo, hi, girth] = weighted(r, DOGS),
    k = lo + (hi - lo) * r();
  return {
    body: 2,
    kid: false,
    old: false,
    size: [k, girth, k < 0.7 ? 1.12 : 1],
    tall: 0.57 * k,
    parts: [
      {
        mod: a.mods[coat + '_D'],
        c0: c(back),
        c1: c(belly),
        c2: c(pick(r, ['b3262a', '1c1d20', '2a5a9c', 'd0762a', '3f7a4a', '7a4a2c'])),
        pat: pat(WOOL, MELANGE),
      },
    ],
    gait: 'dog_walk',
    pace: 1.3,
    right: null,
    umbrella: false,
    pockets: false,
  };
}

/** the leash in the right hand, to the dog in a slot of the renderer */
export const leash = (a: Assets, slot: number, seed: number): Attachment => ({
  mod: a.mods.leash_M,
  c0: c(pick(rng(seed), ['1b1c1f', 'b3262a', '2a5a9c', '6b4a2c'])),
  c1: 0,
  c2: slot,
  pat: pat(NYLON) | (8 << 12),
  near: 2,
});

export const stroller = (a: Assets, l: Look, seed: number): Attachment => {
  const r = rng(seed);
  return {
    mod: a.mods[l.body ? 'stroller_F' : 'stroller_M'],
    c0: c(pick(r, ['1d1f23', '1d1f23', '3d4249', '27344f', '6d706f', '5a2a30', '4c5a48'])),
    c1: c('17181a'),
    c2: c(r() < 0.6 ? '9a9da0' : '1c1d1f'),
    pat: pat(NYLON) | (7 << 12),
  };
};

/** the same person with an open umbrella */
export function withUmbrella(a: Assets, l: Look, seed: number): Attachment[] {
  const m = a.mods[l.body ? 'umbrella_F' : 'umbrella_M'],
    s = pick(rng(seed ^ 0x55), [
      '17181b',
      '17181b',
      '17181b',
      '1f2a44',
      '6d1f2a',
      '3d4248',
      'c9c4b8',
      '2f5a4a',
      'b0342c',
      'd9b23a',
    ]),
    held = ['cup', 'phone', 'tote', 'brief'];
  return m
    ? [
        ...l.parts.filter(p => !held.includes(p.mod.name.slice(0, -2))),
        { mod: m, c0: c(s), c1: c('1a1a1b'), c2: c('8f9396'), pat: pat(NYLON) | (3 << 12) },
      ]
    : l.parts;
}
