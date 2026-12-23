/** What missions M13 to M17 need beyond the shared parts: an intro with real cuts, a goal that may change its mind,
 *  hand-made things and signs that can move, ride on the car, turn and fade, somebody who follows the car, vehicles
 *  that stand around. Without a renderer (headless tests) nothing is drawn and everything still counts. */
import type { CameraKey, MissionCourse, MissionPlace, MissionRun, MissionWhen } from '../api';
import { clamp, damp, quat, smoothstep, v3, type Quat, type Vec3 } from '../../core/math';
import { genMips } from '../../gpu/textures';
import { MAT } from '../../materials/table';
import type { People } from '../../people';
import type { Person } from '../../people/sim';
import { MeshBuilder } from '../../render/instances';
import type { LightDesc } from '../../render/lights';
import type { Renderer } from '../../render/renderer';
import { KeyAxis } from '../input';
import type { Missions } from './index';
import { Actor, type ActorOptions } from './parts_cars';
import { typeOf, type Owner } from './parts_world';
import type { Run } from './run';
import { flat, headingTo, Path } from './run_route';
import type { Line } from './run_talk';

/** the renderer, or null in a headless test */
export const painter = (m: Owner): Renderer | null => (m.ctx.r.instances ? m.ctx.r : null);
export const core = (m: Owner) => m.ctx.missions as Missions;

/** What a mission makes belongs to the stage that runs at that moment. With this owner it stays until the whole mission
 *  is cleared away: for people and things that appear on the way. Ask for it before the first stage. */
export function lasting(m: Owner): Owner {
  const off: (() => void)[] = [];
  m.cleanup(() => {
    for (const f of off.reverse()) f();
  });
  return Object.assign(Object.create(m) as Owner, {
    cleanup: (f: () => void) => {
      off.push(f);
    },
  });
}

/** Points around a place: metres to the right, up and ahead of somebody who stands there and looks along `yaw` */
export const around =
  (pos: Vec3, yaw: number) =>
  (right: number, up: number, ahead: number): Vec3 => [
    pos[0] + Math.cos(yaw) * right - Math.sin(yaw) * ahead,
    pos[1] + up,
    pos[2] - Math.sin(yaw) * right - Math.cos(yaw) * ahead,
  ];

/** the same point, on the ground there */
export const onGround = (m: Owner, p: Vec3): Vec3 => [p[0], m.ctx.city.ground(p[0], p[2], p[1]).y, p[2]];

/** The router measures its corners without knowing where the car comes from, so it finds detours nobody drives (4.0 km
 *  for the 2.6 km of M13) and stretches the medal times. In the real city the dossier's numbers hold as they are. */
export function honest(m: MissionRun) {
  if (core(m).streets.fitted) return;
  m.pace = 1;
  ((m as Run).ses as { pace: number }).pace = 1;
}

/** A few words of our own between the dossier's lines. The story goes first, what waits too long is dropped, and a
 *  retry does not hear them again. */
export function chat(m: MissionRun, key: string, when: MissionWhen, lines: Line[], ttl = 14) {
  const { heard } = (m as Run).ses;
  if (!heard.has(key))
    m.on(when, () => {
      if (heard.has(key)) return;
      heard.add(key);
      void core(m).talk.say(lines, { prio: 0, ttl });
    });
}

/** a bar on the HUD whose words change; the screen only hears about it when something did */
export function readout(m: MissionRun, id: string): (label: string | null, value?: number, warn?: boolean) => void {
  const H = m.ctx.hud;
  let was = '';
  m.cleanup(() => H.meter(id, null));
  return (label, value = 0, warn = false) => {
    const now = `${label} ${Math.round(clamp(value) * 200)} ${warn}`;
    if (now !== was) {
      was = now;
      H.meter(id, label, clamp(value), warn);
    }
  };
}

/** The test pilot only knows lanes. As long as the stage lasts his line runs `right(s, length)` metres to the right of
 *  the lane: round a streetcar, over to the curb. It begins where the car is and takes four seconds to reach the lane:
 *  after every new goal and speed limit he looks for himself from the beginning of the line, and turns the wheel hard
 *  if that is somewhere else. `again()` when the answer has changed. */
export function pilotLine(
  m: MissionRun,
  right: (s: number, length: number, lane: Path) => number = () => 0,
): { again(): void } {
  const { streets: S, gps } = core(m),
    own = Object.hasOwn(S, 'lanePath') ? S.lanePath : null,
    before = S.lanePath.bind(S);
  let join = { plan: null as unknown, s: 0, off: 0, len: 1 };
  S.lanePath = (plan, o) => {
    const p = before(plan, o);
    if (plan !== gps.plan) return p;
    const P = new Path(p),
      c = m.ctx.player,
      f = P.find(c.pos[0], c.pos[2], (gps.along * P.length) / Math.max(1, gps.path?.length ?? 1), 80, 120),
      here = f.d < 12;
    if (join.plan !== plan) {
      const a = P.at(f.s),
        y = P.yaw(f.s, 5);
      join = {
        plan,
        s: f.s,
        off: here ? (c.pos[0] - a[0]) * Math.cos(y) - (c.pos[2] - a[2]) * Math.sin(y) - right(f.s, P.length, P) : 0,
        len: Math.max(18, Math.abs(c.speed) * 4),
      };
    }
    const q: number[] = [];
    let i = 0;
    if (here) while (i < P.n - 3 && P.s[i + 1] < f.s - 1) i++;
    for (; i < P.n; i++) {
      const a = P.s[i],
        b = P.s[Math.min(P.n - 1, i + 1)],
        n = Math.max(1, Math.ceil((b - a) / 3));
      for (let j = 0; j < n; j++) {
        const s = a + ((b - a) * j) / n,
          v = P.at(s),
          y = P.yaw(s, 5),
          k = right(s, P.length, P) + join.off * (1 - smoothstep(0, join.len, s - join.s));
        q.push(v[0] + Math.cos(y) * k, v[1], v[2] - Math.sin(y) * k);
      }
    }
    return new Float32Array(q);
  };
  m.cleanup(() => {
    if (own) S.lanePath = own;
    else delete (S as { lanePath?: unknown }).lanePath;
  });
  return {
    again() {
      if (gps.plan) gps.plan = { ...gps.plan };
    },
  };
}

/** Soft shoes for whoever drives with keys, as long as the scene lasts. A key is all or nothing, 1 g within a fifth of
 *  a second and half a g for the smallest correction at the wheel; now a short press is a gentle one, and a long one
 *  still stops the car. Sticks and triggers can do that by themselves. */
export function softShoes(m: Pick<Owner, 'ctx' | 'cleanup'>, feel = { wheel: 5, gas: 3, stop: 1.8 }) {
  const I = m.ctx.input as unknown as {
      device: string;
      active: boolean;
      steer: number;
      throttle: number;
      brake: number;
      fixed?(h: number): void;
    },
    own = Object.hasOwn(I, 'fixed') ? I.fixed : null,
    before = I.fixed?.bind(I);
  if (!before) return;
  const wheel = new KeyAxis(),
    gas = new KeyAxis(),
    stop = new KeyAxis();
  I.fixed = h => {
    before(h);
    if (I.device === 'gamepad' || !I.active) {
      for (const a of [wheel, gas, stop]) a.x = a.v = 0;
      return;
    }
    I.steer = wheel.step(I.steer, Math.abs(I.steer) > Math.abs(wheel.x) ? feel.wheel : feel.wheel * 2, h);
    I.throttle = gas.step(I.throttle, I.throttle > gas.x ? feel.gas : 32, h);
    I.brake = stop.step(I.brake, I.brake > stop.x ? feel.stop : 40, h);
  };
  m.cleanup(() => {
    if (own) I.fixed = own;
    else delete I.fixed;
  });
}

/** Somebody on the next seat notices everything: soft shoes for the player, and foresight for the test pilot. He sees
 *  red lights and slow cars from far away and lets the speed go down evenly, because his `wait` is a foot that
 *  stamps. */
export function softly(m: MissionRun, kmh: number, decel = 1.8) {
  const { ctx } = m,
    M = core(m),
    { heard } = (m as Run).ses;
  softShoes(m);
  pilotLine(m);
  let cap = kmh / 3.6;
  if (!heard.has('shoes')) {
    heard.add('shoes');
    m.on({ after: 3 }, () => {
      if (ctx.input.device !== 'gamepad')
        ctx.hud.toast('Soft shoes on', 'Short presses are gentle, long ones are not', 5);
    });
  }
  m.onUpdate(() => {
    const p = ctx.player,
      v = Math.abs(p.speed),
      R = M.rules.ahead,
      fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw),
      for_ = (d: number, end = 0) => Math.sqrt(end * end + 2 * decel * Math.max(0, d));
    let want = kmh / 3.6;
    if (R && R.state !== 2 && R.dist > -0.5 && !(R.state === 1 && R.dist < (v * v) / 4.8))
      want = Math.min(want, for_(R.dist - 0.8));
    for (const a of ctx.traffic.near(p.pos, 70)) {
      const dx = a.pos[0] - p.pos[0],
        dz = a.pos[2] - p.pos[2],
        on = dx * fx + dz * fz;
      if (on > 0 && Math.abs(dz * fx - dx * fz) < 1.1 + a.half[0] && Math.abs(a.pos[1] - p.pos[1]) < 3)
        want = Math.min(
          want,
          for_(on - p.dims.length / 2 - a.half[2] - 2.5, Math.max(0, a.vel[0] * fx + a.vel[2] * fz)),
        );
    }
    m.advice.wait = v < 1.2 && want < 0.6;
    want = Math.max(0.5, want);
    if (Math.abs(want - cap) > 0.45 || want === kmh / 3.6) cap = want;
    m.advice.cap = cap;
  });
  m.cleanup(() => {
    m.advice.wait = false;
    m.advice.cap = undefined;
  });
}

/** The test pilot stops at red and yellow lights where the mission wants that. His own eyes only see the light of the
 *  piece of lane he is on, which may begin two metres before the line. */
export function stopsAtRed(m: MissionRun, now: () => boolean = () => true) {
  m.onUpdate(() => {
    const R = core(m).rules.ahead,
      v = Math.abs(m.ctx.player.speed);
    m.advice.wait =
      now() &&
      !!R &&
      R.state !== 2 &&
      R.dist > -0.5 &&
      R.dist < (v * v) / 9 + 1.6 &&
      !(R.state === 1 && R.dist < (v * v) / 14);
  });
  m.cleanup(() => {
    m.advice.wait = false;
  });
}

// ---------------------------------------------------------------- camera
export interface Shot {
  /** seconds */
  s: number;
  from: Vec3;
  to?: Vec3;
  look: Vec3;
  lookTo?: Vec3;
  /** vertical degrees */
  fov?: number;
  fovTo?: number;
  /** places in the car's frame */
  local?: boolean;
}

/** An intro, or an end, with real cuts: in every shot the camera runs straight on, as on a dolly. */
export function shots(m: MissionRun, list: Shot[]): CameraKey[] {
  const { ctx } = m,
    keys: CameraKey[] = [],
    cuts: number[] = [];
  let t = 0,
    now = 0;
  for (const q of list) {
    if (t) cuts.push(t);
    const key = (at: number, pos: Vec3, target: Vec3, fov?: number) =>
      keys.push({ t: at, pos, target, fov, local: q.local, ease: 'linear' });
    key(t, q.from, q.look, q.fov);
    key((t += q.s), q.to ?? q.from, q.lookTo ?? q.look, q.fovTo ?? q.fov);
    if (!q.local && flat(q.from, ctx.player.pos) > 100) void ctx.city.prefetch(q.from);
  }
  // two keys at the same second are a cut for the camera; the renderer has to hear of it, or the old picture smears
  // into the new one
  const off = m.onUpdate(dt => {
    now += dt;
    if (cuts.length && now >= cuts[0]) {
      cuts.shift();
      if (ctx.r.camera) ctx.r.camera.cut = true;
    }
    if (!cuts.length) off();
  });
  return keys;
}

/** A look at something in the middle of a mission. It ends by itself, or once `hold` seconds have passed as soon as the
 *  driver touches the throttle, looks back himself or wants to go on. */
export async function glance(m: MissionRun, list: Shot[], hold = 1) {
  const { ctx } = m,
    I = ctx.input,
    keys = shots(m, list),
    T = keys[keys.length - 1].t;
  let t = 0;
  ctx.camera.script(keys);
  if (ctx.r.camera) ctx.r.camera.cut = true;
  m.cleanup(() => {
    if (ctx.camera.mode === 'scripted') ctx.camera.script([]);
  });
  const off = m.onUpdate(dt => {
    t += dt;
  });
  await m.until(
    () =>
      t >= T || (t > hold && (I.throttle > 0.3 || I.held('lookBack') || I.pressed('confirm') || I.pressed('interact'))),
  );
  off();
  if (ctx.camera.mode === 'scripted') ctx.camera.script([]);
}

/** Nobody drives for a moment: the core's own foot on the brake. (`player.control = 0` holds the car too, but at a
 *  standstill the real one takes that pedal for the wish to reverse.) */
export function still(m: MissionRun, on = true) {
  const M = core(m);
  M.hold = on ? 'stop' : 'none';
  if (on)
    m.cleanup(() => {
      if (!(m as Run).result && M.hold === 'stop') M.hold = 'none';
    });
}

/** One shot that stays until the next one: for scenes that wait for words, not for seconds. */
export function film(m: MissionRun, q: Shot) {
  const { ctx } = m,
    keys = shots(m, [q]);
  ctx.camera.script([...keys, { ...keys[1], t: q.s + 120 }]);
  if (ctx.r.camera) ctx.r.camera.cut = true;
}

// ---------------------------------------------------------------- where to
export interface Aim {
  /** the car stands there */
  readonly there: boolean;
  set(pos: Vec3, yaw: number): void;
}

/** Like m.drive() with `stop`, but the goal may move while somebody drives towards it. */
export function aim(m: MissionRun, o: { radius?: number; stop?: boolean } = {}): Aim {
  const { ctx } = m,
    M = core(m),
    R = o.radius ?? 8,
    run = m as Run;
  let mark: ReturnType<typeof ctx.fx.marker> | null = null,
    at: Vec3 | null = null;
  m.cleanup(() => {
    mark?.remove();
    run.goal = null;
  });
  return {
    get there() {
      return !!at && flat(ctx.player.pos, at) < R && (!o.stop || Math.abs(ctx.player.speed) < 0.5);
    },
    set(pos, yaw) {
      const s = M.streets.spot(pos, yaw);
      at = pos;
      M.gps.set(s);
      run.goal = { pos, stop: !!o.stop, radius: R };
      if (mark) mark.move(pos, yaw);
      else mark = ctx.fx.marker(pos, { kind: o.stop ? 'goal' : 'checkpoint', radius: Math.max(3, R - 2), yaw });
    },
  };
}

// ---------------------------------------------------------------- shapes
/** 0xRRGGBB to a vertex colour; `shade` is baked occlusion */
export const rgb = (hex: number, shade = 1) =>
  (((hex & 255) << 16) | (hex & 0xff00) | ((hex >> 16) & 255) | (Math.round(clamp(shade) * 255) << 24)) >>> 0;

/** what a hand-made thing consists of, see parts_c.surface.wgsl */
const KIND = {
  plain: 0,
  cloth: 1,
  metal: 2,
  varnish: 3,
  light: 4,
  skin: 5,
  terrazzo: 6,
  brushed: 7,
  snow: 8,
  tile: 9,
  parquet: 10,
};

export const stuff = (kind: keyof typeof KIND, rough = 0.6, amount = 0) =>
  (KIND[kind] | (Math.round(clamp(rough) * 255) << 8) | (Math.round(clamp(amount) * 255) << 16)) >>> 0;

type Paint = number | ((u: number, v: number) => number);

/** A surface from a function of u and v (0..1), seen from the side where u runs right and v runs up. Normals come from
 *  differences, uv from the real lengths. */
export function patch(
  b: MeshBuilder,
  nu: number,
  nv: number,
  f: (u: number, v: number) => Vec3,
  mat: number,
  color: Paint,
) {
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
    first = b.n,
    w = nu + 1;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        v = j / nv,
        a = clamp(u, e, 1 - e),
        c = clamp(v, e, 1 - e),
        du = v3.sub(f(a + e, c), f(a - e, c)),
        dv = v3.sub(f(a, c + e), f(a, c - e));
      b.vert(
        f(u, v),
        v3.norm(v3.cross(du, dv)),
        [u * U, (1 - v) * V],
        mat,
        typeof color === 'number' ? color : color(u, v),
        v3.norm(du),
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = first + j * w + i;
      b.quad(k, k + 1, k + 1 + w, k + w);
    }
}

/** Turned on a lathe: profile of [radius, height] from the bottom to the top, seen from outside. */
export const lathe = (b: MeshBuilder, c: Vec3, P: readonly [number, number][], mat: number, color: Paint, seg = 24) =>
  patch(
    b,
    seg,
    P.length * 4 - 4,
    (u, v) => {
      const x = v * (P.length - 1),
        i = Math.min(P.length - 2, Math.floor(x)),
        r = P[i][0] + (P[i + 1][0] - P[i][0]) * (x - i),
        y = P[i][1] + (P[i + 1][1] - P[i][1]) * (x - i),
        a = -u * 2 * Math.PI;
      return [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r];
    },
    mat,
    color,
  );

/** A box with rounded edges: `soft` 0.1 = suitcase, 0.5 = loaf, 1 = ball. h = half sizes. */
export function pebble(
  b: MeshBuilder,
  c: Vec3,
  h: Vec3,
  soft: number,
  mat: number,
  color: number,
  q: Quat = quat.identity(),
  nu = 28,
  nv = 14,
) {
  const pw = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e,
    first = b.n,
    w = nu + 1,
    s = soft,
    n = 2 - soft;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      // more rows where the edge turns
      const f = (i / nu) * 2 * Math.PI,
        t = (j / nv - 0.5) * Math.PI,
        cf = Math.cos(f),
        sf = -Math.sin(f),
        ct = Math.cos(t),
        st = Math.sin(t),
        p: Vec3 = [h[0] * pw(ct, s) * pw(cf, s), h[1] * pw(st, s), h[2] * pw(ct, s) * pw(sf, s)],
        N: Vec3 = v3.norm([(pw(ct, n) * pw(cf, n)) / h[0], pw(st, n) / h[1], (pw(ct, n) * pw(sf, n)) / h[2]]);
      b.vert(
        v3.add(c, quat.rot(q, p)),
        quat.rot(q, N),
        [Math.abs(N[0]) > Math.abs(N[2]) ? p[2] : p[0], Math.abs(N[1]) > 0.7 ? p[2] : p[1]],
        mat,
        color,
        quat.rot(q, [-sf, 0, cf]),
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = first + j * w + i;
      b.quad(k, k + 1, k + 1 + w, k + w);
    }
}

/** A round thing along a line of [x, y, z, radius]. Ends close where the radius is zero. */
export function tube(
  b: MeshBuilder,
  P: readonly [number, number, number, number][],
  mat: number,
  color: Paint,
  seg = 12,
  hint: Vec3 = [0, 1, 0],
) {
  const at = (v: number) => {
    const n = P.length - 1,
      x = clamp(v) * n,
      i = Math.min(n - 1, Math.floor(x)),
      f = x - i,
      z = P[Math.max(0, i - 1)],
      a = P[i],
      c = P[i + 1],
      d = P[Math.min(n, i + 2)];
    return [0, 1, 2, 3].map(
      k =>
        0.5 *
        (2 * a[k] +
          (c[k] - z[k]) * f +
          (2 * z[k] - 5 * a[k] + 4 * c[k] - d[k]) * f * f +
          (3 * a[k] - z[k] - 3 * c[k] + d[k]) * f * f * f),
    );
  };
  patch(
    b,
    seg,
    P.length * 3,
    (u, v) => {
      const c = at(v),
        p = at(v - 0.01),
        q = at(v + 0.01),
        z = v3.norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]),
        x = v3.norm(v3.cross(hint, z)),
        y = v3.cross(z, x),
        a = u * 2 * Math.PI,
        r = Math.max(0, c[3]);
      return [0, 1, 2].map(k => c[k] + (x[k] * Math.cos(a) + y[k] * Math.sin(a)) * r) as Vec3;
    },
    mat,
    color,
  );
}

// ---------------------------------------------------------------- hand-made things
export interface Copies {
  put(i: number, pos: Vec3, q: Quat, size?: number | Vec3, color?: number): void;
  hide(i: number): void;
  remove(): void;
}

const known = new WeakSet<Renderer>();

/** `n` copies of one hand-made shape, all hidden until they are put somewhere. May be put somewhere else in every
 *  frame. */
export function copies(
  m: Owner,
  name: string,
  n: number,
  build: (b: MeshBuilder) => void,
  shadow = true,
  surface: 'mission_made' | 'mission_snow' = 'mission_made',
): Copies {
  const r = painter(m);
  if (!r) return { put() {}, hide() {}, remove() {} };
  if (!known.has(r)) {
    known.add(r);
    const base = { code: '/src/game/missions/parts_c.surface.wgsl', vertex: 'mesh' as const, instanced: true };
    r.surfaces.register({
      ...base,
      name: 'mission_made',
      passes: ['gbuffer', 'shadow', 'cube'],
      defines: { SIGN: false, MEMORY: false, CARPET: false },
    });
    r.surfaces.register({
      ...base,
      name: 'mission_snow',
      passes: ['gbuffer'],
      alphaTest: true,
      defines: { SIGN: false, MEMORY: false, CARPET: true, MAT_SNOW: `${MAT.snow}u` },
    });
  }
  const I = r.instances,
    block = I.addBlock(typeOf(r, name, build, surface, shadow), n, true),
    shown = new Set<number>();
  let gone = false;
  for (let i = 0; i < n; i++) I.hide(block, i, true);
  const C: Copies = {
    put(i, pos, q, size = 1, color = 0xffffffff) {
      if (gone) return;
      I.set(block, i, pos, q, size, color, i);
      if (!shown.has(i)) {
        shown.add(i);
        I.resetMotion(block);
      }
    },
    hide(i) {
      if (!gone) {
        I.hide(block, i, true);
        shown.delete(i);
      }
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

/** One hand-made thing that stands still. */
export const place = (
  m: Owner,
  name: string,
  build: (b: MeshBuilder) => void,
  pos: Vec3,
  yaw: number,
  size: number | Vec3 = 1,
): Copies => {
  const c = copies(m, name, 1, build);
  c.put(0, pos, quat.fromYaw(yaw), size);
  return c;
};

/** Hands a pose in the car's frame to `put` in every frame: what rides along. */
export function aboard(m: Owner, put: (at: (p: Vec3) => Vec3, q: Quat) => void) {
  const p = m.ctx.player,
    step = () => put(v => v3.add(p.pos, quat.rot(p.quat, v)), p.quat);
  step();
  m.onUpdate(step);
}

/** A lamp of the scene, on as long as the scene is. */
export function lamp(m: Owner, l: Omit<LightDesc, 'type'> & { type?: LightDesc['type'] }): LightDesc {
  const d: LightDesc = { type: 'point', ...l },
    r = painter(m);
  if (r) {
    r.lights.dynamic.add(d);
    m.cleanup(() => r.lights.dynamic.delete(d));
  }
  return d;
}

// ---------------------------------------------------------------- signs
const LAYERS = 12,
  PX = 512;

const sheets = new WeakMap<Renderer, { tex: GPUTexture; free: number[] }>();

function sheet(r: Renderer) {
  let s = sheets.get(r);
  if (s) return s;
  const d = r.gpu.device,
    U = GPUTextureUsage,
    tex = d.createTexture({
      label: 'missionSigns',
      size: [PX, PX, LAYERS],
      format: 'rgba8unorm-srgb',
      mipLevelCount: 10,
      usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT,
    }),
    F = GPUShaderStage.FRAGMENT;
  const layout = d.createBindGroupLayout({
      label: 'missionSigns',
      entries: [
        { binding: 0, visibility: F, texture: { viewDimension: '2d-array' } },
        { binding: 1, visibility: F, sampler: {} },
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
    });
  const base = {
    code: '/src/game/missions/parts_c.surface.wgsl',
    vertex: 'mesh' as const,
    instanced: true,
    cull: 'none' as const,
    group3: { layout, group: () => group },
  };
  r.surfaces.register({
    ...base,
    name: 'mission_sign',
    passes: ['gbuffer', 'shadow'],
    alphaTest: true,
    defines: { SIGN: true, MEMORY: false, CARPET: false },
  });
  r.surfaces.register({
    ...base,
    name: 'mission_memory',
    passes: ['forward'],
    defines: { SIGN: true, MEMORY: true, CARPET: false, GLOW: '330.' },
  });
  sheets.set(r, (s = { tex, free: Array.from({ length: LAYERS }, (_, i) => LAYERS - 1 - i) }));
  return s;
}

export type Draw = (c: CanvasRenderingContext2D, W: number, H: number) => void;

export interface Sign {
  put(pos: Vec3, q: Quat): void;
  /** 0..1, for memories */
  opacity(v: number): void;
  /** 0..1, for cloth */
  wind(v: number): void;
  draw(f: Draw): void;
  remove(): void;
}

/** A sheet with anything a canvas can draw, in centimetres, that can hang, turn, ride along and fade. `kind` 'memory':
 *  light where a sign used to be, starts invisible; 'cloth' is held at its left edge. Pure magenta (#f0f) stands for
 *  light bulbs. Up to twelve at a time. */
export function sign(
  m: Owner,
  o: { w: number; h: number; draw: Draw; kind?: 'paint' | 'cloth' | 'lit' | 'memory'; pos?: Vec3; yaw?: number },
): Sign {
  const none: Sign = { put() {}, opacity() {}, wind() {}, draw() {}, remove() {} },
    r = painter(m);
  if (!r) return none;
  const S = sheet(r),
    layer = S.free.pop(),
    kind = o.kind ?? 'paint';
  if (layer === undefined) {
    console.warn('[missions] more than twelve signs');
    return none;
  }
  const surface = kind === 'memory' ? 'mission_memory' : 'mission_sign',
    I = r.instances,
    block = I.addBlock(
      typeOf(
        r,
        surface,
        b => {
          const n = 18,
            k = 4;
          for (let j = 0; j <= k; j++)
            for (let i = 0; i <= n; i++) b.vert([i / n - 0.5, 0.5 - j / k, 0], [0, 0, 1], [i / n, j / k]);
          for (let j = 0; j < k; j++)
            for (let i = 0; i < n; i++) {
              const a = j * (n + 1) + i;
              b.quad(a, a + n + 1, a + n + 2, a + 1);
            }
        },
        surface,
        kind !== 'memory',
      ),
      1,
      true,
    );
  let pos: Vec3 = o.pos ?? [0, -500, 0],
    q = quat.fromYaw(o.yaw ?? 0),
    alpha = kind === 'memory' ? 0 : 1,
    wind = 0,
    gone = false,
    fresh = true;
  const set = () => {
    if (gone) return;
    I.set(
      block,
      0,
      pos,
      q,
      [o.w, o.h, 1],
      ((Math.round(alpha * 255) << 24) | 0xffff00 | Math.round(wind * 255)) >>> 0,
      layer | ((kind === 'cloth' ? 1 : kind === 'lit' ? 2 : 0) << 8),
      alpha < 0.01,
    );
    if (fresh) {
      fresh = false;
      I.resetMotion(block);
    }
  };
  const draw = (f: Draw) => {
    const cv = new OffscreenCanvas(PX, PX),
      c = cv.getContext('2d')! as unknown as CanvasRenderingContext2D;
    c.scale(PX / (o.w * 100), PX / (o.h * 100));
    f(c, o.w * 100, o.h * 100);
    r.gpu.queue.copyExternalImageToTexture({ source: cv }, { texture: S.tex, origin: [0, 0, layer] }, [PX, PX]);
    genMips(r.gpu.device, S.tex);
  };
  const remove = () => {
    if (!gone) {
      gone = true;
      I.removeBlock(block);
      S.free.push(layer);
    }
  };
  draw(o.draw);
  set();
  m.cleanup(remove);
  return {
    put(p, k) {
      fresh ||= pos[1] < -400;
      pos = p;
      q = k;
      set();
    },
    opacity(v) {
      alpha = clamp(v);
      set();
    },
    wind(v) {
      wind = clamp(v);
      set();
    },
    draw,
    remove,
  };
}

/** Words in the middle of a sheet, as large as they fit. One string per row; `size` caps the height of a row in
 *  centimetres. */
export function words(
  c: CanvasRenderingContext2D,
  rows: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  o: { font?: string; weight?: number | string; size?: number; lead?: number; stroke?: number } = {},
) {
  const face = (s: number) => `${o.weight ?? 700} ${s}px ${o.font ?? '"Archivo Narrow", "Arial Narrow", sans-serif'}`;
  c.font = face(100);
  const lead = o.lead ?? 1.12,
    wide = Math.max(...rows.map(r => c.measureText(r).width)) / 100,
    s = Math.min(o.size ?? 1e9, w / wide, h / (rows.length * lead));
  c.font = face(s);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  rows.forEach((r, i) => {
    const py = y + h / 2 + (i - (rows.length - 1) / 2) * s * lead;
    if (o.stroke) {
      c.lineWidth = o.stroke;
      c.lineJoin = 'round';
      c.strokeText(r, x + w / 2, py);
    } else c.fillText(r, x + w / 2, py);
  });
}

// ---------------------------------------------------------------- people and vehicles
/** the people module's own record of somebody a mission put there, undefined in a headless test */
export const figure = (m: Owner, id: number): Person | undefined =>
  id ? (m.ctx.people as Partial<People>).sim?.all.find(p => p.on && p.id === id) : undefined;

/** People with a name keep their face: style, seed, the temperature they dressed for and what has to be right about
 *  them (src/people/looks.ts). The seeds were picked by hand. */
export type Who = 'simi' | 'ronke' | 'kayode' | 'tunde' | 'folake' | 'bev' | 'dores' | 'jun' | 'shauna';
type Make = Parameters<People['make']>;

const CAST: Record<Who, [style: Make[4], seed: number, temp: number, want: Make[6]]> = {
  simi: ['campus', 467, 19, { body: 1, old: false, right: null }],
  ronke: ['home', 2140, 21, { body: 1, old: true, right: null }],
  kayode: ['home', 3725, 20, { body: 0, old: false, right: null }],
  tunde: ['office', 467, 17, { body: 0, old: false, right: null }],
  folake: ['home', 178, 20, { body: 1, old: false, right: null }],
  bev: ['home', 546, 13, { body: 1, old: true, right: null }],
  dores: ['home', 738, 12, { body: 1, old: true, right: 'bag' }],
  jun: ['night', 96, 8, { body: 0, old: false, right: null }],
  shauna: ['work', 24, 8, { body: 1, old: false, right: null }],
};

export interface Somebody {
  /** undefined in a headless test and once they have left */
  readonly p: Person | undefined;
  /** is there from now on */
  at(pos: Vec3, yaw: number): void;
  /** walks there */
  to(pos: Vec3, yaw: number): void;
  /** stands or gestures like this from now on */
  pose(stance: string, arms?: string): void;
  /** gets into a car: seen from the other side of it, goes down behind the roof */
  sit(): void;
  remove(): void;
}

/** One of them, standing there. `stance` and `arms` are clips of the people module ('fold', 'talk', 'o_push'). */
export function cast(
  m: Pick<Owner, 'ctx' | 'cleanup'>,
  who: Who,
  pos: Vec3,
  yaw: number,
  o: { stance?: string; arms?: string; umbrella?: boolean } = {},
): Somebody {
  const P = m.ctx.people as Partial<People>,
    [style, seed, temp, want] = CAST[who],
    made = P.make?.(...pos, yaw, style, seed, want, temp),
    id = made?.id,
    p = () => (made?.on && made.id === id ? made : undefined); // the record goes to somebody else afterwards
  if (made) {
    made.fixed = true;
    made.stance = o.stance ?? 'idle';
    made.arms = o.arms ?? '';
    if (o.umbrella) {
      made.look.umbrella = true;
      made.umbrellaIn = 0.01;
    }
  }
  const S: Somebody = {
    get p() {
      return p();
    },
    at(q, y) {
      const g = p();
      if (g) {
        [g.x, g.y, g.z] = q;
        g.gx = q[0];
        g.gz = q[2];
        g.yaw = g.gyaw = y;
        g.v = 0;
        g.mode = 2; /* STAY, src/people/sim.ts */
      }
    },
    to(q, y) {
      const g = p();
      if (g) {
        g.gx = q[0];
        g.gz = q[2];
        g.gyaw = y;
      }
    },
    pose(stance, arms = '') {
      const g = p();
      if (g) {
        g.stance = stance;
        g.arms = arms;
      }
    },
    sit() {
      const g = p();
      if (g) {
        g.seat = 1;
        g.stance = 'sit';
      }
    },
    remove() {
      const g = p();
      if (g) P.remove!(g);
    },
  };
  m.cleanup(S.remove);
  return S;
}

/** Something to stand on where the city has nothing: the floor of a balcony, of a lobby. */
export function floor(m: Owner, y: number, inside: (x: number, z: number) => boolean) {
  const { city } = m.ctx,
    was = city.ground,
    before = was.bind(city);
  city.ground = (x, z, h) =>
    h !== undefined && Math.abs(h - y) < 1.6 && inside(x, z)
      ? { y, n: [0, 1, 0], tag: 'concrete', deck: true }
      : before(x, z, h);
  m.cleanup(() => {
    city.ground = was;
  });
}

/** upright on the ground there, whatever its slope, nose towards `yaw` */
export function level(m: Owner, p: Vec3, yaw: number): Quat {
  const [x, y, z] = m.ctx.city.ground(p[0], p[2], p[1] + 0.3).n,
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  return quat.mul(
    quat.fromYaw(yaw),
    quat.mul(quat.axis([0, 0, 1], Math.atan2(z * s - x * c, y)), quat.axis([1, 0, 0], Math.atan2(x * s + z * c, y))),
  );
}

/** A vehicle that stands there with nobody at the wheel, `tilt` = one wheel up on something. When it is hit it stays
 *  where it was pushed. */
export function standing(
  m: Owner,
  o: ActorOptions & { pos: Vec3; yaw: number; hazards?: boolean; tilt?: number; lights?: boolean },
): { actor: Actor; /** is there from now on */ to(pos: Vec3, yaw: number): void } {
  const a = new Actor(m.ctx, o);
  let pos = o.pos,
    yaw = o.yaw,
    q = quat.mul(level(m, pos, yaw), quat.axis([0, 0, 1], o.tilt ?? 0)),
    moved = false;
  Object.defineProperty(a.state, 'brake', { get: () => false, set() {} });
  if (!o.lights) Object.defineProperty(a.state, 'head', { get: () => 0, set() {} });
  a.state.driver = false;
  if (o.hazards) a.state.indicator = 2; // the actor thinks that whatever stands has its foot on the brake
  const step = (dt: number) => {
    if (a.tumble(dt)) {
      moved = true;
      return;
    }
    if (moved) {
      moved = false;
      pos = [...a.pos];
      yaw = a.yaw;
      q = level(m, pos, yaw);
    }
    a.place(pos, yaw, 0, dt, q);
  };
  step(1e-3);
  m.use({ update: step, dispose: () => a.remove() });
  return {
    actor: a,
    to(p, y) {
      pos = p;
      yaw = y;
      q = level(m, p, y);
      step(1e-3);
    },
  };
}

/** A streetcar with a destination of our own on it, on rails, wherever somebody says it is: `put` metres along the
 *  path, m/s, doors open or not. */
export function railcar(
  m: MissionRun,
  path: Path,
  o: { route: string; to: string; seed: number },
): {
  actor: Actor;
  /** its five modules */
  poses: { pos: Vec3; q: Quat }[];
  put(s: number, v: number, doors: boolean, dt: number): void;
} {
  const actor = new Actor(m.ctx, { kind: 'streetcar', sign: 0, route: o.route, seed: o.seed }),
    poses = (actor as unknown as { poses: { pos: Vec3; q: Quat }[] }).poses;
  let open = 0;
  m.cleanup(() => actor.remove());
  // the model only knows a few routes: ours hang a finger in front of its own displays, behind the glass
  const draw: Draw = (c, W, H) => {
    c.fillStyle = '#060504';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffb02e';
    words(c, [o.route], W * 0.015, H * 0.04, W * 0.2, H * 0.92, { weight: 800, lead: 1 });
    words(c, [o.to], W * 0.24, H * 0.1, W * 0.74, H * 0.8, { weight: 700, lead: 1 });
  };
  const blinds = (
    [
      [0, [-0.12, 2.7, -3.565], quat.mul(quat.fromYaw(Math.PI), quat.axis([1, 0, 0], 0.12)), 1.42, 0.24],
      [4, [0.05, 2.76, 2.95], quat.identity(), 1.19, 0.2],
    ] as [number, Vec3, Quat, number, number][]
  ).map(([part, at, q, w, h]) => ({ part, at, q, s: sign(m, { w, h, kind: 'lit', draw }) }));
  return {
    actor,
    poses,
    put(s, v, doors, dt) {
      open = damp(open, doors ? 1 : 0, 4, dt);
      actor.state.doors = open;
      actor.agent.doors = doors;
      actor.along(path, s, 0, v, dt);
      for (const b of blinds) {
        const p = poses[b.part];
        b.s.put(v3.add(p.pos, quat.rot(p.q, b.at)), quat.mul(p.q, b.q));
      }
    },
  };
}

/** metres of free road in front of somebody's nose, as far as other vehicles are concerned */
export function room(m: Owner, nose: Vec3, yaw: number, self: Actor): number {
  let r = 99;
  for (const a of m.ctx.traffic.near(nose, 14)) {
    if (a === self.agent) continue;
    const dx = a.pos[0] - nose[0],
      dz = a.pos[2] - nose[2],
      on = -dx * Math.sin(yaw) - dz * Math.cos(yaw),
      right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    if (on > 0 && Math.abs(right) < 1.9) r = Math.min(r, on - a.half[2]);
  }
  return r;
}

const STEP = 0.5;

export interface Escort {
  readonly actor: Actor;
  /** metres between its nose and the middle of your car, along the way you came */
  gap: number;
  /** from now on it stays where it is */
  halt: boolean;
}

/** Somebody who comes along behind the car: drives over the same ground, `gap` metres later, never faster than
 *  `kmh`. */
export function escort(m: MissionRun, o: ActorOptions & { gap: number; kmh?: number }): Escort {
  const { ctx } = m,
    actor = new Actor(ctx, o),
    p = ctx.player,
    L = actor.length,
    E: Escort = { actor, gap: o.gap, halt: false };
  let T: Vec3[] = [],
    s = 0,
    v = 0,
    off: Vec3 = [0, 0, 0],
    hit = false;
  const begin = () => {
      T = [];
      const at = around(p.pos, p.yaw);
      for (let d = o.gap + L + 2; d >= 0; d -= STEP) T.push(onGround(m, at(0, 0, -d)));
      s = L + 1;
      v = 0;
      off = [0, 0, 0];
    },
    at = (d: number): Vec3 => {
      const x = clamp(d / STEP, 0, T.length - 1.001),
        i = Math.floor(x);
      return v3.lerp(T[i], T[i + 1], x - i);
    };
  begin();
  m.cleanup(ctx.bus.on('teleport', begin));
  const step = (dt: number) => {
    for (let l = T[T.length - 1], d = flat(p.pos, l); d >= STEP; l = T[T.length - 1], d = flat(p.pos, l))
      T.push([
        l[0] + ((p.pos[0] - l[0]) * STEP) / d,
        l[1] + ((p.pos[1] - l[1]) * STEP) / d,
        l[2] + ((p.pos[2] - l[2]) * STEP) / d,
      ]);
    if (actor.tumble(dt)) {
      hit = true;
      return;
    }
    if (hit) {
      hit = false;
      v = 0;
      const q = at(s - L / 2);
      off = [actor.pos[0] - q[0], 0, actor.pos[2] - q[2]];
    }
    E.gap = (T.length - 1) * STEP - s;
    const want = E.halt
      ? 0
      : Math.min(
          clamp(Math.abs(p.speed) + (E.gap - o.gap) * 0.5, 0, (o.kmh ?? 60) / 3.6),
          Math.max(0, (room(m, at(s), actor.yaw, actor) - 2.5) * 0.8),
        );
    v += clamp(want - v, -6 * dt, 2.6 * dt);
    s = Math.min(s + v * dt, (T.length - 1) * STEP - 3);
    off = [damp(off[0], 0, 0.8, dt), 0, damp(off[2], 0, 0.8, dt)];
    if (T.length > 900) {
      T.splice(0, 200);
      s -= 200 * STEP;
    }
    const F = at(s),
      B = at(s - L),
      mid = v3.add(v3.lerp(F, B, 0.5), off),
      y = headingTo(B, F),
      pitch = Math.atan2(F[1] - B[1], Math.max(0.1, flat(F, B)));
    actor.place(mid, y, v, dt, quat.mul(quat.fromYaw(y), quat.axis([1, 0, 0], pitch)));
  };
  step(1e-3);
  m.use({ update: step, dispose: () => actor.remove() });
  return E;
}

// ---------------------------------------------------------------- beside the road
/** A place on the sidewalk beside a route, moved on a little where a street comes in: `side` 1 right, -1 left, `back`
 *  metres behind the curb (negative: in the curb lane). The yaw looks across the road. Streets are often wider than
 *  their record says, a parking bay here, a turning lane there: whoever would still stand on asphalt goes on to where
 *  it ends. */
export function curb(
  m: Owner,
  C: { at(s: number): { pos: Vec3; yaw: number }; length: number },
  s: number,
  side: 1 | -1,
  back = 1.2,
): { s: number; pos: Vec3; yaw: number; oneway: boolean } | null {
  const { city } = m.ctx;
  for (let k = 0; k < 7 && s < C.length; k++, s += 5) {
    const a = C.at(s),
      h = city.nearestRoad(a.pos[0], a.pos[2], a.pos[1], 20);
    if (!h || Math.abs(Math.cos(h.yaw - a.yaw)) < 0.93) continue;
    const c = Math.cos(a.yaw),
      n = Math.sin(a.yaw),
      mid = (h.pos[0] - a.pos[0]) * c - (h.pos[2] - a.pos[2]) * n,
      road = (e: number) => city.ground(a.pos[0] + c * e, a.pos[2] - n * e, a.pos[1] + 0.5).tag === 'asphalt';
    let d = mid + side * (h.edge.width / 2 + back);
    if (back > 0 && road(d))
      for (let e = 0.5; e < 6; e += 0.5)
        if (!road(d + side * e) && !road(d + side * (e + 0.5))) {
          d += side * (e + 0.5 * Math.min(1, back));
          break;
        }
    const x = a.pos[0] + c * d,
      z = a.pos[2] - n * d;
    const q = city.nearestRoad(x, z, a.pos[1], 20);
    if (
      q &&
      q.edge.id !== h.edge.id &&
      q.edge.cls < 7 &&
      Math.abs(Math.cos(q.yaw - h.yaw)) < 0.8 &&
      q.dist < q.edge.width / 2 + 1
    )
      continue;
    return {
      s,
      pos: [x, city.ground(x, z, a.pos[1] + 0.5).y, z],
      yaw: a.yaw + (side * Math.PI) / 2,
      oneway: h.edge.oneway,
    };
  }
  return null;
}

/** Where the places of a list lie along a course, in this order. The closest point alone may be on a street that comes
 *  much later, above all in the squeezed test city. */
export function inOrder(m: MissionRun, C: MissionCourse, list: MissionPlace[]): number[] {
  const S = core(m).streets,
    P = new Path(C.pts);
  let s = 0;
  return list.map(p => {
    const q = S.where(p);
    return (s = P.pass(q[0], q[2], s, S.fitted ? 60 : 160));
  });
}

/** is a place on the way still ahead of the car, and how far */
export const ahead = (m: MissionRun, p: MissionPlace) => {
  const q = core(m).streets.where(p),
    c = m.ctx.player;
  return -(q[0] - c.pos[0]) * Math.sin(c.yaw) - (q[2] - c.pos[2]) * Math.cos(c.yaw);
};
