import type { Settings } from './api';

const KEY = 'the-six.settings.v2';

export const DEFAULTS: Settings = {
  // renderScale: full screen on an M3 Pro, 0.56 draws 1270 x 825; 0.62 misses frames while driving
  quality: 'high',
  dpr: 1.5,
  renderScale: 0.56,
  dynamicRes: true,
  fps: 60,
  hdr: 'auto',
  hdrBrightness: 1,
  gi: true,
  reflections: true,
  motionBlur: 0.7,
  bloom: 1,
  fov: 50,
  units: 'kmh',
  gearbox: 'auto',
  tc: 1,
  abs: true,
  stability: 1,
  steeringAssist: 0.6,
  brakeAssist: 0,
  damage: true,
  line: false,
  trafficDensity: 0.6,
  peopleDensity: 0.6,
  master: 0.8,
  engine: 0.9,
  ambience: 0.8,
  music: 0.6,
  radio: 0.6,
  minimapNorthUp: false,
  hudScale: 1,
  quietHud: false,
  subtitles: true,
  subtitleSize: 20,
  reduceMotion: false,
  shake: 1,
  rumble: 0.7,
  deadZone: 0.12,
  gameSpeed: 1,
  paint: 'shark-blue',
  wheelFinish: 'satin-black',
  caliper: 'yellow',
  plate: 'THE SIX',
};

/** Plain object whose writes persist and notify. */
export function createSettings(onChange: (k: keyof Settings) => void): Settings {
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    /* private mode or corrupted: start from defaults */
  }
  const s: Settings = { ...DEFAULTS, ...saved };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && saved.reduceMotion === undefined) {
    s.reduceMotion = true;
    s.motionBlur = 0.2;
  }
  return new Proxy(s, {
    set(t, k, v) {
      if ((t as any)[k] === v) return true;
      (t as any)[k] = v;
      try {
        localStorage.setItem(KEY, JSON.stringify(t));
      } catch {
        /* not persisted */
      }
      onChange(k as keyof Settings);
      return true;
    },
  });
}
