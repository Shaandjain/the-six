#!/usr/bin/env node
/** What the picture costs, pass by pass, in the real game on a Retina-sized canvas.
 *  node tools/test/passes.mjs "at=-12,415,0&hour=15" "at=-23,358,0&hour=21&weather=rain" [--size 1512x982] [--dpr 2] [--set '{"renderScale":0.5}'] [--q high] [--top 24]
 *  Prints GPU milliseconds per pass (median of 90 frames), the span from the first pass to the last, and how even the
 *  frames came. */
import { gpuBrowser } from '../gpu.mjs';

const a = process.argv.slice(2),
  opt = {},
  places = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else places.push(a[i]);

const [w, h] = (opt.size ?? '1512x982').split('x').map(Number),
  b = await gpuBrowser({ size: [w, h], dpr: Number(opt.dpr ?? 2) });

let bad = false;

try {
  for (const place of places) {
    const p = await b.page();
    p.on('console', m => {
      if (m.type() === 'error') {
        bad = true;
        console.log('  error: ' + m.text().slice(0, 300));
      }
    });
    if (opt.set) await p.addInitScript(s => localStorage.setItem('the-six.settings.v2', s), opt.set);
    await p.goto(`http://localhost:5199/index.html?drive=1&q=${opt.q ?? 'high'}&${place}`, {
      waitUntil: 'domcontentloaded',
    });
    await p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 120000, polling: 200 });
    await p.waitForTimeout(2500);
    const r = await p.evaluate(
      () =>
        new Promise(done => {
          const r = window.__ctx.r,
            all = {},
            real = [];
          let last = 0,
            n = 0;
          const step = t => {
            if (last) real.push(t - last);
            last = t;
            for (const [k, v] of Object.entries(r.prof.ms)) (all[k] ??= []).push(v);
            if (++n < 90) requestAnimationFrame(step);
            else done({ all, real, size: [r.targets.w, r.targets.h, r.outW, r.outH], stats: { ...r.stats } });
          };
          requestAnimationFrame(step);
        }),
    );
    const mid = l => [...l].sort((x, y) => x - y)[l.length >> 1],
      rows = Object.entries(r.all)
        .map(([k, l]) => [k, mid(l)])
        .sort((x, y) => y[1] - x[1]);
    console.log(
      `${place}: drawn at ${r.size[0]}x${r.size[1]}, shown at ${r.size[2]}x${r.size[3]}, ${((1000 * r.real.length) / r.real.reduce((x, y) => x + y, 0)).toFixed(1)} fps`,
    );
    console.log(
      '  ' +
        rows
          .slice(0, Number(opt.top ?? 24))
          .map(([k, v]) => `${k} ${v.toFixed(2)}`)
          .join('  '),
    );
    console.log('  ' + JSON.stringify(r.stats).slice(0, 500));
    await p.close();
  }
} finally {
  await b.close();
}

process.exit(bad ? 1 : 0);
