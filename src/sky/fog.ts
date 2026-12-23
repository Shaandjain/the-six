/** Froxel fog volume behind the global `aerial`: runs after the light clusters are built, before the lighting pass
 *  reads it. */
import { makeTex, TU, type Tex } from '../gpu/textures';
import type { Renderer } from '../render/renderer';
import { bind, HDR, layout, sampled, store, type Shader } from './bind';

/** pixels per cell, depth slices */
const GRID = { low: [14, 48], medium: [12, 52], high: [11, 56], ultra: [8, 80] } as const;

export const FOG_NEAR = 1.2,
  FOG_FAR = 16000;

export function installFog(r: Renderer, noise: GPUTextureView) {
  const d = r.gpu.device,
    g = r.globals,
    ST = TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
    l0 = layout(d, store(0, '3d'), sampled(1, '3d')),
    l1 = layout(d, store(0, '3d'), sampled(1, '3d'), sampled(2, '3d'));
  const p0 = r.compute('/src/sky/fog.wgsl', [l0], { STEP: 0 }),
    p1 = r.compute('/src/sky/fog.wgsl', [l1], { STEP: 1 });
  let cells: Tex[] = [],
    out: Tex | undefined,
    b0: GPUBindGroup[] = [],
    b1: GPUBindGroup[] = [],
    flip = 0,
    grid = [1, 1, 1],
    live = false;
  const build = () => {
    const T = r.targets,
      [px, nz] = GRID[r.quality],
      w = Math.ceil(T.w / px),
      h = Math.ceil(T.h / px);
    if (grid[0] === w && grid[1] === h && grid[2] === nz) return;
    for (const t of [...cells, out]) t?.tex.destroy();
    grid = [w, h, nz];
    const V = { dim: '3d' as const };
    cells = [0, 1].map(i => makeTex(d, 'fog-cells' + i, w, h, HDR, ST, { ...V, layers: nz }));
    out = makeTex(d, 'aerial', w, h, HDR, ST, { ...V, layers: nz + 1 });
    g.set('aerial', out.view);
    b0 = [0, 1].map(i => bind(d, l0, cells[i].view, cells[1 - i].view));
    b1 = [0, 1].map(i => bind(d, l1, out!.view, cells[i].view, noise));
    live = false;
  };
  r.install({
    name: 'fog',
    stage: 'clusters',
    order: 10,
    resize: build,
    quality: x => {
      if (x.targets) build();
    },
    record: (enc, _, prof) => {
      if (!p0.pipe || !p1.pipe || !out) return;
      flip = 1 - flip;
      const pass = (label: string, p: Shader, b: GPUBindGroup, x: number, y: number, z: number) => {
        const cp = enc.beginComputePass({ label, ...prof.ts(label) });
        cp.setPipeline(p.pipe!);
        cp.setBindGroup(0, g.group(p.uses));
        cp.setBindGroup(1, b);
        cp.dispatchWorkgroups(Math.ceil(x), Math.ceil(y), Math.ceil(z));
        cp.end();
      };
      pass('fog-light', p0, b0[flip], grid[0] / 4, grid[1] / 4, grid[2] / 4);
      pass('fog', p1, b1[flip], grid[0] / 8, grid[1] / 8, 1);
      live = true;
    },
  });
  return {
    /** cells across, down and deep */
    get grid() {
      return grid;
    },
    /** the volume holds a picture */
    get live() {
      return live;
    },
  };
}
