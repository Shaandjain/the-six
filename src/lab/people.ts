/** People lab: lab/people.html?view=
 *  line      people at 3, 8, 20 and 50 m (&d=8 one row only, &style=night &temp=-5 &seed=1 &turn=1 slowly turning)
 *  walk      side view of a walk with foot-slide measurement from the pose the GPU drew (&clip=brisk &body=0|1 &speed=1.4)
 *  clips     every clip side by side (&t=0.4 frozen at that share of the clip, &body=1)
 *  wear      twelve outfits (&style= &temp=)
 *  pets      dogs on leashes and a pushchair (&go=1 walking, &speed=1.3)
 *  crossing  a corner with signals and a crowd (&hour=8.5 &doy=202 &hood=Financial+District, &crowd=2 twice as many),
 *  &car=14 drives a car over the sidewalk and reports the smallest gap
 *  street    a crowd in the real city (&city=test the small one): &at=bay-king (corner of two streets) or x,z,yaw, &from=12,9 metres from the corner, &site=bench|line|stop goes to the
 *              nearest one with people, &warm=20 seconds of life before the picture, &without=gi,props
 *  plus the harness parameters: hour, doy, weather, cam, with=sky,gi,post, dbg */
import { extras } from './extras';
import { gamelab } from './gamelab';
import { num, params, type Lab } from './harness';
import { DEG, packOct, type Vec3 } from '../core/math';
import { hashU32 } from '../core/rng';
import { installMaterials } from '../materials';
import { MAT } from '../materials/table';
import { WorldMeshBuilder } from '../render/statics';
import type { Ctx, Module, WalkEdge, WalkNode } from '../game/api';
import type { Renderer } from '../render/renderer';
import { createCity } from '../city/index';
import { signalState } from '../city/signals';
import { createPeople, type People } from '../people';
import { JOINTS } from '../people/assets';
import { MAXP } from '../people/gpu';
import { HELD, WALK, type Person } from '../people/sim';
import type { Site } from '../people/sites';
import type { Style } from '../people/looks';

const PARTS = import.meta.glob([
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
]) as Record<string, () => Promise<Record<string, (...a: unknown[]) => unknown>>>;

if (!params.has('town')) params.set('town', '0');

const view = params.get('view') ?? 'line',
  style = (params.get('style') ?? 'shop') as Style,
  temp = params.has('temp') ? num('temp', 15) : undefined;

const say = (t: string) => {
  let e = document.getElementById('note');
  if (!e) {
    e = document.createElement('pre');
    e.id = 'note';
    e.style.cssText =
      'position:fixed;left:16px;top:12px;margin:0;color:#fff;font:14px/1.5 ui-monospace,monospace;text-shadow:0 1px 3px #000;z-index:9';
    document.body.append(e);
  }
  e.textContent = t;
};

/** flat ground and a wall, or two streets that meet */
function stage(r: Renderer, street: boolean) {
  const b = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    rect = (x0: number, z0: number, x1: number, z1: number, y: number, m: number) => {
      const q = [
        [x0, z1],
        [x1, z1],
        [x1, z0],
        [x0, z0],
      ].map(([x, z]) => b.vert(x, y, z, up, x, z, m, 0));
      b.quad(q[0], q[1], q[2], q[3]);
    };
  const wall = (x0: number, z0: number, x1: number, z1: number, h: number, m: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0),
      n = packOct(-(z1 - z0) / l, 0, (x1 - x0) / l),
      q = (
        [
          [0, 0],
          [1, 0],
          [1, h],
          [0, h],
        ] as const
      ).map(([t, y]) => b.vert(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, n, l * t, -y, m, 0));
    b.quad(q[0], q[1], q[2], q[3]);
  };
  if (!street) {
    rect(-90, -90, 90, 90, 0, MAT.sidewalk);
    wall(-90, -64, 90, -64, 14, MAT.brick_red);
  } else {
    rect(-90, -7, 90, 7, -0.15, MAT.asphalt);
    rect(-7, -90, 7, -7, -0.15, MAT.asphalt);
    rect(-7, 7, 7, 90, -0.15, MAT.asphalt);
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      rect(
        Math.min(a * 7, a * 90),
        Math.min(c * 7, c * 90),
        Math.max(a * 7, a * 90),
        Math.max(c * 7, c * 90),
        0,
        MAT.sidewalk,
      );
      for (const [p, q, s, t] of [
        [a * 90, c * 12, a * 12, c * 12],
        [a * 12, c * 12, a * 12, c * 90],
      ])
        a * c > 0 ? wall(p, q, s, t, 11, MAT.brick_red) : wall(s, t, p, q, 11, MAT.limestone);
    }
    for (const s of [-1, 1])
      for (let k = -3; k <= 3; k++) {
        rect(k * 1.9 - 0.3, s * 10 - 1.5, k * 1.9 + 0.3, s * 10 + 1.5, -0.145, MAT.paint_white);
        rect(s * 10 - 1.5, k * 1.9 - 0.3, s * 10 + 1.5, k * 1.9 + 0.3, -0.145, MAT.paint_white);
      }
  }
  r.statics.add({ surface: 'world_basic', ...b.build(), hf: true });
}

/** Two streets with sidewalks, four crosswalks and signals, as the city module would describe them */
function corner(ctx: Ctx) {
  const N: WalkNode[] = [],
    E: WalkEdge[] = [],
    node = (x: number, z: number) => {
      N.push({ id: N.length, pos: [x, 0, z], edges: [] });
      return N.length - 1;
    },
    edge = (a: number, b: number, kind: WalkEdge['kind'], width: number, signal = -1, group = -1, road = 0) => {
      const id = E.length,
        p = N[a].pos,
        q = N[b].pos;
      E.push({ id, a, b, length: Math.hypot(p[0] - q[0], p[2] - q[2]), width, kind, signal, group, edge: road });
      N[a].edges.push(id);
      N[b].edges.push(id);
    };
  const c: Record<string, number> = {};
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const k = (c[`${x}${z}`] = node(x * 9.6, z * 9.6));
      let p = k,
        q = k;
      for (let i = 1; i <= 8; i++) {
        const a = node(x * (9.6 + i * 10), z * 9.6),
          b = node(x * 9.6, z * (9.6 + i * 10));
        edge(p, a, 'sidewalk', 3.4, -1, -1, 0);
        edge(q, b, 'sidewalk', 3.4, -1, -1, 1);
        p = a;
        q = b;
      }
    }
  const cross = (a: string, b: string, dx: number, dz: number, g: number) => {
    const A = N[c[a]].pos,
      B = N[c[b]].pos,
      p = node(A[0] + dx * 2.2, A[2] + dz * 2.2),
      q = node(B[0] - dx * 2.2, B[2] - dz * 2.2);
    edge(c[a], p, 'path', 3);
    edge(p, q, 'crosswalk', 3, 0, g, dx ? 1 : 0);
    edge(q, c[b], 'path', 3);
  };
  cross('-1-1', '1-1', 1, 0, 0);
  cross('-11', '11', 1, 0, 0);
  cross('-1-1', '-11', 0, 1, 1);
  cross('1-1', '11', 0, 1, 1);
  const hood = params.get('hood') ?? 'Financial District',
    road = (id: number, name: string) => ({
      id,
      a: 0,
      b: 1,
      name,
      cls: 2,
      limit: 40,
      lanes: 4,
      oneway: false,
      length: 180,
      width: 14,
      layer: 0,
      pts: new Float32Array(id ? [0, 0, -90, 0, 0, 90] : [-90, 0, 0, 90, 0, 0]),
      hood: 0,
    }),
    C = ctx.city,
    flat: Vec3 = [0, 1, 0];
  Object.assign(C, {
    walkNodes: N,
    walkEdges: E,
    edges: [road(0, 'Queen Street West'), road(1, 'Bay Street')],
    signals: [
      {
        id: 0,
        pos: [0, 0, 0],
        cycle: 40,
        offset: num('offset', 0),
        groups: [
          { green: [0, 9], yellow: 9, kind: 'walk', yaw: Math.PI / 2 },
          { green: [20, 29], yellow: 9, kind: 'walk', yaw: 0 },
        ],
      },
    ],
    hoodAt: () => hood,
    signalState: (s: number, g: number) => signalState(C.signals, s, g, ctx.time),
    nearestRoad: () => null,
    ground: (x: number, z: number) => {
      const on = Math.abs(x) < 7 || Math.abs(z) < 7;
      return { y: on ? -0.15 : 0, n: flat, tag: on ? 'asphalt' : 'concrete', deck: false };
    },
  });
}

/** the streamed city with everything that is drawn in it, and people */
async function street(ctx: Ctx, L: Lab, P: People): Promise<Module[]> {
  const { r } = L,
    c = r.camera,
    without = (params.get('without') ?? '').split(',');
  for (const path of [
    'sky',
    'gi',
    'reflections',
    'post',
    'city/facades',
    'city/kit',
    'landmarks',
    'props',
    'vegetation',
  ]) {
    const name = path.split('/').pop()!,
      f = PARTS[`../${path}/index.ts`];
    if (f && !without.includes(name))
      r.modules[name] = await (await f())['install' + name[0].toUpperCase() + name.slice(1)](r, ctx);
  }
  const city = (ctx.city = await createCity(ctx));
  await city.init!();
  let warm = 0,
    seek = '';
  const look = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    c.pos = [x, y, z];
    c.target = [tx, ty, tz];
    c.cut = true;
  };
  const go = async () => {
    const at = params.get('at') ?? 'bay-king',
      n = at.split(',').map(Number),
      [a, b] = at.toLowerCase().split('-'),
      up = num('up', 1.65);
    let x = n[0],
      z = n[1],
      tx = x - Math.sin(n[2] ?? 0) * 10,
      tz = z - Math.cos(n[2] ?? 0) * 10;
    if (n.length < 2) {
      const j = city.nodes.find(q => {
          const l = q.edges.map(e => city.edges[e].name.toLowerCase());
          return l.some(s => s.startsWith(a)) && l.some(s => s.startsWith(b));
        })!,
        [dx, dz] = (params.get('from') ?? '14,11').split(',').map(Number);
      tx = j.pos[0];
      tz = j.pos[2];
      x = tx + dx;
      z = tz + dz;
    }
    const y = city.ground(x, z).y;
    await city.prefetch([x, y, z]);
    if (!params.has('cam')) look(x, y + up, z, tx, y + up - 0.5, tz);
    ctx.player.pos = [x + 100, y - 50, z]; /* no car in the way */
    ctx.bus.emit('teleport', { pos: [x, y, z], yaw: 0 });
    warm = num('warm', 20);
    seek = params.get('site') ?? '';
  };
  await go();
  L.reuse = ['at', 'from', 'up', 'site', 'warm'];
  L.view = go;
  return [
    P,
    { name: 'city', update: city.update },
    {
      name: 'street',
      update() {
        if (!P.gpu || !P.sim.walks) return;
        for (; warm > 0; warm -= 0.05) {
          ctx.time += 0.05;
          P.update!(0.05, 1);
        }
        if (seek) {
          const d = (s: Site) => Math.hypot(s.x - c.pos[0], s.z - c.pos[2]),
            s = [...P.sites.list.values()].filter(s => s.kind === seek && s.folk.length).sort((p, q) => d(p) - d(q))[0];
          seek = '';
          if (s) {
            const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)],
              k = num('dist', 4.5);
            look(s.x + f[0] * k - f[1] * k * 0.35, s.y + 1.5, s.z + f[1] * k + f[0] * k * 0.35, s.x, s.y + 0.85, s.z);
          }
        }
        let n = 0;
        for (const p of P.sim.all) if (p.on) n++;
        (window as any).__walk = { n, ms: P.ms, ...P.gpu.stats };
      },
    },
  ];
}

await gamelab(async (ctx, L) => {
  const { r } = L;
  await installMaterials(r);
  if (view !== 'street') await extras(r);
  const P = createPeople(ctx),
    cam = r.camera,
    free = !params.has('cam'),
    T0 = num('seed', 1);
  ctx.people = P;
  P.quiet = view !== 'crossing' && view !== 'street';
  P.boost = num('crowd', view === 'crossing' ? 2 : 1);
  ctx.player.pos = [0, -50, 400];
  (window as any).__people = P;
  if (view === 'street') return street(ctx, L, P);
  const put = (
    x: number,
    z: number,
    yaw: number,
    k: number,
    want: Parameters<People['make']>[6] = {},
    s = style,
  ): Person | null => {
    const p = P.make(x, 0, z, yaw, s, hashU32(k * 7919 + T0 * 104729), want, temp);
    if (p) p.fixed = true;
    return p;
  };
  stage(r, view === 'crossing');
  if (view === 'crossing') {
    corner(ctx);
    ctx.player.pos = [0, 0, 16];
  }
  let born = false;
  const once = (f: () => void) => {
    if (!born && P.assets && P.gpu) {
      born = true;
      f();
    }
  };

  // what the GPU posed, for measuring
  const d = r.gpu.device,
    STR = 58,
    back = d.createBuffer({ size: 2 * MAXP * STR * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let busy = false;
  /** a point fixed to joint j of person i: `u` = where it is in the rest pose, seen from the joint */
  const pose = async (f: (point: (i: number, j: number, u: Vec3) => Vec3) => void) => {
    if (busy || !P.gpu) return;
    busy = true;
    const e = d.createCommandEncoder(),
      src = P.gpu.poseBuffer,
      cur = P.gpu.half;
    e.copyBufferToBuffer(src, 0, back, 0, back.size);
    d.queue.submit([e.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(back.getMappedRange().slice(0));
    back.unmap();
    busy = false;
    f((i, j, u) => {
      const o = (cur * MAXP + i) * STR * 4,
        q = o + j * 8,
        R = o + JOINTS * 8,
        y = a[R + 3],
        s = Math.sin(y),
        c = Math.cos(y),
        [X, Y, Z, w] = a.subarray(q, q + 4),
        t = [2 * (Y * u[2] - Z * u[1]), 2 * (Z * u[0] - X * u[2]), 2 * (X * u[1] - Y * u[0])],
        x = a[q + 4] + u[0] + w * t[0] + Y * t[2] - Z * t[1],
        z = a[q + 6] + u[2] + w * t[2] + X * t[1] - Y * t[0];
      return [
        a[R] + c * x + s * z,
        a[R + 1] + a[q + 5] + u[1] + w * t[1] + Z * t[0] - X * t[2],
        a[R + 2] + c * z - s * x,
      ];
    });
  };

  const V: Record<string, (dt: number) => void> = {
    line() {
      const one = num('d', 0);
      if (free) {
        cam.pos = [0, 1.32, 0];
        cam.target = [0, one ? 0.95 : 1.2, one ? -one : -8];
        if (one) cam.fovY = Math.min(50, (2 * Math.atan(1.25 / one)) / DEG) * DEG;
      }
      once(() => {
        if (one) {
          const n = Math.max(3, Math.round(num('n', one < 5 ? 4 : 7)));
          for (let i = 0; i < n; i++) put((i - (n - 1) / 2) * 0.82, -one, Math.PI + 0.25 * Math.sin(i * 2.4), i);
          return;
        }
        put(-1.72, -3.1, Math.PI + 0.5, 1);
        put(1.7, -3, Math.PI - 0.45, 2);
        for (let i = 0; i < 5; i++) put((i - 2) * 1.42, -8, Math.PI + 0.3 * Math.sin(i * 3), 10 + i);
        for (let i = 0; i < 8; i++) {
          const g = Math.floor(i / 2) - 2;
          put((g + 0.36 + (i & 1) * 0.17) * 3.55, -20, i * 1.9, 20 + i);
        }
        for (let i = 0; i < 16; i++) {
          const g = Math.floor(i / 4) - 2;
          put((g + 0.62 + (i & 3) * 0.09) * 8.8, -50 - (i % 3), i * 1.3, 40 + i);
        }
      });
      if (params.has('turn')) for (const p of P.sim.all) if (p.on) p.gyaw = p.yaw = p.yaw + 0.01;
    },
    clips() {
      const names = Object.keys(P.assets?.clips ?? {}).filter(n => !n.startsWith('o_')),
        body = num('body', 0) as 0 | 1,
        t = num('t', -1);
      if (free) {
        cam.pos = [0, 1.5, 11.5];
        cam.target = [0, 0.75, 0];
        cam.fovY = 36 * DEG;
      }
      once(() =>
        names.forEach((n, i) => {
          const p = put(((i % 9) - 4) * 1.25, -Math.floor(i / 9) * 2.6 + 1.2, Math.PI + num('yaw', 0.6), i + 3, {
            body,
            right: n === 'phone' || n === 'call' ? 'phone' : null,
          });
          if (p) p.act = n;
        }),
      );
      if (t >= 0 && P.gpu)
        names.forEach((n, i) => {
          const c = P.assets!.clips[n],
            o = i * 28,
            k = body * P.assets!.frames + c.first + Math.min(c.n - 1, Math.floor(t * c.n));
          P.gpu!.rec.set([k, k, 0, 0, k, k, 0, 0], o + 8);
        });
      say(names.join('  '));
    },
    wear() {
      if (free) {
        cam.pos = [0, 1.45, 8.4];
        cam.target = [0, 0.86, 0];
        cam.fovY = 30 * DEG;
      }
      once(() => {
        for (let i = 0; i < 12; i++)
          put(
            (i - 5.5) * 0.72,
            i & 1 ? -0.5 : 0.3,
            Math.PI + 0.35 * Math.sin(i * 1.7),
            100 + i,
            {},
            params.get('style')
              ? style
              : (
                  [
                    'office',
                    'shop',
                    'market',
                    'night',
                    'campus',
                    'visitor',
                    'home',
                    'work',
                    'run',
                    'office',
                    'home',
                    'night',
                  ] as Style[]
                )[i],
          );
      });
    },
  };
  // ---- dogs, leashes, a pushchair
  const herd: Person[] = [];
  V.pets = dt => {
    once(() => {
      for (let i = 0; i < 6; i++) {
        const p = put((i - 2.5) * 1.7, 0, Math.PI + 0.5, i, { right: null });
        if (!p) continue;
        if (i === 2) P.pushchair(p);
        else P.walkDog(p);
        herd.push(p);
      }
    });
    if (params.has('go'))
      for (const p of herd) {
        p.mode = HELD;
        p.yaw = -Math.PI / 2;
        p.v = num('speed', 1.3);
        p.x += p.v * dt;
      }
    if (free && herd[0]) {
      const x = herd[0].x + 4.25;
      cam.pos = [x, 1.35, 6.4];
      cam.target = [x, 0.72, 0];
      cam.fovY = 34 * DEG;
    }
  };
  // ---- walk: a straight line, camera alongside
  let W: Person | null = null,
    prev: Record<string, Vec3> = {},
    log: number[] = [],
    t = 0,
    lastT = 0;
  V.walk = dt => {
    once(() => {
      W = put(0, 0, -Math.PI / 2, num('who', 5), { body: num('body', 0) as 0 | 1, right: null });
      if (!W) return;
      W.look.gait = params.get('clip') ?? 'walk';
      W.mode = HELD;
    });
    if (!W || !P.assets) return;
    const c = P.assets.clips[W.look.gait],
      v = num('speed', (c.stride / c.sec) * W.look.size[0]);
    W.v = v;
    W.x += v * dt;
    t += dt;
    if (free) {
      cam.pos = [W.x, 0.95, num('dist', 3.1)];
      cam.target = [W.x, 0.86, 0];
      cam.fovY = 42 * DEG;
    }
    const now = t;
    void pose(J => {
      const i = P.sim.all.indexOf(W!),
        step = now - lastT,
        h = W!.look.size[0],
        sole = (j: number, back: number) =>
          J(i, j, [0, -P.assets!.rest[(W!.look.body * JOINTS + j) * 4 + 1] * h, back * h]);
      for (const [k, j] of [
        ['R', 22],
        ['L', 18],
      ] as const) {
        const heel = sole(j, 0.045),
          ball = sole(j + 1, 0),
          low = heel[1] < ball[1],
          q = low ? heel : ball,
          o = prev[k + low];
        if (o && step > 1e-4 && step < 0.1 && q[1] < 0.008) log.push(Math.hypot(q[0] - o[0], q[2] - o[2]) / step);
        prev[k + true] = heel;
        prev[k + false] = ball;
      }
      lastT = now;
    });
    const down = log.map(l => l / v).sort((a, b) => a - b),
      q = (f: number) => (down.length ? (down[Math.floor(f * (down.length - 1))] * 100).toFixed(1) : '-');
    say(
      `${W.look.gait}  ${v.toFixed(2)} m/s   sole on the ground: median slip ${q(0.5)} % of the speed, 90 % below ${q(0.9)} %   (${down.length} samples)`,
    );
    (window as any).__slide = { median: q(0.5), p90: q(0.9), n: down.length };
  };
  // ---- crossing: a corner of the city, with or without a car on the sidewalk
  let run = -1,
    least = 9,
    dodges = 0,
    close = 0;
  ctx.bus.on('dodge', () => dodges++);
  ctx.bus.on('near-miss', e => {
    if (e.other === 'person') close++;
  });
  V.crossing = dt => {
    if (free) {
      cam.pos = [-8.6, 1.6, 17.5];
      cam.target = [-3.5, 0.95, 0];
      cam.fovY = 46 * DEG;
    }
    once(() => ctx.bus.emit('city', {}));
    const A = P.sim;
    if (params.has('car')) {
      const v = num('car', 14),
        pl = ctx.player;
      if (run < 0) run = 0;
      run += dt;
      const a = run % 9,
        z = 60 - v * a,
        x = 9.4 + 1.1 * Math.sin(a * 1.7);
      pl.vel = [(x - pl.pos[0]) / Math.max(dt, 1e-3), 0, -v];
      if (a < dt * 2) pl.vel = [0, 0, -v];
      pl.pos = [x, 0, z];
      pl.yaw = Math.atan2(-pl.vel[0], v);
      pl.speed = v;
      r.boxes.push({ pos: [x, 0.65, z], half: [0.95, 0.6, 2.28], yaw: pl.yaw } as never);
      for (const p of A.all)
        if (p.on) {
          const dx = p.x - x,
            dz = p.z - z,
            c = Math.cos(pl.yaw),
            s = Math.sin(pl.yaw),
            g = Math.hypot(
              Math.max(0, Math.abs(dx * c - dz * s) - 0.95),
              Math.max(0, Math.abs(dx * s + dz * c) - 2.286),
            );
          if (g < least) least = g;
        }
    }
    let n = 0,
      w = 0;
    for (const p of A.all)
      if (p.on) {
        n++;
        if (p.mode === WALK) w++;
      }
    const s = ctx.city.signals[0];
    say(
      `${n} people, ${w} walking   ${s ? `signal ${((ctx.time - s.offset) % s.cycle).toFixed(0)} s  E-W ${['stop', 'flash', 'walk'][ctx.city.signalState(0, 0)]}  N-S ${['stop', 'flash', 'walk'][ctx.city.signalState(0, 1)]}` : ''}   ${P.ms.toFixed(2)} ms CPU${params.has('car') ? `   car: ${dodges} dodges, ${close} near misses, smallest gap ${least.toFixed(2)} m` : ''}`,
    );
    (window as any).__walk = { n, w, dodges, close, least, ms: P.ms };
  };
  return [P, { name: 'view', update: (dt: number) => V[view]?.(dt) }];
});
