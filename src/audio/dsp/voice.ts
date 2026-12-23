/** What a sound source is to the mixer. Emitters are logical (any number); voices are the synthesisers, a small fixed
 *  pool per kind. */
import { Rand } from './util';

export interface Emitter {
  h: number;
  kind: number;
  /** world position and velocity */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gain: number;
  rate: number;
  /** kind-specific parameters */
  p: Float64Array;
  /** 0 free line of sight .. 1 behind a building: as heard now, and where it is going */
  occ: number;
  hid: number;
  loop: boolean;
  /** has a position; otherwise it plays straight into the interface bus */
  pos: boolean;
  stop: boolean;
  age: number;
  seed: number;
  /** Doppler factor, set by the mixer */
  dop: number;
  voice: Voice | null;
  score: number;
  fade: number;
}

export abstract class Voice {
  readonly rnd = new Rand(1);
  /** start sounding for this emitter; state must be reset here, not in the constructor, because voices are reused */
  abstract begin(e: Emitter): void;
  /** write n mono samples. Return false when the sound has ended by itself. */
  abstract render(out: Float32Array, n: number, e: Emitter): boolean;
}
