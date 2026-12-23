/** Music of the title screen: the door chime of the game, E B A, held over chords that keep changing its meaning. Slow,
 *  wide, ends where it starts so it can go round. */
import { Fiddle, Low, Pluck, Struck, Synth, Vox } from './inst';
import type { Part, Song } from './song';
import { arp, bassline, clear, hold, prog, shift, tune, type Ev } from './theory';

function title(): Song {
  const P = prog(
      'Eadd9 | Aadd9 | C#m9 | B9sus | C#m7 | F#m9 | Aadd9 | E6 | Amaj7 | B7sus | G#m7 | C#m9 | Cmaj9 | D69 | Eadd9 | B9sus',
    ),
    n = 48,
    chime = tune('E5:4 B4:4 A4:8', 0, 0.75, 0.5),
    pn: Ev[] = [],
    pad: Ev[] = [],
    low: Ev[] = [],
    ar: Ev[] = [],
    vx: Ev[] = [],
    st: Ev[] = [],
    bell: Ev[] = [];
  for (let b = 0; b < n; b += 4) {
    pn.push(...shift(chime, b * 4, 0, 0.9));
    if (b % 8 === 4) pn.push(...tune('-:4 G#4:2 F#4:2 E4:8', b * 4 + 8, 0.55, 0.5));
    if (b >= 16) bell.push(...shift(chime, b * 4 + 8, 12, 0.5));
  }
  pad.push(...hold(P, 0, n, 52, 76, { count: 5, v: 0.6 }));
  low.push(...bassline('1_______________ 1___________5___', P, 32, n - 8, 28, 0.6));
  ar.push(...arp([0, 2, 4, 5, 6, 5, 4, 2], P, 64, n - 24, 57, { unit: 0.5, v: 0.42, len: 1.8 }));
  for (const e of hold(P, 96, 16, 59, 76, { count: 3, v: 0.55, base: 96 })) vx.push({ ...e, k: 2 });
  const line = tune(
    'E4:8 | A4:4 C#5:4 | B4:4 G#4:4 | F#4:8 | G#4:8 | A4:4 C#5:4 | E5:4 C#5:4 | B4:8 | C#5:4 E5:4 | F#5:4 E5:4 | D#5:4 B4:4 | G#4:8 | G4:4 C5:4 | D5:4 F#5:4 | G#5:4 F#5:4 | E5:8',
    64,
    0.55,
    0.5,
    1,
  );
  st.push(
    ...line,
    ...shift(
      line.filter(e => e.t < 128 - 32),
      64,
      0,
      0.85,
    ),
  );
  const parts: Part[] = [
    { inst: () => new Struck('piano', 14), ev: pn, g: -21, rev: 0.5, dly: 0.25, loose: 12, touch: 0.08 },
    {
      inst: () => new Synth({ saws: 5, det: 0.13, cut: 700, env: 0.5, a: 1.4, d: 2, s: 0.9, r: 2.4, fd: 3 }, 12),
      ev: clear(pad, [...pn, ...st]),
      g: -23.5,
      rev: 0.4,
      hp: 110,
      cut: [
        [0, 500],
        [64, 1500],
        [128, 2400],
        [176, 700],
        [192, 500],
      ],
    },
    { inst: () => new Low(6, 1.1, 0), ev: low, g: -27 },
    {
      inst: () => new Pluck({ bright: 0.45, t60: 4, pick: 0.2, body: 0.2, width: 0.5 }),
      ev: ar,
      g: -28,
      rev: 0.4,
      dly: 0.3,
      loose: 8,
      touch: 0.15,
    },
    { inst: () => new Vox(4, 6), ev: clear(vx, [...pn, ...st]), g: -28, rev: 0.6 },
    { inst: () => new Fiddle(), ev: st, g: -25, rev: 0.6, lp: 3200, late: 20 },
    { inst: () => new Struck('glock'), ev: bell, g: -34, rev: 0.6, dly: 0.4 },
  ];
  return {
    title: 'Please Stand Clear',
    artist: 'THE SIX',
    bpm: 84,
    beats: n * 4,
    parts,
    plate: [4.2, 4600, 0.04, 1.2],
    echo: [1, 1.5, 0.45, 2600],
    bus: { comp: [0.5, 1.6], tape: [0.0003, 14000, 1.08] },
    tail: 6,
  };
}

export const TITLE = [title];
