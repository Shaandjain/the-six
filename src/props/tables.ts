/** GPU side of the street kit: bind group 3 with artwork, lettering, finish table and the live words of signals and
 *  signs. */
import type { Renderer } from '../render/renderer';
import type { Defines } from '../gpu/shader';
import { genMips, mipCount, TU } from '../gpu/textures';
import { MAT } from '../materials/table';
import { FINISHES, PALETTES } from './finishes';
import type { PropsMeta } from './format';

/** words per live record: 0 lens states (3 bits a head), 1 pedestrian heads, 2-7 three slots of lettering. Animals: 0-3
 *  step phase, stride, look, nod as floats */
const REC = 8;

const CAP = 65536,
  TEXT = 2048;

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex: number) => [16, 8, 0].map(s => linear(((hex >> s) & 255) / 255));

export interface Tables {
  layout: GPUBindGroupLayout;
  group: () => GPUBindGroup;
  defines: Defines;
  textTex: GPUTexture;
  /** finish table and live words, for passes that bind them on their own */
  tab: GPUBuffer;
  data: GPUBuffer;
  words: Uint32Array;
  /** reserves one record, returns its word offset */
  alloc(): number;
  free(o: number): void;
  /** the words of a record have changed */
  touch(o: number): void;
  flush(): void;
}

export function createTables(r: Renderer, meta: PropsMeta): Tables {
  const d = r.gpu.device,
    F = GPUShaderStage.FRAGMENT,
    STORE = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
  // finishes: 4 rows each, palettes: 8 colours each, regions of the artwork: 2 rows each
  const palettes = Object.values(PALETTES),
    PAL_OFF = FINISHES.length * 4,
    REG_OFF = PAL_OFF + palettes.length * 8;
  const t = new Float32Array((REG_OFF + Math.max(1, meta.regions.length) * 2) * 4);
  FINISHES.forEach(([name, f], i) => {
    const m = MAT[f.mat];
    if (m === undefined) console.warn(`[props] finish ${name}: no material ${f.mat}`);
    const { metal = 0, tex = 0, nrm = 0, uv = 1, wear = 0, dirt = 0, rust = 0, pat = 0 } = f;
    t.set([...rgb(f.c), f.rough, ...rgb(f.under ?? f.c), metal, m ?? 0, tex, nrm, uv, wear, dirt, rust, pat], i * 16);
  });
  palettes.forEach((p, i) => {
    for (let k = 0; k < 8; k++) t.set([...rgb(p[k % p.length]), 1], (PAL_OFF + i * 8 + k) * 4);
  });
  const S = meta.artSize;
  meta.regions.forEach((g, i) =>
    t.set(
      [(g.x + 0.5) / S, (g.y + 0.5) / S, (g.w - 1) / S, (g.h - 1) / S, g.layer, g.n, g.retro, 0],
      (REG_OFF + i * 2) * 4,
    ),
  );
  const tab = d.createBuffer({ label: 'props-table', size: t.byteLength, usage: STORE });
  d.queue.writeBuffer(tab, 0, t);
  const words = new Uint32Array(CAP),
    data = d.createBuffer({ label: 'props-live', size: CAP * 4, usage: STORE });

  const art = d.createTexture({
    label: 'props-art',
    size: [S, S, meta.artLayers],
    format: 'rgba8unorm-srgb',
    mipLevelCount: mipCount(S, S) - 2,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
  });
  const textTex = d.createTexture({
    label: 'props-text',
    size: [TEXT, TEXT],
    format: 'rg8unorm',
    mipLevelCount: 5,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  const sheet = async (layer: number) => {
    const q = await fetch(`/props/art${layer}.webp`);
    if (!q.ok) return console.warn(`[props] no artwork ${q.url}`);
    const b = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    d.queue.copyExternalImageToTexture({ source: b }, { texture: art, origin: [0, 0, layer] }, [S, S]);
    b.close();
  };
  r.track(Promise.all(Array.from({ length: meta.artLayers }, (_, layer) => sheet(layer))).then(() => genMips(d, art)));

  const layout = d.createBindGroupLayout({
    label: 'props',
    entries: [
      { binding: 0, visibility: F, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: F, texture: {} },
      { binding: 2, visibility: F, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: F | GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const g = d.createBindGroup({
    label: 'props',
    layout,
    entries: [
      { binding: 0, resource: art.createView({ dimension: '2d-array' }) },
      { binding: 1, resource: textTex.createView() },
      { binding: 2, resource: { buffer: tab } },
      { binding: 3, resource: { buffer: data } },
    ],
  });

  // record 0 stays dark and blank for everything that has no live state
  const free: number[] = [];
  let top = REC,
    lo = 0,
    hi = REC;
  return {
    layout,
    group: () => g,
    words,
    textTex,
    tab,
    data,
    defines: {
      PAL_OFF,
      REG_OFF,
      PED_ART:
        Math.max(
          0,
          meta.regions.findIndex(q => q.name === 'pedman'),
        ) + 'u',
      TEXT_PX: TEXT + '.',
    },
    alloc() {
      const o = free.pop();
      if (o !== undefined) return o;
      if (top + REC > CAP) {
        console.warn('[props] live record table is full');
        return 0;
      }
      top += REC;
      return top - REC;
    },
    free(o) {
      if (o) {
        words.fill(0, o, o + REC);
        this.touch(o);
        free.push(o);
      }
    },
    touch(o) {
      lo = Math.min(lo, o);
      hi = Math.max(hi, o + REC);
    },
    flush() {
      if (hi > lo) {
        d.queue.writeBuffer(data, lo * 4, words, lo, hi - lo);
        lo = CAP;
        hi = 0;
      }
    },
  };
}
