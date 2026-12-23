/** lab/missions.html: one mission in the real engine with the real car, by hand or by script.
 *  ?id=M01                start this mission at once (without id: the free city with everything on the map)
 *  &auto=1                the pilot drives; &style=careful|quick|fast
 *  &city=real             the real city instead of the test city
 *  &skip=20               run so many game seconds without drawing before the first picture
 *  &modules=traffic,people,audio   add modules that are heavy or unfinished
 *  &log=0                 hide the log at the lower left. window.__missions holds the log and the results for tools */
import { gamelab } from './gamelab';
import { num, params } from './harness';
import { createCamera } from '../camera';
import { quat, type Vec3 } from '../core/math';
import type { Ctx, Module } from '../game/api';
import { engageMission, MissionPilot, STYLES } from '../game/autopilot';
import { createInput } from '../game/input';
import { createMissions } from '../game/missions';
import { createWeather } from '../game/weather';
import { MAT } from '../materials/table';
import { createPhysics, createPlayer } from '../physics';
import { MeshBuilder } from '../render/instances';
import type { SimLog } from './missions_sim';

const FILES = import.meta.glob([
  '../fx/index.ts',
  '../car/index.ts',
  '../traffic/index.ts',
  '../people/index.ts',
  '../ui/index.ts',
  '../audio/index.ts',
  '../city/index.ts',
  '../props/index.ts',
  '../materials/index.ts',
  '../city/facades/index.ts',
]);

const load = async (p: string, f: string): Promise<any> => {
  const k = `../${p}/index.ts`;
  if (!FILES[k]) return null;
  try {
    return ((await FILES[k]()) as any)[f] ?? null;
  } catch (e) {
    console.warn(`[lab] ${p} does not load yet`, e);
    return null;
  }
};

/** Shows where the car is while the car module is missing: a wedge with a cabin */
function wedge(ctx: Ctx): Module {
  const I = ctx.r.instances,
    b = new MeshBuilder();
  b.box([0, 0.52, 0], [0.92, 0.26, 2.26], MAT.steel, 0xffb03810);
  b.box([0, 0.98, 0.25], [0.66, 0.24, 1.15], MAT.steel, 0xff181818);
  b.box([0, 1.32, 2.0], [0.92, 0.02, 0.17], MAT.steel, 0xff181818);
  for (const x of [-0.8, 0.8])
    for (const z of [-1.24, 1.22]) b.box([x, 0.34, z], [0.13, 0.33, 0.33], MAT.asphalt, 0xff202020);
  const block = I.addBlock(
    I.defineType({
      name: 'lab-wedge',
      parts: [
        {
          surface: 'mesh_basic',
          lods: [{ mesh: I.addMesh(...(Object.values(b.build()) as [Float32Array, Uint32Array])), maxDist: 900 }],
        },
      ],
    }),
    1,
    true,
  );
  return {
    name: 'car',
    late() {},
    update() {
      const p = ctx.player;
      I.set(block, 0, p.pos, p.quat, 1);
      I.commit(block);
    },
  };
}

/** Markers while the fx module is missing: a ring of posts */
function posts(ctx: Ctx) {
  const I = ctx.r.instances,
    b = new MeshBuilder();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.box([Math.cos(a), 0.12, Math.sin(a)], [0.035, 0.12, 0.035], MAT.paint_yellow, 0xff20c0ff);
  }
  const type = I.defineType({
    name: 'lab-posts',
    parts: [
      {
        surface: 'mesh_basic',
        lods: [{ mesh: I.addMesh(...(Object.values(b.build()) as [Float32Array, Uint32Array])), maxDist: 900 }],
      },
    ],
  });
  ctx.fx.marker = (p: Vec3, o) => {
    const block = I.addBlock(type, 1, true),
      put = (q: Vec3) => {
        I.set(block, 0, [q[0], q[1], q[2]], quat.identity(), o.radius);
        I.commit(block);
      };
    put(p);
    return { move: put, remove: () => I.removeBlock(block) };
  };
}

await gamelab(async (ctx, L) => {
  const extra = new Set((params.get('modules') ?? '').split(',').filter(Boolean)),
    real = params.get('city') === 'real',
    log: SimLog[] = [],
    mods: Module[] = [],
    add = <T extends Module>(slot: keyof Ctx | null, m: T) => {
      if (slot) (ctx as any)[slot] = m;
      mods.push(m);
      return m;
    };
  const gfx = async (p: string, f: string, key: string) => {
    const g = await load(p, f);
    if (g)
      try {
        L.r.modules[key] = await (g.length > 1 ? g(L.r, ctx) : g(L.r));
      } catch (e) {
        console.warn(`[lab] ${p} did not start`, e);
      }
  };
  await gfx('materials', 'installMaterials', 'materials');
  if (extra.has('facades')) await gfx('city/facades', 'installFacades', 'facades');
  if (extra.has('props')) await gfx('props', 'installProps', 'props');
  add('input', createInput(ctx));
  add('weather', createWeather(ctx));
  ctx.weather.dayRate = 0;
  add('physics', createPhysics(ctx));
  add('player', createPlayer(ctx) as any);
  const car = await load('car', 'createCar');
  add(null, car && !params.has('wedge') ? await car(ctx) : wedge(ctx));
  for (const [k, f] of [
    ['traffic', 'createTraffic'],
    ['people', 'createPeople'],
  ] as const)
    if (extra.has(k)) {
      const g = await load(k, f);
      if (g) add(k, await g(ctx));
    }
  const M = add('missions', createMissions(ctx));
  M.save.volatile = true;
  if (!params.has('save')) M.save.reset();
  add('camera', createCamera(ctx));
  const fx = await load('fx', 'createFx');
  if (fx) add('fx', await fx(ctx));
  else posts(ctx);
  const city = await load('city', 'createCity');
  add('city', await city(ctx, real ? '/city' : '/city_test'));
  if (extra.has('audio')) {
    const g = await load('audio', 'createAudio');
    if (g) add('audio', await g(ctx));
  }
  const hudF = await load('ui', 'createHud');
  if (hudF) {
    ctx.hud = await hudF(ctx);
    mods.push({
      name: 'hud',
      async init() {
        await ctx.hud.init?.();
      },
      late(dt, r) {
        ctx.hud.update?.(r, r);
        ctx.hud.late?.(dt, r);
      },
    });
  }
  // the log: everything that is said, shown or reported
  const note = (kind: SimLog['kind'], text: string) => {
      log.push({ t: +ctx.time.toFixed(2), kind, text });
    },
    H = ctx.hud,
    wrap = <K extends 'toast' | 'subtitle' | 'objective'>(
      k: K,
      kind: SimLog['kind'],
      f: (a: any[]) => string | null,
    ) => {
      const o = (H[k] as any).bind(H);
      (H as any)[k] = (...a: any[]) => {
        const t = f(a);
        if (t) note(kind, t);
        return o(...a);
      };
    };
  wrap('toast', 'toast', a => `${a[0]}: ${a[1] ?? ''}`);
  wrap('subtitle', 'say', a => (a[1] ? `${a[0]}: ${a[1]}` : null));
  wrap('objective', 'objective', a => a[0]);
  const results = H.results.bind(H);
  H.results = async o => {
    note('results', `${o.title} [${o.medal ?? 'no medal'}] ${o.lines.map(l => l.join(' ')).join(' | ')}`);
    return params.has('auto') ? 'continue' : results(o);
  };
  ctx.bus.on('mission', e => note('event', `mission ${e.id} ${e.phase} ${e.reason ?? ''}`));
  ctx.bus.on('collision', e => {
    if (e.speed > 2) note('event', `hit ${e.other} ${e.speed.toFixed(1)} m/s`);
  });
  if (params.get('log') !== '0') {
    const box = document.createElement('pre');
    box.style.cssText =
      'position:absolute;right:12px;top:12px;margin:0;font:10px/1.35 ui-monospace,monospace;color:#fff;background:#0007;padding:5px 7px;max-width:33vw;white-space:pre-wrap';
    if (params.has('log')) ctx.ui.append(box);
    mods.push({
      name: 'lablog',
      late() {
        const r = M.run,
          p = ctx.player;
        box.textContent =
          `${M.active?.id ?? 'free'}  t ${r ? r.clock.t.toFixed(1) : '-'}  +${r?.clock.penalty ?? 0}  left ${r ? r.left.toFixed(0) : '-'} m  ${(p.speed * 3.6).toFixed(0)} km/h  ${H.name}\n` +
          log
            .slice(-9)
            .map(l => `${l.t.toFixed(1)} ${l.kind} ${l.text}`)
            .join('\n');
      },
    });
  }
  const id = params.get('id'),
    w = window as any;
  w.__missions = { log, M, ctx, done: false };
  ctx.bus.on('mission', e => {
    if (e.phase === 'complete' || e.phase === 'fail') w.__missions.done = true;
  });
  mods.push({
    name: 'starter',
    update: (() => {
      let begun = false;
      return (dt: number) => {
        if (begun || dt <= 0 || !ctx.city.ready) return;
        begun = true;
        ctx.bus.emit('mode', { from: 'boot', to: 'drive' });
        if (params.has('auto'))
          engageMission(ctx, new MissionPilot(ctx, (params.get('style') as keyof typeof STYLES) ?? 'careful'));
        if (id) {
          const d = M.def(id);
          if (d) {
            const s = M.prepare(d).start;
            ctx.player.teleport(s.curb, s.yaw);
          }
          void M.start(id);
        }
      };
    })(),
  });
  // fast forward without drawing: the city keeps loading around the car because its update runs too
  const skip = num('skip', 0);
  if (skip > 0) w.__missions.skip = skip;
  return mods;
});
