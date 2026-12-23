/** Every sound another module can ask for by name, with its place in the mix. No DSP here: the main thread and the
 *  audio thread both read this table. */
import { SCORE_IDS } from './dsp/ui';

export type VoiceName =
  | 'car'
  | 'heavy'
  | 'tram'
  | 'horn'
  | 'siren'
  | 'aps'
  | 'beeper'
  | 'site'
  | 'gull'
  | 'raccoon'
  | 'cicada'
  | 'cricket'
  | 'bird'
  | 'leaves'
  | 'water'
  | 'thunder'
  | 'trainHorn'
  | 'bell'
  | 'crowd'
  | 'talk'
  | 'shout'
  | 'impact'
  | 'scrape'
  | 'ui'
  | 'whoosh'
  | 'fire'
  | 'gong';

export type BusName = 'city' | 'car' | 'ui';

export interface SoundDef {
  v: VoiceName;
  /** default parameters of the voice */
  p?: number[];
  g: number;
  /** metres inside which it is at full level, and where it is gone */
  ref: number;
  max: number;
  /** voices are handed out by loudness times this */
  prio: number;
  /** share sent to the street reverb */
  send: number;
  bus: BusName;
}

const city = (v: VoiceName, g: number, ref: number, max: number, prio = 1, send = 0.35, p?: number[]): SoundDef => ({
  v,
  g,
  ref,
  max,
  prio,
  send,
  bus: 'city',
  p,
});

const hit = (mat: number, g = 1): SoundDef => ({
  v: 'impact',
  p: [mat, 0.6],
  g,
  ref: 5,
  max: 160,
  prio: 6,
  send: 0.4,
  bus: 'car',
});

/** level of each interface sound, see `render.mjs voices` */
const UI: Record<string, number> = {
  chime: 0.264,
  tick: 0.906,
  move: 0.741,
  hover: 0.841,
  confirm: 0.573,
  back: 0.575,
  error: 0.539,
  open: 0.525,
  close: 0.661,
  count: 0.605,
  go: 0.319,
  checkpoint: 0.428,
  waypoint: 0.534,
  'photo-shutter': 0.842,
  pickup: 0.53,
  skill: 0.566,
  warn: 0.618,
  offer: 0.463,
  start: 0.364,
  bronze: 0.415,
  silver: 0.379,
  gold: 0.268,
  fail: 0.31,
  news: 0.337,
  phone: 0.196,
  indicator: 1.15,
  'indicator-off': 1.18,
};

export const SOUNDS: Record<string, SoundDef> = {
  // traffic and street
  car: city('car', 1.1, 4, 95, 1, 0.3),
  bus: city('heavy', 0.45, 5, 130, 1.4, 0.3, [0, 0, 0, 0]),
  truck: city('heavy', 0.553, 5, 140, 1.4, 0.3, [0, 0, 1, 0]),
  streetcar: city('tram', 1.39, 5, 170, 2, 0.35),
  'horn-chime': {
    v: 'ui',
    p: [SCORE_IDS.indexOf('chime')],
    g: 0.454,
    ref: 7,
    max: 260,
    prio: 9,
    send: 0.6,
    bus: 'car',
  },
  'horn-arena': { v: 'horn', p: [5, 0], g: 0.905, ref: 7, max: 260, prio: 9, send: 0.8, bus: 'car' },
  gong: city('gong', 0.0912, 8, 220, 3, 0.5),
  honk: city('horn', 1.03, 7, 260, 2.5, 0.55, [1, 1]),
  horn: { v: 'horn', p: [2, 0], g: 0.868, ref: 7, max: 260, prio: 9, send: 0.6, bus: 'car' },
  'bike-bell': city('horn', 0.076, 4, 60, 2, 0.3, [4, 1]),
  'ship-horn': city('horn', 0.729, 45, 2500, 5, 0.9, [6, 0]),
  siren: city('siren', 0.512, 14, 1500, 2.5, 0.8),
  aps: city('aps', 0.238, 4, 75, 1.2, 0.25),
  beeper: city('beeper', 0.241, 5, 170, 1.2, 0.4),
  site: city('site', 0.19, 8, 260, 1.2, 0.5, [0.5]),
  // nature and places
  gull: city('gull', 0.193, 9, 240, 0.9, 0.2),
  raccoon: city('raccoon', 0.571, 4, 55, 2, 0.35),
  cicada: city('cicada', 0.235, 7, 130, 0.8, 0.1, [0.8]),
  cricket: city('cricket', 0.27, 4, 60, 0.7, 0.1, [0.6]),
  bird: city('bird', 0.211, 6, 90, 0.7, 0.2, [0]),
  leaves: city('leaves', 0.825, 9, 120, 0.7, 0.05, [4, 1]),
  waves: city('water', 0.72, 9, 110, 0.7, 0.05, [0]),
  fountain: city('water', 0.498, 5, 90, 0.8, 0.2, [1]),
  thunder: { v: 'thunder', p: [2], g: 0.253, ref: 1, max: 1, prio: 5, send: 0.25, bus: 'city' },
  'train-horn': city('trainHorn', 0.907, 25, 1900, 2.5, 0.7, [0]),
  bell: city('bell', 0.185, 30, 1700, 3, 0.55, [0, 1, 3.7]),
  stadium: city('crowd', 0.927, 90, 1000, 1.2, 0.4, [0.5, 0]),
  patio: city('talk', 0.167, 5, 70, 0.9, 0.25, [0.6]),
  crowd: city('talk', 0.191, 5, 70, 1, 0.25, [0.9]),
  shout: city('shout', 1.35, 4, 90, 3, 0.45),
  firework: city('fire', 1.15, 40, 1800, 3, 0.8, [0]),
  mast: city('impact', 0.19, 6, 80, 0.7, 0.15, [11, 0.4]),
  // things that get hit
  crash: hit(0, 0.967),
  wall: hit(1, 0.706),
  pole: hit(2, 0.572),
  glass: hit(3, 0.237),
  plastic: hit(4, 0.729),
  wood: hit(5, 0.693),
  metal: hit(6, 0.394),
  soft: hit(7, 0.602),
  splash: hit(8, 0.314),
  thud: hit(9, 0.844),
  scrape: { v: 'scrape', p: [0, 0, 0], g: 0.104, ref: 4, max: 90, prio: 7, send: 0.3, bus: 'car' },
  door: city('impact', 0.448, 4, 70, 3, 0.4, [10, 0.6]),
  whoosh: { v: 'whoosh', p: [20, 2, 0], g: 0.331, ref: 7, max: 40, prio: 3, send: 0.1, bus: 'car' },
  hydrant: city('water', 0.993, 5, 90, 3, 0.2, [1]),
  // interface
  ...Object.fromEntries(
    SCORE_IDS.map((id, i): [string, SoundDef] => [
      id,
      { v: 'ui', p: [i], g: UI[id] ?? 0.5, ref: 1, max: 1, prio: 9, send: 0, bus: 'ui' },
    ]),
  ),
};

/** Voices that have no end of their own. Asked for once with play(), they stay this many seconds and leave during the
 *  last one. */
export const ONCE: Partial<Record<VoiceName, number>> = {
  car: 4,
  heavy: 4,
  tram: 5,
  siren: 9,
  aps: 3,
  beeper: 4,
  site: 6,
  cicada: 8,
  cricket: 5,
  leaves: 5,
  water: 5,
  crowd: 6,
  talk: 5,
  scrape: 1.5,
};

/** How loud each sound is at its reference distance, LUFS over the loudest 400 ms, with the engine at full cry at
 *  -14.5. `render.mjs voices` holds `g` against this table; the mixer reads it to see who would drown anyway. */
export const LOUD: Record<string, number> = {
  car: -26,
  bus: -22,
  truck: -21,
  streetcar: -22,
  gong: -22,
  honk: -20,
  horn: -17,
  'horn-chime': -19,
  'horn-arena': -16,
  'bike-bell': -28,
  'ship-horn': -17,
  siren: -17,
  aps: -28,
  beeper: -27,
  site: -21,
  gull: -29,
  raccoon: -29,
  cicada: -36,
  cricket: -40,
  bird: -33,
  leaves: -36,
  waves: -33,
  fountain: -28,
  thunder: -19,
  'train-horn': -14,
  bell: -11,
  stadium: -20,
  patio: -29,
  crowd: -27,
  shout: -23,
  firework: -13,
  mast: -31,
  crash: -13,
  wall: -14,
  pole: -17,
  glass: -18,
  plastic: -21,
  wood: -20,
  metal: -18,
  soft: -22,
  splash: -19,
  thud: -20,
  scrape: -20,
  door: -25,
  whoosh: -29,
  hydrant: -22,
  chime: -21,
  tick: -36,
  move: -38,
  hover: -44,
  confirm: -25,
  back: -27,
  error: -26,
  open: -28,
  close: -29,
  count: -20,
  go: -17,
  checkpoint: -21,
  waypoint: -26,
  'photo-shutter': -28,
  pickup: -23,
  skill: -26,
  warn: -25,
  offer: -23,
  start: -19,
  bronze: -18,
  silver: -17,
  gold: -15.5,
  fail: -19,
  news: -20,
  phone: -29,
  indicator: -36,
  'indicator-off': -38,
};

/** other words for the same thing, so that callers rarely miss */
export const ALIAS: Record<string, string> = {
  click: 'tick',
  select: 'confirm',
  ok: 'confirm',
  cancel: 'back',
  deny: 'error',
  countdown: 'count',
  'race-go': 'go',
  beep: 'count',
  medal: 'gold',
  'medal-gold': 'gold',
  'medal-silver': 'silver',
  'medal-bronze': 'bronze',
  complete: 'gold',
  success: 'silver',
  'mission-start': 'start',
  'mission-offer': 'offer',
  'mission-complete': 'gold',
  'mission-fail': 'fail',
  failed: 'fail',
  gate: 'checkpoint',
  'car-door': 'door',
  doors: 'chime',
  'door-chime': 'chime',
  subway: 'chime',
  shutter: 'photo-shutter',
  camera: 'photo-shutter',
  photo: 'photo-shutter',
  notify: 'waypoint',
  toast: 'move',
  warning: 'warn',
  timer: 'warn',
  ding: 'gong',
  'streetcar-bell': 'gong',
  train: 'train-horn',
  ferry: 'ship-horn',
  stinger: 'news',
  impact: 'crash',
  collision: 'crash',
  shatter: 'glass',
  cone: 'plastic',
  bin: 'metal',
  fireworks: 'firework',
  coin: 'pickup',
  call: 'phone',
  ring: 'phone',
  points: 'skill',
  cheer: 'stadium',
  yell: 'shout',
  hey: 'shout',
};

export const SOUND_IDS = Object.keys(SOUNDS);

export const soundIndex = (id: string) => {
  const i = SOUND_IDS.indexOf(id);
  return i >= 0 ? i : SOUND_IDS.indexOf(ALIAS[id] ?? '');
};
