/** Draws people: a compute pass poses every skeleton once per frame, one surface draws all modules (clothes, heads,
 *  hair, bags) of all people with its own instance lists per view. The simulation fills one 28-float record per person
 *  (see rig.wgsl) and a list of attachments that only changes with the outfit. */
import { frustumPlanes } from '../core/math';
import type { Renderer } from '../render/renderer';
import type { PassKind } from '../render/surfaces';
import { JOINTS, LODS, type Assets, type Mod } from './assets';

export const MAXP = 320,
  REC = 28;

/** joints x 2 vec4f, root, spare */
const STRIDE = 58,
  SLOTS = 14,
  ATT = 8,
  LIST = 24000,
  VIEWS = 4;

/** One module on one person. Colours are sRGB 0xBBGGRR | alpha << 24 as unpack4x8unorm reads them. */
export interface Attachment {
  mod: Mod;
  c0: number;
  c1: number;
  c2: number;
  pat: number;
  tuck?: number;
  hide?: number;
  /** not drawn beyond LOD0 (1) or LOD1 (2) */
  near?: 1 | 2;
}

interface Draw {
  mod: Mod;
  lod: number;
  first: number;
  n: number;
}

export class PeopleGpu {
  /** per person: root xyz yaw | height girth head swing | clip a | clip b | overlay, contact shadow | look, body, flags
   *  | tilt, ground normal */
  readonly rec = new Float32Array(MAXP * REC);
  /** metres at which LOD0, LOD1 end and people disappear, for the default lens */
  range = [9, 30, 180];
  shadowRange = 85;
  /** drawn people, triangles and draws of the last frame */
  stats = { people: 0, tris: 0, draws: 0 };
  private atts = new Uint32Array(MAXP * SLOTS * ATT);
  private mods = new Int16Array(MAXP * SLOTS).fill(-1);
  private nears = new Uint8Array(MAXP * SLOTS);
  private count = new Uint8Array(MAXP);
  private lod = new Uint8Array(MAXP);
  private live = 0;
  private dirty = [MAXP * SLOTS, 0];
  private list = new Uint32Array(LIST);
  private draws: Draw[][] = Array.from({ length: VIEWS }, () => []);
  private feet = { first: 0, n: 0 };
  private bins: Int32Array;
  private cur = 0;
  private bPeople: GPUBuffer;
  private bAtt: GPUBuffer;
  private bPose: GPUBuffer;
  private bList: GPUBuffer;
  private bRig: GPUBuffer;
  private group: GPUBindGroup;
  private poseGroup: GPUBindGroup;
  private rig = new ArrayBuffer(16 + 84 * 16);

  constructor(
    private r: Renderer,
    readonly a: Assets,
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      S = GPUShaderStage,
      mk = (label: string, size: number, usage: number) =>
        d.createBuffer({ label: 'people-' + label, size, usage: usage | B.COPY_DST }),
      ro: GPUBufferBindingLayout = { type: 'read-only-storage' };
    this.bPeople = mk('records', this.rec.byteLength, B.STORAGE);
    this.bAtt = mk('attachments', this.atts.byteLength, B.STORAGE);
    this.bPose = mk('pose', 2 * MAXP * STRIDE * 16, B.STORAGE | B.COPY_SRC);
    this.bList = mk('list', this.list.byteLength, B.STORAGE);
    this.bRig = mk('rig', this.rig.byteLength, B.UNIFORM);
    for (let i = 0; i < MAXP; i++) this.rec[i * REC + 3] = 1e7;
    new Float32Array(this.rig, 16).set(a.rest);
    this.bins = new Int32Array(a.list.length * LODS);
    const l = d.createBindGroupLayout({
      label: 'people',
      entries: [
        ...[0, 1, 2, 4].map(binding => ({ binding, visibility: S.VERTEX | S.FRAGMENT, buffer: ro })),
        { binding: 3, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'uniform' } },
        ...[5, 6].map(binding => ({
          binding,
          visibility: S.FRAGMENT,
          texture: { viewDimension: '2d-array' as const },
        })),
        { binding: 7, visibility: S.FRAGMENT, sampler: {} },
      ],
    });
    this.group = d.createBindGroup({
      layout: l,
      entries: [this.bAtt, this.bPose, this.bList, this.bRig, this.bPeople]
        .map((buffer, binding) => ({ binding, resource: { buffer } as GPUBindingResource }))
        .concat([
          { binding: 5, resource: a.nrm },
          { binding: 6, resource: a.msk },
          {
            binding: 7,
            resource: d.createSampler({
              magFilter: 'linear',
              minFilter: 'linear',
              mipmapFilter: 'linear',
              maxAnisotropy: 4,
            }),
          },
        ]),
    });
    const c = d.createBindGroupLayout({
      label: 'people-pose',
      entries: [0, 1, 2, 3, 4].map(binding => ({
        binding,
        visibility: S.COMPUTE,
        buffer: binding === 3 ? { type: 'uniform' as const } : binding === 4 ? { type: 'storage' as const } : ro,
      })),
    });
    this.poseGroup = d.createBindGroup({
      layout: c,
      entries: [this.bPeople, a.quats, a.hips, this.bRig, this.bPose].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
    const defines = { JOINTS: JOINTS + 'u', STRIDE: STRIDE + 'u', MAXP: MAXP + 'u' },
      pose = r.compute('/src/people/pose.wgsl', [c], defines),
      group3 = { layout: l, group: () => this.group };
    r.surfaces.register({
      name: 'people',
      code: '/src/people/people.surface.wgsl',
      cull: 'none',
      passes: ['gbuffer', 'shadow'],
      order: 15,
      defines,
      group3,
      custom: (rp, kind, view) => this.draw(rp, kind, view),
      vertex: [
        {
          arrayStride: 32,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'snorm16x2' },
            { shaderLocation: 2, offset: 16, format: 'uint8x4' },
            { shaderLocation: 3, offset: 20, format: 'unorm8x4' },
            { shaderLocation: 4, offset: 24, format: 'unorm16x2' },
            { shaderLocation: 5, offset: 28, format: 'uint32' },
          ],
        },
      ],
    });
    r.surfaces.register({
      name: 'people_foot',
      code: '/src/people/foot.surface.wgsl',
      cull: 'none',
      passes: ['decal'],
      order: 40,
      defines,
      group3,
      vertex: [],
      custom: rp => {
        if (this.feet.n) {
          rp.draw(18, this.feet.n, 0, this.feet.first);
          r.stats.drawCalls++;
        }
      },
    });
    r.install({
      name: 'people',
      stage: 'upload',
      record: (enc, _r, prof) => {
        this.cull();
        this.upload();
        if (!pose.pipe || !this.live) return;
        const p = enc.beginComputePass({ label: 'people-pose', ...prof.ts('people') });
        p.setPipeline(pose.pipe);
        p.setBindGroup(0, r.globals.group(pose.uses));
        p.setBindGroup(1, this.poseGroup);
        p.dispatchWorkgroups(Math.ceil(this.live / 16));
        p.end();
      },
    });
  }

  /** joints of everybody as drawn, for measurements: half `half` is this frame */
  get poseBuffer() {
    return this.bPose;
  }

  get half() {
    return this.cur;
  }

  /** outfit of a slot; marks the pose history as new */
  dress(i: number, list: Attachment[]) {
    const n = Math.min(SLOTS, list.length),
      u = this.atts,
      f = new Float32Array(u.buffer);
    this.count[i] = n;
    this.lod[i] = 2;
    for (let k = 0; k < n; k++) {
      const s = i * SLOTS + k,
        o = s * ATT,
        t = list[k];
      this.mods[s] = t.mod.id;
      this.nears[s] = t.near ?? 0;
      u[o] = i;
      u[o + 1] = t.c0;
      u[o + 2] = t.c1;
      u[o + 3] = t.c2;
      u[o + 4] = t.pat;
      u[o + 5] = t.mod.tex;
      f[o + 6] = t.tuck ?? 0;
      u[o + 7] = t.hide ?? 0;
    }
    this.dirty = [Math.min(this.dirty[0], i * SLOTS), Math.max(this.dirty[1], i * SLOTS + n)];
    this.live = Math.max(this.live, i + 1);
    this.rec[i * REC + 23] = 1;
  }

  clear(i: number) {
    this.count[i] = 0;
    this.rec[i * REC + 3] = 1e7;
    while (this.live > 0 && !this.count[this.live - 1]) this.live--;
  }

  private upload() {
    const q = this.r.gpu.queue,
      h = new Uint32Array(this.rig),
      f = new Float32Array(this.rig);
    this.cur ^= 1;
    h[0] = this.live;
    h[1] = this.cur;
    f[2] = this.r.env.seconds % 4096;
    f[3] = this.r.env.wind.speed;
    q.writeBuffer(this.bRig, 0, this.rig);
    if (this.live) q.writeBuffer(this.bPeople, 0, this.rec, 0, this.live * REC);
    for (let i = 0; i < this.live; i++) this.rec[i * REC + 23] = 0;
    if (this.dirty[1] > this.dirty[0]) {
      q.writeBuffer(
        this.bAtt,
        this.dirty[0] * ATT * 4,
        this.atts,
        this.dirty[0] * ATT,
        (this.dirty[1] - this.dirty[0]) * ATT,
      );
      this.dirty = [MAXP * SLOTS, 0];
    }
  }

  /** who is on screen or throws a shadow into it, at which LOD: fills the instance lists */
  private cull() {
    const { r, rec, bins, a } = this,
      cam = r.camera,
      S = r.shadows,
      zoom = Math.tan(cam.fovY / 2) / Math.tan((25 * Math.PI) / 180),
      [r0, r1, r2] = this.range;
    let at = 0;
    const st = this.stats;
    st.people = st.tris = st.draws = 0;
    const reach =
      1.9 * Math.min(8, 1 / Math.max(0.1, r.env.lightDir[1] / Math.hypot(r.env.lightDir[0], r.env.lightDir[2], 1e-6)));
    const dist = new Float32Array(this.live);
    for (let i = 0; i < this.live; i++) {
      const o = i * REC,
        d = this.count[i]
          ? Math.hypot(rec[o] - cam.pos[0], rec[o + 1] + 0.9 - cam.pos[1], rec[o + 2] - cam.pos[2])
          : 1e9;
      dist[i] = d;
      const z = d * zoom,
        l = this.lod[i],
        k = 1.08;
      this.lod[i] = z < (l === 0 ? r0 * k : r0) ? 0 : z < (l <= 1 ? r1 * k : r1) ? 1 : 2;
    }
    for (let v = 0; v < VIEWS; v++) {
      const list = this.draws[v];
      list.length = 0;
      if (v > S.count) continue;
      const planes = v ? S.planes[v - 1] : frustumPlanes(cam.viewProj),
        lo = v > 1 ? S.splits[v - 2] * 0.92 - reach : -1,
        hi = v ? Math.min(this.shadowRange, S.splits[v - 1] + reach) : r2 / zoom,
        coarser = v > 2 ? 1 : 0; /* near shadows need the mesh that is seen, or it shadows itself */
      bins.fill(0);
      const seen: number[] = [];
      for (let i = 0; i < this.live; i++) {
        const d = dist[i];
        if (d > hi || d < lo || (!v && d < 0.6)) continue;
        const o = i * REC,
          x = rec[o],
          y = rec[o + 1] + 1,
          z = rec[o + 2];
        let ok = true;
        for (let p = 0; p < 24 && ok; p += 4)
          ok = planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] > -1.6;
        if (ok) {
          seen.push(i);
          const l = Math.min(2, this.lod[i] + coarser);
          for (let k = i * SLOTS, e = k + this.count[i]; k < e; k++)
            if (!this.nears[k] || l < this.nears[k]) bins[this.mods[k] * LODS + l]++;
        }
      }
      if (!v) {
        st.people = seen.length;
        this.feet.first = at;
        for (const i of seen) if (dist[i] < 70 && at < LIST) this.list[at++] = i;
        this.feet.n = at - this.feet.first;
      }
      for (let b = 0; b < bins.length; b++)
        if (bins[b]) {
          const n = Math.min(bins[b], LIST - at),
            mod = a.list[(b / LODS) | 0],
            lod = b % LODS;
          if (n > 0 && mod.lod[lod][1]) {
            list.push({ mod, lod, first: at, n });
            st.tris += (n * mod.lod[lod][1]) / 3;
            st.draws++;
            bins[b] = at;
            at += n;
          } else bins[b] = -1;
        } else bins[b] = -1;
      for (const i of seen) {
        const l = Math.min(2, this.lod[i] + coarser);
        for (let k = i * SLOTS, e = k + this.count[i]; k < e; k++)
          if (!this.nears[k] || l < this.nears[k]) {
            const b = this.mods[k] * LODS + l;
            if (bins[b] >= 0 && bins[b] < LIST) this.list[bins[b]++] = k;
          }
      }
    }
    if (at) r.gpu.queue.writeBuffer(this.bList, 0, this.list, 0, at);
  }

  private draw(rp: GPURenderPassEncoder, _k: PassKind, view: number | undefined) {
    const list = view === undefined ? undefined : this.draws[view];
    if (!list?.length) return;
    rp.setVertexBuffer(0, this.a.vb);
    rp.setIndexBuffer(this.a.ib, 'uint16');
    for (const { mod, lod, first, n } of list) {
      const [i, c, v] = mod.lod[lod];
      rp.drawIndexed(c, n, i, v, first);
    }
    this.r.stats.drawCalls += list.length;
  }
}
