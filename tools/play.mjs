#!/usr/bin/env node
/** Automated playtest in headless Chrome: the bot drives a route through the real game, this prints frame-time
 *  statistics and everything that went wrong.
 *  node tools/play.mjs "at=-12,415,0" "bot=-12,60;182,51;182,430" [--seconds 60] [--every 5] [--out .cache/shots/play] [--size 1512x982] [--speed 18] [--q high] [--extra "hour=18&weather=rain"] [--perf]
 *  [--dpr 2] device pixels per point: without it the picture is far smaller than on a Retina screen, and so is the time
 *  it takes. [--set '{"renderScale":0.5}'] settings, as src/game/settings.ts names them. Pictures every --every
 *  seconds, log.json next to them. Exit code 1 when the car fell through the world, got NaN, or the page threw. "hitch
 *  100 ms, main thread 3.1" was the machine or the GPU; "long-frame" names the functions that held the main thread for
 *  more than 50 ms. */
import { gpuBrowser, guard } from './gpu.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const a = process.argv.slice(2),
  opt = {},
  q = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[i + 1] === undefined || a[i + 1].startsWith('--') ? '1' : a[++i];
  else q.push(a[i]);

const [W, H] = (opt.size ?? '1512x982').split('x').map(Number),
  out = path.resolve(opt.out ?? '.cache/shots/play'),
  seconds = Number(opt.seconds ?? 45),
  every = Number(opt.every ?? 5);

// --origin http://localhost:5200 tests the built game of tools/start.mjs
const origin = opt.origin ?? 'http://localhost:5199';
let bad = false;
fs.mkdirSync(out, { recursive: true });

const b = await gpuBrowser({ size: [W, H], perf: !!opt.perf, origin, dpr: Number(opt.dpr ?? 1) }).catch(e => {
  console.error(e.message);
  process.exit(3);
});

try {
  const page = await b.page(),
    seen = new Map();
  page.on('console', m => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const t = m.text(),
      n = seen.get(t) ?? 0;
    seen.set(t, n + 1);
    if (!n && seen.size < 30) console.log(`  ${m.type()}: ${t.slice(0, 900)}`);
    if (m.type() === 'error' && !/404/.test(t)) bad = true;
  });
  page.on('pageerror', e => {
    bad = true;
    console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 1200));
  });
  page.on('response', r => {
    if (r.status() >= 400) console.log(`  missing: ${r.status()} ${new URL(r.url()).pathname}`);
  });
  if (opt.set) await page.addInitScript(s => localStorage.setItem('the-six.settings.v2', s), opt.set);
  const g = await guard(page, !opt.perf),
    t0 = Date.now();
  await page.goto(
    `${origin}/index.html?drive=1&${q.join('&')}&q=${opt.q ?? 'high'}&speed=${opt.speed ?? 18}${opt.extra ? '&' + opt.extra : ''}`,
    { waitUntil: 'domcontentloaded' },
  );
  try {
    await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 120000, polling: 200 });
  } catch (e) {
    await g.ask(
      page.evaluate(() => 1),
      5000,
    );
    throw e;
  }
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const fail = await page.evaluate(() => window.__fail);
  if (fail) {
    console.log('FAIL ' + fail);
    bad = true;
  } else
    console.log(
      'drawn at ' +
        (await page.evaluate(() => {
          const s = window.__stats;
          return s && `${s.w}x${s.h}, shown at ${s.outW}x${s.outH}`;
        })),
    );
  const t1 = Date.now();
  let k = 0;
  while (!fail && (Date.now() - t1) / 1000 < seconds) {
    await page.waitForTimeout(every * 1000);
    await page.evaluate(() => {
      window.__posing = performance.now() + 1e4;
    });
    await page.screenshot({ path: path.join(out, `f${String(k++).padStart(2, '0')}.png`) });
    await page.evaluate(() => {
      window.__posing = performance.now() + 250;
    });
    if (await g.ask(page.evaluate(() => window.__bot?.done))) break;
  }
  const log = await g.ask(page.evaluate(() => window.__bot));
  if (log?.t.length) {
    fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify(log));
    const up = (x, y) => x - y,
      R = log.real.slice(30).sort(up),
      C = (log.cpu ?? []).slice(30).sort(up),
      pc = (p, A = R) => A[Math.min(A.length - 1, Math.floor(A.length * p))]?.toFixed(1),
      S = log.speed,
      by = {};
    for (const e of log.events) (by[e.kind] ??= []).push(e);
    if (log.km < 0.05) {
      bad = true;
      console.log('  the car did not move: no route, no ground, or no engine');
    }
    console.log(
      `drove ${log.km.toFixed(2)} km in ${log.t.at(-1).toFixed(0)} s, legs ${log.leg}, top ${(Math.max(...S) * 3.6).toFixed(0)} km/h, mean ${((S.reduce((x, y) => x + y, 0) / S.length) * 3.6).toFixed(0)} km/h`,
    );
    console.log(
      `frame ms p50 ${pc(0.5)} p95 ${pc(0.95)} p99 ${pc(0.99)} max ${pc(1)}  main thread p50 ${pc(0.5, C)} p95 ${pc(0.95, C)} p99 ${pc(0.99, C)} max ${pc(1, C)}  gpu span ~${log.gpu.at(-1)} ms  frames ${log.t.length}`,
    );
    for (const [kind, l] of Object.entries(by)) {
      console.log(
        `  ${kind} x${l.length}: ` +
          l
            .slice(0, 6)
            .map(e => `t=${e.t} @${e.pos.join(',')} ${e.note}`)
            .join(' | '),
      );
      if (kind === 'nan' || kind === 'fell-through') bad = true;
    }
  } else {
    console.log('bot recorded nothing');
    bad = true;
  }
  console.log(`pictures: ${path.relative(root, out)} (${k})`);
} finally {
  await b.close();
}

process.exit(bad ? 1 : 0);
