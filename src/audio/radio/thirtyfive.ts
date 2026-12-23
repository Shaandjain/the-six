/** THE THIRTY-FIVE 104.8: four people, two guitars, brushes and a fiddle in a room with a bad radiator. One loon per
 *  song. */
import { Rand } from '../dsp/util';
import { D } from './drums';
import { Drums, Fiddle, Loon, Pluck, Struck, Synth, Vox, type Inst } from './inst';
import { Form, type Part, type Song } from './song';
import { bassline, chord, clear, grid, hold, pickg, shift, strum, tune, type Chord, type Ev } from './theory';

const grips = (s: string) => s.split('|').map(b => b.trim().split(/\s+/)),
  harm = (s: string): Chord[][] => grips(s).map(b => b.map(chord));

const acoustic = (w: number) => () =>
    new Pluck({ bright: 0.66, t60: 3.2, pick: 0.17, body: 0.32, width: w, noise: 0.05 }, 24),
  bassInst = () => new Pluck({ bright: 0.16, t60: 2.4, pick: 0.3, sub: 0.6, body: 0.15, noise: 0.05 }, 2);

interface Tune {
  title: string;
  artist: string;
  bpm: number;
  per: number;
  verse: string;
  chorus: string;
  strum: string;
  strum2: string;
  pick: string;
  unit: number;
  air: string;
  air2: string;
  lead: () => Inst;
  loonAt: number;
  loonKey: number;
  bassV: string;
  bassC: string;
  brush: string;
  snare: string;
  kick: string;
  seed: number;
  form: string;
  swing?: number;
}

function band(o: Tune, take = 0): Song {
  const f = new Form(o.form, o.per),
    per = o.per,
    V = grips(o.verse),
    C = grips(o.chorus),
    HV = harm(o.verse),
    HC = harm(o.chorus),
    beats = f.beats,
    r = new Rand(o.seed + take * 97);
  const g1: Ev[] = [],
    g2: Ev[] = [],
    bs: Ev[] = [],
    dr: Ev[] = [],
    br: Ev[] = [],
    lead: Ev[] = [],
    glk: Ev[] = [],
    pad: Ev[] = [],
    loon: Ev[] = [],
    hum: Ev[] = [];
  const G = (k: string) => (k === 'chorus' || k === 'last' ? C : V),
    H = (k: string) => (k === 'chorus' || k === 'last' ? HC : HV),
    a = tune(o.air, 0, 0.8, o.unit),
    a2 = tune(o.air2, 0, 0.85, o.unit);
  f.each('intro verse chorus solo quiet last end', (t, n, k, i) => {
    const big = k === 'chorus' || k === 'last' || k === 'solo';
    g1.push(...pickg(o.pick, G(k), t, k === 'end' ? n - 1 : n, { v: big ? 0.45 : 0.62, per, unit: 0.5 }));
    if (big) g2.push(...strum(o.strum, G(k), t, n, o.bpm, { v: 0.62, per }));
    else if (k === 'verse' && i > 2) g2.push(...strum(o.strum2, G(k), t, n, o.bpm, { v: 0.45, per }));
    if (k !== 'intro' && k !== 'end')
      bs.push(...bassline(big ? o.bassC : o.bassV, H(k), t, k === 'quiet' ? Math.min(n, 4) : n, 28, 0.8, per));
    if (big || k === 'verse') {
      br.push(...grid(o.brush, D.brush, t, n, big ? 0.75 : 0.55, 0.5));
      dr.push(
        ...grid(o.kick, D.kick, t, n, big ? 0.7 : 0.5, 0.5),
        ...grid(o.snare, big ? D.snare : D.rim, t, n, big ? 0.48 : 0.4, 0.5),
      );
      if (big) br.push(...grid(per === 3 ? 'x.o.o.' : '5454', D.shaker, t, n, 0.5, 0.5));
      for (let b = 7; b < n; b += 8)
        dr.push(...grid(per === 3 ? '..oooo' : '....oxox', D.snare, t + b * per, 1, 0.42, 0.5));
    }
    if (big) dr.push({ t, d: 2, n: D.crash, v: 0.32 });
  });
  const bl = Math.round(a.length ? HV.length * per : 0),
    cl = HC.length * per;
  f.each('verse', (t, n, _k, i) => {
    for (let b = 0; b * bl < n * per; b++) if (i > 1 || b > 0) hum.push(...shift(a, t + b * bl, -12, 0.85));
  });
  f.each('solo', (t, n) => {
    for (let b = 0; b * bl < n * per; b++) lead.push(...shift(a, t + b * bl, 0, 1));
  });
  f.each('chorus last', (t, n, k) => {
    for (let b = 0; b * cl < n * per; b++) {
      lead.push(...shift(a2, t + b * cl));
      if (b % 2 || k === 'last')
        glk.push(
          ...shift(
            a2.filter(e => e.t % 1 < 0.01),
            t + b * cl,
            12,
            0.5,
          ),
        );
    }
    pad.push(...hold(HC, t, n, 52, 74, { count: 3, v: 0.5, per }));
  });
  f.each('intro end quiet', (t, n) => {
    glk.push(
      ...shift(
        a.filter((_, i) => i % 2 === 0 || r.uni() < 0.3),
        t,
        12,
        0.5,
      ).filter(e => e.t < t + n * per - 2),
    );
  });
  loon.push({ t: o.loonAt * per, d: 4, n: o.loonKey, v: 0.75 });
  const last = G('verse')[0][0],
    e = beats - per;
  g1.push(...strum('d', [[last]], e, 1, o.bpm, { v: 0.6, per, unit: per }));
  lead.push({ t: e, d: per * 1.4, n: a2[a2.length - 1].n, v: 0.5, k: 1 });
  bs.push({ t: e, d: per * 1.5, n: bassline('1', HV, 0, 1, 28, 0.7, per)[0].n, v: 0.7 });
  const parts: Part[] = [
    { inst: acoustic(0.15), ev: g1, g: -23, pan: -0.38, rev: 0.12, loose: 6, touch: 0.12, hp: 80 },
    { inst: acoustic(0.15), ev: g2, g: -26, pan: 0.42, rev: 0.12, loose: 7, touch: 0.1, hp: 140 },
    { inst: bassInst, ev: bs, g: -25, loose: 5, touch: 0.08 },
    { inst: () => new Drums('wood'), ev: dr, g: -28, rev: 0.16, loose: 5, touch: 0.12 },
    { inst: () => new Drums('wood'), ev: br, g: -32, rev: 0.12, loose: 6, touch: 0.2 },
    { inst: o.lead, ev: lead, g: -23, pan: 0.12, rev: 0.34, dly: 0.08, loose: 10, touch: 0.08 },
    { inst: () => new Struck('glock'), ev: glk, g: -34, pan: 0.3, rev: 0.4, loose: 6 },
    {
      inst: () => new Synth({ saws: 3, det: 0.09, cut: 1100, a: 0.7, d: 1, s: 0.9, r: 1.1 }),
      ev: clear(pad, lead),
      g: -36,
      rev: 0.4,
      hp: 200,
    },
    {
      inst: () => new Vox(1),
      ev: hum.map((x, i) => ({ ...x, k: i % 4 === 0 ? 0 : i % 3 === 0 ? 1 : 2 })),
      g: -24.5,
      rev: 0.24,
      loose: 10,
      late: 8,
    },
    { inst: () => new Loon(), ev: loon, g: -30, pan: -0.5, rev: 0.9, dly: 0.6 },
  ];
  return {
    title: o.title,
    artist: o.artist,
    bpm: o.bpm,
    beats,
    peak: f.start('chorus'),
    parts,
    swing: o.swing ? { unit: 0.5, amount: o.swing } : undefined,
    plate: [2.1, 4800, 0.022, 1],
    echo: [1, 1.5, 0.35, 2600],
    bus: { comp: [0.42, 1.8], tape: [0.0003, 13500, 1.12], tone: [1.02, 1.08] },
    tail: 4.5,
    tempo: [
      [beats - 6, 1],
      [beats - per, 0.88],
      [beats, 0.8],
    ],
  };
}

export const THIRTYFIVE: ((take?: number) => Song)[] = [
  take =>
    band(
      {
        title: 'The Other Side of the Canoe',
        artist: 'Radiator, Original',
        bpm: 97,
        per: 4,
        seed: 2,
        form: 'intro:4 verse:8 chorus:8 verse:8 chorus:8 solo:8 last:8 end:4',
        verse: 'G | Cadd9 | G/B Am7 | Dsus4 D',
        chorus: 'Em7 | Cadd9 | G | D/F#',
        strum: 'D.DU.UDU',
        strum2: 'D...D.d.',
        pick: '0.3.2.4. 0.3.[25].4.',
        unit: 0.25,
        air: 'D5:6 B4:2 G4:4 A4:2 B4:2 | C5:4 B4:2 A4:2 G4:8 | B4:4 D5:4 E5:4 D5:2 C5:2 | A4:10 -:6',
        air2: 'G5:6 F#5:2 E5:4 D5:4 | E5:4 D5:2 C5:2 E5:4 G5:4 | D5:6 E5:2 D5:4 B4:4 | A4:4 B4:2 C5:2 A4:6 -:2',
        lead: () => new Fiddle(),
        loonAt: 27.5,
        loonKey: 74,
        bassV: '1___1___5___5_1_',
        bassC: '1_____1_5___5_a_',
        brush: 'o.xoo.xo',
        snare: '..x...x.',
        kick: 'X...x...',
      },
      take,
    ),
  take =>
    band(
      {
        title: 'You Could Visit',
        artist: 'Four Professors',
        bpm: 108,
        per: 4,
        seed: 6,
        form: 'intro:4 verse:8 verse:8 chorus:8 quiet:4 solo:8 chorus:8 last:8 end:4',
        verse: 'D | Bm7 | Gmaj7 | A7sus A',
        chorus: 'Gmaj7 | A | Bm7 | G D/F#',
        strum: 'D.DUxUDU',
        strum2: 'D..U..D.',
        pick: '0.2.1.3.0.[23].1.',
        unit: 0.25,
        air: 'F#4:4 A4:4 D5:6 C#5:2 | D5:4 B4:4 F#4:8 | -:2 G4:2 B4:4 A4:4 F#4:4 | E4:6 F#4:2 E4:4 -:4',
        air2: 'B4:6 D5:2 F#5:4 E5:4 | C#5:6 E5:2 A5:8 | B5:4 A5:4 F#5:4 D5:4 | B4:4 D5:4 A4:6 -:2',
        lead: () => new Pluck({ bright: 0.55, t60: 4, pick: 0.13, drive: 1.7, cab: 3600 }, 4),
        loonAt: 29,
        loonKey: 69,
        bassV: '1_____1___5___1_',
        bassC: '1_1_1_1_5_5_3_a_',
        brush: 'x.o.x.o.',
        snare: '..x...x.',
        kick: 'X..x.x..',
      },
      take,
    ),
  take =>
    band(
      {
        title: 'Thirty-Four Point Six',
        artist: 'The Annex Church Basement',
        bpm: 132,
        per: 3,
        seed: 11,
        form: 'intro:8 verse:16 chorus:16 verse:16 solo:16 last:16 end:8',
        verse: 'C | Em | F | C/E | Am | D7 | G | G7',
        chorus: 'F | G | C/E | Am | F | C/E | D7 | G',
        strum: 'D.d.du',
        strum2: 'D.....',
        pick: '0.2.3. 1.[23].2.',
        unit: 0.5,
        air: 'E4:4 G4:2 | B4:4 A4:2 | A4:3 G4:1 F4:2 | E4:6 | C5:4 B4:2 | A4:3 F#4:1 A4:2 | B4:4 A4:1 G4:1 | D4:6',
        air2: 'A4:2 C5:2 F5:2 | D5:4 B4:2 | C5:3 D5:1 E5:2 | C5:4 A4:2 | A4:2 C5:2 F5:2 | E5:4 G5:2 | F#5:3 E5:1 D5:2 | B4:5 -:1',
        lead: () => new Fiddle(),
        loonAt: 53,
        loonKey: 72,
        bassV: '1___________',
        bassC: '1_______5___',
        brush: 'x.o.o.',
        snare: '..o.o.',
        kick: 'X.....',
      },
      take,
    ),
  take =>
    band(
      {
        title: 'The Long One',
        artist: 'Marguerite Knows Them',
        bpm: 74,
        per: 4,
        seed: 19,
        form: 'intro:4 verse:8 chorus:8 quiet:4 verse:8 last:8 end:4',
        verse: 'Em7 | Cadd9 | G | D/F#',
        chorus: 'C | G/B | Am7 | D',
        strum: 'D...d.du',
        strum2: 'd.......',
        pick: '0.3.2.4.3.4.2.3.',
        unit: 0.25,
        air: 'G4:6 F#4:2 E4:8 | G4:6 A4:2 G4:4 E4:4 | D4:6 G4:2 B4:8 | A4:6 G4:2 F#4:8',
        air2: 'E5:6 D5:2 C5:4 G4:4 | D5:6 B4:2 G4:8 | C5:6 E5:2 G5:4 E5:4 | F#5:4 E5:4 D5:8',
        lead: () => new Vox(3, 6),
        loonAt: 21.5,
        loonKey: 71,
        bassV: '1_______________',
        bassC: '1_________5_____',
        brush: 'x...o...',
        snare: '......x.',
        kick: 'X.......',
      },
      take,
    ),
];
