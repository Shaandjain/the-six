#!/usr/bin/env node
/** Drives the real game in headless Chrome, writes down everything the game tells the audio thread, and renders that
 *  drive to WAV with the same mixer in Node.
 *  node tools/audio/record.mjs <name> "at=-12,415,0&bot=-12,60;182,51&speed=18" [<name> "<query>" ...]      -> .cache/audio/clips/<name>.rec.json, .wav
 *         [--seconds 40] [--eval "js before each drive" or a file with it] [--radio] [--solo "exhaust echo"] [--full]
 *  node tools/audio/record.mjs <name> ...                 renders old recordings again
 *  Pictures do not matter here, so everything that only draws is left out unless --full is given. Several drives in one
 *  call share one turn at the GPU. */
import fs from 'node:fs';
import { Loud } from './loud.mjs';
import { writeWav } from './wav.mjs';

const a = process.argv.slice(2),
  opt = {},
  drives = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[i + 1] === undefined || a[i + 1].startsWith('--') ? '1' : a[++i];
  else if (a[i].includes('=')) drives.at(-1).query = a[i];
  else drives.push({ name: a[i] });

const dir = '.cache/audio/clips',
  seconds = Number(opt.seconds ?? 40),
  fresh = drives.filter(d => d.query);

fs.mkdirSync(dir, { recursive: true });

if (fresh.length) {
  const { gpuBrowser } = await import('../gpu.mjs'),
    b = await gpuBrowser({ size: [640, 400] }); // waits for its turn at the GPU
  setTimeout(
    () => {
      console.log('gave up: the pages did not finish in time');
      process.exit(3);
    },
    fresh.length * (seconds + 120) * 1000,
  ).unref();
  const without = opt.full
      ? ''
      : '&without=materials,sky,gi,reflections,post,city/facades,city/kit,landmarks,vegetation,fx,car',
    say = (
      t => m =>
        console.log(`[${((Date.now() - t) / 1000).toFixed(0)} s] ${m}`)
    )(Date.now());
  try {
    for (const { name, query } of fresh) {
      const page = await b.page(),
        seen = new Set();
      page.on('console', m => {
        const t = m.text();
        if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t) && seen.size < 12) {
          seen.add(t);
          console.log('  ' + m.type() + ': ' + t.slice(0, 300));
        }
      });
      page.on('pageerror', e => console.log('  pageerror: ' + e.message.slice(0, 400)));
      await page.goto(`http://localhost:5199/index.html?drive=1&q=low&${query}${without}`, {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 110000, polling: 200 });
      say(
        `${name}: ${await page.evaluate(() => window.__fail ?? 'ready')}, audio: ${await page.evaluate(() => window.__ctx.audio.name)}`,
      );
      if (opt.eval) await page.evaluate(fs.existsSync(opt.eval) ? fs.readFileSync(opt.eval, 'utf8') : opt.eval);
      await page.evaluate(async () => {
        const { audio } = window.__ctx,
          h = audio.host,
          { SOUND_IDS } = await import('/src/audio/catalogue.ts');
        await audio.resume();
        const s = h.send.bind(h),
          rec = (window.__rec = []),
          t0 = performance.now(),
          cut = v => +v.toPrecision(6);
        window.__ids = SOUND_IDS;
        h.send = (m, mv) => {
          if (!m.radio)
            rec.push({
              t: (performance.now() - t0) / 1000,
              f: m.frame && Array.from(m.frame, cut),
              o: m.ops && Array.from(m.ops, v => (v === v ? cut(v) : null)),
              c: m.cmds?.filter(c => c.t !== 'talk'),
            });
          s(m, mv);
        };
        h.send({ ops: undefined });
        audio.director.wake();
        const u = audio.update.bind(audio),
          c = (window.__cost = { n: 0, sum: 0, top: [] });
        audio.update = (a, b) => {
          const t = performance.now();
          u(a, b);
          const d = performance.now() - t;
          c.n++;
          c.sum += d;
          if (d > 2) c.top.push([d, (t - t0) / 1000]);
        };
      });
      await page.waitForTimeout(seconds * 1000);
      const out = await page.evaluate(() => {
        const { audio: A, player: P } = window.__ctx,
          c = window.__cost;
        return {
          ids: window.__ids,
          rec: window.__rec,
          line: `running ${A.host.running} ${A.host.problem} meter ${JSON.stringify(A.host.meter)} at ${P.pos.map(v => v.toFixed(0)).join(',')} station ${A.station}, main thread ${(c.sum / c.n).toFixed(3)} ms per picture, over 2 ms: ${
            c.top
              .sort((a, b) => b[0] - a[0])
              .slice(0, 6)
              .map(q => `${q[0].toFixed(1)} at ${q[1].toFixed(1)} s`)
              .join(', ') || 'none'
          }`,
        };
      });
      fs.writeFileSync(`${dir}/${name}.rec.json`, JSON.stringify({ ids: out.ids, rec: out.rec }));
      say(`${out.line}, ${out.rec.length} messages`);
      await page.close();
    }
  } finally {
    await b.close();
  }
}

await import('./hook.mjs');

const { Mixer } = await import('../../src/audio/dsp/mixer.ts'),
  { SOUND_IDS } = await import('../../src/audio/catalogue.ts'),
  { renderTalk } = await import('../../src/audio/dsp/babble.ts'),
  { BANK } = await import('../../src/audio/dsp/nature.ts'),
  { F, OP_SIZE } = await import('../../src/audio/dsp/protocol.ts');

BANK.talk = renderTalk();

const music = opt.radio && (await import('../../src/audio/radio/house.ts')).HOUSE[0],
  Player = opt.radio && (await import('../../src/audio/radio/song.ts')).Player;

for (const { name } of drives) {
  const { ids, rec } = JSON.parse(fs.readFileSync(`${dir}/${name}.rec.json`, 'utf8')),
    m = new Mixer(),
    end = Math.min(rec.at(-1).t, seconds),
    N = Math.floor((end * 48000) / 128),
    L = new Float32Array(N * 128),
    R = new Float32Array(N * 128),
    l = new Loud(),
    tally = {};
  let k = 0,
    low = 1,
    most = 0,
    sum = 0,
    bad = 0,
    feed = null;
  if (opt.solo) m.solo = opt.solo;
  if (music) {
    const p = new Player(music()),
      x = new Float32Array(4096),
      y = new Float32Array(4096);
    p.seek(48000 * 30, 0.1);
    feed = () => {
      while (m.radio.fill < 24000) {
        for (let o = 0; o < 4096; o += 128) p.block(x.subarray(o, o + 128), y.subarray(o, o + 128));
        m.radio.push(x.slice(), y.slice());
      }
    };
  }
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    const t = (i * 128) / 48000;
    for (; k < rec.length && rec[k].t <= t; k++) {
      const q = rec[k];
      for (const c of q.c ?? []) {
        m.cmd(c);
        tally['!' + c.t] = (tally['!' + c.t] ?? 0) + 1;
      }
      if (q.o) {
        const o = Float32Array.from(q.o, v => v ?? NaN);
        for (let j = 0; j < o.length; j += OP_SIZE) {
          const id = ids[o[j + 2]];
          o[j + 2] = SOUND_IDS.indexOf(id);
          if (o[j] === 1) tally[id] = (tally[id] ?? 0) + 1;
        }
        m.ops(o);
      }
      if (q.f) m.frame(Float32Array.from(q.f));
    }
    feed?.();
    m.process(L.subarray(i * 128, i * 128 + 128), R.subarray(i * 128, i * 128 + 128));
    if (m.lim.gain < low) low = m.lim.gain;
    if (i % 37 === 0) {
      const v = m.meter().voices;
      most = Math.max(most, v);
      sum += v;
    }
  }
  const ms = performance.now() - t0;
  for (const v of L) if (!(Math.abs(v) < 2)) bad++;
  l.push(L, R);
  writeWav(`${dir}/${name}.wav`, [L, R]);
  fs.writeFileSync(`${dir}/${name}.json`, JSON.stringify(rec.filter(q => q.f).map(q => [q.t, q.f[F.rpm]])));
  console.log(
    `${name}: ${end.toFixed(1)} s, ${(rec.length / end).toFixed(0)} pictures/s, ${l.lufs.toFixed(1)} LUFS, loudest 400 ms ${l.max.toFixed(1)}, peak ${(20 * Math.log10(l.peak)).toFixed(1)} dB, limiter down to ${low.toFixed(2)}, voices mean ${(sum / (N / 37)).toFixed(1)} most ${most}, cost ${((ms / end) * 0.1).toFixed(2)} % of one core here, broken samples ${bad}`,
  );
  console.log(
    '  started: ' +
      Object.entries(tally)
        .sort((x, y) => y[1] - x[1])
        .map(q => q.join(' '))
        .join(', '),
  );
}
