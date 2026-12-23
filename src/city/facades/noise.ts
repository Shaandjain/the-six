/** Small tiling noise texture for weathering and glass. Tiny, mipped, so it never shimmers.
 *  r soft clouds, g vertical streaks, b fine grain, a patches with harder edges. */
import { hash01, hashU32 } from '../../core/rng';
import { genMips, mipCount, TU } from '../../gpu/textures';

const N = 256;

function layer(cx: number, cy: number, oct: number, gain: number, seed: number): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < oct; o++, amp *= gain, cx *= 2, cy *= 2) {
    const g = Float32Array.from({ length: cx * cy }, (_, i) => hash01(seed + o * 131, i));
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * cy,
        y0 = Math.floor(fy),
        ty = fy - y0,
        v = ty * ty * (3 - 2 * ty),
        r0 = (y0 % cy) * cx,
        r1 = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cx,
          x0 = Math.floor(fx),
          tx = fx - x0,
          u = tx * tx * (3 - 2 * tx),
          a = x0 % cx,
          b = (x0 + 1) % cx,
          p = g[r0 + a],
          q = g[r1 + a];
        out[y * N + x] += amp * ((p + (g[r0 + b] - p) * u) * (1 - v) + (q + (g[r1 + b] - q) * u) * v);
      }
    }
  }
  // spread to the full range: rank-free contrast stretch on mean and deviation keeps the average at one half
  let m = 0,
    s = 0;
  for (const v of out) m += v;
  m /= out.length;
  for (const v of out) s += (v - m) ** 2;
  s = Math.sqrt(s / out.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, 0.5 + ((out[i] - m) / s) * 0.21));
  return out;
}

export function bakeNoise(d: GPUDevice): GPUTextureView {
  const r = layer(4, 4, 5, 0.55, 1),
    g = layer(48, 2, 3, 0.6, 2),
    b = layer(64, 64, 2, 0.8, 3),
    a = layer(7, 7, 4, 0.5, 4),
    px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    px[i * 4] = r[i] * 255;
    px[i * 4 + 1] = g[i] * 255;
    px[i * 4 + 2] = (b[i] * 0.7 + (hashU32(i) / 4294967296) * 0.3) * 255;
    px[i * 4 + 3] = a[i] * 255;
  }
  const t = d.createTexture({
    label: 'facadeNoise',
    size: [N, N],
    format: 'rgba8unorm',
    mipLevelCount: mipCount(N, N),
    usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
  });
  d.queue.writeTexture({ texture: t }, px, { bytesPerRow: N * 4 }, [N, N]);
  genMips(d, t);
  return t.createView();
}
