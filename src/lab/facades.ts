/** lab/facades.html?class=shop_row&view=front|street|graze|close|detail|far|top|corner&hour=16&n=5&seed=1   one class
 *  lab/facades.html?class=street                      a main street with both sides built up, for eye-height views at any hour
 *  lab/facades.html?place=queen_west                  real tiles of the city through the same code path as the streamer (&lod=1 for the distant version, &r= tiles around)
 *  lab/facades.html?class=stage&page=0..4             the painted strips of goods, furniture and people that stand behind the windows (stage.ts)
 *  &parity=1 sends thousands of random walls through layout.ts and layout.wgsl and prints how many openings and
 *  balconies differ (must be 0) &bench=1 times the G-buffer pass alone with the facade shader and with a plain material
 *  on the same triangles, and prints both &mods=all loads the installed sky, gi, reflections, post and materials
 *  modules instead of the stand-ins (or a comma list) */
import { num, lab, params } from './harness';
import { Blocks, CLASS_LIST, row } from './facades_blocks';
import { installFacades } from '../city/facades';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, type Vec3 } from '../core/math';
import { rng } from '../core/rng';
import { registerInclude } from '../gpu/shader';
import { balconyAt, openingAt, wallGrid, type WallInfo } from '../city/facades/layout';
import { packLoad } from '../core/pack';
import type { Renderer } from '../render/renderer';
import type { StaticInput, StaticMesh } from '../render/statics';
import type { FacadesApi } from '../city/facades';
import { MAT } from '../materials/table';

/** Real places: eye x, height above the ground, z, then the target the same way. */
const PLACES: Record<string, [number, number, number, number, number, number]> = {
  queen_west: [-1440, 0, 50, -1700, 6, 43],
  queen_shop: [-1462, 0, 53, -1476, 4, 34],
  king_bay: [118, 0, 430, -200, 40, 430],
  bay_north: [-14, 0, 90, -20, 32, -160],
  wellington: [-700, 0, 585, -380, 26, 584],
  chinatown: [-1246, 0, -560, -1264, 9, -330],
  kensington: [-1513, 0, -640, -1513, 6, -800],
  kensington_ave: [-1406, 0, -470, -1407, 6, -620],
  carlton: [1408, 0, -966, 1444, 6.5, -957],
  cabbagetown: [1546, 0, -1120, 1541, 5, -1240],
  annex: [-1172, 0, -2140, -1174, 7, -2290],
  cityplace: [-1180, 0, 1004, -1480, 40, 1010],
  yonge: [179, 0, -300, 181, 14, -40],
  yonge_wellesley: [178, 0, -1370, 150, 9, -1440],
  gooderham: [640, 0, 568, 480, 16, 602],
  air_queen: [-1500, 90, 260, -1640, 5, 20],
  air_cabbage: [1500, 75, -1060, 1580, 5, -1260],
  air_core: [-520, 260, 980, 40, 60, 380],
  air_condo: [-900, 210, 1500, -1350, 60, 1020],
};

const T = 256;

/** Tiles of the shipped city (public/city), prepared like the city worker and the streamer do it. */
async function place(r: Renderer, F: FacadesApi, c: number[], add: (m: Omit<StaticInput, 'surface'>) => void) {
  const lod = params.get('lod') === '1',
    R = num('r', 2),
    [rec, index] = await Promise.all([packLoad('/city/buildings.pack'), fetch('/city/index.json').then(q => q.json())]),
    have = new Set((index.tiles as { ix: number; iz: number }[]).map(t => `${t.ix}_${t.iz}`)),
    words = rec.meta.strings as string[],
    real = !!r.modules.materials;
  const x0 = Math.floor((c[0] * 2 + c[3]) / 3 / T),
    z0 = Math.floor((c[2] * 2 + c[5]) / 3 / T);
  F.setBuildings(rec.arrays);
  const box = (v: Uint32Array) => {
    const f = new Float32Array(v.buffer, v.byteOffset, v.length),
      min: Vec3 = [1e9, 1e9, 1e9],
      max: Vec3 = [-1e9, -1e9, -1e9];
    for (let k = 0; k < f.length; k += 8)
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], f[k + a]);
        max[a] = Math.max(max[a], f[k + a]);
      }
    return { min, max };
  };
  let eye = 0,
    near = 1e9,
    jobs: Promise<void>[] = [];
  for (let ix = x0 - R; ix <= x0 + R; ix++)
    for (let iz = z0 - R; iz <= z0 + R; iz++)
      if (have.has(`${ix}_${iz}`))
        jobs.push(
          packLoad(`/city/${lod ? 'lod' : 'tiles'}/${ix}_${iz}.pack`).then(({ arrays: q }) => {
            const v = (lod ? q.cv : q.bv) as Uint32Array | undefined,
              g = (lod ? q.lv : q.gv) as Uint32Array | undefined; // a tile leaves out what it has nothing of
            if (g?.length) {
              const f = new Float32Array(g.buffer, g.byteOffset, g.length);
              for (let k = 0; k < f.length; k += 8) {
                const d = (f[k] - c[0]) ** 2 + (f[k + 2] - c[2]) ** 2;
                if (d < near) {
                  near = d;
                  eye = f[k + 1];
                }
              }
              r.statics.add({
                surface: real ? 'ground' : 'world_basic',
                vertices: g,
                indices: (lod ? q.li : q.gi) as Uint32Array,
                ...box(g),
                hf: true,
                shadow: false,
                tag: 'ground',
              });
            }
            if (real && q.mv?.length)
              r.statics.add({
                surface: 'marking',
                vertices: q.mv,
                indices: q.mi as Uint32Array,
                ...box(q.mv as Uint32Array),
                shadow: false,
                cube: false,
                tag: 'marks',
              });
            if (!v?.length) return;
            const sb = q.sb as Uint32Array | undefined,
              sp = q.sp as Float32Array,
              first =
                lod || !sb
                  ? undefined
                  : F.addShops(
                      `${ix}_${iz}`,
                      sb,
                      sp,
                      [...(q.sn as Uint32Array)].map(i => words[i]),
                    );
            F.prepareWalls(v, lod ? undefined : sb ? { sb, sp, first } : null, rec.arrays);
            add({ vertices: v, indices: (lod ? q.ci : q.bi) as Uint32Array, ...box(v) });
          }),
        );
  await Promise.all(jobs);
  const up = c[1] === 0 ? eye + 1.6 : eye;
  r.camera.pos = [c[0], c[1] + up, c[2]];
  r.camera.target = [c[3], c[4] + eye, c[5]];
}

/** Street lamps on both sides of the line of sight, so that the exposure at night is that of a real street. */
function lamps(r: Renderer) {
  const p = r.camera.pos,
    d = r.camera.fwd,
    l = Math.hypot(d[0], d[2]) || 1,
    x = d[0] / l,
    z = d[2] / l;
  if (num('lamps', 1))
    r.lights.groups.add(
      Array.from({ length: 24 }, (_, i) => {
        const s = i & 1 ? 1 : -1,
          t = i * 17 - 50;
        return {
          type: 'spot' as const,
          pos: [p[0] + x * t - z * s * 5.5, Math.min(p[1], 1e9) + 7, p[2] + z * t + x * s * 5.5] as Vec3,
          dir: [0, -1, 0] as Vec3,
          color: [1, 0.84, 0.64] as Vec3,
          intensity: 3600,
          radius: 34,
          inner: 0.7,
          outer: 1.35,
          street: true,
        };
      }),
    );
}

/** What the facade shader costs: the G-buffer pass alone, again and again, with the facade shader and with a plain
 *  material on the same triangles in turns (other programs on the GPU disturb both alike). Timestamps of single passes
 *  overlap on Apple GPUs and are not to be trusted, the time for a few dozen whole submissions is. &cut=AGE,ROOMS adds
 *  variants compiled with CUT_AGE, CUT_ROOMS. */
async function bench(r: Renderer, sets: [string, StaticMesh[]][]) {
  const all = (r as unknown as { passes: { name: string; enabled?: boolean }[] }).passes,
    was = all.map(p => p.enabled),
    ms = sets.map(() => [] as number[]),
    done = () => r.gpu.queue.onSubmittedWorkDone(),
    N = num('bench', 1) > 1 ? num('bench', 1) : 60,
    show = (i: number) =>
      sets.forEach(([, l], k) =>
        l.forEach(m => {
          m.visible = k === i;
        }),
      );
  for (const p of all) p.enabled = p.name === 'gbuffer';
  for (let k = 0; k < 12; k++)
    for (let j = 0; j < sets.length; j++) {
      const i = (j + k) % sets.length;
      show(i);
      r.render(1 / 60);
      await done();
      const t = performance.now();
      for (let n = 0; n < N; n++) r.render(1 / 60);
      await done();
      ms[i].push((performance.now() - t) / N);
    }
  show(0);
  all.forEach((p, i) => {
    p.enabled = was[i];
  });
  const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))],
    base = q(ms[1], 0);
  sets.forEach(([name], i) =>
    console.log(
      `[lab] G-buffer pass, ${name}: ${q(ms[i], 0).toFixed(2)} ms at best, ${q(ms[i], 0.5).toFixed(2)} median, ${(q(ms[i], 0) - base).toFixed(2)} over plain`,
    ),
  );
}

async function parity(r: Renderer, F: FacadesApi) {
  registerInclude(
    'lab/facade_parity',
    `#include </src/city/facades/layout.wgsl>
struct Q { b: u32, kind: u32, id: u32, at: u32, len: f32, top: f32, bottom: f32, lift: f32, door: u32, per: f32, long_: u32, pad: u32 }
@group(1) @binding(0) var<storage, read> q: array<Q>; @group(1) @binding(1) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) { let Q = q[id.x]; let b = buildings[Q.b]; let g = wallGrid(b, Q.kind, Q.len, Q.top, Q.bottom); let i = f32(Q.at & 0xffffu); let p = openRect(b, g, Q.kind, i, f32(Q.at >> 16u) - 1., Q.lift, Q.door == 1u);
  let on = p.kind != OPEN_NONE && layRand(b, Q.id, i) < bayShare(b.ids.x, Q.kind); let s = balconyAt(b, g, Q.kind, Q.id, i, Q.per, Q.long_ == 1u); o[id.x * 2u] = select(vec4f(0.), vec4f(f32(p.kind), p.hw, p.y0, p.y1), on); o[id.x * 2u + 1u] = vec4f(g.n, g.w, s); }`,
  );
  const d = r.gpu.device,
    N = 16384,
    R = rng(5),
    f = new Float32Array(N * 12),
    u = new Uint32Array(f.buffer),
    walls: [number, WallInfo, number, number][] = [],
    T = F.table,
    S = GPUBufferUsage,
    buf = (size: number, usage: number) => d.createBuffer({ size, usage });
  for (let n = 0; n < N; n++) {
    const b = Math.floor(R() * T.count),
      w: WallInfo = {
        kind: [1, 1, 1, 2, 2, 3, 0][Math.floor(R() * 7)],
        id: Math.floor(R() * 400),
        len: 1 + R() * R() * 60,
        top: 2 + R() * 40,
        bottom: R() < 0.7 ? 0 : R() * 14,
        door: R() < 0.3,
      },
      i = Math.floor(R() * 9),
      k = Math.floor(R() * 8) - 1,
      P = T.plans[b];
    walls.push([b, w, i, k]);
    u.set([b, w.kind, w.id, i | ((k + 1) << 16)], n * 12);
    f.set([w.len, w.top, w.bottom!, P.lift], n * 12 + 4);
    u[n * 12 + 8] = +w.door!;
    f[n * 12 + 9] = P.stack;
    u[n * 12 + 10] = +P.long;
  }
  const q = buf(f.byteLength, S.STORAGE | S.COPY_DST),
    o = buf(N * 32, S.STORAGE | S.COPY_SRC),
    back = buf(N * 32, S.MAP_READ | S.COPY_DST),
    l = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    }),
    p = r.compute('lab/facade_parity', [l]);
  d.queue.writeBuffer(q, 0, f);
  while (!p.pipe) await new Promise(t => setTimeout(t, 30));
  const e = d.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(p.pipe);
  c.setBindGroup(0, r.globals.group(p.uses));
  c.setBindGroup(
    1,
    d.createBindGroup({
      layout: l,
      entries: [
        { binding: 0, resource: { buffer: q } },
        { binding: 1, resource: { buffer: o } },
      ],
    }),
  );
  c.dispatchWorkgroups(N / 64);
  c.end();
  e.copyBufferToBuffer(o, 0, back, 0, N * 32);
  d.queue.submit([e.finish()]);
  await back.mapAsync(GPUMapMode.READ);
  const G = new Float32Array(back.getMappedRange());
  let bad = 0,
    open = 0,
    stacks = 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 2e-3;
  walls.forEach(([b, w, i, k], n) => {
    const P = T.plans[b],
      g = wallGrid(P, w),
      A = openingAt(P, w, g, i, k),
      B = balconyAt(P, w, g, i),
      v = k < 0 ? 0 : g.g + k * P.F,
      x = G.subarray(n * 8, n * 8 + 8),
      hw = A ? (A.u1 - A.u0) / 2 : 0;
    if (A) open++;
    if (B) stacks++;
    if (
      !near(g.n, x[4]) ||
      !near(g.w, x[5]) ||
      (A ? A.kind !== x[0] || !near(hw, x[1]) || !near(A.v0 - v, x[2]) || !near(A.v1 - v, x[3]) : x[0] !== 0) ||
      (B ? B[0] !== x[6] || B[1] !== x[7] : x[6] !== x[7])
    ) {
      if (bad++ < 3) console.log('[lab] differs: ' + JSON.stringify({ b, w, i, k, g, A, B, gpu: [...x] }));
    }
  });
  console.log(`[lab] layout parity: ${bad} of ${N} walls differ (${open} with an opening, ${stacks} with a balcony)`);
}

/** the painted strips of stage.ts, ten per page on grey */
function sheet(r: Renderer, view: GPUTextureView) {
  registerInclude(
    'lab/facade_stage',
    `#include <common/fullscreen>
#include <common/math>
#use sampClamp
@group(1) @binding(0) var t: texture_2d_array<f32>;
@fragment fn fs(i: FS) -> @location(0) vec4f { let g = i.uv * vec2f(2., 5.); let k = floor(g); let c = textureSampleLevel(t, sampClamp, fract(g), u32(k.x + k.y * 2.) + ${num('page', 0) * 10}u, 0.); return vec4f(linearToSrgb(vec3f(.16) * (1. - c.a) + c.rgb), 1.); }`,
  );
  const d = r.gpu.device,
    l = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } }],
    }),
    p = r.fullscreen('lab/facade_stage', l, [r.gpu.canvasFormat]),
    g = d.createBindGroup({ layout: l, entries: [{ binding: 0, resource: view }] });
  r.install({
    name: 'stage-sheet',
    stage: 'overlay',
    record: enc => {
      if (!p.pipe) return;
      const q = enc.beginRenderPass({ colorAttachments: [{ view: r.canvasView(), loadOp: 'load', storeOp: 'store' }] });
      q.setPipeline(p.pipe);
      q.setBindGroup(0, r.globals.group(p.uses));
      q.setBindGroup(1, g);
      q.draw(3);
      q.end();
    },
  });
}

const MODS = import.meta.glob([
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../materials/index.ts',
]);

lab(async ({ r }) => {
  const want = params.get('mods') ?? '';
  for (const [f, load] of Object.entries(MODS)) {
    const name = f.split('/')[1];
    if (want !== 'all' && !want.split(',').includes(name)) continue;
    const m = (await load()) as any,
      fn = m['install' + name[0].toUpperCase() + name.slice(1)];
    if (fn) r.modules[name] = await fn(r);
  }
  const F = installFacades(r),
    at = params.get('place'),
    test = params.has('bench'),
    own = r.surfaces.all.get('facade')!,
    sets: [string, StaticMesh[]][] = [['facade', []]];
  if (test) {
    sets.push(['plain', []]);
    for (const c of params.get('cut')?.split(',') ?? []) {
      r.surfaces.register({
        name: 'facade_' + c,
        code: own.code,
        vertex: 'world',
        hfFn: true,
        passes: ['gbuffer'],
        group3: own.group3,
        defines: { ['CUT_' + c]: true },
      });
      sets.push([c, []]);
    }
  }
  const add = (m: Omit<StaticInput, 'surface'>) =>
    sets.forEach(([name, l], i) => {
      const q = r.statics.add({
        surface: i === 1 ? 'world_basic' : i ? 'facade_' + name : 'facade',
        ...m,
        hf: i < 2,
        shadow: i < 2,
        tag: name,
      });
      q.visible = !i;
      l.push(q);
    });
  let left = 20,
    ok = () => {};
  if (test)
    void r.track(
      new Promise<void>(f => {
        ok = f;
      }),
    );
  const step = test
    ? () => {
        if (r.loading < 2 && left-- === 0) void bench(r, sets).then(ok);
      }
    : undefined;
  if (params.get('class') === 'stage') {
    sheet(r, F.stage);
    return;
  }
  if (params.has('parity')) void r.track(new Promise<void>(f => setTimeout(() => void parity(r, F).then(f), 1500)));
  if (at) {
    await r.track(place(r, F, params.get('cam')?.split(',').map(Number) ?? PLACES[at] ?? PLACES.queen_west, add));
    params.delete('cam');
    lamps(r);
    return step;
  }
  const cls = params.get('class') ?? 'shop_row',
    view = params.get('view') ?? 'front',
    seed = num('seed', 1),
    B = new Blocks(),
    street = 9.5,
    z = -street - 3;
  let half = 30,
    tall = 12;
  if (cls === 'street') {
    const mix = (f: 1 | -1, s: number) => {
      let x = -150;
      for (const [c, n] of (s
        ? [
            ['shop_row', 6],
            ['podium_condo', 1],
            ['shop_row', 7],
            ['warehouse', 1],
            ['shop_row', 4],
            ['midrise_condo', 1],
            ['bay_gable', 5],
          ]
        : [
            ['shop_row', 5],
            ['limestone_bank', 1],
            ['shop_row', 8],
            ['small_office', 1],
            ['shop_row', 5],
            ['modern_retail', 1],
            ['mansard_row', 5],
          ]) as [string, number][]) {
        const t = new Blocks(),
          h = row(t, c, n, z, f, seed + s + n);
        row(B, c, n, z, f, seed + s + n, x + h);
        x += h * 2 + 1;
      }
    };
    mix(1, 0);
    mix(-1, 1);
  } else if (cls === 'all')
    CLASS_LIST.forEach((c, i) => row(B, c, 2, z - Math.floor(i / 6) * 70, 1, seed, ((i % 6) - 2.5) * 110));
  else
    half = row(
      B,
      cls,
      num(
        'n',
        {
          shop_row: 6,
          bay_gable: 5,
          cottage: 5,
          mansard_row: 6,
          townhouse: 6,
          foursquare: 4,
          annex_house: 4,
          laneway_garage: 6,
        }[cls] ?? 2,
      ),
      z,
      1,
      seed,
    );
  tall = Math.max(...B.rec.height);
  F.setBuildings(B.rec);
  const m = B.wb.build(),
    sb = Uint32Array.from(B.sb),
    sp = Float32Array.from(B.sp),
    first = F.addShops(
      'lab',
      sb,
      sp,
      B.sn.map(i => B.strings[i]),
    );
  F.prepareWalls(new Uint32Array(m.vertices.buffer, m.vertices.byteOffset, m.vertices.length), { sb, sp, first });
  add(m);
  // street, curbs and pavements; the tint stands in for the scanned textures when the materials module is not loaded
  const g = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    S = 600,
    bare = !r.modules.materials,
    quad = (p: Vec3[], n: number, mat: number, tint: number) =>
      g.quad(
        ...(p.map(q => g.vert(q[0], q[1], q[2], n, q[0], q[2] + q[1], mat, bare ? tint : 0)) as [
          number,
          number,
          number,
          number,
        ]),
      );
  const slab = (z0: number, z1: number, y: number, mat: number, tint: number) =>
    quad(
      [
        [-S, y, z1],
        [S, y, z1],
        [S, y, z0],
        [-S, y, z0],
      ],
      up,
      mat,
      tint,
    );
  slab(-street, street, 0, MAT.asphalt, 0xff2a2a2a);
  slab(-S, -street, 0.15, MAT.sidewalk, 0xff7d8084);
  slab(street, S, 0.15, MAT.sidewalk, 0xff7d8084);
  quad(
    [
      [-S, 0, -street],
      [S, 0, -street],
      [S, 0.15, -street],
      [-S, 0.15, -street],
    ],
    packOct(0, 0, 1),
    MAT.sidewalk,
    0xff7d8084,
  );
  quad(
    [
      [S, 0, street],
      [-S, 0, street],
      [-S, 0.15, street],
      [S, 0.15, street],
    ],
    packOct(0, 0, -1),
    MAT.sidewalk,
    0xff7d8084,
  );
  r.statics.add({ surface: 'world_basic', ...g.build(), hf: true, tag: 'ground' });
  const V: Record<string, [Vec3, Vec3]> = {
    front: [
      [0, 1.7, z + Math.min(120, Math.max(17, half * 1.15, tall * 0.95))],
      [0, tall * 0.44, z],
    ],
    street: [
      [-half - 6, 1.6, z + 7],
      [half * 0.6, 5 + tall * 0.12, z],
    ],
    graze: [
      [-half + 1, 1.7, z + 1.3],
      [half, 4.5, z],
    ],
    close: [
      [-1.5, 1.7, z + 6],
      [0.4, 3.4, z],
    ],
    detail: [
      [0, 5.6, z + 3.2],
      [0.2, 5.8, z],
    ],
    far: [
      [-140, 1.7, z + 270],
      [0, tall * 0.45, z],
    ],
    top: [
      [-half * 0.7, tall + 26, z + 42],
      [0, tall * 0.6, z - 6],
    ],
    corner: [
      [-half - 16, 1.7, z + 17],
      [-half * 0.3, tall * 0.42, z - 4],
    ],
  };
  if (cls === 'street') {
    V.street = [
      [-96, 1.55, 2.2],
      [40, 6.5, -3],
    ];
    V.front = [
      [-20, 1.7, 6],
      [-20, 5.2, z],
    ];
    V.graze = [
      [-70, 1.6, z + 2.2],
      [60, 4.6, z],
    ];
    V.far = [
      [-420, 1.7, 1],
      [0, 9, 0],
    ];
  } else if (cls === 'all') {
    V.front = [
      [-120, 150, 260],
      [0, 0, -120],
    ];
  }
  const v = V[view] ?? V.front;
  r.camera.pos = v[0];
  r.camera.target = v[1];
  lamps(r);
  return step;
});
