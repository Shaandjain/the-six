/** Per-pass GPU timings via timestamp queries (100 us quantisation unless Chrome runs with
 *  --enable-dawn-features=allow_unsafe_apis / webgpu developer features). */
export class Profiler {
  private qs?: GPUQuerySet;
  private res?: GPUBuffer;
  private pool: GPUBuffer[] = [];
  private made = 0;
  private names: string[] = [];
  private n = 0;
  private cap = 96;
  readonly ms: Record<string, number> = {};
  enabled = true;
  cpu: Record<string, number> = {};
  /** measure one frame in `every`: resolving timestamps makes the GPU wait on M2 and later, so the game samples
   *  sparsely */
  every = 1;
  private frame = 0;
  private on = true;
  /** first pass begin to last pass end, the honest GPU frame time (passes overlap, their sum does not mean much) */
  span = 0;

  constructor(private d: GPUDevice) {
    if (!d.features.has('timestamp-query')) {
      this.enabled = false;
      return;
    }
    this.qs = d.createQuerySet({ type: 'timestamp', count: this.cap * 2 });
    this.res = d.createBuffer({ size: this.cap * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  }

  begin() {
    this.n = 0;
    this.names.length = 0;
    this.on = this.frame++ % this.every === 0;
  }

  /** Spread into a pass descriptor: enc.beginRenderPass({ ..., ...prof.ts('shadow') }). Repeated names accumulate. */
  ts(name: string): { timestampWrites?: GPURenderPassTimestampWrites } {
    if (!this.enabled || !this.on || !this.qs || this.n >= this.cap) return {};
    const i = this.n++;
    this.names.push(name);
    return { timestampWrites: { querySet: this.qs, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } };
  }

  end(enc: GPUCommandEncoder): (() => void) | undefined {
    // all read-back buffers are in flight: skip this frame
    if (!this.enabled || !this.n || (!this.pool.length && this.made >= 8)) return;
    const b =
      this.pool.pop() ??
      (this.made++,
      this.d.createBuffer({ size: this.cap * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }));
    enc.resolveQuerySet(this.qs!, 0, this.n * 2, this.res!, 0);
    enc.copyBufferToBuffer(this.res!, 0, b, 0, this.n * 16);
    const names = [...this.names];
    return () => {
      b.mapAsync(GPUMapMode.READ, 0, names.length * 16)
        .then(() => {
          const q = new BigUint64Array(b.getMappedRange(0, names.length * 16));
          const acc: Record<string, number> = {};
          let lo = q[0],
            hi = q[1];
          names.forEach((k, i) => {
            const a = q[i * 2],
              z = q[i * 2 + 1];
            acc[k] = (acc[k] ?? 0) + Math.max(0, Number(z - a) / 1e6);
            if (a < lo) lo = a;
            if (z > hi) hi = z;
          });
          const sp = Number(hi - lo) / 1e6;
          if (sp > 0 && sp < 1000) this.span = this.span ? this.span * 0.8 + sp * 0.2 : sp;
          for (const k in acc) this.ms[k] = this.ms[k] === undefined ? acc[k] : this.ms[k] * 0.9 + acc[k] * 0.1;
          b.unmap();
          this.pool.push(b);
        })
        .catch(() => {});
    };
  }

  get total() {
    return Object.values(this.ms).reduce((a, b) => a + b, 0);
  }
}
