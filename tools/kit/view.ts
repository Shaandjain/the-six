/** node tools/kit/run.mjs view <place of src/lab/kit_views.ts | x,y,z,tx,ty,tz | b:building[,distance[,sideways[,height]]]> out.png [--size 1600x900] [--fov 50] [--sun az,el] [--kit 0] [--reach 260] [--pick x,y,x,y] [--winter]
 *  Quick look at placement and silhouettes without waiting for the GPU: plain colours, one sun with shadows, no
 *  textures, no lettering. Heights are above the ground, as on the lab page. --pick names the piece at a pixel. */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { openingAt } from '../../src/city/facades/layout';
import { KIND, OPEN } from '../../src/city/facades/model';
import { FX, OPTIONS, REACH, SLOT, type Piece } from '../../src/city/kit/format';
import { CELL, inSeason, STRIDE } from '../../src/city/kit/pen';
import { VIEWS } from '../../src/lab/kit_views';
import { MATERIALS } from '../../src/materials/table';
import { Town, type Tile } from './town';

const args = process.argv.slice(2),
  opt = (k: string, d: string) => {
    const i = args.indexOf('--' + k);
    return i < 0 ? d : args[i + 1];
  },
  [W0, H0] = opt('size', '1600x900').split('x').map(Number),
  SS = 2,
  W = W0 * SS,
  H = H0 * SS,
  reach = Number(opt('reach', '260')),
  T = new Town(),
  doy = args.includes('--winter') ? 342 : 200;

const at = (q: string): number[] => {
  const [b, d = 14, side = 0, y = 0] = q.split(',').map(Number),
    R = T.B.arrays,
    x = R.cx[b],
    z = R.cz[b],
    e =
      Math.abs(R.fx[b] * R.ax[b] + R.fz[b] * R.az[b]) * R.ex[b] +
      Math.abs(-R.fx[b] * R.az[b] + R.fz[b] * R.ax[b]) * R.ez[b],
    o = e + d;
  return [
    x + R.fx[b] * o + R.fz[b] * side,
    y,
    z + R.fz[b] * o - R.fx[b] * side,
    x + R.fx[b] * e,
    Math.min(R.height[b] * 0.45, 9),
    z + R.fz[b] * e,
  ];
};

const v = (
    args[0].startsWith('b:') ? at(args[0].slice(2)) : (VIEWS[args[0]] ?? args[0].split(',').map(Number))
  ) as number[],
  tiles = T.around(v[0], v[2]).map(k => T.tile(k)),
  ground = (x: number, z: number) => {
    for (const t of tiles) {
      const g = t.ground(x, z, 0);
      if (g) return g.y;
    }
    console.log('no ground at', x, z);
    return 0;
  };

const eye = [v[0], (v[1] || 1.6) + ground(v[0], v[2]), v[2]],
  to = [v[3], v[4] + (v[1] < 40 ? ground(v[3], v[5]) : ground(v[0], v[2])), v[5]];

type V3 = number[];

const sub = (a: V3, b: V3) => a.map((x, i) => x - b[i]),
  dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a: V3) => {
    const l = Math.hypot(...a) || 1;
    return a.map(x => x / l);
  };

const srgb = (c: number) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  },
  [az, el] = opt('sun', '215,38')
    .split(',')
    .map(q => (Number(q) * Math.PI) / 180),
  sun = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];

/** z-buffer with colour, normal and lit share per pixel; the same class draws the shadow map */
class Raster {
  z: Float32Array;
  col: Float32Array;
  nrm: Float32Array;
  id: Int32Array;
  mark = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    shade: boolean,
  ) {
    this.z = new Float32Array(w * h);
    this.col = new Float32Array(shade ? w * h * 4 : 0);
    this.nrm = new Float32Array(shade ? w * h * 3 : 0);
    this.id = new Int32Array(shade ? w * h : 0);
  }

  /** corners: x y (pixels), z (larger = nearer), then colour rgb, ao, normal xyz, and aux, u, v for see-through
   *  parts */
  tri(
    a: Float32Array,
    b: Float32Array,
    c: Float32Array,
    there: ((aux: number, u: number, v: number, f: number, n: number) => boolean) | null,
  ) {
    const { w, h, z, col, nrm } = this,
      det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(det) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)),
      x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)),
      y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)),
      y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    const ux = (c[1] - a[1]) / det,
      uy = -(c[0] - a[0]) / det,
      vx = -(b[1] - a[1]) / det,
      vy = (b[0] - a[0]) / det,
      f = there
        ? Math.max(
            Math.hypot((b[11] - a[11]) * ux + (c[11] - a[11]) * vx, (b[12] - a[12]) * ux + (c[12] - a[12]) * vx),
            Math.hypot((b[11] - a[11]) * uy + (c[11] - a[11]) * vy, (b[12] - a[12]) * uy + (c[12] - a[12]) * vy),
          )
        : 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - a[0],
          py = y + 0.5 - a[1],
          u = px * ux + py * uy,
          q = px * vx + py * vy;
        if (u < 0 || q < 0 || u + q > 1) continue;
        const r = 1 - u - q,
          d = r * a[2] + u * b[2] + q * c[2],
          i = y * w + x;
        if (d <= z[i]) continue;
        if (
          there &&
          !there(
            r * a[10] + u * b[10] + q * c[10],
            r * a[11] + u * b[11] + q * c[11],
            r * a[12] + u * b[12] + q * c[12],
            f,
            ((x * 13 + y * 29) % 16) / 16,
          )
        )
          continue;
        z[i] = d;
        if (!col.length) continue;
        this.id[i] = this.mark;
        for (let k = 0; k < 4; k++) col[i * 4 + k] = r * a[3 + k] + u * b[3 + k] + q * c[3 + k];
        for (let k = 0; k < 3; k++) nrm[i * 3 + k] = r * a[7 + k] + u * b[7 + k] + q * c[7 + k];
      }
  }
}

const F = unit(sub(to, eye)),
  R = unit(cross(F, [0, 1, 0])),
  U = cross(R, F),
  tan = Math.tan((Number(opt('fov', '50')) * Math.PI) / 360),
  S = H / 2 / tan,
  NEAR = 0.15,
  main = new Raster(W, H, true),
  N = 4096,
  half = Math.min(140, reach),
  shade = new Raster(N, N, false),
  sr = unit(cross(sun, [0, 1, 0])),
  su = cross(sr, sun),
  mid = [eye[0] + F[0] * half * 0.8, eye[1], eye[2] + F[2] * half * 0.8];

/** pos + the ten values after x y z of Raster.tri */
type Vert = Float32Array;

const vert = (p: V3, c: V3, ao: number, n: V3, aux = 0, u = 0, q = 0): Vert =>
  new Float32Array([p[0], p[1], p[2], c[0], c[1], c[2], ao, n[0], n[1], n[2], aux, u, q]);

const A = [new Float32Array(13), new Float32Array(13), new Float32Array(13), new Float32Array(13)];

function draw(t: Vert[], there: Parameters<Raster['tri']>[3] = null) {
  const cam = t.map(p => {
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    return [dot(d, R), dot(d, U), dot(d, F)];
  });
  let poly = t.map((p, i) => ({ p, c: cam[i] }));
  if (cam.some(c => c[2] < NEAR)) {
    if (cam.every(c => c[2] < NEAR)) poly = [];
    else {
      const out: typeof poly = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % 3],
          ia = a.c[2] >= NEAR,
          ib = b.c[2] >= NEAR;
        if (ia) out.push(a);
        if (ia !== ib) {
          const k = (NEAR - a.c[2]) / (b.c[2] - a.c[2]);
          out.push({ p: a.p.map((x, j) => x + (b.p[j] - x) * k), c: a.c.map((x, j) => x + (b.c[j] - x) * k) });
        }
      });
      poly = out;
    }
  }
  poly.forEach(({ p, c }, i) => {
    const o = A[i];
    o.set(p);
    o[0] = W / 2 + (c[0] / c[2]) * S;
    o[1] = H / 2 - (c[1] / c[2]) * S;
    o[2] = 1 / c[2];
  });
  for (let i = 1; i + 1 < poly.length; i++) main.tri(A[0], A[i], A[i + 1], there);
  t.forEach((p, i) => {
    const d = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]],
      o = A[i];
    o.set(p);
    o[0] = ((dot(d, sr) / half + 1) * N) / 2;
    o[1] = ((dot(d, su) / half + 1) * N) / 2;
    o[2] = dot(d, sun) + 1000;
  });
  shade.tri(A[0], A[1], A[2], there);
}

const quad = (p: V3[], c: V3, n: V3) => {
  const q = p.map(x => vert(x, c, 1, n));
  draw([q[0], q[1], q[2]]);
  draw([q[0], q[2], q[3]]);
};

const near = (x: number, z: number, r = 0) => Math.hypot(x - eye[0], z - eye[2]) < reach + r,
  GROUND: Record<string, V3> = {
    asphalt: [0.06, 0.06, 0.062],
    concrete: [0.3, 0.29, 0.27],
    grass: [0.07, 0.11, 0.035],
    paint: [0.6, 0.6, 0.58],
    rail: [0.2, 0.2, 0.2],
    dirt: [0.16, 0.12, 0.08],
    gravel: [0.2, 0.19, 0.17],
    cobble: [0.2, 0.18, 0.17],
    metal: [0.2, 0.2, 0.2],
    water: [0.03, 0.05, 0.06],
  };

function city(t: Tile) {
  const { arrays: a, words: w } = t,
    tri = (f: Float32Array, i: number[], c: V3) => {
      const p = i.map(o => [f[o], f[o + 1], f[o + 2]]),
        n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
      draw(p.map(q => vert(q, c, 1, n)));
    };
  for (const [v_, i_] of [
    ['gv', 'gi'],
    ['mv', 'mi'],
  ])
    if (a[v_]) {
      const u = a[v_] as Uint32Array,
        f = new Float32Array(u.buffer, u.byteOffset, u.length),
        I = a[i_] as Uint32Array;
      for (let k = 0; k < I.length; k += 3)
        if (near(f[I[k] * 8], f[I[k] * 8 + 2]))
          tri(
            f,
            [I[k] * 8, I[k + 1] * 8, I[k + 2] * 8],
            GROUND[MATERIALS[u[I[k] * 8 + 6]]?.surface ?? 'asphalt'] ?? GROUND.asphalt,
          );
    }
  if (!w.length) return;
  const f = new Float32Array(w.buffer, w.byteOffset, w.length),
    I = a.bi as Uint32Array;
  for (let k = 0; k < I.length; k += 3) {
    const o = I[k] * 8;
    if (!near(f[o], f[o + 2])) continue;
    const s = T.table.styles[w[o + 6] & 0x3ffff],
      kind = (w[o + 7] >>> 12) & 15;
    tri(
      f,
      [o, I[k + 1] * 8, I[k + 2] * 8],
      (kind === KIND.roof ? s.roof : kind === KIND.plain ? s.trim : s.wall) as unknown as V3,
    );
  }
}

function openings(s: any) {
  // windows, doors and shop fronts as flat panes where the facade shader draws them
  for (const w of s.walls) {
    if (!near(w.x, w.z)) continue;
    const at = (u: number, y: number, d: number) => [w.x + w.dx * u + w.nx * d, s.base + y, w.z + w.dz * u + w.nz * d],
      n = [w.nx, 0, w.nz],
      pane = (u0: number, u1: number, y0: number, y1: number, d: number, c: V3) =>
        quad([at(u0, y0, d), at(u1, y0, d), at(u1, y1, d), at(u0, y1, d)], c, n);
    for (let k = w.g.k0; k < w.g.nf; k++)
      for (let i = 0; i < w.g.n; i++) {
        const o = openingAt(s.plan, w, w.g, i, k);
        if (o && o.kind !== OPEN.none) {
          pane(o.u0 - 0.06, o.u1 + 0.06, o.v0 - 0.06, o.v1 + 0.06, 0.012, s.style.frame);
          pane(o.u0, o.u1, o.v0, o.v1, 0.024, o.kind === OPEN.door ? [0.12, 0.05, 0.03] : [0.02, 0.026, 0.032]);
        }
      }
    const d = s.door;
    if (d && d.wall === w) {
      pane(d.o.u0 - 0.08, d.o.u1 + 0.08, d.o.v0, d.o.v1 + 0.08, 0.012, s.style.frame);
      pane(d.o.u0, d.o.u1, d.o.v0, d.o.v1, 0.03, [0.14, 0.05, 0.03]);
    }
  }
  for (const p of s.shops) {
    if (!near(p.pos[0], p.pos[2])) continue;
    const q = p.design,
      at = (u: number, y: number, d: number) => [
        p.pos[0] + p.dir[0] * u - p.dir[1] * d,
        s.base + y,
        p.pos[2] + p.dir[1] * u + p.dir[0] * d,
      ],
      n = [-p.dir[1], 0, p.dir[0]],
      pane = (u0: number, u1: number, y0: number, y1: number, d: number, c: V3) =>
        quad([at(u0, y0, d), at(u1, y0, d), at(u1, y1, d), at(u0, y1, d)], c, n);
    pane(0, p.w, q.pave, q.band1, 0.02, q.wood);
    pane(q.pier, p.w - q.pier, q.bulk, q.glass, 0.035, [0.025, 0.03, 0.035]);
    pane(0.05, p.w - 0.05, q.band0, q.band1, 0.04, q.band);
    const h = (q.band1 - q.band0) * 0.42,
      L = Math.min(p.w * 0.7, q.name.length * h * 0.62),
      m = (q.band0 + q.band1) / 2;
    pane((p.w - L) / 2, (p.w + L) / 2, m - h / 2, m + h / 2, 0.05, q.ink);
  }
}

/** the baked meshes, unpacked once */
const M = (() => {
  const v32 = T.kit.arrays.v as Uint32Array,
    f = new Float32Array(v32.buffer, v32.byteOffset, v32.length),
    s16 = new Int16Array(v32.buffer, v32.byteOffset, v32.length * 2),
    half1 = (h: number) => {
      const s = h & 0x8000 ? -1 : 1,
        e = (h >> 10) & 31,
        m = h & 1023;
      return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024);
    };
  const bare = (x: number) => x - 64 * Math.floor(x / 64 + 0.5); /* without the range that the last LOD carries */
  return {
    share: (i: number) => [bare(f[i * 8]), bare(f[i * 8 + 1]), f[i * 8 + 2]],
    metres: (i: number) => [
      (s16[i * 16 + 8] / 32767) * REACH,
      (s16[i * 16 + 9] / 32767) * REACH,
      half1(v32[i * 8 + 5] & 0xffff),
    ],
    aux: (i: number) => half1(v32[i * 8 + 5] >>> 16),
    nrm: (i: number) => {
      let x = s16[i * 16 + 6] / 32767,
        z = s16[i * 16 + 7] / 32767;
      const y = z;
      z = 1 - Math.abs(x) - Math.abs(y);
      const t = Math.max(-z, 0);
      return unit([x + (x >= 0 ? -t : t), y + (y >= 0 ? -t : t), z]);
    },
    col: (i: number) => v32[i * 8 + 6],
    word: (i: number) => v32[i * 8 + 7],
  };
})();

const cache = new Map<number, { share: V3; metres: V3; aux: number; nrm: V3; col: V3; ao: number; word: number }>(),
  get = (i: number) => {
    let q = cache.get(i);
    if (!q) {
      const c = M.col(i);
      cache.set(
        i,
        (q = {
          share: M.share(i),
          metres: M.metres(i),
          aux: M.aux(i),
          nrm: M.nrm(i),
          col: [srgb(c & 255), srgb((c >> 8) & 255), srgb((c >> 16) & 255)],
          ao: (c >>> 24) / 255,
          word: M.word(i),
        }),
      );
    }
    return q;
  };

const bars = (x: number, p: number, b: number, f: number, n: number) => {
  if (f > p * 0.6) return n < b / p;
  const q = x / p - Math.floor(x / p);
  return Math.abs(q - 0.5) * p < b / 2;
};

function piece(name: Piece, f: Float32Array, u: Uint32Array, o: number) {
  const t = T.meta.types.find(q => q.name === name)!,
    C = [f[o + 3], f[o + 7], f[o + 11]],
    d = Math.hypot(C[0] - eye[0], C[1] - eye[1], C[2] - eye[2]),
    S3 = [0, 1, 2].map(k => Math.hypot(f[o + k], f[o + 4 + k], f[o + 8 + k])),
    ax = [0, 1, 2].map(k => [f[o + k] / S3[k], f[o + 4 + k] / S3[k], f[o + 8 + k] / S3[k]]),
    tint = u[o + 12],
    seed = u[o + 13],
    count = Math.max(1, (tint >>> 24) & 63),
    paint = [srgb(tint & 255), srgb((tint >> 8) & 255), srgb((tint >> 16) & 255)],
    low = seed & 0x3ffff,
    B = T.table.styles[low],
    K = T.specs.get(low);
  if (dot(sub(C, eye), F) < -8) return;
  const NX = cross(ax[1], ax[2]),
    NY = cross(ax[2], ax[0]),
    NZ = cross(ax[0], ax[1]),
    clamp = (c: V3) => c.map(q => Math.min(0.85, q));
  for (const part of t.parts) {
    const l = part.lods.find(q => d < q.far);
    if (!l || !l.ni) continue;
    const I = T.kit.arrays.i as Uint32Array;
    for (let k = l.i0; k < l.i0 + l.ni; k += 3) {
      const w0 = get(l.v0 + I[k]).word,
        g = (w0 >>> 22) & 15,
        rep = (w0 >>> 13) & 7,
        n = (w0 >>> 16) & 63;
      if ((g && !((seed >>> (17 + g)) & 1)) || (rep && n >= count)) continue;
      const fx = (w0 >>> 26) & 31,
        slot = (w0 >>> 6) & 7,
        axis = (w0 >>> 9) & 3,
        slots: Record<number, V3> = {
          [SLOT.paint]: paint,
          [SLOT.trim]: (B?.trim ?? paint) as unknown as V3,
          [SLOT.wall]: (B?.wall ?? paint) as unknown as V3,
          [SLOT.accent]: [0.14, 0.12, 0.1],
          [SLOT.sign]: (K?.ground ?? paint) as unknown as V3,
        };
      const vs = [0, 1, 2].map(c => {
        const q = get(l.v0 + I[k + c]),
          L = [0, 1, 2].map(a => (rep & (1 << a) ? (q.share[a] + n) / count : q.share[a]) * S3[a] + q.metres[a]),
          p = [0, 1, 2].map(a => C[a] + ax[0][a] * L[0] + ax[1][a] * L[1] + ax[2][a] * L[2]),
          nn = unit([0, 1, 2].map(a => NX[a] * q.nrm[0] + NY[a] * q.nrm[1] + NZ[a] * q.nrm[2]));
        let c_ = q.col.map((x, a) => x * (slots[slot]?.[a] ?? 1));
        if (fx === FX.sign) c_ = [...(K?.ground ?? [0.5, 0.5, 0.5])];
        if (fx === FX.glass) c_ = [0.03, 0.035, 0.04];
        if (fx === FX.flowers) c_ = [0.5, 0.05, 0.08];
        if (fx === FX.guard) c_ = seed & (1 << 18) ? [0.1, 0.13, 0.14] : seed & (1 << 19) ? [0.4, 0.47, 0.47] : paint;
        return vert(
          p,
          clamp(c_),
          q.ao,
          nn,
          fx === FX.pickets ? q.aux * S3[0] : q.aux,
          fx === FX.guard ? L[0] + L[2] : axis === 0 ? L[2] : L[0],
          axis === 1 ? L[2] : -L[1],
        );
      });
      const pitch = S3[0] / count,
        there =
          fx === FX.pickets
            ? (a: number, _u: number, _v: number, f_: number, r: number) => bars(a, pitch, n * 0.002, f_, r)
            : fx === FX.lattice
              ? (_a: number, p: number, q: number, f_: number, r: number) =>
                  bars((p + q) * 0.7071, 0.085, 0.034, f_, r) || bars((p - q) * 0.7071, 0.085, 0.034, f_, 1 - r)
              : fx === FX.grate
                ? (_a: number, p: number, q: number, f_: number, r: number) =>
                    bars(p, 0.034, 0.006, f_, r) || bars(q, 0.1, 0.008, f_, 1 - r)
                : fx === FX.iron
                  ? (_a: number, _p: number, _q: number, _f: number, r: number) => r < 0.4
                  : fx === FX.guard
                    ? (_a: number, p: number, _q: number, f_: number, r: number) =>
                        seed & (1 << 18)
                          ? r < 0.25
                          : seed & (1 << 19)
                            ? r < 0.84
                            : seed & (1 << 20)
                              ? bars(p, 0.115, 0.017, f_, r)
                              : true
                    : null;
      draw(vs, there);
    }
  }
}

const t0 = performance.now(),
  names: string[] = [];

let shown = 0;
const kitOn = opt('kit', '1') !== '0';

for (const t of tiles) {
  city(t);
  if (kitOn)
    for (const c of t.pen.cells.values())
      if (near((c.x + 0.5) * CELL, (c.z + 0.5) * CELL, 50))
        for (const bag of c.bags.values())
          for (let i = 0, name = bag.piece; i < (inSeason(bag.season, doy) ? bag.n : 0); i++) {
            if (near(bag.f[i * STRIDE + 3], bag.f[i * STRIDE + 11])) {
              main.mark = ++shown;
              names[shown] =
                `${name} [${(OPTIONS[name] as readonly string[]).filter((_, q) => bag.u[i * STRIDE + 13] & (1 << (18 + q)))}] on ${bag.u[i * STRIDE + 13] & 0x3ffff} at ${[3, 7, 11].map(q => bag.f[i * STRIDE + q].toFixed(2))} size ${[0, 1, 2].map(q => Math.hypot(bag.f[i * STRIDE + q], bag.f[i * STRIDE + 4 + q], bag.f[i * STRIDE + 8 + q]).toFixed(2)).join(' x ')}`;
              piece(name, bag.f, bag.u, i * STRIDE);
            }
            main.mark = 0;
          }
}

for (const k of T.around(v[0], v[2])) T.tile(k, { site: openings });

for (const [x, y] of opt('pick', '')
  .split(',')
  .map(Number)
  .reduce((a: number[][], q, i) => (i & 1 ? a[a.length - 1].push(q) : a.push([q]), a), []))
  if (y) console.log(`  at ${x},${y}: ${names[main.id[Math.round(y * SS) * W + Math.round(x * SS)]] ?? 'no piece'}`);

// light: sky from above, bounce from below, sun where the shadow map says so
const out = Buffer.alloc((W0 * 3 + 1) * H0),
  px = new Float32Array(W * H * 3);

for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x,
      d = main.z[i],
      ray = [0, 1, 2].map(k => F[k] + (R[k] * (x + 0.5 - W / 2)) / S - (U[k] * (y + 0.5 - H / 2)) / S);
    if (!d) {
      const h = Math.max(0, unit(ray)[1]);
      px.set([0.55 - 0.3 * h, 0.68 - 0.26 * h, 0.86 - 0.16 * h], i * 3);
      continue;
    }
    const p = ray.map((r, k) => eye[k] + r / d);
    let n = unit([main.nrm[i * 3], main.nrm[i * 3 + 1], main.nrm[i * 3 + 2]]);
    if (dot(n, ray) > 0) n = n.map(q => -q);
    const nl = dot(n, sun);
    let lit = 0;
    if (nl > 0) {
      const q = [p[0] + n[0] * 0.05 - mid[0], p[1] + n[1] * 0.05 - mid[1], p[2] + n[2] * 0.05 - mid[2]],
        sx = ((dot(q, sr) / half + 1) * N) / 2,
        sy = ((dot(q, su) / half + 1) * N) / 2,
        sz = dot(q, sun) + 1000;
      for (const [a, b] of [
        [-0.4, -0.4],
        [0.4, -0.4],
        [-0.4, 0.4],
        [0.4, 0.4],
      ]) {
        const X = Math.floor(sx + a),
          Y = Math.floor(sy + b);
        if (X < 0 || Y < 0 || X >= N || Y >= N || shade.z[Y * N + X] < sz + 0.05) lit += 0.25;
      }
    }
    const ao = main.col[i * 4 + 3],
      sky = (0.5 + 0.32 * n[1]) * ao,
      fog = 1 - Math.exp(-1 / d / 900);
    for (let k = 0; k < 3; k++)
      px[i * 3 + k] =
        main.col[i * 4 + k] * (sky * [0.75, 0.88, 1.1][k] + Math.max(0, nl) * lit * [2.6, 2.4, 2.1][k]) * (1 - fog) +
        [0.55, 0.66, 0.8][k] * fog;
  }

for (let y = 0; y < H0; y++) {
  out[y * (W0 * 3 + 1)] = 0;
  for (let x = 0; x < W0; x++)
    for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let b = 0; b < SS; b++)
        for (let a = 0; a < SS; a++) {
          const c = px[((y * SS + b) * W + x * SS + a) * 3 + k] * 1.15;
          s += Math.min(1, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14));
        }
      s /= SS * SS;
      out[y * (W0 * 3 + 1) + 1 + x * 3 + k] = Math.round(
        255 * (s <= 0.0031308 ? s * 12.92 : 1.055 * s ** (1 / 2.4) - 0.055),
      );
    }
}

const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  },
  chunk = (t: string, d: Buffer) => {
    const b = Buffer.concat([Buffer.from(t), d]),
      l = Buffer.alloc(4),
      c = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    c.writeUInt32BE(crc(b));
    return Buffer.concat([l, b, c]);
  },
  head = Buffer.alloc(13);

head.writeUInt32BE(W0, 0);
head.writeUInt32BE(H0, 4);
head.set([8, 2, 0, 0, 0], 8);
console.log('eye', eye.map(q => q.toFixed(1)).join(' '), 'to', to.map(q => q.toFixed(1)).join(' '));

fs.writeFileSync(
  args[1],
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(out, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);

console.log(
  `${args[1]}: ${shown} pieces of ${Object.keys(OPTIONS).length} types, ${((performance.now() - t0) / 1000).toFixed(1)} s`,
);
