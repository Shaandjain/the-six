/** The player's car as one sees it: body, wheels, flap and steering wheel placed from ctx.player, its surfaces, lamps
 *  and gauges. Physics lives in src/physics, the model format in docs/modules/car.md. */
import { clamp, lerp, quat, smoothstep, v3, wrapPi, type Quat, type Vec3 } from '../core/math';
import type { Ctx, Module } from '../game/api';
import { CALIPERS, PAINTS, WHEELS, pick } from '../game/garage';
import type { Block, MeshId, PartDesc } from '../render/instances';
import { Gauges } from './gauges';
import { Lamps } from './lamps';
import { loadCar, type CarModel, type PartMesh } from './model';
import { CarState } from './state';
import { Wear } from './wear';

/** instance seeds, the surfaces tell the parts apart by them: 0..3 wheels, 8..11 what steers but does not turn */
const BODY = 4,
  FLAP = 5,
  STEERING = 6,
  HUB = 8;

const X: Vec3 = [1, 0, 0],
  Y: Vec3 = [0, 1, 0],
  Z: Vec3 = [0, 0, 1];

/** turns of the steering wheel per turn of the front wheels */
const RATIO = 12;

export interface CarModule extends Module {
  model: CarModel | null;
  /** dirt, water, snow and heat; `wear.fix` pins them */
  wear: Wear;
  /** world position of a point in car space */
  world(p: Vec3): Vec3;
}

/** files: names in public/car, the first one that exists is taken */
export function createCar(ctx: Ctx, files = ['gt3rs']): CarModule {
  const { r } = ctx,
    d = r.gpu.device,
    st = new CarState(d),
    gauges = new Gauges(d),
    wear = new Wear(),
    blocks: Record<string, Block> = {},
    off: (() => void)[] = [];
  const layout = d.createBindGroupLayout({
      label: 'car',
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      ],
    }),
    group = d.createBindGroup({
      label: 'car',
      layout,
      entries: [
        { binding: 0, resource: { buffer: st.buf } },
        { binding: 1, resource: gauges.view },
      ],
    }),
    group3 = { layout, group: () => group };
  let model: CarModel | null = null,
    lamps: Lamps | null = null,
    q: Quat = [0, 0, 0, 1];
  const pos: Vec3 = [0, 0, 0],
    spin = [0, 0, 0, 0],
    gone = [0, 0, 0, 0];

  /** near: seen through the windows only, so there is no third level and no shadow of its own */
  const define = (name: string, m: PartMesh | undefined, surface = 'car', near = false) => {
    if (!m) return;
    const D = model!.info.lod,
      levels = (l: (MeshId | null)[], end: number) => {
        const out: PartDesc['lods'] = [];
        l.forEach((mesh, i) => {
          if (mesh) out.push({ mesh, maxDist: D[i] });
        });
        if (out.length) out[out.length - 1].maxDist = end;
        return out;
      };
    const parts: PartDesc[] = [{ surface, lods: levels(m.solid, near ? D[1] : 1500), shadow: false }],
      clear = levels(m.clear, near || m.solid[2] ? D[1] : 1500);
    if (clear.length) parts.push({ surface: 'car.glass', lods: clear, shadow: false });
    if (!near)
      parts.push({
        surface: 'car.shadow',
        lods: [
          { mesh: (m.solid[1] ?? m.solid[0])!, maxDist: 40 },
          { mesh: (m.solid[2] ?? m.solid[1] ?? m.solid[0])!, maxDist: 400 },
        ],
      });
    blocks[name] = r.instances.addBlock(r.instances.defineType({ name: 'car.' + name, parts }), 1, true);
  };
  const look = () => {
    const s = ctx.settings,
      p = pick(PAINTS, s.paint),
      w = pick(WHEELS, s.wheelFinish),
      c = pick(CALIPERS, s.caliper);
    st.set('paint', [...p.color, p.flake]);
    st.set('edge', [...(p.edge ?? p.color), model?.info.drilled ? 0 : 1]);
    st.set('wheel', [...w.color, w.metal]);
    st.set('caliper', [...c.color, w.rough]);
  };

  const me: CarModule = {
    name: 'car',
    model,
    wear,
    world: p => v3.add(pos, quat.rot(q, p)),
    async init() {
      const base = { vertex: 'mesh' as const, instanced: true, group3 },
        code = '/src/car/car.surface.wgsl';
      r.surfaces.register({ ...base, name: 'car', code, passes: ['gbuffer'] });
      r.surfaces.register({ ...base, name: 'car.cut', code, passes: ['gbuffer'], alphaTest: true });
      r.surfaces.register({ ...base, name: 'car.shadow', code, passes: ['shadow'], defines: { PROXY: true } });
      r.surfaces.register({
        ...base,
        name: 'car.glass',
        code: '/src/car/car_glass.surface.wgsl',
        passes: ['forward'],
        cull: 'none',
      });
      const [m] = await Promise.all([loadCar(r, files), gauges.init()]);
      model = me.model = m;
      const { info, parts } = m,
        part = (n: string) => parts.get(n);
      define('body', part('body'));
      define('interior', part('interior'), 'car', true);
      define('faces', part('faces'), 'car.cut', true);
      define('flap', part(info.flap.part));
      define('steering', part(info.steering.part ?? ''), 'car', true);
      for (const [k, n] of Object.entries(info.needles ?? {})) define('needle.' + k, part(n.part), 'car', true);
      info.wheels.forEach((w, i) => {
        define('wheel' + i, part(w.part), 'car.cut');
        define('hub' + i, part(w.side < 0 ? w.hub + '_left' : w.hub));
      });
      lamps = new Lamps(r, info);
      look();
      gauges.plate(ctx.settings.plate);
      off.push(
        ctx.bus.on('settings', e => {
          if (e.key === 'plate') gauges.plate(ctx.settings.plate);
          else look();
        }),
      );
      const cut = () => {
        for (const b of Object.values(blocks)) r.instances.resetMotion(b);
      };
      off.push(ctx.bus.on('teleport', cut), ctx.bus.on('reset', cut));
    },
    update(dt, real) {
      if (!model || !lamps) return;
      const p = ctx.player,
        I = r.instances,
        { info } = model;
      pos[0] = p.pos[0];
      pos[1] = p.pos[1];
      pos[2] = p.pos[2];
      q = p.quat;
      const inv = quat.conj(q),
        e = r.env;
      I.set(blocks.body, 0, pos, q, 1, 0, BODY);
      if (blocks.interior) I.set(blocks.interior, 0, pos, q, 1, 0, BODY);
      if (blocks.faces) I.set(blocks.faces, 0, pos, q, 1, 0, BODY);
      info.wheels.forEach((w, i) => {
        const s = p.wheels[i];
        if (!s) return;
        const y = quat.rot(inv, v3.sub(s.pos, pos))[1],
          at = me.world([w.pos[0], y, w.pos[2]]),
          hub = quat.mul(q, quat.mul(quat.axis(Y, s.steer), quat.axis(Z, -w.side * s.camber))),
          spun = quat.mul(hub, quat.axis(X, -s.spin)),
          turned = w.side < 0 ? quat.mul(spun, quat.axis(Y, Math.PI)) : spun;
        if (blocks['hub' + i]) I.set(blocks['hub' + i], 0, at, hub, 1, 0, HUB + i);
        if (blocks['wheel' + i]) I.set(blocks['wheel' + i], 0, at, turned, 1, 0, i);
        st.set(`axle${i as 0 | 1 | 2 | 3}`, turned);
        // how far the wheel turns while the shutter is open decides what the eye makes of its spokes. Nothing changes
        // while time stands still
        const step = wrapPi(s.spin - spin[i]);
        spin[i] = s.spin;
        if (dt > 0 && real > 0)
          gone[i] = 0.93 * smoothstep(14, 62, (Math.abs(s.omega) * dt) / real) * clamp(ctx.settings.motionBlur * 1.5);
        st.set('turn', [step * -w.side], i);
        const n = s.normal;
        st.set(`ground${i as 0 | 1 | 2 | 3}`, s.contact ? [...n, v3.dot(n, s.contactPos)] : [0, 1, 0, -1e5]);
      });
      if (blocks.flap)
        I.set(
          blocks.flap,
          0,
          me.world(info.flap.pivot),
          quat.mul(q, quat.axis(info.flap.axis, -info.flap.up * (1 - p.drs))),
          1,
          0,
          FLAP,
        );
      if (blocks.steering)
        I.set(
          blocks.steering,
          0,
          me.world(info.steering.pivot),
          quat.mul(
            q,
            quat.mul(
              quat.axis(X, (-info.steering.tilt * Math.PI) / 180),
              quat.axis(Z, clamp(((p.wheels[0]?.steer ?? 0) + (p.wheels[1]?.steer ?? 0)) * 0.5 * RATIO, -7.9, 7.9)),
            ),
          ),
          1,
          0,
          STEERING,
        );
      const N = info.needles,
        point = (k: 'rev' | 'stopwatch', v: number) => {
          const n = N?.[k],
            b = blocks['needle.' + k];
          if (n && b) I.set(b, 0, me.world(n.pivot), quat.mul(q, quat.axis(n.axis, n.turn * v)), 1, 0, BODY);
        };
      point('rev', p.engineOn ? p.rpm : 0);
      point('stopwatch', 0);

      // the third camera ring: nobody reads instruments from outside
      const seat = v3.dist(r.camera.pos, me.world(info.eye)),
        night = e.streetLights;
      if (seat < 1.6) gauges.live(ctx, real);
      lamps.cabin = seat < 5 ? 0.3 * night : 0;
      lamps.update(p, ctx.time, real, pos, q);
      wear.update(ctx, dt);
      const o = lamps.on,
        falling = Math.max(e.weather.rain, e.weather.snowfall),
        kmh = Math.abs(p.speed) * (ctx.settings.units === 'mph' ? 2.23694 : 3.6),
        shift = p.rpm > p.redline - 90 ? 2 : clamp((p.rpm - p.redline + 2100) / 1900);
      st.set('lampA', [o.drl, o.low, o.high, o.tail]);
      st.set('lampB', [o.brake, o.left, o.right, o.reverse]);
      st.set('dirt', [wear.dust, wear.brakeDust, wear.salt, wear.spray]);
      st.set('weather', [wear.rain, wear.snow, wear.frost, Math.abs(p.speed)]);
      st.set('disc', wear.disc);
      st.set('omega', gone);
      st.set('quat', q);
      st.set('dash', [p.engineOn ? p.rpm : 0, kmh, p.reversing ? -1 : p.gear, shift]);
      st.set('info', [0.5, 0.72, lerp(6, 0.4, night), wear.blown]);
      st.set('wiper', [
        wear.wiper,
        wear.period,
        falling > 0.02 || wear.rain > 0.02 || wear.snow > 0.02 ? 1 : 0,
        smoothstep(0, 0.06, falling),
      ]);
      st.set('front', [...quat.rot(q, [0, 0, -1]), blocks['needle.rev'] ? 1 : 0]);
      st.upload();
      // two boxes stand for the car in bounce light, contact shadow and reflections of others
      const paint = pick(PAINTS, ctx.settings.paint).color,
        box = (y: number, z: number, half: Vec3) =>
          r.boxes.push({ pos: me.world([0, y, z]), yaw: p.yaw, half, color: paint, rough: 0.3 });
      box(0.42, 0.02, [0.9, 0.29, 2.2]);
      box(0.96, 0.25, [0.56, 0.25, 0.95]);
    },
    dispose() {
      lamps?.dispose();
      for (const f of off) f();
      for (const b of Object.values(blocks)) r.instances.removeBlock(b);
    },
  };
  return me;
}
