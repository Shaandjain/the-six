/** Living jokes (dossier section 7): no reward, no prompt, just there when the hour, the day and the weather are right.
 *  What people wear at nine degrees belongs to the people module. */
import type { Vec3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import type { Roam, RoamPart, Scene } from '../roam';
import { hockey, quietBlock } from './hockey';
import { Actor } from './parts_cars';
import { bar, crowd, dress, model, person, street } from './parts_world';
import { flat, headingTo, Path } from './run_route';
import { seeded } from './run_math';

/** 0 Sunday ... 6 Saturday; 1 January 2026 was a Thursday */
export const weekday = (doy: number) => (Math.floor(doy) + 3) % 7;

const OAK = 0xff38506e,
  EBONY = 0xff241c18,
  IVORY = 0xffe0ecf0;

/** an upright piano, its keys toward -Z, and the stool in front of it */
const piano = (b: MeshBuilder) => {
  b.box([0, 0.62, 0.1], [0.74, 0.56, 0.2], MAT.wood, OAK);
  b.box([0, 1.2, 0.08], [0.77, 0.025, 0.25], MAT.wood, OAK);
  b.box([0, 0.66, -0.2], [0.74, 0.05, 0.14], MAT.wood, OAK);
  b.box([0, 0.716, -0.21], [0.68, 0.008, 0.075], MAT.wood_painted, IVORY);
  for (let i = 0; i < 36; i++)
    if (![2, 6].includes(i % 7))
      b.box([-0.66 + i * 0.0372, 0.73, -0.185], [0.007, 0.009, 0.045], MAT.wood_painted, EBONY);
  for (const x of [-0.68, 0.68]) {
    b.box([x, 0.32, -0.28], [0.045, 0.3, 0.045], MAT.wood, OAK);
    b.box([x, 0.04, 0.08], [0.06, 0.04, 0.24], MAT.wood, OAK);
  }
  bar(b, [-0.3, 1.02, -0.11], [0.3, 1.02, -0.11], 0.012, 0.13, MAT.wood, OAK);
  b.box([0, 1.0, -0.125], [0.2, 0.12, 0.004], MAT.paint_white, 0xfff4f4f4);
  b.cylinder([0, 0, -0.78], 0.17, 0.05, 0.42, 10, MAT.wood, OAK);
  b.cylinder([0, 0.42, -0.78], 0.18, 0.18, 0.05, 16, MAT.wood_painted, 0xff28288c);
};

const blanket = (b: MeshBuilder) => {
    b.box([0, 0.012, 0], [0.78, 0.012, 0.98], MAT.wood_painted, 0xffffffff);
    for (const x of [-0.5, 0, 0.5]) b.box([x, 0.0255, 0], [0.05, 0.002, 0.98], MAT.wood_painted, 0xffd0d0d0);
  },
  WOOL = [0xff3a3ab4, 0xff8c5a28, 0xff50783c, 0xff48b4dc, 0xffc8c8d2, 0xff6e4678];

export function create(R: Roam): RoamPart {
  const { ctx, M } = R,
    S = M.streets,
    env = ctx.r.env,
    scenes: Scene[] = [],
    hour = (a: number, b: number) => env.hour >= a && env.hour < b,
    dry = () => env.weather.rain < 0.05 && env.weather.snow < 0.2,
    free = () => !M.active;
  const at = (name: string, id: string, toward?: string) => {
    const w = S.where(id),
      s = R.snap(name, w[0], w[2], toward ? headingTo(w, S.where(toward)) : undefined);
    return s;
  };

  // CAR! Kids on the side streets, in daylight and when it is dry
  for (const name of ['Grace Street', 'Palmerston', 'Sumach Street', 'Logan Avenue']) {
    const q = quietBlock(R, name);
    if (q)
      scenes.push({
        id: `hockey ${name}`,
        pos: q.pos,
        near: 170,
        when: () => free() && hour(10, 20) && dry(),
        make(o) {
          hockey(R, o, q, (what, waited) => {
            if (what === 'game on' && waited > 0) M.skills.kind('Game on!');
          });
        },
      });
  }

  // Queen and Dufferin, half past five: nothing for fourteen minutes, then three
  {
    const s = at('Queen & Dufferin', 'queen-dufferin');
    if (s)
      scenes.push({
        id: 'three 501s',
        pos: s.pos,
        near: 230,
        when: () => hour(17.4, 17.95),
        make(o) {
          const line = S.stretch(s.pos, 330, 330, -Math.PI / 2),
            a = S.spot(line.at(4), -Math.PI / 2),
            b = S.spot(line.at(line.length - 4), -Math.PI / 2),
            pl = S.plan(a.pos, a.yaw, b);
          if (!pl) return;
          const path = new Path(S.lanePath(pl, { kinds: 'streetcar mixed' })),
            stop = path.find(s.pos[0], s.pos[2]).s - 16;
          // the first one stands at the stop for twelve seconds and the other two stand behind it
          const cars = [0, 1, 2].map(i => ({
            car: new Actor(ctx, { kind: 'streetcar', route: '501', seed: 11 + i }),
            s: 130 - i * 46,
            v: 8,
            stood: 0,
          }));
          o.use({
            update(dt) {
              cars.forEach((c, i) => {
                const lead = i ? cars[i - 1] : null,
                  halt = !lead && c.stood < 12 ? stop : 1e9,
                  room = Math.min(halt - c.s, lead ? lead.s - lead.car.length - 5 - c.s : 1e9),
                  want = Math.max(0, Math.min(9, Math.sqrt(Math.max(0, 2 * 1.1 * room))));
                c.v += Math.max(-1.6 * dt, Math.min(1.1 * dt, want - c.v));
                if (c.v < 0.05 && halt < 1e8) c.stood += dt;
                const open = c.v < 0.05 && !lead && c.stood < 11;
                c.car.state.doors = open ? 1 : 0;
                c.car.agent.doors = open;
                c.s = Math.min(path.length, c.s + c.v * dt);
                c.car.along(path, c.s, 0, c.v, dt);
              });
            },
            dispose() {
              for (const c of cars) c.car.remove();
            },
          });
        },
      });
  }

  // After M10: eleven Hendersons and a piano at Front and Cherry. It gets played
  {
    const s = at('Front & Cherry', 'front-cherry');
    if (s)
      scenes.push({
        id: 'hendersons',
        pos: s.curb,
        near: 200,
        when: () => M.done('M10') && free(),
        make(o) {
          const f = street(o, s),
            p = f.put(f.width / 2 + 2.4, -14),
            yaw = f.yaw + Math.PI / 2;
          model(o, 'piano', piano, [{ pos: p, yaw }], { body: [0.75, 0.62, 0.3] });
          const seat: Vec3 = [p[0] - Math.sin(yaw) * 0.78, p[1], p[2] - Math.cos(yaw) * 0.78];
          person(o, seat, yaw + Math.PI, { look: 'grandma', sit: true });
          crowd(o, f.put(f.width / 2 + 3.4, -8.5), 4.5, 10);
        },
      });
  }

  // Mr. Petrescu, counting something
  {
    const s = at('Mr. Petrescu, Queen & Bay', 'bay-queen', 'bay-dundas');
    if (s)
      scenes.push({
        id: 'petrescu',
        pos: s.curb,
        near: 160,
        when: () => hour(7, 11.5) && free(),
        make(o) {
          const f = street(o, s);
          person(o, f.put(f.width / 2 + 1.8, -17), f.yaw + 1.2, { look: 'grandpa' });
        },
      });
  }

  // two people in a doorway; neither goes
  for (const [i, id] of ['queen-spadina', 'yonge-college', 'king-bathurst'].entries()) {
    const s = at('a doorway', id);
    if (!s) continue;
    let said = -1e9;
    scenes.push({
      id: `doorway ${id}`,
      pos: s.curb,
      near: 120,
      when: () => hour(8, 23),
      make(o) {
        const f = street(o, s),
          p = f.put(f.width / 2 + 3.4, -26 - i * 3),
          q = f.put(f.width / 2 + 3.4, -27.2 - i * 3);
        person(o, p, headingTo(p, q), { look: 'office' });
        person(o, q, headingTo(q, p), { look: 'student' });
        o.onUpdate(() => {
          if (
            ctx.time - said < 420 ||
            M.active ||
            M.talk.busy ||
            flat(ctx.player.pos, p) > 17 ||
            Math.abs(ctx.player.speed) > 6
          )
            return;
          said = ctx.time;
          void M.talk.say(
            [
              ['SOMEBODY', 'Sorry.'],
              ['SOMEBODY ELSE', 'Sorry.'],
              ['SOMEBODY', 'Sorry.'],
            ],
            { prio: 0, ttl: 2 },
          );
        });
      },
    });
  }

  // a Saturday with a home game: in with hope at six, out without at twenty to ten
  {
    const s = at('Union Station', 'bay-front', 'york-front');
    if (s)
      scenes.push({
        id: 'home game',
        pos: s.curb,
        near: 220,
        when: () => weekday(env.doy) === 6 && (env.doy > 280 || env.doy < 110) && (hour(17.8, 19) || hour(21.65, 22.5)),
        make(o) {
          const f = street(o, s);
          for (const a of [-10, 6, 22]) crowd(o, f.put(-f.width / 2 - 4.5, a), 6, 12);
          const l = ctx.audio.loop('crowd', { pos: f.pos, gain: hour(17.8, 19) ? 0.9 : 0.4 });
          o.cleanup(() => l.stop());
        },
      });
  }

  // every blanket in the city, two metres of grass left, everyone polite about it
  {
    const s = at('Trinity Bellwoods', 'bellwoods-gate');
    if (s)
      scenes.push({
        id: 'blankets',
        pos: s.pos,
        near: 280,
        when: () =>
          (weekday(env.doy) === 6 || weekday(env.doy) === 0) &&
          env.doy > 104 &&
          env.doy < 270 &&
          hour(12, 19) &&
          env.weather.overcast < 0.4 &&
          dry(),
        make(o) {
          const rnd = seeded(501),
            spots: { pos: Vec3; yaw: number; color: number; seed: number }[] = [];
          for (let i = 0; i < 260 && spots.length < 64; i++) {
            const x = s.pos[0] - 4 - rnd() * 90,
              z = s.pos[2] - 22 - rnd() * 95;
            if (spots.some(q => Math.hypot(q.pos[0] - x, q.pos[2] - z) < 4)) continue;
            const g = ctx.city.ground(x, z);
            if (g.tag !== 'grass' || g.n[1] < 0.96) continue;
            spots.push({ pos: [x, g.y, z], yaw: rnd() * 6.28, color: WOOL[(rnd() * WOOL.length) | 0], seed: i });
          }
          model(o, 'blanket', blanket, spots, { shadow: false });
          spots
            .slice(0, 26)
            .forEach((q, i) =>
              person(o, [q.pos[0], q.pos[1], q.pos[2]], q.yaw, {
                look: ['student', 'party', 'tourist'][i % 3],
                sit: true,
              }),
            );
        },
      });
  }

  // the garage raccoon has seen the wing
  {
    const s = at('the garage', 'home');
    if (s)
      scenes.push({
        id: 'garage raccoon',
        pos: s.pos,
        near: 90,
        when: () => M.done('M08') && (hour(20, 24) || hour(0, 6)),
        make(o) {
          const f = street(o, s),
            x = Math.max(1.4, f.width / 2 - 0.5);
          dress(o, [
            { type: 'bin_res', pos: f.put(x, 3.2), yaw: f.yaw },
            { type: 'raccoon', pos: f.put(x - 0.1, 2.3), yaw: f.yaw + 2.6 },
          ]);
        },
      });
  }

  // the honk: whoever stands behind you at a green light waits three seconds, then taps the horn once
  let light = -1,
    green = 0;
  return {
    scenes,
    update(dt) {
      const A = M.rules.ahead,
        p = ctx.player;
      if (!A || A.state !== 2 || A.dist > 30 || Math.abs(p.speed) > 0.5) {
        green = 0;
        if (A?.state === 0) light = -1;
        return;
      }
      if (light === A.signal || (green += dt) < 3) return;
      light = A.signal;
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      const who = ctx.traffic.near(p.pos, 14).find(a => {
        const dx = a.pos[0] - p.pos[0],
          dz = a.pos[2] - p.pos[2],
          behind = dx * s + dz * c;
        return behind > 3 && Math.abs(dx * c - dz * s) < 1.6 && a.half[2] > 1.4;
      });
      if (who) ctx.audio.play('honk', { pos: who.pos, gain: 0.35 });
    },
  };
}
