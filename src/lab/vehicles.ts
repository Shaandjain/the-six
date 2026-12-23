import { lab, num, params } from './harness';
import { extras } from './extras';
import { addStreetPatch } from './street_patch';
import { installMaterials } from '../materials';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, quat, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { rng } from '../core/rng';
import {
  installVehicleModels,
  moduleSpans,
  PARKED_KINDS,
  VEHICLE_SPECS,
  type VehiclePose,
  type VehicleState,
  type VehicleVisual,
} from '../traffic/models';

/** Vehicle lab.
 *  ?view=one (default)  one vehicle: model=streetcar  color=c02020
 *  shot=side6|rear30|q1|q2|q3|q4|front|rear|wheel|headlamp|taillamp|cabin|plate  spin=1 turntable
 *          lineup         every model side by side   ?view=street  moving traffic, parked rows and a streetcar   ?view=load  90 moving and 600 parked for timings
 *  state: head=0|1|2 brake=1 reverse=1 ind=-1|1|2 steer=rad doors=0..1 dirt=0..1 panto=m beacon=1 parked=1 (static
 *  instance) roll=rad/s (wheels turn on the spot)  lod=0|1|2 forces a level scene: with=sky,gi  plus the harness
 *  parameters (hour, doy, weather, wet, cam, dbg, ev) */
const ROAD = 0.0; // the street patch has its crown near y = 0
const roadY = (z: number) => 0.02 * (6.8 - Math.abs(z)) - 0.15;

lab(async ({ r }) => {
  await installMaterials(r).catch(e => console.warn('[lab] materials: ' + e));
  const V = await installVehicleModels(r);
  r.modules.vehicles = V;
  await extras(r);
  const view = params.get('view') ?? 'one',
    R = rng(num('seed', 5)),
    b = new WorldMeshBuilder(),
    up = packOct(0, 1, 0);
  // surroundings: ground to the horizon and two rows of blocks, so paint and glass have a street to reflect
  const G = [
    [-400, 400],
    [400, 400],
    [400, -400],
    [-400, -400],
  ].map(([x, z]) => b.vert(x, -0.19, z, up, x, z, MAT.concrete));
  b.quad(G[0], G[1], G[2], G[3]);
  const wall = (x0: number, z0: number, x1: number, z1: number, h: number, m: number) => {
    const F = (n: Vec3, p: Vec3[]) => {
        const N = packOct(...n),
          v = p.map(q => b.vert(q[0], q[1], q[2], N, n[0] ? q[2] * -n[0] : q[0] * (n[2] || 1), n[1] ? q[2] : -q[1], m));
        b.quad(v[0], v[1], v[2], v[3]);
      },
      y = -0.2;
    F(
      [0, 1, 0],
      [
        [x0, h, z1],
        [x1, h, z1],
        [x1, h, z0],
        [x0, h, z0],
      ],
    );
    F(
      [1, 0, 0],
      [
        [x1, y, z1],
        [x1, y, z0],
        [x1, h, z0],
        [x1, h, z1],
      ],
    );
    F(
      [-1, 0, 0],
      [
        [x0, y, z0],
        [x0, y, z1],
        [x0, h, z1],
        [x0, h, z0],
      ],
    );
    F(
      [0, 0, 1],
      [
        [x0, y, z1],
        [x1, y, z1],
        [x1, h, z1],
        [x0, h, z1],
      ],
    );
    F(
      [0, 0, -1],
      [
        [x1, y, z0],
        [x0, y, z0],
        [x0, h, z0],
        [x1, h, z0],
      ],
    );
  };
  const W = [MAT.brick_red, MAT.brick_buff, MAT.limestone, MAT.precast, MAT.stucco];
  for (const s of [-1, 1])
    for (let i = 0; i < 13; i++) {
      const x = -170 + i * 27,
        h = 9 + R() * R() * 60;
      if (s < 0 || Math.abs(x) > 30)
        wall(x, s < 0 ? -44 : 26, x + 21 + R() * 4, s < 0 ? -24 : 46, h, W[Math.floor(R() * 5)]);
    }
  r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'lab' });
  addStreetPatch(r);

  let spin = 0.35;
  const state = (): VehicleState => ({
    wheelSpin: spin,
    steer: num('steer', 0),
    brake: params.has('brake'),
    reverse: params.has('reverse'),
    indicator: num('ind', 0) as VehicleState['indicator'],
    head: num('head', r.env.hour < 7 || r.env.hour > 19.5 ? 1 : 0) as 0 | 1 | 2,
    doors: num('doors', 0),
    dirt: params.has('dirt') ? num('dirt', 0) : undefined,
    pantograph: num('panto', 5.55),
    beacon: params.has('beacon'),
  });
  /** poses of all modules for a vehicle standing at x, z, facing yaw, bent by `bend` radians per joint */
  const poses = (model: string, x: number, z: number, yaw: number, bend = 0, y?: number): VehiclePose[] => {
    const s = VEHICLE_SPECS[model],
      sp = moduleSpans(s),
      L = s.half[2] * 2;
    let a = yaw,
      p: Vec3 = [x + ((Math.sin(a) * -L) / 2) * 1, y ?? roadY(z), z - (Math.cos(a) * L) / 2];
    if (sp.length === 1) return [{ pos: [x, y ?? roadY(z), z], q: quat.fromYaw(yaw) }];
    return sp.map(([u, v], i) => {
      if (i) a -= bend * (i % 2 ? 1 : -1);
      const h = (v - u) / 2,
        back: Vec3 = [Math.sin(a), 0, Math.cos(a)],
        c: Vec3 = [p[0] + back[0] * h, p[1], p[2] + back[2] * h];
      p = [c[0] + back[0] * h, p[1], c[2] + back[2] * h];
      return { pos: c, q: quat.fromYaw(a) };
    });
  };
  const lod = params.get('lod'),
    force = () => {
      if (lod) r.lodScale = lod === '0' ? 0.05 : 1;
    };
  if (lod === '1' || lod === '2')
    for (const t of r.instances.typeList)
      if (t.name.startsWith('veh:'))
        for (const sf of ['veh', 'veh_glass', 'veh_decal']) {
          const L = t.batches.filter(b => b.surface === sf).sort((a, c) => a.minD - c.minD),
            big = Math.max(...L.map(b => b.maxD));
          L.forEach((b, i) => {
            b.minD = i === +lod ? 0 : 1e8;
            b.maxD = i === +lod ? big : 1e9;
          });
        }
  const right = -Math.PI / 2; // faces +x, along the street

  if (view === 'one') {
    const model = V.pick(params.get('model') ?? 'sedan_mid', num('seed', 5)),
      s = VEHICLE_SPECS[model],
      z = num('z', s.bogies ? 1.7 : 4.9),
      seed = num('seed', 5),
      color = params.has('color') ? parseInt(params.get('color')!, 16) : undefined,
      L = s.half[2],
      H = s.half[1] * 2,
      Wd = s.half[0],
      y0 = roadY(z);
    let car: VehicleVisual | undefined;
    if (params.has('parked')) {
      const k = PARKED_KINDS.indexOf(model as never);
      V.parked('lab', new Uint8Array([k]), new Float32Array([0, y0, z, right]), new Uint32Array([seed]));
    } else car = V.create(model, seed, { color, sign: params.has('sign') ? num('sign', 0) : undefined });
    // camera places are given along the car: f forward, s to its right, u up
    const C = (f: number, sd: number, u: number, tf: number, ts: number, tu: number, fov: number) => {
        r.camera.pos = [f, y0 + u, z + sd];
        r.camera.target = [tf, y0 + tu, z + ts];
        r.camera.fovY = (fov * Math.PI) / 180;
      },
      k = Math.max(1, L / 2.45),
      n = Math.min(k, 2.3),
      e = L - 1.84 * n,
      far = 7 * Math.max(1, H / 1.7),
      sh = params.get('shot') ?? 'q1'; // long vehicles: the corner views look at the near end
    const S: Record<string, () => void> = {
      side6: () => C(0, 6 * k + Wd, 1.6, 0, 0, H * 0.46, 36),
      sideL: () => C(0, -6 * k - Wd, 1.6, 0, 0, H * 0.46, 36),
      rear30: () => C(-30 - L, -2.2, 1.7, 0, 0, 0.9, 12),
      q1: () => C(L + 3.4 * n, 3.6 * n, 1.5, e, 0, H * 0.42, 38),
      q2: () => C(-L - 3.4 * n, 3.6 * n, 1.5, -e, 0, H * 0.42, 38),
      q3: () => C(L + 3 * n, -3.4 * n, 1.9, e, 0, H * 0.42, 38),
      q4: () => C(-L - 3 * n, -3.4 * n, 2.4, -e, 0, H * 0.42, 38),
      front: () => C(L + far, 0, 1.0, L, 0, H * 0.47, 24),
      rear: () => C(-L - far, 0, 1.1, -L, 0, H * 0.47, 24),
      top: () => C(0.01, 0, 11 * k, 0, 0, 0, 30),
      wheel: () => C(-s.wheels[0][2] + 0.5, Wd + 1.5, 0.62, -s.wheels[0][2], 0.5, 0.42, 34),
      headlamp: () => C(L + 0.9, Wd + 0.6, 0.95, L - 0.35, Wd * 0.72, 0.68, 34),
      taillamp: () => C(-L - 0.9, Wd + 0.6, 1.1, -L + 0.3, Wd * 0.72, 0.85, 34),
      cabin: () => C(L * 0.35, Wd + 1.5, 1.35, 0, 0, 0.95, 36),
      plate: () => C(-L - 1.3, 0.2, 1.0, -L, 0, 0.8, 32),
    };
    (S[sh] ?? S.q1)();
    let a = right;
    const roll = num('roll', Wd < 0.4 ? 6 : 0);
    return dt => {
      force();
      spin += roll * dt;
      if (params.has('spin')) a += dt * 0.5;
      car?.set(poses(model, 0, z, a, num('bend', 0)), state());
    };
  }
  if (view === 'lineup') {
    const names = (params.get('models') ?? Object.keys(VEHICLE_SPECS).join()).split(','),
      cars = names.map((n, i) => V.create(n, 11 + i * 7));
    let x = 0;
    const at = names.map(n => {
        const w = VEHICLE_SPECS[n].half[0] * 2 + 1.5;
        x += w;
        return x - w / 2;
      }),
      mid = x / 2;
    r.camera.pos = [mid * 0.35, 4.2, 17];
    r.camera.target = [0, 0.6, -2];
    r.camera.fovY = 0.75;
    return () => {
      force();
      cars.forEach((c, i) =>
        c.set(
          poses(names[i], at[i] - mid, -1 + VEHICLE_SPECS[names[i]].half[2] * -0.0, num('yaw', Math.PI + 0.5), 0, 0.02),
          state(),
        ),
      );
    };
  }
  // street and load: two lanes each way, parked rows at both curbs
  const load = view === 'load',
    nMove = num('moving', load ? 90 : 14),
    nPark = num('parked', load ? 600 : 40),
    kinds: number[] = [],
    xf: number[] = [],
    seeds: number[] = [];
  for (let i = 0; i < nPark; i++) {
    const row = load ? Math.floor(i / 60) : i % 2,
      z = load ? -30 + row * 7 : row ? 5.4 : -5.4,
      k = PARKED_KINDS.indexOf(
        V.pick(['sedan', 'suv', 'suv', 'hatch', 'sedan', 'van', 'pickup'][Math.floor(R() * 7)], i * 31 + 7) as never,
      ),
      x = load ? -180 + (i % 60) * 6.1 : -118 + (i >> 1) * 6.4 + (R() - 0.5) * 0.5;
    kinds.push(k);
    xf.push(x, load ? ROAD : roadY(z), z + (R() - 0.5) * 0.12, right + (row & 1 ? 0 : Math.PI) + (R() - 0.5) * 0.03);
    seeds.push(i * 97 + 3);
  }
  V.parked('lab', new Uint8Array(kinds), new Float32Array(xf), new Uint32Array(seeds));
  const mix = [
      'sedan',
      'suv',
      'hatch',
      'suv',
      'taxi',
      'sedan',
      'pickup',
      'van',
      'bus',
      'suv',
      'police',
      'boxtruck',
      'courier',
      'cyclist',
      'garbage',
      'ambulance',
    ],
    cars = Array.from({ length: nMove }, (_, i) => ({
      v: V.create(i === 0 ? 'streetcar' : mix[i % mix.length], i * 131 + 17),
      x: -150 + ((i * 73.7) % 300),
      lane: i % 4,
      sp: i === 0 ? 0 : 6 + R() * 5,
      spin: 0,
    }));
  if (!params.has('cam')) {
    r.camera.pos = [-19, 1.55, 9.2];
    r.camera.target = [6, 1.0, -0.5];
    r.camera.fovY = 0.85;
  }
  const still = params.has('still');
  return dt => {
    force();
    for (const c of cars) {
      const left = c.lane < 2,
        z = [-1.7, -4.4 + 1.2, 1.7, 3.6][c.lane],
        dirn = left ? -1 : 1;
      c.x += still ? 0 : dirn * c.sp * dt;
      if (c.x > 170) c.x = -170;
      if (c.x < -170) c.x = 170;
      c.spin += (c.sp * dt) / c.v.spec.wheelRadius;
      const st = state();
      c.v.set(poses(c.v.model, c.x, z, dirn > 0 ? right : -right), {
        ...st,
        wheelSpin: c.spin,
        brake: st.brake || c.sp === 0,
      });
    }
  };
});
