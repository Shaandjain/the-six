import type { Profiler } from '../gpu/profiler';
import { shader } from '../gpu/shader';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import type { HeightClipmap } from './clipmap';
import { group, slice } from './util';

const CAP = 8192;

/** Light that lamps throw on streets and facades, as top-down maps on the grids of clipmap levels 1 and 2 (hfSun layers
 *  2L..2L+3), so that rays pick it up and night streets glow back on to the walls. Redrawn when a level moves or when
 *  lamps come, go, move or change. */
export class LampMaps {
  static readonly layers = 4;
  active = false;
  redraws = 0;
  private buf: GPUBuffer;
  private cpu = new Float32Array(CAP * 16);
  private n = [0, 0];
  private key = NaN;
  private todo = [false, false];
  private pipe?: GPURenderPipeline;
  private uses: Set<string>;
  private bg: GPUBindGroup[];

  constructor(
    private r: Renderer,
    private clip: HeightClipmap,
  ) {
    const d = r.gpu.device,
      V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      B = GPUBufferUsage;
    this.buf = d.createBuffer({ label: 'gi-lamps', size: this.cpu.byteLength * 2, usage: B.STORAGE | B.COPY_DST });
    const l = d.createBindGroupLayout({
        label: 'gi-lamps',
        entries: [
          { binding: 0, visibility: V, buffer: { type: 'read-only-storage' } },
          { binding: 1, visibility: V, buffer: { type: 'uniform' } },
        ],
      }),
      s = shader(d, '/src/gi/lamps.wgsl');
    this.uses = s.uses;
    this.bg = [0, 1].map(k => {
      const u = d.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
      d.queue.writeBuffer(u, 0, new Uint32Array([k + 1, 0, 0, 0]));
      return group(
        d,
        l,
        { buffer: this.buf, offset: k * this.cpu.byteLength, size: this.cpu.byteLength },
        { buffer: u },
      );
    });
    const blend: GPUBlendState = {
        color: { srcFactor: 'one', dstFactor: 'one' },
        alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
      },
      t = { format: 'rgba16float' as const, blend };
    r.track(
      d
        .createRenderPipelineAsync({
          label: 'gi-lamps',
          layout: d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), l] }),
          vertex: { module: s.module, entryPoint: 'vs' },
          fragment: { module: s.module, entryPoint: 'fs', targets: [t, t] },
          primitive: { topology: 'triangle-strip' },
        })
        .then(p => {
          this.pipe = p;
        }),
    );
  }

  /** Fingerprint of everything that is on. Signs come on one by one and porch lamps follow the player, so the maps look
   *  for changes a few times a second. */
  private print() {
    let h = Math.round(this.r.env.streetLights * 40);
    for (const g of this.r.lights.groups)
      for (const l of g)
        if (l.on !== false)
          h =
            (Math.imul(h, 31) + Math.imul(l.pos[0] * 4, 7919) + Math.imul(l.pos[2] * 4, 104729) + (l.intensity >> 2)) |
            0;
    return h;
  }

  update() {
    const { r, clip } = this;
    if (!this.pipe) return;
    if (Number.isNaN(this.key) || r.frameNo % 15 === 0) {
      const key = this.print();
      if (key !== this.key) {
        this.key = key;
        this.todo = [true, true];
      }
    }
    for (const k of [0, 1]) if (clip.changed.includes(k + 1)) this.todo[k] = true;
    for (const k of [0, 1]) if (this.todo[k]) this.n[k] = this.gather(k, r.env.streetLights);
    this.active = this.n[0] + this.n[1] > 0;
    r.frame.f[r.frame.layout.offsets.probeInfo / 4 + 2] = this.active ? 1 : 0;
  }

  private gather(k: number, dim: number) {
    const [x, z, s] = this.clip.info[k + 1],
      e = s * this.clip.n,
      c = this.cpu;
    let n = 0;
    const add = (l: LightDesc) => {
      const I = (l.intensity * (l.street ? dim : 1)) / 100,
        R = l.radius,
        p = l.pos,
        D = l.dir ?? [0, -1, 0];
      if (
        l.on === false ||
        I <= 1e-4 ||
        n >= CAP ||
        p[0] + R < x ||
        p[0] - R > x + e ||
        p[2] + R < z ||
        p[2] - R > z + e
      )
        return;
      c.set(
        [
          p[0],
          p[1],
          p[2],
          R,
          D[0],
          D[1],
          D[2],
          l.type === 'spot' ? 1 : 0,
          l.color[0] * I,
          l.color[1] * I,
          l.color[2] * I,
          0,
          Math.cos(l.inner ?? 0.5),
          Math.cos(l.outer ?? 0.9),
          0,
          0,
        ],
        n++ * 16,
      );
    };
    for (const g of this.r.lights.groups) for (const l of g) add(l);
    if (n) this.r.gpu.queue.writeBuffer(this.buf, k * c.byteLength, c, 0, n * 16);
    return n;
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    const { r, clip } = this;
    if (!this.pipe) return;
    for (const k of [0, 1]) {
      if (!this.todo[k]) continue;
      this.todo[k] = false;
      this.redraws++;
      const rp = enc.beginRenderPass({
        label: 'gi-lamps',
        colorAttachments: [0, 1].map(i => ({
          view: slice(clip.sun, 2 * clip.L + 2 * k + i),
          clearValue: [0, 0, 0, -1000],
          loadOp: 'clear',
          storeOp: 'store',
        })),
        ...prof.ts('heightfield'),
      });
      if (this.n[k]) {
        rp.setPipeline(this.pipe);
        rp.setBindGroup(0, r.globals.group(this.uses));
        rp.setBindGroup(1, this.bg[k]);
        rp.draw(4, this.n[k]);
      }
      rp.end();
    }
  }
}
