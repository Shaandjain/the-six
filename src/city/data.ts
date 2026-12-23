/** Loads what is known about the whole city at once (index.json, global.pack, buildings.pack) and turns it into the
 *  types of src/game/api.ts. File layout: docs/modules/world-format.md. The per-tile files are read by tile.worker.ts.
 */
import { packLoad, type PackArray } from '../core/pack';
import type { Vec3 } from '../core/math';
import type {
  CityMap,
  Lane,
  MapShapes,
  Poi,
  RoadEdge,
  RoadNode,
  Signal,
  TransitLine,
  TransitStop,
  WalkEdge,
  WalkNode,
} from '../game/api';

export interface TileRow {
  ix: number;
  iz: number;
  ymin: number;
  ymax: number;
  bytes: number;
  lod: number;
}

export interface CityIndex {
  version: number;
  stamp: string;
  tile: number;
  tiles: TileRow[];
  propTypes: string[];
  bounds: { min: [number, number]; max: [number, number] };
  spawn: { pos: Vec3; yaw: number };
}

/** Coarse terrain: y = natural ground (3 m below the surface where there is water), cls = land class */
export interface Terrain {
  x0: number;
  z0: number;
  step: number;
  w: number;
  h: number;
  y: Float32Array;
  cls: Uint8Array;
}

export interface CityData {
  base: string;
  index: CityIndex;
  strings: string[];
  terrain: Terrain;
  region: Float32Array;
  edges: RoadEdge[];
  nodes: RoadNode[];
  lanes: Lane[];
  signals: Signal[];
  walkNodes: WalkNode[];
  walkEdges: WalkEdge[];
  stops: TransitStop[];
  lines: TransitLine[];
  pois: Poi[];
  hoods: { name: string; poly: Float32Array }[];
  map: CityMap;
  /** arrays of buildings.pack, one entry per building */
  buildings: Record<string, PackArray>;
  buildingNames: string[];
  count: number;
}

const KIND = ['car', 'streetcar', 'mixed', 'bike', 'parking'] as const,
  TURN = ['S', 'L', 'R', 'U'] as const,
  GROUP = ['car', 'left', 'walk', 'streetcar', 'bike'] as const,
  WALK = ['sidewalk', 'crosswalk', 'path', 'square'] as const,
  STOP = ['streetcar', 'bus', 'subway', 'go', 'ferry'] as const;

export const polyLength = (p: Float32Array) => {
  let L = 0;
  for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]);
  return L;
};

export async function loadCity(base: string): Promise<CityData> {
  const r = await fetch(`${base}/index.json`, { cache: 'no-cache' });
  if (!r.ok || !r.headers.get('content-type')?.includes('json'))
    throw new Error(
      `${base}/index.json is missing: run tools/city/pack_city.py, or open the test city with ?city=test`,
    );
  const index = (await r.json()) as CityIndex;
  if (index.version !== 1) throw new Error(`${base}: city format ${index.version}, this build reads version 1`);
  const [g, b] = await Promise.all([
      packLoad(`${base}/global.pack?${index.stamp}`),
      packLoad(`${base}/buildings.pack?${index.stamp}`),
    ]),
    A = g.arrays as Record<string, any>,
    m = g.meta,
    str = m.strings as string[];
  const opt = (k: string, C: any) => A[k] ?? new C(0),
    slice = <T extends PackArray>(at: Uint32Array, v: T, w: number, i: number) =>
      v.subarray(at[i] * w, at[i + 1] * w) as T,
    v3 = (a: Float32Array, i: number): Vec3 => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];

  const nodes: RoadNode[] = Array.from({ length: A.node_signal.length }, (_, id) => ({
    id,
    pos: v3(A.node_pos, id),
    edges: [],
    signal: A.node_signal[id],
  }));
  const edges: RoadEdge[] = Array.from({ length: A.edge_cls.length }, (_, id) => {
    const pts = slice<Float32Array>(A.edge_pts_at, A.edge_pts, 3, id),
      a = A.edge_ab[id * 2],
      b = A.edge_ab[id * 2 + 1];
    nodes[a].edges.push(id);
    if (b !== a) nodes[b].edges.push(id);
    return {
      id,
      a,
      b,
      name: str[A.edge_name[id]],
      cls: A.edge_cls[id],
      limit: A.edge_limit[id],
      lanes: A.edge_lanes[id * 2] + A.edge_lanes[id * 2 + 1],
      oneway: (A.edge_flags[id] & 1) > 0,
      length: polyLength(pts),
      width: A.edge_width[id],
      layer: A.edge_layer[id],
      pts,
      hood: A.edge_hood[id],
    };
  });
  const lanes: Lane[] = Array.from({ length: A.lane_edge.length }, (_, id) => {
    const pts = slice<Float32Array>(A.lane_pts_at, A.lane_pts, 3, id);
    return {
      id,
      edge: A.lane_edge[id],
      dir: A.lane_dir[id],
      pts,
      length: polyLength(pts),
      limit: A.lane_limit[id],
      left: A.lane_side[id * 2],
      right: A.lane_side[id * 2 + 1],
      next: Array.from(slice<Uint32Array>(A.lane_next_at, A.lane_next, 1, id)),
      kind: KIND[A.lane_kind[id]],
      stop: A.lane_stop[id],
      signal: A.lane_signal[id],
      group: A.lane_group[id],
      turn: TURN[A.lane_turn[id]],
    };
  });
  const signals: Signal[] = Array.from({ length: A.sig_time ? A.sig_time.length / 2 : 0 }, (_, id) => ({
    id,
    pos: v3(A.sig_pos, id),
    cycle: A.sig_time[id * 2],
    offset: A.sig_time[id * 2 + 1],
    groups: Array.from({ length: A.sig_groups_at[id + 1] - A.sig_groups_at[id] }, (_, k) => {
      const i = A.sig_groups_at[id] + k;
      return {
        green: [A.sig_groups[i * 3], A.sig_groups[i * 3 + 1]] as [number, number],
        yellow: A.sig_groups[i * 3 + 2],
        kind: GROUP[A.sig_group_kind[i]],
        yaw: A.sig_group_yaw[i],
      };
    }),
  }));
  const walkNodes: WalkNode[] = Array.from({ length: opt('walk_pos', Float32Array).length / 3 }, (_, id) => ({
    id,
    pos: v3(A.walk_pos, id),
    edges: [],
  }));
  const walkEdges: WalkEdge[] = Array.from({ length: opt('walk_kind', Uint8Array).length }, (_, id) => {
    const a = A.walk_ab[id * 2],
      b = A.walk_ab[id * 2 + 1],
      p = walkNodes[a],
      q = walkNodes[b];
    p.edges.push(id);
    q.edges.push(id);
    return {
      id,
      a,
      b,
      length: Math.hypot(q.pos[0] - p.pos[0], q.pos[1] - p.pos[1], q.pos[2] - p.pos[2]),
      width: A.walk_width[id],
      kind: WALK[A.walk_kind[id]],
      signal: A.walk_signal[id],
      group: A.walk_signal[id] < 0 ? -1 : A.walk_group[id],
      edge: A.walk_edge[id],
    };
  });
  const stops: TransitStop[] = Array.from({ length: opt('stop_kind', Uint8Array).length }, (_, id) => ({
    id,
    pos: [A.stop_pos[id * 4], A.stop_pos[id * 4 + 1], A.stop_pos[id * 4 + 2]],
    yaw: A.stop_pos[id * 4 + 3],
    name: str[A.stop_name[id]],
    refs: str[A.stop_refs[id]],
    kind: STOP[A.stop_kind[id]],
    lane: A.stop_lane[id],
    s: A.stop_s[id],
  }));
  const lines: TransitLine[] = (m.lines ?? []).map((l: any) => ({ ...l, parts: [] }));
  (opt('track_line', Uint16Array) as Uint16Array).forEach((l, i) =>
    lines[l].parts.push(slice<Float32Array>(A.track_at, A.track_pts, 3, i)),
  );
  const hoods = Array.from({ length: opt('hood_name', Uint32Array).length }, (_, i) => ({
    name: str[A.hood_name[i]],
    poly: slice<Float32Array>(A.hood_at, A.hood_pts, 2, i),
  }));
  const shapes = (n: string): MapShapes => {
    const at = A[n + '_at'] ?? new Uint32Array(1);
    return { unit: m.map.unit, at, xz: opt(n, Int16Array), kind: A[n + '_kind'] ?? new Uint8Array(at.length - 1) };
  };
  return {
    base,
    index,
    strings: str,
    terrain: { ...m.H, y: A.H, cls: A.landcls },
    region: opt('region', Float32Array),
    edges,
    nodes,
    lanes,
    signals,
    walkNodes,
    walkEdges,
    stops,
    lines,
    hoods,
    pois: m.pois,
    map: { buildings: shapes('mapb'), areas: shapes('mapa'), lines: shapes('mapl') },
    buildings: b.arrays,
    buildingNames: b.meta.strings,
    count: b.meta.count,
  };
}
