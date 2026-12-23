import type { Gpu } from '../gpu/device';
import type { Globals } from '../gpu/globals';
import { shader } from '../gpu/shader';
import type { Profiler } from '../gpu/profiler';
import type { Mat4, Quat, Vec3 } from '../core/math';
import { packOct, toHalf } from '../core/math';
import { INSTANCE_BYTES } from './structs';

/** GPU-driven instancing. Meshes live in one shared vertex/index pool; a compute pass frustum-culls every active
 *  instance for the main view and each shadow cascade, picks LODs and appends to per-batch lists that are drawn with
 *  drawIndexedIndirect. */
export interface MeshId {
  firstIndex: number;
  count: number;
  baseVertex: number;
  radius: number;
  center: Vec3;
}

export interface PartDesc {
  surface: string;
  lods: { mesh: MeshId; maxDist: number }[];
  shadow?: boolean;
  shadowDist?: number;
}

export interface TypeDesc {
  name: string;
  parts: PartDesc[];
  radius?: number;
  center?: Vec3;
}

interface Batch {
  surface: string;
  mesh: MeshId;
  minD: number;
  maxD: number;
  mask: number;
}

interface MeshType {
  name: string;
  center: Vec3;
  radius: number;
  first: number;
  batches: Batch[];
  active: number;
}

export interface Block {
  type: number;
  first: number;
  count: number;
  active: boolean;
  dynamic: boolean;
  prev: number;
  pos?: Vec3;
  radius?: number;
}

/** 0 main view, 1..4 sun cascades, 5 neighbourhood of the camera (env cube) */
export const MAX_CULL_VIEWS = 6;

const CAP_VERT = 3_000_000,
  CAP_IDX = 9_000_000;

class Ranges {
  // first-fit free list
  private free: [number, number][];

  constructor(readonly cap: number) {
    this.free = [[0, cap]];
  }

  alloc(n: number): number {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f[1] >= n) {
        const o = f[0];
        f[0] += n;
        f[1] -= n;
        if (!f[1]) this.free.splice(i, 1);
        return o;
      }
    }
    throw new Error(`instance pool exhausted (${n})`);
  }

  release(o: number, n: number) {
    let i = this.free.findIndex(f => f[0] > o);
    if (i < 0) i = this.free.length;
    this.free.splice(i, 0, [o, n]);
    if (i + 1 < this.free.length && this.free[i][0] + this.free[i][1] === this.free[i + 1][0]) {
      this.free[i][1] += this.free[i + 1][1];
      this.free.splice(i + 1, 1);
    }
    if (i > 0 && this.free[i - 1][0] + this.free[i - 1][1] === this.free[i][0]) {
      this.free[i - 1][1] += this.free[i][1];
      this.free.splice(i, 1);
    }
  }
}

export class Instances {
  readonly vb: GPUBuffer;
  readonly ib: GPUBuffer;
  private inst: GPUBuffer;
  private prev: GPUBuffer;
  private cpu: Float32Array;
  private cpuU: Uint32Array;
  private prevCpu: Float32Array;
  private visible: GPUBuffer;
  args: GPUBuffer;
  private argsTpl: GPUBuffer;
  private jobs: GPUBuffer;
  private types: GPUBuffer;
  private batchBuf: GPUBuffer;
  private params: GPUBuffer;
  private nv = 0;
  private ni = 0;
  readonly typeList: MeshType[] = [];
  readonly byName = new Map<string, number>();
  private batches: Batch[] = [];
  private ranges: Ranges;
  private prevRanges: Ranges;
  readonly blocks = new Set<Block>();
  private dyn = new Set<Block>();
  private layoutDirty = true;
  private visCap = 0;
  private pipe!: GPUComputePipeline;
  private bgl!: GPUBindGroupLayout;
  private bg?: GPUBindGroup;
  drawGroup?: GPUBindGroup;
  numJobs = 0;
  numActive = 0;
  private argStride = 0;
  ready = false;
  private warned = false;

  constructor(
    private gpu: Gpu,
    private globals: Globals,
    private instLayout: GPUBindGroupLayout,
    readonly maxInstances = 420_000,
    readonly maxDynamic = 6000,
  ) {
    const d = gpu.device,
      B = GPUBufferUsage;
    this.vb = d.createBuffer({ label: 'pool-v', size: CAP_VERT * 32, usage: B.VERTEX | B.COPY_DST });
    this.ib = d.createBuffer({ label: 'pool-i', size: CAP_IDX * 4, usage: B.INDEX | B.COPY_DST });
    this.inst = d.createBuffer({
      label: 'instances',
      size: maxInstances * INSTANCE_BYTES,
      usage: B.STORAGE | B.COPY_DST,
    });
    this.prev = d.createBuffer({ label: 'prevXf', size: maxDynamic * 48, usage: B.STORAGE | B.COPY_DST });
    this.cpu = new Float32Array(maxInstances * 16);
    this.cpuU = new Uint32Array(this.cpu.buffer);
    this.prevCpu = new Float32Array(maxDynamic * 12);
    this.ranges = new Ranges(maxInstances);
    this.prevRanges = new Ranges(maxDynamic);
    const mk = (label: string, size: number, usage: number) => d.createBuffer({ label, size, usage });
    this.visible = mk('visible', 4 * 1024, B.STORAGE);
    this.args = mk('args', 20, B.STORAGE | B.INDIRECT | B.COPY_DST);
    this.argsTpl = mk('argsTpl', 20, B.COPY_SRC | B.COPY_DST);
    this.jobs = mk('jobs', 16 * 65536, B.STORAGE | B.COPY_DST);
    this.types = mk('types', 32 * 1024, B.STORAGE | B.COPY_DST);
    this.batchBuf = mk('batches', 16 * 4096, B.STORAGE | B.COPY_DST);
    this.params = mk('cullParams', 16 + MAX_CULL_VIEWS * 112, B.UNIFORM | B.COPY_DST);
    const C = GPUShaderStage.COMPUTE,
      ro = { type: 'read-only-storage' as const };
    this.bgl = d.createBindGroupLayout({
      label: 'cull',
      entries: [
        { binding: 0, visibility: C, buffer: ro },
        { binding: 1, visibility: C, buffer: ro },
        { binding: 2, visibility: C, buffer: ro },
        { binding: 3, visibility: C, buffer: ro },
        { binding: 4, visibility: C, buffer: { type: 'storage' } },
        { binding: 5, visibility: C, buffer: { type: 'storage' } },
        { binding: 6, visibility: C, buffer: { type: 'uniform' } },
      ],
    });
    const s = shader(d, '/src/render/cull.wgsl');
    d.createComputePipelineAsync({
      label: 'cull',
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.bgl] }),
      compute: { module: s.module },
    }).then(p => {
      this.pipe = p;
      this.ready = true;
    });
  }

  /** Upload a mesh in the 32-byte 'mesh' vertex format. */
  addMesh(vertices: ArrayBufferView, indices: Uint32Array | Uint16Array): MeshId {
    const n = vertices.byteLength / 32,
      idx = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
    if (this.nv + n > CAP_VERT || this.ni + idx.length > CAP_IDX) throw new Error('mesh pool full');
    const f = new Float32Array(vertices.buffer, vertices.byteOffset, n * 8);
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const v = f[i * 8 + k];
        if (v < mn[k]) mn[k] = v;
        if (v > mx[k]) mx[k] = v;
      }
    const c: Vec3 = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    let r = 0;
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(f[i * 8] - c[0], f[i * 8 + 1] - c[1], f[i * 8 + 2] - c[2]));
    this.gpu.queue.writeBuffer(
      this.vb,
      this.nv * 32,
      vertices.buffer as ArrayBuffer,
      vertices.byteOffset,
      vertices.byteLength,
    );
    this.gpu.queue.writeBuffer(this.ib, this.ni * 4, idx.buffer as ArrayBuffer, idx.byteOffset, idx.byteLength);
    const m: MeshId = { firstIndex: this.ni, count: idx.length, baseVertex: this.nv, radius: r, center: c };
    this.nv += n;
    this.ni += idx.length;
    return m;
  }

  defineType(t: TypeDesc): number {
    const first = this.batches.length;
    const list: Batch[] = [];
    let R = t.radius ?? 0,
      C = t.center;
    if (!C) {
      const m = t.parts[0].lods[0].mesh;
      C = m.center;
    }
    if (!R)
      for (const p of t.parts)
        for (const l of p.lods)
          R = Math.max(
            R,
            l.mesh.radius + Math.hypot(l.mesh.center[0] - C[0], l.mesh.center[1] - C[1], l.mesh.center[2] - C[2]),
          );
    for (const p of t.parts) {
      let min = 0;
      for (const l of p.lods) {
        const sh = p.shadow !== false;
        const sd = p.shadowDist ?? 140;
        if (sh && min < sd && l.maxDist > sd) {
          list.push(
            { surface: p.surface, mesh: l.mesh, minD: min, maxD: sd, mask: 0b111111 },
            { surface: p.surface, mesh: l.mesh, minD: sd, maxD: l.maxDist, mask: 0b100001 },
          );
        } else
          list.push({
            surface: p.surface,
            mesh: l.mesh,
            minD: min,
            maxD: l.maxDist,
            mask: sh && min < sd ? 0b111111 : 0b100001,
          });
        min = l.maxDist;
      }
    }
    this.batches.push(...list);
    const id = this.typeList.length;
    this.typeList.push({ name: t.name, center: C, radius: R, first, batches: list, active: 0 });
    this.byName.set(t.name, id);
    this.layoutDirty = true;
    return id;
  }

  typeId(name: string) {
    const i = this.byName.get(name);
    if (i === undefined) throw new Error('unknown instance type ' + name);
    return i;
  }

  /** Reserve `count` instances of a type. dynamic blocks get motion vectors and are expected to be rewritten every
   *  frame. */
  addBlock(type: number, count: number, dynamic = false): Block {
    const b: Block = {
      type,
      first: this.ranges.alloc(count),
      count,
      active: true,
      dynamic,
      prev: dynamic ? this.prevRanges.alloc(count) : -1,
    };
    for (let i = 0; i < count; i++) {
      const o = (b.first + i) * 16;
      this.cpu.fill(0, o, o + 12);
      this.cpuU[o + 12] = 0xffffffff;
      this.cpuU[o + 13] = 0;
      this.cpuU[o + 14] = 1;
      this.cpuU[o + 15] = dynamic ? b.prev + i : 0xffffffff;
    }
    this.blocks.add(b);
    if (dynamic) this.dyn.add(b);
    this.typeList[type].active += count;
    this.layoutDirty = true;
    return b;
  }

  removeBlock(b: Block) {
    if (!this.blocks.delete(b)) return;
    this.dyn.delete(b);
    this.ranges.release(b.first, b.count);
    if (b.dynamic) this.prevRanges.release(b.prev, b.count);
    this.typeList[b.type].active -= b.count;
    this.layoutDirty = true;
  }

  /** Set transform from position/quaternion/scale. flags bit0 = hidden. */
  set(b: Block, i: number, p: Vec3, q: Quat, s: number | Vec3 = 1, tint = 0xffffffff, seed = 0, hidden = false) {
    const [x, y, z, w] = q,
      sx = typeof s === 'number' ? s : s[0],
      sy = typeof s === 'number' ? s : s[1],
      sz = typeof s === 'number' ? s : s[2],
      o = (b.first + i) * 16,
      c = this.cpu;
    c[o] = (1 - 2 * (y * y + z * z)) * sx;
    c[o + 1] = 2 * (x * y - z * w) * sy;
    c[o + 2] = 2 * (x * z + y * w) * sz;
    c[o + 3] = p[0];
    c[o + 4] = 2 * (x * y + z * w) * sx;
    c[o + 5] = (1 - 2 * (x * x + z * z)) * sy;
    c[o + 6] = 2 * (y * z - x * w) * sz;
    c[o + 7] = p[1];
    c[o + 8] = 2 * (x * z - y * w) * sx;
    c[o + 9] = 2 * (y * z + x * w) * sy;
    c[o + 10] = (1 - 2 * (x * x + y * y)) * sz;
    c[o + 11] = p[2];
    this.cpuU[o + 12] = tint >>> 0;
    this.cpuU[o + 13] = seed >>> 0;
    this.cpuU[o + 14] = hidden ? 1 : 0;
  }

  setMat(b: Block, i: number, m: Mat4, tint = 0xffffffff, seed = 0, hidden = false) {
    const o = (b.first + i) * 16,
      c = this.cpu;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) c[o + r * 4 + k] = m[k * 4 + r];
    this.cpuU[o + 12] = tint >>> 0;
    this.cpuU[o + 13] = seed >>> 0;
    this.cpuU[o + 14] = hidden ? 1 : 0;
  }

  hide(b: Block, i: number, hidden: boolean) {
    this.cpuU[(b.first + i) * 16 + 14] = hidden ? 1 : 0;
  }

  /** Push a block's CPU data to the GPU (static blocks: once after set(); dynamic blocks are uploaded automatically
   *  each frame). */
  commit(b: Block) {
    const n = b.count;
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const v = this.cpu[(b.first + i) * 16 + k * 4 + 3];
        if (v < mn[k]) mn[k] = v;
        if (v > mx[k]) mx[k] = v;
      }
    b.pos = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    b.radius = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2;
    this.gpu.queue.writeBuffer(this.inst, b.first * INSTANCE_BYTES, this.cpu, b.first * 16, n * 16);
  }

  /** Teleport: forget the previous transform so no motion blur streak appears. */
  resetMotion(b: Block) {
    if (b.dynamic)
      for (let i = 0; i < b.count; i++)
        this.prevCpu.set(this.cpu.subarray((b.first + i) * 16, (b.first + i) * 16 + 12), (b.prev + i) * 12);
  }

  private layoutBatches() {
    const d = this.gpu.device,
      nb = this.batches.length;
    this.argStride = nb;
    if (!nb) return;
    const tpl = new Uint32Array(nb * MAX_CULL_VIEWS * 5),
      bt = new Float32Array(nb * 4),
      btU = new Uint32Array(bt.buffer),
      ty = new Float32Array(this.typeList.length * 8),
      tyU = new Uint32Array(ty.buffer);
    let off = 0;
    this.typeList.forEach((t, ti) => {
      ty.set([...t.center, t.radius], ti * 8);
      tyU[ti * 8 + 4] = t.first;
      tyU[ti * 8 + 5] = t.batches.length;
      t.batches.forEach((b, k) => {
        const i = t.first + k;
        bt[i * 4] = b.minD;
        bt[i * 4 + 1] = b.maxD;
        btU[i * 4 + 2] = b.mask;
        btU[i * 4 + 3] = i;
        for (let v = 0; v < MAX_CULL_VIEWS; v++) {
          const o = (v * nb + i) * 5;
          tpl[o] = b.mesh.count;
          tpl[o + 2] = b.mesh.firstIndex;
          tpl[o + 3] = b.mesh.baseVertex;
          tpl[o + 4] = off;
          if ((b.mask >> v) & 1) off += t.active;
        }
      });
    });
    if (off > this.visCap || !this.visCap) {
      this.visible.destroy();
      this.visCap = Math.max(65536, Math.ceil(off * 1.35));
      this.visible = d.createBuffer({ label: 'visible', size: this.visCap * 4, usage: GPUBufferUsage.STORAGE });
      this.bg = undefined;
    }
    if (this.args.size !== tpl.byteLength) {
      this.args.destroy();
      this.argsTpl.destroy();
      this.args = d.createBuffer({
        label: 'args',
        size: tpl.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
      });
      this.argsTpl = d.createBuffer({
        label: 'argsTpl',
        size: tpl.byteLength,
        usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      this.bg = undefined;
    }
    const q = this.gpu.queue;
    q.writeBuffer(this.argsTpl, 0, tpl);
    q.writeBuffer(this.batchBuf, 0, bt);
    q.writeBuffer(this.types, 0, ty);
    this.layoutDirty = false;
    if (!this.bg) {
      this.bg = d.createBindGroup({
        label: 'cull',
        layout: this.bgl,
        entries: [this.inst, this.jobs, this.types, this.batchBuf, this.args, this.visible, this.params].map(
          (b, i) => ({ binding: i, resource: { buffer: b } }),
        ),
      });
      this.drawGroup = d.createBindGroup({
        label: 'instances',
        layout: this.instLayout,
        entries: [this.inst, this.visible, this.prev].map((b, i) => ({ binding: i, resource: { buffer: b } })),
      });
    }
  }

  /** views[0] = main camera, 1..4 = cascades, 5 = env-cube neighbourhood (range limits the distance). camPos drives LOD
   *  for all views. */
  cull(
    enc: GPUCommandEncoder,
    views: { planes: Float32Array; range?: number }[],
    camPos: Vec3,
    prof: Profiler,
    lodScale = 1,
    maxDist = 2500,
  ) {
    const q = this.gpu.queue;
    if (this.layoutDirty) this.layoutBatches();
    if (this.dyn.size) {
      for (const b of this.dyn) {
        q.writeBuffer(this.prev, b.prev * 48, this.prevCpu, b.prev * 12, b.count * 12);
        q.writeBuffer(this.inst, b.first * INSTANCE_BYTES, this.cpu, b.first * 16, b.count * 16);
        for (let i = 0; i < b.count; i++) {
          const s = (b.first + i) * 16,
            o = (b.prev + i) * 12;
          for (let k = 0; k < 12; k++) this.prevCpu[o + k] = this.cpu[s + k];
        }
      }
    }
    if (!this.ready || !this.bg || !this.batches.length) return;
    const J = this.jobData;
    let n = 0,
      act = 0;
    for (const b of this.blocks) {
      if (!b.active) continue;
      if (!b.dynamic && b.pos && Math.hypot(b.pos[0] - camPos[0], b.pos[2] - camPos[2]) - b.radius! > maxDist) continue;
      act += b.count;
      for (let i = 0; i < b.count; i += 64) {
        if (n >= 65535) {
          if (!this.warned) {
            console.warn('cull job overflow');
            this.warned = true;
          }
          break;
        }
        J[n * 4] = b.first + i;
        J[n * 4 + 1] = Math.min(64, b.count - i);
        J[n * 4 + 2] = b.type;
        n++;
      }
    }
    this.numJobs = n;
    this.numActive = act;
    if (!n) return;
    q.writeBuffer(this.jobs, 0, J, 0, n * 4);
    const P = new Float32Array(4 + MAX_CULL_VIEWS * 28),
      PU = new Uint32Array(P.buffer);
    PU[0] = Math.min(views.length, MAX_CULL_VIEWS);
    PU[1] = this.argStride;
    P[2] = lodScale;
    views.slice(0, MAX_CULL_VIEWS).forEach((v, i) => {
      P.set(v.planes, 4 + i * 28);
      P.set(camPos, 4 + i * 28 + 24);
      P[4 + i * 28 + 27] = v.range ?? 1e9;
    });
    q.writeBuffer(this.params, 0, P);
    enc.copyBufferToBuffer(this.argsTpl, 0, this.args, 0, this.args.size);
    const c = enc.beginComputePass({ label: 'cull', ...prof.ts('cull') });
    c.setPipeline(this.pipe);
    c.setBindGroup(0, this.bg);
    c.dispatchWorkgroups(n);
    c.end();
  }

  private jobData = new Uint32Array(65536 * 4);

  /** Iterate drawable batches of one surface for a view: cb(byte offset into args). */
  forBatches(surface: string, viewIdx: number, cb: (off: number) => void) {
    if (!this.drawGroup || !this.numJobs) return;
    for (const t of this.typeList) {
      if (!t.active) continue;
      for (let k = 0; k < t.batches.length; k++) {
        const b = t.batches[k];
        if (b.surface === surface && (b.mask >> viewIdx) & 1) cb((viewIdx * this.argStride + t.first + k) * 20);
      }
    }
  }
}

/** Helper to assemble 32-byte 'mesh' vertices with indices. Colour alpha carries baked AO. */
export class MeshBuilder {
  f = new Float32Array(8 * 512);
  u = new Uint32Array(this.f.buffer);
  idx: number[] = [];
  n = 0;

  vert(p: Vec3, nrm: Vec3, uv: [number, number] = [0, 0], mat = 0, color = 0xffffffff, tan: Vec3 = [1, 0, 0]): number {
    if ((this.n + 1) * 8 > this.f.length) {
      const g = new Float32Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    const o = this.n * 8;
    this.f[o] = p[0];
    this.f[o + 1] = p[1];
    this.f[o + 2] = p[2];
    this.u[o + 3] = packOct(nrm[0], nrm[1], nrm[2]);
    this.u[o + 4] = packOct(tan[0], tan[1], tan[2]);
    this.u[o + 5] = (toHalf(uv[0]) | (toHalf(uv[1]) << 16)) >>> 0;
    this.u[o + 6] = color >>> 0;
    this.u[o + 7] = mat >>> 0;
    return this.n++;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }

  /** axis-aligned box, uv in metres */
  box(c: Vec3, h: Vec3, mat = 0, color = 0xffffffff) {
    const F: [Vec3, Vec3, Vec3][] = [
      [
        [1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ],
      [
        [-1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, -1],
      ],
      [
        [0, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
      ],
      [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, -1],
        [-1, 0, 0],
        [0, 1, 0],
      ],
    ];
    for (const [n, t, b] of F) {
      const s = (v: Vec3) => Math.abs(v[0]) * h[0] + Math.abs(v[1]) * h[1] + Math.abs(v[2]) * h[2],
        hn = s(n),
        ht = s(t),
        hb = s(b);
      const P = (i: number, j: number): Vec3 => [
        c[0] + n[0] * hn + t[0] * ht * i + b[0] * hb * j,
        c[1] + n[1] * hn + t[1] * ht * i + b[1] * hb * j,
        c[2] + n[2] * hn + t[2] * ht * i + b[2] * hb * j,
      ];
      const v = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => this.vert(P(i, j), n, [(i + 1) * ht, (1 - j) * hb], mat, color, t));
      this.quad(v[0], v[1], v[2], v[3]);
    }
  }

  /** cylinder along +Y (r0 bottom, r1 top) */
  cylinder(c: Vec3, r0: number, r1: number, h: number, seg = 12, mat = 0, color = 0xffffffff, caps = true) {
    const sl = (r0 - r1) / h,
      first = this.n;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2,
        x = Math.cos(a),
        z = Math.sin(a),
        l = Math.hypot(1, sl);
      this.vert([c[0] + x * r0, c[1], c[2] + z * r0], [x / l, sl / l, z / l], [a * r0, h], mat, color, [-z, 0, x]);
      this.vert([c[0] + x * r1, c[1] + h, c[2] + z * r1], [x / l, sl / l, z / l], [a * r1, 0], mat, color, [-z, 0, x]);
    }
    for (let i = 0; i < seg; i++) {
      const o = first + i * 2;
      this.quad(o, o + 1, o + 3, o + 2);
    }
    if (caps)
      for (const [y, r, s] of [
        [c[1] + h, r1, 1],
        [c[1], r0, -1],
      ] as const) {
        if (r < 1e-4) continue;
        const m = this.vert([c[0], y, c[2]], [0, s, 0], [0, 0], mat, color);
        const f = this.n;
        for (let i = 0; i <= seg; i++) {
          const a = (i / seg) * Math.PI * 2;
          this.vert(
            [c[0] + Math.cos(a) * r, y, c[2] + Math.sin(a) * r],
            [0, s, 0],
            [Math.cos(a) * r, Math.sin(a) * r],
            mat,
            color,
          );
        }
        for (let i = 0; i < seg; i++) s > 0 ? this.tri(m, f + i + 1, f + i) : this.tri(m, f + i, f + i + 1);
      }
  }

  build() {
    return { vertices: this.f.slice(0, this.n * 8), indices: new Uint32Array(this.idx) };
  }
}
