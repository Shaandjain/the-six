/** What a station plays between songs: its own ident, and on THE ONES a report on traffic and weather that says
 *  everything in notes. Traffic: how freely the tones run is how freely the cars run. Weather: the instrument is the
 *  sky, the last chord is the temperature. */
import { Rand, clamp } from '../dsp/util';
import { D } from './drums';
import { Drums, Ep, Loon, Low, Organ, Pluck, Struck, Synth, Vox } from './inst';
import type { Part, Song } from './song';
import { arp, chord, grid, prog, tune, voicing, type Ev } from './theory';

/** the state of the city as the newsroom sees it */
export interface World {
  /** 0 empty roads .. 1 standing still */
  traffic: number;
  rain: number;
  snow: number;
  fog: number;
  cloud: number;
  /** degrees C */
  temp: number;
  hour: number;
}

export const FINE: World = { traffic: 0.4, rain: 0, snow: 0, fog: 0, cloud: 0.2, temp: 18, hour: 12 };

const brass = () =>
    new Synth(
      { saws: 3, det: 0.09, sub: 0.3, cut: 1100, env: 2.2, res: 0.9, a: 0.012, d: 0.22, s: 0.55, r: 0.16, fd: 0.2 },
      8,
    ),
  mk = (title: string, bpm: number, beats: number, parts: Part[], more: Partial<Song> = {}): Song => ({
    title,
    artist: '',
    bpm,
    beats,
    parts,
    tail: 1.6,
    plate: [1.7, 4800, 0.02, 1],
    bus: { comp: [0.35, 2.4], tape: [0.0002, 14000, 1.15] },
    ...more,
  });

const chd = (s: string, t: number, d: number, v: number, lo = 55, hi = 79, count = 4): Ev[] =>
  voicing(chord(s), null, lo, hi, count).map((n, i) => ({ t: t + i * 0.01, d, n, v }));

/** the three-note motif of the city, E B A, as a news sting */
export const sting = (): Song =>
  mk('News sting', 120, 5, [
    {
      inst: brass,
      ev: [
        ...tune('E5:2 B4:2 A4:4 -:2 B4:1 B4:1 E5:6', 0, 0.9),
        ...chd('A6', 1, 0.9, 0.5),
        ...chd('B9sus', 2.4, 0.5, 0.45),
        ...chd('Eadd9', 3, 1.6, 0.6),
      ],
      g: -20,
      rev: 0.3,
    },
    { inst: () => new Struck('glock'), ev: tune('E6:2 B5:2 A5:4 -:2 B5:1 B5:1 E6:6', 0, 0.7), g: -29, rev: 0.4 },
    {
      inst: () => new Drums('club'),
      ev: [
        { t: 0, d: 0.4, n: D.tom1, v: 0.9 },
        { t: 0.5, d: 0.4, n: D.tom2, v: 0.8 },
        { t: 1, d: 0.4, n: D.tom3, v: 0.9 },
        ...grid('........x.xxX...', D.snare, 0, 1, 0.5),
        { t: 3, d: 1, n: D.crash, v: 0.7 },
        { t: 3, d: 1, n: D.kick, v: 1 },
      ],
      g: -23,
      rev: 0.2,
    },
    {
      inst: () => new Low(0.8, 1.3),
      ev: [
        { t: 0, d: 0.9, n: 40, v: 0.9 },
        { t: 1, d: 1.2, n: 33, v: 0.9 },
        { t: 3, d: 1.6, n: 28, v: 0.9 },
      ],
      g: -24,
    },
  ]);

export function report(w: World, r = new Rand(Math.round(w.hour * 60))): Song {
  const pulse: Ev[] = [],
    road: Ev[] = [],
    sky: Ev[] = [],
    horn: Ev[] = [],
    end: Ev[] = [],
    bass: Ev[] = [],
    T0 = 2,
    tr = clamp(w.traffic);
  // a ticker runs under everything, and gets impatient when the road is full
  for (let i = 0; i < 60; i++)
    pulse.push({
      t: i * 0.25 + 0,
      d: 0.12,
      n: i % 8 === 0 ? 76 : i % 4 === 0 ? 71 : 64,
      v: 0.35 + (i % 4 === 0 ? 0.3 : 0) + 0.05 * r.uni(),
    });
  // traffic, eight beats: free roads run up two octaves without a pause, full ones shuffle on the same few notes
  const lad = [64, 66, 68, 71, 73, 76, 78, 80, 83, 85, 88],
    gap = 0.25 + tr * 0.6;
  let t = T0,
    i = 0,
    k = 0;
  while (t < T0 + 7.4) {
    const free = tr < 0.35,
      stuck = tr > 0.72;
    road.push({
      t,
      d: Math.min(gap * 0.8, 0.7),
      n: free
        ? lad[k % 22 < 11 ? k % 11 : 10 - (k % 11)]
        : stuck
          ? lad[[2, 2, 1, 2, 2, 2, 1, 0][i % 8]]
          : lad[[0, 2, 3, 5, 4, 3, 5, 6, 4, 2][i % 10]],
      v: 0.8 - 0.25 * r.uni(),
    });
    t += gap * (stuck && i % 4 === 3 ? 2 : 1);
    i++;
    k++;
  }
  if (tr > 0.6)
    horn.push(
      ...[0, 0.45].map(x => ({ t: T0 + 5.5 + x, d: 0.3, n: 61, v: 0.6 })),
      ...[0, 0.45].map(x => ({ t: T0 + 5.5 + x, d: 0.3, n: 65, v: 0.55 })),
    );
  bass.push(...[0, 4].map(x => ({ t: T0 + x, d: 2.5, n: x ? 33 : 28, v: 0.7 })));
  // weather, six beats
  const T1 = T0 + 8.5,
    P =
      w.snow > 0.2
        ? [95, 90, 93, 88, 85, 88]
        : w.rain > 0.15
          ? [83, 80, 85, 78, 76, 80, 73, 76, 71, 73, 68, 71]
          : w.fog > 0.4
            ? [64, 63]
            : w.cloud > 0.6
              ? [71, 73, 78, 76]
              : [76, 80, 83, 87, 88, 92],
    st = 6 / P.length;
  P.forEach((n, j) =>
    sky.push({
      t: T1 + j * st + (w.rain > 0.15 ? 0.2 * r.uni() : 0),
      d: w.fog > 0.4 ? 2.8 : st * 1.5,
      n,
      v: 0.55 + 0.3 * r.uni(),
    }),
  );
  // the temperature: warm days end low and rich, cold ones high and bare
  const T2 = T1 + 6.5,
    c =
      w.temp > 22
        ? chd('E69', T2, 3, 0.7, 52, 72, 5)
        : w.temp > 8
          ? chd('Eadd9', T2, 3, 0.65, 56, 78)
          : w.temp > -4
            ? chd('Esus2', T2, 3, 0.6, 64, 84, 3)
            : [76, 83, 90].map(n => ({ t: T2, d: 3, n, v: 0.55 }));
  end.push(...c, ...tune('E5:1 B4:1 A4:2', T2 - 1, 0.7));
  bass.push({ t: T2, d: 3, n: 28, v: 0.7 });
  const skyI = () =>
    w.snow > 0.2
      ? new Struck('glock')
      : w.rain > 0.15
        ? new Struck('marimba')
        : w.fog > 0.4
          ? new Vox(4, 4)
          : w.cloud > 0.6
            ? new Ep(0.6, 0.4)
            : new Struck('vibes');
  const kind = w.snow > 0.2 ? 'snow' : w.rain > 0.15 ? 'rain' : w.fog > 0.4 ? 'fog' : w.cloud > 0.6 ? 'cloud' : 'clear';
  return mk(
    'Traffic and weather',
    120,
    T2 + 2.5,
    [
      {
        inst: () => new Pluck({ bright: 0.5, t60: 0.5, pick: 0.3, width: 0.2 }),
        ev: pulse.filter(e => e.t < T2 - 1),
        g: -31,
        rev: 0.12,
      },
      {
        inst: () => new Synth({ saws: 1, pulse: true, cut: 1500, env: 1.2, a: 0.003, d: 0.14, s: 0.2, r: 0.08 }),
        ev: road,
        g: -24,
        rev: 0.2,
        dly: 0.2,
      },
      {
        inst: () => new Synth({ saws: 2, det: 0.05, cut: 2400, a: 0.02, d: 0.1, s: 0.9, r: 0.04 }),
        ev: horn,
        g: -30,
        rev: 0.25,
        pan: 0.4,
      },
      { inst: skyI, ev: sky, g: -24, rev: 0.45, dly: 0.25 },
      { inst: () => new Ep(1, 0.2), ev: end, g: -23, rev: 0.35 },
      { inst: () => new Low(1.4, 1.2), ev: bass, g: -25 },
    ],
    { key: 'Report, ' + kind },
  );
}

/** idents, in the order of the stations */
export const IDENT: (() => Song)[] = [
  sting,
  () =>
    mk(
      'Drive safe, take a coat',
      104,
      7,
      [
        {
          inst: () =>
            new Synth({ saws: 2, det: 0.05, pulse: true, cut: 1400, env: 2.4, a: 0.002, d: 0.16, s: 0.15, r: 0.15 }, 8),
          ev: arp([0, 2, 4, 5, 6, 7, 8, 9], prog('F#m9'), 0, 1, 57, { v: 0.7 }),
          g: -23,
          dly: 0.5,
          rev: 0.3,
        },
        {
          inst: () => new Synth({ saws: 5, det: 0.18, cut: 1600, env: 0.8, a: 0.02, d: 1.6, s: 0.6, r: 1.6 }, 10),
          ev: chd('Dmaj9', 4, 2.6, 0.7, 54, 80, 5),
          g: -21,
          rev: 0.5,
        },
        {
          inst: () => new Drums('neon'),
          ev: [
            ...grid('........x.x.xxxx', D.tom2, 0, 1, 0.6),
            { t: 4, d: 1, n: D.snare, v: 1 },
            { t: 4, d: 1, n: D.crash, v: 0.7 },
          ],
          g: -23,
          rev: 0.4,
        },
        { inst: () => new Low(1.8, 1.4), ev: [{ t: 4, d: 2.6, n: 26, v: 0.9 }], g: -24 },
      ],
      { plate: [3, 5000, 0.03, 1.1] },
    ),
  () =>
    mk(
      'Under the kitchen',
      70,
      4.5,
      [
        {
          inst: () => new Low(1.6, 1.8, 1.6),
          ev: [
            { t: 0, d: 1.4, n: 38, v: 0.9 },
            { t: 1.5, d: 2.4, n: 26, v: 0.95, k: 1 },
          ],
          g: -21,
        },
        {
          inst: () => new Vox(3, 6),
          ev: [
            ...chd('Ebm9', 0, 1.4, 0.7, 53, 72, 3).map(e => ({ ...e, k: 2 })),
            ...chd('Bbm9', 1.5, 2.2, 0.75, 53, 72, 3).map(e => ({ ...e, k: 1 })),
          ],
          g: -23,
          rev: 0.5,
        },
        {
          inst: () => new Drums('cellar'),
          ev: [
            { t: 1, d: 0.3, n: D.snap, v: 0.8 },
            { t: 1.5, d: 0.3, n: D.kick, v: 0.9 },
            { t: 2.5, d: 0.3, n: D.snap, v: 0.7 },
          ],
          g: -24,
          rev: 0.5,
        },
      ],
      { plate: [3.2, 2400, 0.03, 1] },
    ),
  () =>
    mk(
      'Quietly, it is us',
      92,
      5,
      [
        {
          inst: () => new Pluck({ bright: 0.7, t60: 4, pick: 0.17, body: 0.3, width: 0.3 }, 16),
          ev: [55, 62, 67, 71, 74].map((n, i) => ({
            t: i * 0.25,
            d: 4,
            n: n + (i > 2 ? 12 : 0),
            v: 0.6,
            k: i > 2 ? 2 : 0,
          })),
          g: -22,
          rev: 0.4,
        },
        { inst: () => new Loon(), ev: [{ t: 1.6, d: 3, n: 74, v: 0.8 }], g: -25, rev: 0.9, dly: 0.5, pan: -0.3 },
      ],
      { plate: [3, 4200, 0.03, 1] },
    ),
  () =>
    mk(
      'It is always next year',
      126,
      7,
      [
        {
          inst: () => new Organ([8, 8, 8, 6, 0, 4, 0, 0, 3], 0.6, 1.5),
          ev: [
            { t: 0, d: 0.1, n: -1, v: 1, k: 1 },
            ...tune('G4:1 A4:1 C5:1 D5:1 E5:2 C5:2 A4:2 F#4:2 G4:2 B4:2', 0, 0.8),
            ...chd('C6', 4, 0.6, 0.6, 55, 76),
            ...chd('G13', 5, 0.4, 0.55, 53, 74),
            ...chd('C69', 5.5, 1.4, 0.65, 55, 79),
          ],
          g: -20,
          rev: 0.7,
          dly: 0.3,
        },
        {
          inst: () => new Drums('wood'),
          ev: [
            { t: 4, d: 0.4, n: D.kick, v: 0.8 },
            { t: 5, d: 0.4, n: D.snare, v: 0.5 },
            { t: 5.5, d: 1, n: D.crash, v: 0.5 },
            { t: 5.5, d: 1, n: D.kick, v: 0.8 },
          ],
          g: -25,
          rev: 0.4,
        },
      ],
      {
        plate: [1.8, 3200, 0.06, 0.7],
        bus: { comp: [0.3, 2.6], tape: [0.0002, 8000, 1.35], tone: [0.9, 1.1, 120, 4600], mono: 0.85 },
      },
    ),
];

/** a rush-hour song is coming: roll, motif at double speed, hit */
export const rush = (): Song =>
  mk('Rush hour', 126, 8.4, [
    {
      inst: brass,
      ev: [
        ...tune('E5:1 B4:1 A4:2 E5:1 B4:1 A4:2 E5:1 B4:1 A4:1 B4:1 E5:1 F#5:1 G#5:1 B5:1', 0, 0.8),
        ...tune('E5:1 B4:1 A4:2 E5:1 B4:1 A4:2 E5:1 F#5:1 G#5:1 A5:1 B5:4', 4, 0.9),
        ...chd('A6', 4, 0.8, 0.5),
        ...chd('B9sus', 6, 0.8, 0.5),
        ...chd('E69', 7, 1.2, 0.7),
      ],
      g: -20,
      rev: 0.25,
    },
    {
      inst: () => new Drums('club'),
      ev: [
        ...Array.from({ length: 28 }, (_, i) => ({ t: i * 0.25, d: 0.2, n: D.snare, v: 0.2 + 0.6 * (i / 28) })),
        ...grid('x...x...x...x...', D.kick, 4, 1, 0.9).filter(e => e.t < 7),
        { t: 7, d: 1, n: D.crash, v: 0.9 },
        { t: 7, d: 1, n: D.kick, v: 1 },
      ],
      g: -21,
      rev: 0.2,
    },
    {
      inst: () => new Synth({ saws: 2, sub: 0.6, cut: 500, env: 2.5, a: 0.003, d: 0.12, s: 0.4, r: 0.05, mono: true }),
      ev: [
        ...grid('x.x.x.x.x.x.x.x.', 28, 0, 1, 0.8),
        ...grid('x.x.x.x.x.x.x...', 33, 4, 1, 0.9).filter(e => e.t < 6),
        ...grid('x.x.', 35, 6, 1, 0.9),
        { t: 7, d: 1, n: 28, v: 1 },
      ],
      g: -23,
    },
  ]);

/** for the test renders */
export const TESTS = [
  ...IDENT,
  () => report({ ...FINE, traffic: 0.1, temp: 26 }),
  () => report({ ...FINE, traffic: 0.9, rain: 0.8, temp: 6 }),
  () => report({ ...FINE, traffic: 0.5, snow: 0.8, temp: -9 }),
  () => report({ ...FINE, traffic: 0.5, fog: 0.8, temp: 3 }),
  () => report({ ...FINE, traffic: 0.7, cloud: 0.9, temp: 12 }),
  rush,
];
