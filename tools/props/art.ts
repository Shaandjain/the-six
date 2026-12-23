/** Artwork of the street kit: signs, posters, labels, murals, walk-signal symbols. Everything is drawn here as SVG (no
 *  photos, no logos, invented advertisers),
 *  packed onto sheets and photographed with the installed Chrome.   node tools/props/art.ts
 *  -> public/props/art{n}.webp, .cache/stage/props/art.json (regions for build.ts), .cache/stage/props/art{n}.png
 *  Fonts: Noto Sans and Inter (SIL Open Font License), taken from Blender's own font folder. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../..'),
  stage = path.join(root, '.cache/stage/props'),
  out = path.join(root, 'public/props'),
  FD = '/Applications/Blender.app/Contents/Resources/5.2/datafiles/fonts/',
  SIZE = 2048,
  GAP = 8;

fs.mkdirSync(stage, { recursive: true });
fs.mkdirSync(out, { recursive: true });

// ---- drawing helpers. Every artwork is a string of SVG in its own pixel space
type Art = { name: string; w: number; h: number; retro: number; svg: string };

/** artworks people read from close by get more pixels than they are drawn with */
const FINER: [RegExp, number][] = [
  [/^ad\d/, 1.4],
  [/^(menu|truckm|chalk|map|news|notice|payface|pay$|flyer|stop$)/, 1.3],
  [/^mailwrap/, 1.5],
];

const A: Art[] = [],
  put = (name: string, w: number, h: number, svg: string, retro = 0) => {
    const k = FINER.find(([r]) => r.test(name))?.[1] ?? 1;
    A.push({
      name,
      w: Math.round(w * k),
      h: Math.round(h * k),
      retro,
      svg: k === 1 ? svg : `<g transform="scale(${k})">${svg}</g>`,
    });
  };

const bg = (c: string) => `<rect x="-40" y="-40" width="4000" height="4000" fill="${c}"/>`,
  R = (x: number, y: number, w: number, h: number, c: string, r = 0, more = '') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" ${more}/>`;

/** weight, anchor, width of the letters in percent, letter spacing, length to fit, transform */
interface TextOpt {
  w?: number;
  a?: string;
  k?: number;
  ls?: number;
  fit?: number;
  t?: string;
}

const T = (s: string, x: number, y: number, size: number, c = '#111', o: TextOpt = {}) => {
  const style = `font-family:Noto;font-weight:${o.w ?? 700};font-stretch:${o.k ?? 88}%;letter-spacing:${o.ls ?? 0}px`;
  const fit = o.fit ? ` textLength="${o.fit}" lengthAdjust="spacingAndGlyphs"` : '',
    turn = o.t ? ` transform="${o.t}"` : '';
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${c}" text-anchor="${o.a ?? 'middle'}" style="${style}"${turn}${fit}>${s.replace(/&/g, '&amp;')}</text>`;
};

const P = (d: string, c: string, more = '') => `<path d="${d}" fill="${c}" ${more}/>`,
  L = (d: string, c: string, w: number, more = '') =>
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${more}/>`,
  C = (x: number, y: number, r: number, c: string, more = '') =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${more}/>`;

const G = (s: string, t: string) => `<g transform="${t}">${s}</g>`,
  rng = (s: number) => () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;

let gid = 0;

const grad = (stops: [number, string][], o = 'x1="0" y1="0" x2="0" y2="1"') => {
  const id = 'g' + gid++;
  return [
    `<defs><linearGradient id="${id}" ${o}>${stops.map(([k, c]) => `<stop offset="${k}" stop-color="${c}"/>`).join('')}</linearGradient></defs>`,
    `url(#${id})`,
  ] as const;
};

const frame = (w: number, h: number, c: string, i = 5, sw = 3, r = 8) =>
  `<rect x="${i}" y="${i}" width="${w - 2 * i}" height="${h - 2 * i}" rx="${r}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;

const RED = '#c1121f',
  BLK = '#141414',
  WHT = '#f4f4f0',
  GRN = '#0a7a43',
  BLU = '#1650a8';

const HALF: [number, number][] = [
  [0, 1],
  [0.155, 0.7],
  [0.31, 0.785],
  [0.215, 0.3],
  [0.45, 0.545],
  [0.525, 0.415],
  [0.8, 0.465],
  [0.73, 0.24],
  [0.9, 0.14],
  [0.47, -0.21],
  [0.535, -0.395],
  [0.05, -0.32],
  [0.065, -0.8],
  [0, -0.8],
];

const leaf = (x: number, y: number, s: number, c: string) =>
  P(
    'M' +
      [...HALF, ...[...HALF].reverse().map(([a, b]) => [-a, b])]
        .map(([a, b]) => `${x + a * s} ${y - b * s}`)
        .join('L') +
      'Z',
    c,
  );

const ban = (x: number, y: number, r: number, inner: string) =>
  inner +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${RED}" stroke-width="${r * 0.2}"/>` +
  L(`M${x - r * 0.7} ${y - r * 0.7}L${x + r * 0.7} ${y + r * 0.7}`, RED, r * 0.2);

const arrow = (x0: number, x1: number, y: number, c: string, w = 7) => {
  const s = Math.sign(x1 - x0);
  return (
    L(`M${x0} ${y}H${x1 - s * w * 1.6}`, c, w) + P(`M${x1} ${y}L${x1 - s * w * 2.6} ${y - w * 1.7}V${y + w * 1.7}Z`, c)
  );
};

const both = (y: number, c: string, w = 128) => arrow(w / 2 - 6, 16, y, c) + arrow(w / 2 + 6, w - 16, y, c);

const lines = (x: number, y: number, w: number, n: number, dy: number, c: string, h = 3, seed = 1) => {
  const r = rng(seed * 7919);
  return Array.from({ length: n }, (_, i) => R(x, y + i * dy, w * (0.55 + 0.45 * r()), h, c)).join('');
};

// ---- regulatory signs
const OCT = (r: number, c: string) =>
  P(
    'M' +
      Array.from({ length: 8 }, (_, i) => {
        const a = ((i * 45 + 22.5) * Math.PI) / 180;
        return `${128 + Math.cos(a) * r} ${128 + Math.sin(a) * r}`;
      }).join('L') +
      'Z',
    c,
  );

put(
  'stop',
  256,
  256,
  bg(RED) + OCT(138, WHT) + OCT(127, RED) + T('STOP', 128, 161, 96, WHT, { w: 800, k: 76, fit: 196 }),
  1,
);

put(
  'allway',
  240,
  80,
  bg(RED) + frame(240, 80, WHT, 4, 4, 8) + T('ALL-WAY', 120, 57, 48, WHT, { w: 760, fit: 190 }),
  1,
);

const sgn = (rim: string, s: string) => bg(WHT) + frame(128, 192, rim, 5, 3, 9) + s,
  Pn = (c: string) => T('P', 64, 82, 76, c, { w: 800, k: 95 });

const parks = [
  sgn(
    RED,
    ban(64, 56, 40, Pn(BLK)) +
      both(118, RED) +
      T('7AM - 9AM', 64, 148, 18, BLK, { w: 650, k: 78 }) +
      T('4PM - 6PM', 64, 166, 18, BLK, { w: 650, k: 78 }) +
      T('MON - FRI', 64, 182, 13, BLK, { w: 600, k: 80 }),
  ),
  sgn(
    RED,
    ban(64, 66, 44, G(OCT(127, BLK), 'translate(28 30) scale(.28)')) +
      both(140, RED) +
      T('ANYTIME', 64, 174, 21, BLK, { w: 700, k: 80 }),
  ),
  sgn(
    GRN,
    `<circle cx="64" cy="56" r="40" fill="none" stroke="${GRN}" stroke-width="7"/>` +
      Pn(GRN) +
      T('1 HOUR', 64, 124, 24, GRN, { w: 720, k: 82 }) +
      T('9AM - 9PM', 64, 145, 17, GRN, { w: 650, k: 80 }) +
      both(168, GRN),
  ),
  sgn(
    GRN,
    T('PERMIT', 64, 40, 25, GRN, { w: 750, k: 84 }) +
      T('PARKING', 64, 63, 22, GRN, { w: 700, k: 84 }) +
      T('12:01AM', 64, 92, 19, GRN, { w: 650, k: 80 }) +
      T('- 7AM', 64, 112, 19, GRN, { w: 650, k: 80 }) +
      both(136, GRN) +
      T('AREA 6D', 64, 174, 20, GRN, { w: 700, k: 84 }),
  ),
  sgn(
    RED,
    ban(64, 54, 38, Pn(BLK)) +
      arrow(108, 20, 114, RED) +
      T('DEC 1 - MAR 31', 64, 144, 14.5, BLK, { w: 650, k: 74 }) +
      T('2AM - 6AM', 64, 164, 17, BLK, { w: 650, k: 78 }),
  ),
  sgn(
    BLU,
    R(28, 16, 72, 72, BLU, 8) +
      G(
        C(38, 16, 7, WHT) +
          L('M37 26L40 48H60L68 68', WHT, 7, 'stroke-linejoin="round" stroke-linecap="round"') +
          L('M34 38A19 19 0 1 0 58 62', WHT, 6, 'stroke-linecap="round"'),
        'translate(27 15) scale(.86)',
      ) +
      T('LOADING', 64, 112, 21, BLK, { w: 700, k: 80 }) +
      T('ZONE', 64, 134, 21, BLK, { w: 700, k: 80 }) +
      both(162, BLK),
  ),
  sgn(
    GRN,
    `<circle cx="64" cy="48" r="33" fill="${GRN}"/>` +
      T('P', 64, 69, 60, WHT, { w: 800, k: 95 }) +
      T('PAY AT', 64, 106, 20, GRN, { w: 700, k: 84 }) +
      T('MACHINE', 64, 127, 20, GRN, { w: 700, k: 84 }) +
      T('$4.00 / HOUR', 64, 148, 14, GRN, { w: 600, k: 80 }) +
      both(171, GRN),
  ),
  sgn(
    RED,
    ban(64, 60, 42, G(OCT(127, BLK), 'translate(28 24) scale(.28)')) +
      arrow(20, 108, 126, RED) +
      T('EXCEPT', 64, 154, 17, BLK, { w: 650, k: 80 }) +
      T('STREETCARS', 64, 173, 17, BLK, { w: 650, k: 74 }),
  ),
];

parks.forEach((s, i) => put('park' + i, 128, 192, s, 1));

[
  sgn(
    RED,
    R(18, 20, 92, 62, '#e8e8e4', 4) +
      P('M26 66V46H52V30H64L84 56H100V66Z', BLK) +
      C(40, 68, 8, BLK) +
      C(86, 68, 8, BLK) +
      L('M64 30L96 16', BLK, 5) +
      T('TOW AWAY', 64, 116, 21, RED, { w: 750, k: 80 }) +
      T('ZONE', 64, 140, 21, RED, { w: 750, k: 80 }) +
      both(166, RED),
  ),
  sgn(
    GRN,
    T('2', 40, 84, 78, GRN, { w: 780 }) +
      T('HR', 86, 60, 26, GRN, { w: 720 }) +
      T('P', 88, 92, 34, GRN, { w: 800 }) +
      T('SAT & SUN', 64, 126, 20, GRN, { w: 650, k: 78 }) +
      T('8AM - 6PM', 64, 148, 17, GRN, { w: 650, k: 78 }) +
      both(170, GRN),
  ),
  sgn(
    BLK,
    T('BIKE LANE', 64, 38, 21, BLK, { w: 720, k: 78 }) +
      G(
        L('M22 60A17 17 0 1 0 22.1 60M86 60A17 17 0 1 0 86.1 60', BLK, 5) +
          L(
            'M22 77L42 46H72L86 77M42 46L54 77H22M54 77L72 46M36 40H48M72 46L68 34H80',
            BLK,
            5,
            'stroke-linejoin="round"',
          ),
        'translate(10 26)',
      ) +
      T('NO STOPPING', 64, 148, 16, BLK, { w: 700, k: 74 }) +
      both(170, BLK),
  ),
  sgn(
    BLK,
    T('TAXI', 64, 52, 38, BLK, { w: 780 }) +
      T('STAND', 64, 84, 29, BLK, { w: 740 }) +
      T('3 CARS', 64, 118, 22, BLK, { w: 650, k: 84 }) +
      both(152, BLK),
  ),
].forEach((s, i) => put('parkb' + i, 128, 192, s, 1));

const turnA = (flip: boolean) =>
    G(
      L('M112 152V84Q112 62 90 62H72', BLK, 20) + P('M76 34L36 62L76 90Z', BLK),
      flip ? 'translate(192 0) scale(-1 1)' : '',
    ),
  sq = (s: string) => bg(WHT) + frame(192, 192, BLK, 5, 3, 10) + s;

put('turn0', 192, 192, sq(ban(96, 96, 74, turnA(false))), 1);
put('turn1', 192, 192, sq(ban(96, 96, 74, turnA(true))), 1);

put(
  'turn2',
  192,
  192,
  sq(
    G(ban(96, 96, 74, turnA(false)), 'translate(32 0) scale(.66)') +
      T('7-9AM  4-6PM', 96, 150, 24, BLK, { w: 680, k: 78 }) +
      T('MON-FRI', 96, 176, 22, BLK, { w: 680, k: 80 }),
  ),
  1,
);

put(
  'turn3',
  192,
  192,
  sq(ban(96, 96, 74, L('M124 150V86A28 28 0 0 0 68 86V100', BLK, 20) + P('M40 96H96L68 134Z', BLK))),
  1,
);

['40', '50', '30', '60'].forEach((n, i) =>
  put(
    'speed' + i,
    160,
    200,
    bg(WHT) +
      frame(160, 200, BLK, 5, 4, 10) +
      T('MAXIMUM', 80, 50, 28, BLK, { w: 700, fit: 126 }) +
      T(n, 80, 166, 128, BLK, { w: 760, k: 84, fit: 122 }),
    1,
  ),
);

for (const [n, f] of [
  ['onewayL', 0],
  ['onewayR', 1],
] as const)
  put(
    n,
    270,
    90,
    bg(BLK) +
      frame(270, 90, WHT, 4, 3, 7) +
      G(P('M22 45L78 14V33H250V57H78V76Z', WHT), f ? 'translate(270 0) scale(-1 1)' : ''),
    1,
  );

put('noentry', 192, 192, bg(WHT) + frame(192, 192, BLK, 5, 2, 10) + C(96, 96, 80, RED) + R(40, 82, 112, 28, WHT, 3), 1);

const walker = (c: string, s = 1) =>
  C(52, 13, 9 * s, c) +
  L('M50 27L47 56', c, 15 * s, 'stroke-linecap="round"') +
  L(
    'M47 58L58 75L62 94M46 58L38 76L26 92M50 30L66 42L74 52M48 30L34 42L28 56',
    c,
    7.5 * s,
    'stroke-linecap="round" stroke-linejoin="round"',
  );

put('push', 80, 70, bg('#e8a800') + T('PUSH', 40, 26, 20, BLK, { w: 750 }) + P('M40 66L22 44H34V32H46V44H58Z', BLK));

put(
  'pushsign',
  130,
  200,
  bg(WHT) +
    frame(130, 200, BLK, 4, 2, 8) +
    G(walker(BLK), 'translate(16 14) scale(.95)') +
    T('TO CROSS', 65, 130, 19, BLK, { w: 700, k: 80 }) +
    T('PUSH BUTTON', 65, 152, 17, BLK, { w: 700, k: 74 }) +
    arrow(22, 108, 176, BLK, 9),
);

// ---- transit
const tram = (c: string, hole: string) =>
  L('M64 2V16M44 2H84M50 16H78', c, 5) +
  P('M26 30Q28 18 42 17H86Q100 18 102 30L110 84V120Q110 128 102 128H26Q18 128 18 120V84Z', c) +
  P('M36 34H92L99 78H29Z', hole) +
  L('M64 34V78', c, 4) +
  R(40, 21, 48, 8, hole, 3) +
  C(34, 102, 8, hole) +
  C(94, 102, 8, hole) +
  R(52, 96, 24, 14, hole, 3) +
  R(24, 130, 14, 8, c) +
  R(90, 130, 14, 8, c);

const access = (x: number, y: number, s: number) =>
  R(x, y, s, s, BLU, s * 0.1) +
  G(
    C(38, 16, 7, WHT) +
      L('M37 26L40 48H60L68 68', WHT, 7, 'stroke-linejoin="round" stroke-linecap="round"') +
      L('M34 38A19 19 0 1 0 58 62', WHT, 6, 'stroke-linecap="round"'),
    `translate(${x} ${y}) scale(${s / 84})`,
  );

const bus = (c: string, hole: string) =>
  P('M22 30Q22 16 36 16H92Q106 16 106 30V116Q106 122 100 122H28Q22 122 22 116Z', c) +
  R(30, 40, 68, 42, hole, 4) +
  R(40, 23, 48, 9, hole, 3) +
  C(37, 100, 7, hole) +
  C(91, 100, 7, hole) +
  R(28, 118, 15, 14, c, 3) +
  R(85, 118, 15, 14, c, 3) +
  R(12, 48, 7, 24, c, 3) +
  R(109, 48, 7, 24, c, 3);

for (const k of [0, 1])
  put(
    'ttc' + k,
    128,
    672,
    bg(WHT) +
      R(-9, -9, 146, 74, '#d0141e') +
      T('STOP', 64, 47, 38, WHT, { w: 800, k: 80, ls: 1 }) +
      R(13, 78, 102, 102, BLK, 12) +
      G((k ? bus : tram)(WHT, BLK), `translate(${k ? 25 : 24} ${k ? 87 : 85}) scale(.62)`) +
      access(34, 192, 60) +
      R(6, 480, 116, 142, '#15171a', 7) +
      P('M6 510V487Q6 480 13 480H115Q122 480 122 487V510Z', '#0b57b8') +
      T('Next vehicle', 64, 501, 17, WHT, { w: 650, k: 80 }) +
      T('text your stop', 64, 533, 14.5, '#c9ccd0', { w: 500, k: 80 }) +
      T('number to', 64, 550, 14.5, '#c9ccd0', { w: 500, k: 80 }) +
      T('555 0123', 64, 572, 18, WHT, { w: 750, k: 84 }) +
      T(k ? '3068' : '14129', 64, 609, 31, '#ffd400', { w: 780, k: 86 }) +
      R(-9, 638, 146, 60, '#d0141e'),
    1,
  );

{
  const r = rng(5);
  put(
    'schedule',
    128,
    232,
    bg('#f1f1ec') +
      R(-9, -9, 146, 34, '#d0141e') +
      T('501  QUEEN', 64, 18, 15, WHT, { w: 700 }) +
      L('M10 60L40 48L70 70L118 58', '#c1121f', 5) +
      [20, 45, 70, 96].map(x => C(x, 58, 3.4, WHT, 'stroke="#111" stroke-width="1.6"')).join('') +
      Array.from(
        { length: 13 },
        (_, i) =>
          T(String(5 + i).padStart(2, '0'), 16, 98 + i * 10, 8, BLK, { w: 750 }) +
          Array.from({ length: 5 }, (_, j) =>
            T(String(Math.floor(r() * 12) + j * 12).padStart(2, '0'), 38 + j * 19, 98 + i * 10, 7.5, '#444', {
              w: 500,
            }),
          ).join(''),
      ).join(''),
  );
}

{
  const r = rng(9),
    cols = ['#f2c500', '#0a8a48', '#7a1f7a', '#d0141e', '#e77817', '#1b75bb'];
  put(
    'map0',
    256,
    380,
    bg('#e9eee9') +
      R(-9, -9, 274, 44, '#1f2328') +
      T('Transit map', 14, 22, 18, WHT, { a: 'start', w: 650 }) +
      P('M-9 300Q60 280 130 306T265 300V400H-9Z', '#a9cfe6') +
      Array.from({ length: 11 }, (_, i) => L(`M0 ${54 + i * 23}L256 ${40 + i * 23}`, '#c9cfc8', 1.5)).join('') +
      Array.from({ length: 10 }, (_, i) => L(`M${16 + i * 26} 40L${28 + i * 26} 300`, '#c9cfc8', 1.5)).join('') +
      cols
        .map((c, i) => {
          let x = 20 + r() * 40,
            y = 70 + i * 34;
          const pts = [[x, y]];
          while (x < 240) {
            x += 24 + r() * 40;
            if (r() < 0.45) y += (r() - 0.5) * 60;
            pts.push([x, y]);
          }
          return (
            L('M' + pts.map(p => p.join(' ')).join('L'), c, 5, 'stroke-linejoin="round"') +
            pts.map(p => C(p[0], p[1], 3.6, WHT, `stroke="${BLK}" stroke-width="1.6"`)).join('')
          );
        })
        .join('') +
      lines(16, 334, 150, 4, 9, '#6a7a7a', 3, 3),
  );
}

put('pedman', 96, 96, bg('#000') + G(walker('#fff', 1.16) + walker('#000', 0.6), 'translate(-3 2) scale(.96)'));

put(
  'pedhand',
  96,
  96,
  bg('#000') +
    P(
      'M27 52V26a5.2 5.2 0 0 1 10.4 0V44h2V16a5.2 5.2 0 0 1 10.4 0V44h2V19a5.2 5.2 0 0 1 10.4 0V47h2V30a5 5 0 0 1 10 0V62' +
        'C74.2 80 66 90 50 90 38 90 32 84 26 74L14 54a5.4 5.4 0 0 1 9-5.8z',
      '#fff',
    ),
);

{
  const S = [
      '1110111',
      '0010010',
      '1011101',
      '1011011',
      '0111010',
      '1101011',
      '1101111',
      '1010010',
      '1111111',
      '1111011',
    ],
    seg = [
      [12, 8, 26, 9],
      [6, 14, 9, 30],
      [35, 14, 9, 30],
      [12, 43.5, 26, 9],
      [6, 52, 9, 30],
      [35, 52, 9, 30],
      [12, 79, 26, 9],
    ];
  S.forEach((s, d) =>
    put(
      'digit' + d,
      48,
      96,
      bg('#000') +
        [...s].map((b, i) => (b === '1' ? R(seg[i][0] - 1, seg[i][1], seg[i][2], seg[i][3], '#fff', 4) : '')).join(''),
    ),
  );
}

put('arrowleft', 96, 96, bg('#000') + P('M10 48L46 14V36H86V60H46V82Z', '#fff'));

// ---- poles
['514', '87', '2306', '41'].forEach((n, i) =>
  put(
    'polenum' + i,
    48,
    122,
    bg('#e6b400') +
      [...n].map((c, k) => T(c, 24, 61 + (k - (n.length - 1) / 2) * 28 + 11, 32, BLK, { w: 750, k: 95 })).join(''),
  ),
);

['T31', 'P107', 'T64', 'T118'].forEach((n, i) =>
  put(
    'tnum' + i,
    40,
    216,
    bg('#121214') +
      [...n]
        .map((c, k) => T(c, 20, 108 + (k - (n.length - 1) / 2) * 50 + 15, 44, '#f2c500', { w: 750, k: 84 }))
        .join(''),
  ),
);

['60', '214', '81', '402', '73', '1136'].forEach((n, i) =>
  put('hnum' + i, 96, 48, T(n, 48, 40, 44, '#064a8c', { w: 700, k: 90, ls: 1 })),
);

put(
  'kva',
  96,
  72,
  bg(WHT) +
    T('50', 34, 42, 34, BLK, { w: 800 }) +
    T('kVA', 72, 42, 16, BLK, { w: 700 }) +
    R(6, 50, 84, 16, '#e6b400') +
    T('27.6 kV', 48, 63, 12, BLK, { w: 700 }),
);

const fly: [string, string][] = [
  [
    '#f4d21f',
    T('LOST', 64, 34, 34, BLK, { w: 850 }) +
      R(24, 44, 80, 62, '#fff') +
      P('M44 100Q40 70 50 62L46 50L58 58H70L82 50L78 62Q88 70 84 100Z', '#5c5148') +
      C(58, 70, 2.5, '#e8c020') +
      C(70, 70, 2.5, '#e8c020') +
      T('GREY CAT "BISCUIT"', 64, 122, 11, BLK, { w: 750, k: 78 }) +
      lines(18, 130, 92, 3, 8, '#333', 2.5, 4),
  ],
  [
    '#101014',
    T('NOISE', 64, 46, 40, '#ff3d6e', { w: 900, k: 80 }) +
      T('GARDEN', 64, 78, 30, '#ffe04a', { w: 900, k: 80 }) +
      R(14, 90, 100, 3, '#fff') +
      T('live · loud · late', 64, 112, 13, '#fff', { w: 500 }) +
      T('SAT 10PM', 64, 146, 22, '#fff', { w: 800, k: 80 }),
  ],
  [
    '#e9e6dc',
    T('Movers', 64, 34, 30, '#1b4d8c', { w: 850 }) +
      T('2 men + truck', 64, 56, 15, BLK, { w: 600 }) +
      T('$90/hr', 64, 92, 30, RED, { w: 850 }) +
      Array.from(
        { length: 8 },
        (_, i) =>
          L(`M${16 * i} 116V170`, '#999', 1.2) +
          T('555-0142', 0, 0, 10, BLK, { w: 600, a: 'start', t: `translate(${16 * i + 4} 120) rotate(90)` }),
      ).join(''),
  ],
  [
    '#ef5a24',
    C(64, 70, 44, '#f7e7c4') +
      P('M34 86Q64 20 94 86Q64 104 34 86Z', '#ef5a24') +
      T('CLAY CLUB', 64, 136, 19, '#f7e7c4', { w: 850 }) +
      T('open studio nights', 64, 154, 11.5, '#f7e7c4', { w: 550 }),
  ],
  [
    '#f6f6f2',
    T('FRENCH', 64, 32, 25, '#20409a', { w: 850 }) +
      T('lessons', 64, 52, 18, RED, { w: 600 }) +
      lines(18, 64, 92, 6, 9, '#666', 2.5, 7) +
      Array.from({ length: 8 }, (_, i) =>
        i === 2 || i === 5 ? R(16 * i, 124, 16, 50, '#6d6a64') : L(`M${16 * i} 124V170`, '#999', 1.2),
      ).join(''),
  ],
  [
    '#1f6f6a',
    T('FARMERS', 64, 40, 24, '#f4e9c8', { w: 850 }) +
      T('MARKET', 64, 64, 26, '#f4e9c8', { w: 850 }) +
      C(44, 98, 15, '#e25b2c') +
      C(70, 102, 13, '#e8b93a') +
      C(92, 96, 11, '#7a2f5c') +
      T('EVERY THURSDAY', 64, 138, 13, '#f4e9c8', { w: 700, k: 80 }) +
      T('3 - 7 PM', 64, 156, 15, '#f4e9c8', { w: 700 }),
  ],
  [
    '#e23a6b',
    Array.from({ length: 7 }, (_, i) => R(-9, i * 24, 146, 12, '#f7c7d6')).join('') +
      R(14, 48, 100, 66, '#fff') +
      T('DISCO', 64, 78, 28, '#e23a6b', { w: 900 }) +
      T('BINGO', 64, 104, 28, '#1c1c44', { w: 900 }),
  ],
  [
    '#dcd8cc',
    T('ROOM FOR RENT', 64, 26, 15, BLK, { w: 800, k: 80 }) +
      lines(14, 36, 100, 9, 9, '#555', 2.5, 12) +
      T('$1,150', 64, 146, 26, BLK, { w: 850 }),
  ],
];

fly.forEach(([c, s], i) => put('flyer' + i, 128, 166, bg(c) + s));

[1, 6, 3, 5].forEach((k, i) =>
  put('flyerb' + i, 128, 166, bg(fly[k][0]) + G(fly[k][1], `rotate(${i & 1 ? -1.5 : 1.2} 64 83)`)),
);

{
  const [d0, g0] = grad([
      [0, '#0f4c81'],
      [1, '#1f86a8'],
    ]),
    [d1, g1] = grad([
      [0, '#e05a2b'],
      [1, '#f2b035'],
    ]);
  put(
    'banner0',
    160,
    344,
    bg('#0f4c81') +
      d0 +
      R(-9, -9, 180, 362, g0) +
      Array.from({ length: 6 }, (_, i) =>
        L(`M-10 ${190 + i * 22}Q40 ${170 + i * 22} 80 ${190 + i * 22}T170 ${190 + i * 22}`, '#bfe3ee', 6 - i * 0.6),
      ).join('') +
      T('HARBOUR', 80, 92, 31, '#fff', { w: 750, k: 84 }) +
      T('SUMMER', 80, 124, 31, '#fff', { w: 750, k: 84 }),
  );
  put(
    'banner1',
    160,
    344,
    bg('#e05a2b') +
      d1 +
      R(-9, -9, 180, 362, g1) +
      leaf(80, 130, 62, '#fff6e6') +
      T('AUTUMN', 80, 252, 30, '#fff6e6', { w: 800, k: 84 }) +
      T('ON THE AVENUE', 80, 276, 15, '#fff6e6', { w: 600, k: 82 }),
  );
  put(
    'banner2',
    160,
    344,
    bg('#232631') +
      ['#e4b23c', '#c9402f', '#3a8f86', '#e9e2d0']
        .map((c, i) => G(P('M0 60L80 20L160 60V84L80 44L0 84Z', c), `translate(0 ${i * 52})`))
        .join('') +
      T('MAIN', 80, 292, 28, '#e9e2d0', { w: 800, ls: 6 }) +
      T('STREETS', 80, 316, 20, '#e9e2d0', { w: 600, ls: 3 }),
  );
  put(
    'banner3',
    160,
    344,
    bg('#f3efe4') +
      [
        [42, 80, 26, '#c9402f'],
        [104, 118, 34, '#e4b23c'],
        [56, 168, 30, '#2f7f6f'],
        [112, 210, 22, '#28436e'],
      ]
        .map(
          ([x, y, r, c]) =>
            Array.from({ length: 6 }, (_, k) =>
              G(
                `<ellipse cx="0" cy="${-(r as number) * 0.62}" rx="${(r as number) * 0.3}" ry="${(r as number) * 0.5}" fill="${c}"/>`,
                `translate(${x} ${y}) rotate(${k * 60})`,
              ),
            ).join('') + C(x as number, y as number, (r as number) * 0.22, '#f3efe4'),
        )
        .join('') +
      T('BLOOM', 80, 296, 36, '#28436e', { w: 850 }),
  );
}

// ---- advertising for things that do not exist
{
  const W = 320,
    H = 468,
    [d0, g0] = grad([
      [0, '#1a2a5e'],
      [0.45, '#d8605a'],
      [0.62, '#f6b26b'],
      [0.64, '#23355e'],
      [1, '#0e1a38'],
    ]),
    [d1, g1] = grad([
      [0, '#f2e3cf'],
      [1, '#d9b48c'],
    ]),
    [d2, g2] = grad([
      [0, '#0a0f1f'],
      [1, '#27406e'],
    ]),
    [d3, g3] = grad([
      [0, '#18b0a2'],
      [1, '#0b6d7a'],
    ]),
    [d4, g4] = grad([
      [0, '#b9d7ea'],
      [1, '#eef4f6'],
    ]),
    [d5, g5] = grad([
      [0, '#3b0d2e'],
      [1, '#8a1c3b'],
    ]);
  const sky =
    'M0 292V250h18v-40h16v40h14v-70h22v70h10v-30h20v30h8v-96h6v-30h3v30h6v96h16v-52h26v52h12v-88h22v88h10v-34h24v34h14v-60h20v60h12v-24h41v66Z';
  put(
    'ad0',
    W,
    H,
    bg('#0e1a38') +
      d0 +
      R(-9, -9, 340, 490, g0) +
      C(160, 262, 40, '#ffe1a8') +
      P(sky, '#1b2547') +
      Array.from({ length: 9 }, (_, i) =>
        R(120 - i * 5, 306 + i * 11, 80 + i * 10, 3, '#f6b26b', 1, 'opacity=".55"'),
      ).join('') +
      T('LAKE LIGHT', 160, 76, 46, '#fff', { w: 850, k: 84 }) +
      T('Evening cruises until midnight', 160, 106, 17, '#fff', { w: 500 }) +
      T('from Pier 6', 160, 440, 19, '#ffe1a8', { w: 650 }),
  );
  put(
    'ad1',
    W,
    H,
    bg('#e6cba9') +
      d1 +
      R(-9, -9, 340, 490, g1) +
      `<ellipse cx="160" cy="352" rx="104" ry="22" fill="#b38a5e"/>` +
      P('M84 214H236L224 336Q222 350 206 350H114Q98 350 96 336Z', '#fbf7ef') +
      L('M234 236q44 0 40 38t-46 36', '#fbf7ef', 15) +
      `<ellipse cx="160" cy="214" rx="76" ry="16" fill="#5a3520"/>` +
      leaf(160, 280, 32, '#c9402f') +
      T('First Snow', 160, 82, 52, '#4a2a1a', { w: 800, k: 90 }) +
      T('COFFEE ROASTERS', 160, 110, 18, '#4a2a1a', { w: 600, ls: 3 }) +
      T('Long winters. Small batches.', 160, 430, 18, '#4a2a1a', { w: 550 }),
  );
  put(
    'ad2',
    W,
    H,
    bg('#0a0f1f') +
      d2 +
      R(-9, -9, 340, 490, g2) +
      Array.from({ length: 7 }, (_, i) =>
        L(
          `M${60 + i * 6} ${330 - i * 4}Q${120 + i * 8} ${150 - i * 10} ${268 - i * 5} ${206 + i * 8}`,
          '#e9e2cf',
          9 - i,
        ),
      ).join('') +
      P('M250 190Q300 176 306 206Q298 226 262 224Z', '#e9e2cf') +
      C(284, 200, 4, '#0a0f1f') +
      Array.from({ length: 11 }, (_, i) =>
        L(`M${86 + i * 15} ${262 - i * 6}Q${76 + i * 16} 330 ${98 + i * 14} ${372 - i * 3}`, '#e9e2cf', 5),
      ).join('') +
      T('BONES', 160, 96, 78, '#e9e2cf', { w: 900, k: 84 }) +
      T('200 million years, one room', 160, 126, 17, '#a9b8d6', { w: 500 }) +
      T('Museum of the North', 160, 436, 20, '#e9e2cf', { w: 700 }),
  );
  put(
    'ad3',
    W,
    H,
    bg('#18b0a2') +
      d3 +
      R(-9, -9, 340, 490, g3) +
      T('Unlimited.', 24, 84, 48, '#fff', { a: 'start', w: 850, k: 88 }) +
      T('Actually unlimited.', 24, 116, 25, '#d6fff8', { a: 'start', w: 550 }) +
      G(
        R(0, 0, 130, 240, '#0e1c26', 20) +
          R(8, 12, 114, 216, '#f4f7f7', 12) +
          [0, 1, 2, 3]
            .map(i => R(20, 34 + i * 44, 90, 32, ['#ffcf4a', '#ff7a59', '#2f7fd6', '#7a5bd0'][i], 8))
            .join(''),
        'translate(170 150) rotate(9)',
      ) +
      T('$39', 24, 400, 70, '#fff', { a: 'start', w: 900 }) +
      T('/month', 30, 428, 20, '#d6fff8', { a: 'start', w: 600 }) +
      T('NORTHLINE MOBILE', 160, 456, 14, '#fff', { w: 750, ls: 2 }),
  );
  put(
    'ad4',
    W,
    H,
    bg('#dfeaf0') +
      d4 +
      R(-9, -9, 340, 490, g4) +
      P('M-9 330L70 230L120 290L190 180L262 286L330 226V480H-9Z', '#8fb3c9') +
      P('M190 180L214 216L196 224L180 212L166 214Z', '#fff') +
      P('M-9 380Q80 330 170 372T330 356V480H-9Z', '#f7fafb') +
      P('M120 398L154 330L176 338L170 366L196 404Z', '#c1121f') +
      C(168, 318, 13, '#2b2f36') +
      L('M110 410L216 418', '#2b2f36', 5) +
      T('GO NORTH', 160, 82, 56, '#1d3a55', { w: 900, k: 86 }) +
      T('Weekend ski trains from $49', 160, 112, 18, '#1d3a55', { w: 600 }),
  );
  put(
    'ad5',
    W,
    H,
    bg('#3b0d2e') +
      d5 +
      R(-9, -9, 340, 490, g5) +
      Array.from({ length: 9 }, (_, i) =>
        L(`M${40 + i * 30} 420V${180 + Math.abs(i - 4) * 26}`, '#f0c47a', 9, 'stroke-linecap="round"'),
      ).join('') +
      T('Winter', 160, 88, 56, '#f7e7c4', { w: 400, k: 95 }) +
      T('Season', 160, 138, 56, '#f7e7c4', { w: 400, k: 95 }) +
      T('CITY SYMPHONY', 160, 452, 20, '#f0c47a', { w: 700, ls: 4 }),
  );
  put(
    'ad6',
    W,
    H,
    bg('#f5c518') +
      P('M120 480L330 250V480Z', '#1c1c1e') +
      T('LUNCH', 26, 98, 78, BLK, { a: 'start', w: 900, k: 82 }) +
      T('IN 6', 26, 172, 78, BLK, { a: 'start', w: 900, k: 82 }) +
      T('MINUTES', 26, 226, 46, BLK, { a: 'start', w: 900, k: 82 }) +
      C(214, 344, 74, '#fff') +
      C(214, 344, 60, '#e9e2cf') +
      Array.from({ length: 7 }, (_, i) =>
        C(214 + Math.cos(i * 0.9) * 34, 344 + Math.sin(i * 0.9) * 34, 15, ['#c9402f', '#2f7a42', '#e7a13a'][i % 3]),
      ).join('') +
      T('hopper', 28, 440, 38, '#1c1c1e', { a: 'start', w: 850 }),
  );
  put(
    'ad7',
    W,
    H,
    bg('#f2f0ea') +
      G(tram('#c1121f', '#f2f0ea'), 'translate(34 128) scale(1.96)') +
      T('THE LAST', 160, 62, 44, BLK, { w: 900, k: 84 }) +
      T('STREETCAR', 160, 106, 44, BLK, { w: 900, k: 84 }) +
      T('A new play about the night shift', 160, 432, 17, BLK, { w: 550 }) +
      T('Previews begin October 3', 160, 454, 15, RED, { w: 700 }),
  );
}

{
  const [d0, g0] = grad([
      [0, '#0b2a4a'],
      [1, '#2a7fb0'],
    ]),
    [d1, g1] = grad(
      [
        [0, '#f7b733'],
        [1, '#fc4a1a'],
      ],
      'x1="0" y1="0" x2="1" y2="0"',
    );
  put(
    'board0',
    640,
    320,
    bg('#0b2a4a') +
      d0 +
      R(-9, -9, 660, 340, g0) +
      T('Ninety minutes', 40, 116, 74, '#fff', { a: 'start', w: 850, k: 84 }) +
      T('to anywhere but here.', 40, 184, 54, '#bfe3ff', { a: 'start', w: 600, k: 84 }) +
      P('M410 276L604 214L628 220L560 254L520 296L500 294L508 264L436 282Z', '#fff') +
      T('ISLAND AIR', 40, 284, 30, '#fff', { a: 'start', w: 800, ls: 4 }),
  );
  put(
    'board1',
    640,
    320,
    bg('#f58a26') +
      d1 +
      R(-9, -9, 660, 340, g1) +
      C(546, 176, 104, '#fff3d6') +
      C(546, 176, 80, '#7a3b1a') +
      `<ellipse cx="546" cy="167" rx="80" ry="68" fill="#c9782f"/>` +
      Array.from(
        { length: 16 },
        (_, i) =>
          `<ellipse cx="${490 + ((i * 37) % 112)}" cy="${112 + ((i * 53) % 92)}" rx="6" ry="3.500" fill="#f7e7c4"/>`,
      ).join('') +
      T('THE BIG', 36, 128, 88, '#fff', { a: 'start', w: 900, k: 80 }) +
      T('BUTTER TART', 36, 210, 70, '#fff', { a: 'start', w: 900, k: 80, fit: 388 }) +
      T('is back.', 38, 264, 44, '#5a1e0a', { a: 'start', w: 700 }),
  );
  put(
    'board2',
    640,
    320,
    bg('#121318') +
      T('LEAVE', 40, 128, 108, '#fff', { a: 'start', w: 900, k: 80 }) +
      T('A LIGHT ON', 40, 226, 90, '#ffd23f', { a: 'start', w: 900, k: 80 }) +
      T('City hospitals need night-shift volunteers', 42, 280, 24, '#b8bcc8', { a: 'start', w: 500 }) +
      C(560, 90, 46, '#ffd23f') +
      R(544, 130, 32, 30, '#b8bcc8', 5),
  );
  put(
    'board3',
    640,
    320,
    bg('#e9eef0') +
      Array.from({ length: 5 }, (_, i) =>
        R(400 + i * 46, 60 + ((i * 61) % 90), 40, 270, ['#9fb4bf', '#c4d0d6', '#7f98a6', '#b3c3cb', '#93abb8'][i]),
      ).join('') +
      Array.from({ length: 60 }, (_, i) =>
        R(406 + (i % 5) * 46 + ((i * 7) % 3) * 11, 160 + Math.floor(i / 5) * 13, 7, 7, '#f7e4a8'),
      ).join('') +
      T('Homes', 40, 124, 84, '#1f3a45', { a: 'start', w: 850 }) +
      T('from the 400s', 40, 178, 46, '#1f3a45', { a: 'start', w: 500 }) +
      T('if you hurry. And have the money.', 42, 226, 21, '#4a6470', { a: 'start', w: 500 }) +
      T('SOMEDAY CONDOS', 42, 284, 24, '#c1121f', { a: 'start', w: 800, ls: 3 }),
  );
}

// ---- boxes, bins, machines
const nws: [string, string, string][] = [
  ['#fff', '#b01c2e', 'The Evening Star'],
  ['#fff', '#1a3d8f', 'City Weekly'],
  ['#f7d23a', '#111', 'HOMES'],
  ['#fff', '#0a7a43', 'metro notes'],
  ['#e9e2d0', '#5a2a6a', 'SONG & STAGE'],
  ['#fff', '#e06a1c', 'Jobs Now'],
];

nws.forEach(([c, k, t], i) => {
  put(
    'news' + i,
    128,
    150,
    bg(c) +
      R(-9, -9, 146, 42, k) +
      T(t, 64, 24, 19, c === '#f7d23a' ? '#f7d23a' : '#fff', { w: 850, k: 76, fit: Math.min(116, t.length * 11) }) +
      R(8, 42, 112, 58, ['#7f8f9a', '#c96f4a', '#8fb3c9', '#6a7a5a', '#8a4a5a', '#b0a080'][i]) +
      P('M8 100L44 62L70 86L92 70L120 100Z', '#00000033') +
      lines(8, 106, 54, 5, 8, '#444', 3, i + 20) +
      lines(66, 106, 54, 5, 8, '#444', 3, i + 40),
  );
});

{
  const r = rng(77),
    s: string[] = [];
  for (let i = 0; i < 150; i++) {
    const x = (i % 11) * 25 - 10 + r() * 14,
      y = Math.floor(i / 11) * 19 + r() * 12,
      c = ['#f0b8ba', '#2a3f8f', '#f4e6e6', '#6d1420', '#4a8fd0'][Math.floor(r() * 5)];
    s.push(
      T(
        'ABCEGHJKLMNPRSTVXY'[Math.floor(r() * 18)] + Math.floor(r() * 10) + 'ABCEGHJKLMNPRSTVXY'[Math.floor(r() * 18)],
        0,
        0,
        12 + r() * 19,
        c,
        { w: 750, k: 84, t: `translate(${x} ${y}) rotate(${-38 + r() * 76})` },
      ),
    );
  }
  put('mailwrap', 256, 256, bg('#cf1f1f') + s.join(''));
}

put(
  'mailfront',
  256,
  80,
  bg('#1d3a86') +
    T('LETTERS', 58, 48, 22, WHT, { w: 700, ls: 1.5, k: 90 }) +
    T('LETTRES', 198, 48, 22, WHT, { w: 700, ls: 1.5, k: 90 }) +
    R(110, 27, 36, 25, WHT) +
    P('M110 27L128 42L146 27', 'none', 'stroke="#1d3a86" stroke-width="3"'),
);

put('mailtimes', 96, 72, bg(WHT) + R(-9, -9, 114, 22, '#17316b') + lines(8, 22, 78, 5, 9, '#444', 3, 8));
const bottle = (x: number, y: number, c: string) => R(x, y + 8, 14, 26, c, 4) + R(x + 4, y, 6, 9, c, 1);
put('binlab0', 160, 60, bg('#1b1d1f') + T('Litter', 80, 41, 36, WHT, { w: 600 }));
put('binlab1', 160, 60, bg('#1b1d1f') + T('Recycling', 80, 41, 34, WHT, { w: 600, k: 86 }));

put(
  'binicons',
  192,
  56,
  bg('#1b1d1f') +
    bottle(30, 12, WHT) +
    G(
      [0, 120, 240].map(a => L('M-13 -9L0 -19L13 -9', WHT, 5, `transform="rotate(${a})"`)).join(''),
      'translate(96 28)',
    ) +
    R(142, 10, 26, 34, WHT, 2) +
    R(147, 17, 16, 3, '#1b1d1f') +
    R(147, 25, 16, 3, '#1b1d1f'),
);

put(
  'butts',
  64,
  40,
  bg('#1b1d1f') + L('M10 26H44', WHT, 5) + L('M46 26H54', '#e07a2a', 5) + L('M50 18Q46 12 52 8', WHT, 2),
);

put('gb', 96, 48, bg('#2b5fae') + T('RECYCLE', 48, 31, 20, WHT, { w: 750, k: 84 }));

put(
  'pay',
  200,
  400,
  bg('#b9b5a6') +
    frame(200, 400, '#8f8b7e', 3, 4, 10) +
    T('24 HOUR PARKING', 100, 24, 11, '#3a3c3a', { w: 650, ls: 1 }) +
    R(30, 36, 140, 178, '#8d8f8d', 6) +
    R(40, 44, 120, 128, '#14181a', 3) +
    R(44, 178, 112, 30, '#3a3d3f', 3) +
    T('TAP TO PAY', 86, 198, 13, WHT, { w: 700 }) +
    C(142, 193, 8, '#1f8a4a') +
    C(56, 262, 19, '#1d2022') +
    C(56, 262, 10, '#8d8f8d') +
    R(98, 246, 74, 34, WHT, 3) +
    T('LICENCE PLATE', 135, 260, 8.5, BLK, { w: 750, k: 84 }) +
    T('REQUIRED', 135, 273, 9.5, BLK, { w: 750, k: 84 }) +
    R(66, 306, 68, 66, '#2a3034', 5) +
    C(100, 332, 17, GRN) +
    T('P', 100, 343, 29, WHT, { w: 850 }) +
    lines(74, 354, 52, 2, 7, '#c9ced0', 3, 6),
);

put(
  'gp',
  96,
  96,
  C(48, 48, 46, WHT) +
    C(48, 48, 43, GRN) +
    C(48, 48, 33, 'none', 'stroke="#f4f4f0" stroke-width="3"') +
    T('P', 48, 71, 62, WHT, { w: 850 }),
);

put(
  'paylabel',
  96,
  400,
  bg(WHT) +
    T('MACHINE', 48, 26, 13, BLK, { w: 650 }) +
    T('5009', 48, 66, 40, '#1f3354', { w: 850, k: 84 }) +
    R(8, 80, 80, 4, GRN) +
    T('Scan.', 12, 122, 24, BLK, { a: 'start', w: 800 }) +
    T('Pay.', 12, 150, 24, BLK, { a: 'start', w: 800 }) +
    T('Go.', 12, 178, 24, BLK, { a: 'start', w: 800 }) +
    R(28, 198, 40, 72, '#1d2022', 6) +
    R(32, 206, 32, 52, '#8fd0a8', 2) +
    [0, 1, 2].map(i => C(48, 296 + i * 26, 10, GRN) + R(26, 309 + i * 26, 44, 3, '#777')).join('') +
    R(-9, 372, 114, 60, GRN),
);

put(
  'phone',
  200,
  260,
  bg('#b9bec0') +
    R(12, 12, 176, 40, '#1d3f86', 4) +
    T('PHONE', 100, 42, 28, WHT, { w: 800, ls: 4 }) +
    R(18, 66, 44, 150, '#17181a', 18) +
    R(24, 74, 32, 30, '#2b2d30', 10) +
    R(24, 178, 32, 30, '#2b2d30', 10) +
    R(80, 66, 104, 34, '#75867a', 3) +
    Array.from(
      { length: 12 },
      (_, i) =>
        R(84 + (i % 3) * 34, 112 + Math.floor(i / 3) * 24, 27, 18, '#7d8386', 3) +
        T('123456789*0#'[i], 97.5 + (i % 3) * 34, 126 + Math.floor(i / 3) * 24, 13, '#111', { w: 700 }),
    ).join('') +
    R(84, 214, 60, 8, '#111', 2) +
    R(154, 210, 28, 34, '#8c9294', 3),
);

const dog = (x: number, y: number, s: number) =>
  G(
    `<ellipse cx="0" cy="6" rx="54" ry="17" fill="#d79a4e"/><rect x="-60" y="-8" width="120" height="17" rx="8.500" fill="#a53a1f"/>` +
      L('M-48 0q10 -9 20 0t20 0t20 0t20 0t16 0', '#f5c518', 4),
    `translate(${x} ${y}) scale(${s})`,
  );

put(
  'menu0',
  200,
  300,
  bg('#f7c81e') +
    T('HOT DOGS', 100, 42, 38, RED, { w: 900, k: 82 }) +
    dog(100, 78, 1.1) +
    (
      [
        ['Hot dog', '4'],
        ['Sausage', '6'],
        ['Veggie dog', '5'],
        ['Polish', '7'],
        ['Pop', '2'],
        ['Water', '2'],
      ] as const
    )
      .map(
        ([a, b], i) =>
          T(a, 18, 134 + i * 27, 22, BLK, { a: 'start', w: 750, k: 84 }) +
          T('$' + b, 184, 134 + i * 27, 24, RED, { a: 'end', w: 850 }),
      )
      .join(''),
);

put(
  'menu1',
  200,
  300,
  bg(RED) +
    T('SAUSAGES', 100, 40, 34, '#ffe04a', { w: 900, k: 82 }) +
    dog(100, 84, 1.25) +
    dog(100, 136, 1.25) +
    T('ALL BEEF', 100, 192, 30, WHT, { w: 850, k: 84 }) +
    T('HALAL', 100, 226, 30, '#ffe04a', { w: 850 }) +
    T('$6', 100, 284, 54, WHT, { w: 900 }),
);

put(
  'bigdog',
  384,
  96,
  bg('#f7c81e') + dog(68, 50, 0.96) + T('STREET MEAT', 254, 62, 38, RED, { w: 900, k: 82, fit: 228 }),
);

{
  const [d, g] = grad([
    [0, '#7a1f12'],
    [1, '#c2441c'],
  ]);
  put(
    'truck0',
    640,
    256,
    bg('#9a2f16') +
      d +
      R(-9, -9, 660, 280, g) +
      T('Maple & Smoke', 320, 110, 82, '#f9e6c0', { w: 850, k: 84 }) +
      T('SLOW BARBECUE  ·  FAST LINEUP', 320, 156, 26, '#f9e6c0', { w: 600, ls: 2 }) +
      Array.from({ length: 22 }, (_, i) =>
        P(
          `M${i * 30} 270Q${i * 30 + 6} ${200 + ((i * 37) % 30)} ${i * 30 + 15} ${190 + ((i * 53) % 30)}Q${i * 30 + 26} 220 ${i * 30 + 30} 270Z`,
          i & 1 ? '#f0a030' : '#f6c84a',
        ),
      ).join(''),
  );
}

put(
  'truck1',
  640,
  256,
  bg('#f3efe4') +
    C(120, 128, 78, '#fff', 'stroke="#c1121f" stroke-width="7"') +
    P('M60 140Q72 82 120 82T180 140Q150 176 120 176T60 140Z', '#f2dcb4') +
    L(
      'M82 104L96 128M104 92L112 120M128 91L128 120M150 98L142 124M164 112L152 132',
      '#c9a870',
      5,
      'stroke-linecap="round"',
    ) +
    T('DUMPLING', 414, 118, 82, RED, { w: 900, k: 80 }) +
    T('DEPARTMENT', 414, 178, 60, BLK, { w: 900, k: 80 }) +
    T('steamed  ·  fried  ·  gone by two', 414, 214, 22, '#555', { w: 500 }),
);

put(
  'truck2',
  640,
  256,
  bg('#1f8a86') +
    Array.from({ length: 16 }, (_, i) =>
      P(`M${i * 42} -9h42l-21 34z`, ['#e23a6b', '#f7c81e', '#f3efe4', '#e2662a'][i % 4]),
    ).join('') +
    T('TACO NORTE', 320, 150, 100, '#f7e9c8', { w: 900, k: 80 }) +
    T('corn from here · chilies from there', 320, 196, 26, '#f7e9c8', { w: 500 }),
);

// the hatch takes the middle of the other side, so the name stands below it
{
  const [d, g] = grad([
    [0, '#7a1f12'],
    [1, '#c2441c'],
  ]);
  put(
    'truckh0',
    640,
    256,
    bg('#9a2f16') +
      d +
      R(-9, -9, 660, 280, g) +
      Array.from({ length: 22 }, (_, i) =>
        P(
          `M${i * 30} 270Q${i * 30 + 6} ${238 + ((i * 37) % 12)} ${i * 30 + 15} ${231 + ((i * 53) % 14)}Q${i * 30 + 26} 242 ${i * 30 + 30} 270Z`,
          i & 1 ? '#f0a030' : '#f6c84a',
        ),
      ).join('') +
      T('Maple & Smoke', 320, 226, 56, '#f9e6c0', { w: 850, k: 84 }),
  );
}

put(
  'truckh1',
  640,
  256,
  bg('#f3efe4') +
    C(588, 104, 42, '#fff', 'stroke="#c1121f" stroke-width="5"') +
    P('M556 110Q562 80 588 80T620 110Q604 130 588 130T556 110Z', '#f2dcb4') +
    L('M568 92L576 104M580 86L584 100M592 85L592 100M604 89L600 102', '#c9a870', 3.5, 'stroke-linecap="round"') +
    T('DUMPLING DEPARTMENT', 320, 234, 54, RED, { w: 900, k: 80, fit: 590 }),
);

put(
  'truckh2',
  640,
  256,
  bg('#1f8a86') +
    Array.from({ length: 16 }, (_, i) =>
      P(`M${i * 42} -9h42l-21 34z`, ['#e23a6b', '#f7c81e', '#f3efe4', '#e2662a'][i % 4]),
    ).join('') +
    T('TACO NORTE', 320, 238, 66, '#f7e9c8', { w: 900, k: 80 }),
);

(
  [
    ['#2a1712', '#f6c84a', 'BARBECUE', ['Brisket 15', 'Ribs 18', 'Pulled pork 14', 'Slaw 5', 'Pop 3']],
    ['#fbf8f0', RED, 'STEAMED', ['Pork + chive 11', 'Shrimp 13', 'Mushroom 11', 'Chili oil 2', 'Oolong 3']],
    ['#17403e', '#f7c81e', 'TACOS', ['Al pastor 6', 'Carnitas 6', 'Baja fish 7', 'Elote 6', 'Horchata 5']],
  ] as [string, string, string, string[]][]
).forEach(([c, k, t, l], i) =>
  put(
    'truckm' + i,
    160,
    240,
    bg(c) +
      frame(160, 240, k, 5, 3, 4) +
      T(t, 80, 46, 29, k, { w: 850, k: 82, fit: 126 }) +
      l
        .map(
          (s, j) =>
            T(s.replace(/ \d+$/, ''), 16, 84 + j * 34, 18, i === 1 ? BLK : WHT, { a: 'start', w: 600, k: 78 }) +
            T(s.match(/\d+$/)![0], 144, 84 + j * 34, 20, k, { a: 'end', w: 800 }),
        )
        .join(''),
  ),
);

put(
  'guard',
  128,
  80,
  bg('#f1f3f1') +
    `<circle cx="64" cy="44" r="27" fill="none" stroke="#1f8a4c" stroke-width="6" stroke-dasharray="50 14"/>` +
    T('BIKE', 64, 42, 14, '#1d2a24', { w: 800 }) +
    T('SHARE', 64, 56, 14, '#1d2a24', { w: 800 }),
);

put(
  'dockmap',
  160,
  256,
  bg('#14171a') +
    R(8, 40, 144, 176, '#dfe9d8', 3) +
    P('M8 180Q60 164 100 184T152 176V216H8Z', '#9fd0ea') +
    Array.from({ length: 7 }, (_, i) =>
      L(`M8 ${58 + i * 20}L152 ${50 + i * 20}M${22 + i * 20} 40L${30 + i * 20} 178`, '#fff', 3),
    ).join('') +
    [
      [40, 80],
      [84, 110],
      [120, 70],
      [60, 150],
      [110, 146],
    ]
      .map(([x, y]) => C(x, y, 6, '#1f8a4c', 'stroke="#fff" stroke-width="2"'))
      .join('') +
    C(76, 96, 9, RED, 'stroke="#fff" stroke-width="3"') +
    T('You are here', 80, 26, 18, WHT, { w: 650 }) +
    lines(12, 226, 120, 2, 10, '#8a9296', 4, 3),
);

put(
  'danger',
  96,
  72,
  bg('#f2c500') +
    frame(96, 72, BLK, 3, 3, 3) +
    P('M48 8L74 48H22Z', BLK) +
    P('M50 16L42 34H48L44 46L56 28H49L53 16Z', '#f2c500') +
    T('DANGER', 48, 64, 15, BLK, { w: 850 }),
);

put('cabtag', 64, 40, bg(WHT) + T('TCS 214', 32, 26, 14, BLK, { w: 700 }));

{
  const mural = (f: (r: () => number) => string, base: string, i: number) =>
    put('cab' + i, 256, 320, bg(base) + f(rng(100 + i * 13)));
  mural(
    r =>
      Array.from({ length: 9 }, (_, i) =>
        L(
          `M-10 ${40 + i * 34}Q64 ${20 + i * 34 + r() * 30} 128 ${40 + i * 34}T270 ${34 + i * 34}`,
          ['#f2b035', '#e05a2b', '#f3efe4', '#2f7f6f'][i % 4],
          16,
        ),
      ).join('') + C(190, 70, 38, '#f2b035'),
    '#1f3d5c',
    0,
  );
  mural(
    r =>
      Array.from({ length: 26 }, () => {
        const x = r() * 256,
          y = r() * 320,
          s = 14 + r() * 26,
          c = ['#e23a6b', '#f7c81e', '#ffffff', '#e2662a', '#8fd0c0'][Math.floor(r() * 5)];
        return (
          Array.from({ length: 5 }, (_, k) =>
            G(
              `<ellipse cx="0" cy="${-s * 0.6}" rx="${s * 0.32}" ry="${s * 0.55}" fill="${c}"/>`,
              `translate(${x} ${y}) rotate(${k * 72})`,
            ),
          ).join('') + C(x, y, s * 0.24, '#3a2a14')
        );
      }).join(''),
    '#1f5a3c',
    1,
  );
  mural(
    () =>
      Array.from({ length: 6 }, (_, j) =>
        Array.from({ length: 5 }, (_, i) =>
          P(`M${i * 52} ${j * 54}h52v54z`, ['#e4b23c', '#c9402f', '#3a8f86', '#28436e'][(i + j) % 4]),
        ).join(''),
      ).join(''),
    '#e9e2d0',
    2,
  );
  mural(
    () =>
      P(
        'M-9 330V210h30v-60h26v60h20v-110h34v110h16v-40h28v40h10v-150h8v-40h4v40h8v150h22v-80h34v80h48v130Z',
        '#1c2036',
      ) +
      Array.from({ length: 40 }, (_, i) => R(24 + ((i * 47) % 210), 170 + ((i * 29) % 140), 5, 7, '#f7d98a')).join('') +
      C(60, 60, 26, '#f7e7c4'),
    '#d8605a',
    3,
  );
  mural(
    r =>
      P('M60 250Q50 150 128 130T200 250Z', '#8a5a36') +
      C(128, 120, 44, '#a5734a') +
      P('M96 90L90 60L112 78ZM160 90L166 60L144 78Z', '#8a5a36') +
      R(92, 106, 30, 20, '#1d1712', 8) +
      R(134, 106, 30, 20, '#1d1712', 8) +
      C(108, 115, 5, '#fff') +
      C(148, 115, 5, '#fff') +
      P('M120 134h16l-8 10z', '#1d1712') +
      Array.from({ length: 18 }, () => {
        const a = r() * 6.28;
        return leaf(128 + Math.cos(a) * (96 + r() * 50), 160 + Math.sin(a) * (128 + r() * 50), 14, '#c9402f');
      }).join(''),
    '#7fb0a0',
    4,
  );
  mural(
    () =>
      Array.from(
        { length: 8 },
        (_, i) =>
          `<circle cx="128" cy="330" r="${300 - i * 34}" fill="${['#d8322e', '#ef8a2c', '#f6d33c', '#2f9a4a', '#2458a8', '#6a3a8a', '#d86aa0', '#f3efe4'][i]}"/>`,
      ).join(''),
    '#8fd0ea',
    5,
  );
}

// ---- construction
const org = (s: string) => bg('#ee7a1a') + frame(256, 160, BLK, 5, 5, 8) + s;

put(
  'closed0',
  256,
  160,
  org(T('ROAD', 128, 72, 60, BLK, { w: 800, k: 86 }) + T('CLOSED', 128, 132, 60, BLK, { w: 800, k: 86 })),
  1,
);

put(
  'closed1',
  256,
  160,
  org(
    T('SIDEWALK', 128, 56, 42, BLK, { w: 800, k: 80 }) +
      T('CLOSED', 128, 98, 42, BLK, { w: 800, k: 80 }) +
      T('USE OTHER SIDE', 128, 136, 25, BLK, { w: 750, k: 80 }),
  ),
  1,
);

put('closed2', 256, 160, org(T('DETOUR', 128, 66, 52, BLK, { w: 800, k: 86 }) + arrow(40, 220, 112, BLK, 22)), 1);

put(
  'closed3',
  256,
  160,
  org(T('LOCAL TRAFFIC', 128, 72, 34, BLK, { w: 800, k: 76 }) + T('ONLY', 128, 124, 48, BLK, { w: 800 })),
  1,
);

put(
  'notice',
  256,
  336,
  bg('#f3f4f2') +
    R(-9, -9, 274, 74, '#1b4f8a') +
    T('NOTICE', 128, 50, 44, WHT, { w: 850, ls: 3 }) +
    T('A change is proposed for', 128, 92, 18, BLK, { w: 650 }) +
    T('this site', 128, 113, 18, BLK, { w: 650 }) +
    R(20, 126, 96, 120, '#c9d6dc') +
    P('M34 246V160h22v-24h26v24h20v86Z', '#7f98a6') +
    lines(128, 130, 108, 12, 10, '#555', 4, 31) +
    R(20, 258, 216, 46, '#e4eaee') +
    lines(28, 266, 190, 4, 9, '#444', 4, 33) +
    T('52 storeys   614 units', 128, 324, 16, '#1b4f8a', { w: 700 }),
);

{
  const [d, g] = grad([
    [0, '#a9c9dc'],
    [1, '#f4e3cf'],
  ]);
  put(
    'hoard0',
    640,
    256,
    bg('#cfdbe0') +
      d +
      R(-9, -9, 660, 280, g) +
      Array.from(
        { length: 9 },
        (_, i) =>
          R(330 + i * 34, 50 + ((i * 71) % 110), 30, 220, ['#5f7f90', '#89a4b0', '#6f8c9a'][i % 3]) +
          Array.from({ length: 8 }, (_, k) => R(334 + i * 34, 80 + ((i * 71) % 110) + k * 18, 22, 7, '#dfeaf0')).join(
            '',
          ),
      ).join('') +
      T('Live above it all.', 26, 104, 36, '#1f3a45', { a: 'start', w: 750, k: 84 }) +
      T('Occupancy 2031. Probably.', 28, 138, 20, '#1f3a45', { a: 'start', w: 500 }) +
      T('SOMEDAY', 32, 224, 30, '#c1121f', { a: 'start', w: 850, ls: 4 }),
  );
}

put(
  'hoard1',
  640,
  256,
  bg('#20262b') +
    T('WE ARE BUILDING', 320, 100, 60, WHT, { w: 850, k: 82 }) +
    T('SOMETHING LOUD', 320, 164, 60, '#ffd23f', { w: 850, k: 82 }) +
    T('Sorry for the noise. Shops are open.', 320, 210, 24, '#b8bcc8', { w: 500 }),
);

for (let k = 0; k < 2; k++)
  put(
    'wheat' + k,
    384,
    256,
    bg('#4a4a48') +
      Array.from({ length: 6 }, (_, i) => {
        const n = (i * 5 + k * 3) % 8,
          [c, s] = fly[n];
        return `<svg x="${(i % 3) * 128}" y="${Math.floor(i / 3) * 128 - (k ? 6 : 0)}" width="128" height="166" viewBox="0 0 128 166">${R(0, 0, 128, 166, c)}${s}</svg>`;
      }).join('') +
      P('M-9 190L60 176L88 270H-9Z', '#8a857a') +
      P('M250 -9L272 60L330 40L392 90V-9Z', '#97917f'),
  );

// ---- flags, stickers, chalkboards
put('flag0', 256, 128, bg('#d1202b') + R(64, -9, 128, 150, '#f4f4f0') + leaf(128, 70, 52, '#d1202b'));

put(
  'flag1',
  256,
  128,
  ['#e02a2a', '#f08a22', '#f6dc2e', '#2f9a45', '#2458a8', '#6a2f8a']
    .map((c, i) => R(-40, i ? i * 21.33 : -40, 340, i === 5 ? 80 : 62, c))
    .join(''),
);

const tags = [
  L('M14 74Q30 20 44 62T70 40Q60 80 84 60T112 44M20 92Q64 78 110 90', '#111', 8, 'stroke-linecap="round"'),
  C(64, 64, 44, '#f7c81e') +
    C(48, 54, 6, BLK) +
    C(80, 54, 6, BLK) +
    L('M40 76Q64 98 88 76', BLK, 6, 'stroke-linecap="round"'),
  R(10, 34, 108, 60, '#fff', 6) +
    R(10, 34, 108, 18, RED, 4) +
    T('HELLO', 64, 48, 13, '#fff', { w: 850 }) +
    L('M28 80Q40 58 52 78T78 66T104 76', BLK, 5),
  G(
    R(-46, -26, 92, 52, '#1c1c44', 5) + T('NO DATA', 0, 8, 20, '#fff', { w: 900, k: 80 }),
    'translate(64 64) rotate(-8)',
  ),
  L('M18 96L34 30L54 84L70 28L84 90L112 24', '#2458a8', 9, 'stroke-linejoin="round"'),
  P('M64 14L78 50H116L86 72L98 110L64 86L30 110L42 72L12 50H50Z', '#e23a6b'),
];

tags.forEach((s, i) => put('tag' + i, 128, 128, s));

put(
  'chalk0',
  128,
  200,
  bg('#333835') +
    frame(128, 200, '#8a5a36', 0, 12, 0) +
    T('today', 64, 48, 26, '#f3efe4', { w: 500 }) +
    T('soup', 64, 84, 34, '#f7c81e', { w: 700 }) +
    T('+ half grilled', 64, 108, 14, '#f3efe4', { w: 500 }) +
    T('cheese', 64, 126, 14, '#f3efe4', { w: 500 }) +
    T('$12', 64, 168, 32, '#f3efe4', { w: 700 }),
);

// ---- road works, signal plates, old street signs
put(
  'barstripe',
  512,
  64,
  bg('#17171a') +
    Array.from({ length: 7 }, (_, i) =>
      P(`M${i * 90 - 60} 72L${i * 90 + 20} -8H${i * 90 + 66}L${i * 90 - 14} 72Z`, '#f07a18'),
    ).join(''),
  1,
);

const dia = (c: string) => bg('#f07a18') + frame(192, 192, BLK, 6, 5, 12) + G(c, 'rotate(-45 96 96)');

put(
  'work0',
  192,
  192,
  dia(
    C(104, 44, 11, BLK) +
      L('M98 60L82 92L98 116L90 146M82 92L60 112L48 144', BLK, 14, 'stroke-linecap="round" stroke-linejoin="round"') +
      L('M96 64L118 84L134 78', BLK, 9, 'stroke-linecap="round" stroke-linejoin="round"') +
      L('M102 74L150 128', BLK, 5) +
      P('M124 146Q140 112 166 146Z', BLK) +
      P('M144 122L160 120L154 136Z', BLK),
  ),
  1,
);

put(
  'work1',
  192,
  192,
  dia(T('ROAD', 96, 86, 36, BLK, { w: 800, k: 88 }) + T('WORK', 96, 124, 36, BLK, { w: 800, k: 88 })),
  1,
);

put(
  'streetcarsig',
  128,
  128,
  bg(WHT) +
    frame(128, 128, BLK, 4, 3, 8) +
    T('STREETCAR', 64, 57, 26, BLK, { w: 700, k: 70 }) +
    T('SIGNAL', 64, 96, 33, BLK, { w: 700, k: 74 }),
  1,
);

put(
  'crosson',
  96,
  140,
  bg(WHT) +
    frame(96, 140, BLK, 4, 3, 6) +
    ['CROSS', 'ON', 'WALK', 'SIGNAL', 'ONLY'].map((q, i) => T(q, 48, 33 + i * 23, 21, BLK, { w: 650, k: 76 })).join(''),
  1,
);

put('p301', 64, 32, bg('#f2c500') + T('301', 32, 25, 25, BLK, { w: 800 }));

['60', '214', '81', '402', '73', '136'].forEach((n, i) =>
  put('blk' + i, 96, 48, T(n, 48, 38, 38, '#18233f', { w: 650, k: 92, ls: 2 })),
);

{
  const lt = '#b3935e';
  put(
    'plaque',
    192,
    128,
    bg('#4a3b29') +
      frame(192, 128, lt, 6, 3, 4) +
      T('ERECTED BY', 96, 38, 15, lt, { w: 650, ls: 2 }) +
      T('THE CITIZENS', 96, 60, 20, lt, { w: 750, ls: 1 }) +
      T('OF TORONTO', 96, 82, 20, lt, { w: 750, ls: 1 }) +
      T('MCMXXII', 96, 108, 15, lt, { w: 650, ls: 3 }),
  );
}

put(
  'boardb0',
  640,
  320,
  bg('#0f3d3a') +
    C(520, 104, 88, '#f2e6c8') +
    C(556, 80, 78, '#0f3d3a') +
    T('Sleep is', 36, 132, 88, '#f2e6c8', { a: 'start', w: 800, k: 84 }) +
    T('the new coffee.', 36, 214, 58, '#f2e6c8', { a: 'start', w: 600, k: 84 }) +
    T('LOWLIGHT MATTRESS CO.', 38, 276, 22, '#e2a63c', { a: 'start', w: 750, ls: 3 }),
);

put(
  'boardb1',
  640,
  320,
  bg('#d9262e') +
    T('Stuck in traffic?', 320, 118, 62, '#fff', { w: 850, k: 84 }) +
    T('SO ARE WE.', 320, 212, 96, '#ffe04a', { w: 900, k: 80 }) +
    R(-9, 254, 660, 90, '#17171a') +
    T('morning radio 88.9', 320, 296, 28, '#fff', { w: 650, ls: 2 }),
);

put(
  'boardb2',
  640,
  320,
  bg('#e8dcc4') +
    Array.from(
      { length: 9 },
      (_, i) =>
        R(20 + i * 70, 200 - ((i * 47) % 90), 52, 220, ['#c9502f', '#d8893a', '#2f6a6a', '#8a2f3a'][i % 4], 6) +
        R(34 + i * 70, 176 - ((i * 47) % 90), 24, 26, ['#c9502f', '#d8893a', '#2f6a6a', '#8a2f3a'][i % 4], 3),
    ).join('') +
    R(-9, 232, 660, 100, '#17171a') +
    T('CELLAR DOOR BEER HALL  ·  NEXT EXIT', 320, 284, 30, '#e8dcc4', { w: 750, k: 84 }) +
    T('Forty taps.', 320, 72, 60, '#17171a', { w: 850, k: 84 }),
);

put(
  'hull',
  512,
  96,
  bg('#e9e9e4') +
    R(-9, 60, 540, 60, '#1f3354') +
    R(-9, 50, 540, 6, '#c1121f') +
    T('ISLAND QUEEN', 256, 40, 28, '#1f3354', { w: 800, ls: 6 }),
);

// ---- crossing, wayfinding, vendors, works of the second round
put('xover', 384, 128, bg('#f7c400') + frame(384, 128, BLK, 3, 5, 6) + L('M132 16L252 112M252 16L132 112', BLK, 25));

put(
  'xingped',
  120,
  150,
  bg(WHT) + frame(120, 150, BLK, 4, 4, 9) + G(walker(BLK, 1.1), 'translate(-3 18) scale(1.22)'),
  1,
);

const HOODS: [string, string, string][] = [
  ['Queen West', 'Queen St W', 'Bathurst St'],
  ['Old Town', 'King St E', 'Church St'],
  ['Waterfront', 'Queens Quay W', 'Lower Simcoe St'],
  ['Kensington', 'Dundas St W', 'Augusta Ave'],
];

HOODS.forEach(([n, a, b], i) => {
  const r = rng(31 + i * 7),
    wayf = ['Union Station', 'City Hall', 'Art Gallery', 'Waterfront', 'St Lawrence Mkt', 'Chinatown'],
    up = (x: number, y: number, a2: number) =>
      G(P('M0 -9L8 1H3V10H-3V1H-8Z', '#fff'), `translate(${x} ${y}) rotate(${a2})`);
  put(
    'pylon' + i,
    160,
    640,
    bg('#14202b') +
      P('M-9 -9H170V78L-9 100Z', '#9fdcc4') +
      C(28, 60, 17, '#14202b') +
      T('i', 28, 68, 24, '#9fdcc4', { w: 800 }) +
      T(n, 52, 56, 18.5, '#14202b', { a: 'start', w: 750, k: 76 }) +
      T('you are here', 52, 73, 12, '#14202b', { a: 'start', w: 500, k: 84 }) +
      T(a, 12, 117, 17, WHT, { a: 'start', w: 700, k: 80 }) +
      T(b, 12, 137, 17, WHT, { a: 'start', w: 700, k: 80 }) +
      R(12, 148, 136, 2, '#5f7685') +
      [0, 1, 2, 3]
        .map(
          k =>
            up(22, 172 + k * 27, [0, 90, -90, 180][(k + i) % 4]) +
            T(wayf[(k * 2 + i + (k > 2 ? 1 : 0)) % 6], 40, 177 + k * 27, 14.5, WHT, { a: 'start', w: 600, k: 80 }),
        )
        .join('') +
      R(8, 282, 144, 320, '#cfe3df', 6) +
      Array.from({ length: 34 }, () =>
        R(
          14 + r() * 118,
          292 + r() * 286,
          10 + r() * 20,
          8 + r() * 22,
          ['#b7d3cc', '#e8efe9', '#a8c8c0', '#bfe0b4'][Math.floor(r() * 4)],
          1.5,
        ),
      ).join('') +
      [0, 1, 2, 3, 4]
        .map(
          k =>
            L(`M8 ${318 + k * 60}L152 ${306 + k * 60}`, '#fbfdfb', 5) +
            L(`M${24 + k * 29} 282L${32 + k * 29} 602`, '#fbfdfb', 5),
        )
        .join('') +
      `<circle cx="84" cy="440" r="58" fill="none" stroke="#f0a020" stroke-width="2.5" stroke-dasharray="6 5"/>` +
      C(84, 440, 8, '#d0141e', 'stroke="#fff" stroke-width="3"'),
  );
});

const sand = (c: string, rim: string, s2: string) => bg(c) + frame(144, 216, rim, 0, 11, 0) + s2;

put(
  'sand0',
  144,
  216,
  sand(
    '#2f3431',
    '#7a4d2c',
    T('COFFEE', 72, 62, 31, '#f5efe0', { w: 800, k: 82 }) +
      T('that way', 72, 90, 20, '#f7c81e', { w: 600 }) +
      arrow(36, 108, 116, '#f7c81e', 8) +
      T('flat white 4.5', 72, 156, 16, '#f5efe0', { w: 500, k: 84 }) +
      T('dogs welcome', 72, 180, 16, '#8fd0a8', { w: 600, k: 84 }),
  ),
);

put(
  'sand1',
  144,
  216,
  sand(
    '#f3f1ea',
    '#1c1d1f',
    T('WE ARE', 72, 58, 24, BLK, { w: 800, k: 82 }) +
      T('OPEN', 72, 108, 50, RED, { w: 900, k: 78 }) +
      T('during', 72, 138, 18, BLK, { w: 500 }) +
      T('construction', 72, 160, 18, BLK, { w: 700, k: 80 }) +
      arrow(108, 36, 184, RED, 8),
  ),
);

put(
  'sand2',
  144,
  216,
  sand(
    '#2f3431',
    '#1c1d1f',
    T('TODAY', 72, 52, 25, '#ffb3c8', { w: 800 }) +
      T('$14', 72, 106, 52, '#f5efe0', { w: 850 }) +
      T('noodle lunch', 72, 138, 19, '#f5efe0', { w: 600, k: 82 }) +
      T('till it is gone', 72, 162, 16, '#f7c81e', { w: 500, k: 84 }) +
      L('M34 178Q72 196 110 178', '#ffb3c8', 3),
  ),
);

put(
  'sand3',
  144,
  216,
  sand(
    '#1f5a46',
    '#e9e4d4',
    T('HAIRCUTS', 72, 62, 25, '#f3ecd8', { w: 800, k: 78 }) +
      T('walk-ins', 72, 96, 24, '#f3ecd8', { w: 500 }) +
      C(56, 140, 13, 'none', 'stroke="#f3ecd8" stroke-width="5"') +
      C(88, 140, 13, 'none', 'stroke="#f3ecd8" stroke-width="5"') +
      L('M62 128L86 102M82 128L58 102', '#f3ecd8', 5) +
      T('no fuss, no wait', 72, 184, 15, '#f3ecd8', { w: 500, k: 82 }),
  ),
);

['2 / $5', '99c', '$1.99', '3 lb $4'].forEach((n, i) =>
  put(
    'price' + i,
    80,
    48,
    bg(['#fff36a', '#fdfdf8', '#ffcf5a', '#fff36a'][i]) + T(n, 40, 34, 27, i & 1 ? BLK : RED, { w: 850, k: 78 }),
  ),
);

put(
  'fruitsign',
  512,
  80,
  bg('#21603c') + T('FRUIT  ·  VEGETABLES  ·  FLOWERS', 256, 54, 38, '#fdf6d8', { w: 850, k: 78 }),
);

['BORROWED BINS LTD.', 'HEAVE & HAUL'].forEach((n, i) =>
  put(
    'haul' + i,
    384,
    96,
    T(n, 192, 50, i ? 44 : 32, '#f2f2ea', { w: 850, k: 82 }) +
      T('555-0' + (i ? 176 : 119), 192, 82, 24, '#f2f2ea', { w: 650 }),
  ),
);

put(
  'toilet',
  96,
  144,
  bg('#f3f4f2') +
    frame(96, 144, '#1650a8', 4, 3, 6) +
    T('SITE', 48, 38, 24, '#1650a8', { w: 850 }) +
    T('LOO', 48, 64, 24, '#1650a8', { w: 850 }) +
    lines(14, 80, 68, 5, 9, '#7a8894', 3, 21) +
    C(48, 130, 5, GRN),
);

['40', '30'].forEach((n, i) =>
  put(
    'flex' + i,
    80,
    240,
    bg('#f7d417') +
      R(7, 40, 66, 128, WHT, 6, `stroke="${BLK}" stroke-width="3"`) +
      T('MAXIMUM', 40, 64, 12.5, BLK, { w: 750, k: 78 }) +
      T(n, 40, 138, 62, BLK, { w: 780, k: 80 }) +
      T('SLOW', 40, 28, 19, BLK, { w: 850, k: 84 }) +
      T('DOWN', 40, 192, 19, BLK, { w: 850, k: 84 }),
    1,
  ),
);

put(
  'hotsign',
  512,
  128,
  bg('#c4161c') +
    T('HOT DOGS', 256, 78, 72, '#ffd93b', { w: 900, k: 84, ls: 3 }) +
    T('SAUSAGES  ·  FRIES  ·  COLD DRINKS', 256, 111, 23, '#fff', { w: 750, k: 88, ls: 1 }),
);

put('craneco', 512, 96, bg('#f4f4ef') + T('TALL ORDER CRANES', 256, 66, 48, '#1c2f5a', { w: 850, k: 80 }));

put(
  'keepright',
  120,
  150,
  bg(WHT) +
    frame(120, 150, BLK, 4, 4, 9) +
    P('M24 128Q24 92 44 92Q62 92 62 128Z', BLK) +
    L('M52 74Q88 66 88 108', BLK, 12) +
    P('M70 102H106L88 132Z', BLK),
  1,
);

// ---- pack (largest first into the free rectangle that fits tightest), render, write
type Box = [number, number, number, number];

const byName = new Map(A.map((a, i) => [a.name, i])),
  order = A.map((_, i) => i).sort(
    (a, b) => Math.max(A[b].h, A[b].w) - Math.max(A[a].h, A[a].w) || A[b].h * A[b].w - A[a].h * A[a].w,
  ),
  pos = new Map<number, [number, number, number]>(),
  free: Box[][] = [];

for (const i of order) {
  const w = A[i].w + 2 * GAP,
    h = A[i].h + 2 * GAP;
  let best: [number, number, Box] | null = null;
  for (;;) {
    free.forEach((F, l) =>
      F.forEach(f => {
        if (f[2] >= w && f[3] >= h) {
          const s = l * 1e5 + Math.min(f[2] - w, f[3] - h);
          if (!best || s < best[0]) best = [s, l, f];
        }
      }),
    );
    if (best) break;
    free.push([[0, 0, SIZE, SIZE]]);
  }
  const [, l, [x, y]] = best as [number, number, Box];
  pos.set(i, [l, x + GAP, y + GAP]);
  const cut = free[l].flatMap(([a, b, c, d]): Box[] =>
    x >= a + c || x + w <= a || y >= b + d || y + h <= b
      ? [[a, b, c, d]]
      : (
          [
            [a, b, x - a, d],
            [x + w, b, a + c - x - w, d],
            [a, b, c, y - b],
            [a, y + h, c, b + d - y - h],
          ] as Box[]
        ).filter(q => q[2] > 0 && q[3] > 0),
  );
  free[l] = cut.filter(
    (q, j) =>
      !cut.some(
        (o, k) =>
          k !== j &&
          o[0] <= q[0] &&
          o[1] <= q[1] &&
          o[0] + o[2] >= q[0] + q[2] &&
          o[1] + o[3] >= q[1] + q[3] &&
          (k < j || o.join() !== q.join()),
      ),
  );
}

const layers = free.length;

/** how many artworks share this name with numbers 0, 1, 2 .. */
const family = (n: string) => {
  const m = n.match(/^(.*?)(\d+)$/);
  if (!m || m[2] !== '0') return 1;
  let k = 1;
  while (byName.has(m[1] + k)) k++;
  return k;
};

const face = (fam: string, f: string, extra: string) =>
    `@font-face{font-family:${fam};src:url(data:font/woff2;base64,${fs.readFileSync(FD + f).toString('base64')});${extra}}`,
  css =
    face('Noto', 'NotoSansKhmer-VariableFont_wdth,wght.woff2', 'font-weight:100 900;font-stretch:62.5% 100%') +
    face('Inter', 'Inter.woff2', 'font-weight:100 900');

const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-color-profile=srgb'] }),
  page = await br.newPage({ viewport: { width: SIZE, height: SIZE } });

for (let l = 0; l < layers; l++) {
  const body = [...pos]
    .filter(([, p]) => p[0] === l)
    .map(([i, [, x, y]]) => {
      const a = A[i],
        w = a.w + 2 * GAP,
        h = a.h + 2 * GAP;
      return `<svg style="position:absolute;left:${x - GAP}px;top:${y - GAP}px" width="${w}" height="${h}" viewBox="${-GAP} ${-GAP} ${w} ${h}">${a.svg}</svg>`;
    })
    .join('');
  await page.setContent(`<style>${css}body{margin:0;background:transparent}</style>${body}`);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const f = path.join(stage, `art${l}.png`);
  await page.screenshot({ path: f, omitBackground: true });
  execFileSync(path.join(root, '.cache/venv/bin/python'), [
    '-c',
    'import sys;from PIL import Image;Image.open(sys.argv[1]).save(sys.argv[2],quality=90,alpha_quality=95,method=6,exact=True)',
    f,
    path.join(out, `art${l}.webp`),
  ]);
}

await br.close();

// regions keep the order in which they are listed above, so families are consecutive
fs.writeFileSync(
  path.join(stage, 'art.json'),
  JSON.stringify({
    size: SIZE,
    layers,
    regions: A.map((a, i) => {
      const [layer, x, y] = pos.get(i)!;
      return { name: a.name, layer, x, y, w: a.w, h: a.h, n: family(a.name), retro: a.retro };
    }),
  }),
);

console.log(
  `${A.length} artworks on ${layers} sheets, ` +
    Array.from(
      { length: layers },
      (_, l) => (fs.statSync(path.join(out, `art${l}.webp`)).size / 1e3).toFixed(0) + ' kB',
    ).join(', '),
);
