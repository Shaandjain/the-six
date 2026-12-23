/** Things a mission puts into the world: a load on the car and the width it takes, props and closures on the street,
 *  people, a box to park in, boards with words. Everything disappears with the stage or mission that made it, and does
 *  nothing where its neighbour module is missing (headless tests have no renderer and no physics). */
import type { MissionPlace, MissionRun, PeopleApi } from '../api';
import type { Quat, Vec3 } from '../../core/math';
import { quat } from '../../core/math';
import { genMips } from '../../gpu/textures';
import { MAT } from '../../materials/table';
import type { PropsApi } from '../../props';
import { MeshBuilder } from '../../render/instances';
import type { Renderer } from '../../render/renderer';
import REGISTRY from '../../../data/props.json';
import { clamp, damp, wrapPi } from './run_math';
import { foot, type Spot } from './run_route';

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Whoever sets the scene: a mission, or the free city (src/game/roam.ts) */
export type Owner = Pick<MissionRun, 'ctx' | 'use' | 'cleanup' | 'onUpdate' | 'at'>;

// ---------------------------------------------------------------- shapes
/** A straight bar from a to c: sticks, poles, ropes. w and h are half its width and height. */
export function bar(b: MeshBuilder, a: Vec3, c: Vec3, w: number, h: number, mat: number, color = 0xffffffff) {
  const norm = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    },
    cross = (p: Vec3, q: Vec3): Vec3 => [
      p[1] * q[2] - p[2] * q[1],
      p[2] * q[0] - p[0] * q[2],
      p[0] * q[1] - p[1] * q[0],
    ];
  const z = norm([c[0] - a[0], c[1] - a[1], c[2] - a[2]]),
    x = norm(cross(Math.abs(z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], z)),
    y = cross(z, x),
    mid: Vec3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2],
    l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) / 2;
  const face = (n: Vec3, hn: number, u: Vec3, hu: number, v: Vec3, hv: number) => {
    const P = (i: number, j: number): Vec3 =>
        [0, 1, 2].map(k => mid[k] + n[k] * hn + u[k] * hu * i + v[k] * hv * j) as Vec3,
      q = (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const
      ).map(([i, j]) => b.vert(P(i, j), n, [(i + 1) * hu, (1 - j) * hv], mat, color, u));
    b.quad(q[0], q[1], q[2], q[3]);
  };
  const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
  face(x, w, neg(z), l, y, h);
  face(neg(x), w, z, l, y, h);
  face(y, h, x, w, neg(z), l);
  face(neg(y), h, x, w, z, l);
  face(z, l, x, w, y, h);
  face(neg(z), l, neg(x), w, y, h);
}

const types = new WeakMap<Renderer, Map<string, number>>();

/** instance type, made once per name */
export function typeOf(
  r: Renderer,
  name: string,
  build: (b: MeshBuilder) => void,
  surface = 'mesh_basic',
  shadow = true,
): number {
  let all = types.get(r);
  if (!all) types.set(r, (all = new Map()));
  let t = all.get(name);
  if (t !== undefined) return t;
  const b = new MeshBuilder();
  build(b);
  const { vertices, indices } = b.build();
  t = r.instances.defineType({
    name: `mission:${name}`,
    parts: [{ surface, shadow, lods: [{ mesh: r.instances.addMesh(vertices, indices), maxDist: 700 }] }],
  });
  all.set(name, t);
  return t;
}

/** the renderer, or null in a headless test */
const painter = (m: Owner): Renderer | null => (m.ctx.r.instances ? m.ctx.r : null);

// ---------------------------------------------------------------- a load on the car
export interface Piece {
  at: Vec3;
  q?: Quat;
  size?: number;
}

export interface Load {
  /** how many of its pieces are still on the car, counted from the first */
  keep(n: number): void;
  pieces: Piece[];
}

/** Something that rides on the car. `build` draws it in the car's frame: metres, x to the right, y up from the road, z
 *  to the back, 0 in the middle of the car. With `pieces` it is drawn once for each of them (feathers, boxes); change
 *  them any time. */
export function carry(
  m: MissionRun,
  name: string,
  build: (b: MeshBuilder) => void,
  pieces: Piece[] = [{ at: [0, 0, 0] }],
): Load {
  const r = painter(m),
    L: Load & { n: number } = {
      n: pieces.length,
      pieces,
      keep(n) {
        this.n = Math.round(n);
      },
    };
  if (!r) return L;
  const I = r.instances,
    block = I.addBlock(typeOf(r, name, build), pieces.length, true),
    p = m.ctx.player,
    put = () => {
      pieces.forEach((c, i) =>
        I.set(
          block,
          i,
          add(p.pos, quat.rot(p.quat, c.at)),
          c.q ? quat.mul(p.quat, c.q) : p.quat,
          c.size ?? 1,
          0xffffffff,
          i,
          i >= L.n,
        ),
      );
      I.commit(block);
    };
  put();
  I.resetMotion(block);
  m.use({ update: put, dispose: () => I.removeBlock(block) });
  m.cleanup(
    m.ctx.bus.on('teleport', () => {
      put();
      I.resetMotion(block);
    }),
  );
  return L;
}

export interface Overhang {
  hits: number;
}

/** The load sticks out: beside the body the car is `right` / `left` metres wider than it looks, at height `y`. A pole,
 *  wall, mirror or parked car in that strip counts as a hit and signals `event` with { side, speed, what }; then
 *  nothing for `rest` seconds. The test pilot keeps that much more distance. */
export function overhang(
  m: MissionRun,
  o: { right?: number; left?: number; y?: number; z?: number; event?: string; rest?: number },
): Overhang {
  const { ctx } = m,
    O: Overhang = { hits: 0 },
    half = ctx.player.dims.width / 2;
  let cool = 0;
  m.advice.right = o.right;
  m.use({
    update(dt) {
      const p = ctx.player,
        v = Math.hypot(p.vel[0], p.vel[2]);
      cool -= dt;
      if (cool > 0 || v < 1.5 || !m.clock.running) return;
      const dir: Vec3 = [p.vel[0] / v, 0, p.vel[2] / v];
      for (const side of [1, -1] as const) {
        const w = side > 0 ? (o.right ?? 0) : (o.left ?? 0),
          n = Math.ceil(w / 0.16);
        for (let k = 0; k < n; k++) {
          // where the load will have been by the next frame: a thin pole cannot slip through between two pictures
          const h = ctx.physics.ray(
            add(
              p.pos,
              quat.rot(p.quat, [side * (half + 0.05 + (w - 0.05) * ((k + 0.5) / n)), o.y ?? 1.05, o.z ?? 0.2]),
            ),
            dir,
            v * dt + 0.3,
            ['building', 'prop', 'car'],
          );
          if (!h) continue;
          cool = o.rest ?? 1.2;
          O.hits++;
          ctx.fx.sparks(h.pos, h.normal, 0.3);
          ctx.audio.play('crash', { pos: h.pos, gain: 0.3, rate: 1.7 });
          m.signal(o.event ?? 'scrape', { side: side > 0 ? 1 : -1, speed: v, what: h.kind });
          return;
        }
      }
    },
    save: () => O.hits,
    load: s => {
      O.hits = s;
      cool = 0.5;
    },
    dispose() {
      m.advice.right = undefined;
    },
  });
  return O;
}

// ---------------------------------------------------------------- on the street
export interface Frame {
  /** middle of the street */
  pos: Vec3;
  yaw: number;
  /** curb to curb */
  width: number;
  /** a point on the ground, metres to the right of the middle and metres ahead */
  put(right: number, ahead: number): Vec3;
}

/** The street at a place, seen in the driving direction (`toward` a place, or a heading). A Spot is already on its
 *  street and stays there. */
export function street(m: Owner, p: MissionPlace | Spot, toward?: MissionPlace | number): Frame {
  const a =
      typeof p === 'object' && 'edge' in p ? p : (m.at(p, typeof toward === 'number' ? undefined : toward) as Spot),
    yaw = typeof toward === 'number' && Math.cos(a.yaw - toward) < 0 ? a.yaw + Math.PI : a.yaw,
    e = m.ctx.city.edges[a.edge],
    c: Vec3 = e ? foot(e.pts, a.pos[0], a.pos[2]).pos : [...a.pos],
    s = Math.sin(yaw),
    k = Math.cos(yaw);
  return {
    pos: c,
    yaw: wrapPi(yaw),
    width: a.width,
    put(right, ahead) {
      const x = c[0] + k * right - s * ahead,
        z = c[2] - s * right - k * ahead;
      return [x, m.ctx.city.ground(x, z, c[1]).y, z];
    },
  };
}

const RADIUS = Object.fromEntries(
  (REGISTRY as { props: { name: string; radius: number }[] }).props.map(p => [p.name, p.radius]),
);

let serial = 0;

export interface Thing {
  /** name in data/props.json */
  type: string;
  pos: Vec3;
  yaw?: number;
  /** lettering of signs that carry some */
  name?: [string, string];
}

/** Props for as long as the mission needs them. They are real: what gets knocked over arrives as the event 'prop-hit' {
 *  type, pos, speed }. */
export function dress(m: Owner, things: Thing[]) {
  const props = painter(m)?.modules.props as PropsApi | undefined,
    key = `mission:${++serial}`;
  if (!things.length) return;
  if (props) {
    props.place(
      key,
      things.map(t => t.type),
      things.flatMap(t => [...t.pos, t.yaw ?? 0]),
      things.map((_, i) => serial * 977 + i * 131),
      things.map(t => t.name ?? null),
    );
    m.cleanup(() => props.remove(key));
  }
}

/** Closes a street from curb to curb for whoever comes along: concrete, hoarding behind it, boards and a taper of cones
 *  in front. */
export function closure(m: Owner, p: MissionPlace | Spot, toward?: MissionPlace | number) {
  const f = street(m, p, toward),
    row = (type: string, ahead: number, from = -f.width / 2, to = f.width / 2): Thing[] => {
      const n = Math.max(1, Math.round((to - from) / (2 * RADIUS[type])));
      return Array.from({ length: n }, (_, i) => ({
        type,
        pos: f.put(from + ((to - from) * (i + 0.5)) / n, ahead),
        yaw: f.yaw,
      }));
    };
  dress(m, [
    ...row('barrier_jersey', 0),
    ...row('hoarding', 2.6),
    ...row('barrier_wood', -7),
    ...Array.from({ length: 9 }, (_, i): Thing => ({
      type: 'cone',
      pos: f.put(-f.width / 2 + ((f.width - 1) * i) / 8 + 0.5, -10 - i * 1.6),
    })),
  ]);
  m.ctx.traffic.clearAround(f.pos, 30);
}

/** Fewer cars for as long as this lasts: races run at a quarter of the usual traffic, time trials alone. The street
 *  around the car is empty at once. */
export function quiet(m: Owner, share: number) {
  const T = m.ctx.traffic,
    was = T.density;
  T.density = was * share;
  T.clearAround(m.ctx.player.pos, share > 0 ? 70 : 500);
  m.cleanup(() => {
    T.density = was;
  });
}

/** Something of our own making that stands on the street: a chair, a piano, a pile of blankets. `build` draws it around
 *  its foot point; `body` = half size of a box nobody drives through. */
export function model(
  m: Owner,
  name: string,
  build: (b: MeshBuilder) => void,
  at: { pos: Vec3; yaw?: number; size?: number; color?: number; seed?: number }[],
  o: { surface?: string; shadow?: boolean; body?: Vec3 } = {},
): { move(i: number, pos: Vec3, yaw: number): void } {
  const r = painter(m),
    P = m.ctx.physics;
  if (o.body && P.world)
    for (const a of at) {
      const b = P.addVehicleBody(o.body, 900),
        h = o.body[1];
      b.set([a.pos[0], a.pos[1] + h, a.pos[2]], quat.fromYaw(a.yaw ?? 0), [0, 0, 0]);
      m.cleanup(() => b.remove());
    }
  if (!r || !at.length) return { move() {} };
  const I = r.instances,
    block = I.addBlock(typeOf(r, name, build, o.surface, o.shadow), at.length, true),
    put = (i: number, pos: Vec3, yaw: number) =>
      I.set(block, i, pos, quat.fromYaw(yaw), at[i].size ?? 1, at[i].color ?? 0xffffffff, at[i].seed ?? i);
  at.forEach((a, i) => put(i, a.pos, a.yaw ?? 0));
  I.commit(block);
  m.cleanup(() => I.removeBlock(block));
  return {
    move(i, pos, yaw) {
      put(i, pos, yaw);
      I.commit(block);
    },
  };
}

type Sitter = { id: number; gx: number; gz: number; gyaw: number; seat: number; stance: string };
/** the people module's own record of somebody we put there, if there is one */
const figure = (m: Owner, id: number) => (m.ctx.people as { sim?: { all: Sitter[] } }).sim?.all.find(p => p.id === id);

/** Somebody who waits: `look` is a hint for the people module ('nurse', 'hockey', 'realtor' ...). With `sit` on
 *  whatever stands there. */
export function person(
  m: Owner,
  pos: Vec3,
  yaw: number,
  o?: Parameters<PeopleApi['spawn']>[2] & { sit?: boolean },
): number {
  const P = m.ctx.people,
    id = P.spawn(pos, yaw, o);
  if (o?.sit) {
    const f = figure(m, id);
    if (f) {
      f.seat = 1;
      f.stance = 'sit';
      f.gx = pos[0];
      f.gz = pos[2];
      f.gyaw = yaw;
    }
  }
  m.cleanup(() => P.despawn(id));
  return id;
}

/** they walk over there and look that way */
export function walk(m: Owner, id: number, pos: Vec3, yaw: number) {
  const f = figure(m, id);
  if (f) {
    f.gx = pos[0];
    f.gz = pos[2];
    f.gyaw = yaw;
  }
}

export function crowd(m: Owner, pos: Vec3, radius: number, count: number): number {
  const P = m.ctx.people,
    id = P.crowd(pos, radius, count);
  m.cleanup(() => P.despawn(id));
  return id;
}

// ---------------------------------------------------------------- a box to park in
export interface Bay {
  /** the whole car is inside */
  inside: boolean;
  /** inside, straight and standing */
  parked: boolean;
  /** metres off the middle line, degrees off straight, metres to its middle */
  off: number;
  angle: number;
  dist: number;
}

/** A painted box and a judge. Signals 'parked' { bay } once when the car stands in it, 'left' { bay } when it drives
 *  out again. */
export function bay(
  m: Owner & Partial<Pick<MissionRun, 'signal'>>,
  o: {
    id?: number | string;
    pos: Vec3;
    yaw: number;
    length?: number;
    width?: number;
    /** degrees */
    angle?: number;
    /** seconds of standing */
    rest?: number;
  },
): Bay {
  const L = (o.length ?? 6.6) / 2,
    W = (o.width ?? 2.6) / 2,
    B: Bay = { inside: false, parked: false, off: 0, angle: 0, dist: 99 },
    r = painter(m),
    s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  let still = 0;
  const paint =
    r &&
    r.instances.addBlock(
      typeOf(
        r,
        `bay:${L}:${W}`,
        b => {
          for (const x of [-1, 1])
            for (const z of [-1, 1]) {
              b.box([x * (W - 0.05), 0.014, z * (L - 0.45)], [0.05, 0.006, 0.45], MAT.paint_white);
              b.box([x * (W - 0.4), 0.014, z * (L - 0.05)], [0.4, 0.006, 0.05], MAT.paint_white);
            }
        },
        'mesh_basic',
        false,
      ),
      1,
      true,
    );
  const show = () => {
    if (r && paint) {
      r.instances.set(
        paint,
        0,
        o.pos,
        quat.fromYaw(o.yaw),
        1,
        B.parked ? 0xff60ff90 : B.inside ? 0xffa0ffe0 : 0xffffffff,
      );
      r.instances.commit(paint);
    }
  };
  show();
  m.use({
    update(dt) {
      const p = m.ctx.player,
        dx = p.pos[0] - o.pos[0],
        dz = p.pos[2] - o.pos[2],
        x = dx * c - dz * s,
        z = dx * s + dz * c,
        a = Math.abs(wrapPi(p.yaw - o.yaw)),
        t = Math.min(a, Math.PI - a),
        ex = (Math.cos(t) * p.dims.width + Math.sin(t) * p.dims.length) / 2,
        ez = (Math.cos(t) * p.dims.length + Math.sin(t) * p.dims.width) / 2,
        was = B.parked,
        in0 = B.inside;
      B.off = Math.abs(x);
      B.angle = (t * 180) / Math.PI;
      B.dist = Math.hypot(x, z);
      B.inside =
        Math.abs(p.pos[1] - o.pos[1]) < 3 &&
        B.off + ex < W + 0.12 &&
        Math.abs(z) + ez < L + 0.12 &&
        B.angle < (o.angle ?? 9);
      still = B.inside && Math.abs(p.speed) < 0.15 ? still + dt : 0;
      if (!was && still > (o.rest ?? 0.5)) {
        B.parked = true;
        m.signal?.('parked', { bay: o.id });
      }
      if (was && !B.inside) {
        B.parked = false;
        m.signal?.('left', { bay: o.id });
      }
      if (was !== B.parked || in0 !== B.inside) show();
    },
    dispose() {
      if (r && paint) r.instances.removeBlock(paint);
    },
  });
  return B;
}

// ---------------------------------------------------------------- words in the world
const LAYERS = 8,
  PX = 512;

interface Shelf {
  tex: GPUTexture;
  free: number[];
}

const shelves = new WeakMap<Renderer, Shelf>();

function shelf(r: Renderer): Shelf {
  let s = shelves.get(r);
  if (s) return s;
  const d = r.gpu.device,
    tex = d.createTexture({
      label: 'missionBoards',
      size: [PX, PX, LAYERS],
      format: 'rgba8unorm-srgb',
      mipLevelCount: 9,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  const layout = d.createBindGroupLayout({
      label: 'missionBoards',
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    }),
    group = d.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: tex.createView({ dimension: '2d-array' }) },
        {
          binding: 1,
          resource: d.createSampler({
            minFilter: 'linear',
            magFilter: 'linear',
            mipmapFilter: 'linear',
            maxAnisotropy: 8,
          }),
        },
      ],
    }),
    base = {
      code: '/src/game/missions/board.surface.wgsl',
      vertex: 'mesh' as const,
      instanced: true,
      group3: { layout, group: () => group },
    };
  r.surfaces.register({
    ...base,
    name: 'mission_board',
    passes: ['gbuffer', 'shadow'],
    alphaTest: true,
    cull: 'none',
    defines: { GHOST: false },
  });
  r.surfaces.register({
    ...base,
    name: 'mission_ghost',
    passes: ['forward'],
    cull: 'none',
    defines: { GHOST: true, GLOW: '900.' },
  });
  shelves.set(r, (s = { tex, free: Array.from({ length: LAYERS }, (_, i) => LAYERS - 1 - i) }));
  return s;
}

export interface Board {
  /** 0..1, only for ghosts */
  opacity(v: number): void;
  redraw(): void;
  remove(): void;
}

/** A board with anything a canvas can draw, in centimetres: parking signs, a banner, a shop sign that is no longer
 *  there (`ghost`: faint light, starts invisible). `pos` is its middle, `yaw` the direction somebody drives who can
 *  read it. Up to eight at a time. */
export function board(
  m: Owner,
  o: {
    pos: Vec3;
    yaw: number;
    w: number;
    h: number;
    draw(c: CanvasRenderingContext2D, W: number, H: number): void;
    ghost?: boolean;
    /** stands on a steel post */
    post?: boolean;
  },
): Board {
  const r = painter(m),
    none: Board = { opacity() {}, redraw() {}, remove() {} };
  if (!r) return none;
  const S = shelf(r),
    layer = S.free.pop();
  if (layer === undefined) {
    console.warn('[missions] more than eight boards');
    return none;
  }
  const I = r.instances,
    surface = o.ghost ? 'mission_ghost' : 'mission_board',
    quad = (b: MeshBuilder) => {
      const n: Vec3 = [0, 0, 1],
        v = (
          [
            [-0.5, -0.5],
            [0.5, -0.5],
            [0.5, 0.5],
            [-0.5, 0.5],
          ] as const
        ).map(([x, y]) => b.vert([x, y, 0], n, [x + 0.5, 0.5 - y]));
      b.quad(v[0], v[1], v[2], v[3]);
    };
  const block = I.addBlock(typeOf(r, surface, quad, surface, !o.ghost), 1, true),
    foot = m.ctx.city.ground(o.pos[0], o.pos[2], o.pos[1]).y,
    post = o.post
      ? I.addBlock(
          typeOf(r, 'post', b => b.cylinder([0, 0, 0], 0.03, 0.03, 1, 10, MAT.steel, 0xffa0a0a0)),
          1,
          true,
        )
      : null,
    q = quat.fromYaw(o.yaw);
  let alpha = o.ghost ? 0 : 1,
    shown = -1;
  const set = () => {
    if (alpha === shown) return;
    shown = alpha;
    I.set(block, 0, o.pos, q, [o.w, o.h, 1], ((Math.round(alpha * 255) << 24) | 0xffffff) >>> 0, layer, alpha < 0.01);
    I.commit(block);
  };
  const redraw = () => {
    const cv = new OffscreenCanvas(PX, PX),
      c = cv.getContext('2d')! as unknown as CanvasRenderingContext2D;
    c.scale(PX / (o.w * 100), PX / (o.h * 100));
    o.draw(c, o.w * 100, o.h * 100);
    r.gpu.queue.copyExternalImageToTexture({ source: cv }, { texture: S.tex, origin: [0, 0, layer] }, [PX, PX]);
    genMips(r.gpu.device, S.tex);
  };
  if (post) {
    I.set(post, 0, [o.pos[0] + Math.sin(o.yaw) * -0.04, foot, o.pos[2] + Math.cos(o.yaw) * -0.04], q, [
      1,
      o.pos[1] + o.h / 2 - foot,
      1,
    ]);
    I.commit(post);
  }
  redraw();
  set();
  let gone = false;
  const remove = () => {
    if (gone) return;
    gone = true;
    I.removeBlock(block);
    if (post) I.removeBlock(post);
    S.free.push(layer);
  };
  m.cleanup(remove);
  return {
    opacity(v) {
      alpha = clamp(v);
      if (!gone) set();
    },
    redraw,
    remove,
  };
}

/** Fades a ghost board in while the car is within `r` metres of it. */
export function haunt(m: Owner, b: Board, pos: Vec3, r = 60) {
  let a = 0;
  m.onUpdate(dt => {
    const p = m.ctx.player.pos;
    a = damp(a, Math.hypot(p[0] - pos[0], p[2] - pos[2]) < r ? 1 : 0, 2.2, dt);
    b.opacity(a * 0.75);
  });
}
