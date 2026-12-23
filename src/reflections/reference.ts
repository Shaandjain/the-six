import type { Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { group, layout } from './kit';

/** Lab only: replaces giSpecular with a brute-force average. Keep camera, sun and traffic still while it runs. */
export class Reference {
  on = false;
  samples = 0;
  private sum: Tex[] = [];
  private l;
  private p;

  constructor(
    private r: Renderer,
    private boxes: GPUBuffer,
  ) {
    this.l = layout(r.gpu.device, 'ub d x x f x f f f sb x w:rgba32float w:rgba16float');
    this.p = r.compute('/src/reflections/reference.wgsl', [this.l], { REF: 1 });
  }

  resize() {
    for (const t of this.sum) t.tex.destroy();
    const T = this.r.targets;
    this.samples = 0;
    this.sum = [0, 1].map(i =>
      makeTex(this.r.gpu.device, 'rf-ref' + i, T.w, T.h, 'rgba32float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING),
    );
  }

  /** `u` is the uniform block of the trace; its history flag must be set while samples = 0 */
  record(cp: GPUComputePassEncoder, u: GPUBuffer) {
    const { r, p, l } = this,
      T = r.targets,
      k = this.samples++ & 1;
    if (!p.pipe) return;
    cp.setPipeline(p.pipe);
    cp.setBindGroup(0, r.globals.group(p.uses));
    cp.setBindGroup(
      1,
      group(
        r.gpu.device,
        l,
        u,
        T.depth,
        T.gNormal,
        T.gMaterial,
        T.gVelocity,
        T.hzb,
        T.resolved,
        T.giDiffuse,
        T.resolved,
        this.boxes,
        this.sum[1 - k],
        this.sum[k],
        T.giSpecular,
      ),
    );
    cp.dispatchWorkgroups(Math.ceil(T.w / 8), Math.ceil(T.h / 8));
  }
}
