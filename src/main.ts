/** Boot order and the frame loop. Everything specific lives in modules; this file only decides who exists, in which
 *  order, and when. */
import { createGpu } from './gpu/device';
import { TOGGLE } from './render/frame';
import { Renderer } from './render/renderer';
import { registerBasicSurfaces } from './surfaces';
import { createContext, stepFrame } from './game/context';
import { createWeather } from './game/weather';
import { Pacing } from './game/pacing';
import type { Ctx, Module } from './game/api';
import type { Vec3 } from './core/math';

const Q = new URLSearchParams(location.search),
  $ = (s: string) => document.querySelector(s) as HTMLElement;

/** Modules are looked up instead of imported so that the game still runs when one is missing (labs, partial
 *  checkouts). */
const FILES = import.meta.glob([
  './sky/index.ts',
  './gi/index.ts',
  './reflections/index.ts',
  './post/index.ts',
  './materials/index.ts',
  './city/facades/index.ts',
  './city/kit/index.ts',
  './landmarks/index.ts',
  './props/index.ts',
  './vegetation/index.ts',
  './car/index.ts',
  './physics/index.ts',
  './game/input.ts',
  './camera/index.ts',
  './city/index.ts',
  './traffic/index.ts',
  './people/index.ts',
  './fx/index.ts',
  './audio/index.ts',
  './game/missions/index.ts',
  './ui/index.ts',
]);

const skip = new Set((Q.get('without') ?? '').split(',').filter(Boolean));

async function part<T>(path: string, name: string): Promise<T | null> {
  const key = path.replace(/^\.\//, '').replace(/\/index\.ts$|\.ts$/, '');
  if (skip.has(key) || !FILES[path]) return null;
  const m: any = await FILES[path]();
  if (typeof m[name] !== 'function') {
    console.warn(`[boot] ${path} has no ${name}()`);
    return null;
  }
  return m[name];
}

function halt(title: string, body: string, detail = '') {
  const h = $('#halt');
  h.style.display = 'grid';
  h.querySelector('h1')!.textContent = title;
  h.querySelector('p')!.textContent = body;
  h.querySelector('code')!.textContent = detail;
  (window as any).__fail = title + ' ' + detail;
}

async function boot() {
  const canvas = $('#view') as HTMLCanvasElement,
    ui = $('#ui');
  if (!navigator.gpu)
    return halt(
      'This browser has no WebGPU',
      'The Six needs WebGPU. Use a current Chrome or Edge on the desktop, or Safari 26 or newer.',
    );
  const gpu = await createGpu(canvas, { hdr: (Q.get('hdr') as any) ?? 'auto' }),
    r = new Renderer(gpu),
    ctx = createContext(gpu, r, canvas, ui);
  (window as any).__ctx = ctx;
  registerBasicSurfaces(r);
  r.setQuality((Q.get('q') as any) ?? ctx.settings.quality);
  ctx.mode = 'boot';
  gpu.device.lost.then(i => {
    if (i.reason !== 'destroyed')
      halt(
        'The graphics device was lost',
        'Reload the page to continue. If it happens again, choose a lower quality in Settings.',
        i.message,
      );
  });
  const pace = new Pacing(ctx),
    size = () => {
      pace.dpr = Math.min(devicePixelRatio, ctx.settings.dpr);
      r.resize(innerWidth * pace.dpr, innerHeight * pace.dpr, pace.scale);
    };
  size();
  addEventListener('resize', size);
  r.prof.every = Q.has('prof') || navigator.webdriver ? 1 : 30;

  // Load plan. Labels are shown to the player, so they say what is really happening.
  const mods: Module[] = [],
    steps: [string, string, () => Promise<unknown>][] = [],
    total = () => steps.length;
  let done = 0;
  const say = (step: string, label: string) => ctx.bus.emit('boot', { step, label, done, total: total() });
  const gfx = (path: string, fn: string, step: string, label: string) =>
    steps.push([
      step,
      label,
      async () => {
        const f = await part<(r: Renderer, c?: Ctx) => any>(path, fn);
        if (f) r.modules[step] = await (f.length > 1 ? f(r, ctx) : f(r));
      },
    ]);
  const game = (path: string, fn: string, slot: keyof Ctx | null, step: string, label: string) =>
    steps.push([
      step,
      label,
      async () => {
        const f = await part<(c: Ctx) => Module>(path, fn);
        if (!f) return;
        const m = await f(ctx);
        if (slot) (ctx as any)[slot] = m;
        mods.push(m);
        await m.init?.();
      },
    ]);

  const hudF = await part<(c: Ctx) => any>('./ui/index.ts', 'createHud');
  let hud: Module | null = null;
  if (hudF) {
    hud = ctx.hud = await hudF(ctx);
    await hud!.init?.();
  }
  gfx('./materials/index.ts', 'installMaterials', 'materials', 'Asphalt, brick and concrete');
  gfx('./sky/index.ts', 'installSky', 'sky', 'Sky and clouds');
  gfx('./gi/index.ts', 'installGi', 'gi', 'Bounce light');
  gfx('./reflections/index.ts', 'installReflections', 'reflections', 'Reflections');
  gfx('./post/index.ts', 'installPost', 'post', 'Camera');
  gfx('./city/facades/index.ts', 'installFacades', 'facades', 'Facades and shop fronts');
  gfx('./city/kit/index.ts', 'installKit', 'kit', 'Porches and awnings');
  gfx('./landmarks/index.ts', 'installLandmarks', 'landmarks', 'The tower and friends');
  gfx('./props/index.ts', 'installProps', 'props', 'Street furniture');
  gfx('./vegetation/index.ts', 'installVegetation', 'vegetation', 'Street trees');
  game('./game/input.ts', 'createInput', 'input', 'input', 'Controls');
  steps.push([
    'weather',
    'Weather',
    async () => {
      const w = (ctx.weather = createWeather(ctx));
      mods.push(w);
    },
  ]);
  game('./physics/index.ts', 'createPhysics', 'physics', 'physics', 'Physics');
  game('./physics/index.ts', 'createPlayer', 'player', 'player', 'Suspension and tyres');
  game('./car/index.ts', 'createCar', null, 'car', 'The car');
  game('./traffic/index.ts', 'createTraffic', 'traffic', 'traffic', 'Traffic');
  game('./people/index.ts', 'createPeople', 'people', 'people', 'People');
  game('./game/missions/index.ts', 'createMissions', 'missions', 'missions', 'Errands');
  game('./camera/index.ts', 'createCamera', 'camera', 'camera', 'Chase camera');
  game('./fx/index.ts', 'createFx', 'fx', 'fx', 'Rain, smoke and steam');
  game('./city/index.ts', 'createCity', 'city', 'city', 'Streets from Dufferin to the Don');
  game('./audio/index.ts', 'createAudio', 'audio', 'audio', 'Engine sound');
  // A module that fails to start leaves its stand-in in place: a city without birds is better than a black page. Only
  // the city and the car are essential.
  for (const [step, label, run] of steps) {
    say(step, label);
    try {
      await run();
    } catch (e: any) {
      if (step === 'city' || step === 'player') throw e;
      console.error(`[boot] ${step} failed: ${e?.stack ?? e}`);
      const w = window as any;
      w.__gpuErrors = (w.__gpuErrors ?? 0) + 1;
    }
    done++;
  }
  // traffic and people are created before the city so that they update first; let them see the real graph
  say('warm', 'Warming up shaders');
  await r.surfaces.ready();

  const black = document.createElement('div');
  black.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;transition:opacity .28s linear;z-index:5';
  ui.append(black);
  const fade = async (o: number) => {
    if (ctx.hud.name === 'hud' && hud) return ctx.hud.fade(o, 0.28);
    black.style.opacity = String(o);
    await new Promise(f => setTimeout(f, 300));
  };
  ctx.travel = async (p: Vec3, yaw: number) => {
    const c = ctx.player.control;
    ctx.player.control = 0;
    await fade(1);
    await ctx.city.prefetch(p);
    ctx.player.teleport(p, yaw);
    r.camera.cut = true;
    ctx.bus.emit('teleport', { pos: p, yaw });
    await fade(0);
    ctx.player.control = c;
  };

  const applyToggles = () => {
    r.toggles = ctx.settings.gi ? r.toggles | TOGGLE.GI : r.toggles & ~TOGGLE.GI;
    r.toggles = ctx.settings.reflections ? r.toggles | TOGGLE.REFLECTIONS : r.toggles & ~TOGGLE.REFLECTIONS;
  };
  applyToggles();
  ctx.bus.on('settings', ({ key }) => {
    if (key === 'quality') r.setQuality(ctx.settings.quality);
    if (key === 'gi' || key === 'reflections') applyToggles();
    if (key === 'dpr' || key === 'renderScale') {
      pace.reset();
      size();
    }
  });

  const start = Q.get('at')?.split(',').map(Number);
  if (start && start.length >= 2) {
    const g = ctx.city.ground(start[0], start[1]);
    await ctx.city.prefetch([start[0], g.y, start[1]]);
    ctx.player.teleport([start[0], ctx.city.ground(start[0], start[1]).y, start[1]], start[2] ?? 0);
  }
  if (Q.has('hour')) ctx.weather.setHour(Number(Q.get('hour')));
  if (Q.has('doy')) r.env.doy = Number(Q.get('doy'));
  if (Q.has('weather')) ctx.weather.set(Q.get('weather') as any, 0.01);
  done = total();
  say('done', 'Ready');
  const m0 = ctx.mode;
  ctx.mode = Q.has('drive') || !hud ? 'drive' : 'title';
  ctx.bus.emit('mode', { from: m0, to: ctx.mode });

  if (Q.has('bot')) (await import('./game/bot')).startBot(ctx, Q.get('bot')!, Number(Q.get('speed') ?? 18));

  const st = { acc: 0 };
  let last = performance.now(),
    n = 0;
  const want = Number(Q.get('frames') ?? 60);
  let quiet = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (!pace.tick(now)) return;
    const real = Math.min(0.1, Math.max(0.0005, (now - last) / 1000));
    last = now;
    if (ctx.input.pressed('toggleGI')) ctx.settings.gi = !ctx.settings.gi;
    if (ctx.input.pressed('splitGI')) r.toggles ^= TOGGLE.SPLIT_GI;
    try {
      stepFrame(ctx, mods, st, real, ctx.missions.active ? ctx.settings.gameSpeed : 1);
      hud?.update?.(real, real);
      hud?.late?.(real, real);
    } catch (e: any) {
      console.error(e?.stack ?? e);
      if (++errors > 40)
        return halt('Something broke while driving', 'Reload the page to continue.', String(e?.stack ?? e));
    }
    pace.submitted(real);
    n++;
    quiet = r.loading || !ctx.city.ready ? 0 : quiet + 1;
    if (quiet === want) {
      (window as any).__stats = {
        ...r.stats,
        gpu: { ...r.prof.ms },
        w: r.targets.w,
        h: r.targets.h,
        outW: r.outW,
        outH: r.outH,
        frames: n,
        instances: r.instances.numActive,
        lights: r.lights.count,
        staticMB: +(r.statics.bytes / 1e6).toFixed(1),
      };
      gpu.queue.onSubmittedWorkDone().then(() => {
        (window as any).__ready = true;
      });
    }
  };
  let errors = 0;
  requestAnimationFrame(loop);
}

boot().catch(e => {
  console.error(e?.stack ?? e);
  halt('The Six could not start', 'Details for the bug report:', String(e?.stack ?? e));
});
