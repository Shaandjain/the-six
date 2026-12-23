/** Signs a shop has besides the one on its fascia: blades over the pavement, upright boxes on the wall above, boards of
 *  the tenants upstairs. Sizes: docs/research/facades.md 7. How many: streets.ts. */
import { hash2 } from '../../../core/rng';
import { openingAt } from '../../facades/layout';
import { TRADE, type ShopPlace } from '../../facades/shops';
import type { Hours } from '../signs';
import type { Site } from '../site';
import { C, clamp, hex, ink, luma, mixRGB, opts, pick, weighted, type Frame, type Kit, type RGB } from './common';
import type { Habit } from './streets';

export interface Face {
  text?: string;
  w: number;
  h: number;
  layout?: 0 | 1 | 2;
  ground: RGB;
  light?: number;
  ink: RGB;
  glow?: number;
  second?: RGB;
  line?: number;
  fill?: number;
  flap?: number;
  font?: number;
  hours?: Hours;
}

/** makes a lettering record and returns the bits for the piece that shows it */
export type Maker = (o: Face) => number;
type Script = 'latin' | 'han' | 'hangul';

/** what a shop sells, in plain words, by trade */
const WORDS: Record<'han' | 'hangul', Record<number, string[]>> = {
  han: {
    1: ['禮品', '珠寶', '茶葉', '書局', '玉器'],
    2: ['海鮮酒家', '燒臘', '麵家', '點心', '粥麵', '火鍋'],
    3: ['酒吧'],
    4: ['餅店', '茶餐廳', '甜品'],
    5: ['雜貨', '蔬果', '超級市場', '海鮮'],
    6: ['銀行'],
    7: ['藥房', '參茸'],
    8: ['理髮', '美容', '旅行社', '針灸'],
    9: ['畫廊'],
    12: ['卡拉OK'],
  },
  hangul: {
    1: ['휴대폰', '안경', '선물'],
    2: ['분식', '순두부', '치킨', '감자탕', '한식당'],
    3: ['호프'],
    4: ['카페', '제과점', '호두과자'],
    5: ['식품', '마트'],
    6: ['은행'],
    7: ['약국'],
    8: ['미용실', '한의원'],
    9: ['화랑'],
    12: ['노래방'],
  },
};

const UPSTAIRS: Record<Script, string[]> = {
  latin: [
    'HAIR STUDIO',
    'NAILS & SPA',
    'TATTOO',
    'DENTAL OFFICE',
    'IMMIGRATION SERVICES',
    'TUTORING CENTRE',
    'TRAVEL AGENCY',
    'DANCE STUDIO',
    'INCOME TAX',
    'KARAOKE 2ND FLOOR',
    'MASSAGE THERAPY',
    'COMPUTER REPAIR',
    'YOGA UPSTAIRS',
    'OPTICAL',
    'BARBER UPSTAIRS',
    'LAW OFFICE',
    'MUSIC LESSONS',
    'COMICS UPSTAIRS',
    'BILLIARDS',
    'TAILOR',
  ],
  han: [
    '針灸診所',
    '旅行社',
    '會計報稅',
    '牙科',
    '髮型屋',
    '卡拉OK',
    '補習社',
    '按摩中心',
    '移民顧問',
    '律師樓',
    '眼鏡',
    '電腦維修',
  ],
  hangul: ['노래방', '미용실', '한의원', '당구장', '여행사', '부동산', '피부관리', '유학원'],
};

const HAN = /[\u3400-\u9fff]/,
  HANGUL = /[\uac00-\ud7af]/;

/** A mark over the name, by trade: characters of every system font, so they are drawn like letters. */
const MARKS: Record<number, string> = {
  1: '★♥✦❀',
  2: '★☀✿',
  3: '♣★♫',
  4: '♥☀✦',
  5: '✿☀',
  7: '✚',
  8: '✂✿☯',
  9: '✎✦',
  12: '★♫',
};

/** Breaks a name between two words where both lines come out most alike. One word stays one line. */
export const broken = (t: string) => {
  const w = t.split(/\s+/);
  let best = t,
    long = 1e9;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '),
      b = w.slice(i).join(' '),
      n = Math.max(a.length, b.length);
    if (n < long) {
      long = n;
      best = a + '\n' + b;
    }
  }
  return best;
};

const widest = (t: string) => Math.max(...t.split('\n').map(l => l.length));

/** A blade is small: when the whole name does not fit, its first real word is enough. Names that make no sense without
 *  the rest ("Off the Wall") have no short form: ''. */
const short = (t: string) => {
  if (t.length <= 11) return t;
  const w = t.split(/\s+/),
    n = /^(the|la|le|el|a)$/i.test(w[0]) ? 2 : 1,
    a = w.slice(0, n).join(' ');
  return w[n - 1].length > 3 && a.length < 14 && !/^(the|of|on|in|at|for|to|by|and|&|\+|n)$/i.test(w[n] ?? '') ? a : '';
};

/** out = how far the awning of the shop reaches, 0 = it has none */
export function moreSigns(
  s: Site,
  k: Kit,
  p: ShopPlace,
  f: Frame,
  r: () => number,
  H: Habit,
  hours: Hours,
  make: Maker,
  out: number,
) {
  const q = p.design,
    B = k.pen.blades,
    base = s.base,
    top = s.plan.G,
    upper = s.eave - top,
    over = base + top + 0.12,
    show = p.trade === TRADE.entertainment,
    sociable = p.trade === TRADE.bar || p.trade === TRADE.cafe;
  // the street says how many signs stand on 10 m of pavement; the shop already has one of its share
  const many =
    Math.max(sociable ? 0.14 : 0.04, (H.signs * p.w) / 10 - 1) * (sociable ? 1.4 : p.trade === TRADE.bank ? 1.2 : 1);
  let n = Math.min(3, Math.floor(many + r()));
  if (show && !n && r() < 0.6) n = 1;
  const script: Script = HAN.test(q.name)
      ? 'han'
      : HANGUL.test(q.name)
        ? 'hangul'
        : r() < H.han
          ? 'han'
          : r() < H.hangul
            ? 'hangul'
            : 'latin',
    word = script === 'latin' ? '' : pick(r, WORDS[script][p.trade] ?? WORDS[script][1]);
  // signs that stand out hang at the joints between shops, never closer than 1.6 m to the next one
  const near = (u: number) => {
      let m = 9;
      for (let i = 0; i < B.length; i += 2) m = Math.min(m, Math.hypot(B[i] - f.px(u, 0), B[i + 1] - f.pz(u, 0)));
      return m;
    },
    ends = r() < 0.5 ? [0.3, p.w - 0.3] : [p.w - 0.3, 0.3];
  const share = {
    tall: upper > 3 ? (show ? 3 : H.tall) : 0,
    upstairs: upper > 2.4 ? H.upstairs : 0,
    blade: p.w < 3 ? 0 : 1 - H.tall - H.upstairs,
  };
  while (n-- > 0 && share.tall + share.upstairs + share.blade > 0) {
    const kind = weighted(r, [
      ['tall', share.tall],
      ['upstairs', share.upstairs],
      ['blade', share.blade],
    ] as const);
    if (kind !== 'blade') share[kind] = 0;
    if (kind === 'upstairs') {
      if (!upstairs()) n++;
      continue;
    }
    const end = ends.find(u => near(u) > 1.6);
    if (end === undefined) {
      share.tall = share.blade = 0;
      n++;
      continue;
    }
    if (kind === 'tall') tall(end);
    else blade(end);
  }

  function tall(u: number) {
    B.push(f.px(u, 0), f.pz(u, 0));
    const text = word || q.name,
      stack = !!word || (text.length < 9 && r() < 0.3 && /^[A-Z0-9 ]+$/.test(text)),
      h = clamp(
        1.6 + text.length * (stack ? (word ? 0.62 : 0.3) : 0.17) * (0.9 + 0.3 * r()),
        2.2,
        Math.min(5, upper - 0.6),
      ),
      w = word ? 0.8 + 0.3 * r() : 0.62 + 0.25 * r();
    const lit = r() < 0.75,
      loud = !!word || r() < 0.4,
      g = loud ? hex(pick(r, [0xb81f1a, 0xb81f1a, 0xd8a81c, 0x9c1b1d, 0x0f6a42])) : (q.band as RGB),
      t = luma(g) > 0.3 ? hex(0xa8161a) : loud ? hex(pick(r, [0xffe26a, 0xffffff, 0xffe26a])) : (q.ink as RGB);
    // turned upright the name is one long line: spaces that do not break keep the atlas from making two of it
    const id = make({
      text: stack ? text : text.replace(/\s+/g, '\u00a0'),
      font: word ? 0 : q.font,
      w,
      h,
      layout: stack ? 2 : 1,
      ground: g,
      light: lit ? 1.1 + 0.7 * r() : 0,
      ink: t,
      glow: lit ? 2.6 : 0,
      second: t,
      line: r() < 0.5 ? 0.035 : 0,
      fill: 0.9,
    });
    f.put(
      'sign',
      u,
      over + 0.25,
      0.26,
      w,
      h,
      0.24,
      ink(C.black, clamp(Math.round(h / 0.17), 4, 30)),
      id |
        opts('sign', 'box', 'arm') |
        (show ? opts('sign', 'tall') : 0) |
        (lit && r() < 0.18 ? opts('sign', 'neon') : 0),
      1,
    );
    if (lit) f.lamp(u, over + h * 0.5, 0.9, mixRGB(g, t, 0.35) as RGB, 90, 8, hours);
  }
  function blade(end: number) {
    const big = s.era <= 3 && upper > 3 && r() < 0.16,
      style = big
        ? 'box'
        : weighted(r, [
            ['box', 4],
            ['round', 2.4],
            ['hang', sociable || p.trade === TRADE.gallery ? 3 : 0.9],
          ] as const),
      hang = style === 'hang',
      own = !word || r() < 0.4,
      name = broken(q.name),
      brief = short(q.name),
      mark = own && !big && brief && MARKS[p.trade] && r() < 0.45 ? pick(r, [...MARKS[p.trade]]) + '\n' : '';
    const text = !own
        ? word.length === 4
          ? word.slice(0, 2) + '\n' + word.slice(2)
          : word
        : mark
          ? mark + brief
          : widest(name) < 11
            ? name
            : brief || name,
      two = text.includes('\n'),
      w = big ? 1.45 + 0.4 * r() : hang ? 0.8 : 0.64 + 0.26 * r();
    const h = style === 'round' ? w : w * ((mark || widest(text) < 3 ? 0.85 : two ? 0.6 : 0.42) + 0.25 * r()),
      lit = !hang && r() < 0.55,
      dark = r() < 0.45,
      g = (dark ? q.ink : q.band) as RGB,
      t = (dark ? q.band : q.ink) as RGB,
      clash = Math.abs(luma(g) - luma(t)) < 0.12;
    const id = make({
      text,
      font: own ? q.font : 0,
      w,
      h,
      ground: g,
      light: lit ? 0.9 + 1.1 * luma(g) : 0,
      ink: clash ? (luma(g) > 0.3 ? hex(0x161616) : hex(0xf4f0e4)) : t,
      glow: lit ? 2.4 : 0,
      second: t,
      line: r() < 0.4 ? 0.02 : 0,
      fill: style === 'round' ? 0.8 : 0.88,
    });
    // over an awning the blade moves up to the wall, otherwise it hangs 2.7 m over the pavement
    const u = big ? clamp(end, 0.5, p.w - 0.5) : end,
      y = out ? over : Math.max(base + q.pave + 2.72, base + q.band0 + 0.02);
    B.push(f.px(u, 0), f.pz(u, 0));
    f.put(
      'sign',
      u,
      big ? over + 0.5 : y,
      0.25,
      w,
      h,
      hang ? 0.05 : 0.14,
      ink(C.black, 8),
      id |
        (hang ? opts('sign', 'flat', 'hang') : opts('sign', style as 'box' | 'round', 'arm')) |
        (lit && r() < 0.12 ? opts('sign', 'neon') : 0),
      1,
    );
    if (lit) f.lamp(u, y + 0.3, 0.7, g, 45, 5.5, hours);
  }
  /** a box on the strip of wall between the shop and the sills above it */
  function upstairs() {
    const x = f.px(p.w / 2, 0),
      z = f.pz(p.w / 2, 0),
      w = s.fronts.find(c => {
        const t = (x - c.x) * c.dx + (z - c.z) * c.dz;
        return !c.shop && c.g.nf > 0 && t > 0 && t < c.len && Math.abs((x - c.x) * c.nx + (z - c.z) * c.nz) < 0.6;
      });
    if (!w) return false;
    let sill = top + 1.1;
    for (let i = 0; i < w.g.n; i++) {
      const o = openingAt(s.plan, w, w.g, i, Math.max(0, w.g.k0));
      if (o) sill = Math.min(sill, o.v0);
    }
    const h = Math.min(0.78, sill - top - 0.16);
    if (h < 0.38) return false;
    const text = pick(r, UPSTAIRS[script]),
      W = Math.min(p.w - 0.4, clamp((text.length * (script === 'latin' ? 0.55 : 1) + 1) * h, 1.4, 5)),
      lit = r() < 0.7,
      [g, t] = weighted(r, [
        [[0xf1eee2, 0xb01f1c], 4],
        [[0xf1eee2, 0x1d3f7a], 2.5],
        [[0xe9b81f, 0xa11a18], 1.6],
        [[0xb3201c, 0xfff2c8], 2],
        [[0x1e4a86, 0xffffff], 1.3],
        [[0x1c1c1e, 0xf2efe6], 1.5],
      ] as const);
    const id = make({
        text,
        font: 0,
        w: W,
        h,
        ground: hex(g),
        light: lit ? 0.8 + 0.7 * r() : 0,
        ink: hex(t),
        glow: lit ? 1.6 : 0,
        hours: { seed: hash2(p.slot, 77), use: 0, open: 0 },
      }),
      d = -((x - w.x) * w.nx + (z - w.z) * w.nz);
    f.put(
      'sign',
      0.2 + (p.w - 0.4 - W) * r(),
      base + top + 0.1,
      d + 0.11,
      W,
      h,
      0.18,
      ink(C.black, 8),
      id | opts('sign', 'box'),
    );
    return (s.board = true);
  }
}
