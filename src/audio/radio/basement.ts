/** BASEMENT 91.4: slow, dark and heavy. Long sine bass that slides, snaps that sit late, chords heard through the floor
 *  above, one hummed line. Three beats and one lovers rock tune. */
import { Rand } from '../dsp/util';
import { D } from './drums';
import { Air, Drums, Ep, Low, Organ, Pluck, Struck, Synth, Vox } from './inst';
import { Form, type Part, type Song } from './song';
import { arp, bassline, clear, comp, grid, hold, prog, shift, tune, type Ev } from './theory';

/** hats are the lead singer of this music: eighths with rolls that speed up and fall off at the ends of phrases */
function hats(t0: number, bars: number, r: Rand, v: number, trip = false): Ev[] {
  const o: Ev[] = [],
    step = trip ? 1 / 3 : 0.25;
  for (let b = 0; b < bars; b++)
    for (let i = 0; i < Math.round(4 / step); i++) {
      const t = t0 + b * 4 + i * step,
        on = i % (trip ? 3 : 4) === 0,
        roll = r.uni(),
        end = b % 2 === 1 && t % 4 >= 3 - 1e-6;
      if (!on && !end && r.uni() < 0.14) continue;
      if ((end && roll < 0.5) || roll > 0.93) {
        const k = trip ? 2 : r.uni() < 0.5 ? 2 : 3,
          up = r.uni() < 0.5;
        for (let j = 0; j < k; j++)
          o.push({
            t: t + (j * step) / k,
            d: step / k,
            n: D.hat,
            v: v * (up ? 0.45 + (0.5 * j) / k : 0.95 - (0.45 * j) / k),
          });
      } else o.push({ t, d: step, n: D.hat, v: v * (on ? 0.95 : i % 2 ? 0.6 : 0.78) });
    }
  return o;
}

interface Beat {
  title: string;
  artist: string;
  bpm: number;
  prog: string;
  prog2: string;
  kick: string;
  kick2: string;
  low: string;
  low2: string;
  riff: number[];
  hum: string;
  hum2: string;
  vowel: number;
  keys: 'ep' | 'piano' | 'guitar';
  trip?: boolean;
  seed: number;
}

function beat(o: Beat, take = 0): Song {
  const un = o.trip ? 1 / 3 : 0.25,
    f = new Form('intro:4 verse:8 hook:8 verse:8 hook:8 turn:1 night:12 out:4'),
    A = prog(o.prog),
    B = prog(o.prog2),
    r = new Rand(o.seed + take * 97),
    beats = f.beats,
    drums: Ev[] = [],
    tops: Ev[] = [],
    low: Ev[] = [],
    keys: Ev[] = [],
    pad: Ev[] = [],
    hum: Ev[] = [],
    air: Ev[] = [],
    plk: Ev[] = [],
    P = (k: string) => (k === 'night' || k === 'out' ? B : A);
  f.each('verse hook night', (t, n, k, i) => {
    for (let b = 0; b < n; b += 2) {
      drums.push(...grid(k === 'night' ? o.kick2 : o.kick, D.kick, t + b * 4, 1, 0.95, un));
    }
    const late = k === 'verse' && i === 1 ? 4 : 0;
    for (let b = 0; b < n; b++)
      for (const x of [1, 3]) {
        drums.push({ t: t + b * 4 + x, d: 0.5, n: k === 'night' ? D.snap : D.snare, v: 0.85 });
        if (k === 'hook') drums.push({ t: t + b * 4 + x, d: 0.5, n: D.clap, v: 0.6 });
        if (k !== 'hook') drums.push({ t: t + b * 4 + x, d: 0.5, n: D.rim, v: 0.4 });
      }
    tops.push(...hats(t + late * 4, n - late, r, k === 'night' ? 0.5 : 0.68, o.trip));
    for (let b = 3; b < n; b += 4) tops.push({ t: t + b * 4 + 2.5, d: 0.5, n: D.open, v: 0.6 });
    low.push(...bassline(k === 'night' ? o.low2 : o.low, P(k), t, n, k === 'night' ? 25 : 26, 0.92));
    for (let b = 7; b < n; b += 8) drums.push(...grid('..........oxoxXX', D.snare, t + b * 4, 1, 0.5));
  });
  f.each('hook night', t => tops.push({ t, d: 4, n: D.crash, v: 0.4 }));
  f.each('intro verse hook night out', (t, n, k) => {
    const Q = P(k);
    if (k === 'hook') keys.push(...comp('x_______x_____x_', Q, t, n, 48, 70, { count: 4, v: 0.62, roll: 0.02 }));
    else if (k === 'night' || k === 'out')
      keys.push(...comp('x_______________', Q, t, n, 46, 70, { count: 5, v: 0.55, roll: 0.05 }));
    keys.push(
      ...arp(o.riff, Q, t, n, k === 'night' ? 57 : 53, {
        unit: o.trip ? 1 / 3 : 0.5,
        v: k === 'hook' ? 0.35 : 0.5,
        len: 1.6,
      }),
    );
    pad.push(...hold(Q, t, n, 50, 72, { count: 4, v: k === 'verse' ? 0.35 : 0.55 }));
  });
  const h = tune(o.hum, 0, 0.8, un),
    h2 = tune(o.hum2, 0, 0.7, un),
    vw = (e: Ev[], w: number) => e.map(x => ({ ...x, k: w }));
  f.each('intro', t => hum.push(...vw(shift(h, t, 0, 0.55), 4)));
  f.each('hook', (t, n) => {
    for (let b = 0; b < n; b += 4) {
      hum.push(...vw(shift(h, t + b * 4), o.vowel));
      if (b % 8 === 4) hum.push(...vw(shift(h, t + b * 4, 12, 0.35), 2));
    }
  });
  f.each('night', (t, n) => {
    for (let b = 4; b < n; b += 4) hum.push(...vw(shift(h2, t + b * 4), 2));
  });
  f.each('verse', (t, n, _k, i) => {
    if (i > 2) for (let b = 0; b < n; b += 4) plk.push(...shift(tune(o.hum, 0, 0.6, un), t + b * 4 + 2, 12));
  });
  f.each('night', (t, n) =>
    plk.push(...arp([7, -1, 6, 5, -1, 4, 6, -1], B, t + 16, n - 4, 60, { unit: 0.5, v: 0.4, len: 1.4 })),
  );
  air.push({ t: 0, d: 999, n: 0, v: 0.6 });
  const tn = f.start('turn'),
    nt = f.start('night'),
    dark: [number, number][] = [
      [0, 500],
      [16, 1000],
      [f.start('hook'), 1700],
      [f.start('verse', 1), 1100],
      [f.start('hook', 1), 2000],
      [tn, 2000],
      [tn + 3.5, 160],
      [nt, 700],
      [nt + 16, 1300],
      [beats, 300],
    ];
  const KEYS = {
    ep: () => new Ep(0.7, 0.35, 2.2),
    piano: () => new Struck('piano', 16),
    guitar: () => new Pluck({ bright: 0.42, t60: 3, pick: 0.14, body: 0.2, width: 0.3 }),
  };
  const parts: Part[] = [
    { inst: () => new Drums('cellar'), ev: drums, g: -20.5, key: true, rev: 0.07, late: 0, touch: 0.06 },
    { inst: () => new Drums('cellar'), ev: tops, g: -25, rev: 0.05, touch: 0.16, loose: 3, late: 6 },
    { inst: () => new Low(1.7, 1.9, 1.6), ev: low, g: -21, duck: 0.35 },
    {
      inst: KEYS[o.keys],
      ev: clear(keys, hum),
      g: -25,
      cut: dark,
      rev: 0.3,
      dly: 0.12,
      duck: 0.35,
      loose: 8,
      touch: 0.12,
      late: 10,
    },
    {
      inst: () => new Synth({ saws: 3, det: 0.16, cut: 520, env: 0.4, a: 0.7, d: 1.5, s: 0.85, r: 1.4, fd: 2 }),
      ev: clear(pad, [...hum, ...plk]),
      g: -31,
      cut: dark.map(([b, x]) => [b, x * 1.3]),
      rev: 0.3,
      duck: 0.4,
      hp: 140,
    },
    { inst: () => new Vox(1), ev: hum, g: -25, rev: 0.42, dly: 0.3, lp: 2600, loose: 10, late: 14 },
    {
      inst: () => new Pluck({ bright: 0.5, t60: 2.2, pick: 0.12, width: 0.4 }),
      ev: plk,
      g: -32,
      pan: 0.35,
      rev: 0.45,
      dly: 0.45,
      lp: 2800,
      late: 8,
    },
    { inst: () => new Air(), ev: air, g: -43 },
  ];
  return {
    title: o.title,
    artist: o.artist,
    bpm: o.bpm,
    beats,
    peak: f.start('hook'),
    swing: o.trip ? undefined : { unit: 0.25, amount: 0.1 },
    parts,
    plate: [2.6, 2600, 0.03, 1],
    echo: [0.75, 1, 0.45, 1700],
    bus: { comp: [0.36, 2.2], tape: [0.0011, 11000, 1.3], tone: [1.05, 1.9, 0, 0, 1.9] },
    tail: 4,
  };
}

/** Lovers rock: drop on two and four, chop of the guitar between the beats, a bass that sings, organ bubbling under
 *  it. */
function lovers(): Song {
  const f = new Form('intro:4 verse:8 sing:8 verse:8 bridge:8 sing:8 out:8'),
    A = prog('Gmaj9 | Em9 | Am9 | D9sus D9'),
    B = prog('Cmaj9 | Bm7 | Am9 | D9'),
    beats = f.beats,
    drums: Ev[] = [],
    tops: Ev[] = [],
    bass: Ev[] = [],
    chop: Ev[] = [],
    bub: Ev[] = [],
    pno: Ev[] = [],
    sing: Ev[] = [],
    horn: Ev[] = [];
  const Q = (k: string) => (k === 'bridge' ? B : A),
    l1 = '..1_1_3_5___3_1_ 5_..1_1_7___5_..  ..1_1_3_5___3_1_ 5_..1_3_5_..a_a_',
    l2 = '1___..3_5_..8_5_ 1___..3_5_..7_5_ 1___..3_5_..8_5_ 1_5_..5_7_..a_a_',
    mel = tune(
      'B4:4 D5:4 B4:2 A4:2 G4:4 | -:4 G4:4 B4:4 A4:4 | C5:4 E5:4 D5:2 C5:2 A4:4 | -:4 G4:2 A4:2 B4:2 A4:2 F#4:4 | B4:4 D5:4 G5:2 F#5:2 D5:4 | -:4 B4:4 D5:4 B4:4 | C5:6 B4:2 A4:4 C5:4 | A4:4 F#4:4 G4:8',
    );
  f.each('intro verse sing bridge out', (t, n, k) => {
    for (let b = 0; b < n; b++) {
      for (const x of [1, 3])
        drums.push(
          { t: t + b * 4 + x, d: 0.4, n: D.kick, v: 0.9 },
          { t: t + b * 4 + x, d: 0.4, n: k === 'sing' ? D.snare : D.rim, v: 0.75 },
        );
      if (b % 4 === 3)
        drums.push(...grid('............x.oX', D.tom3, t + b * 4, 1, 0.5), {
          t: t + b * 4 + 3.5,
          d: 0.3,
          n: D.tom1,
          v: 0.6,
        });
    }
    tops.push(...grid('6.3.7.3.6.3.7.35', D.hat, t, n, 0.62));
    if (k !== 'intro') tops.push(...grid('4364436443644364', D.shaker, t, n, 0.45));
    bass.push(...bassline(k === 'bridge' ? l2 : l1, Q(k), t, n, 28, 0.88));
    chop.push(...comp('..x...x...x...x.', Q(k), t, n, 57, 76, { count: 3, v: 0.62, len: 0.45, roll: 0.012 }));
    bub.push(...comp('.o6o.o6o.o6o.o6o', Q(k), t, n, 50, 69, { count: 3, v: 0.55, len: 0.5 }));
    if (k === 'bridge' || k === 'out')
      pno.push(...comp('x_____x___x_____', Q(k), t, n, 55, 79, { count: 4, v: 0.5, roll: 0.03 }));
    if (k === 'sing') sing.push(...shift(mel, t));
    if (k === 'out') sing.push(...shift(mel, t, 0, 0.5).filter(e => e.t < t + 16));
    if (k === 'verse' && t > 40)
      horn.push(
        ...tune('-:8 D5:2 E5:2 G5:4 | -:16 | -:8 E5:2 G5:2 A5:4 | -:8 F#5:4 A5:4', t, 0.7),
        ...tune('-:8 B4:2 C5:2 D5:4 | -:16 | -:8 C5:2 E5:2 E5:4 | -:8 D5:4 F#5:4', t + 16, 0.7),
      );
  });
  return {
    title: 'Is It Not So',
    artist: 'The Good Posture',
    bpm: 76,
    beats,
    peak: f.start('sing'),
    swing: { unit: 0.25, amount: 0.16 },
    plate: [2.2, 3000, 0.028, 1],
    echo: [0.75, 0.5, 0.52, 1900],
    bus: { comp: [0.38, 2], tape: [0.0007, 9000, 1.3], tone: [1.08, 1.5, 0, 0, 1.4] },
    tail: 4,
    tempo: [
      [beats - 4, 1],
      [beats, 0.86],
    ],
    parts: [
      { inst: () => new Drums('wood'), ev: drums, g: -21.5, key: true, rev: 0.12, dly: 0.08 },
      { inst: () => new Drums('dust'), ev: tops, g: -29, touch: 0.15, loose: 4 },
      {
        inst: () => new Pluck({ bright: 0.1, t60: 2.2, pick: 0.35, sub: 0.95, drive: 1.1 }, 2),
        ev: bass,
        g: -22,
        late: 6,
      },
      {
        inst: () => new Pluck({ bright: 0.55, t60: 1.2, pick: 0.09, width: 0.2 }),
        ev: chop,
        g: -26,
        pan: -0.4,
        hp: 320,
        rev: 0.12,
        dly: 0.12,
      },
      { inst: () => new Organ([4, 0, 8, 4, 0, 0, 0, 0, 0], 0, 1.1), ev: bub, g: -29, pan: 0.35, rev: 0.1 },
      { inst: () => new Struck('piano', 14), ev: clear(pno, sing), g: -28, pan: 0.2, rev: 0.25, dly: 0.15 },
      {
        inst: () => new Vox(2, 4),
        ev: sing.map((e, i) => ({ ...e, k: i % 3 === 0 ? 0 : 1 })),
        g: -23,
        rev: 0.32,
        dly: 0.24,
        late: 12,
        loose: 8,
      },
      {
        inst: () => new Synth({ saws: 2, det: 0.06, cut: 900, env: 1.2, a: 0.03, d: 0.4, s: 0.7, r: 0.12, vib: 0.12 }),
        ev: horn,
        g: -28,
        pan: 0.1,
        rev: 0.25,
        dly: 0.3,
      },
      { inst: () => new Air(), ev: [{ t: 0, d: 999, n: 0, v: 0.5 }], g: -45 },
    ],
  };
}

export const BASEMENT: ((take?: number) => Song)[] = [
  take =>
    beat(
      {
        title: 'Mind Your Head',
        artist: 'Low Ceiling',
        bpm: 68,
        seed: 4,
        prog: 'Bbm9 | Gbmaj9 | Ebm9 | F7#5',
        prog2: 'Ebm9 | Dbmaj9 | Bmaj9 | Bb7#9',
        kick: 'X.....x...X..... X.....x..x....x.',
        kick2: 'X.........x..... X......x..x.....',
        low: '1_______..1___5_ 1_____!8___5_a_ 1_______..1___5_ 1___1_____!7_5_',
        low2: '1_____________5_ 1_________!8___ 1_____________5_ 1_______5___!1_',
        riff: [0, 4, 6, 5, 3, 4, 7, 5],
        vowel: 1,
        keys: 'piano',
        hum: 'F4:3 Db4:1 Eb4:4 Db4:2 Bb3:6 | F4:3 Db4:1 Eb4:2 F4:2 Ab4:4 F4:4 | Gb4:3 F4:1 Eb4:4 Db4:2 Eb4:6 | Db4:4 Eb4:2 Db4:2 A3:8',
        hum2: 'Bb4:8 Gb4:8 | Ab4:8 F4:8 | Gb4:6 Eb4:2 Gb4:8 | F4:4 Db4:4 D4:8',
      },
      take,
    ),
  take =>
    beat(
      {
        title: 'Hood Up, One Earphone',
        artist: 'Marlee Overnight',
        bpm: 73,
        seed: 9,
        prog: 'Dbmaj9 | Bbm9 | Ebm9 | Ab13',
        prog2: 'Gbmaj9 | Fm7 | Bbm9 | Abm7 Db9',
        kick: 'X..x......x..... X..x...x..x.....',
        kick2: 'X......x..x..... X.....x...x..x..',
        low: '1___..1_5___..1_ 1___..1_..5_7_a_ 1___..1_5___..1_ 1___..1_..5_3_a_',
        low2: '1_______..5_1___ 1_______..5_7_a_ 1_______..5_1___ 1_______1_______',
        riff: [1, 3, 5, 4, 6, 5, 4, 2],
        vowel: 0,
        keys: 'ep',
        hum: '-:2 Ab4:2 Bb4:2 Db5:3 Bb4:1 Ab4:6 | -:2 F4:2 Ab4:2 Bb4:4 Ab4:2 F4:4 | -:2 Gb4:2 Ab4:2 Bb4:3 Db5:1 Bb4:6 | C5:4 Bb4:2 Ab4:2 F4:8',
        hum2: 'Bb4:6 Ab4:2 F4:8 | Ab4:6 F4:2 Eb4:8 | F4:6 Ab4:2 Db5:8 | Bb4:8 F4:8',
      },
      take,
    ),
  take =>
    beat(
      {
        title: 'Text When You Reach',
        artist: 'Kitchen Above',
        bpm: 62,
        seed: 15,
        trip: true,
        prog: 'Em9 | Cmaj9 | Am9 | B7#5',
        prog2: 'Am9 | Gmaj9 | F#m7b5 | B7alt',
        kick: 'X....x.....x X....x..x...',
        kick2: 'X.......x... X....x......',
        low: '1_____..1__5 1_____8__5_a 1_____..1__5 1_____3__5_a',
        low2: '1________5__ 1________7_a 1________5__ 1_____3__5_a',
        riff: [0, 3, 5, 6, 5, 3, 1, 4, 6, 7, 6, 4],
        vowel: 0,
        keys: 'guitar',
        hum: 'B4:3 G4:2 A4:1 G4:3 E4:3 | -:3 E4:2 G4:1 A4:2 B4:4 | C5:3 B4:2 A4:1 G4:3 E4:3 | D#4:4 G4:2 A4:3 G4:3',
        hum2: 'E5:5 C5:1 B4:6 | D5:5 B4:1 A4:6 | C5:5 A4:1 E5:6 | D#5:6 B4:6',
      },
      take,
    ),
  lovers,
];
