#!/usr/bin/env node
/** Pictures of the interface: the lab (no WebGPU) or, with --gpu, the real game played by hand.
 *  node tools/ui/shoot.mjs outdir [--size 1512x982,1280x720] [--dpr 1] [--patience seconds] [--gpu 1] [--minutes 60] "name|screen=pause&bg=snow|Press ArrowDown; click .row; wait 300; js 1+1" ...
 *  --from tools/ui/lab.txt takes the list from a file, one per line; --only map,pause picks from it. --minutes = how
 *  long to wait for other GPU jobs to end. The middle part is the query of lab/ui.html, or a page of its own when it
 *  contains ".html". Steps run once the page is ready: Press <key>, hold <key> <ms>, click <css>, type <text>, move x
 *  y, drag x y x y, wait <ms>, shot <name>, js <expr>, pad <button 0-16> [ms], stick <axis 0-3> <value> [ms] (an
 *  invented standard gamepad). */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { gpuBrowser, guard } from '../gpu.mjs';

const a = process.argv.slice(2),
  opt = {},
  pos = [];

for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[++i]) : pos.push(a[i]);

const [dir, ...args] = pos,
  sizes = (opt.size ?? '1512x982').split(',').map(s => s.split('x').map(Number)),
  gpu = !!opt.gpu,
  slow = Number(opt.patience ?? (gpu ? 150 : 30)) * 1000;

const list = opt.from
    ? fs
        .readFileSync(opt.from, 'utf8')
        .split('\n')
        .filter(l => l.trim() && !l.startsWith('#'))
    : [],
  only = opt.only?.split(',');

const specs = [...args, ...list.filter(l => !only || only.includes(l.split('|')[0]))];
fs.mkdirSync(dir, { recursive: true });
let bad = 0;

const lab = gpu
  ? null
  : await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--force-color-profile=srgb', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
    });

/** the gamepad does not exist: a fake one, pressed and let go */
const pad = async (p, kind, i, v, ms) => {
  await p.evaluate(() => {
    if (window.__pad) return;
    const button = () => ({ pressed: false, touched: false, value: 0 });
    window.__pad = {
      id: 'lab',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, button),
    };
    navigator.getGamepads = () => [window.__pad];
  });
  const set = on =>
    p.evaluate(
      ([kind, i, v, on]) => {
        if (kind === 'stick') {
          window.__pad.axes[i] = on ? v : 0;
          return;
        }
        const b = window.__pad.buttons[i];
        b.pressed = b.touched = on;
        b.value = +on;
      },
      [kind, i, v, on],
    );
  await set(true);
  await p.waitForTimeout(ms);
  await set(false);
  await p.waitForTimeout(70);
};

const soon = f => Promise.race([f, new Promise(r => setTimeout(r, 8000))]);

for (const [w, h] of sizes) {
  // one turn in the line for everything
  const real = gpu ? await gpuBrowser({ size: [w, h], minutes: Number(opt.minutes ?? 60) }) : null;
  for (const spec of specs) {
    const [name, q = '', steps = ''] = spec.split('|'),
      url = /\.html/.test(q) ? q : 'lab/ui.html?' + q,
      file = n => `${dir}/${n}${sizes.length > 1 ? '_' + w : ''}.png`,
      seen = new Set();
    const c = real
        ? null
        : await lab.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt.dpr ?? 1) }),
      p = real ? await real.page() : await c.newPage(),
      g = await guard(p, gpu);
    const fault = t => {
      if (seen.has(t)) return;
      seen.add(t);
      bad = 1;
      console.log('  ' + t.slice(0, 900));
    };
    p.on('pageerror', e => fault('pageerror ' + (e.stack ?? e.message)));
    p.on('console', m => {
      const t = m.text();
      if (m.type() === 'error' && !/404/.test(t)) fault('error ' + t);
      else if (t.startsWith('[lab]')) console.log('  ' + t.slice(0, 1500));
    });
    p.on('download', async d => {
      const f = `${dir}/${d.suggestedFilename()}`;
      await d.saveAs(f);
      console.log('  saved ' + f);
    });
    const shot = async n => {
      await g.ask(p.screenshot({ path: file(n), timeout: slow }), slow);
      console.log(file(n));
    };
    try {
      await p.goto('http://localhost:5199/' + url, { waitUntil: 'domcontentloaded', timeout: slow });
      await g.ask(
        p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: slow * 2, polling: 200 }),
        slow,
      );
      for (const s of steps
        .split(';')
        .map(x => x.trim())
        .filter(Boolean)) {
        const [k, ...r] = s.split(' '),
          v = r.join(' ');
        if (k === 'Press') await p.keyboard.press(v);
        else if (k === 'hold') {
          await p.keyboard.down(r[0]);
          await p.waitForTimeout(+r[1]);
          await p.keyboard.up(r[0]);
        } else if (k === 'click') await p.click(v, { timeout: 4000 });
        else if (k === 'type') await p.keyboard.type(v);
        else if (k === 'move') await p.mouse.move(+r[0], +r[1]);
        else if (k === 'drag') {
          await p.mouse.move(+r[0], +r[1]);
          await p.mouse.down();
          await p.mouse.move(+r[2], +r[3], { steps: 8 });
          await p.mouse.up();
        } else if (k === 'pad') await pad(p, k, +r[0], 1, +r[1] || 90);
        else if (k === 'stick') await pad(p, k, +r[0], +r[1], +r[2] || 90);
        else if (k === 'wait') await p.waitForTimeout(+v);
        else if (k === 'shot') await shot(v);
        else if (k === 'js') console.log('  js: ' + JSON.stringify(await g.ask(p.evaluate(v)))?.slice(0, 3000));
        else throw new Error('unknown step ' + k);
      }
      const f = await g.ask(p.evaluate(() => window.__fail));
      if (f) fault('FAIL ' + f);
      await shot(name);
    } catch (e) {
      bad = 1;
      console.log(`  ${name}: ${String(e.message).split('\n')[0]}`);
    }
    await soon(real ? p.close() : c.close());
  }
  await real?.close();
}

await lab?.close();
process.exit(bad);
