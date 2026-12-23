/** lab/city.html: the streamed city without a car. Fly with WASD, Q, E, Shift and the mouse.
 *  ?city=test            synthetic test city
 *  ?at=<poi>|x,z[,yaw]   where to stand; up=metres above the road (1.4), tilt=degrees (-2), or the usual cam=x,y,z,tx,ty,tz
 *  ?show=lanes,walks,signals,props,stops,pois,roads,tiles
 *  ?route=<poi>|x,z      draws the way there
 *  ?run=<poi>|x,z;...    drives the camera along the streets, kmh=200; results in window.__run
 *  ?tour=40              jumps through that many POIs; results in window.__run
 *  ?without=gi,props     leave render modules out
 *  Pictures that differ only in place, camera, time, weather or debug view come out of one page (see Lab.reuse). */
import { gamelab } from './gamelab';
import { num, params } from './harness';
import { createCity } from '../city/index';
import { overlay } from './city_overlay';
import { drive, tour } from './city_runs';
import type { Vec3 } from '../core/math';

const MODULES = import.meta.glob([
  '../materials/index.ts',
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
]) as Record<string, () => Promise<Record<string, (...a: unknown[]) => unknown>>>;

const ORDER = [
    'materials',
    'sky',
    'gi',
    'reflections',
    'post',
    'city/facades',
    'city/kit',
    'landmarks',
    'props',
    'vegetation',
  ],
  without = (params.get('without') ?? '').split(',');

params.set('town', '0');
if (params.has('run') || params.has('tour')) params.set('seq', '1'); // real time, not 1/60 s per frame

await gamelab(async (ctx, L) => {
  const { r } = L;
  for (const path of ORDER) {
    const name = path.split('/').pop()!,
      load = MODULES[`../${path}/index.ts`];
    if (!load || without.includes(name)) continue;
    try {
      r.modules[name] = await (await load())['install' + name[0].toUpperCase() + name.slice(1)](r, ctx);
    } catch (e) {
      console.error(`[lab] ${name}: ${(e as Error).stack ?? e}`);
    }
  }
  const city = (ctx.city = await createCity(ctx)),
    c = r.camera,
    lines = overlay(ctx, city, new Set((params.get('show') ?? '').split(',')));
  await city.init!();
  const place = (s: string): [Vec3, number] => {
    const p = city.poi(s),
      n = s.split(',').map(Number);
    return p
      ? [p.pos, p.yaw]
      : n.length >= 2
        ? [[n[0], city.ground(n[0], n[1]).y, n[1]], n[2] ?? 0]
        : [city.data.index.spawn.pos, city.data.index.spawn.yaw];
  };
  const stand = (p: Vec3, yaw: number) => {
    const tilt = (num('tilt', -2) * Math.PI) / 180,
      y = city.ground(p[0], p[2], p[1]).y + num('up', 1.4);
    c.pos = [p[0], y, p[2]];
    c.target = [
      p[0] - Math.sin(yaw) * Math.cos(tilt) * 10,
      y + Math.sin(tilt) * 10,
      p[2] - Math.cos(yaw) * Math.cos(tilt) * 10,
    ];
    c.cut = true;
    ctx.player.teleport([p[0], y, p[2]], yaw);
  };
  /** goes where the parameters say; with cam= the city is loaded around the camera, not around the start */
  const go = async () => {
    const eye = params.has('at') ? undefined : params.get('cam')?.split(',').map(Number),
      [p, yaw] = eye?.length === 6 ? [eye.slice(0, 3) as Vec3, 0] : place(params.get('at') ?? '');
    await city.prefetch(p);
    stand(p, yaw);
    return p;
  };
  const p = await go();
  let move: ((dt: number) => void) | null = null;
  L.reuse = ['at', 'up', 'tilt'];
  L.view = async () => {
    await go();
  };
  if (params.has('route')) {
    const t = performance.now(),
      way = city.route(p, place(params.get('route')!)[0]);
    console.log(
      `[lab] route ${(performance.now() - t).toFixed(1)} ms, ${way ? `${way.length.toFixed(0)} m, ${city.router.visited} states, ${way.turns.map(q => `${q.s.toFixed(0)} m ${q.dir} ${q.road}`).join('; ')}` : 'none'}`,
    );
    lines.route = way?.pts ?? null;
  }
  if (params.has('run'))
    move = drive(ctx, city, params.get('run')!, num('kmh', 200), q => {
      if (params.has('show')) lines.route = q;
    });
  if (params.has('tour')) void tour(ctx, city, num('tour', 40), stand);
  return [
    {
      name: 'lab',
      update(dt) {
        move?.(dt);
        ctx.player.pos = [...c.pos];
      },
    },
    { name: 'city', update: city.update },
    { name: 'lines', update: () => requestAnimationFrame(() => lines.draw()) },
  ];
});
