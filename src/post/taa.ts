import type { Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { bg, bgl, COMP, FRAG } from './kit';

/** Temporal anti-aliasing and upscaling, scale 0.5-1. Reads hdr/depth/velocity at render size, writes
 *  `targets.resolved` at output size. `targets.resolved` alternates between two textures: look it up while recording,
 *  never keep its view across frames. */
export function createTaa(r: Renderer, params: GPUBuffer) {
  const d = r.gpu.device,
    S = TU.TEXTURE_BINDING | TU.STORAGE_BINDING;
  const lp = bgl(d, COMP, 'f d u f f f f w:rgba16float w:rg11b10ufloat w:rgba16float w:rgba8snorm w:rgba16float ub'),
    lb = bgl(d, COMP, 'u w:rgba16float ub'),
    lr = bgl(d, FRAG, 'f f f f f ub');
  const prep = r.compute('/src/post/taa_prep.wgsl', [lp]),
    dilate = r.compute('/src/post/blocks.wgsl', [lb]),
    resolve = r.fullscreen('/src/post/taa_resolve.wgsl', lr, ['rgba16float']),
    sum = r.fullscreen('/src/post/taa_resolve.wgsl', lr, ['rgba16float'], { ACCUMULATE: true });
  let own: Tex[] = [],
    hist: Tex[] = [],
    geo: Tex[] = [],
    mean: Tex[] = [],
    prepG: GPUBindGroup[] = [],
    resG: GPUBindGroup[] = [],
    blkG: GPUBindGroup,
    k = 0;
  const api = {
    /** render size: half motion streak and view depth, packed (see packStreak in work.wgsl) */
    streak: undefined as unknown as Tex,
    /** one texel per 8x8 render pixels: the longest half streak that can reach the block, z = 1 where all motion around
     *  is alike */
    reach: undefined as unknown as Tex,
    /** lab only: static running average instead of TAA */
    accumulate: false,
    /** write `reach` */
    blur: true,
    /** index of the pair written last */
    get k() {
      return k;
    },
    get hist() {
      return hist;
    },
    /** render size: steady mean colour in working space (work.wgsl), one of each pair */
    get mean() {
      return mean;
    },
    /** render size: velocity, farthest and closest device depth in 3x3 */
    get geo() {
      return geo;
    },
    resize() {
      const T = r.targets,
        keep = hist.includes(T.resolved);
      // same output size: the history survives a change of render resolution
      for (const t of keep ? own : [...own, ...hist]) t.tex.destroy();
      const mk = (n: string, f: GPUTextureFormat = 'rgba16float', q = 1) => {
        const t = makeTex(d, 'taa-' + n, Math.ceil(T.w / q), Math.ceil(T.h / q), f, S);
        own.push(t);
        return t;
      };
      own = [];
      mean = [mk('mean0'), mk('mean1')];
      const dev = [mk('dev0', 'rg11b10ufloat'), mk('dev1', 'rg11b10ufloat')];
      geo = [mk('geo0'), mk('geo1')];
      const block = mk('block', 'rgba16float', 8);
      api.streak = mk('streak', 'rgba8snorm');
      api.reach = mk('reach', 'rgba16float', 8);
      if (!keep)
        hist = [
          T.resolved,
          makeTex(
            d,
            'taa-history',
            T.outW,
            T.outH,
            'rgba16float',
            TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_SRC | TU.COPY_DST,
          ),
        ];
      prepG = [0, 1].map(i =>
        bg(
          d,
          lp,
          T.hdr,
          T.depth,
          T.gVelocity,
          T.gMaterial,
          mean[1 - i],
          dev[1 - i],
          geo[1 - i],
          mean[i],
          dev[i],
          geo[i],
          api.streak,
          block,
          params,
        ),
      );
      blkG = bg(d, lb, block, api.reach, params);
      resG = [0, 1].map(i => bg(d, lr, T.hdr, hist[1 - i], mean[i], dev[i], geo[i], params));
    },
    /** `measure` = work that needs step 1 but not step 2: the GPU can do it alongside step 2 */
    record(enc: GPUCommandEncoder, measure: () => void) {
      const pp = prep.pipe,
        rp = (api.accumulate ? sum : resolve).pipe;
      if (!pp || !rp) return;
      k = 1 - k;
      const T = r.targets,
        prof = r.prof;
      const c = enc.beginComputePass({ label: 'taa-prep', ...prof.ts('taa-prep') });
      c.setPipeline(pp);
      c.setBindGroup(0, r.globals.group(prep.uses));
      c.setBindGroup(1, prepG[k]);
      c.dispatchWorkgroups(Math.ceil(T.w / 8), Math.ceil(T.h / 8));
      if (api.blur && dilate.pipe) {
        c.setPipeline(dilate.pipe);
        c.setBindGroup(0, r.globals.group(dilate.uses));
        c.setBindGroup(1, blkG);
        c.dispatchWorkgroups(Math.ceil(T.w / 64), Math.ceil(T.h / 64));
      }
      c.end();
      measure();
      const f = enc.beginRenderPass({
        label: 'taa',
        colorAttachments: [{ view: hist[k].view, loadOp: 'clear', storeOp: 'store' }],
        ...prof.ts('taa'),
      });
      f.setPipeline(rp);
      f.setBindGroup(0, r.globals.group(resolve.uses));
      f.setBindGroup(1, resG[k]);
      f.draw(3);
      f.end();
      T.resolved = hist[k];
    },
    dispose() {
      for (const t of [...own, ...hist]) if (t !== r.targets.resolved) t.tex.destroy();
    },
  };
  return api;
}
