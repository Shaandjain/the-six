/** Road hockey on a side street: two nets, six kids, one rule. Somebody shouts "Car!", the nets go to the curb, the car
 *  goes by, "Game on!". Used by the living jokes and by the errand GAME ON. */
import type { RoadEdge } from '../api';
import type { Vec3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import type { Roam } from '../roam';
import { bar, model, person, street, walk, type Owner } from './parts_world';
import { Path, type Spot } from './run_route';
import { clamp, damp, lerp, seeded, smoothstep } from './run_math';

const RED = 0xff2020c0,
  CORD = 0xffe8e8e8;

/** a street net, 1.8 m wide and 1.2 m high, open toward -Z */
const net = (b: MeshBuilder) => {
  const W = 0.9,
    H = 1.2,
    D = 0.75,
    tube = (a: Vec3, c: Vec3, r = 0.022) => bar(b, a, c, r, r, MAT.steel, RED),
    cord = (a: Vec3, c: Vec3) => bar(b, a, c, 0.003, 0.003, MAT.paint_white, CORD);
  for (const x of [-W, W]) {
    tube([x, 0, 0], [x, H, 0]);
    tube([x, 0.02, 0], [x, 0.02, D]);
    tube([x, H, 0], [x, 0.02, D], 0.012);
  }
  tube([-W, H, 0], [W, H, 0]);
  tube([-W, 0.02, D], [W, 0.02, D]);
  for (let i = 1; i < 12; i++) {
    const x = -W + (2 * W * i) / 12;
    cord([x, H, 0], [x, 0.02, D]);
  }
  for (let i = 1; i < 8; i++) {
    const y = H * (1 - i / 8),
      z = (D * i) / 8;
    cord([-W, y, z], [W, y, z]);
    for (const x of [-W, W]) cord([x, y, 0], [x, y, z]);
  }
};

/** Middle of the longest quiet block of a street, by name. null: the map does not have it. */
export function quietBlock(R: Roam, name: string): Spot | null {
  let best: RoadEdge | null = null;
  for (const e of R.ctx.city.edges)
    if (e.name.startsWith(name) && e.cls >= 4 && e.cls <= 6 && e.lanes > 0 && (!best || e.length > best.length))
      best = e;
  if (!best || best.length < 50) return null;
  const p = new Path(best.pts),
    at = p.at(p.length / 2);
  return R.M.streets.spot(at, p.yaw(p.length / 2), new RegExp(`^${name}`));
}

export interface Game {
  /** playing, making room, waiting for the car to be gone */
  state: 'play' | 'clear' | 'wait';
  /** seconds this driver has waited for them */
  stood: number;
}

/** `on` hears "car", and "game on" with the seconds the driver waited (0 when he pushed through). */
export function hockey(
  R: Roam,
  o: Owner,
  at: Spot,
  on: (what: 'car' | 'game on', waited: number) => void = () => {},
): Game {
  const { ctx, M } = R,
    f = street(o, at),
    G: Game = { state: 'play', stood: 0 },
    rnd = seeded(Math.round(at.pos[0] * 7 + at.pos[2])),
    side = f.width / 2 + 1.1,
    any = () => rnd() * 2 * Math.PI;
  const goals = [-11, 11].map((a, i) => ({
      home: f.put(0, a),
      away: f.put(side, a * 0.6),
      yaw: f.yaw + (i ? Math.PI : 0),
      t: 0,
    })),
    nets = model(
      o,
      'hockey-net',
      net,
      goals.map(g => ({ pos: g.home, yaw: g.yaw })),
    );
  // two in the nets, four who run
  const spots = Array.from({ length: 6 }, (_, i) => ({
      home: f.put((rnd() - 0.5) * Math.min(5, f.width - 2), i < 2 ? (i ? 9.6 : -9.6) : -7 + i * 2.6 + rnd()),
      away: f.put(side + 0.4 + rnd() * 0.8, -7.5 + i * 3 + rnd()),
    })),
    kids = spots.map(s => person(o, s.home, any(), { look: 'hockey' }));
  let t = 0,
    pace = 1,
    next = 0;
  const shout = (line: string) => {
      ctx.audio.play('shout', { pos: f.pos, gain: 0.8, rate: 1.25 });
      void M.talk.say([['KID', line]], { prio: 1, ttl: 1.6 });
    },
    send = (away: boolean) =>
      spots.forEach((s, i) => walk(o, kids[i], away ? s.away : s.home, away ? f.yaw - Math.PI / 2 : any()));
  /** whoever honks waits longer */
  o.cleanup(
    ctx.bus.on('horn', e => {
      if (e.on && G.state === 'clear') pace = 0.5;
    }),
  );
  o.onUpdate(dt => {
    const p = ctx.player,
      s = Math.sin(f.yaw),
      c = Math.cos(f.yaw),
      dx = p.pos[0] - f.pos[0],
      dz = p.pos[2] - f.pos[2],
      along = -dx * s - dz * c,
      across = dx * c - dz * s,
      v = Math.abs(p.speed),
      here = Math.abs(across) < side,
      coming = (-p.vel[0] * s - p.vel[2] * c) * Math.sign(along) < -0.5;
    if (G.state === 'play') {
      if (here && ((coming && Math.abs(along) < Math.max(26, v * 3.2)) || Math.abs(along) < 14)) {
        G.state = 'clear';
        t = G.stood = 0;
        pace = 1;
        send(true);
        shout('Car!');
        on('car', 0);
      } else if ((next -= dt) <= 0) {
        next = 1.6 + rnd() * 2;
        const i = 2 + Math.floor(rnd() * 4),
          q = spots[i].home,
          k = rnd() * 0.8;
        walk(o, kids[i], [lerp(q[0], f.pos[0], k), q[1], lerp(q[2], f.pos[2], k)], any());
      }
    } else {
      t += dt * pace;
      if (v < 3.4) G.stood += dt;
      if (G.state === 'clear' && t > 4) G.state = 'wait';
      if (G.state === 'wait' && !(here && Math.abs(along) < 24)) {
        const waited = G.stood > 2.5 ? G.stood : 0;
        G.state = 'play';
        send(false);
        shout('Game on!');
        on('game on', waited);
      }
    }
    goals.forEach((g, i) => {
      const was = g.t;
      g.t = clamp(damp(g.t, G.state === 'play' ? 0 : 1, 1.5 * pace, dt));
      if (Math.abs(g.t - was) < 1e-5) return;
      const k = smoothstep(0, 1, g.t);
      nets.move(
        i,
        [lerp(g.home[0], g.away[0], k), lerp(g.home[1], g.away[1], k), lerp(g.home[2], g.away[2], k)],
        g.yaw + k * 1.2,
      );
    });
  });
  return G;
}
