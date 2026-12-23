import { clamp, smoothstep, type Vec3 } from '../core/math';
import type { FxMarker } from '../game/api';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import type { FxGpu } from './gpu';
import { group, layout } from './util';

export type MarkerKind = 'checkpoint' | 'goal' | 'pickup' | 'gate';

const MAX = 32,
  HDR: GPUTextureFormat = 'rgba16float',
  ADD: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  },
  OVER: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' },
  };

/** Yellow and green of the subway lines, red of the streetcars, as light (linear) */
const LOOK: Record<MarkerKind, { id: number; color: Vec3; top: number }> = {
  checkpoint: { id: 0, color: [1, 0.55, 0.02], top: 9 },
  goal: { id: 1, color: [0.1, 1, 0.3], top: 14 },
  pickup: { id: 2, color: [1, 0.12, 0.06], top: 14 },
  gate: { id: 3, color: [1, 0.55, 0.02], top: 9 },
};

interface Item {
  p: Vec3;
  kind: MarkerKind;
  radius: number;
  color: Vec3;
  yaw: number;
  show: number;
  age: number;
  gone: boolean;
  light: LightDesc;
}

/** Places the mission wants the player to go to: a ring of light thrown on the road and slim ribbons beside it
 *  (marker.wgsl) */
export class Markers {
  private items: Item[] = [];
  private f = new Float32Array(MAX * 16);
  private buf: GPUBuffer;
  private g!: GPUBindGroup;
  private n = 0;

  constructor(
    private r: Renderer,
    gpu: FxGpu,
  ) {
    const d = r.gpu.device,
      l = layout(d, 'r d x x', GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
      code = '/src/fx/marker.wgsl',
      depth = (depthCompare: GPUCompareFunction): GPUDepthStencilState => ({
        format: 'depth32float',
        depthCompare,
        depthWriteEnabled: false,
      });
    this.buf = d.createBuffer({
      label: 'fx-markers',
      size: this.f.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const ring = gpu.pipe(
        code,
        l,
        'vsRing',
        'fsRing',
        [{ format: HDR, blend: ADD }],
        depth('always'),
        { PART: 0 },
        'front',
      ),
      ribbon = gpu.pipe(code, l, 'vsRibbon', 'fsRibbon', [{ format: HDR, blend: OVER }], depth('greater-equal'), {
        PART: 1,
      });
    r.install({
      name: 'fx-markers',
      stage: 'upload',
      update: (_, dt) => this.upload(dt),
      resize: () => {
        const T = r.targets;
        this.g = group(d, l, this.buf, T.depth.view, T.gAlbedo.view, T.gNormal.view);
      },
    });
    gpu.extra.push({
      active: () => this.n > 0,
      draw: rp => {
        for (const [p, count, inst] of [
          [ring, 14, this.n],
          [ribbon, 4, this.n * 2],
        ] as const)
          if (p.pipe) {
            rp.setPipeline(p.pipe);
            rp.setBindGroup(0, r.globals.group(p.uses));
            rp.setBindGroup(1, this.g);
            rp.draw(count, inst);
          }
      },
    });
  }

  add(p: Vec3, o: { kind: MarkerKind; radius: number; color?: Vec3; yaw?: number }): FxMarker {
    const k = LOOK[o.kind],
      color = o.color ?? k.color,
      it: Item = {
        p: [...p],
        kind: o.kind,
        radius: o.radius,
        color,
        yaw: o.yaw ?? 0,
        show: 0,
        age: Math.random() * 6,
        gone: false,
        light: {
          type: 'tube',
          pos: [p[0], p[1] + 3, p[2]],
          dir: [0, 1, 0],
          halfLength: 2.5,
          color,
          intensity: 0,
          radius: 16,
          size: 0.15,
        },
      };
    this.items.push(it);
    this.r.lights.dynamic.add(it.light);
    return {
      move: (q, yaw) => {
        it.p = [...q];
        if (yaw !== undefined) it.yaw = yaw;
      },
      remove: () => {
        it.gone = true;
      },
    };
  }

  private upload(dt: number) {
    const c = this.r.camera.pos,
      night = this.r.env.night,
      bright = 1 / Math.max(1e-6, this.r.exposure.value),
      f = this.f;
    for (const it of this.items) {
      it.show = clamp(it.show + (it.gone ? -dt / 0.35 : dt / 0.6));
      it.age += dt;
      const d = Math.hypot(it.p[0] - c[0], it.p[2] - c[2]);
      it.light.pos = [it.p[0], it.p[1] + 3, it.p[2]];
      it.light.intensity = 26 * night * it.show;
      it.light.on = d < 140 && it.light.intensity > 0.2 && it.kind !== 'gate' && it.kind !== 'checkpoint';
    }
    for (const it of this.items) if (it.gone && it.show <= 0) this.r.lights.dynamic.delete(it.light);
    this.items = this.items.filter(it => !it.gone || it.show > 0);
    const near = this.items
      .map(it => ({ it, d: Math.hypot(it.p[0] - c[0], it.p[2] - c[2]) }))
      .sort((a, b) => b.d - a.d)
      .slice(-MAX);
    this.n = near.length;
    near.forEach(({ it, d }, i) => {
      const o = i * 16,
        pair = it.kind === 'gate' || it.kind === 'checkpoint';
      f.set(it.p, o);
      f[o + 3] = it.radius;
      f.set(it.color, o + 4);
      f[o + 7] = bright * (1.7 - 0.6 * night);
      f[o + 8] = it.yaw;
      f[o + 9] = LOOK[it.kind].id;
      f[o + 10] = smoothstep(0, 1, it.show);
      f[o + 11] = it.age;
      f[o + 12] = pair ? 0.25 + 0.75 * smoothstep(5, 16, d) : smoothstep(8, 25, d);
      f[o + 13] = d;
      f[o + 14] = LOOK[it.kind].top * (it.radius < 2 ? 0.45 : 1);
      f[o + 15] = 0;
    });
    if (this.n) this.r.gpu.queue.writeBuffer(this.buf, 0, f, 0, this.n * 16);
  }

  clear() {
    for (const it of this.items) this.r.lights.dynamic.delete(it.light);
    this.items = [];
  }

  dispose() {
    this.clear();
    this.r.remove('fx-markers');
    this.buf.destroy();
  }
}
