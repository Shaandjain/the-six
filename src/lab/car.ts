import { lab, num, params } from './harness';
import { extras } from './extras';
import { addStreetPatch } from './street_patch';
import { installMaterials } from '../materials';
import { createContext } from '../game/context';
import { createCar } from '../car';
import { WorldMeshBuilder } from '../render/statics';
import { DEG, packOct, quat, v3, type Quat, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { rng } from '../core/rng';
import type { LightDesc } from '../render/lights';

/** The player's car.
 *  ?mode=street (default) a street with blocks to mirror   ?mode=studio  light tent
 *  camera: yaw=35 (0 looks at the nose, 90 at the driver's side, 180 at the tail) pitch=8 dist=6 tgt=x,y,z (car space)
 *  fov=30
 *            part=head|tail|wheel|wheelr|wing|mirror|cabin|vents|diffuser|dash|seat|plate|paint   close views
 *            ref=<photo id> the solved camera of a reference photo; photo left, render right; crop=x0,y0,x1,y1 photo pixels; solo=1 render only
 *  car: paint= wheels= caliper= plate=   lights=0|1|2 brake=1 ind=-1|1 rev=1 (reversing) drs=0..1 steer=degrees speed=km/h rpm= gear= odo=km drop=m (suspension) hot=degrees C of the discs
 *         dust= salt= spray= drops= snowon= frost=  0..1, otherwise they follow from weather and way
 *  file=<name> another model file, e.g. ../.cache/car/rt/gt3rs   with=sky,gi,reflections,post  plus the harness parameters. Every one of these can change without a reload: tools/shot.mjs takes many pictures from one page.
 */
const KEYS = [
  'yaw',
  'pitch',
  'dist',
  'tgt',
  'part',
  'paint',
  'wheels',
  'caliper',
  'plate',
  'lights',
  'brake',
  'ind',
  'rev',
  'drs',
  'steer',
  'speed',
  'rpm',
  'gear',
  'odo',
  'drop',
  'hot',
  'dust',
  'salt',
  'spray',
  'drops',
  'snowon',
  'frost',
  'ref',
  'crop',
  'solo',
];

const PARTS: Record<string, [number, number, number, Vec3, number?]> = {
  // yaw, pitch, distance, target, fov
  head: [28, 12, 1.5, [-0.66, 0.66, -1.75]],
  tail: [152, 10, 1.7, [-0.55, 0.72, 2.0]],
  wheel: [82, 3, 1.75, [-0.9, 0.36, -1.23]],
  wheelr: [96, 3, 1.75, [-0.9, 0.38, 1.23]],
  wing: [150, 14, 2.6, [0, 1.2, 2.0]],
  mirror: [40, 8, 1.3, [-0.92, 0.92, -0.4]],
  cabin: [62, 22, 2.4, [-0.2, 0.9, 0.1]],
  vents: [20, 38, 2.2, [0, 0.72, -1.6]],
  diffuser: [176, -2, 2.2, [0, 0.36, 2.2]],
  dash: [180, 6, 0.62, [-0.3, 0.84, -0.42], 60],
  seat: [180, 7, 0.83, [-0.343, 0.9, -0.6], 62],
  plate: [180, 4, 1.4, [0, 0.5, 2.2]],
  paint: [70, 30, 0.7, [-0.8, 0.8, 0.9]],
};

const FIX = { dust: 'dust', salt: 'salt', spray: 'spray', drops: 'rain', snowon: 'snow', frost: 'frost' } as const;

lab(async L => {
  const { r } = L,
    studio = params.get('mode') === 'studio',
    ui = document.createElement('div'),
    ctx = createContext(L.gpu, r, L.canvas, ui);
  (window as any).__ctx = ctx;
  L.reuse = KEYS;
  let at: Vec3 = [0, -0.03, 0],
    q: Quat = quat.fromYaw(-Math.PI / 2);
  const up = packOct(0, 1, 0),
    b = new WorldMeshBuilder();
  if (studio) {
    at = [0, 0, 0];
    q = [0, 0, 0, 1];
    r.surfaces.register({
      name: 'lab.tent',
      code: '/src/lab/car_tent.surface.wgsl',
      vertex: 'world',
      passes: ['gbuffer', 'cube'],
    });
    const X = 6.5,
      Z = 7.5,
      H = 6;
    const face = (p: Vec3[], n: Vec3, m: number) => {
      const v = p.map(c => b.vert(c[0], c[1], c[2], packOct(...n), c[0], c[2], m));
      b.quad(v[0], v[1], v[2], v[3]);
    };
    face(
      [
        [-X, 0, Z],
        [X, 0, Z],
        [X, 0, -Z],
        [-X, 0, -Z],
      ],
      [0, 1, 0],
      0,
    );
    face(
      [
        [-X, H, -Z],
        [X, H, -Z],
        [X, H, Z],
        [-X, H, Z],
      ],
      [0, -1, 0],
      1,
    );
    face(
      [
        [-X, 0, -Z],
        [X, 0, -Z],
        [X, H, -Z],
        [-X, H, -Z],
      ],
      [0, 0, 1],
      2,
    );
    face(
      [
        [X, 0, Z],
        [-X, 0, Z],
        [-X, H, Z],
        [X, H, Z],
      ],
      [0, 0, -1],
      2,
    );
    face(
      [
        [-X, 0, Z],
        [-X, 0, -Z],
        [-X, H, -Z],
        [-X, H, Z],
      ],
      [1, 0, 0],
      2,
    );
    face(
      [
        [X, 0, -Z],
        [X, 0, Z],
        [X, H, Z],
        [X, H, -Z],
      ],
      [-1, 0, 0],
      2,
    );
    r.statics.add({ surface: 'lab.tent', ...b.build() });
    const soft: LightDesc[] = [];
    for (const [x, k] of [
      [0, 1],
      [-4, 0.22],
      [4, 0.22],
    ])
      for (let i = -2; i <= 2; i++)
        soft.push({
          type: 'point',
          pos: [x, H - 0.1, i * 1.9],
          color: [1, 1, 1],
          intensity: 26000 * k,
          radius: 14,
          size: 0.8,
        });
    r.lights.groups.add(soft);
  } else {
    await installMaterials(r).catch(e => console.warn('[lab] materials: ' + e));
    const R = rng(num('seed', 5)),
      G = [
        [-400, 400],
        [400, 400],
        [400, -400],
        [-400, -400],
      ].map(([x, z]) => b.vert(x, -0.19, z, up, x, z, MAT.concrete));
    b.quad(G[0], G[1], G[2], G[3]);
    const wall = (x0: number, z0: number, x1: number, z1: number, h: number, m: number) => {
      const F = (n: Vec3, p: Vec3[]) => {
          const N = packOct(...n),
            v = p.map(c =>
              b.vert(c[0], c[1], c[2], N, n[0] ? c[2] * -n[0] : c[0] * (n[2] || 1), n[1] ? c[2] : -c[1], m),
            );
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
          h = 7 + R() * R() * 34;
        if (s < 0 || Math.abs(x) > 30)
          wall(x, s < 0 ? -48 : 30, x + 21 + R() * 4, s < 0 ? -28 : 50, h, W[Math.floor(R() * 5)]);
      }
    r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'lab' });
    addStreetPatch(r);
  }
  await extras(r);
  const file = params.get('file'),
    car = createCar(ctx, file ? [file] : undefined);
  await car.init?.();
  const refs: Record<string, any> = (await (await fetch('/data/car/cameras.json')).json()).cameras,
    world = (p: Vec3): Vec3 => v3.add(at, quat.rot(q, p)),
    info = car.model!.info;
  (window as any).__car = car;
  const shot = document.createElement('div'),
    img = document.createElement('img');
  shot.style.cssText =
    'position:fixed;left:0;top:0;width:50vw;height:100vh;overflow:hidden;background:#222;display:none';
  img.style.cssText = 'position:absolute;transform-origin:0 0';
  shot.append(img);
  document.body.append(shot);
  let size = [0, 0],
    spin = 0.3;

  const view = async () => {
    const s = ctx.settings,
      set = (k: 'paint' | 'wheelFinish' | 'caliper' | 'plate', v: string | null) => {
        if (v && s[k] !== v) {
          s[k] = v;
          ctx.bus.emit('settings', { key: k });
        }
      };
    set('paint', params.get('paint') ?? 'white');
    set('wheelFinish', params.get('wheels') ?? 'indigo');
    set('caliper', params.get('caliper') ?? 'yellow');
    set('plate', params.get('plate'));
    car.wear.fix = {};
    for (const [k, f] of Object.entries(FIX)) if (params.has(k)) car.wear.fix[f] = num(k, 0);
    if (params.has('hot')) car.wear.disc.fill(num('hot', 40));
    if (studio) {
      r.env.hour = num('hour', 0.5);
      r.env.streetLights = 1;
    }
    const id = params.get('ref'),
      k = id ? refs[id] : null,
      solo = params.has('solo');
    if (k && !solo) {
      img.src = `/.cache/car/ref/${id}.jpg`;
      await img.decode().catch(() => {});
    }
    // from here on nothing waits: the harness turns the camera back to its old direction every frame until this
    // function is done
    const c = r.camera;
    c.up = [0, 1, 0];
    let W = innerWidth,
      H = innerHeight;
    shot.style.display = 'none';
    if (k) {
      // photo camera: the engine always looks through the middle of its picture, so the canvas is centred on the
      // photo's principal point
      const R = k.R.flat(),
        half = solo ? innerWidth : innerWidth / 2,
        [x0, y0, x1, y1] = params.get('crop')?.split(',').map(Number) ?? [0, 0, k.w, k.h],
        z = Math.min(half / (x1 - x0), innerHeight / (y1 - y0)),
        left = (half - (x1 - x0) * z) / 2 - x0 * z,
        top = (innerHeight - (y1 - y0) * z) / 2 - y0 * z;
      const px = left + k.cx * z + (solo ? 0 : half),
        py = top + k.cy * z;
      W = Math.min(5000, 2 * Math.ceil(Math.max(px - (solo ? 0 : half), innerWidth - px)));
      H = Math.min(4000, 2 * Math.ceil(Math.max(py, innerHeight - py)));
      c.pos = world(k.C);
      c.target = v3.add(c.pos, quat.rot(q, [R[6], R[7], R[8]]));
      c.up = quat.rot(q, [-R[3], -R[4], -R[5]]);
      c.fovY = 2 * Math.atan(H / 2 / (k.f * z));
      L.canvas.style.cssText = `position:fixed;left:${px - W / 2}px;top:${py - H / 2}px;width:${W}px;height:${H}px;display:block`;
      if (!solo) {
        img.style.width = k.w * z + 'px';
        img.style.left = left + 'px';
        img.style.top = top + 'px';
        shot.style.display = 'block';
      }
    } else {
      L.canvas.style.cssText = 'width:100vw;height:100vh;display:block';
      const p = PARTS[params.get('part') ?? ''] ?? [35, 8, 6.2, [0, 0.6, 0], 32],
        yaw = num('yaw', p[0]) * DEG,
        el = num('pitch', p[1]) * DEG,
        D = num('dist', p[2]),
        T = (params.get('tgt')?.split(',').map(Number) as Vec3) ?? p[3];
      c.pos = world([
        T[0] - Math.sin(yaw) * Math.cos(el) * D,
        T[1] + Math.sin(el) * D,
        T[2] - Math.cos(yaw) * Math.cos(el) * D,
      ]);
      c.target = world(T);
      c.fovY = num('fov', p[4] ?? 34) * DEG;
    }
    size = [W, H];
    c.cut = true;
  };
  L.view = view;
  await view();

  return dt => {
    const dpr = num('dpr', 1),
      w = size[0] * dpr,
      h = size[1] * dpr;
    if (r.outW !== Math.round(w) || r.outH !== Math.round(h)) r.resize(w, h, num('scale', 1));
    const p = ctx.player,
      v = num('speed', 0) / 3.6,
      st = num('steer', 0) * DEG,
      drop = num('drop', 0);
    p.pos = [...at];
    p.quat = q;
    p.yaw = studio ? 0 : -Math.PI / 2;
    p.speed = v;
    p.lights = num('lights', 0) as 0 | 1 | 2;
    p.brake = num('brake', 0);
    p.indicators = num('ind', 0) as -1 | 0 | 1;
    p.reversing = params.has('rev');
    p.drs = num('drs', 0);
    p.steer = st / (38 * DEG);
    p.rpm = num('rpm', 900);
    p.gear = num('gear', 1);
    p.odometer = num('odo', 4) * 1000;
    ctx.time += dt;
    if (!params.has('ind')) ctx.time = 0;
    info.wheels.forEach((k, i) => {
      const s = p.wheels[i];
      if (!i) spin += (v * dt) / k.radius;
      s.pos = world([k.pos[0], k.pos[1] + drop, k.pos[2]]);
      s.steer = i < 2 ? st : 0;
      s.camber = (i < 2 ? -1.8 : -1.6) * DEG;
      s.omega = v / k.radius;
      s.spin = spin;
      s.normal = [0, 1, 0];
      s.contactPos = world([k.pos[0], 0, k.pos[2]]);
      s.contact = true;
    });
    car.update!(dt, dt);
    if (params.has('hot')) car.wear.disc.fill(num('hot', 40));
  };
});
