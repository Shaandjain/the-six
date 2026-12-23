/** What plays behind the title: the car drives itself into the city in the low sun of the evening and is filmed like a
 *  car film, with hard cuts every eight to ten seconds. From the loading screen it starts on the Gardiner with the
 *  skyline dead ahead (game-feel.md 16); coming back from a drive it stays where the car is. "Drive" hands the car over
 *  while it rolls. */
import { aim, noise, Spring } from '../camera/spring';
import { Autopilot, engage } from '../game/autopilot';
import type { Ctx } from '../game/api';
import type { PlayerInput } from '../game/input';
import { DEG, quat, v3, wrapPi, type Vec3 } from '../core/math';
import { prefs, wait } from './dom';
import { height, sunTimes } from './sky';

/** hour of the evening at which the sun stands this many degrees high */
const GOLD = 6.5;

export function goldenHour(doy: number) {
  let h = sunTimes(doy).set;
  while (h > 13 && height(h, doy) < GOLD) h -= 1 / 60;
  return h;
}

/** lens in mm; the eye and the point it looks at in metres from the car (right, up, back); how far the eye drifts in a
 *  second; seconds */
type Take = [mm: number, eye: Vec3, at: Vec3, drift: Vec3, len: number];
/** This one finds lens and distance by itself: the car at the bottom, the tip of the tower at the top. */
const TOWER: Take = [0, [0.5, 1.4, 15], [0, 0, 0], [0, 0, 0], 9];

const CITYBOUND: Take[] = [
  TOWER,
  [35, [-2.6, 0.55, 5.6], [2.2, 1.7, -9], [0, 0, -0.2], 8], // low beside the rear wheel, on the sunny side
  [24, [-1.5, 9, 16], [0, 2.6, -14], [0, -0.35, -0.6], 9], // from above, coming down
  [40, [2.4, 0.5, -5.2], [-0.6, 1.1, 4], [0, 0, -0.15], 8], // from the front, against the sun
  [24, [-1.7, 0.7, 1.6], [-0.7, 0.9, -8], [0, 0, -0.05], 7], // along the flank, the road rushing by
  [85, [1.4, 0.9, -17], [0.2, 0.95, 4], [0, 0, -0.3], 8], // a long lens from the car in front
];

/** the Flatiron with the bank towers behind it, then close to the car */
const OLD_TOWN: Take[] = [
  [50, [1.4, 1.5, 12], [-0.6, 6, -60], [0, 0, -0.2], 9],
  CITYBOUND[1],
  CITYBOUND[3],
  CITYBOUND[4],
];

/** Where the film goes, one place after the other. A drive that was interrupted by the title has no takes and is shot
 *  by the film camera of the game. */
interface Place {
  from: [x: number, z: number, yaw: number];
  to: [x: number, z: number, yaw: number];
  /** m/s */
  cap: number;
  takes: Take[];
}

const PLACES: Place[] = [
  // the Gardiner from the Humber to the Don
  { from: [-3591, 958, -1.49], to: [1300, 970, -1.55], cap: 25, takes: CITYBOUND },
  { from: [707, 543, 1.74], to: [-195, 580, 1.57], cap: 12, takes: OLD_TOWN }, // Front and Wellington toward the towers
];

export class Flight {
  on = false;
  private pilot: Autopilot;
  private hands: (() => void) | null = null;
  private undo = () => {};
  private still = 0;
  private grace = 0;
  private rest = 0;
  private seed = Date.now() % 9973;
  private off: (() => void)[] = [];
  private at = -1;
  private moving = 0;
  private takes: Take[] | undefined;
  private take = 0;
  private t = 1e9;
  private hidden = 0;
  private clock = 0;
  private yaw = new Spring();
  private slope = new Spring();

  /** `cover`: share of the window that the wall takes away at the bottom */
  constructor(
    private ctx: Ctx,
    private cover: () => number,
  ) {
    this.pilot = new Autopilot(ctx);
    for (const e of ['teleport', 'mission', 'reset'] as const)
      this.off.push(
        ctx.bus.on(e, () => {
          if (!this.on) this.letGo();
        }),
      );
  }

  private lane([x, z, yaw]: Place['from']) {
    const h = this.ctx.city.nearestLane(x, z, undefined, yaw, 40);
    return h && { pos: [...h.pos] as Vec3, yaw: h.yaw };
  }

  /** a place given in the address (tests, labs) is respected */
  private get free() {
    return !new URLSearchParams(location.search).has('at');
  }

  /** While the last things load, the first place of the film can load too. */
  ahead() {
    const l = this.free && !new URLSearchParams(location.search).has('drive') && this.lane(PLACES[0].from);
    if (l) void this.ctx.city.prefetch(l.pos);
  }

  /** Resolves when there is something to see. `fresh`: straight from the loading screen, nobody has driven anywhere
   *  yet. */
  async start(fresh: boolean) {
    if (this.on) return;
    const { ctx } = this,
      cam = ctx.camera,
      own = Object.hasOwn(cam, 'update') ? cam.update : undefined,
      step = cam.update?.bind(cam);
    this.on = true;
    this.still = 0;
    this.at = -1;
    this.takes = undefined;
    if (!new URLSearchParams(location.search).has('hour')) ctx.weather.setHour(goldenHour(ctx.r.env.doy));
    ctx.weather.dayRate = 0;
    cam.mode = 'cinematic';
    ctx.r.camera.cut = true;
    if (step)
      cam.update = (dt: number, real: number) => {
        const c = ctx.r.camera,
          cut = c.cut;
        step(dt, real);
        if (cam.mode !== 'cinematic') return;
        if (this.takes) {
          c.cut = cut;
          this.shoot(this.takes, dt);
        }
        this.raise(); // the game's film camera goes on cutting underneath: not our cuts
      };
    this.undo = () => {
      if (own) cam.update = own;
      else delete (cam as { update?: unknown }).update;
    };
    this.hands ??= engage(ctx, this.pilot);
    if (fresh && this.free) {
      ctx.player.control = 0;
      await Promise.race([this.move(0), wait(15000)]);
    }
    if (!this.on) return;
    ctx.player.control = 1;
    if (this.pilot.done) this.go();
  }

  // ---------------------------------------------------------------- where
  /** The next place loads while the car still drives through this one, then a hard cut. */
  private async move(i: number) {
    const { ctx } = this,
      P = PLACES[i],
      a = this.lane(P.from),
      b = this.lane(P.to),
      n = ++this.moving;
    if (!a || !b) return;
    await ctx.city.prefetch(a.pos);
    if (n !== this.moving || !this.on) return;
    const { pos, yaw } = a;
    ctx.player.teleport(pos, yaw, P.cap);
    ctx.r.camera.cut = true;
    ctx.bus.emit('teleport', { pos, yaw });
    this.at = i;
    this.takes = P.takes;
    this.take = -1;
    this.t = 1e9;
    this.moving = 0;
    this.still = 0;
    if (!this.pilot.to(b.pos, { cap: P.cap, lateral: 4.5, braking: 3.5, reds: true, through: true })) this.go();
  }

  private rnd() {
    return (this.seed = (this.seed * 16807 + 11) % 2147483647) / 2147483647;
  }

  /** Somewhere worth seeing, a few streets on. A search costs up to 30 ms, so after one that found nothing there is a
   *  pause. */
  private go() {
    const { ctx } = this,
      p = ctx.player.pos;
    this.rest = 3;
    if (!p.every(Number.isFinite)) return;
    const all = ctx.city.pois.filter(q => {
      const d = Math.hypot(q.pos[0] - p[0], q.pos[2] - p[2]);
      return d > 500 && d < 2200 && Math.hypot(q.pos[0], q.pos[2]) < 2400;
    });
    for (let i = 0; i < 3 && all.length; i++) {
      const q = all.splice(Math.floor(this.rnd() * all.length), 1)[0];
      if (this.pilot.to(q.pos, { cap: 14, lateral: 4.5, braking: 3.5, reds: true })) return;
    }
  }

  // ---------------------------------------------------------------- how it is filmed
  /** The car's own frame without its nervousness: a point (right, up, back) of a take in the world. */
  private spot(o: Vec3): Vec3 {
    const p = this.ctx.player.pos,
      f = aim(this.yaw.x, this.slope.x),
      y = this.yaw.x;
    return [
      p[0] + Math.cos(y) * o[0] - f[0] * o[2],
      p[1] + o[1] - f[1] * o[2],
      p[2] - Math.sin(y) * o[0] - f[2] * o[2],
    ];
  }

  /** Nothing between lens and car, and nothing in the lens's own way for the next half second: bridges over the
   *  Gardiner, lamp posts, a truck. */
  private clear(eye: Vec3) {
    const { player: p, physics: W } = this.ctx,
      d = v3.sub([p.pos[0], p.pos[1] + 0.8, p.pos[2]], eye),
      l = v3.len(d),
      v = Math.max(3, v3.len(p.vel)),
      f = v3.scale(p.vel, 1 / v);
    return (
      !W.ray(eye, v3.scale(d, 1 / l), Math.max(0.1, l - 2.8), ['ground', 'building', 'car']) &&
      !W.ray(eye, f, v * 0.6, ['ground', 'building', 'prop']) &&
      !W.ray(eye, f, 3, ['car'])
    );
  }

  /** Eye, direction and lens of a take at this moment, null when it cannot be had here. */
  private rig(k: Take): { eye: Vec3; d: Vec3; mm: number } | null {
    const [mm, at, look, drift] = k;
    if (k !== TOWER) {
      const eye = this.spot(v3.add(at, v3.scale(drift, this.t)));
      return { eye, d: v3.norm(v3.sub(this.spot(look), eye)), mm };
    }
    // car and tower in one picture: the lens opens, comes closer and turns halfway until the tip fits above the car
    const t = this.ctx.city.poi('cn-tower')?.pos,
      p = this.ctx.player.pos;
    if (!t) return null;
    const dx = t[0] - p[0],
      dz = t[2] - p[2],
      side = wrapPi(Math.atan2(-dx, -dz) - this.yaw.x);
    if (Math.abs(side) > 0.6) return null;
    const high = Math.atan2(t[1] + 553 - p[1] - at[1], Math.hypot(dx, dz));
    let back = at[2],
      low = 0,
      lens = mm;
    for (let i = 0; i < 4; i++) {
      low = Math.atan(at[1] / (back - 2.3));
      lens = 12 / Math.tan((high + low + 0.06) / 2);
      back = Math.max(7, Math.min(17, lens * 0.23));
    }
    return { eye: this.spot([at[0], at[1], back]), d: aim(this.yaw.x + side / 2, (high - low) / 2 - 0.008), mm: lens };
  }

  private shoot(T: Take[], dt: number) {
    const { ctx } = this,
      p = ctx.player,
      c = ctx.r.camera,
      up = Math.asin(Math.max(-1, Math.min(1, quat.rot(p.quat, [0, 0, -1])[1])));
    this.t += dt;
    this.clock += dt;
    this.yaw.x = p.yaw + wrapPi(this.yaw.x - p.yaw);
    this.yaw.to(p.yaw, 2.6, dt);
    this.slope.to(up, 2.6, dt);
    const now = T[this.take];
    let r = now ? this.rig(now) : null;
    this.hidden = r && this.clear(r.eye) ? 0 : this.hidden + dt;
    if (!r || this.t > now[4] || this.hidden > 0.35) {
      this.yaw.set(p.yaw);
      this.slope.set(up);
      this.t = this.hidden = 0;
      c.cut = true;
      for (let i = 1; i <= T.length; i++) {
        const n = (this.take + i) % T.length,
          x = this.rig(T[n]);
        if (x && (i === T.length || this.clear(x.eye))) {
          r = x;
          this.take = n;
          break;
        }
      }
    }
    if (!r) return;
    const { eye, d, mm } = r,
      q = this.clock * 0.35,
      w = 0.012 / mm,
      s = v3.norm(v3.cross(d, [0, 1, 0])); // somebody holds this camera, quite well
    c.pos = eye;
    c.target = v3.add(
      eye,
      v3.scale(v3.norm(v3.add(d, v3.add(v3.scale(s, noise(q, 1) * w * 4), [0, noise(q, 2) * w * 3, 0]))), 10),
    );
    c.up = [0, 1, 0];
    c.fovY = 2 * Math.atan(12 / mm);
    c.near = 0.12;
  }

  /** The wall hides the lower part of the window: widen the lens and tip it down until the same picture fits above the
   *  wall. */
  private raise() {
    const c = this.ctx.r.camera,
      b = Math.min(0.6, this.cover());
    if (b < 0.02) return;
    const f = v3.norm(v3.sub(c.target, c.pos)),
      up = v3.norm(v3.cross(v3.cross(f, c.up), f)),
      t = Math.tan(c.fovY / 2) / (1 - b),
      a = Math.atan(b * t);
    c.fovY = 2 * Math.atan(t);
    c.target = v3.add(c.pos, v3.scale(v3.sub(v3.scale(f, Math.cos(a)), v3.scale(up, Math.sin(a))), 10));
  }

  // ---------------------------------------------------------------- per frame, and the end
  update(real: number) {
    const { ctx } = this,
      I = ctx.input as PlayerInput,
      p = ctx.player;
    if (this.on) {
      if (ctx.mode !== 'title' || p.control === 0) return;
      this.still = Math.abs(p.speed) < 0.4 ? this.still + real : 0;
      this.rest -= real;
      const over = this.pilot.done || this.still > 40;
      if (this.at < 0) {
        if (over && this.rest <= 0) {
          this.still = 0;
          this.go();
        }
      } else if (!this.moving && (over || this.pilot.left < 300)) void this.move((this.at + 1) % PLACES.length);
      return;
    }
    if (!this.hands) return;
    this.grace += real;
    if (
      (['throttle', 'brake', 'steerLeft', 'steerRight', 'handbrake'] as const).some(b => I.held?.(b as never)) ||
      (I.device === 'gamepad' && this.grace > 1 && (I.idle ?? 9) < 0.05)
    )
      this.letGo();
  }

  private letGo() {
    this.hands?.();
    this.hands = null;
  }

  /** The player takes over. From close by the camera swings behind the car, from further away it cuts. The pilot keeps
   *  the car on the road until the first key. */
  release() {
    if (!this.on) return;
    this.on = false;
    this.moving = 0;
    const { ctx } = this,
      cam = ctx.camera,
      c = ctx.r.camera;
    this.undo();
    ctx.weather.dayRate = prefs.dayRate;
    this.grace = 0;
    ctx.player.control = 1;
    cam.mode = 'chase';
    if (v3.dist(c.pos, ctx.player.pos) < 14 && !ctx.settings.reduceMotion) {
      const pose = { pos: [...c.pos] as Vec3, target: [...c.target] as Vec3, fov: c.fovY / DEG };
      cam.script([
        { t: 0, ...pose },
        { t: 0.03, ...pose },
      ]);
    } else c.cut = true;
  }
}
