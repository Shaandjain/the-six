/** Builds a Ctx in which every module is a harmless stand-in. Real modules overwrite their slot (`ctx.city =
 *  createCity(ctx)`), so a lab page can run any single module, or any subset, without the others. */
import type { Gpu } from '../gpu/device';
import type { Renderer } from '../render/renderer';
import type { CityApi, Ctx, InputApi, MapShapes, Module, PhysicsApi, PlayerApi, WheelState } from './api';
import type { Vec3 } from '../core/math';
import { blame } from '../core/blame';
import { createBus } from './bus';
import { createSettings } from './settings';

const wheel = (x: number, z: number): WheelState => ({
  pos: [x, 0.35, z],
  spin: 0,
  steer: 0,
  camber: 0,
  omega: 0,
  travel: 0.4,
  load: 3600,
  contact: true,
  contactPos: [x, 0, z],
  normal: [0, 1, 0],
  tag: 'asphalt',
  slipRatio: 0,
  slipAngle: 0,
  slide: 0,
  temp: 60,
});

const noShapes = (): MapShapes => ({ unit: 1, at: new Uint32Array(1), xz: new Int16Array(0), kind: new Uint8Array(0) });

export function createContext(gpu: Gpu, r: Renderer, canvas: HTMLCanvasElement, ui: HTMLElement): Ctx {
  const bus = createBus(),
    flat = { y: 0, n: [0, 1, 0] as Vec3, tag: 'asphalt' as const, deck: false };
  const city: CityApi = {
    name: 'city',
    edges: [],
    nodes: [],
    lanes: [],
    signals: [],
    pois: [],
    hoods: [],
    walkNodes: [],
    walkEdges: [],
    stops: [],
    lines: [],
    map: { buildings: noShapes(), areas: noShapes(), lines: noShapes() },
    ready: true,
    bounds: { min: [-4000, -3600], max: [3000, 1800] },
    ground: () => ({ ...flat }),
    nearestRoad: () => null,
    nearestLane: () => null,
    hoodAt: () => 'Downtown',
    route: () => null,
    poi: () => undefined,
    signalState: () => 2,
    prefetch: async () => {},
    covered: () => false,
  };
  const input: InputApi = {
    name: 'input',
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    pressed: () => false,
    held: () => false,
    look: { x: 0, y: 0 },
    device: 'keyboard',
    rumble: () => {},
    label: a => a,
  };
  const physics = {
    name: 'physics',
    world: null as any,
    addStatic: () => {},
    removeStatic: () => {},
    addProp: () => 0,
    removeProp: () => {},
    ray: (o: Vec3, d: Vec3, max: number) => {
      if (d[1] >= 0) return null;
      const t = -o[1] / d[1];
      return t >= 0 && t <= max
        ? {
            dist: t,
            pos: [o[0] + d[0] * t, 0, o[2] + d[2] * t] as Vec3,
            normal: [0, 1, 0] as Vec3,
            tag: 'asphalt' as const,
            kind: 'ground' as const,
            id: 0,
          }
        : null;
    },
    addVehicleBody: () => {
      let s = {
        pos: [0, 0, 0] as Vec3,
        q: [0, 0, 0, 1] as [number, number, number, number],
        vel: [0, 0, 0] as Vec3,
        dynamic: false,
      };
      return {
        set: (pos: Vec3, q: any, vel: Vec3) => {
          s = { ...s, pos, q, vel };
        },
        get: () => s,
        setDynamic: (on: boolean) => {
          s.dynamic = on;
        },
        remove: () => {},
      };
    },
  } as PhysicsApi;
  const player: PlayerApi = {
    name: 'player',
    pos: [-12, 0, 415],
    quat: [0, 0, 0, 1],
    vel: [0, 0, 0],
    angVel: [0, 0, 0],
    accel: [0, 0, 0],
    speed: 0,
    yaw: 0,
    rpm: 900,
    gear: 1,
    throttle: 0,
    brake: 0,
    clutch: 1,
    steer: 0,
    handbrake: 0,
    engineOn: true,
    drs: 0,
    lights: 1,
    reversing: false,
    indicators: 0,
    airborne: 0,
    driftAngle: 0,
    wheels: [wheel(-0.79, -1.25), wheel(0.79, -1.25), wheel(-0.77, 1.21), wheel(0.77, 1.21)],
    redline: 9000,
    maxGear: 7,
    odometer: 0,
    damage: 0,
    control: 1,
    mass: 1450,
    dims: { length: 4.572, width: 1.9, height: 1.322, wheelbase: 2.457 },
    teleport(p, yaw) {
      this.pos = [...p];
      this.yaw = yaw;
      this.quat = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    },
    reset: () => {},
  };
  slow.scale = 1;
  slow.left = 0;
  const ctx: Ctx = {
    gpu,
    r,
    canvas,
    ui,
    bus,
    settings: createSettings(k => bus.emit('settings', { key: k })),
    input,
    city,
    physics,
    player,
    camera: {
      name: 'camera',
      mode: 'chase',
      next: () => {},
      shake: () => {},
      script: (_p, end) => end?.(),
      fovBoost: 0,
    },
    traffic: {
      name: 'traffic',
      agents: [],
      near: () => [],
      clearAround: () => {},
      density: 0,
      spawn: (kind, pos, yaw) => ({ id: 0, kind, pos, vel: [0, 0, 0], yaw, half: [1, 0.7, 2.3], braking: false }),
      despawn: () => {},
    },
    people: { name: 'people', near: () => [], spawn: () => 0, despawn: () => {}, crowd: () => 0, density: 0 },
    fx: {
      name: 'fx',
      sparks: () => {},
      debris: () => {},
      steam: () => () => {},
      fireworks: () => {},
      marker: () => ({ move: () => {}, remove: () => {} }),
    },
    audio: {
      name: 'audio',
      resume: async () => {},
      play: () => {},
      loop: () => ({ set: () => {}, stop: () => {} }),
      duck: () => {},
      nextStation: () => '',
      station: '',
    },
    missions: {
      name: 'missions',
      list: [],
      active: null,
      start: async () => {},
      quit: () => {},
      restart: () => {},
      progress: {},
      waypoint: null,
      setWaypoint(p) {
        this.waypoint = p;
      },
      route: null,
      along: 0,
      noLine: false,
      offer: null,
      hint: null,
      countdown: null,
      marks: [],
      xp: 0,
      rank: { index: 0, name: 'Visitor', from: 0, next: null },
      souvenirs: [],
      stats: {},
      exportSave: () => '',
      importSave: () => false,
      resetSave: () => {},
    },
    hud: {
      name: 'hud',
      toast: () => {},
      subtitle: () => {},
      fade: async () => {},
      objective: () => {},
      timer: () => {},
      meter: () => {},
      results: async () => 'continue',
      visible: true,
    },
    weather: {
      name: 'clear',
      set(n) {
        this.name = n;
      },
      dayRate: 0,
      even: true,
      setHour: h => {
        r.env.hour = h;
      },
    },
    travel: async (p, yaw) => {
      await ctx.city.prefetch(p);
      ctx.player.teleport(p, yaw);
      bus.emit('teleport', { pos: p, yaw });
    },
    slowMo(scale, seconds) {
      slow.scale = scale;
      slow.left = seconds;
    },
    timeScale: 1,
    mode: 'drive',
    time: 0,
    alpha: 1,
  };
  return ctx;
}

const slow = { scale: 1, left: 0 };
export const FIXED_H = 1 / 120;

/** One rendered frame of the whole game. `modules` in update order. Physics never runs more than 8 fixed steps per
 *  frame, so a hitch slows time instead of spiralling. */
export function stepFrame(ctx: Ctx, modules: readonly Module[], state: { acc: number }, real: number, timeScale = 1) {
  if (slow.left > 0) slow.left -= real;
  const want = slow.left > 0 ? slow.scale : 1;
  ctx.timeScale += (want - ctx.timeScale) * (1 - Math.exp(-real * 9));
  if (Math.abs(ctx.timeScale - 1) < 0.004 && want === 1) ctx.timeScale = 1;
  const paused = ctx.mode === 'pause' || ctx.mode === 'map' || ctx.mode === 'photo' || ctx.mode === 'boot',
    dt = paused ? 0 : Math.min(real, 1 / 15) * timeScale * ctx.timeScale;
  blame.start();
  if (dt > 0) {
    state.acc = Math.min(state.acc + dt, FIXED_H * 8);
    while (state.acc >= FIXED_H) {
      for (const m of modules)
        if (m.fixed) {
          m.fixed(FIXED_H);
          blame.lap(m.name);
        }
      state.acc -= FIXED_H;
      ctx.time += FIXED_H;
    }
  }
  ctx.alpha = state.acc / FIXED_H;
  for (const m of modules)
    if (m.update) {
      m.update(dt, real);
      blame.lap(m.name);
    }
  ctx.r.render(Math.max(dt, 1e-5));
  for (const m of modules)
    if (m.late) {
      m.late(dt, real);
      blame.lap(m.name);
    }
}
