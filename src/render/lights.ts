import type { Gpu } from '../gpu/device';
import type { Globals } from '../gpu/globals';
import { shader } from '../gpu/shader';
import type { Profiler } from '../gpu/profiler';
import type { Vec3 } from '../core/math';
import type { Renderer } from './renderer';

export interface LightDesc {
  type: 'point' | 'spot' | 'tube';
  pos: Vec3;
  color: Vec3;
  /** candela */
  intensity: number;
  radius: number;
  dir?: Vec3;
  inner?: number;
  outer?: number;
  size?: number;
  halfLength?: number;
  /** scaled by the street-light dimmer */
  street?: boolean;
  on?: boolean;
}

export const MAX_LIGHTS = 1024;

const CL = 16 * 9 * 24,
  STRIDE = 33;

/** Clustered lights. Static groups (per city tile) plus dynamic lights that callers mutate freely each frame. */
export class Lights {
  readonly groups = new Set<LightDesc[]>();
  readonly dynamic = new Set<LightDesc>();
  count = 0;
  private buf: GPUBuffer;
  private cl: GPUBuffer;
  private info: GPUBuffer;
  private cpu = new Float32Array(MAX_LIGHTS * 16);
  private pipe?: GPUComputePipeline;
  private uses!: Set<string>;
  private bg!: GPUBindGroup;

  constructor(
    private gpu: Gpu,
    private globals: Globals,
  ) {
    const d = gpu.device,
      B = GPUBufferUsage;
    this.buf = d.createBuffer({ label: 'lights', size: this.cpu.byteLength, usage: B.STORAGE | B.COPY_DST });
    this.cl = d.createBuffer({ label: 'clusters', size: CL * STRIDE * 4, usage: B.STORAGE | B.COPY_DST });
    this.info = d.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
    globals.set('lights', { buffer: this.buf });
    globals.set('clusters', { buffer: this.cl });
    const C = GPUShaderStage.COMPUTE,
      bgl = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: C, buffer: { type: 'read-only-storage' } },
          { binding: 1, visibility: C, buffer: { type: 'storage' } },
          { binding: 2, visibility: C, buffer: { type: 'uniform' } },
        ],
      });
    this.bg = d.createBindGroup({
      layout: bgl,
      entries: [this.buf, this.cl, this.info].map((b, i) => ({ binding: i, resource: { buffer: b } })),
    });
    const s = shader(d, '/src/render/clusters.wgsl');
    this.uses = s.uses;
    d.createComputePipelineAsync({
      label: 'clusters',
      layout: d.createPipelineLayout({ bindGroupLayouts: [globals.layout(s.uses), bgl] }),
      compute: { module: s.module },
    }).then(p => {
      this.pipe = p;
    });
  }

  record(enc: GPUCommandEncoder, r: Renderer, prof: Profiler) {
    const p = r.camera.pos,
      f = r.camera.fwd,
      street = r.env.streetLights,
      c = this.cpu;
    let n = 0;
    const cand: [number, LightDesc, number][] = [];
    const push = (l: LightDesc) => {
      if (l.on === false) return;
      const k = l.street ? street : 1;
      if (k <= 0.001) return;
      const dx = l.pos[0] - p[0],
        dy = l.pos[1] - p[1],
        dz = l.pos[2] - p[2],
        d = Math.hypot(dx, dy, dz);
      if (d - l.radius > 420) return;
      if (dx * f[0] + dy * f[1] + dz * f[2] < -l.radius) return;
      cand.push([d, l, k]);
    };
    for (const g of this.groups) for (const l of g) push(l);
    for (const l of this.dynamic) push(l);
    if (cand.length > MAX_LIGHTS) {
      cand.sort((a, b) => a[0] - b[0]);
      cand.length = MAX_LIGHTS;
    }
    for (const [d, l, k] of cand) {
      const o = n++ * 16,
        fade = Math.min(1, (420 - Math.max(0, d - l.radius)) / 60),
        I = (l.intensity * k * fade) / 100,
        di = l.dir ?? [0, -1, 0];
      c[o] = l.pos[0];
      c[o + 1] = l.pos[1];
      c[o + 2] = l.pos[2];
      c[o + 3] = l.radius;
      c[o + 4] = di[0];
      c[o + 5] = di[1];
      c[o + 6] = di[2];
      c[o + 7] = l.type === 'point' ? 0 : l.type === 'spot' ? 1 : 2;
      c[o + 8] = l.color[0] * I;
      c[o + 9] = l.color[1] * I;
      c[o + 10] = l.color[2] * I;
      c[o + 11] = l.size ?? 0.08;
      c[o + 12] = Math.cos(l.inner ?? 0.5);
      c[o + 13] = Math.cos(l.outer ?? 0.9);
      c[o + 14] = 0;
      c[o + 15] = l.halfLength ?? 0;
    }
    this.count = n;
    if (n) this.gpu.queue.writeBuffer(this.buf, 0, c, 0, n * 16);
    this.gpu.queue.writeBuffer(this.info, 0, new Uint32Array([n, 0, 0, 0]));
    if (!this.pipe) return;
    const cp = enc.beginComputePass({ label: 'clusters', ...prof.ts('clusters') });
    cp.setPipeline(this.pipe);
    cp.setBindGroup(0, this.globals.group(this.uses));
    cp.setBindGroup(1, this.bg);
    cp.dispatchWorkgroups(16 / 4, 9 / 3, 24 / 4);
    cp.end();
  }
}
