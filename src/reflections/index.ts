/** Reflections: writes targets.giSpecular. Overview, contracts and numbers: docs/modules/reflections.md */
import { TOGGLE } from '../render/frame';
import type { Quality, Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { group, layout, mipView, type Res } from './kit';
import { BoxGrid } from './boxgrid';
import { EnvCube } from './cube';
import { Lamps } from './lamps';
import { Reference } from './reference';

interface Preset {
  /** roughest surface that gets rays */
  rough: number;
  /** rougher than this, three quads of four rest */
  rest: number;
  /** longest walk on screen */
  steps: number;
  /** frames of history */
  mirror: number;
  glossy: number;
  /** rays gathered by a settled and by a fresh pixel */
  taps: [number, number];
}

const PRESET: Record<Quality, Preset> = {
  low: { rough: 0.3, rest: 0, steps: 24, mirror: 4, glossy: 10, taps: [2, 4] },
  medium: { rough: 0.45, rest: 0.2, steps: 32, mirror: 4, glossy: 12, taps: [3, 6] },
  high: { rough: 0.6, rest: 0.35, steps: 48, mirror: 5, glossy: 16, taps: [3, 8] },
  ultra: { rough: 0.7, rest: 1, steps: 72, mirror: 6, glossy: 20, taps: [8, 8] },
};

const PARTS = { soft: true, trace: true, stats: true, lamps: true, rough: true, glossy: true, sharp: true };

export interface ReflectionsApi {
  preset: Preset;
  /** surroundings of the car, see cube.ts; shaders read it through envReflect() in env.wgsl */
  cube: EnvCube;
  /** brightest thing a ray may bring to a rough surface while lamps are on: lamps.ts takes care of those */
  limit: number;
  /** lab: leave steps out to see what they cost */
  parts: typeof PARTS;
  /** lab: run all steps with more defines */
  tune(defines: Record<string, number>): void;
  /** lab: ground truth, created on first use: `api.reference().on = true` */
  reference(): Reference;
}

type Pipe = { pipe?: GPUComputePipeline; uses: Set<string> };

export function installReflections(r: Renderer): ReflectionsApi {
  const d = r.gpu.device,
    S = TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
    F = 'rgba16float' as const,
    SOFT = 4,
    rays = `ub d x x f x f f f sb w:${F}`,
    gather = `ub d x x f f x u f u x w:${F} w:r32uint w:${F} sb sb`;
  const l1 = layout(d, `ub f w:${F} u`),
    ls = layout(d, `ub f w:${F}`),
    lt = layout(d, `${rays} w:rg32uint sw`),
    lw = layout(d, `${rays} u sb`),
    lq = layout(d, `ub x d fa wa:${F}`),
    lg = layout(d, `${gather} fa`),
    lo = layout(d, `d x x w:${F}`);
  const make = (all: Record<string, number>) => {
    const c = (f: string, l: GPUBindGroupLayout, x: Record<string, number> = {}): Pipe =>
        r.compute(`/src/reflections/${f}.wgsl`, [l], { ...all, ...x }),
      off = c('off', lo),
      trace = c('trace', lt),
      world = c('trace', lw, { WORLD: 1 });
    return {
      off,
      trace,
      world,
      first: c('soft', l1, { FIRST: 1 }),
      soften: c('soft', ls),
      stats: c('stats', lq),
      gather: c('gather', lg),
    };
  };
  const sets = new Map<string, ReturnType<typeof make>>(),
    tune = (x: Record<string, number>) => {
      const k = JSON.stringify(x);
      let s = sets.get(k);
      if (!s) sets.set(k, (s = make(x)));
      return s;
    };
  let p = tune({}),
    ref: Reference | undefined;
  const api: ReflectionsApi = {
    preset: PRESET[r.quality],
    cube: new EnvCube(r),
    limit: 12,
    parts: { ...PARTS },
    tune: x => {
      p = tune(x);
    },
    reference: () => {
      if (!ref) {
        ref = new Reference(r, grid.buf);
        if (r.targets) ref.resize();
      }
      return ref;
    },
  };
  const B = GPUBufferUsage,
    grid = new BoxGrid(r),
    lamps = new Lamps(r, grid.buf),
    u = d.createBuffer({ label: 'rf', size: 112, usage: B.UNIFORM | B.COPY_DST }),
    ub = new ArrayBuffer(112),
    uf = new Float32Array(ub),
    ui = new Uint32Array(ub),
    empty = d.createBuffer({ label: 'rf-empty', size: 32, usage: B.COPY_SRC | B.COPY_DST });
  d.queue.writeBuffer(empty, 0, new Uint32Array([0, 1, 1, 0, 0, 1, 1, 0]));
  let own: Tex[] = [],
    rad: Tex,
    dir: Tex,
    stat: Tex[],
    hist: Tex[],
    guide: Tex[],
    soft: Tex,
    softs: GPUTextureView[],
    less: GPUBindGroup[],
    go: GPUBindGroup,
    queue: GPUBuffer | undefined,
    w = 0,
    h = 0,
    k = 0,
    n = 0,
    reset = true,
    last = [0, 0, 0],
    pace = 0;
  r.globals.set('envFaces', { buffer: api.cube.faces });
  r.install({
    name: 'env-cube',
    stage: 'reflection',
    order: -1,
    quality: () => api.cube.quality(r.quality),
    record: (enc, _, prof) => api.cube.record(enc, prof),
    dispose: () => api.cube.destroy(),
  });
  r.install({
    name: 'reflections',
    stage: 'reflection',
    quality: () => {
      api.preset = PRESET[r.quality];
    },
    update: () => {
      grid.update();
      if (api.parts.lamps) lamps.update();
      else lamps.count = 0;
    },
    resize: () => {
      for (const t of own) t.tex.destroy();
      own = [];
      const T = r.targets,
        mk = (name: string, W: number, H: number, f: GPUTextureFormat, layers = 1) => {
          const t = makeTex(d, 'rf-' + name, W, H, f, S, { layers });
          own.push(t);
          return t;
        },
        list = (label: string, bytes: number) =>
          d.createBuffer({ label, size: 32 + bytes, usage: B.STORAGE | B.INDIRECT | B.COPY_DST });
      w = Math.ceil(T.w / 2);
      h = Math.ceil(T.h / 2);
      reset = true;
      own.push((soft = makeTex(d, 'rf-soft', T.outW >> 2, T.outH >> 2, F, S, { mips: SOFT })));
      softs = [0, 1, 2, 3].map(m => mipView(soft.tex, m));
      less = [1, 2, 3].map(m => group(d, ls, u, softs[m - 1], softs[m]));
      queue?.destroy();
      queue = list('rf-queue', w * h * 8);
      rad = mk('rad', w, h, F);
      dir = mk('dir', w, h, 'rg32uint');
      stat = [0, 1].map(i => mk('stat' + i, Math.ceil(w / 4), Math.ceil(h / 4), F, 2));
      hist = [0, 1].map(i => mk('hist' + i, T.w, T.h, F));
      guide = [0, 1].map(i => mk('guide' + i, T.w, T.h, 'r32uint'));
      go = group(d, lo, T.depth, T.gNormal, T.gMaterial, T.giSpecular);
      ref?.resize();
    },
    record: (enc, _, prof) => {
      enc.copyBufferToBuffer(empty, 0, queue!, 0, 16);
      const T = r.targets,
        c = r.camera,
        P = api.preset,
        on = api.parts,
        cp = enc.beginComputePass({ label: 'reflections', ...prof.ts('reflections') }),
        use = (p: Pipe, b: GPUBindGroup) => {
          cp.setPipeline(p.pipe!);
          cp.setBindGroup(0, r.globals.group(p.uses));
          cp.setBindGroup(1, b);
        },
        run = (p: Pipe, b: GPUBindGroup, x: number, y: number) => {
          use(p, b);
          cp.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8));
        };
      if (!(r.toggles & TOGGLE.REFLECTIONS)) {
        if (p.off.pipe) run(p.off, go, T.w, T.h);
        reset = true;
        cp.end();
        return;
      }
      if (Object.values(p).some(x => !x.pipe)) {
        cp.end();
        return;
      }
      const q = [
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ][n++ & 3],
        V = c.view,
        M = c.proj,
        sx = 1 / M[0],
        sy = 1 / M[5],
        jx = -M[8],
        jy = -M[9];
      k = 1 - k;
      const speed = c.cut
        ? 0
        : Math.hypot(c.pos[0] - last[0], c.pos[1] - last[1], c.pos[2] - last[2]) / Math.max(r.stats.dt, 1e-3);
      pace += (Math.min(speed, 40) - pace) * 0.2;
      last = [...c.pos]; // m/s
      ui.set([w, h, n, reset || c.cut ? 1 : 0]);
      uf.set([q[0], q[1], P.rough, P.rough - 0.1], 4);
      for (let i = 0; i < 3; i++) {
        const R = V[i * 4],
          U = V[i * 4 + 1],
          f = -V[i * 4 + 2];
        uf[8 + i] = f - R * (1 + jx) * sx + U * (1 - jy) * sy;
        uf[12 + i] = 2 * R * sx;
        uf[16 + i] = -2 * U * sy;
      }
      uf[11] = ref?.samples ?? 0;
      uf[15] = P.rest;
      uf[19] = 1 - 0.7 * Math.min(1, Math.max(0, (pace - 2) / 10));
      uf.set(
        [
          P.mirror,
          P.glossy,
          P.steps,
          3000,
          lamps.count ? Math.max(api.limit, 20 / r.exposure.value) : 6e4,
          lamps.count,
          ...P.taps,
        ],
        20,
      );
      r.gpu.queue.writeBuffer(u, 0, ub);
      reset = false;
      if (on.soft) {
        run(p.first, group(d, l1, u, T.resolved, softs[0], guide[1 - k]), soft.w, soft.h);
        less.forEach((b, m) => run(p.soften, b, soft.w >> (m + 1), soft.h >> (m + 1)));
      }
      if (on.trace) {
        const same: Res[] = [
          u,
          T.depth,
          T.gNormal,
          T.gMaterial,
          T.gVelocity,
          T.hzb,
          T.resolved,
          T.giDiffuse,
          soft,
          grid.buf,
          rad,
          dir,
          queue!,
        ];
        run(p.trace, group(d, lt, ...same), w, h);
        use(p.world, group(d, lw, ...same));
        cp.dispatchWorkgroupsIndirect(queue!, 0);
      }
      if (on.stats) run(p.stats, group(d, lq, u, rad, T.depth, stat[1 - k], stat[k]), stat[k].w, stat[k].h);
      lamps.record(cp);
      const same: Res[] = [
        u,
        T.depth,
        T.gNormal,
        T.gMaterial,
        T.gVelocity,
        T.resolved,
        rad,
        dir,
        hist[1 - k],
        guide[1 - k],
        T.giDiffuse,
        hist[k],
        guide[k],
        T.giSpecular,
        lamps.buf,
        lamps.vis,
        stat[k],
      ];
      if (on.rough) run(p.gather, group(d, lg, ...same), T.w, T.h);
      if (ref?.on) ref.record(cp, u);
      cp.end();
    },
    dispose: () => {
      for (const t of own) t.tex.destroy();
      u.destroy();
      queue?.destroy();
      empty.destroy();
      lamps.destroy();
      grid.destroy();
    },
  });
  return api;
}
