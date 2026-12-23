/** Renders the music of the radio to WAV and checks it: loudness, structure, clashes between tune and harmony.
 *  node tools/audio/radio.mjs - --levels house      measures parts and songs again after a change of notes or instruments and writes src/audio/radio/mix.ts
 *  node tools/audio/radio.mjs <out dir> [station[.song] ...] [--from beat] [--sec n] [--roll]      e.g. .cache/audio/tmp house.0 jazz
 */
import './hook.mjs';
import fs from 'node:fs';
import { writeWav } from './wav.mjs';

const { Loud } = await import('./loud.mjs'),
  S = await import('../../src/audio/radio/song.ts'),
  args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i < 0 ? d : args.splice(i, 2)[1];
  },
  flag = k => {
    const i = args.indexOf('--' + k);
    if (i < 0) return false;
    args.splice(i, 1);
    return true;
  };

const from = Number(opt('from', 0)),
  sec = Number(opt('sec', 1e9)),
  roll = flag('roll'),
  stems = flag('stems'),
  levels = flag('levels'),
  [out, ...want] = args,
  books = {
    house: 'HOUSE',
    basement: 'BASEMENT',
    thirtyfive: 'THIRTYFIVE',
    jazz: 'JAZZ',
    offpeak: 'OFFPEAK',
    title: 'TITLE',
    jingles: 'TESTS',
  };

for (const [file, name] of Object.entries(books)) {
  if (want.length && !want.some(w => w.split('.')[0] === file)) continue;
  if (!fs.existsSync(new URL(`../../src/audio/radio/${file}.ts`, import.meta.url))) continue;
  const list = (await import(`../../src/audio/radio/${file}.ts`))[name];
  for (let i = 0; i < list.length; i++) {
    if (want.length && !want.includes(file) && !want.includes(`${file}.${i}`)) continue;
    const song = list[i](),
      id = `${file}_${i}`;
    if (roll) {
      fs.writeFileSync(
        `${out}/${id}.json`,
        JSON.stringify({
          title: song.title,
          bpm: song.bpm,
          beats: song.beats,
          parts: song.parts.map(p => ({ i: p.inst().constructor.name, ev: p.ev.map(e => [e.t, e.d, e.n, e.v]) })),
        }),
      );
      console.log(id, song.title, S.seconds(song).toFixed(1) + ' s');
      continue;
    }
    if (levels) {
      // first every part before its fader, then the whole with those faders
      const { MIX } = await import('../../src/audio/radio/mix.ts'),
        x = new Float32Array(128),
        y = new Float32Array(128),
        t = performance.now();
      const key = song.key ?? song.title;
      MIX[key] = [0, song.parts.map(() => 0)];
      let p = new S.Player(song);
      const ls = song.parts.map(() => new Loud());
      p.probe = (k, L, R) => ls[k].push(L, R);
      while (!p.done) p.block(x, y);
      MIX[key][1] = ls.map(l => (l.lufs < -60 ? -20 : Math.round(l.lufs * 10) / 10));
      p = new S.Player(song);
      p.hand = false;
      let all = new Loud();
      while (!p.done) {
        p.block(x, y);
        all.push(x, y);
      }
      const first = all.lufs;
      MIX[key][0] = Math.round((-16 - first) * 10) / 10;
      p = new S.Player(song);
      all = new Loud();
      while (!p.done) {
        p.block(x, y);
        all.push(x, y);
      }
      const f = new URL('../../src/audio/radio/mix.ts', import.meta.url),
        head = fs.readFileSync(f, 'utf8').split('\n')[0],
        now = Object.fromEntries(
          [...fs.readFileSync(f, 'utf8').matchAll(/^  (".*?"): (\[.*\]),$/gm)].map(m => [
            JSON.parse(m[1]),
            JSON.parse(m[2]),
          ]),
        );
      now[key] = MIX[key];
      fs.writeFileSync(
        f,
        `${head}\nexport const MIX: Record<string, [number, number[]]> = {\n${Object.entries(now)
          .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
          .join('\n')}\n}\n`,
      );
      console.log(
        id,
        key.padEnd(30),
        'mix',
        first.toFixed(1),
        '->',
        all.lufs.toFixed(1),
        'LUFS, loudest 400 ms',
        all.max.toFixed(1),
        'peak',
        (20 * Math.log10(all.peak)).toFixed(1),
        'dB, parts',
        MIX[key][1].join(' '),
        `(${((performance.now() - t) / 1000).toFixed(0)} s)`,
      );
      continue;
    }
    const only = stems ? song.parts.map((_, k) => k) : [-1];
    for (const st of only) {
      const sg = st < 0 ? song : { ...song, parts: song.parts.map((p, k) => (k === st ? p : { ...p, g: -120 })) },
        p = new S.Player(sg);
      if (from) p.seek(Math.round(((from * 60) / song.bpm) * 48000));
      const n = Math.ceil(Math.min(p.length - p.at, sec * 48000) / 128),
        L = new Float32Array(n * 128),
        R = new Float32Array(n * 128),
        t = performance.now();
      for (let k = 0; k < n; k++) p.block(L.subarray(k * 128, k * 128 + 128), R.subarray(k * 128, k * 128 + 128));
      const c = performance.now() - t;
      writeWav(`${out}/${id}${st < 0 ? '' : '_' + st}.wav`, [L, R]);
      console.log(
        id + (st < 0 ? '' : '.' + st),
        song.title.padEnd(34),
        ((n * 128) / 48000).toFixed(1) + ' s',
        ((n * 128) / 48 / c).toFixed(1) + 'x real time',
      );
    }
  }
}
