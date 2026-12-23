/** Street kit of Toronto: lamps, signals, poles, wires, signs, street furniture. Models are built offline
 *  (tools/props), this file puts them into the world. See docs/modules/props.md for placement conventions. */
import registry from '../../data/props.json';
import { packLoad } from '../core/pack';
import { hash2, hashU32 } from '../core/rng';
import { quat, type Quat, type Vec3 } from '../core/math';
import type { Ctx } from '../game/api';
import type { Block } from '../render/instances';
import { USES } from '../render/hours';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import { lookOf, PAINTED, styleAt, type Look } from './districts';
import { createFar, type FarTile, type Rib, type Span, type Spark } from './far';
import { FIN_ID } from './finishes';
import {
  GLINT,
  SOURCE_AXIS,
  SOURCE_GAIN,
  SOURCE_RGB,
  variantOn,
  type MeshRec,
  type ModelRec,
  type PropsMeta,
  type VariantRec,
} from './format';
import { createLife, isHerd } from './life';
import { createSignals } from './signals';
import { createTables } from './tables';
import { createText, type Label, type LabelKind } from './text';
import { spanLines, type Links, type Pole } from './wires';

export type Names = readonly (readonly [string, string] | null | undefined)[];

export interface PropsApi {
  /** Put props of one tile into the world. pos = x y z yaw of every foot, types by name (data/props.json), names =
   *  lettering per prop (sign_street, signal_mast, sign_ttc, gantry). Any string works as a tile key; a key may be
   *  filled in several calls */
  place(tile: string, types: readonly string[], pos: ArrayLike<number>, seeds: ArrayLike<number>, names?: Names): void;
  /** Wire links of a tile as in world-format.md: 8 floats each (two feet with yaw), kind 0 hydro line, 1 streetcar
   *  span, 2 contact wire, 3 service drop */
  wires(tile: string, links: ArrayLike<number>, kinds: ArrayLike<number>): void;
  remove(tile: string): void;
  /** called by the renderer every frame; only needed by hand when the module runs without one */
  update(dt: number): void;
  readonly stats: {
    props: number;
    tiles: number;
    /** groups on the GPU */
    groups: number;
    lights: number;
    broken: number;
    ribs: number;
    farDraws: number;
    labels: number;
  };
}

/** what the lab page asks for beside the api */
export interface LabApi {
  /** names with their number of variants */
  models: [string, number][];
  /** the nth placement seed that shows a given variant */
  seedFor(name: string, variant: number, nth?: number): number;
  /** x0, x1, y1 of a variant */
  extent(name: string, variant: number): [number, number, number];
  tagOf(name: string, variant: number): string | undefined;
  /** replaces the looks by street */
  look: ((type: string, x: number, z: number) => Look | undefined) | null;
  animals(): readonly { p: Vec3; yaw: number }[];
}

interface Variant {
  type: number;
  rec: VariantRec;
  w: number;
}

interface Choice {
  v: Variant[];
  w: number[];
  sum: number;
}

interface Model {
  name: string;
  id: number;
  rec: ModelRec;
  vars: Variant[];
  any: Choice;
  /** variants by look */
  by: Map<string, Choice>;
  reg: { radius: number; height: number; mass: number; breakSpeed: number; far: number };
}

/** what is drawn of a prop beside its mesh: it has to go when the prop is knocked over */
interface Extra {
  lights: LightDesc[];
  ribs: Span;
  sparks: Span;
  far: FarTile | null;
}

interface Item {
  m: Model;
  v: Variant;
  p: Vec3;
  q: Quat;
  yaw: number;
  seed: number;
  /** live record */
  tint: number;
  /** id in the physics world */
  phys: number;
  g: Group | null;
  /** its place in the block of its group */
  i: number;
  extra?: Extra;
}

/** Props of one variant that stand close together. They are on the GPU only while the camera is near enough to see
 *  their last mesh: a type with one instance anywhere costs a draw per level, view and frame, and a city holds every
 *  type somewhere */
interface Group {
  type: number;
  items: Item[];
  at: Vec3;
  radius: number;
  reach: number;
  block: Block | null;
}

interface Lettering {
  rec: number;
  p: Vec3;
  slots: { kind: LabelKind; text: string; label: Label | null; n: number }[];
}

/** wires of one wires() call. open = ends whose pole is not there yet: its tile may still be loading */
interface Web {
  links: Links;
  kinds: ArrayLike<number>;
  far: FarTile | null;
  open: Set<string>;
}

interface Tile {
  /** props placed */
  n: number;
  groups: Group[];
  items: Item[];
  recs: number[];
  text: Lettering[];
  /** what ends with the tile */
  stop: (() => void)[];
  lights: LightDesc[];
  /** side beams of road lamps with their full strength */
  wings: { l: LightDesc; cd: number }[];
  /** lights of lit signs and the share at which each comes on */
  signs: { l: LightDesc; dice: number }[];
  far: FarTile[];
  webs: Web[];
  /** keys of its poles in `holds` */
  poles: string[];
}

interface Pose {
  pos: Vec3;
  q: Quat;
}

interface Fallen {
  it: Item;
  tile: Tile;
  block: Block;
  still: number;
  p: Vec3;
}

/** degrees a thing may lean, degrees it may be turned from where the plan puts it */
const LEAN: Record<string, number> = {
  hydro_pole: 2.4,
  catenary_pole: 1.1,
  signal_pole: 0.7,
  signal_mast: 0.4,
  lamp_cobra: 0.5,
  lamp_acorn: 0.8,
  lamp_globe: 0.6,
  sign_street: 2.2,
  sign_stop: 2.6,
  sign_parking: 3,
  sign_speed: 2.6,
  sign_oneway: 2.6,
  sign_ttc: 0.8,
  bollard: 1.5,
  cone: 2,
  barrel: 1.5,
  news_box: 1.2,
  bike_parked: 3,
};

const TURN: Record<string, number> = {
  sign_parking: 18,
  news_box: 5,
  bin: 3,
  bench: 1.5,
  cone: 180,
  barrel: 180,
  bags: 180,
  bin_res: 14,
  bike_parked: 6,
  muskoka_chair: 16,
  barrier_wood: 7,
  bollard: 180,
  planter: 3,
  hotdog_cart: 5,
  picnic_table: 8,
  umbrella_beach: 180,
  barrier_jersey: 1.5,
};

const SIGN = USES.indexOf('sign'),
  GALV = FIN_ID.galv,
  D = Math.PI / 180,
  /** side of the squares that make groups, m */
  CELL = 64;

/** finish of distant poles by paint, axis 7 */
const PAINTS = [GALV, FIN_ID.black, FIN_ID.pole_teal, FIN_ID.black];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** reads and sets one variation axis of a seed */
const axisOf = (seed: number, axis: number) => (seed >>> (2 * axis)) & 3;
const bits = (seed: number, axis: number, v: number) => ((seed & ~(3 << (2 * axis))) | (v << (2 * axis))) >>> 0;

/** scaled to luminance 1, as LightDesc wants its colour */
const unit = (c: Vec3): Vec3 => {
  const y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  return [c[0] / y, c[1] / y, c[2] / y];
};

const SOURCES = SOURCE_RGB.map(unit);

/** black body, the usual fit in display values */
const kelvin = (t: number): Vec3 => {
  const k = t / 100,
    linear = (x: number) => {
      const c = Math.min(1, Math.max(0, x));
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
  return unit([
    linear(k <= 66 ? 1 : 1.2929 * (k - 60) ** -0.1332),
    linear(k <= 66 ? 0.39008 * Math.log(k) - 0.63184 : 1.12989 * (k - 60) ** -0.07551),
    linear(k >= 66 ? 1 : k <= 19 ? 0 : 0.54321 * Math.log(k - 10) - 1.19625),
  ]);
};

/** Poles take their character from where they stand, so wires find their ends even while the tile of the other pole is
 *  still loading */
const poleSeed = (x: number, z: number) => hash2(Math.round(x * 4), Math.round(z * 4));
const poleKey = (x: number, z: number) => Math.round(x * 4) + ',' + Math.round(z * 4);

/** foot orientation: a slight lean and turn, from the seed */
const stance = (name: string, yaw: number, seed: number): Quat => {
  const h = hashU32(seed ^ 0x5eed),
    part = (shift: number) => ((h >> shift) & 255) / 255;
  const a = part(0) * 2 * Math.PI,
    lean = (LEAN[name] ?? 0) * D * part(8) ** 1.6,
    turn = (TURN[name] ?? 0) * D * (part(16) * 2 - 1);
  return quat.mul(quat.axis([Math.cos(a), 0, Math.sin(a)], lean), quat.fromYaw(yaw + turn));
};

const choice = (v: Variant[], even: boolean): Choice => {
  const w = v.map(q => (even ? Math.max(1, q.w) : q.w));
  return { v, w, sum: w.reduce((a, b) => a + b, 0) };
};

/** variant by weight; a wanted look narrows the choice and may name variants that chance never picks */
const pick = (m: Model, seed: number, want?: string) => {
  const c = (want && m.by.get(want)) || m.any;
  let x = (hashU32(seed ^ 0x7a11) / 4294967296) * c.sum;
  for (let i = 0; i < c.v.length; i++) {
    x -= c.w[i];
    if (x <= 0 && c.w[i]) return c.v[i];
  }
  return c.v[0];
};

/** the streetcar pictures of a stop go with routes 5xx and 3xx tens */
const isTram = (route: string) => /^(5\d\d|30[146]|310)/.test(route);
/** the lamp of one in 61 is out; same rule as KIND.LAMP in prop.surface.wgsl */
const isOut = (seed: number) => (seed >>> 16) % 61 === 7;
/** the same prop with its lamp out */
const putOut = (seed: number) => ((seed & 0xffff) | (7 << 16)) >>> 0;

export async function installProps(r: Renderer, ctx?: Ctx): Promise<PropsApi & LabApi> {
  const pack = await r.track(packLoad('/props/props.pack')),
    meta = pack.meta as PropsMeta,
    verts = pack.arrays.v as Uint32Array,
    index = pack.arrays.i as Uint32Array;
  const I = r.instances,
    T = createTables(r, meta),
    text = createText(r, T, meta.font, pack.arrays.glyph as Uint8Array),
    far = createFar(r, T),
    signals = createSignals(r, T, ctx);
  const life = createLife(r, T, ctx, (kind, v) => models.get(kind)!.vars[v].type);
  const common = {
    vertex: 'mesh' as const,
    instanced: true,
    defines: T.defines,
    group3: { layout: T.layout, group: T.group },
  };
  r.surfaces.register({
    ...common,
    name: 'prop',
    code: '/src/props/prop.surface.wgsl',
    passes: ['gbuffer', 'shadow', 'cube'],
  });
  r.surfaces.register({
    ...common,
    name: 'prop_glass',
    code: '/src/props/prop_glass.surface.wgsl',
    passes: ['forward'],
    cull: 'none',
  });

  const models = new Map<string, Model>(),
    known = new Map(registry.props.map(p => [p.name, p]));
  const mesh = (m: MeshRec) =>
    I.addMesh(verts.subarray(m.base * 8, (m.base + m.verts) * 8), index.subarray(m.first, m.first + m.count));
  meta.models.forEach((rec, id) => {
    const lods = (a: (MeshRec | null)[]) => a.flatMap((m, l) => (m ? [{ mesh: mesh(m), maxDist: rec.lod[l] }] : []));
    const vars = rec.variants.map((v, k): Variant => {
      const parts = [{ surface: 'prop', lods: lods(v.solid), shadow: true, shadowDist: rec.shadow }];
      if (v.glass.some(Boolean))
        parts.push({ surface: 'prop_glass', lods: lods(v.glass), shadow: false, shadowDist: 0 });
      return { type: I.defineType({ name: `prop:${rec.name}:${k}`, parts }), rec: v, w: v.weight };
    });
    const tags = [...new Set(vars.flatMap(v => v.rec.tag ?? []))],
      by = new Map(
        tags.map(t => [
          t,
          choice(
            vars.filter(v => v.rec.tag === t),
            true,
          ),
        ]),
      );
    models.set(rec.name, { name: rec.name, id, rec, reg: known.get(rec.name)!, vars, any: choice(vars, false), by });
  });

  const tiles = new Map<string, Tile>(),
    fallen: Fallen[] = [],
    unknown = new Set<string>();
  const stats: PropsApi['stats'] = {
    props: 0,
    tiles: 0,
    groups: 0,
    lights: 0,
    broken: 0,
    ribs: 0,
    farDraws: 0,
    labels: 0,
  };
  const tileOf = (key: string) => {
    let t = tiles.get(key);
    if (!t) {
      t = {
        n: 0,
        groups: [],
        items: [],
        recs: [],
        text: [],
        stop: [],
        lights: [],
        wings: [],
        signs: [],
        far: [],
        webs: [],
        poles: [],
      };
      tiles.set(key, t);
      r.lights.groups.add(t.lights);
    }
    return t;
  };

  // ---- what a prop is where it stands
  /** seed with the axes that name, place or signal decide */
  const seedOf = ({ name, id }: Model, p: Vec3, yaw: number, raw: number, label?: string) => {
    if (name === 'hydro_pole' || name === 'catenary_pole') return poleSeed(p[0], p[2]);
    const s = hashU32((isSignal(name) ? (raw >>> 24) * 7919 + Math.round(p[0] * 10) : raw) ^ (id * 0x9e37));
    if (name === 'sign_oneway') return bits(s, 0, raw & 1 ? 0 : 2);
    if (name === 'sign_stop') return label ? s : bits(s, 2, 3);
    if (name === 'sign_ttc') return bits(s, 0, isTram(label ?? '501') ? 0 : 2);
    if (!isSignal(name)) return s;
    const mast = name === 'signal_mast',
      side: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)],
      facing: Vec3 = mast ? [-side[0], 0, -side[2]] : [side[2], 0, -side[0]];
    const lit = bits(s, 0, signals.hasLeft(raw & 0xffff, facing) ? 0 : 1 + ((raw >>> 30) % 3)),
      c = ctx?.city.signals[raw & 0xffff]?.pos;
    // the second walk head of a pole looks across the road
    return mast || !c ? lit : bits(lit, 3, (c[0] - p[0]) * side[0] + (c[2] - p[2]) * side[2] < 0 ? 0 : 3);
  };
  const isSignal = (name: string) => name === 'signal_mast' || name === 'signal_pole';
  /** variant and seed: chance, then what the street asks for */
  const dress = (m: Model, x: number, z: number, seed: number) => {
    const styled = m.by.size || PAINTED.has(m.name) || m.name === 'hydro_pole';
    const L =
      api.look?.(m.name, x, z) ?? (styled ? lookOf(m.name, styleAt(ctx, x, z), x, z, axisOf(seed, 1) < 2) : undefined);
    for (const [a, v] of L?.bits ?? []) seed = bits(seed, a, v);
    return { seed, v: pick(m, seed, L?.tag) };
  };
  const at = (it: Item, o: Vec3) => add(it.p, quat.rot(it.q, o));

  function shine(t: Tile, it: Item) {
    const src = axisOf(it.seed, SOURCE_AXIS),
      turn = (d: Vec3) => quat.rot(it.q, d);
    for (const l of it.v.rec.lights) {
      if (!variantOn(l.g, it.seed)) continue;
      const d: LightDesc = {
        type: l.tube ? 'tube' : l.dir ? 'spot' : 'point',
        pos: at(it, l.pos),
        dir: l.dir && turn(l.dir),
        radius: l.radius,
        inner: l.inner,
        outer: l.outer,
        size: l.size,
        halfLength: l.tube,
        color: l.src ? SOURCES[src] : (l.rgb ?? kelvin(l.k ?? 4000)),
        intensity: l.cd * (l.src ? SOURCE_GAIN[src] : 1),
        street: l.on !== 'always',
      };
      t.lights.push(d);
      if (l.on === 'sign') t.signs.push({ l: d, dice: (hashU32(it.seed ^ 0x51) & 0xffff) / 65536 });
      if (!l.wing || !l.dir || !l.side) continue;
      // road optics throw most of their light along the street: two narrow beams beside the main one, only near the
      // camera
      for (const s of [-1, 1]) {
        const w: LightDesc = {
          ...d,
          dir: turn([0, 1, 2].map(k => l.dir![k] * 0.5 + l.side![k] * s * 0.866) as Vec3),
          inner: 0.12,
          outer: 0.5,
          on: false,
        };
        t.lights.push(w);
        t.wings.push({ l: w, cd: d.intensity * l.wing });
      }
    }
  }
  /** what stands for a prop beyond its last mesh: strips for poles, points for lamps and lenses */
  function proxies(it: Item, ribs: Rib[], sparks: Spark[]) {
    const { rec, reg, name } = it.m,
      end = rec.lod[2],
      out = isOut(it.seed),
      src = axisOf(it.seed, SOURCE_AXIS);
    if (end < reg.far)
      for (const l of it.v.rec.lines) {
        if (!variantOn(l.g, it.seed)) continue;
        const fin = l.fin === GALV && PAINTED.has(name) ? PAINTS[axisOf(it.seed, 7)] : l.fin;
        ribs.push({ a: at(it, l.a), b: at(it, l.b), ra: l.r0, rb: l.r1, sag: 0, fin, near: end, far: reg.far });
      }
    for (const g of it.v.rec.glints) {
      const street = g.code === GLINT.STREET,
        lamp = street || g.code < GLINT.RED;
      if (!variantOn(g.g, it.seed) || (out && lamp)) continue;
      sparks.push({
        p: at(it, g.p),
        d: Math.hypot(...g.d) ? quat.rot(it.q, g.d) : [0, 0, 0],
        r: lamp ? 0.16 : 0.13,
        near: end * (lamp ? 0.9 : 0.8),
        far: Math.max(reg.far, 900),
        cd: street ? g.cd * SOURCE_GAIN[src] : g.cd,
        code: street ? g.code + src : g.code,
        live: g.code === GLINT.AD ? it.seed : it.tint,
      });
    }
  }
  function lettering(t: Tile, it: Item, names: readonly [string, string]) {
    const kind: LabelKind = it.v.rec.label,
      slots: Lettering['slots'] = names.flatMap((s, n) => (s ? [{ kind, text: s, label: null, n }] : []));
    const hood = it.m.name === 'sign_street' && kind === 'street' ? ctx?.city.hoodAt(it.p[0], it.p[2]) : '';
    if (hood) slots.push({ kind: 'hood', text: hood, label: null, n: 2 });
    if (slots.length) t.text.push({ rec: it.tint, p: it.p, slots });
  }

  function place(
    key: string,
    types: readonly string[],
    pos: ArrayLike<number>,
    seeds: ArrayLike<number>,
    names?: Names,
  ) {
    const t = tileOf(key),
      by = new Map<string, Item[]>(),
      ribs: Rib[] = [],
      sparks: Spark[] = [],
      extras: Extra[] = [],
      fresh: string[] = [];
    types.forEach((name, k) => {
      const m = models.get(name);
      if (!m) {
        if (!unknown.has(name)) {
          unknown.add(name);
          console.warn(`[props] no model for "${name}"`);
        }
        return;
      }
      const p: Vec3 = [pos[k * 4], pos[k * 4 + 1], pos[k * 4 + 2]],
        yaw = pos[k * 4 + 3],
        raw = seeds[k] >>> 0;
      const nm = names?.[k] ?? (name === 'shelter' ? ([styleAt(ctx, p[0], p[2]).name, ''] as const) : undefined),
        first = seedOf(m, p, yaw, raw, nm?.[0]);
      if (isHerd(name)) {
        const h = life.herd(name, p, first);
        t.stop.push(() => life.dropHerd(h));
        return;
      }
      if (name === 'steam_vent') {
        const v = life.vent(p, first);
        t.stop.push(() => life.dropVent(v));
      }

      const { seed, v } = dress(m, p[0], p[2], first),
        it: Item = { m, v, p, q: stance(name, yaw, seed), yaw, seed, tint: 0, phys: 0, g: null, i: 0 };
      // lantern posts are too low for a span wire: known, but without a hook
      if (v.rec.attach.length || name === 'lamp_acorn') {
        const h = poleKey(p[0], p[2]);
        holds.set(h, { rec: v.rec, seed, q: it.q });
        t.poles.push(h);
        fresh.push(h);
      }
      const heads = v.rec.heads.filter(h => variantOn(h.g, seed));
      if (heads.length || nm?.[0] || nm?.[1]) {
        it.tint = T.alloc();
        if (it.tint) t.recs.push(it.tint);
      }
      if (heads.length)
        signals.add(
          it.tint,
          heads.map(h => ({ ...h, d: quat.rot(it.q, h.d) })),
          p,
          isSignal(name) ? raw : -1,
        );
      if (nm && it.tint) lettering(t, it, nm);

      const l0 = t.lights.length,
        r0 = ribs.length,
        s0 = sparks.length;
      if (!isOut(seed)) shine(t, it);
      proxies(it, ribs, sparks);
      if (m.reg.breakSpeed && (t.lights.length > l0 || ribs.length > r0 || sparks.length > s0)) {
        it.extra = { lights: t.lights.slice(l0), ribs: [r0, ribs.length], sparks: [s0, sparks.length], far: null };
        extras.push(it.extra);
      }
      if (name === 'boat' || name === 'ferry') {
        const f = life.boat(v.type, p, yaw, seed, it.tint, name === 'ferry');
        t.stop.push(() => life.dropBoat(f));
        return;
      }
      const cell = `${v.type} ${Math.floor(p[0] / CELL)} ${Math.floor(p[2] / CELL)}`,
        same = by.get(cell);
      if (same) same.push(it);
      else by.set(cell, [it]);
      t.items.push(it);
      solid(t, it);
    });
    for (const items of by.values()) t.groups.push(group(items));
    look = null;
    stats.props += types.length;
    t.n += types.length;
    if (ribs.length || sparks.length) {
      const f = far.add([], ribs, sparks);
      t.far.push(f);
      for (const e of extras) e.far = f;
    }
    if (fresh.length) rehang(fresh);
  }

  // ---- on the GPU while near
  function group(items: Item[]): Group {
    const { v, m } = items[0],
      lo = [0, 1, 2].map(k => Math.min(...items.map(i => i.p[k]))),
      hi = [0, 1, 2].map(k => Math.max(...items.map(i => i.p[k])));
    // the culling pass measures to the middle of the mesh less half its size
    const radius = Math.hypot(...lo.map((a, k) => hi[k] - a)) / 2 + I.typeList[v.type].radius * 1.5;
    const g: Group = {
      type: v.type,
      items,
      at: lo.map((a, k) => (a + hi[k]) / 2) as Vec3,
      radius,
      reach: m.rec.lod[2],
      block: null,
    };
    for (const it of items) it.g = g;
    return g;
  }
  function show(g: Group, on: boolean) {
    if (on === !!g.block) return;
    stats.groups += on ? 1 : -1;
    if (!on) {
      I.removeBlock(g.block!);
      g.block = null;
      return;
    }
    const b = (g.block = I.addBlock(g.type, g.items.length));
    g.items.forEach((it, i) => {
      it.i = i;
      I.set(b, i, it.p, it.q, 1, it.tint, it.seed);
    });
    I.commit(b);
  }
  /** where the last sweep looked from, null = look again */
  let look: Vec3 | null = null;
  function sweep() {
    const [cx, cy, cz] = r.camera.pos;
    if (look && tick % 8 && Math.hypot(cx - look[0], cy - look[1], cz - look[2]) < 6) return;
    // long lenses bring far things near, by the same rule as in the culling pass of the renderer
    const zoom = r.lodScale * Math.min(1, Math.max(0.2, Math.tan(r.camera.fovY / 2) / 0.4663));
    look = [cx, cy, cz];
    for (const t of tiles.values())
      for (const g of t.groups) {
        const x = g.at[0] - cx,
          y = g.at[1] - cy,
          z = g.at[2] - cz;
        show(g, Math.sqrt(x * x + y * y + z * z) < g.radius + g.reach / zoom + (g.block ? 20 : 10));
      }
  }

  // ---- wires
  /** everything that can hold a wire, by position; webs whose poles have changed, hung again one a frame */
  const holds = new Map<string, Pole>(),
    late = new Map<Web, Tile>();
  function hang(t: Tile, w: Web) {
    if (w.far) {
      far.remove(w.far);
      t.far.splice(t.far.indexOf(w.far), 1);
    }
    w.open.clear();
    const lines = spanLines(w.links, w.kinds, (name, x, z, yaw) => {
      const k = poleKey(x, z),
        h = holds.get(k);
      if (h) return h;
      const d = dress(models.get(name)!, x, z, poleSeed(x, z));
      w.open.add(k);
      return { rec: d.v.rec, seed: d.seed, q: stance(name, yaw, d.seed) };
    });
    w.far = lines.length ? far.add(lines, [], []) : null;
    if (w.far) t.far.push(w.far);
  }
  /** poles have arrived: webs that had to guess them take the real ones */
  const rehang = (poles: string[]) => {
    for (const t of tiles.values()) for (const w of t.webs) if (poles.some(k => w.open.has(k))) late.set(w, t);
  };
  /** a pole is gone: webs that end there let go of it */
  const cut = (key: string) => {
    const h = holds.get(key);
    if (!h) return;
    holds.set(key, { ...h, rec: { attach: [] } });
    const ends = ({ links: l }: Web) => {
      for (let i = 0; i < l.length; i += 4) if (poleKey(l[i], l[i + 2]) === key) return true;
      return false;
    };
    for (const t of tiles.values()) for (const w of t.webs) if (ends(w)) late.set(w, t);
  };

  // ---- knocked over: the standing copy hides, a moving one follows the body in the physics world
  function solid(t: Tile, it: Item) {
    const { radius, height, mass, breakSpeed } = it.m.reg;
    if (!ctx || breakSpeed === 0) return;
    it.phys = ctx.physics.addProp({
      type: it.m.name,
      pos: it.p,
      yaw: it.yaw,
      radius,
      height,
      mass,
      breakSpeed,
      onBreak: () => topple(t, it),
    });
  }
  function topple(t: Tile, it: Item) {
    const g = it.g!;
    g.items = g.items.filter(q => q !== it);
    if (!g.items.length) {
      show(g, false);
      t.groups.splice(t.groups.indexOf(g), 1);
    } else if (g.block) {
      I.hide(g.block, it.i, true);
      I.commit(g.block);
    }
    unplug(t, it);
    const b = I.addBlock(it.v.type, 1, true);
    I.set(b, 0, it.p, it.q, 1, it.tint, it.seed);
    I.resetMotion(b);
    fallen.push({ it, tile: t, block: b, still: 0, p: [...it.p] });
    if (fallen.length > 40) settle(fallen[0]);
  }
  /** its cable is torn: lamps and signals go dark, nothing of it is left standing in the distance, wires come down */
  function unplug(t: Tile, it: Item) {
    signals.drop(it.tint);
    cut(poleKey(it.p[0], it.p[2]));
    const e = it.extra;
    if (!e) return;
    if (e.far) far.hide(e.far, e.ribs, e.sparks);
    if (!e.lights.length) return;
    const stays = (l: LightDesc) => !e.lights.includes(l);
    it.seed = putOut(it.seed);
    t.lights.splice(0, Infinity, ...t.lights.filter(stays));
    t.wings = t.wings.filter(w => stays(w.l));
    t.signs = t.signs.filter(s => stays(s.l));
  }
  /** at rest: back to the cheap static kind, lying where it fell */
  function settle(f: Fallen) {
    const { it, tile, block } = f,
      { pos, q } = pose(f);
    it.p = [...pos];
    it.q = [...q];
    const g = group([it]);
    tile.groups.push(g);
    show(g, true);
    I.removeBlock(block);
    fallen.splice(fallen.indexOf(f), 1);
  }
  /** where the body of a fallen prop is now; the physics module offers this beside its contract */
  const pose = ({ it }: Fallen): Pose =>
    (ctx?.physics as { propPose?(id: number): Pose | null } | undefined)?.propPose?.(it.phys) ?? { pos: it.p, q: it.q };

  // ---- every frame
  const away = (p: Vec3) => Math.hypot(p[0] - r.camera.pos[0], p[2] - r.camera.pos[2]);
  /** lettering is drawn into the text atlas when the camera comes near, and its place written into the record of the
   *  prop */
  function letters() {
    for (const t of tiles.values())
      for (const l of t.text)
        for (const s of l.slots) {
          const dist = away(l.p),
            reach = s.kind === 'gantry' ? 420 : 150,
            o = l.rec + 2 + s.n * 2;
          if (!s.label && dist < reach) s.label = text.request(s.kind, s.text);
          else if (s.label && dist > reach * 1.25) {
            text.release(s.label);
            s.label = null;
            T.words[o + 1] = 0;
            T.touch(l.rec);
          }
          const q = s.label;
          if (!q?.ready || T.words[o + 1]) continue;
          T.words[o] = q.x | (q.y << 16);
          T.words[o + 1] = (q.w | (q.ink << 12) | (q.h << 16) | (q.strip << 28)) >>> 0;
          T.touch(l.rec);
        }
  }
  let tick = 0;
  function update(dt: number) {
    sweep();
    signals.update();
    life.update(dt);
    if (text.pump(3) || tick % 12 === 0) letters();
    T.flush();
    for (const [w, t] of late) {
      late.delete(w);
      hang(t, w);
      break;
    }
    if (tick % 8 === 0)
      for (const t of tiles.values())
        for (const { l, cd } of t.wings) {
          const k = Math.min(1, (150 - away(l.pos)) / 45);
          l.on = k > 0;
          l.intensity = cd * Math.max(0, k);
        }
    if (tick % 32 === 0) {
      stats.lights = 0;
      for (const t of tiles.values()) {
        stats.lights += t.lights.length;
        for (const s of t.signs) s.l.on = r.env.lit[SIGN] > s.dice;
      }
    }
    tick++;
    for (const f of [...fallen]) {
      const { pos, q } = pose(f),
        moved = Math.hypot(pos[0] - f.p[0], pos[1] - f.p[1], pos[2] - f.p[2]);
      f.still = moved < 0.002 ? f.still + dt : 0;
      f.p = [...pos];
      I.set(f.block, 0, pos, q, 1, f.it.tint, f.it.seed);
      if (f.still > 1.5) settle(f);
    }
    stats.tiles = tiles.size;
    stats.broken = fallen.length;
    stats.ribs = far.stats.ribs;
    stats.farDraws = far.stats.draws;
    stats.labels = text.waiting;
  }
  r.install({ name: 'props', stage: 'upload', update: (_r, dt) => update(dt) });

  const api: PropsApi & LabApi = {
    place,
    stats,
    update,
    wires(key, links, kinds) {
      const t = tileOf(key),
        w: Web = { links: Float32Array.from(links), kinds: Uint8Array.from(kinds), far: null, open: new Set() };
      t.webs.push(w);
      hang(t, w);
    },
    remove(key) {
      const t = tiles.get(key);
      if (!t) return;
      tiles.delete(key);
      r.lights.groups.delete(t.lights);
      stats.props -= t.n;
      for (const k of t.poles) holds.delete(k);
      for (const w of t.webs) late.delete(w);
      for (const f of fallen.filter(f => f.tile === t)) {
        I.removeBlock(f.block);
        fallen.splice(fallen.indexOf(f), 1);
      }
      for (const g of t.groups) show(g, false);
      for (const f of t.far) far.remove(f);
      for (const l of t.text) for (const s of l.slots) if (s.label) text.release(s.label);
      for (const o of t.recs) {
        signals.drop(o);
        T.free(o);
      }
      for (const i of t.items) if (i.phys) ctx?.physics.removeProp(i.phys);
      for (const f of t.stop) f();
    },
    models: [...models].map(([name, m]) => [name, m.vars.length]),
    seedFor(name, variant, nth = 0) {
      const m = models.get(name)!,
        v = m.vars[variant];
      for (let s = 1; s < 1e5; s++) if (pick(m, hashU32(s ^ (m.id * 0x9e37)), v.rec.tag) === v && nth-- <= 0) return s;
      return 0;
    },
    extent(name, variant) {
      const m = models.get(name)!.vars[variant].rec.solid[0],
        f = new Float32Array(verts.buffer, verts.byteOffset),
        e: [number, number, number] = [0, 0, 0];
      if (m)
        for (let i = m.base * 8; i < (m.base + m.verts) * 8; i += 8) {
          e[0] = Math.min(e[0], f[i]);
          e[1] = Math.max(e[1], f[i]);
          e[2] = Math.max(e[2], f[i + 1]);
        }
      return e;
    },
    tagOf: (name, variant) => models.get(name)?.vars[variant]?.rec.tag,
    look: null,
    animals: life.animals,
  };
  return api;
}
