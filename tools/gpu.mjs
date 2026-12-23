/** Headless Chrome with WebGPU for pictures and measurements. At most two run at the same time, first come first served
 *  (tools/queue.mjs). const b = await gpuBrowser({ size: [1512, 982], perf: false }); const page = await b.page(); ...
 *  await page.close(); await b.close() Every slot keeps its own Chrome profile in .cache/chrome, so translated shaders
 *  survive from one run to the next (a page starts in 13 s instead of 18). Site data is wiped before every page: no
 *  test sees the settings or the progress of another one. */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, takeSlot } from './queue.mjs';

export { ROOT };

/** waits for its turn, returns { name, release, waited } */
export async function gpuSlot(minutes = 60) {
  const s = await takeSlot('gpu', 2, minutes);
  for (const k of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(k, () => {
      s.release();
      process.exit(130);
    });
  return s;
}

export const FLAGS = [
  '--enable-unsafe-webgpu',
  '--use-angle=metal',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--force-color-profile=srgb',
  '--autoplay-policy=no-user-gesture-required',
  '--mute-audio',
  '--enable-dawn-features=allow_unsafe_apis',
  '--disk-cache-size=120000000',
];

export async function gpuBrowser({
  size = [1280, 720],
  perf = false,
  args = [],
  origin = 'http://localhost:5199',
  minutes = 60,
  dpr = 1,
} = {}) {
  const slot = await gpuSlot(minutes),
    [width, height] = size,
    view = { viewport: { width, height }, deviceScaleFactor: dpr },
    profile = path.join(ROOT, '.cache/chrome', slot.name),
    launch = {
      channel: 'chrome',
      headless: true,
      args: [...FLAGS, ...(perf ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), ...args],
    };
  let browser = null,
    context;
  try {
    fs.mkdirSync(profile, { recursive: true });
    try {
      context = await chromium.launchPersistentContext(profile, { ...launch, ...view });
    } catch (e) {
      console.log(
        `  profile ${slot.name} is unusable (${String(e.message).split('\n')[0]}), starting with an empty one`,
      );
      fs.rmSync(profile, { recursive: true, force: true });
      browser = await chromium.launch(launch);
      context = await browser.newContext(view);
    }
    const wipe = async page => {
      if (!origin) return;
      const s = await context.newCDPSession(page);
      await s.send('Storage.clearDataForOrigin', {
        origin,
        storageTypes: 'local_storage,indexeddb,cache_storage,service_workers,file_systems',
      });
      await s.detach();
    };
    return {
      slot,
      context,
      async page() {
        const p = await context.newPage();
        await wipe(p);
        return p;
      },
      async close() {
        try {
          await Promise.race([
            (async () => {
              await context.close();
              await browser?.close();
            })(),
            new Promise(r => setTimeout(r, 8000)),
          ]);
        } finally {
          slot.release();
        }
      },
    };
  } catch (e) {
    slot.release();
    throw e;
  }
}

/** Watches a page for endless loops. `ask(promise, ms)` gives the answer of the page or, when it does not come in time,
 *  prints where the script is stuck and throws. */
export async function guard(page, debug = true) {
  const cdp = debug ? await page.context().newCDPSession(page) : null;
  if (cdp) await cdp.send('Debugger.enable', { maxScriptsCacheSize: 1e6 });
  const stuck = async () => {
    if (!cdp) return '';
    let done;
    const hit = new Promise(r => {
      done = r;
      cdp.once('Debugger.paused', e =>
        r(
          e.callFrames
            .slice(0, 12)
            .map(
              f =>
                `${f.functionName || '?'} ${f.url.split('/').slice(-2).join('/').split('?')[0]}:${f.location.lineNumber + 1}`,
            )
            .join(' < '),
        ),
      );
    });
    cdp.send('Debugger.pause').catch(() => {});
    setTimeout(() => done(''), 4000);
    return hit;
  };
  return {
    async ask(promise, ms = 30000) {
      let t;
      const late = new Promise((_, no) => {
        t = setTimeout(() => no(new Error('late')), ms);
      });
      try {
        return await Promise.race([promise, late]);
      } catch (e) {
        if (e.message !== 'late') throw e;
        const w = await stuck();
        throw new Error(`the page has not answered for ${Math.round(ms / 1000)} s${w ? ', it is busy in: ' + w : ''}`);
      } finally {
        clearTimeout(t);
        promise.catch?.(() => {});
      }
    },
    stuck,
  };
}
