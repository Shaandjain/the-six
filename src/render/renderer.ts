import type { Gpu } from '../gpu/device';
import { Globals } from '../gpu/globals';
import { StructData } from '../gpu/layout';
import { Profiler } from '../gpu/profiler';
import { shader, type Defines } from '../gpu/shader';
import { makeTex, mipCount, TU, type Tex } from '../gpu/textures';
import { blame } from '../core/blame';
import { aabbInFrustum, clamp, frustumPlanes, mat4, v3, type Mat4, type Vec3 } from '../core/math';
import { buildMaterialBuffer } from '../materials/table';
import { Env } from './env';
import { Camera, FrameLayout, TOGGLE, type FrameData } from './frame';
import { Instances, MAX_CULL_VIEWS } from './instances';
import { Lights } from './lights';
import { Shadows } from './shadows';
import { boxDist, Statics, type StaticMesh } from './statics';
import { BoxLayout, BuildingLayout } from './structs';
import { Surfaces, type PassKind, type Surface } from './surfaces';
import { createTargets, destroyTargets, type Targets } from './targets';
import { SkyLayout } from '../sky/params';

/** Fixed order of work inside a frame. */
export const STAGES = [
  'upload',
  'cull',
  'heightfield',
  'shadow',
  'gbuffer',
  'hzb',
  'sky',
  'gi',
  'reflection',
  'clusters',
  'lighting',
  'transparent',
  'taa',
  'post',
  'tonemap',
  'overlay',
] as const;

export type Stage = (typeof STAGES)[number];

export interface RenderPass {
  /** installing a pass with an existing name replaces it (that is how modules take over from the built-in fallbacks) */
  name: string;
  stage: Stage;
  /** order inside the stage, low first */
  order?: number;
  enabled?: boolean;
  /** CPU work before the frame uniforms are uploaded: may write r.frame fields, r.env photometry, buffers */
  update?(r: Renderer, dt: number): void;
  record?(enc: GPUCommandEncoder, r: Renderer, prof: Profiler): void;
  /** quality preset changed (also called once on install) */
  quality?(r: Renderer): void;
  /** render or output size changed; r.targets is already the new set */
  resize?(r: Renderer): void;
  dispose?(): void;
}

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];

/** A moving occluder: cars, streetcars, people. Push into r.boxes every frame during update(). */
export interface OBoxDesc {
  pos: Vec3;
  yaw: number;
  half: Vec3;
  color?: Vec3;
  rough?: number;
  emit?: number;
}

export const MAX_BOXES = 128;

export interface DrawView {
  offset: number;
  planes: Float32Array;
  pos: Vec3;
}

export interface FullscreenPipe {
  pipe?: GPURenderPipeline;
  uses: Set<string>;
}

const VIEW_STRIDE = 256,
  MAX_VIEWS = 96;

const halton = (i: number, b: number) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

export class Renderer {
  readonly globals: Globals;
  readonly prof: Profiler;
  readonly surfaces: Surfaces;
  readonly statics: Statics;
  readonly instances: Instances;
  readonly shadows: Shadows;
  readonly lights: Lights;
  readonly env = new Env();
  readonly camera = new Camera();
  readonly frame: FrameData;
  targets!: Targets;
  frameNo = 0;
  toggles = 0x7fffffff & ~TOGGLE.SPLIT_GI;
  debugView = 0;
  /** internal resolution / output resolution */
  renderScale = 1;
  outW = 0;
  outH = 0;
  /** written by the exposure pass: scene radiance is multiplied by `value` before the tone curve. ev = EV100, comp =
   *  user compensation in stops */
  readonly exposure = { value: 1, prev: 1, ev: 12, comp: 0, auto: true };
  /** instance LOD distance multiplier (>1 = switch earlier) and draw distance for props */
  lodScale = 1;
  instanceRange = 1600;
  quality: Quality = 'high';
  /** dynamic occluders for GI/AO/reflections; cleared after every frame, sorted by distance, first 128 kept */
  readonly boxes: OBoxDesc[] = [];
  stats = { drawCalls: 0, statics: 0, tris: 0, gpuMs: 0, cpuMs: 0, dt: 0 };
  /** apis of installed render modules by name (materials, sky, gi, facades, props, vegetation, landmarks, ...), filled
   *  by src/main.ts and lab pages */
  readonly modules: Record<string, any> = {};
  /** world position the height clipmap / probes centre on; defaults to the camera */
  focus: Vec3 | null = null;
  readonly canvasView = () => this.gpu.ctx.getCurrentTexture().createView();
  private passes: RenderPass[] = [];
  private frameBuf: GPUBuffer;
  private viewBuf: GPUBuffer;
  private viewCpu = new Float32Array((VIEW_STRIDE / 4) * MAX_VIEWS);
  private viewN = 0;
  readonly viewGroup: GPUBindGroup;
  private bySurface = new Map<string, StaticMesh[]>();
  private bySurfaceVersion = -1;
  private jitter: [number, number] = [0, 0];
  private pj: [number, number] = [0, 0];
  buildingBuf: GPUBuffer;
  private boxBuf: GPUBuffer;
  private boxCpu = new Float32Array(MAX_BOXES * 12);
  private busy: Promise<unknown>[] = [];

  constructor(readonly gpu: Gpu) {
    const d = gpu.device,
      B = GPUBufferUsage;
    this.globals = new Globals(d);
    this.prof = new Profiler(d);
    this.surfaces = new Surfaces(gpu, this.globals);
    this.statics = new Statics(gpu);
    this.instances = new Instances(gpu, this.globals, this.surfaces.instLayout);
    this.shadows = new Shadows(d);
    this.lights = new Lights(gpu, this.globals);
    this.frame = new StructData(FrameLayout);
    this.frameBuf = d.createBuffer({ label: 'frame', size: FrameLayout.size, usage: B.UNIFORM | B.COPY_DST });
    this.viewBuf = d.createBuffer({ label: 'views', size: VIEW_STRIDE * MAX_VIEWS, usage: B.UNIFORM | B.COPY_DST });
    this.viewGroup = d.createBindGroup({
      label: 'views',
      layout: this.surfaces.viewLayout,
      entries: [{ binding: 0, resource: { buffer: this.viewBuf, size: 224 } }],
    });
    this.buildingBuf = d.createBuffer({ label: 'buildings', size: BuildingLayout.size, usage: B.STORAGE | B.COPY_DST });
    this.boxBuf = d.createBuffer({ label: 'boxes', size: BoxLayout.size * MAX_BOXES, usage: B.STORAGE | B.COPY_DST });
    const g = this.globals,
      S = (o: GPUSamplerDescriptor) => d.createSampler(o),
      lin = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' } as const,
      rep = { addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' } as const;
    g.set('frame', { buffer: this.frameBuf });
    g.set('sampRepeat', S({ ...lin, ...rep, maxAnisotropy: 8 }));
    g.set('sampClamp', S(lin));
    g.set('sampNearest', S({}));
    g.set('sampShadow', S({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }));
    g.set('shadowMap', this.shadows.tex.view);
    g.set('materials', { buffer: buildMaterialBuffer(d) });
    g.set('buildings', { buffer: this.buildingBuf });
    g.set('boxes', { buffer: this.boxBuf });
    this.placeholders();
    this.installBase();
    d.addEventListener('uncapturederror', e => this.leaveOut(e.error.message));
  }

  /** WebGPU drops a whole frame when one draw in it is invalid. When that repeats frame after frame, take the layer
   *  that causes it out and go on: a street without cars beats a black screen. The first error switches on tracing for
   *  a while, so that the next ones name the surface they come from. gpu/device.ts has logged the error itself. */
  private leaveOut(msg: string) {
    this.traceUntil = performance.now() + 3000;
    const names = [...msg.replaceAll('\0', '').matchAll(/RenderPipeline "([^"]+)"|> "([^"]+)"/g)].map(
      m => m[1] ?? m[2],
    ); // Dawn ends labels with a NUL
    for (const n of names) {
      const i = n.lastIndexOf('.'),
        s = this.surfaces.all.get(n.slice(0, i)),
        kind = n.slice(i + 1) as PassKind;
      if (!s?.pipes.has(kind)) continue;
      if (this.repeats(n, 4)) {
        s.pipes.delete(kind);
        console.error(`[renderer] ${n} is left out from now on: its draws are invalid`);
      }
      return;
    }
    for (const n of names) {
      const p = this.pass(n);
      if (p) {
        this.failed(p, 8);
        return;
      }
    } // patient: up to three untraced frames are still on their way when tracing starts
  }

  private faults = new Map<string, { n: number; t: number }>();
  private traceUntil = 0;

  private repeats(key: string, limit: number) {
    const t = performance.now(),
      f = this.faults.get(key),
      n = f && t - f.t < 1500 ? f.n + 1 : 1;
    this.faults.set(key, { n, t });
    return n >= limit;
  }

  private failed(p: RenderPass, limit: number) {
    if (
      p.enabled !== false &&
      this.repeats(p.name, limit) &&
      !['gbuffer', 'lighting', 'taa', 'tonemap'].includes(p.name)
    ) {
      p.enabled = false;
      console.error(`[renderer] pass ${p.name} is switched off: it keeps failing`);
    }
  }

  /** One pass must not take the game down either when its script throws. */
  private guarded(p: RenderPass, what: () => void) {
    try {
      what();
    } catch (e) {
      console.error(`[renderer] pass ${p.name}:`, e);
      this.failed(p, 4);
    }
  }

  /** Track async loading so tools can wait for a complete picture: r.track(fetch(...)). */
  track<T>(p: Promise<T>): Promise<T> {
    this.busy.push(p);
    p.finally(() => {
      this.busy = this.busy.filter(x => x !== p);
    }).catch(() => {});
    return p;
  }

  get loading() {
    return this.busy.length + this.surfaces.pending;
  }

  setBuildings(b: GPUBuffer) {
    this.buildingBuf = b;
    this.globals.set('buildings', { buffer: b });
  }

  // ---- passes
  install(p: RenderPass): RenderPass {
    const i = this.passes.findIndex(q => q.name === p.name);
    if (i >= 0) {
      this.passes[i].dispose?.();
      this.passes.splice(i, 1);
    }
    this.passes.push(p);
    this.passes.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || (a.order ?? 0) - (b.order ?? 0));
    p.quality?.(this);
    if (this.targets) p.resize?.(this);
    return p;
  }

  remove(name: string) {
    const i = this.passes.findIndex(q => q.name === name);
    if (i >= 0) {
      this.passes[i].dispose?.();
      this.passes.splice(i, 1);
    }
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q;
    for (const p of this.passes) p.quality?.(this);
  }

  pass(name: string) {
    return this.passes.find(p => p.name === name);
  }

  /** Fullscreen fragment pipeline: group 0 = globals the shader #uses, group 1 = `layout`. Entry points vsFull / fs. */
  fullscreen(
    code: string,
    layout: GPUBindGroupLayout,
    targets: (GPUTextureFormat | GPUColorTargetState)[],
    defines: Defines = {},
    o: { depth?: GPUDepthStencilState; fs?: string } = {},
  ): FullscreenPipe {
    const d = this.gpu.device,
      s = shader(d, code, defines),
      out: FullscreenPipe = { uses: s.uses };
    this.track(
      d
        .createRenderPipelineAsync({
          label: code,
          layout: d.createPipelineLayout({ bindGroupLayouts: [this.globals.layout(s.uses), layout] }),
          vertex: { module: s.module, entryPoint: 'vsFull' },
          fragment: {
            module: s.module,
            entryPoint: o.fs ?? 'fs',
            targets: targets.map(t => (typeof t === 'string' ? { format: t } : t)),
          },
          depthStencil: o.depth,
        })
        .then(
          p => {
            out.pipe = p;
          },
          e => console.error(`[pipeline] ${code}: ${e.message}`),
        ),
    );
    return out;
  }

  /** Compute pipeline: group 0 = globals, group 1.. = `layouts`. */
  compute(
    code: string,
    layouts: GPUBindGroupLayout[],
    defines: Defines = {},
    entry = 'main',
  ): { pipe?: GPUComputePipeline; uses: Set<string> } {
    const d = this.gpu.device,
      s = shader(d, code, defines),
      out: { pipe?: GPUComputePipeline; uses: Set<string> } = { uses: s.uses };
    this.track(
      d
        .createComputePipelineAsync({
          label: `${code}:${entry}`,
          layout: d.createPipelineLayout({ bindGroupLayouts: [this.globals.layout(s.uses), ...layouts] }),
          compute: { module: s.module, entryPoint: entry },
        })
        .then(
          p => {
            out.pipe = p;
          },
          e => console.error(`[pipeline] ${code}:${entry}: ${e.message}`),
        ),
    );
    return out;
  }

  // ---- views and drawing
  /** Allocate a view uniform for this frame. kind: 0 main, 1 shadow, 2 height clipmap, 3 env cube. */
  view(vp: Mat4, pos: Vec3, kind: number, prevVp: Mat4 = vp, vpNJ: Mat4 = vp, planes?: Float32Array): DrawView {
    if (this.viewN >= MAX_VIEWS) throw new Error('too many views in one frame');
    const i = this.viewN++,
      o = (i * VIEW_STRIDE) / 4,
      c = this.viewCpu;
    c.set(vp, o);
    c.set(prevVp, o + 16);
    c.set(vpNJ, o + 32);
    c[o + 48] = pos[0];
    c[o + 49] = pos[1];
    c[o + 50] = pos[2];
    c[o + 51] = 1;
    c[o + 52] = kind;
    c[o + 53] = c[o + 54] = c[o + 55] = 0;
    this.gpu.queue.writeBuffer(this.viewBuf, i * VIEW_STRIDE, c, o, 56);
    return { offset: i * VIEW_STRIDE, planes: planes ?? frustumPlanes(vp), pos };
  }

  /** Draw everything registered for a pass kind. instView: 0 main, 1..4 cascades, 5 env cube neighbourhood, undefined =
   *  no instances. */
  draw(rp: GPURenderPassEncoder, kind: PassKind, v: DrawView, instView?: number, filter?: (m: StaticMesh) => boolean) {
    if (this.bySurfaceVersion !== this.statics.version) {
      this.bySurface.clear();
      for (const m of this.statics.list) {
        let a = this.bySurface.get(m.surface);
        if (!a) this.bySurface.set(m.surface, (a = []));
        a.push(m);
      }
      this.bySurfaceVersion = this.statics.version;
    }
    const st = this.stats,
      cam = this.camera.pos;
    let list: Surface[] = [];
    for (const s of this.surfaces.all.values()) if (s.pipes.has(kind)) list.push(s);
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const trace = performance.now() < this.traceUntil;
    for (const s of list) {
      const pp = this.surfaces.pipe(s, kind);
      if (!pp) continue;
      let bound = false;
      if (trace) rp.pushDebugGroup(`${s.name}.${kind}`);
      const bind = () => {
        if (bound) return;
        bound = true;
        rp.setPipeline(pp.pipe);
        rp.setBindGroup(0, this.globals.group(pp.uses));
        rp.setBindGroup(1, this.viewGroup, [v.offset]);
        if (!s.instanced) rp.setBindGroup(2, this.surfaces.emptyGroup);
        if (s.group3) rp.setBindGroup(3, s.group3.group());
      };
      if (s.custom) {
        bind();
        s.custom(rp, kind, instView);
      } else if (!s.instanced)
        for (const m of this.bySurface.get(s.name) ?? []) {
          if (!m.visible || (filter && !filter(m)) || !aabbInFrustum(v.planes, m.min, m.max)) continue;
          if (m.near > 0 || m.far < Infinity) {
            const D = boxDist(cam, m.min, m.max);
            if (D < m.near || D >= m.far) continue;
          }
          bind();
          rp.setVertexBuffer(0, m.vb);
          rp.setIndexBuffer(m.ib, 'uint32');
          rp.drawIndexed(m.count, 1, m.first ?? 0);
          st.drawCalls++;
          st.statics++;
          st.tris += m.count / 3;
        }
      else if (instView !== undefined && this.instances.drawGroup)
        this.instances.forBatches(s.name, instView, off => {
          if (!bound) {
            bind();
            rp.setBindGroup(2, this.instances.drawGroup!);
            rp.setVertexBuffer(0, this.instances.vb);
            rp.setIndexBuffer(this.instances.ib, 'uint32');
          }
          rp.drawIndexedIndirect(this.instances.args, off);
          st.drawCalls++;
        });
      if (trace) rp.popDebugGroup();
    }
  }

  // ---- sizing
  resize(outW: number, outH: number, scale = this.renderScale) {
    outW = Math.max(16, Math.round(outW));
    outH = Math.max(16, Math.round(outH));
    const w = Math.max(16, Math.round((outW * scale) / 2) * 2),
      h = Math.max(16, Math.round((outH * scale) / 2) * 2);
    if (this.targets && this.outW === outW && this.outH === outH && this.targets.w === w && this.targets.h === h)
      return;
    const old = this.targets,
      same = !!old && this.outW === outW && this.outH === outH;
    this.renderScale = scale;
    this.outW = outW;
    this.outH = outH;
    if (!same) {
      this.gpu.canvas.width = outW;
      this.gpu.canvas.height = outH;
    }
    this.targets = createTargets(this.gpu.device, w, h, outW, outH, old);
    if (old) destroyTargets(old, this.targets);
    if (!same) this.camera.cut = true;
    // a change of internal resolution alone is not a cut: histories at output size live on
    for (const p of this.passes) p.resize?.(this);
  }

  // ---- the frame
  render(dt: number) {
    if (!this.targets) this.resize(this.gpu.canvas.clientWidth || 1280, this.gpu.canvas.clientHeight || 720);
    const t0 = performance.now(),
      T = this.targets,
      F = this.frame,
      cam = this.camera,
      env = this.env,
      st = this.stats;
    st.drawCalls = st.statics = st.tris = 0;
    st.dt = dt;
    this.viewN = 0;
    const taa = (this.toggles & TOGGLE.TAA) !== 0,
      phases = clamp(Math.round(8 / (this.renderScale * this.renderScale)), 8, 64),
      k = (this.frameNo % phases) + 1;
    this.pj = this.jitter;
    this.jitter = taa ? [((halton(k, 2) - 0.5) * 2) / T.w, ((halton(k, 3) - 0.5) * 2) / T.h] : [0, 0];
    env.update(dt);
    const aspect = T.outW / T.outH;
    cam.update(aspect, this.jitter[0], this.jitter[1]);
    F.f.fill(0, F.layout.offsets.hfLevel / 4, F.layout.offsets.carPos / 4);
    F.set('cloudMap', 0, 0, 0, 0); // clipmap / probe fields are re-stated by their owners every frame
    for (const p of this.passes)
      if (p.enabled !== false && p.update) {
        this.guarded(p, () => p.update!(this, dt));
        blame.lap(p.name);
      }
    env.pickLight();
    this.shadows.update(cam, aspect, env.lightDir);
    const w = env.weather;
    F.set('view', cam.view);
    F.set('invView', mat4.invert(cam.view));
    F.set('proj', cam.proj);
    F.set('invProj', mat4.invert(cam.proj));
    F.set('viewProj', cam.viewProj);
    F.set('invViewProj', mat4.invert(cam.viewProj));
    F.set('viewProjNJ', cam.viewProjNJ);
    F.set('prevViewProj', cam.prevViewProjNJ);
    F.set('camPos', ...cam.pos, cam.near);
    F.set('prevCamPos', ...cam.prevPos, 0);
    F.set('camFwd', ...cam.fwd, Math.tan(cam.fovY / 2));
    F.set('renderSize', T.w, T.h, 1 / T.w, 1 / T.h);
    F.set('outputSize', T.outW, T.outH, 1 / T.outW, 1 / T.outH);
    F.set('jitter', this.jitter[0], this.jitter[1], this.pj[0], this.pj[1]);
    F.set('time', env.seconds, dt, env.hour, env.doy);
    F.set('frameIdx', this.frameNo, this.toggles, this.debugView, cam.cut ? 1 : 0);
    F.set('sunDir', ...env.lightDir, 0.00465 + 0.012 * w.overcast);
    F.set('sunColor', ...env.lightE, env.lightIsSun ? 1 : 0);
    F.set('realSunDir', ...env.sunDir, 0);
    F.set('moonDir', ...env.moonDir, env.moonPhase);
    F.set('skyAvg', ...env.skyAvg, env.night);
    {
      const B = this.boxes,
        c = this.boxCpu,
        p = cam.pos;
      if (B.length > MAX_BOXES)
        B.sort((a, b) => Math.hypot(a.pos[0] - p[0], a.pos[2] - p[2]) - Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]));
      const n = Math.min(MAX_BOXES, B.length);
      for (let i = 0; i < n; i++) {
        const b = B[i],
          o = i * 12,
          k = b.color ?? [0.2, 0.2, 0.2];
        c[o] = b.pos[0];
        c[o + 1] = b.pos[1];
        c[o + 2] = b.pos[2];
        c[o + 3] = b.yaw;
        c[o + 4] = b.half[0];
        c[o + 5] = b.half[1];
        c[o + 6] = b.half[2];
        c[o + 7] = b.rough ?? 0.4;
        c[o + 8] = k[0];
        c[o + 9] = k[1];
        c[o + 10] = k[2];
        c[o + 11] = b.emit ?? 0;
      }
      if (n) this.gpu.queue.writeBuffer(this.boxBuf, 0, c, 0, n * 12);
      F.set('counts', n, QUALITIES.indexOf(this.quality), 0, 0);
      B.length = 0;
    }
    F.set(
      'exposure',
      this.exposure.value,
      1 / Math.max(1e-9, this.exposure.value),
      this.exposure.prev,
      this.exposure.ev,
    );
    F.set('weather', w.wetness, w.rain, w.snow, w.fog);
    F.set('weather2', w.puddles, w.clouds, w.overcast, w.lightning);
    F.set('wind', env.wind.dir[0], env.wind.dir[1], env.wind.speed, env.wind.gust);
    F.set('night', env.streetLights, env.litWindows, env.neon, w.snowfall);
    F.set('lit', env.lit);
    const sh = this.shadows;
    for (let i = 0; i < sh.count; i++) F.setAt('cascades', i, sh.vp[i]);
    F.set('cascadeSplit', sh.splits[0] ?? 0, sh.splits[1] ?? 0, sh.splits[2] ?? 0, sh.splits[3] ?? 0);
    F.set('cascadeTexel', sh.texel);
    F.set('cascadeRange', sh.range);
    F.f[F.layout.offsets.hfInfo / 4 + 3] = sh.count;
    this.gpu.queue.writeBuffer(this.frameBuf, 0, F.buf);
    const enc = this.gpu.device.createCommandEncoder({ label: 'frame' });
    this.prof.begin();
    for (const p of this.passes)
      if (p.enabled !== false && p.record) {
        enc.pushDebugGroup(p.name);
        this.guarded(p, () => p.record!(enc, this, this.prof));
        enc.popDebugGroup();
        blame.lap(p.name);
      }
    const rb = this.prof.end(enc);
    this.gpu.queue.submit([enc.finish()]);
    rb?.();
    blame.lap('submit');
    cam.prevPos = [...cam.pos];
    cam.cut = false;
    this.exposure.prev = this.exposure.value;
    this.frameNo++;
    st.gpuMs = this.prof.total;
    st.cpuMs = st.cpuMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  // ---- built-in fallbacks. Every one of these can be replaced by install()ing a pass with the same name.
  private placeholders() {
    const d = this.gpu.device,
      g = this.globals,
      U = TU.TEXTURE_BINDING | TU.COPY_DST;
    const arr = (n: string, f: GPUTextureFormat, dim: GPUTextureViewDimension, layers = 1, depth3 = false) => {
      const x = d.createTexture({
        label: 'ph-' + n,
        size: [1, 1, layers],
        format: f,
        usage: U,
        dimension: depth3 ? '3d' : '2d',
      });
      g.set(n, x.createView({ dimension: dim }));
      return x;
    };
    const fill = (x: GPUTexture, px: ArrayBufferView, layers = 1) => {
      for (let i = 0; i < layers; i++)
        this.gpu.queue.writeTexture(
          { texture: x, origin: [0, 0, i] },
          px as unknown as GPUAllowSharedBufferSource,
          {},
          [1, 1, 1],
        );
    };
    fill(arr('matAlbedo', 'rgba8unorm-srgb', '2d-array', 64), new Uint8Array([140, 138, 134, 128]), 64);
    fill(arr('matNormal', 'rgba8unorm', '2d-array', 64), new Uint8Array([128, 128, 190, 255]), 64);
    arr('hfHeight', 'r32float', '2d-array');
    arr('hfDeck', 'r32float', '2d-array');
    arr('hfId', 'r32uint', '2d-array');
    arr('hfSun', 'rgba16float', '2d-array');
    arr('hfAlbedo', 'rgba8unorm', '2d-array');
    arr('signAtlas', 'rgba8unorm', '2d-array');
    fill(arr('weatherMask', 'rgba8unorm', '2d'), new Uint8Array([128, 128, 128, 128]));
    for (const n of ['probeR', 'probeG', 'probeB', 'aerial']) arr(n, 'rgba16float', '3d', 1, true);
    arr('transmittanceLut', 'rgba16float', '2d');
    arr('brdfLut', 'rgba16float', '2d');
    fill(arr('cloudShadow', 'rgba8unorm', '2d'), new Uint8Array([255, 255, 255, 255]));
    arr('envCube', 'rgba16float', 'cube', 6);
    arr('skyLut', 'rgba16float', '2d-array');
    arr('cloudDome', 'rgba16float', '2d-array');
    arr('cirrus', 'rgba8unorm', '2d');
    g.set('sky', { buffer: d.createBuffer({ label: 'ph-sky', size: SkyLayout.size, usage: GPUBufferUsage.UNIFORM }) });
    g.set('envFaces', { buffer: d.createBuffer({ label: 'ph-envFaces', size: 96, usage: GPUBufferUsage.UNIFORM }) });
    // blue noise: tools/noise/bluenoise.py -> public/tex/bluenoise.bin (128*128*8 rgba8); white noise until it arrives
    const bn = d.createTexture({ label: 'blueNoise', size: [128, 128, 8], format: 'rgba8unorm', usage: U });
    const px = new Uint8Array(128 * 128 * 4 * 8);
    for (let i = 0; i < px.length; i++) px[i] = (Math.imul(i + 1, 2654435761) >>> 24) & 255;
    const up = (b: Uint8Array) =>
      this.gpu.queue.writeTexture(
        { texture: bn },
        b as Uint8Array<ArrayBuffer>,
        { bytesPerRow: 512, rowsPerImage: 128 },
        [128, 128, 8],
      );
    up(px);
    g.set('blueNoise', bn.createView({ dimension: '2d-array' }));
    this.track(
      fetch('/tex/bluenoise.bin')
        .then(async r => {
          if (r.ok) {
            const b = new Uint8Array(await r.arrayBuffer());
            if (b.length === px.length) up(b);
          }
        })
        .catch(() => {}),
    );
  }

  private installBase() {
    const d = this.gpu.device,
      F = GPUShaderStage.FRAGMENT,
      C = GPUShaderStage.COMPUTE,
      tx = (
        binding: number,
        sampleType: GPUTextureSampleType = 'unfilterable-float',
        visibility: number = F,
      ): GPUBindGroupLayoutEntry => ({ binding, visibility, texture: { sampleType } });
    // instance culling. Lenses longer than 50 degrees (photo and film cameras) bring far things near: they get finer
    // levels, up to five times as far out
    const open = new Float32Array(24);
    for (let i = 0; i < 6; i++) open[i * 4 + 3] = 1e9;
    this.install({
      name: 'cull',
      stage: 'cull',
      record: (enc, r, prof) => {
        const planes = frustumPlanes(r.camera.viewProj),
          zoom = clamp(Math.tan(r.camera.fovY / 2) / 0.4663, 0.2, 1),
          views: { planes: Float32Array; range?: number }[] = [{ planes }];
        for (let i = 0; i < 4; i++)
          views.push(i < r.shadows.count ? { planes: r.shadows.planes[i] } : { planes: open, range: 0 });
        views.push({ planes: open, range: 60 * zoom });
        r.instances.cull(enc, views.slice(0, MAX_CULL_VIEWS), r.camera.pos, prof, r.lodScale * zoom, r.instanceRange);
      },
    });
    // sun cascades
    this.install({
      name: 'shadow',
      stage: 'shadow',
      record: (enc, r, prof) => {
        const S = r.shadows;
        for (let i = 0; i < S.count; i++) {
          const rp = enc.beginRenderPass({
            label: 'shadow' + i,
            colorAttachments: [],
            depthStencilAttachment: {
              view: S.layers[i],
              depthClearValue: 1,
              depthLoadOp: 'clear',
              depthStoreOp: 'store',
            },
            ...prof.ts('shadow'),
          });
          if (r.toggles & TOGGLE.SHADOWS)
            r.draw(rp, 'shadow', r.view(S.vp[i], r.camera.pos, 1, S.vp[i], S.vp[i], S.planes[i]), i + 1, m => m.shadow);
          rp.end();
        }
      },
    });
    // G-buffer + decals
    this.install({
      name: 'gbuffer',
      stage: 'gbuffer',
      record: (enc, r, prof) => {
        const T = r.targets,
          cam = r.camera,
          v = r.view(cam.viewProj, cam.pos, 0, cam.prevViewProjNJ, cam.viewProjNJ);
        const rp = enc.beginRenderPass({
          label: 'gbuffer',
          colorAttachments: [T.gAlbedo, T.gNormal, T.gMaterial, T.gEmissive, T.gVelocity].map(t => ({
            view: t.view,
            loadOp: 'clear' as const,
            storeOp: 'store' as const,
            clearValue: [0, 0, 0, 0],
          })),
          depthStencilAttachment: {
            view: T.depth.view,
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
          },
          ...prof.ts('gbuffer'),
        });
        r.draw(rp, 'gbuffer', v, 0);
        r.draw(rp, 'decal', v, 0);
        rp.end();
      },
    });
    // hierarchical depth (closest)
    {
      const l0 = d.createBindGroupLayout({
          entries: [
            tx(0, 'depth', C),
            { binding: 1, visibility: C, storageTexture: { access: 'write-only', format: 'r32float' } },
          ],
        }),
        l1 = d.createBindGroupLayout({
          entries: [
            tx(0, 'unfilterable-float', C),
            { binding: 1, visibility: C, storageTexture: { access: 'write-only', format: 'r32float' } },
          ],
        });
      const mk = (l: GPUBindGroupLayout, FIRST: boolean) =>
          d.createComputePipeline({
            label: 'hzb',
            layout: d.createPipelineLayout({ bindGroupLayouts: [l] }),
            compute: { module: shader(d, '/src/render/hzb.wgsl', { FIRST }).module },
          }),
        p0 = mk(l0, true),
        p1 = mk(l1, false);
      let bg: GPUBindGroup[] = [];
      this.install({
        name: 'hzb',
        stage: 'hzb',
        resize: r => {
          const T = r.targets,
            mv = (i: number) => T.hzb.tex.createView({ baseMipLevel: i, mipLevelCount: 1 });
          bg = Array.from({ length: T.hzb.tex.mipLevelCount }, (_, i) =>
            d.createBindGroup({
              layout: i ? l1 : l0,
              entries: [
                { binding: 0, resource: i ? mv(i - 1) : T.depth.view },
                { binding: 1, resource: mv(i) },
              ],
            }),
          );
        },
        record: (enc, r, prof) => {
          const cp = enc.beginComputePass({ label: 'hzb', ...prof.ts('hzb') }),
            T = r.targets.hzb;
          bg.forEach((b, i) => {
            cp.setPipeline(i ? p1 : p0);
            cp.setBindGroup(0, b);
            cp.dispatchWorkgroups(Math.ceil(Math.max(1, T.w >> i) / 8), Math.ceil(Math.max(1, T.h >> i) / 8));
          });
          cp.end();
        },
      });
    }
    // fallback sky panorama: vertical gradient tinted by the sun height
    {
      const N = 64,
        M = mipCount(N, N),
        pano = makeTex(
          d,
          'skyPano-fallback',
          N,
          N,
          'rgba16float',
          TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
          { mips: M },
        );
      this.globals.set('skyPano', pano.view);
      let last = '';
      this.install({
        name: 'sky',
        stage: 'sky',
        update: r => {
          const e = r.env,
            key = e.sunDir.map(x => x.toFixed(3)).join() + e.weather.overcast.toFixed(2);
          if (key === last) return;
          last = key;
          for (let m = 0; m < M; m++) {
            const n = N >> m,
              f = new Float16Array(n * n * 4);
            for (let y = 0; y < n; y++)
              for (let x = 0; x < n; x++) {
                let u = ((x + 0.5) / n) * 2 - 1,
                  v = ((y + 0.5) / n) * 2 - 1,
                  w = 1 - Math.abs(u) - Math.abs(v);
                const t = Math.max(-w, 0);
                u += u >= 0 ? -t : t;
                v += v >= 0 ? -t : t;
                const D = v3.norm([u, w, v]),
                  up = D[1],
                  h = Math.exp(-Math.max(up, 0) * 4.5),
                  s = Math.max(0, v3.dot(D, e.sunDir)),
                  g = Math.pow(s, 24) * 0.9 + Math.pow(s, 4) * 0.25,
                  o = (y * n + x) * 4,
                  k = up < 0 ? 0.35 : 1;
                f[o] = e.skyAvg[0] * k * (0.62 + 1.25 * h + g * 3.2);
                f[o + 1] = e.skyAvg[1] * k * (0.7 + 0.95 * h + g * 2.0);
                f[o + 2] = e.skyAvg[2] * k * (0.95 + 0.45 * h + g * 1.0);
                f[o + 3] = 1;
              }
            r.gpu.queue.writeTexture(
              { texture: pano.tex, mipLevel: m },
              f as unknown as GPUAllowSharedBufferSource,
              { bytesPerRow: n * 8 },
              [n, n],
            );
          }
        },
      });
    }
    // fallback indirect light
    {
      const l = d.createBindGroupLayout({ entries: [tx(0), tx(1), tx(2, 'depth')] }),
        p = this.fullscreen('/src/render/base_gi.wgsl', l, ['rgba16float', 'rgba16float']);
      let bg: GPUBindGroup;
      this.install({
        name: 'gi',
        stage: 'gi',
        resize: r => {
          const T = r.targets;
          bg = d.createBindGroup({
            layout: l,
            entries: [T.gNormal, T.gMaterial, T.depth].map((t, binding) => ({ binding, resource: t.view })),
          });
        },
        record: (enc, r, prof) => {
          if (!p.pipe) return;
          const rp = enc.beginRenderPass({
            label: 'gi-fallback',
            colorAttachments: [r.targets.giDiffuse, r.targets.giSpecular].map(t => ({
              view: t.view,
              loadOp: 'clear' as const,
              storeOp: 'store' as const,
            })),
            ...prof.ts('gi'),
          });
          rp.setPipeline(p.pipe);
          rp.setBindGroup(0, r.globals.group(p.uses));
          rp.setBindGroup(1, bg);
          rp.draw(3);
          rp.end();
        },
      });
    }
    this.install({ name: 'clusters', stage: 'clusters', record: (enc, r, prof) => r.lights.record(enc, r, prof) });
    // deferred lighting
    {
      const l = d.createBindGroupLayout({ entries: [tx(0), tx(1), tx(2), tx(3), tx(4, 'depth'), tx(5), tx(6), tx(7)] }),
        p = this.fullscreen('/src/render/lighting.wgsl', l, ['rgba16float']);
      let bg: GPUBindGroup;
      this.install({
        name: 'lighting',
        stage: 'lighting',
        resize: r => {
          const T = r.targets;
          bg = d.createBindGroup({
            layout: l,
            entries: [
              T.gAlbedo,
              T.gNormal,
              T.gMaterial,
              T.gEmissive,
              T.depth,
              T.giDiffuse,
              T.giSpecular,
              T.gVelocity,
            ].map((t, binding) => ({ binding, resource: t.view })),
          });
        },
        record: (enc, r, prof) => {
          if (!p.pipe) return;
          const rp = enc.beginRenderPass({
            label: 'lighting',
            colorAttachments: [{ view: r.targets.hdr.view, loadOp: 'clear', storeOp: 'store' }],
            ...prof.ts('lighting'),
          });
          rp.setPipeline(p.pipe);
          rp.setBindGroup(0, r.globals.group(p.uses));
          rp.setBindGroup(1, bg);
          rp.draw(3);
          rp.end();
        },
      });
    }
    // forward transparents
    this.install({
      name: 'forward',
      stage: 'transparent',
      record: (enc, r, prof) => {
        let any = false;
        for (const s of r.surfaces.all.values()) if (s.pipes.has('forward')) any = true;
        if (!any) return;
        const T = r.targets,
          cam = r.camera;
        const rp = enc.beginRenderPass({
          label: 'forward',
          colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: T.depth.view, depthReadOnly: true },
          ...prof.ts('forward'),
        });
        r.draw(rp, 'forward', r.view(cam.viewProj, cam.pos, 0, cam.prevViewProjNJ, cam.viewProjNJ), 0);
        rp.end();
      },
    });
    // fallback resolve (bilinear) and display
    {
      const l = d.createBindGroupLayout({ entries: [tx(0, 'float')] }),
        b = this.fullscreen('/src/render/blit.wgsl', l, ['rgba16float']);
      let bg: GPUBindGroup;
      this.install({
        name: 'taa',
        stage: 'taa',
        resize: r => {
          bg = d.createBindGroup({ layout: l, entries: [{ binding: 0, resource: r.targets.hdr.view }] });
        },
        record: (enc, r, prof) => {
          if (!b.pipe) return;
          const rp = enc.beginRenderPass({
            label: 'resolve',
            colorAttachments: [{ view: r.targets.resolved.view, loadOp: 'clear', storeOp: 'store' }],
            ...prof.ts('taa'),
          });
          rp.setPipeline(b.pipe);
          rp.setBindGroup(0, r.globals.group(b.uses));
          rp.setBindGroup(1, bg);
          rp.draw(3);
          rp.end();
        },
      });
      this.install({
        name: 'exposure',
        stage: 'post',
        update: r => {
          const e = r.env,
            E = v3.dot(e.lightE, [0.2126, 0.7152, 0.0722]) * Math.max(0.1, e.lightDir[1]),
            S = v3.dot(e.skyAvg, [0.2126, 0.7152, 0.0722]) * Math.PI,
            L = ((E + S) * 0.18) / Math.PI + S * 0.12 + 0.012 * e.streetLights;
          if (r.exposure.auto) {
            r.exposure.value = (0.18 / Math.max(L, 1e-4)) * 2 ** r.exposure.comp;
            r.exposure.ev = Math.log2((L * 100) / 0.125);
          }
        },
      });
      let bt: GPUBindGroup,
        tp: FullscreenPipe,
        fmt = '';
      this.install({
        name: 'tonemap',
        stage: 'tonemap',
        resize: r => {
          bt = d.createBindGroup({ layout: l, entries: [{ binding: 0, resource: r.targets.resolved.view }] });
        },
        record: (enc, r, prof) => {
          if (fmt !== r.gpu.canvasFormat) {
            fmt = r.gpu.canvasFormat;
            tp = r.fullscreen('/src/render/tonemap.wgsl', l, [r.gpu.canvasFormat], { HDR_OUT: r.gpu.output === 'hdr' });
          }
          const rp = enc.beginRenderPass({
            label: 'tonemap',
            colorAttachments: [{ view: r.canvasView(), loadOp: 'clear', storeOp: 'store' }],
            ...prof.ts('tonemap'),
          });
          if (tp.pipe) {
            rp.setPipeline(tp.pipe);
            rp.setBindGroup(0, r.globals.group(tp.uses));
            rp.setBindGroup(1, bt);
            rp.draw(3);
          }
          rp.end();
        },
      });
    }
  }
}
