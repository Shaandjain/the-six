import type { Gpu } from '../gpu/device';
import type { Vec3 } from '../core/math';

/** Static world-space meshes (terrain, roads, buildings, landmarks): one vertex + index buffer each, CPU frustum culled
 *  per view. */
export interface StaticMesh {
  surface: string;
  vb: GPUBuffer;
  ib: GPUBuffer;
  /** first index: several meshes may share one pair of buffers (city tiles) */
  first?: number;
  count: number;
  min: Vec3;
  max: Vec3;
  shadow: boolean;
  hf: boolean;
  cube: boolean;
  visible: boolean;
  /** drawn only while the camera distance to the box is inside [near, far) metres */
  near: number;
  far: number;
  tag?: string;
  bytes: number;
}

export interface StaticInput {
  surface: string;
  vertices: ArrayBufferView;
  indices: Uint32Array | Uint16Array;
  min: Vec3;
  max: Vec3;
  shadow?: boolean;
  hf?: boolean;
  cube?: boolean;
  near?: number;
  far?: number;
  tag?: string;
}

export class Statics {
  readonly list = new Set<StaticMesh>();
  version = 0;
  bytes = 0;
  constructor(private gpu: Gpu) {}

  add(m: StaticInput): StaticMesh {
    const d = this.gpu.device,
      idx = m.indices instanceof Uint32Array ? m.indices : new Uint32Array(m.indices);
    const vb = d.createBuffer({
      label: `static:${m.tag ?? m.surface}`,
      size: Math.max(32, m.vertices.byteLength),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    const ib = d.createBuffer({
      label: `static-i:${m.tag ?? m.surface}`,
      size: Math.max(12, idx.byteLength),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    this.gpu.queue.writeBuffer(vb, 0, m.vertices.buffer as ArrayBuffer, m.vertices.byteOffset, m.vertices.byteLength);
    this.gpu.queue.writeBuffer(ib, 0, idx.buffer as ArrayBuffer, idx.byteOffset, idx.byteLength);
    const s: StaticMesh = {
      surface: m.surface,
      vb,
      ib,
      count: idx.length,
      min: m.min,
      max: m.max,
      shadow: m.shadow ?? true,
      hf: m.hf ?? false,
      cube: m.cube ?? true,
      visible: true,
      near: m.near ?? 0,
      far: m.far ?? Infinity,
      tag: m.tag,
      bytes: vb.size + ib.size,
    };
    this.list.add(s);
    this.bytes += s.bytes;
    this.version++;
    return s;
  }

  remove(s: StaticMesh) {
    if (this.list.delete(s)) {
      s.vb.destroy();
      s.ib.destroy();
      this.bytes -= s.bytes;
      this.version++;
    }
  }
}

export const boxDist = (p: Vec3, mn: Vec3, mx: Vec3) =>
  Math.hypot(
    Math.max(mn[0] - p[0], 0, p[0] - mx[0]),
    Math.max(mn[1] - p[1], 0, p[1] - mx[1]),
    Math.max(mn[2] - p[2], 0, p[2] - mx[2]),
  );

/** Helper to assemble 32-byte 'world' vertices. */
export class WorldMeshBuilder {
  private f = new Float32Array(8 * 1024);
  private u = new Uint32Array(this.f.buffer);
  private i: number[] = [];
  n = 0;
  min: Vec3 = [Infinity, Infinity, Infinity];
  max: Vec3 = [-Infinity, -Infinity, -Infinity];

  vert(x: number, y: number, z: number, nrm: number, u: number, v: number, mat: number, extra = 0): number {
    if ((this.n + 1) * 8 > this.f.length) {
      const g = new Float32Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    const o = this.n * 8;
    this.f[o] = x;
    this.f[o + 1] = y;
    this.f[o + 2] = z;
    this.u[o + 3] = nrm;
    this.f[o + 4] = u;
    this.f[o + 5] = v;
    this.u[o + 6] = mat;
    this.u[o + 7] = extra;
    const a = this.min,
      b = this.max;
    if (x < a[0]) a[0] = x;
    if (y < a[1]) a[1] = y;
    if (z < a[2]) a[2] = z;
    if (x > b[0]) b[0] = x;
    if (y > b[1]) b[1] = y;
    if (z > b[2]) b[2] = z;
    return this.n++;
  }

  tri(a: number, b: number, c: number) {
    this.i.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number) {
    this.i.push(a, b, c, a, c, d);
  }

  build() {
    return { vertices: this.f.slice(0, this.n * 8), indices: new Uint32Array(this.i), min: this.min, max: this.max };
  }
}
