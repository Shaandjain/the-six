import { readback } from '../../gi/lab/measure';
import { TOGGLE } from '../../render/frame';
import type { Renderer } from '../../render/renderer';
import type { ReflectionsApi } from '../index';

const luma = (a: Float32Array, i: number) => a[i] * 0.2126 + a[i + 1] * 0.7152 + a[i + 2] * 0.0722;

export interface RfError {
  w: number;
  h: number;
  e: Float32Array;
}

/** Settle the filtered result, average it a little, then trace the truth and compare giSpecular in blocks of 4 x 4
 *  pixels, listed by roughness. */
export async function compare(r: Renderer, api: ReflectionsApi, n: number, draw: () => void): Promise<RfError> {
  const frames = async (k: number) => {
      for (let i = 0; i < k; i++) {
        draw();
        if (i % 8 === 7) await r.gpu.queue.onSubmittedWorkDone();
      }
    },
    { w, h } = r.targets,
    ref = api.reference(),
    keep = r.toggles;
  r.toggles &= ~TOGGLE.TAA;
  ref.on = false;
  await frames(90);
  const K = 8,
    sum = new Float32Array(w * h * 4);
  let one: Float32Array = sum;
  for (let k = 0; k < K; k++) {
    await frames(3);
    one = await readback(r, r.targets.giSpecular.tex);
    for (let i = 0; i < sum.length; i++) sum[i] += one[i] / K;
  }
  const mat = await readback(r, r.targets.gMaterial.tex),
    z = await readback(r, r.targets.hzb.tex);
  ref.on = true;
  ref.samples = 0;
  await frames(n);
  const truth = await readback(r, r.targets.giSpecular.tex);
  ref.on = false;
  r.toggles = keep;
  const S = 4,
    W = Math.floor(w / S),
    H = Math.floor(h / S),
    e = new Float32Array(W * H),
    bins = Array.from({ length: 11 }, () => [0, 0, 0, 0, 0]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let a = 0,
        b = 0,
        c = 0,
        ro = 0,
        lo = 9,
        hi = 0;
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const o = ((y * S + j) * w + x * S + i) * 4;
          a += luma(sum, o);
          b += luma(truth, o);
          c += luma(one, o);
          const q = Math.round(mat[o + 2] * 255) === 2 ? 0 : mat[o];
          ro += q / (S * S);
          lo = Math.min(lo, q);
          hi = Math.max(hi, q);
        }
      if (hi - lo > 0.02 || !(z[(Math.min((h >> 1) - 1, (y * S) >> 1) * (w >> 1) + ((x * S) >> 1)) * 4] > 0) || b <= 0)
        continue;
      const B = bins[Math.min(10, Math.round(ro * 10))];
      B[0] += Math.abs(a - b);
      B[1] += a;
      B[2] += b;
      B[3] += Math.abs(c - a);
      B[4]++;
      e[y * W + x] = (a - b) / (b + 0.05);
    }
  console.log(
    '[lab] rough: error, bias, frame-to-frame noise (percent), blocks\n' +
      bins
        .map((B, i) =>
          B[4] < 20
            ? ''
            : `  ${(i / 10).toFixed(1)}: ${((B[0] / B[2]) * 100).toFixed(1)}  ${((B[1] / B[2] - 1) * 100).toFixed(1)}  ${((B[3] / B[1]) * 100).toFixed(1)}  ${B[4]}`,
        )
        .filter(Boolean)
        .join('\n'),
  );
  return { w: W, h: H, e };
}

/** Cover the page with the error map: red = too bright, blue = too dark, full colour at 40 %. */
export function heat({ w, h, e }: RfError) {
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
