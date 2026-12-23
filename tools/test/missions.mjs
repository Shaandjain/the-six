#!/usr/bin/env node
/** Tests of the mission runner, its parts, the save and the dossier data, without a picture: node
 *  tools/test/missions.mjs [name ...] Playing the real missions from start to end is the job of missions_play.mjs. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, root } from './missions_env.mjs';

const env = await open(),
  { createSim } = await env.load('/src/lab/missions_sim.ts'),
  { createMissions } = await env.load('/src/game/missions/index.ts'),
  { MissionPilot, engageMission } = await env.load('/src/game/autopilot.ts'),
  W = await env.load('/src/game/missions/parts_world.ts'),
  C = await env.load('/src/game/missions/parts_cars.ts'),
  Q = await env.load('/src/game/missions/parts.ts'),
  { Save } = await env.load('/src/game/progress.ts'),
  { story } = await env.load('/src/game/missions/run_talk.ts');

story.X01 = { lines: { start: [['BEV', 'Morning, driver.']] }, hud: [] };

const only = process.argv.slice(2),
  tests = [],
  test = (name, f) => tests.push([name, f]);

let checks = 0;

const ok = (c, what) => {
    checks++;
    if (!c) throw new Error(what);
  },
  near = (a, b, e, what) => ok(Math.abs(a - b) <= e, `${what}: ${a} instead of ${b}`);

/** a city, a car, and one mission made for the test */
const lab = async (run, def = {}, answers = []) => {
  const S = await createSim('/city_test', ctx => {
      const M = createMissions(ctx);
      ctx.missions = M;
      M.save.volatile = true;
      M.save.reset();
      return [M];
    }),
    M = S.ctx.missions,
    D = {
      id: 'X01',
      title: 'TEST',
      blurb: '',
      start: 'bay-front',
      routes: ['M01'],
      metric: 'score',
      medals: { gold: 3, silver: 2, bronze: 1 },
      countdown: false,
      run,
      ...def,
    };
  M.extra.push(D);
  const res = S.ctx.hud.results;
  S.ctx.hud.results = async o => {
    await res(o);
    return answers.shift() ?? 'continue';
  };
  engageMission(S.ctx, new MissionPilot(S.ctx, 'quick'));
  S.ctx.player.teleport(M.prepare(D).start.curb, M.prepare(D).start.yaw);
  void M.start(D.id);
  return { ...S, M };
};

const until = (S, f, seconds = 300) => S.run(seconds * 60, f),
  said = (S, t) => S.log.filter(l => l.text.includes(t)).length;

test('stages run in order, finish once, medal by score', async () => {
  const order = [],
    S = await lab(async m => {
      const a = await m.stage('one', async () => {
        order.push(1);
        await m.wait(1);
        return 7;
      });
      await m.stage('two', async () => {
        order.push(2);
        await m.wait(1);
      });
      m.finish({ score: a - 4 });
      await m.say('BEV', 'All done.');
    });
  await until(S, () => !S.M.active && S.ctx.time > 1);
  ok(order.join() === '1,2', 'order ' + order);
  ok(said(S, 'TEST [gold]') === 1, 'gold medal');
  ok(said(S, 'All done.') === 1, 'closing words');
  ok(S.M.save.data.rows.X01.medal === 'gold', 'medal saved');
});

test('a failure goes back to the last stage: clock, state, parts and words', async () => {
  let runs = 0,
    second = 0;
  const S = await lab(
    async m => {
      runs++;
      const part = {
        n: 0,
        update(dt) {
          if (m.clock.running) this.n += dt;
        },
        save() {
          return this.n;
        },
        load(s) {
          this.n = s;
        },
      };
      m.use(part);
      m.cue('start');
      const r = await m.stage('one', async () => {
        m.state.eggs = 12;
        await m.until(() => m.clock.running);
        await m.wait(3);
        return 'kept';
      });
      await m.stage('two', async () => {
        second++;
        ok(r === 'kept', 'result of a finished stage');
        ok(m.state.eggs === 12, 'state');
        if (second === 1) {
          await m.wait(4);
          m.state.eggs = 0;
          m.fail('dropped');
        }
        near(m.clock.t, 3, 0.1, 'clock');
        near(part.n, 3, 0.1, 'part');
        await m.wait(1);
      });
      m.finish({ score: 3 });
    },
    {},
    ['retry'],
  );
  await until(S, () => S.log.some(l => l.text.includes('complete')));
  ok(runs === 2 && second === 2, `runs ${runs} ${second}`);
  ok(said(S, 'TEST [silver]') === 1, 'no gold after a checkpoint');
  ok(said(S, 'Morning, driver') === 1, 'nobody repeats himself');
});

test('quit cleans up and nothing runs on', async () => {
  let after = 0,
    gone = 0;
  const S = await lab(async m => {
    m.cleanup(() => gone++);
    m.onUpdate(() => {
      after = S.ctx.time;
    });
    m.meter('Thing', () => 1);
    await m.stage('drive', () => m.drive('M01'));
  });
  await S.run(400);
  const t = S.ctx.time;
  S.M.quit();
  await S.run(60);
  ok(gone === 1 && after <= t + 0.02, 'cleaned once');
  ok(!S.M.active && !S.M.run && !S.ctx.hud.meters.size, 'nothing left');
  ok(S.M.offer || S.M.marks.length, 'free city again');
});

test('time limit, penalties and what cost time', async () => {
  const S = await lab(
    async m => {
      m.clock.limit = 20;
      m.clock.failText = 'Late';
      await m.stage('wait', async () => {
        await m.until(() => m.clock.running);
        await m.wait(2);
        m.penalty(10, 'Red lane');
        await m.wait(60);
      });
    },
    { metric: 'time', medals: { gold: 1, silver: 2, bronze: 3 } },
  );
  await until(S, () => S.log.some(l => l.kind === 'results'));
  ok(said(S, 'Late') >= 1, 'failed by the limit');
  ok(
    S.log.some(l => l.kind === 'results' && l.text.includes('Red lane')),
    'penalty listed',
  );
});

test('triggers: time, place, speed, events, sides', async () => {
  const hits = [],
    S = await lab(async m => {
      m.on({ after: 2 }, () => hits.push('after'));
      m.on({ over: 40 }, () => hits.push('over'));
      m.on({ on: 'near-miss', side: 'right' }, () => hits.push('right'));
      m.on({ on: 'horn', nth: 2 }, () => hits.push('horn'));
      m.on({ near: 'bay-queen', r: 60 }, () => hits.push('place'));
      m.on({ left: 0.5 }, () => hits.push('half'));
      await m.stage('go', () => m.drive('M01'));
      m.finish({ score: 1 });
    });
  await S.run(300);
  S.ctx.bus.emit('near-miss', { pos: [0, 0, 0], speed: 10, other: 'car', side: -1 });
  S.ctx.bus.emit('horn', { on: true });
  await S.run(2);
  ok(!hits.includes('right') && !hits.includes('horn'), 'too early');
  S.ctx.bus.emit('near-miss', { pos: [0, 0, 0], speed: 10, other: 'car', side: 1 });
  S.ctx.bus.emit('horn', { on: true });
  await until(S, () => !S.M.active);
  for (const h of ['after', 'over', 'right', 'horn', 'place', 'half'])
    ok(hits.filter(x => x === h).length === 1, `${h}: ${hits}`);
});

test('gauge drains outside the band and speaks up', async () => {
  let g;
  const S = await lab(async m => {
    g = Q.gauge(m, { label: 'Calm', start: 100, lo: 40, hi: 60, rate: v => (v > 60 ? -8 : v < 40 ? -4 : 3) });
    m.on({ on: 'under' }, () => {
      m.state.under = true;
    });
    await m.stage('sit', async () => {
      await m.until(() => m.clock.running);
      await m.wait(5);
      near(g.value, 80, 1, 'calm');
      ok(m.state.under, 'under');
      m.finish({ score: 1 });
    });
  });
  await until(S, () => !S.M.active && S.ctx.time > 2);
  ok(said(S, 'TEST [bronze]') === 1, 'finished');
});

test('parking bay', async () => {
  let b,
    n = 0;
  const S = await lab(async m => {
    const f = W.street(m, 'bay-front', 'bay-queen'),
      at = f.put(f.width / 2 - 1.3, 30);
    b = W.bay(m, { pos: at, yaw: f.yaw, id: 'A' });
    m.on({ on: 'parked' }, e => {
      if (e.bay === 'A') n++;
    });
    m.advice.wait = true;
    m.state.at = at;
    m.state.yaw = f.yaw;
    await m.stage('park', () => m.wait(8));
    m.finish({ score: 1 });
  });
  await S.run(260);
  const { at, yaw } = S.M.run.state,
    side = [Math.cos(yaw), 0, -Math.sin(yaw)],
    put = (x, a) => S.ctx.player.teleport([at[0] + side[0] * x, at[1], at[2] + side[2] * x], yaw + a);
  put(1.4, 0);
  await S.run(50);
  ok(!b.parked, 'beside it');
  put(0, 0.3);
  await S.run(50);
  ok(!b.parked, 'crooked');
  put(0.1, 0.04);
  await S.run(50);
  ok(b.parked && n === 1, 'parked');
  near(b.off, 0.1, 0.03, 'offset');
});

test('streetcar keeps its timetable and waits for nobody but a parked car', async () => {
  let T,
    opened = [];
  const S = await lab(
    async m => {
      const c = m.course('M04', { rails: true });
      T = C.tram(m, {
        course: c,
        stops: [
          { s: 700, id: 'one' },
          { s: 1500, id: 'two' },
        ],
        hold: 5,
      });
      m.advice.wait = true;
      m.on({ on: 'doors-open', nth: 0 }, e => {
        if (e.id) opened.push([e.id, m.clock.t]);
      });
      await m.stage('watch', () => m.wait(200));
      m.finish({ score: 1 });
    },
    { start: 'moss-park-arena', routes: ['M04'] },
  );
  let vmax = 0,
    back = 0,
    last = 0;
  await until(S, () => {
    if (T) {
      vmax = Math.max(vmax, T.speed);
      if (T.s < last - 1e-3) back++;
      last = T.s;
    }
    return S.M.run?.clock.t > 185;
  });
  near(opened[0][1], 5 + 660 / 8.6, 0.1, 'first stop');
  near(opened[1][1], 5 + 1460 / 8.6, 0.1, 'second stop');
  ok(vmax < 15 && !back, `speed ${vmax}, backwards ${back}`);
});

test('pace car drives ahead and waits', async () => {
  let L, F;
  const S = await lab(
    async m => {
      L = C.leader(m, { course: m.course('M12'), kmh: 80, kind: 'cargovan', wait: 40 });
      F = C.follow(m, L, { min: 4, max: 60 });
      await m.stage('follow', () => m.drive('M12', { stop: true }));
      m.finish({ score: 1 });
    },
    { start: 'bay-queen', routes: ['M12'] },
  );
  let far = 0;
  await until(S, () => {
    if (L && S.M.run) far = Math.max(far, L.gap);
    return !S.M.active && S.ctx.time > 2;
  });
  console.log(
    '   leader',
    L.driver.s.toFixed(0),
    'of',
    L.driver.path.length.toFixed(0),
    'gap',
    L.gap.toFixed(0),
    'far',
    far.toFixed(0),
    'followed',
    F.seconds.toFixed(0),
    's at',
    S.ctx.time.toFixed(0),
    'player',
    S.ctx.player.pos.map(v => Math.round(v)).join(),
  );
  ok(L.driver.s > L.driver.path.length * 0.9, 'it got there');
  ok(far < 220, `gap ${far}`);
  ok(F.seconds > 5, 'followed');
});

test('seven rivals finish close together, without driving through each other', async () => {
  const S = await createSim('/city_test', ctx => {
      const M = createMissions(ctx);
      ctx.missions = M;
      return [M];
    }),
    M = S.ctx.missions,
    { Path, routes } = await env.load('/src/game/missions/run_route.ts'),
    d = M.def('M04');
  M.prepare(d);
  const st = M.streets,
    spots = routes.M04.via.map((v, i, a) => st.spot(v, a[i + 1] && st.where(a[i + 1]))),
    path = new Path(st.lanePath(st.plan(spots[0].pos, spots[0].yaw, spots.at(-1), spots.slice(1, -1))));
  const R = Array.from(
    { length: 7 },
    (_, i) =>
      new C.Racer(
        S.ctx,
        { name: 'R' + i, kind: 'sedan_mid', color: 0xffffff, skill: 0.86 + i * 0.02, nerve: 0.5, seed: 11 + i * 7 },
        path,
        60 - i * 9,
        i % 2 ? 1.5 : -1.5,
        { cap: 40, lateral: 8, braking: 8 },
      ),
  );
  let touch = 0,
    t = 0;
  for (; t < 400 && R.some(r => !r.done); t += 1 / 30) {
    const all = R.map(({ actor: { agent: a }, driver: D }) => ({
      pos: a.pos,
      vel: a.vel,
      yaw: a.yaw,
      half: a.half,
      line: { s: D.s, right: D.right, v: D.v },
    }));
    for (const [i, r] of R.entries())
      r.update(
        1 / 30,
        0,
        0.5,
        all.filter((_, k) => k !== i),
        t > 1,
      );
    for (let i = 0; i < 7; i++)
      for (let k = i + 1; k < 7; k++) {
        const a = R[i],
          b = R[k],
          ds = Math.abs(a.driver.s - b.driver.s),
          dr = Math.abs(a.driver.right - b.driver.right);
        if (ds < 4.2 && dr < 1.6 && a.driver.s < path.length - 30) touch++;
      }
  }
  const T = R.map(r => r.done);
  ok(T.every(Boolean), 'all arrive ' + T);
  ok(Math.max(...T) / Math.min(...T) < 1.3, `times ${T.map(x => x.toFixed(0))}`);
  ok(touch < 40, `overlaps ${touch}`);
  console.log(
    '   times',
    T.map(x => x.toFixed(0)).join(' '),
    's over',
    (path.length / 1000).toFixed(2),
    'km, overlap frames',
    touch,
  );
});

test('ghost tape', () => {
  const T = new C.Tape();
  for (let i = 0; i < 300; i++) T.record(0.1, [100 + i * 2, 5, -i], i / 50);
  const t = T.text(),
    p = C.Tape.play(t);
  near(p(10.05).pos[0], 100 + 100.5 * 2, 0.2, 'x');
  near(p(10).yaw, 2, 0.03, 'yaw');
  ok(p(40).end, 'end');
  ok(t.length < 5000, `size ${t.length}`);
});

test('save: round trip, rubbish, versions', () => {
  const s = new Save();
  s.volatile = true;
  s.reset();
  s.record('M01', 'mission', { value: 64, lower: false, medal: 'gold' });
  s.souvenir('a puck');
  const t = s.text(),
    u = new Save();
  u.volatile = true;
  u.reset();
  ok(u.import(t), 'import');
  ok(u.data.xp === s.data.xp && u.data.rows.M01.medal === 'gold' && u.data.souvenirs[0] === 'a puck', 'same');
  for (const bad of ['', '{}', 'null', '[1]', '{"v":99}', t.slice(0, 40)]) ok(!u.import(bad), 'accepted ' + bad);
  ok(u.data.rows.M01.medal === 'gold', 'rubbish changes nothing');
});

test('every cue of the dossier is used by its script', () => {
  const L = JSON.parse(readFileSync(join(root, 'data/missions/lines.json'), 'utf8')),
    dir = join(root, 'src/game/missions'),
    miss = [];
  for (const f of readdirSync(dir).filter(f => /^m\d\d\.ts$/.test(f))) {
    const src = readFileSync(join(dir, f), 'utf8'),
      id = f.slice(0, 3).toUpperCase();
    for (const c of Object.keys(L[id].lines))
      if (!src.includes(`'${c.replace(/'/g, "\\'")}'`) && !src.includes(`"${c}"`) && !src.includes(`\`${c}\``))
        throw new Error(`${id} never says "${c}"`);
    for (const h of L[id].hud)
      if (!src.includes(h.replace(/'/g, "\\'")) && !src.includes(h)) miss.push(`${id} HUD text "${h}"`);
  }
  if (miss.length) console.log('   note: ' + miss.join(' · '));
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
