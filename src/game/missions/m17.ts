/** M17 ARRIVALS: five people, nine bags, a car with one free seat. Three rides from the airport train at Union to a
 *  tower at Wellesley and Bleecker. Simi checks whether the city is real: four things on her list, at 40 or less. Mama
 *  Ronke does not care to be thrown around: 0.35 g, and five seconds at the water. Kayode wants to know what 120 is:
 *  once, on Bay, nothing touched. The bags have a van, and the van is always there first. Then Bev, in person, an
 *  elevator that takes six, and the nineteenth floor. */
import type { MissionCourse, MissionDef, MissionPlace, MissionRun } from '../api';
import { clamp, quat, smoothstep, v3, type Quat, type Vec3 } from '../../core/math';
import type { MeshBuilder } from '../../render/instances';
import { comfort } from './parts';
import {
  around,
  cast,
  chat,
  copies,
  core,
  curb,
  figure,
  film,
  floor,
  glance,
  honest,
  inOrder,
  lamp,
  lathe,
  onGround,
  painter,
  patch,
  pebble,
  place,
  railcar,
  readout,
  rgb,
  room,
  shots,
  sign,
  softly,
  standing,
  still,
  stopsAtRed,
  stuff,
  tube,
  words,
  type Draw,
  type Somebody,
} from './parts_c';
import { person, quiet, walk } from './parts_world';
import type { Run } from './run';
import { seeded } from './run_math';
import { flat, headingTo, Path } from './run_route';
import { dossier } from './run_talk';

/** km/h to look at something, km/h to impress a fourteen-year-old, g on a seventy-four-year-old, m/s into something
 *  solid that end the ride */
const SLOW = 40,
  FAST = 120,
  JOLT = 0.35,
  WRECK = 16;

/** the street in front of the tower; the end of the slip at the foot of York, seen toward the island; the door to the
 *  balcony of 1904, seen toward downtown */
const HOME: Vec3 = [1094, 35, -1403],
  WATER: [Vec3, number] = [[-295, 1.5, 1385.1], -2.95],
  SILL: [Vec3, number] = [[1079.7, 91.9, -1372.1], 2.6];

const VIA = [
  ['front-jarvis', 'jarvis-carlton', 'carlton-sherbourne', 'sherbourne-wellesley'],
  ['queens-quay-yonge', 'yonge-wellesley'],
  ['bay-front', 'bay-college', 'yonge-college', 'carlton-sherbourne', 'sherbourne-wellesley'],
];

const LIST: [short: string, long: string][] = [
  ['The tower', 'The tower'],
  ['Flat building', 'The flat building'],
  ['Palm trees', 'Palm trees'],
  ['A streetcar', 'The streetcar'],
];

/** what is open on the list, seen, or gone by too fast; what is left of Mama Ronke's patience; the 120; how often
 *  something was touched */
interface Tally {
  list: number[];
  ronke: number;
  fast: boolean;
  hits: number;
}

const seen = (T: Tally) => T.list.filter(k => k === 1).length;

interface Site {
  pos: Vec3;
  yaw: number;
  /** metres to the right, up and ahead of it */
  at(right: number, up: number, ahead: number): Vec3;
}

const site = (pos: Vec3, yaw: number): Site => ({ pos, yaw, at: around(pos, yaw) });

// ---------------------------------------------------------------- the family
type Folk = 'simi' | 'ronke' | 'kayode' | 'folake' | 'tunde';

const RIDERS: Folk[] = ['simi', 'ronke', 'kayode'],
  COLORS = [0x23407c, 0xb4472e, 0x4f5238, 0xd8a62a, 0x3f6b4f, 0x5b2733, 0x8a8d93, 0x6b2f3a, 0x2f3c4d];

/** right and ahead of the car where they wait at Union, and beside the door of the tower */
const WAIT: Record<Folk, [number, number]> = {
    simi: [3.9, 0.9],
    ronke: [4.3, -0.1],
    kayode: [4, 1.9],
    folake: [4.7, 1.1],
    tunde: [4.2, -1.4],
  },
  DOOR: Record<Folk, [number, number]> = {
    simi: [8.5, 1.3],
    ronke: [9, 0.6],
    kayode: [8.3, 0.1],
    folake: [8.9, 4.9],
    tunde: [8.4, 5.6],
  };

/** Who stands where, with how many bags. The van is always there first; nobody has ever seen it drive. */
function family(m: MissionRun, U: Site, D: Site) {
  const { ctx } = m,
    hard = copies(m, 'suitcase', 6, suitcase),
    soft = copies(m, 'holdall', 3, holdall),
    van = standing(m, {
      kind: 'cargovan',
      seed: 4,
      color: 0xe9e6dd,
      hazards: true,
      lights: true,
      pos: U.at(0, 0, -13),
      yaw: U.yaw,
    }),
    here = new Map<Folk, Somebody>();
  let bye: (() => void)[] = [],
    scene = '';
  const own = {
      ctx,
      cleanup: (f: () => void) => {
        bye.push(f);
      },
    },
    F = {
      of: (who: Folk) => here.get(who),
      all: () => [...here.values()],
      clear() {
        for (const f of bye) f();
        bye = [];
        here.clear();
        scene = '';
      },
      stand(who: Folk, pos: Vec3, yaw: number, o?: { stance?: string; arms?: string }) {
        const s = cast(own, who, pos, yaw, o);
        here.set(who, s);
        return s;
      },
      bag(i: number, pos: Vec3 | null, yaw = 0) {
        const bend = i % 3 === 2,
          set = bend ? soft : hard,
          k = bend ? (i / 3) | 0 : i - ((i / 3) | 0);
        if (pos) set.put(k, pos, quat.fromYaw(yaw), 1, rgb(COLORS[i]));
        else set.hide(k);
      },
      set(
        name: string,
        S: Site,
        who: Folk[],
        at: typeof WAIT,
        bag: (i: number) => [number, number] | null,
        v: [number, number],
      ) {
        if (scene === name) return;
        F.clear();
        scene = name;
        const foot = (r: number, a: number) => onGround(m, S.at(r, 0.3, a));
        for (const w of who) F.stand(w, foot(...at[w]), S.yaw + Math.PI / 2);
        for (let i = 0; i < 9; i++) {
          const q = bag(i);
          F.bag(i, q && foot(...q), S.yaw + Math.PI / 2 + ((i * 0.37) % 0.5) - 0.25);
        }
        van.to(foot(...v), S.yaw);
      },
      /** `n` have been driven already */
      union(n: number) {
        F.set(
          `union ${n}`,
          U,
          [...RIDERS.slice(n), 'folake', 'tunde'],
          WAIT,
          i => (i < 3 * n ? null : [2.9 + (i % 2 ? 0.2 : -0.1), 3.3 - 0.65 * i]),
          [0, -13],
        );
      },
      /** the ride of number `n` arrives */
      home(n: number) {
        F.set(
          `home ${n}`,
          D,
          ['tunde', ...RIDERS.slice(0, n), ...(n > 1 ? ['folake' as const] : [])],
          DOOR,
          i => (i < 3 * n + 3 ? [8.8 - (i % 2) * 0.25, 6.6 + 0.62 * i] : null),
          [5.6, 8.2],
        );
      },
      wave() {
        for (const s of here.values()) if (s.p) s.p.wave = true;
      },
    };
  m.cleanup(F.clear);
  return F;
}

type Family = ReturnType<typeof family>;

// ---------------------------------------------------------------- what Simi wants to see
/** Four things she does not believe in yet. Each one counts after two seconds beside it at 40 or less; whoever rushes
 *  past has shown her nothing. The tower comes out behind the roof of Union Station between University and Bay. */
function checklist(m: MissionRun, T: Tally, C: MissionCourse, show: ReturnType<typeof readout>) {
  const { ctx } = m,
    H = ctx.hud,
    small = core(m).streets.fitted,
    path = new Path(C.pts),
    [flatiron, jarvis, palms, carlton, sherbourne] = inOrder(m, C, [
      'flatiron',
      'front-jarvis',
      'allan-gardens',
      'jarvis-carlton',
      'carlton-sherbourne',
    ]),
    zones = [
      small ? [6, 130] : [115, 285],
      [flatiron - 75, flatiron + 25],
      [palms - 70, palms + 60],
      [carlton, sherbourne + 40],
    ],
    t = [0, 0, 0, 0],
    L = { /** metres from Union */ s: 0, flatiron, jarvis, carlton };
  // the 506 comes the other way as soon as you are on Carlton
  const rails = new Path(m.course(['carlton-sherbourne', 'jarvis-carlton'], { rails: true }).pts),
    car = railcar(m, rails, { route: '506', to: 'CARLTON to High Park', seed: 506 });
  let x = 31,
    v = 0;
  const beside = () =>
    [car.actor.agent, ...ctx.traffic.agents].some(a => a.kind === 'streetcar' && flat(a.pos, ctx.player.pos) < 30);
  m.onUpdate(dt => {
    const p = ctx.player,
      kmh = Math.abs(p.speed) * 3.6,
      f = path.find(p.pos[0], p.pos[2], L.s, 40, 200);
    if (f.d < 60) L.s = Math.max(L.s, f.s);
    const s = L.s;
    let on = -1,
      soon = false;
    const want =
      s > carlton - 20 && x < rails.length - 1
        ? Math.min(7.5, Math.max(0, (room(m, rails.at(x), rails.yaw(x), car.actor) - 3) * 0.7))
        : 0;
    v += clamp(want - v, -2 * dt, 1.1 * dt);
    x = Math.min(rails.length, x + v * dt);
    car.put(x, v, false, dt);
    zones.forEach(([a, b], i) => {
      if (T.list[i]) return;
      if (s > b) {
        T.list[i] = 2;
        H.toast(`${LIST[i][1]}: no idea`, 'Too fast to check', 4);
        ctx.audio.play('back');
        return;
      }
      if (s > a - 90) soon = true;
      if (s >= a && (i < 3 || beside())) on = i;
    });
    if (on >= 0 && m.clock.running && kmh < SLOW && (t[on] += dt) > 2) {
      T.list[on] = 1;
      H.toast(`${LIST[on][1]}: real`, `${seen(T)} of 4`, 4);
      ctx.audio.play('photo-shutter');
      on = -1;
    }
    m.advice.cap = soon ? 10.4 : undefined;
    m.hint(on === 0 ? 'lookBack' : null, 'Look back at it');
    if (on >= 0) show(LIST[on][0], t[on] / 2, kmh > SLOW);
    else show(`Simi ${seen(T)} of 4`, seen(T) / 4);
  });
  m.cleanup(() => {
    m.advice.cap = undefined;
  });
  return L;
}

/** He looks at his phone and not at the street, notices, steps back and apologizes. It is that kind of city. */
function apology(m: MissionRun, C: MissionCourse, L: { s: number }, s0: number): { met: boolean } {
  const { ctx } = m,
    q = curb(m, C, s0, 1, 0.7),
    A = { met: false };
  let id = 0,
    phase = 0,
    t = 0;
  m.on({ on: 'near-miss', nth: 0 }, e => {
    if (e.other === 'person') A.met = true;
  });
  if (!q) return A;
  m.onUpdate(dt => {
    const p = ctx.player,
      v = Math.abs(p.speed),
      d = q.s - L.s;
    t += dt;
    if (!id && d > 0 && d < 160) {
      id = person(m, q.pos, q.yaw, { look: 'office' });
      const g = figure(m, id);
      if (g) g.stance = 'phone';
    }
    if (phase === 0 && d > 2 && v > 5 && d / v < 3) {
      phase = 1;
      t = 0;
      const c = C.at(L.s),
        off = (p.pos[0] - c.pos[0]) * Math.cos(c.yaw) - (p.pos[2] - c.pos[2]) * Math.sin(c.yaw);
      walk(m, id, onGround(m, C.at(q.s, off + p.dims.width / 2 + 1.05).pos), q.yaw);
    }
    if (phase === 1 && (d < -2 || t > 5)) {
      phase = 2;
      walk(m, id, q.pos, q.yaw);
      if (d < 0) {
        A.met = true;
        ctx.audio.play('shout', { pos: q.pos, gain: 0.7 });
      }
    }
  });
  return A;
}

// ---------------------------------------------------------------- the mission
const M17: MissionDef = {
  ...dossier('M17'),
  reward: 'a spare key; it fits one door in the city',
  intro(m) {
    // the bags, what they came to see, and what they are supposed to fit into
    const u = m.at('york-front', 'front-jarvis'),
      U = around(u.curb, u.yaw),
      // the tower stands behind Union: from the other side of Front Street it can be seen above the roof
      [x, y, z] = onGround(m, core(m).streets.fitted ? U(3, 0, 5) : [-150, 5, 727]);
    return shots(m, [
      { s: 1.4, from: U(4.4, 0.55, 5.4), to: U(4.1, 0.6, 4.3), look: U(2.6, 0.6, -2), fov: 36 },
      { s: 1.3, from: [x, y + 1.6, z], to: [x - 1.8, y + 1.65, z + 0.5], look: [-733.9, 235, 918.6], fov: 52 },
      { s: 1.3, from: [-3.4, 1.25, -4.2], to: [-2.9, 1.2, -3.4], look: [1.2, 0.95, 0.6], fov: 44, local: true },
    ]);
  },
  outro(m) {
    const [x, y, z, yaw] = m.state.hall as number[],
      L = around([x, y, z], yaw);
    return shots(m, [
      { s: 60, from: L(-0.78, 1.62, 0.75), to: L(-0.95, 1.8, 9), look: L(-SHAFT, HEAD + 0.12, DEEP), fov: 32 },
    ]);
  }, // the numbers above the elevator
  async run(m) {
    honest(m);
    const { ctx } = m,
      M = core(m),
      S = M.streets,
      small = S.fitted,
      H = ctx.hud,
      goal: MissionPlace = small ? 'wellesley-bleecker' : HOME,
      u = m.at('york-front', 'front-jarvis'),
      h = S.stand(goal, headingTo(S.where(small ? 'sherbourne-wellesley' : 'wellesley-bleecker'), S.where(goal))),
      U = site(u.curb, u.yaw),
      D = site(h.curb, h.yaw);
    const T: Tally = { list: [0, 0, 0, 0], ronke: 100, fast: false, hits: 0 };
    m.use({
      save: () => structuredClone(T),
      load: s => {
        Object.assign(T, structuredClone(s));
      },
    });
    const fam = family(m, U, D),
      bar = readout(m, 'ride'),
      show: typeof bar = (label, value, warn) => bar(m.clock.running ? label : null, value, warn),
      seat = onGround(m, U.at(1.5, 0.3, -0.1)),
      shut = () => ctx.audio.play('thud', { pos: around(ctx.player.pos, ctx.player.yaw)(1, 0.8, 0), gain: 0.8 });
    porch(m, D);
    let wreck = false;
    m.on({ on: 'collision', nth: 0 }, e => {
      if (m.clock.running && e.speed > WRECK && e.other !== 'ground' && e.other !== 'person') wreck = true;
    });
    m.onUpdate(() => {
      if (wreck) m.fail('They took the subway');
    });
    /** the sun goes on from where it is, unless it has no business there */
    const light = (from: number, to: number, seconds: number) => {
      const now = ctx.r.env.hour;
      if (now < from - 0.01 || now > to) m.sky({ hour: from });
      m.sky({ hour: to, seconds });
    };
    /** the next one gets in while the others look on */
    const pick = async (n: number) => {
      fam.union(n);
      const who = fam.of(RIDERS[n]),
        { heard } = (m as Run).ses,
        key = `seat ${n}`;
      if (!heard.has(key)) {
        heard.add(key);
        still(m);
        who?.to(seat, U.yaw + Math.PI / 2);
        m.on({ after: 3 }, () => who?.sit());
        await glance(m, [
          { s: 3.6, from: U.at(-3.3, 1.2, 4.4), to: U.at(-2.9, 1.25, 3.6), look: U.at(2.2, 1.0, -0.2), fov: 44 },
        ]);
        still(m, false);
      }
      who?.remove();
      shut();
      fam.wave();
      m.clock.running = true;
    };
    const home = (via: string[]) => {
      m.on({ near: D.pos, r: 260 }, () => fam.home(ride));
      return m.drive(goal, {
        via: small ? via : [...via, 'wellesley-bleecker'],
        stop: true,
        radius: 9,
        arriving: 'Stop at the door',
      });
    };
    const verdict = () =>
      [
        seen(T) > 3
          ? 'Everything on the list is real'
          : seen(T)
            ? 'Some of it was a blur'
            : 'Would like to see it again, slower',
        T.ronke >= 90 ? 'Did not hold on to the door once' : 'Held on to the door',
        T.fast
          ? T.hits
            ? 'Faster than his father. Louder, too'
            : 'Has said nothing for two minutes. It went well'
          : 'Faster than the bus, he says',
      ][ride];
    /** out, over to the others, and back to Union, which nobody has to watch */
    const arrive = async () => {
      m.clock.running = false;
      still(m);
      fam.home(ride);
      const c = around(ctx.player.pos, ctx.player.yaw),
        who = fam.stand(RIDERS[ride], onGround(m, c(1.5, 0.3, -0.1)), ctx.player.yaw - Math.PI / 2);
      who.to(onGround(m, D.at(DOOR[RIDERS[ride]][0], 0.3, DOOR[RIDERS[ride]][1])), D.yaw + Math.PI / 2);
      shut();
      H.toast(['Simi', 'Mama Ronke', 'Kayode'][ride], verdict(), 4);
      await glance(
        m,
        [{ s: 4.2, from: c(-3.4, 1.35, 4.8), to: c(-2.8, 1.4, 4.0), look: D.at(6, 1.5, 1.6), fov: 46 }],
        1.8,
      );
      if (ride > 1) return;
      const off = ctx.bus.on('teleport', () => {
        off();
        fam.union(++ride);
        m.sky({ hour: ride > 1 ? 19 : 18.3 });
      });
      m.cleanup(off);
      await ctx.travel(U.pos, U.yaw);
      still(m, false);
    };
    /** nothing above 0.35 g, and red lights exist */
    const gently = () => {
      softly(m, 47);
      const g = comfort(m, { limit: JOLT, hold: 0.22, event: 'jolt', rest: 1.2 });
      let on = 0;
      m.onUpdate(dt => {
        if (m.clock.running) on += dt;
        show(`Gentle ${T.ronke}`, g.g / JOLT, g.g > JOLT * 0.85);
      });
      m.on({ on: 'jolt', nth: 0, when: () => m.clock.running && on > 2 }, () => {
        T.ronke = Math.max(0, T.ronke - 5);
        ctx.audio.play('back', { gain: 0.6 });
      });
      chat(m, 'luggage', { when: () => T.ronke < 100 }, [['MAMA RONKE', 'I am not luggage.']], 5);
    };
    let ride = m.state.ride ?? 0;

    if (m.fresh) {
      // Simi is on her way to the door while the others look at the car
      M.put(U.pos, U.yaw, 0);
      fam.union(0);
      const her = fam.of('simi')!;
      m.on({ after: 0.5 }, () => her.to(seat, U.yaw + Math.PI / 2));
      m.on({ after: 3.3 }, () => her.sit());
      m.on({ when: () => ctx.camera.mode !== 'scripted' }, () => {
        her.remove();
        shut();
        fam.wave();
      });
    }
    m.cue('start');
    await m.stage("Show Simi it's real", async () => {
      light(17.6, 18.2, 300);
      stopsAtRed(m);
      const C = m.course('M17a'),
        L = checklist(m, T, C, show),
        A = apology(m, C, L, L.jarvis + 620 * (C.length / 3319));
      m.cue('Simi, Front St', { when: () => T.list[0] > 0 });
      m.cue('Simi, near-miss', { when: () => A.met });
      chat(m, 'list', { when: () => L.s > L.flatiron - 330 }, [
        ['SIMI', "Next on the list: a flat building. That can't be right."],
        ['BEV', 'Front and Church. Slow down for her, driver.'],
      ]);
      chat(m, 'flat', { when: () => T.list[1] === 1 }, [
        ['SIMI', "It isn't flat."],
        ['BEV', "It's not iron either."],
      ]);
      chat(m, 'palms', { when: () => T.list[2] === 1 }, [
        ['SIMI', 'Palm trees. Somebody made this list as a joke.'],
        ['BEV', "We keep the trees in a house. That's how we all get through February."],
      ]);
      chat(m, 'streetcar', { when: () => T.list[3] === 1 }, [
        ['SIMI', 'Is that a bus or a train?'],
        ['BEV', "Depends who's late."],
      ]);
      chat(m, 'blur', { when: () => T.list.includes(2) }, [['SIMI', "Too fast. I can't tick that."]], 6);
      await home(VIA[0]);
      chat(m, 'van', {}, [
        ['SIMI', 'The van is already here.'],
        ['BEV', "It always is. We've asked him how. He won't say."],
      ]);
      await arrive();
    });
    m.state.ride = ride;
    await m.stage('Take Mama Ronke to the water. Gently.', async () => {
      light(18.3, 18.6, 150);
      await pick(1);
      gently();
      chat(m, 'slowly', { after: 6 }, [
        ['MAMA RONKE', 'Slowly. I have been on two planes for fifteen hours. I want to remember the end of it.'],
      ]);
      await m.drive('york-queens-quay', { stop: true, radius: 10, arriving: 'Stop at the water' });
      m.clock.running = false;
      still(m);
      const told = m.cue('Mama Ronke, lake');
      if (small) await m.wait(5);
      else {
        const R = site(...WATER),
          her = cast(m, 'ronke', R.pos, R.yaw, { arms: 'o_phone' });
        await glance(
          m,
          [
            { s: 6.5, from: R.at(0.9, 1.75, -2.6), to: R.at(0.7, 1.72, -2.2), look: R.at(-0.3, 1.25, 8), fov: 40 },
            { s: 6, from: R.at(-2.2, 1.2, 4.2), to: R.at(-1.9, 1.25, 3.6), look: R.at(0.1, 1.3, 0), fov: 36 },
          ],
          5,
        );
        her.remove();
      }
      shut();
      still(m, false);
      await told;
    });
    await m.stage('Now home. Also gently.', async () => {
      light(18.6, 18.95, 260);
      m.clock.running = true;
      gently();
      let stood = 0;
      m.onUpdate(dt => {
        stood = Math.abs(ctx.player.speed) < 0.4 && m.left > 100 ? stood + dt : 0;
      });
      m.cue('Mama Ronke, stop-and-go', { when: () => stood > 2.2 });
      m.cue('Mama Ronke, stop-and-go', { left: 0.3 });
      chat(m, 'repair', { left: 0.55 }, [
        ['MAMA RONKE', 'Is the road broken?'],
        ['BEV', "It's being repaired."],
        ['MAMA RONKE', 'Since when?'],
        ['BEV', 'Since 1974.'],
      ]);
      await home(VIA[1]);
      await arrive();
    });
    m.state.ride = ride;
    await m.stage('Kayode. Once. Properly.', async () => {
      light(19, 19.3, 170);
      await pick(2);
      quiet(m, 0.25);
      m.cue('Kayode');
      let cool = 0,
        late = false;
      const bump = () => {
          if (cool > 0 || !m.clock.running) return;
          cool = 1;
          T.hits++;
          ctx.audio.play('back', { gain: 0.6 });
        },
        street = small ? {} : { road: 'Bay' };
      let there = small;
      m.on({ on: 'collision', nth: 0 }, e => {
        if (e.other !== 'ground' && e.speed > 0.8) bump();
      });
      m.on({ on: 'prop-hit', nth: 0 }, bump);
      m.on({ near: 'yonge-college', r: 60 }, () => {
        late = true;
      });
      m.on(street, () => {
        there = true;
      });
      stopsAtRed(m, () => T.fast || late || !there);
      m.on({ over: FAST, ...street, when: () => m.clock.running }, () => {
        T.fast = true;
        m.advice.cap = 13;
        if (!ctx.settings.reduceMotion) ctx.slowMo(0.35, 1);
        ctx.audio.play('whoosh');
        ctx.audio.play('checkpoint');
        m.cue('at 120');
      });
      chat(m, 'father', { on: 'collision', when: () => T.hits > 0 }, [['KAYODE', 'My father hits them slower.']], 5);
      chat(m, 'forty', { when: () => late && !T.fast }, [
        ['KAYODE', 'Was that fast?'],
        ['BEV', "For Bay Street? Nobody's seen third gear on it since 1988."],
      ]);
      m.onUpdate(dt => {
        cool -= dt;
        const kmh = Math.round(Math.abs(ctx.player.speed) * 3.6);
        if (T.fast || late)
          show(T.hits ? `${T.hits} ${T.hits > 1 ? 'dents' : 'dent'}` : 'No dents', 1 - T.hits / 2, T.hits > 0);
        else show(`${kmh} of ${FAST}`, kmh / FAST);
      });
      await home(VIA[2]);
      m.advice.cap = undefined;
      chat(m, 'live', {}, [
        ['KAYODE', 'Do you live in this car?'],
        ['BEV', 'Some nights, love.'],
      ]);
      await arrive();
    });
    still(m);
    m.objective('Come in for a minute');
    const L = site(D.at(15.55, small ? -30 : 0.1, 3), D.yaw - Math.PI / 2);
    m.state.hall = [...L.pos, L.yaw];
    skyline(m, !small);
    await lobby(m, fam, L, () =>
      m.finish({
        score: 25 * seen(T) + T.ronke + (T.fast ? 50 : 0) + Math.max(0, 50 - 25 * T.hits),
        lines: [
          ['Simi', `${seen(T)} of 4 are real`],
          ['Mama Ronke', `${T.ronke} of 100`],
          ['Kayode', T.fast ? (T.hits ? '120, and a noise' : '120. Once.') : 'Still curious'],
        ],
      }),
    );
    await balcony(m, fam, small ? site(D.at(24, 57, 10), D.yaw - 2.1) : site(...SILL));
    const { rank, data } = M.save;
    // the city has made up its mind about the driver: one rank up, whatever is missing
    if (M.save.first('m17')) M.save.gain(rank.next === null ? 2000 : Math.max(1000, rank.next - data.xp));
  },
};

export default M17;

// ---------------------------------------------------------------- bags
/** hard shell, four wheels, the handle still out; white where the instance has its colour */
function suitcase(b: MeshBuilder) {
  const I = quat.identity(),
    shell = stuff('plain', 0.4),
    black = rgb(0x17181a),
    rubber = stuff('plain', 0.6),
    bright = stuff('metal', 0.3);
  pebble(b, [0, 0.39, 0], [0.235, 0.33, 0.13], 0.16, shell, rgb(0xffffff));
  pebble(b, [0, 0.39, 0], [0.238, 0.333, 0.007], 0.16, stuff('metal', 0.5), black);
  for (const s of [-1, 1])
    for (let i = -3; i <= 3; i++)
      pebble(b, [i * 0.056, 0.39, s * 0.127], [0.013, 0.275, 0.008], 0.5, shell, rgb(0xeeeeee), I, 8, 8);
  for (const x of [-0.18, 0.18])
    for (const z of [-0.085, 0.085]) {
      pebble(b, [x, 0.026, z], [0.012, 0.026, 0.026], 0.9, rubber, black, I, 10, 6);
      b.box([x, 0.056, z], [0.017, 0.012, 0.017], rubber, black);
    }
  for (const x of [-0.11, 0.11])
    tube(
      b,
      [
        [x, 0.7, 0.07, 0.008],
        [x, 1.02, 0.07, 0.008],
      ],
      bright,
      rgb(0xb9bcc0),
      8,
      [0, 0, 1],
    );
  pebble(b, [0, 1.03, 0.07], [0.13, 0.014, 0.015], 0.6, rubber, black, I, 14, 6);
  pebble(b, [0, 0.735, 0], [0.08, 0.012, 0.014], 0.6, rubber, black, I, 12, 6);
}

/** the soft one that holds everything the scales at the airport had an opinion about */
function holdall(b: MeshBuilder) {
  const cloth = stuff('cloth', 0.85, 0.3),
    white = rgb(0xffffff),
    strap = rgb(0x8c8c8c),
    black = rgb(0x1b1b1d);
  pebble(b, [0, 0.2, 0], [0.34, 0.2, 0.17], 0.5, cloth, white);
  tube(
    b,
    [
      [-0.3, 0.392, 0, 0.004],
      [0, 0.402, 0, 0.004],
      [0.3, 0.392, 0, 0.004],
    ],
    stuff('metal', 0.4),
    black,
    6,
    [0, 0, 1],
  );
  for (const s of [-1, 1]) {
    for (const x of [-0.13, 0.13])
      tube(
        b,
        [
          [x, 0.06, s * 0.16, 0.012],
          [x, 0.2, s * 0.176, 0.012],
          [x, 0.33, s * 0.15, 0.012],
        ],
        cloth,
        strap,
        6,
        [1, 0, 0],
      );
    tube(
      b,
      [
        [-0.13, 0.33, s * 0.15, 0.012],
        [-0.09, 0.44, s * 0.09, 0.012],
        [0, 0.475, s * 0.05, 0.014],
        [0.09, 0.44, s * 0.09, 0.012],
        [0.13, 0.33, s * 0.15, 0.012],
      ],
      cloth,
      strap,
      8,
      [0, 0, 1],
    );
  }
}

// ---------------------------------------------------------------- the tower: way in, lobby, balcony
type Pair = [number, number];

const slab = (b: MeshBuilder, [x0, x1]: Pair, [y0, y1]: Pair, [z0, z1]: Pair, mat: number, color: number) =>
  b.box([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], mat, color);

/** the lobby as it looks through its doors from the street */
const GLASS: Draw = (c, W, H) => {
  const g = c.createLinearGradient(0, 0, 0, H),
    R = (x: number, y: number, w: number, h: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(W * x, H * y, W * w, H * h);
    };
  g.addColorStop(0, '#e9d6aa');
  g.addColorStop(0.5, '#cfb482');
  g.addColorStop(0.78, '#a98d62');
  g.addColorStop(1, '#4d4031');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  R(0.22, 0.3, 0.56, 0.47, '#7d4b2c');
  for (const x of [0.31, 0.55]) {
    R(x, 0.37, 0.14, 0.4, '#b9b3a6');
    R(x + 0.068, 0.37, 0.004, 0.4, '#4a463f');
  }
  R(0.04, 0.42, 0.12, 0.2, '#8f8b82');
  R(0.24, 0.13, 0.18, 0.025, '#fffbe8');
  R(0.56, 0.13, 0.18, 0.025, '#fffbe8');
  R(0.3, 0.78, 0.4, 0.2, 'rgba(255,240,205,.22)');
  for (const x of [0, 0.245, 0.49, 0.735, 0.98]) R(x, 0, 0.02, 1, '#22211f');
  R(0, 0, 1, 0.03, '#22211f');
  R(0, 0.17, 1, 0.022, '#22211f');
  R(0, 0.95, 1, 0.05, '#22211f');
  for (const x of [0.47, 0.515]) R(x, 0.52, 0.012, 0.18, '#d8d2c2');
};

/** What the city's data does not know: where one goes in. The towers here are named after places nobody in them comes
 *  from. */
function porch(m: MissionRun, D: Site) {
  const P = site(D.at(9.73, 0.04, 3), D.yaw - Math.PI / 2);
  place(
    m,
    'porch',
    b => {
      const plain = stuff('plain', 0.7);
      slab(b, [-2.3, 2.3], [2.95, 3.22], [0, 2.6], plain, rgb(0xa9a294));
      slab(b, [-2.2, 2.2], [2.935, 2.95], [0.1, 2.5], plain, rgb(0xe4e0d6));
      slab(b, [-2, 2], [-0.04, 0.012], [0, 2.4], stuff('plain', 0.95), rgb(0x3c3a37));
      slab(b, [-1.3, 1.3], [2.922, 2.936], [1, 1.25], stuff('light', 1, 0.42), rgb(0xffe9c8));
      for (const s of [-1, 1])
        tube(
          b,
          [
            [s * 2.1, -0.04, 2.4, 0.045],
            [s * 2.1, 2.95, 2.4, 0.045],
          ],
          stuff('metal', 0.45),
          rgb(0x4b4d50),
          12,
          [0, 0, 1],
        );
    },
    P.pos,
    P.yaw,
  );
  lamp(m, {
    type: 'spot',
    pos: P.at(0, 2.88, -1.1),
    dir: [0, -1, 0],
    color: [1, 0.86, 0.62],
    intensity: 260,
    radius: 9,
    inner: 0.9,
    outer: 1.45,
  });
  sign(m, { w: 3.2, h: 2.45, kind: 'lit', draw: GLASS, pos: P.at(0, 1.24, -0.03), yaw: P.yaw });
  sign(m, {
    w: 4.5,
    h: 0.25,
    draw: (c, W, H) => {
      c.fillStyle = '#38281c';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#e2c98e';
      words(c, ['T H E   M O O S E   J A W'], W * 0.1, H * 0.12, W * 0.8, H * 0.76, { weight: 700, lead: 1 });
    },
    pos: P.at(0, 3.085, -2.61),
    yaw: P.yaw,
  });
}

/** half width and half depth of the lobby, its height, the two shafts left and right of the middle, half their opening,
 *  the height of the doors. Built 1974, painted 1991 */
const HALF = 3.5,
  DEEP = 2.7,
  TOP = 2.62,
  SHAFT = 0.98,
  GAP = 0.52,
  HEAD = 2.12;

function hall(b: MeshBuilder) {
  const I = quat.identity(),
    r = seeded(1974),
    cream = rgb(0xd6cbb0),
    brown = rgb(0x5a3826),
    dark = rgb(0x191715),
    alu = rgb(0xc4c1ba),
    gloss = stuff('plain', 0.2),
    matt = stuff('plain', 0.65),
    steel = stuff('brushed'),
    wood = stuff('varnish', 0.3, 0.2),
    D = -DEEP,
    back = D - 0.24,
    side = (s: number, x0: number, x1: number): Pair => (s > 0 ? [x0, x1] : [-x1, -x0]);
  slab(b, [-HALF, HALF], [-0.1, 0], [D, DEEP], stuff('terrazzo'), rgb(0xb9ae9b));
  slab(b, [-HALF, HALF], [TOP, TOP + 0.1], [D, DEEP], matt, rgb(0xd5d0c2));
  slab(b, [-HALF, HALF], [0, TOP], [DEEP, DEEP + 0.1], matt, cream);
  slab(b, [-1.1, 1.1], [0, 0.012], [0.9, 2.6], stuff('cloth', 0.95, 0.1), rgb(0x3a2f2a));
  for (let x = 0.4 - HALF; x < HALF; x += 0.6)
    slab(b, [x - 0.012, x + 0.012], [TOP - 0.006, TOP], [D, DEEP], matt, rgb(0xa19c8f));
  for (let z = 0.3 - DEEP; z < DEEP; z += 0.6)
    slab(b, [-HALF, HALF], [TOP - 0.005, TOP], [z - 0.012, z + 0.012], matt, rgb(0xa19c8f));
  for (const s of [-1, 1]) {
    slab(b, side(s, HALF, HALF + 0.1), [0, 1.08], [D, DEEP], gloss, brown);
    slab(b, side(s, HALF, HALF + 0.1), [1.08, TOP], [D, DEEP], matt, cream);
    slab(b, side(s, HALF - 0.022, HALF), [1.06, 1.13], [D, DEEP], wood, rgb(0x6d4226));
    slab(b, side(s, HALF - 0.012, HALF), [0, 0.1], [D, DEEP], gloss, dark);
  }
  for (const x of [-1.5, 1.5]) {
    slab(b, [x - 0.62, x + 0.62], [TOP - 0.05, TOP], [-0.17, 0.17], stuff('metal', 0.5), rgb(0xe8e6e0));
    slab(b, [x - 0.6, x + 0.6], [TOP - 0.056, TOP - 0.05], [-0.15, 0.15], stuff('light', 1, 0.5), rgb(0xfdf4e0));
  }
  // the wall with the elevators, their frames, the plate with the button that everybody presses twice
  for (const [x0, x1, y0] of [
    [-HALF, -SHAFT - GAP, 0],
    [GAP - SHAFT, SHAFT - GAP, 0],
    [SHAFT + GAP, HALF, 0],
    [-SHAFT - GAP, GAP - SHAFT, HEAD],
    [SHAFT - GAP, SHAFT + GAP, HEAD],
  ])
    slab(b, [x0, x1], [y0, TOP], [back, D], stuff('tile', 0.17), rgb(0x8a5632));
  for (const c of [-SHAFT, SHAFT]) {
    for (const s of [-1, 1])
      slab(b, [c + s * (GAP + 0.03) - 0.045, c + s * (GAP + 0.03) + 0.045], [0, HEAD], [back, D + 0.02], steel, alu);
    slab(b, [c - GAP - 0.075, c + GAP + 0.075], [HEAD - 0.005, HEAD + 0.07], [back, D + 0.021], steel, alu);
  }
  slab(b, [-0.06, 0.06], [0.96, 1.2], [D, D + 0.01], steel, alu);
  pebble(b, [0, 1.12, D + 0.012], [0.017, 0.017, 0.006], 0.9, stuff('light', 1, 0.14), rgb(0xffb35a), I, 14, 8);
  pebble(b, [0, 1.05, D + 0.012], [0.017, 0.017, 0.006], 0.9, stuff('plain', 0.3), rgb(0xe9e4d6), I, 14, 8);
  // the cabin of the one that works
  const cx = -SHAFT,
    end = back - 1.42,
    w = 0.74;
  slab(b, [cx - w, cx + w], [-0.1, 0], [end, back], stuff('plain', 0.55), rgb(0x3f3833));
  slab(b, [cx - w, cx + w], [2.24, 2.3], [end, back], steel, alu);
  slab(b, [cx - 0.45, cx + 0.45], [2.225, 2.24], [back - 1.1, back - 0.3], stuff('light', 1, 0.5), rgb(0xfff0d2));
  slab(b, [cx - w, cx + w], [0, 2.24], [end - 0.04, end], wood, rgb(0x94663c));
  tube(
    b,
    [
      [cx - w + 0.08, 0.92, end + 0.05, 0.016],
      [cx + w - 0.08, 0.92, end + 0.05, 0.016],
    ],
    steel,
    alu,
    10,
    [0, 0, 1],
  );
  for (const s of [-1, 1]) {
    const x = cx + s * w;
    slab(b, s > 0 ? [x, x + 0.04] : [x - 0.04, x], [0, 2.24], [end, back], wood, rgb(0x94663c));
    tube(
      b,
      [
        [x - s * 0.05, 0.92, back - 0.12, 0.016],
        [x - s * 0.05, 0.92, end + 0.12, 0.016],
      ],
      steel,
      alu,
      10,
    );
  }
  // left: ninety-eight mailboxes. Right: the heating, which comes on when the landlord says so, and a plant that needs
  // nobody
  slab(b, [-HALF, 0.05 - HALF], [1.18, 1.96], [-1.5, 0.58], steel, rgb(0x8f8b83));
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 14; i++) {
      const y = 1.24 + j * 0.106,
        z = -1.43 + i * 0.146;
      slab(
        b,
        [0.05 - HALF, 0.058 - HALF],
        [y, y + 0.094],
        [z, z + 0.133],
        steel,
        rgb(r() < 0.06 ? 0x8d6b3a : 0xb7b3aa, 0.9 + 0.1 * r()),
      );
      pebble(
        b,
        [0.06 - HALF, y + 0.05, z + 0.112],
        [0.004, 0.007, 0.007],
        0.9,
        stuff('metal', 0.3),
        rgb(0xd8c48a),
        I,
        6,
        4,
      );
    }
  for (let i = 0; i < 17; i++)
    pebble(
      b,
      [HALF - 0.085, 0.45, -0.56 + i * 0.07],
      [0.055, 0.31, 0.027],
      0.4,
      stuff('plain', 0.35),
      rgb(0xcfc6ae),
      I,
      12,
      8,
    );
  tube(
    b,
    [
      [HALF - 0.085, 0, 0.66, 0.018],
      [HALF - 0.085, 0.2, 0.66, 0.018],
      [HALF - 0.085, 0.24, 0.58, 0.018],
    ],
    stuff('plain', 0.35),
    rgb(0xcfc6ae),
    10,
    [1, 0, 0],
  );
  lathe(
    b,
    [HALF - 0.45, 0, D + 0.45],
    [
      [0, 0],
      [0.15, 0],
      [0.2, 0.34],
      [0.21, 0.36],
      [0.19, 0.36],
      [0.18, 0.3],
      [0, 0.3],
    ],
    stuff('plain', 0.45),
    rgb(0xa5492e),
    20,
  );
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4,
      k = 0.05 + 0.007 * i,
      q = quat.mul(quat.fromYaw(a), quat.axis([1, 0, 0], -0.1 - 0.02 * i)),
      h = 0.3 + 0.12 * r();
    pebble(
      b,
      v3.add([HALF - 0.45 + Math.sin(a) * k, 0.28, D + 0.45 + Math.cos(a) * k], quat.rot(q, [0, h, 0])),
      [0.032, h, 0.006],
      0.55,
      stuff('plain', 0.35),
      rgb(i % 3 ? 0x3f6a3a : 0x5c8449),
      q,
      8,
      10,
    );
  }
}

/** the row of numbers above the elevator. There is no thirteen, so the nineteenth floor is the eighteenth, and
 *  everybody has agreed not to mention it */
const FLOORS = [
    'G',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '10',
    '11',
    '12',
    '14',
    '15',
    '16',
    '17',
    '18',
    '19',
    '20',
    '21',
  ],
  HIGH = FLOORS.indexOf('19');

const floors =
  (k: number): Draw =>
  (c, W, H) => {
    c.fillStyle = '#120d09';
    c.fillRect(0, 0, W, H);
    const w = (W * 0.97) / FLOORS.length;
    FLOORS.forEach((f, i) => {
      c.fillStyle = i === k ? '#ffc873' : '#30251a';
      words(c, [f], W * 0.015 + w * i, H * 0.12, w, H * 0.76, { size: H * 0.6, weight: 700, lead: 1 });
    });
  };

const BROKEN: Draw = (c, W, H) => {
  c.fillStyle = '#efe9da';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#b3271e';
  words(c, ['OUT OF', 'ORDER'], W * 0.08, H * 0.06, W * 0.84, H * 0.4, { weight: 800, lead: 1 });
  c.fillStyle = '#26262a';
  words(c, ['Parts are on order.', 'The management', 'May 1986'], W * 0.1, H * 0.54, W * 0.8, H * 0.36, {
    weight: 500,
  });
  c.fillStyle = 'rgba(222,205,150,.75)';
  for (const x of [0.12, 0.72]) c.fillRect(W * x, -1, W * 0.16, H * 0.055);
};

const SIX: Draw = (c, W, H) => {
  c.fillStyle = '#b9b4a8';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = c.fillStyle = '#2a2622';
  c.lineWidth = 0.25;
  c.strokeRect(0.7, 0.7, W - 1.4, H - 1.4);
  words(c, ['MAXIMUM', '6 PERSONS'], W * 0.1, H * 0.12, W * 0.8, H * 0.56, { weight: 800, lead: 1.05 });
  words(c, ['454 KG · 1974'], W * 0.1, H * 0.7, W * 0.8, H * 0.18, { weight: 500 });
};

/** cork, and what the building has to say */
const NOTICES: Draw = (c, W, H) => {
  c.fillStyle = '#a27a4c';
  c.fillRect(0, 0, W, H);
  const r = seeded(9);
  c.globalAlpha = 0.25;
  for (let i = 0; i < 700; i++) {
    c.fillStyle = r() < 0.5 ? '#6f4d2a' : '#c79d68';
    c.fillRect(r() * W, r() * H, 0.6, 0.5);
  }
  c.globalAlpha = 1;
  const note = (
    x: number,
    y: number,
    w: number,
    h: number,
    tilt: number,
    paper: string,
    rows: string[],
    ink = '#26262a',
  ) => {
    c.save();
    c.translate(W * x, H * y);
    c.rotate(tilt);
    c.fillStyle = paper;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    words(c, rows, w * 0.07, h * 0.12, w * 0.86, h * 0.76);
    c.fillStyle = '#c0392b';
    c.beginPath();
    c.arc(w / 2, 1.4, 0.8, 0, 7);
    c.fill();
    c.restore();
  };
  note(0.05, 0.08, 32, 24, -0.03, '#f4efe2', ['HEAT:', 'SEPTEMBER 15.', 'NOT BEFORE.']);
  note(0.4, 0.1, 27, 18, 0.05, '#f6e27a', ['LAUNDRY:', '2 OF 8 WORK']);
  note(0.7, 0.07, 30, 40, -0.02, '#fbf8f0', ['WELCOME', 'ADEYEMI', 'FAMILY', '1904'], '#1f4a8a');
  note(0.37, 0.52, 30, 20, -0.06, '#f2c9c0', ['LOST:', 'ONE MITTEN (LEFT)']);
  note(0.07, 0.56, 28, 26, 0.04, '#e9f0e4', ['CHESS, TUESDAYS', 'BRING A CHAIR']);
};

/** enamel, two handles, forty years of Sundays; and what is in it */
function pot(b: MeshBuilder) {
  const enamel = stuff('plain', 0.16),
    cream = rgb(0xe9dfc6),
    navy = rgb(0x1f2f57);
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0],
      [0.1, 0],
      [0.122, 0.012],
      [0.128, 0.05],
      [0.128, 0.148],
    ],
    enamel,
    cream,
    40,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.128, 0.148],
      [0.135, 0.153],
      [0.134, 0.159],
      [0.123, 0.158],
    ],
    enamel,
    navy,
    40,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.123, 0.158],
      [0.121, 0.112],
    ],
    enamel,
    cream,
    40,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.122, 0.118],
      [0.06, 0.119],
      [0, 0.119],
    ],
    stuff('plain', 0.12),
    rgb(0x9a3d12),
    40,
  );
  for (const s of [-1, 1])
    tube(
      b,
      [
        [s * 0.124, 0.122, -0.04, 0.0065],
        [s * 0.158, 0.128, -0.036, 0.007],
        [s * 0.168, 0.13, 0, 0.007],
        [s * 0.158, 0.128, 0.036, 0.007],
        [s * 0.124, 0.122, 0.04, 0.0065],
      ],
      enamel,
      navy,
      10,
    );
}

const lid = (b: MeshBuilder) => {
  const enamel = stuff('plain', 0.16),
    navy = rgb(0x1f2f57);
  lathe(
    b,
    [0, 0, 0],
    [
      [0, 0.004],
      [0.126, 0],
      [0.133, 0.002],
    ],
    enamel,
    rgb(0xe9dfc6),
    40,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.133, 0.002],
      [0.131, 0.009],
      [0.1, 0.021],
      [0.05, 0.032],
      [0.013, 0.036],
    ],
    enamel,
    rgb(0xe9dfc6),
    40,
  );
  lathe(
    b,
    [0, 0, 0],
    [
      [0.013, 0.036],
      [0.011, 0.046],
      [0.02, 0.054],
      [0.018, 0.067],
      [0, 0.071],
    ],
    enamel,
    navy,
    20,
  );
};

/** on a red ribbon around the knob of the lid, so that it cannot be forgotten */
function key(b: MeshBuilder) {
  const brass = stuff('metal', 0.28),
    gold = rgb(0xc9a24e),
    red = rgb(0xa8231c),
    Z: Vec3 = [0, 0, 1],
    ring = (y: number, R: number, r: number, color: number, mat: number) =>
      tube(
        b,
        Array.from({ length: 17 }, (_, i) => {
          const a = (i / 16) * 2 * Math.PI;
          return [Math.sin(a) * R, y + Math.cos(a) * R, 0, r] as [number, number, number, number];
        }),
        mat,
        color,
        8,
        Z,
      );
  tube(
    b,
    [
      [0, 0.052, 0.122, 0.0022],
      [0, 0.034, 0.07, 0.0022],
      [0, 0.016, 0.022, 0.0022],
      [0, 0.004, -0.004, 0.0022],
      [0, -0.012, -0.01, 0.0022],
      [0, -0.03, -0.004, 0.0022],
    ],
    stuff('cloth', 0.8, 0.2),
    red,
    6,
    [1, 0, 0],
  );
  ring(-0.044, 0.0125, 0.0026, gold, brass);
  tube(
    b,
    [
      [0, -0.056, 0, 0.0034],
      [0, -0.1, 0, 0.0034],
      [0, -0.103, 0, 0],
    ],
    brass,
    gold,
    10,
    Z,
  );
  for (const [y, l] of [
    [-0.09, 0.011],
    [-0.097, 0.008],
  ])
    b.box([l / 2, y, 0], [l / 2, 0.0024, 0.0012], brass, gold);
}

/** rolled up, dark green, hanging from her arm by its hook: the forecast said nothing, which she did not believe */
function umbrella(b: MeshBuilder) {
  tube(
    b,
    [
      [0.05, -0.05, 0, 0.009],
      [0.05, -0.005, 0, 0.009],
      [0.02, 0.03, 0, 0.009],
      [-0.012, 0.005, 0, 0.009],
      [-0.012, -0.14, 0, 0.009],
    ],
    stuff('varnish', 0.3, 0.2),
    rgb(0x7a4a26),
    10,
    [0, 0, 1],
  );
  lathe(
    b,
    [-0.012, -0.8, 0],
    [
      [0.004, 0],
      [0.011, 0.05],
      [0.027, 0.2],
      [0.035, 0.42],
      [0.026, 0.6],
      [0.013, 0.67],
    ],
    stuff('cloth', 0.7, 0.5),
    rgb(0x1d4a38),
    14,
  );
  tube(
    b,
    [
      [-0.012, -0.86, 0, 0.003],
      [-0.012, -0.8, 0, 0.004],
    ],
    stuff('metal', 0.3),
    rgb(0xb9bcc0),
    6,
    [0, 0, 1],
  );
}

/** how high above the floor her hands are, and with them the handles of the pot */
const HANDS = 0.948;

/** Bev, in person. She has brought soup, a key and an opinion on elevators. `done` is called as soon as the doors have
 *  closed. */
async function lobby(m: MissionRun, fam: Family, L: Site, done: () => void) {
  const { ctx } = m,
    H = ctx.hud,
    talk = core(m).talk,
    Q = quat.fromYaw(L.yaw),
    door = DEEP + 0.12,
    turn = L.yaw + Math.PI,
    off = m.onUpdate(() => {
      (talk as unknown as { silence: number }).silence = 0;
      if (ctx.input.pressed('confirm')) talk.clear();
    }); // nobody rings who stands in front of you
  await H.fade(1, 0.5);
  m.sky({ hour: 21 });
  fam.clear();
  place(m, 'lobby', hall, L.pos, L.yaw);
  floor(m, L.pos[1], (x, z) => Math.hypot(x - L.pos[0], z - L.pos[2]) < 7);
  for (const r of [-1.5, 1.5])
    lamp(m, {
      type: 'spot',
      pos: L.at(r, TOP - 0.08, 0),
      dir: [0, -1, 0],
      color: [1, 0.93, 0.8],
      intensity: 330,
      radius: 9,
      inner: 1.1,
      outer: 1.5,
    });
  lamp(m, { pos: L.at(0.5, 1.9, -2.2), color: [1, 0.92, 0.82], intensity: 60, radius: 8 });
  const inside = lamp(m, {
    type: 'spot',
    pos: L.at(-SHAFT, 2.2, door + 0.75),
    dir: [0, -1, 0],
    color: [1, 0.87, 0.68],
    intensity: 0,
    radius: 5,
    inner: 1.1,
    outer: 1.5,
  });
  const above = sign(m, {
      w: 1.02,
      h: 0.1,
      kind: 'lit',
      draw: floors(0),
      pos: L.at(-SHAFT, HEAD + 0.17, DEEP - 0.012),
      yaw: L.yaw,
    }),
    leaf = copies(m, 'lift-door', 4, b =>
      slab(b, [-0.265, 0.265], [0, HEAD], [-0.015, 0.015], stuff('brushed'), rgb(0xb4b0a7)),
    );
  sign(m, { w: 0.3, h: 0.4, draw: BROKEN, pos: L.at(SHAFT + 0.03, 1.5, door - 0.019), yaw: L.yaw });
  sign(m, { w: 0.2, h: 0.15, draw: SIX, pos: L.at(-0.24, 1.62, DEEP - 0.006), yaw: L.yaw });
  sign(m, { w: 1.15, h: 0.8, draw: NOTICES, pos: L.at(HALF - 0.012, 1.62, -0.05), yaw: L.yaw - Math.PI / 2 });
  // the family has come in behind the driver
  const bev = cast(m, 'bev', L.at(-0.05, 0, 0.75), turn, { arms: 'o_push' }),
    at = (w: Folk, r: number, a: number, yaw: number, stance = 'idle', arms = '') => {
      const p = L.at(r, 0, a),
        s = fam.of(w);
      if (s) {
        s.at(p, yaw);
        s.pose(stance, arms);
      } else fam.stand(w, p, yaw, { stance, arms });
    };
  at('ronke', -0.95, -0.75, L.yaw + 0.2);
  at('tunde', -2.55, -0.35, L.yaw - 0.2);
  at('folake', -2.2, 0.35, L.yaw - 0.1);
  at('simi', -1.75, -0.95, L.yaw);
  at('kayode', -2.75, 0.75, L.yaw + 1.5, 'wait');
  for (let i = 0; i < 9; i++)
    fam.bag(i, i < 4 ? L.at(-3.05 + (i % 2) * 0.55, 0, 1.35 + (i >> 1) * 0.45) : null, L.yaw + 0.3 * i);
  const kit = {
      pot: copies(m, 'soup-pot', 1, pot),
      lid: copies(m, 'pot-lid', 1, lid),
      key: copies(m, 'spare-key', 1, key),
      umbrella: copies(m, 'umbrella', 1, umbrella),
    },
    tag = sign(m, {
      w: 0.034,
      h: 0.05,
      draw: (c, W, h) => {
        c.fillStyle = '#f1e7cd';
        c.fillRect(0, 0, W, h);
        c.fillStyle = '#26345c';
        words(c, ['1904'], W * 0.08, h * 0.3, W * 0.84, h * 0.4, { weight: 700 });
      },
    });
  let open = 0,
    want = 0,
    lift = 0,
    up = 0;
  m.onUpdate(dt => {
    open = clamp(open + clamp(want - open, -dt / 1.7, dt / 1.7));
    inside.intensity = 260 * open;
    const wide = smoothstep(0, 1, open) * 0.5;
    [-SHAFT, SHAFT].forEach((c, i) =>
      [-1, 1].forEach((s, k) => leaf.put(i * 2 + k, L.at(c + s * (0.262 + (i ? 0 : wide)), 0, door), Q)),
    );
    const b = bev.p;
    if (!b) return;
    lift = clamp(lift + clamp(up - lift, -dt / 0.5, dt / 0.5));
    const B = around([b.x, b.y, b.z], b.yaw),
      q = quat.fromYaw(b.yaw),
      rim = HANDS + 0.029,
      top = B(0, rim, 0.4),
      g = fam.of('ronke')?.p,
      hand = g ? around([g.x, g.y, g.z], g.yaw)(0.2, 1.05, 0.31) : top,
      k = smoothstep(0, 1, lift),
      tilt: Quat = quat.mul(q, quat.axis([1, 0, 0], -0.7 * k));
    kit.pot.put(0, B(0, HANDS - 0.128, 0.4), q);
    kit.lid.put(0, v3.add(v3.lerp(top, hand, k), [0, Math.sin(k * Math.PI) * 0.06, 0]), tilt);
    kit.umbrella.put(0, B(-0.27, 0.99, 0.16), quat.mul(q, quat.axis([0, 0, 1], 0.05)));
    if (lift < 0.01) {
      const f = B(0, rim, 0.4 + 0.134),
        face = quat.mul(q, quat.fromYaw(Math.PI));
      kit.key.put(0, f, q);
      tag.put(v3.add(f, quat.rot(q, [0.024, -0.072, -0.012])), quat.mul(face, quat.axis([0, 0, 1], 0.12)));
    }
  });
  film(m, { s: 9, from: L.at(0.4, 1.36, -1.8), to: L.at(0.32, 1.37, -1.5), look: L.at(-0.04, 1.2, 0.75), fov: 40 });
  void H.fade(0, 0.7);
  await m.cue('lobby');
  film(m, { s: 11, from: L.at(2.75, 1.5, -1.35), to: L.at(2.6, 1.5, -1.05), look: L.at(-0.75, 1.2, 1.9), fov: 44 });
  bev.to(L.at(-0.05, 0, 0.75), L.yaw + 0.45);
  m.on({ after: 4.8 }, () => {
    want = 1;
    ctx.audio.play('chime', { pos: L.at(-SHAFT, 2, DEEP), gain: 0.6 });
  });
  await m.cue('+5 s');
  await m.wait(0.8);
  bev.at(L.at(-0.05, 0, 0.75), turn);
  at('ronke', -0.02, -0.16, L.yaw, 'idle', 'o_cup');
  at('simi', 1.75, 0.5, L.yaw + 1.7);
  at('kayode', 2.25, -0.15, L.yaw + 1.4, 'fold');
  film(m, { s: 9, from: L.at(-1.55, 1.36, 0.08), to: L.at(-1.4, 1.32, 0.12), look: L.at(0.15, 1.1, 0.3), fov: 37 });
  m.on({ after: 0.5 }, () => {
    up = 1;
  });
  const stop = ctx.fx.steam(L.at(-0.05, HANDS, 0.35), 0.12);
  m.cleanup(stop);
  await m.cue('+9 s');
  await m.wait(0.4);
  stop();
  up = lift = 0;
  at('ronke', -0.9, -0.6, L.yaw + 0.2);
  film(m, { s: 6, from: L.at(0.1, 1.07, -0.38), to: L.at(0.07, 1.06, -0.32), look: L.at(-0.05, 0.925, 0.22), fov: 24 });
  await m.say('BEV', "And that's the spare, driver. Nineteen-oh-four.");
  const row = (a: number, who: [Folk, number][]) => who.forEach(([w, r]) => at(w, r - SHAFT, a, turn, 'idle'));
  row(3.95, [
    ['tunde', 0.42],
    ['folake', -0.05],
    ['kayode', -0.45],
  ]);
  row(3.5, [
    ['simi', 0.45],
    ['ronke', -0.46],
  ]);
  bev.at(L.at(-SHAFT, 0, 3.42), turn);
  for (let i = 0; i < 9; i++) fam.bag(i, null);
  film(m, { s: 9, from: L.at(-0.72, 1.5, -0.6), to: L.at(-0.86, 1.5, -0.2), look: L.at(-SHAFT, 1.36, 3.3), fov: 40 });
  const told = m.say('BEV', "It says six, driver. It'll come back for you.");
  await m.wait(2.4);
  want = 0;
  await m.until(() => open < 0.01);
  await told;
  done();
  bev.remove();
  let k = 0,
    t = 0;
  const ride = m.onUpdate(dt => {
    t += dt;
    const n = Math.min(HIGH, Math.floor(t / 0.2));
    if (n !== k) {
      above.draw(floors((k = n)));
      ctx.audio.play(k === HIGH ? 'chime' : 'tick', { gain: 0.4 });
    }
  });
  await m.until(() => k === HIGH);
  await m.wait(0.7);
  ride();
  off();
}

/** downtown has to be there when the door opens: the far tiles are asked for while everybody looks at the soup */
function skyline(m: MissionRun, real: boolean) {
  let t = 0;
  if (real)
    m.onUpdate(dt => {
      if ((t -= dt) > 0) return;
      t = 3;
      for (const p of [
        [-20, 95, 620],
        [-560, 95, 850],
        [150, 95, -250],
      ] as Vec3[])
        void m.ctx.city.prefetch(p);
    });
}

/** An apartment on its first evening: oak strips, white walls, a door as wide as the view, a railing. */
function apartment(b: MeshBuilder) {
  const W = 2.6,
    OUT = -1.95,
    BACK = 5.3,
    H = 2.45,
    white = rgb(0xd9d4c8),
    matt = stuff('plain', 0.7),
    raw = rgb(0x8f8a80),
    metal = stuff('metal', 0.5),
    alu = rgb(0xaeb0b0),
    black = rgb(0x2a2d31),
    I = quat.identity();
  slab(b, [-W, W], [-0.22, 0], [0.12, BACK], stuff('parquet', 0.32), rgb(0xa87444));
  slab(b, [-W - 0.2, W + 0.2], [-0.24, -0.03], [OUT, 0.12], stuff('plain', 0.92), raw);
  slab(b, [-W - 0.2, W + 0.2], [H, H + 0.2], [OUT, BACK], matt, white);
  slab(b, [-W, W], [0, H], [BACK, BACK + 0.1], matt, white);
  for (const s of [-1, 1]) slab(b, s > 0 ? [W, W + 0.2] : [-W - 0.2, -W], [-0.03, H], [OUT, BACK], matt, white);
  slab(b, [-W, -1.5], [0, H], [0, 0.12], matt, white);
  slab(b, [1.1, W], [0, H], [0, 0.12], matt, white);
  slab(b, [-1.5, 1.1], [2.14, H], [0, 0.12], matt, white);
  for (const x of [-1.5, 1.06, 0.93]) slab(b, [x, x + 0.045], [0.02, 2.14], [0.03, 0.09], metal, alu);
  slab(b, [-1.5, 1.1], [2.09, 2.14], [0.03, 0.1], metal, alu);
  slab(b, [-1.5, 1.1], [-0.02, 0.022], [0.02, 0.11], metal, alu);
  slab(b, [-W, W], [1.04, 1.085], [OUT + 0.05, OUT + 0.11], metal, black);
  slab(b, [-W, W], [0.05, 0.085], [OUT + 0.06, OUT + 0.1], metal, black);
  for (let x = 0.06 - W; x < W; x += 0.115)
    slab(b, [x - 0.008, x + 0.008], [0.08, 1.05], [OUT + 0.072, OUT + 0.088], metal, black);
  // supper was on a moving box: six bowls, nothing left
  const card = stuff('plain', 0.9),
    tan = rgb(0xa98555);
  slab(b, [1.25, 1.95], [0, 0.46], [1.5, 2.05], card, tan);
  slab(b, [1.25, 1.95], [0.46, 0.463], [1.745, 1.805], stuff('plain', 0.3), rgb(0xc9ac78));
  for (let i = 0; i < 6; i++)
    lathe(
      b,
      [1.36 + (i % 3) * 0.17, 0.463, i < 3 ? 1.6 : 1.93],
      [
        [0, 0],
        [0.032, 0],
        [0.066, 0.05],
        [0.062, 0.05],
        [0.03, 0.008],
        [0, 0.007],
      ],
      stuff('plain', 0.15),
      rgb([0xe8e2d2, 0x3c6c8c, 0xd9a441][i % 3]),
      18,
    );
  // the lamp that came with the apartment
  lathe(
    b,
    [-2.15, 0, 1.3],
    [
      [0, 0],
      [0.15, 0],
      [0.15, 0.02],
      [0.012, 0.035],
      [0.012, 1.45],
      [0, 1.46],
    ],
    metal,
    black,
    20,
  );
  lathe(
    b,
    [-2.15, 1.36, 1.3],
    [
      [0.17, 0],
      [0.12, 0.24],
    ],
    stuff('light', 1, 0.2),
    rgb(0xffc98a),
    24,
  );
  pebble(b, [-2.15, 1.44, 1.3], [0.035, 0.05, 0.035], 0.9, stuff('light', 1, 0.5), rgb(0xffd9a0), I, 12, 8);
  patch(b, 1, 1, (u, v) => [-1.2 + u * 0.9, 0.006 + 0 * v, 3.9 - v * 0.6], stuff('cloth', 0.9, 0.2), rgb(0x7c3b34));
}

/** Where all of it was going: out through the dark room, over six people at a railing, to the city with its lights
 *  coming on. */
async function balcony(m: MissionRun, fam: Family, E: Site) {
  const { ctx } = m,
    H = ctx.hud,
    P = (r: number, u: number, a: number) => E.at(r, u, a),
    rest = (s: number) => {
      let t = 0;
      const off = m.onUpdate(dt => {
        t += dt;
      });
      return m.until(() => t > s || ctx.input.pressed('confirm')).then(off);
    };
  await H.fade(1, 0.45);
  fam.clear();
  m.sky({ hour: 19.95 });
  place(m, 'apartment', apartment, E.pos, E.yaw);
  floor(m, E.pos[1], (x, z) => Math.hypot(x - E.pos[0], z - E.pos[2]) < 7);
  lamp(m, { pos: P(-2.15, 1.5, -1.3), color: [1, 0.72, 0.42], intensity: 34, radius: 7 });
  copies(m, 'soup-pot', 1, pot).put(0, P(1.75, 0.463, -1.78), quat.fromYaw(E.yaw + 0.4));
  for (let i = 0; i < 9; i++)
    fam.bag(
      i,
      i % 3 === 2
        ? P(-1.9 + (i / 3) * 0.02, 0, -2.2 - i * 0.18)
        : P(i < 5 ? -2.3 : 2.25, 0, i < 5 ? -2.1 - i * 0.62 : -0.9 - (i - 5) * 0.62),
      E.yaw + (i < 5 ? 1.5 : -1.5),
    );
  fam.stand('tunde', P(-1.9, 0, 1.36), E.yaw - 0.15);
  fam.stand('folake', P(-1.35, 0, 1.4), E.yaw + 0.1);
  fam.stand('kayode', P(-0.76, 0, 1.38), E.yaw - 0.1, { stance: 'fold' });
  fam.stand('simi', P(0.74, 0, 1.4), E.yaw + 0.15, { arms: 'o_phone' });
  fam.stand('ronke', P(1.3, 0, 1.38), E.yaw + 0.05);
  cast(m, 'bev', P(1.86, 0, 1.36), E.yaw + 0.3);
  await m.wait(0.9);
  const path = [
    [0, 0.5, 1.35, -4.2],
    [9, 0.25, 1.45, -1.6],
    [16, 0, 1.62, 0.6],
    [22, 0, 2.02, 2.6],
    [30, 0, 3, 6],
    [44, 0, 4.5, 14],
    [90, 0, 6, 24],
  ];
  ctx.camera.script(
    path.map(([t, r, u, a], i) => ({
      t,
      pos: P(r, u, a),
      target: P(6 * (i > 1 ? 1 : i / 2), i > 2 ? 14 : 4 + i * 3, 60),
      fov: 46 - i * 0.6,
    })),
  );
  if (ctx.r.camera) ctx.r.camera.cut = true;
  m.sky({ hour: 20.35, seconds: 36 });
  void H.fade(0, 1.4);
  await rest(5.4);
  await m.cue('end, balcony');
  await rest(7);
  const name = title(m, 'The Six');
  await rest(8);
  name.out();
  await m.wait(1.4);
}

function title(m: MissionRun, text: string): { out(): void } {
  if (!painter(m)) return { out() {} };
  const t = document.createElement('div');
  t.className = 'st';
  t.textContent = text;
  t.style.cssText =
    'position:absolute;inset:0;display:grid;place-items:center;font-size:13vw;line-height:1;color:#fff;opacity:0;transition:opacity 2.4s ease;pointer-events:none';
  m.ctx.ui.append(t);
  m.cleanup(() => t.remove());
  requestAnimationFrame(() => {
    t.style.opacity = '1';
  });
  return {
    out() {
      t.style.transitionDuration = '1.2s';
      t.style.opacity = '0';
    },
  };
}
