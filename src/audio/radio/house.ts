/** THE ONES 98.2: lo-fi house. Four on the floor, late claps, warm electric piano, a bass that leaves room for the
 *  kick, everything through a tired tape machine. */
import { Rand } from '../dsp/util';
import { D } from './drums';
import { Air, Drums, Ep, Pluck, Struck, Synth, Vox, type Inst } from './inst';
import { Form, type Part, type Song } from './song';
import { arp, bassline, clear, comp, grid, hold, prog, shift, tune, type Ev } from './theory';

interface Plan {
  title: string;
  artist: string;
  bpm: number;
  swing: number;
  prog: string;
  bridge: string;
  bass: string;
  bass2: string;
  stab: string;
  hook: string;
  answer: string;
  voice: 'vibes' | 'marimba' | 'vox' | 'keys';
  perc: string;
  seed: number;
}

const VOICE: Record<Plan['voice'], () => Inst> = {
  vibes: () => new Struck('vibes'),
  marimba: () => new Struck('marimba'),
  vox: () => new Vox(2, 5),
  keys: () => new Ep(1.6, 0.2),
};

function house(o: Plan, take = 0): Song {
  const f = new Form('intro:8 warm:8 groove:16 hook:16 break:8 lift:4 hook:16 strip:8 out:8'),
    P = prog(o.prog),
    B = prog(o.bridge),
    r = new Rand(o.seed + take * 97),
    beats = f.beats,
    drums: Ev[] = [],
    tops: Ev[] = [],
    perc: Ev[] = [],
    bass: Ev[] = [],
    keys: Ev[] = [],
    pad: Ev[] = [],
    hook: Ev[] = [],
    low: Ev[] = [],
    glass: Ev[] = [];
  // ---- drums: the kick never moves, everything around it leans back
  f.each('intro warm groove hook strip out', (t, n, k) => {
    drums.push(...grid('X...x...x...x...', D.kick, t, n, 0.92));
    for (let b = 7; b < n; b += 8)
      if (k !== 'out') {
        for (let i = drums.length - 1; i >= 0; i--)
          if (Math.abs(drums[i].t - (t + b * 4 + 3)) < 0.01) drums.splice(i, 1);
        drums.push(...grid('......o.x.xo', D.snare, t + b * 4 + 1, 1, 0.55));
      }
    if (k !== 'intro')
      drums.push(
        ...grid('....x.......x...', D.clap, t, n, 0.8),
        ...grid(r.uni() < 0.5 ? '.......o.o.....o' : '..o....o.......o', D.snare, t, n, 0.42),
      );
    tops.push(
      ...grid('..x...x...x...x.', D.open, t, n, k === 'intro' ? 0.45 : 0.62),
      ...grid('4.26426.42.64236', D.hat, t, n, 0.7),
    );
    if (k !== 'intro' && k !== 'out') tops.push(...grid('5264526452645364', D.shaker, t, n, 0.6));
    if (k === 'hook' || k === 'strip' || k === 'groove')
      perc.push(...grid(o.perc, k === 'strip' ? D.congaH : D.rim, t, n, 0.5));
  });
  f.each('lift', (t, n) => {
    tops.push(...grid('5264526452645364', D.shaker, t, n, 0.7));
    for (let i = 0; i < n * 8; i++) drums.push({ t: t + i * 0.5, d: 0.5, n: D.snare, v: 0.14 + (0.5 * i) / (n * 8) });
  });
  f.each('hook break', t => tops.push({ t, d: 4, n: D.crash, v: 0.6 }));
  // ---- bass and keys
  f.each('groove hook', (t, n) => {
    for (let b = 0; b < n; b += 4) bass.push(...bassline(b % 8 === 4 ? o.bass2 : o.bass, P, t + b * 4, 4, 29, 0.86));
  });
  f.each('strip', (t, n) => bass.push(...bassline(o.bass, P, t, n, 29, 0.8)));
  f.each('intro warm groove hook strip out', (t, n, k) =>
    keys.push(...comp(o.stab, P, t, n, 53, 74, { count: 4, v: k === 'hook' ? 0.5 : 0.6, len: 0.8, roll: 0.008 })),
  );
  f.each('break', (t, n) => {
    keys.push(...comp('x_______________', B, t, n, 52, 74, { count: 5, v: 0.55, roll: 0.03 }));
    low.push(...bassline('1_______________', B, t, n, 29, 0.6));
  });
  f.each('lift', (t, n) => keys.push(...comp('x_____x_____x___', B, t, n, 53, 76, { count: 5, v: 0.6, base: 16 })));
  f.each('warm groove hook strip', (t, n) => pad.push(...hold(P, t, n, 55, 76, { count: 4, v: 0.5 })));
  f.each('break lift', (t, n) => pad.push(...hold(B, t, n, 55, 79, { count: 5, v: 0.7 })));
  // ---- the tune, then the tune with an answer above it
  const q = tune(o.hook),
    a = tune(o.answer),
    len = 16;
  f.each('hook', (t, n, _k, i) => {
    for (let b = 0; b * len < n * 4; b++) {
      hook.push(...shift(q, t + b * len, 0, b % 2 ? 0.86 : 1));
      if (b % 2 || i > 4) glass.push(...shift(a, t + b * len, 0, 0.8));
    }
  });
  f.each('strip', t => hook.push(...shift(q, t, 0, 0.6)));
  f.each('break', t => {
    glass.push(...shift(a, t, 0, 0.9), ...shift(a, t + 16, 0, 0.9));
  });
  f.each('hook', (t, n, _k, i) => {
    if (i > 4) glass.push(...arp([4, 6, 5, 7, 6, 4, 5, 3], P, t, n, 60, { v: 0.2, len: 0.6 }));
  });
  const filt: [number, number][] = [
      [0, 420],
      [f.start('warm'), 2600],
      [f.start('groove'), 7000],
      [f.start('strip'), 7000],
      [f.start('out'), 3000],
      [beats, 260],
    ],
    kick: [number, number][] = [
      [0, 170],
      [f.start('intro') + 16, 260],
      [f.start('warm') - 0.1, 900],
      [f.start('warm'), 9000],
      [f.start('out') + 16, 9000],
      [beats, 600],
    ];
  const parts: Part[] = [
    { inst: () => new Drums('dust'), ev: drums, g: -20, key: true, cut: kick, rev: 0.03, touch: 0.08 },
    { inst: () => new Drums('dust'), ev: tops, g: -25.5, cut: filt, rev: 0.05, loose: 3, touch: 0.2, late: 4 },
    { inst: () => new Drums('dust'), ev: perc, g: -31, pan: 0.3, rev: 0.22, dly: 0.2, touch: 0.2 },
    {
      inst: () =>
        new Synth({
          saws: 2,
          det: 0.04,
          sub: 0.95,
          cut: 260,
          env: 2.6,
          res: 1,
          a: 0.004,
          d: 0.2,
          s: 0.55,
          r: 0.05,
          fd: 0.09,
          mono: true,
        }),
      ev: bass,
      g: -22,
      duck: 0.6,
      late: 5,
    },
    {
      inst: () => new Synth({ saws: 2, sub: 1, det: 0.04, cut: 200, a: 0.05, d: 0.5, s: 0.9, r: 0.4, mono: true }),
      ev: low,
      g: -26,
    },
    {
      inst: () => new Ep(0.9, 0.22, 3.4),
      ev: clear(keys, [...hook, ...glass]),
      g: -25,
      pan: -0.12,
      cut: filt.map(([b, h]) => [b, h * 1.15]),
      duck: 0.5,
      rev: 0.2,
      dly: 0.16,
      loose: 5,
      touch: 0.1,
      late: 6,
    },
    {
      inst: () => new Synth({ saws: 3, det: 0.13, cut: 700, env: 0.5, a: 0.5, d: 1, s: 0.8, r: 0.9, fd: 1.5 }),
      ev: clear(pad, [...hook, ...glass]),
      g: -31,
      duck: 0.75,
      rev: 0.25,
      hp: 180,
      auto: [
        [0, -8],
        [f.start('groove'), 0],
        [f.start('break'), 3],
        [f.start('out'), 0],
        [beats, -20],
      ],
    },
    {
      inst: VOICE[o.voice],
      ev: hook,
      g: -25,
      pan: 0.15,
      duck: 0.3,
      rev: 0.32,
      dly: 0.34,
      loose: 6,
      touch: 0.1,
      hp: 200,
    },
    {
      inst: () => new Pluck({ bright: 0.45, t60: 1.6, pick: 0.4 }),
      ev: glass,
      g: -31,
      pan: -0.35,
      duck: 0.25,
      rev: 0.4,
      dly: 0.4,
      hp: 300,
    },
    { inst: () => new Air(), ev: [{ t: 0, d: 999, n: 0, v: 0.55 }], g: -44 },
  ];
  return {
    title: o.title,
    artist: o.artist,
    bpm: o.bpm,
    beats,
    peak: f.start('hook'),
    swing: { unit: 0.25, amount: o.swing },
    parts,
    plate: [1.9, 4200, 0.024, 1],
    echo: [0.75, 0.5, 0.42, 2600],
    bus: { comp: [0.34, 2.4], tape: [0.00075, 9500, 1.25], tone: [1.1, 1.5, 0, 0, 1.75] },
    tail: 3.5,
  };
}

export const HOUSE: ((take?: number) => Song)[] = [
  take =>
    house(
      {
        title: 'Allow Extra Time',
        artist: 'Short Turn',
        bpm: 121,
        swing: 0.17,
        seed: 3,
        prog: 'Fm9 | Fm9 | Dbmaj9 | Eb13',
        bridge: 'Dbmaj9 | Cm7 | Bbm9 | C7#9',
        bass: '1_.1__.1.5_.7.8. 1_.1__.1..5_7_a.  1_.1__.1.5_.3.5. 1_.1__.1..5.7.8.',
        bass2: '1_.1__.1.5_.7.8. 1_.1__.1..5_7_a.  1_.1__.5.8_.5.3. 1_.1__.1.7.5.3.a',
        stab: 'x..x....x..x..x. x..x....x.....x.',
        perc: 'x..x..x...x.x...',
        voice: 'vibes',
        hook: '-:3 C5:2 Eb5:1 F5:3 Eb5:3 C5:4 | -:3 Bb4:2 C5:1 Ab4:6 -:4 | -:3 C5:2 Eb5:1 F5:3 Ab5:3 F5:4 | -:3 G5:2 F5:1 Eb5:3 C5:3 Bb4:4',
        answer: '-:8 Ab5:2 G5:2 Eb5:4 | -:16 | -:8 C6:2 Ab5:2 F5:4 | -:8 Db6:2 C6:2 G5:4',
      },
      take,
    ),
  take =>
    house(
      {
        title: 'Couch in the Left Lane',
        artist: 'The Shoulder Check',
        bpm: 122,
        swing: 0.14,
        seed: 8,
        prog: 'Am9 | D9 | Am9 | Fmaj9 E7#9',
        bridge: 'Fmaj9 | Em7 | Dm9 | E7sus4 E7',
        bass: '1_..8_1_..5_.7a. 1_..8_1_..5_.6b. 1_..8_1_..5_7_8_ 1_..5_..1_..5_a.',
        bass2: '1_..8_1_..5_.7a. 1_..8_5_..3_.5b. 1_..8_1_..5_7_5_ 1_.1.5..1_.1.5a.',
        stab: '..x...x...x..x.. ..x...x..x....x.',
        perc: '..x..x....x..x.x',
        voice: 'marimba',
        hook: 'E5:2 -:1 E5:1 G5:2 E5:2 D5:2 C5:2 A4:4 | -:2 D5:2 E5:2 F#5:2 E5:4 C5:4 | E5:2 -:1 E5:1 G5:2 A5:2 G5:2 E5:2 C5:4 | A4:2 C5:2 E5:4 D5:2 B4:2 G#4:4',
        answer: '-:12 C5:2 B4:2 | A4:8 -:8 | -:12 E5:2 D5:2 | C5:8 B4:8',
      },
      take,
    ),
  take =>
    house(
      {
        title: 'Last Train, Probably',
        artist: 'Platform Two',
        bpm: 120,
        swing: 0.2,
        seed: 12,
        prog: 'C#m9 F#m9 | B9sus B9 | Emaj9 | Amaj9 G#7#5',
        bridge: 'Amaj9 | G#m7 | F#m9 | G#7sus4 G#7',
        bass: '1_.1..1_5_.1..5_ 1_.1..1_1_.1..7_ 1_.1..1_5_.8..5_ 1_.1..5_1_.1..a_',
        bass2: '1_.1..1_5_.1..5_ 1_.1..1_1_.5..7_ 1_.8..5_3_.1..5_ 1_.1..5_1_.3..a_',
        stab: 'x_____..x_..x... x_____..x_....x.',
        perc: 'x.....x..x..x...',
        voice: 'vox',
        hook: 'G#4:8 A4:4 G#4:4 | F#4:6 E4:2 F#4:8 | G#4:8 B4:4 C#5:4 | B4:4 C#5:4 C5:8',
        answer: '-:4 D#5:2 E5:2 C#5:8 | -:4 C#5:2 D#5:2 A4:8 | -:4 F#5:2 G#5:2 D#5:8 | -:4 E5:2 C#5:2 G#4:8',
      },
      take,
    ),
  take =>
    house(
      {
        title: 'Shuttle Bus',
        artist: 'Residue',
        bpm: 121,
        swing: 0.16,
        seed: 21,
        prog: 'Gm9 | Ebmaj9 | Cm9 | F13 D7alt',
        bridge: 'Ebmaj9 | Dm7 | Cm9 | D7sus4 D7',
        bass: '..1_.1..5_1_.7.. ..1_.1..5_1_.5.. ..1_.1..5_1_.7.. ..1_.1..1_..3_a_',
        bass2: '..1_.1..5_1_.7.. ..1_.1..8_5_.3.. ..1_.1..5_7_.8.. ..1_.5..1_..3_a_',
        stab: 'x...x..x..x...x. x..x...x..x.....',
        perc: 'x..x...x..x...x.',
        voice: 'keys',
        hook: 'D5:3 Bb4:3 G4:2 -:2 A4:2 Bb4:4 | D5:3 Bb4:3 G4:2 -:2 F4:2 G4:4 | Eb5:3 D5:3 C5:2 -:2 Bb4:2 C5:4 | D5:3 C5:3 A4:2 F#4:4 -:4',
        answer: '-:8 F5:4 D5:4 | -:8 Bb5:4 G5:4 | -:8 G5:4 Eb5:4 | -:8 C6:4 Bb5:4',
      },
      take,
    ),
];
