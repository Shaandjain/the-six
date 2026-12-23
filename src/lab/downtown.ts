import { packLoad } from '../core/pack';
import type { Renderer } from '../render/renderer';

/** Real downtown massing on flat streets (tools/lab/testbed.py). Ground is y = 0 (road) / 0.15 (sidewalk). Origin = Bay
 *  & Queen, -Z north. */
export async function addDowntown(r: Renderer) {
  const p = await r.track(packLoad('/lab/downtown.pack'));
  p.meta.chunks.forEach((c: any, k: number) =>
    r.statics.add({
      surface: 'world_basic',
      vertices: p.arrays['v' + k],
      indices: p.arrays['i' + k] as Uint32Array,
      min: c.min,
      max: c.max,
      hf: true,
      tag: 'downtown',
    }),
  );
}

/** Handy viewpoints: [camera, target] at eye height in the testbed. */
export const VIEWS: Record<string, [number, number, number, number, number, number]> = {
  bay_north: [-12, 1.6, 415, -16, 22, 0],
  king_west: [110, 1.6, 431, -300, 14, 430],
  bay_queen: [-8, 1.7, 78, -52, 20, -60],
  yonge_south: [184, 1.6, -60, 184, 10, 400],
  aerial: [-420, 260, 760, 60, 40, 200],
};
