/** Rules that several missions share. Every part is a function that takes the run `m`, shows itself on the HUD, tells
 *  the script what happened through m.signal() (so cues can wait for it with { on: 'slosh' }) and is saved with the
 *  checkpoints. Made inside a stage it ends with the stage. */
import type { InputApi, MissionRun } from '../api';
import { carG, clamp, damp } from './run_math';

// ---------------------------------------------------------------- comfort: how hard the car throws its passengers
// around
export interface Comfort {
  /** felt now, in g */
  g: number;
  /** how often the limit was passed */
  count: number;
}

/** Signals `event` when the felt acceleration stays above `limit` g for `hold` seconds. Low-pass 0.15 s, so a manhole
 *  cover is not an event. */
export function comfort(
  m: MissionRun,
  o: {
    limit: number;
    hold?: number;
    event: string;
    /** silence after an event, s */
    rest?: number;
    /** meter on the HUD */
    label?: string | (() => string);
  },
): Comfort {
  const c: Comfort & { over: number; rest: number } = { g: 0, count: 0, over: 0, rest: 0 },
    hold = o.hold ?? 0.2;
  m.advice.g = Math.min(m.advice.g ?? 9, o.limit);
  m.use({
    update(dt) {
      const a = carG(m.ctx.player),
        v = Math.abs(m.ctx.player.speed);
      c.g = damp(c.g, v < 0.2 ? 0 : Math.min(2, Math.hypot(a.along, a.right)), 1 / 0.15, dt);
      c.rest -= dt;
      if (c.g > o.limit && c.rest <= 0) {
        if ((c.over += dt) >= hold) {
          c.count++;
          c.over = 0;
          c.rest = o.rest ?? 0.8;
          m.signal(o.event, { g: c.g });
        }
      } else c.over = 0;
    },
    save: () => c.count,
    load: s => {
      c.count = s;
    },
    dispose() {
      m.advice.g = undefined;
    },
  });
  if (o.label) {
    const l = o.label,
      id = 'comfort',
      H = m.ctx.hud;
    m.onUpdate(() => H.meter(id, typeof l === 'string' ? l : l(), clamp(c.g / o.limit), c.g > o.limit * 0.85));
    m.cleanup(() => H.meter(id, null));
  }
  careful(m, o.limit * 0.85);
  return c;
}

/** A key is a pedal on the floor, and in this car that alone is 0.9 g. While something must not spill, the throttle key
 *  goes only as deep as `g` allows; brake and wheel stay the driver's own. */
function careful(m: MissionRun, g: number) {
  const { ctx } = m,
    M = ctx.missions as unknown as { wheel: ((I: InputApi, again: boolean) => void) | null };
  let foot = 0.3,
    at = ctx.time;
  const hand = (I: InputApi) => {
    const dt = clamp(ctx.time - at, 0, 0.05),
      a = carG(ctx.player);
    at = ctx.time;
    if (I.device !== 'keyboard') return;
    foot =
      I.throttle < 0.02
        ? 0.3
        : clamp(foot + (Math.sqrt(Math.max(0, g * g - a.right * a.right)) - a.along) * 2.5 * dt, 0.05, 1);
    I.throttle = Math.min(I.throttle, foot);
  };
  M.wheel = hand;
  m.cleanup(() => {
    if (M.wheel === hand) M.wheel = null;
  });
}

// ---------------------------------------------------------------- the coffee: a thermometer for a timer
export interface Tray {
  /** °C */
  temp: number;
  /** 0..1 */
  full: number;
  spills: number;
}

/** Newton's cooling, and a tray that slops over. The clock on the HUD shows degrees. Signals 'slosh'. */
export function coffee(
  m: MissionRun,
  o: {
    start: number;
    air: number;
    /** seconds */
    tau: number;
    limit: number;
    hold: number;
    spill: { full: number; temp: number };
    failBelow: number;
    failFull: number;
  },
): Tray {
  const t: Tray = { temp: o.start, full: 1, spills: 0 },
    tau = o.tau * m.pace;
  m.use({
    update(dt) {
      if (!m.clock.running) return;
      t.temp += (o.air - t.temp) * (1 - Math.exp(-dt / tau));
      if (t.temp < o.failBelow) m.fail('Too cold to call it coffee');
      if (t.full < o.failFull) m.fail('Most of it is on the carpet');
    },
    save: () => ({ ...t }),
    load: s => {
      Object.assign(t, s);
    },
  });
  comfort(m, {
    limit: o.limit,
    hold: o.hold,
    event: 'slosh',
    rest: 1,
    label: () => `Tray ${Math.round(t.full * 100)} %`,
  });
  m.on({ on: 'slosh', nth: 0, when: () => m.clock.running }, () => {
    t.full -= o.spill.full;
    t.temp -= o.spill.temp;
    t.spills++;
    m.ctx.audio.play('splash', { gain: 0.7 });
  });
  m.on({ on: 'penalty', nth: 0 }, e => {
    t.temp += (o.air - t.temp) * (1 - Math.exp(-e.seconds / tau));
  }); // ten seconds are ten seconds
  m.clock.show = () => `${t.temp.toFixed(1)} °C`;
  return t;
}

// ---------------------------------------------------------------- a value that lives off the way you drive
export interface Gauge {
  value: number;
}

/** A bar that fills and drains with the driving: calm of a raccoon, straps on a sofa, feathers in the wind. `rate` says
 *  how fast it changes per second at a speed in km/h. Below `lo` / above `hi` km/h for half a second it signals 'under'
 *  / 'over', again after `rest` seconds. At zero the mission fails with `failText`, unless that is left out. */
export function gauge(
  m: MissionRun,
  o: {
    label: string;
    start: number;
    max?: number;
    rate(kmh: number): number;
    lo?: number;
    hi?: number;
    warn?: number;
    failText?: string;
    rest?: number;
  },
): Gauge {
  const max = o.max ?? 100,
    G: Gauge = { value: o.start };
  let out = 0,
    rest = 0;
  if (o.hi) m.advice.cap = (o.hi - 3) / 3.6;
  m.use({
    update(dt) {
      if (!m.clock.running) return;
      const v = Math.abs(m.ctx.player.speed) * 3.6;
      G.value = clamp(G.value + o.rate(v) * dt, 0, max);
      rest -= dt;
      const side = o.hi !== undefined && v > o.hi ? 1 : o.lo !== undefined && v < o.lo ? -1 : 0;
      out = side && Math.sign(out) !== -side ? out + side * dt : 0;
      if (Math.abs(out) > 0.5 && rest <= 0) {
        rest = o.rest ?? 14;
        m.signal(out > 0 ? 'over' : 'under', { kmh: v });
      }
      if (G.value <= 0 && o.failText) m.fail(o.failText);
    },
    save: () => G.value,
    load: s => {
      G.value = s;
      out = 0;
      rest = 2;
    },
    dispose() {
      m.advice.cap = undefined;
    },
  });
  m.meter(o.label, () => G.value, { max, warn: o.warn ?? max * 0.35, failAt: -1 });
  return G;
}

/** An asking price that runs down while the clock runs. The clock on the HUD shows dollars, m.score follows. */
export function price(
  m: MissionRun,
  o: { start: number; /** dollars a second */ perSecond: number; failBelow: number; failText: string },
): { value: number } {
  const P = { value: o.start };
  m.clock.show = () => `$${Math.round(P.value).toLocaleString('en-CA')}`;
  m.use({
    update(dt) {
      if (!m.clock.running) return;
      P.value -= (o.perSecond / m.pace) * dt;
      m.score = P.value;
      if (P.value < o.failBelow) m.fail(o.failText);
    },
    save: () => P.value,
    load: s => {
      P.value = m.score = s;
    },
  });
  m.on({ on: 'penalty', nth: 0 }, e => {
    P.value -= (o.perSecond / m.pace) * e.seconds;
  });
  return P;
}
