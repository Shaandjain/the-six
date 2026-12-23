/** Things in the kit that move by themselves: pigeons, gulls, raccoons, squirrels, boats at their moorings, steam from
 *  covers in the cold. Animals are drawn from a few live numbers per instance (step phase, stride, look, nod; see
 *  animal() in prop.surface.wgsl) and only exist near the camera. */
import { clamp, quat, type Vec3 } from '../core/math';
import { hashU32 } from '../core/rng';
import type { Ctx } from '../game/api';
import type { Block } from '../render/instances';
import type { Renderer } from '../render/renderer';
import type { Tables } from './tables';

type Kind = 'raccoon' | 'squirrel' | 'pigeons' | 'gull';
/** air = a pigeon leaving, soar = a gull wheeling over its place, gone = out of sight until it is quiet again */
type State = 'idle' | 'walk' | 'flee' | 'air' | 'soar' | 'gone';

interface Animal {
  p: Vec3;
  yaw: number;
  roll: number;
  pitch: number;
  /** speed m/s */
  v: number;
  /** climb m/s, for a squirrel the height of its hop */
  vy: number;
  /** what the shader sees: angle of the steps, stride 0..1, turn and nod of the head; rec = where they are written */
  phase: number;
  go: number;
  look: number;
  nod: number;
  rec: number;
  state: State;
  /** seconds left in it */
  t: number;
  to: Vec3;
  /** 0..1, decides whether it feeds or looks around while it stands */
  mood: number;
}

export interface Herd {
  kind: Kind;
  home: Vec3;
  seed: number;
  a: Animal[];
  blocks: Block[];
  live: boolean;
  rnd: number;
}

export interface Floater {
  block: Block;
  p: Vec3;
  yaw: number;
  seed: number;
  tint: number;
  big: boolean;
}

interface Vent {
  p: Vec3;
  stop: (() => void) | null;
  rate: number;
}

interface Habit {
  /** draw distance */
  far: number;
  /** m/s */
  walk: number;
  run: number;
  /** metres per cycle of steps */
  step: number;
  /** how far from home it roams */
  roam: number;
  /** distance at which it takes fright */
  shy: number;
  /** out by day, or by night */
  day: boolean;
  bird: boolean;
  /** smallest flock, sizes above it */
  n: [number, number];
}

const HABIT: Record<Kind, Habit> = {
  raccoon: { far: 80, walk: 0.55, run: 4.2, step: 0.42, roam: 3.2, shy: 6, day: false, bird: false, n: [1, 1] },
  squirrel: { far: 50, walk: 1.5, run: 5, step: 0.36, roam: 5, shy: 5, day: true, bird: false, n: [1, 1] },
  pigeons: { far: 80, walk: 0.32, run: 7.5, step: 0.16, roam: 1.6, shy: 5, day: true, bird: true, n: [6, 8] },
  gull: { far: 170, walk: 0.4, run: 7.5, step: 0.3, roam: 4.5, shy: 6, day: true, bird: true, n: [5, 5] },
};

export const isHerd = (name: string): name is Kind => name in HABIT;

const TAU = 2 * Math.PI,
  f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);

const bitsOf = (x: number) => {
  f32[0] = x;
  return u32[0];
};

/** shortest turn from yaw a to yaw b */
const turn = (a: number, b: number) => {
  const d = (b - a) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};

/** yaw of something that looks from p to q */
const toward = (p: Vec3, q: Vec3) => Math.atan2(p[0] - q[0], p[2] - q[2]);
const tilt = (axis: Vec3, a: number) => quat.axis(axis, a);

export function createLife(
  r: Renderer,
  T: Tables,
  ctx: Ctx | undefined,
  typeOf: (kind: Kind, variant: number) => number,
) {
  const I = r.instances,
    herds = new Set<Herd>(),
    boats = new Set<Floater>(),
    vents = new Set<Vent>();
  const rand = (h: Herd) => ((h.rnd = hashU32(h.rnd + 0x9e3779b9)) >>> 8) / 16777216;
  const ground = (p: Vec3) => (ctx?.city?.ready ? ctx.city.ground(p[0], p[2], p[1] + 1).y : p[1]);
  /** a place within k metres of home */
  const near = (h: Herd, k: number): Vec3 => {
    const a = rand(h) * TAU,
      d = Math.sqrt(rand(h)) * k;
    return [h.home[0] + Math.cos(a) * d, h.home[1], h.home[2] + Math.sin(a) * d];
  };

  function wake(h: Herd) {
    const H = HABIT[h.kind],
      n = H.n[0] + (h.seed % H.n[1]);
    h.live = true;
    // birds have one model for the ground and one for the air
    h.blocks = (H.bird ? [0, 1] : [0]).map(v => I.addBlock(typeOf(h.kind, v), n, true));
    h.a = Array.from({ length: n }, (_, i): Animal => {
      const up = h.kind === 'gull' && i % 2 === 1,
        p = near(h, up ? 14 : H.roam * 0.8);
      p[1] = up ? h.home[1] + 6 + rand(h) * 7 : ground(p);
      return {
        p,
        yaw: rand(h) * TAU,
        roll: 0,
        pitch: 0,
        v: up ? H.run : 0,
        vy: 0,
        phase: rand(h) * 6,
        go: 0,
        look: 0,
        nod: 0,
        rec: T.alloc(),
        state: up ? 'soar' : 'idle',
        t: rand(h) * 2,
        to: p,
        mood: 0,
      };
    });
  }
  function sleep(h: Herd) {
    for (const b of h.blocks) I.removeBlock(b);
    for (const a of h.a) T.free(a.rec);
    h.a = [];
    h.blocks = [];
    h.live = false;
  }

  /** round and round over home, banked into the turn, with a few beats now and then */
  function soar(h: Herd, a: Animal, dt: number) {
    const { run } = HABIT.gull,
      x = a.p[0] - h.home[0],
      z = a.p[2] - h.home[2],
      l = Math.hypot(x, z) || 1,
      side = a.rec & 8 ? 1 : -1,
      radius = 9 + (a.rec % 7) * 1.4;
    const pull = clamp((l - radius) / 5, -0.8, 0.8),
      want = turn(a.yaw, Math.atan2((side * z + x * pull) / l, (-side * x + z * pull) / l)),
      rate = clamp(want * 1.6, -1.1, 1.1);
    const beat = Math.sin(a.t * 0.6 + a.rec * 2.1) > 0.45 || a.p[1] < h.home[1] + 4;
    a.v += (run - a.v) * dt;
    a.yaw += rate * dt;
    a.roll += (rate * 0.75 - a.roll) * dt * 3;
    a.go += ((beat ? 1 : 0) - a.go) * dt * 4;
    a.phase += dt * 19;
    a.vy += ((beat ? 0.7 : -0.25) + (h.home[1] + 9 - a.p[1]) * 0.16 - a.vy) * dt;
    a.pitch = clamp(a.vy * 0.08, -0.2, 0.3);
    a.nod = a.look = 0;
    ahead(a, dt);
    a.p[1] += a.vy * dt;
  }
  /** up and away in a loose turn, gone after a few seconds */
  function depart(h: Herd, a: Animal, dt: number) {
    const want = turn(a.yaw, toward(a.p, a.to) + Math.sin(a.t * 0.9 + a.rec) * 0.7);
    a.phase += dt * (a.vy > 0.5 ? 52 : 34);
    a.go = 1;
    a.v += (HABIT[h.kind].run - a.v) * dt * 2;
    a.vy += ((a.t > 4 ? 4.2 : 0.6) - a.vy) * dt * 2.2;
    a.yaw += clamp(want, -2.4 * dt, 2.4 * dt);
    a.roll = clamp(want, -0.6, 0.6);
    a.pitch = clamp(a.vy * 0.09, -0.3, 0.5);
    ahead(a, dt);
    a.p[1] += a.vy * dt;
    if (a.t < 0) {
      a.state = 'gone';
      a.t = 18 + rand(h) * 14;
    }
  }
  const ahead = (a: Animal, dt: number) => {
    a.p[0] -= Math.sin(a.yaw) * a.v * dt;
    a.p[2] -= Math.cos(a.yaw) * a.v * dt;
  };

  function step(h: Herd, a: Animal, dt: number, threat: Vec3 | null, speed: number) {
    const H = HABIT[h.kind];
    a.t -= dt;
    if (a.state === 'soar') return soar(h, a, dt);
    if (a.state === 'gone') {
      if (a.t > 0 || (threat && Math.hypot(h.home[0] - threat[0], h.home[2] - threat[2]) < 22)) return;
      a.p = near(h, H.roam);
      a.p[1] = ground(a.p);
      a.state = 'idle';
      a.t = rand(h) * 3;
      a.v = a.roll = a.pitch = a.go = 0;
      return;
    }
    // a car that comes fast frightens them from further away
    if (threat && a.state !== 'flee' && a.state !== 'air') {
      const dx = a.p[0] - threat[0],
        dz = a.p[2] - threat[2];
      if (Math.hypot(dx, dz) < H.shy * (0.8 + clamp(speed / 9, 0, 1.6))) {
        a.state = 'flee';
        a.t = H.bird ? rand(h) * 0.35 : 2.2 + rand(h);
        const c = Math.atan2(dz, dx) + (rand(h) - 0.5) * 1.2;
        a.to = [a.p[0] + Math.cos(c) * 40, a.p[1], a.p[2] + Math.sin(c) * 40];
      }
    }
    if (a.state === 'air') return depart(h, a, dt);
    if (a.state === 'flee') {
      if (H.bird) {
        // a moment of alarm, then up
        a.nod = -0.2;
        if (a.t < 0) {
          a.state = h.kind === 'gull' ? 'soar' : 'air';
          a.t = 6;
          a.vy = 2.6;
          a.v = 1.5;
        }
        return;
      }
      a.v += (H.run - a.v) * Math.min(1, dt * 7);
      if (a.t < 0) {
        a.state = 'idle';
        a.t = 3 + rand(h) * 3;
        h.home = [...a.p];
      }
    } else if (a.state === 'walk') {
      a.v += (H.walk - a.v) * Math.min(1, dt * 5);
      if (a.t < 0 || Math.hypot(a.to[0] - a.p[0], a.to[2] - a.p[2]) < 0.12) {
        a.state = 'idle';
        a.t = (h.kind === 'raccoon' ? 1.5 : 0.5) + rand(h) * 3.2;
        a.mood = rand(h);
      }
    } else {
      a.v *= Math.exp(-dt * 9);
      if (a.t < 0) {
        a.state = 'walk';
        a.to = near(h, H.roam);
        a.t = 5;
      }
    }
    const idle = a.state === 'idle',
      aim = idle ? 0 : turn(a.yaw, toward(a.p, a.to));
    a.yaw += clamp(aim, -6 * dt, 6 * dt);
    ahead(a, dt);
    if (a.v > 0.05) a.p[1] += (ground(a.p) - a.p[1]) * Math.min(1, dt * 12);
    a.phase += (dt * a.v * TAU) / (H.step * (1 + 0.9 * clamp(a.v / H.run, 0, 1)));
    a.go += (clamp(a.v / H.walk, 0, 1) - a.go) * Math.min(1, dt * 10);
    if (idle) {
      // at rest they search the ground, then look up and around
      const up = a.mood > (h.kind === 'gull' ? 0.15 : 0.55),
        peck = -(Math.max(0, Math.sin(a.t * 7 + a.rec)) ** 2),
        sniff = -0.55 + 0.12 * Math.sin(a.t * 2.3 + a.rec);
      a.nod += ((up ? 0.12 : H.bird ? peck : sniff) - a.nod) * Math.min(1, dt * (H.bird ? 14 : 5));
      a.look += ((up ? 0.7 : 0.25) * Math.sin(a.t * 1.3 + a.rec) - a.look) * Math.min(1, dt * 4);
    } else {
      a.nod -= a.nod * Math.min(1, dt * 6);
      a.look *= Math.exp(-dt * 5);
    }
    a.pitch = H.bird && idle ? clamp(a.nod * 0.62, -0.7, 0) : 0;
    if (h.kind === 'squirrel') {
      a.pitch = a.go * 0.35 * Math.cos(a.phase);
      a.vy = Math.max(0, Math.sin(a.phase)) * 0.09 * a.go * (1 + a.v * 0.15);
    }
  }
  function write(h: Herd) {
    const hop = h.kind === 'squirrel',
      size = h.kind === 'raccoon' ? 0.92 + (h.seed % 100) * 0.0025 : 1;
    h.a.forEach((a, i) => {
      T.words.set([a.phase % 6283, a.go, a.look, a.nod].map(bitsOf), a.rec);
      T.touch(a.rec);
      const q = quat.mul(quat.fromYaw(a.yaw), quat.mul(tilt([1, 0, 0], a.pitch), tilt([0, 0, 1], a.roll))),
        p: Vec3 = [a.p[0], a.p[1] + (hop ? a.vy : 0), a.p[2]];
      const flies = a.state === 'air' || a.state === 'soar',
        seed = hashU32(h.seed + i);
      h.blocks.forEach((b, air) => {
        I.set(b, i, p, q, size, a.rec, seed);
        I.hide(b, i, a.state === 'gone' || flies !== (air === 1));
      });
    });
  }

  let slow = 0;
  return {
    herd(kind: Kind, home: Vec3, seed: number): Herd {
      const h: Herd = { kind, home: [...home], seed, a: [], blocks: [], live: false, rnd: seed | 1 };
      herds.add(h);
      return h;
    },
    boat(type: number, p: Vec3, yaw: number, seed: number, tint: number, big: boolean): Floater {
      const f: Floater = { block: I.addBlock(type, 1, true), p, yaw, seed, tint, big };
      I.set(f.block, 0, p, quat.fromYaw(yaw), 1, tint, seed);
      I.resetMotion(f.block);
      boats.add(f);
      return f;
    },
    vent(p: Vec3, seed: number): Vent {
      const v: Vent = { p, stop: null, rate: 0.5 + (seed % 100) / 100 };
      vents.add(v);
      return v;
    },
    dropHerd(h: Herd) {
      if (h.live) sleep(h);
      herds.delete(h);
    },
    dropBoat(f: Floater) {
      I.removeBlock(f.block);
      boats.delete(f);
    },
    dropVent(v: Vent) {
      v.stop?.();
      vents.delete(v);
    },
    /** the animals that are out now, for the lab */
    animals: () => [...herds].flatMap(h => h.a),
    update(dt: number) {
      const c = r.camera.pos,
        threat = ctx?.player?.pos ?? null,
        speed = Math.abs(ctx?.player?.speed ?? 0),
        dark = r.env.night > 0.35;
      const away = (p: Vec3) => Math.hypot(p[0] - c[0], p[2] - c[2]);
      for (const h of herds) {
        const H = HABIT[h.kind],
          // the lab shows all of them at any hour
          on = away(h.home) < H.far * (h.live ? 1.1 : 1) && (!ctx || dark !== H.day);
        if (on !== h.live) {
          if (on) wake(h);
          else sleep(h);
        }
        if (!on) continue;
        for (const a of h.a) step(h, a, Math.min(dt, 0.05), threat, speed);
        write(h);
      }
      const t = r.env.seconds,
        wind = 0.4 + r.env.wind.speed * 0.09;
      for (const f of boats) {
        if (away(f.p) > 500) continue;
        const k = f.big ? 0.25 : 1,
          w = f.big ? 0.8 : 1.9,
          o = (f.seed & 255) * 0.0246;
        const roll = 0.045 * k * wind * Math.sin(t * w + o),
          pitch = 0.014 * k * wind * Math.sin(t * w * 0.73 + o * 2);
        const q = quat.mul(
          quat.fromYaw(f.yaw + 0.012 * k * Math.sin(t * 0.31 + o)),
          quat.mul(tilt([0, 0, 1], roll), tilt([1, 0, 0], pitch)),
        );
        I.set(
          f.block,
          0,
          [f.p[0], f.p[1] + 0.05 * wind * (k + 0.2) * Math.sin(t * w * 0.87 + o), f.p[2]],
          q,
          1,
          f.tint,
          f.seed,
        );
      }
      if ((slow -= dt) > 0 || !ctx?.fx?.steam) return;
      slow = 1;
      // steam is a thing of the cold months, thicker at night
      const winter = 0.5 + 0.5 * Math.cos(((r.env.doy - 20) / 365) * TAU),
        cold = clamp(winter * 1.5 - 0.35 + (dark ? 0.15 : 0), 0, 1);
      for (const v of vents) {
        const want = cold > 0.12 && away(v.p) < 140;
        if (want && !v.stop) v.stop = ctx.fx.steam([v.p[0], v.p[1] + 0.03, v.p[2]], v.rate * cold);
        else if (!want && v.stop) {
          v.stop();
          v.stop = null;
        }
      }
    },
  };
}
