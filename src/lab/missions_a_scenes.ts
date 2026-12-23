/** The dressed scenes of M02, M03, M05, M06 and M07 by name: how to get into each of them, and when to press the
 *  shutter. For pictures (tools/test/missions_a_film.mjs) and for whoever wants to look around
 *  (lab/missions_a.html?m=M06&scene=slip). */
import type { Lab } from './missions_a';
import type { MissionPlace } from '../game/api';
import { ring } from '../game/missions/parts_a';

/** `snap` takes a picture; a scene can have several */
export type Scene = (l: Lab, snap?: (name: string) => Promise<void>) => Promise<void>;

/** a mission from stage k, and pictures so many seconds after it began */
const film =
  (id: string, k: number, at: Record<string, number>): Scene =>
  async (l, snap) => {
    await l.begin(id, k);
    for (const [name, t] of Object.entries(at)) {
      await l.to(t);
      await snap?.(name);
    }
  };

/** The car stands so many metres before the end of a leg and is driven on until it has `rest` left. */
const approach = async (
  l: Lab,
  leg: string | MissionPlace[],
  from: number,
  rest: number,
  style: 'careful' | 'quick' = 'quick',
) => {
  const run = l.M.run!,
    C = run.course(leg),
    p = C.at(C.length - from);
  await l.until(() => l.ctx.camera.mode !== 'scripted');
  l.go(p.pos, p.yaw);
  l.M.gps.relocate();
  await l.settle();
  l.pilot(style);
  await l.until(() => run.left < rest, 2400);
  l.pilot(null);
};

/** the car is where the leg ends, and the film that belongs there has begun */
const arrive = async (l: Lab, leg: string | MissionPlace[]) => {
  const s = ring(l.M.run!, leg);
  l.go(s.curb, s.yaw);
  await l.settle();
  await l.until(() => l.ctx.camera.mode === 'scripted', 600);
  l.t0 = l.ctx.time;
};

export const SCENES: Record<string, Record<string, Scene>> = {
  M06: {
    intro: film('M06', 0, { pass: 0.9, gate: 3.2 }),
    async quay(l, snap) {
      await l.begin('M06', 0);
      await approach(l, 'M06a', 330, 172);
      await snap?.('chase');
      await l.run(70);
      await snap?.('later');
    },
    async slip(l, snap) {
      await l.begin('M06', 1);
      await l.settle();
      await l.chase(2.6);
      await snap?.('chase');
      await l.key('interact');
      l.t0 = l.ctx.time;
      for (const [name, t] of [
        ['pass', 1.6],
        ['gate', 5.4],
        ['board', 8.4],
        ['go', 12],
      ] as const) {
        await l.to(t);
        await snap?.(name);
      }
    },
    async union(l, snap) {
      await l.begin('M06', 2);
      await arrive(l, ['ferry-slip', 'dan-leckie-queens-quay', 'lake-shore-harbour', 'york-harbour', [-292, 0, 764]]);
      for (const [name, t] of [
        ['walk', 1.9],
        ['dulse', 5.4],
        ['card', 10],
      ] as const) {
        await l.to(t);
        await snap?.(name);
      }
    },
  },
};
