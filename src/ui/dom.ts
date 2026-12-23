/** Small DOM toolkit: element builder, change-only writers, scale, preferences and text helpers. No framework, no
 *  per-frame allocation in the writers. */
export type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, unknown>;

/** h('button.row.big', { onclick, data: { id }, style: { top: '2rem' }, aria: { label } }, ...children) */
export function h<K extends keyof HTMLElementTagNameMap>(
  spec: K | `${K}.${string}`,
  props?: Props | null,
  ...kids: Kid[]
): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = spec.split('.'),
    el = document.createElement(tag) as any;
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null) continue;
    if (k === 'style')
      for (const [a, b] of Object.entries(v as Props))
        a.startsWith('--') ? el.style.setProperty(a, String(b)) : (el.style[a] = b);
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k === 'aria') for (const [a, b] of Object.entries(v as Props)) el.setAttribute('aria-' + a, String(b));
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, String(v));
  }
  add(el, kids);
  return el;
}

export function add(el: Element, kids: Kid[]) {
  for (const k of kids)
    if (Array.isArray(k)) add(el, k);
    else if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k));
}

export function put(el: Element, ...kids: Kid[]) {
  el.textContent = '';
  add(el, kids);
}

/** Inline SVG from path data. Line drawings inherit colour through currentColor. */
export function svg(body: string, box = '0 0 24 24', cls = ''): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="${box}" class="${cls}" aria-hidden="true">${body}</svg>`;
  return t.content.firstChild as SVGSVGElement;
}

/** Writers that touch the DOM only when the value changed. */
export class Text {
  private last: string | null = null;
  constructor(readonly el: Element) {}

  set(v: string) {
    if (v !== this.last) {
      this.last = v;
      this.el.textContent = v;
    }
  }
}

export class Flag {
  private last: boolean | null = null;

  constructor(
    readonly el: Element,
    readonly name: string,
  ) {}

  /** says whether that was a change */
  set(v: boolean) {
    if (v === this.last) return false;
    this.last = v;
    this.el.classList.toggle(this.name, v);
    return true;
  }
}

/** Interface unit: 1rem = 10 px on a 1512 x 982 window, never below 0.85 of that on a normal window (small text stops
 *  being readable). Tiles, grout and margins are whole device pixels so that the wall joints stay hairline-crisp. */
export const unit = { k: 1, px: 10, tw: 96, th: 48, g: 1.5, /** row of the big tiles on the title wall */ TH: 72 };

export function fitScale() {
  const W = innerWidth,
    H = innerHeight,
    k = Math.min(2.2, Math.max(0.85 * Math.min(1, W / 1240, H / 690), Math.min(W / 1512, H / 982))),
    d = devicePixelRatio || 1,
    r = document.documentElement.style;
  unit.k = k;
  unit.px = 10 * k;
  unit.th = Math.round(48 * k);
  unit.tw = unit.th * 2;
  unit.g = Math.max(1, Math.round(1.4 * k * d)) / d;
  const big = (unit.TH = Math.round(72 * k));
  r.fontSize = unit.px + 'px';
  for (const [n, v] of [
    ['--tw', unit.tw],
    ['--th', unit.th],
    ['--g', unit.g],
    ['--TH', big],
    ['--TW', big * 2],
  ] as const)
    r.setProperty(n, v + 'px');
  r.setProperty('--vr', String(Math.floor(H / unit.th)));
}

/** Balanced lines are shorter than the box they were broken in: makes the box as wide as its longest line. pad = left
 *  and right together in rem, z = zoom of the display. */
export function hug(el: HTMLElement, pad: number, z = 1) {
  el.style.width = '';
  const r = document.createRange(),
    t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let a = Infinity,
    b = -Infinity;
  while (t.nextNode()) {
    r.selectNodeContents(t.currentNode);
    const q = r.getBoundingClientRect();
    if (q.width) {
      a = Math.min(a, q.left);
      b = Math.max(b, q.right);
    }
  }
  if (b > a) el.style.width = Math.ceil((b - a) / z + pad * unit.px) + 'px';
}

/** Interface-only preferences and what the player has already learned or found. Game settings live in ctx.settings. */
export interface Prefs {
  /** parts of the driving display that are switched on */
  map: boolean;
  gauge: boolean;
  signs: boolean;
  skills: boolean;
  notices: boolean;
  hints: boolean;
  gMeter: boolean;
  /** controls used at least once */
  learned: string[];
  /** discovered subway stations (POI ids) */
  stations: string[];
  /** last look in photo mode */
  photo: Record<string, number>;
  /** POI kinds hidden on the map */
  mapHide: string[];
  /** hours of game time per real minute */
  dayRate: number;
}

const KEY = 'the-six.ui.v2',
  BASE: Prefs = {
    map: true,
    gauge: true,
    signs: true,
    skills: true,
    notices: true,
    hints: true,
    gMeter: false,
    learned: [],
    stations: [],
    photo: {},
    mapHide: [],
    dayRate: 0.5,
  };

export const prefs: Prefs = (() => {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    /* private mode or damaged: defaults */
  }
  return new Proxy({ ...structuredClone(BASE), ...saved } as Prefs, {
    set(t, k, v) {
      (t as any)[k] = v;
      try {
        localStorage.setItem(KEY, JSON.stringify(t));
      } catch {
        /* not kept */
      }
      return true;
    },
  });
})();

// ---------------------------------------------------------------- words and numbers
const SHORT: [RegExp, string][] = [
  [/\bStreet\b/g, 'St'],
  [/\bAvenue\b/g, 'Ave'],
  [/\bRoad\b/g, 'Rd'],
  [/\bBoulevard\b/g, 'Blvd'],
  [/\bCrescent\b/g, 'Cres'],
  [/\bSquare\b/g, 'Sq'],
  [/\bPlace\b/g, 'Pl'],
  [/\bDrive\b/g, 'Dr'],
  [/\bLane\b/g, 'Ln'],
  [/\bCourt\b/g, 'Ct'],
  [/\bExpressway\b/g, 'Expy'],
  [/\bParkway\b/g, 'Pkwy'],
  [/\bTerrace\b/g, 'Terr'],
  [/\bGardens\b/g, 'Gdns'],
  [/\bWest$/, 'W'],
  [/\bEast$/, 'E'],
  [/\bNorth$/, 'N'],
  [/\bSouth$/, 'S'],
];

/** "Queen Street West" -> "Queen St W", as printed on the City's street signs */
export const abbr = (n: string) => {
  let s = n.replace(/^(Lane|Place|Terrace)\b/, '$1');
  for (const [a, b] of SHORT) s = s.replace(a, b);
  return s;
};

/** "NEVILLE PARK (EVENTUALLY)" -> "Neville Park (Eventually)": titles come in capitals for the walls, in lists and on
 *  the map they are read as words */
export const cased = (t: string) =>
  t === t.toUpperCase()
    ? t.toLowerCase().replace(/(^|[\s(\u2013-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    : t;

export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');

export const pad2 = (n: number) => (n < 10 ? '0' : '') + n;

export const clock = (hour: number) => {
  const m = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6);
  return `${Math.floor(m / 60)}:${pad2(m % 60)}`;
};

export const metres = (m: number, units: 'kmh' | 'mph') =>
  units === 'mph'
    ? m < 400
      ? `${Math.round((m * 1.09361) / 10) * 10} yd`
      : `${(m / 1609.344).toFixed(1)} mi`
    : m < 950
      ? `${Math.round(m / 10) * 10} m`
      : `${(m / 1000).toFixed(1)} km`;

export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Animations go through here so that "reduce motion" ends them at once. */
export const motion = { reduced: false };

export function animate(
  el: Element,
  frames: Keyframe[],
  ms: number,
  easing = 'cubic-bezier(.2,.8,.2,1)',
  o: KeyframeAnimationOptions = {},
) {
  return el.animate(frames, { duration: motion.reduced ? 1 : ms, easing, fill: 'both', ...o });
}
