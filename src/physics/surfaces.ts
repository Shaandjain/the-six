/** What the tyres roll on. One row per SurfaceTag plus ice, which is a weather state and not a material. */
import type { SURFACE_TAGS, SurfaceTag } from '../materials/table';
import { clamp, lerp } from '../core/math';

/** Same order as SURFACE_TAGS. Repeated here because table.ts pulls in the shader loader, which the headless tests
 *  cannot run; the compiler checks that both lists agree. */
export const TAGS = [
  'asphalt',
  'concrete',
  'rail',
  'paint',
  'grass',
  'dirt',
  'gravel',
  'cobble',
  'metal',
  'water',
  'wood',
  'snow',
] as const satisfies typeof SURFACE_TAGS;

export const tagIndex = (t: SurfaceTag) => TAGS.indexOf(t),
  RAIL = 2,
  PAINT = 3;

export interface SurfaceRow {
  /** grip relative to dry asphalt */
  dry: number;
  wet: number;
  /** rolling resistance coefficient */
  roll: number;
  /** height of the micro bumps in metres */
  rough: number;
  /** slip at which grip peaks, relative to asphalt: loose surfaces want more */
  peak: number;
  /** grip left when fully sliding, as a share of the peak */
  slide: number;
}

const row = (dry: number, wet: number, roll: number, rough: number, peak = 1, slide = 0.87): SurfaceRow => ({
  dry,
  wet,
  roll,
  rough,
  peak,
  slide,
});

export const SURFACES: SurfaceRow[] = [
  /* asphalt  */ row(1.0, 0.72, 0.012, 0.0016),
  /* concrete */ row(0.97, 0.69, 0.012, 0.0022),
  /* rail     */ row(0.66, 0.36, 0.01, 0.001, 0.95, 0.84),
  /* paint    */ row(0.92, 0.54, 0.012, 0.0014),
  /* grass    */ row(0.56, 0.4, 0.06, 0.012, 1.9, 0.95),
  /* dirt     */ row(0.68, 0.47, 0.045, 0.01, 1.8, 0.95),
  /* gravel   */ row(0.62, 0.56, 0.065, 0.01, 2.0, 0.97),
  /* cobble   */ row(0.9, 0.61, 0.018, 0.006, 1.1, 0.9),
  /* metal    */ row(0.68, 0.38, 0.012, 0.002, 0.95, 0.84),
  /* water    */ row(0.46, 0.46, 0.12, 0.004, 1.5, 0.92),
  /* wood     */ row(0.82, 0.48, 0.014, 0.004),
  /* snow     */ row(0.37, 0.32, 0.04, 0.005, 1.7, 0.95),
];

const SNOW = SURFACES[11],
  ICE = row(0.16, 0.1, 0.01, 0.0008, 0.8, 0.8);

/** Weather as the tyres feel it. */
export interface RoadState {
  wetness: number;
  puddles: number;
  snow: number;
}

/** Blend of the table row with the weather. `speed` matters because standing water lifts the tyre. Writes into `o`. */
export function surfaceAt(tag: number, w: RoadState, speed: number, o: SurfaceRow): SurfaceRow {
  const s = SURFACES[tag] ?? SURFACES[0],
    wet = clamp(w.wetness * 1.4),
    film = 1 - 0.22 * clamp(w.puddles) * wet * clamp((speed - 18) / 40);
  o.dry = o.wet = lerp(s.dry, s.wet, wet) * film;
  o.roll = s.roll;
  o.rough = s.rough;
  o.peak = s.peak;
  o.slide = s.slide;
  if (w.snow > 0.02 && tag !== 11) {
    // driven lanes are half cleared; steel, paint and bridge joints glaze over first
    const k = clamp(w.snow) * (tag === 0 || tag === 1 ? 0.8 : 1),
      t = tag === 2 || tag === 3 || tag === 8 ? ICE : SNOW;
    o.dry = o.wet = lerp(o.dry, t.dry, k);
    o.roll = lerp(o.roll, SNOW.roll, k);
    o.peak = lerp(o.peak, t.peak, k);
    o.slide = lerp(o.slide, t.slide, k);
    o.rough = lerp(o.rough, SNOW.rough, k);
  }
  return o;
}

/** Micro relief so the suspension, the camera and the hands have something to work with. Zero mean, unit amplitude,
 *  wavelengths 0.4 to 7 m. */
export const relief = (x: number, z: number) =>
  0.34 * Math.sin(x * 0.93 + z * 0.41 + 1.3) +
  0.3 * Math.sin(z * 2.1 - x * 1.37) +
  0.22 * Math.sin(x * 4.7 + z * 3.9 + 0.7) +
  0.14 * Math.sin(z * 13.1 - x * 8.3 + 2.1);
