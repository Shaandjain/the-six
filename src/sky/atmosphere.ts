/** The clear sky on the CPU: same medium, wavelengths and maths as src/shaders/sky/atmosphere.wgsl, so exposure and GI
 *  agree with the picture. Four wavelengths (450, 520, 580, 640 nm) and one matrix reproduce a 41-wavelength model to
 *  0.6 % rms; a sky computed directly in RGB is off by 16 % or more and gets twilight wrong. Constants and table come
 *  from reference.py. */
import { clamp, DEG, lerp, smoothstep, type Vec3 } from '../core/math';

export type V4 = [number, number, number, number];
/** daylight white balance: sun plus sky at noon in clear air comes out neutral, as in any photo taken outdoors. Without
 *  it clouds and overcast skies are beige */
export const WHITE: Vec3 = [0.915, 1, 1.055];

/** Cameras show the colours of the sky (not of the sun) stronger than they are, its blue most of all once street lamps
 *  set the white balance. How far red and blue are pushed away from grey, matched to photos of Toronto
 *  (docs/research/streetscape.md, 8.1): on the blue side of the sky, on its warm side */
export const vividness = (sunElev: number): V4 => {
  const k = smoothstep(4, -7, sunElev);
  return [lerp(1.3, 1.9, k), lerp(1.17, 1.52, k), 1.22, 1.15];
};

const vivid = (c: Vec3, v: V4): Vec3 => {
  const g = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    r = c[0] - g,
    b = c[2] - g;
  return [Math.max(0, g + r * (r < 0 ? v[0] : v[2])), c[1], Math.max(0, g + b * (b > 0 ? v[1] : v[3]))];
};

/** spectral transmittance (sun) or radiance per unit irradiance (sky) -> linear Rec.709 in scene units; the solar
 *  spectrum is folded in */
export const TO_RGB = [
  [96.9, -788.06, 1375.08, 774.42],
  [-100.12, 897.24, 579.31, -74.36],
  [1335.7, -14.28, -53.13, -16.78],
].map((r, i) => r.map(x => x * WHITE[i])) as V4[];

/** sunlight above the air */
export const SUN0 = TO_RGB.map(r => r[0] + r[1] + r[2] + r[3]) as Vec3;

const BETA_R: V4 = [3.0254e-5, 1.6968e-5, 1.0963e-5, 7.3947e-6],
  BETA_O: V4 = [1.1172e-7, 1.0722e-6, 2.5996e-6, 1.6844e-6],
  HAZE_L: V4 = [1.29806, 1.07564, 0.93329, 0.82118];

export const RG = 6371e3,
  RT = 6471e3,
  HR = 8000,
  HM = 700,
  SSA = 0.94,
  SEA = 75; /* world y = 0 is 75 m above sea level */

export interface Air {
  r: V4;
  ms: V4;
  me: V4;
  o: V4;
  aod: number;
}

export const air = (aod: number): Air => {
  const me = HAZE_L.map(k => (k * aod) / HM) as V4;
  return { r: BETA_R, me, ms: me.map(x => x * SSA) as V4, o: BETA_O, aod };
};

export const toRgb = (v: V4): Vec3 =>
  TO_RGB.map(r => Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2] + r[3] * v[3])) as Vec3;

/** share of the solar disc above the horizon seen from altitude h */
export const discAbove = (h: number, mu: number) =>
  smoothstep(-0.00467, 0.00467, mu + Math.sqrt(Math.max(0, 1 - (RG / (RG + h)) ** 2)));

/** spectral transmittance from altitude h (m above sea level) to space along zenith cosine mu, planet shadow
 *  included */
export function transmittance(a: Air, h: number, mu: number): V4 {
  const vis = discAbove(h, mu);
  if (vis <= 0) return [0, 0, 0, 0];
  const r0 = RG + h,
    b = r0 * mu,
    d = -b + Math.sqrt(b * b - r0 * r0 + RT * RT),
    N = 48;
  let R = 0,
    M = 0,
    O = 0;
  for (let k = 0; k < N; k++) {
    const u = (k + 0.5) / N,
      t = d * u * u,
      dt = (2 * d * u) / N,
      y = Math.max(0, Math.sqrt(r0 * r0 + t * t + 2 * b * t) - RG);
    R += Math.exp(-y / HR) * dt;
    M += Math.exp(-y / HM) * dt;
    O += Math.max(0, 1 - Math.abs(y - 25e3) / 15e3) * dt;
  }
  return a.r.map((_, i) => vis * Math.exp(-(a.r[i] * R + a.me[i] * M + a.o[i] * O))) as V4;
}

// mean radiance of the clear upper hemisphere seen from the street (scene units, rgb triples), by sun elevation and
// haze optical depth
const ELEV = [-18, -15, -12, -10, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 8, 11, 15, 20, 27, 36, 48, 60, 72],
  AOD = [0.03, 0.08, 0.18, 0.36];

const TABLE = [
  [
    8.8e-8, 1.47e-7, 3.46e-7, 0.00000309, 0.00000255, 0.00000311, 0.0000928, 0.0000797, 0.0000798, 0.000661, 0.000626,
    0.000677, 0.00422, 0.00441, 0.00525, 0.0112, 0.0131, 0.0192, 0.0289, 0.0335, 0.0484, 0.08, 0.0951, 0.149, 0.213,
    0.238, 0.357, 0.557, 0.588, 0.835, 1.27, 1.29, 1.68, 2.54, 2.52, 3, 4.71, 4.45, 4.87, 7.63, 7.18, 7.34, 10.5, 10.4,
    10.3, 13.2, 13.7, 13.7, 15.6, 16.8, 17.3, 19.5, 22.5, 24.6, 22.5, 27, 31.4, 25.7, 32, 39.9, 28.4, 36.4, 48.5, 30.3,
    39.8, 56.1, 31.5, 42.4, 63, 32.2, 44.2, 68.6, 32.5, 45.4, 73.1, 32.6, 46, 75.8, 32.7, 46.4, 77.4,
  ],
  [
    6.66e-8, 1.25e-7, 3.06e-7, 0.00000198, 0.00000177, 0.00000274, 0.0000628, 0.0000589, 0.000072, 0.000469, 0.000486,
    0.000614, 0.00315, 0.00357, 0.00472, 0.00899, 0.0116, 0.0185, 0.0234, 0.0296, 0.0459, 0.0687, 0.0884, 0.146, 0.186,
    0.222, 0.348, 0.499, 0.557, 0.82, 1.15, 1.23, 1.65, 2.27, 2.38, 2.94, 4.14, 4.15, 4.77, 7.26, 6.73, 7.14, 11.2,
    10.1, 9.98, 15.2, 13.9, 13.3, 18.9, 18, 17, 25.5, 25.6, 25.1, 30.7, 32.1, 33.1, 36.3, 39.7, 43.9, 41, 46.6, 55.1,
    44, 51.7, 65.2, 45.7, 55.4, 74.4, 46.2, 57.5, 81.3, 46.1, 58.7, 86.6, 45.9, 59.2, 89.7, 46, 59.7, 91.6,
  ],
  [
    4.23e-8, 9.66e-8, 2.51e-7, 8.95e-7, 0.0000011, 0.0000023, 0.0000341, 0.0000405, 0.0000625, 0.00028, 0.000353,
    0.000534, 0.00205, 0.00269, 0.00399, 0.00673, 0.01, 0.0173, 0.0176, 0.0251, 0.0418, 0.0571, 0.0806, 0.14, 0.156,
    0.201, 0.33, 0.436, 0.516, 0.787, 1.01, 1.14, 1.58, 1.96, 2.18, 2.81, 3.48, 3.76, 4.56, 5.99, 5.98, 6.8, 9.69, 8.93,
    9.4, 14.3, 12.6, 12.4, 19.3, 16.9, 15.9, 29, 26.2, 24, 37.6, 35.2, 32.9, 47.7, 46.8, 46, 56.9, 58.3, 61.3, 63.6,
    67.7, 76.1, 68, 75, 90.1, 69.7, 79.4, 101, 70.1, 81.9, 109, 70, 83, 114, 70.2, 83.9, 117,
  ],
  [
    2.34e-8, 6.98e-8, 1.86e-7, 3.39e-7, 7.42e-7, 0.00000181, 0.0000191, 0.0000298, 0.0000512, 0.000171, 0.000264,
    0.000442, 0.00133, 0.00197, 0.00316, 0.00524, 0.00859, 0.0157, 0.0135, 0.0209, 0.0365, 0.0485, 0.0727, 0.13, 0.132,
    0.179, 0.302, 0.38, 0.468, 0.73, 0.874, 1.03, 1.46, 1.68, 1.95, 2.59, 2.91, 3.33, 4.19, 4.86, 5.22, 6.23, 7.63,
    7.61, 8.56, 11.3, 10.6, 11.2, 15.8, 14.1, 14.1, 26.5, 22.9, 21.1, 37.7, 32.8, 29.4, 53, 47.6, 43.2, 69.2, 64.9,
    61.8, 83.2, 81.4, 82.3, 94.5, 96.5, 104, 102, 107, 123, 105, 115, 139, 107, 118, 147, 108, 121, 153,
  ],
].map(r => r.map(Math.log));

export function clearSkyMean(elevDeg: number, aod: number, v: V4): Vec3 {
  if (elevDeg < ELEV[0]) return [0, 0, 0];
  const e = clamp(elevDeg, ELEV[0], 71.99),
    i = ELEV.findIndex((_, k) => e < ELEV[k + 1]),
    f = (e - ELEV[i]) / (ELEV[i + 1] - ELEV[i]);
  const q = clamp(aod, AOD[0], AOD[3] - 1e-4),
    j = q < AOD[1] ? 0 : q < AOD[2] ? 1 : 2,
    g = (q - AOD[j]) / (AOD[j + 1] - AOD[j]),
    at = (k: number, c: number) => lerp(TABLE[k][i * 3 + c], TABLE[k][i * 3 + 3 + c], f);
  return vivid(WHITE.map((w, c) => w * Math.exp(lerp(at(j, c), at(j + 1, c), g))) as Vec3, v);
}

/** Toronto's air on a fine day: humid haze from June to August, clean northern air for the rest of the year, spring and
 *  autumn included. Optical depth at 550 nm. With HM and the thin mist of the weather presets it dims a street view by
 *  0.13 per km in January and 0.25 in July (docs/research/streetscape.md, 8.1). */
export const seasonalHaze = (doy: number) =>
  0.042 + 0.083 * Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * (doy - 205)) / 365), 2.4);

/** illuminance of the moon relative to the sun above the atmosphere; k = 0 new .. 1 full (Allen's phase law) */
export function moonRatio(k: number) {
  const p = (1 - clamp(k)) * 180;
  return (0.267 / 133000) * Math.pow(10, -0.4 * (0.026 * p + 4e-9 * p ** 4));
}

export const elevOf = (d: Vec3) => Math.asin(clamp(d[1], -1, 1)) / DEG;
