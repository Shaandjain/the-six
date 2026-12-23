/** NEXT YEAR RADIO, AM 1967: a trio after the game, and the rink organ that lives next door. The players improvise:
 *  bass walks to the next root, the right hand aims at chord tones and fills the way there. */
import { Rand, clamp } from '../dsp/util';
import { D } from './drums';
import { Air, Drums, Organ, Pluck, Struck } from './inst';
import type { Part, Song } from './song';
import { at, nearest, prog, shift, tune, voicing, type Chord, type Ev } from './theory';

type Bars = Chord[][];

/** the seven or eight notes that go with a chord */
export function scaleOf(c: Chord): number[] {
  const q = c.q,
    has = (n: number) => q.includes(n);
  if ((has(13) && has(8)) || has(20)) return [0, 1, 3, 4, 6, 8, 10];
  if (has(15) || has(13)) return [0, 1, 3, 4, 7, 8, 10];
  if (has(6) && has(9)) return [0, 2, 3, 5, 6, 8, 9, 11];
  if (has(6)) return [0, 2, 3, 5, 6, 8, 10];
  if (has(3)) return [0, 2, 3, 5, 7, 9, 10];
  if (has(8)) return [0, 2, 4, 6, 8, 10];
  return has(10) ? [0, 2, 4, 5, 7, 9, 10] : [0, 2, 4, 6, 7, 9, 11];
}

const pcs = (c: Chord, q: number[]) => q.map(x => (c.root + x) % 12);

/** off-beat eighths arrive late, triplets stay where they are */
const swung = (e: Ev[], a: number) =>
  e.map(x => {
    const f = ((x.t % 1) + 1) % 1;
    return Math.abs(f - 0.5) < 1e-3 ? { ...x, t: x.t + a * 0.5 } : x;
  });

/** four to the bar, always on the way to somewhere */
function walk(P: Bars, t0: number, bars: number, r: Rand, per: number, v = 0.8): Ev[] {
  const o: Ev[] = [],
    N = bars * per;
  let prev = nearest(at(P, 0, per).bass, 36),
    dir = 1;
  for (let i = 0; i < N; i++) {
    const c = at(P, i, per),
      next = at(P, i + 1, per),
      first = i === 0 || at(P, i - 1, per) !== c,
      last = next !== c || i % per === per - 1;
    let n: number;
    if (first) {
      n = nearest(c.bass, prev + dir * 2);
      if (n === prev && i) n = nearest(pcs(c, c.q)[1], prev);
    } else if (last) {
      const g = nearest(next.bass, prev + dir * 3);
      n = prev < g ? (prev === g - 1 ? g + 1 : g - 1) : prev === g + 1 ? g - 1 : g + (r.uni() < 0.7 ? 1 : 2);
      if (r.uni() < 0.18) n = nearest((next.bass + 7) % 12, prev);
    } else {
      const pool = i % 2 === 0 ? pcs(c, c.q.slice(0, 4)) : pcs(c, scaleOf(c));
      n = prev;
      for (let k = 1; k < 8; k++)
        if (pool.includes((((prev + dir * k) % 12) + 12) % 12)) {
          n = prev + dir * k;
          break;
        }
    }
    while (n > 50) n -= 12;
    while (n < 28) n += 12;
    if (n > 45) dir = -1;
    if (n < 33) dir = 1;
    if (r.uni() < 0.12) dir = -dir;
    o.push({ t: t0 + i, d: 0.92, n, v: v * (i % 2 ? 1 : 0.9) * (0.92 + 0.12 * r.uni()) });
    if (r.uni() < 0.07) o.push({ t: t0 + i + 0.5, d: 0.3, n: prev, v: v * 0.4 });
    prev = n;
  }
  return o;
}

/** left hand: short answers that often come before the beat they belong to */
const COMP = [[0, 1.5], [0.5, 2.5], [1.5, 3.5], [0, 2.5], [-0.5, 1.5], [1.5], [-0.5, 2], [0, 1.5, 3]],
  COMP3 = [[0, 1.5], [1, 2], [-0.5, 1.5], [0], [1.5]];

function chords(
  P: Bars,
  t0: number,
  bars: number,
  r: Rand,
  per: number,
  lo: number,
  hi: number,
  v: number,
  busy = 1,
): Ev[] {
  const o: Ev[] = [];
  let prev: number[] | null = null,
    name = '',
    cur: number[] = [];
  for (let b = 0; b < bars; b++) {
    if (r.uni() > busy) continue;
    for (const x of (per === 3 ? COMP3 : COMP)[r.int(per === 3 ? 5 : 8)]) {
      const t = b * per + x;
      if (t < 0) continue;
      const c = at(P, t + 0.51, per);
      if (c.name !== name) {
        cur = voicing(c, prev, lo, hi, 4);
        prev = cur;
        name = c.name;
      }
      const long = r.uni() < 0.3 ? 1.3 : 0.32,
        a = v * (0.8 + 0.35 * r.uni());
      for (const n of cur) o.push({ t: t0 + t, d: long, n, v: a });
    }
  }
  return o;
}

/** a chorus of improvisation. heat 0..1: how dense, how high, how long the phrases are */
function solo(P: Bars, t0: number, bars: number, r: Rand, per: number, heat: number, center: number): Ev[] {
  const o: Ev[] = [],
    N = bars * per,
    lo = center - 11,
    hi = center + 14 + heat * 5;
  let t = r.uni() < 0.5 ? 0.5 : 1.5,
    cur = center;
  while (t < N - 1) {
    const len = Math.min(N - t, 2 + r.int(3 + Math.round(heat * 6))),
      end = Math.min(N - 0.5, t + len);
    let dir = cur > center + 5 ? -1 : cur < center - 4 ? 1 : r.uni() < 0.55 ? 1 : -1,
      b = Math.ceil(t - 1e-6);
    const aim = (x: number, from: number) => {
      const c = at(P, x, per),
        isNew = x < 0.5 || at(P, x - 0.51, per) !== c,
        pool = pcs(c, isNew ? c.q.slice(1, 4) : c.q.slice(0, 5)),
        want = from + dir * (2 + r.int(3));
      let best = from,
        bd = 99;
      for (let n = Math.ceil(lo); n <= hi; n++)
        if (pool.includes(n % 12) && n !== from) {
          const d = Math.abs(n - want);
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
      return best;
    };
    let tgt = aim(b, cur);
    if (t < b) o.push({ t: t0 + t, d: 0.45, n: tgt - (r.uni() < 0.6 ? 1 : -2), v: 0.55 });
    for (; b < end - 0.4; b++) {
      if (tgt > hi - 3) dir = -1;
      if (tgt < lo + 3) dir = 1;
      if (r.uni() < 0.2) dir = -dir;
      const nx = aim(b + 1, tgt),
        c = at(P, b, per),
        sc = pcs(c, scaleOf(c)),
        gap = nx - tgt,
        stop = b + 1 >= end - 0.4,
        u = r.uni();
      o.push({ t: t0 + b, d: 0.48, n: tgt, v: 0.66 + 0.12 * r.uni() });
      if (stop) {
        const q = o[o.length - 1];
        if (u < 0.45) {
          q.d = 0.3;
          o.push({
            t: t0 + b + 0.5,
            d: r.uni() < 0.5 ? 0.3 : 1.2,
            n: nearest(pcs(c, c.q)[1 + r.int(2)], tgt + dir),
            v: 0.78,
          });
        } else q.d = 0.9 + 0.8 * r.uni();
        cur = tgt;
        break;
      }
      if (u < 0.1 + heat * 0.1 && Math.abs(gap) > 2) {
        const s = Math.sign(gap),
          a = [1, 2].map(k => {
            let n = tgt + Math.round((gap * k) / 3);
            for (let j = 0; j < 3 && !sc.includes(((n % 12) + 12) % 12); j++) n += s;
            return n;
          });
        o[o.length - 1].d = 0.31;
        o.push({ t: t0 + b + 1 / 3, d: 0.31, n: a[0], v: 0.58 }, { t: t0 + b + 2 / 3, d: 0.31, n: a[1], v: 0.62 });
      } else if (u < 0.2 - heat * 0.12) o[o.length - 1].d = 0.85;
      else {
        let n: number;
        if (Math.abs(gap) <= 2) n = nx + (r.uni() < 0.5 ? Math.sign(gap) : -Math.sign(gap));
        else if (Math.abs(gap) <= 5) {
          n = tgt + Math.round(gap / 2);
          for (let j = 0; j < 3 && !sc.includes(((n % 12) + 12) % 12); j++) n += Math.sign(gap);
        } else n = nx - Math.sign(gap);
        if (n === nx || n === tgt) n = nx - Math.sign(gap || 1);
        o.push({ t: t0 + b + 0.5, d: 0.46, n, v: 0.72 + 0.14 * r.uni() });
      }
      tgt = nx;
    }
    cur = tgt;
    t = Math.ceil(end) + (r.uni() < 0.5 ? 0.5 : 1) + (r.uni() < 0.5 - heat * 0.3 ? 1 : 0);
  }
  return o.filter(e => e.t < t0 + N);
}

/** the last chorus in block chords: the tune on top, the harmony locked under it */
const locked = (e: Ev[], P: Bars, t0: number, per: number) =>
  e.flatMap(x => {
    const c = at(P, x.t - t0, per),
      v = voicing({ ...c, q: c.q.slice(1) }, null, x.n - 11, x.n - 2, 3, false);
    return [x, ...v.map(n => ({ ...x, n, v: x.v * 0.72 })), { ...x, n: x.n - 12, v: x.v * 0.7 }];
  });

function drums(
  t0: number,
  bars: number,
  r: Rand,
  per: number,
  o: { ride?: boolean; brush?: boolean; busy?: number; crash?: boolean },
): { d: Ev[]; c: Ev[] } {
  const d: Ev[] = [],
    c: Ev[] = [],
    hit = (t: number, n: number, v: number, l = c) => l.push({ t: t0 + t, d: 0.4, n, v });
  for (let b = 0; b < bars; b++) {
    const t = b * per;
    if (o.brush) {
      for (let i = 0; i < per; i += 2) hit(t + i, D.brush, 0.7);
      hit(t + 1, D.snare, 0.2);
      if (per === 4) hit(t + 3, D.snare, 0.24);
    } else if (o.ride !== false)
      for (const [x, v] of per === 3
        ? [
            [0, 0.62],
            [1, 0.5],
            [1.5, 0.34],
            [2, 0.6],
          ]
        : [
            [0, 0.55],
            [1, 0.7],
            [1.5, 0.36],
            [2, 0.56],
            [3, 0.72],
            [3.5, 0.38],
          ])
        if (x % 1 === 0 || r.uni() < 0.86) hit(t + x, D.ride, v * (0.9 + 0.2 * r.uni()), d);
    for (let i = 1; i < per; i += 2) hit(t + i, D.foot, 0.6);
    for (let i = 0; i < per; i++) hit(t + i, D.kick, 0.16);
    const busy = o.busy ?? 0.5;
    for (let i = 0; i < per; i++)
      if (r.uni() < busy * 0.32) hit(t + i + 0.5, r.uni() < 0.72 ? D.snare : D.kick, 0.2 + 0.28 * r.uni());
    if (b % 4 === 3 && r.uni() < 0.4 + busy * 0.4) {
      const seq = [D.snare, D.snare, D.tom3, D.tom2, D.tom1, D.kick];
      for (let k = 0; k < 6; k++) hit(t + per - 2 + k / 3, seq[k], 0.24 + 0.05 * k);
    }
  }
  if (o.crash) hit(0, D.crash, 0.4);
  return { d, c };
}

interface Chart {
  title: string;
  artist: string;
  bpm: number;
  per: number;
  sw: number;
  changes: string;
  head: string;
  plan: string;
  center: number;
  organ?: boolean;
  seed: number;
  brush?: boolean;
  tag: string;
}

function trio(o: Chart, take = 0): Song {
  const P = prog(o.changes),
    n = P.length,
    per = o.per,
    r = new Rand(o.seed + take * 97),
    rh: Ev[] = [],
    lh: Ev[] = [],
    bs: Ev[] = [],
    ride: Ev[] = [],
    kit: Ev[] = [],
    org: Ev[] = [],
    head = tune(o.head, 0, 0.8, 0.5, 0.9);
  let b = 0,
    k = 0;
  const solos = o.plan.split(' ').filter(x => x.startsWith('solo')).length;
  const beat = (bars: number, q: Parameters<typeof drums>[4]) => {
    const x = drums(b * per, bars, r, per, q);
    ride.push(...x.d);
    kit.push(...x.c);
  };
  for (const w of o.plan.split(' ')) {
    const [name, len] = w.split(':'),
      bars = len ? Number(len) : n,
      t = b * per,
      seg: Bars = Array.from(
        { length: Math.ceil(bars) },
        (_, i) => P[(name === 'intro' || name === 'tag' ? n - bars + i : i) % n],
      );
    if (name === 'intro') {
      org.push(...chords(seg, t, bars, r, per, 58, 79, 0.62));
      beat(bars, { ride: false, brush: o.brush, busy: 0.3 });
      bs.push(...walk(seg, t, bars, r, per, 0.7));
    }
    if (name === 'head' || name === 'last') {
      const h = shift(head, t);
      if (o.organ) org.push(...h, ...h.map(e => ({ ...e, n: e.n - 12, v: e.v * 0.6 })));
      else
        rh.push(
          ...(name === 'last' ? locked(h, P, t, per) : [...h, ...h.map(e => ({ ...e, n: e.n + 12, v: e.v * 0.5 }))]),
        );
      (o.organ ? rh : lh).push(...chords(P, t, bars, r, per, 46, 65, 0.42, 0.85));
      bs.push(...walk(P, t, bars, r, per));
      beat(bars, { brush: o.brush, busy: 0.4, crash: true });
    }
    if (name === 'solo') {
      const heat = clamp((k + 0.4) / Math.max(1, solos - 0.4)),
        s = solo(P, t, bars, r, per, heat, o.center + Math.round(heat * 3));
      if (o.organ && k % 2 === 0) {
        org.push(
          ...s,
          { t: t - 0.5, d: 0.1, n: -1, v: 1, k: 0 },
          { t: t + bars * per * 0.72, d: 0.1, n: -1, v: 1, k: 1 },
        );
        rh.push(...chords(P, t, bars, r, per, 50, 68, 0.36));
      } else {
        rh.push(
          ...(k === solos - 1 && !o.organ ? s.filter(e => e.t < t + bars * per * 0.66) : s),
          ...(k === solos - 1 && !o.organ
            ? locked(
                s.filter(e => e.t >= t + bars * per * 0.66 && e.d > 0.4),
                P,
                t,
                per,
              )
            : []),
        );
        lh.push(...chords(P, t, bars, r, per, 46, 64, 0.38));
      }
      bs.push(...walk(P, t, bars, r, per, 0.84));
      beat(bars, { brush: o.brush && k === 0, busy: 0.4 + heat * 0.6, crash: k > 0 });
      k++;
    }
    if (name === 'bass') {
      bs.push(...solo(P, t, bars, r, per, 0.25, 47).map(e => ({ ...e, v: e.v * 1.15, d: e.d * 1.3 })));
      beat(bars, { ride: false, busy: 0.15 });
      lh.push(...chords(P, t, bars, r, per, 52, 68, 0.2, 0.4));
    }
    if (name === 'fours')
      for (let q = 0; q < bars; q += 4) {
        const s = (q / 4) % 2 === 0;
        if (s) {
          const sg = P.slice(q, q + 4),
            e = solo(sg, t + q * per, 4, r, per, 0.8, o.center + 2);
          rh.push(...e);
          bs.push(...walk(sg, t + q * per, 4, r, per));
          lh.push(...chords(sg, t + q * per, 4, r, per, 46, 64, 0.4));
          const x = drums(t + q * per, 4, r, per, { busy: 0.6 });
          ride.push(...x.d);
          kit.push(...x.c);
        } else {
          const set = [D.snare, D.snare, D.tom3, D.tom2, D.tom1, D.snare];
          let u = 0;
          while (u < 4 * per - 0.4) {
            const g = r.uni() < 0.3 ? 1 / 3 : 0.5,
              m = 2 + r.int(4),
              dr = set[r.int(6)];
            for (let j = 0; j < m && u < 4 * per - 0.3; j++) {
              kit.push({
                t: t + q * per + u,
                d: 0.3,
                n: j === 0 && r.uni() < 0.5 ? D.kick : dr,
                v: 0.32 + (j === 0 ? 0.3 : 0.12 * r.uni()),
              });
              u += g;
            }
            u = Math.round(u * 2) / 2;
          }
          for (let i = 1; i < 4 * per; i += 2) kit.push({ t: t + q * per + i, d: 0.3, n: D.foot, v: 0.6 });
        }
      }
    if (name === 'tag') {
      const e = shift(tune(o.tag, 0, 0.8, 0.5), t);
      rh.push(...e, ...e.map(x => ({ ...x, n: x.n - 12, v: x.v * 0.6 })));
      const fin = t + bars * per - per,
        c = at(P, 0, per);
      bs.push(...walk(seg, t, bars - 1, r, per), { t: fin, d: per, n: nearest(c.bass, 32), v: 0.85 });
      lh.push(...voicing(c, null, 50, 68, 4).map((m, i) => ({ t: fin + i * 0.05, d: per * 1.5, n: m, v: 0.45 })));
      org.push(...voicing(c, null, 60, 80, 4).map(m => ({ t: fin, d: per * 1.2, n: m, v: 0.6 })), {
        t: fin,
        d: 0.1,
        n: -1,
        v: 1,
        k: 1,
      });
      beat(bars - 1, { busy: 0.4 });
      kit.push({ t: fin, d: 3, n: D.crash, v: 0.5 }, { t: fin, d: 1, n: D.kick, v: 0.5 });
    }
    b += bars;
  }
  const beats = b * per,
    s = (e: Ev[]) => swung(e, o.sw),
    parts: Part[] = [
      { inst: () => new Struck('piano', 18), ev: s(rh), g: -21, rev: 0.16, loose: 6, touch: 0.12, late: 12 },
      { inst: () => new Struck('piano', 14), ev: s(lh), g: -27, rev: 0.12, loose: 6, touch: 0.1, late: 6 },
      {
        inst: () => new Pluck({ bright: 0.26, t60: 1.5, pick: 0.27, sub: 0.5, body: 0.4, noise: 0.16, bend: 0.03 }, 3),
        ev: s(bs),
        g: -23,
        rev: 0.05,
        loose: 5,
        touch: 0.08,
      },
      { inst: () => new Drums('wood'), ev: s(ride), g: -28, rev: 0.1, loose: 4, touch: 0.12 },
      { inst: () => new Drums('wood'), ev: s(kit), g: -28, rev: 0.14, loose: 5, touch: 0.1 },
      {
        inst: () => new Organ([8, 8, 8, 6, 0, 4, 0, 0, 3], 0.6, 1.5),
        ev: s(org),
        g: o.organ ? -21.5 : -25,
        rev: 0.45,
        dly: 0.25,
      },
      { inst: () => new Air(), ev: [{ t: 0, d: 9999, n: 0, v: 0.35 }], g: -46 },
    ];
  return {
    title: o.title,
    artist: o.artist,
    bpm: o.bpm,
    beats,
    peak: n * per + 4 * per,
    parts,
    plate: [1.1, 3600, 0.035, 0.6],
    echo: [0.28, 0.33, 0.2, 2400],
    bus: { comp: [0.3, 2.6], tape: [0.0002, 8000, 1.35], tone: [0.9, 1.1, 120, 4600], mono: 0.85 },
    tail: 3.5,
    tempo: [
      [beats - per * 2, 1],
      [beats - per, 0.86],
      [beats, 0.8],
    ],
  };
}

export const JAZZ: ((take?: number) => Song)[] = [
  take =>
    trio(
      {
        title: 'Fire Everybody Twice',
        artist: 'The One-in-Six Trio',
        bpm: 174,
        per: 4,
        sw: 0.24,
        center: 72,
        seed: 5,
        plan: 'intro:4 head head solo solo solo solo bass fours head last tag:4',
        changes: 'F13 | Bb13 | F13 | Cm9 F7b9 | Bb13 | Bdim7 | F13 | Am7b5 D7b9 | Gm9 | C13 | F13 D7b9 | Gm9 C13',
        head: 'F4:1 A4:1 C5:1 Eb5:2 C5:1 D5:1 C5:1 | -:1 Ab4:1 Bb4:1 D5:2 Bb4:1 G4:1 F4:1 | F4:1 A4:1 C5:1 Eb5:2 C5:1 D5:1 C5:1 | -:3 Bb4:1 A4:1 C5:1 Eb5:2 | D5:1 F5:1 Ab5:1 G5:2 F5:1 D5:1 Bb4:1 | -:1 D5:1 F5:1 Ab5:3 -:2 | F4:1 A4:1 C5:1 Eb5:2 C5:1 D5:1 C5:1 | -:1 A4:1 C5:1 Eb5:2 C5:1 A4:1 F#4:1 | G4:1 Bb4:1 D5:1 F5:2 D5:1 E5:1 D5:1 | -:1 Bb4:1 D5:1 E5:2 D5:1 C5:1 Bb4:1 | A4:2 C5:1 F5:2 -:3 | -:8',
        tag: '-:1 C5:1 D5:1 F5:2 D5:1 C5:2 | -:1 C5:1 D5:1 F5:2 D5:1 C5:2 | Ab4:1 A4:1 C5:1 D5:1 F5:1 G5:1 Ab5:1 A5:1 | F5:3 -:5',
      },
      take,
    ),
  take =>
    trio(
      {
        title: "There's Always Next Year",
        artist: 'The One-in-Six Trio',
        bpm: 116,
        per: 4,
        sw: 0.32,
        center: 73,
        seed: 14,
        brush: true,
        plan: 'intro:4 head solo last tag:4',
        changes:
          'Ebmaj9 C7b9 | Fm9 Bb13 | Gm7 C7alt | Fm9 Bb13 | Ebmaj9 C7b9 | Fm9 Bb7b9 | Ebmaj9 | Fm9 Bb13 | Ebmaj9 C7b9 | Fm9 Bb13 | Gm7 C7alt | Fm9 Bb13 | Ebmaj9 C7b9 | Fm9 Bb7b9 | Eb69 | Bbm9 Eb13 | Abmaj9 | Abm6 | Gm7 | C7b9 | F9 | F9 | Fm9 | Bb13 | Ebmaj9 C7b9 | Fm9 Bb13 | Gm7 C7alt | Fm9 Bb13 | Ebmaj9 C7b9 | Fm9 Bb7b9 | Eb69 | Fm9 Bb13',
        head: [
          '-:1 Bb4:1 G4:1 Bb4:1 D5:3 Db5:1 | C5:3 Ab4:1 G4:2 F4:2 | -:1 G4:1 Bb4:1 D5:1 E5:2 Db5:2 | C5:4 -:2 Bb4:1 C5:1 | D5:3 Bb4:1 G4:2 E4:2 | F4:1 Ab4:1 C5:1 Eb5:1 D5:2 B4:2 | Bb4:6 G4:2 | -:8',
          '-:1 Bb4:1 G4:1 Bb4:1 D5:3 Db5:1 | C5:3 Ab4:1 G4:2 F4:2 | -:1 G4:1 Bb4:1 D5:1 E5:2 Db5:2 | C5:4 -:2 Bb4:1 C5:1 | D5:3 Bb4:1 G4:2 E4:2 | F4:1 Ab4:1 C5:1 Eb5:1 D5:2 B4:2 | Bb4:4 C5:2 Eb5:2 | F5:4 Db5:2 Bb4:2',
          'C5:2 Eb5:2 G5:3 F5:1 | F5:4 Eb5:2 B4:2 | D5:3 Bb4:1 F4:4 | E4:1 G4:1 Bb4:1 Db5:1 C5:4 | A4:2 C5:2 Eb5:3 D5:1 | C5:4 A4:4 | Ab4:1 C5:1 Eb5:1 G5:1 F5:4 | D5:4 -:4',
          '-:1 Bb4:1 G4:1 Bb4:1 D5:3 Db5:1 | C5:3 Ab4:1 G4:2 F4:2 | -:1 G4:1 Bb4:1 D5:1 E5:2 Db5:2 | C5:4 -:2 Bb4:1 C5:1 | D5:3 F5:1 E5:2 C5:2 | Ab4:1 C5:1 Eb5:1 G5:1 F5:2 D5:2 | Eb5:6 -:2 | -:8',
        ].join(' | '),
        tag: 'D5:3 Bb4:1 G4:2 E4:2 | F4:1 Ab4:1 C5:1 Eb5:1 D5:2 B4:2 | C5:2 D5:2 F5:2 G5:2 | Bb5:6 -:2',
      },
      take,
    ),
  take =>
    trio(
      {
        title: 'Six Teams',
        artist: "Dutchie's Regulars",
        bpm: 158,
        per: 3,
        sw: 0.26,
        center: 72,
        seed: 23,
        plan: 'intro:8 head head solo solo solo solo last tag:4',
        changes:
          'Gm9 | C9 | Gm9 | C9 | Ebmaj9 | D7#9 | Gm9 | G7alt | Cm9 | F13 | Bbmaj9 | Ebmaj9 | Am7b5 | D7alt | Gm9 | D7#9',
        head: 'D5:3 Bb4:1 G4:2 | E5:3 D5:1 C5:2 | D5:3 Bb4:1 G4:2 | A4:3 Bb4:1 G4:2 | G4:2 Bb4:2 D5:2 | F5:3 Eb5:1 C5:2 | Bb4:4 A4:2 | B4:3 Eb5:3 | Eb5:3 D5:1 C5:2 | D5:3 C5:1 A4:2 | F5:3 D5:1 Bb4:2 | G4:4 Bb4:2 | C5:2 Eb5:2 G5:2 | F#5:3 Eb5:1 C5:2 | Bb4:4 G4:2 | -:6',
        tag: 'C5:2 Eb5:2 G5:2 | F#5:2 Eb5:2 C5:2 | Bb4:2 D5:2 F5:2 | A5:6',
      },
      take,
    ),
  take =>
    trio(
      {
        title: 'One for Twenty-Three',
        artist: 'Power Play Organ Combo',
        bpm: 122,
        per: 4,
        sw: 0.34,
        center: 70,
        seed: 31,
        organ: true,
        plan: 'intro:4 head head solo solo solo bass head tag:4',
        changes: 'C13 | F13 | C13 | Gm9 C7b9 | F13 | F#dim7 | C13 | Em7b5 A7b9 | Dm9 | G13 | C13 A7b9 | Dm9 G13',
        head: 'C5:1 -:1 Eb5:1 E5:2 G5:1 -:1 E5:1 | -:1 D5:1 C5:1 A4:2 C5:1 -:2 | C5:1 -:1 Eb5:1 E5:2 G5:1 -:1 E5:1 | -:4 G5:1 E5:1 Db5:2 | C5:1 -:1 Eb5:1 F5:2 A5:1 -:1 F5:1 | -:1 Eb5:1 C5:1 A4:2 C5:1 -:2 | C5:1 -:1 Eb5:1 E5:2 G5:1 -:1 E5:1 | -:1 Bb4:1 D5:1 E5:1 C#5:2 Bb4:2 | A4:1 -:1 C5:1 D5:2 F5:1 -:1 D5:1 | -:1 F5:1 E5:1 D5:2 B4:1 G4:2 | C5:3 E5:1 -:1 C#5:3 | -:8',
        tag: 'C5:1 D5:1 Eb5:1 E5:1 G5:2 A5:2 | C5:1 D5:1 Eb5:1 E5:1 G5:2 A5:2 | C6:1 A5:1 G5:1 E5:1 Eb5:1 D5:1 C5:1 A4:1 | C5:3 -:5',
      },
      take,
    ),
];
