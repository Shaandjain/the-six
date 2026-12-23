/** Draws one line of lettering and turns it into a signed distance field, with its own mip levels. Runs beside the game
 *  so that a new street never costs a frame. */
import { ALIGN, FONTS, LEVELS, SPREAD, STRIP_H } from './fonts';

export interface Ask {
  id: number;
  text: string;
  font: number;
}

export interface Baked {
  id: number;
  w: number;
  mips: Uint8Array[];
}

/** squared distance to the nearest zero of f along one line (lower envelope of parabolas) */
function line(f: Float32Array, d: Float32Array, n: number, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p));
      if (s > z[k] || k === 0) break;
      k--;
    }
    if (s <= z[k]) {
      v[k] = q;
      continue;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = (q - p) * (q - p) + f[p];
  }
}

function distance(inside: Uint8Array, w: number, h: number, want: number): Float32Array {
  const g = new Float32Array(w * h),
    m = Math.max(w, h) + 1,
    f = new Float32Array(m),
    d = new Float32Array(m),
    v = new Int32Array(m),
    z = new Float32Array(m + 1),
    BIG = 1e8;
  for (let i = 0; i < g.length; i++) g[i] = inside[i] === want ? 0 : BIG;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    line(f, d, h, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    line(g.subarray(y * w, y * w + w) as Float32Array, d, w, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]);
  }
  return g;
}

const K = 2; // drawn at twice the size

const cv = new OffscreenCanvas(64, 64),
  cx = cv.getContext('2d', { willReadFrequently: true })!;

function bake(text: string, font: number): { w: number; mips: Uint8Array[] } {
  const F = FONTS[font % FONTS.length],
    H = STRIP_H * K,
    pad = (SPREAD - 1) * K,
    wide = F.wide ?? 1;
  let t = F.upper ? text.toUpperCase() : text,
    lines = [t];
  const set = (px: number) => {
      cx.font = `${F.weight} ${px}px ${F.css}`;
      (cx as any).letterSpacing = `${(F.gap ?? 0) * px}px`;
      cx.textBaseline = 'alphabetic';
    },
    size = (s: string) => {
      const m = cx.measureText(s);
      return {
        w: m.width,
        up: m.actualBoundingBoxAscent,
        down: m.actualBoundingBoxDescent,
        l: m.actualBoundingBoxLeft,
      };
    };
  set(100);
  let m = size(t);
  if (m.w / (m.up + m.down) > 9.5 && t.includes(' ')) {
    const w = t.split(' ');
    let best = 1e9;
    for (let i = 1; i < w.length; i++) {
      const a = w.slice(0, i).join(' '),
        b = w.slice(i).join(' '),
        l = Math.max(size(a).w, size(b).w);
      if (l < best) {
        best = l;
        lines = [a, b];
      }
    }
  }
  const M = lines.map(size),
    up = Math.max(...M.map(q => q.up)),
    down = Math.max(...M.map(q => q.down)),
    step = lines.length > 1 ? up * 1.28 : 0,
    tall = up + down + step;
  let px = (100 * (H - 2 * pad)) / tall,
    W = Math.max(...M.map(q => q.w)) * (px / 100) * wide + 2 * pad,
    squeeze = 1;
  const max = 1008 * K;
  if (W > max) {
    squeeze = (max - 2 * pad) / (W - 2 * pad);
    W = max;
  }
  const w = Math.ceil(W / K / ALIGN) * ALIGN * K,
    slant = (F.slant ?? 0) * H * 0.5;
  cv.width = w + (slant ? ALIGN * K : 0);
  cv.height = H;
  set(px);
  cx.fillStyle = '#fff';
  lines.forEach((s, i) => {
    const lw = M[i].w * (px / 100) * wide * squeeze;
    cx.setTransform(wide * squeeze, 0, -(F.slant ?? 0), 1, (cv.width - lw) / 2, pad + (up + i * step) * (px / 100));
    cx.fillText(s, 0, 0);
  });
  cx.setTransform(1, 0, 0, 1, 0, 0);
  const cw = cv.width,
    a = cx.getImageData(0, 0, cw, H).data,
    ins = new Uint8Array(cw * H);
  for (let i = 0; i < ins.length; i++) ins[i] = a[i * 4 + 3] > 127 ? 1 : 0;
  const out = distance(ins, cw, H, 1),
    inn = distance(ins, cw, H, 0),
    W1 = cw / K;
  let cur = new Float32Array(W1 * STRIP_H);
  for (let y = 0; y < STRIP_H; y++)
    for (let x = 0; x < W1; x++) {
      let s = 0;
      for (let j = 0; j < K; j++)
        for (let i = 0; i < K; i++) {
          const o = (y * K + j) * cw + x * K + i;
          s += inn[o] - out[o];
        }
      cur[y * W1 + x] = Math.min(1, Math.max(0, 0.5 + s / (K * K * K) / (2 * SPREAD)));
    }
  const mips: Uint8Array[] = [];
  let mw = W1,
    mh = STRIP_H;
  for (let l = 0; l < LEVELS; l++) {
    mips.push(Uint8Array.from(cur, v => Math.round(v * 255)));
    const nw = mw >> 1,
      nh = mh >> 1;
    if (l === LEVELS - 1) break;
    const nx = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++)
        nx[y * nw + x] =
          (cur[2 * y * mw + 2 * x] +
            cur[2 * y * mw + 2 * x + 1] +
            cur[(2 * y + 1) * mw + 2 * x] +
            cur[(2 * y + 1) * mw + 2 * x + 1]) /
          4;
    cur = nx;
    mw = nw;
    mh = nh;
  }
  return { w: W1, mips };
}

if (typeof self !== 'undefined' && 'postMessage' in self)
  self.onmessage = (e: MessageEvent<Ask>) => {
    const r = bake(e.data.text, e.data.font);
    (self as any).postMessage(
      { id: e.data.id, ...r } satisfies Baked,
      r.mips.map(m => m.buffer),
    );
  };
