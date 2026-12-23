import type { Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { bg, bgl, COMP } from './kit';

/** Glow from the anti-aliased frame. `out` is a quarter of the output size, exposed radiance / 16. */
export function createBloom(r: Renderer, params: GPUBuffer, sources: () => Tex[]) {
  const d = r.gpu.device,
    F = 'rg11b10ufloat' as const,
    l = bgl(d, COMP, `f f f w:${F} ub`),
    steps = ['first', 'half', 'rest', 'sum'].map(e => r.compute('/src/post/bloom.wgsl', [l], {}, e));
  let tex: Tex[] = [],
    from: GPUBindGroup[] = [],
    groups: GPUBindGroup[] = [];
  const api = {
    out: undefined as unknown as Tex,
    resize() {
      for (const t of tex) t.tex.destroy();
      const up = Math.ceil,
        w = up(r.targets.outW / 4),
        h = up(r.targets.outH / 4),
        n = [up(w / 2), up(h / 2)];
      const [a, b, c, out] = (tex = [
        [w, h],
        n,
        [up(n[0] / 2) + up(n[0] / 4), Math.max(up(n[1] / 2), up(n[1] / 4) + up(n[1] / 8) + up(n[1] / 16))],
        [w, h],
      ].map(([w, h], i) => makeTex(d, 'glow' + i, w, h, F, TU.TEXTURE_BINDING | TU.STORAGE_BINDING)));
      from = sources().map(t => bg(d, l, t, b, c, a, params));
      groups = [bg(d, l, a, out, c, b, params), bg(d, l, b, out, a, c, params), bg(d, l, a, b, c, out, params)];
      api.out = out;
    },
    record(enc: GPUCommandEncoder, k: number) {
      if (steps.some(s => !s.pipe)) return;
      const c = enc.beginComputePass({ label: 'bloom', ...r.prof.ts('bloom') });
      steps.forEach((s, i) => {
        c.setPipeline(s.pipe!);
        c.setBindGroup(0, r.globals.group(s.uses));
        c.setBindGroup(1, i ? groups[i - 1] : from[k]);
        c.dispatchWorkgroups(Math.ceil(tex[i].w / 8), Math.ceil(tex[i].h / 8));
      });
      c.end();
    },
    dispose() {
      for (const t of tex) t.tex.destroy();
    },
  };
  return api;
}
