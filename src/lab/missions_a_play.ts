/** Plays missions without a picture and says what came of it. The same code runs in Node (tools/test/missions_play.mjs)
 *  and in a page (lab/missions_a.html?sim=1). */
import type { Ctx, Medal } from '../game/api';
import { engageMission, MissionPilot, STYLES } from '../game/autopilot';
import { createMissions, type Missions } from '../game/missions';
import { MissionFail } from '../game/missions/run';
import { createSim, type Sim, type SimLog } from './missions_sim';

export type Style = keyof typeof STYLES;

export interface PlayOptions {
  id: string;
  style?: Style;
  /** folder of the city data */
  city?: string;
  /** game seconds after which it is given up */
  limit?: number;
  /** break down once in every stage, so many seconds after it began, and go on from its checkpoint */
  breakdowns?: number;
  /** every frame; true ends the run */
  each?(s: Sim, M: Missions): boolean | void;
}

export interface Played {
  id: string;
  style: Style;
  done: boolean;
  /** why it failed */
  reason: string;
  medal: Medal | null;
  score: number;
  time: number;
  penalty: number;
  km: number;
  stages: { k: number; t: number; clock: number }[];
  /** retries that did not start as the checkpoint was */
  broken: string[];
  cues: string[];
  log: SimLog[];
  ms: number;
}

export async function play(o: PlayOptions): Promise<Played> {
  const style = o.style ?? 'careful',
    t0 = performance.now(),
    S = await createSim(o.city ?? '/city_test', (ctx: Ctx) => {
      const M = createMissions(ctx);
      ctx.missions = M;
      M.save.volatile = true;
      M.save.reset();
      return [M];
    }),
    { ctx, log } = S,
    M = ctx.missions as Missions,
    def = M.def(o.id);
  if (!def) throw new Error(`no mission ${o.id}`);
  const P: Played = {
    id: o.id,
    style,
    done: false,
    reason: '',
    medal: null,
    score: 0,
    time: 0,
    penalty: 0,
    km: 0,
    stages: [],
    broken: [],
    cues: [],
    log,
    ms: 0,
  };
  let retry = false,
    due = -1,
    asked = -1;
  // the results card: "retry" after a breakdown of ours, "continue" otherwise
  const results = ctx.hud.results.bind(ctx.hud);
  ctx.hud.results = async r => {
    await results(r);
    if (!retry) return 'continue';
    retry = false;
    return 'retry';
  };
  const offs = [
      ctx.bus.on('mission', e => {
        if (e.id !== o.id) return;
        if (e.phase === 'complete') P.done = true;
        if (e.phase === 'fail' && !retry) P.reason = e.reason ?? '';
      }),
    ],
    stop = engageMission(ctx, new MissionPilot(ctx, style)),
    start = M.prepare(def).start;
  ctx.player.teleport([...start.curb], start.yaw);
  void M.start(o.id);
  let last = -1,
    seen: Missions['run'] = null,
    want = '';
  const state = () => {
    const r = M.run!,
      s = r.ses.snap!;
    return JSON.stringify([s.k, +s.t.toFixed(2), +s.penalty.toFixed(2), s.state, s.parts]);
  };
  await S.run((o.limit ?? 900) * 60, () => {
    const r = M.run,
      k = r?.ses.snap?.k ?? -1;
    if (r?.result) {
      P.medal = r.result.medal;
      P.score = r.result.score;
      P.time = r.result.time;
      P.penalty = r.clock.penalty;
    }
    if (r) for (const c of r.ses.heard) if (!P.cues.includes(c)) P.cues.push(c);
    if (r && !r.over && k !== last && k >= 0) {
      last = k;
      P.stages.push({ k, t: +ctx.time.toFixed(1), clock: +(r.clock.t + r.clock.penalty).toFixed(1) });
      if (o.breakdowns !== undefined && asked < k) {
        asked = k;
        due = o.breakdowns;
        want = state();
      }
    }
    if (due >= 0 && r && !r.over && !r.result && r.clock.running && (due -= 1 / 60) < 0) {
      retry = true;
      seen = r;
      r.abort(new MissionFail('fail', 'broken down for a test'));
    }
    // the next run at the same checkpoint: is everything as it was?
    if (seen && r && r !== seen && !r.over && r.ses.snap && want) {
      if (r.ses.snap.k > 0 && state() !== want) P.broken.push(`stage ${k}: ${state()} instead of ${want}`);
      if (r.ses.snap.k > 0 && Math.abs(r.clock.t - r.ses.snap.t) > 3)
        P.broken.push(`stage ${k}: the clock says ${r.clock.t.toFixed(1)}, the checkpoint ${r.ses.snap.t.toFixed(1)}`);
      seen = null;
      want = '';
    }
    return o.each?.(S, M) || (!M.active && ctx.time > 1);
  });
  stop();
  for (const f of offs) f();
  P.km = ctx.player.odometer / 1000;
  P.ms = performance.now() - t0;
  M.dispose();
  return P;
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** one line about a run */
export const line = (p: Played) =>
  `${p.id} ${p.style.padEnd(7)} ${p.done ? 'done  ' : 'FAILED'} ${(p.medal ?? 'none').padEnd(6)} score ${p.score.toFixed(1).padStart(9)}  time ${mmss(p.time)} (penalty ${p.penalty.toFixed(1)})  ${p.km.toFixed(2)} km  stages ${p.stages.map(s => s.clock).join(' / ')}${p.reason ? `  "${p.reason}"` : ''}${p.broken.length ? `  RETRY BROKEN: ${p.broken.join('; ')}` : ''}  [${(p.ms / 1000).toFixed(1)} s]`;

/** what was said and shown, for reading */
export const script = (p: Played, all = false) =>
  p.log
    .filter(l => all || l.kind !== 'sound')
    .map(l => `${l.t.toFixed(1).padStart(6)} ${l.kind.padEnd(9)} ${l.text}`)
    .join('\n');
