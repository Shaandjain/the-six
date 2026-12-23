/** lab/missions_c.html: the storyboard of M13 to M17. The test pilot plays the mission, hardly anything is drawn until a moment comes, and there it is held for the picture.
 *  ?id=M15&at=catch+2     two seconds after the line 'catch' has been said. Also: at=12 (seconds), at=stage 1+3, at=end+2 (after the mission has been counted),
 *                           at=:ctx.player.speed>20  (anything that becomes true, with run, ctx and M)
 *  &leg=2                 jump over two legs first    &style=careful|quick|fast    &city=test    &keep=1  do not hold, play on from there
 *  &eye=2.4,1.2,-6,0,1,0,40   look from a point in the car's frame (right, up, back) at another one, degrees; &from=x,y,z,tx,ty,tz,fov does the same in the world
 *  &hud=0  &without=people,traffic,gi  &hour= &weather=  (these override the mission's own)
 *  For tools: await mc.until('catch+2'), await mc.leg(), mc.look([...]), mc.from([...]), mc.log */
import { lab, num, params, WEATHER } from './harness';
import { DEG, quat, v3, type Vec3 } from '../core/math';
import type { Ctx, Module } from '../game/api';
import { engageMission, MissionPilot, STYLES } from '../game/autopilot';
import { createContext, stepFrame } from '../game/context';
import type { Missions } from '../game/missions';
import { createWeather } from '../game/weather';
import { MAT } from '../materials/table';
import { MeshBuilder } from '../render/instances';

const FILES = import.meta.glob([
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../materials/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
  '../car/index.ts',
  '../physics/index.ts',
  '../game/input.ts',
  '../camera/index.ts',
  '../city/index.ts',
  '../traffic/index.ts',
  '../people/index.ts',
  '../fx/index.ts',
  '../game/missions/index.ts',
  '../ui/index.ts',
]);

const without = new Set((params.get('without') ?? '').split(',')),
  list = (k: string) => params.get(k)?.split(',').map(Number) ?? null;

const load = async (path: string, f: string): Promise<any> => {
  const k = path.endsWith('.ts') ? `../${path}` : `../${path}/index.ts`;
  if (without.has(path) || !FILES[k]) return null;
  try {
    return ((await FILES[k]()) as any)[f] ?? null;
  } catch (e) {
    console.warn(`[lab] ${path} does not load`, e);
    return null;
  }
};

/** stands in for the car while its module is missing */
function wedge(ctx: Ctx): Module {
  const I = ctx.r.instances,
    b = new MeshBuilder();
  b.box([0, 0.52, 0], [0.92, 0.2, 2.26], MAT.steel, 0xffb03810);
  b.box([0, 1, 0.3], [0.62, 0.26, 1.1], MAT.steel, 0xff181818);
  b.box([0, 1.24, 2.0], [0.88, 0.02, 0.2], MAT.steel, 0xff181818);
  for (const x of [-0.8, 0.8])
    for (const z of [-1.24, 1.22]) b.box([x, 0.34, z], [0.13, 0.33, 0.33], MAT.rubber, 0xff202020);
  const { vertices, indices } = b.build(),
    block = I.addBlock(
      I.defineType({
        name: 'lab-wedge',
        parts: [{ surface: 'mesh_basic', lods: [{ mesh: I.addMesh(vertices, indices), maxDist: 900 }] }],
      }),
      1,
      true,
    );
  return {
    name: 'car',
    late() {
      const p = ctx.player;
      I.set(block, 0, p.pos, p.quat, 1);
      I.commit(block);
    },
  };
}

await lab(async L => {
  const { r } = L,
    ui = document.createElement('div');
  ui.id = 'ui';
  ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  document.body.append(ui);
  if (params.get('hud') === '0') ui.style.display = 'none';
  const ctx = createContext(L.gpu, r, L.canvas, ui),
    mods: Module[] = [],
    w = window as any;
  w.__ctx = ctx;
  for (const [p, f, key] of [
    ['materials', 'installMaterials'],
    ['sky', 'installSky'],
    ['gi', 'installGi'],
    ['reflections', 'installReflections'],
    ['post', 'installPost'],
    ['city/facades', 'installFacades', 'facades'],
    ['city/kit', 'installKit', 'kit'],
    ['landmarks', 'installLandmarks'],
    ['props', 'installProps'],
    ['vegetation', 'installVegetation'],
  ]) {
    const g = await load(p, f);
    if (g)
      try {
        r.modules[key ?? p] = await (g.length > 1 ? g(r, ctx) : g(r));
      } catch (e) {
        console.warn(`[lab] ${p} did not start`, e);
      }
  }
  const add = async (slot: keyof Ctx | null, path: string, f: string, ...rest: unknown[]) => {
    const g = await load(path, f);
    if (!g) return null;
    const m = await g(ctx, ...rest);
    if (slot) (ctx as any)[slot] = m;
    mods.push(m);
    await m.init?.();
    return m;
  };
  const hudF = await load('ui', 'createHud');
  if (hudF) {
    ctx.hud = await hudF(ctx);
    await ctx.hud.init?.();
  }
  await add('input', 'game/input.ts', 'createInput');
  mods.push((ctx.weather = createWeather(ctx)));
  ctx.weather.dayRate = 0;
  await add('physics', 'physics', 'createPhysics');
  await add('player', 'physics', 'createPlayer');
  if (!(await add(null, 'car', 'createCar'))) mods.push(wedge(ctx));
  await add('traffic', 'traffic', 'createTraffic');
  await add('people', 'people', 'createPeople');
  const M = (await add('missions', 'game/missions', 'createMissions')) as Missions;
  M.save.volatile = true;
  M.save.reset();
  await add('camera', 'camera', 'createCamera');
  await add('fx', 'fx', 'createFx');
  await add('city', 'city', 'createCity', params.get('city') === 'test' ? '/city_test' : '/city');
  const log: string[] = [],
    put = (s: string) => log.push(`${ctx.time.toFixed(1)} ${s}`),
    say = ctx.hud.subtitle.bind(ctx.hud),
    toast = ctx.hud.toast.bind(ctx.hud);
  let ended = false,
    failed = '';
  ctx.hud.subtitle = (a, b, c) => {
    if (b) put(`${a}: ${b}`);
    say(a, b, c);
  };
  ctx.hud.toast = (a, b, c) => {
    put(`! ${a} ${b ?? ''}`);
    toast(a, b, c);
  };
  ctx.hud.results = async o => {
    put(`= ${o.title} ${o.medal ?? ''} ${o.lines.map(l => l.join(' ')).join(' | ')}`);
    return new Promise(() => {});
  }; // the table would stand in the picture
  ctx.bus.on('mission', e => {
    put(`mission ${e.phase} ${e.reason ?? ''}`);
    if (e.phase === 'fail') failed = e.reason ?? 'failed';
  });
  // the game runs faster than the wall clock here: whoever waits for a fade waits in game time
  const veils: { t: number; f(): void }[] = [],
    fade = ctx.hud.fade.bind(ctx.hud);
  ctx.hud.fade = (to, s) => {
    void fade(to, s);
    return new Promise<void>(f => {
      veils.push({ t: ctx.time + s, f });
    });
  };
  mods.push({
    name: 'veils',
    update() {
      for (const q of veils.splice(0))
        if (ctx.time >= q.t) q.f();
        else veils.push(q);
    },
  });

  type Test = () => boolean;
  const id = params.get('id') ?? 'M15',
    def = M.def(id)!;
  let wait: { test: Test; plus: number; met: boolean; done(): void } | null = null,
    held = false,
    eye = list('eye'),
    from = list('from');
  const parse = (at: string): [Test, number] => {
    const i = at.lastIndexOf('+'),
      n = i > 0 ? Number(at.slice(i + 1)) : NaN,
      name = isNaN(n) ? at : at.slice(0, i),
      plus = isNaN(n) ? 0 : n;
    if (at.trim() && !isNaN(Number(at))) return [() => true, Number(at)];
    if (name[0] === ':') {
      const f = new Function('run', 'ctx', 'M', `return ${name.slice(1)}`);
      return [() => !!M.run && !!f(M.run, ctx, M), plus];
    }
    const k = /^stage (\d+)$/.exec(name);
    if (k) return [() => (M.run?.ses.snap?.k ?? -1) >= Number(k[1]), plus];
    return name === 'end' ? [() => ended, plus] : [() => !!M.run?.ses.heard.has(name), plus];
  };
  const mc = (w.mc = {
    ctx,
    M,
    log,
    get held() {
      return held;
    },
    get failed() {
      return failed;
    },
    /** plays until then and holds */
    until(at: string) {
      const [test, plus] = parse(at);
      held = false;
      return new Promise<string>(f => {
        wait = { test, plus, met: false, done: () => f(log.slice(-1)[0] ?? '') };
      });
    },
    /** puts the car where the current leg ends */
    async leg() {
      for (let i = 0; i < 40 && !M.run?.goal; i++) await mc.until('0.5');
      const g = M.run?.goal;
      if (!g) throw new Error('nowhere to go');
      await ctx.city.prefetch(g.pos);
      const path = M.gps.path,
        yaw = path ? path.yaw(path.length - 1) : ctx.player.yaw;
      ctx.player.teleport([g.pos[0], ctx.city.ground(g.pos[0], g.pos[2], g.pos[1]).y, g.pos[2]], yaw);
      ctx.bus.emit('teleport', { pos: g.pos, yaw });
      r.camera.cut = true;
      await mc.until('0.5');
    },
    look(a: number[] | null) {
      eye = a;
      from = null;
      r.camera.cut = true;
    },
    from(a: number[] | null) {
      from = a;
      eye = null;
      r.camera.cut = true;
    },
    hold(on: boolean) {
      held = on;
    },
  });
  const script = (async () => {
    const s = M.prepare(def).start;
    await ctx.city.prefetch(s.curb);
    ctx.player.teleport([s.curb[0], ctx.city.ground(s.curb[0], s.curb[2], s.curb[1]).y, s.curb[2]], s.yaw);
    ctx.mode = 'drive';
    ctx.bus.emit('mode', { from: 'boot', to: 'drive' });
    engageMission(ctx, new MissionPilot(ctx, (params.get('style') as keyof typeof STYLES) ?? 'careful'));
    void M.start(id);
    for (let k = num('leg', 0); k > 0; k--) await mc.leg();
    if (params.has('at')) await mc.until(params.get('at')!);
    if (params.has('keep') || !params.has('at')) held = false;
  })();
  r.track(
    script.catch(e => {
      console.error(e);
      throw e;
    }),
  ); // no picture before that
  if (hudF)
    mods.push({
      name: 'hud',
      late(_dt, real) {
        ctx.hud.update?.(real, real);
        ctx.hud.late?.(real, real);
      },
    });
  const st = { acc: 0 },
    tick = (dt: number, speed: number) => {
      (r as any).render = () => {};
      try {
        stepFrame(ctx, mods, st, dt, speed);
      } finally {
        delete (r as any).render;
      }
    };
  return dt => {
    // a quarter of a second of game after game between two pictures, but never faster than the street arrives
    if (wait) {
      const t0 = performance.now();
      do {
        tick(1 / 60, 1);
        ended ||= !!M.run?.result;
        if (failed) {
          held = true;
          const f = wait.done;
          wait = null;
          put('it is over');
          f();
          break;
        }
        wait.met ||= wait.test();
        if (wait.met && (wait.plus -= 1 / 60) <= 0) {
          held = true;
          const f = wait.done;
          wait = null;
          r.camera.cut = true;
          f();
          break;
        }
      } while (performance.now() - t0 < 180 && ctx.city.ready);
    } else tick(dt, held ? 0 : 1);
    if (params.has('hour')) r.env.hour = num('hour', 12);
    if (params.has('weather'))
      Object.assign(
        r.env.weather,
        { rain: 0, snow: 0, snowfall: 0, wetness: 0, puddles: 0, fog: 0 },
        WEATHER[params.get('weather')!],
      );
    if (!eye && !from) return;
    const c = r.camera,
      p = ctx.player,
      a = (eye ?? from)!,
      P = (v: number[]): Vec3 => (eye ? v3.add(p.pos, quat.rot(quat.fromYaw(p.yaw), v as Vec3)) : (v as Vec3));
    c.pos = P(a.slice(0, 3));
    c.target = P(a.slice(3, 6));
    c.fovY = (a[6] ?? 45) * DEG;
  };
});
