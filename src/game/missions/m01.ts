/** M01 DOUBLE–DOUBLE. The pattern for a mission with one rule and one drive: set up the parts, bind the dossier's lines
 *  to places and events, drive, finish, talk. */
import type { MissionDef } from '../api';
import { coffee } from './parts';
import { dossier } from './run_talk';

const M01: MissionDef = {
  ...dossier('M01'),
  async run(m) {
    // the first mission of the game: medals are for smooth drivers, but nearly everybody gets there. Whoever waits at
    // every red light in the rush hour needs ten minutes: he has fifteen
    const tray = coffee(m, {
      start: 82,
      air: -4,
      tau: 480,
      limit: 0.45,
      hold: 0.3,
      spill: { full: 0.05, temp: 1.5 },
      failBelow: 8,
      failFull: 0.2,
    });
    m.cue('start');
    m.cue('first slosh', { on: 'slosh' });
    m.cue('Queen', { near: 'bay-queen', r: 90 });
    m.cue('Dundas', { near: 'bay-dundas', r: 80 });
    m.cue('College', { near: 'bay-college', r: 110 });
    m.cue('T < 60', { when: () => tray.temp < 60 });
    await m.stage('Take the tray up Bay to One Bloor West', async () => {
      m.on({ after: 9 }, () => m.objective("Don't spill"));
      await m.drive('M01', { stop: true, arriving: 'Stop at the hoist gate' });
    });
    m.finish({ score: tray.temp, lines: [['Tray', `${Math.round(tray.full * 100)} % full`]] });
    await m.cue('arrive');
    await m.wait(2);
    await m.cue('+2 s');
    await m.cue('end');
  },
};

export default M01;
