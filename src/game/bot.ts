/** Automated playtest, loaded only with ?bot=x,z;x,z;... (tools/play.mjs). Drives the route, records every frame, looks
 *  for things that must never happen. */
import type { Ctx } from './api';
import { Autopilot, engage } from './autopilot';
import { blame } from '../core/blame';
import type { Vec3 } from '../core/math';

export interface BotLog {
  t: number[];
  real: number[];
  /** main-thread ms of the frame before */
  cpu: number[];
  pos: Vec3[];
  speed: number[];
  gpu: number[];
  events: { t: number; kind: string; pos: number[]; note: string }[];
  km: number;
  done: boolean;
  leg: number;
}

export function startBot(ctx: Ctx, spec: string, cap: number) {
  const goals = spec
      .split(';')
      .map(s => s.split(',').map(Number))
      .filter(a => a.length >= 2),
    log: BotLog = { t: [], real: [], cpu: [], pos: [], speed: [], gpu: [], events: [], km: 0, done: false, leg: 0 },
    pilot = new Autopilot(ctx),
    W = window as any;
  W.__bot = log;
  blame.on = true;
  engage(ctx, pilot);
  let last: Vec3 = [...ctx.player.pos],
    fall = 0,
    still = 0,
    far = 0,
    clock = 0,
    busy = 0,
    t0 = 0;
  /** tools/play.mjs sets this while it takes a picture, which stops the page for a moment */
  const posing = () => performance.now() < (W.__posing ?? 0);
  const ev = (kind: string, note: string) => {
    if (log.events.length < 400)
      log.events.push({ t: +clock.toFixed(2), kind, pos: ctx.player.pos.map(v => +v.toFixed(1)), note });
  };
  ctx.bus.on('collision', e => {
    if (e.impulse > 400 || e.speed > 2) ev('collision', `${e.other} ${e.speed.toFixed(1)} m/s`);
  });
  const leg = () => {
    if (log.leg >= goals.length) {
      log.done = true;
      return;
    }
    const [x, z, v] = goals[log.leg],
      g = ctx.city.ground(x, z);
    if (!pilot.to([x, g.y, z], { cap: v ?? cap, lateral: 7, braking: 7 })) {
      ev('no-route', `${x},${z}`);
      log.leg++;
      leg();
    }
  };
  // A message posted when a frame begins arrives when its work is over. A late frame whose work was short is the fault
  // of the machine or the GPU, not of the main thread.
  const tick = new MessageChannel();
  tick.port1.onmessage = () => {
    busy = performance.now() - t0;
  };
  try {
    new PerformanceObserver(l => {
      for (const e of l.getEntries() as any[])
        if (clock > 2 && !posing())
          ev(
            'long-frame',
            `${e.duration.toFixed(0)} ms: ${
              e.scripts
                .map(
                  (s: any) =>
                    `${s.sourceFunctionName || s.invoker} (${String(s.sourceURL).split('/').pop()!.split('?')[0]}) ${s.duration.toFixed(0)} ms`,
                )
                .slice(0, 3)
                .join(', ') || 'no script of ours'
            }`,
          );
    }).observe({ type: 'long-animation-frame' });
  } catch {
    /* only Chrome has it */
  }
  const orig = ctx.input.update!;
  ctx.input.update = (dt, real) => {
    t0 = performance.now();
    tick.port2.postMessage(0);
    orig(dt, real);
    if (dt <= 0 || log.done) return;
    clock += dt;
    const p = ctx.player,
      g = ctx.city.ground(p.pos[0], p.pos[2], p.pos[1]);
    if (!log.t.length) leg();
    log.t.push(+clock.toFixed(3));
    log.real.push(+(real * 1000).toFixed(2));
    log.cpu.push(+busy.toFixed(2));
    log.pos.push(p.pos.map(v => +v.toFixed(2)) as Vec3);
    log.speed.push(+p.speed.toFixed(2));
    log.gpu.push(+ctx.r.prof.span.toFixed(2));
    log.km += Math.hypot(p.pos[0] - last[0], p.pos[2] - last[2]) / 1000;
    last = [...p.pos];
    if (!p.pos.every(Number.isFinite)) {
      ev('nan', 'player position is not a number');
      log.done = true;
      return;
    }
    if (p.pos[1] < g.y - 0.8) {
      fall += dt;
      if (fall > 0.4) {
        ev('fell-through', `y ${p.pos[1].toFixed(2)} ground ${g.y.toFixed(2)}`);
        fall = -5;
        p.reset();
      }
    } else fall = Math.max(0, fall - dt);
    if (Math.abs(p.speed) < 0.4 && !pilot.done && pilot.throttle > 0.2) {
      still += dt;
      if (still > 6) {
        ev('stuck', `error ${pilot.error.toFixed(1)} m`);
        still = 0;
        p.reset();
        leg();
      }
    } else still = 0;
    if (Math.abs(pilot.error) > 9) {
      far += dt;
      if (far > 4) {
        ev('off-route', `${pilot.error.toFixed(1)} m`);
        far = 0;
        leg();
      }
    } else far = 0;
    if ((real > 0.034 || busy > 14) && clock > 2 && !posing())
      ev(
        'hitch',
        `${(real * 1000).toFixed(0)} ms, main thread ${busy.toFixed(1)}${busy > 6 ? ` (${blame.top()})` : ''}`,
      );
    if (pilot.done) {
      log.leg++;
      leg();
    }
  };
}
