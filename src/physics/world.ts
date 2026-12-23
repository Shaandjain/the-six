/** The collision world: Rapier for solid things, plus the bookkeeping that keeps thousands of props and vehicles free
 *  of charge until the car is near them. The car itself is integrated in car.ts; Rapier only decides what happens when
 *  its body touches something. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import type { Ctx, PhysicsApi, RayHit, VehicleBody } from '../game/api';
import type { Quat, Vec3 } from '../core/math';
import type { SurfaceTag } from '../materials/table';
import type { Contact, Ground } from './car';
import { openWays } from './openings';
import { isPost, matter, outline } from './shapes';
import { TAGS, tagIndex } from './surfaces';
import { clamp, smoothstep } from '../core/math';

/** Collision layers, one bit each. Props that a camera cannot look over or past are in `screen` as well. */
export const L = {
  ground: 1,
  building: 2,
  other: 4,
  prop: 8,
  vehicle: 16,
  player: 32,
  debris: 64,
  screen: 128,
} as const;

const ALL = 0xffff,
  groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;

const G_STATIC = (k: number) => groups(k, ALL),
  G_PROP = groups(L.prop, L.player | L.vehicle),
  G_SCREEN = groups(L.prop | L.screen, L.player | L.vehicle),
  G_VEH = groups(L.vehicle, ALL & ~L.debris),
  G_DEBRIS = groups(L.debris, L.ground | L.building | L.other | L.debris);

export const G_PLAYER = groups(L.player, ALL & ~L.debris),
  G_WHEEL = groups(ALL, L.ground | L.other);

const CELL = 48,
  REACH = 260,
  GRID = 32,
  NEAR = 42,
  FAR = 60,
  VNEAR = 70,
  HEAVY = 12000,
  MAX_DEBRIS = 40,
  TURN_OUT = 0.2;

type StaticKind = 'ground' | 'building' | 'other';

interface Meta {
  kind: RayHit['kind'];
  id: number;
  tags: Skin | number;
  name: string;
}

interface Piece {
  set: StaticSet;
  tris: number[];
  /** plan box */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  cell: number;
}

interface StaticSet {
  key: string;
  kind: StaticKind;
  verts: Float32Array;
  idx: Uint32Array;
  tags: Uint8Array | number;
  cols: RAPIER.Collider[];
  pieces: Piece[];
  next: number;
}

/** Seen from above: centre, half sizes along its own axes, direction of its local x */
interface Plan {
  x: number;
  z: number;
  hx: number;
  hz: number;
  ux: number;
  uz: number;
}

export interface Prop {
  id: number;
  type: string;
  pos: Vec3;
  plan: Plan;
  /** falls over like a mast instead of tumbling like a box */
  tall: boolean;
  /** does not move in the real street */
  fixed: boolean;
  /** fixed and long: jersey barriers, guardrails, hoardings. They stand in rows */
  row: boolean;
  /** ends that lean on the next one of the row: 1 at +x, 2 at -x */
  held: number;
  height: number;
  mass: number;
  breakSpeed: number;
  onBreak?: (impulse: Vec3) => void;
  cell: string;
  col: RAPIER.Collider | null;
  body: RAPIER.RigidBody | null;
  q: Quat;
  broken: boolean;
  /** seconds the car has been leaning on it */
  push: number;
  /** a corner of the car is glancing off it: not solid until the car has gone by */
  past?: boolean;
}

/** The trees of one tile: x y z height crown-radius each, and the trunks that are solid at the moment */
interface Grove {
  tp: Float32Array;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  solid: Map<number, Prop>;
}

/** What the world needs to know about the player's car each step */
export interface CarBox {
  p: ArrayLike<number>;
  R: ArrayLike<number>;
  v: Float64Array;
  w: Float64Array;
  mass: number;
  half: Vec3;
  /** box centre in the body frame */
  mid: Vec3;
}

export interface World extends PhysicsApi {
  R: typeof RAPIER;
  /** called around the solver step by the player */
  before: ((h: number) => void) | null;
  after: ((h: number) => void) | null;
  car: CarBox | null;
  carBody: RAPIER.RigidBody | null;
  focus: Vec3;
  wheels: Ground;
  meta: Map<number, Meta>;
  /** build every waiting collider within r metres of p now */
  flush(p: Vec3, r: number): void;
  /** solid ground has arrived under this point */
  solid(p: Vec3): boolean;
  /** sphere sweep for the camera: free distance along d */
  sweepBall(o: Vec3, d: Vec3, max: number, radius: number, cars: boolean): number;
  /** where a knocked-over prop is now, null while it stands */
  propPose(id: number): { pos: Vec3; q: Quat } | null;
  /** trunks of a tile, five floats per tree as in the tile data (x y z height crown-radius) */
  addTrees(key: string, tp: Float32Array): void;
  removeTrees(key: string): void;
  stats: {
    pieces: number;
    waiting: number;
    props: number;
    activeProps: number;
    trunks: number;
    vehicles: number;
    activeVehicles: number;
    stepMs: number;
  };
}

/** Rapier does not say which triangle a ray met. A mesh with several surfaces sorts its triangles into a plan grid the
 *  first time somebody asks. */
class Skin {
  private at: Uint32Array | null = null;
  private list!: Uint32Array;
  private n = 1;
  private x0 = 1e9;
  private z0 = 1e9;
  private size = 1;

  constructor(
    private v: Float32Array,
    private i: Uint32Array,
    private tags: Uint8Array,
  ) {}

  private sort(): Uint32Array {
    const { v, i } = this,
      T = i.length / 3;
    let x1 = -1e9,
      z1 = -1e9;
    for (let k = 0; k < v.length; k += 3) {
      this.x0 = Math.min(this.x0, v[k]);
      x1 = Math.max(x1, v[k]);
      this.z0 = Math.min(this.z0, v[k + 2]);
      z1 = Math.max(z1, v[k + 2]);
    }
    const n = (this.n = clamp(Math.ceil(Math.sqrt(T / 2)), 1, 48)),
      size = (this.size = Math.max(x1 - this.x0, z1 - this.z0) / n + 1e-3),
      at = new Uint32Array(n * n + 1),
      c = (x: number) => clamp(Math.floor(x / size), 0, n - 1);
    const each = (f: (cell: number, t: number) => void) => {
      for (let t = 0; t < T; t++) {
        const a = i[t * 3] * 3,
          b = i[t * 3 + 1] * 3,
          d = i[t * 3 + 2] * 3,
          u = c(Math.max(v[a], v[b], v[d]) - this.x0 + 0.02),
          w = c(Math.max(v[a + 2], v[b + 2], v[d + 2]) - this.z0 + 0.02);
        for (let z = c(Math.min(v[a + 2], v[b + 2], v[d + 2]) - this.z0 - 0.02); z <= w; z++)
          for (let x = c(Math.min(v[a], v[b], v[d]) - this.x0 - 0.02); x <= u; x++) f(z * n + x, t);
      }
    };
    each(k => {
      at[k + 1]++;
    });
    for (let k = 0; k < n * n; k++) at[k + 1] += at[k];
    const list = (this.list = new Uint32Array(at[n * n])),
      put = at.slice();
    each((k, t) => {
      list[put[k]++] = t;
    });
    return at;
  }

  /** surface of the triangle closest to a point on the mesh */
  tag(x: number, y: number, z: number): number {
    const at = (this.at ??= this.sort()),
      { v, i, list, n, size } = this,
      k = clamp(Math.floor((z - this.z0) / size), 0, n - 1) * n + clamp(Math.floor((x - this.x0) / size), 0, n - 1);
    let best = 1e9,
      tag = 0;
    for (let q = at[k]; q < at[k + 1]; q++) {
      const t = list[q],
        a = i[t * 3] * 3,
        b = i[t * 3 + 1] * 3,
        c = i[t * 3 + 2] * 3,
        ux = v[b] - v[a],
        uy = v[b + 1] - v[a + 1],
        uz = v[b + 2] - v[a + 2],
        wx = v[c] - v[a],
        wy = v[c + 1] - v[a + 1],
        wz = v[c + 2] - v[a + 2],
        nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx,
        A = nx * nx + ny * ny + nz * nz;
      if (A < 1e-12) continue;
      const px = x - v[a],
        py = y - v[a + 1],
        pz = z - v[a + 2],
        g = ((uy * pz - uz * py) * nx + (uz * px - ux * pz) * ny + (ux * py - uy * px) * nz) / A,
        h = ((py * wz - pz * wy) * nx + (pz * wx - px * wz) * ny + (px * wy - py * wx) * nz) / A;
      const miss =
        Math.abs(px * nx + py * ny + pz * nz) / Math.sqrt(A) + Math.max(0, -g, -h, g + h - 1) * Math.sqrt(Math.sqrt(A));
      if (miss < best) {
        best = miss;
        tag = this.tags[t];
        if (miss < 1e-3) break;
      }
    }
    return tag;
  }
}

class Vehicle implements VehicleBody {
  pos: Vec3 = [0, -1000, 0];
  q: Quat = [0, 0, 0, 1];
  vel: Vec3 = [0, 0, 0];
  dynamic = false;
  body: RAPIER.RigidBody | null = null;
  alive = true;
  moved = true;
  readonly half: Vec3;
  readonly mass: number;
  readonly id: number;
  private w: PhysicsWorld;

  constructor(w: PhysicsWorld, id: number, half: Vec3, mass: number) {
    this.w = w;
    this.id = id;
    this.half = half;
    this.mass = mass;
  }

  set(pos: Vec3, q: Quat, vel: Vec3) {
    if (this.dynamic) return;
    for (let i = 0; i < 3; i++) {
      this.pos[i] = pos[i];
      this.vel[i] = vel[i];
    }
    for (let i = 0; i < 4; i++) this.q[i] = q[i];
    this.moved = true;
  }

  get() {
    return this;
  }

  setDynamic(on: boolean) {
    if (on === this.dynamic || (on && this.mass >= HEAVY)) return;
    this.dynamic = on;
    if (on) this.w.wake(this);
    else if (this.body) {
      this.body.setBodyType(RAPIER.RigidBodyType.KinematicVelocityBased, true);
    }
  }

  remove() {
    this.alive = false;
    this.w.dropVehicle(this);
  }
}

export class PhysicsWorld implements World {
  name = 'physics';
  world!: RAPIER.World;
  readonly R = RAPIER;
  before: World['before'] = null;
  after: World['after'] = null;
  car: CarBox | null = null;
  carBody: RAPIER.RigidBody | null = null;
  focus: Vec3 = [0, 0, 0];
  readonly meta = new Map<number, Meta>();
  stats = { pieces: 0, waiting: 0, props: 0, activeProps: 0, trunks: 0, vehicles: 0, activeVehicles: 0, stepMs: 0 };
  private sets = new Map<string, StaticSet>();
  private jobs: StaticSet[] = [];
  private wait: Piece[] = [];
  private early: (() => void)[] = [];
  private props = new Map<number, Prop>();
  private cells = new Map<string, Set<number>>();
  private active = new Set<Prop>();
  private debris: Prop[] = [];
  private groves = new Map<string, Grove>();
  private nextId = 1;
  private last: Vec3 = [1e9, 0, 0];
  private vehicles = new Set<Vehicle>();
  private lively = new Set<Vehicle>();
  private ctx: Ctx;
  private rayObj!: RAPIER.Ray;
  private hitObj!: RAPIER.RayColliderIntersection;
  private cyl!: RAPIER.Cylinder;
  private ball!: RAPIER.Ball;
  private p0 = { x: 0, y: 0, z: 0 };
  private d0 = { x: 0, y: -1, z: 0 };
  private r0 = { x: 0, y: 0, z: 0, w: 1 };

  constructor(ctx: Ctx) {
    this.ctx = ctx;
  }

  async init() {
    await RAPIER.init();
    const w = (this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }));
    w.timestep = 1 / 120;
    w.numSolverIterations = 4;
    this.rayObj = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.cyl = new RAPIER.Cylinder(0.14, 0.35);
    this.ball = new RAPIER.Ball(0.3);
    w.step();
    for (const f of this.early.splice(0)) f();
  }

  dispose() {
    this.world?.free();
  }

  // ---------------------------------------------------------------- static geometry
  /** verts = xyz triplets. Large meshes are cut into cells and turned into colliders a few at a time, nearest first, so
   *  a new tile never costs a frame. */
  addStatic(key: string, verts: Float32Array, idx: Uint32Array, tags: Uint8Array | SurfaceTag, kind: StaticKind) {
    if (!this.world) {
      this.early.push(() => this.addStatic(key, verts, idx, tags, kind));
      return;
    }
    this.removeStatic(key);
    const s: StaticSet = {
      key,
      kind,
      verts,
      idx,
      tags: typeof tags === 'string' ? tagIndex(tags) : tags,
      cols: [],
      pieces: [],
      next: 0,
    };
    this.sets.set(key, s);
    this.jobs.push(s);
  }

  removeStatic(key: string) {
    const s = this.sets.get(key);
    if (!s) return;
    this.sets.delete(key);
    this.jobs = this.jobs.filter(j => j !== s);
    this.wait = this.wait.filter(p => p.set !== s);
    for (const c of s.cols) {
      this.meta.delete(c.handle);
      this.world.removeCollider(c, false);
    }
    this.stats.pieces -= s.cols.length;
  }

  /** Sort the next slice of a mesh into cells. Returns false when the mesh is done. */
  private bin(s: StaticSet, max: number): boolean {
    const n = s.idx.length / 3,
      end = Math.min(n, s.next + max),
      small = n <= 2500,
      cells = new Map<number, Piece>(),
      V = s.verts,
      I = s.idx;
    for (const p of s.pieces) cells.set(p.cell, p);
    for (let t = s.next; t < end; t++) {
      const a = I[t * 3] * 3,
        k = small ? 0 : Math.floor(V[a] / CELL) * 4096 + Math.floor(V[a + 2] / CELL);
      let p = cells.get(k);
      if (!p) {
        p = { set: s, tris: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, cell: k };
        cells.set(k, p);
        s.pieces.push(p);
      }
      p.tris.push(t);
      for (let j = 0; j < 3; j++) {
        const v = I[t * 3 + j] * 3,
          x = V[v],
          z = V[v + 2];
        if (x < p.x0) p.x0 = x;
        if (x > p.x1) p.x1 = x;
        if (z < p.z0) p.z0 = z;
        if (z > p.z1) p.z1 = z;
      }
    }
    s.next = end;
    if (end < n) return true;
    this.wait.push(...s.pieces);
    s.pieces = [];
    return false;
  }

  /** squared plan distance to a waiting piece */
  private far(p: Piece, x: number, z: number) {
    return Math.max(p.x0 - x, 0, x - p.x1) ** 2 + Math.max(p.z0 - z, 0, z - p.z1) ** 2;
  }

  private remap = new Int32Array(0);

  private build(p: Piece) {
    const s = p.set,
      V = s.verts,
      I = s.idx,
      nv = V.length / 3;
    if (this.remap.length < nv) this.remap = new Int32Array(nv).fill(-1);
    const R = this.remap,
      used: number[] = [];
    let o = 0,
      out = new Uint32Array(p.tris.length * 3);
    for (const t of p.tris)
      for (let k = 0; k < 3; k++) {
        const v = I[t * 3 + k];
        if (R[v] < 0) {
          R[v] = used.length;
          used.push(v);
        }
        out[o++] = R[v];
      }
    let vv = new Float32Array(used.length * 3);
    used.forEach((v, i) => {
      vv[i * 3] = V[v * 3];
      vv[i * 3 + 1] = V[v * 3 + 1];
      vv[i * 3 + 2] = V[v * 3 + 2];
      R[v] = -1;
    });
    const open = s.kind === 'ground' ? null : openWays(vv, out, p.x0, p.x1, p.z0, p.z1);
    if (open) {
      vv = open.v;
      out = open.idx;
      p.tris = open.from.map(k => p.tris[k]);
      if (!out.length) return;
    }
    const all = s.tags,
      first = typeof all === 'number' ? all : all[p.tris[0]],
      tags =
        typeof all === 'number' || p.tris.every(t => all[t] === first)
          ? first
          : new Skin(
              vv,
              out,
              Uint8Array.from(p.tris, t => all[t]),
            ),
      kind = s.kind,
      wall = kind !== 'ground';
    const d = RAPIER.ColliderDesc.trimesh(vv, out, wall ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined)
        .setCollisionGroups(G_STATIC(L[kind]))
        .setFriction(kind === 'ground' ? 0.5 : 0.3)
        .setRestitution(0),
      c = this.world.createCollider(d);
    this.meta.set(c.handle, { kind, id: 0, tags, name: s.key });
    s.cols.push(c);
    this.stats.pieces++;
  }

  /** Spend half a millisecond turning waiting geometry into colliders, up to six while the ground under the car is
   *  among it. What lies beyond REACH waits until the car comes closer. */
  private pump() {
    const [fx, , fz] = this.focus,
      n = this.wait.length;
    if (!this.jobs.length && n === this.idle[0] && Math.hypot(fx - this.idle[1], fz - this.idle[2]) < 8) return;
    const t0 = performance.now();
    let ms = this.stats.waiting && !this.solid(this.focus) ? 6 : 0.5;
    while (performance.now() - t0 < ms) {
      if (this.jobs.length) {
        if (!this.bin(this.jobs[0], 12000)) this.jobs.shift();
        continue;
      }
      let b = -1,
        bd = REACH * REACH;
      for (let i = 0; i < this.wait.length; i++) {
        const d = this.far(this.wait[i], fx, fz);
        if (d < bd) {
          bd = d;
          b = i;
          if (!d) break;
        }
      }
      if (b < 0) {
        this.idle = [this.wait.length, fx, fz];
        break;
      }
      if (bd > 900) ms = 0.5; /* nothing close is missing: a hole in the map, not a tile on its way */
      const p = this.wait[b];
      this.wait[b] = this.wait[this.wait.length - 1];
      this.wait.pop();
      this.build(p);
    }
    this.stats.waiting = this.wait.length + this.jobs.length;
  }

  /** number of waiting pieces and place of the last look that found nothing near enough */
  private idle = [0, 1e9, 0];

  flush(p: Vec3, r: number) {
    if (!this.world) return;
    while (this.jobs.length) if (!this.bin(this.jobs[0], 1e9)) this.jobs.shift();
    const keep: Piece[] = [];
    for (const q of this.wait)
      if (this.far(q, p[0], p[2]) < r * r) this.build(q);
      else keep.push(q);
    this.wait = keep;
    const h = this.world.timestep;
    this.world.timestep = 1e-6;
    this.world.step();
    this.world.timestep =
      h; /* a step of no length puts the new colliders into the query tree; with exactly 0 Rapier skips that as soon as a body exists */
  }

  solid(p: Vec3) {
    return !!this.ray([p[0], p[1] + 1.5, p[2]], [0, -1, 0], 6, ['ground']);
  }

  // ---------------------------------------------------------------- queries
  private cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, g: number) {
    const r = this.rayObj;
    r.origin.x = ox;
    r.origin.y = oy;
    r.origin.z = oz;
    r.dir.x = dx;
    r.dir.y = dy;
    r.dir.z = dz;
    return this.world.castRayAndGetNormal(r, max, true, undefined, g, undefined, this.carBody ?? undefined);
  }

  private tagOf(m: Meta | undefined, x: number, y: number, z: number) {
    return !m ? 0 : typeof m.tags === 'number' ? m.tags : m.tags.tag(x, y, z);
  }

  /** Never hits the player's own car. */
  ray(o: Vec3, d: Vec3, max: number, mask?: ('ground' | 'building' | 'prop' | 'car')[]): RayHit | null {
    if (!this.world) return null;
    let f = 0;
    if (mask)
      for (const m of mask)
        f |=
          m === 'ground'
            ? L.ground | L.other
            : m === 'building'
              ? L.building | L.other
              : m === 'prop'
                ? L.prop
                : L.vehicle;
    else f = L.ground | L.building | L.other | L.prop | L.vehicle;
    const h = this.cast(o[0], o[1], o[2], d[0], d[1], d[2], max, groups(ALL, f));
    if (!h) return null;
    const m = this.meta.get(h.collider.handle),
      t = h.timeOfImpact,
      x = o[0] + d[0] * t,
      y = o[1] + d[1] * t,
      z = o[2] + d[2] * t;
    return {
      dist: t,
      pos: [x, y, z],
      normal: [h.normal.x, h.normal.y, h.normal.z],
      tag: TAGS[this.tagOf(m, x, y, z)],
      kind: m?.kind ?? 'other',
      id: m?.id ?? 0,
    };
  }

  sweepBall(o: Vec3, d: Vec3, max: number, radius: number, cars: boolean) {
    if (!this.world) return max;
    this.ball.radius = radius;
    this.p0.x = o[0];
    this.p0.y = o[1];
    this.p0.z = o[2];
    this.d0.x = d[0];
    this.d0.y = d[1];
    this.d0.z = d[2];
    this.r0.x = this.r0.y = this.r0.z = 0;
    this.r0.w = 1;
    const h = this.world.castShape(
      this.p0,
      this.r0,
      this.d0,
      this.ball,
      0,
      max,
      false,
      undefined,
      groups(ALL, L.ground | L.building | L.other | L.screen | (cars ? L.vehicle : 0)),
      undefined,
      this.carBody ?? undefined,
    );
    return h ? h.time_of_impact : max;
  }

  /** Road contact for the wheels. Where no collider has arrived yet the city's own height query answers, so the car
   *  never falls through a tile that is still loading. */
  readonly wheels: Ground = {
    ray: (x, y, z, dx, dy, dz, len, c) => {
      const h = this.world && this.cast(x, y, z, dx, dy, dz, len, G_WHEEL);
      if (h) {
        const t = h.timeOfImpact,
          s = h.normal.y < 0 ? -1 : 1;
        c.px = x + dx * t;
        c.py = y + dy * t;
        c.pz = z + dz * t;
        c.nx = h.normal.x * s;
        c.ny = h.normal.y * s;
        c.nz = h.normal.z * s;
        c.tag = this.tagOf(this.meta.get(h.collider.handle), c.px, c.py, c.pz);
        return true;
      }
      if (dy > -0.3) return false;
      const g = this.ctx.city.ground(x, z, y - 1.1),
        t = (g.y - y) / dy;
      if (!(t >= 0 && t <= len)) return false;
      c.px = x + dx * t;
      c.py = g.y;
      c.pz = z + dz * t;
      c.nx = g.n[0];
      c.ny = g.n[1];
      c.nz = g.n[2];
      c.tag = Math.max(0, tagIndex(g.tag));
      return true;
    },
    sweep: (x, y, z, dx, dy, dz, len, radius, half, ax, ay, az, c) => {
      if (!this.world) return len;
      this.cyl.radius = radius;
      this.cyl.halfHeight = half;
      this.p0.x = x;
      this.p0.y = y;
      this.p0.z = z;
      this.d0.x = dx;
      this.d0.y = dy;
      this.d0.z = dz;
      const w = 1 + ay,
        n = 1 / Math.hypot(az, ax, w);
      this.r0.x = az * n;
      this.r0.y = 0;
      this.r0.z = -ax * n;
      this.r0.w = w * n;
      const h = this.world.castShape(
        this.p0,
        this.r0,
        this.d0,
        this.cyl,
        0,
        len,
        true,
        undefined,
        G_WHEEL,
        undefined,
        this.carBody ?? undefined,
      );
      if (!h) return len;
      c.ex = h.witness1.x;
      c.ey = h.witness1.y;
      c.ez = h.witness1.z;
      return h.time_of_impact;
    },
    // rails and lines are drawn on the road, not modelled; the city keeps them in a bitmap. Rows of looks 10 cm apart
    // fill the step, or a fast wheel would jump over a rail
    cover: (c, ox, oz, bx, bz) => {
      const city = this.ctx.city,
        rows = Math.min(9, 1 + Math.floor(Math.hypot(bx, bz) / 0.1));
      for (let row = 0; row < rows; row++) {
        let steel = 0,
          paint = 0;
        for (let k = -1; k < 2; k++) {
          const g = city.ground(c.px + ox * k - (bx * row) / rows, c.pz + oz * k - (bz * row) / rows, c.py);
          if (Math.abs(g.y - c.py) > 0.1) continue;
          if (g.tag === 'rail') steel += 1 / 3;
          else if (g.tag === 'paint') paint += 1 / 3;
        }
        c.steel = Math.max(c.steel, steel);
        c.paint = Math.max(c.paint, paint);
      }
    },
  };

  // ---------------------------------------------------------------- props
  addProp(p: {
    type: string;
    pos: Vec3;
    yaw: number;
    radius: number;
    height: number;
    mass: number;
    breakSpeed: number;
    onBreak?: (impulse: Vec3) => void;
  }): number {
    const id = this.nextId++,
      cell = `${Math.floor(p.pos[0] / GRID)},${Math.floor(p.pos[2] / GRID)}`,
      q: Quat = [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)],
      O = outline(p.type, p.radius),
      [x0, x1, z0, z1] = O ?? [0, 0, 0, 0],
      ux = Math.cos(p.yaw),
      uz = -Math.sin(p.yaw),
      mx = (x0 + x1) / 2,
      mz = (z0 + z1) / 2,
      hx = (x1 - x0) / 2,
      hz = (z1 - z0) / 2,
      tall = p.height > 2 && Math.max(hx, hz) < 0.3,
      fixed = p.breakSpeed < 0;
    // what is fixed in the real street still gives way here, masts above 50 km/h and what weighs less than a truck
    // above 30: a dead stop from speed ends the fun
    this.props.set(id, {
      id,
      type: p.type,
      pos: [...p.pos],
      plan: { x: p.pos[0] + mx * ux - mz * uz, z: p.pos[2] + mx * uz + mz * ux, hx, hz, ux, uz },
      tall,
      fixed,
      row: fixed && hx > 1.4 && hz < 0.5,
      held: 0,
      height: p.height,
      mass: p.mass,
      breakSpeed: !O ? 0 : !fixed ? p.breakSpeed : tall ? 14 : p.mass < 2000 && p.height < 4 ? 8.5 : -1,
      onBreak: p.onBreak,
      cell,
      col: null,
      body: null,
      q,
      broken: false,
      push: 0,
    });
    let s = this.cells.get(cell);
    if (!s) this.cells.set(cell, (s = new Set()));
    s.add(id);
    this.stats.props = this.props.size;
    this.last[0] = 1e9;
    return id;
  }

  removeProp(id: number) {
    const p = this.props.get(id);
    if (!p) return;
    this.props.delete(id);
    const s = this.cells.get(p.cell);
    s?.delete(id);
    if (s && !s.size) this.cells.delete(p.cell);
    this.sleepProp(p);
    if (p.body) this.freeBody(p);
    this.debris = this.debris.filter(d => d !== p);
    this.stats.props = this.props.size;
  }

  propPose(id: number) {
    const p = this.props.get(id);
    if (!p?.broken) return null;
    if (p.body) {
      const t = p.body.translation(),
        r = p.body.rotation(),
        q: Quat = [r.x, r.y, r.z, r.w],
        h = p.height / 2,
        ux = 2 * (r.x * r.y - r.z * r.w),
        uy = 1 - 2 * (r.x * r.x + r.z * r.z),
        uz = 2 * (r.y * r.z + r.x * r.w);
      p.pos = [t.x - ux * h, t.y - uy * h, t.z - uz * h];
      p.q = q;
    }
    return { pos: p.pos, q: p.q };
  }

  private sleepProp(p: Prop) {
    if (p.col) {
      this.meta.delete(p.col.handle);
      this.world.removeCollider(p.col, false);
      p.col = null;
    }
    this.active.delete(p);
  }

  private freeBody(p: Prop) {
    this.propPose(p.id);
    for (let i = 0; i < p.body!.numColliders(); i++) this.meta.delete(p.body!.collider(i).handle);
    this.world.removeRigidBody(p.body!);
    p.body = null;
  }

  /** Does the row carry on where this one ends? */
  private joined(p: Prop, end: number) {
    const { x, z, hx, ux, uz } = p.plan,
      ex = x + ux * hx * end,
      ez = z + uz * hx * end,
      cx = Math.floor(ex / GRID),
      cz = Math.floor(ez / GRID);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let k = cz - 1; k <= cz + 1; k++)
        for (const id of this.cells.get(`${i},${k}`) ?? []) {
          const q = this.props.get(id)!,
            o = q.plan,
            dx = ex - o.x,
            dz = ez - o.z;
          if (
            q !== p &&
            q.row &&
            !q.broken &&
            Math.abs(dx * o.ux + dz * o.uz) < o.hx + 0.3 &&
            Math.abs(dz * o.ux - dx * o.uz) < o.hz + 0.15
          )
            return true;
        }
    return false;
  }

  /** Sides and top, and an end only where the row ends: with an end at every joint a car that scrapes along would trip
   *  over each of them. */
  private rail(p: Prop) {
    const { hx, hz } = p.plan,
      h = p.height / 2,
      v = new Float32Array([
        -hx,
        -h,
        -hz,
        hx,
        -h,
        -hz,
        hx,
        -h,
        hz,
        -hx,
        -h,
        hz,
        -hx,
        h,
        -hz,
        hx,
        h,
        -hz,
        hx,
        h,
        hz,
        -hx,
        h,
        hz,
      ]),
      i = [4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3];
    if (!(p.held & 1)) i.push(1, 5, 6, 1, 6, 2);
    if (!(p.held & 2)) i.push(3, 7, 4, 3, 4, 0);
    return RAPIER.ColliderDesc.trimesh(v, new Uint32Array(i), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
  }

  private wakeProp(p: Prop) {
    if (p.row) p.held = (this.joined(p, 1) ? 1 : 0) | (this.joined(p, -1) ? 2 : 0);
    const { x, z, hx, hz } = p.plan,
      h =
        (p.tall ? Math.min(p.height, 4) : p.height) /
        2 /* a mast on the street below reaches up through the Gardiner: up there it must not stop anybody */,
      d = isPost(p.type)
        ? RAPIER.ColliderDesc.cylinder(h, hx)
        : p.row
          ? this.rail(p)
          : RAPIER.ColliderDesc.cuboid(hx, h, hz),
      screen = p.fixed && p.height > 1.7 && Math.max(hx, hz) > 0.6;
    d.setTranslation(x, p.pos[1] + h, z)
      .setRotation({ x: 0, y: p.q[1], z: 0, w: p.q[3] })
      .setCollisionGroups(screen ? G_SCREEN : G_PROP)
      .setFriction(0.3);
    p.col = this.world.createCollider(d);
    this.meta.set(p.col.handle, { kind: 'prop', id: p.id, tags: tagIndex(matter(p.type)), name: p.type });
    this.active.add(p);
  }

  addTrees(key: string, tp: Float32Array) {
    this.removeTrees(key);
    const g: Grove = { tp, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, solid: new Map() };
    for (let i = 0; i < tp.length; i += 5) {
      g.x0 = Math.min(g.x0, tp[i]);
      g.x1 = Math.max(g.x1, tp[i]);
      g.z0 = Math.min(g.z0, tp[i + 2]);
      g.z1 = Math.max(g.z1, tp[i + 2]);
    }
    this.groves.set(key, g);
    this.last[0] = 1e9;
  }

  removeTrees(key: string) {
    const g = this.groves.get(key);
    if (!g) return;
    for (const i of [...g.solid.keys()]) this.fell(g, i);
    this.groves.delete(key);
  }

  private fell(g: Grove, i: number) {
    this.sleepProp(g.solid.get(i)!);
    g.solid.delete(i);
    this.stats.trunks--;
  }

  /** Trunks around the player. Whatever is lower than a storey is a shrub or a sapling and gives way unnoticed. */
  private refreshTrees(x: number, z: number) {
    for (const g of this.groves.values()) {
      for (const i of [...g.solid.keys()]) if (Math.hypot(g.tp[i] - x, g.tp[i + 2] - z) > FAR) this.fell(g, i);
      if (x < g.x0 - NEAR || x > g.x1 + NEAR || z < g.z0 - NEAR || z > g.z1 + NEAR) continue;
      const { tp } = g;
      for (let i = 0; i < tp.length; i += 5) {
        const tree = tp[i + 3];
        if (tree < 3.5 || Math.abs(tp[i] - x) > NEAR || Math.abs(tp[i + 2] - z) > NEAR || g.solid.has(i)) continue;
        const r = clamp(tree * 0.0135, 0.06, 0.5),
          t: Prop = {
            id: 0,
            type: 'tree',
            pos: [tp[i], tp[i + 1] - 0.2, tp[i + 2]],
            plan: { x: tp[i], z: tp[i + 2], hx: r, hz: r, ux: 1, uz: 0 },
            tall: true,
            fixed: true,
            row: false,
            held: 0,
            height: 3,
            mass: 2000,
            breakSpeed: Infinity,
            cell: '',
            col: null,
            body: null,
            q: [0, 0, 0, 1],
            broken: false,
            push: 0,
          };
        this.wakeProp(t);
        g.solid.set(i, t);
        this.stats.trunks++;
      }
    }
  }

  /** Colliders exist only for props around the player. */
  private refreshProps() {
    const f = this.focus;
    if (Math.hypot(f[0] - this.last[0], f[2] - this.last[2]) < 4) return;
    this.last = [...f];
    this.refreshTrees(f[0], f[2]);
    for (const p of [...this.active]) if (Math.hypot(p.pos[0] - f[0], p.pos[2] - f[2]) > FAR) this.sleepProp(p);
    const x0 = Math.floor((f[0] - NEAR) / GRID),
      x1 = Math.floor((f[0] + NEAR) / GRID),
      z0 = Math.floor((f[2] - NEAR) / GRID),
      z1 = Math.floor((f[2] + NEAR) / GRID);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const s = this.cells.get(`${x},${z}`);
        if (s)
          for (const id of s) {
            const p = this.props.get(id)!;
            if (!p.col && !p.broken && p.breakSpeed !== 0 && Math.hypot(p.pos[0] - f[0], p.pos[2] - f[2]) < NEAR)
              this.wakeProp(p);
          }
      }
    this.stats.activeProps = this.active.size;
  }

  /** Things that should give way are released just before the bodies touch, so the car is slowed by their mass and not
   *  by a wall. Both are boxes seen from above. Of the four directions that could keep them apart the one that closes
   *  last is the side they meet on. */
  private smash(h: number) {
    const c = this.car;
    if (!c) return;
    const { p, R, v, w, half } = c,
      m = c.mid,
      ox = p[0] + R[0] * m[0] + R[3] * m[1] + R[6] * m[2],
      oy = p[1] + R[1] * m[0] + R[4] * m[1] + R[7] * m[2],
      oz = p[2] + R[2] * m[0] + R[5] * m[1] + R[8] * m[2];
    const l = 1 / Math.hypot(R[0], R[2]),
      rx = R[0] * l,
      rz = R[2] * l,
      soon = h * 1.5,
      travel = Math.hypot(v[0], v[2]) * soon,
      foot = this.ctx.player;
    props: for (const q of this.active) {
      if (q.breakSpeed < 0) continue;
      const { hx, hz, ux, uz } = q.plan,
        dx = q.plan.x - ox,
        dz = q.plan.z - oz,
        far = 2.6 + hx + hz + travel;
      if (dx * dx + dz * dz > far * far) {
        q.push = 0;
        if (q.past) {
          q.past = false;
          q.col!.setEnabled(true);
        }
        continue;
      }
      if (q.past) continue;
      const dy = q.pos[1] + Math.min(q.height, 0.6) - oy;
      if (dy < -1.4 || q.pos[1] - oy > 0.8) continue;
      const vx = v[0] + w[1] * dz,
        vz = v[2] - w[1] * dx;
      let last = -1e9,
        nx = 0,
        nz = 0,
        speed = 0;
      for (let k = 0; k < 4; k++) {
        const ax = k === 0 ? rx : k === 1 ? -rz : k === 2 ? ux : -uz,
          az = k === 0 ? rz : k === 1 ? rx : k === 2 ? uz : ux,
          d = dx * ax + dz * az,
          s = d < 0 ? -1 : 1,
          close = (vx * ax + vz * az) * s;
        const gap =
          d * s -
          half[0] * Math.abs(rx * ax + rz * az) -
          half[2] * Math.abs(rx * az - rz * ax) -
          hx * Math.abs(ux * ax + uz * az) -
          hz * Math.abs(ux * az - uz * ax) -
          0.03;
        if (gap > close * soon && gap > 0) {
          q.push = 0;
          continue props;
        }
        const t = close > 1e-3 ? gap / close : -1e8 + gap;
        if (t > last) {
          last = t;
          nx = ax * s;
          nz = az * s;
          speed = close;
        }
      }
      // the end that faces the car leans on its neighbour: this is a wall
      if (q.row && q.held & (dx * ux + dz * uz > 0 ? 2 : 1)) continue;
      const across = dz * nx - dx * nz,
        side = across < 0 ? -1 : 1,
        mine = half[0] * Math.abs(rz * nx - rx * nz) + half[2] * Math.abs(rx * nx + rz * nz),
        its = hx * Math.abs(uz * nx - ux * nz) + hz * Math.abs(ux * nx + uz * nz),
        long = half[0] * Math.abs(rx * nx + rz * nz) + half[2] * Math.abs(rz * nx - rx * nz),
        over = mine + its - Math.abs(across);
      // a trunk, or a mast that is too strong for this speed, stops the car. But a corner that only clips it gets by,
      // or the car would pivot round it
      const clip = q.tall && speed > 6 && speed < q.breakSpeed && over < 0.45 * smoothstep(6, 14, speed);
      // too slow to knock it over: light things give way when the car keeps pushing with its nose, or with its tail in
      // reverse
      if (speed < q.breakSpeed && !clip) {
        if (
          q.breakSpeed > 8 ||
          foot.throttle < 0.25 ||
          (nx * rz - nz * rx) * (foot.gear < 0 ? -1 : 1) < 0.6 ||
          (q.push += h) < 0.3
        )
          continue;
        speed = 1.6;
      }
      // bite: 1 = square hit. A corner that only clips it glances off: the smaller the bite, the more the blow pushes
      // sideways and turns the nose away
      const bite = clamp(over / (clip ? 0.5 : Math.min(2 * its, 0.5)), 0.05, 1),
        glance = Math.sqrt(1 - bite * bite),
        sx = -nz * side,
        sz = nx * side,
        into = Math.max(0, speed * bite + (vx * sx + vz * sz) * glance);
      const M = Math.min(q.mass, 260) * 0.45,
        J = into * (q.fixed || (q.tall && q.mass > 100) ? 0.3 * c.mass : (M * c.mass) / (M + c.mass));
      v[0] -= ((nx * bite + sx * glance) * J) / c.mass;
      v[2] -= ((nz * bite + sz * glance) * J) / c.mass;
      w[1] += (side * J * (glance * long * TURN_OUT - bite * Math.min(Math.abs(across), mine) * 0.35)) / 2060;
      const mid = (Math.max(-mine, across - its) + Math.min(mine, across + its)) / 2;
      if (clip) {
        q.past = true;
        q.col!.setEnabled(false);
      } else {
        this.sleepProp(q);
        this.release(q, [nx, 0, nz], speed, J, side * bite);
      }
      if (q.mass > 12)
        this.ctx.bus.emit('collision', {
          pos: [ox + nx * long - nz * mid, q.pos[1] + 0.5, oz + nz * long + nx * mid],
          normal: [-nx, 0, -nz],
          impulse: J,
          speed: speed * Math.sqrt(bite),
          other: q.tall ? 'pole' : q.row ? 'barrier' : 'prop',
          tag: matter(q.type),
        });
    }
  }

  /** side = bite of the hit, negative when the thing stands left of the car's middle */
  private release(q: Prop, n: Vec3, speed: number, J: number, side: number) {
    const W = this.world,
      { tall } = q,
      { hx, hz } = q.plan,
      h = q.height / 2,
      light = Math.min(1, 40 / q.mass),
      heavy = q.fixed && !tall;
    q.broken = true;
    // heavy things slide out of the way of the car, sideways, or it would drive through them
    const go = speed * (tall ? 0.75 : heavy ? 0.8 * Math.sqrt(Math.abs(side)) : 0.95 + 0.25 * light),
      out = heavy ? Math.sign(side) + 3 * side : 0,
      up = tall ? 0.6 : heavy ? 0.5 + speed * 0.03 : 1 + speed * 0.12 * (0.4 + light),
      roll = (speed * (tall ? 0.9 : !heavy ? 2.2 : h > 0.75 ? 0.9 : 0)) / Math.max(1, q.height);
    const b = W.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(q.pos[0], q.pos[1] + h + 0.05, q.pos[2])
        .setRotation({ x: 0, y: q.q[1], z: 0, w: q.q[3] })
        .setLinvel(n[0] * go - n[2] * out, up, n[2] * go + n[0] * out)
        .setAngvel({ x: n[2] * roll, y: heavy ? out * speed * 0.02 : (q.id % 7) - 3, z: -n[0] * roll })
        .setLinearDamping(0.15)
        .setAngularDamping(0.5)
        .setCcdEnabled(speed > 14),
    );
    const c = W.createCollider(
      (tall
        ? RAPIER.ColliderDesc.capsule(h - hx, hx)
        : RAPIER.ColliderDesc.roundCuboid(Math.max(0.04, hx * 0.85), h * 0.92, Math.max(0.04, hz * 0.85), 0.02)
      )
        .setMass(Math.min(q.mass, 200))
        .setCollisionGroups(G_DEBRIS)
        .setFriction(heavy ? 0.9 : 0.6)
        .setRestitution(heavy ? 0.05 : 0.25),
      b,
    );
    this.meta.set(c.handle, { kind: 'prop', id: q.id, tags: tagIndex(matter(q.type)), name: q.type });
    q.body = b;
    this.debris.push(q);
    if (this.debris.length > MAX_DEBRIS) {
      const o = this.debris.shift()!;
      if (o.body) this.freeBody(o);
    }
    if (q.row)
      for (const o of [...this.active])
        if (o.row && Math.hypot(o.plan.x - q.plan.x, o.plan.z - q.plan.z) < o.plan.hx + hx + 0.5) {
          this.sleepProp(o);
          this.wakeProp(o);
        } // the next one is now the end of the row
    q.onBreak?.([n[0] * J, up * q.mass, n[2] * J]);
    this.ctx.bus.emit('prop-hit', { type: q.type, pos: [...q.pos], speed });
  }

  private settleDebris() {
    for (const q of this.debris) if (q.body?.isSleeping()) this.freeBody(q);
    if (this.debris.some(q => !q.body)) this.debris = this.debris.filter(q => q.body);
  }

  // ---------------------------------------------------------------- traffic
  addVehicleBody(half: Vec3, mass: number): VehicleBody {
    const v = new Vehicle(this, this.nextId++, [...half], mass);
    this.vehicles.add(v);
    this.stats.vehicles = this.vehicles.size;
    return v;
  }

  dropVehicle(v: Vehicle) {
    this.vehicles.delete(v);
    this.park(v);
    this.stats.vehicles = this.vehicles.size;
  }

  private park(v: Vehicle) {
    if (v.body) {
      for (let i = 0; i < v.body.numColliders(); i++) this.meta.delete(v.body.collider(i).handle);
      this.world.removeRigidBody(v.body);
      v.body = null;
    }
    this.lively.delete(v);
  }

  wake(v: Vehicle) {
    if (!this.world) return;
    if (!v.body) {
      const [hx, hy, hz] = v.half,
        lift = Math.min(0.12, hy * 0.2),
        r = Math.min(0.12, hx * 0.2),
        m =
          v.mass *
          (v.mass >= HEAVY
            ? 1
            : 0.6); /* traffic gives way more easily than it should: a crash costs time, not the evening */
      v.body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicVelocityBased()
          .setTranslation(v.pos[0], v.pos[1], v.pos[2])
          .setRotation({ x: v.q[0], y: v.q[1], z: v.q[2], w: v.q[3] })
          .setAngularDamping(0.4)
          .setCanSleep(false),
      );
      const c = this.world.createCollider(
        RAPIER.ColliderDesc.roundCuboid(hx - r, hy - lift - r, hz - r, r)
          .setTranslation(0, lift, 0)
          .setMassProperties(
            m,
            { x: 0, y: -hy * 0.45, z: 0 },
            {
              x: (m * (hy * hy * 1.6 + hz * hz)) / 3,
              y: (m * (hx * hx + hz * hz)) / 3,
              z: (m * (hx * hx + hy * hy * 1.6)) / 3,
            },
            { x: 0, y: 0, z: 0, w: 1 },
          )
          .setCollisionGroups(G_VEH)
          .setFriction(0.25)
          .setRestitution(0.12),
        v.body,
      );
      this.meta.set(c.handle, {
        kind: 'car',
        id: v.id,
        tags: 8,
        name: v.mass > 25000 ? 'streetcar' : 'car' /* the heaviest buses stay below 25 t */,
      });
      this.lively.add(v);
    }
    if (v.dynamic) {
      v.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      v.body.setLinvel({ x: v.vel[0], y: v.vel[1], z: v.vel[2] }, true);
    }
  }

  private stepVehicles(h: number) {
    const f = this.focus;
    for (const v of this.vehicles) {
      const d2 = (v.pos[0] - f[0]) ** 2 + (v.pos[2] - f[2]) ** 2;
      if (!v.body) {
        if (d2 < VNEAR * VNEAR) this.wake(v);
        else continue;
      } else if (!v.dynamic && d2 > (VNEAR + 15) ** 2) {
        this.park(v);
        continue;
      }
      const b = v.body!;
      if (v.dynamic) {
        this.support(v, h);
        continue;
      }
      if (v.moved) {
        b.setTranslation({ x: v.pos[0], y: v.pos[1], z: v.pos[2] }, true);
        b.setRotation({ x: v.q[0], y: v.q[1], z: v.q[2], w: v.q[3] }, true);
        v.moved = false;
      }
      b.setLinvel({ x: v.vel[0], y: v.vel[1], z: v.vel[2] }, true);
      if (d2 < 100 && v.mass < HEAVY && this.touching(v, h)) v.setDynamic(true);
    }
    this.stats.activeVehicles = this.lively.size;
  }

  /** Separating-axis test in plan view between the player and a vehicle, one and a half steps ahead. */
  private touching(v: Vehicle, h: number) {
    const c = this.car;
    if (!c) return false;
    const { p, R } = c,
      m = c.mid;
    if (Math.abs(p[1] - v.pos[1]) > c.half[1] + v.half[1]) return false;
    const dx = v.pos[0] - (p[0] + R[6] * m[2] + R[0] * m[0]) + (v.vel[0] - c.v[0]) * h * 1.5,
      dz = v.pos[2] - (p[2] + R[8] * m[2] + R[2] * m[0]) + (v.vel[2] - c.v[2]) * h * 1.5,
      [x, y, z, w] = v.q,
      rx = 1 - 2 * (y * y + z * z),
      rz = 2 * (x * z - y * w),
      l = Math.hypot(rx, rz) || 1,
      ax = rx / l,
      az = rz / l,
      s = 0.04;
    const cl = Math.hypot(R[0], R[2]) || 1,
      bx = R[0] / cl,
      bz = R[2] / cl,
      cr = Math.abs(ax * bx + az * bz),
      sr = Math.abs(ax * bz - az * bx);
    return (
      Math.abs(dx * ax + dz * az) < v.half[0] + c.half[0] * cr + c.half[2] * sr + s &&
      Math.abs(dx * -az + dz * ax) < v.half[2] + c.half[0] * sr + c.half[2] * cr + s &&
      Math.abs(dx * bx + dz * bz) < c.half[0] + v.half[0] * cr + v.half[2] * sr + s &&
      Math.abs(dx * -bz + dz * bx) < c.half[2] + v.half[0] * sr + v.half[2] * cr + s
    );
  }

  /** A struck car keeps standing on four springs with tyres that grip sideways, so it spins and settles like a car and
   *  not like a box. */
  private support(v: Vehicle, h: number) {
    const b = v.body!,
      t = b.translation(),
      r = b.rotation(),
      lv = b.linvel(),
      av = b.angvel(),
      [hx, hy, hz] = v.half,
      q: Quat = [r.x, r.y, r.z, r.w];
    v.pos = [t.x, t.y, t.z];
    v.q = q;
    v.vel = [lv.x, lv.y, lv.z];
    const X = 1 - 2 * (r.y * r.y + r.z * r.z),
      Xy = 2 * (r.x * r.y + r.z * r.w),
      Xz = 2 * (r.x * r.z - r.y * r.w),
      Ux = 2 * (r.x * r.y - r.z * r.w),
      Uy = 1 - 2 * (r.x * r.x + r.z * r.z),
      Uz = 2 * (r.y * r.z + r.x * r.w),
      Bx = 2 * (r.x * r.z + r.y * r.w),
      By = 2 * (r.y * r.z - r.x * r.w),
      Bz = 1 - 2 * (r.x * r.x + r.y * r.y);
    if (Uy < 0.3) return;
    const M = b.mass(),
      k = (M * 9.81) / 4 / 0.09,
      damp = 2 * 0.5 * Math.sqrt((k * M) / 4);
    for (let i = 0; i < 4; i++) {
      const lx = (i & 1 ? 1 : -1) * hx * 0.82,
        lz = (i & 2 ? 1 : -1) * hz * 0.62,
        up = 0.4,
        ox = X * lx + Bx * lz - Ux * (hy - up),
        oy = Xy * lx + By * lz - Uy * (hy - up),
        oz = Xz * lx + Bz * lz - Uz * (hy - up),
        g = this.cast(t.x + ox, t.y + oy, t.z + oz, -Ux, -Uy, -Uz, up + 0.15, groups(ALL, L.ground | L.other));
      if (!g) continue;
      const pen = up - g.timeOfImpact + 0.09,
        px = ox - Ux * up,
        py = oy - Uy * up,
        pz = oz - Uz * up,
        vx = lv.x + av.y * pz - av.z * py,
        vy = lv.y + av.z * px - av.x * pz,
        vz = lv.z + av.x * py - av.y * px;
      if (pen <= 0) continue;
      const N = Math.max(0, k * pen - damp * vy),
        side = vx * X + vy * Xy + vz * Xz,
        along = vx * Bx + vy * By + vz * Bz,
        cap = N * 0.75,
        m4 = M / 4 / h,
        S = Math.max(-cap, Math.min(cap, side * m4 * 0.5)),
        A = Math.max(-cap * 0.3, Math.min(cap * 0.3, along * m4 * 0.5));
      b.applyImpulseAtPoint(
        { x: (Ux * N - X * S - Bx * A) * h, y: (Uy * N - Xy * S - By * A) * h, z: (Uz * N - Xz * S - Bz * A) * h },
        { x: t.x + px, y: t.y + py, z: t.z + pz },
        true,
      );
    }
  }

  // ---------------------------------------------------------------- step
  fixed(h: number) {
    if (!this.world) return;
    const t0 = performance.now();
    this.pump();
    this.refreshProps();
    this.smash(h);
    this.stepVehicles(h);
    this.before?.(h);
    this.world.timestep = h;
    this.world.step();
    this.after?.(h);
    if (this.debris.length) this.settleDebris();
    this.stats.stepMs += (performance.now() - t0 - this.stats.stepMs) * 0.05;
  }
}

export function createPhysics(ctx: Ctx): World {
  return new PhysicsWorld(ctx);
}

export type { Contact };
