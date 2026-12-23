import type { Renderer } from '../render/renderer';
import { makeTex, TU } from '../gpu/textures';
import { group, layout } from './util';

/** `?ref=1`: replaces giDiffuse with an accumulated path trace over the height clipmap. Keep camera, sun and traffic
 *  still while it runs. */
export class Reference {
  on = false;
  samples = 0;
  bounces = 12;
  boxes = true;
  private g: GPUBindGroup[] = [];
  private u: GPUBuffer;
  private tex: GPUTexture[] = [];
  private l;
  private p;

  constructor(
    private r: Renderer,
    FURNACE: boolean,
  ) {
    const d = r.gpu.device;
    this.u = d.createBuffer({ label: 'gi-ref', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.l = layout(d, 'd x x s:rgba32float s:rgba16float u');
    this.p = r.compute('/src/gi/reference.wgsl', [this.l], { FURNACE, HF_STEPS: 160 });
  }

  resize() {
    const { r } = this,
      d = r.gpu.device,
      T = r.targets;
    this.tex.forEach(t => t.destroy());
    this.tex = [0, 1].map(
      i => makeTex(d, 'gi-ref' + i, T.w, T.h, 'rgba32float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING).tex,
    );
    this.g = [0, 1].map(i =>
      group(d, this.l, T.depth.view, T.gNormal.view, this.tex[1 - i], this.tex[i], T.giDiffuse.view, {
        buffer: this.u,
      }),
    );
    this.samples = 0;
  }

  record(enc: GPUCommandEncoder) {
    const { r, p } = this;
    if (!p.pipe) return;
    if (r.camera.cut) this.samples = 0;
    r.gpu.queue.writeBuffer(
      this.u,
      0,
      new Uint32Array([this.samples, this.samples + 1, this.boxes ? 1 : 0, this.bounces]),
    );
    const cp = enc.beginComputePass({ label: 'gi-ref' });
    cp.setPipeline(p.pipe);
    cp.setBindGroup(0, r.globals.group(p.uses));
    cp.setBindGroup(1, this.g[this.samples++ & 1]);
    cp.dispatchWorkgroups(Math.ceil(r.targets.w / 8), Math.ceil(r.targets.h / 8));
    cp.end();
  }
}
