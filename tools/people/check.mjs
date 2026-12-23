#!/usr/bin/env node
/** Runs the pedestrians on the real city data without a picture and measures how they behave.
 *  node tools/people/check.mjs early|streets|crowd|car|cross|stop|peaks|drive|all [--city /city] [--dump out.json] [--at Kensington] [--entry /src/people/index.ts]
 *  early: missions put people on the street before the first frame                       streets: people per 100 m of sidewalk that src/people/place.ts asks for [--name Queen]
 *  crowd: how many, who, how close together, how much CPU, at typical places and hours     car: drives over busy sidewalks; the smallest gap to anybody must stay above zero
 *  cross: who steps onto the road at which light                                         stop: boarding a streetcar
 *  peaks: the longest frames on the main thread while the player drives up Bay Street in the morning peak drive: how
 *  many people stand and walk along the street ahead of a moving car, and how many place.ts wants there */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { open } from '../test/missions_env.mjs';

const a = process.argv.slice(2),
  opt = {},
  what = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else what.push(a[i]);

const env = await open(),
  { createSim } = await env.load('/src/lab/missions_sim.ts'),
  { createPeople } = await env.load(opt.entry ?? '/src/people/index.ts'),
  M = await env.load('/src/core/math.ts'),
  S = await env.load('/src/people/sim.ts'),
  MODE = ['walk', 'wait', 'stay', 'goto', 'follow', 'flee', 'held', 'jay'];

const none = () => ({}),
  device = {
    createBuffer: none,
    createSampler: none,
    createBindGroupLayout: none,
    createBindGroup: none,
    createTexture: () => ({ createView: none }),
    queue: { writeBuffer() {}, writeTexture() {} },
  };

/** a game context with people, a camera behind the car, no renderer */
async function world(o = {}) {
  let P, hook;
  const s = await createSim(opt.city ?? '/city', ctx => {
    const r = ctx.r;
    Object.assign(r, {
      gpu: { device, queue: device.queue },
      track: p => p,
      compute: none,
      surfaces: { register() {} },
      install: h => {
        hook = h;
      },
      shadows: { count: 0, planes: [], splits: [] },
      stats: { drawCalls: 0 },
      camera: { pos: [0, 0, 0], fovY: 0.87, viewProj: new Float32Array(16) },
    });
    Object.assign(r.env, { lightDir: [0.4, 0.8, 0.3], wind: { speed: 2 }, seconds: 0 });
    ctx.player.fixed = () => {};
    P = ctx.people = createPeople(ctx);
    return [
      P,
      {
        name: 'cam',
        update() {
          look(ctx);
        },
      },
    ];
  });
  const ctx = s.ctx;
  let drive = null;
  const look = () => {
    const c = ctx.r.camera,
      p = ctx.player,
      f = [-Math.sin(p.yaw), -Math.cos(p.yaw)],
      eye = [p.pos[0] - f[0] * 5, p.pos[1] + 1.8, p.pos[2] - f[1] * 5];
    c.pos = eye;
    c.viewProj = M.mat4.mul(
      M.mat4.perspective(0.87, 1.55, 0.1),
      M.mat4.lookAt(eye, [p.pos[0] + f[0] * 20, p.pos[1] + 1.2, p.pos[2] + f[1] * 20], [0, 1, 0]),
    );
  };
  const at = (x, z, yaw = 0) => {
    const g = ctx.city.ground(x, z),
      p = ctx.player;
    p.pos = [x, g.y, z];
    p.yaw = yaw;
    p.vel = [0, 0, 0];
    p.speed = 0;
    look();
    ctx.bus.emit('teleport', { pos: p.pos, yaw });
  };
  const w = {
    ctx,
    P,
    at,
    hook: () => hook,
    log: s.log,
    async run(sec, each) {
      const cull = [];
      await s.run(Math.round(sec * 60), () => {
        const t = performance.now();
        hook?.record({}, ctx.r, {});
        cull.push(performance.now() - t);
        const end = each?.();
        drive?.(1 / 60);
        return end;
      });
      return cull;
    },
    drive(f) {
      drive = f;
    },
  };
  ctx.r.env.hour = o.hour ?? 12;
  ctx.r.env.doy = o.doy ?? 202;
  while (!P.assets) await new Promise(f => setTimeout(f, 20));
  return w;
}

const live = P => P.sim.all.slice(0, P.sim.top).filter(p => p.on),
  count = (l, f) => {
    const m = {};
    for (const p of l) {
      const k = f(p);
      m[k] = (m[k] ?? 0) + 1;
    }
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(' ');
  };

const PLACES = [
  ['Bay and King, Tuesday 8:30', 'bay-king', 202, 8.5],
  ['Bay and King, Tuesday 11', 'bay-king', 202, 11],
  ['Kensington, Saturday noon', 'augusta-baldwin', 213, 12],
  ['King West, Friday 23 h', 'king-portland', 135, 23],
  ['Queen and Spadina, Saturday 15 h', 'queen-spadina', 213, 15],
  ['Cabbagetown, Tuesday 20 h', [1500, -1300], 202, 20],
  ['spawn, default day 10 h', [-3.8, 709], 200, 10],
];

const find = (ctx, q) => {
  if (Array.isArray(q)) return q;
  const [x, y] = q.split('-').map(s => s.toLowerCase()),
    n = ctx.city.nodes.find(n => {
      const names = n.edges.map(e => ctx.city.edges[e].name.toLowerCase());
      return names.some(s => s.startsWith(x)) && names.some(s => s.startsWith(y));
    });
  return n ? [n.pos[0], n.pos[2]] : [0, 0];
};

const dump = [];

/** Before the first step the neighbour lists are empty; looking somebody up in them must end. In a process of its own,
 *  because the failure is an endless loop. */
async function early() {
  if (opt.inner) {
    const { ctx, P } = await world(),
      [x, y, z] = ctx.player.pos;
    new S.Sim(ctx).free(x, z, 1);
    P.spawn([x, y, z - 6], 0);
    P.crowd([x + 9, y, z], 5, 12);
    console.log(`before the first step: ${live(P).length} people placed`);
    return true;
  }
  const q = spawnSync(
    process.execPath,
    [process.argv[1], 'early', '--inner', '1', ...(opt.city ? ['--city', opt.city] : [])],
    { timeout: 90000, encoding: 'utf8' },
  );
  console.log(
    q.status === 0
      ? q.stdout.trim()
      : `before the first step: BAD, ${q.error?.code === 'ETIMEDOUT' ? 'hangs' : q.stderr}`,
  );
  return q.status === 0;
}

async function streets() {
  const { ctx, P } = await world(),
    at = [
      ['Tue 8:30', 202, 8.5],
      ['Tue 11', 202, 11],
      ['Tue 17:30', 202, 17.5],
      ['Fri 23', 135, 23],
      ['Sat 12', 213, 12],
      ['Sat 15', 213, 15],
      ['Sun 10', 200, 10],
    ],
    sum = new Map();
  for (const c of P.sim.walks.chains) {
    const e = ctx.city.edges[c.edge];
    if (!e?.name || c.path || c.stub || c.len < 25) continue;
    const k = `${e.name} / ${ctx.city.hoodAt(c.mx, c.mz)}`,
      v = sum.get(k) ?? { l: 0, d: at.map(() => 0) };
    v.l += c.len;
    at.forEach(([, doy, hour], i) => {
      v.d[i] += c.len * P.places.density(c, { hour, doy, rain: 0, snow: 0, temp: 18 });
    });
    sum.set(k, v);
  }
  console.log('people per 100 m'.padEnd(60) + at.map(a => a[0].padStart(10)).join(''));
  for (const [k, v] of [...sum].sort((a, b) => b[1].d[1] / b[1].l - a[1].d[1] / a[1].l))
    if (v.l > 250 && (!opt.name || k.includes(opt.name)))
      console.log(k.padEnd(60) + v.d.map(d => ((100 * d) / v.l).toFixed(1).padStart(10)).join(''));
}

async function crowd() {
  const w = await world(),
    { ctx, P } = w;
  await w.run(0.2);
  console.log(`network: ${P.sim.walks.chains.length} chains, ${P.sites.list.size} stops`);
  for (const [name, q, doy, hour] of PLACES) {
    if (opt.at && !name.includes(opt.at)) continue;
    const [x, z] = find(ctx, q);
    ctx.r.env.doy = doy;
    ctx.r.env.hour = hour;
    w.at(x + 3, z + 3);
    await w.run(0.3);
    const n0 = live(P).length;
    let t = 0,
      n = 0,
      worst = 0,
      close = 0,
      pairs = 0,
      road = 0;
    const cull = await w.run(20, () => {
      const l = live(P);
      t += P.ms;
      n++;
      worst = Math.max(worst, P.ms);
      if (n % 60) return;
      for (const p of l) {
        const r = ctx.city.nearestRoad(p.x, p.z, p.y, 25);
        if (
          r &&
          r.dist < r.edge.width / 2 - 0.3 &&
          r.edge.cls < 7 &&
          !p.cross &&
          p.mode !== S.JAY &&
          p.mode !== S.FLEE
        ) {
          road++;
          if (opt.road)
            console.log(
              MODE[p.mode],
              p.x.toFixed(1),
              p.z.toFixed(1),
              r.edge.name,
              r.edge.cls,
              (r.edge.width / 2 - r.dist).toFixed(1),
              p.chain?.id,
              p.chain?.path,
            );
        }
      }
      for (let i = 0; i < l.length; i++)
        for (let j = i + 1; j < l.length; j++) {
          const d = Math.hypot(l[i].x - l[j].x, l[i].z - l[j].z);
          if (d < 3) pairs++;
          if (d < 0.34) {
            close++;
            if (opt.pairs)
              console.log(
                'pair',
                [l[i], l[j]]
                  .map(p => MODE[p.mode] + (p.cross ? '+' : ''))
                  .sort()
                  .join(' '),
                l[i].lead === l[j] || l[j].lead === l[i] || (l[i].lead && l[i].lead === l[j].lead)
                  ? 'own'
                  : Math.cos(l[i].yaw - l[j].yaw) < -0.3
                    ? 'against'
                    : Math.cos(l[i].yaw - l[j].yaw) > 0.3
                      ? 'same'
                      : 'across',
              );
          }
        }
    });
    const l = live(P),
      near = l.filter(p => Math.hypot(p.x - x, p.z - z) < 60).length;
    console.log(
      `${name}: ${n0} at once, ${l.length} after 20 s (${near} within 60 m) | ${count(l, p => p.style)} | ${count(l, p => MODE[p.mode])} | overlapping ${((100 * close) / Math.max(1, pairs)).toFixed(1)} % of neighbours, on the road ${(road / 20).toFixed(1)} | cpu ${(t / n).toFixed(2)} ms, cull+upload ${(cull.reduce((a, b) => a + b, 0) / cull.length).toFixed(2)} ms`,
    );
    dump.push({ name, x, z, folk: l.map(p => [p.x, p.z, p.yaw, p.mode, p.style, p.lead ? 1 : 0]) });
  }
}

async function car() {
  const w = await world({ hour: 12.5, doy: 202 }),
    { ctx, P } = w;
  await w.run(0.2);
  let bad = false;
  for (const speed of opt.v ? [+opt.v] : [4, 8, 14, 22, 33]) {
    // along the sidewalk of a long straight chain in a busy area, weaving a little
    const W = P.sim.walks,
      end = (c, k) => [W.P[(c.at + k) * 5], W.P[(c.at + k) * 5 + 2]],
      straight = c => {
        const a = end(c, 0),
          b = end(c, c.n - 1);
        return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.99 * c.len;
      },
      c = W.chains
        .filter(c => !c.path && c.len > 90 && Math.hypot(c.mx + 20, c.mz - 300) < 900 && !c.spans.length && straight(c))
        .sort(
          (a, b) =>
            P.places.density(b, { hour: 12.5, doy: 202, rain: 0, snow: 0, temp: 22 }) -
            P.places.density(a, { hour: 12.5, doy: 202, rain: 0, snow: 0, temp: 22 }),
        )[speed % 7],
      q = W.at(c, 1, { x: 0, y: 0, z: 0, dx: 0, dz: 0, half: 0, k: 0 });
    w.at(q.x, q.z, Math.atan2(-q.dx, -q.dz));
    w.drive(null);
    ctx.player.pos = [q.x - q.dx * 40, q.y, q.z - q.dz * 40];
    await w.run(3);
    let dodges = 0,
      pass = 0,
      min = 9,
      hit = 0,
      s = -40,
      met = new Set(),
      was = new Map(),
      jumps = 0,
      far = 0;
    const off = [ctx.bus.on('dodge', () => dodges++), ctx.bus.on('near-miss', () => pass++)];
    w.drive(dt => {
      s += speed * dt;
      const p = ctx.player,
        t = W.at(c, Math.max(0, Math.min(c.len, s)), { x: 0, y: 0, z: 0, dx: 0, dz: 0, half: 0, k: 0 }),
        e = s < 0 ? s : s > c.len ? s - c.len : 0,
        sway = Math.sin(s * 0.09) * 1.2,
        x = t.x + t.dx * e - t.dz * sway,
        z = t.z + t.dz * e + t.dx * sway;
      p.vel = [(x - p.pos[0]) / dt, 0, (z - p.pos[2]) / dt];
      const yaw = Math.atan2(-p.vel[0], -p.vel[2]);
      p.angVel = [0, Math.max(-1, Math.min(1, M.wrapPi(yaw - p.yaw) / dt)), 0];
      p.yaw = yaw;
      p.pos = [x, t.y, z];
      p.speed = speed;
    });
    await w.run((c.len + 60) / speed, () => {
      if (s < -30) return;
      const p = ctx.player,
        cy = Math.cos(p.yaw),
        sy = Math.sin(p.yaw);
      for (const q of live(P)) {
        const o = was.get(q.id),
          step = o ? Math.hypot(q.x - o[0], q.z - o[1]) : 0;
        was.set(q.id, [q.x, q.z, MODE[q.mode], q.t, q.act]);
        if (step > 0.18 && s > -30) {
          jumps++;
          far = Math.max(far, step);
          if (opt.road) {
            const ax = o[0] - p.pos[0],
              az = o[1] - p.pos[2];
            console.log(
              `moved ${step.toFixed(2)}: was ${o[2]} ${o[3].toFixed(2)} ${o[4]}, now ${MODE[q.mode]} ${q.t.toFixed(2)} ${q.act} calm ${q.calm.toFixed(2)}, side ${(ax * cy - az * sy).toFixed(2)} ahead ${(-(ax * sy + az * cy)).toFixed(2)} v ${q.v.toFixed(1)} flee ${Math.hypot(q.fx, q.fz).toFixed(1)} site ${q.site}`,
            );
          }
        }
        const dx = q.x - p.pos[0],
          dz = q.z - p.pos[2];
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
        const g = Math.max(
          Math.abs(dx * cy - dz * sy) - p.dims.width / 2,
          Math.abs(dx * sy + dz * cy) - p.dims.length / 2,
        );
        if (g < 3) met.add(q.id);
        if (g < min) min = g;
        if (g < 0) {
          hit++;
          if (opt.road)
            console.log(
              `inside: ${MODE[q.mode]} t ${q.t.toFixed(2)} ${q.act} site ${q.site} gap ${g.toFixed(2)} side ${(dx * cy - dz * sy).toFixed(2)} ahead ${(-(dx * sy + dz * cy)).toFixed(2)} dy ${(q.y - p.pos[1]).toFixed(2)} id ${q.id}`,
            );
        }
      }
    });
    off.forEach(f => f());
    w.drive(null);
    if (hit) bad = true;
    console.log(
      `car on the sidewalk at ${(speed * 3.6).toFixed(0)} km/h over ${c.len.toFixed(0)} m: met ${met.size}, smallest gap ${min.toFixed(2)} m, inside ${hit}, dodges ${dodges}, near misses ${pass}, moved by more than 18 cm in a frame ${jumps} times, at most ${far.toFixed(2)} m${hit ? '  BAD' : ''}`,
    );
  }
  return !bad;
}

async function cross() {
  const w = await world({ hour: 17, doy: 202 }),
    { ctx, P } = w,
    [x, z] = find(ctx, 'queen-spadina');
  await w.run(0.2);
  w.at(x + 25, z + 14);
  const on = { walk: 0, flash: 0, red: 0, free: 0, mid: 0 },
    was = new Map();
  let n = 0,
    waited = 0;
  await w.run(200, () => {
    for (const p of live(P)) {
      const q = p.mode === S.JAY && p.delay ? 'jay' : p.mode === S.WALK ? p.cross : null,
        k = was.get(p.id);
      if (q && q !== k) {
        n++;
        if (q === 'jay') on.mid++;
        else if (q.signal < 0) on.free++;
        else {
          const s = ctx.city.signalState(q.signal, q.group);
          on[s === 2 ? 'walk' : s === 1 ? 'flash' : 'red']++;
        }
      }
      was.set(p.id, q);
      if (p.mode === S.WAIT) waited++;
    }
  });
  console.log(
    `Queen and Spadina, 200 s: ${n} stepped onto the road | ${Object.entries(on)
      .map(([k, v]) => `${k} ${v}`)
      .join(' ')} | ${(waited / 12000).toFixed(1)} waiting on average`,
  );
  dump.push({ name: 'cross', x, z, folk: live(P).map(p => [p.x, p.z, p.yaw, p.mode, p.style, p.lead ? 1 : 0]) });
}

async function stop() {
  const w = await world({ hour: 17, doy: 202 }),
    { ctx, P } = w,
    st = ctx.city.stops.find(s => s.kind === 'streetcar' && /Spadina|Queen/.test(s.name)) ?? ctx.city.stops[0];
  await w.run(0.2);
  w.at(st.pos[0] + 20, st.pos[2] + 12);
  await w.run(3);
  const site = [...P.sites.list.values()].find(s => s.stop === st),
    n0 = site.folk.length,
    s = Math.sin(st.yaw),
    c = Math.cos(st.yaw);
  const L = 15,
    car = {
      id: 9000,
      kind: 'streetcar',
      pos: [st.pos[0] - s * 2.2, st.pos[1], st.pos[2] - c * 2.2],
      vel: [0, 0, 0],
      yaw: st.yaw - Math.PI / 2,
      half: [1.27, 1.9, L],
      braking: false,
      doors: true,
    };
  ctx.traffic.agents.push(car);
  const ids = site.folk.map(p => p.id);
  await w.run(14);
  const left = live(P).filter(p => ids.includes(p.id)).length;
  car.doors = false;
  await w.run(2);
  console.log(`stop "${st.name}": ${n0} waiting, ${n0 - left} got in within 14 s, ${site.folk.length} there now`);
}

async function peaks() {
  const w = await world({ hour: 8.5, doy: 202 }),
    { ctx, P } = w,
    own = P.update,
    T = [];
  await w.run(0.2);
  w.at(-12, 415);
  await w.run(2);
  P.update = dt => {
    const t = performance.now(),
      n = live(P).length,
      k = P.sim.all.reduce((a, p) => Math.max(a, p.id), 0);
    own(dt);
    T.push([performance.now() - t, P.sim.all.reduce((a, p) => Math.max(a, p.id), 0) - k, n]);
  };
  let z = 415;
  w.drive(dt => {
    z -= 16.7 * dt;
    const p = ctx.player,
      y = ctx.city.ground(-12, z, p.pos[1]).y;
    p.pos = [-12, y, z];
    p.vel = [0, 0, -16.7];
    p.speed = 16.7;
  });
  await w.run(50);
  P.update = own;
  const s = T.map(t => t[0]).sort((a, b) => a - b),
    q = f => s[Math.floor(f * (s.length - 1))].toFixed(2);
  console.log(
    `Bay Street at 60 km/h, ${T.length} frames: main thread p50 ${q(0.5)} p95 ${q(0.95)} p99 ${q(0.99)} max ${q(1)} ms | longest: ${[
      ...T,
    ]
      .sort((a, b) => b[0] - a[0])
      .slice(0, 6)
      .map(t => `${t[0].toFixed(2)} ms with ${t[1]} new of ${t[2]}`)
      .join(', ')}`,
  );
}

/** The crowd is limited in number, so it has to be where the player looks: along the street ahead */
async function drive() {
  const w = await world({ hour: 15, doy: 200 }),
    { ctx, P } = w;
  await w.run(0.2);
  let ok = true;
  for (const [name, x, z0, z1, doy, hour, kmh] of [
    ['Bay Street', -12, 415, -420, 200, 15, 0],
    ['Bay Street', -12, 415, -420, 200, 15, 30],
    ['Bay Street', -12, 415, -420, 200, 15, 63],
    ['Bay Street', -12, 415, -420, 202, 8.5, 63],
    ['Bay Street', -12, 415, -420, 202, 21, 100],
  ]) {
    ctx.r.env.doy = doy;
    ctx.r.env.hour = hour;
    w.at(x, z0);
    let z = z0,
      n = 0;
    const near = [0, 0, 0],
      ask = [0, 0, 0],
      v = kmh / 3.6,
      step = v * 60 || 200;
    await w.run(1);
    w.drive(dt => {
      z -= v * dt;
      const p = ctx.player,
        y = ctx.city.ground(x, z, p.pos[1]).y;
      p.pos = [x, y, z];
      p.vel = [0, 0, -v];
      p.speed = v;
    });
    const now = { hour, doy, rain: 0, snow: 0, temp: 20 },
      W = P.sim.walks,
      zone = d => (d < 5 ? -1 : d < 50 ? 0 : d < 100 ? 1 : d < 160 ? 2 : -1);
    await w.run(Math.min(40, (z0 - z1) / (v || 20)), () => {
      if (++n % 30) return;
      for (const p of live(P)) {
        if (p.look.body === 2 || Math.abs(p.x - x) > 24) continue;
        const k = zone(z - p.z);
        if (k >= 0) near[k]++;
      }
      W.around(x, z, 165, q => {
        const c = W.chains[W.pc[q]];
        if (
          Math.abs(W.px[q] - x) > 24 ||
          c.spans.some(s => (W.p0[q] + W.p1[q]) / 2 > s.s0 && (W.p0[q] + W.p1[q]) / 2 < s.s1)
        )
          return;
        const k = zone(z - W.pz[q]);
        if (k >= 0) ask[k] += P.places.density(c, now) * (W.p1[q] - W.p0[q]) * P.places.mood(now);
      });
    });
    w.drive(null);
    const m = Math.floor(n / 30),
      f = near.map((a, i) => a / Math.max(1e-6, ask[i]));
    if (f[0] < 0.5 || f[1] < 0.5) ok = false;
    console.log(
      `${name} ${doy === 200 ? 'Sunday' : 'Tuesday'} ${hour} h at ${kmh} km/h: ahead within 50 m ${(near[0] / m).toFixed(1)} of ${(ask[0] / m).toFixed(1)} wanted (${(100 * f[0]).toFixed(0)} %), 50 to 100 m ${(near[1] / m).toFixed(1)} of ${(ask[1] / m).toFixed(1)} (${(100 * f[1]).toFixed(0)} %), 100 to 160 m ${(near[2] / m).toFixed(1)} of ${(ask[2] / m).toFixed(1)} (${(100 * f[2]).toFixed(0)} %) | ${live(P).length} in all`,
    );
  }
  return ok;
}

const all = { early, streets, crowd, car, cross, stop, peaks, drive };
let ok = true;
for (const k of what.length && what[0] !== 'all' ? what : Object.keys(all)) if ((await all[k]()) === false) ok = false;
if (opt.dump) fs.writeFileSync(opt.dump, JSON.stringify(dump));
await env.close();
process.exit(ok ? 0 : 1);
