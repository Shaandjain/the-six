#!/usr/bin/env node
/** Triangle reduction by quadric edge collapse, used by lod.py. Reads one mesh from stdin, writes one mesh per budget
 *  to stdout; each starts from the result before it. in:  u32 vertices, triangles, budgets | u32 budget.. | f32 xyz.. |
 *  f32 keep.. (0..1, protects a spot in the first budget) | u32 abc.. out: per budget u32 vertices, triangles | f32
 *  xyz.. | u32 abc.. */
import fs from 'node:fs';

const raw = fs.readFileSync(0),
  buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  [n, m, nt] = new Uint32Array(buf, 0, 3),
  want = new Uint32Array(buf, 12, nt);

let at = 12 + nt * 4;
const P = Float64Array.from(new Float32Array(buf, at, n * 3));
at += n * 12;
const keep = new Float32Array(buf, at, n);
at += n * 4;
const T = Int32Array.from(new Uint32Array(buf, at, m * 3));

const alive = new Uint8Array(m).fill(1),
  gone = new Uint8Array(n),
  stamp = new Uint32Array(n),
  Q = new Float64Array(n * 10),
  of = Array.from({ length: n }, () => []);

let left = m;

const plane = (v, a, b, c, d, w) => {
  const o = v * 10;
  Q[o] += w * a * a;
  Q[o + 1] += w * a * b;
  Q[o + 2] += w * a * c;
  Q[o + 3] += w * a * d;
  Q[o + 4] += w * b * b;
  Q[o + 5] += w * b * c;
  Q[o + 6] += w * b * d;
  Q[o + 7] += w * c * c;
  Q[o + 8] += w * c * d;
  Q[o + 9] += w * d * d;
};

const nrm = (a, b, c, o) => {
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  o[0] = uy * vz - uz * vy;
  o[1] = uz * vx - ux * vz;
  o[2] = ux * vy - uy * vx;
  return Math.hypot(o[0], o[1], o[2]);
};

const N = [0, 0, 0],
  M = [0, 0, 0],
  sides = new Map();

for (let t = 0; t < m; t++) {
  const i = T[t * 3],
    j = T[t * 3 + 1],
    k = T[t * 3 + 2],
    l = nrm(i * 3, j * 3, k * 3, N);
  if (i === j || j === k || k === i || l < 1e-14) {
    alive[t] = 0;
    left--;
    continue;
  }
  const a = N[0] / l,
    b = N[1] / l,
    c = N[2] / l,
    d = -(a * P[i * 3] + b * P[i * 3 + 1] + c * P[i * 3 + 2]);
  for (const v of [i, j, k]) {
    plane(v, a, b, c, d, l / 6);
    of[v].push(t);
  }
  for (const [x, y] of [
    [i, j],
    [j, k],
    [k, i],
  ]) {
    const e = x < y ? x * n + y : y * n + x;
    sides.set(e, sides.has(e) ? -1 : t);
  }
}

// an open border holds on with a plane that stands on it
for (const [e, t] of sides)
  if (t >= 0) {
    const x = Math.floor(e / n),
      y = e % n;
    nrm(T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3, N);
    const ex = P[y * 3] - P[x * 3],
      ey = P[y * 3 + 1] - P[x * 3 + 1],
      ez = P[y * 3 + 2] - P[x * 3 + 2];
    let a = N[1] * ez - N[2] * ey,
      b = N[2] * ex - N[0] * ez,
      c = N[0] * ey - N[1] * ex;
    const l = Math.hypot(a, b, c) || 1;
    a /= l;
    b /= l;
    c /= l;
    const d = -(a * P[x * 3] + b * P[x * 3 + 1] + c * P[x * 3 + 2]),
      w = (ex * ex + ey * ey + ez * ez) * 2;
    plane(x, a, b, c, d, w);
    plane(y, a, b, c, d, w);
  }

const q = new Float64Array(10),
  at3 = [0, 0, 0],
  err = (x, y, z) =>
    q[0] * x * x +
    2 * q[1] * x * y +
    2 * q[2] * x * z +
    2 * q[3] * x +
    q[4] * y * y +
    2 * q[5] * y * z +
    2 * q[6] * y +
    q[7] * z * z +
    2 * q[8] * z +
    q[9];

/** best place for the merged vertex and what it costs */
function cost(i, j, guard) {
  for (let k = 0; k < 10; k++) q[k] = Q[i * 10 + k] + Q[j * 10 + k];
  const a = i * 3,
    b = j * 3,
    mx = (P[a] + P[b]) / 2,
    my = (P[a + 1] + P[b + 1]) / 2,
    mz = (P[a + 2] + P[b + 2]) / 2,
    L2 = (P[a] - P[b]) ** 2 + (P[a + 1] - P[b + 1]) ** 2 + (P[a + 2] - P[b + 2]) ** 2;
  const c0 = q[4] * q[7] - q[5] * q[5],
    c1 = q[2] * q[5] - q[1] * q[7],
    c2 = q[1] * q[5] - q[2] * q[4],
    D = q[0] * c0 + q[1] * c1 + q[2] * c2,
    tr = q[0] + q[4] + q[7];
  let x = mx,
    y = my,
    z = mz,
    best = Infinity;
  if (Math.abs(D) > 1e-7 * tr * tr * tr) {
    const c4 = q[0] * q[7] - q[2] * q[2],
      c5 = q[1] * q[2] - q[0] * q[5],
      c8 = q[0] * q[4] - q[1] * q[1],
      X = -(c0 * q[3] + c1 * q[6] + c2 * q[8]) / D,
      Y = -(c1 * q[3] + c4 * q[6] + c5 * q[8]) / D,
      Z = -(c2 * q[3] + c5 * q[6] + c8 * q[8]) / D;
    if ((X - mx) ** 2 + (Y - my) ** 2 + (Z - mz) ** 2 < L2 * 1.5) {
      x = X;
      y = Y;
      z = Z;
      best = err(X, Y, Z);
    }
  }
  if (best === Infinity)
    for (const [X, Y, Z] of [
      [mx, my, mz],
      [P[a], P[a + 1], P[a + 2]],
      [P[b], P[b + 1], P[b + 2]],
    ]) {
      const e = err(X, Y, Z);
      if (e < best) {
        best = e;
        x = X;
        y = Y;
        z = Z;
      }
    }
  at3[0] = x;
  at3[1] = y;
  at3[2] = z;
  const k = guard ? Math.max(keep[i], keep[j]) : 0;
  return (Math.max(0, best) + 1e-3 * L2 * tr * 2e-2 + 1e-14) * (1 + 30 * k * k);
}

// ---- heap of candidate edges; stale entries are skipped by their stamps
let H = [],
  hc = new Float64Array(0),
  size = 0,
  ha,
  hb,
  hs;

const grow = k => {
  const up = (A, C) => {
    const r = new C(k);
    if (A) r.set(A.subarray(0, size));
    return r;
  };
  hc = up(size ? hc : null, Float64Array);
  ha = up(size ? ha : null, Int32Array);
  hb = up(size ? hb : null, Int32Array);
  hs = up(size ? hs : null, Uint32Array);
};

const swap = (i, j) => {
  let t = hc[i];
  hc[i] = hc[j];
  hc[j] = t;
  t = ha[i];
  ha[i] = ha[j];
  ha[j] = t;
  t = hb[i];
  hb[i] = hb[j];
  hb[j] = t;
  t = hs[i];
  hs[i] = hs[j];
  hs[j] = t;
};

const push = (c, a, b) => {
  if (size === hc.length) grow(Math.max(1024, size * 2));
  let i = size++;
  hc[i] = c;
  ha[i] = a;
  hb[i] = b;
  hs[i] = stamp[a] + stamp[b];
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hc[p] <= hc[i]) break;
    swap(i, p);
    i = p;
  }
};

const pop = () => {
  swap(0, --size);
  let i = 0;
  for (;;) {
    let l = 2 * i + 1;
    if (l >= size) break;
    if (l + 1 < size && hc[l + 1] < hc[l]) l++;
    if (hc[i] <= hc[l]) break;
    swap(i, l);
    i = l;
  }
};

const ring = v => {
  const s = new Set();
  for (const t of of[v])
    if (alive[t])
      for (let k = 0; k < 3; k++) {
        const w = T[t * 3 + k];
        if (w !== v) s.add(w);
      }
  return s;
};

function flips(v, other, lim) {
  for (const t of of[v]) {
    if (!alive[t]) continue;
    const a = T[t * 3],
      b = T[t * 3 + 1],
      c = T[t * 3 + 2];
    if (a === other || b === other || c === other) continue;
    const l0 = nrm(a * 3, b * 3, c * 3, N),
      o = v * 3,
      sx = P[o],
      sy = P[o + 1],
      sz = P[o + 2];
    P[o] = at3[0];
    P[o + 1] = at3[1];
    P[o + 2] = at3[2];
    const l1 = nrm(a * 3, b * 3, c * 3, M);
    P[o] = sx;
    P[o + 1] = sy;
    P[o + 2] = sz;
    if (l1 < 1e-13 || N[0] * M[0] + N[1] * M[1] + N[2] * M[2] < lim * l0 * l1) return true;
  }
  return false;
}

const out = [];

for (let b = 0; b < nt; b++) {
  const guard = b === 0;
  for (let pass = 0; pass < 3 && left > want[b]; pass++) {
    // strict first; the second and third time around non-manifold spots and loose bits may close
    size = 0;
    const seen = new Set();
    for (let t = 0; t < m; t++)
      if (alive[t])
        for (let k = 0; k < 3; k++) {
          const i = T[t * 3 + k],
            j = T[t * 3 + ((k + 1) % 3)],
            e = i < j ? i * n + j : j * n + i;
          if (!seen.has(e)) {
            seen.add(e);
            push(cost(i, j, guard), i, j);
          }
        }
    while (size && left > want[b]) {
      const i = ha[0],
        j = hb[0],
        s = hs[0];
      pop();
      if (gone[i] || gone[j] || stamp[i] + stamp[j] !== s) continue;
      const ri = ring(i),
        rj = ring(j);
      if (!ri.has(j)) continue;
      if (pass === 0) {
        let common = 0,
          tri = 0;
        for (const v of ri) if (rj.has(v)) common++;
        for (const t of of[i]) if (alive[t] && (T[t * 3] === j || T[t * 3 + 1] === j || T[t * 3 + 2] === j)) tri++;
        if (common !== tri || tri > 2) continue;
      }
      cost(i, j, guard);
      if (flips(i, j, pass < 2 ? 0.25 : -0.2) || flips(j, i, pass < 2 ? 0.25 : -0.2)) continue;
      P[i * 3] = at3[0];
      P[i * 3 + 1] = at3[1];
      P[i * 3 + 2] = at3[2];
      for (let k = 0; k < 10; k++) Q[i * 10 + k] += Q[j * 10 + k];
      keep[i] = Math.max(keep[i], keep[j]);
      gone[j] = 1;
      stamp[i]++;
      for (const t of of[j]) {
        if (!alive[t]) continue;
        const o = t * 3;
        if (T[o] === i || T[o + 1] === i || T[o + 2] === i) {
          alive[t] = 0;
          left--;
          continue;
        }
        for (let k = 0; k < 3; k++) if (T[o + k] === j) T[o + k] = i;
        of[i].push(t);
      }
      of[i] = of[i].filter(t => alive[t]);
      of[j] = [];
      for (const v of ring(i)) push(cost(i, v, guard), i, v);
    }
  }
  const map = new Int32Array(n).fill(-1),
    v = [],
    tr = [];
  for (let t = 0; t < m; t++)
    if (alive[t])
      for (let k = 0; k < 3; k++) {
        const i = T[t * 3 + k];
        if (map[i] < 0) {
          map[i] = v.length / 3;
          v.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        }
        tr.push(map[i]);
      }
  out.push(
    Buffer.from(Uint32Array.of(v.length / 3, tr.length / 3).buffer),
    Buffer.from(Float32Array.from(v).buffer),
    Buffer.from(Uint32Array.from(tr).buffer),
  );
}

fs.writeSync(1, Buffer.concat(out));
