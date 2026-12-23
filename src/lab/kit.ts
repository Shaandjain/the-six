/** Kit lab: what stands on, hangs from and surrounds the buildings.
 *  lab/kit.html?view=kensington          the streamed city at one of the places in kit_views.ts, or &cam=x,y,z,tx,ty,tz with y above the ground there
 *  lab/kit.html?set=row&class=bay_gable  a synthetic street of one class, both sides (&view=front|street|graze|detail|top, &n=, &seed=); class=street mixes a main street
 *  lab/kit.html?set=pieces&piece=post    the models of one piece, one option after the other (piece=all: everything; &near=0.5 comes closer, &x=0..1 slides along)
 *  &kit=0 leaves the kit out   &with=sky,gi,post adds render modules (city: also props,vegetation,landmarks,reflections)   &lod=scale of the LOD distance
 *  tools/shot.mjs with --perf --eval "__cost()" prints what the kit costs in each pass */
import { lab, num, params } from './harness';
import { extras } from './extras';
import { gamelab } from './gamelab';
import { Blocks, row } from './facades_blocks';
import { VIEWS } from './kit_views';
import { createCity } from '../city';
import { installFacades } from '../city/facades';
import { installKit, TUNE, type KitApi } from '../city/kit';
import { OPTIONS, opts, type Piece } from '../city/kit/format';
import { hex, ink } from '../city/kit/pen';
import { packOct, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { WorldMeshBuilder } from '../render/statics';
import type { Renderer } from '../render/renderer';

const UP = packOct(0, 1, 0),
  turn = () => new Promise(f => setTimeout(f, 0));

const set = params.get('set') ?? 'city';

if (set === 'city') void real();
else
  void lab(async ({ r }) => {
    TUNE.slice = 14;
    TUNE.perFrame = 1e9;
    const F = (r.modules.facades = installFacades(r)),
      kit = params.get('kit') === '0' ? null : (r.modules.kit = installKit(r));
    await extras(r);
    if (kit) await kit.ready;
    r.lodScale = num('lod', 1);
    await (set === 'pieces' ? pieces(r, kit!) : rows(r, F, kit));
    (window as any).__kit = kit;
  });

const fill = async (r: Renderer, kit: KitApi | null, jobs: [string, Uint32Array][]) => {
  if (kit)
    await r.track(
      (async () => {
        for (const [k, words] of jobs) while (kit.place(k, { words })) await turn();
      })(),
    );
};

/** The real city through its streamer, with only the modules that are asked for. */
const MODULES = import.meta.glob([
  '../materials/index.ts',
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
]) as Record<string, () => Promise<Record<string, (...a: unknown[]) => unknown>>>;

const ORDER = [
  'materials',
  'sky',
  'gi',
  'reflections',
  'post',
  'city/facades',
  'city/kit',
  'landmarks',
  'props',
  'vegetation',
];

async function real() {
  params.set('town', '0');
  // at = do not load the surroundings of the player's start first
  history.replaceState(null, '', location.search + '&at=view');
  const want = new Set([
    'materials',
    'facades',
    params.get('kit') === '0' ? '' : 'kit',
    ...(params.get('with') ?? 'sky').split(','),
  ]);
  await gamelab(async (ctx, L) => {
    const { r } = L;
    for (const path of ORDER) {
      const name = path.split('/').pop()!;
      if (want.has(name))
        r.modules[name] = await (
          await MODULES[`../${path}/index.ts`]()
        )['install' + name[0].toUpperCase() + name.slice(1)](r, ctx);
    }
    if (r.modules.kit) {
      TUNE.slice = 14;
      TUNE.perFrame = 1e9;
    }
    r.lodScale = num('lod', 1);
    (window as any).__kit = r.modules.kit;
    const city = (ctx.city = await createCity(ctx)),
      y = (x: number, z: number) => city.ground(x, z).y;
    await city.init!();
    const go = async () => {
      const c = (params.get('cam')?.split(',').map(Number) ??
        VIEWS[params.get('view') ?? ''] ??
        VIEWS.kensington) as number[];
      await city.prefetch([c[0], 0, c[2]]);
      const eye: Vec3 = [c[0], (c[1] || 1.6) + y(c[0], c[2]), c[2]];
      params.set('cam', [...eye, c[3], c[4] + y(c[1] < 40 ? c[3] : c[0], c[1] < 40 ? c[5] : c[2]), c[5]].join());
      ctx.player.teleport(eye, 0);
    };
    await go();
    L.reuse = ['view'];
    L.view = go; // places, hours and weather of one shot.mjs call come out of one page
    (window as any).__cost = (rounds?: number) => cost(r, rounds);
    return [
      {
        name: 'lab',
        update() {
          ctx.player.pos = [...r.camera.pos];
        },
      },
      { name: 'city', update: city.update },
    ];
  });
}

/** What the kit costs per frame. Draws four frames with it and four without by turns and waits for each one: other
 *  programs on the machine disturb both halves alike, and no two frames overlap. A burst counts with its quickest
 *  frame. Per pass: the lower quartile with and without the kit, and the median difference of neighbouring bursts. */
async function cost(r: Renderer, rounds = 60) {
  const S = r.instances,
    ids = S.typeList.map((t, i) => (t.name.startsWith('kit:') ? i : -1)).filter(i => i >= 0),
    blocks = [...S.blocks].filter(b => ids.includes(b.type)),
    count = ids.map(i => S.typeList[i].active),
    got: Record<string, number[]>[] = [{}, {}],
    draws = [0, 0];
  let burst: Record<string, number> = {};
  const show = (on: boolean) => {
      for (const b of blocks) b.active = on;
      ids.forEach((i, k) => {
        S.typeList[i].active = on ? count[k] : 0;
      });
    },
    note = (k: string, v: number) => {
      burst[k] = Math.min(burst[k] ?? 1e9, v);
    },
    at = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)] ?? 0;
  Object.defineProperty(r.prof, 'ms', {
    value: new Proxy({}, { get: () => undefined, set: (_, k, v) => (note(k as string, v), true) }),
  });
  Object.defineProperty(r.prof, 'span', { get: () => 0, set: v => note('span', v) }); // past the profiler's smoothing
  const draw = r.render.bind(r);
  (r as any).render = () => {}; // the page's own loop pauses
  for (let n = 0; n < rounds * 2; n++) {
    const on = n % 2;
    show(!!on);
    for (let k = 0; k < 4; k++) {
      const t = performance.now();
      draw(1 / 60);
      note('cpu', performance.now() - t);
      await r.gpu.queue.onSubmittedWorkDone();
      await turn();
    }
    draws[on] = r.stats.drawCalls;
    for (const k in burst) (got[on][k] ??= []).push(burst[k]);
    burst = {};
  }
  delete (r as any).render;
  return {
    draws,
    ...Object.fromEntries(
      Object.keys(got[1]).map(k => {
        const a = got[1][k],
          b = got[0][k] ?? [];
        return [
          k,
          `${at(a, 0.25).toFixed(2)}-${at(b, 0.25).toFixed(2)} diff ${at(
            a.map((v, i) => v - (b[i] ?? v)),
            0.5,
          ).toFixed(2)}`,
        ];
      }),
    ),
  };
}

async function rows(r: Renderer, F: ReturnType<typeof installFacades>, kit: KitApi | null) {
  const cls = params.get('class') ?? 'bay_gable',
    seed = num('seed', 1),
    B = new Blocks(),
    street = 9.5,
    home = ['bay_gable', 'annex_house', 'cottage', 'foursquare', 'mansard_row', 'townhouse', 'walkup'].includes(cls),
    yard = num('yard', home ? 5 : 0),
    z = -street - 3 - yard,
    n = num(
      'n',
      {
        shop_row: 7,
        bay_gable: 6,
        cottage: 6,
        mansard_row: 6,
        townhouse: 6,
        foursquare: 5,
        annex_house: 4,
        laneway_garage: 6,
      }[cls] ?? 2,
    );
  let half = 30;
  if (cls === 'street') {
    const mix = (f: 1 | -1, s: number) => {
      let x = -110;
      for (const [c, k] of [
        ['shop_row', 6],
        ['warehouse', 1],
        ['shop_row', 7],
        ['small_office', 1],
        ['shop_row', 6],
        ['bay_gable', 5],
      ] as [string, number][]) {
        const t = new Blocks(),
          h = row(t, c, k, z, f, seed + s + k);
        row(B, c, k, z, f, seed + s + k, x + h);
        x += h * 2 + 1;
      }
    };
    mix(1, 0);
    mix(-1, 1);
  } else {
    half = row(B, cls, n, z, 1, seed);
    if (params.get('sides') !== '1') row(B, cls, n, z, -1, seed + 5);
  }
  F.setBuildings(B.rec);
  kit?.setBuildings(B.rec);
  const m = B.wb.build(),
    words = new Uint32Array(m.vertices.buffer, m.vertices.byteOffset, m.vertices.length),
    sb = Uint32Array.from(B.sb),
    sp = Float32Array.from(B.sp),
    first = F.addShops(
      'lab',
      sb,
      sp,
      B.sn.map(i => B.strings[i]),
    );
  F.prepareWalls(words, { sb, sp, first });
  r.statics.add({ surface: 'facade', ...m, hf: true, tag: 'facades' });
  const g = new WorldMeshBuilder(),
    S = 500,
    tint = [0xff2a2a2a, 0xff7d8084, 0xff2c4a34],
    quad = (p: Vec3[], nrm: number, mat: number, t: number) =>
      g.quad(
        ...(p.map(q => g.vert(q[0], q[1], q[2], nrm, q[0], q[2] + q[1], mat, r.modules.materials ? 0 : t)) as [
          number,
          number,
          number,
          number,
        ]),
      ),
    slab = (a: number, b: number, y: number, mat: number, t: number) =>
      quad(
        [
          [-S, y, b],
          [S, y, b],
          [S, y, a],
          [-S, y, a],
        ],
        UP,
        mat,
        t,
      );
  slab(-street, street, 0, MAT.asphalt, tint[0]);
  for (const s of [-1, 1]) {
    const a = s * street,
      b = s * (street + 3),
      e = s * S;
    slab(Math.min(a, b), Math.max(a, b), 0.15, MAT.sidewalk, tint[1]);
    slab(Math.min(b, e), Math.max(b, e), 0.15, yard ? MAT.grass : MAT.sidewalk, tint[yard ? 2 : 1]);
    quad(
      s < 0
        ? [
            [-S, 0, a],
            [S, 0, a],
            [S, 0.15, a],
            [-S, 0.15, a],
          ]
        : [
            [S, 0, a],
            [-S, 0, a],
            [-S, 0.15, a],
            [S, 0.15, a],
          ],
      packOct(0, 0, -s),
      MAT.sidewalk,
      tint[1],
    );
  }
  r.statics.add({ surface: 'world_basic', ...g.build(), hf: true, tag: 'ground' });
  if (kit) {
    kit.ground = (_, q) => {
      const a = Math.abs(q);
      return a < street ? { y: 0, tag: 'asphalt' } : { y: 0.15, tag: a < street + 3 || !yard ? 'concrete' : 'grass' };
    };
    kit.walks = (_, q) => Math.max(0, Math.abs(q) - street - 3);
  }
  await fill(r, kit, [['lab', words]]);
  const tall = Math.max(...B.rec.height),
    V: Record<string, [Vec3, Vec3]> = {
      front: [
        [0, 1.7, z + Math.min(110, Math.max(13, half * 1.05, tall * 0.95))],
        [0, tall * 0.42, z],
      ],
      street: [
        [-half - 7, 1.6, z + yard + 5],
        [half * 0.5, 4.2, z],
      ],
      graze: [
        [-half + 1, 1.7, z + yard + 1.6],
        [half, 4.5, z + 1],
      ],
      detail: [
        [-3, 1.7, z + yard + 2.5],
        [1.5, 2.4, z],
      ],
      up: [
        [-2, 1.6, z + yard + 4],
        [3, 8.5, z],
      ],
      top: [
        [-half * 0.8, tall + 12, z + 26],
        [0, tall * 0.5, z - 4],
      ],
    },
    v = V[params.get('view') ?? 'street'] ?? V.street;
  r.camera.pos = v[0];
  r.camera.target = v[1];
}

/** size, count and height a piece is shown at */
const SHOW: Partial<Record<Piece, [number, number, number, number, number?]>> = {
  post: [1, 2.5, 1, 1],
  rail: [2, 0.9, 1, 16],
  steps: [1.4, 0.8, 1.2, 4],
  deck: [2.8, 0.8, 1.9, 1],
  porch: [3, 0.7, 1.9, 20, 1.6],
  gable: [3.4, 2.4, 1, 1, 0.9],
  cornice: [4, 0.95, 0.4, 7, 0.9],
  front: [4, 0.3, 0.28, 3, 2.6],
  crown: [5, 0.9, 1, 1, 0.9],
  awning: [3.4, 0.95, 1.15, 1, 1.4],
  sign: [1, 1, 0.2, 14, 0.5],
  escape: [3, 3.2, 1, 12, 0.9],
  wall: [1, 1, 1, 1, 0.6],
  pipe: [2, 3, 1, 3],
  hedge: [1.6, 1, 0.7, 1],
  walk: [1.2, 0.06, 3, 3],
  oriel: [2.5, 3.3, 0.8, 1, 0.9],
  flowers: [1.1, 0.4, 0.26, 1, 0.9],
  canopy: [4, 2.7, 2.4, 3, 2.7],
  balcony: [4, 0.2, 1.6, 3, 0.9],
  scaffold: [2.1, 2, 1.1, 1],
  board: [6, 3, 1, 3, 2.7],
  tank: [2.8, 5.6, 2.8, 1],
  mast: [0.5, 6, 0.5, 10],
  plant: [2.6, 1.6, 2, 2],
  chimney: [0.95, 1.2, 0.5, 1, 1.3],
  dock: [2.8, 3, 1, 1, 1.2],
  dormer: [1.7, 1.25, 1, 2, 0.9],
  umbrella: [2.4, 2.7, 2.4, 1],
};

/** options that only make sense on top of another one */
const BASE: Partial<Record<Piece, string>> = {
    porch: 'flat',
    gable: 'plain',
    awning: 'shed',
    cornice: 'mould',
    front: 'mould',
  },
  ONTOP = new Set([
    'frieze',
    'dentil',
    'truss',
    'sunburst',
    'finial',
    'rosette',
    'bracket',
    'corbel',
    'console',
    'lamps',
    'arms',
    'scallop',
    'arm',
    'neon',
    'tall',
    'hang',
    'skirt',
  ]);

async function pieces(r: Renderer, kit: KitApi) {
  const want = params.get('piece') ?? 'all',
    names = (Object.keys(OPTIONS) as Piece[]).filter(p => want === 'all' || want.split(',').includes(p)),
    g = new WorldMeshBuilder(),
    S = 60,
    gap = num('gap', 0.9);
  g.quad(
    g.vert(-S, 0, S, UP, 0, 0, MAT.concrete, 0xff55585a),
    g.vert(S, 0, S, UP, 1, 0, MAT.concrete, 0xff55585a),
    g.vert(S, 0, -S, UP, 1, 1, MAT.concrete, 0xff55585a),
    g.vert(-S, 0, -S, UP, 0, 1, MAT.concrete, 0xff55585a),
  );
  r.statics.add({ surface: 'world_basic', ...g.build(), hf: true, tag: 'ground' });
  const B = new Blocks();
  row(B, 'bay_gable', 3, -400, 1, num('seed', 1));
  (r.modules.facades as ReturnType<typeof installFacades>).setBuildings(B.rec);
  kit.setBuildings(B.rec);
  let z = 0,
    wide = 0;
  const demo = kit.signs.add('demo', {
    text: 'Night Baker',
    font: num('font', 6),
    w: 1,
    h: 1,
    layout: 0,
    ground: hex(0x1f3f34),
    light: 0,
    ink: hex(0xf2e6c8),
    glow: 0.6,
    second: hex(0xe8e0cc),
    line: 0.16,
    flap: 0.13,
    building: 0,
    hours: { seed: 3, use: 0, open: 0 },
  });
  for (const p of names) {
    const [w, h, d, n, up = 0] = SHOW[p] ?? [1, 1, 1, 4];
    let x = 0;
    for (const o of OPTIONS[p] as readonly string[]) {
      const on = [o, ...(ONTOP.has(o) ? [p === 'sign' ? 'box' : (BASE[p] ?? o)] : [])].reduce(
          (m, q) => m | opts(p, q as never),
          0,
        ),
        b = r.instances.addBlock(kit.type(p, on), 1),
        M = new Float32Array(16),
        sign = p === 'sign' || p === 'awning' || p === 'front' || p === 'board' || o === 'lights';
      M[0] = w;
      M[5] = h;
      M[10] = d;
      M[12] = x;
      M[13] = up;
      M[14] = z;
      M[15] = 1;
      r.instances.setMat(b, 0, M, ink(hex(p === 'hedge' ? 0x3f5a2c : 0xd8d2c0), n), ((sign ? demo : 1) | on) >>> 0);
      r.instances.commit(b);
      x += w + gap;
    }
    wide = Math.max(wide, x);
    z -= Math.max(h, d) * 1.1 + 1.6;
  }
  const k = num('near', 1),
    mid = num('x', 0.5) * wide;
  r.camera.pos = [mid, 1.6 + (wide * 0.16 - z * 0.25) * k, Math.max(3.2, wide * 0.62) * k];
  r.camera.target = [mid - gap / 2, 0.9 + (names.length > 1 ? 0 : 0.2), z * 0.5 + 0.8];
}
