/** Weather presets, smooth transitions between them, and the clock. The only place that writes r.env.weather in the
 *  game. */
import type { Ctx, WeatherApi, WeatherName } from './api';
import type { Weather } from '../render/env';
import { lerp, smoothstep } from '../core/math';

type W = Pick<Weather, 'wetness' | 'rain' | 'snow' | 'snowfall' | 'fog' | 'puddles' | 'clouds' | 'overcast'>;
const base: W = { wetness: 0, rain: 0, snow: 0, snowfall: 0, fog: 0.00006, puddles: 0, clouds: 0.22, overcast: 0 };

export const PRESETS: Record<WeatherName, W> = {
  clear: base,
  cloudy: { ...base, clouds: 0.6, overcast: 0.15 },
  overcast: { ...base, clouds: 1, overcast: 1, fog: 0.00015 },
  rain: { ...base, clouds: 1, overcast: 1, rain: 0.8, wetness: 1, puddles: 0.55, fog: 0.0006 },
  wet: { ...base, clouds: 0.5, overcast: 0.1, wetness: 0.85, puddles: 0.45, fog: 0.0001 },
  snow: { ...base, clouds: 1, overcast: 1, snow: 0.8, snowfall: 0.7, wetness: 0.3, fog: 0.0012 },
  fog: { ...base, clouds: 1, overcast: 1, fog: 0.012, wetness: 0.4 },
};

const ORDER: WeatherName[] = ['clear', 'cloudy', 'overcast', 'rain', 'wet', 'fog', 'snow'];
/** ground dries, floods and gathers snow more slowly than the sky changes */
const LAG: Partial<Record<keyof W, number>> = { wetness: 2.2, puddles: 3, snow: 4 };

/** How fast the clock runs against its average, by height of the sun in degrees: dawn and dusk last longest. Averages
 *  to 1 over a day in every season. */
export const sunPace = (el: number) =>
  lerp(el < 0 ? 1.28 : 1.2, 0.48, smoothstep(-8, -4, el) * (1 - smoothstep(10, 14, el)));

export function createWeather(ctx: Ctx): WeatherApi {
  const env = ctx.r.env,
    keys = Object.keys(base) as (keyof W)[];
  let from: W = { ...base },
    to: W = base,
    t = 1,
    T = 1;
  let bolt = 0,
    next = 9;
  const api: WeatherApi = {
    name: 'clear',
    dayRate: 0.5,
    even: false,
    set(name, seconds = 12) {
      api.name = name;
      from = Object.fromEntries(keys.map(k => [k, env.weather[k]])) as unknown as W;
      to = PRESETS[name];
      T = Math.max(0.01, seconds);
      t = 0;
      ctx.bus.emit('weather', { name });
    },
    setHour(h) {
      env.hour = ((h % 24) + 24) % 24;
      ctx.bus.emit('time-of-day', { hour: env.hour });
    },
    update(dt, real) {
      if (ctx.input.pressed('weatherNext')) {
        const n = ORDER[(ORDER.indexOf(api.name) + 1) % ORDER.length];
        api.set(n, 6);
        ctx.hud.toast(n[0].toUpperCase() + n.slice(1), 'Weather');
      }
      if (ctx.input.held('timeForward')) env.hour = (env.hour + dt * 0.9) % 24;
      env.timeScale = (api.dayRate / 60) * (api.even ? 1 : sunPace(env.sunElevation));
      // in the time and weather menu, on the map and in photo mode the city stands still but the sky must still change
      if (t < 4) {
        t = Math.min(4, t + (ctx.mode === 'pause' || ctx.mode === 'photo' || ctx.mode === 'map' ? real : dt) / T);
        for (const k of keys) {
          const u = Math.min(1, t / (LAG[k] ?? 1)),
            e = u * u * (3 - 2 * u);
          (env.weather as any)[k] = from[k] + (to[k] - from[k]) * e;
        }
      }
      // lightning: a few irregular strokes, only in heavy rain
      next -= dt;
      bolt = Math.max(0, bolt - dt * 5);
      if (next <= 0) {
        if (env.weather.rain > 0.6) bolt = 0.4 + Math.random() * 0.6;
        next = 6 + Math.random() * 26;
      }
      env.weather.lightning = bolt * (0.6 + 0.4 * Math.sin(ctx.time * 90));
    },
  } as WeatherApi;
  return api;
}
