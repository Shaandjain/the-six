#!/usr/bin/env node
/** What somebody hears in the middle of the city, without a picture: real streets, lights and street furniture, the
 *  traffic simulation of src/traffic, our director and mixer, all in Node.
 *  node tools/audio/town.mjs [corner avenue cabin ...] [--seconds 40] [--solo "car bus"] [--view cockpit] [--density 0.6] [--seed 1] [--runs 6]      -> .cache/audio/clips/town_<scene>.wav, loudness, voices, cost
 *  Stand-ins: vehicle models, crash physics, a simple gearbox, a handful of people. Rays know the boxes around the
 *  houses and nothing else. */
import fs from 'node:fs';
import { src } from '../test/traffic/env.mjs';
import { Loud } from './loud.mjs';
import { writeWav } from './wav.mjs';

const { createSim } = await src('lab/missions_sim.ts'),
  { trafficWith } = await src('traffic/module.ts'),
  { VEHICLE_SPECS, PARKED_KINDS, pickModel } = await src('traffic/models.ts'),
  { Autopilot, engage } = await src('game/autopilot.ts'),
  { loadCity } = await src('city/data.ts'),
  { Roads } = await src('city/query.ts'),
  { Router } = await src('city/route.ts'),
  { packLoad } = await src('core/pack.ts');

const { Director } = await src('audio/director.ts'),
  { Mixer } = await src('audio/dsp/mixer.ts'),
  { OP_SIZE, OP_START } = await src('audio/dsp/protocol.ts'),
  { SOUND_IDS, SOUNDS } = await src('audio/catalogue.ts'),
  { renderTalk } = await src('audio/dsp/babble.ts'),
  { BANK } = await src('audio/dsp/nature.ts');

BANK.talk = renderTalk();

const argv = process.argv.slice(2),
  arg = (k, d) => {
    const i = argv.indexOf('--' + k);
    return i < 0 ? d : argv[i + 1];
  },
  names = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')),
  seconds = Number(arg('seconds', 40)),
  dir = '.cache/audio/clips';

fs.mkdirSync(dir, { recursive: true });

/** at: where the car is; ear + look: somebody on foot; to: the autopilot drives there; folk: people around the ear */
const SCENES = {
  // King and Bay, rush hour, north-east corner
  corner: { at: [6, 398], ear: [-1, 417], look: [-0.7, 0.7], hour: 17.4, folk: 14 },
  // Spadina and Queen, streetcars on their own right of way
  spadina: { at: [-1240, 20], ear: [-1243, 37], look: [-0.7, 0.7], hour: 12.5, folk: 8 },
  avenue: { at: [-900, 432], to: [900, 434], speed: 13, hour: 16 }, // along King Street with everybody else
  cabin: { at: [-900, 432], to: [900, 434], speed: 13, hour: 22.5, view: 'cockpit', weather: 'rain' },
  blocked: { at: [-60, 431], hour: 15 }, // the car stands on the tracks of King Street
};

const D = await loadCity('/city'),
  roads = new Roads(D.edges, D.lanes),
  router = new Router(D.lanes, D.edges, roads),
  ray = houses(D.buildings, D.count);

for (const name of names.length ? names : Object.keys(SCENES)) await scene(name, SCENES[name]);
process.exit(0);

/** rays against the boxes around all houses, in the way of src/physics */
function houses(B, n) {
  const C = 48,
    cells = new Map(),
    seen = new Uint32Array(n);
  let turn = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(B.ex[i], B.ez[i]);
    for (let x = Math.floor((B.cx[i] - r) / C); x <= Math.floor((B.cx[i] + r) / C); x++)
      for (let z = Math.floor((B.cz[i] - r) / C); z <= Math.floor((B.cz[i] + r) / C); z++) {
        const k = x * 4096 + z;
        cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]);
      }
  }
  return (o, d, max) => {
    let best = max,
      hit = null;
    turn++;
    for (let s = 0; s <= max + C / 2; s += C / 2)
      for (let j = 0; j < 9; j++)
        for (const i of cells.get(
          (Math.floor((o[0] + d[0] * s) / C) + (j % 3) - 1) * 4096 +
            Math.floor((o[2] + d[2] * s) / C) +
            Math.floor(j / 3) -
            1,
        ) ?? []) {
          if (seen[i] === turn) continue;
          seen[i] = turn;
          const ax = B.ax[i],
            az = B.az[i],
            x = o[0] - B.cx[i],
            z = o[2] - B.cz[i],
            p = [x * ax + z * az, o[1] - B.base[i] - B.height[i] / 2, -x * az + z * ax],
            q = [d[0] * ax + d[2] * az, d[1], -d[0] * az + d[2] * ax],
            e = [B.ex[i], B.height[i] / 2, B.ez[i]];
          let a = 0,
            b = best,
            side = -1;
          for (let k = 0; k < 3 && a < b; k++) {
            if (Math.abs(q[k]) < 1e-9) {
              if (Math.abs(p[k]) > e[k]) a = b;
              continue;
            }
            const u = (-e[k] * Math.sign(q[k]) - p[k]) / q[k],
              w = (e[k] * Math.sign(q[k]) - p[k]) / q[k];
            if (u > a) {
              a = u;
              side = k;
            }
            b = Math.min(b, w);
          }
          if (a >= b || side < 0) continue;
          best = a;
          const g = -Math.sign(q[side]);
          hit = {
            dist: a,
            pos: [o[0] + d[0] * a, o[1] + d[1] * a, o[2] + d[2] * a],
            normal: side === 1 ? [0, g, 0] : side ? [-az * g, 0, ax * g] : [ax * g, 0, az * g],
            tag: 'concrete',
            kind: 'building',
            id: i,
          };
        }
    return hit;
  };
}

/** street furniture and parking lots around a place, the way src/city/stream.ts hands them out */
async function furnish(ctx, live, x, z) {
  for (const t of D.index.tiles) {
    const key = `${t.ix}_${t.iz}`;
    if (live.has(key) || Math.hypot((t.ix + 0.5) * 256 - x, (t.iz + 0.5) * 256 - z) > 420) continue;
    live.add(key);
    const propTypes = [],
      props = [];
    let stalls = new Float32Array(0);
    for (const [d, has] of [
      ['tiles', t.bytes],
      ['lod', t.lod],
    ]) {
      if (!has) continue;
      const { arrays: a } = await packLoad(`/city/${d}/${key}.pack`);
      if (a.pt) {
        for (const k of a.pt) propTypes.push(D.index.propTypes[k]);
        for (const v of a.pp) props.push(v);
      }
      if (a.kp) stalls = a.kp;
    }
    ctx.bus.emit('tile', {
      key,
      live: true,
      tile: {
        key,
        ix: t.ix,
        iz: t.iz,
        propTypes,
        props: Float32Array.from(props),
        seeds: new Uint32Array(propTypes.length),
        stalls,
      },
    });
  }
}

/** speed to gear and revs with the ratios of the real car, and wheels that roll */
function gearbox(ctx) {
  const R = [0, 3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
    p = ctx.player;
  let wait = 0,
    foot = 0;
  return {
    name: 'gearbox',
    update(dt) {
      const v = Math.abs(p.speed),
        at = g => (v / 0.363) * R[g] * 4.27 * 9.549,
        from = p.gear;
      foot += (p.throttle - foot) * Math.min(1, dt * 1.5);
      wait -= dt;
      if (wait < 0) {
        if (from < 7 && at(from) > 2500 + 5800 * foot) p.gear++;
        else if (from > 1 && at(from) < 1300 + 2400 * foot) p.gear--;
        if (p.gear !== from) {
          wait = 0.7;
          ctx.bus.emit('gear', { from, to: p.gear });
        }
      }
      p.rpm += (Math.max(860, at(p.gear)) - p.rpm) * Math.min(1, dt / 0.05);
      p.wheels.forEach((w, i) => {
        w.omega = v / (i < 2 ? 0.35 : 0.367);
      });
    },
  };
}

async function scene(name, o) {
  let dice = Number(arg('seed', 1)) * 7919;
  // the same street every time, so that --solo shows a part of what was heard before
  Math.random = () => (dice = (dice * 48271) % 2147483647) / 2147483647;
  const none = { set() {}, visible() {}, remove() {} },
    models = {
      specs: VEHICLE_SPECS,
      parkedKinds: PARKED_KINDS,
      signs: ['501', '504', '510', '505', '506', '511', '509', '503', '6', '97'],
      pick: pickModel,
      create: (k, s) => ({ ...none, model: pickModel(k, s), spec: VEHICLE_SPECS[pickModel(k, s)] }),
      parked() {},
      removeParked() {},
    };
  const m = new Mixer(),
    N = Math.floor(seconds * 375),
    L = new Float32Array(N * 128),
    Rr = new Float32Array(N * 128),
    log = [],
    tally = {},
    kept = [],
    live = new Set(),
    view = arg('view', o.view);
  let i = -1,
    low = 1,
    most = 0,
    sum = 0,
    dsp = 0,
    logic = 0,
    worst = 0,
    T,
    on = false;
  if (arg('solo')) m.solo = arg('solo');
  const S = await createSim('/city', ctx => {
      const { env } = ctx.r,
        p = ctx.player,
        cam = (ctx.r.camera = { pos: [0, 0, 0], fwd: [0, 0, -1], cut: false }),
        y = () => ctx.city.ground(o.ear[0], o.ear[1]).y;
      env.hour = Number(arg('hour', o.hour));
      env.night = env.hour > 20.5 || env.hour < 6 ? 1 : 0;
      env.wind ??= { dir: [0.8, 0.6], speed: 3, gust: 0.3 };
      ctx.physics.ray = ray;
      ctx.settings.trafficDensity = Number(arg('density', 0.6));
      if (view) ctx.camera.mode = view;
      p.engineOn = !o.ear;
      if (o.folk) {
        const folk = Array.from({ length: o.folk }, (_, k) => ({
          id: k,
          pos: [o.ear[0] + 4 * Math.cos(k * 2.4) + 3, 0, o.ear[1] + 4 * Math.sin(k * 2.4) - 3],
        }));
        ctx.people.near = () => folk.map(f => ({ ...f, pos: [f.pos[0], y(), f.pos[2]] }));
      }
      const send = q => {
          for (const c of q.cmds ?? []) {
            m.cmd(c);
            tally['!' + c.t] = (tally['!' + c.t] ?? 0) + 1;
          }
          if (q.ops) {
            for (let j = 0; j < q.ops.length; j += OP_SIZE)
              if (q.ops[j] === OP_START) {
                const id = SOUND_IDS[q.ops[j + 2]];
                tally[id] = (tally[id] ?? 0) + 1;
                if (i >= 0 && !(q.ops[j + 3] & 1)) log.push(`${(i / 375).toFixed(1)} ${id}`);
              }
            m.ops(q.ops);
          }
          m.frame(q.frame);
          kept.push([Math.max(0, i), q]);
        },
        director = new Director(ctx, send);
      T = ctx.traffic = trafficWith(ctx, models);
      ctx.audio.play = (id, q = {}) => director.play(id, q.pos ?? null, { gain: q.gain, rate: q.rate });
      const eye = {
        name: 'eye',
        update() {
          if (o.ear) {
            cam.pos = [o.ear[0], y() + 1.7, o.ear[1]];
            cam.fwd = [o.look[0], 0, o.look[1]];
            return;
          }
          const f = [-Math.sin(p.yaw), 0, -Math.cos(p.yaw)],
            [r, u, b] = view === 'cockpit' ? [-0.36, 1.08, 0.08] : [0, 1.9, 5.35];
          cam.pos = [p.pos[0] - f[2] * r - f[0] * b, p.pos[1] + u, p.pos[2] + f[0] * r - f[2] * b];
          cam.fwd = f;
        },
      };
      // the sound of one picture: 800 samples, in whole blocks
      const ears = {
        name: 'audio',
        update(dt, real) {
          if (!on) return;
          const t0 = performance.now();
          director.update(dt, real);
          const t1 = performance.now(),
            d = t1 - t0;
          logic += d;
          worst = Math.max(worst, d);
          for (const end = Math.min(N, Math.floor((ctx.time - on) * 375)); i < end; i++) {
            if (i < 0) continue;
            m.process(L.subarray(i * 128, i * 128 + 128), Rr.subarray(i * 128, i * 128 + 128), 128);
            low = Math.min(low, m.lim.gain);
            if (i % 37 === 0) {
              const v = m.meter().voices;
              most = Math.max(most, v);
              sum += v;
            }
          }
          dsp += performance.now() - t1;
        },
      };
      return [gearbox(ctx), T, eye, ears];
    }),
    { ctx } = S,
    p = ctx.player;
  ctx.mode = 'drive';
  ctx.city.route = (a, b) => router.find(a, b, p.yaw);
  if (o.weather) ctx.weather.set(o.weather, 0.01);
  const h =
      o.to || !o.ear
        ? roads.lane(o.at[0], o.at[1], undefined, o.to && Math.atan2(o.at[0] - o.to[0], o.at[1] - o.to[1]), 60)
        : null,
    pos = h ? [...h.pos] : [o.at[0], ctx.city.ground(...o.at).y, o.at[1]],
    yaw = h ? (h.yaw ?? Math.atan2(o.at[0] - (o.to ?? o.at)[0], o.at[1] - (o.to ?? o.at)[1])) : 0;
  p.teleport(pos, yaw);
  ctx.bus.emit('teleport', { pos, yaw });
  await furnish(ctx, live, pos[0], pos[2]);
  await S.run(120);
  let note = '';
  if (o.to) {
    const pilot = new Autopilot(ctx),
      there = [o.to[0], ctx.city.ground(...o.to).y, o.to[1]];
    engage(ctx, pilot);
    if (!pilot.to(there, { cap: o.speed, reds: true, polite: true, through: true })) note = ' (found no way)';
  }
  on = ctx.time;
  const x0 = p.odometer;
  for (let s = 0; s < seconds; s++) {
    await S.run(60);
    if (o.to) await furnish(ctx, live, p.pos[0], p.pos[2]);
  }
  const l = new Loud(),
    used = Math.max(1, i) * 128;
  l.push(L.subarray(0, used), Rr.subarray(0, used));
  let bad = 0;
  for (const v of L) if (!(Math.abs(v) < 2)) bad++;
  writeWav(`${dir}/town_${name}.wav`, [L.subarray(0, used), Rr.subarray(0, used)]);
  const kinds = {};
  for (const a of T.agents)
    if (Math.hypot(a.pos[0] - ctx.r.camera.pos[0], a.pos[2] - ctx.r.camera.pos[2]) < 90)
      kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
  console.log(
    `${name}${note}: ${(used / 48000).toFixed(1)} s, ${l.lufs.toFixed(1)} LUFS, loudest 400 ms ${l.max.toFixed(1)}, peak ${(20 * Math.log10(l.peak)).toFixed(1)} dB, limiter down to ${low.toFixed(2)}, voices mean ${(sum / (used / 128 / 37)).toFixed(1)} most ${most}, mixer ${((dsp / (used / 48000)) * 0.1).toFixed(2)} % of a core, logic ${(logic / (used / 800)).toFixed(3)} ms per picture (worst ${worst.toFixed(1)}), broken samples ${bad}${o.to ? `, driven ${Math.round(p.odometer - x0)} m` : ''}`,
  );
  console.log(
    `  near at the end: ${Object.entries(kinds)
      .map(q => q.reverse().join(' '))
      .join(', ')}\n  started: ${Object.entries(tally)
      .sort((a, b) => b[1] - a[1])
      .map(q => q.join(' '))
      .join(', ')}\n  when: ${log
      .filter(q => SOUNDS[q.split(' ')[1]].bus !== 'ui')
      .slice(0, 70)
      .join(', ')}`,
  );
  if (arg('runs')) cost(kept, Math.floor(i / 375), Number(arg('runs')));
}

/** The same scene again and again: every second counts with its fastest run, which is what it costs when nobody else
 *  wants the core. */
function cost(kept, sec, runs) {
  const best = new Array(sec).fill(1e9),
    l = new Float32Array(128),
    r = new Float32Array(128);
  for (let q = 0; q < runs; q++) {
    const m = new Mixer();
    if (arg('solo')) m.solo = arg('solo');
    let k = 0;
    for (let s = 0; s < sec; s++) {
      const t = performance.now();
      for (let b = s * 375; b < s * 375 + 375; b++) {
        for (; k < kept.length && kept[k][0] <= b; k++) {
          const x = kept[k][1];
          for (const c of x.cmds ?? []) m.cmd(c);
          if (x.ops) m.ops(x.ops);
          m.frame(x.frame);
        }
        m.process(l, r, 128);
      }
      best[s] = Math.min(best[s], performance.now() - t);
    }
  }
  const w = best.slice(2);
  console.log(
    `  undisturbed: ${(w.reduce((a, b) => a + b) / w.length / 10).toFixed(2)} % of a core on average, dearest second ${(Math.max(...w) / 10).toFixed(2)} % (${runs} runs)`,
  );
}
