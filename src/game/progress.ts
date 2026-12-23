/** What the player has done: medals, stars, experience, rank, souvenirs. One versioned entry in localStorage,
 *  exportable as text. */
import type { Medal } from './api';

export const RANKS: [name: string, from: number][] = [
  ['Visitor', 0],
  ['Tourist', 2000],
  ['Student', 5000],
  ['Renter', 10000],
  ['Has a Guy', 18000],
  ['Knows a Shortcut', 28000],
  ['Local', 40000],
  ["Remembers Honest Ed's", 55000],
  ['Can Merge on the Gardiner', 75000],
  ['From Here', 100000],
];

/** experience for gold, silver, bronze and for getting there at all (dossier section 3) */
export const XP = {
  mission: [3000, 2200, 1500, 1000],
  race: [1200, 900, 600, 0],
  trial: [1200, 900, 600, 0],
  showcase: [1200, 900, 600, 0],
  errand: [250, 250, 250, 0],
  star: 100,
  find: 150,
  station: 150,
  notice: 100,
  kind: 50,
  /** a banked chain pays a hundredth of its points, this at most */
  chain: 400,
} as const;

export const MEDALS: Medal[] = ['gold', 'silver', 'bronze'];

export interface Row {
  /** in the event's own metric */
  best?: number;
  medal?: Medal;
  stars?: number;
  /** times finished */
  n: number;
  /** experience already paid for it */
  paid: number;
}

export interface SaveData {
  v: 1;
  xp: number;
  rows: Record<string, Row>;
  found: string[];
  souvenirs: string[];
  stats: Record<string, number>;
  /** things that happen only once: opening seen, hints shown */
  once: Record<string, 1>;
  /** ghost laps by event id */
  ghosts: Record<string, string>;
}

const KEY = 'the-six.save.v1',
  empty = (): SaveData => ({ v: 1, xp: 0, rows: {}, found: [], souvenirs: [], stats: {}, once: {}, ghosts: {} });

/** Accepts anything, returns a usable save or null. Unknown fields are dropped, missing ones filled in: an older or
 *  damaged file never breaks the game. */
export function parse(text: string | null): SaveData | null {
  let j: any;
  try {
    j = JSON.parse(text ?? '');
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || j.v !== 1 || typeof j.xp !== 'number') return null;
  const o = empty(),
    num = (v: any, d = 0) => (Number.isFinite(v) ? v : d),
    dict = (v: any) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}),
    strings = (v: any) => (Array.isArray(v) ? v.filter((s: any) => typeof s === 'string') : []);
  o.xp = Math.max(0, num(j.xp));
  for (const [k, r] of Object.entries<any>(dict(j.rows)))
    if (r && typeof r === 'object')
      o.rows[k] = {
        n: num(r.n),
        paid: num(r.paid),
        ...(Number.isFinite(r.best) ? { best: r.best } : {}),
        ...(MEDALS.includes(r.medal) ? { medal: r.medal } : {}),
        ...(Number.isFinite(r.stars) ? { stars: r.stars } : {}),
      };
  o.found = strings(j.found);
  o.souvenirs = strings(j.souvenirs);
  for (const [k, v] of Object.entries(dict(j.stats))) if (Number.isFinite(v)) o.stats[k] = v as number;
  for (const k of Object.keys(dict(j.once))) o.once[k] = 1;
  for (const [k, v] of Object.entries(dict(j.ghosts))) if (typeof v === 'string') o.ghosts[k] = v;
  return o;
}

export class Save {
  data: SaveData;
  private late: ReturnType<typeof setTimeout> | undefined;
  /** called when a rank is reached */
  onRank: (name: string) => void = () => {};
  /** labs and tests play without touching the player's file */
  volatile = false;

  constructor() {
    let t: string | null = null;
    try {
      t = localStorage.getItem(KEY);
    } catch {
      /* private window */
    }
    this.data = parse(t) ?? empty();
  }

  /** written at most once a second */
  touch() {
    if (this.volatile || this.late) return;
    this.late = setTimeout(() => {
      this.late = undefined;
      this.flush();
    }, 1000);
  }

  flush() {
    if (this.volatile) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* full or forbidden: keep playing */
    }
  }

  text() {
    return JSON.stringify(this.data);
  }

  import(t: string) {
    const d = parse(t);
    if (!d) return false;
    this.data = d;
    this.flush();
    return true;
  }

  reset() {
    this.data = empty();
    this.flush();
  }

  get rank() {
    const x = this.data.xp;
    let i = 0;
    while (i + 1 < RANKS.length && x >= RANKS[i + 1][1]) i++;
    return { index: i, name: RANKS[i][0], from: RANKS[i][1], next: RANKS[i + 1]?.[1] ?? null };
  }

  gain(xp: number) {
    if (xp <= 0) return;
    const a = this.rank.index;
    this.data.xp += Math.round(xp);
    const b = this.rank;
    if (b.index > a) this.onRank(b.name);
    this.touch();
  }

  stat(k: string, add = 1) {
    this.data.stats[k] = (this.data.stats[k] ?? 0) + add;
    this.touch();
  }

  best(k: string, v: number) {
    if (v > (this.data.stats[k] ?? -Infinity)) {
      this.data.stats[k] = v;
      this.touch();
      return true;
    }
    return false;
  }

  /** true the first time it is asked */
  first(k: string) {
    if (this.data.once[k]) return false;
    this.data.once[k] = 1;
    this.touch();
    return true;
  }

  souvenir(what: string) {
    if (what && !this.data.souvenirs.includes(what)) {
      this.data.souvenirs.push(what);
      this.touch();
      return true;
    }
    return false;
  }

  find(id: string) {
    if (this.data.found.includes(id)) return false;
    this.data.found.push(id);
    this.gain(XP.find);
    this.touch();
    return true;
  }

  /** A finished event. Experience is paid once per medal step, a repeat earns a tenth. */
  record(
    id: string,
    kind: keyof typeof XP,
    r: { value?: number; lower?: boolean; medal?: Medal | null; stars?: number },
  ): { xp: number; better: boolean; first: boolean } {
    const o = (this.data.rows[id] ??= { n: 0, paid: 0 }),
      first = o.n === 0,
      table = XP[kind],
      full = typeof table === 'number' ? table * (r.stars ?? 1) : table[r.medal ? MEDALS.indexOf(r.medal) : 3];
    o.n++;
    const better = r.value !== undefined && (o.best === undefined || (r.lower ? r.value < o.best : r.value > o.best));
    if (better) o.best = r.value;
    if (r.medal && (!o.medal || MEDALS.indexOf(r.medal) < MEDALS.indexOf(o.medal))) o.medal = r.medal;
    if (r.stars !== undefined && r.stars > (o.stars ?? 0)) o.stars = r.stars;
    const xp = kind === 'errand' ? full : Math.max(full - o.paid, Math.round((full * 0.1) / 10) * 10);
    o.paid = Math.max(o.paid, full);
    this.gain(xp);
    this.touch();
    return { xp, better, first };
  }
}
