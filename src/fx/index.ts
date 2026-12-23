/** Everything that flies, drifts or glows for a moment: rain, snow, smoke, sparks, steam, skid marks and mission
 *  markers. This file decides what happens and when (weather, wheels, events on the bus); kit.ts knows what things are
 *  made of, gpu.ts simulates and draws them. */
import { clamp, quat, v3, type Vec3 } from '../core/math';
import type { Ctx, Events, FxApi } from '../game/api';
import type { LightDesc } from '../render/lights';
import { FxGpu } from './gpu';
import { Kit } from './kit';
import { Markers } from './markers';
import { Skids } from './skids';
import { Tyres } from './tyres';

/** weather.rain 0..1 in mm/h: drizzle 1.5, the rain preset about 14, a cloudburst 20 */
const mmh = (x: number) => (x > 0.02 ? 1.5 + 18 * x ** 1.7 : 0);
/** metres from the camera up to which a grate steams */
const STEAM = 160;

export function createFx(ctx: Ctx): FxApi {
  const { r, bus } = ctx,
    lamps: LightDesc[] = [],
    gpu = new FxGpu(r),
    skids = new Skids(r),
    kit = new Kit(gpu, l => {
      lamps.push(l);
      r.lights.dynamic.add(l);
    }),
    markers = new Markers(r, gpu),
    tyres = new Tyres(ctx, gpu, skids),
    steams = new Set<{ p: Vec3; rate: number }>();
  const floor = (p: Vec3) => ctx.city.ground(p[0], p[2], p[1]);
  const debris: FxApi['debris'] = (p, kind, amount, vel) => kit.debris(p, kind, amount, vel, floor(p).y, r.env.doy);
  /** the car and the nearest traffic: their wake stirs the air, their tail lamps shine into it */
  const movers = () => {
    const p = ctx.player,
      c = r.camera.pos,
      M = gpu.movers;
    M.length = 0;
    M.push({
      pos: [p.pos[0], p.pos[1] + 0.66, p.pos[2]],
      yaw: p.yaw,
      vel: p.vel,
      half: [0.95, 0.66, 2.29],
      brake: p.brake > 0.05 ? 1 : 0,
      tail: p.lights ? 1 : 0,
    });
    for (const a of [...ctx.traffic.near(c, 80)].sort((a, b) => v3.dist(a.pos, c) - v3.dist(b.pos, c)).slice(0, 11))
      M.push({
        pos: [a.pos[0], a.pos[1] + a.half[1], a.pos[2]],
        yaw: a.yaw,
        vel: a.vel,
        half: a.half,
        brake: a.braking ? 1 : 0,
        tail: r.env.streetLights > 0.2 ? 1 : 0,
      });
  };
  const collision = (e: Events['collision']) => {
    if (e.other === 'person') return;
    const v = ctx.player.vel,
      fast = v3.len(v),
      thud = e.speed > 1,
      tag = e.other === 'ground' ? floor(e.pos).tag : null;
    if (tag === 'dirt' || tag === 'grass' || tag === 'gravel') {
      if (thud) debris(e.pos, 'dirt', clamp(e.speed / 8, 0.1, 1.5), v);
      return;
    }
    // a scrape arrives as a trickle of weak events: what counts there is how fast the metal slides
    kit.sparks(e.pos, e.normal, thud ? Math.min(1.5, e.speed / 8) : clamp((fast - 3) / 60, 0, 0.3), v);
    if (e.speed > 5) {
      const k = clamp(e.speed / 14, 0.4, 1.5);
      debris(e.pos, 'plastic', k, v);
      if (e.other === 'car' || e.other === 'streetcar') debris(e.pos, 'glass', k, v);
    }
  };
  const clear = () => {
    gpu.puffs.clear();
    gpu.bits.clear();
    skids.clear();
    kit.clear();
    tyres.clear();
  };
  const off = [
    bus.on('collision', collision),
    bus.on('teleport', clear),
    bus.on('reset', clear),
    bus.on('prop-hit', e => {
      if (/hydrant/.test(e.type)) kit.geyser([e.pos[0], floor(e.pos).y + 0.15, e.pos[2]]);
      else if (/bin|news|recycl|litter/.test(e.type)) debris(e.pos, 'paper', 1, ctx.player.vel);
    }),
    bus.on('backfire', e => kit.flame(e.pos, quat.rot(ctx.player.quat, [0, 0, 1]), ctx.player.vel)),
  ];
  return {
    name: 'fx',
    debris,
    sparks: (p, n, amount) => kit.sparks(p, n, amount, ctx.player.vel),
    steam: (p, rate) => {
      const s = { p: [...p] as Vec3, rate };
      steams.add(s);
      return () => {
        steams.delete(s);
      };
    },
    fireworks: p => kit.firework(p, ctx.city.ground(p[0], p[2]).y),
    marker: (p, o) => markers.add(p, o),
    update(dt) {
      const w = r.env.weather,
        c = r.camera.pos;
      gpu.rain = mmh(w.rain);
      gpu.snowfall = w.snowfall;
      movers();
      if (dt <= 0) return;
      tyres.update(dt);
      for (const s of steams) if (Math.hypot(s.p[0] - c[0], s.p[2] - c[2]) < STEAM) kit.steam(s.p, s.rate, dt);
      kit.update(dt);
    },
    dispose() {
      for (const f of off) f();
      for (const n of ['fx-sim', 'fx-smoke', 'fx']) r.remove(n);
      markers.dispose();
      skids.dispose();
      for (const l of lamps) r.lights.dynamic.delete(l);
    },
  };
}
