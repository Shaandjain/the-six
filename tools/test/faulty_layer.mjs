#!/usr/bin/env node
/** One invalid draw makes WebGPU drop the whole frame. The renderer must take the faulty layer out after a few frames
 *  and show the rest.
 *  node tools/test/faulty_layer.mjs      adds broken surfaces and passes to lab/scene.html one after the other, then looks at error counts and at the picture
 */
import { gpuBrowser } from '../gpu.mjs';

const b = await gpuBrowser({ size: [640, 400], origin: 'http://localhost:5199' }),
  page = await b.page();

let ok = true;

const say = (name, good, note) => {
  ok &&= good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name}: ${note}`);
};

try {
  let last = '';
  page.on('console', m => {
    const t = m
      .text()
      .replaceAll('\0', '')
      .replace(/\s*\n\s*/g, ' | ')
      .slice(0, 400);
    if (/\[renderer\]/.test(t) || (m.type() === 'error' && t !== last && !/\[Queue\]\.Submit/.test(t)))
      console.log('  ' + t);
    last = t;
  });
  await page.goto('http://localhost:5199/lab/scene.html?hour=13', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 90000 });
  const run = what =>
    page.evaluate(async what => {
      const { r, canvas } = window.__lab,
        frames = async n => {
          for (let i = 0; i < n; i++) {
            r.render(1 / 60);
            await r.gpu.queue.onSubmittedWorkDone();
            await new Promise(f => setTimeout(f, 5));
          }
        };
      const bright = async () => {
        r.render(1 / 60);
        const c = new OffscreenCanvas(64, 40),
          x = c.getContext('2d');
        x.drawImage(canvas, 0, 0, 64, 40);
        const p = x.getImageData(0, 0, 64, 40).data;
        let s = 0;
        for (let i = 0; i < p.length; i += 4) s += p[i] + p[i + 1] + p[i + 2];
        return s / (p.length / 4) / 765;
      };
      const surface = custom => {
        r.surfaces.register({
          name: what,
          code: '/src/surfaces/world_basic.surface.wgsl',
          vertex: 'world',
          passes: ['gbuffer'],
          custom,
        });
        return r.surfaces.ready();
      };
      let gone = () => true,
        thrown = 0;
      if (what === 'bad.range') {
        await surface(rp => rp.draw(3, 1, 2 ** 30));
        gone = () => !r.surfaces.all.get(what).pipes.size;
      } // reads far behind the end of the vertex buffer
      if (what === 'bad.group') {
        await surface(rp => {
          rp.setBindGroup(1, r.globals.group(new Set(['frame'])));
          rp.draw(3);
        });
        gone = () => !r.surfaces.all.get(what).pipes.size;
      } // a bind group of the wrong kind
      if (what === 'bad-pass') {
        r.install({
          name: what,
          stage: 'sky',
          record: enc => {
            const p = enc.beginComputePass();
            p.dispatchWorkgroups(1);
            p.end();
          },
        });
        gone = () => r.pass(what).enabled === false;
      } // no pipeline set
      if (what === 'bad-script') {
        r.install({
          name: what,
          stage: 'sky',
          update: () => {
            thrown++;
            throw new Error('broken on purpose');
          },
        });
        gone = () => r.pass(what).enabled === false;
      }
      const n = () => (window.__gpuErrors ?? 0) + thrown,
        e0 = n();
      await frames(30);
      const e1 = n();
      await frames(30);
      const e2 = n();
      return { first: e1 - e0, later: e2 - e1, bright: +(await bright()).toFixed(3), gone: gone() };
    }, what);
  const good = await run('nothing');
  say('untouched scene', good.first === 0 && good.bright > 0.05, JSON.stringify(good));
  for (const what of ['bad.range', 'bad.group', 'bad-pass', 'bad-script']) {
    const s = await run(what);
    say(what, s.first > 0 && s.later === 0 && s.gone && Math.abs(s.bright - good.bright) < 0.03, JSON.stringify(s));
  }
} catch (e) {
  ok = false;
  console.log('FAIL ' + e.message);
} finally {
  await b.close();
}

process.exit(ok ? 0 : 1);
