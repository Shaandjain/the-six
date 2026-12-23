/** Enough harmony to write songs down as text: chord symbols, voicings that move as little as possible, melodies, bass
 *  lines, guitar grips and patterns. */
/** time and length in quarter-note beats, pitch in MIDI, velocity 0..1, k = articulation of the instrument */
export interface Ev {
  t: number;
  d: number;
  n: number;
  v: number;
  k?: number;
}

export interface Chord {
  root: number;
  bass: number;
  q: number[];
  name: string;
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const KIND: Record<string, number[]> = {
  '': [0, 4, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  '69': [0, 4, 7, 9, 14],
  add9: [0, 4, 7, 14],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  'maj7#11': [0, 4, 7, 11, 18],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7': [0, 4, 7, 10],
  '9': [0, 4, 7, 10, 14],
  '13': [0, 4, 10, 14, 21],
  '7sus': [0, 5, 7, 10],
  '9sus': [0, 5, 7, 10, 14],
  '7#9': [0, 4, 7, 10, 15],
  '7b9': [0, 4, 7, 10, 13],
  '7#5': [0, 4, 8, 10],
  '7alt': [0, 4, 10, 13, 20],
  m: [0, 3, 7],
  m6: [0, 3, 7, 9],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m11: [0, 3, 7, 10, 14, 17],
  madd9: [0, 3, 7, 14],
  mmaj7: [0, 3, 7, 11],
  m7b5: [0, 3, 6, 10],
  '7sus4': [0, 5, 7, 10],
  dim7: [0, 3, 6, 9],
};

const note = (s: string) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;

/** "Ebm9", "D/F#" */
export function chord(s: string): Chord {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(s);
  if (!m || !KIND[m[2]]) throw new Error('chord ' + s);
  return { root: note(m[1]), bass: m[3] ? note(m[3]) : note(m[1]), q: KIND[m[2]], name: s };
}

/** "Fm9 | Dbmaj9 Eb13 | ..." bars of one or more equally long chords */
export const prog = (s: string): Chord[][] => s.split('|').map(b => b.trim().split(/\s+/).map(chord));

/** chord sounding at a beat of a repeating progression */
export const at = (bars: Chord[][], beat: number, per = 4): Chord => {
  const b = bars[Math.floor(beat / per + 1e-6) % bars.length];
  return b[Math.min(b.length - 1, Math.floor(((beat / per + 1e-6) % 1) * b.length))];
};

/** Notes for a chord between lo and hi, `count` voices, close to the previous grip. The root is left to the bass when
 *  there are enough other colours. */
export function voicing(c: Chord, prev: number[] | null, lo: number, hi: number, count = 4, rootless = true): number[] {
  let q = [...c.q];
  if (rootless && q.length > 3 && count > 2) q = q.slice(1);
  if (q.length > count) {
    const five = q.indexOf(7);
    if (five >= 0) q.splice(five, 1);
  }
  q = q.slice(0, Math.max(count, 3));
  for (let k = 0; q.length < count; k++) q.push(q[(k * 2) % q.length] + 12);
  const mid = prev ? prev.reduce((a, b) => a + b, 0) / prev.length : (lo + hi) / 2;
  let best: number[] = [],
    bs = 1e9;
  const pick = (i: number, cur: number[]) => {
    if (i === q.length) {
      const s = [...cur].sort((a, b) => a - b);
      let cost = 0;
      for (let k = 1; k < s.length; k++) {
        const gap = s[k] - s[k - 1];
        if (gap === 0) return;
        cost += gap < 2 ? (s[k] < 60 ? 30 : 5) : gap < 3 && s[k] < 52 ? 6 : gap > 9 ? (gap - 9) * 1.5 : 0;
        for (let j = 0; j < k; j++) if (s[k] - s[j] === 13) cost += 14;
      }
      if (prev)
        for (let k = 0; k < s.length; k++) cost += Math.abs(s[k] - (prev[Math.min(k, prev.length - 1)] ?? mid)) * 1.1;
      cost += Math.abs(s.reduce((a, b) => a + b, 0) / s.length - (lo + hi) / 2) * 0.8;
      if (cost < bs) {
        bs = cost;
        best = s;
      }
      return;
    }
    const pc = (c.root + q[i]) % 12;
    for (let n = lo + ((((pc - lo) % 12) + 12) % 12); n <= hi; n += 12) pick(i + 1, [...cur, n]);
  };
  pick(0, []);
  return best.length ? best : q.map(k => 60 + ((c.root + k) % 12));
}

export const nearest = (pc: number, to: number) => {
  const d = ((((pc - to) % 12) + 18) % 12) - 6;
  return to + d;
};

export const shift = (e: Ev[], dt: number, dn = 0, dv = 1): Ev[] =>
  e.map(x => ({ ...x, t: x.t + dt, n: x.n + dn, v: x.v * dv }));

/** "x..x..x." sixteenth grid; x normal, X loud, o soft, digits 1-9 = velocity tenths */
export function grid(p: string, n: number, t0: number, bars = 1, v = 0.8, unit = 0.25): Ev[] {
  const s = p.replace(/\s/g, ''),
    o: Ev[] = [],
    len = s.length;
  for (let b = 0; b < bars; b++)
    for (let i = 0; i < len; i++) {
      const c = s[i];
      if (c === '.') continue;
      o.push({
        t: t0 + (b * len + i) * unit,
        d: unit,
        n,
        v: c === 'X' ? Math.min(1, v * 1.2) : c === 'x' ? v : c === 'o' ? v * 0.45 : (Number(c) / 9) * v,
      });
    }
  return o;
}

/** Harmony steps aside for the tune: a held note a semitone under a held melody note (major seventh under the root,
 *  ninth under the third) moves down a whole tone. */
export function clear(harm: Ev[], tune: Ev[]): Ev[] {
  const long = tune.filter(m => m.d > 0.55);
  return harm.filter(h => {
    for (const m of long)
      if (m.n > h.n && (m.n - h.n) % 12 === 1 && Math.min(m.t + m.d, h.t + h.d) - Math.max(m.t, h.t) > 0.45) {
        if (harm.some(x => x !== h && Math.abs(x.t - h.t) < 0.1 && x.n === h.n - 2)) return false;
        h.n -= 2;
        break;
      }
    return true;
  });
}

/** Written-out melody: "C5:2 Eb5:1 -:3 | ..." = note and length in steps of `unit` beats, "-" rests, "~" before a note
 *  slides into it (k = 1). */
export function tune(s: string, t0 = 0, v = 0.8, unit = 0.25, legato = 0.94): Ev[] {
  const o: Ev[] = [];
  let t = t0;
  for (const w of s.replace(/\|/g, ' ').trim().split(/\s+/)) {
    const m = /^(~?)(-|[A-G][#b]?)(\d?):([\d.]+)$/.exec(w);
    if (!m) throw new Error('tune ' + w);
    const d = Number(m[4]) * unit;
    if (m[2] !== '-')
      o.push({
        t,
        d: d * legato,
        n: PC[m[2][0]] + (m[2][1] === '#' ? 1 : m[2][1] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1),
        v: v * (Math.abs((t - t0) % 1) < 0.01 ? 1 : 0.88),
        ...(m[1] ? { k: 1 } : {}),
      });
    t += d;
  }
  return o;
}

/** Bass written in steps, one group per bar: 1 root, 3 third, 5 fifth, 6 sixth, 7 seventh, 8 octave, a = half a step
 *  under the next root, b = above it, _ holds, . rests, ! before a digit slides. */
export function bassline(
  pat: string,
  bars: Chord[][],
  t0: number,
  n: number,
  lo: number,
  v = 0.85,
  per = 4,
  base = 0,
): Ev[] {
  const s = pat.replace(/\s/g, ''),
    cells: { c: string; k: number }[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '!') {
      cells.push({ c: s[++i], k: 1 });
    } else cells.push({ c: s[i], k: 0 });
  }
  const u = (per * pat.trim().split(/\s+/).length) / cells.length,
    o: Ev[] = [],
    tot = Math.round((n * per) / u);
  const low = (pc: number) => lo + ((((pc - lo) % 12) + 12) % 12);
  for (let i = 0; i < tot; i++) {
    const { c, k } = cells[i % cells.length];
    if (c === '_' || c === '.') {
      if (c === '_' && o.length) o[o.length - 1].d += u;
      continue;
    }
    const t = i * u,
      ch = at(bars, base + t, per),
      r = low(ch.bass),
      third = ch.q.includes(3) ? 3 : ch.q.includes(4) ? 4 : 5,
      sev = ch.q.includes(11) ? 11 : ch.q.includes(9) && !ch.q.includes(10) ? 9 : 10,
      fifth = ch.q.includes(6) && !ch.q.includes(7) ? 6 : ch.q.includes(8) && !ch.q.includes(7) ? 8 : 7;
    let nx = at(bars, base + t + u, per);
    for (let j = 1; j < 9 && nx === ch; j++) nx = at(bars, base + t + u * (j + 1), per);
    const nr = low(nx.bass),
      N =
        c === '1'
          ? r
          : c === '3'
            ? r + third
            : c === '5'
              ? r + fifth > lo + 13
                ? r + fifth - 12
                : r + fifth
              : c === '6'
                ? r + 9
                : c === '7'
                  ? r + sev > lo + 13
                    ? r + sev - 12
                    : r + sev
                  : c === '8'
                    ? r + 12
                    : c === 'a'
                      ? nr - 1
                      : nr + 1;
    o.push({ t: t0 + t, d: u, n: N, v: v * (Math.abs(t % 1) < 0.01 ? 1 : 0.9), k });
  }
  return o.map(e => ({ ...e, d: e.d * 0.94 }));
}

/** chord hits on a step pattern, voice-led from one to the next; digits are velocities, _ holds */
export function comp(
  pat: string,
  bars: Chord[][],
  t0: number,
  n: number,
  lo: number,
  hi: number,
  o: {
    count?: number;
    v?: number;
    len?: number;
    per?: number;
    unit?: number;
    base?: number;
    rootless?: boolean;
    roll?: number;
  } = {},
): Ev[] {
  const s = pat.replace(/\s/g, ''),
    u = o.unit ?? 0.25,
    per = o.per ?? 4,
    out: Ev[] = [];
  let prev: number[] | null = null,
    last = '',
    cur: number[] = [];
  const tot = Math.round((n * per) / u);
  for (let i = 0; i < tot; i++) {
    const c = s[i % s.length];
    if (c === '.' || c === '_') continue;
    let len = u;
    for (let j = i + 1; j < tot && s[j % s.length] === '_'; j++) len += u;
    const t = i * u,
      ch = at(bars, (o.base ?? 0) + t + 1e-4, per);
    if (ch.name !== last) {
      cur = voicing(ch, prev, lo, hi, o.count ?? 4, o.rootless ?? true);
      prev = cur;
      last = ch.name;
    }
    const v = (c === 'x' ? 1 : c === 'X' ? 1.2 : c === 'o' ? 0.5 : Number(c) / 9) * (o.v ?? 0.6);
    cur.forEach((m, k) =>
      out.push({
        t: t0 + t + k * (o.roll ?? 0),
        d: len * (o.len ?? 0.92),
        n: m,
        v: v * (k === cur.length - 1 ? 1 : 0.86),
      }),
    );
  }
  return out;
}

/** one long chord per change, for pads */
export function hold(
  bars: Chord[][],
  t0: number,
  n: number,
  lo: number,
  hi: number,
  o: { count?: number; v?: number; per?: number; base?: number; rootless?: boolean } = {},
): Ev[] {
  const per = o.per ?? 4,
    out: Ev[] = [];
  let prev: number[] | null = null;
  for (let b = 0; b < n; b++) {
    const cs = bars[(b + Math.round((o.base ?? 0) / per)) % bars.length];
    cs.forEach((c, i) => {
      const v = voicing(c, prev, lo, hi, o.count ?? 4, o.rootless ?? true);
      prev = v;
      const L = per / cs.length;
      for (const m of v) out.push({ t: t0 + b * per + i * L, d: L * 1.02, n: m, v: o.v ?? 0.6 });
    });
  }
  return out;
}

/** arpeggio over chord tones: the pattern gives indices into the stacked chord, one per step */
export function arp(
  pat: number[],
  bars: Chord[][],
  t0: number,
  n: number,
  lo: number,
  o: { unit?: number; v?: number; per?: number; len?: number; base?: number; span?: number } = {},
): Ev[] {
  const u = o.unit ?? 0.25,
    per = o.per ?? 4,
    out: Ev[] = [],
    tot = Math.round((n * per) / u);
  for (let i = 0; i < tot; i++) {
    const p = pat[i % pat.length];
    if (p < 0) continue;
    const c = at(bars, (o.base ?? 0) + i * u + 1e-4, per),
      st: number[] = [];
    for (let k = lo; st.length < (o.span ?? 9); k++)
      if (c.q.slice(0, 5).some(q => (c.root + q - k) % 12 === 0)) st.push(k);
    out.push({
      t: t0 + i * u,
      d: u * (o.len ?? 0.8),
      n: st[Math.min(p, st.length - 1)],
      v: (o.v ?? 0.6) * (i % 4 === 0 ? 1.12 : i % 2 ? 0.82 : 0.95),
    });
  }
  return out;
}

/** guitar grips from low to high string */
const GRIP: Record<string, number[]> = {
  G: [43, 47, 50, 55, 62, 67],
  Cadd9: [48, 52, 55, 62, 67],
  'G/B': [47, 50, 55, 62, 67],
  Em7: [40, 47, 52, 55, 62, 67],
  Em: [40, 47, 52, 55, 59, 64],
  D: [50, 57, 62, 66],
  Dsus4: [50, 57, 62, 67],
  'D/F#': [42, 45, 50, 57, 62, 66],
  Am7: [45, 52, 55, 60, 64],
  Am: [45, 52, 57, 60, 64],
  C: [48, 52, 55, 60, 64],
  'C/E': [40, 48, 52, 55, 60, 64],
  F: [41, 48, 53, 57, 60, 65],
  Fmaj7: [41, 48, 53, 57, 60, 64],
  A: [45, 52, 57, 61, 64],
  A7sus: [45, 52, 55, 62, 64],
  Bm7: [47, 50, 57, 59, 66],
  Gmaj7: [43, 50, 55, 59, 66],
  D7: [50, 57, 60, 66],
  G7: [43, 47, 50, 55, 59, 65],
  Dm7: [50, 57, 60, 65],
  E7: [40, 47, 50, 56, 59, 64],
  'Am/G': [43, 52, 57, 60, 64],
};

/** when the left hand moves to another grip, strings that are not part of it stop ringing */
const damper = (ring: Map<number, Ev>) => {
  let last: number[] | null = null;
  return (g: number[], t: number, dn: number) => {
    if (g !== last && last)
      for (const e of ring.values()) if (!g.includes(e.n - dn)) e.d = Math.min(e.d, Math.max(0.1, t - e.t));
    last = g;
  };
};

/** strumming on an eighth-note grid: D down, U up, d and u softer, x muted, . lets it ring. Every string rings until it
 *  is struck again. */
export function strum(
  pat: string,
  bars: string[][],
  t0: number,
  n: number,
  bpm: number,
  o: { v?: number; per?: number; unit?: number; shift?: number } = {},
): Ev[] {
  const s = pat.replace(/\s/g, ''),
    u = o.unit ?? 0.5,
    per = o.per ?? 4,
    out: Ev[] = [],
    ring = new Map<number, Ev>(),
    damp = damper(ring),
    gap = (0.0115 * bpm) / 60,
    tot = Math.round((n * per) / u);
  for (let i = 0; i < tot; i++) {
    const c = s[i % s.length];
    if (c === '.') continue;
    const t = i * u,
      b = bars[Math.floor((t / per) % bars.length)],
      g = GRIP[b[Math.min(b.length - 1, Math.floor(((t / per) % 1) * b.length))]];
    if (!g) throw new Error('grip ' + b);
    damp(g, t0 + t, o.shift ?? 0);
    const up = c === 'U' || c === 'u',
      v = (c === 'D' ? 1 : c === 'U' ? 0.72 : c === 'x' ? 0.55 : 0.6) * (o.v ?? 0.7) * (i % s.length === 0 ? 1.1 : 1),
      idx = up ? [5, 4, 3, 2].filter(k => k < g.length) : g.map((_, k) => k);
    idx.forEach((k, j) => {
      const e: Ev = {
          t: t0 + t + j * gap * (up ? 0.8 : 1),
          d: 4,
          n: g[k] + (o.shift ?? 0),
          v: v * (1 - 0.06 * j),
          k: c === 'x' ? 1 : 0,
        },
        old = ring.get(k);
      if (old) old.d = Math.min(old.d, e.t - old.t);
      ring.set(k, e);
      out.push(e);
    });
  }
  for (const e of ring.values()) e.d = Math.min(e.d, t0 + n * per - e.t + 0.08);
  return out;
}

/** finger picking: digits are strings counted from the bass note of the grip, one per step, "." rests, two digits in
 *  brackets are a pinch */
export function pickg(
  pat: string,
  bars: string[][],
  t0: number,
  n: number,
  o: { v?: number; per?: number; unit?: number; shift?: number } = {},
): Ev[] {
  const cells = pat.replace(/\s/g, '').match(/\[\d+\]|\d|\./g)!,
    u = o.unit ?? 0.5,
    per = o.per ?? 4,
    out: Ev[] = [],
    ring = new Map<number, Ev>(),
    damp = damper(ring),
    tot = Math.round((n * per) / u);
  for (let i = 0; i < tot; i++) {
    const c = cells[i % cells.length];
    if (c === '.') continue;
    const t = i * u,
      b = bars[Math.floor((t / per) % bars.length)],
      g = GRIP[b[Math.min(b.length - 1, Math.floor(((t / per) % 1) * b.length))]];
    if (!g) throw new Error('grip ' + b);
    damp(g, t0 + t, o.shift ?? 0);
    for (const d of c.replace(/[[\]]/g, '')) {
      const k = Math.min(g.length - 1, Number(d)),
        e: Ev = {
          t: t0 + t,
          d: 3,
          n: g[k] + (o.shift ?? 0),
          v: (o.v ?? 0.6) * (k < 2 ? 1 : 0.85) * (t % 1 < 0.01 ? 1.06 : 0.92),
          k: 0,
        },
        old = ring.get(k);
      if (old) old.d = Math.min(old.d, e.t - old.t);
      ring.set(k, e);
      out.push(e);
    }
  }
  for (const e of ring.values()) e.d = Math.min(e.d, t0 + n * per - e.t + 0.08);
  return out;
}
