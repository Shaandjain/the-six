/** Can one see from here to there? Footprints of all buildings on a 4 m raster: cheap enough to ask for every street
 *  corner around the player. */
import type { CityMap } from '../game/api';

const CELL = 4;

export class Sight {
  private g: Uint8Array;
  private x0: number;
  private z0: number;
  private w: number;
  private h: number;

  constructor(b: CityMap['buildings'], bounds: { min: [number, number]; max: [number, number] }) {
    this.x0 = bounds.min[0];
    this.z0 = bounds.min[1];
    const w = (this.w = Math.ceil((bounds.max[0] - this.x0) / CELL)),
      h = (this.h = Math.ceil((bounds.max[1] - this.z0) / CELL)),
      g = (this.g = new Uint8Array(Math.max(0, w * h))),
      cut: number[] = [],
      { at, xz, unit } = b;
    for (let i = 0; i + 1 < at.length; i++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let k = at[i]; k < at[i + 1]; k++) {
        const z = xz[k * 2 + 1] * unit;
        if (z < lo) lo = z;
        if (z > hi) hi = z;
      }
      for (let j = Math.max(0, Math.ceil((lo - this.z0) / CELL - 0.5)); j < h; j++) {
        const z = this.z0 + (j + 0.5) * CELL;
        if (z > hi) break;
        cut.length = 0;
        for (let k = at[i], e = at[i + 1], q = e - 1; k < e; q = k++) {
          const za = xz[k * 2 + 1] * unit,
            zb = xz[q * 2 + 1] * unit;
          if (za > z !== zb > z) {
            const xa = xz[k * 2] * unit;
            cut.push(xa + ((z - za) / (zb - za)) * (xz[q * 2] * unit - xa));
          }
        }
        cut.sort((a, c) => a - c);
        for (let c = 0; c + 1 < cut.length; c += 2)
          for (
            let x = Math.max(0, Math.ceil((cut[c] - this.x0) / CELL - 0.5));
            x < w && this.x0 + (x + 0.5) * CELL < cut[c + 1];
            x++
          )
            g[j * w + x] = 1;
      }
    }
  }

  /** is the point inside a building (to 4 m) */
  inside(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL),
      j = Math.floor((z - this.z0) / CELL);
    return i >= 0 && j >= 0 && i < this.w && j < this.h && this.g[j * this.w + i] === 1;
  }

  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax,
      dz = bz - az,
      n = Math.floor(Math.sqrt(dx * dx + dz * dz) / CELL),
      { g, w, h } = this;
    if (n < 3) return true;
    const sx = dx / n / CELL,
      sz = dz / n / CELL;
    let x = (ax - this.x0) / CELL + sx,
      z = (az - this.z0) / CELL + sz;
    for (let k = 1; k < n - 1; k++, x += sx, z += sz) {
      if (x < 0 || z < 0 || x >= w || z >= h) continue;
      if (g[(z | 0) * w + (x | 0)]) return false;
    }
    return true;
  }
}
