/** What missions M08 to M12 need beyond the shared parts: takes with real cuts, a circle on the minimap, tracks that
 *  lie across the way, vehicles left at the curb, and things made of cloth, fur, feathers, bamboo and plastic, among
 *  them a raccoon that does what the script says. Without a renderer (headless tests) nothing is drawn and everything
 *  still counts. */
import type { CameraKey, MissionCourse, MissionPart, MissionPlace, MissionRun, Signal } from '../api';
import { clamp, lerp, quat, v3, type Quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import type { LightDesc } from '../../render/lights';
import type { Renderer } from '../../render/renderer';
import type { Missions } from './index';
import { Actor, type ActorOptions } from './parts_cars';
import type { People } from '../../people';
import { model, person, quiet, street, typeOf, type Frame, type Owner } from './parts_world';
import { MissionFail } from './run';
import { seeded } from './run_math';
import { flat, Path, type Plan } from './run_route';

const painter = (m: Owner): Renderer | null => (m.ctx.r.instances ? m.ctx.r : null);

// ---------------------------------------------------------------- camera
export interface Eye {
  pos: Vec3;
  target: Vec3;
  /** vertical degrees */
  fov?: number;
}

export interface Take {
  /** seconds */
  t: number;
  from: Eye;
  to?: Eye;
  /** positions in the car's frame */
  local?: boolean;
  /** goes on from the take before, no cut */
  on?: boolean;
}

/** Takes with real cuts between them; within a take the camera moves in a straight line, as on a dolly. */
export function shots(m: MissionRun, takes: Take[], first = false): CameraKey[] {
  const keys: CameraKey[] = [],
    cuts: number[] = first ? [0] : [];
  let t = 0,
    now = 0;
  for (const k of takes) {
    if (t && !k.on) cuts.push(t);
    for (const [at, e] of [
      [t, k.from],
      [t + k.t, k.to ?? k.from],
    ] as const)
      keys.push({ t: at, pos: e.pos, target: e.target, fov: e.fov, local: k.local, ease: 'linear' });
    t += k.t;
  }
  // two keys at the same second are a cut for the path, but the renderer has to hear about it: nothing of the old
  // picture may stay in the new one
  const cam = m.ctx.r.camera,
    off = m.onUpdate(dt => {
      now += dt;
      if (cam && cuts.some(c => now > c - 0.02 && now < c + 0.06)) cam.cut = true;
      if (now > t) off();
    });
  return keys;
}

/** The next takes while people go on talking; the last one holds until the results. */
export function film(m: MissionRun, takes: Take[]) {
  const z = takes[takes.length - 1];
  m.ctx.camera.script(shots(m, [...takes, { t: 60, from: z.to ?? z.from, local: z.local, on: true }], true));
}

/** Something tall on the car hides the road from behind: both outside views go up by so many metres and look further
 *  ahead, until the mission ends. */
export function raise(m: Owner, up: number) {
  if (!painter(m)) return;
  let off = () => {},
    over = false;
  m.cleanup(() => {
    over = true;
    off();
  });
  void import('../../camera').then(({ RIGS }) => {
    if (over) return;
    const was = { ...RIGS };
    off = () => void Object.assign(RIGS, was);
    for (const k of ['chase', 'chaseFar'] as const) {
      const g = was[k];
      RIGS[k] = { ...g, height: [g.height[0] + up, g.height[1] + up], aim: [g.aim[0] + 6 * up, g.aim[1] + 4 * up] };
    }
  });
}

/** The bad end, shown before it is said: the car stops, the camera looks, then the mission is over. */
export function mishap(
  m: MissionRun,
  takes: Take[],
  seconds: number,
  reason: string,
  each?: (t: number, dt: number) => void,
) {
  m.clock.running = false;
  (m.ctx.missions as Missions).hold = 'stop';
  m.objective('');
  m.hint(null);
  film(m, takes);
  let t = 0;
  m.onUpdate(dt => {
    t += dt;
    each?.(t, dt);
    if (t > seconds) m.fail(reason);
  });
}

// ---------------------------------------------------------------- places on a street
/** A route with the street at its start, at its end and at any metre in between, each seen the way the car drives
 *  there */
export const along = (m: MissionRun, id: string) => {
  const way = m.course(id),
    at = (s: number) => {
      const p = way.at(s);
      return street(m, p.pos, p.yaw);
    };
  return { way, at, start: at(0), end: at(way.length) };
};

/** on the right sidewalk: metres behind the curb, metres ahead */
export const side = (f: Frame, back: number, ahead: number) => f.put(f.width / 2 + back, ahead);

/** heading of somebody there who looks at the street, and of a sign there that is read from it */
export const facing = (f: Frame) => f.yaw + Math.PI / 2,
  reads = (f: Frame) => f.yaw - Math.PI / 2;

/** A point beside a street: metres to the right of its middle, metres ahead, metres above the ground */
export const above = (f: Frame, right: number, ahead: number, up: number): Vec3 => {
  const p = f.put(right, ahead);
  return [p[0], p[1] + up, p[2]];
};

/** A point of the car: metres to the right, up from the road and back from its middle */
export const onCar = (m: Owner, right: number, up: number, back: number): Vec3 => {
  const p = m.ctx.player;
  return v3.add(p.pos, quat.rot(p.quat, [right, up, back]));
};

/** A checkpoint on the far side of a corner. In the crossing itself the line on the map would end, and nobody could
 *  tell which way to turn. */
export const beyond = (way: MissionCourse, corner: string, d = 45): Vec3 => way.at(way.near(corner) + d).pos;

/** Drives through the corners `via` to a point so many metres before the end of the way and stops there. A point alone
 *  does not say on which side of the street it lies: the last crossing before it is added as a corner, and then the
 *  planner comes from the right direction. */
export function stopAt(m: MissionRun, way: MissionCourse, back: number, via: MissionPlace[], arriving: string) {
  const end = way.length - back,
    X = m.ctx.city.nodes.filter(n => n.edges.length > 2);
  let last: Vec3 | null = null;
  for (let s = end - 15; s > 0 && !last; s -= 6) {
    const p = way.at(s).pos,
      n = X.find(n => flat(n.pos, p) < 13);
    if (n) last = [...n.pos];
  }
  return m.drive(way.at(end).pos, { via: last ? [...via, last] : via, stop: true, arriving });
}

const turn = (x: number, cycle: number) => ((x % cycle) + cycle) % cycle;

/** The lights of a planned drive in driving order: the metres that are still to go at the stop line, and the group that
 *  counts for the lane that is driven there */
function lights(m: MissionRun, plan: Plan) {
  const { city, missions } = m.ctx,
    path = new Path((missions as Missions).streets.lanePath(plan)),
    out: { s: Signal; g: Signal['groups'][number]; togo: number }[] = [];
  for (let s = 0; s < path.length; s += 9) {
    const p = path.at(s),
      h = city.nearestLane(p[0], p[2], p[1], path.yaw(s), 4),
      l = h?.lane;
    if (!h || !l || l.signal < 0 || l.stop < 0) continue;
    const e = {
        s: city.signals[l.signal],
        g: city.signals[l.signal].groups[l.group],
        togo: path.length - s - (l.length - h.s - l.stop),
      },
      z = out[out.length - 1];
    if (z?.s === e.s && z.togo - e.togo < 60) out.pop();
    if (e.g) out.push(e);
  } // the last lane before the crossing is the one that turns
  return out;
}

/** A street that flows, because a deadline and a queue at a red light do not go together: part of the usual traffic,
 *  and the lights on the way have been green for a moment when the car gets there. Nothing jumps: the clock of a
 *  crossing up to 600 m ahead runs a little faster or slower until it fits. */
export function wave(m: MissionRun, share = 0.5) {
  quiet(m, share);
  const { ctx } = m,
    all = ctx.city.signals,
    was = all.map(s => s.offset);
  let plan: Plan | null = null,
    way: ReturnType<typeof lights> = [];
  m.cleanup(() =>
    all.forEach((s, i) => {
      s.offset = was[i];
    }),
  );
  m.onUpdate(dt => {
    const gps = (ctx.missions as Missions).gps,
      v = clamp(Math.abs(ctx.player.speed), 9, 16),
      done = new Set<Signal>();
    if (!gps.plan) return;
    if (plan !== gps.plan) way = lights(m, (plan = gps.plan));
    for (const { s, g, togo } of way) {
      const d = gps.left - togo;
      if (d < 1 || d > 600 || done.has(s)) continue;
      done.add(s);
      const len = turn(g.green[1] - g.green[0], s.cycle),
        lo = Math.min(8, len * 0.4),
        hi = Math.max(lo, len - 4),
        on = turn(ctx.time + d / v - s.offset - g.green[0], s.cycle);
      if (on >= lo && on <= hi) continue;
      const sooner = turn(lo - on, s.cycle),
        later = turn(on - hi, s.cycle),
        most = dt * (d < 60 ? 0.5 : 0.8);
      s.offset += sooner < later ? -Math.min(sooner, most) : Math.min(later, most);
    }
  });
}

/** A streetcar of ours keeps its timetable whoever stands on the rails, so nobody does: they are empty 60 m ahead of
 *  it, only near the car as late as possible, because there somebody could see it. */
export function clearway(m: Owner, a: Actor) {
  let t = 0;
  m.onUpdate(dt => {
    if ((t -= dt) > 0) return;
    t = 0.4;
    const f = quat.rot(quat.fromYaw(a.yaw), [0, 0, -1]);
    for (let d = 3; d < 60; d += 3) {
      const p = v3.mad(a.pos, f, a.length / 2 + d);
      if (d < 10 || flat(p, m.ctx.player.pos) > 60) m.ctx.traffic.clearAround(p, 0.8);
    }
  });
}

/** Nobody but us: streetcars and buses run whatever the density is, and here they would stand in the picture. */
export function closed(m: Owner) {
  let t = 0;
  quiet(m, 0);
  m.onUpdate(dt => {
    if ((t -= dt) < 0) {
      t = 0.4;
      m.ctx.traffic.clearAround(m.ctx.player.pos, 450);
    }
  });
}

/** Waits until the car has stood beside somebody for so long: something is handed through the window. */
export async function handover(m: MissionRun, pos: Vec3, seconds: number) {
  const p = m.ctx.player;
  let t = 0;
  const off = m.onUpdate(dt => {
    t = Math.abs(p.speed) < 0.6 && v3.dist(p.pos, pos) < 16 ? t + dt : 0;
  });
  m.advice.wait = true;
  await m.until(() => t > seconds);
  m.advice.wait = false;
  off();
}

// ---------------------------------------------------------------- scenes
/** Lets something run beside the script. The end of the mission ends it quietly; any other mistake is reported and
 *  holds up nothing else. */
export const aside = (p: Promise<unknown>) =>
  void p.catch(e => {
    if (!(e instanceof MissionFail)) console.error('[scene]', e);
  });

/** Calls `f` every frame until it says that it is done. */
export function act(m: MissionRun, f: (dt: number) => boolean): Promise<void> {
  let done = false;
  const off = m.onUpdate(dt => {
    if (!done && f(dt)) {
      done = true;
      off();
    }
  });
  return m.until(() => done);
}

export interface Closing {
  /** a pause */
  wait(seconds: number): Promise<void>;
  /** wait for something, or go on when the player is in a hurry */
  until(f: () => boolean): Promise<void>;
  /** wait until somebody says what starts like this: the cut belongs to the line, however long the talk before it
   *  was */
  line(start: string): Promise<void>;
  /** the player has pressed the key that ends the talk: everything else should end too */
  skip: boolean;
}

/** The time after the finish. The confirm key ends the talk by itself; this makes it end the pauses as well. */
export function closing(m: MissionRun): Closing {
  const T = (m.ctx.missions as Missions).talk,
    C: Closing = {
      skip: false,
      wait(s) {
        const end = m.ctx.time + s;
        return m.until(() => C.skip || m.ctx.time >= end);
      },
      until: f => m.until(() => C.skip || f()),
      line: s => C.until(() => !T.busy || T.said[T.said.length - 1]?.[1].startsWith(s)),
    };
  m.onUpdate(() => {
    if (m.ctx.input.pressed('confirm')) C.skip = true;
  });
  return C;
}

/** A run within the run: whatever is made with `on` goes when `strike` is called, at the latest with the mission. For
 *  sets that change between two stages. */
export function nest(m: MissionRun): { on: MissionRun; strike(): void } {
  let parts: MissionPart[] = [],
    offs: (() => void)[] = [];
  const use = <T extends MissionPart>(p: T): T => {
      parts.push(p);
      return p;
    },
    strike = () => {
      const a = parts,
        b = offs;
      parts = [];
      offs = [];
      for (const p of a.reverse()) p.dispose?.();
      for (const f of b.reverse()) f();
    };
  const on: MissionRun = Object.assign(Object.create(m) as MissionRun, {
    use,
    cleanup(f: () => void) {
      offs.push(f);
    },
    onUpdate(f: (dt: number) => void) {
      const p = use<MissionPart>({ update: f });
      return () => {
        p.update = undefined;
      };
    },
  });
  m.use({
    update(dt) {
      for (const p of [...parts]) p.update?.(dt);
    },
    save: () => parts.map(p => p.save?.()),
    load: (s: unknown[]) =>
      parts.forEach((p, i) => {
        if (s[i] !== undefined) p.load?.(s[i]);
      }),
    dispose: strike,
  });
  return { on, strike };
}

/** A place with people and things that outlive the stages: built once its streets are loaded (before that the ground
 *  there is only a coarse grid), gone when the mission ends. `now`: at once, because the intro looks at it. Otherwise
 *  as soon as the car is 330 m away. */
export function scene<T>(m: MissionRun, at: Vec3, build: (s: MissionRun) => T, now = false): { value: T | null } {
  const N = nest(m),
    S: { value: T | null } = { value: null };
  let asked = false,
    over = false;
  m.use({
    update() {
      if (!asked && (now || flat(m.ctx.player.pos, at) < 330)) {
        asked = true;
        aside(
          m.ctx.city.prefetch(at).then(() => {
            if (!over) S.value = build(N.on);
          }),
        );
      }
    },
    dispose() {
      over = true;
    },
  });
  return S;
}

/** Somebody who waits with their eyes on a phone. The people module can do that, but its spawn() has no word for it. */
export function reader(
  m: Owner,
  pos: Vec3,
  yaw: number,
  style: 'night' | 'office' | 'campus' | 'home',
  seed: number,
  body: 0 | 1 = 1,
): number {
  const P = m.ctx.people as Partial<People> & Owner['ctx']['people'],
    p = P.make?.(pos[0], m.ctx.city.ground(pos[0], pos[2], pos[1]).y, pos[2], yaw, style, seed, {
      body,
      right: 'phone',
    });
  if (!p) return person(m, pos, yaw);
  p.fixed = true;
  p.stance = 'phone';
  m.cleanup(() => P.remove?.(p));
  return p.id;
}

/** Somebody we put there is somewhere else at once, sitting or standing: only for the moment of a cut. */
export function seat(m: Owner, id: number, pos: Vec3, yaw: number, sits = true) {
  const f = (m.ctx.people as { sim?: { all: { id: number }[] } }).sim?.all.find(p => p.id === id);
  if (f)
    Object.assign(f, {
      x: pos[0],
      z: pos[2],
      gx: pos[0],
      gz: pos[2],
      yaw,
      gyaw: yaw,
      seat: sits ? 1 : 0,
      stance: sits ? 'sit' : 'idle',
    });
}

// ---------------------------------------------------------------- a circle on the minimap
/** The HUD has no word for circles, so this one is drawn into the minimap's canvas between its streets and its
 *  symbols. */
export function circle(m: Owner, at: Vec3, radius: number) {
  const g =
    typeof document === 'undefined' ? null : document.querySelector<HTMLCanvasElement>('canvas.plan')?.getContext('2d');
  if (!g) return;
  type Pen = { setTransform?(...a: number[]): void; fillRect?(...a: number[]): void };
  const pen = g as unknown as Pen,
    set = pen.setTransform!,
    fill = pen.fillRect!;
  let turned = false,
    world = false;
  // the map turns the canvas into the world and paints the land as one big square; when it turns back, the world is
  // still set and the streets are done
  pen.fillRect = (...a) => {
    if (turned && a[2] === a[3] && a[2] > 60) world = true;
    fill.apply(g, a);
  };
  pen.setTransform = (...a) => {
    turned = a[0] !== 1 || a[1] !== 0;
    if (!turned && world) {
      world = false;
      const t = g.getTransform(),
        px = devicePixelRatio / Math.hypot(t.a, t.b);
      g.beginPath();
      g.arc(at[0], at[2], radius + 6000, 0, 7);
      g.arc(at[0], at[2], radius, 0, 7, true);
      g.fillStyle = 'rgba(120,20,16,.34)';
      g.fill();
      for (const [w, c] of [
        [6, '#0d0d0e'],
        [3, '#ff8a3c'],
      ] as const) {
        g.beginPath();
        g.arc(at[0], at[2], radius, 0, 7);
        g.lineWidth = w * px;
        g.strokeStyle = c;
        g.stroke();
      }
    }
    set.apply(g, a);
  };
  m.cleanup(() => {
    delete pen.setTransform;
    delete pen.fillRect;
  });
}

// ---------------------------------------------------------------- shapes
/** 0xRRGGBB to a vertex colour; `shade` is baked occlusion */
export const rgb = (hex: number, shade = 1) =>
  (((hex & 255) << 16) | (hex & 0xff00) | (hex >> 16) | (Math.round(clamp(shade) * 255) << 24)) >>> 0;

export interface Skin {
  mat: number;
  color: number | ((u: number, v: number) => number);
  /** pattern coordinates in metres, default: the real size */
  uv?: (u: number, v: number) => [number, number];
}

/** A surface from a function of u and v (0..1) with normals from differences. It faces the side from which u runs to
 *  the right and v upwards. */
export function patch(b: MeshBuilder, nu: number, nv: number, f: (u: number, v: number) => Vec3, o: Skin) {
  const e = 1e-3,
    len = (g: (t: number) => Vec3) => {
      let L = 0,
        p = g(0);
      for (let i = 1; i <= 8; i++) {
        const q = g(i / 8);
        L += v3.dist(p, q);
        p = q;
      }
      return L;
    },
    U = len(t => f(t, 0.5)),
    V = len(t => f(0.5, t)),
    first = b.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        v = j / nv,
        x = clamp(u, e, 1 - e),
        y = clamp(v, e, 1 - e),
        du = v3.sub(f(x + e, y), f(x - e, y)),
        dv = v3.sub(f(x, y + e), f(x, y - e));
      b.vert(
        f(u, v),
        v3.norm(v3.cross(du, dv)),
        o.uv?.(u, v) ?? [u * U, (1 - v) * V],
        o.mat,
        typeof o.color === 'number' ? o.color : o.color(u, v),
        v3.norm(du),
      );
    }
  const w = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = first + j * w + i;
      b.quad(k, k + 1, k + 1 + w, k + w);
    }
}

/** cloth and paper: a surface that is seen from both sides */
export const sheet = (b: MeshBuilder, nu: number, nv: number, f: (u: number, v: number) => Vec3, o: Skin) => {
  patch(b, nu, nv, f, o);
  patch(b, nu, nv, (u, v) => f(1 - u, v), o);
};

/** Catmull-Rom through rows of numbers */
export const spline = (P: readonly number[][], t: number): number[] => {
  const n = P.length - 1,
    x = clamp(t) * n,
    i = Math.min(n - 1, Math.floor(x)),
    f = x - i,
    a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(n, i + 2)];
  return b.map(
    (_, k) =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * f +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f),
  );
};

export interface TubeOptions extends Skin {
  /** around */
  seg?: number;
  /** along */
  steps?: number;
  /** height over width of the section */
  flat?: number;
  /** direction that counts as up around the tube; must not run along it */
  hint?: Vec3;
  /** added to every radius: a coat of fur */
  coat?: number;
}

/** A round thing along a curve, P = [x, y, z, radius]. It closes where the radius goes to zero. u = 0 is on top. */
export function tube(b: MeshBuilder, P: readonly number[][], o: TubeOptions) {
  const hint = o.hint ?? [0, 1, 0],
    flat = o.flat ?? 1;
  patch(
    b,
    o.seg ?? 12,
    o.steps ?? P.length * 3,
    (u, v) => {
      const c = spline(P, v),
        p = spline(P, v - 0.004),
        q = spline(P, v + 0.004),
        z = v3.norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]),
        x = v3.norm(v3.cross(hint, z)),
        y = v3.cross(z, x),
        a = u * 2 * Math.PI,
        r = Math.max(0, c[3]) + (o.coat ?? 0),
        s = Math.sin(a) * r,
        k = Math.cos(a) * r * flat;
      return [c[0] - x[0] * s + y[0] * k, c[1] - x[1] * s + y[1] * k, c[2] - x[2] * s + y[2] * k];
    },
    o,
  );
}

/** A round thing around an upright axis: rows of [height, radius] from the bottom up, with an edge at every row. */
export function lathe(b: MeshBuilder, at: Vec3, P: readonly (readonly [number, number])[], o: Skin & { seg?: number }) {
  for (let i = 0; i + 1 < P.length; i++) {
    const [y0, r0] = P[i],
      [y1, r1] = P[i + 1];
    patch(
      b,
      o.seg ?? 24,
      1,
      (u, v) => {
        const a = -u * 2 * Math.PI,
          r = lerp(r0, r1, v);
        return [at[0] + Math.cos(a) * r, at[1] + lerp(y0, y1, v), at[2] + Math.sin(a) * r];
      },
      o,
    );
  }
}

/** A cushion: a box with round edges (`r`) whose faces bulge by `puff`. */
export function pillow(b: MeshBuilder, c: Vec3, h: Vec3, r: number, puff: number, o: Skin & { n?: number; q?: Quat }) {
  const n = o.n ?? 6,
    F: [Vec3, Vec3, Vec3][] = [
      [
        [1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ],
      [
        [-1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, -1],
      ],
      [
        [0, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
      ],
      [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, -1],
        [-1, 0, 0],
        [0, 1, 0],
      ],
    ],
    q = o.q;
  // steps along one side: two through each round edge, the rest across the face
  const at = (t: number, H: number) => {
    const k = t * (n + 4),
      I = H - r;
    return k < 2
      ? -I - r * Math.tan((2 - k) * (Math.PI / 8))
      : k > n + 2
        ? I + r * Math.tan((k - n - 2) * (Math.PI / 8))
        : lerp(-I, I, (k - 2) / n);
  };
  for (const [N, T, B] of F) {
    const pick = (v: Vec3) => Math.abs(v[0]) * h[0] + Math.abs(v[1]) * h[1] + Math.abs(v[2]) * h[2],
      hn = pick(N),
      ht = pick(T),
      hb = pick(B);
    patch(
      b,
      n + 4,
      n + 4,
      (u, v) => {
        const x = at(u, ht),
          y = at(v, hb),
          ix = clamp(x, r - ht, ht - r),
          iy = clamp(y, r - hb, hb - r),
          d = v3.norm([x - ix, y - iy, r]),
          X = ix + d[0] * r,
          Y = iy + d[1] * r,
          Z = hn - r + d[2] * r + Math.max(0, puff * (1 - (x / ht) ** 2) * (1 - (y / hb) ** 2));
        const p: Vec3 = [
          N[0] * Z + T[0] * X + B[0] * Y,
          N[1] * Z + T[1] * X + B[1] * Y,
          N[2] * Z + T[2] * X + B[2] * Y,
        ];
        return v3.add(c, q ? quat.rot(q, p) : p);
      },
      o,
    );
  }
}

/** rotation that takes +Y to `y0` and +Z as close to `z0` as possible */
export function frameOf(y0: Vec3, z0: Vec3): Quat {
  const y = v3.norm(y0),
    x = v3.norm(v3.cross(y, z0)),
    z = v3.cross(x, y),
    t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (x[1] + y[0]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(x[1] + y[0]) / s, s / 4, (y[2] + z[1]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (y[2] + z[1]) / s, s / 4, (x[1] - y[0]) / s];
}

// ---------------------------------------------------------------- stuff: one surface for everything made by hand
const KIND = { plain: 0, cloth: 1, leather: 2, floral: 3, glow: 4, jar: 5, bamboo: 6, paper: 7, strap: 8 } as const;

/** Material word for `mission_stuff`: roughness, and `extra` = metal (plain), sheen (cloth, floral) or light in units
 *  of 4000 cd/m2 (glow) */
export const of = (kind: keyof typeof KIND, rough = 0.6, extra = 0) =>
  (KIND[kind] | (Math.round(clamp(rough) * 255) << 8) | (Math.round(clamp(extra) * 255) << 16)) >>> 0;

const known = new WeakSet<Renderer>();

function surfaces(r: Renderer) {
  if (known.has(r)) return;
  known.add(r);
  const base = { code: '/src/game/missions/parts_b.surface.wgsl', vertex: 'mesh' as const, instanced: true };
  r.surfaces.register({
    ...base,
    name: 'mission_stuff',
    passes: ['gbuffer', 'shadow', 'cube'],
    defines: { FUR: false, PLUME: false },
  });
  r.surfaces.register({
    ...base,
    name: 'mission_fur',
    passes: ['gbuffer', 'shadow'],
    alphaTest: true,
    defines: { FUR: true, PLUME: false },
  });
  r.surfaces.register({
    ...base,
    name: 'mission_plume',
    passes: ['gbuffer', 'shadow'],
    alphaTest: true,
    cull: 'none',
    defines: { FUR: false, PLUME: true },
  });
}

type Build = (b: MeshBuilder) => void;

/** Hand-made things that stand on the street. `body` = half size of a box nobody drives through. */
export function things(
  m: Owner,
  name: string,
  build: Build,
  at: { pos: Vec3; yaw?: number; size?: number; color?: number }[],
  body?: Vec3,
) {
  const r = painter(m);
  if (r) surfaces(r);
  return model(m, name, build, at, { surface: 'mission_stuff', body });
}

export interface Copies {
  put(
    i: number,
    pos: Vec3,
    q: Quat,
    size?: number | Vec3,
    o?: { hidden?: boolean; tint?: number; seed?: number },
  ): void;
  hide(i: number, hidden?: boolean): void;
  remove(): void;
}

/** `n` copies of one shape that move, all hidden until they are put somewhere. */
export function copies(
  m: Owner,
  name: string,
  n: number,
  build: Build,
  surface: 'mission_stuff' | 'mission_fur' | 'mission_plume' = 'mission_stuff',
): Copies {
  const r = painter(m);
  if (!r) return { put() {}, hide() {}, remove() {} };
  surfaces(r);
  const I = r.instances,
    block = I.addBlock(typeOf(r, name, build, surface), n, true),
    shown = new Set<number>();
  let gone = false;
  for (let i = 0; i < n; i++) I.hide(block, i, true);
  const C: Copies = {
    put(i, pos, q, size = 1, o) {
      if (gone) return;
      I.set(block, i, pos, q, size, o?.tint ?? 0xffffffff, o?.seed ?? i, o?.hidden);
      if (o?.hidden) shown.delete(i);
      else if (!shown.has(i)) {
        shown.add(i);
        I.resetMotion(block);
      }
    },
    hide(i, hidden = true) {
      if (gone) return;
      I.hide(block, i, hidden);
      if (hidden) shown.delete(i);
    },
    remove() {
      if (!gone) {
        gone = true;
        I.removeBlock(block);
      }
    },
  };
  m.cleanup(C.remove);
  return C;
}

/** A lamp of the scene, on as long as the scene is. Intensity in candela. */
export function lamp(m: Owner, pos: Vec3, intensity: number, color: Vec3 = [1, 0.72, 0.42], radius = 9): LightDesc {
  const d: LightDesc = { type: 'point', pos, color, intensity, radius },
    r = painter(m);
  if (r) {
    r.lights.dynamic.add(d);
    m.cleanup(() => r.lights.dynamic.delete(d));
  }
  return d;
}

// ---------------------------------------------------------------- vehicles at the curb
/** A vehicle nobody sits in, with hazard lights if you like. When it is hit it stays where it was pushed. */
export function parked(m: Owner, o: ActorOptions & { pos: Vec3; yaw: number; hazards?: boolean }): Actor {
  const a = new Actor(m.ctx, o);
  let { pos, yaw } = o,
    moved = false;
  // no foot on the brake, no lights
  Object.defineProperties(a.state, { brake: { get: () => false, set() {} }, head: { get: () => 0, set() {} } });
  if (o.hazards) a.state.indicator = 2;
  const step = (dt: number) => {
    if (a.tumble(dt)) {
      moved = true;
      return;
    }
    if (moved) {
      moved = false;
      pos = [...a.pos];
      yaw = a.yaw;
    }
    a.place(pos, yaw, 0, dt);
  };
  step(1e-3);
  m.use({ update: step, dispose: () => a.remove() });
  return a;
}

// ---------------------------------------------------------------- streetcar tracks across the way
const CELL = 24,
  cell = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

/** Signals 'track' { kmh } when the nose goes over streetcar rails that lie across the way; rails that run along with
 *  the street do not count. `ahead`: metres to the next ones on the planned way, 1e9 when none are in sight. */
export function rails(m: MissionRun): { ahead: number } {
  const { ctx } = m,
    S: number[] = [],
    cells = new Map<number, number[]>(),
    R = { ahead: 1e9 };
  let last: Vec3 | null = null,
    cool = 0,
    scan = 0;
  for (const l of ctx.city.lanes)
    if (l.kind === 'streetcar' || l.kind === 'mixed')
      for (let i = 0, a = l.pts; i + 5 < a.length; i += 3) {
        const n = S.length / 4,
          q = Math.max(1, Math.ceil(Math.hypot(a[i + 3] - a[i], a[i + 5] - a[i + 2]) / 8));
        S.push(a[i], a[i + 2], a[i + 3], a[i + 5]);
        for (let k = 0; k <= q; k++) {
          const c = cell(lerp(a[i], a[i + 3], k / q), lerp(a[i + 2], a[i + 5], k / q)),
            h = cells.get(c);
          if (!h) cells.set(c, [n]);
          else if (h[h.length - 1] !== n) h.push(n);
        }
      }
  /** does the step from p to q go over a track, at more than 27 degrees to it */
  const over = (px: number, pz: number, qx: number, qz: number) => {
    const dx = qx - px,
      dz = qz - pz,
      d = Math.hypot(dx, dz);
    if (d < 1e-4) return false;
    for (const n of cells.get(cell(qx, qz)) ?? []) {
      const k = n * 4,
        ex = S[k + 2] - S[k],
        ez = S[k + 3] - S[k + 1],
        c = dx * ez - dz * ex;
      if (Math.abs(c) < 0.45 * d * Math.hypot(ex, ez)) continue;
      const wx = S[k] - px,
        wz = S[k + 1] - pz,
        t = (wx * ez - wz * ex) / c,
        u = (wx * dz - wz * dx) / c;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
    }
    return false;
  };
  m.onUpdate(dt => {
    const p = ctx.player,
      x = p.pos[0] - Math.sin(p.yaw) * 1.6,
      z = p.pos[2] - Math.cos(p.yaw) * 1.6,
      near = last && Math.hypot(last[0] - x, last[2] - z) < 8;
    cool -= dt;
    if (near && cool <= 0 && over(last![0], last![2], x, z)) {
      cool = 1.4;
      m.signal('track', { kmh: Math.abs(p.speed) * 3.6 });
    }
    last = [x, 0, z];
    if ((scan -= dt) > 0) return;
    scan = 0.1;
    const g = (ctx.missions as Missions).gps,
      path = g?.path;
    R.ahead = 1e9;
    if (!path) return;
    let a = path.at(g.along);
    for (let d = 1.5; d < 60; d += 1.5) {
      const b = path.at(g.along + d);
      if (over(a[0], a[2], b[0], b[2])) {
        R.ahead = Math.max(0, d - 2.5);
        break;
      }
      a = b;
    }
  });
  return R;
}

// ---------------------------------------------------------------- a raccoon that does what the script says
export interface Pose {
  /** phase of the steps, radians */
  step: number;
  /** 0 stands .. 1 trots */
  stride: number;
  /** 0 on all fours .. 1 upright */
  rear: number;
  /** head to the left, up (radians) */
  look: number;
  nod: number;
  /** hands forward and up 0..1 */
  reach: number;
  /** hands at work 0..1 */
  busy: number;
  /** tail raised 0..1 */
  tail: number;
}

const REST: Pose = { step: 0, stride: 0, rear: 0, look: 0, nod: 0, reach: 0, busy: 0, tail: 0 },
  BONE = { body: 0, head: 1, tail: 2, armL: 3, armR: 4, legL: 5, legR: 6 },
  EYE = 256,
  BARE = 512;

const byte = (v: number, lo: number, hi: number) => Math.round(clamp((v - lo) / (hi - lo)) * 255),
  turns = (a: number) => Math.floor((a / (2 * Math.PI) - Math.floor(a / (2 * Math.PI))) * 256) & 255;

/** A pose in the two spare words of an instance; parts_b.surface.wgsl takes them apart again. */
const words = (p: Pose) => ({
  tint:
    (turns(p.step) | (byte(p.stride, 0, 1) << 8) | (byte(p.rear, 0, 1) << 16) | (byte(p.look, -1.6, 1.6) << 24)) >>> 0,
  seed:
    (byte(p.nod, -1.2, 1.2) | (byte(p.reach, 0, 1) << 8) | (byte(p.busy, 0, 1) << 16) | (byte(p.tail, 0, 1) << 24)) >>>
    0,
});

const GREY = 0x77706a,
  DARK = 0x3a3431,
  PALE = 0xc2baaf,
  BLACK = 0x15120f,
  BUFF = 0xa3968a;

/** Fur in `shells` layers: the layer's height (0..1) is the alpha of the vertex colour, the shader cuts the hairs out.
 *  Faces -Z, stands on y = 0, 0.85 m from nose to tail. */
function raccoon(b: MeshBuilder, shells: number, seg: number, only?: 'tail' | 'arm') {
  const mix = (a: number, c: number, t: number) => {
      const k = clamp(t),
        f = (s: number) => Math.round(lerp((a >> s) & 255, (c >> s) & 255, k));
      return (f(16) << 16) | (f(8) << 8) | f(0);
    },
    back = (u: number) => 0.5 + 0.5 * Math.cos(u * 2 * Math.PI); // 1 along the spine, 0 along the belly
  for (let s = 0; s < shells; s++) {
    const h = shells > 1 ? s / (shells - 1) : 0,
      fur = (
        bone: number,
        P: number[][],
        len: number,
        color: (u: number, v: number) => number,
        o: Partial<TubeOptions> = {},
      ) => tube(b, P, { seg, coat: len * h, ...o, mat: bone, color: (u, v) => rgb(color(u, v), h) });
    if (!only) {
      fur(
        BONE.body,
        [
          [0, 0.17, 0.27, 0],
          [0, 0.185, 0.255, 0.05],
          [0, 0.2, 0.2, 0.098],
          [0, 0.222, 0.1, 0.125],
          [0, 0.222, 0, 0.12],
          [0, 0.215, -0.09, 0.1],
          [0, 0.222, -0.16, 0.078],
          [0, 0.234, -0.21, 0.06],
          [0, 0.24, -0.244, 0.043],
          [0, 0.243, -0.262, 0],
        ],
        0.026,
        (u, v) => mix(mix(BUFF, GREY, back(u) * 1.6), DARK, (back(u) - 0.72) * 1.5 * (1 - Math.abs(v - 0.5))),
        { steps: 26, flat: 1.04 },
      );
      // the head: broad pale cheeks, a short pointed snout, the mask from cheek to cheek and a dark stripe down the
      // forehead
      fur(
        BONE.head,
        [
          [0, 0.24, -0.17, 0.035],
          [0, 0.262, -0.195, 0.066],
          [0, 0.27, -0.228, 0.079],
          [0, 0.264, -0.262, 0.07],
          [0, 0.25, -0.29, 0.045],
          [0, 0.241, -0.318, 0.029],
          [0, 0.239, -0.338, 0.021],
          [0, 0.241, -0.348, 0],
        ],
        0.012,
        (u, v) => {
          const top = back(u),
            side = Math.abs(Math.sin(u * 2 * Math.PI));
          return v > 0.93
            ? BLACK
            : v > 0.76
              ? top > 0.86
                ? DARK
                : PALE
              : v > 0.55
                ? top > 0.2
                  ? BLACK
                  : PALE
                : v > 0.44
                  ? top > 0.93
                    ? BLACK
                    : side > 0.4 || top > 0.4
                      ? PALE
                      : BUFF
                  : mix(GREY, DARK, top * 0.5);
        },
        { steps: 30, flat: 0.86 },
      );
      for (const k of [-1, 1]) {
        fur(
          BONE.head,
          [
            [k * 0.05, 0.31, -0.2, 0.026],
            [k * 0.06, 0.336, -0.203, 0.024],
            [k * 0.067, 0.358, -0.206, 0.012],
            [k * 0.069, 0.366, -0.206, 0],
          ],
          0.006,
          (_, v) => (v > 0.62 ? PALE : DARK),
          { seg: 9, steps: 7, flat: 0.45, hint: [0, 0, 1] },
        );
        fur(
          k < 0 ? BONE.legL : BONE.legR,
          [
            [k * 0.05, 0.2, 0.15, 0.06],
            [k * 0.068, 0.15, 0.14, 0.062],
            [k * 0.074, 0.09, 0.165, 0.036],
            [k * 0.07, 0.045, 0.19, 0.02],
            [k * 0.068, 0.014, 0.175, 0.016],
            [k * 0.07, 0.01, 0.13, 0.017],
            [k * 0.071, 0.008, 0.095, 0.008],
            [k * 0.071, 0.008, 0.088, 0],
          ],
          0.013,
          (_, v) => mix(GREY, BLACK, (v - 0.42) * 4),
          { seg: seg >> 1, steps: 16, hint: [1, 0, 0] },
        );
        if (!s)
          pillow(b, [k * 0.033, 0.283, -0.288], [0.0085, 0.0085, 0.0085], 0.0084, 0, {
            mat: BONE.head | EYE,
            color: rgb(0x060505, 0),
            n: 2,
          });
      }
      if (!s)
        pillow(b, [0, 0.2445, -0.346], [0.011, 0.008, 0.009], 0.0078, 0, {
          mat: BONE.head | BARE,
          color: rgb(0x0a0909, 0),
          n: 2,
        });
    }
    if (only !== 'tail')
      for (const k of only ? [1] : [-1, 1]) {
        // slim arms, black hands with five fingers
        const bone = k < 0 ? BONE.armL : BONE.armR;
        fur(
          bone,
          [
            [k * 0.05, 0.225, -0.115, 0.034],
            [k * 0.058, 0.17, -0.115, 0.035],
            [k * 0.06, 0.1, -0.11, 0.024],
            [k * 0.058, 0.04, -0.115, 0.017],
            [k * 0.058, 0.016, -0.128, 0.015],
            [k * 0.058, 0.01, -0.15, 0.011],
          ],
          0.012,
          (_, v) => mix(GREY, BLACK, (v - 0.3) * 3),
          { seg: seg >> 1, steps: 12, hint: [1, 0, 0] },
        );
        if (!s)
          for (let i = -2; i <= 2; i++)
            tube(
              b,
              [
                [k * 0.058 + i * 0.005, 0.01, -0.148, 0.0048],
                [k * 0.058 + i * 0.0095, 0.011, -0.166, 0.0045],
                [k * 0.058 + i * 0.0125, 0.006, -0.184 + Math.abs(i) * 0.004, 0.0032],
                [k * 0.058 + i * 0.013, 0.003, -0.19 + Math.abs(i) * 0.004, 0],
              ],
              { mat: bone | BARE, color: rgb(0x14110f, 0), seg: 5, steps: 5 },
            );
      }
    if (only !== 'arm') {
      const T: number[][] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        T.push([
          0,
          0.2 - 0.12 * t + 0.05 * t * t,
          0.24 + 0.27 * t,
          i === 10 ? 0 : 0.022 + 0.017 * Math.sin(Math.min(1, t * 1.2 + 0.05) * Math.PI),
        ]);
      }
      fur(BONE.tail, T, 0.026, (_, v) => ((v * 6.5) % 1 > 0.52 || v > 0.93 ? BLACK : BUFF), {
        seg: seg - 4,
        steps: 40,
      });
    }
  }
}

export interface Critter {
  pos: Vec3;
  yaw: number;
  pose: Pose;
  shown: boolean;
  /** one step toward a point; returns the metres that are left */
  walk(to: Vec3, speed: number, dt: number): number;
  /** draw it as it is now, with `q` instead of its heading */
  show(q?: Quat): void;
}

export function critter(m: Owner): Critter {
  const c = copies(m, 'coon', 1, b => raccoon(b, 13, 26), 'mission_fur');
  return {
    pos: [0, -50, 0],
    yaw: 0,
    shown: false,
    pose: { ...REST },
    walk(to, speed, dt) {
      const dx = to[0] - this.pos[0],
        dz = to[2] - this.pos[2],
        d = Math.hypot(dx, dz),
        P = this.pose,
        want = Math.atan2(-dx, -dz) - this.yaw;
      P.stride += ((d > 0.08 ? clamp(speed / 1.6, 0.4, 1) : 0) - P.stride) * Math.min(1, dt * 8);
      if (d < 0.02) return d;
      const turn = Math.atan2(Math.sin(want), Math.cos(want)),
        k = Math.min(d, speed * dt * clamp(1.3 - Math.abs(turn), 0.15, 1));
      this.yaw += clamp(turn, -6 * dt, 6 * dt);
      this.pos = [this.pos[0] + (dx / d) * k, lerp(this.pos[1], to[1], Math.min(1, k / d)), this.pos[2] + (dz / d) * k];
      P.step += (k / (0.32 + 0.16 * speed)) * 2 * Math.PI;
      return d - k; // longer steps when he is in a hurry
    },
    show(q) {
      c.put(0, this.pos, q ?? quat.fromYaw(this.yaw), 1.08, { hidden: !this.shown, ...words(this.pose) });
    },
  };
}

/** What shows of a sleeper in a duct: his tail, or one arm. `put` takes the place of its root and the pose. */
export function limb(
  m: Owner,
  part: 'tail' | 'arm',
): { put(root: Vec3, q: Quat, pose: Partial<Pose>, hidden?: boolean): void } {
  const K = 1.12,
    root: Vec3 = part === 'tail' ? [0, 0.2, 0.24] : [0.05, 0.215, -0.115],
    c = copies(m, `coon-${part}`, 1, b => raccoon(b, part === 'tail' ? 13 : 8, 22, part), 'mission_fur');
  return {
    put(at, q, pose, hidden) {
      c.put(0, v3.sub(at, quat.rot(q, v3.scale(root, K))), q, K, { hidden, ...words({ ...REST, ...pose }) });
    },
  };
}

// ---------------------------------------------------------------- plumes
/** One ostrich plume, a unit long, root at the origin, growing along +Y, face toward +Z. */
const plume: Build = b =>
  patch(b, 4, 14, (u, v) => [(u - 0.5) * 0.3, v, 0.05 * Math.sin(v * 2.4) - 0.16 * v ** 3], {
    mat: 0,
    color: 0xffffffff,
    uv: (u, v) => [u * 2 - 1, v],
  });

export interface Plumes {
  /** where its root is, which way it grows, what it faces, length, colour 0xRRGGBB, how hard the wind shakes it 0..1 */
  put(
    i: number,
    root: Vec3,
    along: Vec3,
    face: Vec3,
    length: number,
    color: number,
    wind: number,
    hidden?: boolean,
  ): void;
}

export function plumes(m: Owner, n: number): Plumes {
  const C = copies(m, 'plume', n, plume, 'mission_plume');
  return {
    put(i, root, along, face, length, color, wind, hidden) {
      C.put(i, root, frameOf(along, face), length, {
        hidden,
        tint: rgb(color),
        seed: (((i * 7919) & 0xffff) | (byte(wind, 0, 1) << 24)) >>> 0,
      });
    },
  };
}

/** Plumes that have come off: carried along for a moment, then they swing down and lie on the road for a while. */
export function shed(m: MissionRun, n: number): { drop(pos: Vec3, vel: Vec3, length: number, color: number): void } {
  const P = plumes(m, n),
    rnd = seeded(41),
    L = Array.from({ length: n }, () => ({
      t: 99,
      p: [0, -50, 0] as Vec3,
      v: [0, 0, 0] as Vec3,
      a: 0,
      w: 0,
      len: 0.5,
      c: 0,
      floor: 0,
    }));
  let next = 0;
  m.onUpdate(dt =>
    L.forEach((f, i) => {
      if (f.t > 9) return;
      f.t += dt;
      const drag = Math.exp(-2.6 * dt),
        swing = Math.sin(f.t * 3.1 + f.a);
      f.v = [
        f.v[0] * drag + Math.cos(f.a) * swing * 1.6 * dt,
        (f.v[1] + 0.75) * drag - 0.75 + 0.5 * swing * swing * dt,
        f.v[2] * drag + Math.sin(f.a) * swing * 1.6 * dt,
      ];
      f.p = v3.mad(f.p, f.v, dt);
      const lies = f.p[1] < f.floor + 0.02;
      if (lies) {
        f.p[1] = f.floor + 0.02;
        f.v = [f.v[0] * 0.9, 0, f.v[2] * 0.9];
      } else f.w += dt * (2 + 3 * swing);
      const c = Math.cos(f.w),
        s = Math.sin(f.w);
      P.put(i, f.p, lies ? [c, 0.02, s] : [c, 0.35 * swing, s], [0, 1, 0], f.len, f.c, lies ? 0 : 0.25, f.t > 9);
    }),
  );
  return {
    drop(pos, vel, length, color) {
      const f = L[next++ % n];
      f.t = 0;
      f.p = [...pos];
      f.v = [vel[0] + rnd() - 0.5, vel[1] + rnd(), vel[2] + rnd() - 0.5];
      f.a = rnd() * 6.28;
      f.w = rnd() * 6.28;
      f.len = length;
      f.c = color;
      f.floor = m.ctx.city.ground(pos[0], pos[2], pos[1]).y;
    },
  };
}

/** what a masquerader wears: colours next to each other in the fan, its radius in metres and how many plumes it
 *  takes */
export interface Costume {
  colors: number[];
  radius: number;
  n: number;
}

/** The fan on the back of everybody who stands at `pos` and looks along `yaw`: two rows of plumes spread around the
 *  shoulders and a small crown over the head. */
export function costumes(m: Owner, people: { pos: Vec3; yaw: number; wear: Costume }[]) {
  const P = plumes(
    m,
    people.reduce((a, p) => a + p.wear.n + 9, 0),
  );
  let i = 0;
  for (const { pos, yaw, wear } of people) {
    const R: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)],
      F: Vec3 = [-Math.sin(yaw), 0, -Math.cos(yaw)],
      root = v3.add(v3.mad(pos, F, -0.17), [0, 1.18, 0]),
      dir = (a: number, up: number, lean: number) =>
        v3.norm(v3.add(v3.add(v3.scale(R, Math.sin(a)), [0, Math.cos(a) * 0.95 + up, 0]), v3.scale(F, lean)));
    for (let k = 0; k < wear.n; k++) {
      const a = ((k / (wear.n - 1)) * 2 - 1) * 1.95,
        row = k % 2,
        d = dir(a, 0.12, -0.1 - 0.12 * row);
      P.put(
        i++,
        v3.mad(root, d, 0.08),
        d,
        F,
        wear.radius * (0.8 + 0.2 * Math.cos(a * 0.8)) * (row ? 0.78 : 1),
        wear.colors[k % wear.colors.length],
        0.16,
      );
    }
    for (let k = 0; k < 9; k++) {
      const d = dir(((k / 8) * 2 - 1) * 1.1, 0, -0.25);
      P.put(
        i++,
        v3.add(pos, [d[0] * 0.05, 1.66 + d[1] * 0.05, d[2] * 0.05]),
        d,
        F,
        0.34,
        wear.colors[(k + 1) % wear.colors.length],
        0.12,
      );
    }
  }
}

// ---------------------------------------------------------------- things that turn up in more than one scene
/** cardboard box with a strip of tape, half extents */
export function carton(b: MeshBuilder, c: Vec3, h: Vec3, color = 0xb08a5b) {
  const tape = of('plain', 0.3),
    k = rgb(0xc9ac7c);
  b.box(c, h, of('paper', 0.88), rgb(color));
  b.box([c[0], c[1] + h[1] + 0.001, c[2]], [h[0] + 0.001, 0.001, 0.025], tape, k);
  for (const s of [-1, 1])
    b.box([c[0] + s * (h[0] + 0.001), c[1] + h[1] * 0.6, c[2]], [0.001, h[1] * 0.4, 0.025], tape, k);
}

/** a paper bag with twisted handles, 34 cm high */
export function paperBag(b: MeshBuilder, at: Vec3, color = 0xb58f62) {
  const mat = of('paper', 0.9),
    W = 0.15,
    D = 0.09,
    H = 0.34;
  for (let k = 0; k < 4; k++)
    patch(
      b,
      8,
      6,
      (u, v) => {
        const a = (k * Math.PI) / 2,
          side = k % 2,
          X = (u * 2 - 1) * (side ? D : W),
          Z = (side ? W * (1 - 0.32 * v * v * Math.sin(u * Math.PI)) : D) + 0.004 * Math.sin(u * 9 + v * 7 + k);
        return [at[0] + X * Math.cos(a) + Z * Math.sin(a), at[1] + v * H, at[2] + Z * Math.cos(a) - X * Math.sin(a)];
      },
      { mat, color: (_, v) => rgb(color, 0.6 + 0.4 * v) },
    );
  for (const z of [-D, D])
    tube(
      b,
      (
        [
          [-0.05, -0.03, 1],
          [-0.045, 0.05, 0.9],
          [0, 0.09, 0.8],
          [0.045, 0.05, 0.9],
          [0.05, -0.03, 1],
        ] as const
      ).map(([x, y, k]) => [at[0] + x, at[1] + H + y, at[2] + z * k, 0.004]),
      { mat, color: rgb(0x9a7850), seg: 5, steps: 14, hint: [0, 0, 1] },
    );
}

/** a folding table: half sizes, height of the top, what the top is made of; crossed steel legs */
export function table(b: MeshBuilder, w: number, d: number, h: number, top: number, color: number) {
  b.box([0, h - 0.015, 0], [w, 0.015, d], top, rgb(color));
  for (const x of [-w + 0.08, w - 0.08])
    for (const s of [-1, 1])
      tube(
        b,
        [
          [x, 0, s * (d - 0.04), 0.011],
          [x, h / 2, 0, 0.011],
          [x, h - 0.03, -s * (d - 0.06), 0.011],
        ],
        { mat: of('plain', 0.35, 0.9), color: rgb(0x9a9c9e), seg: 8, steps: 4, hint: [1, 0, 0] },
      );
}

/** a parasol on a pole with a foot, 2.5 m high; `color` by panel 0..7 */
export function parasol(b: MeshBuilder, r: number, color: (panel: number) => number) {
  for (let k = 0; k < 8; k++)
    patch(
      b,
      6,
      6,
      (u, v) => {
        const a = -((k + u) / 8) * 2 * Math.PI,
          R = (r * (1 - v) * 0.93) / Math.cos((u - 0.5) * (Math.PI / 4));
        return [
          Math.cos(a) * R,
          2.02 + 0.42 * Math.sin(v * 1.5) - 0.05 * Math.sin(u * Math.PI) * (1 - v),
          Math.sin(a) * R,
        ];
      },
      { mat: of('cloth', 0.85, 0.25), color: rgb(color(k)) },
    );
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0.26],
      [0.07, 0.25],
      [0.071, 0.024],
      [2.48, 0.024],
      [2.5, 0],
    ],
    { mat: of('plain', 0.4, 0.6), color: rgb(0xb8babc), seg: 14 },
  );
}
