/** Sound of the game. `createAudio(ctx)` returns the AudioApi: engine, tyres, air, city, radio and interface, all
 *  synthesised (docs/modules/audio.md). */
import type { AudioApi, Ctx } from '../game/api';
import type { Vec3 } from '../core/math';
import { Director } from './director';
import { Host } from './host';
import { Radio } from './radio/index';

/** `horn`: which one the key sounds. 'horn', or 'horn-chime' and 'horn-arena', which no mission hands out yet */
export interface Audio extends AudioApi {
  host: Host;
  director: Director;
  radio: Radio;
  horn: string;
}

const HORN = 'six.horn';

export function createAudio(ctx: Ctx): Audio {
  const host: Host = new Host(() => {
      radio.attach();
      director.wake();
    }),
    director = new Director(ctx, m => host.send(m)),
    radio: Radio = new Radio(ctx, host, director),
    { src } = director;
  let id = 0,
    awake = false;
  const off: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => {
    addEventListener(k, f, { passive: true });
    off.push(() => removeEventListener(k, f));
  };
  const wake = () => {
    if (!awake) {
      awake = true;
      void api.resume();
    }
  };
  on('pointerdown', wake);
  on('keydown', wake);
  on('touchend', wake);
  const vis = () => {
    if (!awake) return;
    if (document.hidden) void host.sleep();
    else void host.resume();
  };
  document.addEventListener('visibilitychange', vis);
  off.push(() => document.removeEventListener('visibilitychange', vis));
  try {
    director.hooter = localStorage.getItem(HORN) ?? 'horn';
  } catch {
    /* private mode */
  }
  const api: Audio = {
    name: 'audio',
    host,
    director,
    radio,
    get horn() {
      return director.hooter;
    },
    set horn(id) {
      director.hooter = id;
      try {
        localStorage.setItem(HORN, id);
      } catch {
        /* private mode */
      }
    },
    init() {
      void host.load();
    },
    async resume() {
      await host.resume();
    },
    play(s, o = {}) {
      if (host.running) director.play(s, o.pos ?? null, { gain: o.gain, rate: o.rate });
    },
    loop(s, o = {}) {
      const key = 'api' + id++,
        q: { pos: Vec3 | null; gain: number; rate: number } = { pos: o.pos ?? null, gain: o.gain ?? 1, rate: 1 },
        put = () => src.keep(key, s, q.pos, { gain: q.gain, rate: q.rate, ttl: Infinity });
      put();
      return {
        set(n) {
          if (n.pos) q.pos = [...n.pos];
          if (n.gain !== undefined) q.gain = n.gain;
          if (n.rate !== undefined) q.rate = n.rate;
          put();
        },
        stop() {
          src.drop(key);
        },
      };
    },
    duck(seconds, amount) {
      director.duck(seconds, amount);
    },
    nextStation() {
      return radio.next();
    },
    get station() {
      return radio.station;
    },
    set station(_s) {
      /* read only */
    },
    update(dt, real) {
      if (!host.running) return;
      radio.update(dt, real);
      director.update(dt, real);
    },
    dispose() {
      for (const f of off) f();
      radio.dispose();
      host.close();
    },
  };
  return api;
}
