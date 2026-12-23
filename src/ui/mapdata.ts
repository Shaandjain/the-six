/** Vector data for minimap and map: the city graph and map shapes sorted into 256 m cells, turned into Path2D once per
 *  cell when first drawn. */
import type { CityApi, MapShapes, TransitLine } from '../game/api';

export const CELL = 256;
/** road groups drawn alike, smallest first */
export const GROUPS = ['path', 'lane', 'local', 'tertiary', 'main', 'highway'] as const;
export type Group = (typeof GROUPS)[number];

const GROUP_OF: Group[] = [
  'highway',
  'highway',
  'main',
  'main',
  'tertiary',
  'local',
  'lane',
  'lane',
  'lane',
  'path',
  'path',
];

export interface CellPaths {
  roads: Record<Group, Path2D | null>;
  /** street-level roads that pass over others, drawn last */
  decks: Path2D | null;
  buildings: Path2D | null;
}

interface Cell {
  edges: number[];
  blds: number[];
  paths: CellPaths | null;
}

export interface MapStyle {
  land: string;
  building: string | null;
  water: string;
  park: string;
  rail: string;
  square: string;
  beach: string;
  roads: Partial<Record<Group, [fill: string, width: number, casing?: string]>>;
  transit: number;
}

/** the two tracks of a subway line lie side by side: on a map one of them is the line */
function single(parts: Float32Array[]): Float32Array[] {
  const kept: Float32Array[] = [],
    close = (k: Float32Array, x: number, z: number) => {
      for (let i = 3; i < k.length; i += 3) {
        const ax = k[i - 3],
          az = k[i - 1],
          dx = k[i] - ax,
          dz = k[i + 2] - az,
          u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(ax + dx * u - x, az + dz * u - z) < 45) return true;
      }
      return false;
    };
  for (const q of [...parts].sort((a, b) => b.length - a.length)) {
    let fresh = 0;
    for (let i = 0; i < q.length; i += 3) if (!kept.some(k => close(k, q[i], q[i + 2]))) fresh++;
    if (fresh > q.length / 18) kept.push(q);
  }
  return kept.map(smooth);
}

/** a point every 20 m, averaged over 120 m: track switches disappear, curves stay */
function smooth(q: Float32Array): Float32Array {
  const even: number[] = [q[0], q[2]];
  let left = 20;
  for (let i = 3; i < q.length; i += 3) {
    const ax = q[i - 3],
      az = q[i - 1],
      L = Math.hypot(q[i] - ax, q[i + 2] - az);
    let at = left;
    for (; at < L; at += 20) even.push(ax + ((q[i] - ax) * at) / L, az + ((q[i + 2] - az) * at) / L);
    left = at - L;
  }
  even.push(q[q.length - 3], q[q.length - 1]);
  const n = even.length / 2,
    out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const w = Math.min(3, i, n - 1 - i);
    let x = 0,
      z = 0;
    for (let j = i - w; j <= i + w; j++) {
      x += even[j * 2];
      z += even[j * 2 + 1];
    }
    out[i * 3] = x / (2 * w + 1);
    out[i * 3 + 2] = z / (2 * w + 1);
  }
  return out;
}

export class MapData {
  readonly cells = new Map<number, Cell>();
  /** water, parks and so on as one path per kind */
  readonly areas: Path2D[] = [];
  readonly rails = new Path2D();
  readonly ferries = new Path2D();
  readonly transit: { line: TransitLine; parts: Float32Array[]; path: Path2D }[] = [];
  private x0: number;
  private z0: number;
  readonly nx: number;
  readonly nz: number;

  constructor(readonly city: CityApi) {
    const { min, max } = city.bounds;
    this.x0 = Math.floor(min[0] / CELL) - 1;
    this.z0 = Math.floor(min[1] / CELL) - 1;
    this.nx = Math.ceil(max[0] / CELL) - this.x0 + 1;
    this.nz = Math.ceil(max[1] / CELL) - this.z0 + 1;
    for (const e of city.edges) {
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (let i = 0; i < e.pts.length; i += 3) {
        x0 = Math.min(x0, e.pts[i]);
        x1 = Math.max(x1, e.pts[i]);
        z0 = Math.min(z0, e.pts[i + 2]);
        z1 = Math.max(z1, e.pts[i + 2]);
      }
      this.spread(x0 - 12, z0 - 12, x1 + 12, z1 + 12, c => c.edges.push(e.id));
    }
    const B = city.map.buildings;
    for (let i = 0; i + 1 < B.at.length; i++) {
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (let k = B.at[i]; k < B.at[i + 1]; k++) {
        const x = B.xz[k * 2] * B.unit,
          z = B.xz[k * 2 + 1] * B.unit;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      this.spread(x0, z0, x1, z1, c => c.blds.push(i));
    }
    const A = city.map.areas;
    for (let k = 0; k < 5; k++) this.areas.push(new Path2D());
    let last = 0;
    for (let i = 0; i + 1 < A.at.length; i++) {
      const k = A.kind[i];
      if (k < 128) last = k;
      this.ring(this.areas[last] ?? this.areas[0], A, i);
    }
    const L = city.map.lines;
    for (let i = 0; i + 1 < L.at.length; i++) {
      const p = L.kind[i] === 0 ? this.rails : L.kind[i] === 1 ? this.ferries : null;
      if (p) this.ring(p, L, i, false);
    }
    for (const line of city.lines) {
      const path = new Path2D(),
        parts = line.kind === 'subway' ? single(line.parts) : line.parts;
      for (const q of parts)
        for (let i = 0; i < q.length; i += 3) i ? path.lineTo(q[i], q[i + 2]) : path.moveTo(q[i], q[i + 2]);
      this.transit.push({ line, parts, path });
    }
  }

  /** where a station belongs on the drawn line */
  onLine(x: number, z: number): [number, number] {
    let bx = x,
      bz = z,
      d = 160;
    for (const t of this.transit)
      if (t.line.kind === 'subway')
        for (const q of t.parts)
          for (let i = 0; i < q.length; i += 3) {
            const e = Math.hypot(q[i] - x, q[i + 2] - z);
            if (e < d) {
              d = e;
              bx = q[i];
              bz = q[i + 2];
            }
          }
    return [bx, bz];
  }

  key(cx: number, cz: number) {
    return cx - this.x0 + (cz - this.z0) * this.nx;
  }

  private spread(x0: number, z0: number, x1: number, z1: number, f: (c: Cell) => void) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = this.key(i, j);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = { edges: [], blds: [], paths: null }));
        f(c);
      }
  }

  private ring(p: Path2D, s: MapShapes, i: number, close = true) {
    for (let k = s.at[i]; k < s.at[i + 1]; k++) {
      const x = s.xz[k * 2] * s.unit,
        z = s.xz[k * 2 + 1] * s.unit;
      k === s.at[i] ? p.moveTo(x, z) : p.lineTo(x, z);
    }
    if (close) p.closePath();
  }

  /** Path objects of one cell, built on first use */
  paths(cx: number, cz: number): CellPaths | null {
    const c = this.cells.get(this.key(cx, cz));
    if (!c) return null;
    if (c.paths) return c.paths;
    const roads = Object.fromEntries(GROUPS.map(g => [g, null])) as CellPaths['roads'];
    let decks: Path2D | null = null,
      buildings: Path2D | null = null;
    for (const id of c.edges) {
      const e = this.city.edges[id],
        g = GROUP_OF[e.cls] ?? 'lane',
        up = e.layer > 0 && g === 'highway',
        p = up ? (decks ??= new Path2D()) : (roads[g] ??= new Path2D());
      for (let i = 0; i < e.pts.length; i += 3) i ? p.lineTo(e.pts[i], e.pts[i + 2]) : p.moveTo(e.pts[i], e.pts[i + 2]);
    }
    for (const i of c.blds) this.ring((buildings ??= new Path2D()), this.city.map.buildings, i);
    return (c.paths = { roads, decks, buildings });
  }

  /** Draw the ground plan. `g` is in world metres (x right, z down); px = device pixels per metre, used to keep thin
   *  things visible. */
  draw(g: CanvasRenderingContext2D, s: MapStyle, box: [number, number, number, number], px: number, detail = true) {
    const [x0, z0, x1, z1] = box;
    g.fillStyle = s.land;
    g.fillRect(x0, z0, x1 - x0, z1 - z0);
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    for (const [k, c] of [
      [2, s.rail],
      [4, s.beach],
      [1, s.park],
      [3, s.square],
      [0, s.water],
    ] as const) {
      g.fillStyle = c;
      g.fill(this.areas[k], 'evenodd');
    }
    const list: CellPaths[] = [];
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++)
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        const c = this.paths(i, j);
        if (c) list.push(c);
      }
    if (s.building && detail) {
      g.fillStyle = s.building;
      for (const c of list) if (c.buildings) g.fill(c.buildings);
    }
    g.strokeStyle = s.rail === s.land ? (s.building ?? s.land) : '#9a978f';
    g.lineWidth = Math.max(1.2, 1 / px);
    g.stroke(this.rails);
    const line = (grp: Group, casing: boolean, decks = false) => {
      const r = s.roads[grp];
      if (!r || (casing && !r[2])) return;
      g.strokeStyle = casing ? r[2]! : r[0];
      g.lineWidth = Math.max(r[1], 0.9 / px) + (casing ? Math.max(3, 2 / px) : 0);
      for (const c of list) {
        const p = decks ? c.decks : c.roads[grp];
        if (p) g.stroke(p);
      }
    };
    g.lineCap = 'round';
    for (const c of [true, false]) for (const k of GROUPS) line(k, c);
    line('highway', true, true);
    line('highway', false, true);
    if (s.transit)
      for (const t of this.transit)
        if (t.line.kind === 'streetcar') {
          g.strokeStyle = t.line.color;
          g.lineWidth = Math.max(s.transit, 1.2 / px);
          g.stroke(t.path);
        }
  }
}
