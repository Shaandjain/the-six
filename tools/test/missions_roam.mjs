#!/usr/bin/env node
/** Tests of the free city: skill chain, traffic rules, and everything that src/game/roam.ts puts on the map. node
 *  tools/test/missions_roam.mjs [name ...] */
import { open } from './missions_env.mjs';

const env = await open(),
  { createSim } = await env.load('/src/lab/missions_sim.ts'),
  { createMissions } = await env.load('/src/game/missions/index.ts'),
  { Autopilot, engage } = await env.load('/src/game/autopilot.ts'),
  { places } = await env.load('/src/game/missions/run_route.ts');

const only = process.argv.slice(2),
  tests = [],
  test = (name, f) => tests.push([name, f]);

let checks = 0;

const ok = (c, what) => {
    checks++;
    if (!c) throw new Error(what);
  },
  near = (a, b, e, what) => ok(Math.abs(a - b) <= e, `${what}: ${a} instead of ${b}`);

/** a free city with a list of everything that was said about the driving */
const city = async (base = '/city_test') => {
  const S = await createSim(base, ctx => {
      const M = createMissions(ctx);
      ctx.missions = M;
      M.save.volatile = true;
      M.save.reset();
      return [M];
    }),
    { ctx } = S,
    M = ctx.missions,
    got = [],
    chain = [];
  ctx.mode = 'drive';
  ctx.bus.on('skill', e => got.push(e.label));
  ctx.bus.on('chain', e => {
    if (e.state !== 'run') chain.push(e);
  });
  const pilot = new Autopilot(ctx);
  engage(ctx, pilot);
  return { ...S, M, got, chain, pilot, p: ctx.player };
};

/** drive through places on real lanes and stop, or not */
const drive = async (S, ids, o = {}) => {
  const T = S.M.streets,
    W = ids.map(i => T.where(i)),
    h = (a, b) => Math.atan2(a[0] - b[0], a[2] - b[2]),
    n = ids.length - 1,
    a = T.stand(ids[0], h(W[0], W[1]), true),
    b = T.stand(ids[n], h(W[n - 1], W[n])),
    pl = T.plan(
      a.pos,
      a.yaw,
      b,
      ids.slice(1, -1).map(i => T.spot(i)),
    );
  S.p.teleport([...a.pos], a.yaw, o.speed ?? 0);
  S.ctx.bus.emit('teleport', { pos: a.pos, yaw: a.yaw });
  S.pilot.follow(T.lanePath(pl, { side: o.side ?? 0.5 }), { cap: 16, ...o });
  await S.run((o.limit ?? 200) * 60, () => {
    o.each?.();
    return S.pilot.done;
  });
};

const agent = (S, kind, o) => {
  const a = {
    id: 5000 + S.cars.length,
    kind,
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    yaw: 0,
    half: kind === 'streetcar' ? [1.27, 1.8, 15.1] : [0.92, 0.72, 2.35],
    braking: false,
    ...o,
  };
  S.cars.push(a);
  return a;
};

test('chain: the sums of the dossier', async () => {
  const S = await city(),
    C = S.M.skills.chain,
    X = (n, kinds) => {
      C.lose();
      for (let i = 0; i < n; i++)
        C.add('k' + (i % kinds), 'clean', 100, 'k' + (i % kinds) + (i % kinds === i % n ? '' : ''));
    };
  let t = 0;
  C['now'] = () => (t += 1);
  X(10, 4);
  near(C.mult, 2.05, 1e-6, '10 skills of 4 kinds');
  X(25, 6);
  near(C.mult, 3.2, 1e-6, '25 of 6');
  X(42, 10);
  near(C.mult, 4.85, 1e-6, '42 of 10');
  X(80, 12);
  near(C.mult, 5, 1e-6, 'cap');
  C.rush = true;
  near(C.mult, 7, 1e-6, 'cap in a rush-hour song');
  near(C.max, 3.5, 1e-6, 'timer when it is worth something');
  const xp = S.M.save.data.xp;
  C.bank();
  near(S.M.save.data.xp - xp, 400, 0, 'at most 400');
  ok(!C.on, 'over');
  X(2, 2);
  near(C.max, 5 - 1.5 * 0.125, 1e-6, 'timer');
  const m = C.mult;
  C.graze();
  near(C.mult, Math.max(1, m - 0.25), 1e-6, 'graze');
  C.update(3, false);
  ok(!C.on, 'banked when the time is out');
});

test('near misses, threading, streetcars', async () => {
  const S = await city(),
    E = (o, wait = 1) => {
      S.ctx.bus.emit('near-miss', {
        pos: [0, 0, 0],
        speed: 25,
        other: 'car',
        gap: 0.8,
        closing: 12,
        side: 1,
        agent: 1,
        ...o,
      });
      return S.run(wait * 60);
    };
  S.p.teleport(S.M.streets.spot('bay-queen').pos, 0, 25);
  S.p.fixed = () => {};
  await E({});
  await E({ agent: 1 });
  ok(S.got.join() === 'Excuse me', 'same car twice within three seconds: ' + S.got);
  await E({ agent: 2, gap: 0.4, side: -1 });
  ok(S.got.at(-1) === 'Sorry', 'closer');
  await E({ agent: 3, side: 1 }, 0.3);
  await E({ agent: 4, side: -1 });
  ok(S.got.at(-1) === 'Sorry, sorry', 'threading: ' + S.got);
  await E({ agent: 5, oncoming: true });
  ok(S.got.at(-1) === 'Wrong way, eh', 'oncoming');
  const n = S.got.length;
  await E({ agent: 6, gap: 1.1 });
  await E({ agent: 7, closing: 5 });
  await E({ agent: 8, speed: 10 });
  ok(S.got.length === n, 'too far, too slow');
  for (const [i, side] of [1, -1, 1].entries()) {
    const a = agent(S, 'streetcar', { route: '501', vel: [0, 0, 9], pos: [900, 0, 900] });
    await E({ other: 'streetcar', agent: a.id, side, gap: 1 }, 2);
  }
  ok(
    S.got.filter(x => x === 'Please move back · 501').length === 3 &&
      S.got.filter(x => x === 'Short turn').length === 2 &&
      S.got.includes('Nothing, then three'),
    'streetcars: ' + S.got,
  );
});

test('sideways, in the air, fast', async () => {
  const S = await city(),
    { p } = S;
  p.teleport(S.M.streets.spot('bay-queen').pos, 0, 0);
  p.fixed = () => {};
  const hold = async (s, o) => {
    Object.assign(p, o);
    await S.run(s * 60);
  };
  await hold(3.7, { speed: 20, driftAngle: 0.35 });
  await hold(1, { driftAngle: 0 });
  ok(S.got.join() === "Loose gravel,Late for brunch,That's a Kensington U-turn", 'drift: ' + S.got);
  for (let i = 0; i < 50; i++) {
    p.airborne = i / 60;
    await S.run(1);
  }
  p.airborne = 0;
  await S.run(2);
  ok(S.got.at(-1) === "The Dome's open", 'air ' + S.got.at(-1));
  await hold(3.2, { speed: 57 });
  ok(S.got.at(-1) === 'Parkway, moving', 'speed ' + S.got.at(-1));
  S.ctx.bus.emit('collision', { pos: [...p.pos], normal: [0, 0, 1], impulse: 1525 * 5, speed: 6, other: 'building' });
  ok(S.chain.at(-1).state === 'lost', 'a wall ends it');
});

test('pylons: through the gate, not into it', async () => {
  const S = await city(),
    { p, M } = S;
  const at = M.streets.spot('bay-queen', 'bay-dundas');
  p.teleport([...at.pos], 0, 20);
  p.fixed = h => {
    p.pos = [p.pos[0], p.pos[1], p.pos[2] - 20 * h];
  };
  const x = at.pos[0],
    z = at.pos[2],
    props = [];
  for (let i = 1; i <= 5; i++) props.push(x - 1.4, 0, z - i * 20, 0, x + 1.4, 0, z - i * 20, 0);
  M.skills.pylons('t', { propTypes: Array(10).fill('cone'), props });
  await S.run(6 * 60);
  ok(S.got.filter(l => l === 'Pylon gate').length === 5 && S.got.includes('Zipper merge'), 'gates: ' + S.got);
});

test('stop lines: green wave, yellow, and the camera on red', async () => {
  const S = await city(),
    reds = [];
  S.ctx.bus.on('red-light', e => reds.push(e.road));
  const force = v => {
    S.ctx.city.signalState = () => v;
  };
  force(2);
  await drive(S, ['spadina-queens-quay', 'dundas-spadina'], { limit: 90 });
  ok(S.got.includes('Green wave'), 'green wave: ' + S.got);
  force(1);
  await drive(S, ['spadina-queens-quay', 'dundas-spadina'], { limit: 60 });
  ok(S.got.includes('Made the yellow'), 'yellow');
  ok(!reds.length, 'no red yet');
  force(0);
  await drive(S, ['spadina-queens-quay', 'dundas-spadina'], { limit: 60 });
  ok(reds.length > 1 && reds[0].startsWith('Spadina'), 'red: ' + reds);
});

test('open doors, King Street, the red lanes', async () => {
  const S = await city('/city'),
    broken = [],
    R = S.M.rules,
    old = R.heard.rule;
  R.heard.rule = (r, c) => {
    broken.push(r);
    old(r, c);
  };
  await drive(S, ['yonge-king', 'bay-king', 'york-front'].slice(0, 2).concat('king-bathurst'), { limit: 150 });
  ok(broken.filter(r => r === 'king').length >= 5, 'straight along King: ' + broken);
  broken.length = 0;
  await drive(S, ['bathurst-bloor', 'bathurst-king'], { limit: 200, side: 0 });
  ok(!broken.length, 'curb lane on Bathurst: ' + broken);
  const T = S.M.streets,
    L = S.ctx.city.lanes.find(l => T.reserved.has(l.id) && l.length > 90),
    q = L.pts;
  S.p.teleport([q[0], q[1], q[2]], Math.atan2(q[0] - q[3], q[2] - q[5]), 12);
  S.ctx.bus.emit('teleport', { pos: S.p.pos, yaw: S.p.yaw });
  S.pilot.follow(q, { cap: 14, through: true });
  await S.run(60 * 8, () => S.pilot.done);
  ok(broken.includes('red-lane'), 'red lane: ' + broken);
  // a streetcar at a stop, doors open: first past it, then patiently
  const s = T.spot('queen-spadina', 'queen-portland'),
    f = [-Math.sin(s.yaw), 0, -Math.cos(s.yaw)],
    r = [Math.cos(s.yaw), 0, -Math.sin(s.yaw)],
    put = (a, b) => [s.pos[0] + f[0] * a + r[0] * b, s.pos[1], s.pos[2] + f[2] * a + r[2] * b],
    car = agent(S, 'streetcar', { pos: put(60, -1.6), yaw: s.yaw, doors: true });
  broken.length = 0;
  S.p.teleport(put(0, 1.6), s.yaw, 12);
  S.pilot.follow([...put(0, 1.6), ...put(120, 1.6)], { cap: 12, polite: false });
  await S.run(60 * 8, () => S.pilot.done);
  ok(broken.join() === 'doors', 'past open doors: ' + broken);
  S.p.teleport(put(0, 1.6), s.yaw, 0);
  await S.run(120);
  S.pilot.follow([...put(0, 1.6), ...put(37, 1.6)], { cap: 8, polite: false });
  await S.run(60 * 10, () => S.pilot.done);
  await S.run(120);
  car.doors = false;
  S.got.length = 0;
  S.pilot.follow([...put(37, 1.6), ...put(120, 1.6)], { cap: 12, polite: false });
  await S.run(60 * 4);
  ok(S.got.includes('Doors. Good.'), 'waited: ' + S.got);
});

// ---------------------------------------------------------------- what src/game/roam.ts puts on the map, in the real
// city
/** a car on a rail: along a path at a speed that may change, without the driving */
const rail = (S, P, v, s = 0) => {
  const p = S.p,
    R = { s, v };
  p.fixed = h => {
    const u = typeof R.v === 'function' ? R.v(R.s) : R.v,
      y = P.yaw(R.s, 4);
    R.s += u * h;
    const at = P.at(R.s);
    p.pos = [at[0], at[1], at[2]];
    p.yaw = y;
    p.speed = u;
    p.vel = [-Math.sin(y) * u, 0, -Math.cos(y) * u];
  };
  const at = P.at(s);
  p.pos = [at[0], at[1], at[2]];
  S.ctx.bus.emit('teleport', { pos: p.pos, yaw: P.yaw(s, 4) });
  return R;
};

const roam = async () => {
  const S = await city('/city'),
    toasts = [];
  S.ctx.bus.on('toast', e => {
    if (e.icon !== 'pin' && !e.title.startsWith('That one still')) toasts.push(`${e.title} | ${e.body ?? ''}`);
  });
  S.mark = t => {
    const m = S.M.marks.find(m => m.title.includes(t));
    ok(m, `no mark "${t}"`);
    return m;
  };
  S.stars = id => S.M.save.data.rows[id]?.stars ?? 0;
  return { ...S, toasts };
};

test('roam: everything of the dossier is on the map', async () => {
  const S = await roam(),
    n = k => S.M.marks.filter(m => m.kind === k).length;
  ok(!S.M.roam.missing.length, 'missing: ' + S.M.roam.missing);
  ok(
    [n('trap'), n('zone'), n('drift'), n('jump')].join() === '16,9,14,10',
    'marks ' + [n('trap'), n('zone'), n('drift'), n('jump')],
  );
});

test('Gord: speed, stars, a worse try, and slowly on Queens Quay', async () => {
  const S = await roam(),
    T = S.M.streets,
    go = async (name, yaw, kmh) => {
      const m = S.mark(name),
        P = T.stretch(m.pos, 320, 60, yaw),
        r = rail(S, P, kmh / 3.6);
      await S.run(60 * 100, () => r.s > P.length - 5);
    };
  await go('Bay & King', Math.PI, 160);
  ok(S.toasts.at(-1) === '160 km/h  ★★☆ | Noted. Underlined.', 'toast ' + S.toasts.at(-1));
  ok(
    S.log.some(l => l.kind === 'objective' && /^Gord, \d+ m$/.test(l.text)),
    'announced',
  );
  ok(S.stars('trap:Bay & King') === 2, 'saved');
  const said = () => S.toasts.filter(t => t.includes('km/h  ')).length,
    n = said();
  await go('Bay & King', Math.PI, 130);
  ok(said() === n, 'a worse try within a minute is not worth a word');
  await S.run(60 * 61);
  await go('Bay & King', Math.PI, 200);
  ok(
    S.toasts.some(t => t.includes('Banker')),
    'three stars get the line: ' + S.toasts,
  );
  await go('Bay & King', 0, 200);
  ok(said() === n + 1, 'the other direction does not count');
  await go('Queens Quay', Math.PI / 2, 18);
  ok(S.toasts.at(-1).startsWith('18 km/h  ★★★'), 'slowly: ' + S.toasts.at(-1));
});

test('average speed, and leaving in the middle', async () => {
  const S = await roam(),
    T = S.M.streets,
    m = S.mark('NEW LAND'),
    P = T.stretch(m.pos, 60, 800, Math.PI / 2),
    r = rail(S, P, 34);
  await S.run(60 * 6);
  ok(S.ctx.hud.meters.has('zone'), 'meter');
  await S.run(60 * 60, () => r.s > P.length - 3);
  ok(S.toasts.at(-1)?.startsWith('122 km/h  ★★☆') && S.stars(m.id) === 2, 'average: ' + S.toasts.at(-1));
  ok(!S.ctx.hud.meters.has('zone'), 'meter gone');
  const n = S.toasts.length;
  rail(S, P, 34);
  await S.run(60 * 6);
  S.p.fixed = () => {};
  S.p.pos = [0, 9, 0];
  await S.run(60 * 3);
  ok(!S.ctx.hud.meters.has('zone') && S.toasts.length === n, 'left the road: over, no stars');
});

test('from a standstill', async () => {
  const S = await roam(),
    T = S.M.streets,
    m = S.mark('FROM A STANDSTILL'),
    P = T.stretch(m.pos, 5, 900, -Math.PI / 2);
  let t = 0;
  const r = rail(S, P, 0, 5);
  await S.run(60);
  ok(S.log.at(-1).text.startsWith('816 m'), 'told: ' + S.log.at(-1).text);
  r.v = () => Math.min(80, (t += 1 / 120) * 7.6 + 0.4);
  await S.run(60 * 40, () => r.s > P.length - 3);
  ok(/^1[4-9]\.\d\d s  ★/.test(S.toasts.at(-1) ?? ''), 'time: ' + S.toasts.at(-1));
});

test('drift zones: degrees times metres, and nothing for a straight car', async () => {
  const S = await roam(),
    T = S.M.streets,
    m = S.mark('KNOX COLLEGE'),
    P = T.stretch(m.pos, 130, 130),
    r = rail(S, P, 17);
  S.p.driftAngle = 0;
  await S.run(60 * 20, () => r.s > P.length - 3);
  const n = S.toasts.length;
  ok(!S.toasts.some(t => t.includes('points')), 'straight');
  rail(S, P, 17);
  S.p.driftAngle = -0.45;
  await S.run(60 * 15.2);
  ok(
    S.toasts.length === n + 1 && /^\d+ points  ★★☆ \| KNOX COLLEGE, 2\d°/.test(S.toasts.at(-1)),
    'sideways: ' + S.toasts.at(-1),
  );
});

test('jumps count the seconds in the air', async () => {
  const S = await roam(),
    m = S.mark('BOTTOM OF THE NINTH');
  S.p.fixed = () => {};
  S.p.pos = [...m.pos];
  await S.run(2);
  for (let i = 0; i < 45; i++) {
    S.p.airborne = i / 60;
    S.p.pos = [S.p.pos[0], S.p.pos[1], S.p.pos[2] - 0.7];
    await S.run(1);
  }
  S.p.airborne = 0;
  await S.run(2);
  ok(
    S.toasts.some(t => /^0\.7\d s  ★★☆ \| BOTTOM OF THE NINTH, \d+ m/.test(t)),
    'jump: ' + S.toasts,
  );
});

test('green wave: at forty every light on Adelaide is green', async () => {
  const S = await roam(),
    T = S.M.streets,
    c = S.ctx.city,
    m = S.mark('GREEN WAVE'),
    b = T.spot('adelaide-church', -Math.PI / 2, /^Adelaide/),
    P = new (await env.load('/src/game/missions/run_route.ts')).Path(T.plan(m.pos, -Math.PI / 2, b).route.pts);
  let last = -1;
  const seen = [],
    t0 = S.ctx.time,
    r = rail(S, P, 40 / 3.6);
  await S.run(60 * 200, () => {
    const h = c.nearestLane(S.p.pos[0], S.p.pos[2], S.p.pos[1], S.p.yaw, 8);
    if (h && h.lane.signal >= 0 && h.lane.signal !== last && h.lane.length - h.s < 4) {
      last = h.lane.signal;
      seen.push([last, h.lane.group, S.ctx.time - t0]);
    }
    return r.s > P.length - 2;
  });
  const now = S.ctx.time,
    good = [];
  for (let s = 0; s < 90; s += 3) {
    if (
      seen.every(([a, b, u]) => {
        S.ctx.time = s + u;
        return c.signalState(a, b) === 2;
      })
    )
      good.push(s);
  }
  S.ctx.time = now;
  ok(seen.length > 7 && good.length > 5, `${seen.length} lights, all green for a start at second ${good}`);
  const go = async (stops, late = 40) => {
    const Q = T.stretch(m.pos, 40, 1770, -Math.PI / 2),
      q = rail(S, Q, 0);
    let hold = 0;
    q.v = s => (stops && s > 700 && hold < 240 ? (hold++, 0) : (s > 900 ? late : 40) / 3.6);
    await S.run(60 * 220, () => q.s > Q.length - 3);
  };
  await go(0);
  ok(S.toasts.at(-1)?.startsWith('Not one stop  ★★★'), 'no stop: ' + S.toasts.at(-1));
  await go(1);
  ok(S.toasts.at(-1)?.startsWith('1 stop  ★★☆'), 'one stop: ' + S.toasts.at(-1));
  await go(0, 55);
  ok(S.toasts.at(-1)?.startsWith('Too fast'), 'too fast: ' + S.toasts.at(-1));
});

test('parallel parking in one move', async () => {
  const S = await roam(),
    m = S.mark('PARALLEL PARKING'),
    p = S.p;
  p.fixed = () => {};
  p.pos = [m.pos[0] + 8, m.pos[1], m.pos[2]];
  S.ctx.bus.emit('teleport', { pos: p.pos, yaw: 0 });
  await S.run(60);
  const f = S.M.streets.spot([m.pos[0], 0, m.pos[2]], Math.PI / 2, /^College/),
    y = f.yaw,
    h = S.ctx.city.nearestRoad(f.pos[0], f.pos[2], f.pos[1], 30),
    x = h.edge.width / 2 - 1.15,
    at = [h.pos[0] + Math.cos(y) * x, h.pos[1], h.pos[2] - Math.sin(y) * x];
  let a = 7;
  p.yaw = y;
  p.fixed = k => {
    p.speed = a > 0 ? -1.5 : 0;
    a = Math.max(0, a - 1.5 * k);
    p.pos = [at[0] - Math.sin(y) * a, at[1], at[2] - Math.cos(y) * a];
  };
  await S.run(60 * 8);
  ok(S.toasts.at(-1)?.startsWith('One move  ★★★'), 'parked: ' + S.toasts.at(-1));
});

test('finds, lost articles, notices, stations', async () => {
  const S = await roam(),
    F = JSON.parse((await import('node:fs')).readFileSync('data/missions/finds.json')),
    { save } = S.M,
    p = S.p;
  p.fixed = () => {};
  const go = async (x, z, n = 14) => {
    p.pos = [x, S.ctx.city.ground(x, z).y, z];
    S.ctx.bus.emit('teleport', { pos: p.pos, yaw: 0 });
    await S.run(n);
  };
  for (const f of F.finds) await go(f.x, f.z, 70);
  ok(save.data.found.length === 58, 'finds: ' + F.finds.filter(f => !save.data.found.includes(f.id)).map(f => f.id));
  ok(
    save.data.souvenirs.includes('a small elephant') && !S.toasts.some(t => t.includes('small elephant')),
    'nobody mentions the elephant',
  );
  for (const l of F.lost) {
    const s = S.M.streets.spot([l.x, 0, l.z]);
    p.speed = 0;
    for (const e of [s.curb]) {
      await go(e[0], e[2], 40);
    }
  }
  ok(
    F.lost.every((l, i) => save.data.once[`lost ${i}`]),
    'picked up: ' + F.lost.map((l, i) => (save.data.once[`lost ${i}`] ? '' : l.what)).filter(Boolean),
  );
  const s = S.M.streets.spot([-65.4, 0, -2123.1]);
  await go(s.curb[0], s.curb[2], 200);
  ok(save.data.souvenirs.includes('an umbrella') && S.log.some(l => l.text.includes('Describe it')), 'Norma');
});

test('road hockey: "Car!", patience, "Game on!"', async () => {
  const S = await roam(),
    T = S.M.streets,
    { quietBlock } = await env.load('/src/game/missions/hockey.ts');
  S.ctx.r.env.hour = 15;
  const q = quietBlock(S.M.roam, 'Grace Street'),
    P = T.stretch(q.pos, 100, 100, q.yaw),
    r = rail(S, P, s => (s < 86 ? 8 : 0));
  await S.run(60 * 14, () => r.s > 85.9);
  await S.run(60 * 6);
  ok(
    S.log.some(l => l.text === 'Kid: Car!'),
    'Car! ' + S.log.filter(l => l.kind === 'say').map(l => l.text) + ' at ' + r.s,
  );
  ok(!S.log.some(l => l.text === 'Kid: Game on!'), 'not yet');
  r.v = 5;
  await S.run(60 * 12);
  ok(S.log.some(l => l.text === 'Kid: Game on!') && S.got.includes('Game on!'), 'Game on! ' + S.got);
});

test('the radio talks, but not too much', async () => {
  const S = await roam();
  S.p.fixed = () => {};
  S.p.pos = [300, 10, 300];
  S.ctx.audio.station = 'THE ONES 98.2';
  const said = () => S.log.filter(l => l.kind === 'say').length;
  await S.run(60 * 60 * 10);
  const n = said();
  ok(n >= 3 && n <= 9, `${n} lines in ten minutes`);
  ok(!S.log.some(l => /[{}]/.test(l.text)), 'every token is filled');
});

/** a new game at its title screen: nobody touches anything, or somebody has his foot down */
const title = async (base = '/city') => {
  const S = await createSim(base, ctx => {
      const I = ctx.input,
        u = I.update.bind(I);
      I.update = (d, r) => {
        u(d, r);
        I.steer = I.brake = 0;
        I.throttle = I.held('throttle') ? 1 : 0;
      };
      const M = createMissions(ctx);
      ctx.missions = M;
      M.save.volatile = true;
      M.save.reset();
      return [M];
    }),
    { ctx } = S,
    shots = [];
  ctx.settings.reduceMotion = false;
  ctx.camera.script = k => {
    if (k.length) shots.push(k.length);
  };
  const go = (from, to) => {
    ctx.mode = to;
    ctx.bus.emit('mode', { from, to });
  };
  go('boot', 'title');
  await S.run(30);
  ctx.weather.dayRate = 0.5;
  return {
    ...S,
    M: ctx.missions,
    p: ctx.player,
    shots,
    go,
    bev: () => S.log.filter(l => l.text.startsWith('Bev: ')).length,
  };
};

test('the opening: from Drive to the coffee without a key', async () => {
  const S = await title(),
    { ctx, M, p } = S,
    e = ctx.r.env;
  ok(e.doy === 342 && e.hour < 7.2, 'the blue hour behind the title');
  S.go('title', 'drive');
  const t0 = ctx.time;
  await S.run(60 * 6);
  ok(S.shots.join() === '2,10,2', 'three shots: ' + S.shots);
  near(p.speed, 27.8, 0.4, 'rolling');
  ok(M.hint?.action === 'throttle' && S.cars.length === 3, 'one prompt, three cars');
  await S.run(60 * 200, () => !!M.active);
  const t = ctx.time - t0;
  ok(M.active?.id === 'M01' && t < 200, `M01 after ${t.toFixed()} s`);
  near(e.hour, 7.69, 0.03, 'its hour');
  ok(S.bev() === 3 && !S.cars.length && !M.wheel && !M.hint, 'the call, and nothing is left behind');
  await S.run(60);
  M.quit();
  await S.run(5);
  ok(ctx.weather.dayRate === 0.5 && !ctx.weather.even, 'the clock is his again');
});

test('the opening: a foot on the pedal, another mission from the title, a map without an expressway', async () => {
  const S = await title(),
    { ctx, M, p } = S;
  S.go('title', 'drive');
  await S.run(60 * 3);
  S.input.press('throttle');
  await S.run(5);
  ok(S.shots.length === 2 && !M.hint, 'the film is over, and so is the prompt');
  await S.run(100);
  ok(p.speed > 35 && !M.wheel, 'it is his car: ' + p.speed);
  const T = await title();
  T.go('title', 'drive');
  void T.M.start('M04');
  await T.run(60 * 8);
  ok(
    T.M.active?.id === 'M04' &&
      !T.M.wheel &&
      !T.cars.some(c => c.kind === 'pickup') &&
      T.M.save.data.once.opening &&
      T.bev() === 0 &&
      T.ctx.weather.dayRate === 0.5,
    'who knows what he wants gets it',
  );
  const U = await title('/city_test');
  U.go('title', 'drive');
  await U.run(60 * 20);
  ok(U.bev() === 3 && U.M.waypoint && !U.M.wheel, 'only the call');
  U.go('drive', 'title');
  await U.run(5);
  U.go('title', 'drive');
  await U.run(60 * 20);
  ok(U.bev() === 3, 'once');
});

let bad = 0;

for (const [name, f] of tests) {
  if (only.length && !only.some(o => name.includes(o))) continue;
  const t0 = performance.now();
  try {
    await f();
    console.log(`ok    ${name}  ${(performance.now() - t0).toFixed(0)} ms`);
  } catch (e) {
    bad++;
    console.log(`FAIL  ${name}: ${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}`);
  }
}

console.log(`${checks} checks, ${bad} failed`);
await env.close();
process.exit(bad ? 1 : 0);
