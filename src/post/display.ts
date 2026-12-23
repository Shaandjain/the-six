import type { FullscreenPipe, Renderer } from '../render/renderer';
import type { Tex } from '../gpu/textures';
import type { createTaa } from './taa';
import type { createBloom } from './bloom';
import type { createLocal } from './local';
import { bg, bgl, COMP, FRAG } from './kit';

/** Final pass: `resolved` (or `post` after depth of field) -> canvas. The display transform is baked into a small 3D
 *  table whenever the screen changes (peak brightness, gamut). */
export function createDisplay(
  r: Renderer,
  params: GPUBuffer,
  taa: ReturnType<typeof createTaa>,
  bloom: ReturnType<typeof createBloom>,
  local: ReturnType<typeof createLocal>,
  sources: () => Tex[],
  source: () => number,
) {
  const d = r.gpu.device,
    N = 48,
    lut = d.createTexture({
      label: 'display-lut',
      size: [N, N, N],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
    }),
    lutView = lut.createView();
  const ll = bgl(d, COMP, 'w3:rgba16float ub'),
    bake = r.compute('/src/post/lut.wgsl', [ll]),
    screen = d.createBuffer({
      label: 'display-lut',
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    lg = bg(d, ll, lutView, screen);
  const l = bgl(d, FRAG, 'f f f f f 3 ub'),
    pipes = new Map<string, FullscreenPipe>();
  let groups: GPUBindGroup[] = [],
    baked = '';
  const api = {
    lut,
    /** brightest value the screen can show, x paper white */
    peak: 1,
    resize() {
      groups = sources().map(h => bg(d, l, h, bloom.out, taa.streak, taa.reach, local.out, lutView, params));
    },
    record(enc: GPUCommandEncoder, view = r.canvasView(), format = r.gpu.canvasFormat, hdr = r.gpu.output === 'hdr') {
      const want = `${api.peak} ${hdr}`;
      if (want !== baked && bake.pipe) {
        baked = want;
        d.queue.writeBuffer(screen, 0, new Float32Array([api.peak, hdr ? 1 : 0, 0, 0]));
        const c = enc.beginComputePass({ label: 'display-lut' });
        c.setPipeline(bake.pipe);
        c.setBindGroup(0, r.globals.group(bake.uses));
        c.setBindGroup(1, lg);
        c.dispatchWorkgroups(N / 4, N / 4, N / 4);
        c.end();
      }
      const key = format + hdr;
      let p = pipes.get(key);
      if (!p) pipes.set(key, (p = r.fullscreen('/src/post/composite.wgsl', l, [format], { HDR_OUT: hdr })));
      const rp = enc.beginRenderPass({
        label: 'tonemap',
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
        ...r.prof.ts('tonemap'),
      });
      if (p.pipe && baked) {
        rp.setPipeline(p.pipe);
        rp.setBindGroup(0, r.globals.group(p.uses));
        rp.setBindGroup(1, groups[source()]);
        rp.draw(3);
      }
      rp.end();
    },
    dispose() {
      lut.destroy();
      screen.destroy();
    },
  };
  return api;
}
