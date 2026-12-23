/** OFF-PEAK 94.6: machines for driving at night. Sixteenth-note bass, wide saws that breathe with the kick, a gated
 *  snare, one long lead line. */
import { D } from './drums';
import { Drums, Struck, Synth, Vox } from './inst';
import { Form, type Part, type Song } from './song';
import { arp, bassline, clear, comp, grid, hold, prog, shift, tune, type Ev } from './theory';

interface Drive {
  title: string;
  artist: string;
  bpm: number;
  a: string;
  b: string;
  bass: string;
  bassB: string;
  arp: number[];
  lead: string;
  leadB: string;
  kick: string;
  plan?: string;
}

function drive(o: Drive): Song {
  const f = new Form(o.plan ?? 'intro:8 verse:8 verse:8 chorus:16 verse:8 chorus:8 bridge:8 solo:8 chorus:8 out:8'),
    A = prog(o.a),
    B = prog(o.b),
    beats = f.beats,
    dr: Ev[] = [],
    top: Ev[] = [],
    bs: Ev[] = [],
    ar: Ev[] = [],
    pad: Ev[] = [],
    lead: Ev[] = [],
    bell: Ev[] = [],
    stab: Ev[] = [],
    vox: Ev[] = [],
    l = tune(o.lead, 0, 0.82, 0.5),
    lb = tune(o.leadB, 0, 0.88, 0.5),
    la = A.length * 4,
    lbn = B.length * 4;
  const Q = (k: string) => (k === 'chorus' || k === 'solo' ? B : A),
    fill = (t: number, big: boolean) => {
      dr.push(...grid(big ? '........x.x.xxxx' : '............x.xx', D.snare, t, 1, 0.5));
      if (big)
        [D.tom3, D.tom3, D.tom2, D.tom2, D.tom1, D.tom1].forEach((n, i) =>
          dr.push({ t: t + 2 + [0, 0.25, 0.75, 1, 1.5, 1.75][i], d: 0.4, n, v: 0.75 }),
        );
    };
  f.each('verse chorus solo out', (t, n, k, i) => {
    dr.push(...grid(k === 'chorus' || k === 'solo' ? 'X...X...X...X...' : o.kick, D.kick, t, n, 0.92));
    if (k !== 'out') dr.push(...grid('....X.......X...', D.snare, t, n, 0.78));
    if (k === 'chorus' || k === 'solo') dr.push(...grid('....x.......x...', D.clap, t, n, 0.55));
    if (k !== 'verse' || i > 1) top.push(...grid('..x...x...x...x.', D.open, t, n, k === 'chorus' ? 0.6 : 0.4));
    top.push(...grid('6.4.6.4.6.4.6.45', D.hat, t, n, 0.7));
    if (k === 'chorus') top.push(...grid('x.6.x.6.x.6.x.6.', D.tamb, t, n, 0.45));
    for (let b = 7; b < n; b += 8) fill(t + b * 4, k !== 'verse' || i > 1);
    if (k !== 'verse') top.push({ t, d: 4, n: D.crash, v: 0.6 });
  });
  f.each('intro verse chorus bridge solo out', (t, n, k, i) => {
    const P = Q(k);
    if (k !== 'intro' && k !== 'bridge') bs.push(...bassline(P === B ? o.bassB : o.bass, P, t, n, 28, 0.85));
    if (k === 'bridge') bs.push(...bassline('1_______________', P, t, n, 28, 0.7));
    ar.push(...arp(o.arp, P, t, n, k === 'chorus' ? 60 : 57, { v: k === 'verse' ? 0.5 : 0.62, len: 0.7, span: 10 }));
    if (k !== 'intro' || n > 4)
      pad.push(
        ...hold(P, k === 'intro' ? t + 16 : t, k === 'intro' ? n - 4 : n, 52, 76, {
          count: 5,
          v: k === 'chorus' ? 0.85 : 0.6,
        }),
      );
    if (k === 'verse' && i > 1) for (let q = 0; q < n * 4; q += la) lead.push(...shift(l, t + q));
    if (k === 'chorus') {
      for (let q = 0; q < n * 4; q += lbn) {
        lead.push(...shift(lb, t + q));
        if (q % (2 * lbn) || i > 4)
          bell.push(
            ...shift(
              lb.filter(e => e.d > 0.7),
              t + q,
              12,
              0.5,
            ),
          );
      }
      stab.push(...comp('x__x__x_...x__x_', P, t, n, 57, 78, { count: 4, v: 0.55 }));
    }
    if (k === 'solo')
      for (let q = 0; q < n * 4; q += lbn)
        for (const [j, e] of lb.entries()) {
          // the chorus line again, an octave down at first, with runs into the long notes
          const dn = e.t < lbn / 2 ? -12 : 0,
            long = e.d > 1.2;
          lead.push({ ...e, t: t + q + e.t, n: e.n + dn, k: j % 3 === 1 ? 1 : 0, d: long ? e.d - 0.75 : e.d });
          if (long && lb[j + 1]) {
            const to = lb[j + 1].n + dn,
              sc = B.flatMap(b => b.flatMap(c => c.q.map(x => (c.root + x) % 12))),
              up = to >= e.n + dn ? 1 : -1;
            let m = to;
            for (let i = 3; i > 0; i--) {
              do m -= up;
              while (!sc.includes(((m % 12) + 12) % 12));
              lead.push({
                t: t + q + e.t + e.d - 0.75 + (i === 3 ? 0 : i === 2 ? 0.25 : 0.5),
                d: 0.24,
                n: m,
                v: 0.62,
                k: 1,
              });
            }
          }
        }
    if (k === 'bridge') {
      for (const m of hold(P, t, n, 57, 76, { count: 3, v: 0.7 })) vox.push({ ...m, k: 0 });
      bell.push(
        ...shift(
          l.filter(e => e.d > 0.4),
          t,
          12,
          0.6,
        ),
      );
    }
    if (k === 'out') bell.push(...shift(l, t, 12, 0.5));
  });
  const c1 = f.start('chorus'),
    br = f.start('bridge'),
    so = f.start('solo'),
    ou = f.start('out'),
    open: [number, number][] = [
      [0, 380],
      [f.start('verse'), 1500],
      [c1 - 4, 2600],
      [c1, 5200],
      [c1 + 64, 5200],
      [c1 + 64.5, 2200],
      [f.start('chorus', 1), 5600],
      [br, 900],
      [so - 1, 3600],
      [so, 6000],
      [ou, 5000],
      [beats, 350],
    ];
  const parts: Part[] = [
    { inst: () => new Drums('neon'), ev: dr, g: -19.5, key: true, rev: 0.12, touch: 0.05 },
    { inst: () => new Drums('neon'), ev: top, g: -28, rev: 0.05, touch: 0.12, loose: 1.5 },
    {
      inst: () =>
        new Synth({
          saws: 2,
          det: 0.07,
          sub: 0.7,
          cut: 420,
          env: 3.4,
          res: 1.5,
          a: 0.002,
          d: 0.14,
          s: 0.4,
          r: 0.04,
          fd: 0.085,
          mono: true,
        }),
      ev: bs,
      g: -21.5,
      duck: 0.45,
    },
    {
      inst: () =>
        new Synth(
          {
            saws: 2,
            det: 0.05,
            pulse: true,
            cut: 900,
            env: 2.6,
            res: 1.8,
            a: 0.002,
            d: 0.16,
            s: 0.15,
            r: 0.12,
            fd: 0.1,
          },
          8,
        ),
      ev: ar,
      g: -28,
      cut: open,
      pan: -0.15,
      dly: 0.45,
      rev: 0.15,
      duck: 0.35,
      hp: 160,
    },
    {
      inst: () => new Synth({ saws: 5, det: 0.17, cut: 1300, env: 0.6, a: 0.25, d: 1.4, s: 0.85, r: 0.8, fd: 1.2 }, 12),
      ev: clear(pad, [...lead, ...bell]),
      g: -25,
      cut: open.map(([b, h]) => [b, h * 0.8]),
      rev: 0.3,
      duck: 0.65,
      hp: 130,
    },
    {
      inst: () =>
        new Synth({
          saws: 3,
          det: 0.09,
          cut: 1700,
          env: 1.3,
          res: 1.3,
          a: 0.012,
          d: 0.5,
          s: 0.75,
          r: 0.22,
          vib: 0.24,
          glide: 0.045,
          mono: true,
        }),
      ev: lead,
      g: -22.5,
      pan: 0.05,
      rev: 0.3,
      dly: 0.34,
      late: 4,
    },
    { inst: () => new Struck('glock'), ev: bell, g: -33, pan: 0.3, rev: 0.45, dly: 0.3 },
    {
      inst: () => new Synth({ saws: 3, det: 0.12, cut: 2200, env: 0.8, a: 0.003, d: 0.25, s: 0.3, r: 0.12 }),
      ev: clear(stab, lead),
      g: -30,
      pan: 0.25,
      duck: 0.5,
      rev: 0.2,
      hp: 250,
    },
    { inst: () => new Vox(4, 6), ev: clear(vox, bell), g: -27, rev: 0.6, duck: 0.2 },
  ];
  return {
    title: o.title,
    artist: o.artist,
    bpm: o.bpm,
    beats,
    peak: f.start('chorus'),
    parts,
    plate: [2.7, 5200, 0.03, 1.15],
    echo: [0.75, 0.75, 0.46, 3400],
    bus: { comp: [0.33, 2.6], tape: [0.00025, 14500, 1.2], tone: [1.08, 1.12] },
    tail: 4,
  };
}

export const OFFPEAK: ((take?: number) => Song)[] = [
  () =>
    drive({
      title: 'Gardiner, Ten Past Three',
      artist: 'Amber Signal',
      bpm: 100,
      a: 'F#m9 | Dmaj9 | Amaj7 | E6',
      b: 'Dmaj9 | E | F#m9 | C#m7',
      kick: 'X.......x.x.....',
      bass: '1.1.8.1.1.1.8.7. 1.1.8.1.1.1.5.a.',
      bassB: '1.181.181.181.18',
      arp: [0, 2, 4, 6, 5, 4, 2, 4, 1, 3, 5, 7, 6, 5, 3, 5],
      lead: 'C#5:3 E5:1 F#5:4 | E5:3 C#5:1 A4:4 | B4:3 C#5:1 E5:2 C#5:2 | B4:6 -:2',
      leadB:
        'A5:3 F#5:1 E5:4 | G#5:3 E5:1 B4:4 | A5:3 G#5:1 F#5:2 C#5:2 | E5:6 F#5:2 | A5:3 F#5:1 E5:4 | G#5:3 A5:1 B5:4 | C#6:4 A5:2 F#5:2 | G#5:6 -:2',
    }),
  () =>
    drive({
      title: 'Amber All the Way',
      artist: 'Elevated',
      bpm: 106,
      a: 'Dm9 | Bbmaj9 | Gm9 | A7sus4 A7',
      b: 'Bbmaj9 | C | Dm9 | Fmaj7 C/E',
      kick: 'X.....x.x.......',
      bass: '1..1..1.1..1..5. 1..1..1.1..1.5a.',
      bassB: '1.1.1.1.1.1.5.a.',
      arp: [0, 3, 5, 3, 6, 5, 3, 5, 0, 3, 6, 3, 7, 6, 5, 3],
      lead: 'A4:2 D5:2 F5:3 E5:1 | D5:4 C5:2 A4:2 | Bb4:2 D5:2 G5:3 F5:1 | E5:4 C#5:4',
      leadB:
        'D5:3 F5:1 A5:4 | G5:3 E5:1 C5:4 | F5:3 E5:1 D5:2 A4:2 | C5:4 G4:4 | D5:3 F5:1 A5:4 | C6:3 A5:1 G5:4 | F5:2 G5:2 A5:2 C6:2 | A5:4 G5:4',
    }),
  () =>
    drive({
      title: 'Fog Signal, Outer Harbour',
      artist: 'Leslie Spit Sound System',
      bpm: 96,
      plan: 'intro:8 verse:8 verse:8 chorus:16 bridge:8 solo:8 chorus:8 out:8',
      a: 'Cm9 | Abmaj9 | Ebmaj9 | Bb9sus',
      b: 'Abmaj9 | Bb | Cm9 | Gm7',
      kick: 'X.........x.....',
      bass: '1___..1_1___..5_ 1___..1_1_..7_a_',
      bassB: '1.1.8.1.1.1.8.5.',
      arp: [0, 4, 2, 5, 3, 6, 4, 7, 5, 6, 4, 5, 3, 4, 2, 3],
      lead: 'G4:3 C5:1 D5:4 | Eb5:3 D5:1 C5:4 | Bb4:2 D5:2 G5:4 | F5:4 Eb5:2 C5:2',
      leadB:
        'Eb5:3 C5:1 G5:4 | F5:3 D5:1 Bb4:4 | Eb5:2 D5:2 C5:2 G4:2 | Bb4:4 D5:4 | Eb5:3 C5:1 G5:4 | F5:3 G5:1 Bb5:4 | C6:3 Bb5:1 G5:2 Eb5:2 | D5:6 -:2',
    }),
  () =>
    drive({
      title: 'Service Road',
      artist: 'Third Exit',
      bpm: 108,
      a: 'Em9 | Em9 | Cmaj9 | D6',
      b: 'Cmaj9 | D | Em9 | Bm7',
      kick: 'X...X...X...X...',
      bass: '1.11.11.1.11.187 1.11.11.1.11.1a.',
      bassB: '1.11.18.1.11.18.',
      arp: [0, 1, 3, 4, 6, 4, 3, 1, 2, 3, 5, 7, 5, 3, 2, 1],
      lead: 'B4:3 E5:1 G5:4 | F#5:3 D5:1 B4:4 | E5:2 D5:2 C5:2 G4:2 | A4:4 B4:4',
      leadB:
        'G5:3 E5:1 D5:4 | F#5:3 D5:1 A4:4 | G5:3 F#5:1 E5:2 B4:2 | D5:4 F#5:4 | G5:3 E5:1 B5:4 | A5:3 F#5:1 D5:4 | E5:2 F#5:2 G5:2 B5:2 | A5:4 F#5:4',
    }),
];
