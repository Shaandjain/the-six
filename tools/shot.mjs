#!/usr/bin/env node
/** Headless WebGPU screenshot through the installed Chrome.
 *  node tools/shot.mjs "lab/scene.html?hour=18&dbg=final" out.png [--size 1280x720] [--timeout 90] [--eval "js"] [--clip x,y,w,h] [--quiet]
 *  Several shots in one browser: pass more "url out.png" pairs (much faster than separate runs).
 *  lab/city.html is loaded once for all pictures in a row that differ only in at, up, tilt, cam, fov, hour, doy, weather, wet, dbg, off, ev or frames: a few seconds each instead of 15-30.
 *  Sort the pairs so that the ones with the same city, without, q and show stand together. --fresh loads the page anew
 *  for each picture; --perf and --eval always do. --perf uncaps the frame rate so the GPU clocks up: use it (with
 *  &frames=300) whenever you quote GPU timings; without it they read 3-5x too high. Two calls run at once, further
 *  ones wait for their turn (tools/gpu.mjs), so put all pictures you need into one call. Exit code 1 = page or GPU
 *  error. */
import { gpuBrowser, guard } from './gpu.mjs';
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2),
  opt = {},
  pos = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--'))
    opt[a[i].slice(2)] =
      a[i + 1] === undefined ||
      a[i + 1].startsWith('--') ||
      (['fresh', 'perf', 'quiet', 'log'].includes(a[i].slice(2)) && /[/?.]/.test(a[i + 1]))
        ? '1'
        : a[++i];
  else pos.push(a[i]);

if (pos.length < 2 || pos.length % 2) {
  console.error('usage: shot.mjs <page?params> <out.png> [more pairs] [--size WxH] [--timeout s] [--eval js]');
  process.exit(2);
}

const [W, H] = (opt.size ?? '1280x720').split('x').map(Number),
  timeout = Number(opt.timeout ?? 90) * 1000,
  nap = ms => new Promise(r => setTimeout(r, ms));

const query = u => new URLSearchParams(u.split('?')[1] ?? ''),
  keep = !opt.fresh && !opt.perf && !opt.eval;

/** both addresses are the same page and differ only in parameters that it can change by itself */
const near = (u, v, keys) => {
  const p = query(u),
    q = query(v);
  return (
    u.split('?')[0] === v.split('?')[0] &&
    [...new Set([...p.keys(), ...q.keys()])].every(k => keys.includes(k) || p.get(k) === q.get(k))
  );
};

let bad = false,
  open = null; // open = the page that took the last picture

const b = await gpuBrowser({ size: [W, H], perf: !!opt.perf }).catch(e => {
  console.error(e.message);
  process.exit(3);
});

const shut = async () => {
  const o = open;
  open = null;
  if (o) await Promise.race([o.page.close().catch(() => {}), nap(3000)]);
};

const load = async url => {
  const page = await b.page(),
    seen = new Map(),
    o = (open = { page, seen, url, keys: [], errs: 0, g: null });
  page.on('console', m => {
    const t = m.text(),
      ty = m.type();
    if (ty !== 'error' && ty !== 'warning' && !opt.log && !t.startsWith('[lab]')) return;
    if (/favicon|404 \(Not Found\)$/.test(t) && !opt.log) return;
    const n = seen.get(t) ?? 0;
    seen.set(t, n + 1);
    if (n < 1 && seen.size < 40) console.log(`  ${ty}: ${t.slice(0, 1800)}`);
    if (ty === 'error') bad = true;
  });
  page.on('pageerror', e => {
    bad = true;
    console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 1500));
  });
  page.on('requestfailed', q => console.log('  requestfailed: ' + q.url()));
  o.g = await guard(page, !opt.perf);
  return o;
};

try {
  for (let i = 0; i < pos.length; i += 2) {
    const url = /^https?:/.test(pos[i]) ? pos[i] : `http://localhost:5199/${pos[i].replace(/^\//, '')}`,
      t = Date.now(),
      again = !!open?.keys.length && near(open.url, url, open.keys);
    if (!again) await shut();
    const o = again ? open : await load(url),
      { page, g } = o;
    o.url = url;
    o.seen.clear();
    let hung = false;
    try {
      if (again)
        await g.ask(
          page.evaluate(q => window.__view(q), url.split('?')[1] ?? ''),
          timeout,
        );
      else await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout, polling: 100 });
    } catch (e) {
      bad = true;
      o.keys = [];
      console.log('  TIMEOUT: ' + String(e.message).split('\n')[0]);
      await g
        .ask(
          page.evaluate(() => 1),
          5000,
        )
        .catch(q => {
          hung = true;
          console.log('  HANGS: ' + q.message);
        });
    }
    if (hung) {
      await shut();
      continue;
    }
    const s = await g
        .ask(
          page.evaluate(() => ({
            stats: window.__stats,
            fail: window.__fail,
            err: window.__gpuErrors ?? 0,
            keys: window.__reuse,
          })),
        )
        .catch(() => ({})),
      err = (s.err ?? 0) - o.errs;
    o.errs += err;
    if (opt.eval)
      console.log(
        '  eval: ' +
          JSON.stringify(
            await g.ask(page.evaluate(opt.eval), Math.max(timeout, 180000)).catch(e => 'ERR ' + e.message),
          )?.slice(0, 6000),
      );
    if (s.fail || err) bad = true;
    const out = path.resolve(pos[i + 1]);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const clip = opt.clip?.split(',').map(Number);
    await page.screenshot({
      path: out,
      ...(clip ? { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } } : {}),
    });
    if (!opt.quiet) {
      const gpu = s.stats?.gpu;
      console.log(
        `${s.fail ? 'FAIL ' + s.fail : err ? `GPU ERRORS: ${err}` : 'ok'} ${pos[i]} -> ${pos[i + 1]} ${((Date.now() - t) / 1000).toFixed(1)}s${again ? ' (same page)' : ''}`,
      );
      if (s.stats)
        console.log(
          `  ${s.stats.w}x${s.stats.h}->${s.stats.outW}x${s.stats.outH} draws ${s.stats.drawCalls} tris ${Math.round(s.stats.tris / 1000)}k inst ${s.stats.instances} lights ${s.stats.lights} static ${s.stats.staticMB}MB ${opt.perf ? `FRAME ${s.stats.frameMs}ms (uncapped wall time per frame, the number to quote) ` : ''}cpu ${s.stats.cpuMs.toFixed(2)}ms passes ${s.stats.gpuMs.toFixed(2)}ms {${
            gpu
              ? Object.entries(gpu)
                  .map(([k, v]) => `${k} ${v.toFixed(2)}`)
                  .join(', ')
              : ''
          }}`,
        );
    }
    o.keys = keep && !s.fail && !err ? (s.keys ?? []) : [];
    if (!o.keys.length) await shut();
  }
} finally {
  await shut().catch(() => {});
  await b.close();
}

process.exit(bad ? 1 : 0);
