/** Polygon kernel for street furniture. Every primitive adapts to `g.lod` (0 near, 1 mid, 2 far), so a model is written
 *  once and built three times. Local frame of a prop: origin on the ground, +Y up, front = -Z (the side that faces the
 *  road, or for signals and signs the side people read). Besides triangles a model records lights, wire attachments,
 *  far proxies (thin lines and light points) and collision posts. */
import { FIN_ID, FINISHES } from '../../src/props/finishes.ts';
import {
  KIND,
  TEXT_STYLE,
  type Attach,
  type FarLine,
  type Glint,
  type Head,
  type Post,
  type PropLight,
} from '../../src/props/format.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];

const D = Math.PI / 180,
  { sin, cos, hypot, max, min, round, PI } = Math;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const norm = (a: V3): V3 => {
  const l = hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const mix = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** points on an arc in the plane spanned by two unit axes */
export const arc = (
  c: V3,
  r: number,
  a0: number,
  a1: number,
  n: number,
  ax: V3 = [1, 0, 0],
  ay: V3 = [0, 1, 0],
): V3[] =>
  range(n + 1).map(i => {
    const a = (a0 + ((a1 - a0) * i) / n) * D;
    return add(c, add(mul(ax, cos(a) * r), mul(ay, sin(a) * r)));
  });

/** round the corners of a polyline */
export function fillet(p: V3[], r: number, n = 4): V3[] {
  const o: V3[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = sub(p[i - 1], p[i]),
      b = sub(p[i + 1], p[i]),
      k = min(r, hypot(...a) * 0.49, hypot(...b) * 0.49),
      A = add(p[i], mul(norm(a), k)),
      B = add(p[i], mul(norm(b), k));
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      o.push(mix(mix(A, p[i], t), mix(p[i], B, t), t));
    }
  }
  return [...o, p[p.length - 1]];
}

export const rrect = (w: number, h: number, r: number, n = 4): V2[] => {
  const o: V2[] = [];
  for (const [sx, sy, a0] of [
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
    [1, -1, 270],
  ])
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (90 * i) / n) * D;
      o.push([sx * (w / 2 - r) + cos(a) * r, sy * (h / 2 - r) + sin(a) * r]);
    }
  return o;
};

export const ngon = (n: number, r: number, a0 = 0): V2[] =>
  range(n).map(i => [cos(a0 * D + (i / n) * 2 * PI) * r, sin(a0 * D + (i / n) * 2 * PI) * r]);

export const bez = (p: V3[], n: number): V3[] =>
  range(n + 1).map(i => {
    const t = i / n,
      s = 1 - t;
    const [a, b, c, d] = p;
    return [0, 1, 2].map(k => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]) as V3;
  });

type M12 = number[];

interface TubeOpt {
  seg?: number;
  caps?: boolean;
  closed?: boolean;
  flat?: number;
  up?: V3;
}

export interface PanelOpt {
  back?: string;
  uv?: [number, number, number, number];
  edge?: string;
}

export class Geo {
  P: number[] = [];
  N: number[] = [];
  T: number[] = [];
  U: number[] = [];
  W: number[] = [];
  M: number[] = [];
  I: number[] = [];
  /** 1 = open sheet, seen from both sides; 2 = fur, which throws no baked shade */
  S: number[] = [];
  lights: PropLight[] = [];
  attach: Attach[] = [];
  lines: FarLine[] = [];
  glints: Glint[] = [];
  posts: Post[] = [];
  heads: Head[] = [];
  private x: M12 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  private flip = false;
  private word = 0;
  private grp = 0;
  private wearK = 1;
  private sheet = 0;
  private wood = false;
  private worn = false;
  /** lettering style of this model's text panels */
  label: 'street' | 'cast' | 'stop' | 'gantry' = 'street';
  readonly lod: 0 | 1 | 2;
  readonly variant: number;

  constructor(lod: 0 | 1 | 2, variant = 0) {
    this.lod = lod;
    this.variant = variant;
  }

  get n() {
    return this.P.length / 3;
  }

  get hi() {
    return this.lod === 0;
  }

  get mid() {
    return this.lod < 2;
  }

  /** pick by level of detail */
  L<T>(a: T, b: T, c: T): T {
    return this.lod === 0 ? a : this.lod === 1 ? b : c;
  }

  seg(r: number) {
    return this.L(
      min(36, max(8, 2 * round(5 + r * 34))),
      min(16, max(6, 2 * round(2.6 + r * 11))),
      r > 0.25 ? 8 : r > 0.07 ? 6 : 4,
    );
  }

  // ---- material state
  private set(fin: string, kind = 0, param = 0) {
    const f = FIN_ID[fin];
    if (f === undefined) throw new Error('unknown finish ' + fin);
    this.word = (f | (kind << 8) | (param << 12)) >>> 0;
    this.wood = /^(wood|cedar|ply|teak)/.test(fin);
    this.worn = !!FINISHES[f][1].wear;
    return this;
  }

  /** plain finish from src/props/finishes.ts */
  m(fin: string) {
    return this.set(fin);
  }

  /** finish whose colour comes from a palette, picked by the instance seed */
  pal(fin: string, palette: number, nth = 0) {
    return this.set(fin, KIND.PAL, palette | (nth << 7));
  }

  /** galvanised pole that the placement may paint teal (Spadina) or black (financial district). Arms of black signal
   *  poles are red at Yonge and Dundas */
  pole(arm = false) {
    return this.set('galv', KIND.PAL, arm ? 65 : 64);
  }

  art(name: string, fin = 'sheeting', wave = 0) {
    return this.set(fin, KIND.ART, regionId(name) | (wave << 8));
  }

  /** one of `name0..nameN`, picked by the seed */
  artv(name: string, fin = 'sheeting', wave = 0) {
    return this.set(fin, KIND.ARTV, regionId(name + '0') | (wave << 8));
  }

  lit(name: string) {
    return this.set('poster', KIND.LIT, regionId(name));
  }

  litv(name: string) {
    return this.set('poster', KIND.LITV, regionId(name + '0'));
  }

  /** street advertising: on the lamp circuit, so lit from dusk to dawn */
  ad(name = 'ad') {
    return this.set('poster', KIND.LITV, regionId(name + '0') | 512);
  }

  /** printed sheet of a billboard: matt by day, lit by lamps along its foot at night */
  board(name: string) {
    return this.set('poster', KIND.LITV, regionId(name + '0') | 256);
  }

  /** lettering of the placement: slot 0 and 1 = the two names, 2 = neighbourhood */
  text(slot: number, fin = 'sign_blue', style: number = TEXT_STYLE.PLAIN) {
    return this.set(fin, KIND.TEXT, slot | (style << 2));
  }

  lamp(code: number) {
    return this.set('lens', KIND.LAMP, code);
  }

  /** signal lens: 0 red, 1 amber, 2 green, 3 arrow */
  lens(head: number, colour: 0 | 1 | 2 | 3) {
    return this.set('lens', KIND.SIGNAL, head * 4 + colour);
  }

  ped(head: number, part: 0 | 1) {
    return this.set('lens', KIND.PED, head * 2 + part);
  }

  glow(code: number) {
    return this.set('lens', KIND.GLOW, code);
  }

  flash(code: number) {
    return this.set('lens', KIND.FLASH, code);
  }

  /** palette = id + 1 (0 = finish colour), wave see flutter() in the shader, stripe = every other whole u is white */
  cloth(fin: string, palette = 0, wave = 0, stripe = false) {
    return this.set(fin, KIND.CLOTH, palette | (wave << 6) | (stripe ? 0x200 : 0));
  }

  kind(fin: string, kind: number, param = 0) {
    return this.set(fin, kind, param);
  }

  /** geometry shown only when bits [2*axis, 2*axis+1] of the seed select one of the values in `mask` (bit per value
   *  0..3). A vertex has room for one such rule */
  when(axis: number, mask: number, f: () => void) {
    if (this.grp) throw new Error(`when(${axis}) inside another when()`);
    this.grp = 0x80 | (axis << 4) | mask;
    f();
    this.grp = 0;
    return this;
  }

  // ---- transforms
  /** run f in a child frame: translate, then rotate yaw (y), pitch (x), roll (z) in degrees, optional scale (negative
   *  mirrors) */
  at(p: V3, r: V3 | number, f: () => void, s: V3 | number = 1) {
    const [rx, ry, rz] = typeof r === 'number' ? [0, r, 0] : r,
      [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s,
      cx = cos(rx * D),
      nx = sin(rx * D),
      cy = cos(ry * D),
      ny = sin(ry * D),
      cz = cos(rz * D),
      nz = sin(rz * D);
    const R = [
        cy * cz + ny * nx * nz,
        -cy * nz + ny * nx * cz,
        ny * cx,
        cx * nz,
        cx * cz,
        -nx,
        -ny * cz + cy * nx * nz,
        ny * nz + cy * nx * cz,
        cy * cx,
      ],
      S = [sx, sy, sz],
      a = this.x,
      o: M12 = new Array(12),
      fl = this.flip;
    for (let i = 0; i < 3; i++) {
      for (let k = 0; k < 3; k++)
        o[i * 3 + k] = (a[i * 3] * R[k] + a[i * 3 + 1] * R[3 + k] + a[i * 3 + 2] * R[6 + k]) * S[k];
      o[9 + i] = a[i * 3] * p[0] + a[i * 3 + 1] * p[1] + a[i * 3 + 2] * p[2] + a[9 + i];
    }
    this.x = o;
    if (sx * sy * sz < 0) this.flip = !fl;
    f();
    this.x = a;
    this.flip = fl;
    return this;
  }

  pt(p: V3): V3 {
    const a = this.x;
    return [
      a[0] * p[0] + a[1] * p[1] + a[2] * p[2] + a[9],
      a[3] * p[0] + a[4] * p[1] + a[5] * p[2] + a[10],
      a[6] * p[0] + a[7] * p[1] + a[8] * p[2] + a[11],
    ];
  }

  dir(d: V3): V3 {
    const a = this.x;
    return norm([
      a[0] * d[0] + a[1] * d[1] + a[2] * d[2],
      a[3] * d[0] + a[4] * d[1] + a[5] * d[2],
      a[6] * d[0] + a[7] * d[1] + a[8] * d[2],
    ]);
  }

  private nrm(d: V3): V3 {
    const a = this.x,
      k = (i: number) => a[i] * a[i] + a[3 + i] * a[3 + i] + a[6 + i] * a[6 + i];
    return this.dir([d[0] / k(0), d[1] / k(1), d[2] / k(2)]);
  }

  // ---- raw geometry
  v(p: V3, n: V3, uv: V2 = [0, 0], t: V3 = [1, 0, 0], wear = 0): number {
    const q = this.pt(p),
      m = this.nrm(n),
      k = this.dir(t);
    this.P.push(...q);
    this.N.push(...m);
    this.T.push(...k);
    this.U.push(uv[0], uv[1]);
    this.W.push(wear * this.wearK);
    this.M.push((this.word | (this.grp << 24)) >>> 0);
    return this.n - 1;
  }

  tri(a: number, b: number, c: number) {
    const P = this.P;
    if (a === b || b === c || a === c) return;
    const e = (i: number, j: number) =>
      hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
    if (e(a, b) < 1e-6 || e(b, c) < 1e-6 || e(a, c) < 1e-6) return;
    this.flip ? this.I.push(a, c, b) : this.I.push(a, b, c);
    this.S.push(this.sheet);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** flat polygon, counter-clockwise seen from the side n points to */
  flat(p: V3[], n: V3, uv?: V2[]) {
    const t = norm(sub(p[1], p[0])),
      b = cross(n, t),
      o = p[0],
      id = p.map((q, i) => this.v(q, n, uv ? uv[i] : [dot(sub(q, o), t), -dot(sub(q, o), b)], t));
    if (p.length === 4) this.quad(id[0], id[1], id[2], id[3]);
    else
      for (const [i, j, k] of earcut(p.map(q => [dot(sub(q, o), t), dot(sub(q, o), b)]))) this.tri(id[i], id[j], id[k]);
  }

  // ---- primitives
  /** box by centre and size with an optional rounded bevel; skip lists faces that nobody sees, e.g. '-y' */
  box(c: V3, s: V3, b = 0, skip = '') {
    const h: V3 = [s[0] / 2, s[1] / 2, s[2] / 2];
    if (this.lod === 2 || (this.lod === 1 && b < 0.012)) b = 0;
    b = min(b, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    const F: [string, V3, V3, V3][] = [
      ['+x', [1, 0, 0], [0, 0, -1], [0, 1, 0]],
      ['-x', [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      ['+y', [0, 1, 0], [1, 0, 0], [0, 0, -1]],
      ['-y', [0, -1, 0], [1, 0, 0], [0, 0, 1]],
      ['+z', [0, 0, 1], [1, 0, 0], [0, 1, 0]],
      ['-z', [0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const at = (n: V3, sg: V3): V3 => [0, 1, 2].map(k => c[k] + (n[k] ? n[k] * h[k] : sg[k] * (h[k] - b))) as V3;
    for (const [nm, n, t, u] of F) {
      if (skip.includes(nm)) continue;
      const w = dot([Math.abs(t[0]), Math.abs(t[1]), Math.abs(t[2])], s),
        v = dot([Math.abs(u[0]), Math.abs(u[1]), Math.abs(u[2])], s);
      const turn = this.wood && w > v,
        q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => {
          const a = ((i + 1) / 2) * w + c[0],
            b = ((1 - j) / 2) * v + c[1];
          return this.v(at(n, add(mul(t, i), mul(u, j))), n, turn ? [b, a] : [a, b], turn ? u : t);
        });
      this.quad(q[0], q[1], q[2], q[3]);
    }
    if (!b) return this;
    // bevel strips and corner triangles, shaded by the two or three face normals they join
    const vert = (sg: V3, k: number) => {
      const n: V3 = [0, 0, 0];
      n[k] = sg[k];
      return this.v(
        at(n, sg),
        n,
        [c[(k + 1) % 3] + sg[(k + 1) % 3] * h[(k + 1) % 3], c[(k + 2) % 3] + sg[(k + 2) % 3] * h[(k + 2) % 3]],
        [k === 0 ? 0 : 1, 0, k === 0 ? 1 : 0],
        1,
      );
    };
    const off = (sg: V3, k: number) => skip.includes((sg[k] > 0 ? '+' : '-') + 'xyz'[k]);
    for (let e = 0; e < 3; e++) {
      const i = (e + 1) % 3,
        j = (e + 2) % 3;
      for (const si of [-1, 1])
        for (const sj of [-1, 1]) {
          const A: V3 = [0, 0, 0],
            B: V3 = [0, 0, 0];
          A[e] = -1;
          B[e] = 1;
          A[i] = B[i] = si;
          A[j] = B[j] = sj;
          if (off(A, i) || off(A, j)) continue;
          const a = vert(A, i),
            a2 = vert(A, j),
            b1 = vert(B, i),
            b2 = vert(B, j);
          si * sj > 0 ? this.quad(a, a2, b2, b1) : this.quad(a, b1, b2, a2);
        }
    }
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const S: V3 = [sx, sy, sz];
          if (off(S, 0) || off(S, 1) || off(S, 2)) continue;
          const a = vert(S, 0),
            b1 = vert(S, 1),
            c1 = vert(S, 2);
          sx * sy * sz > 0 ? this.tri(a, b1, c1) : this.tri(a, c1, b1);
        }
    return this;
  }

  /** revolve [radius, y] points around +Y. List them bottom to top along the outside; start and end on radius 0 to
   *  close the solid */
  lathe(
    prof: V2[],
    o: { seg?: number; crease?: number; at?: V3; a0?: number; a1?: number; sx?: number; sz?: number } = {},
  ) {
    const R = max(...prof.map(p => p[0])),
      full = o.a1 === undefined,
      seg = o.seg ?? this.seg(R),
      a0 = (o.a0 ?? 0) * D,
      a1 = full ? a0 + 2 * PI : o.a1! * D,
      c = o.at ?? [0, 0, 0],
      cr = cos((o.crease ?? 50) * D),
      kx = o.sx ?? 1,
      kz = o.sz ?? 1;
    const E = prof.slice(1).map((p, i) => {
      const q = prof[i],
        d = hypot(p[0] - q[0], p[1] - q[1]) || 1;
      return [(p[1] - q[1]) / d, -(p[0] - q[0]) / d, d];
    });
    let len = 0;
    const ring = (p: V2, n: number[], s: number, w: number) => {
      const f = this.n;
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg,
          x = cos(a),
          z = -sin(a);
        this.v(
          [c[0] + x * p[0] * kx, c[1] + p[1], c[2] + z * p[0] * kz],
          [(x * n[0]) / kx, n[1], (z * n[0]) / kz],
          [(a - a0) * R, -s],
          [-sin(a), 0, -cos(a)],
          w,
        );
      }
      return f;
    };
    // of two faces that share a normal the longer one decides, so a wall stays flat and its bevel melts into it
    const nAt = (i: number, side: number) => {
      const a = E[i - 1],
        b = E[i];
      if (!a) return b;
      if (!b) return a;
      if (a[0] * b[0] + a[1] * b[1] < cr) return side ? b : a;
      const x = a[0] * a[2] + b[0] * b[2],
        y = a[1] * a[2] + b[1] * b[2],
        l = hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const sharp = (j: number) => (E[j - 1] && E[j] && E[j - 1][0] * E[j][0] + E[j - 1][1] * E[j][1] < 0.86 ? 0.8 : 0),
      RIM = 0.035;
    for (let i = 0; i < E.length; i++) {
      const L = E[i][2],
        [p, q, n, m, w0, w1] = [prof[i], prof[i + 1], nAt(i, 1), nAt(i + 1, 0), sharp(i), sharp(i + 1)],
        long = L > 0.1;
      if (L < 1e-7) continue;
      // chips belong to the rims: a long wall gets a ring beside each worn edge near the camera, and no wear farther
      // away
      const stops = !long
        ? [
            [0, w0],
            [1, w1],
          ]
        : !this.hi || !this.worn
          ? [
              [0, 0],
              [1, 0],
            ]
          : [[0, w0], ...(w0 ? [[RIM / L, 0]] : []), ...(w1 ? [[1 - RIM / L, 0]] : []), [1, w1]];
      const rows = stops.map(([t, w]) =>
        ring(
          [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t],
          [n[0] + (m[0] - n[0]) * t, n[1] + (m[1] - n[1]) * t],
          len + L * t,
          w,
        ),
      );
      len += L;
      for (let j = 1; j < rows.length; j++)
        for (let k = 0; k < seg; k++) this.quad(rows[j - 1] + k, rows[j - 1] + k + 1, rows[j] + k + 1, rows[j] + k);
    }
    return this;
  }

  /** upright cylinder or cone from its base centre */
  cyl(p: V3, r: number, h: number, o: { r1?: number; seg?: number; b?: number; caps?: string; rings?: number[] } = {}) {
    const r1 = o.r1 ?? r,
      b = this.mid ? min(o.b ?? min(0.006, r * 0.2), h / 3) : 0,
      caps = o.caps ?? 'tb',
      P: V2[] = [],
      rAt = (y: number) => r + ((r1 - r) * y) / h;
    if (caps.includes('b'))
      P.push(
        [0, 0],
        ...(b
          ? ([
              [r - b, 0],
              [rAt(b), b],
            ] as V2[])
          : ([[r, 0]] as V2[])),
      );
    else P.push([r, 0]);
    for (const y of o.rings ?? []) P.push([rAt(y), y]);
    if (caps.includes('t'))
      P.push(
        ...(b
          ? ([
              [rAt(h - b), h - b],
              [r1 - b, h],
            ] as V2[])
          : ([[r1, h]] as V2[])),
        [0, h],
      );
    else P.push([r1, h]);
    return this.lathe(P, { seg: o.seg, at: p });
  }

  /** sweep a circle along a polyline; r may vary per point */
  tube(p: V3[], r: number | number[], o: TubeOpt = {}) {
    const N = p.length,
      R = (i: number) => (typeof r === 'number' ? r : r[min(i, r.length - 1)]),
      rm = typeof r === 'number' ? r : max(...r),
      seg = o.seg ?? this.seg(rm),
      closed = !!o.closed,
      dirs = p.map((_, i) => {
        const a = closed ? p[(i + N - 1) % N] : p[max(0, i - 1)],
          b = closed ? p[(i + 1) % N] : p[min(N - 1, i + 1)];
        const u = norm(sub(p[i], a)),
          w = norm(sub(b, p[i]));
        return norm(add(hypot(...sub(p[i], a)) ? u : w, hypot(...sub(b, p[i])) ? w : u));
      });
    let n: V3 = o.up ?? (Math.abs(dirs[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    n = norm(sub(n, mul(dirs[0], dot(n, dirs[0]))));
    const rows: number[] = [];
    let len = 0;
    const M = closed ? N + 1 : N,
      n0 = n;
    for (let ii = 0; ii < M; ii++) {
      const i = ii % N,
        t = dirs[i];
      if (ii) len += hypot(...sub(p[i], p[(ii - 1) % N]));
      n = norm(sub(n, mul(t, dot(n, t))));
      if (closed && ii === M - 1) n = n0;
      const b = cross(t, n),
        kb = o.flat ?? 1;
      rows.push(this.n);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * 2 * PI,
          ca = cos(a),
          sa = sin(a),
          nn = norm(add(mul(n, ca * kb), mul(b, sa)));
        this.v(
          add(p[i], add(mul(n, ca * R(i)), mul(b, sa * R(i) * kb))),
          nn,
          [a * rm, -len],
          add(mul(n, -sa), mul(b, ca)),
        );
      }
    }
    for (let i = 0; i < M - 1; i++)
      for (let k = 0; k < seg; k++) this.quad(rows[i] + k, rows[i] + k + 1, rows[i + 1] + k + 1, rows[i + 1] + k);
    if (!closed && (o.caps ?? true))
      for (const e of [0, N - 1]) {
        const s = e ? 1 : -1,
          nn = mul(dirs[e], s),
          c = this.v(p[e], nn, [0, 0]);
        const f = this.n;
        for (let k = 0; k <= seg; k++) {
          const j = rows[e] + k;
          this.P.push(this.P[j * 3], this.P[j * 3 + 1], this.P[j * 3 + 2]);
          this.N.push(...this.nrm(nn));
          this.T.push(1, 0, 0);
          this.U.push(0, 0);
          this.W.push(0.6 * this.wearK);
          this.M.push(this.M[j]);
        }
        for (let k = 0; k < seg; k++) s > 0 ? this.tri(c, f + k, f + k + 1) : this.tri(c, f + k + 1, f + k);
      }
    return this;
  }

  rod(a: V3, b: V3, r: number, o: TubeOpt & { r1?: number } = {}) {
    return this.tube([a, b], o.r1 === undefined ? r : [r, o.r1], o);
  }

  /** extrude a polygon given in (x, z) between two heights; corners sharper than `crease` degrees stay hard */
  prism(poly: V2[], y0: number, y1: number, o: { b?: number; caps?: string; crease?: number; taper?: number } = {}) {
    if (area(poly) < 0) poly = [...poly].reverse();
    const N = poly.length,
      b = this.L(1, (o.b ?? 0) >= 0.012 ? 1 : 0, 0) * (o.b ?? 0),
      caps = o.caps ?? 'tb',
      cr = cos((o.crease ?? 40) * D),
      tp = o.taper ?? 1;
    // outward for counter-clockwise (x, z) seen with z up the page
    const en = poly.map((p, i) => {
      const q = poly[(i + 1) % N],
        l = hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] as V2;
    });
    const vn = (i: number, side: number): V2 => {
      const a = en[(i + N - 1) % N],
        c = en[i];
      if (a[0] * c[0] + a[1] * c[1] < cr) return side ? c : a;
      const l = hypot(a[0] + c[0], a[1] + c[1]) || 1;
      return [(a[0] + c[0]) / l, (a[1] + c[1]) / l];
    };
    const ins = (i: number, d: number, k: number): V2 => {
      const a = en[(i + N - 1) % N],
        c = en[i],
        dt = 1 + a[0] * c[0] + a[1] * c[1];
      return [(poly[i][0] - ((a[0] + c[0]) / dt) * d) * k, (poly[i][1] - ((a[1] + c[1]) / dt) * d) * k];
    };
    const T = caps.includes('t'),
      B = caps.includes('b'),
      ya = B ? y0 + b : y0,
      yb = T ? y1 - b : y1;
    let s = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N,
        l = hypot(poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]),
        n0 = vn(i, 1),
        n1 = vn(j, 0),
        t: V3 = [en[i][1], 0, -en[i][0]],
        a = poly[i],
        c = poly[j],
        q = (p: V2, y: number, n: V2, u: number, k: number, w = 0) =>
          this.v([p[0] * k, y, p[1] * k], [n[0], (1 - tp) * 0.3, n[1]], [-u, -y], t, w);
      // looking from outside, the polygon runs right to left, so wind bottom-j, bottom-i, top-i, top-j
      this.quad(q(c, ya, n1, s + l, 1), q(a, ya, n0, s, 1), q(a, yb, n0, s, tp), q(c, yb, n1, s + l, tp));
      if (b)
        for (const [on, y, yy, up] of [
          [T, yb, y1, 1],
          [B, ya, y0, -1],
        ] as const)
          if (on) {
            const k = up > 0 ? tp : 1,
              ii = ins(i, b, k),
              jj = ins(j, b, k),
              v0 = q(a, y, n0, s, k, 1),
              v1 = q(c, y, n1, s + l, k, 1),
              v2 = this.v([jj[0], yy, jj[1]], [0, up, 0], [-s - l, -y - b], t, 1),
              v3 = this.v([ii[0], yy, ii[1]], [0, up, 0], [-s, -y - b], t, 1);
            up > 0 ? this.quad(v1, v0, v3, v2) : this.quad(v0, v1, v2, v3);
          }
      s += l;
    }
    const tris = T || B ? earcut(poly) : [];
    for (const [on, y, up, k] of [
      [T, y1, 1, tp],
      [B, y0, -1, 1],
    ] as const)
      if (on) {
        const id = poly.map((_, i) => {
          const p = b ? ins(i, b, k) : ([poly[i][0] * k, poly[i][1] * k] as V2);
          return this.v([p[0], y, p[1]], [0, up, 0], [p[0], p[1]]);
        });
        for (const [i, j, k2] of tris) up > 0 ? this.tri(id[i], id[k2], id[j]) : this.tri(id[i], id[j], id[k2]);
      }
    return this;
  }

  /** extrude a polygon given in (x, y) between two z values */
  prismZ(poly: V2[], z0: number, z1: number, o: { b?: number; caps?: string; crease?: number; taper?: number } = {}) {
    return this.at([0, 0, 0], [90, 0, 0], () =>
      this.prism(
        poly.map(p => [p[0], -p[1]]),
        z0,
        z1,
        o,
      ),
    );
  }

  /** rounded box standing on y: vertical edges radius r, top and bottom bevel b */
  rbox(c: V3, s: V3, r: number, b = 0.004, o: { caps?: string; taper?: number } = {}) {
    return this.at(c, 0, () => this.prism(rrect(s[0], s[2], r, this.L(4, 2, 1)), 0, s[1], { b, crease: 50, ...o }));
  }

  /** sign or label facing -Z (toward the reader). Art and text use the whole 0..1 region; `back` adds a rear face in
   *  that finish */
  panel(c: V3, w: number, h: number, o: PanelOpt = {}) {
    const [x, y, z] = c,
      [u0, v0, u1, v1] = o.uv ?? [0, 0, 1, 1],
      q = [
        this.v([x + w / 2, y - h / 2, z], [0, 0, -1], [u0, v1], [-1, 0, 0]),
        this.v([x - w / 2, y - h / 2, z], [0, 0, -1], [u1, v1], [-1, 0, 0]),
        this.v([x - w / 2, y + h / 2, z], [0, 0, -1], [u1, v0], [-1, 0, 0]),
        this.v([x + w / 2, y + h / 2, z], [0, 0, -1], [u0, v0], [-1, 0, 0]),
      ];
    this.quad(q[0], q[1], q[2], q[3]);
    if (o.back) {
      const k = this.word;
      this.m(o.back);
      this.at([x, y, z + 0.0005], 180, () => this.panel([0, 0, 0], w, h));
      this.word = k;
    }
    return this;
  }

  /** sign blank of any outline (x, y), `t` thick, artwork on the front (-Z), bare metal behind and on the edge */
  plate(poly: V2[], z: number, t: number, back = 'alu') {
    if (area(poly) < 0) poly = [...poly].reverse();
    const xs = poly.map(p => p[0]),
      ys = poly.map(p => p[1]),
      x0 = min(...xs),
      x1 = max(...xs),
      y0 = min(...ys),
      y1 = max(...ys),
      T = earcut(poly);
    const f = poly.map(p =>
      this.v([p[0], p[1], z], [0, 0, -1], [(x1 - p[0]) / (x1 - x0), (y1 - p[1]) / (y1 - y0)], [-1, 0, 0]),
    );
    for (const [a, b, c] of T) this.tri(f[a], f[c], f[b]);
    const k = this.word;
    this.m(back);
    const g = poly.map(p => this.v([p[0], p[1], z + t], [0, 0, 1], [p[0], -p[1]]));
    for (const [a, b, c] of T) this.tri(g[a], g[b], g[c]);
    if (this.mid) this.prismZ(poly, z, z + t, { caps: '' });
    this.word = k;
    return this;
  }

  /** surface through a grid of points f(i, j): i runs left to right and j bottom to top seen from outside */
  patch(
    nu: number,
    nv: number,
    f: (u: number, v: number) => V3,
    o: { closed?: boolean; two?: boolean; uv?: (u: number, v: number, p: V3) => V2; thick?: number } = {},
  ) {
    const pts: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const id = (i: number, j: number) => j * (nu + 1) + i,
      acc: V3[] = pts.map(() => [0, 0, 0]),
      W = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
        for (const [a, b, c] of [
          [q[0], q[1], q[2]],
          [q[0], q[2], q[3]],
        ]) {
          const n = cross(sub(pts[b], pts[a]), sub(pts[c], pts[a]));
          for (const k of [a, b, c]) acc[k] = add(acc[k], n);
        }
      }
    if (o.closed)
      for (let j = 0; j <= nv; j++) {
        const s = add(acc[id(0, j)], acc[id(nu, j)]);
        acc[id(0, j)] = s;
        acc[id(nu, j)] = s;
      }
    const emit = (s: number, off: number) => {
      const base = this.n;
      pts.forEach((p, k) => {
        const i = k % W,
          j = (k / W) | 0,
          n = mul(norm(acc[k]), s),
          e = pts[id(min(i + 1, nu), j)],
          w = pts[id(max(i - 1, 0), j)];
        this.v(add(p, mul(n, off)), n, o.uv ? o.uv(i / nu, j / nv, p) : [i / nu, 1 - j / nv], norm(sub(e, w)));
      });
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = base + id(i, j),
            b = base + id(i + 1, j),
            c = base + id(i + 1, j + 1),
            d = base + id(i, j + 1);
          s > 0 ? this.quad(a, b, c, d) : this.quad(a, d, c, b);
        }
    };
    this.sheet = o.two ? 1 : 0;
    emit(1, 0);
    if (o.two) emit(-1, o.thick ?? 0.0015);
    this.sheet = 0;
    return this;
  }

  /** small flat leaf seen from both sides; all corners share the normal n */
  leaf(p: V3[], n: V3, uv: V2[] = [], fur = false) {
    this.sheet = fur ? 2 : 1;
    const id = p.map((q, i) => this.v(q, n, uv[i]));
    for (let i = 1; i < id.length - 1; i++) {
      this.tri(id[0], id[i], id[i + 1]);
      this.tri(id[0], id[i + 1], id[i]);
    }
    this.sheet = 0;
    return this;
  }

  /** skin through closed cross-sections of equal point count (counter-clockwise seen from the end), with flat end
   *  caps */
  loft(sec: V3[][], o: { caps?: boolean; crease?: number } = {}) {
    const n = sec[0].length,
      m = sec.length;
    this.patch(n, m - 1, (u, v) => sec[min(m - 1, round(v * (m - 1)))][round(u * n) % n], {
      closed: true,
      uv: (u, v, p) => [u * n * 0.05, -p[1]],
    });
    if (o.caps ?? true)
      for (const e of [0, m - 1]) {
        const c = sec[e].reduce((a, b) => add(a, b), [0, 0, 0] as V3).map(x => x / n) as V3,
          k = e ? 1 : -1,
          nn = mul(norm(cross(sub(sec[e][0], c), sub(sec[e][max(1, n >> 2)], c))), k),
          id = sec[e].map(p => this.v(p, nn, [p[0], p[2]])),
          ci = this.v(c, nn, [c[0], c[2]]);
        for (let i = 0; i < n; i++) k > 0 ? this.tri(ci, id[i], id[(i + 1) % n]) : this.tri(ci, id[(i + 1) % n], id[i]);
      }
    return this;
  }

  /** ellipsoid; y0..y1 in -1..1 cuts it */
  ball(c: V3, r: number | V3, o: { seg?: number; y0?: number; y1?: number; rows?: number } = {}) {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r,
      R = max(rx, rz),
      seg = o.seg ?? this.seg(R),
      a0 = Math.asin(o.y0 ?? -1),
      a1 = Math.asin(o.y1 ?? 1),
      k = o.rows ?? max(3, round((seg / 2) * ((a1 - a0) / PI)));
    return this.lathe(
      range(k + 1).map(i => {
        const a = a0 + ((a1 - a0) * i) / k;
        return [max(0, cos(a)) * R, sin(a) * ry] as V2;
      }),
      { seg, at: c, crease: 89, sx: rx / R, sz: rz / R },
    );
  }

  torus(
    c: V3,
    R: number,
    r: number,
    axis: 'x' | 'y' | 'z' = 'z',
    o: { seg?: number; ring?: number; flat?: number } = {},
  ) {
    const n = o.ring ?? this.L(28, 14, 8),
      ax: V3 = axis === 'x' ? [0, 0, 1] : [1, 0, 0],
      ay: V3 = axis === 'y' ? [0, 0, 1] : [0, 1, 0];
    return this.tube(
      range(n).map(i => {
        const a = (i / n) * 2 * PI;
        return add(c, add(mul(ax, cos(a) * R), mul(ay, sin(a) * R)));
      }),
      r,
      { seg: o.seg, closed: true, flat: o.flat, up: axis === 'y' ? [0, 1, 0] : axis === 'x' ? [1, 0, 0] : [0, 0, 1] },
    );
  }

  /** hexagon bolt head or rivet, near level only */
  bolt(p: V3, d: V3, r = 0.008, h = 0.006) {
    if (this.hi) this.tube([p, add(p, mul(norm(d), h))], r, { seg: 6 });
    return this;
  }

  /** slack cable between two points */
  cable(a: V3, b: V3, sag: number, r: number, n = 8) {
    const k = this.L(n, max(3, n >> 1), 2);
    return this.tube(
      range(k + 1).map(i => {
        const t = i / k,
          p = mix(a, b, t);
        p[1] -= 4 * sag * t * (1 - t);
        return p;
      }),
      r,
      { seg: this.L(6, 4, 3), caps: false },
    );
  }

  // ---- records for the runtime
  light(l: Omit<PropLight, 'g'>) {
    this.lights.push({
      ...l,
      pos: this.pt(l.pos),
      dir: l.dir ? this.dir(l.dir) : undefined,
      side: l.side ? this.dir(l.side) : undefined,
      g: this.grp,
    });
    return this;
  }

  wire(p: V3, kind: Attach['kind'], r = 0.008) {
    this.attach.push({ p: this.pt(p), kind, r, g: this.grp });
    return this;
  }

  /** thin line drawn beyond the last mesh level (poles, arms) */
  line(a: V3, b: V3, r0: number, r1 = r0, fin = 'galv') {
    this.lines.push({ a: this.pt(a), b: this.pt(b), r0, r1, fin: FIN_ID[fin], g: this.grp });
    return this;
  }

  /** light point drawn beyond the last mesh level. code: see src/props/format.ts GLINT */
  glint(p: V3, d: V3, code: number, cd: number) {
    this.glints.push({ p: this.pt(p), d: this.dir(d), code, cd, g: this.grp });
    return this;
  }

  /** this place shows live signal state; facing -Z of the current frame */
  head(id: number, kind: Head['kind']) {
    this.heads.push({ id, kind, d: this.dir([0, 0, -1]), g: this.grp });
    return this;
  }

  post(x: number, z: number, r: number, h: number) {
    const p = this.pt([x, 0, z]);
    this.posts.push({ x: p[0], z: p[2], r, h, g: this.grp });
    return this;
  }
}

// ---- atlas regions are numbered on first use; the art builder fills them in the same order
export const regions: string[] = [];

export function regionId(name: string) {
  let i = regions.indexOf(name);
  if (i < 0) {
    i = regions.length;
    regions.push(name);
    if (i > 255) throw new Error('more than 256 artworks');
  }
  return i;
}

const area = (p: V2[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
};

/** ear clipping for simple polygons; returns counter-clockwise index triples */
export function earcut(p: V2[]): [number, number, number][] {
  const id = range(p.length),
    out: [number, number, number][] = [],
    c = (a: V2, b: V2, d: V2) => (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
  const near = (i: number) =>
    [id[(i + id.length - 1) % id.length], id[i], id[(i + 1) % id.length]] as [number, number, number];
  if (area(p) < 0) id.reverse();
  let guard = 0;
  while (id.length > 3 && guard++ < 4000) {
    let best = -1,
      q = -1;
    for (let i = 0; i < id.length; i++) {
      const [a, b, d] = near(i),
        A = c(p[a], p[b], p[d]);
      if (A <= 1e-12) continue;
      if (
        id.some(
          k =>
            k !== a &&
            k !== b &&
            k !== d &&
            c(p[a], p[b], p[k]) >= -1e-12 &&
            c(p[b], p[d], p[k]) >= -1e-12 &&
            c(p[d], p[a], p[k]) >= -1e-12,
        )
      )
        continue;
      const l = hypot(p[a][0] - p[d][0], p[a][1] - p[d][1]),
        s = A / (l * l + 1e-9);
      if (s > q) {
        q = s;
        best = i;
      }
    }
    if (best < 0) {
      id.splice(0, 1);
      continue;
    }
    out.push(near(best));
    id.splice(best, 1);
  }
  if (id.length === 3) out.push([id[0], id[1], id[2]]);
  return out;
}
