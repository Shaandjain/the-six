/** Speed traps (dossier section 6): sixteen streets where Gord may sit, retired surveyor, with a lawn chair, a thermos
 *  and a radar he paid for himself. Driving past him is all it takes: a shutter, the speed, the stars, his note. There
 *  is one Gord. He is wherever the car is. */
import type { MissionMark } from '../api';
import type { Vec3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import type { LightDesc } from '../../render/lights';
import type { Roam, RoamPart, Scene } from '../roam';
import DATA from '../../../data/missions/events.json';
import { bar, model, person, street } from './parts_world';
import { clamp, wrapPi } from './run_math';
import type { Spot } from './run_route';

interface Row {
  name: string;
  x: number;
  z: number;
  dir: string;
  runup: number;
  stars: number[];
  line: string;
  slow?: number;
}

interface Trap extends Row, Omit<Spot, 'name'> {
  half: number;
  /** metres past the line in the last frame */
  a: number;
  shown: { t: number; v: number } | null;
  lens: Vec3;
  here: boolean;
}

/** the street he watches, where the name of the trap does not begin with it */
const STREET: Record<string, string> = {
  'The Viaduct': 'Bloor|^Danforth|^Prince Edward',
  'Gardiner, level with the Dome': '.*Gardiner',
  'DVP at Riverdale Park': 'Don Valley',
};

const DIR: Record<string, number> = { N: 0, W: Math.PI / 2, S: Math.PI, E: -Math.PI / 2 },
  NOTE = ['He writes it down either way.', 'Noted.', 'Noted. Underlined.'];

export const starsOf = (v: number, s: number[], low = false) => s.filter(x => (low ? v <= x : v >= x)).length;
/** ★★☆ */
export const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

const TUBE = 0xffc8c8c4,
  GREEN = 0xff5a8a3a,
  WHITE = 0xffe6eaea,
  DARK = 0xff2a2a2a;

/** the folding kind with webbing, older than some of the streets */
export const lawnChair = (b: MeshBuilder) => {
  const W = 0.27;
  for (const x of [-W, W]) {
    bar(b, [x, 0, -0.24], [x, 0.62, 0.2], 0.011, 0.011, MAT.steel, TUBE);
    bar(b, [x, 0, 0.26], [x, 0.4, -0.24], 0.011, 0.011, MAT.steel, TUBE);
    bar(b, [x, 0.4, -0.24], [x, 0.36, 0.22], 0.011, 0.011, MAT.steel, TUBE);
    bar(b, [x, 0.36, 0.2], [x, 0.92, 0.4], 0.011, 0.011, MAT.steel, TUBE);
    bar(b, [x, 0.6, -0.26], [x, 0.62, 0.26], 0.022, 0.012, MAT.wood_painted, WHITE);
  }
  for (let i = 0; i < 5; i++) {
    bar(
      b,
      [-W, 0.392 - i * 0.008, -0.2 + i * 0.1],
      [W, 0.392 - i * 0.008, -0.2 + i * 0.1],
      0.036,
      0.003,
      MAT.wood_painted,
      i % 2 ? WHITE : GREEN,
    );
    bar(
      b,
      [-W, 0.44 + i * 0.105, 0.235 + i * 0.037],
      [W, 0.44 + i * 0.105, 0.235 + i * 0.037],
      0.004,
      0.036,
      MAT.wood_painted,
      i % 2 ? WHITE : GREEN,
    );
  }
};

const kit = (b: MeshBuilder) => {
  // the radar on its tripod, looking down the street (-Z), a flash beside it
  for (const a of [0.5, 2.6, 4.7])
    bar(b, [0, 0.98, 0], [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34], 0.011, 0.011, MAT.steel, DARK);
  b.box([0, 1.08, 0], [0.075, 0.09, 0.12], MAT.wood_painted, 0xff383c40);
  b.box([0, 1.09, -0.125], [0.05, 0.05, 0.012], MAT.steel, 0xff101010);
  b.box([0.12, 1.12, -0.04], [0.035, 0.05, 0.05], MAT.wood_painted, WHITE);
  // thermos, cup and the ledger on a folded blanket
  b.box([0.5, 0.025, 0.42], [0.2, 0.025, 0.16], MAT.wood_painted, 0xff283c8c);
  b.cylinder([0.42, 0.05, 0.4], 0.045, 0.045, 0.27, 14, MAT.steel, 0xff4a6a34);
  b.cylinder([0.42, 0.32, 0.4], 0.04, 0.036, 0.06, 14, MAT.steel, TUBE);
  b.cylinder([0.56, 0.05, 0.36], 0.03, 0.036, 0.06, 12, MAT.steel, 0xff2030a8);
  b.box([0.58, 0.062, 0.48], [0.075, 0.012, 0.1], MAT.wood_painted, 0xff24304c);
};

export function create(R: Roam): RoamPart {
  const { ctx, M } = R,
    flash: LightDesc = { type: 'point', pos: [0, 0, 0], color: [1, 0.97, 0.9], intensity: 0, radius: 45, on: true };
  let light = 0,
    told = '',
    wait = 0;
  const traps = (DATA.traps as Row[]).flatMap((r): Trap[] => {
    const s = R.snap(
      `Gord, ${r.name}`,
      r.x,
      r.z,
      DIR[r.dir],
      new RegExp(`^${STREET[r.name] ?? r.name.split(/ (?:Rd|St|Ave|at|&|underpass)(?= |$)/)[0]}`),
    );
    return s ? [{ ...s, ...r, half: s.width / 2 + 5, a: 0, shown: null, lens: s.curb, here: false }] : [];
  });
  const scenes = traps.map((t): Scene => ({
    id: `gord ${t.name}`,
    pos: t.pos,
    near: 280,
    make(o) {
      // on the right-hand side, a little past the line, where he sees the plates of whoever comes
      const f = street(o, t),
        fast = (ctx.city.nearestRoad(t.pos[0], t.pos[2], t.pos[1], 20)?.edge.cls ?? 5) < 2,
        off = f.width / 2 + (fast ? -0.7 : 1.15),
        at = f.put(off, 5),
        back = f.yaw + Math.PI,
        turn = back - 0.35;
      model(o, 'gord-chair', lawnChair, [{ pos: at, yaw: turn }], { body: [0.3, 0.45, 0.3] });
      const k = f.put(off - 0.55, 3.9);
      model(o, 'gord-kit', kit, [{ pos: k, yaw: back - 0.12 }]);
      person(o, [at[0], at[1], at[2]], turn, { look: 'grandpa', sit: true });
      t.lens = [k[0], k[1] + 1.12, k[2]];
      t.here = true;
      o.cleanup(() => {
        t.here = false;
      });
    },
  }));
  /** metres past the line and to the right of its middle */
  const local = (t: Trap): [number, number] => {
    const p = ctx.player.pos,
      dx = p[0] - t.pos[0],
      dz = p[2] - t.pos[2],
      s = Math.sin(t.yaw),
      c = Math.cos(t.yaw);
    return [-dx * s - dz * c, dx * c - dz * s];
  };
  const pass = (t: Trap) => {
    const { player: p, bus, audio } = ctx,
      v = Math.round(Math.abs(p.speed) * 3.6),
      n = starsOf(v, t.stars, !!t.slow),
      again = t.shown && ctx.time - t.shown.t < 60,
      better = !t.shown || (t.slow ? v < t.shown.v : v > t.shown.v);
    if (t.slow ? !n : v < t.stars[0] * 0.6) return;
    audio.play('photo-shutter');
    if (t.here) {
      flash.pos = t.lens;
      light = 0.16;
      if (ctx.r.lights) ctx.r.lights.dynamic.add(flash);
    }
    const limit = ctx.city.nearestRoad(p.pos[0], p.pos[2], p.pos[1], 20)?.edge.limit ?? 40;
    if (v > limit) bus.emit('speeding', { over: v - limit, limit });
    // a better try within a minute replaces the first one, a worse one is not worth a word
    if (again && !better) return;
    t.shown = { t: ctx.time, v };
    const old = M.save.data.rows[`trap:${t.name}`]?.stars ?? 0;
    bus.emit('toast', {
      title: `${v} km/h  ${starText(n)}`,
      body: n === 3 ? t.line : n ? NOTE[n] : `${NOTE[0]} First star at ${t.stars[0]}`,
      icon: 'radar',
      seconds: n === 3 ? 6 : 3.5,
    });
    if (n) {
      M.save.record(`trap:${t.name}`, 'star', { value: v, lower: !!t.slow, stars: n });
      if (n > old) M.place();
    }
  };
  return {
    scenes,
    marks: () =>
      traps.map((t): MissionMark => {
        const r = M.save.data.rows[`trap:${t.name}`];
        return {
          id: `trap:${t.name}`,
          kind: 'trap',
          title: `Gord, ${t.name}`,
          pos: t.pos,
          done: !!r?.stars,
          stars: r?.stars ?? 0,
        };
      }),
    update(dt) {
      const p = ctx.player;
      if (light > 0) {
        light -= dt;
        flash.intensity = light > 0 ? 9e4 * clamp(light / 0.16) ** 2 : 0;
        if (light <= 0) ctx.r.lights?.dynamic.delete(flash);
      }
      let say = '';
      for (const t of traps) {
        if (Math.abs(p.pos[0] - t.pos[0]) > 420 || Math.abs(p.pos[2] - t.pos[2]) > 420) {
          t.a = 0;
          continue;
        }
        const [a, right] = local(t),
          on =
            Math.abs(right) < t.half &&
            Math.abs(p.pos[1] - t.pos[1]) < 4 &&
            Math.cos(p.yaw - t.yaw) > 0.6 &&
            p.speed > 1;
        if (on && t.a < 0 && a >= 0 && t.a > -25) pass(t);
        t.a = a;
        const d = Math.hypot(a, right),
          facing = Math.abs(wrapPi(Math.atan2(p.pos[0] - t.pos[0], p.pos[2] - t.pos[2]) - p.yaw)) < 0.5;
        if (a < -12 && d < 310 && facing && M.rules.road === t.road && p.speed > 9)
          say = `Gord, ${Math.max(50, Math.round(d / 50) * 50)} m${t.slow ? '. Slowly' : ''}`;
      }
      // the line above the road: one thing at a time, gone two seconds after it stops being true
      if (say) {
        wait = 2;
        if (say !== told) ctx.hud.objective((told = say));
      } else if (told && (wait -= dt) <= 0) {
        told = '';
        ctx.hud.objective(null);
      }
    },
    pause(on) {
      if (on) {
        for (const t of traps) t.a = 0;
        told = '';
      }
    },
    dispose() {
      ctx.r.lights?.dynamic.delete(flash);
    },
  };
}
