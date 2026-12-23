/** How far a place is from the nearest walkway: tables and fences leave the pavement to the people who walk on it. */
const CELL = 32,
  FAR = 6;

const key = (i: number, j: number) => i * 65536 + j;

export class Walks {
  private at = new Map<number, number[]>();
  private s: number[] = [];

  /** straight piece of a walkway with its full width, m */
  add(ax: number, az: number, bx: number, bz: number, width: number) {
    const n = this.s.length,
      m = width / 2 + FAR;
    this.s.push(ax, az, bx - ax, bz - az, width / 2);
    for (let i = Math.floor((Math.min(ax, bx) - m) / CELL); i <= Math.floor((Math.max(ax, bx) + m) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - m) / CELL); j <= Math.floor((Math.max(az, bz) + m) / CELL); j++) {
        const l = this.at.get(key(i, j));
        if (l) l.push(n);
        else this.at.set(key(i, j), [n]);
      }
  }

  /** metres to the edge of the nearest walkway, 0 on it, 6 = none near */
  gap(x: number, z: number): number {
    let best = FAR;
    const s = this.s;
    for (const n of this.at.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const px = x - s[n],
        pz = z - s[n + 1],
        dx = s[n + 2],
        dz = s[n + 3],
        t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (dx * dx + dz * dz || 1))),
        d = Math.hypot(px - dx * t, pz - dz * t) - s[n + 4];
      if (d < best) best = d;
    }
    return Math.max(0, best);
  }
}
