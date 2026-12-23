import { TOGGLE } from '../../render/frame';
import type { Renderer } from '../../render/renderer';
import type { GiApi } from '../index';
import { readback } from './measure';

const luma = (a: Float32Array, i: number) => a[i] * 0.2126 + a[i + 1] * 0.7152 + a[i + 2] * 0.0722;
/** draws one frame of the page under test, dt = seconds that pass for the cars */
export type Draw = (dt?: number) => void;

export const frames = async (r: Renderer, n: number, draw: Draw) => {
  for (let i = 0; i < n; i++) {
    draw();
    if (i % 8 === 7) await r.gpu.queue.onSubmittedWorkDone();
  }
};

/** average over s x s pixel blocks, so that what is left of the reference's noise does not count as error */
function blocks(a: Float32Array, w: number, h: number, s: number) {
  const W = Math.floor(w / s),
    H = Math.floor(h / s),
    o = new Float32Array(W * H * 4),
    n = new Float32Array(W * H);
  for (let y = 0; y < H * s; y++)
    for (let x = 0; x < W * s; x++) {
      const i = (y * w + x) * 4,
        k = Math.floor(y / s) * W + Math.floor(x / s);
      if (a[i] + a[i + 1] + a[i + 2] <= 0) continue;
      for (let c = 0; c < 3; c++) o[k * 4 + c] += a[i + c];
      n[k]++;
    }
  for (let k = 0; k < W * H; k++)
    if (n[k] === s * s) for (let c = 0; c < 3; c++) o[k * 4 + c] /= n[k];
    else o.fill(0, k * 4, k * 4 + 4);
  return o;
}

export interface GiError {
  /** sum |a - b| / sum b */
  mean: number;
  /** sum a / sum b - 1 */
  bias: number;
  /** 95th percentile of the relative error of a block */
  p95: number;
  /** frame-to-frame noise, relative */
  noise: number;
  map: { w: number; h: number; e: Float32Array };
}

/** a against the truth b, in blocks of S x S pixels. one: a single frame of a, to tell its noise */
function difference(r: Renderer, x: Float32Array, truth: Float32Array, S: number, one = x): GiError {
  const { w, h } = r.targets,
    a = blocks(x, w, h, S),
    b = blocks(truth, w, h, S),
    c = blocks(one, w, h, S),
    rel: number[] = [],
    e = new Float32Array(b.length / 4);
  let sa = 0,
    sb = 0,
    sd = 0,
    n = 0,
    noise = 0;
  for (let i = 0; i < b.length; i += 4)
    if (b[i + 1] > 0 && a[i + 1] > 0) {
      sb += luma(b, i);
      n++;
    }
  const eps = (0.05 * sb) / n;
  for (let i = 0; i < b.length; i += 4)
    if (b[i + 1] > 0 && a[i + 1] > 0) {
      const x = luma(a, i),
        y = luma(b, i);
      sa += x;
      sd += Math.abs(x - y);
      noise += Math.abs(luma(c, i) - x);
      e[i / 4] = (x - y) / (y + eps);
      rel.push(Math.abs(e[i / 4]));
    }
  rel.sort((x, y) => x - y);
  return {
    mean: sd / sb,
    bias: sa / sb - 1,
    p95: rel[Math.floor(rel.length * 0.95)],
    noise: noise / sa,
    map: { w: Math.floor(w / S), h: Math.floor(h / S), e },
  };
}

/** mean of k frames, and the last of them */
async function average(r: Renderer, k: number, draw: Draw) {
  const sum = new Float32Array(r.targets.w * r.targets.h * 4);
  let one: Float32Array = sum;
  for (let j = 0; j < k; j++) {
    await frames(r, 3, draw);
    one = await readback(r, r.targets.giDiffuse.tex);
    for (let i = 0; i < sum.length; i++) sum[i] += one[i] / k;
  }
  return { sum, one };
}

/** Converge the real-time result, then path trace the same view and compare irradiance. TAA is off; the caller decides
 *  about AO, since kerbs and poles are too small for the height clipmap that the reference sees. */
export async function compare(r: Renderer, gi: GiApi, spp: number, draw: Draw): Promise<GiError> {
  const ref = gi.reference(),
    keep = r.toggles;
  r.toggles &= ~TOGGLE.TAA;
  ref.on = false;
  await frames(r, 160, draw);
  const { sum, one } = await average(r, 12, draw);
  ref.on = true;
  ref.samples = 0;
  await frames(r, spp, draw);
  const truth = await readback(r, r.targets.giDiffuse.tex);
  r.toggles = keep;
  return difference(r, sum, truth, 8, one);
}

/** Drive the camera n frames at `speed` m/s to where it is now, stop the world and let the picture settle: what differs
 *  is lag, trails and noise. */
export async function motion(r: Renderer, speed: number, n: number, draw: Draw): Promise<GiError> {
  const c = r.camera,
    f = c.fwd,
    k = speed / 60 / Math.hypot(f[0], f[2]),
    keep = r.toggles,
    go = (m: number) => {
      for (const v of [c.pos, c.target]) {
        v[0] += f[0] * k * m;
        v[2] += f[2] * k * m;
      }
    };
  r.toggles &= ~TOGGLE.TAA;
  go(-n);
  c.cut = true;
  await frames(r, 160, draw);
  for (let i = 0; i < n; i++) {
    go(1);
    draw(1 / 60);
    if (i % 8 === 7) await r.gpu.queue.onSubmittedWorkDone();
  }
  const moving = await readback(r, r.targets.giDiffuse.tex);
  await frames(r, 160, draw);
  const { sum } = await average(r, 12, draw);
  r.toggles = keep;
  return difference(r, moving, sum, 4);
}

export const pct = (e: GiError) =>
  (['mean', 'bias', 'p95', 'noise'] as const).map(k => `${k} ${(e[k] * 100).toFixed(1)}%`).join('  ');

/** Cover the page with the error map: red = too bright, blue = too dark, full colour at 40%. */
export function heatmap({ map: { w, h, e } }: GiError) {
  const c = document.createElement('canvas'),
    x = c.getContext('2d')!,
    im = x.createImageData((c.width = w), (c.height = h));
  c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;image-rendering:pixelated';
  e.forEach((v, i) => {
    const k = Math.min(1, Math.abs(v) / 0.4) * 255;
    im.data.set(v > 0 ? [k, k * 0.25, 0, 255] : [0, k * 0.35, k, 255], i * 4);
  });
  x.putImageData(im, 0, 0);
  document.body.append(c);
}

/** White world, uniform sky of radiance 1: whatever the geometry, every surface must read 1.
 *  Light starts at 0 and loses nothing at a bounce, so it takes many refreshes to fill the canyons: hence the raised
 *  budget. */
export async function furnace(r: Renderer, gi: GiApi, draw: Draw): Promise<string> {
  r.toggles &= ~(TOGGLE.TAA | TOGGLE.AO);
  gi.probes.budget = 8192;
  await frames(r, 1800, draw);
  const a = await readback(r, r.targets.giDiffuse.tex),
    x: number[] = [];
  for (let i = 0; i < a.length; i += 4) if (a[i] > 0) x.push(a[i + 1]);
  x.sort((p, q) => p - q);
  const at = (p: number) => x[Math.floor(p * (x.length - 1))].toFixed(4);
  return `mean ${(x.reduce((p, q) => p + q, 0) / x.length).toFixed(4)}  1% ${at(0.01)}  median ${at(0.5)}  99% ${at(0.99)}`;
}
