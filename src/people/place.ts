/** How busy a sidewalk is and who is on it: by street, neighbourhood, weekday, hour, weather and season. The one file
 *  to edit when a street feels wrong. */
import { clamp, lerp } from '../core/math';
import type { CityApi } from '../game/api';
import type { Style } from './looks';
import type { Chain } from './graph';

/** People per 100 m of one sidewalk, mean of a working day, between cross streets from west to east or north to south:
 *  the City's pedestrian counts, docs/research/streetscape.md table C */
const COUNTS: Record<string, string> = {
  'Queen Street West': 'Dufferin 2.3 Ossington 3.1 Bathurst 4.1 Spadina 10 University 8.1 Yonge',
  'Queen Street East': 'Yonge 5.8 Jarvis 1 Parliament 1.6 Broadview',
  'King Street West': 'Dufferin 2.1 Bathurst 6.1 Spadina 12.3 University 15.5 Yonge',
  'King Street East': 'Yonge 7.8 Jarvis 2.7 Parliament 1.8 River',
  'Dundas Street West': 'Dufferin 1.5 Bathurst 2.4 Spadina 5.7 University 8.9 Yonge',
  'Dundas Street East': 'Yonge 6.5 Jarvis 1.5 Parliament 1.3 River',
  'College Street': 'Dufferin 2 Bathurst 3.3 Spadina 7.8 University 10 Yonge',
  'Carlton Street': 'Yonge 3.2 Parliament',
  'Bloor Street West': 'Dufferin 2.1 Christie 3.5 Bathurst 4.9 Spadina 5.4 Avenue 7.7 Yonge',
  'Bloor Street East': 'Yonge 4.2 Sherbourne',
  'Front Street West': 'Bathurst 3.3 Spadina 12.2 York 11.2 Yonge',
  'Front Street East': 'Yonge 8.2 Jarvis 2.5 Parliament',
  'Wellington Street West': 'Bathurst 4.3 Spadina 7.8 Yonge',
  'Richmond Street West': 'Bathurst 6.5 Yonge',
  'Adelaide Street West': 'Bathurst 4.8 Yonge',
  'Queens Quay West': 'Bathurst 3.4 Yonge',
  'Fort York Boulevard': 'Bathurst 3.8 Spadina',
  'Bremner Boulevard': 'Spadina 4.4 York',
  'Spadina Avenue': 'Bloor 5.4 College 3.7 Queen 8.9 Front',
  'University Avenue': 'College 8.7 Front',
  'Bay Street': 'Bloor 6.7 Queen 15.4 Front',
  'Yonge Street': 'Bloor 5.9 College 11.6 Dundas 10.5 Queen 7.7 Front',
  'Church Street': 'Bloor 3.3 Carlton 4 Queen 4.9 Front',
  'Jarvis Street': 'Bloor 2.8 Front',
  'Sherbourne Street': 'Bloor 2.9 Front',
  'Parliament Street': 'Wellesley 2.2 Gerrard 1.7 Front',
  'Bathurst Street': 'Bloor 2.8 Queen 3.1 Front',
  'Dufferin Street': 'Bloor 0.9 King',
  'Ossington Avenue': 'Dundas 1.4 Queen',
  'Augusta Avenue': 'College 2.6 Queen',
  'Kensington Avenue': 'Baldwin 2.4 Dundas',
  'Yorkville Avenue': 'Avenue 3 Yonge',
  'Liberty Street': 'Dufferin 1.3 Strachan',
  'Mill Street': 'Parliament 2.5 Cherry',
  'John Street': 'Queen 11.6 Front',
};

/** Counts are of people at the lights; those who stand, look at windows and wait come on top. The knob for "fuller" or
 *  "emptier" everywhere. */
const LIVELY = 1.4;

type Mix = readonly (readonly [Style, number])[];

/** main: people per 100 m on a main street without a count, side: on a side street; week and end: share of that at the
 *  hours below, on weekdays and weekends; who they are by day and after dark */
interface Kind {
  main: number;
  side: number;
  week: number[];
  end: number[];
  day: Mix;
  eve: Mix;
}

const HOURS = [0, 3, 6, 8.5, 10.5, 12.5, 15, 17.5, 20, 22.5, 24];

const KINDS = {
  office: {
    main: 7,
    side: 3.5,
    week: [0.08, 0.01, 0.25, 1.8, 0.85, 1.6, 0.95, 1.75, 0.55, 0.3, 0.08],
    end: [0.1, 0.02, 0.05, 0.25, 0.5, 0.65, 0.7, 0.65, 0.5, 0.35, 0.1],
    day: [
      ['office', 10],
      ['home', 1.4],
      ['shop', 1],
      ['visitor', 1.6],
      ['work', 0.35],
    ],
    eve: [
      ['night', 3],
      ['office', 3],
      ['visitor', 2],
      ['home', 1],
    ],
  },
  night: {
    main: 4,
    side: 1,
    week: [0.5, 0.03, 0.12, 0.95, 0.8, 1.35, 1.05, 1.6, 1.6, 1.3, 0.5],
    end: [2.6, 0.2, 0.06, 0.35, 0.85, 1.35, 1.45, 1.6, 2.4, 3, 2.6],
    day: [
      ['shop', 4],
      ['office', 3],
      ['home', 3],
      ['visitor', 1.5],
      ['run', 0.25],
    ],
    eve: [
      ['night', 9],
      ['home', 1.5],
      ['shop', 1],
    ],
  },
  shop: {
    main: 4.5,
    side: 1.4,
    week: [0.25, 0.02, 0.12, 0.75, 0.9, 1.3, 1.35, 1.55, 1, 0.5, 0.25],
    end: [0.6, 0.04, 0.06, 0.35, 1.05, 1.9, 2.3, 1.8, 1.2, 1, 0.6],
    day: [
      ['shop', 7],
      ['visitor', 3],
      ['office', 2],
      ['home', 2],
      ['campus', 1.5],
    ],
    eve: [
      ['night', 4],
      ['shop', 3],
      ['visitor', 2],
      ['home', 1],
    ],
  },
  market: {
    main: 2.6,
    side: 1,
    week: [0.3, 0.02, 0.25, 0.85, 1.1, 1.5, 1.5, 1.6, 1.1, 0.55, 0.3],
    end: [0.5, 0.04, 0.15, 0.7, 1.6, 2.1, 2.2, 1.8, 1.2, 0.8, 0.5],
    day: [
      ['market', 8],
      ['shop', 2],
      ['home', 3],
      ['visitor', 2.5],
      ['campus', 1.5],
    ],
    eve: [
      ['night', 4],
      ['market', 3],
      ['home', 2],
    ],
  },
  fair: {
    main: 2.6,
    side: 2.2,
    week: [0.3, 0.02, 0.2, 0.7, 1.4, 2.3, 2.2, 2.1, 1.3, 0.6, 0.3],
    end: [0.45, 0.04, 0.1, 0.8, 3.2, 5.4, 5.2, 3.4, 1.7, 0.9, 0.45],
    day: [
      ['market', 6],
      ['shop', 3],
      ['home', 2],
      ['visitor', 4],
      ['campus', 2],
    ],
    eve: [
      ['night', 4],
      ['market', 2],
      ['visitor', 2],
    ],
  },
  campus: {
    main: 5,
    side: 2.5,
    week: [0.12, 0.01, 0.12, 1.2, 1.3, 1.5, 1.3, 1.1, 0.6, 0.35, 0.12],
    end: [0.15, 0.01, 0.05, 0.25, 0.5, 0.7, 0.75, 0.65, 0.45, 0.3, 0.15],
    day: [
      ['campus', 9],
      ['office', 1],
      ['home', 1],
      ['visitor', 1],
      ['run', 0.3],
    ],
    eve: [
      ['campus', 5],
      ['night', 2],
      ['home', 1],
    ],
  },
  lake: {
    main: 3,
    side: 1.3,
    week: [0.1, 0.01, 0.25, 0.7, 0.9, 1.3, 1.4, 1.6, 1.2, 0.5, 0.1],
    end: [0.15, 0.01, 0.25, 0.75, 1.7, 2.6, 2.9, 2.4, 1.5, 0.6, 0.15],
    day: [
      ['visitor', 6],
      ['home', 3.5],
      ['run', 1.1],
      ['shop', 1],
    ],
    eve: [
      ['visitor', 3],
      ['night', 2],
      ['home', 2],
    ],
  },
  home: {
    main: 1.8,
    side: 0.8,
    week: [0.12, 0.01, 0.3, 1.35, 0.75, 0.95, 1.2, 1.4, 0.8, 0.35, 0.12],
    end: [0.15, 0.02, 0.12, 0.5, 1.1, 1.3, 1.35, 1.2, 0.75, 0.45, 0.15],
    day: [
      ['home', 8],
      ['shop', 1.5],
      ['campus', 1],
      ['run', 0.6],
      ['office', 1],
    ],
    eve: [
      ['home', 4],
      ['night', 1.5],
    ],
  },
} satisfies Record<string, Kind>;

export type KindName = keyof typeof KINDS;

/** neighbourhood name -> kind; everything else is home. Lower case, any part of the name. */
const HOODS: [string, KindName][] = [
  ['financial', 'office'],
  ['south core', 'office'],
  ['hospital', 'office'],
  ['the ward', 'office'],
  ['discovery', 'office'],
  ['city hall', 'office'],
  ['bay-cloverhill', 'office'],
  ['liberty', 'office'],
  ['king west', 'night'],
  ['entertainment', 'night'],
  ['ossington', 'night'],
  ['church-wellesley', 'night'],
  ['little italy', 'night'],
  ['fashion', 'night'],
  ['downtown yonge', 'shop'],
  ['west queen', 'shop'],
  ['queen west', 'shop'],
  ['yorkville', 'shop'],
  ['garden district', 'shop'],
  ['mirvish', 'shop'],
  ['kensington', 'fair'],
  ['chinatown', 'market'],
  ['st. lawrence', 'market'],
  ['baldwin', 'market'],
  ['distillery', 'fair'],
  ['danforth', 'market'],
  ['little portugal', 'market'],
  ['koreatown', 'market'],
  ['graffiti', 'market'],
  ['u of t', 'campus'],
  ['harbord', 'campus'],
  ['grange', 'campus'],
  ["queen's park", 'campus'],
  ['harbourfront', 'lake'],
  ['harbour', 'lake'],
  ['islands', 'lake'],
  ['ontario place', 'lake'],
  ['exhibition', 'lake'],
  ['cityplace', 'lake'],
  ['bayfront', 'lake'],
  ['fort york', 'lake'],
];

/** share of a main street's people by road class: motorway ramp primary secondary tertiary local lane service aisle
 *  pedestrian path; -1 = side street */
const CLASS = [0, 0.05, 1, 0.95, 0.7, -1, 0.05, 0.12, 0.1, 1.2, 0.5];
/** 0 Monday .. 6 Sunday, by the calendar of 2026 (day 102 is a Sunday, see docs/research/missions.md) */
export const weekday = (doy: number) => (Math.floor(doy) + 2) % 7;

const curve = (v: number[], h: number) => {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1] <= h) i++;
  return lerp(v[i], v[i + 1], clamp((h - HOURS[i]) / (HOURS[i + 1] - HOURS[i])));
};

export interface Now {
  hour: number;
  doy: number;
  rain: number;
  snow: number;
  temp: number;
}

/** a counted street: does it run north to south, and up to which z (or x) each number holds */
interface Counted {
  ns: boolean;
  to: number[];
  n: number[];
}

export class Places {
  /** per chain: kind of place (-1 not asked yet) and what never changes about it */
  private kind: Int8Array;
  private fix: Float32Array;
  private names = Object.keys(KINDS) as KindName[];
  private counted = new Map<string, Counted>();

  constructor(
    private city: CityApi,
    private chains: Chain[],
  ) {
    this.kind = new Int8Array(chains.length).fill(-1);
    this.fix = new Float32Array(chains.length);
    this.survey();
  }

  /** finds the cross streets of the table on the map */
  private survey() {
    const at = new Map<string, Map<string, [number, number, number]>>(),
      E = this.city.edges;
    for (const n of this.city.nodes) {
      const names = new Set(n.edges.map(e => E[e]?.name ?? ''));
      if (names.size < 2) continue;
      for (const a of names)
        if (COUNTS[a])
          for (const b of names)
            if (b && b !== a) {
              const k = b.split(' ')[0],
                m = at.get(a) ?? new Map<string, [number, number, number]>(),
                v = m.get(k) ?? [0, 0, 0];
              v[0] += n.pos[0];
              v[1] += n.pos[2];
              v[2]++;
              m.set(k, v);
              at.set(a, m);
            }
    }
    for (const [name, row] of Object.entries(COUNTS)) {
      const w = row.split(' '),
        m = at.get(name),
        p = w
          .filter((_, i) => !(i & 1))
          .map(k => {
            const v = m?.get(k);
            return v ? [v[0] / v[2], v[1] / v[2]] : null;
          }),
        known = p.filter(q => q !== null);
      if (known.length < 2) continue;
      const ns =
          Math.abs(known[0][1] - known[known.length - 1][1]) > Math.abs(known[0][0] - known[known.length - 1][0]),
        o: Counted = { ns, to: [], n: [] };
      for (let i = 0; i + 1 < p.length; i++) {
        const e = p[i + 1];
        if (e || i + 2 === p.length) {
          o.to.push(e ? e[ns ? 1 : 0] : 1e9);
          o.n.push(+w[i * 2 + 1]);
        }
      }
      this.counted.set(name, o);
    }
  }

  /** people per 100 m by the count for this place on a street, 0 = not counted */
  private count(name: string, x: number, z: number): number {
    const o = this.counted.get(name);
    if (!o) return 0;
    const v = o.ns ? z : x;
    let i = 0;
    while (i < o.to.length - 1 && v > o.to[i]) i++;
    return o.n[i];
  }

  hood(x: number, z: number): KindName {
    const h = this.city.hoodAt(x, z).toLowerCase();
    return HOODS.find(([n]) => h.includes(n))?.[1] ?? 'home';
  }

  private learn(c: Chain) {
    const k = this.hood(c.mx, c.mz),
      K = KINDS[k],
      e = this.city.edges[c.edge],
      q = e ? CLASS[Math.min(10, e.cls)] : 0.4;
    this.kind[c.id] = this.names.indexOf(k);
    let f = (e && this.count(e.name, c.mx, c.mz)) || (q < 0 ? K.side : q * K.main);
    if (c.path) f = Math.min(f, 0.3 * K.main);
    if (c.stub) f *= clamp((c.len - 12) / 40);
    let near = 0;
    for (const p of this.city.pois)
      if (p.kind !== 'mission' && p.kind !== 'hood' && p.kind !== 'park') {
        const d = Math.hypot(p.pos[0] - c.mx, p.pos[2] - c.mz);
        if (d < 160) near += (p.kind === 'station' ? 0.6 : 0.4) * Math.exp(-d / 60);
      }
    this.fix[c.id] = f * LIVELY * (1 + Math.min(0.8, near));
  }

  /** what the weather leaves of the crowd */
  mood(n: Now) {
    return (
      (1 - 0.42 * clamp(n.rain * 1.4)) * (1 - 0.35 * clamp(n.snow * 1.4)) * lerp(0.72, 1, clamp((n.temp + 12) / 14))
    );
  }

  /** how the hour, the weekday and the season change a kind of place, 1 = mean of a working day */
  private pulse(k: KindName, n: Now): number {
    const K = KINDS[k],
      d = weekday(n.hour < 4 ? n.doy - 1 : n.doy),
      fri = (k === 'night' || k === 'shop') && d === 4 && n.hour > 18;
    return (
      curve(d >= 5 || fri ? K.end : K.week, n.hour) * (k === 'lake' ? lerp(0.3, 1.1, clamp((n.temp - 4) / 18)) : 1)
    );
  }

  /** people per 100 m on a main street of this kind now */
  level(k: KindName, n: Now): number {
    return KINDS[k].main * LIVELY * this.pulse(k, n);
  }

  /** people per metre on this chain now */
  density(c: Chain, n: Now): number {
    if (this.kind[c.id] < 0) this.learn(c);
    return (
      ((this.pulse(this.names[this.kind[c.id]], n) * this.fix[c.id]) / 100) *
      (c.path && (n.hour < 6.5 || n.hour > 21) ? 0.15 : 1)
    );
  }

  style(c: Chain | null, x: number, z: number, n: Now, r: () => number): Style {
    if (c && this.kind[c.id] < 0) this.learn(c);
    const K: Kind = KINDS[c ? this.names[this.kind[c.id]] : this.hood(x, z)],
      late = clamp((n.hour - 17.5) / 3) + (n.hour < 5 ? 1 : 0),
      bad = n.rain > 0.3 || n.temp < -8,
      m = r() < late ? K.eve : K.day;
    let t = 0;
    for (const [s, w] of m) t += s === 'run' && bad ? 0 : w;
    let u = r() * t;
    if (c?.path && !bad && n.hour > 6 && n.hour < 21 && r() < 0.12) return 'run';
    for (const [s, w] of m) {
      if (s === 'run' && bad) continue;
      if ((u -= w) <= 0) return s;
    }
    return m[0][0];
  }
}
