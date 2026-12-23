/** Everything too thin or too far for triangles: wires, poles beyond their last mesh level, points of light. One
 *  storage buffer each, up to three draws per tile. */
import { aabbInFrustum, frustumPlanes, type Vec3 } from '../core/math';
import { shader } from '../gpu/shader';
import { boxDist } from '../render/statics';
import type { Renderer } from '../render/renderer';
import type { Tables } from './tables';

export interface Rib {
  a: Vec3;
  b: Vec3;
  ra: number;
  rb: number;
  sag: number;
  fin: number;
  /** visible from .. to metres */
  near: number;
  far: number;
  /** bare copper that catches the sun */
  bright?: boolean;
}

export interface Spark {
  p: Vec3;
  d: Vec3;
  cd: number;
  code: number;
  /** live record of a signal, seed of a lit sign */
  live: number;
  near: number;
  far: number;
  /** lens radius m */
  r: number;
}

export type Span = readonly [from: number, to: number];

interface Range {
  first: number;
  count: number;
  near: number;
}

export interface FarTile {
  wires: Range;
  poles: Range;
  sparks: Range;
  min: Vec3;
  max: Vec3;
}

type Pack<Q> = (q: Q, f: Float32Array, u: Uint32Array, o: number, i: number) => void;

const CAP_RIBS = 120_000,
  CAP_SPARKS = 24_000,
  WORDS = 12,
  BYTES = WORDS * 4;

const NONE: Range = { first: 0, count: 0, near: 0 };

/** premultiplied colour over the picture; points of light have alpha 0 and add */
const OVER: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'zero', dstFactor: 'one' },
};

/** first-fit ranges */
class Heap {
  private free: [first: number, count: number][];

  constructor(n: number) {
    this.free = [[0, n]];
  }

  take(n: number) {
    const f = this.free.find(q => q[1] >= n);
    if (!f) return -1;
    const first = f[0];
    f[0] += n;
    f[1] -= n;
    return first;
  }

  give(first: number, n: number) {
    const all = [...this.free.filter(q => q[1]), [first, n] as [number, number]].sort((a, b) => a[0] - b[0]);
    this.free = [];
    for (const q of all) {
      const l = this.free.at(-1);
      if (l && l[0] + l[1] === q[0]) l[1] += q[1];
      else this.free.push(q);
    }
  }
}

const packRib: Pack<Rib> = (q, f, u, o, i) => {
  f.set(q.a, o);
  f[o + 3] = q.ra;
  f.set(q.b, o + 4);
  f[o + 7] = q.rb;
  f[o + 8] = q.sag;
  f[o + 10] = q.near;
  f[o + 11] = q.far;
  u[o + 9] = q.fin | (((i * 97) & 255) << 8) | (q.bright ? 0x10000 : 0); // finish, phase of its swing, bright
};

const packSpark: Pack<Spark> = (q, f, u, o) => {
  f.set(q.p, o);
  f[o + 3] = q.cd;
  f.set(q.d, o + 4);
  u[o + 7] = q.code;
  u[o + 8] = q.live;
  f[o + 9] = q.near;
  f[o + 10] = q.far;
  f[o + 11] = q.r;
};

export function createFar(r: Renderer, T: Tables) {
  const d = r.gpu.device,
    tiles = new Set<FarTile>(),
    stats = { ribs: 0, draws: 0 };
  const store = (label: string, n: number) => ({
    heap: new Heap(n),
    buf: d.createBuffer({ label, size: n * BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
  });
  const ribs = store('props-ribs', CAP_RIBS),
    sparks = store('props-sparks', CAP_SPARKS),
    s = shader(d, '/src/props/far.wgsl');
  const layout = d.createBindGroupLayout({
    label: 'props-far',
    entries: [0, 1, 2, 3].map(binding => ({
      binding,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: { type: 'read-only-storage' as const },
    })),
  });
  const group = d.createBindGroup({
    layout,
    entries: [ribs.buf, sparks.buf, T.tab, T.data].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const pipe = (vs: string, fs: string) => {
    const made: { p?: GPURenderPipeline } = {};
    r.track(
      d
        .createRenderPipelineAsync({
          label: 'props ' + vs,
          layout: d.createPipelineLayout({ bindGroupLayouts: [r.globals.layout(s.uses), layout] }),
          vertex: { module: s.module, entryPoint: vs },
          fragment: {
            module: s.module,
            entryPoint: fs,
            targets: [{ format: 'rgba16float', blend: OVER }, { format: 'rg16float' }],
          },
          depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
        })
        .then(
          p => {
            made.p = p;
          },
          e => console.error('[props] far pass: ' + e.message),
        ),
    );
    return made;
  };
  const forRibs = pipe('vsRib', 'fsRib'),
    forSparks = pipe('vsSpark', 'fsSpark');

  const upload = <Q extends { near: number }>(to: typeof ribs, list: readonly Q[], pack: Pack<Q>): Range => {
    if (!list.length) return NONE;
    const first = to.heap.take(list.length);
    if (first < 0) {
      console.warn(`[props] ${to.buf.label} is full`);
      return NONE;
    }
    const f = new Float32Array(list.length * WORDS),
      u = new Uint32Array(f.buffer);
    list.forEach((q, i) => pack(q, f, u, i * WORDS, i));
    d.queue.writeBuffer(to.buf, first * BYTES, f);
    return { first, count: list.length, near: Math.min(...list.map(q => q.near)) };
  };
  const blank = (to: typeof ribs, { first, count }: Range, [from, end]: Span) => {
    if (count && end > from)
      d.queue.writeBuffer(to.buf, (first + from) * BYTES, new Float32Array((end - from) * WORDS));
  };

  r.install({
    name: 'props-far',
    stage: 'transparent',
    order: -10,
    record(enc, r, prof) {
      if (!forRibs.p || !forSparks.p || !tiles.size) return;
      const { pos, viewProj } = r.camera,
        planes = frustumPlanes(viewProj),
        T = r.targets;
      const reach = (t: FarTile) =>
        Math.hypot(...[0, 2].map(k => Math.max(Math.abs(pos[k] - t.min[k]), Math.abs(pos[k] - t.max[k]))));
      const seen = [...tiles]
        .filter(t => aabbInFrustum(planes, t.min, t.max))
        .map(t => ({ t, near: boxDist(pos, t.min, t.max), far: reach(t) }))
        .sort((a, b) => a.near - b.near);
      if (!seen.length) return;
      const rp = enc.beginRenderPass({
        label: 'props-far',
        ...prof.ts('props-far'),
        colorAttachments: [T.hdr, T.gVelocity].map(q => ({
          view: q.view,
          loadOp: 'load' as const,
          storeOp: 'store' as const,
        })),
        depthStencilAttachment: { view: T.depth.view, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      stats.ribs = stats.draws = 0;
      /** steps = pieces along each strip, handed to the vertex shader through the first vertex index */
      const strips = (q: Range, steps: number) => {
        rp.draw(steps * 6, q.count, steps * 6000, q.first);
        stats.draws++;
        stats.ribs += steps * q.count;
      };
      rp.setBindGroup(0, r.globals.group(s.uses));
      rp.setBindGroup(1, group);
      rp.setPipeline(forRibs.p);
      for (const { t, near, far } of seen) {
        if (t.wires.count) strips(t.wires, near < 70 ? 14 : near < 180 ? 8 : near < 420 ? 4 : 2);
        if (t.poles.count && far > t.poles.near) strips(t.poles, 1);
      }
      rp.setPipeline(forSparks.p);
      for (const { t, far } of seen)
        if (t.sparks.count && far > t.sparks.near) {
          rp.draw(6, t.sparks.count, 0, t.sparks.first);
          stats.draws++;
        }
      rp.end();
    },
  });
  return {
    stats,
    add(wires: readonly Rib[], poles: readonly Rib[], points: readonly Spark[]): FarTile {
      const min: Vec3 = [1e9, 1e9, 1e9],
        max: Vec3 = [-1e9, -1e9, -1e9];
      const grow = (p: Vec3, r: number) => {
        for (const k of [0, 1, 2]) {
          min[k] = Math.min(min[k], p[k] - r);
          max[k] = Math.max(max[k], p[k] + r);
        }
      };
      for (const { a, b, sag } of [...wires, ...poles]) {
        grow(a, 0.3);
        grow(b, 0.3);
        if (sag) grow([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], 0.3);
      }
      for (const q of points) grow(q.p, 0.5);
      const t: FarTile = {
        wires: upload(ribs, wires, packRib),
        poles: upload(ribs, poles, packRib),
        sparks: upload(sparks, points, packSpark),
        min,
        max,
      };
      tiles.add(t);
      return t;
    },
    /** stops drawing some of the poles and points of a tile: what was knocked over */
    hide(t: FarTile, poles: Span, points: Span) {
      blank(ribs, t.poles, poles);
      blank(sparks, t.sparks, points);
    },
    remove(t: FarTile) {
      if (!tiles.delete(t)) return;
      for (const q of [t.wires, t.poles]) if (q.count) ribs.heap.give(q.first, q.count);
      if (t.sparks.count) sparks.heap.give(t.sparks.first, t.sparks.count);
    },
  };
}
