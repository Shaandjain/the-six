#!/usr/bin/env node
/** Rides through the real game and watches the street as a player would: who appears or vanishes in view, who overlaps,
 *  hovers, leaves the road, stands still, and what traffic and people cost.
 *  node tools/test/traffic/ride.mjs .cache/shots/street-life/a "bay15;at=Bay,-12,415,0;to=Bay,-12,-300/Dundas,180,-380;hour=15;seconds=60;x=2" ...     several rides share one page
 *  at and to: street name, x, z (and yaw in degrees for at), put on the closest lane. x = pace of the game (1 for
 *  honest frame times). No `to`: he stands there. mission=m01 starts that instead. reds=0: he ignores red lights.
 *  [--every 10] seconds of game time between pictures. A picture is also taken when something happens in view. */
import { gpuBrowser } from '../../gpu.mjs';
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2),
  opt = {},
  q = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else q.push(a[i]);

const out = path.resolve(q.shift()),
  every = Number(opt.every ?? 10),
  rides = q.map(s => {
    const [name, ...r] = s.split(';');
    return { name, ...Object.fromEntries(r.map(p => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)])) };
  });

fs.mkdirSync(out, { recursive: true });
let bad = false;
const b = await gpuBrowser({ size: (opt.size ?? '1512x982').split('x').map(Number) });

async function install() {
  const ctx = window.__ctx,
    T = ctx.traffic,
    C = ctx.people,
    parts = T.parts,
    { Audit } = await import('/src/traffic/audit.ts'),
    { Autopilot, engage } = await import('/src/game/autopilot.ts'),
    R = (window.__ride = { flag: null });
  let cur = null,
    free = null;
  const view = (x, y, z) => {
    const m = ctx.r.camera.viewProj,
      Y = y + 0.8,
      w = m[3] * x + m[7] * Y + m[11] * z + m[15];
    if (w < 0.2) return null;
    const X = (m[0] * x + m[4] * Y + m[8] * z + m[12]) / w,
      V = (m[1] * x + m[5] * Y + m[9] * z + m[13]) / w;
    if (Math.abs(X) > 1 || Math.abs(V) > 1) return null;
    const c = ctx.r.camera.pos,
      d = Math.hypot(x - c[0], Y - c[1], z - c[2]);
    if (
      d > 4 &&
      ctx.physics.ray([...c], [(x - c[0]) / d, (Y - c[1]) / d, (z - c[2]) / d], d - 3, ['building', 'ground'])
    )
      return null;
    if (!parts.crowd.sight.clear(c[0], c[2], x, z)) return null;
    return { d: Math.round(d), at: [+X.toFixed(2), +V.toFixed(2)] };
  };
  const flag = (what, d) => {
    if (!R.flag || d < R.flag.d) R.flag = { what, d };
  };
  const add = (k, o) => {
    const l = (cur.lists[k] ??= []);
    cur.n[k] = (cur.n[k] ?? 0) + 1;
    if (l.length < 12) l.push({ t: +cur.t.toFixed(1), ...o });
  };
  const lap = (mod, key) => {
    const f = mod.update.bind(mod);
    mod.update = (dt, real) => {
      const t = performance.now();
      f(dt, real);
      if (cur) {
        cur[key].push(performance.now() - t);
        if (mod === C) after(dt, real);
      }
    };
  };
  const lane = (name, x, z, yaw) => {
    let best = null,
      bd = 1e9;
    for (const l of ctx.city.lanes) {
      if (l.edge < 0 || (l.kind !== 'car' && l.kind !== 'mixed') || !ctx.city.edges[l.edge].name.startsWith(name))
        continue;
      const p = l.pts;
      for (let i = 0; i + 5 < p.length; i += 3) {
        const dx = p[i + 3] - p[i],
          dz = p[i + 5] - p[i + 2],
          L = Math.hypot(dx, dz);
        if (L < 1e-3 || (yaw !== undefined && (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / L < 0.6)) continue;
        const w = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / (L * L))),
          X = p[i] + dx * w,
          Z = p[i + 2] + dz * w,
          d = Math.hypot(X - x, Z - z);
        if (d < bd) {
          bd = d;
          best = { pos: [X, p[i + 1] + (p[i + 4] - p[i + 1]) * w, Z], yaw: Math.atan2(-dx, -dz) };
        }
      }
    }
    return best;
  };
  ctx.bus.on('collision', e => {
    if (cur && (e.speed > 1.5 || e.other === 'car' || e.other === 'streetcar')) {
      add('hit', { other: e.other, v: +e.speed.toFixed(1), at: e.pos.map(Math.round) });
      if (e.other === 'car' || e.other === 'streetcar') flag('hit a ' + e.other, 2);
    }
  });
  ctx.bus.on('dodge', e => cur && add('dodge', { at: e.pos.map(Math.round) }));
  lap(T, 'tms');
  lap(C, 'pms');
  // lamps that show another street's light: the group a pole carries in its seed against the direction it faces
  const poles = new Map(),
    kept = new Set();
  ctx.bus.on('tile', ({ key, live, tile }) => {
    if (!live || kept.has(key)) return;
    kept.add(key);
    tile.propTypes.forEach((type, i) => {
      if (/^signal_(mast|pole)/.test(type))
        poles.set(`${key} ${i}`, {
          type,
          x: tile.props[i * 4],
          z: tile.props[i * 4 + 2],
          yaw: tile.props[i * 4 + 3],
          raw: tile.seeds[i],
        });
    });
  });
  R.lamps = () => {
    const bad = [];
    let n = 0;
    for (const p of poles.values()) {
      const S = ctx.city.signals[p.raw & 0xffff],
        g = (p.raw >>> 16) & 15;
      if (!S || g === 15 || !S.groups[g]) continue;
      n++;
      const cos = q =>
        Math.abs((/mast/.test(p.type) ? Math.sin : Math.cos)(q.yaw - p.yaw)); /* a mast's yaw is that of its arm */
      let b = -1;
      S.groups.forEach((q, i) => {
        if (q.kind === 'car' && (b < 0 || cos(q) > cos(S.groups[b]))) b = i;
      });
      if (
        b >= 0 &&
        b !== g &&
        cos(S.groups[b]) - cos(S.groups[g]) > 0.12 &&
        S.groups[b].green[0] !== S.groups[g].green[0]
      )
        bad.push(
          `${p.type} at ${p.x.toFixed(0)},${p.z.toFixed(0)} faces ${(p.yaw * 57.3).toFixed(0)}: signal ${S.id} group ${g} ${S.groups[g].kind} (${(S.groups[g].yaw * 57.3).toFixed(0)}), better ${b} (${(S.groups[b].yaw * 57.3).toFixed(0)}); groups ${S.groups.map(q => `${q.kind} ${(q.yaw * 57.3).toFixed(0)} ${q.green.map(Math.round)}`).join(' | ')}`,
        );
    }
    return { poles: n, bad: bad.length, first: bad.slice(0, 14) };
  };

  function after(dt, real) {
    if (dt <= 0) return;
    const s = cur,
      p = ctx.player;
    s.t += dt;
    s.real.push(real * 1000);
    s.km += (Math.abs(p.speed) * dt) / 1000;
    if (Math.abs(p.speed) < 0.5) s.stand += dt;
    s.audit.watch();
    // who has come, who has gone since the last frame
    const vs = parts.sim.vs,
      now = new Map();
    for (const v of vs) {
      now.set(v.id, [v.pos[0], v.pos[1], v.pos[2], v.kind, v.mode]);
      if (s.cars && !s.cars.has(v.id)) {
        const w = view(...v.pos);
        if (w) {
          add('car appears', { kind: v.kind, ...w });
          if (w.d < 300) flag('car appears', w.d);
        }
      }
    }
    if (s.cars)
      for (const [id, o] of s.cars)
        if (!now.has(id)) {
          const w = view(o[0], o[1], o[2]);
          if (w) {
            add('car vanishes', { kind: o[3], mode: o[4], ...w });
            if (w.d < 300) flag('car vanishes', w.d);
          }
        }
    s.cars = now;
    const pp = new Map();
    for (let i = 0; i < C.sim.top; i++) {
      const o = C.sim.all[i];
      if (!o.on) continue;
      pp.set(o.id, [o.x, o.y, o.z, o.mode]);
      if (s.folk && !s.folk.has(o.id)) {
        const w = view(o.x, o.y, o.z);
        if (w) {
          add('person appears', { site: o.site, ...w });
          if (w.d < 110) flag('person appears', w.d);
        }
      }
    }
    if (s.folk)
      for (const [id, o] of s.folk)
        if (!pp.has(id)) {
          const w = view(o[0], o[1], o[2]);
          if (w) {
            add('person vanishes', { mode: o[3], ...w });
            if (w.d < 110) flag('person vanishes', w.d);
          }
        }
    s.folk = pp;
    if ((s.tick += dt) >= 0.25) {
      const n = s.audit.notes.length;
      s.audit.sample(s.tick);
      s.tick = 0;
      for (const e of s.audit.notes.slice(n)) {
        const v = vs.find(v => v.id === e.ids[0]),
          w = v && view(...v.pos);
        if (w && w.d < 90) flag(e.what, w.d);
        e.view = w?.d;
      }
      let near = 0,
        folk = 0;
      for (const v of vs) {
        const dx = v.pos[0] - p.pos[0],
          dz = v.pos[2] - p.pos[2],
          d = Math.hypot(dx, dz);
        if (d > 150) continue;
        near++;
        const g = ctx.city.ground(v.pos[0], v.pos[2], v.pos[1]),
          h = v.pos[1] - g.y,
          w = d < 110 ? view(...v.pos) : null;
        if (Math.abs(h) > 0.3 && v.mode === 0 && !s.odd.has(v.id)) {
          s.odd.add(v.id);
          add('hovers', { kind: v.kind, h: +h.toFixed(2), tag: g.tag, seen: w?.d, at: v.pos.map(Math.round) });
          if (w) flag('hovers', w.d);
        }
        const road = v.rail ? null : ctx.city.nearestRoad(v.pos[0], v.pos[2], v.pos[1], 30);
        if (
          !v.rail &&
          v.mode === 0 &&
          (!road || road.dist > road.edge.width / 2 + 0.3) &&
          !parts.net.conn[v.track.way[v.k]] &&
          !s.walkway.has(v.id)
        ) {
          s.walkway.add(v.id);
          add('off the road', { kind: v.kind, tag: g.tag, seen: w?.d, at: v.pos.map(Math.round) });
          if (w && w.d < 80) flag('off the road', w.d);
        }
        if (parts.crowd.sight.inside(v.pos[0], v.pos[2]) && !s.house.has(v.id)) {
          s.house.add(v.id);
          add('in a house', { kind: v.kind, seen: w?.d, at: v.pos.map(Math.round) });
        }
        if (
          d < 15 &&
          v.mode === 0 &&
          !v.bodies[0]?.get().dynamic &&
          parts.react.gap(v, v) <= 0.02 &&
          !s.touch.has(v.id)
        ) {
          s.touch.add(v.id);
          add('in the player', { kind: v.kind, v: +v.v.toFixed(1), mine: +p.speed.toFixed(1) });
          flag('in the player', 1);
        }
      }
      for (let i = 0; i < C.sim.top; i++) {
        const o = C.sim.all[i];
        if (!o.on) continue;
        const d = Math.hypot(o.x - p.pos[0], o.z - p.pos[2]);
        if (d > 80) continue;
        folk++;
        const g = ctx.city.ground(o.x, o.z, o.y);
        if (Math.abs(o.y - g.y) > 0.35 && !s.air.has(o.id)) {
          s.air.add(o.id);
          const w = view(o.x, o.y, o.z);
          add('person hovers', { h: +(o.y - g.y).toFixed(2), seen: w?.d, at: [o.x, o.z].map(Math.round) });
          if (w) flag('person hovers', w.d);
        }
        for (const v of vs)
          if (Math.abs(v.pos[0] - o.x) < 14 && Math.abs(v.pos[2] - o.z) < 14 && !s.inside.has(o.id))
            for (let m = 0; m < v.mods; m++) {
              const k = m * 5,
                B = v.box,
                X = o.x - B[k],
                Z = o.z - B[k + 2],
                f = -Math.sin(B[k + 3]),
                h = -Math.cos(B[k + 3]);
              if (Math.abs(X * f + Z * h) < B[k + 4] - 0.15 && Math.abs(Z * f - X * h) < v.hw - 0.15) {
                s.inside.add(o.id);
                const w = view(o.x, o.y, o.z);
                add('person in a car', { kind: v.kind, v: +v.v.toFixed(1), seen: w?.d });
                if (w) flag('person in a car', w.d);
              }
            }
      }
      s.near += near;
      s.near2 += folk;
      s.samples++;
      // what holds him up
      if (s.pilot && !s.pilot.done && Math.abs(p.speed) < 0.4) {
        s.held += 0.25;
        if (s.held > 20 && !s.told) {
          s.told = true;
          const fx = -Math.sin(p.yaw),
            fz = -Math.cos(p.yaw),
            who = vs
              .filter(v => {
                const dx = v.pos[0] - p.pos[0],
                  dz = v.pos[2] - p.pos[2],
                  l = dx * fx + dz * fz;
                return l > 0 && l < 22 && Math.abs(dz * fx - dx * fz) < 2.4;
              })
              .map(
                v =>
                  `${v.kind} ${v.id} why ${v.why} cause ${v.cause} still ${v.still.toFixed(0)} hazard ${v.hazard.toFixed(0)}`,
              ),
            L = ctx.city.nearestLane(p.pos[0], p.pos[2], p.pos[1], p.yaw, 6);
          add('held up 20 s', {
            who,
            light: L && L.lane.signal >= 0 ? ctx.city.signalState(L.lane.signal, L.lane.group) : -1,
            at: p.pos.map(Math.round),
          });
          flag('held up', 5);
        }
      } else {
        s.held = 0;
        s.told = false;
      }
    }
    if (s.pilot && s.pilot.done && s.leg < s.goals.length) {
      s.leg++;
      go();
    }
  }
  const go = () => {
    const s = cur;
    if (s.leg >= s.goals.length) return;
    if (!s.pilot.to(s.goals[s.leg], { cap: s.speed, lateral: 6, braking: 6, polite: true, reds: s.reds })) {
      add('no route', { leg: s.leg });
      s.leg++;
      go();
    }
  };
  R.begin = async o => {
    cur = null;
    free?.();
    free = null;
    ctx.slowMo(1, 0);
    if (!o.mission) ctx.missions.quit(); /* a race leaves only a quarter of the cars on the street */
    if (o.hour) ctx.weather.setHour(Number(o.hour));
    if (o.weather) ctx.weather.set(o.weather, 0.01);
    if (o.at) {
      const [n, x, z, y] = o.at.split(','),
        at = lane(n, +x, +z, y === undefined ? undefined : (+y * Math.PI) / 180);
      if (!at) return 'no lane at ' + o.at;
      await ctx.travel(at.pos, at.yaw);
    }
    const goals = (o.to ?? '')
      .split('/')
      .filter(Boolean)
      .map(g => {
        const [n, x, z] = g.split(',');
        return lane(n, +x, +z).pos;
      });
    let say = '';
    if (o.mission) {
      void Promise.resolve(ctx.missions.start(o.mission)).catch(e => console.error('mission ' + (e?.stack ?? e)));
      const t0 = performance.now();
      while (!ctx.missions.active && performance.now() - t0 < 15000) await new Promise(r => setTimeout(r, 100));
      await new Promise(r => setTimeout(r, 2500));
      const p = ctx.player,
        fx = -Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      say =
        `${ctx.missions.active?.id} at ${p.pos.map(Math.round)}: ` +
        T.agents
          .map(v => {
            const dx = v.pos[0] - p.pos[0],
              dz = v.pos[2] - p.pos[2];
            return { k: v.kind, id: v.id, l: dx * fx + dz * fz, r: dz * fx - dx * fz };
          })
          .filter(v => v.l > -25 && v.l < 60 && Math.abs(v.r) < 6)
          .sort((a, b) => a.l - b.l)
          .map(v => `${v.k} ${v.l.toFixed(0)} m ahead ${v.r.toFixed(1)} right`)
          .join(', ');
    }
    // crash=1: he drives into the rear of the closest parked car that has room behind it
    if (o.crash) {
      const p = ctx.player.pos,
        all = [...parts.parked.rows.values()]
          .flatMap(r => Array.from({ length: r.kinds.length }, (_, i) => [...r.xf.slice(i * 4, i * 4 + 4)]))
          .filter(c => Math.hypot(c[0] - p[0], c[2] - p[2]) < 160),
        car = all
          .filter(
            c =>
              ![5.5, 9, 12.5].some(b =>
                all.some(
                  q => q !== c && Math.hypot(q[0] - c[0] - Math.sin(c[3]) * b, q[2] - c[2] - Math.cos(c[3]) * b) < 3.4,
                ),
              ) && ctx.city.nearestLane(c[0], c[2], c[1], c[3], 4),
          )
          .sort((a, b) => Math.hypot(a[0] - p[0], a[2] - p[2]) - Math.hypot(b[0] - p[0], b[2] - p[2]))[0];
      if (!car) say = `no parked car with room behind it among ${all.length}`;
      else {
        const [x, y, z, yaw] = car,
          at = [x + Math.sin(yaw) * 12, y, z + Math.cos(yaw) * 12];
        at[1] = ctx.city.ground(at[0], at[2], y + 0.5).y;
        ctx.player.teleport(at, yaw, 8);
        ctx.r.camera.cut = true;
        ctx.bus.emit('teleport', { pos: at, yaw });
        const orig = ctx.input.update.bind(ctx.input);
        let T = 0;
        ctx.input.update = (dt, real) => {
          orig(dt, real);
          T += dt;
          ctx.input.steer = 0;
          ctx.input.throttle = T < 2 ? 0.5 : 0;
          ctx.input.brake = T > 2.5 && ctx.player.speed > 0.3 ? 0.6 : 0;
        };
        free = () => {
          ctx.input.update = orig;
        };
        say = `${all.length} parked cars, into the one at ${car.map(v => v.toFixed(1))}, ${parts.parked.count} in all`;
      }
    }
    const pace = Number(o.x ?? 1);
    if (pace !== 1) ctx.slowMo(pace, 1e6);
    cur = {
      t: 0,
      tick: 0,
      km: 0,
      stand: 0,
      held: 0,
      told: false,
      near: 0,
      near2: 0,
      samples: 0,
      tms: [],
      pms: [],
      real: [],
      lists: {},
      n: {},
      cars: null,
      folk: null,
      odd: new Set(),
      walkway: new Set(),
      house: new Set(),
      touch: new Set(),
      air: new Set(),
      inside: new Set(),
      audit: new Audit(parts.sim),
      goals,
      leg: 0,
      pilot: null,
      speed: Number(o.speed ?? 14),
      reds: o.reds !== '0',
    };
    parts.sim.count.red = parts.sim.count.shifts = 0;
    if (goals.length) {
      cur.pilot = new Autopilot(ctx);
      free = engage(ctx, cur.pilot);
      go();
    }
    return say || 'at ' + ctx.player.pos.map(Math.round);
  };
  R.poll = () => {
    const f = R.flag;
    R.flag = null;
    return { t: cur.t, done: cur.goals.length > 0 && cur.leg >= cur.goals.length, flag: f, v: ctx.player.speed };
  };
  R.end = () => {
    const s = cur,
      pc = (l, q) => {
        const m = l.slice(30).sort((x, y) => x - y);
        return m.length ? +m[Math.min(m.length - 1, Math.floor(m.length * q))].toFixed(2) : 0;
      },
      row = l => [0.5, 0.95, 0.99, 1].map(q => pc(l, q)),
      both = s.tms.map((x, i) => x + (s.pms[i] ?? 0));
    cur = null;
    return {
      t: +s.t.toFixed(0),
      km: +s.km.toFixed(2),
      stood: +s.stand.toFixed(0),
      frame: row(s.real),
      traffic: row(s.tms),
      people: row(s.pms),
      both: row(both),
      near150: +(s.near / s.samples).toFixed(1),
      folk80: +(s.near2 / s.samples).toFixed(1),
      n: s.n,
      lists: s.lists,
      audit: s.audit.report(),
      notes: s.audit.notes.slice(0, 14).map(e => `${e.t} ${e.what} @${e.x},${e.z}${e.view ? ` seen ${e.view} m` : ''}`),
    };
  };
}

try {
  const page = await b.page(),
    seen = new Map();
  page.on('console', m => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const t = m.text(),
      n = seen.get(t) ?? 0;
    seen.set(t, n + 1);
    if (!n && seen.size < 30) console.log(`  ${m.type()}: ${t.slice(0, 700)}`);
    if (m.type() === 'error' && !/404/.test(t)) bad = true;
  });
  page.on('pageerror', e => {
    bad = true;
    console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 1200));
  });
  const t0 = Date.now();
  await page.goto(
    `http://localhost:5199/index.html?drive=1&at=-12,415,0&q=${opt.q ?? 'high'}&hour=${rides[0].hour ?? 15}${opt.extra ? '&' + opt.extra : ''}`,
    { waitUntil: 'domcontentloaded' },
  );
  await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 120000, polling: 200 });
  const fail = await page.evaluate(() => window.__fail);
  if (fail) throw new Error(fail);
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.evaluate(install);
  for (const r of rides) {
    const at = await page.evaluate(o => window.__ride.begin(o), r),
      w0 = Date.now(),
      secs = Number(r.seconds ?? 60);
    let next = 1,
      k = 0,
      extra = 0;
    console.log(`\n=== ${r.name}: ${at}`);
    if (/^no lane/.test(at)) continue;
    for (;;) {
      await page.waitForTimeout(200);
      const s = await page.evaluate(() => window.__ride.poll());
      if (s.flag && extra < 7) {
        const f = `${r.name}-x${extra++}.png`;
        await page.screenshot({ path: path.join(out, f) });
        console.log(`  ${f} at ${s.t.toFixed(1)} s: ${s.flag.what}, ${s.flag.d} m`);
      } else if (s.t > next) {
        await page.screenshot({ path: path.join(out, `${r.name}-${String(k++).padStart(2, '0')}.png`) });
        next += every;
      }
      if (s.t > secs || s.done || Date.now() - w0 > 100000) break;
    }
    const e = await page.evaluate(() => window.__ride.end());
    fs.writeFileSync(path.join(out, `${r.name}.json`), JSON.stringify(e, null, 1));
    const { lists, notes, audit, n, ...head } = e;
    console.log('  ' + JSON.stringify(head));
    console.log('  audit ' + JSON.stringify(audit));
    for (const x of notes) console.log('  note ' + x);
    for (const [x, l] of Object.entries(lists))
      console.log(
        `  ${x} x${n[x]}: ` +
          l
            .slice(0, 7)
            .map(o => JSON.stringify(o))
            .join(' '),
      );
  }
  const lamps = await page.evaluate(() => window.__ride.lamps());
  console.log(`\nlamps: ${lamps.bad} of ${lamps.poles} poles carry the light of another street`);
  for (const l of lamps.first) console.log('  ' + l);
} catch (e) {
  bad = true;
  console.log('FAILED ' + (e.stack ?? e));
} finally {
  await b.close();
}

process.exit(bad ? 1 : 0);
