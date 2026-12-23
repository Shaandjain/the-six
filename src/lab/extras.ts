import { params } from './harness';
import type { Renderer } from '../render/renderer';

/** ?with=sky,gi,reflections,post adds those render modules to a lab page, if they exist yet. */
const FILES = import.meta.glob([
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
]) as Record<string, () => Promise<any>>;

export async function extras(r: Renderer) {
  for (const k of (params.get('with') ?? '').split(',').filter(Boolean)) {
    const f = FILES[`../${k}/index.ts`];
    if (f) await (await f())['install' + k[0].toUpperCase() + k.slice(1)](r);
  }
  Object.assign(window, {
    gbufferCost: () => gbufferCost(r),
    shimmer: (step?: number, y?: number) => shimmer(r, step, y),
  });
}

/** GPU milliseconds of the G-buffer pass alone: ten of them in one submission, quickest and median of 60 tries (other
 *  programs share the GPU).
 *  node tools/shot.mjs "lab/ground.html?view=drive" x.png --size 1360x880 --perf --eval "gbufferCost()" */
export async function gbufferCost(r: Renderer) {
  const p = r.pass('gbuffer')!,
    q = r.gpu.queue,
    t: number[] = [];
  for (let i = 0; i < 60; i++) {
    (r as any).viewN = 0;
    const e = r.gpu.device.createCommandEncoder();
    for (let k = 0; k < 10; k++) p.record!(e, r, { ts: () => ({}) } as any);
    const t0 = performance.now();
    q.submit([e.finish()]);
    await q.onSubmittedWorkDone();
    t.push((performance.now() - t0) / 10);
  }
  t.sort((a, b) => a - b);
  return { best: +t[0].toFixed(3), median: +t[30].toFixed(3) };
}

/** Drives forward `step` metres per frame and follows points of the road (the plane at height y) through 16 frames. A
 *  pixel that shimmers jumps back and forth, so the measure is the second difference of its brightness in 8-bit steps;
 *  mean and 99th percentile by distance. Paints the map over the page (white = 32 steps).
 *  node tools/shot.mjs "lab/ground.html?view=chase&with=sky,gi,post" x.png --eval "shimmer()" */
export async function shimmer(r: Renderer, step = 0.28, y = -0.08) {
  const cam = r.camera,
    w = r.outW,
    h = r.outH,
    N = 16,
    cv = Object.assign(document.createElement('canvas'), { width: w, height: h }),
    g = cv.getContext('2d', { willReadFrequently: true })!,
    p0 = [...cam.pos],
    f = [...cam.fwd],
    q = Math.hypot(f[0], f[2]),
    F = [f[0] / q, f[2] / q];
  const t0 = [...cam.target],
    T = Math.tan(cam.fovY / 2),
    up = f[1],
    gw = w >> 1,
    y0 = Math.ceil(h * 0.45),
    gh = (h - y0) >> 1,
    at = new Float32Array(gw * gh),
    seq: Float32Array[] = [];
  for (let k = -20; k < N; k++) {
    const d = (k + 20) * step;
    cam.pos = [p0[0] + F[0] * d, p0[1], p0[2] + F[1] * d];
    cam.target = [t0[0] + F[0] * d, t0[1], t0[2] + F[1] * d];
    r.render(1 / 60);
    if (k < 0) {
      await r.gpu.queue.onSubmittedWorkDone();
      continue;
    }
    g.drawImage(r.gpu.ctx.canvas as HTMLCanvasElement, 0, 0);
    const px = g.getImageData(0, 0, w, h).data,
      out = new Float32Array(gw * gh);
    seq.push(out);
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        // the road point under pixel (i, j) of the first frame, seen from this one
        const sx = ((((i * 2 + 0.5) / w) * 2 - 1) * T * w) / h,
          sy = (1 - ((y0 + j * 2 + 0.5) / h) * 2) * T,
          dy = up + sy * q,
          a = q - sy * up;
        if (dy >= -1e-3) {
          out[j * gw + i] = -1;
          continue;
        }
        const s = (y - p0[1]) / dy,
          X = a * s - k * step,
          Y = y - p0[1],
          Z = sx * s,
          z = X * q + Y * up,
          u = (((Z / z / T / w) * h + 1) * w) / 2 - 0.5,
          v = ((1 - (Y * q - X * up) / z / T) * h) / 2 - 0.5;
        at[j * gw + i] = a * s;
        if (z < 0.5 || u < 0 || v < 0 || u >= w - 1 || v >= h - 1) {
          out[j * gw + i] = -1;
          continue;
        }
        const iu = u | 0,
          iv = v | 0,
          fu = u - iu,
          fv = v - iv,
          L = (o: number) => px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11,
          o = (iv * w + iu) * 4;
        out[j * gw + i] =
          (L(o) * (1 - fu) + L(o + 4) * fu) * (1 - fv) + (L(o + w * 4) * (1 - fu) + L(o + w * 4 + 4) * fu) * fv;
      }
  }
  const img = g.createImageData(gw, gh),
    bins = [4, 8, 16, 32, 64, 1e9],
    val: number[][] = bins.map(() => []);
  for (let i = 0; i < gw * gh; i++) {
    let e = 0,
      n = 0;
    for (let k = 1; k < N - 1; k++) {
      const a = seq[k - 1][i],
        b = seq[k][i],
        c = seq[k + 1][i];
      if (a < 0 || b < 0 || c < 0) continue;
      e += Math.abs(a - 2 * b + c) / 2;
      n++;
    }
    if (n < 6) continue;
    e /= n;
    val[bins.findIndex(b => at[i] < b)].push(e);
    img.data.set([e * 8, e * 8, e * 8, 255], i * 4);
  }
  cv.width = gw;
  cv.height = gh;
  g.putImageData(img, 0, 0);
  cv.style.cssText = 'position:fixed;left:0;bottom:0;width:100vw';
  document.body.append(cv);
  return Object.fromEntries(
    val.map((v, k) => {
      v.sort((a, b) => a - b);
      return [
        `<${bins[k] > 1e6 ? 'far' : bins[k] + ' m'}`,
        v.length ? [+(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), +v[(v.length * 0.99) | 0].toFixed(1)] : [],
      ];
    }),
  );
}
