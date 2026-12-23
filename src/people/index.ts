/** Pedestrians. This file decides who is on the street and what they wear, keeps the crowd around the player, dresses
 *  people for the weather, and answers the other modules. Movement is in sim.ts, stops and benches in sites.ts, how
 *  busy a street is in place.ts, outfits in looks.ts, clips in motion.ts, drawing in gpu.ts. */
import { clamp, frustumPlanes, lerp, wrapPi, type Vec3 } from '../core/math';
import { hash01, hashU32, rng } from '../core/rng';
import type { Ctx, PeopleApi } from '../game/api';
import REGISTRY from '../../data/props.json';
import { loadAssets, type Assets } from './assets';
import { MAXP, PeopleGpu, REC } from './gpu';
import { Walks } from './graph';
import { airTemp, dogLook, leash, makeLook, stroller, withUmbrella, type Look, type Style, type Wear } from './looks';
import { Motion } from './motion';
import { Places, type Now } from './place';
import { FLEE, FOLLOW, Sim, STAY, WAIT, type Person } from './sim';
import { Sites } from './sites';

/** people around the player, metres; whoever is further away leaves */
const RING = 180,
  DROP = 196,
  CAP = 250;

const RADIUS = new Map(
  (REGISTRY as { props: { name: string; radius: number; height: number }[] }).props
    .filter(p => p.height > 0.45)
    .map(p => [p.name, Math.min(p.radius, 1.6)]),
);

/** what missions ask for: a word, a style, and what makes the figure readable from the car */
const HINTS: Record<string, { style: Style; body?: 0 | 1; kid?: boolean; old?: boolean; right?: Look['right'] }> = {
  nurse: { style: 'home', body: 1 },
  hockey: { style: 'home', kid: true },
  realtor: { style: 'office', body: 1, right: 'phone' },
  worker: { style: 'work' },
  cook: { style: 'market' },
  courier: { style: 'run' },
  runner: { style: 'run' },
  student: { style: 'campus' },
  tourist: { style: 'visitor' },
  grandma: { style: 'home', body: 1, old: true },
  grandpa: { style: 'home', body: 0, old: true },
  kid: { style: 'home', kid: true },
  party: { style: 'night' },
  office: { style: 'office' },
};

type Wish = Parameters<typeof makeLook>[3] & { dog?: boolean };

export interface People extends PeopleApi {
  sim: Sim;
  gpu: PeopleGpu | null;
  assets: Assets | null;
  motions: Motion[];
  places: Places | null;
  sites: Sites;
  /** outfit from a seed for labs */
  dress(p: Person, look: Look): void;
  /** gives somebody a dog on a leash, or a pushchair */
  walkDog(p: Person): Person | null;
  pushchair(p: Person): void;
  make(
    x: number,
    y: number,
    z: number,
    yaw: number,
    style: Style,
    seed: number,
    want?: Wish,
    temp?: number,
  ): Person | null;
  remove(p: Person): void;
  /** no crowd of its own, only what is spawned */
  quiet: boolean;
  /** labs: factor on the crowd */
  boost: number;
  /** main-thread milliseconds of the last frame, smoothed */
  ms: number;
}

export function createPeople(ctx: Ctx): People {
  const { r } = ctx,
    sim = new Sim(ctx),
    motions = Array.from({ length: MAXP }, () => new Motion());
  let assets: Assets | null = null,
    gpu: PeopleGpu | null = null,
    places: Places | null = null,
    serial = 1,
    seed = 1,
    frame = 0,
    ready = false,
    fill = 0,
    scan = 0,
    honk = 0;
  const now: Now & { sun: boolean } = { hour: 12, doy: 200, rain: 0, snow: 0, temp: 15, sun: true },
    pieces: number[] = [],
    share: number[] = [];
  let total = 0,
    want = 0,
    lastEye: Vec3 = [1e9, 0, 0],
    planes = new Float32Array(24);
  const wear = (style: Style, temp = now.temp): Wear => ({ temp, rain: now.rain, snow: now.snow, sun: now.sun, style });
  const seen = (x: number, y: number, z: number) => {
    for (let k = 0; k < 24; k += 4)
      if (planes[k] * x + planes[k + 1] * (y + 0.9) + planes[k + 2] * z + planes[k + 3] < -1.5) return false;
    return true;
  };
  /** may somebody appear here without being noticed? */
  const hidden = (x: number, z: number) => {
    const c = r.camera.pos,
      d = Math.hypot(x - c[0], z - c[2]);
    return fill > 0 || d > 135 || (d > 12 && !seen(x, c[1] - 1, z));
  };

  const make: People['make'] = (x, y, z, yaw, style, s, wish, temp) => {
    if (!gpu || !assets) return null;
    let i = 0;
    while (i < MAXP && sim.all[i].on) i++;
    if (i === MAXP) return null;
    const p = sim.all[i];
    Object.assign(p, {
      on: true,
      id: serial++,
      seed: s,
      style,
      temp: temp ?? now.temp,
      fixed: false,
      crowd: 0,
      wave: false,
      site: -1,
      x,
      y,
      z,
      yaw,
      v: 0,
      nx: 0,
      nz: 0,
      mode: STAY,
      t: 0,
      left: 0,
      chain: null,
      cross: null,
      next: null,
      last: 0,
      before: -1,
      jay: -1,
      hurry: 1,
      slow: 1,
      delay: 0,
      think: hash01(s) * 0.12,
      lead: null,
      side: 0,
      mates: 0,
      gx: x,
      gz: z,
      gyaw: yaw,
      px: 0,
      pz: 0,
      seat: 0,
      gone: false,
      then: null,
      calm: 0,
      gap: 9,
      noted: false,
      way: [],
      touch: 0,
      stance: 'idle',
      act: '',
      arms: '',
      push: false,
      open: false,
      umbrellaIn: 0,
      lookX: 0,
      lookY: 0,
      wantX: 0,
      wantY: 0,
      glance: 0,
    });
    dress(p, wish?.dog ? dogLook(assets, s) : makeLook(assets, s, wear(style, temp), wish));
    p.stance = wish?.dog ? 'dog_stand' : stand(p, 'idle');
    motions[i].reset(p);
    if (now.rain > 0.12 && p.look.umbrella) open(p, true);
    if (i >= sim.top) sim.top = i + 1;
    sim.stale = true;
    return p;
  };
  function dress(p: Person, look: Look) {
    p.look = look;
    p.pace = look.pace * (now.temp < 0 && look.pace > 1.1 ? 1.06 : 1);
    p.bold = look.gait === 'brisk' ? hash01(p.seed, 21) < 0.14 : hash01(p.seed, 21) < 0.06;
    p.open = false;
    gpu!.dress(sim.all.indexOf(p), look.parts);
  }
  function open(p: Person, on: boolean) {
    p.open = on;
    const i = sim.all.indexOf(p);
    gpu!.dress(i, on ? withUmbrella(assets!, p.look, p.seed) : p.look.parts);
  }
  const remove = (p: Person) => {
    const i = sim.all.indexOf(p);
    p.on = false;
    p.lead = null;
    for (let k = 0; k < sim.top; k++) if (sim.all[k].lead === p) sim.all[k].lead = null;
    gpu?.clear(i);
    while (sim.top > 0 && !sim.all[sim.top - 1].on) sim.top--;
  };
  function walkDog(p: Person) {
    const s = hashU32(p.seed ^ 0xd06),
      d = make(p.x + Math.cos(p.yaw) * 0.6, p.y, p.z - Math.sin(p.yaw) * 0.6, p.yaw, p.style, s, { dog: true });
    if (!d) return null;
    Object.assign(d, { mode: FOLLOW, lead: p, leadId: p.id, side: 0.55 + 0.2 * hash01(s), v: p.v });
    p.arms = 'o_leash';
    p.look.parts.push(leash(assets!, sim.all.indexOf(d), s));
    gpu!.dress(sim.all.indexOf(p), p.look.parts);
    return d;
  }
  function pushchair(p: Person) {
    p.push = true;
    p.arms = 'o_push';
    p.look.umbrella = false;
    p.look.parts.push(stroller(assets!, p.look, hashU32(p.seed ^ 0xba6)));
    gpu!.dress(sim.all.indexOf(p), p.look.parts);
  }
  /** what somebody does with their hands while standing */
  function stand(p: Person, why: 'idle' | 'wait' | 'talk'): string {
    const u = hash01(p.seed, 60 + (Math.floor(ctx.time / 40) % 50)),
      h = p.look?.right;
    if (why === 'talk') return u < 0.3 ? 'talk' : u < 0.55 ? 'talk2' : u < 0.7 && !h && !p.open ? 'fold' : 'idle';
    if (h === 'phone') return u < 0.62 ? 'phone' : 'call';
    if (!h && !p.open && !p.look.pockets && u < 0.2) return 'fold';
    return why === 'wait' || u < 0.5 ? 'wait' : 'idle';
  }

  // ---------------------------------------------------------------- the crowd around the player
  /** Which bits of sidewalk are close, and how many people belong on each. If that is more than we can draw, the
   *  streets behind the houses get less. */
  function survey(eye: Vec3) {
    const W = sim.walks!,
      road = ctx.city.nearestRoad(eye[0], eye[2], eye[1], 40)?.edge.name ?? '';
    pieces.length = share.length = 0;
    total = 0;
    let near = 0,
      far = 0;
    W.around(eye[0], eye[2], RING, (q, d2) => {
      const c = W.chains[W.pc[q]],
        w0 = places!.density(c, now);
      if (w0 <= 0) return;
      const d = Math.sqrt(d2),
        same = road && ctx.city.edges[c.edge]?.name === road;
      let mid = (W.p0[q] + W.p1[q]) / 2;
      for (const s of c.spans) if (mid > s.s0 && mid < s.s1) mid = -1;
      if (mid < 0) return;
      const w = w0 * (W.p1[q] - W.p0[q]);
      pieces.push(q);
      if (d < 65 || same) {
        near += w;
        share.push(w);
      } else {
        far += w;
        share.push(-w);
      }
    });
    const k = places!.mood(now) * clamp(api.density / 0.6, 0, 1.25) * api.boost,
      rest = clamp((CAP / Math.max(k, 0.01) - near) / Math.max(far, 1e-6), 0.2, 1);
    for (let i = 0; i < share.length; i++) {
      if (share[i] < 0) share[i] *= -rest;
      total += share[i];
    }
    want = Math.min(CAP, total * k);
  }
  function newcomer(eye: Vec3): boolean {
    const W = sim.walks!,
      u = rng(hashU32((seed = (seed + 1) | 0)));
    let x = u() * total,
      k = 0;
    while (k < share.length - 1 && (x -= share[k]) > 0) k++;
    const q = pieces[k];
    if (q === undefined) return false;
    const s = lerp(W.p0[q], W.p1[q], u()),
      c = W.chains[W.pc[q]],
      at = W.at(c, s, { x: 0, y: 0, z: 0, dx: 0, dz: 0, half: 0, k: 0 });
    if (!hidden(at.x, at.z) || Math.hypot(at.x - ctx.player.pos[0], at.z - ctx.player.pos[2]) < 5) return false;
    for (const j of c.spans) if (s > j.s0 - 1 && s < j.s1 + 1) return false;
    const style = places!.style(c, at.x, at.z, now, u),
      together = {
        office: 0.2,
        shop: 0.42,
        market: 0.46,
        night: 0.62,
        campus: 0.4,
        visitor: 0.62,
        home: 0.34,
        work: 0,
        run: 0.12,
      }[style],
      n = u() < together ? (u() < 0.74 ? 2 : u() < 0.8 ? 3 : 4) : 1,
      day = now.hour > 8 && now.hour < 20,
      kids =
        n > 1 &&
        day &&
        (style === 'home' || style === 'visitor' || style === 'market' || style === 'shop') &&
        u() < 0.24,
      dir = u() < 0.5 ? 1 : -1,
      luck = u(),
      light = now.hour > 6.5 && now.hour < 22,
      pet =
        n < 3 &&
        light &&
        luck <
          ({ home: 0.11, market: 0.04, shop: 0.025, visitor: 0.02, campus: 0.02 } as Record<string, number>)[style],
      pram =
        !pet &&
        day &&
        now.rain < 0.3 &&
        luck > 1 - (({ home: 0.06, market: 0.05, shop: 0.035, visitor: 0.03 } as Record<string, number>)[style] ?? 0),
      chat = n > 1 && !kids && !pet && !pram && style !== 'run' && u() < (now.hour > 19 || now.hour < 3 ? 0.36 : 0.16);
    let first: Person | null = null;
    for (let i = 0; i < n; i++) {
      const p = make(at.x, at.y, at.z, 0, style, hashU32(seed * 31 + i), {
        kid: kids && i === n - 1,
        ...((!i && (pet || pram)) || (i && kids) ? { right: null } : {}),
      });
      if (!p) return !!first;
      p.yaw = Math.atan2(-at.dx * dir, -at.dz * dir);
      if (!first) {
        first = p;
        sim.place(p, c, s, dir as 1 | -1);
        const w = W.at(c, s, p.at),
          e = p.lane * dir;
        p.x = w.x - w.dz * e;
        p.z = w.z + w.dx * e;
        p.mates = n - 1;
        if (n > 1) p.pace *= 0.86;
        p.v = p.pace;
      } else {
        p.mode = FOLLOW;
        p.lead = first;
        p.leadId = first.id;
        p.side = (i % 2 ? 0.62 : -0.62) * Math.ceil(i / 2);
        p.pace = first.pace;
        const fx = -Math.sin(first.yaw),
          fz = -Math.cos(first.yaw);
        p.x = first.x - fz * p.side;
        p.z = first.z + fx * p.side;
        p.v = first.v;
      }
      if (!sim.free(p.x, p.z, 0.4, p) && i === 0) {
        remove(p);
        return false;
      }
      if (!i && pet) walkDog(p);
      else if (!i && pram) pushchair(p);
    }
    if (chat && first) circle(first, dir * (first.at.half - 0.2));
    return true;
  }
  /** a group stops and talks, off to the side */
  function circle(p: Person, side: number) {
    const g = sim.all.filter(q => q.on && (q === p || q.lead === p)),
      w = p.at,
      x = w.x - w.dz * side,
      z = w.z + w.dx * side,
      a0 = hash01(p.seed, 30) * 6.28,
      R = 0.42 + g.length * 0.09,
      until = 50 + 200 * hash01(p.seed, 31);
    g.forEach((q, i) => {
      const a = a0 + (i / g.length) * 6.283 + (hash01(q.seed, 32) - 0.5) * 0.5;
      q.x = q.gx = x + Math.sin(a) * R;
      q.z = q.gz = z + Math.cos(a) * R;
      q.yaw = q.gyaw = a;
      q.mode = STAY;
      q.v = 0;
      q.left = until;
      q.stance = stand(q, 'talk');
    });
  }
  function stream(dt: number, eye: Vec3) {
    if (!sim.walks || !places || api.quiet) return;
    if ((scan -= dt) < 0 || Math.hypot(eye[0] - lastEye[0], eye[2] - lastEye[2]) > 25) {
      scan = 0.8;
      lastEye = [...eye];
      survey(eye);
    }
    let n = 0,
      far: Person | null = null,
      fd = 0;
    for (let i = 0; i < sim.top; i++) {
      const p = sim.all[i];
      if (!p.on || p.fixed) continue;
      if (p.look.body === 2) {
        if (p.gone) remove(p);
        continue;
      }
      const d = Math.hypot(p.x - eye[0], p.z - eye[2]);
      if (d > DROP || (p.gone && p.mode === STAY)) {
        remove(p);
        continue;
      }
      n++;
      if (d > fd && (d > 120 || !seen(p.x, p.y, p.z)) && p.site < 0) {
        fd = d;
        far = p;
      }
    }
    if (n > want + 6 && far && fd > 30) remove(far);
    if (fill > 0) {
      for (let k = 0; k < 400 && n < want * 0.85 /* the rest are at stops and benches */; k++) if (newcomer(eye)) n++;
      fill--;
      return;
    }
    for (let k = 0; k < 8 && n < want; k++)
      if (newcomer(eye)) {
        n++;
        if (k > 3) break;
      }
  }

  // ---------------------------------------------------------------- weather, eyes, small habits
  function habits(p: Person, i: number, dt: number) {
    if (p.look.body === 2) return;
    if (p.look.umbrella && !p.seat && p.mode !== FLEE) {
      const wet = now.rain > 0.12,
        dry = now.rain < 0.05;
      if ((wet && !p.open) || (dry && p.open)) {
        if (p.umbrellaIn <= 0) p.umbrellaIn = 0.5 + 14 * hash01(p.seed, 40);
        if ((p.umbrellaIn -= dt) <= 0) open(p, wet);
      } else p.umbrellaIn = 0;
    }
    if (p.mode === WAIT && p.t < dt * 1.5) p.stance = stand(p, 'wait');
    if (p.mode === STAY && p.left < 0 && p.site < 0 && !p.fixed) {
      p.left = 0;
      if (p.lead && p.lead.on) p.mode = FOLLOW;
      else sim.join(p);
    }
    if (p.act === 'wave' && p.mode !== FLEE && !p.wave) p.act = '';
    if (p.wave && p.mode === STAY) {
      const c = ctx.player.pos,
        d = Math.hypot(c[0] - p.x, c[2] - p.z);
      p.act = d < 70 && d > 3 ? 'wave' : '';
      if (d < 70) p.gyaw = Math.atan2(-(c[0] - p.x), -(c[2] - p.z));
    }
    // eyes: the car when it is loud or close, the person they are with, otherwise now and then something to the side
    const c = ctx.player.pos,
      dx = c[0] - p.x,
      dz = c[2] - p.z,
      d = Math.hypot(dx, dz),
      v = Math.abs(ctx.player.speed),
      loud = d < 7 + v * 0.5 + (honk > 0 ? 22 : 0) && (v > 7 || honk > 0) && hash01(p.seed, 41) < 0.7 + honk;
    if (loud || p.mode === FLEE) {
      const a = wrapPi(Math.atan2(-dx, -dz) - p.yaw);
      p.wantX = Math.abs(a) < 2.1 ? clamp(a, -1.15, 1.15) : 0;
      p.wantY = 0;
      return;
    }
    if ((p.glance -= dt) > 0) return;
    const u = hash01(p.seed, 50 + ((ctx.time * 3) | 0));
    p.glance = 1.2 + 3.5 * u;
    const mate = p.lead ?? (p.mates ? sim.all.find(q => q.on && q.lead === p) : null);
    if (mate && u < 0.6) {
      p.wantX = clamp(wrapPi(Math.atan2(-(mate.x - p.x), -(mate.z - p.z)) - p.yaw), -1, 1);
      p.wantY = clamp((mate.look.tall - p.look.tall) * 0.6, -0.4, 0.4);
    } else {
      p.wantX = p.mode === WAIT ? (u - 0.5) * 2.1 : u > 0.6 ? (u - 0.8) * 3.2 : 0;
      p.wantY = p.look.right === 'phone' && p.v > 0.3 ? -0.32 : u > 0.6 ? 0.1 : -0.05;
    }
  }
  function ground(p: Person, i: number, d: number, dt: number) {
    if (d > 45 && (i + frame) & 3) return;
    const g = ctx.city.ground(p.x, p.z, p.y),
      e = g.y - p.y;
    p.y += Math.abs(e) > 1.4 ? e : clamp(e, -2.4 * dt * (d > 45 ? 4 : 1), 1.9 * dt * (d > 45 ? 4 : 1));
    p.nx = g.n[0];
    p.nz = g.n[2];
  }

  const sites = new Sites(
    ctx,
    sim,
    () => places,
    (x, y, z, yaw, o) =>
      make(
        x,
        y,
        z,
        yaw,
        o.style ?? places?.style(null, x, z, now, rng(seed + 7)) ?? 'home',
        hashU32((seed = (seed + 1) | 0) * 17),
        { old: o.old, empty: o.empty },
      ),
  );
  const clearAll = () => {
    for (const p of sim.all) if (p.on && !p.fixed) remove(p);
    sites.reset();
    scan = 0;
    fill = 3;
  };
  const api: People = {
    name: 'people',
    density: ctx.settings.peopleDensity,
    sim,
    gpu: null,
    assets: null,
    motions,
    places: null,
    sites,
    dress,
    make,
    remove,
    walkDog,
    pushchair,
    quiet: false,
    boost: 1,
    ms: 0,
    init() {
      void r.track(loadAssets(r.gpu.device)).then(a => {
        assets = api.assets = a;
        gpu = api.gpu = new PeopleGpu(r, a);
        if (ctx.city.walkNodes.length && !sim.walks) network();
        ready = true;
        fill = 3;
      });
    },
    update(dt) {
      if (!ready || !gpu) return;
      const t0 = performance.now(),
        e = r.env,
        P = ctx.player.pos,
        eye = r.camera.pos,
        w = e.weather;
      frame++;
      honk = Math.max(0, honk - dt);
      now.hour = e.hour;
      now.doy = e.doy;
      now.rain = w.rain;
      now.snow = w.snowfall;
      now.sun = e.hour > 7.5 && e.hour < 19.5 && w.overcast < 0.6;
      const T = airTemp(e.doy, e.hour, w);
      if (Math.abs(T - now.temp) > 9 && frame > 2) clearAll();
      now.temp = T;
      const focus: Vec3 = Math.hypot(eye[0] - P[0], eye[2] - P[2]) < 90 ? P : eye;
      planes = frustumPlanes(r.camera.viewProj) as Float32Array<ArrayBuffer>;
      if (dt > 0) {
        stream(dt, focus);
        if (!api.quiet) sites.update(dt, now, focus, hidden);
        sim.update(dt);
      }
      const rec = gpu.rec;
      for (let i = 0; i < sim.top; i++) {
        const p = sim.all[i];
        if (!p.on) continue;
        const d = Math.abs(p.x - eye[0]) + Math.abs(p.z - eye[2]),
          o = i * REC;
        if (dt > 0) {
          habits(p, i, dt);
          ground(p, i, d, dt);
        }
        motions[i].write(p, assets!, dt, rec, o);
        rec[o] = p.x;
        rec[o + 1] = p.y;
        rec[o + 2] = p.z;
        rec[o + 3] = p.yaw;
        rec[o + 4] = p.look.size[0];
        rec[o + 5] = p.look.size[1];
        rec[o + 6] = p.look.size[2];
        rec[o + 19] = 1;
        rec[o + 26] = p.nx;
        rec[o + 27] = p.nz;
      }
      api.ms = lerp(api.ms, performance.now() - t0, 0.05);
    },
    near(q, rad) {
      const out: { pos: Vec3; id: number }[] = [];
      for (let i = 0; i < sim.top; i++) {
        const p = sim.all[i];
        if (
          p.on &&
          p.look.body < 2 &&
          Math.abs(p.x - q[0]) < rad &&
          Math.abs(p.z - q[2]) < rad &&
          Math.hypot(p.x - q[0], p.z - q[2]) < rad
        )
          out.push({ pos: [p.x, p.y, p.z], id: p.id });
      }
      return out;
    },
    spawn(pos, yaw, o = {}) {
      const h = HINTS[o.look ?? ''] ?? {
          style: (o.look &&
          o.look in { office: 1, shop: 1, market: 1, night: 1, campus: 1, visitor: 1, home: 1, work: 1, run: 1 }
            ? o.look
            : 'home') as Style,
        },
        g = ctx.city.ground(pos[0], pos[2], pos[1]),
        p = make(pos[0], g.y, pos[2], yaw, h.style, hashU32(serial * 7919), {
          body: h.body,
          kid: h.kid,
          old: h.old,
          right: h.right ?? null,
        });
      if (!p) return 0;
      p.fixed = true;
      p.wave = !!o.wave;
      if (o.umbrella) {
        p.look.umbrella = true;
        open(p, true);
      }
      return p.id;
    },
    despawn(id) {
      for (const p of sim.all)
        if (p.on && (p.id === id || p.crowd === id)) {
          p.fixed = false;
          p.crowd = 0;
          p.wave = false;
          if (seen(p.x, p.y, p.z) && !api.quiet) {
            p.left = 0.5 + 6 * hash01(p.seed, 33);
          } else remove(p);
        }
    },
    crowd(pos, radius, count) {
      const id = serial++,
        u = rng(id * 101);
      let n = 0;
      for (let k = 0; k < count * 8 && n < count; k++) {
        const a = u() * 6.283,
          d = radius * Math.sqrt(0.12 + 0.88 * u()),
          x = pos[0] + Math.sin(a) * d,
          z = pos[2] + Math.cos(a) * d;
        if (!sim.free(x, z, 0.62)) continue;
        const g = ctx.city.ground(x, z, pos[1]);
        if (Math.abs(g.y - pos[1]) > 1) continue;
        const p = make(
          x,
          g.y,
          z,
          a + (u() - 0.5) * 0.8,
          (['visitor', 'home', 'shop', 'night'] as Style[])[(u() * 4) | 0],
          hashU32(id * 977 + k),
        );
        if (!p) break;
        p.fixed = true;
        p.crowd = id;
        p.stance = stand(p, 'talk');
        n++;
      }
      return id;
    },
  };
  function network() {
    sim.walks = new Walks(ctx.city);
    places = api.places = new Places(ctx.city, sim.walks.chains);
    sites.city();
  }
  /** Queen Street is where people cross wherever they are; Kensington and the small streets a little */
  sim.loose = c => {
    const e = ctx.city.edges[c.edge];
    return !e || c.path
      ? 0
      : /^Queen /.test(e.name)
        ? 0.09
        : places!.hood(c.mx, c.mz) === 'fair'
          ? 0.06
          : e.cls >= 4
            ? 0.02
            : 0;
  };
  sim.pull = c => clamp((places?.density(c, now) ?? 0.03) * 16, 0, 3);
  const voice = (p: Person) => (p.look.kid ? 1.4 : p.look.body ? 1.14 : 0.86) + 0.16 * hash01(p.seed, 9);
  sim.onDodge = p => {
    ctx.bus.emit('dodge', { pos: [p.x, p.y, p.z], id: p.id });
    ctx.audio.play('shout', { pos: [p.x, p.y + 1.5, p.z], rate: voice(p) });
  };
  sim.onPass = (p, gap, speed, side) => {
    ctx.bus.emit('near-miss', { pos: [p.x, p.y, p.z], speed, other: 'person', gap, closing: speed, side });
    if (gap < 0.8) ctx.audio.play('shout', { pos: [p.x, p.y + 1.5, p.z], gain: 0.6, rate: voice(p) });
  };
  ctx.bus.on('city', () => {
    if (assets && ctx.city.walkNodes.length) {
      network();
      fill = 3;
    }
  });
  ctx.bus.on('teleport', () => clearAll());
  ctx.bus.on('horn', e => {
    if (e.on) honk = 1;
  });
  ctx.bus.on('settings', e => {
    if (e.key === 'peopleDensity') {
      api.density = ctx.settings.peopleDensity;
      scan = 0;
    }
  });
  ctx.bus.on('tile', ({ key, live, tile }) => {
    if (!live) {
      sites.drop(key);
      sim.dropThings(tile.ix * 256, tile.iz * 256, 256);
      return;
    }
    tile.propTypes.forEach((type, i) => {
      const o = i * 4,
        x = tile.props[o],
        y = tile.props[o + 1],
        z = tile.props[o + 2],
        rad = RADIUS.get(type);
      sites.prop(type, x, y, z, tile.props[o + 3], key);
      if (rad) sim.addThing(x, z, rad);
    });
  });
  return api;
}
