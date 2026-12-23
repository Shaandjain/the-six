/** Traffic. This file builds the simulation as soon as the streets are known, keeps it going around the player, and
 *  answers the other modules (ctx.traffic). How vehicles drive: sim.ts, junction.ts, beside.ts. Who is on the street:
 *  crowd.ts, transit.ts, habits.ts, parked.ts, errands.ts. What one sees and hits: body.ts, models.ts. The player:
 *  react.ts. */
import { signalState } from '../city/signals';
import type { Vec3 } from '../core/math';
import type { Ctx, TrafficAgent, TrafficApi } from '../game/api';
import { Bodies } from './body';
import { Crowd, type Eye } from './crowd';
import { Errands } from './errands';
import { Habits } from './habits';
import { installVehicleModels, type VehicleModels } from './models';
import { MIXED, Net } from './net';
import { Parked } from './parked';
import { React, type Stranger, stranger } from './react';
import { Sight } from './sight';
import { O_THING, Sim } from './sim';
import { Transit } from './transit';
import { Veh } from './veh';
import { Walkers } from './walkers';

export interface Parts {
  net: Net;
  sim: Sim;
  crowd: Crowd;
  transit: Transit;
  habits: Habits;
  react: React;
  bodies: Bodies;
  parked: Parked;
  errands: Errands;
  eye: Eye;
}

export interface Traffic extends TrafficApi {
  /** A vehicle that a mission moves by itself: the others keep clear of it, wait behind its open doors, and near misses
   *  with it are reported. Returns a function that lets go of it. */
  adopt(agent: TrafficAgent): () => void;
  /** the machinery, for the lab page and tests; null until the city is there */
  parts: Parts | null;
  /** main-thread milliseconds per frame, smoothed */
  ms: number;
}

/** metres in one frame that can only be a cut */
const JUMP = 60;
/** seconds that everybody has been driving when the picture comes back after a cut */
const LEAD = 30;
/** the player's tape runs back at this pace (src/physics/player.ts) */
const REWIND = 3;

export async function createTraffic(ctx: Ctx): Promise<Traffic> {
  return trafficWith(ctx, (ctx.r.modules.vehicles = await installVehicleModels(ctx.r)));
}

/** The same with models from elsewhere: tests run without a graphics card. */
export function trafficWith(ctx: Ctx, models: VehicleModels): Traffic {
  const eye: Eye = { pos: [0, 0, 0], vel: [0, 0, 0], cam: [0, 0, 0], fwd: [0, 0, -1] },
    me = { pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3, yaw: 0, half: [0, 0, 0] as Vec3, speed: 0 },
    now = { hour: 12, doy: 170, bikes: 1 };
  const agents: TrafficAgent[] = [],
    strangers: (Stranger & { tram: Veh | null; mixed: boolean })[] = [],
    walkers = new Walkers(ctx),
    answers = Array.from({ length: 16 }, (): TrafficAgent[] => []);
  let P: Parts | null = null,
    turn = 0,
    cut = false,
    tape = -1,
    undo = -1,
    density = ctx.settings.trafficDensity;

  function build() {
    const { city } = ctx;
    if (P || !city.lanes.length) return;
    const net = new Net(city),
      sim: Sim = new Sim(net, { light: (s, g) => signalState(city.signals, s, g, sim.time), player: me }),
      hour = () => now.hour;
    // some side streets on the map lead through a house: nobody drives there
    const sight = new Sight(city.map.buildings, city.bounds);
    for (let l = 0; l < net.n; l++)
      if (net.cls[l] === 5 && net.kind[l] <= MIXED)
        for (let k = 1; k < 4; k++) {
          net.locate(l, (net.len[l] * k) / 4);
          if (sight.inside(net.x, net.z)) net.live[l] = 0;
        }
    const crowd = new Crowd(sim, city, sight, () => now),
      bodies = new Bodies(ctx, models),
      react = new React(ctx, sim, bodies),
      habits = new Habits(sim, hour),
      parked = new Parked(ctx, models, net);
    P = api.parts = {
      net,
      sim,
      crowd,
      bodies,
      react,
      habits,
      parked,
      eye,
      transit: new Transit(sim, crowd, city.stops, city.lines, models.signs, hour),
      errands: new Errands(ctx, sim),
    };
    crowd.density = density;
    cut = true;
    crowd.onGone = v => bodies.release(v);
    crowd.onNew = (v, any) => habits.newcomer(v, any);
    habits.onHonk = v => {
      if (Math.hypot(v.pos[0] - me.pos[0], v.pos[2] - me.pos[2]) < 160) react.honk(v, 0.7);
    };
    sim.extra = put => {
      walkers.put(put);
      others(sim, put);
    };
    parked.onHit = (model, seed, pos, yaw, body) => {
      const v = sim.stray(model, seed, pos, yaw);
      v.bodies.push(body);
      react.adopt(v);
    };
  }
  /** Vehicles of missions are solid for traffic, and the doors of a streetcar in mixed traffic count whoever moves
   *  it. */
  function others(sim: Sim, put: Sim['put']) {
    for (const s of strangers) {
      const a = s.agent,
        dx = -Math.sin(a.yaw),
        dz = -Math.cos(a.yaw),
        h = a.half[2],
        n = Math.max(1, Math.round(h / 2.6)),
        l = h / n;
      for (let q = 0; q < n; q++) {
        const c = h - (2 * q + 1) * l;
        put(a.pos[0] + dx * c, a.pos[1], a.pos[2] + dz * c, dx, dz, l, a.half[0], a.vel[0], a.vel[2], O_THING);
      }
      if (!s.tram) continue;
      const open = !!a.doors;
      if (open && !s.tram.doors) {
        const near = ctx.city.nearestLane(a.pos[0], a.pos[2], a.pos[1], a.yaw, 1.5);
        s.mixed = !!near && sim.net.kind[near.lane.id] === MIXED;
      }
      s.tram.doors = open;
      if (!open || !s.mixed) continue;
      const o = (s.tram.mods - 1) * 5,
        b = s.tram.box,
        back = h - b[o + 4];
      b[o] = a.pos[0] - dx * back;
      b[o + 1] = a.pos[1];
      b[o + 2] = a.pos[2] - dz * back;
      b[o + 3] = a.yaw;
      sim.open.push(s.tram);
    }
  }

  /** Where the player and the camera are. Right after a cut the camera has not followed yet: then his nose will do. */
  function look(sim: Sim, fresh: boolean) {
    const p = ctx.player,
      c = ctx.r.camera,
      f = fresh ? null : c.fwd;
    for (let i = 0; i < 3; i++) {
      me.pos[i] = eye.pos[i] = p.pos[i];
      me.vel[i] = eye.vel[i] = fresh ? 0 : p.vel[i];
      eye.cam[i] = fresh ? p.pos[i] : c.pos[i];
      if (f) eye.fwd[i] = f[i];
    }
    if (fresh) {
      eye.cam[1] += 1.8;
      eye.fwd[0] = -Math.sin(p.yaw);
      eye.fwd[1] = 0;
      eye.fwd[2] = -Math.cos(p.yaw);
    }
    me.yaw = p.yaw;
    me.speed = p.speed;
    me.half[0] = p.dims.width / 2;
    me.half[1] = p.dims.height / 2;
    me.half[2] = p.dims.length / 2;
    const e = ctx.r.env,
      w = e.weather;
    now.hour = e.hour;
    now.doy = e.doy;
    now.bikes =
      (0.65 + 0.4 * Math.cos(((e.doy - 200) / 365) * 6.283)) * (w.rain > 0.15 ? 0.5 : 1) * (w.snow > 0.3 ? 0.35 : 1);
    sim.grip = Math.max(0.6, 1 - 0.14 * w.wetness - 0.3 * w.snow);
  }
  /** After a cut: the street was filled without him, so whoever is on his spot goes, and whoever could not stop for him
   *  any more. */
  function makeWay({ sim, crowd, react }: Parts) {
    for (let i = sim.vs.length - 1; i >= 0; i--) {
      const v = sim.vs[i];
      if (v.kept) continue;
      const dx = me.pos[0] - v.pos[0],
        dz = me.pos[2] - v.pos[2],
        fx = -Math.sin(v.yaw),
        fz = -Math.cos(v.yaw),
        ahead = dx * fx + dz * fz;
      if (
        react.gap(v, v) < 5 ||
        (ahead > 0 && ahead < 12 + v.L / 2 + (v.v * v.v) / 5 && Math.abs(dz * fx - dx * fz) < 3)
      )
        crowd.gone(v, i);
    }
  }
  /** He took it back: what he hit since then is whole again, and nobody stands where he has come to. */
  function takeBack({ sim, crowd, react, parked }: Parts, since: number) {
    react.forget();
    for (let i = sim.vs.length - 1; i >= 0; i--) {
      const v = sim.vs[i];
      if (!v.empty) react.undo(v, since);
      if (v.empty ? v.hitT >= since : !v.kept && react.gap(v, v) < 0.8) crowd.gone(v, i);
    }
    parked.undo(since);
  }
  function list() {
    agents.length = 0;
    if (P) for (const v of P.sim.vs) agents.push(v);
    for (const s of strangers) agents.push(s.agent);
  }

  const off = [
    ctx.bus.on('city', build),
    ctx.bus.on('teleport', () => {
      cut = true;
    }),
    ctx.bus.on('settings', e => {
      if (e.key === 'trafficDensity') api.density = ctx.settings.trafficDensity;
    }),
    ctx.bus.on('tile', e => {
      if (e.live) P?.parked.show(e.tile);
      else P?.parked.hide(e.key);
    }),
    ctx.bus.on('rewind', e => {
      if (e.on) tape = ctx.time;
      else if (tape >= 0) {
        undo = Math.max(0, tape - REWIND * (ctx.time - tape) - 0.5);
        tape = -1;
      }
    }),
  ];
  const api: Traffic = {
    name: 'traffic',
    agents,
    parts: null,
    ms: 0,
    get density() {
      return density;
    },
    set density(d) {
      density = d;
      if (P) P.crowd.density = d;
    },
    update(dt) {
      const parts = P;
      if (!parts) return;
      const t0 = performance.now(),
        { sim, crowd, transit, bodies, react } = parts,
        p = ctx.player.pos,
        fresh = cut || Math.hypot(p[0] - me.pos[0], p[2] - me.pos[2]) > JUMP;
      cut = false;
      look(sim, fresh);
      sim.time = ctx.time;
      if (undo >= 0) {
        takeBack(parts, undo);
        undo = -1;
      }
      if (fresh) {
        const w = me.half[0];
        me.half[0] = 0;
        react.forget();
        crowd.fill(eye, LEAD, () => transit.fill(eye));
        me.half[0] = w;
        makeWay(parts);
      } else if (dt > 0 && tape < 0) {
        crowd.update(dt, eye);
        transit.update(dt, eye);
        parts.habits.update(dt, eye);
        parts.errands.update();
        walkers.update(dt);
        parts.parked.update(dt);
        react.before(dt);
        sim.step(dt);
        react.after(dt, strangers);
      } else return;
      bodies.begin(dt);
      for (const v of sim.vs) bodies.update(v, dt);
      list();
      if (!fresh) api.ms += (performance.now() - t0 - api.ms) * 0.05;
    },
    near(q, r) {
      const out = answers[(turn = (turn + 1) & 15)];
      out.length = 0;
      for (const a of agents) {
        const x = a.pos[0] - q[0],
          z = a.pos[2] - q[2],
          d = r + a.half[2];
        if (x * x + z * z < d * d && Math.abs(a.pos[1] - q[1]) < 40) out.push(a);
      }
      return out;
    },
    clearAround(q, r) {
      if (!P) return;
      const { sim, crowd } = P;
      for (let i = sim.vs.length - 1; i >= 0; i--) {
        const v = sim.vs[i];
        for (let m = 0; m < v.mods && !v.kept; m++)
          if (Math.hypot(v.box[m * 5] - q[0], v.box[m * 5 + 2] - q[2]) < r + v.box[m * 5 + 4]) {
            crowd.gone(v, i);
            break;
          }
      }
      list();
    },
    spawn(kind, pos, yaw, o) {
      const v = P?.errands.spawn(kind, pos, yaw, o);
      if (!v) return { id: -1, kind, pos: [...pos], vel: [0, 0, 0], yaw, half: [0.9, 0.7, 2.3], braking: false };
      list();
      return v;
    },
    despawn(id) {
      const v = P?.sim.vs.find(q => q.id === id);
      if (v) P?.errands.release(v);
    },
    adopt(agent) {
      const s = { ...stranger(agent), tram: agent.kind === 'streetcar' ? new Veh() : null, mixed: false };
      s.tram?.make('streetcar', 1);
      strangers.push(s);
      return () => {
        const i = strangers.indexOf(s);
        if (i >= 0) strangers.splice(i, 1);
      };
    },
    dispose() {
      for (const f of off) f();
      if (!P) return;
      for (const v of P.sim.vs) v.kept = false;
      P.crowd.clear();
      P.parked.dispose();
      P = api.parts = null;
    },
  };
  return api;
}
