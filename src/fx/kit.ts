import { clamp, v3, type Vec3 } from '../core/math';
import type { FxApi } from '../game/api';
import type { LightDesc } from '../render/lights';
import type { FxGpu } from './gpu';
import { BIT, PUFF } from './pool';
import { rgba } from './util';

export type Debris = Parameters<FxApi['debris']>[1];

const UP: Vec3 = [0, 1, 0],
  STILL: Vec3 = [0, 0, 0],
  rnd = Math.random;

const SUMMER = [rgba(0.36, 0.44, 0.17), rgba(0.5, 0.52, 0.24)],
  AUTUMN = [rgba(0.86, 0.42, 0.1), rgba(0.88, 0.66, 0.16)],
  LATE = [rgba(0.7, 0.2, 0.1), rgba(0.55, 0.36, 0.2)],
  PLASTIC = [0x17181a, 0x17181a, 0xb9bcc0, 0x8f1412, 0x2b3a55];

/** What things look like when they burst, burn or steam. Every method gives the order for one event or one slice of
 *  time; the GPU does the rest. */
export class Kit {
  private lights: { l: LightDesc; cd: number; age: number; life: number }[];
  private jobs: { t: number; f: () => void }[] = [];
  private runs: { until: number; f: (dt: number, left: number) => void }[] = [];
  private now = 0;

  constructor(
    private g: FxGpu,
    private add: (l: LightDesc) => void,
  ) {
    this.lights = Array.from({ length: 10 }, () => {
      const l: LightDesc = {
        type: 'point',
        pos: [0, -99, 0],
        color: [1, 1, 1],
        intensity: 0,
        radius: 10,
        on: false,
        size: 0.1,
      };
      this.add(l);
      return { l, cd: 0, age: 1, life: 1 };
    });
  }

  /** do something in t seconds of game time */
  later(t: number, f: () => void) {
    this.jobs.push({ t: this.now + t, f });
  }

  /** do something in every frame for so many seconds */
  during(seconds: number, f: (dt: number, left: number) => void) {
    this.runs.push({ until: this.now + seconds, f });
  }

  update(dt: number) {
    this.now += dt;
    const due = this.jobs.filter(j => j.t <= this.now);
    if (due.length) {
      this.jobs = this.jobs.filter(j => j.t > this.now);
      for (const j of due) j.f();
    }
    this.runs = this.runs.filter(r => r.until > this.now);
    for (const r of this.runs) r.f(dt, r.until - this.now);
    for (const f of this.lights) {
      f.age += dt;
      const x = f.age / f.life;
      f.l.on = x < 1;
      f.l.intensity = f.cd * (1 - x) * (1 - x);
    }
  }

  clear() {
    this.jobs = [];
    this.runs = [];
    for (const f of this.lights) {
      f.age = f.life;
      f.l.on = false;
    }
  }

  /** a light that is gone after `life` seconds: cd candela at first */
  flash(p: Vec3, color: Vec3, cd: number, radius: number, life: number) {
    const f = this.lights.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    f.l.pos = [...p];
    f.l.color = color;
    f.l.radius = radius;
    f.cd = cd;
    f.age = 0;
    f.life = life;
    f.l.intensity = cd;
    f.l.on = true;
  }

  /** Grinding metal: n = away from the wall. vel = speed of what grinds, the sparks leave with most of it */
  sparks(p: Vec3, n: Vec3, amount: number, vel: Vec3 = STILL) {
    const v = v3.len(vel),
      dir = v3.norm(v3.add(v3.scale(n, 1), v3.add(v3.scale(vel, 0.6 / Math.max(v, 4)), [0, 0.35, 0]))),
      a = clamp(amount, 0.05, 3);
    this.g.bits.add({
      kind: BIT.spark,
      n: 46 * a,
      p,
      vel: v3.scale(vel, 0.45),
      spread: 1.6,
      dir,
      speed: 4 + 5 * Math.min(a, 1.5) + v * 0.25,
      cone: 0.55,
      radius: 0.05,
      size: 0.0045,
      vary: 0.8,
      life: 0.55,
    });
    if (a > 0.4)
      this.g.bits.add({
        kind: BIT.spark,
        n: 22 * a,
        p,
        vel: v3.scale(vel, 0.2),
        spread: 3.5,
        dir,
        speed: 3,
        cone: 1.3,
        radius: 0.08,
        size: 0.003,
        vary: 0.6,
        life: 0.3,
      });
    this.flash(v3.add(p, v3.scale(n, 0.25)), [1, 0.62, 0.28], 130 * a, 7, 0.09 + 0.05 * a);
  }

  debris(p: Vec3, kind: Debris, amount: number, vel: Vec3 = STILL, ground = p[1] - 0.5, doy = 200) {
    const { bits, puffs } = this.g,
      a = clamp(amount, 0.02, 4),
      part = (k: number) => v3.scale(vel, k);
    if (kind === 'glass') {
      bits.add({
        kind: BIT.glass,
        n: 44 * a,
        p,
        vel: part(0.45),
        spread: 2.2,
        dir: UP,
        speed: 2.4,
        cone: 1,
        radius: 0.14,
        size: 0.014,
        vary: 0.9,
        life: 9,
        col: rgba(0.55, 0.66, 0.62, 0.55),
        col2: rgba(0.7, 0.78, 0.76, 0.4),
      });
    } else if (kind === 'plastic')
      for (let i = 0; i < 3; i++) {
        const c = PLASTIC[Math.floor(rnd() * PLASTIC.length)],
          col = rgba((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
        bits.add({
          kind: BIT.plastic,
          n: 4.5 * a,
          p,
          vel: part(0.5),
          spread: 2,
          dir: UP,
          speed: 2.6,
          cone: 1,
          radius: 0.16,
          size: 0.05,
          vary: 1.1,
          life: 12,
          col,
        });
      }
    else if (kind === 'leaves') {
      const c = doy > 262 && doy < 318 ? AUTUMN : doy >= 318 || doy < 110 ? LATE : SUMMER;
      bits.add({
        kind: BIT.leaf,
        n: 18 * a,
        p,
        vel: part(0.35),
        spread: 1.6,
        dir: UP,
        speed: 1.8,
        cone: 1,
        radius: 0.5,
        size: 0.085,
        vary: 0.35,
        life: 14,
        col: c[0],
        col2: c[1],
      });
    } else if (kind === 'paper')
      bits.add({
        kind: BIT.paper,
        n: 8 * a,
        p,
        vel: part(0.4),
        spread: 1.8,
        dir: UP,
        speed: 2.4,
        cone: 1,
        radius: 0.25,
        size: 0.27,
        vary: 0.25,
        life: 18,
        col: rgba(0.93, 0.93, 0.9),
        col2: rgba(0.86, 0.84, 0.78),
      });
    else if (kind === 'water') {
      bits.add({
        kind: BIT.drop,
        n: 90 * a,
        p,
        vel: part(0.4),
        spread: 1.5,
        dir: UP,
        speed: 4.2,
        cone: 0.8,
        radius: 0.15,
        size: 0.009,
        vary: 0.8,
        life: 1.5,
      });
      puffs.add({
        kind: PUFF.spray,
        n: 5 * a,
        p,
        vel: part(0.35),
        spread: 0.8,
        dir: UP,
        speed: 2,
        cone: 0.7,
        radius: 0.2,
        size: 0.28,
        life: 0.9,
        tau: 0.4,
        grow: 1,
        ground,
        col: rgba(0.86, 0.88, 0.9),
      });
    } else if (kind === 'snow') {
      bits.add({
        kind: BIT.snow,
        n: 60 * a,
        p,
        vel: part(0.4),
        spread: 1.4,
        dir: UP,
        speed: 2.2,
        cone: 0.9,
        radius: 0.25,
        size: 0.012,
        vary: 0.8,
        life: 1.6,
      });
      puffs.add({
        kind: PUFF.snow,
        n: 9 * a,
        p,
        vel: part(0.35),
        spread: 0.8,
        dir: UP,
        speed: 1.5,
        cone: 0.9,
        radius: 0.25,
        size: 0.3,
        life: 1.7,
        tau: 0.8,
        grow: 0.8,
        ground,
        col: rgba(0.9, 0.92, 0.95),
      });
    } else {
      bits.add({
        kind: BIT.dirt,
        n: 40 * a,
        p,
        vel: part(0.4),
        spread: 1.5,
        dir: UP,
        speed: 2.6,
        cone: 0.9,
        radius: 0.2,
        size: 0.014,
        vary: 1,
        life: 2,
        col: rgba(0.4, 0.31, 0.23),
        col2: rgba(0.3, 0.25, 0.2),
      });
      puffs.add({
        kind: PUFF.dust,
        n: 7 * a,
        p,
        vel: part(0.35),
        spread: 0.8,
        dir: UP,
        speed: 1,
        cone: 0.9,
        radius: 0.25,
        size: 0.3,
        life: 2.2,
        tau: 0.7,
        grow: 0.7,
        ground,
        col: rgba(0.4, 0.31, 0.22),
        col2: rgba(0.34, 0.27, 0.2),
      });
    }
  }

  /** One breath of steam from a grate or a cover: call every frame */
  steam(p: Vec3, rate: number, dt: number) {
    this.g.puffs.add({
      kind: PUFF.steam,
      n: 11 * rate * dt,
      p,
      vel: [0, 0.7, 0],
      spread: 0.25,
      dir: UP,
      speed: 0.5,
      cone: 0.25,
      radius: 0.26,
      size: 0.24,
      vary: 0.35,
      life: 5.5,
      tau: 0.55,
      grow: 0.42,
      heat: 0.75,
      ground: p[1] - 1,
      col: rgba(0.93, 0.94, 0.95),
      span: dt,
    });
  }

  /** Unburnt fuel that lights in the pipe: a tongue of fire behind the car and its light */
  flame(p: Vec3, back: Vec3, vel: Vec3, strength = 1) {
    this.g.puffs.add({
      kind: PUFF.flame,
      n: 5 + 3 * strength,
      p,
      q: v3.add(p, v3.scale(back, 0.22 * strength)),
      vel,
      spread: 0.5,
      dir: back,
      speed: 6 * strength,
      cone: 0.12,
      radius: 0.025,
      size: 0.045,
      vary: 0.4,
      life: 0.085,
      tau: 1.3,
      grow: 0.9,
      heat: 1,
      col: rgba(1, 1, 1),
    });
    this.g.puffs.add({
      kind: PUFF.vapour,
      n: 2,
      p,
      vel,
      dir: back,
      speed: 2.5,
      cone: 0.2,
      radius: 0.04,
      size: 0.09,
      life: 0.7,
      tau: 0.25,
      grow: 0.8,
      heat: 0.8,
      col: rgba(0.35, 0.35, 0.36),
    });
    this.flash(v3.add(p, v3.scale(back, 0.25)), [1, 0.5, 0.2], 260 * strength, 9, 0.09);
  }

  /** A hydrant without its head: a column of water for half a minute, mist around it, and the pressure falls away at
   *  the end */
  geyser(p: Vec3, seconds = 34) {
    this.during(seconds, (dt, left) => {
      const k = clamp(left / 6) ** 0.5,
        { bits, puffs } = this.g,
        up = 12.2 * k;
      bits.add({
        kind: BIT.drop,
        n: 620 * k * dt,
        p,
        vel: STILL,
        spread: 0.5,
        dir: UP,
        speed: up,
        cone: 0.07,
        radius: 0.09,
        size: 0.03,
        vary: 0.9,
        life: 3,
        span: dt,
      });
      bits.add({
        kind: BIT.drop,
        n: 260 * k * dt,
        p: [p[0], p[1] + up * 0.45, p[2]],
        spread: 1.5,
        dir: UP,
        speed: up * 0.45,
        cone: 0.35,
        radius: 0.35,
        size: 0.011,
        vary: 0.8,
        life: 2.4,
        span: dt,
      });
      puffs.add({
        kind: PUFF.spray,
        n: 46 * k * dt,
        p,
        q: [p[0], p[1] + up * 0.35, p[2]],
        vel: [0, up * 0.5, 0],
        spread: 0.6,
        dir: UP,
        speed: 3,
        cone: 0.3,
        radius: 0.14,
        size: 0.24,
        life: 1.6,
        tau: 0.85,
        grow: 0.55,
        ground: p[1],
        col: rgba(0.86, 0.89, 0.92),
        span: dt,
      });
    });
  }

  /** One shell: it climbs for a second and a half and opens in the sky above p (or right at p when p is up there
   *  already) */
  firework(p: Vec3, ground: number) {
    const top = Math.max(p[1], ground + 95 + rnd() * 45),
      from: Vec3 = [p[0] + rnd() * 6 - 3, ground + 2, p[2] + rnd() * 6 - 3],
      to: Vec3 = [p[0] + rnd() * 24 - 12, top, p[2] + rnd() * 24 - 12],
      T = 1.7,
      { bits, puffs } = this.g,
      tint: [number, Vec3][] = [
        [rgba(1, 0.2, 0.12), [1, 0.14, 0.05]],
        [rgba(1, 0.75, 0.3), [1, 0.6, 0.2]],
        [rgba(0.35, 1, 0.4), [0.2, 1, 0.25]],
        [rgba(0.4, 0.55, 1), [0.25, 0.4, 1]],
        [rgba(0.95, 0.95, 1), [0.9, 0.95, 1]],
        [rgba(0.9, 0.35, 1), [0.7, 0.2, 1]],
      ],
      [c, l] = tint[Math.floor(rnd() * tint.length)],
      [c2] = tint[Math.floor(rnd() * tint.length)];
    let t = 0;
    this.during(T, dt => {
      t += dt;
      const x = Math.min(1, t / T),
        e = 1 - (1 - x) ** 2,
        at = v3.lerp(from, to, e);
      bits.add({
        kind: BIT.spark,
        n: 90 * dt,
        p: at,
        spread: 2.5,
        vel: [0, 6 * (1 - x), 0],
        size: 0.05,
        vary: 0.4,
        life: 0.5,
        span: dt,
      });
    });
    this.later(T, () => {
      const big = 0.8 + rnd() * 0.5;
      bits.add({
        kind: BIT.star,
        n: 230 * big,
        p: to,
        dir: UP,
        speed: 0,
        spread: 52 * big,
        radius: 1.5,
        size: 0.34,
        vary: 0.25,
        life: 2.5,
        col: c,
      });
      bits.add({
        kind: BIT.star,
        n: 90 * big,
        p: to,
        spread: 26 * big,
        radius: 1,
        size: 0.3,
        vary: 0.25,
        life: 2,
        col: c2,
      });
      puffs.add({
        kind: PUFF.vapour,
        n: 26,
        p: to,
        spread: 9,
        radius: 7,
        size: 4,
        life: 7,
        tau: 0.12,
        grow: 1.6,
        col: rgba(0.6, 0.6, 0.62),
      });
      this.flash(to, l, 260000 * big, 420, 1.1);
    });
  }
}
