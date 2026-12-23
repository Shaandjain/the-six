import list from '../../data/trees.json';

/** How each species looks through the year. Colours are sRGB hex as picked from photos; days are days of the year for
 *  downtown Toronto. */
interface Look {
  /** bright and dark leaf in full summer, new leaf in spring */
  leaf: [number, number];
  /** two autumn colours; every tree and every leaf lands somewhere between them */
  fall?: [number, number];
  /** bark, twigs */
  wood: number;
  twig: number;
  /** buds open, leaves unfolded, colour start, peak, leaf fall start, end. Calendar of docs/research/streetscape.md
   *  8.1: light green 5-20 May, full from 1 June, bare after 15 November */
  days?: [number, number, number, number, number, number];
  /** petals and days of bloom; twig = species whose blossom twigs in the atlas are used, without it the leaf cards are
   *  tinted; mixed = every plant picks its own colour */
  bloom?: { color: number; from: number; to: number; twig?: string; mixed?: boolean };
  /** translucency 0..1, roughness, leaf flutter, patchiness of the autumn turn, share of dead leaves kept all winter */
  trans?: number;
  rough?: number;
  flutter?: number;
  patchy?: number;
  stay?: number;
  /** bark pattern: repeat height in metres, relief, 1 = birch */
  bark?: [number, number, number];
  /** mip levels to go sharper than for broad leaves: needles would melt into scales */
  sharp?: number;
}

const LOOKS: Record<string, Look> = {
  norway_maple: {
    leaf: [0x63794a, 0x43572f],
    fall: [0xe0a92a, 0xc9b23c],
    wood: 0x7d756a,
    twig: 0x6b5a48,
    days: [121, 141, 287, 306, 298, 319],
    bloom: { color: 0xb9c94a, from: 117, to: 132 },
    trans: 0.62,
  },
  honey_locust: {
    leaf: [0x728448, 0x51673a],
    fall: [0xe6bd3a, 0xd6ae3a],
    wood: 0x6f655b,
    twig: 0x7a6248,
    days: [133, 151, 276, 290, 288, 311],
    trans: 0.85,
    flutter: 1.3,
    bark: [1.6, 1.3, 0],
  },
  silver_maple: {
    leaf: [0x6c8054, 0x4a6040],
    fall: [0xd9bf55, 0xb9ad4a],
    wood: 0x8d867c,
    twig: 0x7d6254,
    days: [117, 136, 274, 293, 285, 306],
    trans: 0.72,
    flutter: 1.35,
    bark: [2, 1.5, 0],
  },
  little_leaf_linden: {
    leaf: [0x5f7646, 0x3f5532],
    fall: [0xcfb243, 0xa9a23c],
    wood: 0x756d62,
    twig: 0x6d5140,
    days: [125, 145, 277, 296, 287, 308],
    bloom: { color: 0xc2c46a, from: 172, to: 186 },
    trans: 0.65,
  },
  red_maple: {
    leaf: [0x627a49, 0x435a35],
    fall: [0x9c3718, 0xc4692a],
    wood: 0x85807a,
    twig: 0x74443a,
    days: [119, 138, 267, 287, 287, 304],
    trans: 0.66,
    patchy: 0.8,
  },
  ginkgo: {
    leaf: [0x748a4c, 0x54703e],
    fall: [0xf0cb30, 0xe8c238],
    wood: 0x82786a,
    twig: 0x8d8272,
    days: [125, 145, 292, 308, 309, 317],
    trans: 0.7,
    patchy: 0.15,
  },
  elm: {
    leaf: [0x627846, 0x42582f],
    fall: [0xd2ac3e, 0xb08a34],
    wood: 0x716a60,
    twig: 0x5f4d3f,
    days: [118, 138, 280, 299, 291, 313],
    trans: 0.62,
    bark: [1.5, 1.6, 0],
  },
  oak: {
    leaf: [0x5f7547, 0x3d5230],
    fall: [0x9c4a24, 0xb8662c],
    wood: 0x6a645c,
    twig: 0x6b5140,
    days: [128, 146, 287, 308, 303, 332],
    trans: 0.5,
    stay: 0.16,
    bark: [1.5, 1.6, 0],
  },
  ivory_silk_lilac: {
    leaf: [0x5d7448, 0x3e5434],
    fall: [0xb3a548, 0x8c8a3e],
    wood: 0x7a5f4d,
    twig: 0x6f5748,
    days: [115, 132, 283, 301, 292, 310],
    bloom: { color: 0xf3edd2, from: 160, to: 179, twig: 'ivory_silk_lilac' },
    trans: 0.5,
    bark: [0.8, 0.7, 2],
  },
  spruce: {
    leaf: [0x5f7262, 0x3c5145],
    wood: 0x6b5a4c,
    twig: 0x7a5d44,
    trans: 0.12,
    rough: 0.6,
    flutter: 0.4,
    sharp: 1.2,
  },
  white_pine: {
    leaf: [0x617750, 0x40563c],
    wood: 0x655c54,
    twig: 0x806a52,
    trans: 0.25,
    rough: 0.55,
    flutter: 0.7,
    bark: [1.5, 1.4, 0],
    sharp: 1.3,
  },
  crabapple: {
    leaf: [0x637646, 0x455832],
    fall: [0xcf8a34, 0xa85a2c],
    wood: 0x786a5d,
    twig: 0x5f463b,
    days: [115, 133, 280, 300, 290, 312],
    bloom: { color: 0xf6cfda, from: 128, to: 143, twig: 'crabapple' },
    trans: 0.55,
    bark: [1, 0.9, 0],
  },
  cherry: {
    leaf: [0x667c48, 0x465c34],
    fall: [0xd5762c, 0xb5402a],
    wood: 0x6b4c42,
    twig: 0x5b3f38,
    days: [128, 142, 277, 297, 286, 306],
    bloom: { color: 0xf9e3e8, from: 116, to: 129, twig: 'cherry' },
    trans: 0.6,
    bark: [0.8, 0.7, 2],
  },
  white_cedar: {
    leaf: [0x5e7146, 0x3c5036],
    wood: 0x7d6350,
    twig: 0x6f5a45,
    trans: 0.12,
    rough: 0.6,
    flutter: 0.3,
    sharp: 1.2,
  },
  birch: {
    leaf: [0x718650, 0x506a3a],
    fall: [0xe9bf3a, 0xd9a834],
    wood: 0xd8d2c6,
    twig: 0x5a4238,
    days: [118, 135, 270, 288, 284, 304],
    trans: 0.75,
    flutter: 1.4,
    bark: [1, 0.35, 1],
  },
  shrub: {
    leaf: [0x657c4b, 0x465d36],
    fall: [0x96381e, 0xb4642c],
    wood: 0x6d5f50,
    twig: 0x6a5545,
    days: [112, 132, 275, 295, 295, 314],
    trans: 0.55,
  },
  boxwood: { leaf: [0x566e3c, 0x384d2a], wood: 0x6d5f50, twig: 0x6f6248, trans: 0.25, rough: 0.42, flutter: 0.3 },
  hydrangea: {
    leaf: [0x647e4c, 0x445e38],
    fall: [0xa89a48, 0x8a6a38],
    wood: 0x7a6856,
    twig: 0x7a6856,
    days: [118, 140, 281, 300, 292, 316],
    bloom: { color: 0xdde0d0, from: 182, to: 285, twig: 'hydrangea' },
    trans: 0.55,
  },
  hedge: { leaf: [0x4f663a, 0x334728], wood: 0x6d5f50, twig: 0x6a5545, trans: 0.3, rough: 0.45, flutter: 0.3 },
  flowers: {
    leaf: [0x647e4c, 0x466038],
    fall: [0x9a8a4a, 0x7a6438],
    wood: 0x6a7040,
    twig: 0x6a7040,
    days: [135, 152, 286, 300, 291, 304],
    bloom: { color: 0xc23a6a, from: 143, to: 292, twig: 'flowers', mixed: true },
    trans: 0.6,
  },
  sugar_maple: {
    leaf: [0x667d48, 0x46592f],
    fall: [0xe2742a, 0xe8a834],
    wood: 0x79736a,
    twig: 0x6b5a48,
    days: [122, 142, 272, 290, 287, 308],
    trans: 0.64,
    patchy: 0.75,
    bark: [1.5, 1.5, 0],
  },
  crimson_maple: {
    leaf: [0x5f3338, 0x38202a],
    fall: [0x7a3a24, 0x8a5a2c],
    wood: 0x6f675d,
    twig: 0x5a463c,
    days: [120, 140, 288, 306, 297, 316],
    trans: 0.5,
  },
  coffeetree: {
    leaf: [0x6d8650, 0x4b633a],
    fall: [0xdcbc44, 0xc6a63c],
    wood: 0x7f766a,
    twig: 0x7a6a56,
    days: [136, 152, 268, 286, 279, 300],
    trans: 0.7,
    bark: [1.4, 1.5, 0],
  },
  ash: {
    leaf: [0x667e46, 0x455b31],
    fall: [0xd8b23a, 0xb98238],
    wood: 0x7d756a,
    twig: 0x7c7264,
    days: [128, 146, 265, 282, 276, 297],
    trans: 0.62,
    bark: [1.3, 1.5, 0],
  },
  horsechestnut: {
    leaf: [0x5d7541, 0x3c512b],
    fall: [0xb08038, 0x8c6a34],
    wood: 0x6f675e,
    twig: 0x6f5c4c,
    days: [112, 130, 268, 290, 284, 306],
    bloom: { color: 0xf4ead6, from: 131, to: 148 },
    trans: 0.5,
    bark: [1.3, 1.2, 0],
  },
  callery_pear: {
    leaf: [0x5e7940, 0x3f552b],
    fall: [0x9c2e22, 0xc25a24],
    wood: 0x6f665c,
    twig: 0x5f5044,
    days: [119, 135, 298, 315, 313, 332],
    bloom: { color: 0xf7f5ee, from: 112, to: 127, twig: 'cherry' },
    trans: 0.45,
    rough: 0.4,
  },
  serviceberry: {
    leaf: [0x64794c, 0x455a36],
    fall: [0xd2662a, 0xc0432a],
    wood: 0x857d74,
    twig: 0x5f4a40,
    days: [119, 136, 271, 288, 285, 305],
    bloom: { color: 0xf6f3ee, from: 115, to: 127, twig: 'crabapple' },
    trans: 0.6,
    bark: [0.8, 0.5, 2],
  },
  magnolia: {
    leaf: [0x69804a, 0x495f34],
    fall: [0xb8a040, 0x9a7a38],
    wood: 0x8d867c,
    twig: 0x6b5a4e,
    days: [127, 146, 283, 300, 292, 312],
    bloom: { color: 0xefc3d4, from: 109, to: 127, twig: 'cherry' },
    trans: 0.55,
    bark: [0.8, 0.5, 2],
  },
  japanese_maple: {
    leaf: [0x5c2f28, 0x3a2023],
    fall: [0x942c1a, 0x7e2418],
    wood: 0x6f665a,
    twig: 0x5f3a36,
    days: [120, 138, 288, 304, 303, 320],
    trans: 0.5,
    bark: [0.8, 0.4, 2],
  },
  plane: {
    leaf: [0x70864e, 0x506838],
    fall: [0xbfa043, 0x967a3c],
    wood: 0xb3a88e,
    twig: 0x7a6a56,
    days: [130, 151, 284, 304, 297, 327],
    trans: 0.6,
    bark: [1.6, 0.5, 2],
  },
  blue_spruce: {
    leaf: [0x7c9294, 0x4f6668],
    wood: 0x6b5a4c,
    twig: 0x7a5d44,
    trans: 0.1,
    rough: 0.62,
    flutter: 0.35,
    sharp: 1.2,
  },
  white_oak: {
    leaf: [0x667c4b, 0x445a33],
    fall: [0xaa823c, 0x8a6034],
    wood: 0x857d72,
    twig: 0x6f5c4a,
    days: [130, 150, 286, 306, 306, 338],
    trans: 0.52,
    stay: 0.1,
    bark: [1.4, 1.5, 0],
  },
  yew: { leaf: [0x455c36, 0x2a3c24], wood: 0x6d5142, twig: 0x6a5a3e, trans: 0.12, rough: 0.5, flutter: 0.3, sharp: 1 },
  forsythia: {
    leaf: [0x6a8248, 0x4a6236],
    fall: [0x8a7a34, 0x9c5a34],
    wood: 0x7a6a50,
    twig: 0x8a7448,
    days: [118, 136, 286, 304, 300, 320],
    bloom: { color: 0xf0c81c, from: 104, to: 126, twig: 'crabapple' },
    trans: 0.55,
  },
  lilac_bush: {
    leaf: [0x5f7848, 0x415836],
    fall: [0x9a9444, 0x86803c],
    wood: 0x786c5e,
    twig: 0x6f6050,
    days: [110, 130, 284, 304, 298, 318],
    bloom: { color: 0xb498cc, from: 134, to: 151, twig: 'ivory_silk_lilac' },
    trans: 0.5,
  },
  burning_bush: {
    leaf: [0x5d7741, 0x3e552d],
    fall: [0x90262a, 0x7a2030],
    wood: 0x786c5a,
    twig: 0x66703c,
    days: [114, 132, 266, 284, 297, 315],
    trans: 0.6,
  },
  spirea: {
    leaf: [0x6d8448, 0x4b6236],
    fall: [0xc87a34, 0xb0502c],
    wood: 0x6d5a4a,
    twig: 0x7a5442,
    days: [108, 128, 280, 300, 297, 316],
    bloom: { color: 0xf4f2ea, from: 142, to: 160, twig: 'crabapple' },
    trans: 0.6,
  },
  ivy: {
    leaf: [0x587040, 0x3a502e],
    fall: [0x942c1a, 0x78241c],
    wood: 0x6a5a4c,
    twig: 0x5c4a3e,
    days: [122, 145, 265, 283, 287, 307],
    trans: 0.4,
    rough: 0.4,
    flutter: 0.7,
  },
};

export interface SpeciesDef {
  name: string;
  /** uses the grown models and leaf cards of this species */
  like?: string;
  kind?: string;
  h: number;
  crown: number;
  allo: [number, number, number, number];
}

export const SPECIES = (list as unknown as { species: SpeciesDef[] }).species;
export const SPECIES_INDEX: Record<string, number> = Object.fromEntries(SPECIES.map((s, i) => [s.name, i]));

/** Atlas layers: one per grown species, then the blossom twigs, leaves on the ground, and winter twigs that branch in
 *  pairs or by turns. */
export const LAYERS = [
  ...SPECIES.filter(s => !s.like).map(s => s.name),
  ...SPECIES.filter(s => LOOKS[s.name].bloom?.twig === s.name).map(s => s.name + '_bloom'),
  'litter',
  'bare_pairs',
  'bare_turns',
];

const PAIRS = new Set([
  'norway_maple',
  'silver_maple',
  'red_maple',
  'sugar_maple',
  'crimson_maple',
  'japanese_maple',
  'ash',
  'horsechestnut',
  'ivory_silk_lilac',
  'lilac_bush',
  'hydrangea',
  'burning_bush',
  'forsythia',
]);

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const rgb = (h: number): [number, number, number] => [
  lin(((h >> 16) & 255) / 255),
  lin(((h >> 8) & 255) / 255),
  lin((h & 255) / 255),
];

/** Colours in photos carry the light they were taken in. grey = how much of the saturation goes, k = how much darker
 *  the thing itself is. */
const muted = (h: number, grey: number, k: number) => {
  const c = rgb(h),
    l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map(v => (v * (1 - grey) + l * grey) * k);
};

/** Autumn leaves in photos are lit from behind as well. */
const turned = (h: number) => muted(h, 0.1, 0.8);

export interface AtlasEntry {
  wid: number;
  len: number;
  hull: [number, number][][];
  leafGain: number[];
  twigGain: number[];
  cover: number;
}

/** struct VegSpecies in plant.wgsl: 11 vec4 and 16 vec4 of card outlines */
export const SPECIES_BYTES = 27 * 16;

export function packSpecies(atlas: Record<string, AtlasEntry>): Float32Array {
  const f = new Float32Array((SPECIES_BYTES / 4) * SPECIES.length);
  SPECIES.forEach((s, i) => {
    const L = LOOKS[s.name],
      o = i * (SPECIES_BYTES / 4),
      fall = L.fall ?? L.leaf,
      d = L.days ?? [0, 0, 400, 400, 400, 400],
      b = L.bloom,
      bark = L.bark ?? [1.2, 1, 0];
    f.set(
      [
        ...rgb(L.leaf[0]),
        L.trans ?? 0.6,
        ...rgb(L.leaf[1]),
        L.rough ?? 0.5,
        ...turned(fall[0]),
        L.patchy ?? 0.5,
        ...turned(fall[1]),
        L.stay ?? 0,
        ...rgb(b?.color ?? 0),
        b ? (b.twig ? LAYERS.indexOf(b.twig + '_bloom') : -1) : -2,
        ...muted(L.wood, 0.1, bark[2] === 1 ? 1 : 0.6),
        bark[2],
        ...muted(L.twig, 0.45, 0.8),
        L.flutter ?? 1,
        d[0],
        d[1] + 7 /* unfolded leaves grow on for a week */,
        d[2],
        d[3],
        d[4],
        d[5],
        b?.from ?? 900,
        b?.to ?? 901,
        LAYERS.indexOf(s.like ?? s.name),
        bark[0],
        bark[1],
        L.days ? 0 : 1,
        s.kind ? 1 : 0,
        b?.mixed ? 1 : 0,
        -(L.sharp ?? 0),
        L.days ? LAYERS.indexOf(PAIRS.has(s.name) ? 'bare_pairs' : 'bare_turns') : 0,
      ],
      o,
    );
    atlas[s.like ?? s.name]?.hull.forEach((h, c) =>
      h.forEach((p, k) => {
        f[o + 44 + c * 16 + k * 2] = p[0];
        f[o + 44 + c * 16 + k * 2 + 1] = p[1];
      }),
    );
  });
  return f;
}
