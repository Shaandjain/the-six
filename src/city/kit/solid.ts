/** What a car can run into. Porch floors, stairs and scaffolds stand firm. Fences, hedges, tables, chairs and carts on
 *  the ground give way: the standing copy hides and a loose one follows its body in the physics world. All is whole
 *  again when the cell comes back. */
import type { Ctx } from '../../game/api';
import type { Quat, Vec3 } from '../../core/math';
import type { Block } from '../../render/instances';
import type { Renderer } from '../../render/renderer';
import { opts, type Piece } from './format';
import { STRIDE } from './pen';

/** instances of one piece in one cell: three matrix rows, tint and seed each */
export interface Standing {
  tile: string;
  piece: Piece;
  type: number;
  x: number;
  z: number;
  n: number;
  f: Float32Array;
  u: Uint32Array;
  block: Block | null;
  /** they stand on the ground, in reach of a car */
  loose: boolean;
  /** their bodies in the physics world */
  ids?: number[];
  /** name of their static mesh there */
  solid?: string;
}

/** as = name in the physics world: it chooses the outline (src/physics/shapes.ts, unknown names are round posts of that
 *  radius) and the sound (src/audio/citylife.ts). mass kg, speed m/s that knocks it over, tall m when the size of the
 *  instance does not say it */
interface Kind {
  is: number;
  as: string;
  radius: number;
  mass: number;
  speed: number;
  tall?: number;
}

const KINDS: Partial<Record<Piece, Kind[]>> = {
  rail: [
    {
      is: opts('rail', 'iron', 'spear', 'steel', 'glass', 'turned'),
      as: 'fence_iron',
      radius: 0.05,
      mass: 55,
      speed: 3.5,
    },
    { is: opts('rail', 'picket', 'board', 'slat'), as: 'fence_wood', radius: 0.05, mass: 32, speed: 2.2 },
  ],
  stuff: [
    { is: opts('stuff', 'chair'), as: 'kit_chair', radius: 0.27, tall: 0.8, mass: 5, speed: 0.6 },
    { is: opts('stuff', 'table'), as: 'kit_table', radius: 0.35, tall: 0.75, mass: 12, speed: 0.6 },
    { is: opts('stuff', 'plant'), as: 'kit_planter', radius: 0.2, tall: 0.5, mass: 14, speed: 0.6 },
    { is: opts('stuff', 'bin'), as: 'kit_bin_res', radius: 0.3, tall: 1.05, mass: 14, speed: 1 },
  ],
  hedge: [
    { is: opts('hedge', 'hedge'), as: 'hedge', radius: 0.4, mass: 90, speed: 3 },
    { is: opts('hedge', 'ball', 'spire'), as: 'kit_hedge', radius: 0.3, mass: 30, speed: 1.5 },
  ],
  umbrella: [{ is: opts('umbrella', 'square', 'folded'), as: 'kit_umbrella', radius: 0.12, mass: 18, speed: 1 }],
  flowers: [{ is: opts('flowers', 'trough'), as: 'planter', radius: 0.4, mass: 70, speed: 3 }],
};

/** corners of the unit box as bits x y z, seen from outside and without its bottom; and of the ramp that stands for
 *  stairs, which climbs along z */
const BOX = [1, 7, 5, 1, 3, 7, 0, 6, 2, 0, 4, 6, 2, 7, 3, 2, 6, 7, 4, 7, 6, 4, 5, 7, 0, 3, 1, 0, 2, 3],
  RAMP = [0, 7, 1, 0, 6, 7, 1, 7, 5, 0, 4, 6];

interface Fallen {
  l: Standing;
  id: number;
  block: Block;
  size: Vec3;
  mid: Vec3;
  tint: number;
  seed: number;
  rest: number;
  p: Vec3;
  q: Quat;
}

const turned = ([x, y, z, w]: Quat, v: Vec3): Vec3 => {
  const a = 2 * (y * v[2] - z * v[1]),
    b = 2 * (z * v[0] - x * v[2]),
    c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
};

export class Solids {
  private fallen: Fallen[] = [];
  private lying: { l: Standing; block: Block }[] = [];
  private off = false;

  constructor(
    private r: Renderer,
    private ctx: Ctx,
  ) {}

  /** its instances have appeared */
  add(l: Standing) {
    this.try(() => this.stand(l));
  }

  /** they are about to disappear */
  remove(l: Standing) {
    this.try(() => this.clear(l));
  }

  update(dt: number) {
    this.try(() => this.follow(dt));
  }

  /** Drawing must not depend on collision: when something fails here it is reported once and the kit goes on
   *  without. */
  private try(f: () => void) {
    if (this.off) return;
    try {
      f();
    } catch (e) {
      this.off = true;
      console.error('[kit] collision is off', e);
    }
  }

  private stand(l: Standing) {
    const P = this.ctx.physics,
      { f, u, n } = l;
    if (l.piece === 'deck' || l.piece === 'steps' || l.piece === 'scaffold') {
      const shape = l.piece === 'steps' ? RAMP : BOX,
        v = new Float32Array(n * 24),
        idx = new Uint32Array(n * shape.length);
      l.solid = `kit:${l.tile}:${l.type}:${l.x}:${l.z}`;
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE;
        for (let c = 0; c < 8; c++)
          for (let k = 0; k < 3; k++)
            v[i * 24 + c * 3 + k] =
              f[o + k * 4 + 3] +
              (c & 1) * f[o + k * 4] +
              ((c >> 1) & 1) * f[o + k * 4 + 1] +
              (c >> 2) * f[o + k * 4 + 2];
        shape.forEach((c, k) => {
          idx[i * shape.length + k] = i * 8 + c;
        });
      }
      return P.addStatic(l.solid, v, idx, 'concrete', l.piece === 'scaffold' ? 'building' : 'other');
    }
    const kinds = l.loose && KINDS[l.piece];
    if (!kinds) return;
    l.ids = [];
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE,
        k = kinds.find(q => u[o + 13] & q.is);
      if (!k) continue;
      const sx = Math.hypot(f[o], f[o + 8]),
        sz = Math.hypot(f[o + 2], f[o + 10]),
        mid: Vec3 =
          l.piece === 'rail'
            ? [sx / 2, 0, 0]
            : l.piece === 'hedge' || l.piece === 'flowers'
              ? [sx / 2, 0, sz / 2]
              : [0, 0, 0],
        rx = f[o] / sx,
        rz = f[o + 8] / sx;
      const pos: Vec3 = [f[o + 3] + rx * mid[0] - rz * mid[2], f[o + 7], f[o + 11] + rz * mid[0] + rx * mid[2]],
        id: number = P.addProp({
          type: k.as,
          pos,
          yaw: Math.atan2(-rz, rx),
          radius: k.as === 'kit_hedge' ? sx * 0.35 : k.radius,
          height: k.tall ?? f[o + 5],
          mass: k.mass,
          breakSpeed: k.speed,
          onBreak: () => this.try(() => this.fall(l, i, id, mid)),
        });
      l.ids.push(id);
    }
  }

  private clear(l: Standing) {
    const P = this.ctx.physics;
    if (l.solid) P.removeStatic(l.solid);
    for (const id of l.ids ?? []) P.removeProp(id);
    l.solid = l.ids = undefined;
    for (const q of [this.fallen, this.lying])
      for (let i = q.length - 1; i >= 0; i--)
        if (q[i].l === l) {
          this.r.instances.removeBlock(q[i].block);
          q.splice(i, 1);
        }
  }

  private fall(l: Standing, i: number, id: number, mid: Vec3) {
    if (!l.block) return;
    const I = this.r.instances,
      { f, u } = l,
      o = i * STRIDE,
      half = Math.atan2(-f[o + 8], f[o]) / 2;
    I.hide(l.block, i, true);
    I.commit(l.block);
    const e: Fallen = {
      l,
      id,
      block: I.addBlock(l.type, 1, true),
      size: [Math.hypot(f[o], f[o + 8]), f[o + 5], Math.hypot(f[o + 2], f[o + 10])],
      mid,
      tint: u[o + 12],
      seed: u[o + 13],
      rest: 0,
      p: [f[o + 3], f[o + 7], f[o + 11]],
      q: [0, Math.sin(half), 0, Math.cos(half)],
    };
    I.set(e.block, 0, e.p, e.q, e.size, e.tint, e.seed);
    I.resetMotion(e.block);
    this.fallen.push(e);
    if (this.fallen.length > 40) this.settle(0);
  }

  /** at rest: a still copy lies where it fell */
  private settle(i: number) {
    const [e] = this.fallen.splice(i, 1),
      I = this.r.instances,
      b = I.addBlock(e.l.type, 1);
    I.removeBlock(e.block);
    I.set(b, 0, e.p, e.q, e.size, e.tint, e.seed);
    I.commit(b);
    this.lying.push({ l: e.l, block: b });
  }

  private follow(dt: number) {
    const P = this.ctx.physics as unknown as { propPose?(id: number): { pos: Vec3; q: Quat } | null };
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const e = this.fallen[i],
        at = P.propPose?.(e.id);
      let moved = 0;
      if (at) {
        const m = turned(at.q, e.mid),
          p: Vec3 = [at.pos[0] - m[0], at.pos[1] - m[1], at.pos[2] - m[2]];
        moved = Math.hypot(p[0] - e.p[0], p[1] - e.p[1], p[2] - e.p[2]);
        e.p = p;
        e.q = [...at.q];
        this.r.instances.set(e.block, 0, p, e.q, e.size, e.tint, e.seed);
      }
      e.rest = moved > 0.002 ? 0 : e.rest + dt;
      if (e.rest > 1.5) this.settle(i);
    }
  }
}
