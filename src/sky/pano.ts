/** The panorama behind `skyPano` (reflections, probes): drawn and filtered into a back buffer a little every frame,
 *  then swapped in whole. */
import { makeTex, mipCount, TU } from '../gpu/textures';
import type { Renderer } from '../render/renderer';
import { bind, HDR, layout, sampled, store, uniform } from './bind';

const N = 1024,
  STRIPS = 16;

export function installPano(r: Renderer) {
  const d = r.gpu.device,
    g = r.globals,
    ST = TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
    M = mipCount(N, N);
  const tex = [0, 1].map(i => makeTex(d, 'skyPano' + i, N, N, HDR, ST | TU.COPY_SRC, { mips: M })),
    chain = makeTex(d, 'sky-chain', N / 2, N / 2, HDR, ST, { mips: M - 1 }),
    mip = (t: GPUTexture, m: number) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const l0 = layout(d, store(0), uniform(1)),
    l1 = layout(d, store(0), uniform(1), sampled(2)),
    P = [0, 1, 2].map(STEP => r.compute('/src/sky/pano.wgsl', [STEP ? l1 : l0], { STEP }));
  const job = (row: number, count = 0, rough = 0) => {
    const b = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true }),
      v = new DataView(b.getMappedRange());
    v.setUint32(0, row, true);
    v.setUint32(4, count, true);
    v.setFloat32(8, rough, true);
    b.unmap();
    return b;
  };
  const group = (dst: GPUTextureView, buffer: GPUBuffer, src?: GPUTextureView) =>
    src ? bind(d, l1, dst, { buffer }, src) : bind(d, l0, dst, { buffer });
  // one list of dispatches per back buffer; a frame runs one entry
  type D = { p: (typeof P)[0]; b: GPUBindGroup; x: number; y: number };
  const plans = tex.map(({ tex: t }) => {
    const L: D[][] = [],
      S = N / STRIPS;
    for (let i = 0; i < STRIPS; i++) L.push([{ p: P[0], b: group(mip(t, 0), job(i * S)), x: N / 8, y: S / 8 }]);
    const none = job(0);
    L.push(
      Array.from({ length: M - 1 }, (_, i) => ({
        p: P[1],
        b: group(mip(chain.tex, i), none, i ? mip(chain.tex, i - 1) : mip(t, 0)),
        x: Math.max(1, N >> (i + 4)),
        y: Math.max(1, N >> (i + 4)),
      })),
    );
    const lobe = (m: number, row: number, rows: number): D => ({
      p: P[2],
      b: group(mip(t, m), job(row, m < 3 ? 16 : 32, Math.min(1, m / (M - 3) / 1.7)), chain.view),
      x: Math.max(1, N >> (m + 3)),
      y: Math.max(1, rows >> 3),
    });
    for (let i = 0; i < 8; i++) L.push([lobe(1, i * 64, 64)]);
    for (let i = 0; i < 2; i++) L.push([lobe(2, i * 128, 128)]);
    L.push(Array.from({ length: M - 3 }, (_, i) => lobe(i + 3, 0, N >> (i + 3))));
    return L;
  });
  let front = 0,
    at = 0,
    ready = false;
  g.set('skyPano', tex[0].view);
  return {
    /** the finished texture */
    get tex() {
      return tex[front].tex;
    },
    /** one step, or everything at once when the sky has jumped */
    record(cp: GPUComputePassEncoder, all: boolean) {
      if (P.some(p => !p.pipe)) return;
      const plan = plans[1 - front];
      if (all || !ready) at = 0;
      ready = true;
      do {
        for (const s of plan[at]) {
          cp.setPipeline(s.p.pipe!);
          cp.setBindGroup(0, g.group(s.p.uses));
          cp.setBindGroup(1, s.b);
          cp.dispatchWorkgroups(s.x, s.y);
        }
        at++;
      } while (all && at < plan.length);
      if (at === plan.length) {
        at = 0;
        front = 1 - front;
        g.set('skyPano', tex[front].view);
      }
    },
  };
}
