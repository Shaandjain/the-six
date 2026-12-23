#!/usr/bin/env node
/** Drives missions by script, without a picture: node tools/test/missions_play.mjs [M01 R03 races trials
 *  ...|all] [--style careful,quick,fast] [--city /city] [--talk] [--limit 1500] Without --city in the test
 *  city, which is too small for M07 and M14. One line per run: time,
 *  medal, result, penalties. --talk prints the whole log. Exit code 1 when something cannot be finished. */
import { open } from './missions_env.mjs';

const a = process.argv.slice(2),
  opt = {},
  ids = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[i + 1] === undefined || a[i + 1].startsWith('--') ? '1' : a[++i];
  else ids.push(a[i]);

const env = await open(),
  { createSim } = await env.load('/src/lab/missions_sim.ts'),
  { createMissions } = await env.load('/src/game/missions/index.ts'),
  P = await env.load('/src/game/autopilot.ts');

let bad = false;

const base = opt.city ?? '/city_test',
  styles = opt.style?.split(',') ?? ['careful', 'fast'],
  first = (await createSim(base, ctx => [(ctx.missions = createMissions(ctx))])).ctx.missions,
  story = first.list.map(d => d.id),
  kinds = k => first.extra.filter(d => `${d.kind}s` === k).map(d => d.id);

const want = !ids.length ? story : ids.flatMap(id => (id === 'all' ? story : kinds(id).length ? kinds(id) : [id]));

for (const id of want)
  for (const style of styles) {
    const t0 = performance.now(),
      S = await createSim(base, ctx => {
        const M = createMissions(ctx);
        ctx.missions = M;
        M.save.volatile = true;
        M.save.reset();
        return [M];
      }),
      M = S.ctx.missions,
      pilot = new P.MissionPilot(S.ctx, style),
      def = M.def(id);
    P.engageMission(S.ctx, pilot);
    if (!def) {
      console.log(`${id}: no such mission`);
      bad = true;
      continue;
    }
    const { start: at } = M.prepare(def);
    if (M.lacks(def)) {
      console.log(`${id} ${style.padEnd(7)} left out: this map does not have its streets`);
      continue;
    }
    S.ctx.player.teleport([...at.curb], at.yaw);
    void M.start(id);
    let last = null;
    const n = await S.run((opt.limit ?? 1500) * 60, () => {
        if (M.run?.result) last = M.run.result;
        return !M.active && S.ctx.time > 1;
      }),
      rows = S.log.filter(l => l.kind === 'results').map(l => l.text),
      won = S.log.some(l => l.text.startsWith(`mission ${id} complete`));
    if (!won) bad = true;
    if (opt.talk)
      for (const l of S.log)
        if (l.kind !== 'sound') console.log(`  ${l.t.toFixed(1).padStart(6)} ${l.kind.padEnd(9)} ${l.text}`);
    console.log(
      `${id} ${style.padEnd(7)} ${won ? 'done  ' : 'FAILED'} ${(rows.at(-1) ?? 'no result after ' + (n / 60).toFixed(0) + ' s').slice(0, 260)}   [${(S.ctx.player.odometer / 1000).toFixed(2)} km, ${((performance.now() - t0) / 1000).toFixed(1)} s of computing]`,
    );
  }

await env.close();
process.exit(bad ? 1 : 0);
