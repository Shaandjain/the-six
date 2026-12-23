/** What drives and parks in the streets: meshes, paint, lamps and light rigs. The simulation (src/traffic/index.ts)
 *  decides where it goes.
 *
 *  Body space of every vehicle: metres, +X right, +Y up, -Z forward (yaw 0 faces -Z), origin ON THE ROAD under the
 *  centre of the bounding box. Rigid kinds take one pose. Articulated kinds (spec.hinges) take one pose per module,
 *  front to back: module i spans hinges[i-1]..hinges[i] and its origin is on the road or rail under the middle of that
 *  span, see moduleSpans().
 *
 *  This module also blinks the indicators, lights the head and tail lamps, and pushes lights and r.boxes for everything
 *  it draws, so the simulation only calls create(), set(), visible(), remove() and parked(). */
import type { Quat, Vec3 } from '../core/math';
import { quat } from '../core/math';
import { packLoad } from '../core/pack';
import { hashU32, rng, weighted } from '../core/rng';
import { genMips, TU } from '../gpu/textures';
import type { Block, PartDesc } from '../render/instances';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import type { TrafficAgent } from '../game/api';
import table from '../../data/vehicles.json';

export type VehicleKind = TrafficAgent['kind'] | 'ambulance' | 'garbage' | 'boxtruck';

export interface VehicleSpec {
  kind: VehicleKind;
  /** half extents: x half width without mirrors, y half height, z half length (whole vehicle, all modules in a line) */
  half: Vec3;
  wheelbase: number;
  wheelRadius: number;
  /** wheel centres in body space, front axle first; the first two steer (cyclists: one front, one rear). Articulated
   *  kinds: as if standing in a straight line, origin at the middle of the whole vehicle */
  wheels: Vec3[];
  mass: number;
  seats: number;
  /** joints of streetcars and articulated buses, metres from the front */
  hinges?: number[];
  /** streetcar bogie pivots, metres from the front: these points follow the rails (modules 0, 2, 4) */
  bogies?: number[];
  /** share in ordinary traffic and in parked rows, 0 = only when asked for */
  share: number;
}

export interface VehiclePose {
  pos: Vec3;
  q: Quat;
}

export interface VehicleState {
  /** rolled angle in radians, grows when driving forward */
  wheelSpin: number;
  /** front wheel angle in radians, positive = left (same sign as yaw) */
  steer: number;
  brake: boolean;
  reverse: boolean;
  /** -1 left, 1 right, 2 hazards. Blinking happens here */
  indicator: -1 | 0 | 1 | 2;
  /** 0 off (daytime running lamps stay on), 1 low beam, 2 high beam */
  head: 0 | 1 | 2;
  /** 0 closed .. 1 open: streetcar and bus doors on the right side */
  doors?: number;
  /** 0 clean .. 1 filthy; default comes from the seed and the weather */
  dirt?: number;
  /** contact strip height above the rail in metres, default 5.55 (the usual wire height), 0 = folded */
  pantograph?: number;
  /** suspension lean in radians when the pose itself stays parallel to the road, so the wheels do not lift: pitch > 0 =
   *  nose up, roll > 0 = leans to the left */
  pitch?: number;
  roll?: number;
  /** flashing roof lights of police cars and ambulances */
  beacon?: boolean;
  /** somebody at the wheel, default true */
  driver?: boolean;
}

export interface VehicleVisual {
  readonly model: string;
  readonly spec: VehicleSpec;
  set(pose: VehiclePose[], o: VehicleState): void;
  visible(on: boolean): void;
  remove(): void;
}

export interface VehicleModels {
  /** keyed by model name: sedan_compact, sedan_mid, suv_compact, suv_large, hatch, pickup, minivan, cargovan, taxi,
   *  police, boxtruck, garbage, ambulance, bus, bus_artic, streetcar, cyclist, courier */
  specs: Record<string, VehicleSpec>;
  /** kind = a model name, or an agent kind ('sedan', 'suv', 'van', 'truck', ...) and the seed picks one of its models.
   *  The visual carries its model and spec. */
  create(
    kind: string,
    seed: number,
    o?: {
      /** 0xRRGGBB paint */
      color?: number;
      /** destination blind of buses and streetcars, index into signs */
      sign?: number;
    },
  ): VehicleVisual;
  /** model name for an agent kind and seed, without creating anything */
  pick(kind: string, seed: number): string;
  /** parked cars: static instances, cheap. kinds[i] indexes parkedKinds; xf = x y z yaw per car, y on the road
   *  surface */
  parked(key: string, kinds: Uint8Array, xf: Float32Array, seeds: Uint32Array): void;
  removeParked(key: string): void;
  parkedKinds: readonly string[];
  /** texts of the destination blinds: 0-7 streetcar routes (0 = 501 QUEEN to NEVILLE PARK), 8-15 buses */
  signs: readonly string[];
}

interface Row {
  kind: string;
  L: number;
  W: number;
  H: number;
  wb: number;
  fo: number;
  tf: number;
  tr: number;
  r: number;
  tw: number;
  axles?: number[];
  hinges?: number[];
  bogies?: number[];
  mass: number;
  seats: number;
  share: number;
}

const rows = table.models as Record<string, Row>;

/** Dimensions of every model, available without a renderer (tests, headless simulation). */
export const VEHICLE_SPECS: Record<string, VehicleSpec> = Object.fromEntries(
  Object.entries(rows).map(([name, m]) => {
    const axles = m.bogies ? m.bogies.flatMap(b => [b - m.wb / 2, b + m.wb / 2]) : (m.axles ?? [m.fo, m.fo + m.wb]);
    const wheels = axles.flatMap((a, i): Vec3[] => {
      const t = (i ? m.tr : m.tf) / 2,
        z = a - m.L / 2;
      return t
        ? [
            [-t, m.r, z],
            [t, m.r, z],
          ]
        : [[0, m.r, z]];
    });
    return [
      name,
      {
        kind: m.kind as VehicleKind,
        half: [m.W / 2, m.H / 2, m.L / 2],
        wheelbase: m.wb,
        wheelRadius: m.r,
        wheels,
        mass: m.mass,
        seats: m.seats,
        hinges: m.hinges,
        bogies: m.bogies,
        share: m.share,
      },
    ];
  }),
);

/** Order used by the kinds array of parked(). */
export const PARKED_KINDS = [
  'sedan_compact',
  'sedan_mid',
  'suv_compact',
  'suv_large',
  'hatch',
  'pickup',
  'minivan',
  'cargovan',
  'taxi',
  'boxtruck',
] as const;

/** [front, back] of every module in metres from the front; a rigid vehicle is one module. Module origins sit at the
 *  middle of the span. */
export function moduleSpans(s: VehicleSpec): [number, number][] {
  const c = [0, ...(s.hinges ?? []), s.half[2] * 2];
  return c.slice(1).map((b, i) => [c[i], b]);
}

/** Seeded choice of a model for an agent kind. */
export function pickModel(kind: string, seed: number): string {
  if (VEHICLE_SPECS[kind]) return kind;
  if (kind === 'truck') return 'boxtruck';
  const c = Object.entries(VEHICLE_SPECS)
    .filter(([, s]) => s.kind === kind)
    .map(([n, s]) => [n, s.share || 1] as const);
  if (!c.length) throw new Error('unknown vehicle kind ' + kind);
  return weighted(rng(seed ^ 0x51ed), c);
}

/** Canadian paint shares, sRGB 0xRRGGBB. */
const PAINT: [number, number][] = [
  [0xf1f2f0, 27],
  [0x0b0c0e, 21],
  [0x55595c, 17],
  [0xa9adb0, 11],
  [0x1c3355, 7],
  [0x23548f, 3],
  [0x8c1518, 6],
  [0x5e1016, 2],
  [0x2d3b34, 2],
  [0x6d6a5f, 2],
  [0xb7b9b4, 2],
];

const rgba = (c: number) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
/** least dirt of a model: working vehicles see less soap */
const GRIME: Record<string, number> = { garbage: 0.45, boxtruck: 0.25, cargovan: 0.15, pickup: 0.1 };

// ---- runtime
/** lamp channels, same order as LAMPS in tools/vehicles/core.py */
const enum L {
  DRL = 1,
  LOW,
  HIGH,
  INDL,
  INDR,
  TAIL,
  BRAKE,
  REVERSE,
  PLATE,
  CABIN,
  MARKER,
  ROOF,
  EMERG,
  TAILBRAKE,
  CLUSTER,
}

const STATE_WORDS = 28,
  MAX_STATES = 640,
  TYPE_WORDS = 76,
  MAX_TYPES = 64,
  NLIGHT = 120;

const lin = (c: number) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

interface Model {
  name: string;
  spec: VehicleSpec;
  mods: { type: number; ty: number; z0: number }[];
  head: Vec3[];
  tail: Vec3[];
  heavy: boolean;
  grime: number;
}

interface Live {
  m: Model;
  seed: number;
  hash: number;
  slots: number[];
  blocks: Block[];
  color: Vec3;
  pose: VehiclePose[];
  st: VehicleState;
  on: boolean;
  fresh: boolean;
  sign: number;
  d: number;
  /** wheel angle a frame ago; bikes: how far the rider has put a foot down */
  spin: number;
  foot: number;
}

const REST: VehicleState = { wheelSpin: 0, steer: 0, brake: false, reverse: false, indicator: 0, head: 0 };

export async function installVehicleModels(r: Renderer): Promise<VehicleModels> {
  const d = r.gpu.device,
    q = r.gpu.queue,
    B = GPUBufferUsage,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const stateBuf = d.createBuffer({
      label: 'vehStates',
      size: MAX_STATES * STATE_WORDS * 4,
      usage: B.STORAGE | B.COPY_DST,
    }),
    typeBuf = d.createBuffer({ label: 'vehTypes', size: MAX_TYPES * TYPE_WORDS * 4, usage: B.STORAGE | B.COPY_DST });
  const S = new Float32Array(MAX_STATES * STATE_WORDS),
    SU = new Uint32Array(S.buffer),
    free: number[] = Array.from({ length: MAX_STATES - 1 }, (_, i) => MAX_STATES - 1 - i);
  let top = 1;
  // lettering atlas
  const names = Object.keys(VEHICLE_SPECS),
    [atlas, ...packs] = await r.track(
      Promise.all(
        ['atlas', ...names].map(n =>
          packLoad(`/vehicles/${n}.pack`).catch(e => {
            console.warn(`[vehicles] ${n}: ${e.message}`);
            return null;
          }),
        ),
      ),
    );
  const tex = d.createTexture({
    label: 'vehAtlas',
    size: [1024, 1024],
    format: 'r8unorm',
    mipLevelCount: 7,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
  });
  if (atlas)
    q.writeTexture({ texture: tex }, atlas.arrays.img as Uint8Array<ArrayBuffer>, { bytesPerRow: 1024 }, [1024, 1024]);
  genMips(d, tex);
  // normals of the smooth car bodies, one layer each: panels mirror the street without showing their triangles
  const bodies = names.filter((_, k) => packs[k]?.arrays.nmap),
    maps = d.createTexture({
      label: 'vehBodies',
      size: [512, 320, Math.max(1, bodies.length)],
      format: 'rg16float',
      mipLevelCount: 4,
      usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
    });
  bodies.forEach((n, i) =>
    q.writeTexture(
      { texture: maps, origin: [0, 0, i] },
      packs[names.indexOf(n)]!.arrays.nmap as Uint16Array<ArrayBuffer>,
      { bytesPerRow: 2048 },
      [512, 320],
    ),
  );
  genMips(d, maps);
  const layout = d.createBindGroupLayout({
    label: 'vehicles',
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VF, texture: {} },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
    ],
  });
  const group = d.createBindGroup({
      label: 'vehicles',
      layout,
      entries: [
        { binding: 0, resource: { buffer: stateBuf } },
        { binding: 1, resource: { buffer: typeBuf } },
        { binding: 2, resource: tex.createView() },
        { binding: 3, resource: maps.createView({ dimension: '2d-array' }) },
      ],
    }),
    group3 = { layout, group: () => group };
  const w = atlas?.meta.words ?? {},
    ont = w.ontario ?? [0, 0],
    slo = w.slogan ?? [0, 0],
    defines = { ONT_X: ont[0], ONT_Y: ont[1], SLO_X: slo[0], SLO_Y: slo[1] },
    base = { vertex: 'mesh' as const, instanced: true, group3 };
  r.surfaces.register({
    ...base,
    name: 'veh',
    code: '/src/traffic/veh.surface.wgsl',
    passes: ['gbuffer'],
    defines: { ...defines, PROXY: false },
  });
  r.surfaces.register({
    ...base,
    name: 'veh_proxy',
    code: '/src/traffic/veh.surface.wgsl',
    passes: ['shadow', 'cube'],
    defines: { ...defines, PROXY: true },
  });
  r.surfaces.register({ ...base, name: 'veh_glass', code: '/src/traffic/veh_glass.surface.wgsl', passes: ['forward'] });
  r.surfaces.register({ ...base, name: 'veh_decal', code: '/src/traffic/veh_decal.surface.wgsl', passes: ['decal'] });

  // meshes and per-type tables
  const models = new Map<string, Model>(),
    T = new Float32Array(MAX_TYPES * TYPE_WORDS);
  let nt = 1;
  names.forEach((name, k) => {
    const p = packs[k],
      spec = VEHICLE_SPECS[name],
      spans = moduleSpans(spec),
      len = spec.half[2] * 2,
      grime = GRIME[name] ?? 0;
    if (!p) return;
    const heavy = ['bus', 'streetcar', 'boxtruck', 'garbage', 'ambulance'].includes(spec.kind),
      far = heavy ? 1.45 : spec.kind === 'cyclist' || spec.kind === 'courier' ? 0.7 : 1;
    const mesh = (i: number, l: number, g: string) => {
      const v = p.arrays[`m${i}l${l}${g}v`];
      return v ? r.instances.addMesh(v, p.arrays[`m${i}l${l}${g}i`] as Uint32Array) : undefined;
    };
    const layer = bodies.indexOf(p.meta.body?.of),
      skin: number[] = layer < 0 ? [0, 1, 1, 1] : [layer + 1, ...packs[names.indexOf(bodies[layer])]!.meta.body.size];
    const mods = spans.map(([a, b], i) => {
      const o = nt * TYPE_WORDS,
        z0 = (a + b) / 2 - len / 2,
        info = p.meta.modules[i] ?? {},
        ws: number[][] =
          info.wheels ??
          spec.wheels
            .filter(c => c[2] >= a - len / 2 && c[2] <= b - len / 2)
            .map((c, j) => [
              c[0],
              c[1],
              c[2] - z0,
              i === 0 && j < (spec.wheels[0][0] === 0 ? 1 : 2) && !spec.bogies ? 1 : 0,
            ]);
      T.set(
        [
          spec.half[0],
          spec.half[1],
          (b - a) / 2,
          grime,
          spec.wheelRadius,
          rows[name].tw / 2,
          i,
          spec.bogies ? 2 : heavy ? 1 : spec.kind === 'cyclist' || spec.kind === 'courier' ? 3 : 0,
        ],
        o,
      );
      ws.slice(0, 8).forEach((c, j) => T.set(c, o + 8 + j * 4));
      (info.parts ?? []).slice(0, 8).forEach((c: number[], j: number) => T.set(c, o + 40 + j * 4));
      T.set(skin, o + 72);
      const L0 = mesh(i, 0, 'b')!,
        L1 = mesh(i, 1, 'b')!,
        L2 = mesh(i, 2, 'b')!,
        g0 = mesh(i, 0, 'g'),
        g1 = mesh(i, 1, 'g'),
        d0 = mesh(i, 0, 'd'),
        parts: PartDesc[] = [
          {
            surface: 'veh',
            shadow: false,
            lods: [
              { mesh: L0, maxDist: 30 * far },
              { mesh: L1, maxDist: 105 * far },
              { mesh: L2, maxDist: 650 },
            ],
          },
          {
            surface: 'veh_proxy',
            lods: [
              { mesh: L1, maxDist: 60 },
              { mesh: L2, maxDist: 150 },
            ],
            shadowDist: 150,
          },
        ];
      if (g0)
        parts.push({
          surface: 'veh_glass',
          shadow: false,
          lods: [{ mesh: g0, maxDist: 30 * far }, ...(g1 ? [{ mesh: g1, maxDist: 105 * far }] : [])],
        });
      if (g1) parts.push({ surface: 'veh_proxy', lods: [{ mesh: g1, maxDist: 60 }], shadowDist: 60 });
      if (d0) parts.push({ surface: 'veh_decal', shadow: false, lods: [{ mesh: d0, maxDist: 110 * far }] });
      return {
        type: r.instances.defineType({
          name: `veh:${name}:${i}`,
          parts,
          center: [0, spec.half[1], 0],
          radius: Math.hypot(spec.half[0] + 0.2, spec.half[1], (b - a) / 2 + 0.6),
        }),
        ty: nt++,
        z0,
      };
    });
    models.set(name, { name, spec, mods, head: p.meta.info.head ?? [], tail: p.meta.info.tail ?? [], heavy, grime });
  });
  q.writeBuffer(typeBuf, 0, T);
  const model = (n: string) => models.get(n) ?? models.get('sedan_mid') ?? [...models.values()][0];
  const paint = (name: string, seed: number, c?: number) =>
      c ??
      (name === 'taxi'
        ? 0xe4551d
        : ['streetcar', 'bus', 'bus_artic'].includes(name)
          ? 0xb8141c
          : name === 'police'
            ? 0x4a4b4d
            : ['ambulance', 'garbage'].includes(name)
              ? 0xf0f1ef
              : name === 'boxtruck' || name === 'cargovan'
                ? weighted(rng(seed), [
                    [0xf1f2f0, 78],
                    [0xa9adb0, 8],
                    [0x0b0c0e, 7],
                    [0x1c3355, 7],
                  ] as const)
                : weighted(rng(seed), PAINT)),
    tintOf = (c: number, ty: number) => ((rgba(c) & 0xffffff) | (ty << 24)) >>> 0;
  const live = new Set<Live>(),
    parkedCars = new Map<string, { blocks: Block[]; xf: Float32Array; kinds: Uint8Array; seeds: Uint32Array }>();
  let near: { x: number; y: number; z: number; yaw: number; s: VehicleSpec; c: Vec3 }[] = [],
    tick = 0;

  const lampBytes = (o: number, v: number[]) => {
    for (let i = 0; i < 4; i++)
      SU[o + 8 + i] = (v[i * 4] | (v[i * 4 + 1] << 8) | (v[i * 4 + 2] << 16) | (v[i * 4 + 3] << 24)) >>> 0;
  };
  const blink = (h: number, t: number) => {
    const f = (t * 1.45 + (h & 255) / 256) % 1;
    return f < 0.5 ? Math.min(1, f * 22) : Math.max(0, 1 - (f - 0.5) * 14);
  };
  const V: number[] = new Array(16).fill(0),
    dir = (z: number, y: number): Vec3 => {
      const n = Math.hypot(z, y);
      return [0, y / n, z / n];
    };
  const pool: LightDesc[] = Array.from({ length: NLIGHT }, () => ({
    type: 'point' as const,
    pos: [0, 0, 0] as Vec3,
    color: [1, 1, 1] as Vec3,
    intensity: 0,
    radius: 1,
    on: false,
  }));
  for (const l of pool) r.lights.dynamic.add(l);
  let nl = 0;
  const light = (
    type: 'point' | 'spot',
    pos: Vec3,
    color: Vec3,
    cd: number,
    radius: number,
    dv?: Vec3,
    inner = 0.1,
    outer = 0.5,
    size = 0.06,
  ) => {
    if (nl >= NLIGHT) return;
    Object.assign(pool[nl++], { type, pos, color, intensity: cd, radius, dir: dv, inner, outer, size, on: true });
  };

  /** writes one vehicle into the state buffer and adds its lights */
  const update = (v: Live, t: number, dt: number, dark: number) => {
    const s = v.st,
      bike = v.m.spec.half[0] < 0.4,
      b = blink(v.hash, t),
      ind = s.indicator,
      lit = s.head > 0;
    V.fill(0);
    const k = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)));
    V[L.DRL] = k(lit ? 0.35 : 1);
    V[L.LOW] = k(s.head ? 1 : 0);
    V[L.HIGH] = k(s.head === 2 ? 1 : 0);
    V[L.INDL] = k(ind === -1 || ind === 2 ? b : 0);
    V[L.INDR] = k(ind >= 1 ? b : 0);
    V[L.TAIL] = V[L.PLATE] = V[L.MARKER] = V[L.CLUSTER] = k(lit ? 1 : 0);
    V[L.BRAKE] = k(s.brake ? 1 : 0);
    V[L.REVERSE] = k(s.reverse ? 1 : 0);
    V[L.TAILBRAKE] = k(s.brake ? 1 : lit ? 0.11 : 0);
    V[L.CABIN] = k(v.m.heavy ? 0.25 + 0.75 * dark : 0);
    V[L.ROOF] = k(lit ? 1 : 0.15);
    V[L.EMERG] = k(s.beacon ? 1 : 0);
    const was = v.spin,
      turn = Math.PI * 200;
    v.spin = s.wheelSpin;
    if (bike) {
      const still = Math.abs(s.wheelSpin - was) < 0.002;
      v.foot = Math.min(1, Math.max(0, v.foot + (still ? dt * 2.2 : -dt * 3.5)));
    }
    v.slots.forEach((slot, i) => {
      const o = slot * STATE_WORDS,
        me = v.pose[Math.min(i, v.pose.length - 1)],
        nx = v.pose[i + 1];
      S[o] = s.wheelSpin % turn;
      S[o + 15] = was - s.wheelSpin + S[o];
      S[o + 1] = s.steer;
      S[o + 2] = bike ? v.foot * v.foot * (3 - 2 * v.foot) : (s.doors ?? 0);
      S[o + 3] = s.dirt ?? v.m.grime + (1 - v.m.grime) * ((((v.hash >>> 9) & 1023) / 1023) ** 2 * 0.6 + 0.04);
      const [pa, pb] = pantograph(s.pantograph ?? 5.55);
      S[o + 4] = pa;
      S[o + 5] = pb;
      S[o + 6] = s.pitch ?? 0;
      S[o + 7] = s.roll ?? 0;
      lampBytes(o, V);
      SU[o + 12] = v.hash;
      SU[o + 13] = v.sign;
      SU[o + 14] = s.driver === false ? 0 : 1;
      if (nx) {
        const c = quat.conj(me.q),
          qr = quat.mul(c, nx.q),
          p = quat.rot(c, [nx.pos[0] - me.pos[0], nx.pos[1] - me.pos[1], nx.pos[2] - me.pos[2]]),
          dz = v.m.mods[i + 1].z0 - v.m.mods[i].z0;
        for (let a = 0; a < 3; a++) {
          const e: Vec3 = [a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0],
            h = quat.rot(qr, e);
          S[o + 16 + a] = h[0];
          S[o + 20 + a] = h[1];
          S[o + 24 + a] = h[2];
        }
        for (let a = 0; a < 3; a++) S[o + 19 + a * 4] = p[a] - S[o + 18 + a * 4] * dz;
      }
    });
    if (dark < 0.05 && !s.beacon) return;
    const f = v.pose[0],
      e = v.pose[v.pose.length - 1],
      at = (P: VehiclePose, m: number, x: number, y: number, z: number): Vec3 => {
        const g = quat.rot(P.q, [x, y, z - v.m.mods[m].z0]);
        return [P.pos[0] + g[0], P.pos[1] + g[1], P.pos[2] + g[2]];
      },
      H = v.m.spec.half,
      last = v.m.mods.length - 1,
      h0 = v.m.head[0] ?? [H[0] * 0.7, 0.7, -H[2]],
      t0 = v.m.tail[0] ?? [H[0] * 0.75, 0.85, H[2]],
      one = bike;
    if (lit && v.d < 110) {
      const D = quat.rot(f.q, dir(-1, -0.052)),
        cd = (s.head === 2 ? 16000 : 9000) * dark,
        two = v.d < 45 && !one;
      for (const x of two ? [-1, 1] : [0])
        light(
          'spot',
          at(f, 0, x * h0[0], h0[1], h0[2] - 0.05),
          [1, 0.96, 0.9],
          cd * (two ? 0.6 : one ? 0.08 : 1.1),
          42,
          D,
          0.03,
          0.4,
          0.07,
        );
    }
    // rear lamps and indicators are wide spots that look away from the vehicle, so none of them lights the car it
    // belongs to
    if (v.d < 70) {
      const red = (lit ? 14 : 0) + (s.brake ? 170 : 0),
        aft = quat.rot(e.q, dir(1, -0.15)),
        rear = t0[2] + 0.04;
      if (red && !one)
        light('spot', at(e, last, 0, t0[1], rear), [1, 0.045, 0.02], red * dark, s.brake ? 11 : 6, aft, 0.5, 1.45, 0.3);
      if (ind && b > 0.05 && v.d < 45)
        for (const x of ind === 2 ? [-1, 1] : [ind]) {
          light(
            'spot',
            at(f, 0, x * h0[0], h0[1], h0[2] - 0.04),
            [1, 0.42, 0.04],
            160 * b * dark,
            7,
            quat.rot(f.q, [x * 0.6, -0.1, -0.79]),
            0.5,
            1.4,
          );
          light(
            'spot',
            at(e, last, x * t0[0], t0[1], rear),
            [1, 0.3, 0.03],
            110 * b * dark,
            7,
            quat.rot(e.q, [x * 0.6, -0.1, 0.79]),
            0.5,
            1.4,
          );
        }
      if (s.reverse) light('spot', at(e, last, 0, t0[1], rear), [1, 0.98, 0.94], 220 * dark, 10, aft, 0.4, 1.3);
    }
    if (v.d < 70 && (v.m.spec.kind === 'bus' || v.m.spec.kind === 'streetcar'))
      v.m.mods.forEach((m, i) => {
        const p = v.pose[i];
        if (p) light('point', at(p, i, 0, 1.9, m.z0), [1, 0.93, 0.8], 260 * dark, 8, undefined, 0, 0, 0.4);
      }); // a lit saloon shines on the road beside it
    if (s.beacon) {
      const c = Math.sin(t * 13 + v.hash) > 0;
      light(
        'point',
        at(f, 0, c ? 0.45 : -0.45, H[1] * 2 + 0.15, 0),
        c ? [1, 0.03, 0.02] : [0.05, 0.12, 1],
        700 * (0.15 + dark),
        30,
        undefined,
        0,
        0,
        0.1,
      );
    }
  };

  r.install({
    name: 'vehicles',
    stage: 'upload',
    update(rr, dt) {
      const c = rr.camera.pos,
        dark = Math.min(1, Math.max(0, rr.env.night * 1.4 - 0.1)),
        list = [...live].filter(v => v.on && v.pose.length);
      for (const v of list) v.d = Math.hypot(v.pose[0].pos[0] - c[0], v.pose[0].pos[2] - c[2]);
      list.sort((a, b) => a.d - b.d);
      nl = 0;
      for (const v of list) update(v, rr.env.seconds, dt, dark);
      for (let i = nl; i < NLIGHT; i++) pool[i].on = false;
      if (top > 1) q.writeBuffer(stateBuf, 0, S, 0, top * STATE_WORDS);
      // moving occluders for GI and reflections: everything that drives, then the parked cars around the camera
      let n = 0;
      for (const v of list) {
        if (v.d > 85 || n > 70) break;
        const s = v.m.spec;
        v.pose.forEach((p, i) => {
          const a = moduleSpans(s)[i];
          if (!a) return;
          const g = 0.32,
            y = s.half[1] + g / 2,
            o = quat.rot(p.q, [0, y, 0]),
            fw = quat.rot(p.q, [0, 0, -1]);
          rr.boxes.push({
            pos: [p.pos[0] + o[0], p.pos[1] + o[1], p.pos[2] + o[2]],
            yaw: Math.atan2(-fw[0], -fw[2]),
            half: [s.half[0] * 0.94, s.half[1] - g / 2, ((a[1] - a[0]) / 2) * 0.97],
            color: v.color,
            rough: 0.3,
            emit: v.m.heavy ? 0.25 * dark : 0,
          });
          n++;
        });
      }
      if (tick++ % 12 === 0) {
        const all: [number, (typeof near)[0]][] = [];
        for (const g of parkedCars.values())
          for (let i = 0; i < g.kinds.length; i++) {
            const x = g.xf[i * 4],
              z = g.xf[i * 4 + 2],
              D = Math.hypot(x - c[0], z - c[2]);
            if (D < 60) {
              const nm = PARKED_KINDS[g.kinds[i]],
                k = paint(nm, g.seeds[i]);
              all.push([
                D,
                {
                  x,
                  y: g.xf[i * 4 + 1],
                  z,
                  yaw: g.xf[i * 4 + 3],
                  s: VEHICLE_SPECS[nm],
                  c: [lin((k >> 16) & 255), lin((k >> 8) & 255), lin(k & 255)],
                },
              ]);
            }
          }
        all.sort((a, b) => a[0] - b[0]);
        near = all.slice(0, 48).map(a => a[1]);
      }
      for (const p of near)
        rr.boxes.push({
          pos: [p.x, p.y + p.s.half[1] + 0.14, p.z],
          yaw: p.yaw,
          half: [p.s.half[0] * 0.94, p.s.half[1] - 0.14, p.s.half[2] * 0.97],
          color: p.c,
          rough: 0.3,
        });
    },
  });

  const api: VehicleModels = {
    specs: VEHICLE_SPECS,
    parkedKinds: PARKED_KINDS,
    pick: pickModel,
    signs: atlas?.meta.signs ?? [],
    create(kind, seed, o) {
      const name = pickModel(kind, seed),
        m = model(name),
        hash = hashU32(seed | 0) & 0x7fffffff,
        col = paint(name, seed, o?.color);
      if (free.length < m.mods.length) throw new Error('too many moving vehicles');
      const v: Live = {
        m,
        seed,
        hash,
        slots: m.mods.map(() => free.pop()!),
        blocks: m.mods.map(x => r.instances.addBlock(x.type, 1, true)),
        color: [lin((col >> 16) & 255), lin((col >> 8) & 255), lin(col & 255)],
        pose: [],
        st: REST,
        on: true,
        fresh: true,
        sign: o?.sign ?? (name === 'streetcar' ? hash % 8 : 8 + (hash % 8)),
        d: 0,
        spin: 0,
        foot: 0,
      };
      top = Math.max(top, ...v.slots.map(s => s + 1));
      live.add(v);
      v.blocks.forEach((b, i) =>
        r.instances.set(b, 0, [0, -1000, 0], quat.identity(), 1, tintOf(col, m.mods[i].ty), v.slots[i], true),
      );
      return {
        model: name,
        spec: VEHICLE_SPECS[name],
        set(pose, st) {
          v.pose = pose.map(p => ({ pos: [...p.pos], q: [...p.q] }));
          v.st = st;
          v.blocks.forEach((b, i) => {
            const p = pose[Math.min(i, pose.length - 1)];
            r.instances.set(b, 0, p.pos, p.q, 1, tintOf(col, m.mods[i].ty), v.slots[i], !v.on);
            if (v.fresh) r.instances.resetMotion(b);
          });
          if (v.fresh) v.spin = st.wheelSpin;
          v.fresh = false;
        },
        visible(on) {
          if (on && !v.on) v.fresh = true;
          v.on = on;
          for (const b of v.blocks) r.instances.hide(b, 0, !on);
        },
        remove() {
          if (!live.delete(v)) return;
          for (const b of v.blocks) r.instances.removeBlock(b);
          free.push(...v.slots);
        },
      };
    },
    parked(key, kinds, xf, seeds) {
      api.removeParked(key);
      const out: Block[] = [];
      PARKED_KINDS.forEach((name, k) => {
        const ids: number[] = [];
        kinds.forEach((v, i) => {
          if (v === k) ids.push(i);
        });
        if (!ids.length) return;
        const m = model(name),
          b = r.instances.addBlock(m.mods[0].type, ids.length);
        ids.forEach((i, j) =>
          r.instances.set(
            b,
            j,
            [xf[i * 4], xf[i * 4 + 1], xf[i * 4 + 2]],
            quat.fromYaw(xf[i * 4 + 3]),
            1,
            tintOf(paint(name, seeds[i]), m.mods[0].ty),
            (hashU32(seeds[i] | 0) | 0x80000000) >>> 0,
          ),
        );
        r.instances.commit(b);
        out.push(b);
      });
      parkedCars.set(key, { blocks: out, xf: xf.slice(), kinds: kinds.slice(), seeds: seeds.slice() });
      tick = 0;
    },
    removeParked(key) {
      for (const b of parkedCars.get(key)?.blocks ?? []) r.instances.removeBlock(b);
      parkedCars.delete(key);
      tick = 0;
    },
  };
  return api;
}

/** Two-bar linkage of the streetcar's pantograph: angles of lower and upper arm for a strip height above the rail.
 *  Measures match tools/vehicles/streetcar.py. */
export const PANTO = { base: 3.62, lower: 1.55, upper: 1.72, foldedLower: 0.07, bow: 0.12 };

function pantograph(h: number): [number, number] {
  const P = PANTO,
    y = Math.min(P.lower + P.upper - 0.15, Math.max(0.02, h - P.base - P.bow)),
    reach = 0.35,
    D = Math.hypot(y, reach),
    a = Math.acos(Math.min(1, Math.max(-1, (P.lower ** 2 + D * D - P.upper ** 2) / (2 * P.lower * D)))),
    lo = Math.atan2(y, reach) + a;
  const kz = P.lower * Math.cos(lo),
    ky = P.lower * Math.sin(lo),
    up = Math.atan2(y - ky, reach - kz);
  return [lo, up];
}
