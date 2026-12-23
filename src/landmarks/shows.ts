import type { Renderer } from '../render/renderer';

/** A show animates light channels of one landmark each frame. Channels are declared in Python: b.channel('shaft', ...,
 *  show='cn_tower'). */
export interface ShowCtx {
  r: Renderer;
  /** seconds since start, frame time */
  t: number;
  dt: number;
  /** scene radiance (1 = 100 cd/m2) of a channel of this landmark; `dim` 0..1 also drives its real-time lights */
  set(channel: string, rgb: readonly [number, number, number], dim?: number): void;
  /** free vec4 read by the group's own finishes as lmState.show[i], i = 0..31: a uses 0-9, b 10-19, c 20-31 */
  param(i: number, x: number, y?: number, z?: number, w?: number): void;
}

export type Show = (c: ShowCtx) => void;
