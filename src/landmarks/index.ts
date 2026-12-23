/** Hand-built landmarks. Reads public/city/landmarks/{a,b,c}.json (written by tools/landmarks), keeps the coarse level
 *  of every landmark loaded, streams the close-up level by distance, cross-fades between levels and drives night
 *  lighting. How to add one: docs/modules/landmarks.md. */
import { packLoad, type Pack } from '../core/pack';
import { smoothstep, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import type { PhysicsApi } from '../game/api';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import { boxDist, type StaticMesh } from '../render/statics';
import type { Show } from './shows';
import { createSparks } from './sparks';
import { shows as showsA } from './a/shows';
import { shows as showsB } from './b/shows';
import { shows as showsC } from './c/shows';

export interface LandmarkPart {
  key: string;
  lod: number;
  surface: 'landmark' | 'landmark_cut' | 'landmark_clear' | 'landmark_hf';
  hf: boolean;
  shadow: boolean;
  cube: boolean;
  near: number | null;
  far: number | null;
  min: Vec3;
  max: Vec3;
  tris: number;
  verts: number;
}

export interface LandmarkEntry {
  id: string;
  name: string;
  /** coarsest level, styles, collider */
  pack: string;
  /** finer levels, loaded on approach */
  detail: Record<string, string>;
  bounds: { min: Vec3; max: Vec3 };
  lods: { lod: number; near: number; far: number | null; tris: number }[];
  parts: LandmarkPart[];
  /** what the model stands in for: City of Toronto massing `buildingid`s, OSM way ids, outlines in world x,z */
  replaces: { buildings: number[]; osm: number[]; footprints: [number, number][][] };
  collider: number;
  night: { channels: string[]; lights: number };
}

interface Channel {
  name: string;
  color: Vec3;
  on: 'neon' | 'street' | 'windows' | 'night' | 'always' | 'never' | 'screen';
  show?: string;
}

interface Level {
  lod: number;
  near: number;
  far: number;
  url?: string;
  state: 0 | 1 | 2;
  main: StaticMesh[];
  out: StaticMesh[];
  into: StaticMesh[];
  plain: StaticMesh[];
}

export interface Landmark extends LandmarkEntry {
  index: number;
  levels: Level[];
  channels: Map<string, number>;
  lights: { d: LightDesc; base: number; ch: number }[];
  show?: Show;
  dist: number;
  verts?: Float32Array;
  idx?: Uint32Array;
  /** pack-local material -> global */
  mats: Uint32Array;
}

export interface LandmarksApi {
  list: Landmark[];
  /** all groups listed and their coarse levels on screen */
  ready: Promise<void>;
  replaced: { buildings: Set<number>; osm: Set<number>; footprints: { id: string; ring: [number, number][] }[] };
  addColliders(p: PhysicsApi): void;
  get(id: string): Landmark | undefined;
}

const MAX_STYLES = 4096,
  STYLE = 256,
  MAX_LM = 128,
  MAX_CH = 512,
  STATE = 16 * (1 + MAX_LM + MAX_CH + 32),
  BASE = '/city/landmarks/',
  SHOWS: Record<string, Show> = { ...showsA, ...showsB, ...showsC };

/** names some models use that data/materials.json does not have: colour, ribs and gloss come from the model's own
 *  style, so the nearest scan does */
const SAME: Record<string, string> = { roof_metal: 'metal_panel', fabric: 'stucco' };

export function installLandmarks(r: Renderer, _ctx?: unknown, groups = ['a', 'b', 'c']): LandmarksApi {
  const d = r.gpu.device,
    B = GPUBufferUsage,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const styleBuf = d.createBuffer({ label: 'lm-styles', size: STYLE * MAX_STYLES, usage: B.STORAGE | B.COPY_DST }),
    stateBuf = d.createBuffer({ label: 'lm-state', size: STATE, usage: B.UNIFORM | B.COPY_DST }),
    state = new Float32Array(STATE / 4);
  const layout = d.createBindGroupLayout({
      label: 'landmarks',
      entries: [
        { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: VF, buffer: { type: 'uniform' } },
      ],
    }),
    group = d.createBindGroup({
      label: 'landmarks',
      layout,
      entries: [styleBuf, stateBuf].map((b, binding) => ({ binding, resource: { buffer: b } })),
    });
  const surf = {
    code: '/src/landmarks/landmark.surface.wgsl',
    vertex: 'world' as const,
    group3: { layout, group: () => group },
  };
  r.surfaces.register({ ...surf, name: 'landmark', passes: ['gbuffer', 'shadow'] });
  r.surfaces.register({ ...surf, name: 'landmark_out', passes: ['gbuffer'], alphaTest: true, defines: { LM_FADE: 1 } });
  r.surfaces.register({ ...surf, name: 'landmark_in', passes: ['gbuffer'], alphaTest: true, defines: { LM_FADE: 2 } });
  r.surfaces.register({ ...surf, name: 'landmark_cut', passes: ['gbuffer', 'shadow'], alphaTest: true, cull: 'none' });
  r.surfaces.register({ ...surf, name: 'landmark_clear', passes: ['forward'], cull: 'none' });
  r.surfaces.register({ ...surf, name: 'landmark_hf', passes: ['hf'], hfFn: true, cull: 'none' });
  r.surfaces.register({ ...surf, name: 'landmark_cube', passes: ['cube'] });

  const sparks = createSparks(r, stateBuf),
    list: Landmark[] = [],
    channels: Channel[] = [],
    chKey = new Map<string, number>();
  let nStyles = 0;
  const api: LandmarksApi = {
    list,
    ready: Promise.resolve(),
    replaced: { buildings: new Set(), osm: new Set(), footprints: [] },
    get: id => list.find(l => l.id === id),
    addColliders: p => {
      for (const l of list)
        if (l.verts && l.idx) p.addStatic('landmark:' + l.id, l.verts, l.idx, 'concrete', 'building');
    },
  };

  /** pack-local material -> global, adds the landmark index; the style index stays local, the shader adds lm.w */
  const patch = (L: Landmark, v: Uint32Array) => {
    const id = L.index << 18;
    for (let i = 6; i < v.length; i += 8) {
      const w = v[i];
      v[i] = ((w & 0xfe03ff00) | id | L.mats[w & 255]) >>> 0;
    }
  };
  const twin = (m: StaticMesh, surface: string, o: Partial<StaticMesh> = {}): StaticMesh => {
    const t = { ...m, surface, shadow: false, hf: false, cube: false, visible: false, bytes: 0, ...o };
    r.statics.list.add(t);
    r.statics.version++;
    return t;
  }; // same buffers, other pipeline
  const upload = (L: Landmark, lv: Level, p: Pack) => {
    for (const q of L.parts) {
      if (q.lod !== lv.lod) continue;
      const v = p.arrays['v_' + q.key] as Uint32Array,
        idx = p.arrays['i_' + q.key] as Uint32Array;
      patch(L, v);
      const m = r.statics.add({
        surface: q.surface,
        vertices: v,
        indices: idx,
        min: q.min,
        max: q.max,
        shadow: q.shadow,
        hf: q.surface === 'landmark_hf',
        cube: false,
        near: q.near ?? 0,
        far: q.far ?? Infinity,
        tag: 'landmark:' + L.id,
      });
      if (q.surface === 'landmark_hf') continue;
      m.visible = false;
      if (q.hf) twin(m, 'landmark_hf', { hf: true, visible: true });
      if (q.cube) twin(m, 'landmark_cube', { cube: true, visible: true });
      if (q.surface === 'landmark') {
        lv.main.push(m);
        lv.out.push(twin(m, 'landmark_out'));
        lv.into.push(twin(m, 'landmark_in'));
      } else lv.plain.push(m);
    }
    lv.state = 2;
  };
  const drop = (lv: Level) => {
    for (const m of [...lv.out, ...lv.into]) r.statics.list.delete(m);
    for (const m of [...lv.main, ...lv.plain]) r.statics.remove(m);
    lv.main = [];
    lv.out = [];
    lv.into = [];
    lv.plain = [];
    lv.state = 0;
  };
  const add = (e: LandmarkEntry, p: Pack) => {
    const m = p.meta,
      ch = (m.channels as Channel[]).map(c => {
        const k = JSON.stringify(c) + (c.show ? e.id : '');
        let i = chKey.get(k);
        if (i === undefined) {
          if (channels.length >= MAX_CH) throw new Error('too many landmark light channels');
          i = channels.length;
          channels.push(c);
          chKey.set(k, i);
        }
        return i;
      });
    const st = p.arrays.st as Float32Array,
      u = new Uint32Array(st.buffer, st.byteOffset, st.length),
      n = st.length / 64;
    if (nStyles + n > MAX_STYLES || list.length >= MAX_LM) throw new Error('too many landmark styles');
    for (let i = 0; i < n; i++) {
      const w = u[i * 64 + 1];
      u[i * 64 + 1] = ch[w & 0xffff] | (ch[w >>> 16] << 16);
    }
    d.queue.writeBuffer(styleBuf, nStyles * STYLE, st as Float32Array<ArrayBuffer>);
    const mat = new Uint32Array(256);
    (m.materials as string[])
      .map(s => SAME[s] ?? s)
      .forEach((s, i) => {
        if (MAT[s] === undefined) console.warn(`landmark ${e.id}: material ${s} is not in data/materials.json`);
        mat[i] = MAT[s] ?? MAT.concrete;
      });
    const L: Landmark = {
      ...e,
      index: list.length,
      dist: 0,
      channels: new Map((m.channels as Channel[]).map((c, i) => [c.name, ch[i]])),
      mats: mat,
      show: SHOWS[(m.channels as Channel[]).find(c => c.show)?.show ?? ''],
      verts: p.arrays.cv as Float32Array,
      idx: p.arrays.ci as Uint32Array,
      levels: e.lods.map(l => ({
        lod: l.lod,
        near: l.near,
        far: l.far ?? Infinity,
        url: e.detail[l.lod],
        state: 0,
        main: [],
        out: [],
        into: [],
        plain: [],
      })),
      lights: (m.lights as (LightDesc & { channel: string })[]).map(l => ({
        d: { ...l, on: false },
        base: l.intensity,
        ch: ch[(m.channels as Channel[]).findIndex(c => c.name === l.channel)],
      })),
    };
    list.push(L);
    state.set([m.floodScale, 0, nStyles], 4 * (1 + L.index) + 1);
    nStyles += n;
    if (L.lights.length) r.lights.groups.add(L.lights.map(l => l.d));
    if (p.arrays.sp) sparks.add(p.arrays.sp as Float32Array, ch);
    upload(L, L.levels[L.levels.length - 1], p);
    e.replaces.buildings.forEach(i => api.replaced.buildings.add(i));
    e.replaces.osm.forEach(i => api.replaced.osm.add(i));
    e.replaces.footprints.forEach(ring => api.replaced.footprints.push({ id: e.id, ring }));
  };
  const group_ = async (g: string) => {
    const q = await fetch(`${BASE}${g}.json`).catch(() => null);
    // the dev server answers missing files with a page
    if (!q?.ok || !q.headers.get('content-type')?.includes('json')) return;
    const only = new URLSearchParams(location.search).get('lm')?.split(','),
      es = ((await q.json()).landmarks as LandmarkEntry[]).filter(e => !only || only.includes(e.id));
    await Promise.all(
      es.map(e =>
        packLoad(BASE + e.pack).then(
          p => add(e, p),
          x => console.error(`landmark ${e.id}: ${x.message}`),
        ),
      ),
    );
  };
  api.ready = r.track(Promise.all(groups.map(group_)).then(() => {}));

  const dim = new Float32Array(MAX_CH),
    CH = 4 * (1 + MAX_LM),
    SH = CH + 4 * MAX_CH;
  r.install({
    name: 'landmarks',
    stage: 'upload',
    update: (_, dt) => {
      const cam = r.camera.pos,
        e = r.env,
        dark = smoothstep(0.2, 0.7, e.night),
        level = {
          neon: e.neon,
          street: e.streetLights,
          windows: e.litWindows,
          night: dark,
          always: 1,
          never: 0,
          screen: 45 ** (1 - dark),
        };
      channels.forEach((c, i) => {
        const k = (dim[i] = level[c.on]);
        state.set([c.color[0] * k, c.color[1] * k, c.color[2] * k, k], CH + i * 4);
      });
      for (const L of list) {
        if (L.show)
          L.show({
            r,
            t: e.seconds,
            dt,
            set: (n, c, k = 1) => {
              const i = L.channels.get(n);
              if (i === undefined) return;
              dim[i] = k;
              state.set([c[0] * k, c[1] * k, c[2] * k, k], CH + i * 4);
            },
            param: (i, x, y = 0, z = 0, w = 0) => state.set([x, y, z, w], SH + i * 4),
          });
        for (const l of L.lights) {
          const k = e.night > 0.02 ? Math.min(1, dim[l.ch]) : 0;
          l.d.on = k > 0.003;
          l.d.intensity = l.base * k;
        }
        const D = (L.dist = boxDist(cam, L.bounds.min, L.bounds.max) * r.lodScale);
        let cur = -1,
          fade = 0;
        for (const lv of L.levels) {
          if (lv.url && lv.state === 0 && D < lv.far * 1.2 + 80) {
            lv.state = 1;
            r.track(
              packLoad(BASE + lv.url).then(
                p => upload(L, lv, p),
                x => console.error(`landmark ${L.id}: ${x.message}`),
              ),
            );
          } else if (lv.url && lv.state === 2 && D > lv.far * 1.7 + 250) drop(lv);
        }
        L.levels.forEach((lv, i) => {
          if (cur < 0 && lv.state === 2 && (D < lv.far || i === L.levels.length - 1)) cur = i;
        });
        const next = L.levels[cur + 1];
        if (cur >= 0 && next?.state === 2) fade = smoothstep(0.88, 1, D / L.levels[cur].far);
        L.levels.forEach((lv, i) => {
          const on = i === cur,
            nx = i === cur + 1 && fade > 0;
          for (const m of lv.main) m.visible = on && fade === 0;
          for (const m of lv.out) m.visible = on && fade > 0;
          for (const m of lv.into) m.visible = nx;
          for (const m of lv.plain) m.visible = fade < 0.5 ? on : nx;
        });
        state[4 * (1 + L.index)] = fade;
      }
      d.queue.writeBuffer(stateBuf, 0, state);
    },
  });
  return api;
}
