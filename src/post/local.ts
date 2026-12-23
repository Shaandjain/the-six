import type { Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { bg, bgl, COMP } from './kit';

/** Local exposure: `out` holds slope and offset of the broad light in stops, one texel per 16x16 output pixels (see
 *  local.wgsl). */
export function createLocal(r: Renderer, mean: () => Tex[]) {
  const d = r.gpu.device,
    l = bgl(d, COMP, 'f w:rgba16float'),
    steps = ['cells', 'fit', 'spread'].map(e => r.compute('/src/post/local.wgsl', [l], {}, e));
  let tex: Tex[] = [],
    from: GPUBindGroup[] = [],
    groups: GPUBindGroup[] = [];
  const api = {
    out: undefined as unknown as Tex,
    resize() {
      for (const t of tex) t.tex.destroy();
      const w = Math.ceil(r.targets.outW / 16),
        h = Math.ceil(r.targets.outH / 16);
      tex = [0, 1, 2].map(i => makeTex(d, 'local' + i, w, h, 'rgba16float', TU.TEXTURE_BINDING | TU.STORAGE_BINDING));
      from = mean().map(s => bg(d, l, s, tex[0]));
      groups = [bg(d, l, tex[0], tex[1]), bg(d, l, tex[1], tex[2])];
      api.out = tex[2];
    },
    record(c: GPUComputePassEncoder, k: number) {
      if (steps.some(s => !s.pipe)) return;
      steps.forEach((s, i) => {
        c.setPipeline(s.pipe!);
        c.setBindGroup(0, r.globals.group(s.uses));
        c.setBindGroup(1, i ? groups[i - 1] : from[k]);
        c.dispatchWorkgroups(Math.ceil(tex[0].w / 8), Math.ceil(tex[0].h / 8));
      });
    },
    dispose() {
      for (const t of tex) t.tex.destroy();
    },
  };
  return api;
}
