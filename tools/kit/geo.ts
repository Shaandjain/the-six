/** Geometry kernel for pieces that fit every size (see src/city/kit/format.ts). A coordinate is metres, or [share of
 *  the piece's size, metres]. Models are written at a nominal size; the baker, normals and winding work on that size,
 *  the shader on the real one. */
import fs from 'node:fs';
import {
  FX,
  OPTIONS,
  REACH,
  SLOT,
  word,
  type Axis,
  type Fx,
  type Piece,
  type Slot,
} from '../../src/city/kit/format.ts';
import { packOct, toHalf } from '../../src/core/math.ts';

export type C = number | readonly [number, number];
export type P3 = readonly [C, C, C];
export type V3 = [number, number, number];
export type RGB = readonly [number, number, number];

const MATS: string[] = JSON.parse(
  fs.readFileSync(new URL('../../data/materials.json', import.meta.url), 'utf8'),
).materials.map((m: { name: string }) => m.name);

export const sh = (c: C) => (typeof c === 'number' ? 0 : c[0]),
  me = (c: C) => (typeof c === 'number' ? c : c[1]);

/** move by metres */
export const by = (c: C, d: number): C => (typeof c === 'number' ? c + d : [c[0], c[1] + d]);
export const mix = (a: C, b: C, t: number): C => [sh(a) + (sh(b) - sh(a)) * t, me(a) + (me(b) - me(a)) * t];

export const R1: C = [1, 0],
  MID: C = [0.5, 0];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): [number, number][] =>
  range(n + 1).map(i => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

const srgb = (x: number) =>
  Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)));

/** Ear clipping for a simple polygon in the plane, any winding. */
export function ears(p: [number, number][]): [number, number, number][] {
  const area = p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + a[0] * b[1] - b[0] * a[1];
    }, 0),
    id = range(p.length),
    out: [number, number, number][] = [];
  if (area < 0) id.reverse();
  const c = (a: number, b: number, d: number) =>
    (p[b][0] - p[a][0]) * (p[d][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[d][0] - p[a][0]);
  let guard = 0;
  while (id.length > 3 && guard++ < 999) {
    let cut = -1;
    for (let i = 0; i < id.length; i++) {
      const a = id[(i + id.length - 1) % id.length],
        b = id[i],
        d = id[(i + 1) % id.length];
      if (c(a, b, d) <= 1e-9) continue;
      if (id.some(q => q !== a && q !== b && q !== d && c(a, b, q) > -1e-9 && c(b, d, q) > -1e-9 && c(d, a, q) > -1e-9))
        continue;
      cut = i;
      out.push([a, b, d]);
      break;
    }
    if (cut < 0) break;
    id.splice(cut, 1);
  }
  if (id.length === 3) out.push([id[0], id[1], id[2]]);
  return out;
}

/** effects that need the alpha-tested surface */
const CUT = new Set<Fx>(['lattice', 'grate', 'pickets', 'iron', 'leaf', 'screen', 'guard']);
/** Both wood pictures show a wall of upright planks. One board or moulding keeps to the grain of a single plank (these
 *  effects) and carries its number in aux; the effect `planks` asks for the picture as it is */
const BOARD: Record<string, Fx> = { wood_painted: 'grain', wood: 'timber' };
/** how the picture lies on a face: as `turn` says, with the grain along the longer side, or with level courses
 *  (shingles) */
const LAY = { turn: 0, grain: 1, courses: 2 };

interface State {
  mat: number;
  slot: number;
  col: RGB;
  fx: number;
  turn: boolean;
  lay: number;
  sway: boolean;
  group: number;
  rep: number;
  k: number;
  cut: boolean;
  axis: Axis | -1;
  two: boolean;
}

export class Geo {
  S: number[] = [];
  O: number[] = [];
  N: number[] = [];
  A: number[] = [];
  COL: number[] = [];
  W: number[] = [];
  I: number[] = [];
  /** per triangle: 1 = goes to the alpha-tested surface */
  cut: number[] = [];
  ao: number[] = [];
  readonly lod: 0 | 1 | 2;
  readonly piece: Piece;
  readonly size: V3;
  readonly n: number;

  private s: State = {
    mat: 0,
    slot: 0,
    col: [1, 1, 1],
    fx: 0,
    turn: false,
    lay: 0,
    sway: false,
    group: 0,
    rep: 0,
    k: 0,
    cut: false,
    axis: -1,
    two: false,
  };

  /** number of the board being made; the faces of one box share it */
  private board = 0;
  private inside = 0;

  /** size = nominal metres, n = nominal repeat count */
  constructor(piece: Piece, lod: 0 | 1 | 2, size: V3, n: number) {
    this.piece = piece;
    this.lod = lod;
    this.size = size;
    this.n = n;
  }

  get hi() {
    return this.lod === 0;
  }

  get mid() {
    return this.lod < 2;
  }

  L<T>(a: T, b: T, c: T): T {
    return this.lod === 0 ? a : this.lod === 1 ? b : c;
  }

  // ---- state
  /** material, colour slot, linear colour (a factor on the slot's colour), effect */
  m(mat: string, slot: Slot = 'fixed', col: RGB | number = 1, fx: Fx | 'planks' = 'none') {
    const i = MATS.indexOf(mat),
      one = fx === 'none' ? BOARD[mat] : undefined,
      e: Fx = one ?? (fx === 'planks' ? 'none' : fx);
    if (i < 0) throw new Error('unknown material ' + mat);
    Object.assign(this.s, {
      mat: i,
      slot: SLOT[slot],
      col: typeof col === 'number' ? [col, col, col] : col,
      fx: FX[e],
      turn: false,
      lay: one ? LAY.grain : mat === 'roof_shingle' ? LAY.courses : LAY.turn,
      sway: false,
      axis: -1,
      cut: CUT.has(e),
    });
    return this;
  }

  tint(col: RGB | number) {
    this.s.col = typeof col === 'number' ? [col, col, col] : col;
    return this;
  }

  /** upright pictures (planks) laid down: their joints then run along x (z on faces that look along x) */
  turn(on = true) {
    this.s.turn = on;
    this.s.lay = LAY.turn;
    return this;
  }

  bare() {
    this.s.axis = 3;
    return this;
  }

  private with(o: Partial<State>, f: () => void) {
    const k = this.s;
    this.s = { ...k, ...o };
    f();
    const { mat, slot, col, fx, turn, lay, sway, axis, cut } = this.s;
    this.s = { ...k, mat, slot, col, fx, turn, lay, sway, axis, cut };
    return this;
  }

  /** everything f makes is one board */
  private one(f: () => void) {
    if (!this.inside++) this.board++;
    f();
    this.inside--;
    return this;
  }

  opt(name: string, f: () => void) {
    const g = (OPTIONS[this.piece] as readonly string[]).indexOf(name) + 1;
    if (!g) throw new Error(`${this.piece} has no option ${name}`);
    return this.with({ group: g }, f);
  }

  /** f runs for k = 0..max-1; shares along the axes (bits x1 y2 z4) then count inside one cell */
  rep(axes: number, max: number, f: (k: number) => void) {
    for (let k = 0; k < max; k++) this.with({ rep: axes, k }, () => f(k));
    return this;
  }

  sway(f: () => void) {
    return this.with({ sway: true }, f);
  }

  /** both sides visible */
  both(f: () => void) {
    return this.with({ two: true }, f);
  }

  /** stand-in for a row of N thin upright bars: a cut-out sheet on which the shader draws the bars at their true width
   *  (metres) */
  row(x0: C, x1: C, y0: C, y1: C, z: C, width: number) {
    return this.with({ k: Math.min(63, Math.round(width / 0.002)) }, () =>
      this.poly(
        [
          [x0, y0, z],
          [x1, y0, z],
          [x1, y1, z],
          [x0, y1, z],
        ],
        [0, 0, 1],
        [0, 1, 1, 0],
      ),
    );
  }

  // ---- vertices
  at(p: P3): V3 {
    const { rep, k } = this.s;
    return [0, 1, 2].map(a => {
      const s = sh(p[a]);
      return (rep & (1 << a) ? (k + s) / this.n : s) * this.size[a] + me(p[a]);
    }) as V3;
  }

  v(p: P3, n: V3, aux = 0, axis: Axis = 2, flat = false): number {
    const s = this.s;
    for (const c of p) if (Math.abs(me(c)) > REACH) throw new Error(`${this.piece}: offset ${me(c)} m is out of reach`);
    this.S.push(sh(p[0]), sh(p[1]), sh(p[2]));
    this.O.push(me(p[0]), me(p[1]), me(p[2]));
    this.N.push(...n);
    this.A.push(s.lay === LAY.grain ? this.board & 31 : aux);
    this.COL.push(...s.col, 1);
    this.W.push(
      word({
        mat: s.mat,
        slot: s.slot,
        axis: s.axis >= 0 ? (s.axis as Axis) : axis,
        turn: s.turn,
        flat,
        rep: s.rep,
        k: s.k,
        group: s.group,
        fx: s.fx,
        sway: s.sway,
      }),
    );
    this.ao.push(1);
    this.P.push(...this.at(p));
    return this.W.length - 1;
  }

  /** nominal positions */
  P: number[] = [];

  private pos(i: number): V3 {
    return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]];
  }

  tri(a: number, b: number, c: number, out?: V3) {
    const p = this.pos(a),
      q = this.pos(b),
      r = this.pos(c),
      n = cross(sub(q, p), sub(r, p)),
      l = Math.hypot(...n);
    if (l < 1e-9) return;
    const o = out ?? ([0, 1, 2].map(k => this.N[a * 3 + k] + this.N[b * 3 + k] + this.N[c * 3 + k]) as V3),
      f = dot(n, o) >= 0;
    f ? this.I.push(a, b, c) : this.I.push(a, c, b);
    this.cut.push(this.s.cut ? 1 : 0);
    if (this.s.two && !this.s.cut) {
      f ? this.I.push(a, c, b) : this.I.push(a, b, c);
      this.cut.push(0);
    }
  }

  quad(a: number, b: number, c: number, d: number, out?: V3) {
    this.tri(a, b, c, out);
    this.tri(a, c, d, out);
  }

  // ---- shapes
  /** planar polygon; `out` = roughly outward. aux per corner (for FX that need a place on the face) */
  poly(pts: P3[], out: V3, aux?: number[]) {
    const p = pts.map(q => this.at(q));
    let n: V3 = [0, 0, 0];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      n = [
        n[0] + (a[1] - b[1]) * (a[2] + b[2]),
        n[1] + (a[2] - b[2]) * (a[0] + b[0]),
        n[2] + (a[0] - b[0]) * (a[1] + b[1]),
      ];
    });
    n = norm(n);
    if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
    const a = n.map(Math.abs),
      axis = (a[1] >= a[0] && a[1] >= a[2] ? 1 : a[0] > a[2] ? 0 : 2) as Axis,
      varies = [0, 1, 2].map(k => pts.some(q => Math.abs(sh(q[k]) - sh(pts[0][k])) > 1e-6)),
      flat = a.filter(x => x > 0.01).length > 1 && a.some((x, k) => x > 0.01 && varies[k]);
    const s = this.s,
      long = (k: number) => Math.max(...p.map(q => q[k])) - Math.min(...p.map(q => q[k]));
    if (!this.inside) this.board++;
    if (s.lay === LAY.grain) s.turn = long(axis === 0 ? 2 : 0) > long(axis === 1 ? 2 : 1);
    else if (s.lay === LAY.courses) s.turn = axis === 1 && a[0] > a[2];
    const id = pts.map((q, i) => this.v(q, n, aux?.[i] ?? 0, axis, flat));
    if (pts.length === 4 && !aux) {
      this.quad(id[0], id[1], id[2], id[3], n);
      return this;
    }
    const flatP = p.map(
      q => (axis === 1 ? [q[0], q[2]] : axis === 0 ? [q[2], q[1]] : [q[0], q[1]]) as [number, number],
    );
    for (const [i, j, k] of pts.length === 4
      ? [
          [0, 1, 2],
          [0, 2, 3],
        ]
      : ears(flatP))
      this.tri(id[i], id[j], id[k], n);
    return this;
  }

  box(x0: C, x1: C, y0: C, y1: C, z0: C, z1: C, skip = '') {
    return this.one(() => {
      const q = (x: C, y: C, z: C): P3 => [x, y, z];
      if (!skip.includes('l')) this.poly([q(x0, y0, z0), q(x0, y0, z1), q(x0, y1, z1), q(x0, y1, z0)], [-1, 0, 0]);
      if (!skip.includes('r')) this.poly([q(x1, y0, z1), q(x1, y0, z0), q(x1, y1, z0), q(x1, y1, z1)], [1, 0, 0]);
      if (!skip.includes('b')) this.poly([q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1)], [0, -1, 0]);
      if (!skip.includes('t')) this.poly([q(x0, y1, z1), q(x1, y1, z1), q(x1, y1, z0), q(x0, y1, z0)], [0, 1, 0]);
      if (!skip.includes('k')) this.poly([q(x1, y0, z0), q(x0, y0, z0), q(x0, y1, z0), q(x1, y1, z0)], [0, 0, -1]);
      if (!skip.includes('f')) this.poly([q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)], [0, 0, 1]);
    });
  }

  /** closed outline swept along an axis. Outline coordinates: axis x -> (z, y), axis y -> (x, z), axis z -> (x, y).
   *  `crease` in degrees keeps corners sharp above it; open = no last edge (sits on a wall) */
  sweep(
    axis: 0 | 1 | 2,
    prof: (readonly [C, C])[],
    a: C,
    b: C,
    o: { caps?: string; crease?: number; open?: boolean } = {},
  ) {
    return this.one(() => {
      const P = (q: readonly [C, C], t: C): P3 =>
          axis === 0 ? [t, q[1], q[0]] : axis === 1 ? [q[0], t, q[1]] : [q[0], q[1], t],
        ax: V3 = [0, 0, 0];
      ax[axis] = 1;
      const n = prof.length,
        nom = prof.map(q => this.at(P(q, a))),
        cen = nom.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n, s[2] + q[2] / n] as V3, [0, 0, 0] as V3);
      let ar: V3 = [0, 0, 0];
      nom.forEach((q, i) => {
        const c = cross(sub(q, cen), sub(nom[(i + 1) % n], cen));
        ar = [ar[0] + c[0], ar[1] + c[1], ar[2] + c[2]];
      });
      const sg = Math.sign(dot(ar, ax)) || 1;
      const E = nom.map((q, i) => {
          const d = norm(sub(nom[(i + 1) % n], q)),
            c = norm(cross(d, ax));
          return [c[0] * sg, c[1] * sg, c[2] * sg] as V3;
        }),
        cr = Math.cos(((o.crease ?? 0) * Math.PI) / 180);
      for (let i = 0; i < n - (o.open ? 1 : 0); i++) {
        const j = (i + 1) % n;
        if (Math.hypot(...sub(nom[i], nom[j])) < 1e-6) continue;
        const at = (k: number, other: V3): V3 =>
            o.crease && dot(E[i], other) > cr
              ? norm([E[i][0] + other[0], E[i][1] + other[1], E[i][2] + other[2]])
              : E[i],
          n0 = at(i, E[(i + n - 1) % n]),
          n1 = at(j, E[j]);
        if (!o.crease) {
          this.poly([P(prof[i], a), P(prof[j], a), P(prof[j], b), P(prof[i], b)], E[i]);
          continue;
        }
        const e = E[i].map(Math.abs),
          tx = (e[1] >= e[0] && e[1] >= e[2] ? 1 : e[0] > e[2] ? 0 : 2) as Axis;
        if (this.s.lay === LAY.grain) this.s.turn = axis === 0 || (axis === 2 && tx === 0);
        this.quad(
          this.v(P(prof[i], a), n0, 0, tx),
          this.v(P(prof[j], a), n1, 0, tx),
          this.v(P(prof[j], b), n1, 0, tx),
          this.v(P(prof[i], b), n0, 0, tx),
          E[i],
        );
      }
      const caps = o.caps ?? 'ab';
      if (caps.includes('a'))
        this.poly(
          prof.map(q => P(q, a)),
          ax.map(x => -x) as V3,
        );
      if (caps.includes('b'))
        this.poly(
          prof.map(q => P(q, b)),
          ax,
        );
    });
  }

  /** round post: [radius, height] bottom to top, closed by the first and last radius 0 if wanted */
  lathe(x: C, z: C, prof: (readonly [number, C])[], seg: number, o: { crease?: number; a0?: number } = {}) {
    this.board++;
    this.s.turn = false;
    const cr = Math.cos(((o.crease ?? 40) * Math.PI) / 180),
      y = prof.map(p => this.at([x, p[1], z])[1]),
      E = prof.slice(1).map((p, i) => {
        const dr = p[0] - prof[i][0],
          dy = y[i + 1] - y[i],
          l = Math.hypot(dr, dy) || 1;
        return [dy / l, -dr / l] as [number, number];
      }),
      a0 = ((o.a0 ?? 0) * Math.PI) / 180;
    const smooth = (i: number, j: number): [number, number] => {
      const a = E[i],
        b = E[j];
      if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a;
      const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    for (let i = 0; i < E.length; i++) {
      if (Math.abs(y[i + 1] - y[i]) + Math.abs(prof[i + 1][0] - prof[i][0]) < 1e-6) continue;
      const n0 = smooth(i, i - 1),
        n1 = smooth(i, i + 1),
        ring = (q: readonly [number, C], n: [number, number]) =>
          range(seg + 1).map(s => {
            const a = a0 + (s / seg) * Math.PI * 2,
              c = Math.cos(a),
              d = Math.sin(a);
            return this.v([by(x, c * q[0]), q[1], by(z, d * q[0])], [c * n[0], n[1], d * n[0]], s / seg, 2);
          }),
        A = ring(prof[i], n0),
        B = ring(prof[i + 1], n1);
      for (let s = 0; s < seg; s++) this.quad(A[s], A[s + 1], B[s + 1], B[s]);
    }
    return this;
  }

  /** round bar through points, radius in metres */
  tube(pts: P3[], r: number | number[], seg = this.L(8, 5, 3), closed = false, caps = true) {
    const p = pts.map(q => this.at(q)),
      n = p.length,
      rad = (i: number) => (typeof r === 'number' ? r : r[i]),
      dir = p.map((q, i) => {
        const a = closed ? p[(i + n - 1) % n] : p[Math.max(0, i - 1)],
          b = closed ? p[(i + 1) % n] : p[Math.min(n - 1, i + 1)];
        return norm(sub(b, a));
      });
    let up: V3 = Math.abs(dir[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const rows: number[][] = [];
    for (let i = 0; i < n + (closed ? 1 : 0); i++) {
      const j = i % n,
        t = dir[j];
      up = norm(sub(up, [t[0] * dot(up, t), t[1] * dot(up, t), t[2] * dot(up, t)]));
      const b = cross(t, up);
      rows.push(
        range(seg + 1).map(s => {
          const a = (s / seg) * Math.PI * 2,
            d = [0, 1, 2].map(k => up[k] * Math.cos(a) + b[k] * Math.sin(a)) as V3,
            q = pts[j];
          return this.v(
            [by(q[0], d[0] * rad(j)), by(q[1], d[1] * rad(j)), by(q[2], d[2] * rad(j))],
            d,
            0,
            Math.abs(t[1]) > 0.7 ? 2 : Math.abs(t[0]) > 0.7 ? 2 : 0,
          );
        }),
      );
    }
    for (let i = 0; i + 1 < rows.length; i++)
      for (let s = 0; s < seg; s++) this.quad(rows[i][s], rows[i][s + 1], rows[i + 1][s + 1], rows[i + 1][s]);
    if (!closed && caps && this.hi)
      for (const e of [0, n - 1]) {
        const k = e ? 1 : -1,
          t = dir[e],
          d: V3 = [t[0] * k, t[1] * k, t[2] * k],
          ring = rows[e === 0 ? 0 : rows.length - 1].slice(0, seg).map(i =>
            this.v(
              [
                [this.S[i * 3], this.O[i * 3]],
                [this.S[i * 3 + 1], this.O[i * 3 + 1]],
                [this.S[i * 3 + 2], this.O[i * 3 + 2]],
              ],
              d,
            ),
          );
        for (let s = 1; s + 1 < seg; s++) this.tri(ring[0], ring[s], ring[s + 1], d);
      }
    return this;
  }

  rod(a: P3, b: P3, r: number, seg?: number) {
    return this.tube([a, b], r, seg);
  }

  /** square bar between two points (upright cross-section in y) */
  bar(a: P3, b: P3, w: number, h: number) {
    return this.one(() => {
      const p = this.at(a),
        q = this.at(b),
        d = norm(sub(q, p)),
        s: V3 = Math.abs(d[1]) > 0.98 ? [1, 0, 0] : norm(cross([0, 1, 0], d)),
        t = Math.abs(d[1]) > 0.98 ? ([0, 0, 1] as V3) : norm(cross(d, s)),
        c = (e: P3, i: number, j: number): P3 =>
          [0, 1, 2].map(k => by(e[k], (s[k] * w * i + t[k] * h * j) / 2)) as unknown as P3,
        K = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
      K.forEach(([i, j], k) => {
        const [m, n] = K[(k + 1) % 4],
          o = [0, 1, 2].map(x => s[x] * (i + m) + t[x] * (j + n)) as V3;
        this.poly([c(a, i, j), c(a, m, n), c(b, m, n), c(b, i, j)], o);
      });
      this.poly(
        K.map(([i, j]) => c(a, i, j)),
        [-d[0], -d[1], -d[2]],
      );
      this.poly(
        K.map(([i, j]) => c(b, i, j)),
        d,
      );
    });
  }

  /** smooth skin through a grid of points; normals come from the grid, `out` tells the side */
  sheet(
    nu: number,
    nv: number,
    f: (u: number, v: number) => P3,
    out: V3 | ((u: number, v: number) => V3),
    o: { aux?: (u: number, v: number) => number; axis?: Axis; closed?: boolean } = {},
  ) {
    const g = (i: number, j: number) =>
        this.at(
          f(
            o.closed ? (((i % nu) + nu) % nu) / nu : Math.min(1, Math.max(0, i / nu)),
            Math.min(1, Math.max(0, j / nv)),
          ),
        ),
      id: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = sub(g(i + 1, j), g(i - 1, j)),
          b = sub(g(i, j + 1), g(i, j - 1));
        let n = norm(cross(a, b));
        const w = typeof out === 'function' ? out(i / nu, j / nv) : out;
        if (dot(n, w) < 0) n = [-n[0], -n[1], -n[2]];
        const e = n.map(Math.abs);
        id.push(
          this.v(
            f(i / nu, j / nv),
            n,
            o.aux?.(i / nu, j / nv) ?? 0,
            o.axis ?? ((e[1] >= e[0] && e[1] >= e[2] ? 1 : e[0] > e[2] ? 0 : 2) as Axis),
          ),
        );
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        this.quad(id[a], id[a + 1], id[a + nu + 2], id[a + nu + 1]);
      }
    return this;
  }

  ball(c: P3, r: number | V3, seg = this.L(10, 6, 4), rows = this.L(6, 4, 2), v0 = 0, v1 = 1) {
    const q: V3 = typeof r === 'number' ? [r, r, r] : r;
    return this.sheet(
      seg,
      rows,
      (a, b) => {
        const t = a * Math.PI * 2,
          y = -Math.cos((v0 + (v1 - v0) * b) * Math.PI),
          s = Math.sin((v0 + (v1 - v0) * b) * Math.PI);
        return [by(c[0], Math.cos(t) * s * q[0]), by(c[1], y * q[1]), by(c[2], Math.sin(t) * s * q[2])];
      },
      (a, b) => {
        const t = a * Math.PI * 2,
          s = Math.sin((v0 + (v1 - v0) * b) * Math.PI);
        return [Math.cos(t) * s, -Math.cos((v0 + (v1 - v0) * b) * Math.PI), Math.sin(t) * s];
      },
      { closed: true, axis: 2 },
    );
  }

  /** 32-byte vertices */
  vertices(): Uint32Array {
    const n = this.W.length,
      u = new Uint32Array(n * 8),
      f = new Float32Array(u.buffer),
      s16 = (x: number) => Math.round((x / REACH) * 32767) & 0xffff;
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      f.set([this.S[i * 3], this.S[i * 3 + 1], this.S[i * 3 + 2]], o);
      u[o + 3] = packOct(this.N[i * 3], this.N[i * 3 + 1], this.N[i * 3 + 2]);
      u[o + 4] = (s16(this.O[i * 3]) | (s16(this.O[i * 3 + 1]) << 16)) >>> 0;
      u[o + 5] = (toHalf(this.O[i * 3 + 2]) | (toHalf(this.A[i]) << 16)) >>> 0;
      u[o + 6] =
        (srgb(this.COL[i * 4]) |
          (srgb(this.COL[i * 4 + 1]) << 8) |
          (srgb(this.COL[i * 4 + 2]) << 16) |
          (Math.round(this.ao[i] * 255) << 24)) >>>
        0;
      u[o + 7] = this.W[i];
    }
    return u;
  }
}
