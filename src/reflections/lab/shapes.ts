import { packOct, v3, type Vec3 } from '../../core/math';
import type { Renderer } from '../../render/renderer';
import { WorldMeshBuilder } from '../../render/statics';

/** Test shapes with free material parameters (shapes.surface.wgsl). */
export interface Look {
  color?: Vec3 /* sRGB 0..1 */;
  rough: number;
  metal?: number;
  model?: number;
  aux?: number;
  emit?: number;
}

export const M = { standard: 0, carpaint: 2, glass: 3, wet: 5 };
const b8 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

export class Shapes {
  /** y: height of the ground they stand on */
  constructor(private y = 0) {}
  readonly b = new WorldMeshBuilder();

  private words(l: Look): [number, number] {
    const c = l.color ?? [1, 1, 1];
    return [
      (b8(c[0]) | (b8(c[1]) << 8) | (b8(c[2]) << 16) | (Math.min(255, Math.round((l.emit ?? 0) * 8)) << 24)) >>> 0,
      (b8(l.rough) | (b8(l.metal ?? 0) << 8) | ((l.model ?? 0) << 16) | (b8(l.aux ?? 0) << 24)) >>> 0,
    ];
  }

  /** smooth grid surface from a position function of (s, t) in 0..1, normals by differences; s runs around, t along */
  patch(
    f: (s: number, t: number) => Vec3,
    ns: number,
    nt: number,
    look: Look | ((s: number, t: number) => Look),
    flip = false,
  ) {
    const base = this.b.n,
      e = 1e-3;
    for (let j = 0; j <= nt; j++)
      for (let i = 0; i <= ns; i++) {
        const s = i / ns,
          t = j / nt,
          p = f(s, t),
          a = v3.sub(f(Math.min(1, s + e), t), f(Math.max(0, s - e), t)),
          c = v3.sub(f(s, Math.min(1, t + e)), f(s, Math.max(0, t - e)));
        let n = v3.norm(v3.cross(a, c));
        if (flip) n = [-n[0], -n[1], -n[2]];
        const w = this.words(typeof look === 'function' ? look(s, t) : look);
        this.b.vert(p[0], p[1] + this.y, p[2], packOct(...n), s, t, w[0], w[1]);
      }
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < ns; i++) {
        const a = base + j * (ns + 1) + i,
          q = [a, a + 1, a + ns + 2, a + ns + 1];
        flip ? this.b.quad(q[0], q[3], q[2], q[1]) : this.b.quad(q[0], q[1], q[2], q[3]);
      }
  }

  ball(c: Vec3, r: number, look: Look) {
    this.patch(
      (s, t) => {
        const a = s * 2 * Math.PI,
          p = (0.0005 + t * 0.999) * Math.PI;
        return [c[0] + r * Math.sin(p) * Math.cos(a), c[1] - r * Math.cos(p), c[2] - r * Math.sin(p) * Math.sin(a)];
      },
      64,
      40,
      look,
    );
  }

  quad(p: Vec3[], look: Look) {
    const n = packOct(...v3.norm(v3.cross(v3.sub(p[1], p[0]), v3.sub(p[3], p[0])))),
      w = this.words(look),
      q = p.map(x => this.b.vert(x[0], x[1] + this.y, x[2], n, 0, 0, w[0], w[1]));
    this.b.quad(q[0], q[1], q[2], q[3]);
  }

  box(c: Vec3, h: Vec3, look: Look, yaw = 0) {
    const C = Math.cos(yaw),
      S = Math.sin(yaw),
      P = (x: number, y: number, z: number): Vec3 => [
        c[0] + C * x * h[0] + S * z * h[2],
        c[1] + y * h[1],
        c[2] - S * x * h[0] + C * z * h[2],
      ];
    for (const f of [
      [
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ],
      [
        [1, -1, -1],
        [-1, -1, -1],
        [-1, 1, -1],
        [1, 1, -1],
      ],
      [
        [1, -1, 1],
        [1, -1, -1],
        [1, 1, -1],
        [1, 1, 1],
      ],
      [
        [-1, -1, -1],
        [-1, -1, 1],
        [-1, 1, 1],
        [-1, 1, -1],
      ],
      [
        [-1, 1, 1],
        [1, 1, 1],
        [1, 1, -1],
        [-1, 1, -1],
      ],
    ])
      this.quad(
        f.map(v => P(v[0], v[1], v[2])),
        look,
      );
  }

  /** A car-like body, 4.5 m long, nose toward -z at yaw 0: shoulders, tapering cabin, dark glass, chrome strip, wheels.
   *  Not a model, only something with the right curves. */
  car(at: Vec3, yaw: number, paint: Look) {
    const C = Math.cos(yaw),
      S = Math.sin(yaw),
      W = (x: number, y: number, z: number): Vec3 => [at[0] + C * x + S * z, at[1] + y, at[2] - S * x + C * z],
      sm = (a: number, b: number, x: number) => {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
    const se = (a: number, n: number): [number, number] => {
      const c = Math.cos(a),
        s = Math.sin(a);
      return [Math.sign(c) * Math.abs(c) ** (2 / n), Math.sign(s) * Math.abs(s) ** (2 / n)];
    };
    const z = (t: number) => -2.27 + t * 4.54,
      ends = (t: number) => Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 7)),
      beltline = (t: number) => 0.62 + 0.24 * sm(0, 0.35, t) - 0.03 * sm(0.75, 1, t);
    this.patch(
      (s, t) => {
        const e = ends(t),
          [x, y] = se(s * 2 * Math.PI, 3.2),
          top = beltline(t),
          mid = 0.42,
          hh = y > 0 ? top - mid : 0.24,
          w = 0.93 * (0.9 + 0.1 * sm(0, 0.25, t)) * (1 - 0.06 * Math.max(0, y));
        return W(x * w * (0.35 + 0.65 * e), mid + y * hh * (0.45 + 0.55 * e), z(t));
      },
      72,
      60,
      paint,
    );
    const roof = (t: number) => 0.46 * sm(0, 0.42, t) * (1 - 0.55 * sm(0.45, 1, t) ** 1.4);
    this.patch(
      (s, t) => {
        const [x, y] = se(s * Math.PI, 3),
          u = 0.27 + t * 0.6,
          h = roof(t) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 9));
        return W(x * (0.8 - 0.17 * y), beltline(u) - 0.05 + Math.max(0, y) * (h + 0.05), z(u));
      },
      60,
      48,
      (s, t) => {
        const y = Math.sin(s * Math.PI),
          glass = (y < 0.93 || t < 0.4 || t > 0.72) && y > 0.05 && !(Math.abs(t - 0.62) < 0.012);
        return glass ? { color: [0.03, 0.035, 0.04], rough: 0.02, model: M.glass, aux: 0.1 } : paint;
      },
    );
    for (const sx of [-1, 1])
      for (const wz of [-1.35, 1.32]) {
        this.patch(
          (s, t) => {
            const a = s * 2 * Math.PI;
            return W(sx * (0.7 + 0.24 * t), 0.34 + 0.34 * Math.sin(a) * sx, wz + 0.34 * Math.cos(a));
          },
          28,
          1,
          { color: [0.12, 0.12, 0.12], rough: 0.8 },
        );
        this.patch(
          (s, t) => {
            const a = s * 2 * Math.PI;
            return W(
              sx * 0.94,
              0.34 + 0.34 * (1 - t * 0.98) * Math.sin(a) * sx,
              wz + 0.34 * (1 - t * 0.98) * Math.cos(a),
            );
          },
          28,
          4,
          (_s, t) =>
            t > 0.3 ? { color: [0.8, 0.8, 0.82], rough: 0.18, metal: 1 } : { color: [0.12, 0.12, 0.12], rough: 0.8 },
        );
      }
    for (const sx of [-1, 1]) {
      const q = (x0: number, x1: number, y0: number, y1: number, zz: number, l: Look) => {
        const p = [W(x0, y0, zz), W(x1, y0, zz), W(x1, y1, zz), W(x0, y1, zz)];
        this.quad(zz > 0 ? p : [p[1], p[0], p[3], p[2]], l);
      };
      q(sx * 0.6 - 0.2, sx * 0.6 + 0.2, 0.62, 0.7, 2.275, { color: [1, 0.05, 0.03], rough: 0.2, emit: 6 });
      q(sx * 0.62 - 0.17, sx * 0.62 + 0.17, 0.5, 0.58, -2.275, { color: [1, 0.95, 0.88], rough: 0.2, emit: 30 });
    }
  }

  add(r: Renderer, tag: string, o: { hf?: boolean; cube?: boolean; shadow?: boolean } = {}) {
    if (!r.surfaces.all.has('rf_shapes'))
      r.surfaces.register({
        name: 'rf_shapes',
        code: '/src/reflections/lab/shapes.surface.wgsl',
        vertex: 'world',
        passes: ['gbuffer', 'shadow', 'hf', 'cube'],
      });
    return r.statics.add({ surface: 'rf_shapes', ...this.b.build(), hf: false, cube: false, tag, ...o });
  }
}
