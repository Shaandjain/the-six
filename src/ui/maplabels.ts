/** Street names on the map. Edges of one name are joined into long lines; along each line names stand at fixed spots,
 *  so they stay put while the map moves. */
import type { CityApi } from '../game/api';
import { abbr } from './dom';

export interface Street {
  text: string;
  cls: number;
  /** x z pairs and metres from the start */
  p: Float32Array;
  s: Float32Array;
  box: [number, number, number, number];
}

export interface Label {
  st: Street;
  at: number;
  x: number;
  z: number;
  /** reading direction */
  a: number;
  w: number;
  size: number;
  bent: boolean;
}

type Box = readonly [number, number, number, number];
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function joinStreets(city: CityApi): Street[] {
  const by = new Map<string, Set<number>>(),
    out: Street[] = [];
  for (const e of city.edges)
    if (e.name && e.cls <= 7) {
      const l = by.get(e.name);
      l ? l.add(e.id) : by.set(e.name, new Set([e.id]));
    }
  for (const [name, left] of by)
    while (left.size) {
      const first = city.edges[left.values().next().value!];
      left.delete(first.id);
      let pts: number[] = [],
        cls = first.cls;
      for (let i = 0; i < first.pts.length; i += 3) pts.push(first.pts[i], first.pts[i + 2]);
      // grow at the far end, then turn the line round and grow at the other one
      for (let side = 0, node = first.b; side < 2; side++) {
        for (;;) {
          const n = pts.length,
            dir = Math.atan2(pts[n - 1] - pts[n - 3], pts[n - 2] - pts[n - 4]);
          let best = -1,
            ba = 0.8;
          for (const id of city.nodes[node]?.edges ?? []) {
            if (!left.has(id)) continue;
            const e = city.edges[id],
              q = e.pts,
              m = q.length,
              f = e.a === node,
              a = f ? Math.atan2(q[5] - q[2], q[3] - q[0]) : Math.atan2(q[m - 4] - q[m - 1], q[m - 6] - q[m - 3]),
              t = turn(a, dir);
            if (t < ba) {
              ba = t;
              best = id;
            }
          }
          if (best < 0) break;
          left.delete(best);
          const e = city.edges[best],
            q = e.pts,
            f = e.a === node;
          cls = Math.min(cls, e.cls);
          for (let k = 1; k < q.length / 3; k++) {
            const j = (f ? k : q.length / 3 - 1 - k) * 3;
            pts.push(q[j], q[j + 2]);
          }
          node = f ? e.b : e.a;
        }
        if (side) break;
        const r: number[] = [];
        for (let i = pts.length - 2; i >= 0; i -= 2) r.push(pts[i], pts[i + 1]);
        pts = r;
        node = first.a;
      }
      const p = new Float32Array(pts),
        s = new Float32Array(p.length / 2),
        box: Street['box'] = [p[0], p[1], p[0], p[1]];
      for (let i = 1; i < s.length; i++) {
        const x = p[i * 2],
          z = p[i * 2 + 1];
        s[i] = s[i - 1] + Math.hypot(x - p[i * 2 - 2], z - p[i * 2 - 1]);
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], z);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], z);
      }
      if (s[s.length - 1] > 30) out.push({ text: abbr(name), cls, p, s, box });
    }
  return out.sort((a, b) => a.cls - b.cls || b.s[b.s.length - 1] - a.s[a.s.length - 1]);
}

/** point at a distance along a street, and the direction there */
export function along(st: Street, at: number): [x: number, z: number, a: number] {
  const { p, s } = st;
  let lo = 0,
    hi = s.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    s[m] <= at ? (lo = m) : (hi = m - 1);
  }
  const u = (at - s[lo]) / Math.max(1e-6, s[lo + 1] - s[lo]),
    x0 = p[lo * 2],
    z0 = p[lo * 2 + 1],
    dx = p[lo * 2 + 2] - x0,
    dz = p[lo * 2 + 3] - z0;
  return [x0 + dx * u, z0 + dz * u, Math.atan2(dz, dx)];
}

/** Occupied places in screen pixels at a given density. */
export class Taken {
  private set = new Set<number>();
  constructor(readonly d: number) {}

  private key(x: number, z: number) {
    return Math.round((x * this.d) / 9) * 65536 + Math.round((z * this.d) / 9);
  }

  free(x: number, z: number) {
    return !this.set.has(this.key(x, z));
  }

  /** a box of pixels beside a point in metres: taken from now on if it was free */
  box(x: number, z: number, x0: number, y0: number, x1: number, y1: number, force = false): boolean {
    const { d } = this,
      a = Math.round((x * d + x0) / 9),
      b = Math.round((x * d + x1) / 9),
      c = Math.round((z * d + y0) / 9),
      e = Math.round((z * d + y1) / 9);
    if (!force) for (let i = a; i <= b; i++) for (let j = c; j <= e; j++) if (this.set.has(i * 65536 + j)) return false;
    for (let i = a; i <= b; i++) for (let j = c; j <= e; j++) this.set.add(i * 65536 + j);
    return true;
  }

  mark(x: number, z: number, r = 9) {
    const n = Math.ceil(r / 9),
      q = 9 / this.d;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) this.set.add(this.key(x + i * q, z + j * q));
  }
}

/** Text size per road class at a density in px per metre, 0 = not shown yet */
const SIZE = (cls: number, d: number) =>
  cls <= 1
    ? 15
    : cls <= 3
      ? d < 0.12
        ? 0
        : 15
      : cls === 4
        ? d < 0.3
          ? 0
          : 14
        : cls === 5
          ? d < 0.6
            ? 0
            : 13
          : d < 0.99
            ? 0
            : 13;

const probe = document.createElement('canvas').getContext('2d')!,
  widths = new Map<string, number>();

export const textWidth = (t: string, font = "700 10px 'Six Text'") => {
  const k = font + t;
  let w = widths.get(k);
  if (w === undefined) {
    probe.font = font;
    widths.set(k, (w = probe.measureText(t).width));
  }
  return w;
};

/** Adds the names inside a box to `out`, for zooms from `d` pixels per metre on. Whoever comes first chooses first; a
 *  name that would touch another one is left out. */
export function placeNames(all: Street[], d: number, k: number, box: Box, taken: Taken, out: Label[]) {
  for (const st of all) {
    const size = SIZE(st.cls, d) * k;
    if (!size || st.box[2] < box[0] || st.box[0] > box[2] || st.box[3] < box[1] || st.box[1] > box[3]) continue;
    const w = (textWidth(st.text) * size) / 10,
      len = st.s[st.s.length - 1],
      hw = w / 2 / d;
    if (len < hw * 2.05) continue;
    const n = Math.max(1, Math.round((len * d) / (st.cls <= 3 ? 380 : 520)));
    for (let i = 0; i < n; i++)
      for (const shift of [0, 0.09, -0.09, 0.18, -0.18, 0.28, -0.28, 0.38, -0.38]) {
        const at = Math.max(hw, Math.min(len - hw, ((i + 0.5 + shift) / n) * len)),
          [x, z, a0] = along(st, at);
        if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) continue;
        const A = along(st, at - hw * 0.98),
          B = along(st, at + hw * 0.98),
          bend = Math.max(turn(A[2], a0), turn(B[2], a0), turn(A[2], B[2]));
        if (bend > 0.9) continue;
        let ok = true,
          da = A[2];
        const m = Math.ceil(w / 8),
          P: [number, number][] = [],
          half = (size * 0.55) / d;
        for (let j = 0; j <= m && ok; j++) {
          const q = along(st, at - hw + (2 * hw * j) / m),
            sx = -Math.sin(q[2]) * half,
            sz = Math.cos(q[2]) * half;
          P.push([q[0], q[1]]);
          ok =
            turn(q[2], da) < 0.25 &&
            taken.free(q[0], q[1]) &&
            taken.free(q[0] + sx, q[1] + sz) &&
            taken.free(q[0] - sx, q[1] - sz);
          da = q[2];
        }
        // or the other carriageway already carries the name
        if (!ok || out.some(q => q.st.text === st.text && Math.hypot(q.x - x, q.z - z) * d < 260 * k)) continue;
        for (const q of P) taken.mark(q[0], q[1], size * 0.75);
        const dir = Math.atan2(B[1] - A[1], B[0] - A[0]);
        out.push({
          st,
          at,
          x,
          z,
          a: Math.abs(dir) > Math.PI / 2 + 1e-3 ? dir + Math.PI : dir,
          w,
          size,
          bent: bend > 0.07,
        });
        break;
      }
  }
}
