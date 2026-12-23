/** The city for the UI lab, read from the game's own files: streets, names, places, routing. No meshes, so it needs no
 *  GPU. */
import { loadCity } from '../city/data';
import { Hoods, Roads } from '../city/query';
import { Router } from '../city/route';
import type { CityApi } from '../game/api';

export async function labCity(base: CityApi, folder: string): Promise<CityApi> {
  const D = await loadCity(folder),
    roads = new Roads(D.edges, D.lanes),
    router = new Router(D.lanes, D.edges, roads),
    hoods = new Hoods(D.hoods, D.index.bounds),
    pois = new Map(D.pois.map(p => [p.id, p]));
  return {
    ...base,
    edges: D.edges,
    nodes: D.nodes,
    lanes: D.lanes,
    signals: D.signals,
    hoods: D.hoods,
    lines: D.lines,
    stops: D.stops,
    pois: D.pois,
    map: D.map,
    bounds: D.index.bounds,
    ready: true,
    poi: id => pois.get(id),
    hoodAt: (x, z) => hoods.at(x, z),
    route: (a, b) => router.find(a, b),
    nearestRoad: (x, z, y, max) => roads.road(x, z, y, max),
    nearestLane: (x, z, y, yaw, max) => roads.lane(x, z, y, yaw, max),
  };
}
