import { clamp, quat, smoothstep, v3, type Vec3 } from '../core/math';
import type { Ctx, TrafficAgent, WheelState } from '../game/api';
import type { SurfaceTag } from '../materials/table';
import type { FxGpu } from './gpu';
import { BIT, PUFF } from './pool';
import { TRACK, type Skids } from './skids';
import { rgba } from './util';

const RADIUS = [0.35, 0.35, 0.367, 0.367],
  HALF = [0.137, 0.137, 0.167, 0.167],
  UP: Vec3 = [0, 1, 0];

/** Ground that comes loose: colours of the dust (linear), how easily it rises */
const LOOSE: Partial<Record<SurfaceTag, { col: number; col2: number; dust: number }>> = {
  dirt: { col: rgba(0.42, 0.32, 0.22), col2: rgba(0.35, 0.27, 0.19), dust: 1 },
  gravel: { col: rgba(0.46, 0.43, 0.38), col2: rgba(0.4, 0.37, 0.33), dust: 0.9 },
  grass: { col: rgba(0.3, 0.26, 0.16), col2: rgba(0.24, 0.24, 0.13), dust: 0.45 },
  snow: { col: rgba(0.9, 0.92, 0.95), col2: rgba(0.86, 0.89, 0.93), dust: 1 },
};

const SMOKE = rgba(0.82, 0.82, 0.84),
  SMOKE2 = rgba(0.72, 0.72, 0.745),
  SPRAY = rgba(0.84, 0.87, 0.9),
  SPRAY2 = rgba(0.74, 0.77, 0.8),
  POWDER = rgba(0.9, 0.92, 0.95);

/** What tyres do to the ground and to the air: smoke, dust, spray, powder snow and the marks they leave. The player's
 *  wheels are followed one by one, traffic by its rear axle. */
export class Tyres {
  /** Share of the fine mist behind tyres (spray, powder snow). Switched off with 0: the puffs look like cotton balls
   *  until they are born per metre (docs/modules/fx.md). Drops and clods still fly. */
  mist = 0;
  /** water on the tread, 0..1 */
  private wet = [0, 0, 0, 0];
  private roof = 0;
  private look = 0;
  private last: (Vec3 | null)[] = [null, null, null, null];

  constructor(
    private ctx: Ctx,
    private g: FxGpu,
    private skids: Skids,
  ) {}

  clear() {
    this.last.fill(null);
    this.look = 0;
  }

  update(dt: number) {
    const { ctx } = this,
      p = ctx.player,
      W = ctx.r.env.weather;
    if ((this.look -= dt) <= 0) {
      this.look = 0.2;
      this.roof = ctx.city.covered(p.pos) ? 1 : 0;
    }
    const open = 1 - 0.9 * this.roof,
      wet = W.wetness * open,
      snow = W.snow * open;
    p.wheels.forEach((w, i) => this.wheel(i, w, dt, wet, snow));
    this.traffic(dt, W.wetness, W.snow);
    this.skids.sweep(ctx.r.env.seconds);
  }

  private wheel(i: number, w: WheelState, dt: number, wet: number, snow: number) {
    const {
        ctx,
        g: { puffs, bits },
      } = this,
      p = ctx.player,
      now = ctx.r.env.seconds,
      c = w.contactPos,
      was = this.last[i] ?? c;
    this.last[i] = w.contact ? [...c] : null;
    if (!w.contact || (p as { rewinding?: number }).rewinding) {
      this.skids.lay(i, 0, c, UP, 0, 0, now);
      return;
    }
    // how the rubber moves over the ground: the body carries the contact patch along, the turning wheel takes its
    // surface back
    const fwd = quat.rot(p.quat, [-Math.sin(w.steer), 0, -Math.cos(w.steer)]),
      axle = v3.norm(v3.cross(fwd, w.normal)),
      patch = v3.add(p.vel, v3.cross(p.angVel, v3.sub(c, [p.pos[0], p.pos[1] + 0.45, p.pos[2]]))),
      v = v3.len(patch),
      slip = v3.sub(patch, v3.scale(fwd, w.omega * RADIUS[i])),
      s = v3.len(slip);
    const load = clamp(w.load / 4200, 0.15, 1.35),
      loose = snow > 0.25 ? LOOSE.snow : LOOSE[w.tag],
      hot = smoothstep(0.12, 0.7, w.slide) * load,
      at: Vec3 = [c[0], c[1] + 0.07, c[2]],
      from: Vec3 = [was[0], was[1] + 0.07, was[2]],
      span = dt;

    // ---- the mark on the ground, as wide as the tyre is across its way
    const way = v > 0.8 ? v3.norm(patch) : fwd,
      side = v3.norm(v3.cross(way, w.normal)),
      half = HALF[i] * Math.abs(v3.dot(axle, side)) + 0.075 * Math.abs(v3.dot(fwd, side));
    this.wet[i] = wet > 0.25 ? 1 : this.wet[i] * Math.exp((-v * dt) / 9);
    let kind: number = TRACK.rubber,
      k = hot * smoothstep(0.5, 3, s) * (1 - 0.75 * wet) * 0.95;
    if (loose) {
      kind = snow > 0.25 ? TRACK.snow : TRACK.dirt;
      k = kind === TRACK.snow ? clamp(0.45 + 0.4 * load * snow + hot) : clamp(0.12 + hot) * smoothstep(0.3, 2, v + s);
    } else if (k < 0.08 && this.wet[i] > 0.03) {
      kind = TRACK.water;
      k = this.wet[i] * smoothstep(0.2, 3, v) * (wet > 0.25 ? 0.75 : 1);
    }
    this.skids.lay(i, kind, c, side, half, k, now);

    // ---- what flies up
    const burn = loose ? 0 : smoothstep(1.4, 7.5, s) * smoothstep(0.16, 0.62, w.slide) * load * (1 - wet);
    if (burn > 0.015) {
      puffs.add({
        kind: PUFF.tyre,
        n: 78 * burn * dt,
        p: from,
        q: at,
        vel: v3.add(v3.scale(slip, 0.3), v3.scale(patch, 0.08)),
        spread: 0.5 + 0.05 * s,
        dir: UP,
        speed: 0.7,
        cone: 0.9,
        radius: 0.12,
        size: 0.17,
        vary: 0.35,
        life: 3 + 1.8 * burn,
        tau: 1.9 * (0.35 + 0.65 * burn),
        grow: 0.95,
        heat: 0.55,
        ground: c[1],
        col: SMOKE,
        col2: SMOKE2,
        span,
      });
      puffs.add({
        kind: PUFF.tyre,
        n: 24 * burn * dt,
        p: v3.lerp(from, w.pos, 0.9),
        q: v3.lerp(at, w.pos, 0.9),
        vel: v3.scale(patch, 0.75),
        spread: 0.6,
        dir: v3.norm(v3.add(v3.scale(axle, i & 1 ? 1 : -1), [0, 0.9, 0])),
        speed: 0.9,
        cone: 0.5,
        radius: 0.2,
        size: 0.18,
        life: 1.8,
        tau: 0.9 * burn,
        grow: 0.9,
        heat: 0.5,
        ground: c[1],
        col: SMOKE,
        col2: SMOKE2,
        span,
      });
    }
    if (loose) {
      const roll = smoothstep(2.5, 17, v),
        up = loose.dust * (loose === LOOSE.snow ? 0.4 + snow : 1 - 0.8 * wet),
        much = (0.3 * roll + hot * smoothstep(1, 6, s)) * up;
      if (much > 0.01)
        puffs.add({
          kind: loose === LOOSE.snow ? PUFF.snow : PUFF.dust,
          n: 62 * much * dt * (loose === LOOSE.snow ? this.mist : 1),
          p: from,
          q: at,
          vel: v3.add(v3.scale(slip, 0.32), v3.scale(patch, 0.3)),
          spread: 0.6 + 0.04 * v,
          dir: UP,
          speed: 1.2,
          cone: 0.9,
          radius: 0.15,
          size: 0.2,
          vary: 0.4,
          life: 2.6,
          tau: 1.1,
          grow: 0.9,
          heat: 0.1,
          ground: c[1],
          col: loose.col,
          col2: loose.col2,
          span,
        });
      const clods = 0.1 * roll + hot * smoothstep(1.5, 7, s);
      if (clods > 0.02)
        bits.add({
          kind: loose === LOOSE.snow ? BIT.snow : BIT.dirt,
          n: 110 * clods * dt,
          p: from,
          q: at,
          vel: v3.add(v3.scale(slip, 0.5), v3.scale(patch, 0.25)),
          spread: 1,
          dir: UP,
          speed: 2.6,
          cone: 0.7,
          radius: 0.08,
          size: loose === LOOSE.snow ? 0.012 : 0.013,
          vary: 1.1,
          life: 1.6,
          col: loose.col,
          col2: loose.col2,
          span,
        });
    } else if (wet > 0.15) this.spray(from, at, w.pos, patch, fwd, i > 1 ? 1 : 0.5, wet, dt, c[1], 1);
  }

  /** Water thrown by one tyre: drops off the tread, and the finer part that hangs in the wake as a grey veil */
  private spray(
    from: Vec3,
    at: Vec3,
    hub: Vec3,
    vel: Vec3,
    fwd: Vec3,
    k: number,
    wet: number,
    dt: number,
    ground: number,
    near: number,
  ) {
    const { puffs, bits } = this.g,
      v = v3.len(vel),
      film = wet * (0.55 + this.ctx.r.env.weather.puddles * 0.9),
      veil = film * smoothstep(5, 27, v) * k,
      back = v3.scale(fwd, -1),
      low = (a: Vec3): Vec3 => [a[0] + back[0] * 0.3, a[1] + 0.12, a[2] + back[2] * 0.3];
    if (veil > 0.01)
      puffs.add({
        kind: PUFF.spray,
        n: 40 * veil * dt * this.mist,
        p: low(from),
        q: low(at),
        vel: v3.scale(vel, 0.52),
        spread: 0.8 + 0.05 * v,
        dir: UP,
        speed: 0.8 + 0.05 * v,
        cone: 0.7,
        radius: 0.16,
        size: 0.2,
        vary: 0.35,
        life: 1.5,
        tau: 0.42 + 0.4 * veil,
        grow: 1.15,
        heat: 0,
        ground,
        col: SPRAY,
        col2: SPRAY2,
        span: dt,
      });
    const fling = film * smoothstep(2, 14, v) * k * near;
    if (fling > 0.02)
      bits.add({
        kind: BIT.drop,
        n: 210 * fling * dt,
        p: v3.lerp(from, hub, 0.35),
        q: v3.lerp(at, hub, 0.35),
        vel: v3.scale(vel, 0.72),
        spread: 0.7,
        dir: v3.norm(v3.add(back, [0, 0.9, 0])),
        speed: 0.35 * v,
        cone: 0.45,
        radius: 0.16,
        size: 0.004,
        vary: 0.9,
        life: 0.8,
        span: dt,
      });
  }

  private traffic(dt: number, wet: number, snow: number) {
    const { ctx, skids } = this;
    if (wet < 0.15 && snow < 0.15) return;
    const c = ctx.r.camera.pos,
      now = ctx.r.env.seconds;
    for (const a of ctx.traffic.near(c, 95)) {
      const v = v3.len(a.vel);
      if (v < 1 || a.kind === 'cyclist' || a.kind === 'courier') continue;
      const d = v3.dist(a.pos, c);
      this.axle(a, v, d, dt, wet, snow);
      if (d < 70) this.tracks(a, v, wet, snow, now);
    }
    void skids;
  }

  /** cross-sections of the rear axle: one print per side */
  private tracks(a: TrafficAgent, v: number, wet: number, snow: number, now: number) {
    const f: Vec3 = [-Math.sin(a.yaw), 0, -Math.cos(a.yaw)],
      side: Vec3 = [-f[2], 0, f[0]],
      z = a.half[2] - 0.9,
      kind = snow > 0.25 ? TRACK.snow : TRACK.water,
      k = kind === TRACK.snow ? 0.5 + 0.35 * snow : 0.6 * wet * smoothstep(0.5, 3, v);
    for (const s of [-1, 1])
      this.skids.lay(
        16 + a.id * 2 + (s > 0 ? 1 : 0),
        kind,
        [
          a.pos[0] - f[0] * z + side[0] * s * (a.half[0] - 0.17),
          a.pos[1],
          a.pos[2] - f[2] * z + side[2] * s * (a.half[0] - 0.17),
        ],
        side,
        a.half[1] > 1 ? 0.24 : 0.11,
        k,
        now,
      );
  }

  private axle(a: TrafficAgent, v: number, d: number, dt: number, wet: number, snow: number) {
    const f: Vec3 = [-Math.sin(a.yaw), 0, -Math.cos(a.yaw)],
      x: Vec3 = [-f[2], 0, f[0]],
      z = a.half[2] - 0.75,
      big = a.half[1] > 1 ? 1.5 : 1,
      far = 1 - 0.6 * smoothstep(25, 90, d),
      at = (s: number): Vec3 => [
        a.pos[0] - f[0] * z + x[0] * s * a.half[0] * 0.8,
        a.pos[1] + 0.2,
        a.pos[2] - f[2] * z + x[2] * s * a.half[0] * 0.8,
      ];
    const film = wet * (0.55 + ctx_puddles(this.ctx) * 0.9),
      veil = film * smoothstep(4, 24, v) * big,
      powder = snow * smoothstep(3, 17, v) * big;
    if (snow > 0.25) {
      if (powder > 0.02)
        this.g.puffs.add({
          kind: PUFF.snow,
          n: 34 * powder * far * dt * this.mist,
          p: at(-1),
          q: at(1),
          vel: v3.scale(a.vel, 0.45),
          spread: 0.8,
          dir: UP,
          speed: 1,
          cone: 0.8,
          radius: 0.2,
          size: 0.28 * big,
          life: 2.2,
          tau: 0.6 / far,
          grow: 0.9,
          ground: a.pos[1],
          col: POWDER,
          span: 0,
        });
    } else if (veil > 0.02) {
      this.g.puffs.add({
        kind: PUFF.spray,
        n: 56 * veil * far * dt * this.mist,
        p: at(-1),
        q: at(1),
        vel: v3.scale(a.vel, 0.52),
        spread: 0.8 + 0.04 * v,
        dir: UP,
        speed: 0.8 + 0.05 * v,
        cone: 0.7,
        radius: 0.18,
        size: 0.24 * big,
        vary: 0.35,
        life: 1.4,
        tau: (0.4 + 0.3 * veil) / far,
        grow: 1.1,
        ground: a.pos[1],
        col: SPRAY,
        col2: SPRAY2,
        span: 0,
      });
      if (d < 30)
        this.g.bits.add({
          kind: BIT.drop,
          n: 120 * veil * dt,
          p: at(-1),
          q: at(1),
          vel: v3.scale(a.vel, 0.7),
          spread: 1,
          dir: v3.norm([-f[0], 0.9, -f[2]]),
          speed: 0.3 * v,
          cone: 0.45,
          radius: 0.15,
          size: 0.004,
          vary: 0.9,
          life: 0.8,
        });
    }
  }
}

const ctx_puddles = (c: Ctx) => c.r.env.weather.puddles;
