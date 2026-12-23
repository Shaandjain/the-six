import type { Vec3 } from '../core/math';
import { hash2, rng } from '../core/rng';
import type { Ctx } from '../game/api';
import type { VegetationApi } from './index';
import { SPECIES, SPECIES_INDEX } from './species';

/** share of buildings with ivy on a free side wall, by class id of data/building_classes.json: bay gable, annex house,
 *  foursquare, walk-up, institutional stone, church, school, mansard row */
const SHARE: Record<number, number> = { 6: 0.12, 7: 0.18, 9: 0.06, 10: 0.12, 15: 0.4, 17: 0.25, 22: 0.12, 26: 0.1 };

const SKIP = (1 << 2) | (1 << 5),
  LEFT = 1 << 20,
  RIGHT = 1 << 21; // replaced by a landmark, outside the map; attached to the neighbour on that side

const CELL = 64,
  NEAR = 150,
  FAR = 230;

/** Climbers on the side walls of old houses. The building records say which walls are free, a ray against the collider
 *  says where the wall really is; so ivy only grows where the full tile is loaded. */
export class Ivy {
  private cells: Map<string, number[]> | null = null;
  private live = new Map<number, [number, number]>();
  /** walls that were not there: tick of the next try */
  private wait = new Map<number, number>();
  private tick = 0;

  constructor(
    private ctx: Ctx,
    private veg: VegetationApi,
  ) {}

  update(cam: Vec3) {
    const { city, physics } = this.ctx,
      B = (city as unknown as { data?: { buildings: Record<string, ArrayLike<number>> } } | undefined)?.data?.buildings;
    if (!B || !physics?.ray || ++this.tick % 6) return;
    if (!this.cells) {
      this.cells = new Map();
      for (let b = 0; b < B.cls.length; b++) {
        const p = SHARE[B.cls[b]];
        if (
          !p ||
          B.flags[b] & SKIP ||
          (B.flags[b] & LEFT && B.flags[b] & RIGHT) ||
          hash2(B.seed[b], 77) / 4294967296 > p
        )
          continue;
        const k = `${Math.floor(B.cx[b] / CELL)},${Math.floor(B.cz[b] / CELL)}`,
          l = this.cells.get(k);
        if (l) l.push(b);
        else this.cells.set(k, [b]);
      }
    }
    for (const [b, [x, z]] of this.live)
      if (Math.hypot(x - cam[0], z - cam[2]) > FAR) {
        this.live.delete(b);
        this.veg.remove('ivy:' + b);
      }
    let n = 0;
    const i0 = Math.floor((cam[0] - NEAR) / CELL),
      i1 = Math.floor((cam[0] + NEAR) / CELL),
      k0 = Math.floor((cam[2] - NEAR) / CELL),
      k1 = Math.floor((cam[2] + NEAR) / CELL);
    for (let i = i0; i <= i1; i++)
      for (let k = k0; k <= k1; k++)
        for (const b of this.cells.get(`${i},${k}`) ?? [])
          if (
            !this.live.has(b) &&
            !(this.wait.get(b)! > this.tick) &&
            Math.hypot(B.cx[b] - cam[0], B.cz[b] - cam[2]) < NEAR
          ) {
            if (this.grow(b, B)) return;
            this.wait.set(b, this.tick + 400);
            if (++n > 6) return;
          }
  }

  /** false = no wall there (yet) */
  private grow(b: number, B: Record<string, ArrayLike<number>>): boolean {
    const r = rng(hash2(B.seed[b], 78)),
      { city, physics } = this.ctx,
      F = B.flags[b],
      s = F & RIGHT ? -1 : F & LEFT ? 1 : r() < 0.5 ? 1 : -1,
      fx = B.fx[b],
      fz = B.fz[b],
      ox = fz * s,
      oz = -fx * s,
      ex = B.ex[b],
      ez = B.ez[b],
      base = B.base[b],
      eave = B.eave?.[b] ?? B.height[b];
    const wall = (u: number, y: number): Vec3 | null => {
      const o: Vec3 = [B.cx[b] + ox * (ex + 1.1) + fx * u, y, B.cz[b] + oz * (ex + 1.1) + fz * u],
        h = physics.ray(o, [-ox, 0, -oz], 3.2, ['building']);
      return h && h.normal[0] * ox + h.normal[2] * oz > 0.9 ? [...h.pos] : null;
    };
    const sp: number[] = [],
      tp: number[] = [],
      yaw: number[] = [],
      S = SPECIES[SPECIES_INDEX.ivy],
      n = 1 + Math.floor(r() * 3),
      R = 1.2 + r() * 1.1;
    let u = ez * (r() < 0.6 ? 0.75 : -0.2) - R * r();
    for (let k = 0; k < n; k++, u -= R * (1.1 + r() * 0.5)) {
      const h = Math.min(S.h * 1.6, eave * (0.5 + r() * 0.45)),
        lo = Math.abs(u) < ez - 0.5 ? wall(u, base + 1.3) : null,
        hi = lo && wall(u, base + h * 0.8);
      if (!lo || !hi || Math.hypot(lo[0] - hi[0], lo[2] - hi[2]) > 0.15) continue;
      sp.push(SPECIES_INDEX.ivy);
      tp.push(
        lo[0] + ox * 0.02,
        city.ground(lo[0] + ox * 0.4, lo[2] + oz * 0.4, base + 1).y - 0.05,
        lo[2] + oz * 0.02,
        h,
        R * (0.85 + r() * 0.3),
      );
      yaw.push(Math.atan2(ox, oz));
    }
    if (!sp.length) return false;
    this.live.set(b, [B.cx[b], B.cz[b]]);
    this.veg.place('ivy:' + b, sp, new Float32Array(tp), yaw);
    return true;
  }
}
