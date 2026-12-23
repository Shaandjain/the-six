/** lab/missions_b.html: the scenes of M08 to M12 in the real city, without having to drive there.
 *  ?id=M08&leg=2&t=4      start the mission, jump over two legs, let it run for four seconds and hold it there for the picture. Without &t it goes on by itself
 *  &eye=6,-3,1.2,8,5,0.8,40   look from a fixed point: metres to the right of the street's middle, ahead of the car, above the ground; the same for the target; degrees
 *  &spot=end              the street &eye counts from: start (default), end, car (where the car is now), own (the car itself, the eye rides along), or a place of data/missions/places.json with &toward=place.
 *                           With :curb after it, metres to the right count from the right curb
 *  &city=test  &hud=0  &without=people,traffic,gi  &hour= &doy= &weather=   (hour and weather override the mission's own)
 *  In the console, and for tools: await mb.leg(), await mb.to(metres), mb.pilot('careful'), await mb.run(seconds),
 *  await mb.until('M.run.k > 1'), mb.look([...], 'end'), and await mb.settle() before a picture is taken */
import { lab, num, params } from './harness';
import { DEG, quat, v3, type Vec3 } from '../core/math';
import type { Ctx, MissionRun, Module } from '../game/api';
import { engageMission, MissionPilot, type STYLES } from '../game/autopilot';
import { createContext, stepFrame } from '../game/context';
import type { Missions } from '../game/missions';
import { street, type Frame } from '../game/missions/parts_world';
import { Path } from '../game/missions/run_route';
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

const without = new Set((params.get('without') ?? '').split(','));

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
    update() {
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
    const all = ctx as any,
      was = slot && all[slot];
    try {
      const m = await g(ctx, ...rest);
      if (slot) all[slot] = m;
      await m.init?.();
      mods.push(m);
      return m;
    } catch (e) {
      console.warn(`[lab] ${path} did not start`, e);
      if (slot) all[slot] = was;
      return null;
    }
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
    say = ctx.hud.subtitle.bind(ctx.hud),
    toast = ctx.hud.toast.bind(ctx.hud);
  ctx.hud.subtitle = (a, b, c) => {
    if (b) log.push(`${ctx.time.toFixed(1)} ${a}: ${b}`);
    say(a, b, c);
  };
  ctx.hud.toast = (a, b, c) => {
    log.push(`${ctx.time.toFixed(1)} ! ${a} ${b ?? ''}`);
    toast(a, b, c);
  };
  ctx.bus.on('collision', e => {
    if (e.speed > 1) log.push(`${ctx.time.toFixed(1)} x ${e.other} ${e.speed.toFixed(1)} m/s`);
  });
  ctx.hud.results = async o => {
    log.push(`${ctx.time.toFixed(1)} = ${o.title} ${o.medal ?? ''} ${o.lines.map(l => l.join(' ')).join(' | ')}`);
    return new Promise(() => {});
  }; // the table would stand in the picture

  let left = 0,
    rate = 2,
    held = false,
    eye: { a: number[]; f: Frame } | null = null,
    arrived: (() => void) | null = null,
    enough: (() => boolean) | null = null,
    dismiss: (() => void) | null = null,
    calm = 0,
    settled: [number, () => void] | null = null;
  const id = params.get('id') ?? 'M08',
    def = M.def(id)!,
    frames = new Map<string, Frame>(),
    owner = {
      ctx,
      at: (p: any, t: any) => M.streets.spot(p, t === undefined ? undefined : M.streets.where(t)),
    } as unknown as MissionRun;
  frames.set('own', {
    put: (right: number, ahead: number) => v3.add(ctx.player.pos, quat.rot(ctx.player.quat, [right, 0, -ahead])),
  } as Frame);
  const frame = (spot: string): Frame => {
    let f = frames.get(spot);
    if (f) return f;
    if (spot === 'car') return street(owner, ctx.player.pos, ctx.player.yaw);
    if (spot === 'start') {
      const s = M.prepare(def).start;
      f = street(owner, s.curb, s.yaw);
    } else if (spot === 'end') {
      const rows = def.routes!,
        way = M.run!.course(rows[rows.length - 1]),
        z = way.at(way.length);
      f = street(owner, z.pos, z.yaw);
    } else f = street(owner, spot, params.get('toward') ?? undefined);
    frames.set(spot, f);
    return f;
  };
  const mb = (w.mb = {
    ctx,
    M,
    log,
    /** lets the game run for so many seconds, then holds it */
    run(seconds: number): Promise<void> {
      left = seconds;
      held = false;
      return new Promise(f => (arrived = f));
    },
    /** steps of 1/60 s between two pictures while it runs: 2, or more for a whole mission in a hurry */
    set rate(n: number) {
      rate = n;
    },
    /** the same until something is true: JavaScript with `mb`, `M` and `ctx` */
    async until(test: string, limit = 90): Promise<void> {
      enough = new Function('mb', 'M', 'ctx', `return ${test}`).bind(null, mb, M, ctx);
      await mb.run(limit);
      enough = null;
    },
    /** lets a pilot drive the mission (careful, quick, fast), or hands the car back (null) */
    pilot(style: keyof typeof STYLES | null) {
      dismiss?.();
      dismiss = style ? engageMission(ctx, new MissionPilot(ctx, style)) : null;
    },
    async put(pos: Vec3, yaw: number): Promise<void> {
      await ctx.city.prefetch(pos);
      ctx.player.teleport([pos[0], ctx.city.ground(pos[0], pos[2], pos[1]).y, pos[2]], yaw);
      ctx.bus.emit('teleport', { pos, yaw });
      r.camera.cut = true;
      await mb.run(0.5);
    },
    /** puts the car where the current leg ends */
    async leg(): Promise<void> {
      const g = M.run?.goal;
      if (!g) throw new Error('nowhere to go');
      const path = M.gps.path;
      await mb.put(g.pos, path ? path.yaw(path.length - 1) : ctx.player.yaw);
    },
    /** puts the car on the current leg, so many metres after its start, or before its end when the number is
     *  negative */
    async to(metres: number): Promise<void> {
      const P = new Path(M.streets.lanePath(M.gps.plan!, { side: 0.6 })),
        s = metres < 0 ? P.length + metres : metres;
      await mb.put(P.at(s), P.yaw(s));
    },
    look(a: number[] | null, spot = 'start') {
      const [at, from] = spot.split(':'),
        f = frame(at),
        k = from === 'curb' ? f.width / 2 : 0;
      eye = a && { a: a.map((v, i) => (i === 0 || i === 3 ? v + k : v)), f };
      r.camera.cut = true;
    },
    hold(on: boolean) {
      held = on;
    },
    /** nothing has been loading for so many frames: the streets are complete and the light has come to rest */
    settle(frames = 40) {
      calm = 0;
      return new Promise<void>(f => (settled = [frames, f]));
    },
  });
  const script = (async () => {
    const s = M.prepare(def).start;
    await ctx.city.prefetch(s.curb);
    ctx.player.teleport([s.curb[0], ctx.city.ground(s.curb[0], s.curb[2], s.curb[1]).y, s.curb[2]], s.yaw);
    ctx.mode = 'drive';
    ctx.bus.emit('mode', { from: 'boot', to: 'drive' });
    void M.start(id);
    while (!M.run) await mb.run(0.05);
    for (let k = num('leg', 0); k > 0; k--) {
      if (!M.run?.goal) await mb.run(4);
      await mb.leg();
    }
    if (params.has('t')) await mb.run(num('t', 0));
    else held = false;
    if (params.has('eye')) mb.look(params.get('eye')!.split(',').map(Number), params.get('spot') ?? 'start');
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
    if (left > 0) {
      for (let i = 0; i < rate && left > 0; i++) {
        left -= 1 / 60;
        tick(1 / 60, 1);
        if (enough?.()) left = 0;
      }
      if (left <= 0) {
        left = 0;
        held = true;
        arrived?.();
      }
    } else tick(dt, held ? 0 : 1);
    calm = r.loading ? 0 : calm + 1;
    if (settled && calm >= settled[0]) {
      settled[1]();
      settled = null;
    }
    if (params.has('hour')) r.env.hour = num('hour', 12);
    if (!eye) return;
    const [x, a, y, tx, ta, ty, fov] = eye.a,
      p = eye.f.put(x, a),
      q = eye.f.put(tx, ta),
      c = r.camera;
    c.pos = [p[0], p[1] + y, p[2]] as Vec3;
    c.target = [q[0], q[1] + ty, q[2]];
    c.fovY = (fov ?? 45) * DEG;
  };
});
