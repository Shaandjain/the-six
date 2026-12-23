/** Traffic lights run on `ctx.time` alone: no state, so every module sees the same colour in the same frame. */
import type { Signal } from '../game/api';

/** seconds into the cycle */
const phase = (s: Signal, time: number) => {
  const t = (time - s.offset) % s.cycle;
  return t < 0 ? t + s.cycle : t;
};

/** 0 red, 1 yellow (walk groups: flashing hand), 2 green */
export function signalState(all: Signal[], signal: number, group: number, time: number): 0 | 1 | 2 {
  const s = all[signal],
    g = s?.groups[group];
  if (!g) return 2;
  const t = phase(s, time),
    a = g.green[0],
    b = g.green[1],
    on = t - a < 0 ? t - a + s.cycle : t - a,
    len = b >= a ? b - a : b - a + s.cycle;
  return on < len ? 2 : on < len + g.yellow ? 1 : 0;
}

/** Seconds until the group turns red (green and yellow left), 0 while it is red. For countdown heads. */
export function signalLeft(all: Signal[], signal: number, group: number, time: number): number {
  const s = all[signal],
    g = s?.groups[group];
  if (!g) return 0;
  const t = phase(s, time) - g.green[0],
    on = t < 0 ? t + s.cycle : t,
    len = g.green[1] >= g.green[0] ? g.green[1] - g.green[0] : g.green[1] - g.green[0] + s.cycle;
  return Math.max(0, len + g.yellow - on);
}
