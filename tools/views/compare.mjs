#!/usr/bin/env node
/** Real photos of Toronto against our render: same spot, same lens, same date and hour.
 *  node tools/views/compare.mjs [ids or tags ...]     bay-king-north | night | king-west+dusk (both tags) | nothing = every view
 *                                                       drive = the twelve test viewpoints in driving lanes | reserve = fourteen more, only when asked for
 *      --page index.html      the game (default) | lab/views.html, lab/city.html = city without traffic and people | lab/town.html = grey massing
 *      --out <dir>            default .cache/shots/views/compare
 *      --size 1280            long side of the render; --scale 1 internal resolution (default: what the game uses); --q high
 *      --set "hour=17&weather=wet&doy=60"   render another hour, day or weather than the photo's
 *      --url "without=gi,props&city=test"   more page parameters
 *      --empty                no traffic, no people         --run 6      seconds the city lives before it is frozen for the picture
 *      --ev game              keep the game's own exposure (default: matched to the photo, the difference is printed)
 *      --still 90             frames to settle              --list       only print the views
 *  Writes <id>.jpg (photo, render, half and half, table), <id>_render.jpg, index.jpg and stats.json, prints one line
 *  per view and the average per surface. At most two GPU jobs run at the same time (tools/gpu.mjs); this one lets
 *  others in after every 12 views. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT as root, gpuBrowser } from '../gpu.mjs';

const HOST = 'http://localhost:5199/';

const a = process.argv.slice(2),
  opt = {},
  want = [],
  FLAGS = new Set(['empty', 'list']);

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) {
    const k = a[i].slice(2);
    opt[k] = FLAGS.has(k) ? '1' : a[++i];
  } else want.push(a[i]);

const all = JSON.parse(fs.readFileSync(path.join(root, 'data/views.json'), 'utf8'));

const hit = (v, w) => w.split('+').every(t => v.id === t || v.tags.includes(t)),
  views = all.filter(v => (want.length ? want.some(w => hit(v, w)) : opt.list || !v.tags.includes('reserve')));

for (const w of want) if (!all.some(v => hit(v, w))) console.error(`no view or tag "${w}"`);

if (opt.list || !views.length) {
  for (const v of views.length ? views : all) console.log(`${v.id.padEnd(30)} ${v.title} (${v.tags.join(', ')})`);
  process.exit(views.length ? 0 : 2);
}

const page = (opt.page ?? 'index.html').replace(/^\//, ''),
  game = page.startsWith('index'),
  town = page.includes('town'),
  out = path.resolve(root, opt.out ?? '.cache/shots/views/compare'),
  size = Number(opt.size ?? 1280),
  still = Number(opt.still ?? 90),
  run = Number(opt.run ?? (game && !opt.empty ? 6 : 0));

const set = Object.fromEntries(
    [...new URLSearchParams(opt.set ?? '')].map(([k, v]) => [k, Number.isNaN(Number(v)) ? v : Number(v)]),
  ),
  extra = new URLSearchParams(opt.url ?? '');

const without = [
  'ui',
  'car',
  'camera',
  'audio',
  'game/missions',
  'game/input',
  ...(opt.empty ? ['traffic', 'people'] : []),
  ...(extra.get('without')?.split(',') ?? []),
];

extra.delete('without');

const query = new URLSearchParams(
  game
    ? { drive: '1', frames: '5', q: opt.q ?? 'high', hdr: 'off', without: without.join(',') }
    : { seq: '1', frames: '5', q: opt.q ?? 'high', cam: '0,2,0,0,2,-1', bare: '1', without: without.join(',') },
);

for (const [k, v] of extra) query.set(k, v);
fs.mkdirSync(out, { recursive: true });

let bad = false;
const done = [];

async function batch(list) {
  const g = await gpuBrowser({ size: [size, Math.round((size * 2) / 3)], minutes: 60 });
  try {
    const p = await g.page(),
      seen = new Set();
    p.on('console', m => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/favicon|404 \(Not Found\)$/.test(t) || seen.has(t) || seen.size > 20) return;
      seen.add(t);
      bad = true;
      console.log('  error: ' + t.slice(0, 900));
    });
    p.on('pageerror', e => {
      bad = true;
      console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 900));
    });
    const t0 = Date.now(),
      at = list[0].pos;
    await p.goto(`${HOST}${page}?${query}${game ? `&at=${at[0].toFixed(1)},${at[2].toFixed(1)},0` : ''}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await p.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 240000, polling: 200 });
    const fail = await p.evaluate(() => window.__fail);
    if (fail) throw new Error(fail);
    await p.evaluate(async flat => {
      window.__stage = (await import('/src/lab/views_stage.ts')).createStage({ flat });
    }, town);
    console.log(`${page} ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    for (const v0 of list) {
      const v = { ...v0, ...set },
        exact = v.exact !== false,
        [, , fw, fh] = v.frame ?? [0, 0, v.w, v.h],
        k = size / Math.max(fw, fh),
        W = Math.round((v.w * k) / 2) * 2,
        H = Math.round((v.h * k) / 2) * 2,
        t = Date.now(),
        file = path.join(out, v.id + '_render.jpg');
      await p.setViewportSize({ width: W, height: H });
      const s = await p.evaluate(
        ([v, o]) => window.__stage.show(v, o),
        [v, { still, run, scale: Number(opt.scale ?? 0) }],
      );
      let ev = 0,
        shot = await p.screenshot({ type: 'jpeg', quality: 94 });
      // the display curve is not linear, so matching the photo's exposure takes a few steps; a photo from nearby is no
      // measure
      const meter = async () =>
        exact ? p.evaluate(([png, url]) => window.__stage.meter(png, url), [shot.toString('base64'), '/' + v.file]) : 0;
      let off = await meter();
      const first = off;
      if (opt.ev !== 'game')
        for (let i = 0; i < 4 && Math.abs(off) > 0.07; i++) {
          ev += Math.max(-3, Math.min(3, off * 1.1));
          await p.evaluate(e => window.__stage.expose(e, 45), ev);
          shot = await p.screenshot({ type: 'jpeg', quality: 94 });
          off = await meter();
        }
      fs.writeFileSync(file, shot);
      done.push({
        ...v,
        render: file,
        ev: +ev.toFixed(2),
        off: +first.toFixed(2),
        page,
        gameNote: s.note,
        seconds: +((Date.now() - t) / 1000).toFixed(1),
        ground: s.ground,
      });
      console.log(
        `${v.id.padEnd(30)} ${W}x${H} ${done.at(-1).seconds} s${exact ? `, the game exposes ${Math.abs(ev || first).toFixed(1)} stops ${(ev || first) > 0 ? 'darker' : 'brighter'} than the photo` : ''}${s.note ? ', ' + s.note : ''}`,
      );
    }
  } finally {
    await g.close();
  }
}

for (let i = 0; i < views.length; i += 12)
  try {
    await batch(views.slice(i, i + 12));
  } catch (e) {
    bad = true;
    console.log('  FAIL ' + String(e?.message ?? e).split('\n')[0]);
  }

// run.json stays: sheet.py can lay out the same renders again without the GPU
if (done.length) {
  const f = path.join(out, 'run.json');
  fs.writeFileSync(f, JSON.stringify(done));
  if (
    spawnSync(path.join(root, '.cache/venv/bin/python'), [path.join(root, 'tools/views/sheet.py'), f], {
      stdio: 'inherit',
      cwd: root,
    }).status
  )
    bad = true;
}

process.exit(bad ? 1 : 0);
