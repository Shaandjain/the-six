#!/usr/bin/env node
/** Pictures of the dressed scenes of M02, M03, M05, M06 and M07: one page, one turn at the GPU.
 *  node tools/test/missions_a_film.mjs M06 [scene ...] [--out .cache/shots/missions-a] [--size 1280x720] [--takes file.mjs]
 *  Without names all scenes of the mission (src/lab/missions_a_scenes.ts). They are written as
 *  <mission>-<scene>-<picture>.jpg. --takes: a module that exports a list of [name, async (lab, snap) => { ... }] by
 *  default. They run in the page after the scenes, for trying things out. */
import { gpuBrowser, guard } from '../gpu.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const a = process.argv.slice(2),
  opt = {},
  pos = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else pos.push(a[i]);

const [id, ...names] = pos;

if (!id) {
  console.error('usage: missions_a_film.mjs M06 [scene ...] [--out folder] [--takes file.mjs]');
  process.exit(2);
}

const size = (opt.size ?? '1280x720').split('x').map(Number),
  out = path.resolve(opt.out ?? '.cache/shots/missions-a'),
  takes = opt.takes ? (await import(pathToFileURL(path.resolve(opt.takes)))).default : [];

fs.mkdirSync(out, { recursive: true });
let bad = false;

const b = await gpuBrowser({ size }).catch(e => {
  console.error(e.message);
  process.exit(3);
});

try {
  const page = await b.page(),
    seen = new Set(),
    t0 = Date.now(),
    since = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
  page.on('console', m => {
    const t = m.text();
    if (!/error|warning/.test(m.type()) || /404/.test(t) || seen.has(t) || seen.size > 25) return;
    seen.add(t);
    console.log(`  ${m.type()}: ${t.slice(0, 700)}`);
  });
  page.on('pageerror', e => {
    bad = true;
    console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 1200));
  });
  let scene = '';
  await page.exposeFunction('__snap', async name => {
    const f = path.join(out, `${id}-${scene}-${name}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
    console.log(
      `${path.relative('.', f)}  ${since()}  ${await page.evaluate(() => {
        const { ctx, M, log } = window.lab,
          p = ctx.player;
        return `t ${(ctx.time - window.lab.t0).toFixed(2)} ${ctx.camera.mode} stage ${M.run?.ses.snap?.k} clock ${M.run?.clock.t.toFixed(1)} left ${M.run?.left?.toFixed(0)} at ${p.pos.map(v => v.toFixed(1))} yaw ${p.yaw.toFixed(3)} hour ${ctx.r.env.hour.toFixed(2)} gpu errors ${window.__gpuErrors ?? 0} | ${log.slice(-2).join(' | ')}`;
      })}`,
    );
  });
  const g = await guard(page);
  await page.goto(`http://localhost:5199/lab/missions_a.html?m=${id}&hold=1&idle=1&q=${opt.q ?? 'high'}`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 240000, polling: 200 });
  const fail = await page.evaluate(() => window.__fail);
  if (fail) throw new Error(fail);
  console.log(`ready after ${since()}`);
  const todo = [
    ...(names.length || !takes.length
      ? await page.evaluate(
          ([id, names]) => Object.keys(window.scenes[id]).filter(k => !names.length || names.includes(k)),
          [id, names],
        )
      : []
    ).map(k => [k, `window.scenes.${id}[${JSON.stringify(k)}](window.lab, window.__snap)`]),
    ...takes.map(([k, f]) => [k, `(${f})(window.lab, window.__snap)`]),
  ];
  for (const [name, js] of todo) {
    scene = name;
    await g.ask(page.evaluate(js), 240000).catch(e => {
      bad = true;
      console.log(`  ${name}: ${e.message.slice(0, 900)}`);
    });
  }
  await page.close();
} catch (e) {
  bad = true;
  console.log(e.stack ?? e.message);
} finally {
  await b.close();
}

process.exit(bad ? 1 : 0);
