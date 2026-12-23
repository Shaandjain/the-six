/** Ambient occlusion per vertex, ray-cast on the nominal size of a piece. What can shade a vertex: geometry that is
 *  always there, its own option group, the wall behind and the ground below. */
import type { Geo } from './geo.ts';
import type { Model } from './house.ts';
import { range } from './geo.ts';

interface Node {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  l: Node | null;
  r: Node | null;
  tris: number[];
}

/** cosine-weighted directions around +z, the same for every vertex so that flat faces stay free of noise */
const RAYS = range(40).map(i => {
  const u = (i + 0.5) / 40,
    a = i * 2.399963,
    s = Math.sqrt(u);
  return [Math.cos(a) * s, Math.sin(a) * s, Math.sqrt(1 - u)];
});

export function bake(g: Geo, m: Model) {
  const nt = g.I.length / 3,
    n = g.W.length,
    P = g.P,
    T = new Float32Array(nt * 9),
    group = (i: number) => (g.W[i] >>> 22) & 15;
  // copies beyond the nominal count lie outside the piece: they borrow the place of an inner copy
  const at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const w = g.W[i],
      rep = (w >>> 13) & 7,
      k = (w >>> 16) & 63;
    for (let a = 0; a < 3; a++)
      at[i * 3 + a] =
        rep & (1 << a) && k >= g.n ? (((k % g.n) + g.S[i * 3 + a]) / g.n) * g.size[a] + g.O[i * 3 + a] : P[i * 3 + a];
  }
  for (let t = 0; t < nt; t++)
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) T[t * 9 + c * 3 + a] = P[g.I[t * 3 + c] * 3 + a];
  const own = (t: number) => {
    const i = g.I[t * 3],
      w = g.W[i];
    return !((w >>> 13) & 7 && ((w >>> 16) & 63) >= g.n);
  };
  const trees = new Map<number, Node | null>();
  const tree = (grp: number) => {
    let q = trees.get(grp);
    if (q === undefined) {
      q = make(
        range(nt).filter(t => own(t) && (group(g.I[t * 3]) === 0 || group(g.I[t * 3]) === grp)),
        T,
      );
      trees.set(grp, q);
    }
    return q;
  };
  const reach = m.reach ?? 0.7,
    seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    if (((g.W[i] >>> 26) & 31) === 1) continue; // lamps
    const nx = g.N[i * 3],
      ny = g.N[i * 3 + 1],
      nz = g.N[i * 3 + 2],
      px = at[i * 3],
      py = at[i * 3 + 1],
      pz = at[i * 3 + 2],
      key = [group(i), px, py, pz, nx, ny, nz].map(x => x.toFixed(3)).join();
    const old = seen.get(key);
    if (old !== undefined) {
      g.ao[i] = old;
      continue;
    }
    const s = Math.abs(nz) > 0.7 ? [1, 0, 0] : [0, 0, 1],
      tx = [ny * s[2] - nz * s[1], nz * s[0] - nx * s[2], nx * s[1] - ny * s[0]],
      l = Math.hypot(tx[0], tx[1], tx[2]) || 1,
      t0 = tx.map(x => x / l),
      b0 = [ny * t0[2] - nz * t0[1], nz * t0[0] - nx * t0[2], nx * t0[1] - ny * t0[0]],
      root = tree(group(i)),
      o = [px + nx * 0.006, py + ny * 0.006, pz + nz * 0.006];
    let occ = 0;
    for (const [a, b, c] of RAYS) {
      const dx = t0[0] * a + b0[0] * b + nx * c,
        dy = t0[1] * a + b0[1] * b + ny * c,
        dz = t0[2] * a + b0[2] * b + nz * c;
      let d = reach;
      if (m.wall && dz < -1e-3 && o[2] > -0.02) d = Math.min(d, Math.max(0, o[2]) / -dz);
      if (m.ground && dy < -1e-3 && o[1] > -0.02) d = Math.min(d, Math.max(0, o[1]) / -dy);
      d = root ? hit(root, T, g.cut, o, [dx, dy, dz], d) : d;
      const q = d / reach;
      occ += 1 - q * q;
    }
    const ao = Math.max(0.12, 1 - (occ / RAYS.length) * 0.92);
    seen.set(key, ao);
    g.ao[i] = ao;
  }
}

function make(t: number[], T: Float32Array): Node | null {
  if (!t.length) return null;
  const b = { x0: 1e9, y0: 1e9, z0: 1e9, x1: -1e9, y1: -1e9, z1: -1e9 };
  for (const i of t)
    for (let c = 0; c < 9; c += 3) {
      const x = T[i * 9 + c],
        y = T[i * 9 + c + 1],
        z = T[i * 9 + c + 2];
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.z0 = Math.min(b.z0, z);
      b.x1 = Math.max(b.x1, x);
      b.y1 = Math.max(b.y1, y);
      b.z1 = Math.max(b.z1, z);
    }
  if (t.length <= 6) return { ...b, l: null, r: null, tris: t };
  const e = [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0],
    a = e.indexOf(Math.max(...e)),
    mid = (i: number) => T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a],
    s = [...t].sort((p, q) => mid(p) - mid(q)),
    h = s.length >> 1;
  return { ...b, l: make(s.slice(0, h), T), r: make(s.slice(h), T), tris: [] };
}

/** nearest hit closer than max; cut-out sheets count as half open */
function hit(root: Node, T: Float32Array, cut: number[], o: number[], d: number[], max: number): number {
  const ix = 1 / (d[0] || 1e-9),
    iy = 1 / (d[1] || 1e-9),
    iz = 1 / (d[2] || 1e-9),
    stack = [root];
  let best = max;
  while (stack.length) {
    const n = stack.pop()!,
      a = (n.x0 - o[0]) * ix,
      b = (n.x1 - o[0]) * ix,
      c = (n.y0 - o[1]) * iy,
      e = (n.y1 - o[1]) * iy,
      f = (n.z0 - o[2]) * iz,
      h = (n.z1 - o[2]) * iz;
    if (
      Math.max(Math.min(a, b), Math.min(c, e), Math.min(f, h), 0) >
      Math.min(Math.max(a, b), Math.max(c, e), Math.max(f, h), best)
    )
      continue;
    if (n.l) {
      stack.push(n.l, n.r!);
      continue;
    }
    for (const t of n.tris) {
      const k = t * 9,
        ex = T[k + 3] - T[k],
        ey = T[k + 4] - T[k + 1],
        ez = T[k + 5] - T[k + 2],
        fx = T[k + 6] - T[k],
        fy = T[k + 7] - T[k + 1],
        fz = T[k + 8] - T[k + 2],
        px = d[1] * fz - d[2] * fy,
        py = d[2] * fx - d[0] * fz,
        pz = d[0] * fy - d[1] * fx,
        det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-12) continue;
      const q = 1 / det,
        sx = o[0] - T[k],
        sy = o[1] - T[k + 1],
        sz = o[2] - T[k + 2],
        u = (sx * px + sy * py + sz * pz) * q;
      if (u < 0 || u > 1) continue;
      const rx = sy * ez - sz * ey,
        ry = sz * ex - sx * ez,
        rz = sx * ey - sy * ex,
        v = (d[0] * rx + d[1] * ry + d[2] * rz) * q;
      if (v < 0 || u + v > 1) continue;
      const w = (fx * rx + fy * ry + fz * rz) * q;
      if (w > 1e-4 && w < best) best = cut[t] ? (w + best) / 2 : w;
    }
  }
  return best;
}
