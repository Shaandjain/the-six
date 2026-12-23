/** Collects the pieces of a tile while it is being furnished, in cells of 64 m: short lists that index.ts turns into
 *  instance blocks when the camera comes near. */
import { clamp } from '../../core/math';
import { APART, LIGHT, type Piece } from './format';
import type { Hours } from './signs';

export type RGB = readonly [number, number, number];
export const CELL = 64;
/** floats per piece: three matrix rows, tint, seed */
export const STRIDE = 14;
/** Some things stand outside only from May to October, others only in the cold half of the year or around the holidays.
 *  A tile is furnished for all of them, the calendar decides what is shown. */
export type Season = 'always' | 'warm' | 'cold' | 'lights';

export const inSeason = (s: Season, doy: number) => {
  const warm = doy > 120 && doy < 305;
  return s === 'always' || (s === 'warm' ? warm : s === 'cold' ? !warm : doy > 328 || doy < 12);
};

export class Bag {
  f = new Float32Array(STRIDE * 8);
  u = new Uint32Array(this.f.buffer);
  n = 0;

  constructor(
    readonly piece: Piece,
    /** the options that choose the instance type */
    readonly set: number,
    readonly season: Season,
    /** light things on the ground: a car knocks them over */
    readonly loose: boolean,
  ) {}

  next() {
    if ((this.n + 1) * STRIDE > this.f.length) {
      const g = new Float32Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    return this.n++ * STRIDE;
  }
}

/** a lamp that really lights the street when the camera is close */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: RGB;
  /** candela */
  power: number;
  reach: number;
  /** null = burns all night */
  hours: Hours | null;
  /** a narrow beam up (1) or down (-1) the wall instead of light all round (0) */
  beam: number;
}

export interface Cell {
  x: number;
  z: number;
  /** by what instances of one block have in common */
  bags: Map<string, Bag>;
  lamps: Lamp[];
}

const byte = (v: number) =>
  Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));

/** paint colour (linear) and repeat count of a piece; plain = stucco or painted wall, so that wall parts show little
 *  brick */
export const ink = (c: RGB, n = 1, plain = false) =>
  (byte(c[0]) |
    (byte(c[1]) << 8) |
    (byte(c[2]) << 16) |
    (clamp(Math.round(n), 1, 63) << 24) |
    (plain ? 1 << 30 : 0)) >>>
  0;

/** a lamp somebody switches off at bedtime: it burns with the share of the signs, its building is the seed */
export const sleepy = (tint: number) => (tint | 0x80000000) >>> 0;

export const hex = (n: number): RGB =>
  [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return Math.min(0.82, c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }) as unknown as RGB;

export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export class Pen {
  readonly cells = new Map<number, Cell>();
  count = 0;
  private season: Season = 'always';
  private open = false;
  /** feet of blade signs on the walls, x z x z: two shops must not hang theirs at the same joint */
  readonly blades: number[] = [];
  /** buildings whose drawn balconies or cornices are replaced completely by pieces of the same name */
  readonly swap = { balcony: new Set<number>(), cornice: new Set<number>() };

  private cell(x: number, z: number) {
    const i = Math.floor(x / CELL),
      j = Math.floor(z / CELL),
      k = i * 65536 + j;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { x: i, z: j, bags: new Map(), lamps: [] }));
    return c;
  }

  /** Origin, unit vector to the right (the piece then faces (-rz, rx)), size in metres. rise / fall: how much the far
   *  end of x / z lies higher (stair rails, sloping walks). */
  put(
    p: Piece,
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    tint: number,
    seed: number,
    rise = 0,
    fall = 0,
  ) {
    const m = this.cell(x, z).bags,
      set = (seed & (APART[p] ?? 0)) >>> 0,
      loose = this.open && LIGHT.has(p),
      key = p + set + this.season + loose;
    let b = m.get(key);
    if (!b) m.set(key, (b = new Bag(p, set, this.season, loose)));
    const o = b.next(),
      f = b.f;
    f[o] = rx * sx;
    f[o + 1] = 0;
    f[o + 2] = -rz * sz;
    f[o + 3] = x;
    f[o + 4] = rise;
    f[o + 5] = sy;
    f[o + 6] = fall;
    f[o + 7] = y;
    f[o + 8] = rz * sx;
    f[o + 9] = 0;
    f[o + 10] = rx * sz;
    f[o + 11] = z;
    b.u[o + 12] = tint;
    b.u[o + 13] = seed >>> 0;
    this.count++;
  }

  /** what f puts belongs to one season */
  only(s: Season, f: () => void) {
    const was = this.season;
    this.season = s;
    f();
    this.season = was;
  }

  /** what f puts stands on the ground where a car can reach it */
  outside(f: () => void) {
    const was = this.open;
    this.open = true;
    f();
    this.open = was;
  }

  lamp(l: Lamp) {
    this.cell(l.x, l.z).lamps.push(l);
  }
}

/** A place on a wall: u to the right, y in world height, d out of the wall. Everything on facades and in front yards is
 *  positioned through one of these. */
export class Frame {
  constructor(
    readonly pen: Pen,
    readonly x: number,
    readonly z: number,
    readonly rx: number,
    readonly rz: number,
  ) {}

  px(u: number, d: number) {
    return this.x + this.rx * u - this.rz * d;
  }

  pz(u: number, d: number) {
    return this.z + this.rz * u + this.rx * d;
  }

  /** turn 0 faces out of the wall, 1 = its x axis points out (blade signs), 2 faces the wall (stairs), 3 = x points at
   *  the wall */
  put(
    p: Piece,
    u: number,
    y: number,
    d: number,
    sx: number,
    sy: number,
    sz: number,
    tint: number,
    seed: number,
    turn = 0,
    rise = 0,
    fall = 0,
  ) {
    const { rx, rz } = this,
      a = turn === 0 ? rx : turn === 1 ? -rz : turn === 2 ? -rx : rz,
      b = turn === 0 ? rz : turn === 1 ? rx : turn === 2 ? -rz : -rx;
    this.pen.put(p, this.px(u, d), y, this.pz(u, d), a, b, sx, sy, sz, tint, seed, rise, fall);
  }

  lamp(
    u: number,
    y: number,
    d: number,
    color: RGB,
    power: number,
    reach: number,
    hours: Hours | null = null,
    beam = 0,
  ) {
    this.pen.lamp({ x: this.px(u, d), y, z: this.pz(u, d), color, power, reach, hours, beam });
  }
}
