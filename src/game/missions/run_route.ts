/** Streets for missions: named places snapped to the loaded network, routes through given corners, drivable lane paths
 *  and the GPS line. The city's own router answers "how do I get there"; a mission also needs "by these streets", and
 *  rivals need lanes, so there is a small one here. */
import type { Ctx, Lane, MissionCourse, RoadEdge, Route } from '../api';
import type { Vec3 } from '../../core/math';
import { clamp, smoothstep, wrapPi } from '../../core/math';
import PLACES from '../../../data/missions/places.json';
import ROUTES from '../../../data/missions/routes.json';

export type Place = string | Vec3;

export interface PlaceRow {
  name: string;
  x: number;
  z: number;
  roads?: string[];
  dir?: string;
  out?: number;
}

export interface RouteRow {
  m: number;
  via: string[];
  /** metres of it on an expressway */
  fast?: number;
  laps?: number;
  /** the loaded map is too small for the dossier's route: its length and expressway metres */
  short?: number;
  d?: number;
  dfast?: number;
}

export const places = PLACES as Record<string, PlaceRow>,
  routes = ROUTES as Record<string, RouteRow>;

/** A place on the network: `pos` in the driving lane, `curb` in the lane next to the sidewalk, `yaw` the driving
 *  direction there */
export interface Spot {
  id: string;
  name: string;
  pos: Vec3;
  curb: Vec3;
  yaw: number;
  road: string;
  width: number;
  edge: number;
  /** metres from the edge's node a */
  s: number;
  /** the crossing it is at, -1 without one */
  node: number;
  /** all nodes of that crossing: a street with a median has one on each side */
  nodes: number[];
  /** a place to stand at: a drive ends there, and not at its crossing */
  still?: boolean;
}

/** Directed edges in driving order (edge id * 2, + 1 when driven from b to a) and where the first is entered and the
 *  last is left */
export interface Plan {
  route: Route;
  steps: number[];
  from: number;
  to: number;
}

const VEC: Record<string, number> = { N: 0, W: Math.PI / 2, S: Math.PI, E: -Math.PI / 2 };
/** what an ordinary driver makes on each class of street, m/s: motorway, ramp, primary, secondary, tertiary, local,
 *  lane, service, aisle, pedestrian, path */
const SPEED = [25, 14, 15, 14, 12.5, 9, 4, 3.5, 2, 2, 1];
export const headingTo = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.atan2(a[0] - b[0], a[2] - b[2]);
export const flat = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Closest point of a polyline: distance, arc length, position */
export function foot(p: ArrayLike<number>, x: number, z: number): { d: number; s: number; pos: Vec3 } {
  let d = 1e9,
    s = 0,
    S = 0;
  const pos: Vec3 = [p[0], p[1], p[2]];
  for (let i = 0; i + 5 < p.length; i += 3) {
    const ex = p[i + 3] - p[i],
      ez = p[i + 5] - p[i + 2],
      L = Math.hypot(ex, ez),
      t = L > 1e-6 ? clamp(((x - p[i]) * ex + (z - p[i + 2]) * ez) / (L * L)) : 0,
      q = Math.hypot(p[i] + ex * t - x, p[i + 2] + ez * t - z);
    if (q < d) {
      d = q;
      s = S + L * t;
      pos[0] = p[i] + ex * t;
      pos[1] = p[i + 1] + (p[i + 4] - p[i + 1]) * t;
      pos[2] = p[i + 2] + ez * t;
    }
    S += L;
  }
  return { d, s, pos };
}

/** A polyline that can be asked for a point at a distance. */
export class Path {
  readonly s: Float32Array;
  readonly n: number;
  readonly length: number;
  private i = 0;

  constructor(readonly pts: ArrayLike<number>) {
    this.n = pts.length / 3;
    this.s = new Float32Array(this.n);
    for (let i = 1; i < this.n; i++)
      this.s[i] = this.s[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 2] - pts[i * 3 - 1]);
    this.length = this.n ? this.s[this.n - 1] : 0;
  }

  private seek(s: number) {
    let i = this.i;
    while (i > 0 && this.s[i] > s) i--;
    while (i < this.n - 2 && this.s[i + 1] <= s) i++;
    return (this.i = i);
  }

  at(s: number, out: Vec3 = [0, 0, 0]): Vec3 {
    if (this.n < 2) {
      out[0] = this.pts[0];
      out[1] = this.pts[1];
      out[2] = this.pts[2];
      return out;
    }
    s = clamp(s, 0, this.length);
    const i = this.seek(s),
      P = this.pts,
      t = clamp((s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i]));
    for (let c = 0; c < 3; c++) out[c] = P[i * 3 + c] + (P[i * 3 + 3 + c] - P[i * 3 + c]) * t;
    return out;
  }

  /** heading over the next `d` metres */
  yaw(s: number, d = 4): number {
    const a = this.at(Math.min(s, this.length - d)),
      b = this.at(Math.min(this.length, Math.min(s, this.length - d) + d));
    return headingTo(a, b);
  }

  /** arc length of the closest point, searched near `near` so that loops and crossings do not confuse it; negative
   *  `near` searches everything */
  find(x: number, z: number, near = -1, back = 30, ahead = 90): { s: number; d: number } {
    const P = this.pts;
    let bd = 1e9,
      bs = 0,
      i0 = 0,
      i1 = this.n - 1;
    if (near >= 0) {
      i0 = this.seek(Math.max(0, near - back));
      i1 = i0;
      while (i1 < this.n - 1 && this.s[i1] < near + ahead) i1++;
    }
    for (let i = i0; i < i1; i++) {
      const ax = P[i * 3],
        az = P[i * 3 + 2],
        ex = P[i * 3 + 3] - ax,
        ez = P[i * 3 + 5] - az,
        L = ex * ex + ez * ez,
        t = L > 1e-9 ? clamp(((x - ax) * ex + (z - az) * ez) / L) : 0,
        d = Math.hypot(ax + ex * t - x, az + ez * t - z);
      if (d < bd) {
        bd = d;
        bs = this.s[i] + Math.sqrt(L) * t;
      }
    }
    return { s: bs, d: bd };
  }

  /** Arc length where the path comes by a point for the first time after `from`: a corner of a lap that is driven three
   *  times. */
  pass(x: number, z: number, from = 0, r = 45): number {
    let bd = 1e9,
      bs = -1;
    for (let s = from; s <= this.length; s += 4) {
      const p = this.at(s),
        d = Math.hypot(p[0] - x, p[2] - z);
      if (d < bd) {
        bd = d;
        bs = s;
      } else if (bd < r && d > bd + 20) break;
    }
    return bs < 0 ? this.length : this.find(x, z, bs, 6, 6).s;
  }
}

/** Evenly spaced, corners relaxed: a polyline through intersection centres becomes something a car can follow. */
export function smoothPath(raw: ArrayLike<number>, step = 3, rounds = 10): Float32Array {
  const p = new Path(raw),
    n = Math.max(2, Math.round(p.length / step) + 1),
    o = new Float32Array(n * 3),
    v: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) o.set(p.at((p.length * i) / (n - 1), v), i * 3);
  const q = o.slice();
  for (let r = 0; r < rounds; r++) {
    for (let i = 1; i < n - 1; i++)
      for (let c = 0; c < 3; c++) q[i * 3 + c] = o[i * 3 + c] * 0.5 + (o[i * 3 - 3 + c] + o[i * 3 + 3 + c]) * 0.25;
    o.set(q);
  }
  return o;
}

/** streets are found by name, and a ramp has none */
const nameOf = (e: RoadEdge) => e.name || (e.cls === 1 ? 'ramp' : '');

/** index of the section that a point lies in; where one ends and the next begins it is the next */
const nearestOf = (S: Lane[][], p: ArrayLike<number>) => {
  let b = 0,
    bd = 1e9;
  S.forEach((L, i) => {
    const d = Math.min(...L.map(l => foot(l.pts, p[0], p[2]).d));
    if (d < bd + 0.8) {
      bd = Math.min(d, bd);
      b = i;
    }
  });
  return b;
};

class Heap {
  private k: number[] = [];
  private v: number[] = [];

  get size() {
    return this.k.length;
  }

  push(k: number, v: number) {
    const K = this.k,
      V = this.v;
    let i = K.length;
    K.push(k);
    V.push(v);
    while (i && K[(i - 1) >> 1] > k) {
      const j = (i - 1) >> 1;
      K[i] = K[j];
      V[i] = V[j];
      i = j;
    }
    K[i] = k;
    V[i] = v;
  }

  pop(): [number, number] {
    const K = this.k,
      V = this.v,
      r: [number, number] = [K[0], V[0]],
      k = K.pop()!,
      v = V.pop()!,
      n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c];
        V[i] = V[c];
        i = c;
      }
      K[i] = k;
      V[i] = v;
    }
    return r;
  }
}

export class Streets {
  private names = new Map<string, RoadEdge[]>();
  private byEdge = new Map<number, Lane[]>();
  private of: unknown = null;
  private cache = new Map<string, Spot>();
  /** directed pieces without lanes of their own that connectors run across */
  private across = new Set<number>();
  /** lanes for cars on paper that belong to the streetcar: the red ones on Bathurst, from the station to the lake */
  readonly reserved = new Set<number>();
  /** places of a mission squeezed into a smaller city (the test city); null = real coordinates */
  private fitTo: ((x: number, z: number) => [number, number]) | null = null;
  constructor(private ctx: Ctx) {}

  /** the graph may be replaced once when the city loads */
  private index() {
    const { edges, lanes } = this.ctx.city;
    if (this.of === edges) return;
    this.of = edges;
    this.names.clear();
    this.byEdge.clear();
    this.cache.clear();
    this.across.clear();
    this.reserved.clear();
    this.sides.clear();
    for (const e of edges) {
      const n = nameOf(e),
        l = this.names.get(n);
      if (l) l.push(e);
      else this.names.set(n, [e]);
    }
    for (const l of lanes)
      if (l.edge >= 0) {
        const k = l.edge * 2 + (l.dir < 0 ? 1 : 0),
          a = this.byEdge.get(k);
        if (a) a.push(l);
        else this.byEdge.set(k, [l]);
      }
    const north = places['bathurst-bloor'].z - 90;
    for (const e of this.names.get('Bathurst Street') ?? [])
      if (e.pts[2] > north)
        for (const rev of [false, true])
          for (const S of this.sections(e.id, rev))
            if (S.length > 1) for (const l of S) if (l.kind === 'mixed') this.reserved.add(l.id);
    // where two crossings are close together the piece between them has no lanes, the connectors run over it. Only what
    // no connector crosses is closed (Queen between Bay and Victoria)
    const seen = new Set<string>();
    for (const l of lanes)
      if (l.edge >= 0)
        for (const c of l.next)
          if (lanes[c].edge < 0)
            for (const q of lanes[c].next) {
              const m = lanes[q];
              if (m.edge < 0) continue;
              const u = l.dir < 0 ? edges[l.edge].a : edges[l.edge].b,
                v = m.dir < 0 ? edges[m.edge].b : edges[m.edge].a,
                k = `${u} ${v}`;
              if (u === v || seen.has(k)) continue;
              seen.add(k);
              for (const st of this.bridge(u, v)) this.across.add(st);
            }
  }

  /** the way from node u to node v over pieces without lanes */
  private bridge(u: number, v: number): number[] {
    const { nodes, edges } = this.ctx.city,
      prev = new Map<number, number>([[u, -1]]),
      Q = [u];
    for (const n of Q) {
      if (n === v || Q.length > 60) break;
      for (const id of nodes[n].edges) {
        const e = edges[id],
          o = e.a === n ? e.b : e.a;
        if (this.has(e) || prev.has(o)) continue;
        prev.set(o, id * 2 + (e.a === n ? 0 : 1));
        Q.push(o);
      }
    }
    const out: number[] = [];
    let n = v;
    while (prev.has(n) && prev.get(n)! >= 0) {
      const st = prev.get(n)!;
      out.push(st);
      n = this.endNode(st ^ 1);
    }
    return out;
  }

  get ready() {
    return this.ctx.city.edges.length > 0;
  }

  /** Squeeze a set of places into the loaded city when most of them are not on its map. Real coordinates stay untouched
   *  in the real city. */
  fit(ids: Place[]) {
    this.index();
    this.fitTo = null;
    this.cache.clear();
    const nodes = this.ctx.city.nodes;
    if (!nodes.length) return;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const n of nodes)
      if (n.edges.length > 1) {
        x0 = Math.min(x0, n.pos[0]);
        x1 = Math.max(x1, n.pos[0]);
        z0 = Math.min(z0, n.pos[2]);
        z1 = Math.max(z1, n.pos[2]);
      }
    const P = ids.map(i => this.raw(i));
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (const [x, z] of P) {
      a0 = Math.min(a0, x);
      a1 = Math.max(a1, x);
      b0 = Math.min(b0, z);
      b1 = Math.max(b1, z);
    }
    if (a0 > x0 - 90 && a1 < x1 + 90 && b0 > z0 - 90 && b1 < z1 + 90) return;
    const kx = Math.min(1, (x1 - x0) / Math.max(1, a1 - a0)),
      kz = Math.min(1, (z1 - z0) / Math.max(1, b1 - b0)),
      sx = kx < 1 ? x0 : clamp(a0, x0, x1 - (a1 - a0)),
      sz = kz < 1 ? z0 : clamp(b0, z0, z1 - (b1 - b0));
    this.fitTo = (x, z) => [sx + (x - a0) * kx, sz + (z - b0) * kz];
  }

  get fitted() {
    return this.fitTo !== null;
  }

  private raw(p: Place): [number, number] {
    if (typeof p !== 'string') return [p[0], p[2]];
    const r = places[p];
    if (r) return [r.x, r.z];
    const q = this.ctx.city.poi(p);
    if (q) return [q.pos[0], q.pos[2]];
    throw new Error(`no place "${p}" in data/missions/places.json and no POI of that name`);
  }

  /** map coordinates of a place without snapping it to a street */
  where(p: Place): Vec3 {
    let [x, z] = this.raw(p);
    if (this.fitTo && typeof p === 'string') [x, z] = this.fitTo(x, z);
    return [x, this.ctx.city.ground(x, z).y, z];
  }

  /** Snap a place to its street. `toward` chooses the side of a two-way street: the car should leave in that direction,
   *  unless the place has a direction of its own. `only`: streets of this name and no other, where several run side by
   *  side or on top of each other. */
  spot(p: Place, toward?: Vec3 | number, only?: RegExp): Spot {
    this.index();
    const key = typeof p === 'string' && !Array.isArray(toward) && !only ? `${p}|${toward ?? ''}` : '',
      hit = key ? this.cache.get(key) : undefined;
    if (hit) return hit;
    const city = this.ctx.city,
      row = typeof p === 'string' ? places[p] : undefined,
      [x, , z] = this.where(p);
    const want =
      row?.dir && (!this.fitTo || toward === undefined)
        ? VEC[row.dir]
        : typeof toward === 'number'
          ? toward
          : toward
            ? headingTo([x, 0, z], toward)
            : NaN;
    // streets by name first: at a corner the closest centre line is often the wrong one
    let best: RoadEdge | null = null,
      f = { d: 1e9, s: 0, pos: [x, 0, z] as Vec3 },
      cost = 1e9;
    const fast = !!row?.roads?.some(n => /Gardiner|Don Valley/.test(n)),
      look = (e: RoadEdge, bias = 0) => {
        if (e.cls > 8 || !this.has(e)) return;
        const g = foot(e.pts, x, z),
          c =
            g.d +
            bias +
            (e.oneway && want === want && Math.cos(this.dirAt(e, g.s, 1) - want) < 0.3 ? 60 : 0) +
            (e.cls > 5 ? 25 : 0);
        if (c < cost) {
          cost = c;
          best = e;
          f = g;
        }
      };
    if (only) {
      for (const [n, es] of this.names) if (only.test(n)) for (const e of es) look(e);
    } else if (row?.roads && !this.fitTo)
      row.roads.forEach((n, i) => {
        for (const e of this.names.get(n) ?? []) look(e, i * 12);
      });
    if (cost > 80) {
      cost = 1e9;
      for (const e of city.edges) if (e.cls <= 5) look(e, e.cls < 2 === fast ? 0 : 400);
    }
    if (!best) {
      const pos: Vec3 = [x, city.ground(x, z).y, z];
      return {
        id: key,
        name: row?.name ?? '',
        pos,
        curb: pos,
        yaw: want === want ? want : 0,
        road: '',
        width: 8,
        edge: -1,
        s: 0,
        node: -1,
        nodes: [],
      };
    }
    const e = best as RoadEdge,
      along = this.dirAt(e, f.s, 1);
    let rev = !e.oneway && want === want && Math.cos(along - want) < 0;
    let L = this.lanesOf(e.id, rev, undefined, f.pos);
    if (!L.length) {
      rev = !rev;
      L = this.lanesOf(e.id, rev, undefined, f.pos);
    }
    const yaw = rev ? along + Math.PI : along,
      on = (l: Lane): Vec3 => foot(l.pts, f.pos[0], f.pos[2]).pos,
      right: Vec3 = [f.pos[0] + Math.cos(yaw) * e.width * 0.25, f.pos[1], f.pos[2] - Math.sin(yaw) * e.width * 0.25],
      hub = this.hub(x, z, row?.roads);
    const out: Spot = {
      id: typeof p === 'string' ? p : '',
      name: row?.name ?? (typeof p === 'string' ? (city.poi(p)?.name ?? '') : ''),
      pos: L.length ? on(this.middle(L)) : right,
      curb: L.length ? on(L[0]) : right,
      yaw: wrapPi(yaw),
      road: e.name,
      width: e.width,
      edge: e.id,
      s: f.s,
      node: hub[0] ?? -1,
      nodes: hub,
    };
    if (key) this.cache.set(key, out);
    return out;
  }

  /** the same spot moved to another metre of a street */
  private shift(o: Spot, step: number, s: number): Spot {
    const q = this.ctx.city.edges[step >> 1],
      rev = !!(step & 1),
      at = new Path(q.pts).at(s),
      L = this.lanesOf(q.id, rev, undefined, at),
      on = (l: Lane): Vec3 => foot(l.pts, at[0], at[2]).pos;
    return {
      ...o,
      pos: L.length ? on(this.middle(L)) : at,
      curb: L.length ? on(L[0]) : at,
      yaw: wrapPi(this.dirAt(q, s, rev ? -1 : 1)),
      road: q.name,
      width: q.width,
      edge: q.id,
      s,
    };
  }

  /** Not beyond the end of the lanes: they stop some ten metres before a crossing or a barrier, and nobody can stand
   *  there. */
  private inside(o: Spot): Spot {
    const e = this.ctx.city.edges[o.edge],
      rev = Math.cos(this.dirAt(e, o.s, 1) - o.yaw) < 0,
      S = this.sections(e.id, rev)
        .flat()
        .flatMap(({ pts: q }) => [foot(e.pts, q[0], q[2]).s, foot(e.pts, q[q.length - 3], q[q.length - 1]).s]);
    if (!S.length) return o;
    const s = clamp(o.s, Math.min(...S) + 1, Math.max(...S) - 1);
    return Math.abs(s - o.s) < 0.5 ? o : this.shift(o, e.id * 2 + (rev ? 1 : 0), s);
  }

  /** Where a car stands near a place when it comes with heading `yaw`: at the curb, and if the place is a corner 18 m
   *  before the crossing, or behind it when `leaving`. */
  stand(p: Place, yaw: number, leaving = false): Spot {
    return { ...this.halt(p, yaw, leaving), still: true };
  }

  private halt(p: Place, yaw: number, leaving: boolean): Spot {
    const o = this.spot(p, yaw);
    if (o.edge < 0) return o;
    const { edges, nodes } = this.ctx.city,
      n = nodes[o.node],
      e = edges[o.edge];
    if (!n || n.edges.length < 3 || flat(n.pos, o.pos) > 20 || (e.a !== n.id && e.b !== n.id)) return this.inside(o);
    const want = yaw === yaw ? yaw : o.yaw;
    let best = -1,
      bc = -9;
    // a wide crossing is several nodes with short pieces between them: look past those
    const near = [n.id];
    for (const i of near)
      for (const id of nodes[i].edges) {
        const e = edges[id],
          k = e.a === i ? e.b : e.a;
        if (
          near.length < 9 &&
          (e.length < 24 || !this.has(e)) &&
          e.cls <= 5 &&
          !near.includes(k) &&
          flat(nodes[k].pos, n.pos) < 45
        )
          near.push(k);
      }
    for (const i of near)
      for (const id of nodes[i].edges) {
        const q = edges[id];
        if (q.cls > 7 || !this.has(q) || q.length < 24) continue;
        for (const st of [id * 2, id * 2 + 1]) {
          const hub = this.endNode(leaving ? st ^ 1 : st);
          if ((st & 1 && q.oneway) || hub !== i || near.includes(this.endNode(leaving ? st : st ^ 1))) continue;
          const c =
            Math.cos(this.ends(st, !leaving) - want) +
            (q.name === o.road ? 0.4 : 0) -
            flat(nodes[i].pos, n.pos) * 0.004;
          if (c > bc) {
            bc = c;
            best = st;
          }
        }
      }
    if (best < 0) return this.inside(o);
    const q = edges[best >> 1],
      d = Math.min(18, q.length * 0.4);
    return this.shift(o, best, leaving === !!(best & 1) ? q.length - d : d);
  }

  /** A corner as a gate: the middle of the crossing, how far from it a car still goes through it (who cuts the corner
   *  of two wide streets passes 16 m from the middle), and how wide the gate is drawn. */
  corner(v: Spot): { pos: Vec3; r: number; wide: number; road: string } {
    const { nodes, edges } = this.ctx.city,
      all = v.nodes.map(i => nodes[i]),
      close = all.filter(n => flat(n.pos, v.pos) < 45),
      h = close.length ? close : all.slice(0, 1),
      wide = Math.max(10, v.width / 2 + 3),
      r = Math.max(18, ...h.flatMap(n => n.edges.map(i => (edges[i].cls > 5 ? 0 : edges[i].width / 2 + 10))));
    if (!h.length) return { pos: [...v.pos], r, wide, road: v.road };
    const c = [0, 1, 2].map(k => h.reduce((s, n) => s + n.pos[k], 0) / h.length) as Vec3,
      off = Math.max(...h.map(n => flat(n.pos, c)));
    return { pos: c, r: r + off * 0.7, wide: wide + off, road: v.road };
  }

  /** The line at which a drive to this place is over: its crossing, or a gate across the street where it lies. */
  gate(v: Spot) {
    return this.goalNodes(v).length
      ? this.corner(v)
      : { pos: [...v.pos] as Vec3, r: 18, wide: Math.max(10, v.width / 2 + 3), road: v.road };
  }

  /** The crossing where a route turns: the nodes that join the named streets, the best one first; without names the
   *  nearest one. */
  private hub(x: number, z: number, roads?: string[]): number[] {
    const { nodes, edges } = this.ctx.city,
      C: { p: Vec3; id: number; k: number; c: number }[] = [];
    for (const n of nodes) {
      const d = Math.hypot(n.pos[0] - x, n.pos[2] - z);
      if (d > 120) continue;
      let k = 0;
      if (roads && !this.fitTo) for (const r of roads) if (n.edges.some(i => nameOf(edges[i]) === r)) k++;
      C.push({ p: n.pos, id: n.id, k, c: d - k * 40 + (n.edges.length < 3 ? 30 : 0) });
    }
    C.sort((a, b) => a.c - b.c);
    const b = C[0];
    return C.filter(q => q === b || (b.k > 0 && q.k >= b.k && flat(q.p, b.p) < 45)).map(q => q.id);
  }

  /** the nodes at which a drive to this spot is over, when it is a corner: from whichever street one comes */
  goalNodes(v: Spot): number[] {
    const e = this.ctx.city.edges[v.edge];
    return e && !v.still && ((v.nodes.includes(e.a) && v.s < 14) || (v.nodes.includes(e.b) && e.length - v.s < 14))
      ? v.nodes
      : [];
  }

  /** Car lanes of a street in one direction, curb lane first. Where turning lanes begin a street has several sections
   *  one after the other: this is the one at `at`, or the first. */
  lanesOf(edge: number, reverse: boolean, kinds = 'car mixed', at?: ArrayLike<number>): Lane[] {
    const all = this.sections(edge, reverse, kinds);
    return all.length < 2 ? (all[0] ?? []) : all[at ? nearestOf(all, at) : 0];
  }

  sections(edge: number, reverse: boolean, kinds = 'car mixed'): Lane[][] {
    const all = (this.byEdge.get(edge * 2 + (reverse ? 1 : 0)) ?? []).filter(l => kinds.includes(l.kind));
    if (!all.length) return [];
    const ids = new Set(all.map(l => l.id)),
      depth = new Map<number, number>(all.map(l => [l.id, 0]));
    for (let k = 0; k < 6; k++)
      for (const l of all)
        for (const n of l.next) if (ids.has(n)) depth.set(n, Math.max(depth.get(n)!, depth.get(l.id)! + 1));
    const out: Lane[][] = [];
    for (const l of all) (out[depth.get(l.id)!] ??= []).push(l);
    return out.filter(Boolean).map(S => {
      if (S.length < 2) return S;
      const m = S[0].pts,
        k = ((m.length / 6) | 0) * 3,
        x = m[k],
        z = m[k + 2],
        y = headingTo([m[0], 0, m[2]], [m[m.length - 3], 0, m[m.length - 1]]),
        off = (l: Lane) => {
          const f = foot(l.pts, x, z).pos;
          return (f[0] - x) * Math.cos(y) - (f[2] - z) * Math.sin(y);
        };
      return S.sort((a, b) => off(b) - off(a));
    });
  }

  private middle(L: Lane[]) {
    const free = L.filter(l => !this.reserved.has(l.id)),
      F = free.length ? free : L;
    return F[F.length >> 1];
  }

  /** it has lanes, so a car can stand there */
  private has(e: RoadEdge) {
    return e.lanes > 0 || e.cls > 5;
  }

  /** open to cars in this direction: a closed street keeps its line on the map but nothing leads across it */
  private open(step: number) {
    return this.has(this.ctx.city.edges[step >> 1]) || this.across.has(step);
  }

  private dirAt(e: RoadEdge, s: number, dir: 1 | -1): number {
    const p = e.pts;
    let S = 0,
      i = 0;
    for (; i + 8 < p.length; i += 3) {
      S += Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]);
      if (S >= s) break;
    }
    const y = Math.atan2(p[i] - p[i + 3], p[i + 2] - p[i + 5]);
    return dir > 0 ? y : y + Math.PI;
  }

  private ends(step: number, last: boolean): number {
    const e = this.ctx.city.edges[step >> 1],
      p = e.pts,
      n = p.length,
      f = !(step & 1);
    const i = f === last ? Math.max(0, n - 6) : 0,
      y = Math.atan2(p[i] - p[i + 3], p[i + 2] - p[i + 5]);
    return f ? y : y + Math.PI;
  }

  /** Fastest legal drive from a pose to a spot, through the given corners in order. */
  plan(pos: ArrayLike<number>, yaw: number, to: Spot, via: Spot[] = []): Plan | null {
    this.index();
    const { edges } = this.ctx.city,
      h = this.ctx.city.nearestRoad(pos[0], pos[2], pos[1], 150);
    if (!h || to.edge < 0) return null;
    const e0 = h.edge,
      s0 = h.s,
      ahead = Math.cos(h.yaw - yaw) >= -0.2,
      start: [number, number][] = [[e0.id * 2 + (ahead || e0.oneway ? 0 : 1), 0]];
    if (!e0.oneway) start.push([start[0][0] ^ 1, 14]);
    const goalStep = to.edge * 2 + (Math.cos(this.dirAt(edges[to.edge], to.s, 1) - to.yaw) >= 0 ? 0 : 1),
      hub = this.goalNodes(to),
      steps: number[] = [];
    let open = start,
      first = true;
    for (const v of via) {
      if (!v.nodes.length) continue;
      const r = this.search(open, (st, c) => (v.nodes.includes(this.endNode(st)) ? c : -1), first ? s0 : -1);
      if (!r) continue;
      steps.push(...(first ? r : r.slice(1)));
      open = [[r[r.length - 1], 0]];
      first = false;
    }
    const there = (st: number, c: number, fresh: boolean) =>
        hub.includes(this.endNode(st)) || (st === goalStep && (!fresh || !first || this.ahead(st, s0, to.s))) ? c : -1,
      from = first ? s0 : -1,
      r =
        this.search(open, there, from) ??
        this.search(open, there, from, true) ??
        this.search(open, st => (st >> 1 === to.edge ? 0 : -1), from);
    if (!r) return null;
    steps.push(...(first ? r : r.slice(1)));
    const last = steps[steps.length - 1];
    return this.assemble(steps, s0, hub.includes(this.endNode(last)) ? this.tip(last) : to.s);
  }

  /** The same drive and up to so many metres on, toward a place or straight ahead: where cars roll out behind a finish
   *  line. */
  onward(plan: Plan, metres: number, toward?: Spot): Plan {
    const { edges } = this.ctx.city,
      steps = [...plan.steps];
    let st = steps[steps.length - 1],
      to = plan.to,
      left = metres;
    const way = toward
      ? (this.search(
          [[st, 0]],
          (q, c, fresh) => (!fresh && toward.nodes.includes(this.endNode(q)) ? c : -1),
          -1,
        )?.slice(1) ?? [])
      : [];
    for (let guard = 0; guard < 60; guard++) {
      const end = this.tip(st),
        rest = Math.abs(end - to);
      if (rest >= left) {
        to += Math.sign(end - to) * left;
        break;
      }
      to = end;
      left -= rest;
      const next = way.shift() ?? this.straight(st);
      if (next < 0) break;
      steps.push(next);
      st = next;
      to = next & 1 ? edges[next >> 1].length : 0;
    }
    return this.assemble(steps, plan.from, to);
  }

  /** where a directed edge ends, as metres from its node a */
  private tip(step: number) {
    return step & 1 ? 0 : this.ctx.city.edges[step >> 1].length;
  }

  /** the street that goes on where this one ends, -1 at a dead end */
  private straight(step: number): number {
    const { edges, nodes } = this.ctx.city,
      n = nodes[this.endNode(step)],
      y = this.ends(step, true);
    let best = -1,
      bc = 2.2;
    for (const id of n.edges) {
      const e = edges[id],
        nx = e.a === n.id ? id * 2 : id * 2 + 1;
      if (e.cls > 5 || nx === (step ^ 1) || (nx & 1 && e.oneway) || !this.open(nx)) continue;
      const c = Math.abs(wrapPi(this.ends(nx, false) - y)) - (e.name === edges[step >> 1].name ? 0.25 : 0);
      if (c < bc) {
        bc = c;
        best = nx;
      }
    }
    return best;
  }

  private ahead(step: number, a: number, b: number) {
    return step & 1 ? b < a - 1 : b > a + 1;
  }

  private endNode(step: number) {
    const e = this.ctx.city.edges[step >> 1];
    return step & 1 ? e.a : e.b;
  }

  /** Dijkstra over directed edges with turn costs. goal returns the total cost or -1. `s0` >= 0: the first edge is
   *  entered in the middle. `turn`: U-turns are allowed. */
  private search(
    open: [number, number][],
    goal: (step: number, c: number, fresh: boolean) => number,
    s0: number,
    turn = false,
  ): number[] | null {
    const { edges, nodes } = this.ctx.city,
      H = new Heap(),
      best = new Map<number, number>(),
      prev = new Map<number, number>(),
      fresh = new Set<number>(),
      done = new Set<number>();
    for (const [st, c] of open) {
      const e = edges[st >> 1],
        rest = s0 < 0 ? 0 : st & 1 ? s0 : e.length - s0,
        k = c + rest / (SPEED[e.cls] ?? 3);
      if (goal(st, k, true) >= 0) return [st];
      best.set(st, k);
      fresh.add(st);
      H.push(k, st);
    }
    while (H.size) {
      const [c, st] = H.pop();
      if (done.has(st) || c > (best.get(st) ?? 1e9) + 1e-6) continue;
      done.add(st);
      if (!fresh.has(st) && goal(st, c, false) >= 0) {
        const out = [st];
        let q = st;
        while (prev.has(q)) {
          q = prev.get(q)!;
          out.push(q);
          if (fresh.has(q)) break;
        }
        return out.reverse();
      }
      const n = nodes[this.endNode(st)],
        y = this.ends(st, true);
      if (!n) continue;
      for (const id of n.edges) {
        const e = edges[id];
        if (e.cls > 7) continue;
        for (const nx of e.a === e.b ? [id * 2, id * 2 + 1] : [e.a === n.id ? id * 2 : id * 2 + 1]) {
          if ((nx & 1 && e.oneway) || !this.open(nx)) continue;
          const t = Math.abs(wrapPi(this.ends(nx, false) - y)),
            left = wrapPi(this.ends(nx, false) - y) > 0;
          if ((nx === (st ^ 1) || t > 2.75) && n.edges.length > 1 && !turn) continue;
          const k = c + e.length / (SPEED[e.cls] ?? 3) + (t < 0.6 ? 0 : t > 2.4 ? 25 : left ? 7 : 4);
          if (k < (best.get(nx) ?? 1e9) && !fresh.has(nx)) {
            best.set(nx, k);
            prev.set(nx, st);
            H.push(k, nx);
          }
        }
      }
    }
    return null;
  }

  private assemble(steps: number[], s0: number, s1: number): Plan {
    const { edges } = this.ctx.city,
      out: number[] = [],
      turns: Route['turns'] = [];
    let len = 0,
      road = '';
    const put = (x: number, y: number, z: number) => {
      const k = out.length;
      if (k) {
        const d = Math.hypot(x - out[k - 3], z - out[k - 1]);
        if (d < 0.05) return;
        len += d;
      }
      out.push(x, y, z);
    };
    steps.forEach((st, i) => {
      const e = edges[st >> 1],
        back = st & 1,
        P = new Path(e.pts),
        L = P.length,
        a = i ? (back ? L : 0) : clamp(s0, 0, L),
        b = i < steps.length - 1 ? (back ? 0 : L) : clamp(s1, 0, L);
      if (i) {
        const t = wrapPi(this.ends(st, false) - this.ends(steps[i - 1], true));
        if (Math.abs(t) > 0.62 || (e.name && road && e.name !== road && e.cls < 2 !== edges[steps[i - 1] >> 1].cls < 2))
          turns.push({
            s: len,
            dir: Math.abs(t) > 2.5 ? 'uturn' : Math.abs(t) < 0.3 ? 'straight' : t > 0 ? 'left' : 'right',
            road: e.name || road,
          });
      }
      if (e.name) road = e.name;
      const lo = Math.min(a, b),
        hi = Math.max(a, b),
        q = P.at(a);
      put(q[0], q[1], q[2]);
      const idx = [...P.s.keys()].filter(k => P.s[k] > lo && P.s[k] < hi);
      if (back) idx.reverse();
      for (const k of idx) put(e.pts[k * 3], e.pts[k * 3 + 1], e.pts[k * 3 + 2]);
      const r = P.at(b);
      put(r[0], r[1], r[2]);
    });
    return { route: { pts: new Float32Array(out), length: len, turns }, steps, from: s0, to: s1 };
  }

  /** The same drive on real lanes with real turns through the intersections. `kinds` 'streetcar mixed' gives the rails.
   *  `side` 0 curb lane .. 1 inner lane. */
  lanePath(plan: Plan, o: { kinds?: string; side?: number } = {}): Float32Array {
    const { edges, lanes } = this.ctx.city,
      kinds = o.kinds ?? 'car mixed',
      side = o.side ?? 0.5,
      N = plan.steps.length - 1,
      on = (st: number, s: number) => new Path(edges[st >> 1].pts).at(s),
      A = on(plan.steps[0], plan.from),
      B = on(plan.steps[N], plan.to),
      out: number[] = [];
    // one cell per section of a street; pieces without lanes are left out, connectors run over them; what lies behind
    // the start or beyond the goal is not driven
    const cells = plan.steps.flatMap((st, i): { st: number; L: Lane[] }[] => {
        if (i && i < N && this.across.has(st) && !this.has(edges[st >> 1])) return [];
        let S = this.sections(st >> 1, !!(st & 1), kinds);
        if (!S.length) return [{ st, L: [] }];
        const b = i === N ? nearestOf(S, B) : S.length - 1,
          a = i === 0 ? Math.min(b, nearestOf(S, A)) : 0;
        return S.slice(a, b + 1).map(L => ({ st, L }));
      }),
      sets = cells.map(c => c.L);
    // cheapest chain of lanes: a change costs, a missing connector costs a lot
    type Cell = { c: number; from: number; via: Lane | null };
    const T: Cell[][] = [];
    const joint = (a: Lane, b: Lane): Lane | null | undefined => {
      if (a.next.includes(b.id)) return null;
      for (const n of a.next) if (lanes[n].edge < 0 && lanes[n].next.includes(b.id)) return lanes[n];
      return undefined;
    };
    sets.forEach((S, i) => {
      const pref = side * (S.length - 1);
      T.push(
        S.map((b, j) => {
          const own = Math.abs(j - pref) * 0.6 + (this.reserved.has(b.id) && !o.kinds ? 4 : 0);
          if (!i || !sets[i - 1].length) return { c: own, from: -1, via: null };
          let best: Cell = { c: 1e9, from: 0, via: null };
          sets[i - 1].forEach((a, k) => {
            const base = T[i - 1][k].c;
            for (let m = 0; m < sets[i - 1].length; m++) {
              const v = joint(sets[i - 1][m], b),
                c = base + Math.abs(m - k) * 2.5 + (v === undefined ? 40 : 0) + own;
              if (c < best.c) best = { c, from: k * 16 + m, via: v ?? null };
            }
          });
          return best;
        }),
      );
    });
    const pick: { enter: number; leave: number; via: Lane | null }[] = sets.map(() => ({
      enter: -1,
      leave: -1,
      via: null,
    }));
    let j = -1;
    for (let i = sets.length - 1; i >= 0; i--) {
      if (!sets[i].length) {
        j = -1;
        continue;
      }
      if (j < 0) {
        j = 0;
        T[i].forEach((c, k) => {
          if (c.c < T[i][j].c) j = k;
        });
        pick[i].leave = j;
      }
      pick[i].enter = j;
      const c = T[i][j];
      if (c.from >= 0 && i) {
        pick[i - 1].leave = c.from & 15;
        pick[i].via = c.via;
        j = c.from >> 4;
      } else j = -1;
    }
    cells.forEach(({ st, L: S }, i) => {
      const e = edges[st >> 1],
        back = !!(st & 1),
        last = i === cells.length - 1;
      let pts: ArrayLike<number>;
      if (pick[i].enter < 0) {
        const w = e.oneway ? 0 : e.width * 0.25,
          P = smoothPath(e.pts, 6, 1),
          n = P.length / 3,
          q = new Float32Array(P.length);
        for (let k = 0; k < n; k++) {
          const k0 = Math.max(0, k - 1),
            k1 = Math.min(n - 1, k + 1),
            y = Math.atan2(P[k0 * 3] - P[k1 * 3], P[k0 * 3 + 2] - P[k1 * 3 + 2]) + (back ? Math.PI : 0),
            m = back ? n - 1 - k : k;
          q[m * 3] = P[k * 3] + Math.cos(y) * w;
          q[m * 3 + 1] = P[k * 3 + 1];
          q[m * 3 + 2] = P[k * 3 + 2] - Math.sin(y) * w;
        }
        pts = q;
      } else {
        const A = new Path(S[pick[i].enter].pts),
          B = new Path(S[pick[i].leave < 0 ? pick[i].enter : pick[i].leave].pts),
          v = pick[i].via;
        if (v) for (let k = 0; k < v.pts.length; k++) out.push(v.pts[k]);
        if (A.pts === B.pts) pts = A.pts;
        else {
          const n = Math.max(4, Math.round(A.length / 6)),
            q = new Float32Array(n * 3);
          for (let k = 0; k < n; k++) {
            const t = k / (n - 1),
              u = smoothstep(0.2, Math.min(0.8, 0.2 + 70 / Math.max(80, A.length)), t),
              a = A.at(t * A.length),
              b = B.at(t * B.length);
            for (let c = 0; c < 3; c++) q[k * 3 + c] = a[c] + (b[c] - a[c]) * u;
          }
          pts = q;
        }
      }
      const P = new Path(pts);
      let s0 = 0,
        s1 = P.length;
      if (i === 0) s0 = P.find(A[0], A[2]).s;
      if (last) s1 = Math.max(s0 + 1, P.find(B[0], B[2]).s);
      const p0 = P.at(s0);
      out.push(...p0);
      for (let k = 0; k < P.n; k++)
        if (P.s[k] > s0 + 0.5 && P.s[k] < s1 - 0.5) out.push(P.pts[k * 3], P.pts[k * 3 + 1], P.pts[k * 3 + 2]);
      out.push(...P.at(s1));
    });
    return smoothPath(dedupe(out), 2.5, 4);
  }

  /** The middle of the street through a point, so many metres back and ahead of it, going straight on at every
   *  crossing. `yaw` chooses the direction (a one-way street has only one). */
  stretch(at: ArrayLike<number>, back: number, ahead: number, yaw?: number): Path {
    this.index();
    const { edges, nodes } = this.ctx.city,
      h = this.ctx.city.nearestRoad(at[0], at[2], at[1], 40);
    if (!h) return new Path([at[0], at[1], at[2]]);
    const e0 = h.edge,
      fwd = e0.oneway || yaw === undefined || Math.cos(h.yaw - yaw) >= 0,
      s0 = h.s;
    const go = (left: number, up: boolean): number[] => {
      const out: number[] = [];
      let e = e0,
        dir = up;
      for (let first = true, n = 0; left > 0 && n < 40; first = false, n++) {
        const q = new Path(e.pts),
          a = first ? s0 : dir ? 0 : q.length,
          end = dir ? q.length : 0,
          stop = Math.abs(end - a) > left ? a + Math.sign(end - a) * left : end;
        for (let i = 0; i < q.n; i++) {
          const k = dir ? i : q.n - 1 - i,
            s = q.s[k];
          if (dir ? s > a && s < stop : s < a && s > stop) out.push(q.pts[k * 3], q.pts[k * 3 + 1], q.pts[k * 3 + 2]);
        }
        out.push(...q.at(stop));
        left -= Math.abs(stop - a);
        if (stop !== end) break;
        // straight on: the street that turns least; against a one-way street only when the zone itself looks backwards
        // along it
        const node = dir ? e.b : e.a,
          u = q.at(dir ? Math.max(0, q.length - 6) : Math.min(q.length, 6)),
          here = nodes[node].pos,
          y0 = headingTo(u, here);
        let best = 1.1,
          next: RoadEdge | null = null,
          nd = true;
        for (const id of nodes[node].edges) {
          const f = edges[id];
          if (f === e || f.cls > 7) continue;
          const out1 = f.a === node,
            w = new Path(f.pts),
            v = w.at(out1 ? Math.min(w.length, 6) : Math.max(0, w.length - 6)),
            t = Math.abs(wrapPi(headingTo(here, v) - y0)) - (f.name === e.name ? 0.25 : 0);
          if (f.oneway && out1 !== (up === fwd)) continue;
          if (t < best) {
            best = t;
            next = f;
            nd = out1;
          }
        }
        if (!next) break;
        e = next;
        dir = nd;
      }
      return out;
    };
    const A = go(ahead, fwd),
      B = go(back, !fwd),
      P: number[] = [];
    for (let i = B.length - 3; i >= 0; i -= 3) P.push(B[i], B[i + 1], B[i + 2]);
    P.push(h.pos[0], h.pos[1], h.pos[2], ...A);
    return new Path(dedupe(P));
  }

  /** A streetcar's way from one point to another, leaving with heading `yaw`: over tracks of its own, which belong to
   *  no street, and through lanes it shares. null where no rails lead there. */
  track(from: ArrayLike<number>, yaw: number, to: ArrayLike<number>): Float32Array | null {
    const { lanes } = this.ctx.city,
      H = new Heap(),
      best = new Map<number, number>(),
      prev = new Map<number, number>(),
      on = (l: Lane) => l.kind === 'streetcar' || l.kind === 'mixed',
      A = new Map<number, number>(),
      B = new Map<number, number>();
    for (const l of lanes)
      if (on(l)) {
        const a = foot(l.pts, from[0], from[2]),
          b = foot(l.pts, to[0], to[2]);
        if (a.d < 16 && Math.cos(new Path(l.pts).yaw(a.s, 3) - yaw) > 0.6) {
          A.set(l.id, a.s);
          best.set(l.id, 0);
          H.push(a.d, l.id);
        }
        if (b.d < 16) B.set(l.id, b.s);
      }
    const done = new Set<number>();
    while (H.size) {
      const [c, id] = H.pop();
      if (done.has(id)) continue;
      done.add(id);
      const end = B.get(id),
        first = !prev.has(id) ? A.get(id)! : 0;
      if (end !== undefined && end > first + 1) {
        const chain = [id];
        while (prev.has(chain[0])) chain.unshift(prev.get(chain[0])!);
        const out: number[] = [];
        chain.forEach((k, i) => {
          const P = new Path(lanes[k].pts),
            s0 = i ? 0 : first,
            s1 = k === id ? end : P.length;
          out.push(...P.at(s0));
          for (let j = 0; j < P.n; j++)
            if (P.s[j] > s0 + 0.5 && P.s[j] < s1 - 0.5) out.push(P.pts[j * 3], P.pts[j * 3 + 1], P.pts[j * 3 + 2]);
          out.push(...P.at(s1));
        });
        return smoothPath(dedupe(out), 2.5, 2);
      }
      for (const n of lanes[id].next) {
        const k = c + lanes[id].length - first;
        if (on(lanes[n]) && !A.has(n) && k < (best.get(n) ?? 1e9)) {
          best.set(n, k);
          prev.set(n, id);
          H.push(k, n);
        }
      }
    }
    return null;
  }

  /** Which lane a drivable line runs in, looked up every twelve metres: metres along the line, along the lane, and to
   *  the right of the lane's middle. */
  lanesAlong(line: Path): { s: number; at: number; off: number; lane: Lane | null }[] {
    const v: Vec3 = [0, 0, 0],
      n = Math.floor(line.length / 12) + 1;
    return Array.from({ length: n }, (_, i) => {
      const s = i * 12,
        p = line.at(s, v),
        h = this.ctx.city.nearestLane(p[0], p[2], p[1], line.yaw(s, 6), 4);
      return { s, at: h?.s ?? 0, off: h?.off ?? 0, lane: h?.lane ?? null };
    });
  }

  /** how far the outermost lanes of this direction are from one of them, left (negative) and right */
  private siblings(l: Lane): [number, number] {
    let r = this.sides.get(l.id);
    if (r) return r;
    const m = ((l.pts.length / 6) | 0) * 3,
      at: Vec3 = [l.pts[m], l.pts[m + 1], l.pts[m + 2]],
      P = new Path(l.pts),
      y = P.yaw(P.s[m / 3], 4);
    const D = this.lanesOf(l.edge, l.dir < 0, 'car mixed', at)
      .filter(q => !this.reserved.has(q.id))
      .map(q => {
        const f = foot(q.pts, at[0], at[2]).pos;
        return (f[0] - at[0]) * Math.cos(y) - (f[2] - at[2]) * Math.sin(y);
      });
    this.sides.set(l.id, (r = [Math.min(0, ...D), Math.max(0, ...D)]));
    return r;
  }

  private sides = new Map<number, [number, number]>();

  /** Room to pass: metres to the left (negative) and to the right of the line that are still lanes of the same
   *  direction and not the streetcar's. In a turn there is room for one. */
  beside(line: Path, A = this.lanesAlong(line)): (s: number) => [number, number] {
    const n = A.length,
      R = A.map(({ lane: l, off }): [number, number] | null => {
        if (!l || l.edge < 0) return null;
        const [a, b] = this.siblings(l);
        return [Math.min(0, a - off) - 0.4, Math.max(0, b - off) + 0.5];
      });
    // a crossing is as wide as the street before and after it when the line goes straight on
    for (let i = 0; i < n; i++)
      if (!R[i]) {
        let j = i;
        while (j < n && !R[j]) j++;
        const a = R[i - 1],
          b = R[j],
          bend = Math.abs(wrapPi(line.yaw(A[Math.min(j, n - 1)].s, 6) - line.yaw(A[Math.max(0, i - 1)].s, 6))),
          q: [number, number] = bend < 0.35 && a && b ? [Math.max(a[0], b[0]), Math.min(a[1], b[1])] : [-1.4, 1.4];
        for (; i < j; i++) R[i] = q;
      }
    return s => {
      const i = clamp(Math.floor(s / 12), 0, n - 1);
      let lo = -9,
        hi = 9;
      for (let k = i; k < Math.min(n, i + 4); k++) {
        lo = Math.max(lo, R[k]![0]);
        hi = Math.min(hi, R[k]![1]);
      }
      return [lo, hi];
    };
  }

  /** Is it an expressway at this share (0..1) of a planned drive? */
  expressway(plan: Plan): (share: number) => boolean {
    const { edges } = this.ctx.city,
      N = plan.steps.length - 1,
      F: [number, number][] = [];
    let s = 0;
    plan.steps.forEach((st, i) => {
      const e = edges[st >> 1],
        back = st & 1,
        a = i ? (back ? e.length : 0) : plan.from,
        b = i < N ? (back ? 0 : e.length) : plan.to,
        l = Math.abs(b - a);
      if (e.cls === 0) F.push([s, s + l]);
      s += l;
    });
    return u => {
      const x = u * s;
      return F.some(([a, b]) => x >= a && x <= b);
    };
  }

  /** metres of city street and of expressway along a mission route in the loaded city, planned leg by leg */
  measure(ids: Place[]): { city: number; fast: number; spots: Spot[] } {
    const spots = ids.map((p, i) => this.spot(p, i + 1 < ids.length ? this.where(ids[i + 1]) : undefined));
    let city = 0,
      fast = 0;
    if (spots.length > 1) {
      const pl = this.plan(spots[0].pos, spots[0].yaw, spots[spots.length - 1], spots.slice(1, -1));
      if (pl) {
        for (const st of pl.steps) {
          const e = this.ctx.city.edges[st >> 1];
          if (e.cls === 0) fast += e.length;
        }
        city = Math.max(0, pl.route.length - fast);
      }
    }
    return { city, fast, spots };
  }
}

/** a line as the contract hands it to missions */
export function courseOf(S: Streets, pts: Float32Array): MissionCourse {
  const P = new Path(pts);
  return {
    pts,
    length: P.length,
    at(s, right = 0) {
      const yaw = P.yaw(s),
        pos = P.at(s);
      return { pos: [pos[0] + Math.cos(yaw) * right, pos[1], pos[2] - Math.sin(yaw) * right], yaw };
    },
    near: p => {
      const w = S.where(p);
      return P.find(w[0], w[2]).s;
    },
  };
}

const dedupe = (p: number[]) => {
  const o: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const k = o.length;
    if (k && Math.hypot(p[i] - o[k - 3], p[i + 2] - o[k - 1]) < 0.3) continue;
    o.push(p[i], p[i + 1], p[i + 2]);
  }
  return o;
};

/** The line on the map: a route to the target through the corners the mission wants, renewed when the driver goes his
 *  own way. */
export class Gps {
  route: Route | null = null;
  plan: Plan | null = null;
  path: Path | null = null;
  along = 0;
  /** metres to go */
  left = 0;
  /** seconds off the line */
  off = 0;
  /** how often the line had to be found again */
  renewed = 0;
  private to: Spot | null = null;
  private via: Spot[] = [];
  private wait = 0;

  constructor(
    private ctx: Ctx,
    private streets: Streets,
  ) {}

  /** `line` false: know the way, but keep it to yourself. `strict`: corners are gates, only pass() takes one off the
   *  list and no short cut is accepted */
  set(to: Spot | null, via: Spot[] = [], line = true, strict = false) {
    this.to = to;
    this.via = [...via];
    this.line = line;
    this.strict = strict;
    this.route = this.plan = this.path = null;
    this.renewed = 0;
    this.off = 0;
    this.along = 0;
    if (to) this.solve();
  }

  line = true;
  private strict = false;

  /** the next corner has been driven through */
  pass() {
    this.via.shift();
  }

  /** a new line from where the car is now */
  renew() {
    this.renewed++;
    this.solve();
  }

  /** the car was moved: look for it again on the whole line */
  relocate() {
    if (this.path) {
      const p = this.ctx.player.pos,
        f = this.path.find(p[0], p[2]);
      if (f.d < 40) this.along = f.s;
    }
  }

  get target() {
    return this.to;
  }

  private solve() {
    const p = this.ctx.player;
    this.wait = 1.2;
    if (!this.to) return;
    let pl = this.streets.plan(p.pos, p.yaw, this.to, this.via);
    // a corner that was cut stays cut: drop it when going back costs a lot more than going on
    while (!this.strict && this.renewed && pl && this.via.length) {
      const q = this.streets.plan(p.pos, p.yaw, this.to, this.via.slice(1));
      if (q && q.route.length < pl.route.length * 0.8) {
        pl = q;
        this.via.shift();
      } else break;
    }
    this.plan = pl;
    this.route = pl?.route ?? null;
    this.path = pl ? new Path(pl.route.pts) : null;
    this.along = 0;
    this.left = pl?.route.length ?? flat(p.pos, this.to.pos);
  }

  update(dt: number) {
    if (!this.to) return;
    const p = this.ctx.player.pos;
    this.wait -= dt;
    if (!this.path) {
      this.left = flat(p, this.to.pos);
      if (this.wait <= 0) this.solve();
      return;
    }
    const f = this.path.find(p[0], p[2], this.along);
    if (f.d < 40) this.along = f.s;
    this.left = this.path.length - this.along;
    while (!this.strict && this.via.length && flat(p, this.via[0].pos) < 30) this.via.shift();
    this.off = f.d > 34 ? this.off + dt : 0;
    if (this.off > 1.6 && this.wait <= 0) {
      this.renewed++;
      this.solve();
      this.off = 0;
    }
  }
}
