#!/usr/bin/env node
/** What the driving display costs per frame, in the lab with a simulated drive: time inside hud.update, and what the
 *  browser spends on style, layout and paint because of it.
 *  node tools/ui/cost.mjs [--seconds 10] [--size 1512x982] [--dpr 2] "name|query of lab/ui.html" ... */
import { chromium } from 'playwright-core';

const a = process.argv.slice(2),
  opt = {},
  specs = [];

for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[++i]) : specs.push(a[i]);

const [w, h] = (opt.size ?? '1512x982').split('x').map(Number),
  sec = Number(opt.seconds ?? 10);

const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});

for (const spec of specs) {
  const [name, q = ''] = spec.split('|'),
    c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt.dpr ?? 2) }),
    p = await c.newPage(),
    cdp = await c.newCDPSession(p);
  await p.goto('http://localhost:5199/lab/ui.html?' + q, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 30000 });
  await cdp.send('Performance.enable');
  await p.evaluate(() => {
    const H = window.__ctx.hud,
      f = H.update;
    window.__cost = [];
    H.update = (d, r) => {
      const t = performance.now();
      f.call(H, d, r);
      window.__cost.push(performance.now() - t);
    };
  });
  const read = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    window.__cost.length = 0;
  });
  const A = await read();
  await p.waitForTimeout(sec * 1000);
  const B = await read(),
    t = await p.evaluate(() => window.__cost),
    n = t.length;
  t.sort((x, y) => x - y);
  const per = k => (((B[k] - A[k]) * 1000) / n).toFixed(3),
    cnt = k => ((B[k] - A[k]) / n).toFixed(2);
  console.log(
    `${name.padEnd(14)} ${n} frames  update mean ${(t.reduce((x, y) => x + y, 0) / n).toFixed(3)} ms, median ${t[n >> 1].toFixed(3)}, p95 ${t[Math.floor(n * 0.95)].toFixed(3)}, max ${t[n - 1].toFixed(2)}   style ${per('RecalcStyleDuration')} ms (${cnt('RecalcStyleCount')}/frame)  layout ${per('LayoutDuration')} ms (${cnt('LayoutCount')}/frame)`,
  );
  await c.close();
}

await b.close();
