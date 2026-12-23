/** Stunts of the free city (dossier section 6): average-speed zones, a standing start, drift zones, jumps, parking with
 *  an audience, the green wave on Adelaide. No menu: driving through starts them, driving away ends them. Stars are
 *  kept in the save, a better try replaces the old one. */
import type { MissionMark } from '../api';
import type { Vec3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import type { Roam, RoamPart, Scene } from '../roam';
import DATA from '../../../data/missions/events.json';
import { starsOf, starText } from './gord';
import { Actor } from './parts_cars';
import { bar, bay, board, crowd, dress, model, person, street, type Bay } from './parts_world';
import { flat, headingTo, Path, type Spot } from './run_route';
import { clamp, wrapPi } from './run_math';

type XZ = [number, number];

const E = DATA as unknown as {
  zones: { name: string; a: XZ; b: XZ; m: number; stars: number[] }[];
  drifts: { name: string; at: XZ[]; m: number }[];
  jumps: { name: string; at: XZ[]; kind: 'crest' | 'ramp' | 'park' | 'wave' }[];
};

/** the street an event belongs to, where another one is as close: beside, above or below it */
const ROAD: Record<string, RegExp> = {
  'THE VIADUCT': /^(Bloor|Danforth|Prince Edward)/,
  RAVINE: /^Rosedale Valley/,
  'GARDINER, ELEVATED': /Gardiner/,
  'THE PARKING LOT': /^Don Valley/,
  'UNIVERSITY, ACCELERATED': /^(University|Queen's Park$)/,
  'ONE WAY OUT': /^Richmond/,
  'NEW LAND': /^Commissioners/,
  'EVERY DAY BUT SUNDAY': /^Lake Shore/,
  'THE BEACH, FORMERLY': /^Davenport/,
  'EASTERN PROMISE': /^$/,
  'ROYAL DRIVE': /^Royal/,
  'OFF-LEASH': /^River/,
  KEATING: /^Lake Shore/,
  'KEATING LAUNCH': /^Cherry/,
  'SPOIL PILE': /^Villiers/,
  'PARALLEL PARKING, WITH AN AUDIENCE': /^College/,
};

const KMH = 3.6,
  at3 = (p: XZ): Vec3 => [p[0], 0, p[1]];

/** What every stunt shares: a name, a kind for the map, stars in the save. */
interface Stunt {
  id: string;
  kind: MissionMark['kind'];
  title: string;
  pos: Vec3;
}

// ---------------------------------------------------------------- built things
const TIMBER = 0xff5c86a8,
  EARTH = 0xff36506a;

/** A ramp of planks on a pile: `L` long, `H` high, `W` wide, running up toward -Z, its foot at the origin. Eased at the
 *  foot so that the nose clears it. */
const rampY = (t: number, H: number) => H * t * t * (2 - t) * 0.999;
const STEPS = 10;

function ramp(b: MeshBuilder, L: number, H: number, W: number, seats: boolean) {
  const w = W / 2;
  for (let i = 0; i < STEPS; i++) {
    const z0 = (-L * i) / STEPS,
      z1 = (-L * (i + 1)) / STEPS,
      y0 = rampY(i / STEPS, H),
      y1 = rampY((i + 1) / STEPS, H),
      n: Vec3 = [0, L / STEPS, y1 - y0],
      l = Math.hypot(...n),
      N: Vec3 = [0, n[1] / l, n[2] / l];
    const v = (
      [
        [-w, y0, z0],
        [w, y0, z0],
        [w, y1, z1],
        [-w, y1, z1],
      ] as Vec3[]
    ).map(p => b.vert(p, N, [p[0], p[2]], seats ? MAT.steel : MAT.wood, seats ? 0xffb0b4b8 : TIMBER));
    b.quad(v[0], v[1], v[2], v[3]);
    for (const s of [-1, 1]) {
      const q = (
        [
          [s * w, 0, z0],
          [s * w, 0, z1],
          [s * w, y1, z1],
          [s * w, y0, z0],
        ] as Vec3[]
      ).map(p => b.vert(p, [s, 0, 0], [p[2], p[1]], seats ? MAT.metal_dark : MAT.soil, seats ? 0xff707478 : EARTH));
      if (s > 0) b.quad(q[0], q[1], q[2], q[3]);
      else b.quad(q[3], q[2], q[1], q[0]);
    }
  }
  const back = (
    [
      [-w, 0, -L],
      [-w, rampY(1, H), -L],
      [w, rampY(1, H), -L],
      [w, 0, -L],
    ] as Vec3[]
  ).map(p => b.vert(p, [0, 0, -1], [p[0], p[1]], seats ? MAT.metal_dark : MAT.soil, seats ? 0xff707478 : EARTH));
  b.quad(back[0], back[1], back[2], back[3]);
  for (const s of [-1, 1])
    bar(
      b,
      [s * w, 0.03, 0],
      [s * w, H + 0.02, -L],
      0.05,
      0.05,
      seats ? MAT.steel : MAT.paint_yellow,
      seats ? 0xff3838c8 : 0xffffffff,
    );
}

/** the same surface for the wheels */
function rampBody(R: Roam, key: string, f: Vec3, yaw: number, L: number, H: number, W: number) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    V: number[] = [],
    I: number[] = [],
    w = W / 2,
    put = (x: number, y: number, z: number) => V.push(f[0] + c * x + s * z, f[1] + y, f[2] - s * x + c * z);
  for (let i = 0; i <= STEPS; i++) {
    put(-w, rampY(i / STEPS, H), (-L * i) / STEPS);
    put(w, rampY(i / STEPS, H), (-L * i) / STEPS);
  }
  for (let i = 0; i < STEPS; i++) {
    const o = i * 2;
    I.push(o, o + 1, o + 3, o, o + 3, o + 2);
  }
  const P = R.ctx.physics;
  P.addStatic(key, new Float32Array(V), new Uint32Array(I), 'wood', 'ground');
  return () => P.removeStatic(key);
}

const RAMPS: Record<string, { L: number; H: number; W: number; seats: boolean }> = {
  'SPOIL PILE': { L: 8, H: 1.6, W: 3.4, seats: false },
  'GRANDSTAND, LEFT BEHIND': { L: 11, H: 1.9, W: 3.6, seats: true },
};

// ---------------------------------------------------------------- the module
export function create(R: Roam): RoamPart {
  const { ctx, M } = R,
    S = M.streets,
    all: Stunt[] = [],
    scenes: Scene[] = [],
    ticks: ((dt: number) => void)[] = [],
    stops: (() => void)[] = [],
    best = (id: string) => M.save.data.rows[id]?.stars ?? 0;
  /** the toast, the save, the map */
  const award = (s: Stunt, title: string, n: number, note: string, value: number, low = false) => {
    const old = best(s.id);
    ctx.bus.emit('toast', {
      title: `${title}  ${starText(n)}`,
      body: note,
      icon: s.kind === 'zone' ? 'clock' : s.kind,
      seconds: 4.5,
    });
    ctx.audio.play(n === 3 ? 'gold' : n === 2 ? 'silver' : n ? 'bronze' : 'back', { gain: 0.6 });
    if (!n) return;
    M.save.record(s.id, 'star', { value, lower: low, stars: n });
    if (n > old) M.place();
  };
  const add = (kind: Stunt['kind'], name: string, pos: Vec3): Stunt => {
    const s = { id: `${kind}:${name}`, kind, title: name, pos };
    all.push(s);
    return s;
  };
  /** passed a line across the street in its direction since the last frame */
  const gate = (p: Vec3, yaw: number, half: number) => {
    let was = 0;
    return () => {
      const q = ctx.player.pos,
        dx = q[0] - p[0],
        dz = q[2] - p[2],
        s = Math.sin(yaw),
        c = Math.cos(yaw),
        a = -dx * s - dz * c,
        on = Math.abs(dx * c - dz * s) < half && Math.abs(q[1] - p[1]) < 4 && Math.abs(a) < 30,
        hit = on && was < 0 && a >= 0;
      was = on ? a : 0;
      return hit;
    };
  };
  const H = ctx.hud,
    one: { stop: (() => void) | null } = { stop: null },
    begin = (stop: () => void) => {
      one.stop?.();
      one.stop = stop;
    };

  // ---- average speed between two gantries
  for (const z of E.zones) {
    const yaw = headingTo(at3(z.a), at3(z.b)),
      a = R.snap(z.name, z.a[0], z.a[1], yaw, ROAD[z.name]),
      b = a && R.snap(z.name, z.b[0], z.b[1], yaw, ROAD[z.name]);
    if (!a || !b) continue;
    const plan = S.plan(a.pos, a.yaw, b);
    if (!plan || Math.abs(plan.route.length / z.m - 1) > 0.25) {
      R.missing.push(`${z.name} (no direct way)`);
      continue;
    }
    const path = new Path(plan.route.pts),
      s = add('zone', z.name, a.pos),
      start = gate(a.pos, a.yaw, a.width / 2 + 4),
      low = z.stars[0] * 0.6;
    let on = false,
      t = 0,
      along = 0,
      lost = 0;
    const stop = () => {
      on = false;
      H.meter('zone', null);
    };
    ticks.push(dt => {
      if (start() && ctx.player.speed * KMH > low) {
        begin(stop);
        on = true;
        t = along = lost = 0;
        ctx.audio.play('checkpoint', { gain: 0.6 });
      }
      if (!on) return;
      t += dt;
      const p = ctx.player.pos,
        f = path.find(p[0], p[2], along, 20, 60);
      if (f.d < 24) {
        along = Math.max(along, f.s);
        lost = 0;
      } else lost += dt;
      const avg = (Math.max(1, along) / Math.max(0.05, t)) * KMH;
      if (lost > 1.5 || (t > 6 && avg < low)) return stop();
      H.meter('zone', `${z.name}  ${Math.round(avg)} km/h on average`, avg / z.stars[2], false);
      if (along > path.length - 6) {
        stop();
        const n = starsOf(avg, z.stars);
        award(
          s,
          `${Math.round(avg)} km/h`,
          n,
          n === 3 ? `${z.name}, all three` : `${z.name}. ${z.stars[n]} for ${n ? 'the next one' : 'the first star'}`,
          Math.round(avg),
        );
      }
    });
    stops.push(stop);
    // the name hangs over the street at both ends
    for (const [e, q] of [
      [0, a],
      [1, b],
    ] as [number, Spot][])
      scenes.push({
        id: `zone ${z.name} ${e}`,
        pos: q.pos,
        near: 420,
        make(o) {
          const f = street(o, q),
            w = Math.round(f.width) / 2 + 0.8,
            s = Math.sin(f.yaw),
            c = Math.cos(f.yaw);
          model(o, `gantry ${w}`, b => gantry(b, w), [{ pos: f.pos, yaw: f.yaw }]);
          for (const x of [-w, w])
            model(
              o,
              'gantry-post',
              b => b.cylinder([0, -0.4, 0], 0.13, 0.1, 7.2, 12, MAT.steel, GALV),
              [{ pos: [f.pos[0] + c * x, f.pos[1], f.pos[2] - s * x] }],
              { body: [0.12, 3.4, 0.12] },
            );
          board(o, {
            pos: [f.pos[0] + s * 0.24, f.pos[1] + 6.55, f.pos[2] + c * 0.24],
            yaw: f.yaw,
            w: 3.6,
            h: 1.5,
            draw: (k, W, Hh) => zoneSign(k, W, Hh, z.name, e === 0 ? 'AVERAGE SPEED' : 'END', z.stars),
          });
        },
      });
  }

  // ---- from a standstill on Commissioners Street (game-feel.md 12.3)
  {
    const from = R.snap('FROM A STANDSTILL', 1925, 1448, -Math.PI / 2, /Commissioners/),
      to = from && R.snap('FROM A STANDSTILL', 2711, 1236, -Math.PI / 2, /Commissioners/);
    if (from && to) {
      const s = add('zone', 'FROM A STANDSTILL', from.pos),
        end = gate(to.pos, to.yaw, to.width / 2 + 5),
        T = [21, 19, 18.2];
      let armed = false,
        t = -1;
      const stop = () => {
        if (t >= 0) H.timer(null);
        if (armed) H.objective(null);
        armed = false;
        t = -1;
      };
      ticks.push(dt => {
        const p = ctx.player,
          near = flat(p.pos, from.pos) < 14 && Math.cos(p.yaw - from.yaw) > 0.9;
        if (t < 0) {
          if (near && Math.abs(p.speed) < 0.3) {
            if (!armed) {
              armed = true;
              H.objective('816 m from a standstill, whenever you like');
            }
          } else if (armed) {
            H.objective(null);
            armed = false;
            if (near) {
              begin(stop);
              t = 0;
            }
          }
          return;
        }
        t += dt;
        H.timer(`${t.toFixed(1)} s`);
        if (end()) {
          const v = Math.round(t * 100) / 100;
          stop();
          const n = starsOf(v, T, true);
          award(
            s,
            `${v.toFixed(2)} s`,
            n,
            n === 3
              ? 'There is nothing left to find in this car'
              : `${T[n].toFixed(1)} s for ${n ? 'the next star' : 'the first star'}`,
            v,
            true,
          );
        } else if (t > 40 || !/Commissioners|^$/.test(M.rules.road)) stop();
      });
      stops.push(stop);
      scenes.push({
        id: 'standstill',
        pos: from.pos,
        near: 240,
        make(o) {
          const f = street(o, from);
          board(o, {
            pos: ((w: Vec3) => [w[0], w[1] + 2.5, w[2]] as Vec3)(f.put(f.width / 2 + 0.7, 2)),
            yaw: f.yaw,
            w: 1.5,
            h: 1.05,
            post: true,
            draw: (c, W, Hh) => zoneSign(c, W, Hh, 'FROM A STANDSTILL', '816 m', T, 's'),
          });
        },
      });
    }
  }

  // ---- drift zones: tire marks and a man with a broom
  let touched = -9;
  const off = ctx.bus.on('collision', e => {
    if (e.other !== 'ground') touched = ctx.time;
  });
  for (const d of E.drifts) {
    const c = R.snap(d.name, d.at[0][0], d.at[0][1], undefined, ROAD[d.name]);
    if (!c) continue;
    const half = d.m / 2 + 12,
      path = S.stretch(c.pos, half, half),
      L = path.length,
      s = add('drift', d.name, c.pos),
      wide = c.width / 2 + 3.5;
    let on = false,
      from = 0,
      along = 0,
      sum = 0,
      slid = 0,
      t = 0;
    const stop = () => {
      on = false;
      H.meter('drift', null);
    };
    ticks.push(dt => {
      const p = ctx.player;
      if (flat(p.pos, c.pos) > half + 40) {
        if (on) stop();
        return;
      }
      const f = path.find(p.pos[0], p.pos[2], on ? along : -1),
        inside = f.d < wide && f.s > 0.5 && f.s < L - 0.5 && Math.abs(p.pos[1] - path.at(f.s)[1]) < 4,
        v = Math.hypot(p.vel[0], p.vel[2]);
      if (!on) {
        if (inside && (f.s < 14 || f.s > L - 14) && v * KMH > 25) {
          begin(stop);
          on = true;
          from = f.s < L / 2 ? 0 : 1;
          along = f.s;
          sum = slid = t = 0;
        }
        return;
      }
      // the average over the zone, or over the slide when that was longer
      if (inside) {
        along = f.s;
        t += dt;
        const angle = Math.min(60, (Math.abs(p.driftAngle) * 180) / Math.PI);
        if (angle > 6 && v * KMH > 25 && ctx.time - touched > 0.8 && p.airborne < 0.1) {
          sum += angle * v * dt;
          slid += v * dt;
        }
      }
      const avg = sum / Math.max(d.m, slid);
      if (avg > 1) H.meter('drift', `${d.name}  ${Math.round(sum / 10)}`, avg / 32, false);
      if (inside && t < 30) return;
      const done = from ? along < 8 : along > L - 8;
      stop();
      if (!done || avg < 4) return;
      const n = starsOf(avg, [12, 22, 32]);
      award(
        s,
        `${Math.round(sum / 10)} points`,
        n,
        `${d.name}, ${Math.round(avg)}° on average${n < 3 ? `. ${[12, 22, 32][n]}° for ${n ? 'the next star' : 'the first star'}` : ''}`,
        Math.round(sum / 10),
      );
    });
    stops.push(stop);
    scenes.push({
      id: `drift ${d.name}`,
      pos: c.pos,
      near: 230,
      make(o) {
        const turn = wrapPi(path.yaw(L * 0.7, 8) - path.yaw(L * 0.3, 8)),
          out = Math.sign(turn) || 1;
        model(o, `marks ${d.name}`, b => marks(b, path, c.pos, out), [{ pos: c.pos }], { shadow: false });
        const q = path.at(L / 2),
          y = path.yaw(L / 2, 6),
          w = c.width / 2 + 1.3,
          spot: Vec3 = [q[0] + Math.cos(y) * w * out, q[1], q[2] - Math.sin(y) * w * out];
        spot[1] = ctx.city.ground(spot[0], spot[2], q[1]).y;
        const face = y + (out * Math.PI) / 2;
        person(o, spot, face, { look: 'grandpa' });
        model(
          o,
          'broom',
          b => {
            bar(b, [0.28, 0.12, -0.42], [0.2, 1.42, -0.16], 0.013, 0.013, MAT.wood, 0xff6a9cc8);
            bar(b, [0.1, 0.06, -0.44], [0.46, 0.06, -0.44], 0.03, 0.06, MAT.wood_painted, 0xff3060b0);
          },
          [{ pos: spot, yaw: face }],
        );
      },
    });
  }

  // ---- off the ground
  const jumps = E.jumps
    .filter(j => j.kind === 'crest' || j.kind === 'ramp')
    .flatMap(j => {
      const c = R.snap(j.name, j.at[0][0], j.at[0][1], undefined, ROAD[j.name]);
      if (!c) return [];
      return [{ ...add('jump', j.name, c.pos), r: j.kind === 'ramp' ? 45 : 110, c, ramp: RAMPS[j.name] }];
    });
  for (const j of jumps)
    if (j.ramp) {
      const { L, H: h, W, seats } = j.ramp;
      scenes.push({
        id: `ramp ${j.title}`,
        pos: j.pos,
        near: 320,
        make(o) {
          const f = street(o, j.c),
            foot = f.put(Math.max(1.9, f.width / 2 - W / 2 - 0.5), 0);
          model(o, `ramp ${j.title}`, b => ramp(b, L, h, W, seats), [{ pos: foot, yaw: f.yaw }]);
          o.cleanup(rampBody(R, `roam:${j.title}`, foot, f.yaw, L, h, W));
          const x = Math.max(1.9, f.width / 2 - W / 2 - 0.5);
          dress(
            o,
            [-1, 1].flatMap(s =>
              [2, 5, 8, 11].map(d => ({ type: 'cone', pos: f.put(x + s * (W / 2 + 0.6 + d * 0.05), -d) })),
            ),
          );
          if (!seats) model(o, 'bucket', bucket, [{ pos: f.put(x, L + 2.4), yaw: f.yaw }], { body: [0.8, 0.5, 0.7] });
        },
      });
    }
  {
    let air = 0,
      from: Vec3 | null = null;
    ticks.push(() => {
      const p = ctx.player;
      if (p.airborne > 0.15) {
        from ??= [...p.pos];
        air = Math.max(air, p.airborne);
        return;
      }
      if (!from || p.airborne > 0.02) return;
      const a = air,
        o = from;
      air = 0;
      from = null;
      if (a < 0.4) return;
      const j = jumps.find(j => flat(j.pos, o) < j.r && Math.abs(o[1] - j.pos[1]) < 12);
      if (!j) return;
      const n = starsOf(a, [0.4, 0.7, 1]);
      award(
        j,
        `${a.toFixed(2)} s`,
        n,
        `${j.title}, ${Math.round(flat(o, p.pos))} m${n < 3 ? `. ${[0.4, 0.7, 1][n].toFixed(1)} s for the next star` : ''}`,
        Math.round(a * 100) / 100,
      );
    });
  }

  // ---- parallel parking while a whole patio watches
  {
    const j = E.jumps.find(j => j.kind === 'park')!,
      c = R.snap(j.name, j.at[0][0], j.at[0][1], Math.PI / 2, ROAD[j.name]);
    if (c) {
      const s = add('jump', j.name, c.curb);
      let box: Bay | null = null,
        moves = 0,
        dir = 0,
        near = 0,
        told = false;
      const end = () => {
        moves = dir = 0;
        told = false;
      };
      scenes.push({
        id: 'parking',
        pos: c.curb,
        near: 200,
        make(o) {
          const f = street(o, c),
            x = f.width / 2 - 1.15,
            at = (a: number) => f.put(x, a);
          box = bay(o, { pos: at(0), yaw: f.yaw, length: 5.6, width: 2.3, angle: 7 });
          o.cleanup(() => {
            box = null;
          });
          for (const [i, a] of [2.8 + 2.35, -2.8 - 2.35].entries()) {
            const car = new Actor(ctx, { kind: i ? 'suv' : 'sedan', seed: 31 + i * 7 });
            const put = () => car.place(at(a + Math.sign(a) * (car.spec.half[2] - 2.35)), f.yaw, 0, 1 / 60);
            put();
            o.use({ update: put, dispose: () => car.remove() });
          }
          dress(
            o,
            [-5, 0, 5].map(a => ({ type: 'patio', pos: f.put(f.width / 2 + 2.6, a), yaw: f.yaw })),
          );
          crowd(o, f.put(f.width / 2 + 3, 0), 6, 14);
        },
      });
      ticks.push(dt => {
        const p = ctx.player;
        if (!box || box.dist > 16) {
          if (told) {
            H.objective(null);
            end();
          }
          return;
        }
        const v = p.speed;
        if (v < -0.25 && dir !== -1) {
          dir = -1;
          moves++;
        } else if (v > 0.25 && dir === -1) {
          dir = 1;
          moves++;
        }
        if (moves && !told) {
          told = true;
          H.objective('5.6 m of curb, and everybody is looking');
        }
        if (!box.parked || !moves) {
          near = Math.max(0, near - dt);
          return;
        }
        if (near > 0) return;
        near = 8;
        const n = Math.max(0, 4 - moves);
        award(
          s,
          moves === 1 ? 'One move' : `${moves} moves`,
          clamp(n, 0, 3),
          n === 3
            ? 'The patio applauds'
            : n === 2
              ? 'The patio nods'
              : n
                ? 'The patio looks at its drink'
                : 'The patio talks about the weather',
          moves,
          true,
        );
        if (n > 1) {
          const l = ctx.audio.loop('crowd', { pos: c.curb, gain: n === 3 ? 1.4 : 0.8 });
          setTimeout(() => l.stop(), 2600);
        }
        end();
        H.objective(null);
      });
    }
  }

  // ---- forty, held: Adelaide eastbound and Richmond westbound are timed for it
  wave(R, /^Adelaide Street/, -Math.PI / 2);
  wave(R, /^Richmond Street/, Math.PI / 2);
  {
    const j = E.jumps.find(j => j.kind === 'wave')!,
      a = R.snap(j.name, j.at[0][0] + 14, j.at[0][1], -Math.PI / 2, /Adelaide/),
      b = a && R.snap(j.name, j.at[1][0], j.at[1][1], -Math.PI / 2, /Adelaide/);
    if (a && b) {
      const s = add('jump', j.name, a.pos),
        start = gate(a.pos, a.yaw, a.width / 2 + 4),
        end = gate(b.pos, b.yaw, b.width / 2 + 4),
        len = flat(a.pos, b.pos);
      let on = false,
        halts = 0,
        still = 0,
        over = 0,
        t = 0;
      const stop = () => {
        if (on) H.meter('wave', null);
        on = false;
      };
      ticks.push(dt => {
        const p = ctx.player,
          v = Math.abs(p.speed) * KMH;
        if (start() && v < 52) {
          begin(stop);
          on = true;
          halts = still = over = t = 0;
        }
        if (!on) return;
        t += dt;
        const gone = flat(p.pos, a.pos);
        if (Math.abs(p.pos[2] - a.pos[2]) > 45 || t > 420) return stop();
        over = v > 48 ? over + dt : 0;
        if (over > 0.6) {
          stop();
          if (gone > len * 0.25)
            ctx.bus.emit('toast', {
              title: 'Too fast for the lights',
              body: 'Never more than 48. They are timed for forty',
              icon: 'jump',
              seconds: 3.5,
            });
          return;
        }
        if (v < 2) {
          if ((still += dt) > 0.5 && still - dt <= 0.5) halts++;
        } else if (v > 8) still = 0;
        if (gone > 60)
          H.meter(
            'wave',
            `GREEN WAVE  ${halts ? `${halts} stop${halts > 1 ? 's' : ''}` : `${Math.round((gone / len) * 100)} %`}`,
            v / 48,
            v > 45,
          );
        if (end()) {
          stop();
          const n = clamp(3 - halts, 0, 3);
          award(
            s,
            halts ? `${halts} stop${halts > 1 ? 's' : ''}` : 'Not one stop',
            n,
            n === 3 ? 'Spadina to Church on green' : 'Forty. Not more, not less',
            halts,
            true,
          );
        }
      });
      stops.push(stop);
    }
  }

  return {
    scenes,
    marks: () =>
      all.map(s => ({ id: s.id, kind: s.kind, title: s.title, pos: s.pos, done: best(s.id) > 0, stars: best(s.id) })),
    update(dt) {
      for (const f of ticks) f(dt);
    },
    pause(on) {
      if (on) {
        for (const f of stops) f();
        one.stop = null;
      }
    },
    dispose: off,
  };
}

/** a beam across the street with braces, for the board that hangs on it; `w` = half of its span */
const GALV = 0xffa8aaa8;

function gantry(b: MeshBuilder, w: number) {
  for (const y of [6.05, 6.75])
    for (const z of [-0.16, 0.16]) bar(b, [-w, y, z], [w, y, z], 0.045, 0.045, MAT.steel, GALV);
  const n = Math.max(4, Math.round(w / 0.7)) * 2;
  for (let i = 0; i < n; i++) {
    const x0 = -w + (2 * w * i) / n,
      x1 = -w + (2 * w * (i + 1)) / n,
      up = i % 2;
    for (const z of [-0.16, 0.16])
      bar(b, [x0, up ? 6.75 : 6.05, z], [x1, up ? 6.05 : 6.75, z], 0.022, 0.022, MAT.steel, GALV);
  }
}

/** Moves the start of every green on a one-way street so that whoever keeps 40 km/h meets one after the other. */
function wave(R: Roam, name: RegExp, yaw: number) {
  const { city } = R.ctx,
    row = new Map<number, { green: number; at: number }>(),
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  // some lanes get their green later than the ones beside them: the wave is timed for the last
  for (const l of city.lanes) {
    if (l.edge < 0 || l.signal < 0 || l.group < 0 || !name.test(city.edges[l.edge].name)) continue;
    const n = l.pts.length,
      y = Math.atan2(l.pts[n - 6] - l.pts[n - 3], l.pts[n - 4] - l.pts[n - 1]),
      g = city.signals[l.signal]?.groups[l.group];
    if (!g || g.kind !== 'car' || Math.cos(y - yaw) < 0.8) continue;
    row.set(l.signal, {
      green: Math.max(g.green[0], row.get(l.signal)?.green ?? 0),
      at: -l.pts[n - 3] * s - l.pts[n - 1] * c,
    });
  }
  if (row.size < 4) return;
  const from = Math.min(...[...row.values()].map(r => r.at));
  for (const [id, r] of row) {
    const S = city.signals[id],
      T = (r.at - from) / (40 / KMH) - 7 - r.green;
    S.offset = ((T % S.cycle) + S.cycle) % S.cycle;
  }
}

/** two pairs of dark ribbons through the bend, wider where the tail came round */
function marks(b: MeshBuilder, path: Path, o: Vec3, out: number) {
  const L = path.length;
  for (const [k, side, phase] of [
    [0, 0.2, 0],
    [1, 1.6, 0.4],
  ] as const)
    for (const track of [-0.78, 0.78]) {
      let prev: number[] | null = null;
      const s0 = L * (0.16 + 0.1 * k),
        s1 = L * (0.8 - 0.06 * k);
      for (let s = s0; s <= s1; s += 1.5) {
        const t = (s - s0) / (s1 - s0),
          sway = Math.sin(t * Math.PI),
          p = path.at(s),
          y = path.yaw(s, 4),
          r = out * (side + sway * 1.5) + track * (1 + sway * 0.25) + Math.sin(s * 0.16 + phase) * 0.12,
          w = 0.07 + sway * 0.075,
          x = Math.cos(y),
          z = -Math.sin(y),
          P = (d: number): Vec3 => [p[0] + x * d - o[0], p[1] - o[1] + 0.012, p[2] + z * d - o[2]],
          shade = 0xff000000 | (0x010101 * Math.round(46 - 18 * sway));
        const v = [
          b.vert(P(r - w), [0, 1, 0], [0, s], MAT.rubber, shade),
          b.vert(P(r + w), [0, 1, 0], [w * 2, s], MAT.rubber, shade),
        ];
        if (prev) b.quad(prev[0], prev[1], v[1], v[0]);
        prev = v;
      }
    }
}

/** what the spoil pile is parked over */
const bucket = (b: MeshBuilder) => {
  const Y = 0xff28a8e8;
  bar(b, [-0.8, 0.45, 0.5], [0.8, 0.45, 0.5], 0.04, 0.45, MAT.steel, Y);
  bar(b, [-0.8, 0.12, 0], [0.8, 0.12, 0], 0.5, 0.05, MAT.steel, Y);
  for (const x of [-0.8, 0.8]) b.box([x, 0.42, 0.1], [0.03, 0.4, 0.45], MAT.steel, Y);
  for (const x of [-0.6, -0.2, 0.2, 0.6]) b.box([x, 0.1, -0.62], [0.05, 0.03, 0.14], MAT.steel, 0xff909498);
};

function zoneSign(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  name: string,
  head: string,
  stars: number[],
  unit = 'km/h',
) {
  // laid out 105 units high, whatever size the board has
  const k = H / 105;
  c.scale(k, k);
  W /= k;
  H = 105;
  c.fillStyle = '#f4f2ea';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#14161a';
  c.fillRect(0, 0, W, 30);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#f4f2ea';
  c.font = '600 17px "Helvetica Neue", Arial, sans-serif';
  c.fillText(head, W / 2, 16);
  c.fillStyle = '#14161a';
  let px = 21;
  c.font = `700 ${px}px "Helvetica Neue", Arial, sans-serif`;
  while (c.measureText(name).width > W - 14 && px > 9) c.font = `700 ${--px}px "Helvetica Neue", Arial, sans-serif`;
  c.fillText(name, W / 2, 50);
  c.font = '600 14px "Helvetica Neue", Arial, sans-serif';
  stars.forEach((v, i) => c.fillText(`${'★'.repeat(i + 1)} ${v}`, (W * (i + 0.5)) / 3, 78));
  c.font = '500 10px "Helvetica Neue", Arial, sans-serif';
  c.fillText(unit, W / 2, 95);
  c.strokeStyle = '#14161a';
  c.lineWidth = 2;
  c.strokeRect(1, 1, W - 2, H - 2);
}
