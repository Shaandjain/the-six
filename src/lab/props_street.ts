/** A dressed crossing in the manner of Queen and Bathurst: two streetcar streets, x runs east, -z north. Curbs at z =
 *  +-6.8 (Queen) and x = +-6.4 (Bathurst). */
import { params } from './harness';
import { ex, FLAG, CLS } from './street_patch';
import type { Renderer } from '../render/renderer';
import type { LabApi, PropsApi } from '../props';
import { lampAt, lookOf, PLAIN, type Style } from '../props/districts';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, type Vec3 } from '../core/math';
import { rng } from '../core/rng';
import { MAT } from '../materials/table';

/** camera, then where it looks */
const VIEWS: Record<string, [Vec3, Vec3]> = {
  queen: [
    [-46, 1.5, 4.2],
    [20, 5, -0.5],
  ],
  signals: [
    [-15.5, 1.5, 4],
    [8, 4.7, -0.6],
  ],
  corner: [
    [-10.5, 1.65, 9.6],
    [6, 3.2, -8],
  ],
  sky: [
    [-13, 1.65, 1.6],
    [14, 11.5, -4],
  ],
  walk: [
    [-34, 1.65, 9.4],
    [0, 2.6, 7],
  ],
  north: [
    [3.4, 1.5, 34],
    [-1, 6, -30],
  ],
  hydro: [
    [9.4, 1.65, 32],
    [-8, 6.4, 4],
  ],
  far: [
    [-140, 1.5, 4.2],
    [60, 6, 0],
  ],
  above: [
    [-31, 13, 4],
    [10, 0.5, -3],
  ],
  cross: [
    [-4, 1.65, -9.6],
    [9, 3, 8],
  ],
  shops: [
    [27, 1.65, 7.9],
    [44, 1.5, 10.2],
  ],
  works: [
    [1.6, 1.6, -21],
    [8.4, 1.9, -46],
  ],
  crossover: [
    [92, 1.5, 4.2],
    [116, 3.6, 1],
  ],
  stop: [
    [-31.5, 1.65, 6.4],
    [-21, 1.9, 9],
  ],
  lamp: [
    [-41, 1.65, 3.4],
    [-28, 4.8, -5],
  ],
};

/** ?style= : the crossing under the poles and lamps of another street; at = where on that street, since lamps change
 *  along the way */
const STYLES: Record<string, Partial<Style> & { name: string; at: [number, number] }> = {
  queen: { name: 'Queen Street West', at: [-900, 30], tram: true },
  core: { name: 'King Street West', at: [-150, 450], paint: 3, tram: true },
  spadina: { name: 'Spadina Avenue', at: [-1256, -300], paint: 2, tram: true },
  college: { name: 'College Street', at: [-600, -940] },
  scramble: { name: 'Yonge Street', at: [225, -362], paint: 1 },
  carlton: { name: 'Carlton Street', at: [600, -960] },
  bloor: { name: 'Bloor Street West', at: [-900, -2010] },
  university: { name: 'University Avenue', at: [-400, -300] },
  church: { name: 'Church Street', at: [470, -1200] },
  kingeast: { name: 'King Street East', at: [600, 420] },
  bathurst: { name: 'Bathurst Street', at: [-1830, 0] },
  bremner: { name: 'Bremner Boulevard', at: [-700, 900] },
  quay: { name: 'Queens Quay West', at: [-300, 1300], paint: 3 },
  liberty: { name: 'Liberty Street', at: [-3000, 700], major: false },
  side: { name: 'Palmerston Avenue', at: [-2000, -500], major: false },
};

/** half widths of the two roads, width of the sidewalk, half length of the streets */
const QZ = 6.8,
  BX = 6.4,
  W = 4.2,
  END = 170;

export function streetScene(r: Renderer, P: PropsApi & LabApi) {
  ground(r);
  walls(r);
  const { at, ...own } = STYLES[params.get('style') ?? 'queen'] ?? STYLES.queen,
    style: Style = { ...PLAIN, ...own };
  P.look = (type, x, z) =>
    lookOf(type, { ...style, lamp: lampAt(style.name, '', style.major, x + at[0], z + at[1]) }, x, z, true);
  if (!params.has('bare')) dress(P);
  const [pos, target] = VIEWS[params.get('view') ?? 'queen'] ?? VIEWS.queen;
  r.camera.pos = [...pos];
  r.camera.target = [...target];
}

/** roads with curbs, sidewalks, rails and markings */
function ground(r: Renderer) {
  const g = new WorldMeshBuilder(),
    m = new WorldMeshBuilder(),
    UP = packOct(0, 1, 0);
  /** quad band along one axis: ax 0 = along x. [a0, a1] along, [t0, t1] across with heights, edge distance and wheel
   *  value */
  const band = (
    ax: number,
    a0: number,
    a1: number,
    t0: number,
    t1: number,
    y0: number,
    y1: number,
    mat: number,
    cls: number,
    flags = 0,
    e0 = 2.55,
    e1 = 2.55,
    w0 = 0,
    w1 = 0,
    curb?: number,
  ) => {
    if (t0 > t1) [t0, t1, y0, y1, e0, e1, w0, w1] = [t1, t0, y1, y0, e1, e0, w1, w0];
    const vert = (a: number, t: number, y: number, e: number, wheel: number) => {
      const x = ax ? t : a,
        z = ax ? a : t,
        beside = curb !== undefined;
      return g.vert(
        x,
        y,
        z,
        UP,
        beside ? a : x,
        beside ? Math.abs(Math.abs(t) - curb) : z,
        mat,
        ex(e, cls, wheel, flags | (beside ? FLAG.street : 0)),
      );
    };
    const n = Math.max(1, Math.ceil((a1 - a0) / 6));
    let p = -1,
      q = -1;
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n,
        i = vert(a, t1, y1, e1, w1),
        j = vert(a, t0, y0, e0, w0);
      if (k) ax ? g.quad(i, p, q, j) : g.quad(p, i, j, q);
      p = i;
      q = j;
    }
  };
  const crown = (t: number, h: number) => 0.02 * (h - Math.abs(t)) - 0.15;
  for (const [ax, h, o] of [
    [0, QZ, BX],
    [1, BX, QZ],
  ] as const)
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        const [a0, a1] = e < 0 ? [-END, -o] : [o, END];
        const road = (t0: number, t1: number, w0: number, w1: number, mat: number, flags = 0) =>
          band(
            ax,
            a0,
            a1,
            s * t0,
            s * t1,
            crown(t0, h),
            crown(t1, h),
            mat,
            CLS.secondary,
            flags,
            Math.min(2.55, h - t0),
            Math.min(2.55, h - t1),
            w0,
            w1,
          );
        road(0, 0.45, 0, 0.13, MAT.asphalt);
        road(0.45, 2.95, 0.13, 0.87, MAT.concrete_road, FLAG.track);
        road(2.95, 3.4, 0.87, 1, MAT.asphalt);
        road(3.4, h - 0.4, 0, 1, MAT.asphalt);
        road(h - 0.4, h, 0, 0, MAT.curb, FLAG.gutter);
        band(ax, a0, a1, s * h, s * (h + 0.18), 0, 0, MAT.curb, CLS.secondary, 0, 0, 0.18, 0, 0, h);
        const face = ax ? packOct(-s, 0.15, 0) : packOct(0, 0.15, -s);
        const c = [a0, a1].map(a =>
          [0, -0.15].map(y =>
            g.vert(ax ? s * h : a, y, ax ? a : s * h, face, a, 0, MAT.curb, ex(0, CLS.secondary, 0, FLAG.street)),
          ),
        );
        (ax ? s < 0 : s > 0) ? g.quad(c[0][0], c[1][0], c[1][1], c[0][1]) : g.quad(c[0][0], c[0][1], c[1][1], c[1][0]);
        const [b0, b1] = !ax ? [a0, a1] : e < 0 ? [-END, -QZ - W] : [QZ + W, END];
        band(ax, b0, b1, s * (h + 0.18), s * (h + W), 0, 0.06, MAT.sidewalk, CLS.secondary, 0, 0.18, 2.55, 0, 0, h);
      }
  for (let i = 0; i < 6; i++) {
    const z0 = -QZ + (QZ * i) / 3,
      z1 = z0 + QZ / 3;
    band(0, -BX, BX, z0, z1, crown(z0, QZ), crown(z1, QZ), MAT.asphalt, CLS.secondary, FLAG.junction);
  }
  // rails, lines, crosswalks
  type Mark = [x: number, z: number, u: number, t: number];
  const mark = (q: [Mark, Mark, Mark, Mark], mat: number) => {
    const height = (x: number, z: number) =>
      (Math.abs(z) >= QZ ? crown(Math.abs(x) < BX ? x : z, BX) : crown(z, QZ)) + 0.001;
    const v = q.map(([x, z, u, t]) => m.vert(x, height(x, z), z, UP, u, t, mat, 0xe0ffffff));
    m.quad(v[0], v[1], v[2], v[3]);
  };
  const line = (ax: number, a0: number, a1: number, t: number, wide: number, mat: number, k = wide / 2) => {
    for (let a = a0; a < a1; a += 5) {
      const b = Math.min(a1, a + 5),
        t0 = t - wide / 2,
        t1 = t + wide / 2;
      if (ax)
        mark(
          [
            [t1, b, b, k],
            [t1, a, a, k],
            [t0, a, a, -k],
            [t0, b, b, -k],
          ],
          mat,
        );
      else
        mark(
          [
            [a, t1, a, -k],
            [b, t1, b, -k],
            [b, t0, b, k],
            [a, t0, a, k],
          ],
          mat,
        );
    }
  };
  for (const ax of [0, 1])
    for (const s of [-1, 1])
      for (const k of [-1, 1]) line(ax, -END, END, s * 1.7 + k * 0.7475, 0.11, MAT.rail_steel, -s * k);
  for (const [ax, h, o] of [
    [0, QZ, BX],
    [1, BX, QZ],
  ] as const)
    for (const e of [-1, 1]) {
      const a0 = o + 1.1,
        a1 = a0 + 2.8,
        stop = (ax ? -1 : 1) * e;
      const along = (a: number, b: number, t: number, wide: number, mat: number) =>
        line(ax, Math.min(e * a, e * b), Math.max(e * a, e * b), t, wide, mat);
      for (const s of [-0.09, 0.09]) along(a1 + 2, END, s, 0.1, MAT.paint_yellow);
      for (const s of [-3.4, 3.4]) for (let a = a1 + 2; a < 150; a += 9) along(a, a + 3, s, 0.1, MAT.paint_white);
      for (let t = -h + 0.8; t < h - 0.1; t += 1.2) along(a0, a1, t, 0.6, MAT.paint_white);
      for (let t = 0.6; t < h; t += 0.6) along(a1 + 1, a1 + 1.6, stop * t, 0.6, MAT.paint_white);
    }
  r.statics.add({ surface: 'ground', ...g.build(), hf: true, tag: 'cross' });
  r.statics.add({ surface: 'marking', ...m.build(), shadow: false, cube: false, tag: 'cross-marks' });
}

/** plain blocks: brick shops, a few taller ones behind */
function walls(r: Renderer) {
  const w = new WorldMeshBuilder(),
    R = rng(11),
    row = [MAT.brick_red, MAT.brick_buff, MAT.limestone, MAT.brick_dark, MAT.stucco, MAT.brick_red, MAT.precast];
  const some = () => row[Math.floor(R() * row.length)];
  /** corners by their distance from the crossing, on the side sx, sz */
  const box = (sx: number, sz: number, x0: number, z0: number, x1: number, z1: number, h: number, mat: number) => {
    if (sx < 0) [x0, x1] = [-x1, -x0];
    if (sz < 0) [z0, z1] = [-z1, -z0];
    const c: [number, number][] = [
      [x0, z1],
      [x1, z1],
      [x1, z0],
      [x0, z0],
    ];
    c.forEach(([ax, az], i) => {
      const [bx, bz] = c[(i + 1) % 4],
        l = Math.hypot(bx - ax, bz - az),
        n = packOct((az - bz) / l, 0, (bx - ax) / l);
      w.quad(
        w.vert(ax, 0, az, n, 0, 0, mat),
        w.vert(bx, 0, bz, n, l, 0, mat),
        w.vert(bx, h, bz, n, l, -h, mat),
        w.vert(ax, h, az, n, 0, -h, mat),
      );
    });
    const t = c.map(([x, z]) => w.vert(x, h, z, packOct(0, 1, 0), x, z, MAT.roof_gravel));
    w.quad(t[0], t[1], t[2], t[3]);
  };
  for (const sz of [-1, 1])
    for (const sx of [-1, 1]) {
      for (let x = BX + W; x < END - 8;) {
        const l = 6 + R() * 7,
          h = 8.5 + R() * 6;
        box(sx, sz, x, QZ + W, x + l, QZ + W + 18, h, some());
        x += l;
      }
      for (let z = QZ + W + 18; z < END - 8;) {
        const l = 7 + R() * 9,
          h = 7.5 + R() * 9;
        box(sx, sz, BX + W, z, BX + W + 16, z + l, h, some());
        z += l;
      }
      if (R() < 0.8) box(sx, sz, 60, 40, 90, 66, 45 + R() * 60, MAT.precast);
    }
  r.statics.add({ surface: 'world_basic', ...w.build(), hf: true, tag: 'cross-walls' });
}

/** put the kit on it: what stands where follows the placement rules in docs/modules/props.md */
function dress(P: PropsApi) {
  const R = rng(5),
    T: string[] = [],
    X: number[] = [],
    S: number[] = [],
    N: ([string, string] | undefined)[] = [],
    wl: number[] = [],
    wk: number[] = [];
  const H = Math.PI / 2,
    Q = 'Queen Street West',
    B = 'Bathurst Street';
  const put = (t: string, x: number, z: number, yaw: number, name?: [string, string], y = 0.02) => {
    T.push(t);
    X.push(x, y, z, yaw);
    S.push(Math.floor(R() * 4294967295));
    N.push(name);
  };
  /** place beside a street: st 0 = Queen, a = along, side +-1, d = distance from the curb, negative = on the road.
   *  Gives x, z and the yaw that looks at the road */
  const at = (st: number, a: number, side: number, d: number): [number, number, number] =>
    st ? [side * (BX + d), a, side * H] : [a, side * (QZ + d), side > 0 ? 0 : Math.PI];
  const on = (t: string, st: number, a: number, side: number, d: number, turn = 0, name?: [string, string]) => {
    const [x, z, yaw] = at(st, a, side, d);
    put(t, x, z, yaw + turn, name, d < 0 ? -0.02 * d - 0.15 : 0.02);
  };
  const wire = (kind: number, ...ends: number[]) => {
    wl.push(...ends);
    wk.push(kind);
  };
  // streetcar poles, span wires, contact wires
  for (const st of [0, 1])
    for (let a = -146; a <= 146; a += 30.5) {
      const [[x0, z0, y0], [x1, z1, y1]] = [-1, 1].map(s => at(st, a, s, 0.55));
      put('catenary_pole', x0, z0, y0);
      put('catenary_pole', x1, z1, y1);
      wire(1, x0, 0.02, z0, y0, x1, 0.02, z1, y1);
      const rail = (s: number, b: number) => (st ? [s * 1.7, 5.68, b, 0] : [b, 5.68, s * 1.7, 0]);
      if (a < 140) for (const s of [-1, 1]) wire(2, ...rail(s, a), ...rail(s, a + 30.5));
    }
  for (const st of [0, 1])
    for (const s of [-1, 1])
      for (let a = -128 + s * 7; a < 140; a += 36) if (Math.abs(a) > 14) on('lamp_cobra', st, a, s, 0.6);
  // hydro line up the west side of Bathurst, with two service drops from every pole
  let last: number[] | null = null;
  for (const a of [-135, -96, -58, -20, 18, 55, 92, 130]) {
    const [x, z, yaw] = at(1, a, -1, 1.1),
      pole = [x, 0.02, z, yaw];
    put('hydro_pole', x, z, yaw);
    if (last) wire(0, ...last, ...pole);
    for (const dz of [4, 13]) wire(3, ...pole, -BX - W, 6.4 + R() * 1.5, a + dz, 0);
    last = pole;
  }
  // signals: masts on the far right, poles on the near right
  const corners: [number, number, number][] = [
    [1, 1, 0],
    [1, -1, H],
    [-1, -1, Math.PI],
    [-1, 1, -H],
  ];
  corners.forEach(([sx, sz, yaw], i) => {
    put('signal_mast', sx * (BX + 1.1), sz * (QZ + 1.2), yaw, [i & 1 ? Q : B, '']);
    put('signal_pole', sx * (BX + 0.8), sz * (QZ + 3.1), yaw - H, i === 2 ? [Q, ''] : undefined);
  });
  for (const st of [0, 1])
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        on('sign_ttc', st, e * 20, s, 0.5, 0, [st ? '511' : '501 301', '']);
        on('shelter', st, e * 25, s, 1.9, 0, [st ? B : Q, '']);
        on('bin', st, e * 12.8, s, 0.7);
        on('news_box', st, e * 11.4, s, 0.6);
        on('hydrant', st, e * 33, s, 0.6);
        for (const k of [0, 1, 2]) {
          on('bike_ring', st, e * (36 + k * 1.6), s, 0.6);
          if (R() < 0.6) on('bike_parked', st, e * (36 + k * 1.6), s, 0.75, H);
        }
        on('bench', st, e * 44, s, 0.9);
        on('mailbox', st, e * 14.6, s, 0.8);
        on('pay_station', st, e * 52, s, 0.6);
        on('planter', st, e * 57, s, 0.9);
        on('sign_parking', st, e * 41, s, 0.45);
        on('sign_parking', st, e * 66, s, 0.45);
        on('signal_cabinet', st, e * 16.4, s, 1.1);
        on('bags', st, e * (61 + R() * 6), s, 0.7);
      }
  on('hotdog_cart', 0, -17.5, 1, 1.3);
  on('patio', 0, 50, 1, -1.3);
  on('patio', 0, 57, 1, -1.3);
  on('bikeshare_station', 0, -52, -1, 1.2);
  on('relay_box', 0, 27, -1, 0.9);
  on('phone_booth', 1, 18, 1, 1.4);
  on('sign_oneway', 1, 60, -1, 0.5);
  on('sign_speed', 0, 74, 1, 0.5);
  on('sign_stop', 1, 92, 1, 0.5);
  on('sign_street', 0, 90, 1, 0.5, 0, ['Queen Street West', 'Niagara Street']);
  // sidewalk trade and wayfinding on Queen, a lit crossover further east
  on('fruit_stand', 0, 39, 1, 3.3);
  on('sandwich_board', 0, 32.5, 1, 2.7, 0.3);
  on('sandwich_board', 0, -29.5, 1, 2.8, -0.4);
  on('pylon_to360', 0, 15.6, 1, 1.1, H);
  on('info_pillar', 0, 47, -1, 1);
  on('poster_column', 0, -40, 1, 1);
  put('speed_sign_flex', 84, 0, H, undefined, -0.014);
  for (const s of [-1, 1]) on('crossover', 0, 112 - s * 2, s, 0.6);
  // a building site up Bathurst: closed lane, hoarding, fence, crane behind
  for (let k = 0; k < 9; k++) on('barrel', 1, -24 - k * 5, 1, -2.4 - Math.max(0, 3 - k) * 0.4);
  for (let k = 0; k < 5; k++) {
    on('cone', 1, -20 + k * 1.1, 1, -1.8 + k * 0.4);
    on('delineator', 1, -72 - k * 3, 1, -2.6);
  }
  for (let k = 0; k < 4; k++) on('fence_construction', 1, -30 - k * 3, 1, -0.4);
  for (let k = 0; k < 3; k++) on('crowd_barrier', 1, -13.4 - k * 2.4, 1, 0.45);
  on('barrier_wood', 1, -25, 1, -1.2);
  on('hoarding', 1, -40, 1, 2.6);
  on('hoarding', 1, -45, 1, 2.6);
  on('road_plate', 1, -17.6, 1, -4.6, H);
  on('toilet_portable', 1, -52, 1, 2.6);
  on('rolloff_bin', 1, -61, 1, -1.5);
  put('crane', 34, -62, 0.7);
  put('steam_vent', -20, 3.9, 0.2, undefined, -0.092);
  put('pigeons', -31, 8.8, 0);
  P.place('scene', T, X, S, N);
  P.wires('scene', wl, wk);
}
