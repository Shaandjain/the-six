/** Voices. The copy comes from data/missions/lines.json (built from the dossier), this file turns it into subtitles:
 *  one speaker at a time, nobody is cut off in mid-sentence, a line that waited too long is dropped, a rule ("that's
 *  the streetcar's lane") goes in front of small talk. */
import type { Ctx, MissionDef, WeatherName } from '../api';
import LINES from '../../../data/missions/lines.json';
import TEXT from '../../../data/missions/text.json';

export type Line = [who: string, text: string];

export interface StoryRow extends Omit<MissionDef, 'id' | 'run'> {
  weather: WeatherName;
  hud: string[];
  lines: Record<string, Line[]>;
}

export const story = LINES as unknown as Record<string, StoryRow>,
  text = TEXT as unknown as {
    stations: { name: string; tag: string; host: string; links: string[]; special: { when: string; line: string } }[];
    callbacks: Record<string, Line>;
    facts: string[];
    fail: string[];
    /** Bev's first call */
    opening: string[];
  };

/** Everything the dossier knows about a mission besides its script: title, blurb, light, weather, start, routes,
 *  medals, reward. */
export function dossier(id: string): Omit<MissionDef, 'run'> {
  const { hud: _h, lines: _l, ...rest } = story[id];
  return { id, ...rest };
}

export const BEV = 'BEV';

/** who talks through the phone; everybody else sits in the car or stands beside it */
const PHONE = new Set([
  'BEV',
  'ROZ',
  'MS. OBI',
  'MURPH',
  'DANI',
  'YUSUF',
  'KEZIA',
  'MARVA',
  'CONCIERGE',
  'SHAUNA',
  'BAZ',
  'JUN',
]);

/** "MRS. LAM" -> "Mrs. Lam" */
export const nameOf = (who: string) =>
  who.toLowerCase().replace(/(^|[ .-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

interface Chunk {
  who: string;
  text: string;
  seconds: number;
  /** silence before it */
  pause: number;
}

const MAX = 88;
/** Reading time while driving: a glance to find the line, then about 15 characters a second */
const readTime = (t: string) => Math.max(1.3, 0.6 + t.length / 15);

/** Splits a line into pieces that fit two rows of subtitles. `[...]` are stage directions: a short silence, or the
 *  whole line ("[laughs for some time]"). */
export function chunks(who: string, line: string): Chunk[] {
  if (/^\[[^\]]+\]$/.test(line)) return [{ who, text: line, seconds: 2.2, pause: 0 }];
  const out: Chunk[] = [];
  let pause = 0;
  for (const part of line.split(/(\[[^\]]+\])/)) {
    const t = part.trim();
    if (!t) continue;
    if (t[0] === '[') {
      pause = /long|breath/.test(t) ? 1.8 : /pot of soup|smaller/.test(t) ? 0 : 0.9;
      continue;
    }
    let row = '';
    const flush = () => {
      if (row) out.push({ who, text: row, seconds: readTime(row), pause });
      if (row) pause = 0;
      row = '';
    };
    for (const s of t.split(/(?<=(?<!\b(?:Mr|Mrs|Ms|St|Dr))[.!?…]["”]?)\s+/)) {
      if (row && row.length + 1 + s.length > MAX) flush();
      if (s.length <= MAX) {
        row = row ? `${row} ${s}` : s;
        continue;
      }
      // a very long sentence breaks at the comma or space closest to its middle
      let rest = s;
      while (rest.length > MAX) {
        const mid = rest.length > MAX * 2 ? MAX - 8 : rest.length / 2;
        let at = -1,
          best = 1e9;
        for (const m of rest.matchAll(/[,:;] | /g)) {
          const i = m.index + m[0].length,
            c = Math.abs(i - mid) - (m[0].length > 1 ? 18 : 0);
          if (i <= MAX && c < best) {
            best = c;
            at = i;
          }
        }
        if (at < 0) break;
        row = rest.slice(0, at).trim();
        flush();
        rest = rest.slice(at);
      }
      row = rest;
    }
    flush();
  }
  return out;
}

interface Item {
  chunks: Chunk[];
  prio: number;
  ttl: number;
  done: (said: boolean) => void;
}

export class Talk {
  private queue: Item[] = [];
  private now: Item | null = null;
  private i = 0;
  private t = 0;
  private silence = 99;
  /** everything said since the start, for tests */
  readonly said: Line[] = [];
  constructor(private ctx: Ctx) {}

  get busy() {
    return this.now !== null || this.queue.length > 0;
  }

  /** Resolves true when the lines have been said, false when they were dropped. prio 2 = rule, 1 = story, 0 = small
   *  talk. ttl = seconds they may wait. */
  say(lines: Line[], o: { prio?: number; ttl?: number; seconds?: number } = {}): Promise<boolean> {
    const c = lines.flatMap(([w, t]) => chunks(w, t));
    if (!c.length) return Promise.resolve(true);
    if (o.seconds) for (const k of c) k.seconds = o.seconds / c.length;
    return new Promise(done => {
      const it: Item = { chunks: c, prio: o.prio ?? 1, ttl: o.ttl ?? 40, done };
      let k = this.queue.length;
      while (k > 0 && this.queue[k - 1].prio < it.prio) k--;
      this.queue.splice(k, 0, it);
    });
  }

  update(dt: number) {
    if (dt <= 0) return;
    for (const q of this.queue) q.ttl -= dt;
    for (let k = this.queue.length - 1; k >= 0; k--) if (this.queue[k].ttl < 0) this.queue.splice(k, 1)[0].done(false);
    this.t -= dt;
    if (this.t > 0) return;
    if (this.now && ++this.i >= this.now.chunks.length) {
      this.now.done(true);
      this.now = null;
      this.t = 0.45;
      this.silence = 0;
      return;
    }
    if (!this.now) {
      this.silence += dt;
      const n = this.queue.shift();
      if (!n) return;
      this.now = n;
      this.i = 0;
      if (this.silence > 4 && PHONE.has(n.chunks[0].who)) {
        this.ctx.audio.play('phone');
        this.t = 0.5;
        n.chunks[0].pause = 0;
        this.i = -1;
        return;
      }
    }
    const c = this.now.chunks[this.i];
    if (c.pause > 0) {
      this.t = c.pause;
      c.pause = 0;
      this.i--;
      return;
    }
    const gap = this.now.chunks[this.i + 1]?.who === c.who ? 0.08 : 0.3;
    this.ctx.hud.subtitle(nameOf(c.who), c.text, c.seconds);
    this.ctx.audio.duck(c.seconds + gap, 0.35);
    this.said.push([c.who, c.text]);
    this.t = c.seconds + gap;
  }

  /** mission over: stop talking */
  clear() {
    for (const q of [this.now, ...this.queue]) q?.done(false);
    this.queue = [];
    if (this.now) this.ctx.hud.subtitle('', '', 0.01);
    this.now = null;
    this.t = 0;
  }
}
