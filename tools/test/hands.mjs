#!/usr/bin/env node
/** Plays the real game the way a person does: keys and clicks only, one step per line of a text file, with a picture
 *  and the state of the game wherever asked.
 *  node tools/test/hands.mjs <steps file> <folder for pictures> [--origin http://localhost:5200] [--dpr 2] [--size 1512x982]
 *  steps: goto <query> | ready | until <ms> <js expression> | key Enter | down w | up w | hold w 3000 | click
 *  <selector> | wait <ms> | shot <name> | state | js <expression> | pace <name> Ready-made lists:
 *  tools/test/first_minute.txt, tools/test/hdr_sound.txt.
 *  pace prints the frame times since the last pace. Exit code 1 when the page threw, a file was missing or an until
 *  never came true. */
import fs from 'node:fs';
import { gpuBrowser, guard } from '../gpu.mjs';

const a = process.argv.slice(2),
  opt = {},
  q = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else q.push(a[i]);

const [file, out] = q,
  origin = opt.origin ?? 'http://localhost:5199',
  steps = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map(s => s.trim())
    .filter(s => s && !s.startsWith('#'));

fs.mkdirSync(out, { recursive: true });

const b = await gpuBrowser({
    size: (opt.size ?? '1512x982').split('x').map(Number),
    minutes: 8,
    origin,
    dpr: Number(opt.dpr ?? 1),
  }).catch(e => {
    console.log(e.message);
    process.exit(3);
  }),
  t0 = Date.now(),
  at = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6);

let bad = 0;

try {
  const p = await b.page(),
    g = await guard(p, true),
    seen = new Map();
  p.on('console', m => {
    const t = m.text(),
      n = seen.get(t) ?? 0;
    seen.set(t, n + 1);
    if (!/error|warning/.test(m.type()) || n || seen.size > 60 || /404/.test(t)) return;
    if (m.type() === 'error') bad = 1;
    console.log(`${at()}   ${m.type()}: ${t.slice(0, 700)}`);
  });
  p.on('pageerror', e => {
    bad = 1;
    console.log(`${at()}   pageerror: ${(e.stack ?? e.message).slice(0, 900)}`);
  });
  p.on('response', r => {
    if (r.status() >= 400) {
      bad = 1;
      console.log(`${at()}   missing: ${r.status()} ${new URL(r.url()).pathname}`);
    }
  });
  await p.addInitScript(() => {
    const T = (window.__pace = []);
    let l = 0;
    const f = t => {
      if (l && !(performance.now() < (window.__posing ?? 0))) T.push(t - l);
      l = t;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const state = () =>
    g.ask(
      p.evaluate(() => {
        const c = window.__ctx,
          text = document.querySelector('.six')?.innerText?.replace(/\s+/g, ' ').slice(0, 420);
        if (!c?.player) return { text };
        const M = c.missions,
          P = c.player,
          r = v => Math.round(v * 10) / 10;
        return {
          mode: c.mode,
          fail: window.__fail,
          pos: P.pos.map(r),
          kmh: Math.round(P.speed * 3.6),
          hour: r(c.r.env.hour),
          wx: c.weather.name,
          cam: c.camera.mode,
          mission: M.active?.id,
          left: M.run && Math.round(M.run.left),
          focus: document.activeElement?.textContent?.slice(0, 30),
          text,
        };
      }),
    );
  for (const s of steps) {
    const [k, ...r] = s.split(' '),
      v = r.join(' ');
    try {
      if (k === 'goto') await p.goto(`${origin}/${v}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      else if (k === 'ready') {
        await p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 120000, polling: 200 });
        console.log(`${at()} ready`);
      } else if (k === 'until') {
        const x = r.slice(1).join(' ');
        try {
          await p.waitForFunction(x, null, { timeout: +r[0], polling: 100 });
          console.log(`${at()} yes: ${x}`);
        } catch {
          bad = 1;
          console.log(`${at()} NEVER: ${x}`);
        }
      } else if (k === 'key') await p.keyboard.press(v, { delay: 60 });
      else if (k === 'down') await p.keyboard.down(v);
      else if (k === 'up') await p.keyboard.up(v);
      else if (k === 'hold') {
        await p.keyboard.down(r[0]);
        await p.waitForTimeout(+r[1]);
        await p.keyboard.up(r[0]);
      } else if (k === 'click') await p.click(v, { timeout: 4000 });
      else if (k === 'wait') await p.waitForTimeout(+v);
      else if (k === 'js') console.log(`${at()} js ${JSON.stringify(await g.ask(p.evaluate(v)))?.slice(0, 2500)}`);
      else if (k === 'state') console.log(`${at()} ${JSON.stringify(await state())}`);
      else if (k === 'pace')
        console.log(
          `${at()} pace ${v}: ` +
            (await p.evaluate(() => {
              const T = window.__pace.splice(0).sort((x, y) => x - y),
                n = T.length,
                c = q => T[Math.min(n - 1, Math.floor(n * q))]?.toFixed(1),
                s = window.__stats;
              return (
                `${n} frames, ${((1000 * n) / T.reduce((x, y) => x + y, 0)).toFixed(1)} per second, ms p50 ${c(0.5)} p95 ${c(0.95)} p99 ${c(0.99)} max ${c(1)}` +
                (s ? `, drawn at ${s.w}x${s.h}, shown at ${s.outW}x${s.outH}` : '')
              );
            })),
        );
      else if (k === 'shot') {
        await p.evaluate(() => {
          window.__posing = performance.now() + 1e4;
        });
        await g.ask(p.screenshot({ path: `${out}/${v}.png`, timeout: 40000 }), 40000);
        await p.evaluate(() => {
          window.__posing = performance.now() + 250;
        });
        console.log(`${at()} [${v}] ${JSON.stringify(await state())}`);
      } else console.log('unknown step ' + s);
    } catch (e) {
      bad = 1;
      console.log(`${at()} step "${s}" failed: ${String(e.message).split('\n')[0]}`);
    }
  }
  for (const [t, n] of seen) if (n > 1 && /error|fail/i.test(t)) console.log(`  x${n} ${t.slice(0, 160)}`);
} finally {
  await b.close();
}

process.exit(bad);
