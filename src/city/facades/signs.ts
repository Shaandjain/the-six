/** Lettering atlas for the whole game: shop signs, street names, billboards. Text is baked on demand by a worker into
 *  strips of a distance-field texture (global `signAtlas`, red channel). Shaders draw it with `#include
 *  </src/city/facades/signs.wgsl>`. Strips are shared, counted, and recycled when the atlas runs full. */
import { LEVELS, STRIP_H } from './fonts';
import type { Baked } from './signs.worker';

export { FONTS } from './fonts';

const SIZE = 2048,
  LAYERS = 8 /* 5.6 MB each; four ran full on Queen West, signs stayed blank */,
  ROWS = Math.floor(SIZE / STRIP_H);

/** Where a line of text lies in the atlas: layer, then x, y, w, h as parts of the layer; aspect = width / height */
export interface Strip {
  layer: number;
  x: number;
  y: number;
  w: number;
  h: number;
  aspect: number;
}

interface Entry {
  key: string;
  strip: Strip | null;
  refs: number;
  wait: ((s: Strip) => void)[];
  row: number;
  x0: number;
  x1: number;
  used: number;
}

export class SignAtlas {
  readonly texture: GPUTexture;
  private rows: [number, number][][] = Array.from({ length: ROWS * LAYERS }, () => [[0, SIZE]]);
  private all = new Map<string, Entry>();
  private asked = new Map<number, Entry>();
  private worker: Worker;
  private n = 0;
  private clock = 0;
  private idle: (() => void) | null = null;

  constructor(
    private d: GPUDevice,
    private track: (p: Promise<unknown>) => void,
  ) {
    this.texture = d.createTexture({
      label: 'signAtlas',
      size: [SIZE, SIZE, LAYERS],
      format: 'r8unorm',
      mipLevelCount: LEVELS,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.worker = new Worker(new URL('./signs.worker.ts', import.meta.url), { type: 'module', name: 'signs' });
    this.worker.onmessage = e => this.take(e.data as Baked);
    this.worker.onerror = e => console.error('[signs] ' + e.message);
  }

  view() {
    return this.texture.createView({ dimension: '2d-array' });
  }

  /** Asks for a line of text; `ready` is called at once or as soon as it is baked. Pair every call with release(). */
  get(text: string, font: number, ready: (s: Strip) => void) {
    const key = font + '|' + text;
    let e = this.all.get(key);
    if (!e) {
      e = { key, strip: null, refs: 0, wait: [], row: -1, x0: 0, x1: 0, used: 0 };
      this.all.set(key, e);
      const id = ++this.n;
      this.asked.set(id, e);
      this.worker.postMessage({ id, text, font });
      if (!this.idle) this.track(new Promise<void>(f => (this.idle = f)));
    }
    e.refs++;
    e.used = ++this.clock;
    if (e.strip) ready(e.strip);
    else e.wait.push(ready);
  }

  release(text: string, font: number) {
    const e = this.all.get(font + '|' + text);
    if (e && e.refs > 0) e.refs--;
  }

  private take(b: Baked) {
    const e = this.asked.get(b.id)!;
    this.asked.delete(b.id);
    const at = this.room(b.w) ?? this.sweep(b.w);
    if (at) {
      const [row, x] = at,
        layer = Math.floor(row / ROWS),
        y = (row % ROWS) * STRIP_H;
      e.row = row;
      e.x0 = x;
      e.x1 = x + b.w;
      b.mips.forEach((m, l) =>
        this.d.queue.writeTexture(
          { texture: this.texture, mipLevel: l, origin: [x >> l, y >> l, layer] },
          m as Uint8Array<ArrayBuffer>,
          { bytesPerRow: b.w >> l },
          [b.w >> l, STRIP_H >> l],
        ),
      );
      e.strip = { layer, x: x / SIZE, y: y / SIZE, w: b.w / SIZE, h: STRIP_H / SIZE, aspect: b.w / STRIP_H };
      for (const f of e.wait) f(e.strip);
    } else {
      this.all.delete(e.key);
      console.warn('[signs] atlas full');
    }
    e.wait = [];
    if (!this.asked.size) {
      this.idle?.();
      this.idle = null;
    }
  }

  private room(w: number): [number, number] | null {
    for (let r = 0; r < this.rows.length; r++)
      for (const f of this.rows[r])
        if (f[1] - f[0] >= w) {
          const x = f[0];
          f[0] += w;
          if (f[0] >= f[1]) this.rows[r].splice(this.rows[r].indexOf(f), 1);
          return [r, x];
        }
    return null;
  }

  /** throws out lettering nobody shows any more, oldest first, until the new line fits */
  private sweep(w: number) {
    for (const e of [...this.all.values()].filter(q => q.strip && !q.refs).sort((a, b) => a.used - b.used)) {
      this.all.delete(e.key);
      const f = this.rows[e.row];
      f.push([e.x0, e.x1]);
      f.sort((a, b) => a[0] - b[0]);
      for (let i = f.length - 1; i > 0; i--)
        if (f[i][0] <= f[i - 1][1]) {
          f[i - 1][1] = f[i][1];
          f.splice(i, 1);
        }
      const at = this.room(w);
      if (at) return at;
    }
    return null;
  }
}
