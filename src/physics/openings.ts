/** Ways through walls that stand across a lane in the city data: a parapet where a ramp leaves the Gardiner, the closed
 *  box of the train shed over York and Bay Street. Only collisions change, the picture stays what the tile says. The
 *  list is made by tools/test/vehicle/openings.mjs. */
import DATA from './openings.json';

/** the height that is kept free over the lane; the chase camera has to pass as well */
const HIGH = 4.2;

interface Way {
  ax: number;
  ay: number;
  az: number;
  dx: number;
  dz: number;
  L: number;
  rise: number;
  W: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** two ends and, for motorways, half the width */
export const WAYS: Way[] = (DATA.ways as number[][]).map(([ax, ay, az, bx, by, bz, W = 1.6]) => {
  const L = Math.hypot(bx - ax, bz - az) || 1e-3;
  return {
    ax,
    ay,
    az,
    dx: (bx - ax) / L,
    dz: (bz - az) / L,
    L,
    rise: (by - ay) / L,
    W,
    x0: Math.min(ax, bx) - W,
    x1: Math.max(ax, bx) + W,
    z0: Math.min(az, bz) - W,
    z1: Math.max(az, bz) + W,
  };
});

/** cuts a convex polygon (xyz triplets) where f = 0: [part with f < 0, part with f >= 0] */
function split(p: number[], f: (x: number, y: number, z: number) => number): [number[], number[]] {
  const out: number[] = [],
    inn: number[] = [],
    n = p.length;
  for (let i = 0; i < n; i += 3) {
    const j = (i + 3) % n,
      a = f(p[i], p[i + 1], p[i + 2]),
      b = f(p[j], p[j + 1], p[j + 2]);
    (a < 0 ? out : inn).push(p[i], p[i + 1], p[i + 2]);
    if (a < 0 !== b < 0) {
      const t = a / (a - b),
        x = p[i] + (p[j] - p[i]) * t,
        y = p[i + 1] + (p[j + 1] - p[i + 1]) * t,
        z = p[i + 2] + (p[j + 2] - p[i + 2]) * t;
      out.push(x, y, z);
      inn.push(x, y, z);
    }
  }
  return [out, inn];
}

/** The mesh without what stands in the ways through it, or null when nothing does. `from` names the old triangle of
 *  every new one. */
export function openWays(
  v: Float32Array,
  idx: Uint32Array,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
): { v: Float32Array<ArrayBuffer>; idx: Uint32Array<ArrayBuffer>; from: number[] } | null {
  const near = WAYS.filter(w => w.x1 > x0 && w.x0 < x1 && w.z1 > z0 && w.z0 < z1);
  if (!near.length) return null;
  const V = Array.from(v),
    I: number[] = [],
    from: number[] = [];
  let touched = false;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3,
      first = [v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[c], v[c + 1], v[c + 2]];
    let polys = [first];
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2],
      wx = v[c] - v[a],
      wy = v[c + 1] - v[a + 1],
      wz = v[c + 2] - v[a + 2],
      nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx,
      low = Math.abs(ny) > 0.7 * Math.hypot(nx, ny, nz) ? 0.12 : -0.05; // what lies flat on the road stays
    for (const w of near) {
      if (
        Math.max(first[0], first[3], first[6]) < w.x0 ||
        Math.min(first[0], first[3], first[6]) > w.x1 ||
        Math.max(first[2], first[5], first[8]) < w.z0 ||
        Math.min(first[2], first[5], first[8]) > w.z1
      )
        continue;
      const s = (x: number, z: number) => (x - w.ax) * w.dx + (z - w.az) * w.dz,
        side = (x: number, z: number) => (z - w.az) * w.dx - (x - w.ax) * w.dz,
        up = (x: number, y: number, z: number) => y - w.ay - w.rise * s(x, z);
      const planes: ((x: number, y: number, z: number) => number)[] = [
        (x, _y, z) => s(x, z) + 0.4,
        (x, _y, z) =>
          w.L +
          0.4 -
          s(x, z) /* the pieces overlap: where the lane bends, a sliver left between two of them stops a car dead */,
        (x, _y, z) => w.W + side(x, z),
        (x, _y, z) => w.W - side(x, z),
        (x, y, z) => up(x, y, z) - low,
        (x, y, z) => HIGH - up(x, y, z),
      ];
      const next: number[][] = [];
      for (const p of polys) {
        let inn = p;
        const rest: number[][] = [];
        for (const f of planes) {
          const [o, i] = split(inn, f);
          if (o.length > 6) rest.push(o);
          inn = i;
          if (inn.length < 9) break;
        }
        if (inn.length < 9) next.push(p);
        else {
          next.push(...rest);
          touched = true;
        }
      }
      polys = next;
    }
    if (polys.length === 1 && polys[0] === first) {
      I.push(idx[t], idx[t + 1], idx[t + 2]);
      from.push(t / 3);
    } else
      for (const p of polys) {
        const k = V.length / 3;
        V.push(...p);
        for (let q = 2; q < p.length / 3; q++) {
          I.push(k, k + q - 1, k + q);
          from.push(t / 3);
        }
      }
  }
  return touched ? { v: new Float32Array(V), idx: new Uint32Array(I), from } : null;
}
