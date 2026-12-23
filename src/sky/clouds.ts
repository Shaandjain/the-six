/** Low clouds: noise at start-up, then an endless cycle of sky-dome captures. A capture freezes weather, wind and sun,
 *  is marched block by block over many frames and cross-faded in when complete, while the shader slides older captures
 *  along with wind and camera (composite.wgsl). */
import { StructData, StructLayout } from '../gpu/layout';
import { registerInclude } from '../gpu/shader';
import { makeTex, mipCount, TU, type Tex } from '../gpu/textures';
import { clamp, lerp, smoothstep, v3, type Vec3 } from '../core/math';
import type { Env } from '../render/env';
import type { Renderer } from '../render/renderer';
import { SEA } from './atmosphere';
import { bind, HDR, layout, sampled, store, uniform, type Shader } from './bind';

export const CloudLayout = new StructLayout('Cloud', {
  cam: 'vec4f', // camera in cloud-field coordinates (xz) and altitude above sea level (y), w = dome layer to write
  light: 'vec4f', // toward the sun or moon, w = how uneven a sheet is (0.5 to 1, a storm 1.6)
  layer: 'vec4f', // base above sea level, thickness, extinction 1/m, threshold of the field
  kind: 'vec4f', // 0 sheet .. 1 cumulus, depth of the billows in metres, waviness of the base in metres, clock
  map: 'vec4f', // shadow map: corner in field coordinates, metres per texel, mean transmittance
  job: 'vec4u', // first share (dome) or row (shadow map), shares per side
});

registerInclude('gen/cloud', CloudLayout.wgsl);

/** What the weather asks of the low cloud layer. deck = 0..1, how far it has closed: nothing of the sun gets through at
 *  1. */
export interface Layer {
  base: number;
  thick: number;
  ext: number;
  cover: number;
  type: number;
  rough: number;
  wavy: number;
  cells: number;
  deck: number;
}

export function layerFor(e: Env, storm: number): Layer {
  const w = e.weather,
    o = w.overcast,
    c = w.clouds,
    type = 1 - clamp(o * 1.6 + Math.max(c - 0.35, 0) * 1.2),
    wet = clamp(Math.max(w.rain, w.snowfall * 0.6)),
    k = clamp(o * 1.2),
    deck = smoothstep(0.35, 0.95, o);
  // only a closed deck is deep. While a sheet breaks up or closes it is thin, or its gaps would stand between cliffs a
  // kilometre high
  const thick =
    lerp(lerp(420 + 950 * c, 380, smoothstep(0.45, 0, type)), 760, deck) +
    (1700 * wet + 2600 * storm) * smoothstep(0.5, 1, deck);
  return {
    base: SEA + lerp(1320 - 200 * c, 780, k) - 260 * wet - 120 * storm,
    thick,
    ext: lerp(0.05, 0.085, type) + 0.04 * smoothstep(0.4, 0.6, c) * (1 - k) + 0.035 * storm,
    cover: lerp(c, 1.12, deck),
    type,
    rough: lerp(190 + 130 * storm, 330, type),
    wavy: lerp(110, 0, type) + 100 * wet + 120 * storm,
    cells: lerp(0.5, 1, k) + 0.6 * storm,
    deck,
  };
}

interface Capture {
  layer: Layer;
  cam: Vec3;
  drift: [number, number];
  clock: number;
  light: Vec3;
  sun: boolean;
  corner: [number, number];
}

const N = 1280,
  SIDE = 16,
  SHARES = SIDE * SIDE,
  MAP = 512,
  EXTENT = 10240,
  TILE = 1024;

export function installClouds(r: Renderer) {
  const d = r.gpu.device,
    g = r.globals,
    ST = TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.COPY_SRC,
    S = new StructData(CloudLayout);

  // ---- noise, generated once
  const noise = (label: string, kind: number, format: GPUTextureFormat, n: number, dim: '2d' | '3d'): Tex => {
    const mips = mipCount(n, n) - 2,
      t = makeTex(d, label, n, n, format, ST, { layers: dim === '3d' ? n : 1, dim, mips }),
      mv = (m: number) => t.tex.createView({ baseMipLevel: m, mipLevelCount: 1 }),
      l0 = layout(d, store(0, dim, format)),
      l1 = layout(d, store(0, dim, format), sampled(1, dim));
    jobs.push({
      gen: r.compute('/src/sky/noise.wgsl', [l0], { KIND: kind }),
      down: r.compute('/src/sky/noise.wgsl', [l1], { KIND: dim === '3d' ? 4 : 5, FMT: format }),
      run(cp) {
        for (let m = 0; m < mips; m++) {
          cp.setPipeline((m ? this.down : this.gen).pipe!);
          cp.setBindGroup(1, m ? bind(d, l1, mv(m), mv(m - 1)) : bind(d, l0, mv(0)));
          const s = n >> m,
            w = dim === '3d' ? 4 : 8,
            k = Math.ceil(s / w);
          cp.dispatchWorkgroups(k, k, dim === '3d' ? k : 1);
        }
      },
    });
    return t;
  };
  let jobs: { gen: Shader; down: Shader; run(cp: GPUComputePassEncoder): void }[] = [];
  const body = noise('cloud-body', 0, 'r8unorm', 128, '3d'),
    detail = noise('cloud-detail', 1, 'rg8unorm', 64, '3d'),
    field = noise('cloud-field', 2, 'rgba8unorm', TILE, '2d'),
    cirrus = noise('cirrus', 3, 'rgba8unorm', 2048, '2d');
  g.set('cirrus', cirrus.view);

  // ---- captures
  const dome = makeTex(d, 'cloudDome', N, N, HDR, ST, { layers: 3 }),
    maps = [0, 1].map(i => makeTex(d, 'cloudShadow' + i, MAP, MAP, 'r8unorm', ST)),
    columns = makeTex(d, 'cloud-columns', TILE, TILE, HDR, ST);
  g.set('cloudDome', dome.view);
  const bufs = [0, 1].map(i =>
    d.createBuffer({
      label: 'cloud-job' + i,
      size: CloudLayout.size,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
  );
  const [lD, lM] = [store(4, '2d-array'), store(4, '2d', 'r8unorm')].map(out =>
      layout(d, uniform(0), sampled(1, '3d'), sampled(2, '3d'), sampled(3), out),
    ),
    lC = layout(d, uniform(0), sampled(1), store(2)),
    [pD, pM, pC] = [lD, lM, lC].map((l, JOB) => r.compute('/src/sky/clouds.wgsl', [l], { JOB }));
  const group = (l: GPUBindGroupLayout, buffer: GPUBuffer, out: GPUTextureView) =>
      bind(d, l, { buffer }, body.view, detail.view, columns.view, out),
    gD = group(lD, bufs[0], dome.tex.createView({ dimension: '2d-array' })),
    gM = maps.map(t => group(lM, bufs[1], t.view)),
    gC = bind(d, lC, { buffer: bufs[0] }, field.view, columns.view);
  let caps: (Capture | undefined)[] = [undefined, undefined, undefined],
    older = 0,
    newer = 0,
    work = 1,
    done = 0,
    rows = 0,
    front = 0,
    map: Capture | undefined,
    clock = 0,
    table = '',
    ready = false,
    hurry = true /* the sky is another one from one frame to the next */,
    jumped = false;
  const drift: [number, number] = [0, 0],
    high: [number, number, number, number] = [0, 0, 0, 0];
  let want: Capture = {
      layer: { base: 1000, thick: 1, ext: 0, cover: 0, type: 1, rough: 1, wavy: 0, cells: 0, deck: 0 },
      cam: [0, 0, 0],
      drift: [0, 0],
      clock: 0,
      light: [0, 1, 0],
      sun: true,
      corner: [0, 0],
    },
    plan = { shares: 0, first: 0, rows: 0, row: 0 };
  /** how different two skies are: 0 = the same, 1 = clearly not */
  const stale = (a: Capture | undefined, b: Capture) => {
    if (!a) return 9;
    const A = a.layer,
      B = b.layer;
    return (
      Math.abs(A.cover - B.cover) * 5 +
      Math.abs(A.type - B.type) * 3 +
      (Math.abs(A.base - B.base) + Math.abs(A.thick - B.thick) * 0.5) / 160 +
      Math.acos(clamp(v3.dot(a.light, b.light), -1, 1)) * 25 +
      Math.hypot(a.cam[0] - b.cam[0], a.cam[1] - b.cam[1], a.cam[2] - b.cam[2]) / 800 +
      (a.sun !== b.sun ? 0.4 : 0)
    );
  };
  const tableKey = (L: Layer) => [L.type, L.thick, L.cover, L.wavy, L.cells].join();
  const upload = (i: number, c: Capture, job: number[]) => {
    const L = c.layer;
    S.set('cam', c.cam[0] - c.drift[0], c.cam[1] + SEA, c.cam[2] - c.drift[1], work);
    S.set('light', c.light[0], c.light[1], c.light[2], L.cells);
    S.set('layer', L.base, L.thick, L.ext, threshold(L.cover, L.type));
    S.set('kind', L.type, L.rough, L.wavy, c.clock);
    S.set('map', c.corner[0], c.corner[1], EXTENT / MAP, 1 - 0.8 * clamp(L.cover));
    S.set('job', job);
    r.gpu.queue.writeBuffer(bufs[i], 0, S.buf);
  };
  const snap = () => ({
    ...want,
    layer: { ...want.layer },
    cam: [...want.cam] as Vec3,
    drift: [...drift] as [number, number],
  });
  return {
    drift,
    high,
    textures: {
      dome: dome.tex,
      body: body.tex,
      detail: detail.tex,
      field: field.tex,
      cirrus: cirrus.tex,
      shade0: maps[0].tex,
      shade1: maps[1].tex,
    },
    get clock() {
      return clock;
    },
    /** the last frame replaced the picture without a fade */
    get jumped() {
      return jumped;
    },
    update(dt: number, layer: Layer, light: Vec3, sun: boolean) {
      const cut = r.camera.cut,
        was = want;
      if (jumped) r.camera.cut = true; // nothing the renderer has accumulated under the old sky is worth keeping
      const w = r.env.wind,
        k = w.speed * dt,
        x = w.dir[0] * k,
        z = w.dir[1] * k;
      clock += dt;
      drift[0] += x * 2.4 + 1.6 * dt;
      drift[1] += z * 2.4 + 0.5 * dt;
      high[0] += x * 5 + 6 * dt;
      high[1] += z * 5 + 2 * dt;
      high[2] += x * 3.4 + 3 * dt;
      high[3] += z * 3.4 + dt;
      const p = r.camera.pos,
        f = r.camera.fwd,
        sn = (v: number) => Math.round(v / 20) * 20;
      want = {
        layer,
        cam: [...p],
        drift,
        clock,
        light,
        sun,
        corner: [sn(p[0] + f[0] * 1500 - drift[0] - EXTENT / 2), sn(p[2] + f[2] * 1500 - drift[1] - EXTENT / 2)],
      };
      plan = { shares: 0, first: 0, rows: 0, row: 0 };
      if (!pD.pipe || !pM.pipe || !pC.pipe || jobs.some(j => !j.gen.pipe || !j.down.pipe)) return;
      // the clock was set, the weather replaced, the camera sent elsewhere: a new sky within a few frames. Everything
      // else is followed at a pace that keeps the cost of a frame small
      const late = stale(caps[newer], want);
      if (stale(was, want) > 3 || (cut && late > 0.25)) hurry = true;
      if (hurry && stale(caps[work], want) > 0.5) done = 0;
      if (done === 0) {
        caps[work] = snap();
        rows = 0;
      }
      const c = caps[work]!,
        n = !ready
          ? 64
          : hurry
            ? 32
            : done === 0 && tableKey(c.layer) !== table
              ? 1
              : clamp(Math.floor(late * 10), 1, 4);
      plan = { shares: Math.min(n, SHARES - done), first: done, rows: Math.min(n * 8, 128, MAP - rows), row: rows };
      upload(0, c, [plan.first, SIDE, 0, 0]);
      if (plan.rows > 0) upload(1, c, [plan.row, 0, 0, 0]);
    },
    record(cp: GPUComputePassEncoder) {
      jumped = false;
      if (!plan.shares) return;
      const pass = (p: Shader, b: GPUBindGroup, x: number, y: number, z: number) => {
        cp.setPipeline(p.pipe!);
        cp.setBindGroup(0, g.group(p.uses));
        cp.setBindGroup(1, b);
        cp.dispatchWorkgroups(x, y, z);
      };
      if (jobs.length) {
        for (const j of jobs) {
          cp.setBindGroup(0, g.group(j.gen.uses));
          j.run(cp);
        }
        jobs = [];
      }
      const k = tableKey(caps[work]!.layer);
      if (plan.first === 0 && k !== table) {
        pass(pC, gC, TILE / 8, TILE / 8, 1);
        table = k;
      }
      pass(pD, gD, N / SIDE / 8, N / SIDE / 8, plan.shares);
      done += plan.shares;
      if (plan.rows > 0) {
        pass(pM, gM[1 - front], MAP / 8, plan.rows / 8, 1);
        rows += plan.rows;
        if (rows === MAP) {
          front = 1 - front;
          map = caps[work];
          rows = MAP;
          g.set('cloudShadow', maps[front].view);
        }
      }
      if (done >= SHARES) {
        jumped = hurry;
        older = hurry ? work : newer;
        newer = work;
        work = [0, 1, 2].find(i => i !== older && i !== newer)!;
        done = 0;
        hurry = false;
        ready = true;
      }
    },
    /** older and newer layer, blend, how far each has moved since it was taken and what light it stands in (capA in
     *  params.ts) */
    display() {
      const mv = (c?: Capture): [number, number, number, number] =>
        c
          ? [
              drift[0] - c.drift[0] - want.cam[0] + c.cam[0],
              c.cam[1] - want.cam[1],
              drift[1] - c.drift[1] - want.cam[2] + c.cam[2],
              (c.sun ? 1 : -1) * (1 + 24 * clamp((want.layer.deck - c.layer.deck) / (1.02 - c.layer.deck))),
            ]
          : [0, 0, 0, 1];
      return {
        ready,
        older,
        newer,
        blend: done / SHARES,
        a: mv(caps[older]),
        b: mv(caps[newer]),
        layer: caps[newer]?.layer,
      };
    },
    /** where the shadow map lies now: it drifts with the wind and leans with the sun */
    shadow() {
      if (!map) return null;
      const H = map.layer.base - SEA + map.layer.thick * 0.25,
        q = (l: Vec3, i: number) => l[i] / Math.max(l[1], 0.05),
        l = want.light;
      return [
        map.corner[0] + drift[0] - H * (q(l, 0) - q(map.light, 0)),
        map.corner[1] + drift[1] - H * (q(l, 2) - q(map.light, 2)),
        1 / EXTENT,
      ];
    },
  };
}

/** Field value above which there is cloud, for a wanted share of the sky: the field is close to a normal distribution
 *  (0.5, 0.108), and the billows eat up to 0.07 of it. */
function threshold(cover: number, type: number) {
  const c = clamp(cover * lerp(1, 0.78, type), 0.002, 0.999);
  return 0.497 + 0.065 * Math.log((1 - c) / c) - lerp(0.03, 0.06, type);
}
