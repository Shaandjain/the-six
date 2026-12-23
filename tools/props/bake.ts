/** Vertex ambient occlusion and grime by ray casting. Runs in worker threads (see build.ts); a plain BVH in typed
 *  arrays keeps it at about 1 M rays/s per core. */
import { parentPort } from 'node:worker_threads';

export interface BakeJob {
  P: Float32Array;
  N: Float32Array;
  I: Uint32Array;
  S: Uint8Array;
  M: Uint32Array;
  rays: number;
  reach: number;
}

export function bake({ P, N, I, S, M, rays, reach }: BakeJob): Uint8Array {
  const nt = I.length / 3,
    nv = P.length / 3,
    cen = new Float32Array(nt * 3),
    order = new Uint32Array(nt).map((_, i) => i);
  const lo = new Float32Array(nt * 3),
    hi = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = P[I[t * 3] * 3 + k],
        b = P[I[t * 3 + 1] * 3 + k],
        c = P[I[t * 3 + 2] * 3 + k];
      lo[t * 3 + k] = Math.min(a, b, c);
      hi[t * 3 + k] = Math.max(a, b, c);
      cen[t * 3 + k] = (a + b + c) / 3;
    }
  const box: number[] = [],
    child: number[] = [],
    cnt: number[] = []; // child: left index (right = left + 1) or first triangle
  const build = (n: number, a: number, b: number) => {
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++)
      for (let k = 0; k < 3; k++) {
        const t = order[i] * 3 + k;
        if (lo[t] < mn[k]) mn[k] = lo[t];
        if (hi[t] > mx[k]) mx[k] = hi[t];
      }
    for (let k = 0; k < 3; k++) {
      box[n * 6 + k] = mn[k];
      box[n * 6 + 3 + k] = mx[k];
    }
    if (b - a <= 4) {
      child[n] = a;
      cnt[n] = b - a;
      return;
    }
    const e = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]],
      ax = e[0] > e[1] && e[0] > e[2] ? 0 : e[1] > e[2] ? 1 : 2;
    order.subarray(a, b).sort((x, y) => cen[x * 3 + ax] - cen[y * 3 + ax]);
    const m = (a + b) >> 1,
      l = cnt.length;
    cnt.push(0, 0);
    child[n] = l;
    cnt[n] = 0;
    build(l, a, m);
    build(l + 1, m, b);
  };
  cnt.push(0);
  if (nt) build(0, 0, nt);
  const B = new Float32Array(box),
    C = new Uint32Array(child),
    K = new Uint32Array(cnt),
    st = new Int32Array(64),
    G = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) G[t] = M[I[t * 3]] >>> 24;
  let hitT = 0,
    hitBack = false;
  const cast = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    far: number,
    grp: number,
    rnd: number,
  ) => {
    let sp = 0,
      best = far,
      back = false;
    st[sp++] = 0;
    const ix = 1 / dx,
      iy = 1 / dy,
      iz = 1 / dz;
    while (sp) {
      const n = st[--sp],
        o = n * 6;
      const x0 = (B[o] - ox) * ix,
        x1 = (B[o + 3] - ox) * ix,
        y0 = (B[o + 1] - oy) * iy,
        y1 = (B[o + 4] - oy) * iy,
        z0 = (B[o + 2] - oz) * iz,
        z1 = (B[o + 5] - oz) * iz;
      const a = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
        b = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
      if (b < Math.max(a, 0) || a > best) continue;
      if (!K[n]) {
        st[sp++] = C[n];
        st[sp++] = C[n] + 1;
        continue;
      }
      for (let i = C[n]; i < C[n] + K[n]; i++) {
        const t = order[i],
          g = G[t];
        if (S[t] === 2) continue;
        if (g) {
          if (grp && ((g ^ grp) & 0x70) === 0 && (g & grp & 15) === 0) continue;
          if (!grp) {
            const m = g & 15;
            if (((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + (m >> 3)) / 4 < rnd) continue;
          }
        }
        const a3 = I[t * 3] * 3,
          b3 = I[t * 3 + 1] * 3,
          c3 = I[t * 3 + 2] * 3,
          e1x = P[b3] - P[a3],
          e1y = P[b3 + 1] - P[a3 + 1],
          e1z = P[b3 + 2] - P[a3 + 2],
          e2x = P[c3] - P[a3],
          e2y = P[c3 + 1] - P[a3 + 1],
          e2z = P[c3 + 2] - P[a3 + 2];
        const px = dy * e2z - dz * e2y,
          py = dz * e2x - dx * e2z,
          pz = dx * e2y - dy * e2x,
          det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const inv = 1 / det,
          tx = ox - P[a3],
          ty = oy - P[a3 + 1],
          tz = oz - P[a3 + 2],
          u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y,
          qy = tz * e1x - tx * e1z,
          qz = tx * e1y - ty * e1x,
          v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d > 1e-5 && d < best) {
          best = d;
          back = det < 0 && !S[t];
        }
      }
    }
    hitT = best;
    hitBack = back;
    return best < far;
  };
  // cosine-distributed directions around +Z, golden-spiral so 48 rays are even
  const dirs = Array.from({ length: rays }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / rays),
      a = i * 2.39996323;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
  const ao = new Float32Array(nv),
    bad = new Uint8Array(nv),
    eps = Math.min(0.004, reach * 0.006);
  let rs = 1;
  const cache = new Map<string, number>();
  for (let v = 0; v < nv; v++) {
    const nx = N[v * 3],
      ny = N[v * 3 + 1],
      nz = N[v * 3 + 2],
      ox = P[v * 3] + nx * eps,
      oy = P[v * 3 + 1] + ny * eps,
      oz = P[v * 3 + 2] + nz * eps,
      g = M[v] >>> 24,
      key = `${(ox * 2e3) | 0},${(oy * 2e3) | 0},${(oz * 2e3) | 0},${(nx * 20) | 0},${(ny * 20) | 0},${(nz * 20) | 0},${g}`,
      c = cache.get(key);
    if (c !== undefined) {
      ao[v] = ao[c];
      bad[v] = bad[c];
      continue;
    }
    cache.set(key, v);
    const s = nz >= 0 ? 1 : -1,
      a = -1 / (s + nz),
      b = nx * ny * a,
      ux = 1 + s * nx * nx * a,
      uy = s * b,
      uz = -s * nx,
      wx = b,
      wy = s + ny * ny * a,
      wz = -ny;
    let occ = 0,
      back = 0;
    rs = (Math.imul(rs, 1664525) + 1013904223 + v) | 0;
    const rot = ((rs >>> 8) / 16777216) * 6.2831853,
      cr = Math.cos(rot),
      sr = Math.sin(rot);
    for (let i = 0; i < rays; i++) {
      const q = dirs[i],
        x = q[0] * cr - q[1] * sr,
        y = q[0] * sr + q[1] * cr,
        dx = ux * x + wx * y + nx * q[2],
        dy = uy * x + wy * y + ny * q[2],
        dz = uz * x + wz * y + nz * q[2];
      if (cast(ox, oy, oz, dx || 1e-9, dy || 1e-9, dz || 1e-9, reach, g, (i * 0.61803 + 0.31) % 1)) {
        if (hitBack) back++;
        const k = 1 - hitT / reach;
        occ += k * (2 - k) * 0.94;
      }
      // the ground, partly bright: only a contact darkening, GI does the rest
      else if (dy < 0 && oy / -dy < 0.35) {
        const k = 1 - oy / -dy / 0.35;
        occ += 0.45 * k;
      }
    }
    ao[v] = 1 - occ / rays;
    bad[v] = back > rays * 0.3 ? 1 : 0;
  }
  // vertices buried inside another solid take the value of their nearest visible neighbours, otherwise joints bleed
  // black
  for (let it = 0; it < 6; it++) {
    let left = 0;
    const s = new Float32Array(nv),
      w = new Float32Array(nv);
    for (let i = 0; i < I.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[i + k],
          b = I[i + ((k + 1) % 3)];
        for (const [p, q] of [
          [a, b],
          [b, a],
        ])
          if (bad[p] && !bad[q]) {
            s[p] += ao[q];
            w[p]++;
          }
      }
    for (let v = 0; v < nv; v++)
      if (bad[v]) {
        if (w[v]) {
          ao[v] = (s[v] / w[v]) * 0.72;
          bad[v] = 2;
        } else left++;
      }
    for (let v = 0; v < nv; v++) if (bad[v] === 2) bad[v] = 0;
    if (!left) break;
  }
  const out = new Uint8Array(nv * 2);
  for (let v = 0; v < nv; v++) {
    const a = bad[v] ? 0.6 : Math.max(0.06, Math.min(1, ao[v])),
      y = P[v * 3 + 1],
      up = N[v * 3 + 1];
    out[v * 2] = Math.round(Math.pow(a, 0.85) * 255);
    out[v * 2 + 1] = Math.round(
      255 *
        Math.min(
          1,
          Math.max(
            0,
            (1 - a) * 0.9 + Math.exp(-Math.max(0, y) / 0.22) * 0.6 + Math.max(0, up) * 0.12 + Math.max(0, -up) * 0.05,
          ),
        ),
    );
  }
  return out;
}

parentPort?.on('message', (job: BakeJob) => {
  const r = bake(job);
  parentPort!.postMessage(r, [r.buffer as ArrayBuffer]);
});
