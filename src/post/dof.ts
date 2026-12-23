import type { FullscreenPipe, Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import type { createTaa } from './taa';
import { bg, bgl, COMP, FRAG, mip } from './kit';

const HALF_MIPS = 4,
  CODE = '/src/post/dof.wgsl';

/** Depth of field: `resolved` -> `targets.post`. Costs nothing while it is off; its textures exist only while it is
 *  on. */
export function createDof(r: Renderer, params: GPUBuffer, taa: ReturnType<typeof createTaa>) {
  const d = r.gpu.device,
    W = 'w:rgba16float',
    lDisc = bgl(d, FRAG, 'f d f f ub'),
    lSplit = bgl(d, COMP, `f f ${W} ub`),
    lTile = bgl(d, COMP, `f ${W} ub`),
    lGather = bgl(d, COMP, `f f ${W} ${W} ub`),
    lMerge = bgl(d, FRAG, 'f f f f ub');
  type Comp = { pipe?: GPUComputePipeline; uses: Set<string> };
  let P:
    | {
        disc: FullscreenPipe;
        split: Comp;
        shrink: Comp;
        tiles: Comp;
        spread: Comp;
        gather: Comp;
        merge: FullscreenPipe;
      }
    | undefined;
  let own: Tex[] = [],
    half: Tex,
    tile: Tex,
    G: Record<'disc' | 'split' | 'merge' | 'shrink', GPUBindGroup[]>,
    tilesG: GPUBindGroup,
    spreadG: GPUBindGroup,
    gatherG: GPUBindGroup,
    n = 0;
  const drop = () => {
    for (const t of own) t.tex.destroy();
    own = [];
  };
  const build = () => {
    const T = r.targets,
      S = TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
      hw = T.outW >> 1,
      hh = T.outH >> 1,
      mk = (name: string, w: number, h: number, mips = 1, f: GPUTextureFormat = 'rgba16float', u = S) => {
        const t = makeTex(d, 'dof-' + name, w, h, f, u, { mips });
        own.push(t);
        return t;
      };
    const disc = [0, 1].map(i =>
        mk('disc' + i, T.outW, T.outH, 1, 'rg16float', TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT),
      ),
      back = mk('back', hw, hh),
      front = mk('front', hw, hh),
      t0 = mk('tiles', Math.ceil(hw / 8), Math.ceil(hh / 8));
    half = mk('half', hw, hh, HALF_MIPS);
    tile = mk('spread', t0.w, t0.h);
    G = {
      disc: [0, 1].map(k => bg(d, lDisc, taa.hist[k], T.depth, taa.geo[k], disc[1 - k], params)),
      split: [0, 1].map(k => bg(d, lSplit, taa.hist[k], disc[k], mip(half, 0), params)),
      merge: [0, 1].map(k => bg(d, lMerge, taa.hist[k], disc[k], back, front, params)),
      shrink: [1, 2, 3].map(i => bg(d, lSplit, mip(half, i - 1), disc[0], mip(half, i), params)),
    };
    tilesG = bg(d, lTile, mip(half, 0), t0, params);
    spreadG = bg(d, lTile, t0, tile, params);
    gatherG = bg(d, lGather, half, tile, back, front, params);
    views = disc.map(t => t.view);
  };
  let views: GPUTextureView[] = [];
  const api = {
    /** written this frame: later passes read `targets.post` instead of `resolved` */
    active: false,
    resize: drop,
    record(enc: GPUCommandEncoder, on: boolean) {
      api.active = false;
      if (!on) {
        if (own.length && ++n > 60) drop();
        return;
      }
      n = 0;
      P ??= {
        disc: r.fullscreen(CODE, lDisc, ['rg16float'], { DISC: true }, { fs: 'disc' }),
        merge: r.fullscreen(CODE, lMerge, ['rgba16float'], { MERGE: true }, { fs: 'merge' }),
        split: r.compute(CODE, [lSplit], { SPLIT: true }, 'split'),
        shrink: r.compute(CODE, [lSplit], { SPLIT: true }, 'shrink'),
        tiles: r.compute(CODE, [lTile], { TILES: true }, 'tiles'),
        spread: r.compute(CODE, [lTile], { TILES: true }, 'spread'),
        gather: r.compute(CODE, [lGather], { GATHER: true }, 'gather'),
      };
      if (!Object.values(P).every(p => p.pipe)) return;
      if (!own.length) build();
      const k = taa.k,
        T = r.targets,
        prof = r.prof;
      const full = (p: FullscreenPipe, view: GPUTextureView, g: GPUBindGroup, name: string) => {
        const rp = enc.beginRenderPass({
          label: name,
          colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
          ...prof.ts(name),
        });
        rp.setPipeline(p.pipe!);
        rp.setBindGroup(0, r.globals.group(p.uses));
        rp.setBindGroup(1, g);
        rp.draw(3);
        rp.end();
      };
      full(P.disc, views[k], G.disc[k], 'dof-disc');
      const c = enc.beginComputePass({ label: 'dof', ...prof.ts('dof') }),
        go = (p: Comp, g: GPUBindGroup, w: number, h: number) => {
          c.setPipeline(p.pipe!);
          c.setBindGroup(0, r.globals.group(p.uses));
          c.setBindGroup(1, g);
          c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
        };
      go(P.split, G.split[k], half.w, half.h);
      G.shrink.forEach((g, i) => go(P!.shrink, g, Math.max(1, half.w >> (i + 1)), Math.max(1, half.h >> (i + 1))));
      go(P.tiles, tilesG, half.w, half.h);
      go(P.spread, spreadG, tile.w, tile.h);
      go(P.gather, gatherG, half.w, half.h);
      c.end();
      full(P.merge, T.post.view, G.merge[k], 'dof-merge');
      api.active = true;
    },
    dispose: drop,
  };
  return api;
}
