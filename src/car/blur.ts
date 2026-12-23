/** What the eye makes of a turning wheel. The spokes are told apart from everything that is alike all round (hub,
 *  barrel, lip) and get a slot of their own; a ring with their mean depth and density is added. The surface dissolves
 *  the one into the other with speed. Works on any wheel mesh, axle along x, outer face at +x. */
import { packOct, toHalf } from '../core/math';

const ANG = 72,
  RAY = 360,
  D = 0.004,
  NR = 90,
  NX = 140,
  X0 = -0.28;

export function dissolve(
  v: Uint32Array,
  ix: Uint32Array,
  wheel: number,
  spoke: number,
  ring: number,
): { v: Uint32Array<ArrayBuffer>; ix: Uint32Array<ArrayBuffer> } | null {
  const f = new Float32Array(v.buffer, v.byteOffset, v.length),
    tris: number[] = [];
  for (let t = 0; t < ix.length; t += 3) if (v[ix[t] * 8 + 7] === wheel) tris.push(t);
  // points on every rim triangle, no further apart than a cell
  const each = (cb: (r: number, a: number, x: number, t: number) => void) => {
    for (const t of tris) {
      const a = ix[t] * 8,
        b = ix[t + 1] * 8,
        c = ix[t + 2] * 8,
        L = Math.max(
          Math.hypot(f[a] - f[b], f[a + 1] - f[b + 1], f[a + 2] - f[b + 2]),
          Math.hypot(f[a] - f[c], f[a + 1] - f[c + 1], f[a + 2] - f[c + 2]),
          Math.hypot(f[c] - f[b], f[c + 1] - f[b + 1], f[c + 2] - f[b + 2]),
        ),
        n = Math.max(1, Math.ceil(L / (D * 0.6)));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const p = i / n,
            q = j / n,
            w = 1 - p - q,
            x = f[a] * w + f[b] * p + f[c] * q,
            y = f[a + 1] * w + f[b + 1] * p + f[c + 1] * q,
            z = f[a + 2] * w + f[b + 2] * p + f[c + 2] * q;
          cb(Math.hypot(y, z), (Math.atan2(z, y) / (2 * Math.PI) + 1) % 1, x, t);
        }
    }
  };
  const hit = new Uint8Array(NR * NX * ANG),
    cell = (r: number, x: number) =>
      Math.min(NR - 1, Math.floor(r / D)) * NX + Math.max(0, Math.min(NX - 1, Math.floor((x - X0) / D)));
  each((r, a, x) => {
    hit[cell(r, x) * ANG + Math.min(ANG - 1, Math.floor(a * ANG))] = 1;
  });
  const round = new Uint8Array(NR * NX);
  for (let i = 1; i < NR - 1; i++)
    for (let k = 1; k < NX - 1; k++) {
      let n = 0;
      for (let a = 0; a < ANG; a++) {
        let h = 0;
        for (let di = -1; di < 2 && !h; di++)
          for (let dk = -1; dk < 2 && !h; dk++) h = hit[((i + di) * NX + k + dk) * ANG + a];
        n += h;
      }
      round[i * NX + k] = n > ANG * 0.9 ? 1 : 0;
    }
  // density, depth and occlusion of the spokes over the radius, seen from outside
  const front = new Float32Array(NR * RAY).fill(-9),
    ao = new Float32Array(NR),
    na = new Float32Array(NR);
  each((r, a, x, t) => {
    if (round[cell(r, x)]) return;
    const i = Math.min(NR - 1, Math.floor(r / D)),
      k = i * RAY + Math.min(RAY - 1, Math.floor(a * RAY));
    if (x > front[k]) front[k] = x;
    ao[i] += v[ix[t] * 8 + 6] >>> 24;
    na[i]++;
  });
  const cover: number[] = [],
    depth: number[] = [];
  for (let i = 0; i < NR; i++) {
    let n = 0,
      s = 0;
    for (let a = 0; a < RAY; a++) {
      const x = front[i * RAY + a];
      if (x > -8) {
        n++;
        s += x;
      }
    }
    cover.push(n / RAY);
    depth.push(n ? s / n : 0);
  }
  let i0 = cover.findIndex(c => c > 0.04),
    i1 = NR - 1;
  while (i1 > 0 && cover[i1] < 0.04) i1--;
  if (i0 < 0 || i1 - i0 < 4) return null;
  for (let i = 0; i < v.length; i += 8)
    if (v[i + 7] === wheel) {
      const r = Math.hypot(f[i + 1], f[i + 2]);
      if (!round[cell(r, f[i])]) v[i + 7] = spoke;
    }
  const N = 56,
    rows = i1 - i0 + 1,
    nv = v.length / 8,
    out = new Uint32Array(v.length + rows * (N + 1) * 8),
    of = new Float32Array(out.buffer),
    ox = new Uint32Array(ix.length + (rows - 1) * N * 6);
  out.set(v);
  ox.set(ix);
  let o = v.length,
    k = ix.length;
  const mean = (a: number[], i: number) => {
    let s = 0,
      n = 0;
    for (let j = Math.max(i0, i - 1); j <= Math.min(i1, i + 1); j++) {
      s += a[j];
      n++;
    }
    return s / n;
  };
  for (let i = i0; i <= i1; i++) {
    const r = (i + 0.5) * D,
      x = mean(depth, i),
      sl = (mean(depth, Math.min(i1, i + 1)) - mean(depth, Math.max(i0, i - 1))) / (2 * D),
      l = Math.hypot(1, sl),
      al = Math.round(na[i] ? ao[i] / na[i] : 255);
    for (let a = 0; a <= N; a++) {
      const t = (a / N) * Math.PI * 2,
        c = Math.cos(t),
        s = Math.sin(t);
      of[o] = x;
      of[o + 1] = r * c;
      of[o + 2] = r * s;
      out[o + 3] = packOct(1 / l, (-sl * c) / l, (-sl * s) / l);
      out[o + 4] = packOct(0, -s, c);
      out[o + 5] = (toHalf(mean(cover, i)) | (toHalf(r) << 16)) >>> 0;
      out[o + 6] = (0xffffff | (al << 24)) >>> 0;
      out[o + 7] = ring;
      o += 8;
    }
  }
  for (let i = 0; i < rows - 1; i++)
    for (let a = 0; a < N; a++) {
      const p = nv + i * (N + 1) + a,
        q = p + N + 1;
      ox.set([p, q, q + 1, p, q + 1, p + 1], k);
      k += 6;
    }
  return { v: out, ix: ox };
}
