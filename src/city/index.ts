/** The city module: data, streaming, queries, routing and signals behind the CityApi of src/game/api.ts.
 *  ?city=test plays in public/city_test, the synthetic city of tools/city/fake_city.py. */
import type { CityApi, Ctx, Poi } from '../game/api';
import { loadCity, type CityData } from './data';
import { Ground, Hoods, Roads } from './query';
import { Router } from './route';
import { signalState } from './signals';
import { Streamer, TUNE } from './stream';

export interface City extends CityApi {
  data: CityData;
  stream: Streamer;
  router: Router;
  tune: typeof TUNE;
}

export async function createCity(
  ctx: Ctx,
  base = '/city' + (new URLSearchParams(location.search).get('city')?.replace(/^/, '_') ?? ''),
): Promise<City> {
  const D = await ctx.r.track(loadCity(base)),
    ground = new Ground(D.terrain, D.index),
    roads = new Roads(D.edges, D.lanes),
    router = new Router(D.lanes, D.edges, roads),
    hoods = new Hoods(D.hoods, D.index.bounds),
    pois = new Map(D.pois.map(p => [p.id, p])),
    LM = ctx.r.modules.landmarks;
  // buildings that a hand-built landmark replaces are left out of every mesh
  await Promise.race([LM?.ready, new Promise(f => setTimeout(f, LM ? 8000 : 0))]);
  const hidden = LM ? replaced(D, LM.replaced) : null,
    stream = new Streamer(ctx, D, ground, hidden);
  return {
    name: 'city',
    data: D,
    stream,
    router,
    tune: TUNE,
    edges: D.edges,
    nodes: D.nodes,
    lanes: D.lanes,
    signals: D.signals,
    pois: D.pois,
    hoods: D.hoods,
    walkNodes: D.walkNodes,
    walkEdges: D.walkEdges,
    stops: D.stops,
    lines: D.lines,
    map: D.map,
    bounds: D.index.bounds,
    get ready() {
      return stream.ready;
    },
    async init() {
      ctx.r.modules.facades?.setBuildings(D.buildings);
      LM?.addColliders(ctx.physics);
      stream.start();
      ctx.bus.emit('city', {});
      if (new URLSearchParams(location.search).has('at')) return;
      const { pos, yaw } = D.index.spawn;
      await stream.prefetch(pos);
      ctx.player.teleport([pos[0], ground.at(pos[0], pos[2], pos[1]).y, pos[2]], yaw);
    },
    update: (_dt, real) => stream.update(real, ctx.mode === 'boot' || ctx.player.control === 0),
    dispose: () => stream.dispose(),
    ground: (x, z, y) => ground.at(x, z, y),
    covered: p => ground.covered(p),
    nearestRoad: (x, z, y, max) => roads.road(x, z, y, max),
    nearestLane: (x, z, y, yaw, max) => roads.lane(x, z, y, yaw, max),
    hoodAt: (x, z) => hoods.at(x, z),
    poi: (id): Poi | undefined => pois.get(id),
    signalState: (s, g) => signalState(D.signals, s, g, ctx.time),
    prefetch: p => stream.prefetch(p),
    route: (a, b) => {
      const p = ctx.player;
      return router.find(a, b, Math.hypot(a[0] - p.pos[0], a[2] - p.pos[2]) < 8 ? p.yaw : NaN);
    },
  };
}

function replaced(D: CityData, R: { buildings: Set<number>; footprints: { ring: [number, number][] }[] }): Uint8Array {
  const { cid, cx, cz } = D.buildings,
    out = new Uint8Array(D.count),
    rings = R.footprints.map(f => ({
      r: f.ring,
      x0: Math.min(...f.ring.map(p => p[0])),
      x1: Math.max(...f.ring.map(p => p[0])),
      z0: Math.min(...f.ring.map(p => p[1])),
      z1: Math.max(...f.ring.map(p => p[1])),
    }));
  const inside = (r: [number, number][], x: number, z: number) => {
    let c = false;
    for (let i = 0, k = r.length - 1; i < r.length; k = i++)
      if (r[i][1] > z !== r[k][1] > z && x < r[i][0] + ((z - r[i][1]) / (r[k][1] - r[i][1])) * (r[k][0] - r[i][0]))
        c = !c;
    return c;
  };
  for (let i = 0; i < D.count; i++) {
    const x = cx[i],
      z = cz[i];
    if (
      (cid[i] && R.buildings.has(cid[i])) ||
      rings.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inside(q.r, x, z))
    )
      out[i] = 1;
  }
  return out;
}
