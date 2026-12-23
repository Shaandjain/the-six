/** Street races and time trials (dossier section 6). A row of data/missions/events.json becomes something to start from
 *  a ring on the road; field.ts drives the other cars, races_odd.ts holds what is odd about some of them. No
 *  checkpoints in here: a race that went wrong starts again. */
import type { MissionDef, MissionRun, WeatherName } from '../api';
import type { Roam, RoamPart } from '../roam';
import type { Missions } from '.';
import DATA from '../../../data/missions/events.json';
import { Field, FINISH, lineOf, rounds, type Line, type Who } from './field';
import { ghost, Tape } from './parts_cars';
import { quiet } from './parts_world';
import { ODD } from './races_odd';
import { ease, goldTime, mmss, short } from './run_cost';
import { flat, routes } from './run_route';

interface Row {
  id: string;
  name: string;
  streets?: string;
  medals: [gold: number, silver: number, bronze: number];
  laps: number;
  /** hour, day of the year (0: any), weather ('': any) */
  when?: [number, number, WeatherName | ''];
  note?: string;
}

const E = DATA as unknown as { races: Row[]; trials: Row[] };

/** opens after so many missions, or after this one */
const OPENS: Record<string, number | string> = {
  R02: 5,
  R08: 5,
  R10: 5,
  R12: 5,
  R01: 8,
  R03: 8,
  R06: 8,
  R09: 8,
  R04: 11,
  R07: 11,
  R11: 11,
  R05: 'M07',
  R13: 'M17',
  T02: 2,
  T05: 2,
  T01: 4,
  T03: 4,
  T04: 4,
  T06: 'M07',
};

/** who comes, fastest first */
const LINE_UP: Record<string, Who[]> = {
  R01: ['priya', 'adewale', 'corey', 'grey'],
  R02: ['corey', 'derek', 'grey'],
  R03: ['priya', 'teresa', 'stav', 'grey'],
  R04: ['stav', 'adewale', 'priya', 'derek', 'corey'],
  R05: ['stav', 'derek', 'priya', 'corey', 'grey'],
  R06: ['teresa', 'adewale', 'stav', 'grey'],
  R07: ['stav', 'teresa', 'corey'],
  R08: ['teresa', 'stav', 'corey'],
  R09: ['priya', 'corey', 'derek', 'grey'],
  R10: ['derek', 'priya', 'corey', 'stav'],
  R11: ['priya', 'stav', 'derek', 'teresa', 'corey'],
  R12: ['teresa', 'adewale', 'corey', 'grey'],
  R13: ['priya', 'stav', 'adewale', 'teresa', 'corey', 'grey'],
};

const GOAL: Record<string, string> = {
  R01: 'Down University, up Yonge',
  R02: 'Up Bay, all of it',
  R03: 'Catch the 510',
  R04: 'Bloor, end to end',
  R05: 'Down the Parkway, out on the Gardiner',
  R06: 'Through the ravine. Deer first',
  R07: 'Three laps along the old beach',
  R08: 'Three laps. A crate is worth 2 s',
  R09: 'Two laps, right turns only',
  R10: 'Lake Shore, all the way west',
  R11: 'Three laps, four bridges',
  R12: 'College to Gerrard, along the 506',
  R13: 'Around the old city, once',
};

const ALONE: Record<string, string> = {
  T01: 'The old Indy lap. The cars moved to Markham, the corners stayed',
  T02: 'Spadina and Dupont to the front door of Casa Loma',
  T03: 'Three laps around the Legislature. It is not in session',
  T04: 'Front Street, Bathurst to Parliament, back when it was the front',
  T05: 'Rosedale Valley Road, uphill, two kilometres and nobody',
  T06: 'The Gardiner and the Parkway in one go, while they move',
};

/** gates that are subway stations: Line 1 without the delays */
const STATIONS: Record<string, string> = {
  'bloor-queens-park': 'Museum',
  'queens-park-university': "Queen's Park",
  'york-front': 'Union',
  'yonge-front': 'King',
  'yonge-bloor': 'Bloor–Yonge',
};

/** the card says when, the light says it again: the time in front of a note is for the dossier */
const bare = (note: string) => note.replace(/^(?:(?:\w+ )?\d\d:\d\d[^.]*|Dusk|Golden hour|Finale[^.]*)\. ?/, '');

export function create(R: Roam): RoamPart {
  const M = R.M,
    fields = new WeakMap<MissionRun, Field>(),
    started = () => E.races.reduce((n, r) => n + (M.save.data.rows[r.id]?.n ?? 0), 0);
  const def = (row: Row, alone: boolean): MissionDef => {
    const [hour, doy, weather] = row.when ?? [undefined, 0, ''],
      [gold, silver, bronze] = row.medals,
      o = OPENS[row.id],
      note = bare(row.note ?? '');
    return {
      id: row.id,
      kind: alone ? 'trial' : 'race',
      title: row.name,
      blurb: alone ? ALONE[row.id] : /^From M\d\d$|^$/.test(note) ? row.streets! : note,
      start: routes[row.id].via[0],
      routes: [row.id],
      metric: 'time',
      medals: { gold, silver, bronze },
      hour,
      doy: doy || undefined,
      weather: weather || undefined,
      ...(typeof o === 'string' ? { unlockAfter: [o] } : { unlockAt: o }),
      run: m => (alone ? trial(m, row, M) : race(m, row, M, started(), f => fields.set(m, f))),
      // along the aisle between the two columns, from the fastest car back to yours
      ...(alone
        ? {}
        : {
            intro: (m: MissionRun) => {
              const f = fields.get(m)!,
                x = f.aisle,
                far = 4.5 * (f.racers.length + 1) + 5;
              return [
                { t: 0, pos: [x, 0.6, -far], target: [x * 0.9, 0.7, 7 - far], fov: 42, local: true },
                { t: 3.4, pos: [x * 0.94, 0.7, -6.4], target: [0, 0.72, -0.4], fov: 36, local: true },
              ];
            },
          }),
    };
  };
  return { defs: [...E.races.map(r => def(r, false)), ...E.trials.map(r => def(r, true))] };
}

/** What both have in common: the line, the empty streets, the time after which nobody is watching any more, laps and
 *  splits. */
function course(
  m: MissionRun,
  row: Row,
  M: Missions,
  share: number,
  split: (gate: number) => string,
): { L: Line; go(objective: string): Promise<number> } {
  const S = M.streets,
    ids = routes[row.id].via,
    all = rounds(S, ids, row.laps),
    L = lineOf(S, m.ctx, all),
    lap = (all.length - 1) / row.laps,
    c = m.clock,
    R = routes[row.id],
    far = R.d ?? R.m * row.laps,
    wide = R.dfast ?? R.fast ?? 0;
  let last = 0,
    quick = 0;
  // a map that lacks some of the streets has a line of another length, and other times
  if (S.fitted) {
    for (let s = 0; s < L.goal; s += 40) if (L.fast(s)) quick += 40;
    const q = goldTime(L.goal - quick, quick) / goldTime(far - wide, wide);
    m.pace = Math.abs(q - 1) > 0.08 ? q : 1;
  }
  quiet(m, share);
  c.limit = row.medals[2] * m.pace * 1.6;
  c.failText = share ? 'Everybody has gone home' : 'That one is not going to count';
  m.on({ on: 'gate', nth: 0 }, ({ i, road }) => {
    const n = (i + 1) % lap ? 0 : (i + 1) / lap + 1,
      s = L.gates[i];
    if (n) m.objective(`Lap ${n} of ${row.laps}`);
    if (s - last < 450 && !n) return;
    last = s;
    const at = all[i + 1],
      text = split(i);
    if (text)
      m.ctx.hud.toast(
        n ? `Lap ${n - 1}` : (typeof at === 'string' && row.id === 'R01' && STATIONS[at]) || short(road),
        text,
        1.6,
      );
  });
  return {
    L,
    async go(objective) {
      await m.stage(objective, () =>
        m.drive(all[all.length - 1], { via: all.slice(1, -1), gates: true, marker: 'gate', radius: FINISH }),
      );
      return c.t + c.penalty;
    },
  };
}

async function race(m: MissionRun, row: Row, M: Missions, turn: number, ready: (f: Field) => void) {
  const [gold, silver] = row.medals,
    C = course(m, row, M, 0.25, () => F.split()),
    k = (m.pace * 0.94) / ease(m.ctx.settings).rivals;
  // the best of them ends half way between gold and silver, the last one 17 % behind silver
  const F = new Field(m, C.L, LINE_UP[row.id], ((gold + silver) / 2) * k, silver * 1.17 * k),
    odd = ODD[row.id]?.(m, F, M);
  ready(F);
  F.greet(turn);
  const t = await C.go(GOAL[row.id]);
  m.finish({ lines: [...F.results(t), ...(odd?.() ?? [])] });
}

/** Alone, with the ghost of the best run so far. */
async function trial(m: MissionRun, row: Row, M: Missions) {
  const { ctx } = m,
    p = ctx.player,
    best = M.save.data.rows[row.id]?.best,
    text = M.save.data.ghosts[row.id],
    old = text && best !== undefined ? Tape.play(text) : null,
    tape = new Tape(),
    then: number[] = [],
    C = course(m, row, M, 0, i =>
      then.length
        ? `${m.clock.t < then[i] ? '−' : '+'}${Math.abs(m.clock.t - then[i]).toFixed(1)} s`
        : mmss(m.clock.t, true),
    );
  // when the ghost came through each gate
  if (old)
    for (const s of C.L.gates) {
      const g = C.L.path.at(s);
      let bd = 1e9,
        bt = then[then.length - 1] ?? 0;
      for (let t = bt; ; t += 0.1) {
        const q = old(t),
          d = flat(q.pos, g);
        if (d < bd) {
          bd = d;
          bt = t;
        } else if (bd < 25 && d > bd + 12) break;
        if (q.end) break;
      }
      then.push(bt);
    }
  const G = old && ghost(ctx, old);
  m.use({
    update(dt) {
      if (m.clock.running) tape.record(dt, p.pos, p.yaw);
      G?.update(m.clock.t);
    },
    save: () => tape.save(),
    load: s => tape.load(s),
    dispose: () => G?.remove(),
  });
  const t = await C.go(
    best !== undefined
      ? `Beat your ${mmss(best, true)}`
      : `Gold is ${mmss(row.medals[0] * m.pace * ease(ctx.settings).medals)}`,
  );
  if (best === undefined || t < best) M.save.data.ghosts[row.id] = tape.text();
  m.finish();
}
