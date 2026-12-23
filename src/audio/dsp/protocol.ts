/** What crosses from the game to the audio thread: one flat control frame per picture, a list of source operations, and
 *  rare commands. */
let n = 0;
const at = (c = 1) => (n += c) - c;
export const WHEEL = { tag: 0, load: 1, s: 2, vs: 3, spin: 4, contact: 5, temp: 6, n: 7 } as const;

/** offsets into the control frame; positions in world metres, speeds in m/s */
export const F = {
  /** Linear levels with settings, camera, mode and ducking already in them. Parts of the car: 1 = as loud as the
   *  exhaust at 9000 rpm and full load from the chase camera. */
  master: at(),
  exhaust: at(),
  intake: at(),
  gears: at(),
  roll: at(),
  slip: at(),
  wind: at(),
  echo: at(),
  /** crashes, scrapes, things that whoosh by */
  hits: at(),
  city: at(),
  radio: at(),
  ui: at(),
  /** 0 outside .. 1 in the cabin */
  inside: at(),
  /** a door between us and the world, as in menus, rewind and slow motion: cut-off in Hz and level */
  door: at(),
  behind: at(),
  /** cut-off for the music */
  dial: at(),
  /** pitch of the world, below 1 in slow motion */
  warp: at(),
  /** counts up when the picture cuts to another place */
  cut: at(),
  ear: at(3),
  earV: at(3),
  right: at(3),
  up: at(3),
  fwd: at(3),
  tail: at(3),
  intakeAt: at(3),
  hub: at(3),
  carV: at(3),
  carF: at(3),
  rpm: at(),
  redline: at(),
  throttle: at(),
  torque: at(),
  gear: at(),
  on: at(),
  flap: at(),
  v: at(),
  wet: at(),
  snow: at(),
  deck: at(),
  brake: at(),
  wheels: at(4 * WHEEL.n),
  airV: at(),
  airYaw: at(),
  draft: at(),
  drs: at(),
  /** delay s, gain, pan -1..1, low-pass Hz for each wall echo of the car */
  echoes: at(8 * 4),
  /** street reverb: decay s, damping Hz, level */
  rt: at(),
  damp: at(),
  wetness: at(),
  /** beds: rain 0..1, sky open above us 0..1, far city 0..1 */
  rain: at(),
  open: at(),
  hum: at(),
} as const;

export const FRAME = n;

/** one source operation: op, handle, sound index, flags (1 loop, 2 has position), position, velocity, gain, rate, four
 *  parameters, occlusion */
export const OP_SIZE = 18,
  OP_START = 1,
  OP_SET = 2,
  OP_STOP = 3;

export type Cmd =
  | { t: 'shift'; from: number; to: number; load: number }
  | { t: 'bang'; a: number }
  | { t: 'limit' }
  | { t: 'start'; cold: number }
  | { t: 'hit'; a: number }
  | { t: 'clack'; a: number }
  | { t: 'water'; a: number }
  | { t: 'tune' }
  | { t: 'talk'; data: Float32Array };

/** worker or main thread to audio thread */
export type ToAudio = {
  frame?: Float32Array;
  ops?: Float32Array;
  cmds?: Cmd[];
  radio?: MessagePort;
  /** names of the parts to hear alone, separated by spaces; empty = all */
  solo?: string;
};

export interface Meter {
  voices: number;
  emitters: number;
  limiter: number;
  peak: number;
  radio: number;
  dropped: number;
}
