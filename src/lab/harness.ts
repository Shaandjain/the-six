/** Lab harness: every module gets a page under lab/ that boots the engine with URL parameters, renders a fixed number
 *  of frames and then raises window.__ready for tools/shot.mjs.
 *  URL params: cam=x,y,z,tx,ty,tz  fov=deg  hour=0..24  doy=1..365  weather=clear|cloudy|overcast|rain|snow|fog
 *  wet=0..1
 *                scale=internal/output  frames=N  dbg=<DEBUG_VIEWS name>  off=GI,FOG,...  ev=stops  hdr=on|off  q=low|medium|high|ultra  dt=ms  seq=1 (keep running)
 */
import { createGpu, type Gpu } from '../gpu/device';
import { DEG, type Vec3 } from '../core/math';
import { DEBUG_VIEWS, TOGGLE } from '../render/frame';
import { Renderer } from '../render/renderer';
import { registerBasicSurfaces } from '../surfaces';
import type { Weather } from '../render/env';

export const params = new URLSearchParams(location.search);
export const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d);

export const WEATHER: Record<string, Partial<Weather>> = {
  clear: { clouds: 0.22 },
  cloudy: { clouds: 0.6, overcast: 0.15 },
  overcast: { clouds: 1, overcast: 1 },
  rain: { clouds: 1, overcast: 1, rain: 0.8, wetness: 1, puddles: 0.55, fog: 0.0006 },
  wet: { clouds: 0.5, overcast: 0.1, wetness: 0.85, puddles: 0.45 },
  snow: { clouds: 1, overcast: 1, snow: 0.8, snowfall: 0.7, wetness: 0.3, fog: 0.0012 },
  fog: { clouds: 1, overcast: 1, fog: 0.012, wetness: 0.4 },
};

export interface Lab {
  gpu: Gpu;
  r: Renderer;
  canvas: HTMLCanvasElement;
  /** Names of the URL parameters this page can change without loading again. tools/shot.mjs then takes pictures that
   *  differ in nothing else from one page (2 s instead of 14). The harness itself handles cam, fov, hour, doy, weather,
   *  wet, dbg, off, ev and frames. */
  reuse?: string[];
  /** called when `params` holds the parameters of the next picture: do what the page itself has to do for it, e.g. move
   *  to another place */
  view?: () => Promise<void> | void;
}

declare global {
  interface Window {
    __ready?: boolean;
    __stats?: any;
    __gpuErrors?: number;
    __lab?: Lab;
    __fail?: string;
    __view?: (query: string) => Promise<void>;
    __reuse?: string[];
  }
}

export async function lab(
  setup: (
    l: Lab,
  ) => Promise<void | ((dt: number, frame: number) => void)> | void | ((dt: number, frame: number) => void),
) {
  document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh;display:block';
  document.body.append(canvas);
  try {
    const gpu = await createGpu(canvas, { hdr: (params.get('hdr') as any) ?? 'off' }),
      r = new Renderer(gpu),
      L: Lab = { gpu, r, canvas };
    window.__lab = L;
    registerBasicSurfaces(r);
    if (params.has('q')) r.setQuality(params.get('q') as any);
    const plain = { ...r.env.weather };
    let off = 0;
    const look = () => {
      r.env.hour = num('hour', 17.2);
      r.env.doy = num('doy', 200);
      Object.assign(r.env.weather, plain, WEATHER[params.get('weather') ?? 'clear'] ?? {});
      if (params.has('wet')) r.env.weather.wetness = num('wet', 0);
      r.debugView = Math.max(0, DEBUG_VIEWS.indexOf(params.get('dbg') as any));
      r.toggles |= off;
      off = 0;
      for (const k of (params.get('off') ?? '').split(',').filter(Boolean)) off |= r.toggles & (TOGGLE as any)[k];
      r.toggles &= ~off;
      r.exposure.comp = num('ev', 0);
      r.camera.fovY = num('fov', 50) * DEG;
    };
    look();
    const setCam = () => {
      const c = params.get('cam')?.split(',').map(Number);
      if (c && c.length === 6) {
        r.camera.pos = c.slice(0, 3) as Vec3;
        r.camera.target = c.slice(3) as Vec3;
      }
    };
    const step = await setup(L);
    setCam();
    const dpr = num('dpr', 1);
    r.resize(innerWidth * dpr, innerHeight * dpr, num('scale', 1));
    addEventListener('resize', () => r.resize(innerWidth * dpr, innerHeight * dpr));
    const aim = !params.has('cam') || params.has('fly') ? fly(r, canvas) : null;
    if (L.reuse)
      window.__reuse = ['cam', 'fov', 'hour', 'doy', 'weather', 'wet', 'dbg', 'off', 'ev', 'frames', ...L.reuse];
    const fixed = params.has('dt') ? num('dt', 16.67) / 1000 : 0,
      live = !navigator.webdriver || params.has('seq');
    let want = num('frames', 24),
      n = 0,
      last = performance.now(),
      quiet = 0,
      tq = 0,
      busy = false,
      queued = 0;
    await r.surfaces.ready();
    const next = () => {
      queued = requestAnimationFrame(loop);
    };
    window.__view = async q => {
      window.__ready = false;
      for (const k of [...params.keys()]) params.delete(k);
      for (const [k, v] of new URLSearchParams(q)) params.set(k, v);
      try {
        look();
        await L.view?.();
        setCam();
        aim?.();
        r.camera.cut = true;
      } catch (e: any) {
        console.error(e?.stack ?? String(e));
        window.__fail = String(e?.message ?? e);
        return;
      }
      want = Math.max(num('frames', 24), 60);
      n = quiet = 0;
      busy = false;
      if (!queued) next(); // a fresh page has drawn that many while it was loading
    };
    const loop = () => {
      queued = 0;
      const now = performance.now(),
        dt = fixed || (live ? Math.min(0.1, (now - last) / 1000) : 1 / 60);
      last = now;
      if (typeof step === 'function') step(dt, n);
      r.render(dt);
      n++;
      quiet = r.loading ? 0 : quiet + 1;
      if (quiet === Math.floor(want / 2)) tq = performance.now();
      if (!busy && !window.__ready && quiet >= want) {
        busy = true;
        window.__stats = {
          frameMs: +((performance.now() - tq) / Math.max(1, quiet - Math.floor(want / 2))).toFixed(2),
          ...r.stats,
          gpu: { ...r.prof.ms },
          w: r.targets.w,
          h: r.targets.h,
          outW: r.outW,
          outH: r.outH,
          frames: n,
          jobs: r.instances.numJobs,
          instances: r.instances.numActive,
          lights: r.lights.count,
          staticMB: +(r.statics.bytes / 1e6).toFixed(1),
        };
        gpu.queue.onSubmittedWorkDone().then(() => {
          window.__ready = true;
        });
      }
      if (live || !window.__ready) next();
    };
    loop();
  } catch (e: any) {
    console.error(e?.stack ?? String(e));
    window.__fail = String(e?.message ?? e);
  }
}

/** WASD + mouse-drag fly camera for looking around by hand. Call what it returns after the camera has been turned by
 *  something else. */
export function fly(r: Renderer, el: HTMLElement) {
  const keys = new Set<string>();
  let yaw = 0,
    pitch = 0;
  const c = r.camera,
    aim = () => {
      const f = c.fwd;
      yaw = Math.atan2(-f[0], -f[2]);
      pitch = Math.asin(f[1]);
    };
  aim();
  addEventListener('keydown', e => keys.add(e.code));
  addEventListener('keyup', e => keys.delete(e.code));
  let drag = false;
  el.addEventListener('pointerdown', () => (drag = true));
  addEventListener('pointerup', () => (drag = false));
  addEventListener('pointermove', e => {
    if (drag) {
      yaw -= e.movementX * 0.003;
      pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.003));
    }
  });
  const tick = () => {
    const s = keys.has('ShiftLeft') ? 1.6 : 0.25,
      d: Vec3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)],
      rt: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const m = (v: Vec3, k: number) => {
      c.pos = [c.pos[0] + v[0] * k, c.pos[1] + v[1] * k, c.pos[2] + v[2] * k];
    };
    if (keys.has('KeyW')) m(d, s);
    if (keys.has('KeyS')) m(d, -s);
    if (keys.has('KeyA')) m(rt, -s);
    if (keys.has('KeyD')) m(rt, s);
    if (keys.has('KeyE')) m([0, 1, 0], s);
    if (keys.has('KeyQ')) m([0, 1, 0], -s);
    c.target = [c.pos[0] + d[0], c.pos[1] + d[1], c.pos[2] + d[2]];
    requestAnimationFrame(tick);
  };
  tick();
  return aim;
}
