/** The missions without the picture: city data, a kinematic car, stand-ins for input and HUD that write down what
 *  happened. Used by tools/test/missions*.mjs in Node and by lab/missions_a.html?sim=1, so a mission can be driven end to
 *  end in a second or two. */
import type { Action, CityApi, Ctx, HudApi, InputApi, PlayerApi, TrafficAgent } from '../game/api';
import type { Vec3 } from '../core/math';
import { clamp, damp, quat, wrapPi } from '../core/math';
import { createContext, stepFrame } from '../game/context';
import { createWeather } from '../game/weather';
import { loadCity } from '../city/data';
import { Ground, Hoods, Roads } from '../city/query';
import { signalState } from '../city/signals';

/** CityApi from the data files alone: no tiles, no buildings, coarse ground */
export async function simCity(ctx: Ctx, base = '/city_test'): Promise<CityApi> {
  const D = await loadCity(base),
    G = new Ground(D.terrain, D.index),
    roads = new Roads(D.edges, D.lanes),
    hoods = new Hoods(D.hoods, D.index.bounds),
    pois = new Map(D.pois.map(p => [p.id, p]));
  // height from the street itself, but only from one that a car at this height can be on: the coarse terrain knows
  // nothing about decks, and a street below a bridge is not the bridge
  const ground = (x: number, z: number, y?: number) => {
    const g = G.at(x, z, y),
      want = y ?? g.y,
      h = roads.road(x, z, want, 30);
    return h && h.dist < h.edge.width && Math.abs(h.pos[1] - want) < 3
      ? { ...g, y: h.pos[1], deck: h.edge.layer > 0 }
      : y === undefined
        ? g
        : { ...g, y: Math.abs(g.y - y) < 3 ? g.y : y };
  };
  return {
    ...ctx.city,
    edges: D.edges,
    nodes: D.nodes,
    lanes: D.lanes,
    signals: D.signals,
    pois: D.pois,
    hoods: D.hoods,
    stops: D.stops,
    lines: D.lines,
    walkNodes: D.walkNodes,
    walkEdges: D.walkEdges,
    map: D.map,
    bounds: D.index.bounds,
    ready: true,
    ground,
    nearestRoad: (x, z, y, d) => roads.road(x, z, y, d),
    nearestLane: (x, z, y, w, d) => roads.lane(x, z, y, w, d),
    hoodAt: (x, z) => hoods.at(x, z),
    poi: id => pois.get(id),
    signalState: (s, g) => signalState(D.signals, s, g, ctx.time),
  };
}

/** A point on wheels with the numbers of the real car: 386 kW, 1.25 g of tyre, no suspension, no walls. */
export class SimCar {
  private yawRate = 0;
  private long = 0;
  private held = 0;
  private back = false;
  readonly tyre = 12.3;

  constructor(private ctx: Ctx) {
    const p = ctx.player;
    p.fixed = h => this.step(h);
    p.teleport = (pos, yaw, speed = 0) => {
      p.pos = [...pos];
      p.yaw = yaw;
      p.quat = quat.fromYaw(yaw);
      p.speed = speed;
      this.yawRate = this.long = 0;
      this.write();
    };
    (p as any).steerFor = (k: number) => clamp(k * 6, -1, 1);
  }

  private write() {
    const p = this.ctx.player,
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    p.vel = [-s * p.speed, 0, -c * p.speed];
  }

  private step(h: number) {
    const p = this.ctx.player,
      I = this.ctx.input,
      v = p.speed,
      on = p.control,
      grip = this.tyre * (1 - 0.3 * this.ctx.r.env.weather.wetness) * (1 - 0.6 * this.ctx.r.env.weather.snow);
    // as in the real car: the brake held at a standstill is the reverse gear, the throttle brings first gear back
    if (on < 1 || I.brake < 0.1) this.held = 0;
    if (!this.back && on === 1 && v < 0.6 && I.brake > 0.3 && I.throttle < 0.1) this.back = (this.held += h) > 0.12;
    else if (this.back && (on < 1 || (v > -0.8 && I.throttle > 0.1 && I.brake < 0.1))) this.back = false;
    const gas = (this.back ? I.brake : I.throttle) * on,
      pedal = this.back ? I.throttle : I.brake,
      stop = on < 1 ? Math.max(pedal * on, 0.35) : pedal,
      drive = (this.back ? -0.4 : 1) * gas * Math.min(grip * 0.82, 266 / Math.max(6, Math.abs(v))),
      brakes = (stop > 0.02 ? stop * grip * 0.95 : 0) + (I.handbrake * on > 0.5 ? grip * 0.5 : 0),
      drag = 0.00048 * v * v + 0.12 + (gas < 0.05 ? 0.5 : 0);
    let a = drive - Math.sign(v) * drag - Math.sign(v) * brakes;
    if (Math.abs(v) < 0.4 && gas < 0.1) {
      p.speed = 0;
      a = 0;
    }
    this.long = damp(this.long, a, 25, h);
    const k = clamp(I.steer * on, -1, 1) / 6,
      cap = Math.sqrt(Math.max(1, grip * grip - this.long * this.long * 0.8)),
      want = clamp(k * p.speed, -cap / Math.max(3, Math.abs(p.speed)), cap / Math.max(3, Math.abs(p.speed)));
    this.yawRate = damp(this.yawRate, want, 9, h);
    p.speed = Math.max(-6, p.speed + this.long * h);
    p.yaw = wrapPi(p.yaw + this.yawRate * h);
    const s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      x = p.pos[0] - s * p.speed * h,
      z = p.pos[2] - c * p.speed * h,
      lat = -this.yawRate * p.speed; // to the right
    p.pos = [x, p.pos[1], z];
    p.quat = quat.fromYaw(p.yaw);
    this.write();
    p.accel = [-s * this.long + c * lat, 0, -c * this.long - s * lat];
    p.odometer += Math.abs(p.speed) * h;
    p.throttle = gas;
    p.brake = stop;
    p.steer = I.steer;
    if ((this.n = (this.n + 1) % 12) === 0) p.pos[1] = this.ctx.city.ground(x, z, p.pos[1]).y;
  }

  private n = 0;
}

/** Keys pressed by code instead of a person. */
export class SimInput implements InputApi {
  name = 'input';
  steer = 0;
  throttle = 0;
  brake = 0;
  handbrake = 0;
  look = { x: 0, y: 0 };
  device = 'keyboard' as const;
  readonly down = new Set<Action>();
  private fresh = new Set<Action>();
  private now = new Set<Action>();

  press(a: Action) {
    if (!this.down.has(a)) {
      this.down.add(a);
      this.fresh.add(a);
    }
  }

  release(a: Action) {
    this.down.delete(a);
  }

  update() {
    this.now = this.fresh;
    this.fresh = new Set();
  }

  pressed(a: Action) {
    return this.now.has(a);
  }

  held(a: Action) {
    return this.down.has(a);
  }

  rumble() {}

  label(a: Action) {
    return a;
  }
}

export interface SimLog {
  t: number;
  kind: 'say' | 'objective' | 'toast' | 'results' | 'sound' | 'event';
  text: string;
}

export function simHud(
  ctx: Ctx,
  log: SimLog[],
  answer: () => 'retry' | 'continue' = () => 'continue',
): HudApi & { clock: string | null; meters: Map<string, string> } {
  const add = (kind: SimLog['kind'], t: string) => log.push({ t: +ctx.time.toFixed(2), kind, text: t });
  let goal: string | null = null;
  const H = {
    name: 'hud',
    visible: true,
    clock: null as string | null,
    meters: new Map<string, string>(),
    toast: (a: string, b?: string) => add('toast', b ? `${a}: ${b}` : a),
    subtitle: (w: string, l: string) => {
      if (l) add('say', `${w}: ${l}`);
    },
    fade: async () => {},
    objective: (t: string | null) => {
      if (t !== goal) {
        goal = t;
        if (t) add('objective', t);
      }
    },
    timer: (t: string | null) => {
      H.clock = t;
    },
    meter: (i: string, l: string | null, v = 0) => {
      if (l === null) H.meters.delete(i);
      else H.meters.set(i, `${l} ${Math.round(v * 100)}`);
    },
    results: async (o: { title: string; medal?: string; lines: [string, string][] }) => {
      add('results', `${o.title} [${o.medal ?? 'no medal'}] ${o.lines.map(l => l.join(' ')).join(' | ')}`);
      return answer();
    },
  };
  return H;
}

export interface Sim {
  ctx: Ctx;
  log: SimLog[];
  input: SimInput;
  /** run n frames of 1/60 s */
  run(frames: number, each?: () => boolean | void): Promise<number>;
  cars: TrafficAgent[];
}

/** A whole game context without a GPU. `modules` are the ones under test, in update order after input and car. */
export async function createSim(base: string, make: (ctx: Ctx) => Promise<any[]> | any[]): Promise<Sim> {
  const env = {
      hour: 14,
      doy: 172,
      timeScale: 0,
      weather: {
        wetness: 0,
        rain: 0,
        snow: 0,
        snowfall: 0,
        fog: 0,
        puddles: 0,
        clouds: 0.2,
        overcast: 0,
        lightning: 0,
      },
    },
    r: any = { env, camera: {}, modules: {}, render() {} },
    log: SimLog[] = [],
    ctx = createContext(null as any, r, { width: 1280, height: 720, addEventListener() {} } as any, null as any),
    input = new SimInput(),
    cars: TrafficAgent[] = [];
  ctx.input = input;
  ctx.hud = simHud(ctx, log);
  ctx.settings.reduceMotion = true;
  new SimCar(ctx);
  const weather = (ctx.weather = createWeather(ctx));
  ctx.audio.play = id => {
    log.push({ t: +ctx.time.toFixed(2), kind: 'sound', text: id });
  };
  (ctx.traffic as any).agents = cars;
  (ctx.traffic as any).adopt = (a: TrafficAgent) => {
    cars.push(a);
    return () => {
      const i = cars.indexOf(a);
      if (i >= 0) cars.splice(i, 1);
    };
  };
  ctx.traffic.near = (p: Vec3, q: number) => cars.filter(c => Math.hypot(c.pos[0] - p[0], c.pos[2] - p[2]) < q);
  for (const k of ['mission', 'skill', 'enter-hood', 'enter-road'] as const)
    ctx.bus.on(k, (e: any) => {
      if (k !== 'enter-road')
        log.push({ t: +ctx.time.toFixed(2), kind: 'event', text: `${k} ${Object.values(e).join(' ')}` });
    });
  const mods = await make(ctx),
    all = [input, weather, ctx.player as PlayerApi, ...mods];
  for (const m of mods) await m.init?.();
  ctx.city = await simCity(ctx, base);
  ctx.bus.emit('city', {});
  const st = { acc: 0 };
  return {
    ctx,
    log,
    input,
    cars,
    async run(n, each) {
      for (let i = 0; i < n; i++) {
        stepFrame(ctx, all as any, st, 1 / 60);
        if (env.timeScale > 0) env.hour = (env.hour + env.timeScale / 60) % 24;
        await tick();
        if (each?.()) return i;
      }
      return n;
    },
  };
}

/** let every promise that is ready run */
const tick = () => new Promise<void>(f => (typeof setImmediate === 'function' ? setImmediate(f) : setTimeout(f, 0)));
declare function setImmediate(f: () => void): unknown;
