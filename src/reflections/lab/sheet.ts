/** Many pictures from one page load. Load any lab page with &dpr=.5 and --size 2720x1760 for a 2 x 2 sheet of 1360x880
 *  pictures:
 *      --eval "import('/src/reflections/lab/sheet.ts').then(m => m.sheet([{ set: 'wet', hour: 22 }, { ref: 100 }, { dbg: 'giSpecular' }, { drive: 30, weather: 'rain' }]))"
 *  Settings stay until a later shot changes them, except for `off`. */
import { DEG, type Vec3 } from '../../core/math';
import { DEBUG_VIEWS, TOGGLE } from '../../render/frame';
import type { Quality } from '../../render/renderer';
import { WEATHER } from '../../lab/harness';
import type { ReflectionsApi } from '../index';
import { compare } from './compare';
import { around, cube, still } from './tools';
import { addSet } from './sets';

export interface Shot {
  /** test shapes, see sets.ts ('' = none), with an optional view name after a slash */
  set?: string;
  /** x, y, z, target x, y, z */
  cam?: number[];
  hour?: number;
  weather?: string;
  fov?: number;
  ev?: number;
  q?: Quality;
  /** toggles to switch off, e.g. 'REFLECTIONS' */
  off?: string;
  /** frames to draw first */
  frames?: number;
  /** metres per second along the view, the picture is taken in motion */
  drive?: number;
  /** brute force instead of the filters, with 2 rays per pixel for this many frames */
  ref?: number;
  /** print the error against that many frames of brute force */
  err?: number;
  /** show the environment cube instead of the view */
  cube?: boolean;
  /** compare the cube with the main renderer, see around() */
  around?: boolean;
  /** debug view */
  dbg?: string;
  /** anything else, run before the frames, r is the renderer */
  js?: string;
  label?: string;
  /** x, y, w, h of the part to show enlarged */
  crop?: number[];
}

export async function sheet(shots: Shot[], cols = 2, W = 1360, H = 880) {
  const r = window.__lab!.r,
    api = r.modules.reflections as ReflectionsApi,
    page = document.createElement('canvas'),
    g = page.getContext('2d')!,
    q = r.gpu.queue,
    log: string[] = [],
    normal = r.toggles,
    road = location.pathname.includes('city') ? r.camera.pos[1] - 1.4 : 0;
  let v = 0;
  still();
  r.resize(W, H); // the city page starts 1.4 m above the road
  page.width = cols * W;
  page.height = Math.ceil(shots.length / cols) * H;
  page.style.cssText = 'position:fixed;inset:0;width:100vw;z-index:99';
  document.body.append(page);
  g.font = '20px sans-serif';
  const c = r.camera;
  const draw = async (n: number, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      if (v) {
        const f = c.fwd,
          l = Math.hypot(f[0], f[2]),
          m = (p: Vec3): Vec3 => [p[0] + (f[0] / l) * v * dt, p[1], p[2] + (f[2] / l) * v * dt];
        c.pos = m(c.pos);
        c.target = m(c.target);
      }
      r.render(dt);
      if (i % 3 === 2) await q.onSubmittedWorkDone();
      while (r.loading) await new Promise(f => setTimeout(f, 10));
    }
  };
  for (const [k, s] of shots.entries()) {
    if (s.set !== undefined) {
      for (const m of [...r.statics.list])
        if (['balls', 'wet', 'cars', 'player'].includes(m.tag ?? '')) r.statics.remove(m);
      if (s.set) {
        const [a, b] = s.set.split('/'),
          p = addSet(r, a, b ?? '', road);
        c.pos = p.slice(0, 3) as Vec3;
        c.target = p.slice(3) as Vec3;
        c.cut = true;
        r.frame.set('carPos', -12, a === 'paint' ? road : -999, 396, 0);
      }
    }
    if (s.cam) {
      c.pos = s.cam.slice(0, 3) as Vec3;
      c.target = s.cam.slice(3) as Vec3;
      c.cut = true;
    }
    if (s.hour !== undefined) r.env.hour = s.hour;
    if (s.weather)
      Object.assign(
        r.env.weather,
        { clouds: 0, overcast: 0, rain: 0, snow: 0, snowfall: 0, fog: 0, wetness: 0, puddles: 0 },
        WEATHER[s.weather],
      );
    if (s.fov) c.fovY = s.fov * DEG;
    if (s.ev !== undefined) r.exposure.comp = s.ev;
    if (s.q) r.setQuality(s.q);
    for (const n of (s.off ?? '').split(',')) if (n) r.toggles &= ~(TOGGLE as unknown as Record<string, number>)[n];
    if (s.js) await new Function('r', 'api', s.js)(r, api);
    v = s.drive ?? 0;
    await draw(s.frames ?? 60);
    if (s.err) {
      const own = console.log;
      console.log = (t: string) => log.push(t);
      await compare(r, api, s.err, () => r.render(1 / 60));
      console.log = own;
    }
    if (s.ref) {
      r.toggles &= ~TOGGLE.TAA;
      api.reference().on = true;
      await draw(2);
      api.reference().samples = 0;
      await draw(s.ref);
    }
    if (s.dbg) {
      r.debugView = DEBUG_VIEWS.indexOf(s.dbg as never);
      r.toggles &= ~TOGGLE.TAA;
    }
    r.render(1 / 60);
    const x = (k % cols) * W,
      y = Math.floor(k / cols) * H,
      a = s.crop ?? [0, 0, W, H];
    g.imageSmoothingEnabled = !s.crop;
    g.drawImage(r.gpu.canvas as HTMLCanvasElement, a[0], a[1], a[2], a[3], x, y, W, H);
    if (s.cube) {
      const f = await cube();
      g.fillStyle = '#000';
      g.fillRect(x, y, W, H);
      g.drawImage(f, x, y, W, W / 1.5);
    }
    if (s.around) {
      const [f, t] = await around();
      log.push(t);
      g.fillStyle = '#000';
      g.fillRect(x, y, W, H);
      g.drawImage(f, x, y, W, W / 2);
    }
    if (s.label) {
      g.fillStyle = '#000a';
      g.fillRect(x, y, 16 + g.measureText(s.label).width, 30);
      g.fillStyle = '#fff';
      g.fillText(s.label, x + 8, y + 22);
    }
    if (s.ref) api.reference().on = false;
    r.debugView = 0;
    r.toggles = normal;
  }
  await q.onSubmittedWorkDone();
  return log.length ? log : `${shots.length} pictures`;
}
