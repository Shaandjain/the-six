import type { Profiler } from '../gpu/profiler';
import { shader } from '../gpu/shader';
import type { Renderer } from '../render/renderer';
import type { HeightClipmap } from './clipmap';
import { group, slice } from './util';

interface Stand {
  vb: GPUBuffer;
  n: number;
  box: [number, number, number, number];
}

/** Tree crowns as soft clouds of leaves. They are no columns, so they get maps of their own on the grids of clipmap
 *  levels 1 and 2 (hfSun layers 2L+4, 2L+5). Rays lose light in them and pick up the glow of the leaves (hfCrowns in
 *  hit.wgsl): streets under trees turn dim and green. Bare in winter. */
export class Crowns {
  static readonly layers = 2;
  count = 0;
  private stands = new Map<string, Stand>();
  private todo = [false, false];
  private pipe?: GPURenderPipeline;
  private uses: Set<string>;
  private bg: GPUBindGroup[];

  constructor(
    private r: Renderer,
    private clip: HeightClipmap,
    private first: number,
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      l = d.createBindGroupLayout({
        label: 'gi-crowns',
        entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
      }),
      s = shader(d, '/src/gi/crowns.wgsl');
    this.uses = s.uses;
    this.bg = [0, 1].map(k => {
      const u = d.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
      d.queue.writeBuffer(u, 0, new Uint32Array([k + 1, 0, 0, 0]));
      return group(d, l, { buffer: u });
    });
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' },
      buffers: GPUVertexBufferLayout[] = [
        {
          arrayStride: 20,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x2' },
          ],
        },
      ];
    r.track(
      d
        .createRenderPipelineAsync({
          label: 'gi-crowns',
          layout: d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), l] }),
          vertex: { module: s.module, entryPoint: 'vs', buffers },
          fragment: {
            module: s.module,
            entryPoint: 'fs',
            targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }],
          },
          primitive: { topology: 'triangle-strip' },
        })
        .then(p => {
          this.pipe = p;
          this.todo = [true, true];
        }),
    );
  }

  /** Trees of one tile, five numbers each: x y z height crown-radius, as in the tile files (`tp`). The same key
   *  replaces, remove() takes them away. */
  place(key: string, tp: Float32Array) {
    this.remove(key);
    const n = Math.floor(tp.length / 5);
    if (!n) return;
    const b: Stand['box'] = [Infinity, Infinity, -Infinity, -Infinity],
      vb = this.r.gpu.device.createBuffer({
        label: 'crowns ' + key,
        size: n * 20,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
    for (let i = 0; i < n * 5; i += 5) {
      const x = tp[i],
        z = tp[i + 2],
        R = tp[i + 4];
      b[0] = Math.min(b[0], x - R);
      b[1] = Math.min(b[1], z - R);
      b[2] = Math.max(b[2], x + R);
      b[3] = Math.max(b[3], z + R);
    }
    this.r.gpu.queue.writeBuffer(vb, 0, tp as Float32Array<ArrayBuffer>, 0, n * 5);
    const s = { vb, n, box: b };
    this.stands.set(key, s);
    this.count += n;
    this.touch(s);
  }

  remove(key: string) {
    const s = this.stands.get(key);
    if (!s) return;
    this.stands.delete(key);
    this.count -= s.n;
    this.touch(s);
    void this.r.gpu.queue.onSubmittedWorkDone().then(() => s.vb.destroy());
  }

  private inside(k: number, [x0, z0, x1, z1]: Stand['box']) {
    const [x, z, s] = this.clip.info[k + 1],
      e = s * this.clip.n;
    return x1 > x && x0 < x + e && z1 > z && z0 < z + e;
  }

  private touch(s: Stand) {
    for (const k of [0, 1]) if (this.inside(k, s.box)) this.todo[k] = true;
  }

  update() {
    for (const k of [0, 1]) if (this.clip.changed.includes(k + 1)) this.todo[k] = true;
    const { f, layout } = this.r.frame;
    f[layout.offsets.probeInfo / 4 + 3] = this.count && this.pipe ? 1 : 0;
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    const { r, clip } = this;
    if (!this.pipe || !this.count) return;
    for (const k of [0, 1]) {
      if (!this.todo[k]) continue;
      this.todo[k] = false;
      const rp = enc.beginRenderPass({
        label: 'gi-crowns',
        colorAttachments: [
          { view: slice(clip.sun, this.first + k), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
        ],
        ...prof.ts('heightfield'),
      });
      rp.setPipeline(this.pipe);
      rp.setBindGroup(0, r.globals.group(this.uses));
      rp.setBindGroup(1, this.bg[k]);
      for (const s of this.stands.values())
        if (this.inside(k, s.box)) {
          rp.setVertexBuffer(0, s.vb);
          rp.draw(4, s.n);
        }
      rp.end();
    }
  }
}
