import type { Renderer } from '../render/renderer';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';

/** Synthetic 48 x 44 m piece of Toronto for looking at ground materials: a four-lane streetcar street along x (curbs at
 *  z = -6.8 and 6.8), shops to the north, sidewalk, lawn, lot and a laneway to the south. Vertex data exactly as the
 *  city compiler writes it (docs/modules/materials.md). */
export const CLS = {
  motorway: 0,
  primary: 2,
  secondary: 3,
  tertiary: 4,
  local: 5,
  lane: 6,
  service: 7,
  pedestrian: 9,
  path: 10,
};

export const FLAG = { junction: 1, track: 2, stop: 4, apron: 8, covered: 16, gutter: 32, street: 64 };

const UP = packOct(0, 1, 0),
  HALF = 6.8,
  X0 = -24,
  X1 = 24,
  PED = CLS.pedestrian;

export const ex = (edge: number, cls: number, wheel = 0, flags = 0) =>
  (Math.min(255, Math.round(edge * 100)) | (cls << 8) | (Math.round(wheel * 255) << 16) | (flags << 24)) >>> 0;

const roadY = (z: number) => 0.02 * (HALF - Math.abs(z)) - 0.15;

/** look: tone and wear of the asphalt; laneways and lots are worn out anyway */
export function addStreetPatch(
  r: Renderer,
  cls = CLS.secondary,
  asphalt = MAT.asphalt,
  tracks = true,
  surface = 'ground',
  look: [number, number] = asphalt === MAT.asphalt_new ? [0.1, 0.12] : [0.155, 0.55],
) {
  const g = new WorldMeshBuilder(),
    m = new WorldMeshBuilder(),
    w = new WorldMeshBuilder(),
    tilt = (dy: number, dz: number) => packOct(0, 1, -dy / dz),
    word = (a: number, b: number, c = 0, d = 0) => (surface === 'ground' ? ex(a, b, c, d) : 0),
    black = [MAT.asphalt, MAT.asphalt_new, MAT.asphalt_patch, MAT.asphalt_highway];
  /** strip along x between two rows; row = [z, y, edge, wheel] */
  const strip = (
    a: number[],
    b: number[],
    mat: number,
    c: number,
    flags = 0,
    x0 = X0,
    x1 = X1,
    uv?: (x: number, z: number) => [number, number],
    nrm?: number,
  ) => {
    const n = Math.ceil((x1 - x0) / 4),
      N = nrm ?? tilt(b[1] - a[1], b[0] - a[0]),
      own = black.includes(mat) && (c === cls ? look : [0.15, 0.85]);
    let p = -1,
      q = -1;
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n,
        V = (R: number[]) => {
          const [u, v] = own || (uv ? uv(x, R[0]) : [x, R[0]]);
          return g.vert(x, R[1], R[0], N, u, v, mat, word(R[2], c, R[3], flags));
        },
        i = V(b),
        j = V(a);
      if (k) g.quad(p, i, j, q);
      p = i;
      q = j;
    }
  };
  const road = (z: number, wheel: number) => [z, roadY(z), Math.min(2.55, HALF - Math.abs(z)), wheel],
    uvs =
      (s: number) =>
      (x: number, z: number): [number, number] => [x, s * z - HALF];
  for (const s of [-1, 1]) {
    // each half: inner lane 0..3.4 with the track in its middle, outer lane 3.4..6.38, concrete gutter pan 6.38..6.8
    const seg = (a: number, b: number, wa: number, wb: number, mat: number, fl = 0) => {
      const A = road(s * a, wa),
        B = road(s * b, wb),
        uv = fl & FLAG.gutter ? uvs(s) : undefined;
      s > 0 ? strip(A, B, mat, cls, fl, X0, X1, uv) : strip(B, A, mat, cls, fl, X0, X1, uv);
    };
    if (tracks) {
      seg(0, 3.05, 0, 0.897, MAT.concrete_road, FLAG.track);
      seg(3.05, 3.4, 0.897, 1, asphalt);
    } else seg(0, 3.4, 0, 1, asphalt);
    seg(3.4, 6.38, 0, 1, asphalt);
    seg(6.38, HALF, 0, 0, MAT.concrete_road, FLAG.gutter | FLAG.street);
  }
  const side = (s: number, d: number, y = 0, e = d) => [s * (HALF + d), y, e, 0];
  const pair = (s: number, a: number[], b: number[], mat: number, fl: number, x0 = X0, x1 = X1) =>
    s > 0 ? strip(a, b, mat, PED, fl, x0, x1, uvs(s)) : strip(b, a, mat, PED, fl, x0, x1, uvs(s));
  const yard = (a: number[], b: number[], mat: number, c: number, x0: number, x1: number, fl = 0) =>
    strip(a, b, mat, c, fl, x0, x1);
  for (const s of [-1, 1])
    for (const [x0, x1, drop] of s < 0
      ? [[X0, X1, 0]]
      : [
          [X0, 8, 0],
          [8, 11.6, 1],
          [11.6, X1, 0],
        ]) {
      // the south curb drops for the laneway
      const h = drop ? -0.12 : 0,
        n = Math.ceil((x1 - x0) / 4),
        F = packOct(0, 0.15, -s),
        e = word(0, PED, 0, FLAG.street);
      for (let k = 0, p = -1, q = -1; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n,
          i = g.vert(x, h, s * (HALF + 0.025), F, x, h + 0.15, MAT.curb, e),
          j = g.vert(x, -0.15, s * HALF, F, x, 0, MAT.curb, e);
        if (k) s > 0 ? g.quad(p, i, j, q) : g.quad(i, p, q, j);
        p = i;
        q = j;
      }
      const fl = FLAG.street | (drop ? FLAG.apron : 0),
        mat = drop ? MAT.concrete : MAT.sidewalk;
      pair(s, side(s, 0.025, h, 0.02), side(s, 0.18, h, 0.18), MAT.curb, fl, x0, x1);
      if (s < 0) {
        pair(s, side(s, 0.18), side(s, 0.95, 0.01), MAT.paver, fl, x0, x1);
        pair(s, side(s, 0.95, 0.01), side(s, 4.4, 0.08), mat, fl, x0, x1);
      } else pair(s, side(s, 0.18, h), side(s, 2.5, 0.04), mat, fl, x0, x1);
    }
  // south: lawn, plaza, laneway in the middle, old parking lot, concrete lane
  const Z = (d: number, y: number) => [HALF + d, y, 2.55, 0];
  yard(Z(2.5, 0.04), Z(20, 0.05), MAT.grass, 255, X0, -4);
  yard(Z(2.5, 0.04), Z(20, 0.05), MAT.soil, 255, -4, -2);
  yard(Z(2.5, 0.04), Z(20, 0.05), MAT.paver, PED, -2, 4);
  yard(Z(2.5, 0.04), Z(20, 0.05), MAT.concrete_rough, CLS.lane, 4, 8);
  yard(Z(2.5, 0.04), Z(20, 0.02), MAT.asphalt, CLS.lane, 8, 11.6);
  yard(Z(2.5, 0.04), Z(20, 0.03), MAT.asphalt, CLS.service, 11.6, X1);
  // paint, covers, rails and tar: marking vertices as in docs/modules/roads.md
  const M = (pts: [number, number, number, number][], mat: number, tint = 0xf0ffffff) => {
    const q = pts.map(([x, z, u, v]) => m.vert(x, Math.abs(z) < HALF ? roadY(z) : 0, z, UP, u, v, mat, tint >>> 0));
    m.quad(q[0], q[1], q[2], q[3]);
  };
  /** ribbon from a to b, wd wide, uv in metres (across: -vk..vk) */
  const ribbon = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    wd: number,
    mat: number,
    tint?: number,
    vk = wd / 2,
  ) => {
    const L = Math.hypot(bx - ax, bz - az),
      nx = (((az - bz) / L) * wd) / 2,
      nz = (((bx - ax) / L) * wd) / 2,
      u = ax * 0.9 + az * 1.7;
    M(
      [
        [ax + nx, az + nz, u, -vk],
        [bx + nx, bz + nz, u + L, -vk],
        [bx - nx, bz - nz, u + L, vk],
        [ax - nx, az - nz, u, vk],
      ],
      mat,
      tint,
    );
  };
  const line = (x0: number, x1: number, z: number, wd: number, mat: number, tint?: number, vk?: number) => {
    for (let x = x0; x < x1; x += 4) ribbon(x, z, Math.min(x1, x + 4), z, wd, mat, tint, vk);
  };
  if (tracks) {
    for (const s of [-1, 1])
      // v -1..1, groove toward the middle of the track
      for (const k of [-1, 1]) line(X0, X1, s * 1.7 + k * 0.7475, 0.11, MAT.rail_steel, undefined, -k);
    for (const s of [-1, 1]) line(X0, X1, s * 3.05, 0.06, MAT.asphalt_patch);
  }
  line(X0, X1, -0.09, 0.1, MAT.paint_yellow);
  line(X0, X1, 0.09, 0.1, MAT.paint_yellow);
  for (const s of [-1, 1]) for (let x = X0; x < 4; x += 9) line(x, x + 3, s * 3.4, 0.1, MAT.paint_white);
  M(
    [
      [-14, 6.2, 0, -0.3],
      [-13.4, 6.2, 0.6, -0.3],
      [-13.4, 0.3, 0.6, 5.6],
      [-14, 0.3, 0, 5.6],
    ],
    MAT.paint_white,
  );
  for (let z = -6; z < 6.2; z += 1.2)
    M(
      [
        [-17.6, z + 0.6, 0, -0.3],
        [-14.8, z + 0.6, 2.8, -0.3],
        [-14.8, z, 2.8, 0.3],
        [-17.6, z, 0, 0.3],
      ],
      MAT.paint_white,
    );
  const disc = (x: number, z: number, R: number) => {
    const n = 24,
      c = m.vert(x, roadY(z), z, UP, 0, 0, MAT.steel, 0xffffffff);
    let p = -1;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * 2 * Math.PI,
        q = m.vert(
          x + R * Math.cos(a),
          roadY(z - R * Math.sin(a)),
          z - R * Math.sin(a),
          UP,
          Math.cos(a),
          Math.sin(a),
          MAT.steel,
          0xffffffff,
        );
      if (k) m.tri(c, p, q);
      p = q;
    }
  };
  disc(-4, 4.9, 0.42);
  disc(6.5, -4.4, 0.42);
  disc(1.5, -5.6, 0.12);
  M(
    [
      [-9.3, 6.75, -1, -1],
      [-8.7, 6.75, 1, -1],
      [-8.7, 6.15, 1, 1],
      [-9.3, 6.15, -1, 1],
    ],
    MAT.rust,
  );
  // walls for light and reflections
  const wall = (a: Vec3, b: Vec3, h: number, n: Vec3, mat: number, tint = 0) => {
    const N = packOct(...n),
      L = Math.hypot(b[0] - a[0], b[2] - a[2]),
      q = [
        w.vert(...a, N, 0, 0, mat, tint),
        w.vert(...b, N, L, 0, mat, tint),
        w.vert(b[0], b[1] + h, b[2], N, L, -h, mat, tint),
        w.vert(a[0], a[1] + h, a[2], N, 0, -h, mat, tint),
      ];
    w.quad(q[0], q[1], q[2], q[3]);
  };
  const row = [MAT.brick_red, MAT.limestone, MAT.brick_buff, MAT.brick_dark, MAT.stucco, MAT.precast];
  for (let k = 0; k < 6; k++)
    wall([X0 + k * 8, 0.08, -11.2], [X0 + k * 8 + 8, 0.08, -11.2], 8 + ((k * 5) % 7), [0, 0, 1], row[k]);
  wall([X1, 0, 27], [X0, 0, 27], 7, [0, 0, -1], MAT.brick_red);
  r.statics.add({ surface, ...g.build(), hf: true, tag: 'patch' });
  r.statics.add({
    surface: r.surfaces.all.has('marking') ? 'marking' : 'decal_basic',
    ...m.build(),
    shadow: false,
    cube: false,
    tag: 'patch-marks',
  });
  r.statics.add({ surface: 'world_basic', ...w.build(), hf: true, tag: 'patch-walls' });
  r.lights.groups.add(
    [-18, 0, 18].flatMap(x =>
      [-1, 1].map(s => ({
        type: 'spot' as const,
        pos: [x + s * 4, 7.8, s * 5] as Vec3,
        dir: [0, -1, 0] as Vec3,
        color: [1, 0.83, 0.62] as Vec3,
        intensity: 3600,
        radius: 30,
        inner: 0.7,
        outer: 1.3,
        street: true,
      })),
    ),
  );
}
