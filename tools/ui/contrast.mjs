#!/usr/bin/env node
/** Contrast of every piece of text as it really appears: one picture with the words, one with the words made
 *  transparent, then the WCAG ratio at the pixels that changed most.
 *  node tools/ui/contrast.mjs [--min 4.5] [--size 1512x982] [--from tools/ui/lab.txt [--only map1,win1]] "name|query of lab/ui.html|steps as in shoot.mjs (Press, move, wait, js)" ...
 *  Prints the worst text of each picture and every text below the limit; exit code 1 when there is one. */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const a = process.argv.slice(2),
  opt = {},
  specs = [];

for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[++i]) : specs.push(a[i]);
const only = opt.only?.split(',');

if (opt.from)
  specs.push(
    ...fs
      .readFileSync(opt.from, 'utf8')
      .split('\n')
      .filter(l => l.trim() && !l.startsWith('#') && (!only || only.includes(l.split('|')[0]))),
  );

const [w, h] = (opt.size ?? '1512x982').split('x').map(Number),
  min = Number(opt.min ?? 4.5);

let bad = 0;

const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--force-color-profile=srgb', '--mute-audio'],
});

for (const spec of specs) {
  const [name, q = '', steps = ''] = spec.split('|'),
    c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }),
    p = await c.newPage();
  await p.goto('http://localhost:5199/lab/ui.html?' + q, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 30000 });
  for (const s of steps
    .split(';')
    .map(x => x.trim())
    .filter(Boolean)) {
    const [k, ...r] = s.split(' '),
      v = r.join(' ');
    if (k === 'Press') await p.keyboard.press(v);
    else if (k === 'move') await p.mouse.move(+r[0], +r[1]);
    else if (k === 'wait') await p.waitForTimeout(+v);
    else if (k === 'js') await p.evaluate(v);
  }
  // everything stands still between the two pictures
  await p.evaluate(() => {
    window.__hold = true;
    for (const x of document.getAnimations()) x.pause();
  });
  const words = await p.evaluate(() => {
    const out = [],
      walk = document.createTreeWalker(document.querySelector('.six'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.data.trim(),
        e = n.parentElement;
      if (!t || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const q = r.getBoundingClientRect();
      if (q.width < 2 || q.right < 0 || q.bottom < 0 || q.x > innerWidth || q.y > innerHeight) continue;
      const k = [];
      for (let x = e; x && !x.classList.contains('six') && k.length < 3; x = x.parentElement)
        k.unshift(x.classList[0] ?? x.tagName.toLowerCase());
      out.push({
        t: t.slice(0, 40),
        k: k.join('>'),
        box: [q.x, q.y, q.width, q.height],
        px: parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom ?? 1),
      });
    }
    return out;
  });
  const on = (await p.screenshot()).toString('base64');
  await p.addStyleTag({
    content:
      '.six, .six * { color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important; caret-color: transparent }',
  });
  const off = (await p.screenshot()).toString('base64');
  const list = await p.evaluate(
    async ([on, off, words]) => {
      const load = async s => {
          const m = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()),
            c = new OffscreenCanvas(m.width, m.height),
            g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(m, 0, 0);
          return g;
        },
        A = await load(on),
        B = await load(off);
      const lin = v => {
          v /= 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        },
        L = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]),
        out = [];
      for (const o of words) {
        const [x, y, w, h] = o.box.map(v => v * 2),
          X = Math.max(0, Math.floor(x)),
          Y = Math.max(0, Math.floor(y)),
          W = Math.min(A.canvas.width - X, Math.ceil(w)),
          H = Math.min(A.canvas.height - Y, Math.ceil(h));
        if (W < 2 || H < 2) continue;
        const a = A.getImageData(X, Y, W, H).data,
          b = B.getImageData(X, Y, W, H).data,
          diff = [];
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          if (d > 24) diff.push([d, i]);
        }
        if (diff.length < 12) continue;
        diff.sort((p, q) => q[0] - p[0]);
        // full strokes only: the soft edges of letters are always between the two colours. The worst twentieth of them
        // decides
        const r = diff
          .slice(0, Math.max(8, diff.length >> 2))
          .map(([, i]) => {
            const p = L(a, i),
              q = L(b, i);
            return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
          })
          .sort((p, q) => p - q);
        out.push({ ...o, ratio: r[Math.floor(r.length * 0.05)] });
      }
      return out.sort((a, b) => a.ratio - b.ratio);
    },
    [on, off, words],
  );
  const low = list.filter(o => o.ratio < min),
    show = o => `${o.ratio.toFixed(1)}  ${o.px.toFixed(0)}px  ${o.k}  "${o.t}"`;
  bad ||= low.length > 0 ? 1 : 0;
  console.log(
    `${name.padEnd(16)} ${String(list.length).padStart(3)} texts, smallest ${Math.min(...list.map(o => o.px)).toFixed(1)}px, worst ${list[0] ? show(list[0]) : '-'}`,
  );
  for (const o of low.slice(1, 12)) console.log('                 ' + show(o));
  await c.close();
}

await b.close();
process.exit(bad);
