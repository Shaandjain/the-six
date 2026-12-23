import type { Vec3 } from '../core/math';
import { hashU32 } from '../core/rng';

/** Soft spheres (puffs.wgsl) and small things (bits.wgsl). The numbers are the `kind` of the shaders. */
export const PUFF = { tyre: 0, dust: 1, spray: 2, snow: 3, steam: 4, vapour: 5, flame: 6 } as const;
export const BIT = { spark: 0, drop: 1, dirt: 2, snow: 3, glass: 4, plastic: 5, leaf: 6, paper: 7, star: 8 } as const;

/** One order: n particles born this frame between p and q, moving with vel + a random part + a jet along dir. */
export interface Burst {
  kind: number;
  /** may be a fraction: the rest is drawn by lot */
  n: number;
  p: Vec3;
  q?: Vec3;
  vel?: Vec3;
  /** random speed in every direction */
  spread?: number;
  dir?: Vec3;
  /** m/s along dir */
  speed?: number;
  /** width of the jet: 0 a line, 1 about 45 degrees */
  cone?: number;
  /** metres around p */
  radius?: number;
  /** puffs: radius, bits: length, in metres */
  size: number;
  vary?: number;
  /** seconds */
  life: number;
  /** puffs: optical depth through the middle at birth (0.05 a breath, 1 smoke, 4 a wall) */
  tau?: number;
  /** puffs: growth of the radius, m/s at first */
  grow?: number;
  /** puffs: lift, m/s2 */
  heat?: number;
  /** height of the ground below */
  ground?: number;
  col?: number;
  col2?: number;
  /** births are spread over the last `span` seconds */
  span?: number;
}

const WORDS = 32;

/** Ring of particles that live on the GPU. The CPU only knows how many were born when and how long they can live at
 *  most, which is enough to simulate no slot in vain. */
export class Pool {
  readonly f: Float32Array<ArrayBuffer>;
  readonly u: Uint32Array<ArrayBuffer>;
  commands = 0;
  born = 0;
  first = 0;
  count = 0;
  private batches: { n: number; until: number }[] = [];
  private last = 0;
  private seed = 1;

  constructor(
    readonly cap: number,
    readonly maxCommands: number,
  ) {
    this.f = new Float32Array(WORDS * maxCommands);
    this.u = new Uint32Array(this.f.buffer);
  }

  add(b: Burst) {
    this.seed = hashU32(this.seed + 0x9e3779b9);
    const n = Math.min(Math.floor(b.n + this.seed / 4294967296), this.cap >> 2);
    if (n < 1 || this.commands >= this.maxCommands || this.born + n > this.cap >> 1) return;
    const o = this.commands++ * WORDS,
      { f, u } = this,
      v = b.vel ?? [0, 0, 0],
      d = b.dir ?? [0, 1, 0],
      q = b.q ?? b.p;
    f[o] = b.p[0];
    f[o + 1] = b.p[1];
    f[o + 2] = b.p[2];
    u[o + 3] = this.born;
    f[o + 4] = q[0];
    f[o + 5] = q[1];
    f[o + 6] = q[2];
    u[o + 7] = n;
    f[o + 8] = v[0];
    f[o + 9] = v[1];
    f[o + 10] = v[2];
    f[o + 11] = b.spread ?? 0;
    f[o + 12] = d[0];
    f[o + 13] = d[1];
    f[o + 14] = d[2];
    f[o + 15] = b.speed ?? 0;
    f[o + 16] = b.cone ?? 0.3;
    f[o + 17] = b.radius ?? 0;
    f[o + 18] = b.size;
    f[o + 19] = b.vary ?? 0.3;
    f[o + 20] = b.life;
    f[o + 21] = b.tau ?? 1;
    f[o + 22] = b.grow ?? 0;
    f[o + 23] = b.heat ?? 0;
    f[o + 24] = b.ground ?? -1e4;
    u[o + 25] = b.kind;
    u[o + 26] = b.col ?? 0xffffffff;
    u[o + 27] = b.col2 ?? b.col ?? 0xffffffff;
    u[o + 28] = this.seed;
    f[o + 29] = b.span ?? 0;
    f[o + 30] = 0;
    f[o + 31] = 0;
    this.born += n;
    this.last = Math.max(this.last, b.life * 1.45 + (b.span ?? 0));
  }

  /** Once per frame before upload: takes in what was ordered, lets go of what must have died. now = game seconds */
  advance(now: number) {
    if (this.born) {
      this.batches.push({ n: this.born, until: now + this.last });
      this.count += this.born;
    }
    this.last = 0;
    while (this.batches.length && (this.count > this.cap || this.batches[0].until < now)) {
      const b = this.batches.shift()!;
      this.first = (this.first + b.n) % this.cap;
      this.count -= b.n;
    }
  }

  /** after the commands have been handed to the GPU */
  taken() {
    this.commands = 0;
    this.born = 0;
  }

  clear() {
    this.batches = [];
    this.first = (this.first + this.count) % this.cap;
    this.count = 0;
    this.taken();
  }
}
