import { DEG, clamp, smoothstep, type Vec3 } from '../core/math';
import { cityShare, litShares } from './hours';

/** Time of day, sun/moon and weather. One instance lives on the renderer (`r.env`); the game mutates it, every module
 *  reads it. Radiance unit 1.0 = 100 cd/m2, illuminance unit 1.0 = 100 lux. */
const LAT = 43.6524 * DEG,
  LON = -79.3816,
  GRID = 16.45 * DEG,
  CG = Math.cos(GRID),
  SG = Math.sin(GRID);

/** east/north/up (true) -> world axes (grid-aligned) */
export const enuToWorld = (e: number, n: number, u: number): Vec3 => [e * CG + n * SG, u, -(-e * SG + n * CG)];

export function sunPosition(hour: number, doy: number): Vec3 {
  const B = (2 * Math.PI * (doy - 81)) / 364,
    eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
  const dst = doy >= 67 && doy < 305 ? 1 : 0,
    solar = hour - dst + (4 * (LON + 75) + eot) / 60,
    H = (solar - 12) * 15 * DEG;
  const dec = 23.44 * DEG * Math.sin((2 * Math.PI * (284 + doy)) / 365);
  const u = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H),
    e = -Math.cos(dec) * Math.sin(H),
    n = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(H);
  return enuToWorld(e, n, u);
}

export interface Weather {
  /** 0 dry .. 1 soaked surfaces */
  wetness: number;
  /** 0..1 falling rain */
  rain: number;
  /** 0..1 snow on the ground */
  snow: number;
  /** 0..1 falling snow */
  snowfall: number;
  /** extra ground fog density, 1/m */
  fog: number;
  /** 0..1 standing water level */
  puddles: number;
  /** cloud cover 0..1 */
  clouds: number;
  /** 0 clear .. 1 solid overcast */
  overcast: number;
  /** 0..1 this frame's lightning flash */
  lightning: number;
}

export class Env {
  /** local clock time 0..24 and day of year; timeScale = game hours per real second */
  hour = 17.2;
  doy = 200;
  timeScale = 0;
  seconds = 0;

  weather: Weather = {
    wetness: 0,
    rain: 0,
    snow: 0,
    snowfall: 0,
    fog: 0,
    puddles: 0,
    clouds: 0.3,
    overcast: 0,
    lightning: 0,
  };

  wind = { dir: [0.83, 0.55] as [number, number], speed: 3, gust: 0 };
  // derived every frame in update()
  sunDir: Vec3 = [0, 1, 0];
  moonDir: Vec3 = [0, 1, 0];
  moonPhase = 0.82;
  night = 0;
  /** 0..1 drivers for artificial light; override with `auto = false` */
  streetLights = 0;
  litWindows = 0;
  neon = 0;
  auto = true;
  /** share of lit rooms, shops and signs by use, see hours.ts */
  readonly lit = new Float32Array(16);
  // photometry: written by the sky module; analytic fallback here so the engine runs without it
  sunE: Vec3 = [0, 0, 0];
  moonE: Vec3 = [0, 0, 0];
  skyAvg: Vec3 = [0, 0, 0];
  /** shadow-casting light this frame */
  lightDir: Vec3 = [0, 1, 0];
  lightE: Vec3 = [0, 0, 0];
  lightIsSun = true;

  get sunElevation() {
    return Math.asin(clamp(this.sunDir[1], -1, 1)) / DEG;
  }

  update(dt: number) {
    this.seconds += dt;
    this.hour += dt * this.timeScale;
    while (this.hour >= 24) {
      this.hour -= 24;
      this.doy = (this.doy % 365) + 1;
    }
    this.sunDir = sunPosition(this.hour, this.doy);
    const lag = this.moonPhase * 12;
    let mh = this.hour - lag;
    if (mh < 0) mh += 24;
    this.moonDir = sunPosition(mh, ((this.doy + 182) % 365) + 1);
    const el = this.sunElevation;
    this.night = 1 - smoothstep(-9, 1.5, el);
    const dark = Math.max(1 - smoothstep(-3, 5, el), this.weather.overcast * 0.35 * (1 - smoothstep(12, 30, el)));
    litShares(this.hour, this.doy, dark, this.lit);
    if (this.auto) {
      this.streetLights = smoothstep(0.35, 0.7, dark);
      this.neon = 0.35 + 0.65 * dark;
      this.litWindows = (0.12 + 0.88 * dark) * clamp(cityShare(this.lit) / 0.41, 0, 1) * 0.85;
    }
    // fallback photometry (sky module overwrites)
    const s = Math.max(0, this.sunDir[1]),
      am = 1 / (s + 0.15 * Math.pow(Math.max(0.1, 3.885 + el), -1.253)),
      f = smoothstep(-0.8, 1.2, el) * (1 - 0.93 * this.weather.overcast);
    this.sunE = [1250 * Math.exp(-0.1 * am) * f, 1180 * Math.exp(-0.16 * am) * f, 1080 * Math.exp(-0.29 * am) * f];
    const day = smoothstep(-10, 20, el),
      g = 48 * day * day + 2.2 * smoothstep(-14, 2, el);
    this.skyAvg = [g * 0.72 + 0.0022, g * 0.95 + 0.003, g * 1.35 + 0.005];
    const m = Math.max(0, this.moonDir[1]);
    this.moonE = [0.0021 * m, 0.0023 * m, 0.0027 * m];
  }

  /** choose sun or moon after photometry is final */
  pickLight() {
    this.lightIsSun = this.sunDir[1] > -0.02 || this.sunE[1] > this.moonE[1];
    this.lightDir = this.lightIsSun ? this.sunDir : this.moonDir;
    this.lightE = this.lightIsSun ? this.sunE : this.moonE;
    if (this.lightDir[1] < 0.02) {
      const k = 0.02,
        h = Math.hypot(this.lightDir[0], this.lightDir[2]) || 1,
        c = Math.sqrt(1 - k * k) / h;
      this.lightDir = [this.lightDir[0] * c, k, this.lightDir[2] * c];
    }
  }
}
