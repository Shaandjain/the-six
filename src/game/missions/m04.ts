/** M04 FIVE–HOLE. The pattern for a mission with a load that makes the car wider and a clock that belongs to somebody
 *  else: the arena's, 10:30 to the puck. */
import type { MissionDef } from '../api';
import { MAT } from '../../materials/table';
import { dossier } from './run_talk';
import { bar, carry, overhang, person, street } from './parts_world';

const DROP = 329,
  WHITE = 0xffe8ecec,
  BLACK = 0xff202224,
  WOOD = 0xff6a9cc8;

const M04: MissionDef = {
  ...dossier('M04'),
  // from the sidewalk: what sticks out of the window, then the street it has to fit through
  intro: () => [
    { t: 0, pos: [3.1, 1.25, -1.5], target: [1.0, 1.05, 0.35], fov: 40, local: true },
    { t: 1.6, pos: [3.0, 1.3, 1.2], target: [1.0, 1.05, -0.4], fov: 40, local: true },
    { t: 3.6, pos: [2.5, 1.8, 6.2], target: [0.2, 0.9, -8], fov: 46, local: true },
  ],
  async run(m) {
    // two goalie sticks and the spare: shafts from the passenger seat out of the window, paddles half a metre into the
    // bike lane
    const sticks = carry(m, 'goalie-sticks', b => {
      for (const [y, z, tape] of [
        [0.98, 0.02, BLACK],
        [1.04, 0.2, WHITE],
        [1.1, 0.34, BLACK],
      ] as const) {
        bar(b, [-0.15, y - 0.12, z + 0.25], [0.86, y, z + 0.06], 0.013, 0.016, MAT.wood_painted, WHITE);
        bar(b, [0.86, y, z + 0.06], [1.38, y + 0.05, z], 0.012, 0.045, MAT.wood_painted, WHITE);
        bar(b, [1.3, y + 0.04, z], [1.44, y + 0.3, z - 0.02], 0.014, 0.04, MAT.wood_painted, tape);
      }
    });
    const broom = carry(m, 'broom', b => {
      bar(b, [-0.1, 0.9, 0.3], [1.0, 1.06, 0.1], 0.014, 0.014, MAT.wood, WOOD);
      bar(b, [1.0, 1.06, 0.1], [1.3, 1.1, 0.06], 0.09, 0.03, MAT.wood, 0xff30a0d8);
    });
    broom.keep(0);
    const wide = overhang(m, { right: 0.5, y: 1.05, z: 0.15 }),
      left = () => Math.max(0, 3 - wide.hits),
      settle = () => {
        sticks.keep(left() ? 1 : 0);
        broom.keep(left() ? 0 : 1);
      };
    m.clock.limit = DROP * m.pace;
    m.clock.failText = 'The puck drops without him';
    m.clock.show = t => {
      const s = 1800 + t / m.pace;
      return `10:${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    };
    m.meter('Sticks', () => left() / 3, { warn: 0.34 });
    m.on({ on: 'scrape', nth: 0 }, () => {
      settle();
      if (left() === 0) {
        m.advice.right = undefined;
        m.ctx.hud.toast('That was the last stick', 'He plays with a broom', 3);
      }
    });
    m.on({ after: 0 }, settle);

    m.cue('start');
    m.cue('+8 s', { after: 8 });
    m.cue('near-miss, right side', { on: 'near-miss', side: 'right' });
    m.cue('Yonge & College', { near: 'yonge-college', r: 90 });
    m.cue('half way', { left: 0.5 });
    m.cue('90 s left', { secondsLeft: 90 });
    await m.stage('Get Chidi to Bill Bolton', async () => {
      const door = street(m, 'bill-bolton-arena', 'olive-rossmore');
      person(m, door.put(door.width / 2 + 1.4, 3), door.yaw + 1.6, { look: 'hockey', wave: true });
      person(m, door.put(door.width / 2 + 2.3, 1.6), door.yaw + 1.2, { look: 'hockey' });
      m.on({ after: 9 }, () => m.objective('Mind the sticks'));
      await m.drive('M04', { stop: true, arriving: 'Stop at the arena doors' });
    });
    m.finish({ cap: left() ? undefined : 'silver', lines: [['Sticks', left() ? `${left()} of 3` : 'a broom']] });
    await m.cue('arrive');
    await m.wait(3);
    await m.cue('+3 s');
    await m.cue('end');
  },
};

export default M04;
