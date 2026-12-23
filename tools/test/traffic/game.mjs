/** The whole traffic module in a game without a picture: real streets and lights, a car that drives itself or runs
 *  along a lane. Only the models and the crash physics are stand-ins. Every test ends in numbers with limits; the exit
 *  code says whether all of them held.
 *  node tools/test/traffic/game.mjs [name ...] [--city city|city_test] [--minutes 6] [--hour 13] [--tour kmh | --ride] [--notes 20] [--trace seconds]
 *  The long run is called "streets": the car stands at the kerb, with --tour 50 the game's autopilot drives it from
 *  junction to junction, with --ride the camera goes along with one of the others, for hours if need be. --catch
 *  stuck,overlap,hard,off,red,passed --nth 1 tells how such an event came about and stops at the nth (--on: goes on).
 */
import { src } from './env.mjs';
import { caught, Recorder, tell } from './record.mjs';

const { createSim } = await src('lab/missions_sim.ts'),
  { trafficWith } = await src('traffic/module.ts'),
  { Audit } = await src('traffic/audit.ts'),
  { VEHICLE_SPECS, PARKED_KINDS, pickModel } = await src('traffic/models.ts'),
  { apart } = await src('traffic/react.ts'),
  { MIXED, CAR, STRAIGHT } = await src('traffic/net.ts');

const { createMissions } = await src('game/missions/index.ts'),
  { Autopilot, engage } = await src('game/autopilot.ts'),
  { quat } = await src('core/math.ts');

const argv = process.argv.slice(2),
  arg = (k, d) => {
    const i = argv.indexOf('--' + k);
    return i < 0 ? d : argv[i + 1];
  },
  num = (k, d) => Number(arg(k, d)),
  names = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')),
  f2 = x => +x.toFixed(2);

const tests = [],
  test = (name, f) => tests.push([name, f]);

let checks = 0;

const ok = (c, what) => {
  checks++;
  if (!c) throw new Error(what);
};

// ---------------------------------------------------------------- stand-ins
const nothing = { set() {}, visible() {}, remove() {} },
  models = {
    specs: VEHICLE_SPECS,
    parkedKinds: PARKED_KINDS,
    signs: [
      '501 QUEEN',
      '504 KING',
      '510 SPADINA',
      '505 DUNDAS',
      '506 CARLTON',
      '511 BATHURST',
      '509 HARBOURFRONT',
      '503 KINGSTON',
      '6 BAY',
      '97 YONGE',
    ],
    pick: pickModel,
    create: (k, s) => ({ ...nothing, model: pickModel(k, s), spec: VEHICLE_SPECS[pickModel(k, s)] }),
    parked() {},
    removeParked() {},
  };

/** Boxes the way src/physics/world.ts hands them out. What the car runs into takes half its speed along and slides to a
 *  stop; twelve tons and more stay where they are. Touching without speed is no hit: they only push each other
 *  apart. */
function crash(ctx) {
  const all = new Set(),
    W = {
      name: 'physics',
      all,
      armed: true,
      hits: 0,
      log: [],
      last: -9,
      fixed(h) {
        const p = ctx.player,
          fx = -Math.sin(p.yaw),
          fz = -Math.cos(p.yaw);
        for (const b of all) {
          if (b.dynamic) {
            const v = Math.hypot(b.vel[0], b.vel[2]),
              k = v > 0.01 ? Math.max(0, 1 - (6 * h) / v) : 0;
            b.vel = [b.vel[0] * k, 0, b.vel[2] * k];
            b.pos = [b.pos[0] + b.vel[0] * h, b.pos[1], b.pos[2] + b.vel[2] * h];
            b.yaw += b.spin * h;
            b.spin *= 1 - 3 * h;
            b.q = quat.fromYaw(b.yaw);
          }
          const dx = b.pos[0] - p.pos[0],
            dz = b.pos[2] - p.pos[2];
          if (!W.armed || Math.abs(dx) + Math.abs(dz) > 9 + b.half[2] || Math.abs(b.pos[1] - p.pos[1]) > 2.5) continue;
          const yaw = 2 * Math.atan2(b.q[1], b.q[3]);
          if (apart(p.pos[0], p.pos[2], p.yaw, 2.286, 0.95, b.pos[0], b.pos[2], yaw, b.half[2], b.half[0]) > 0)
            continue;
          const ahead = dx * fx + dz * fz,
            right = dz * fx - dx * fz,
            end = Math.abs(ahead) / (2.286 + b.half[2]) > Math.abs(right) / (0.95 + b.half[0]),
            nx = end ? fx * Math.sign(ahead) : -fz * Math.sign(right),
            nz = end ? fz * Math.sign(ahead) : fx * Math.sign(right),
            closing = (p.vel[0] - b.vel[0]) * nx + (p.vel[2] - b.vel[2]) * nz,
            heavy = b.mass >= 12000;
          if (b.dynamic) {
            const d = (Math.max(0, p.vel[0] * nx + p.vel[2] * nz) + 1) * h;
            b.pos = [b.pos[0] + nx * d, b.pos[1], b.pos[2] + nz * d];
            continue;
          }
          if (closing < 0.4 || (heavy && ctx.time - W.last < 0.5)) continue;
          W.last = ctx.time;
          W.hits++;
          W.log.push(
            `${f2(ctx.time)} s at ${f2(p.pos[0])},${f2(p.pos[2])}: he ${f2(p.speed)} m/s, ${f2(b.half[2] * 2)} m long at ${f2(b.vel[0] * fx + b.vel[2] * fz)} along and ${f2(b.vel[2] * fx - b.vel[0] * fz)} across, ${f2(ahead)} ahead ${f2(right)} right`,
          );
          if (!heavy) {
            b.dynamic = true;
            b.yaw = yaw;
            b.vel = [p.vel[0] * 0.5, 0, p.vel[2] * 0.5];
            b.spin = 0.15;
          }
          ctx.bus.emit('collision', {
            pos: [...b.pos],
            normal: [0, 0, 1],
            impulse: 5000,
            speed: Math.abs(p.speed),
            other: heavy ? 'streetcar' : 'car',
          });
        }
      },
    };
  ctx.physics.addVehicleBody = (half, mass) => {
    const b = {
      half,
      mass,
      pos: [0, 0, 0],
      q: [0, 0, 0, 1],
      vel: [0, 0, 0],
      dynamic: false,
      spin: 0,
      yaw: 0,
      set(p, q, v) {
        if (b.dynamic) return;
        b.pos = [...p];
        b.q = [...q];
        b.vel = [...v];
      },
      get: () => b,
      setDynamic(on) {
        b.dynamic = on;
        b.vel = [0, 0, 0];
      },
      remove() {
        all.delete(b);
      },
    };
    all.add(b);
    return b;
  };
  return W;
}

/** the city's tiles around the car, as far as parked cars care */
function tiles(ctx) {
  const live = new Map();
  let n = 0;
  return {
    name: 'tiles',
    update() {
      if (n++ % 30) return;
      const X = Math.floor(ctx.player.pos[0] / 256),
        Z = Math.floor(ctx.player.pos[2] / 256),
        want = new Set();
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const key = `${X + i}_${Z + j}`;
          want.add(key);
          if (live.has(key)) continue;
          const tile = {
            key,
            ix: X + i,
            iz: Z + j,
            stalls: new Float32Array(0),
            propTypes: [],
            props: new Float32Array(0),
            seeds: new Uint32Array(0),
          };
          live.set(key, tile);
          ctx.bus.emit('tile', { key, live: true, tile });
        }
      for (const [key, tile] of live)
        if (!want.has(key)) {
          live.delete(key);
          ctx.bus.emit('tile', { key, live: false, tile });
        }
    },
  };
}

/** A town with traffic. o: density, hour, empty (no streetcars, no habits: only what the test puts there) */
async function town(base = '/city_test', o = {}) {
  const got = { honks: 0, misses: [], dodges: 0 },
    crowd = [];
  let T, W;
  const S = await createSim(base, ctx => {
    const { env } = ctx.r,
      p = ctx.player;
    env.night = 0;
    env.hour = o.hour ?? 13;
    ctx.r.camera = {
      pos: [0, 0, 0],
      get fwd() {
        return [-Math.sin(p.yaw), -0.12, -Math.cos(p.yaw)];
      },
    };
    ctx.settings.trafficDensity = o.density ?? (o.empty ? 0 : 0.6);
    ctx.people.near = (q, r) =>
      crowd.filter(w => Math.hypot(w.pos[0] - q[0], w.pos[2] - q[2]) < r).map(w => ({ pos: [...w.pos], id: w.id }));
    W = crash(ctx);
    T = ctx.traffic = trafficWith(ctx, models);
    const M = (ctx.missions = createMissions(ctx));
    M.save.volatile = true;
    M.save.reset();
    const play = ctx.audio.play;
    ctx.audio.play = (id, x) => {
      if (id === 'honk') got.honks++;
      else play(id, x);
    };
    ctx.bus.on('near-miss', e => got.misses.push(e));
    ctx.bus.on('dodge', () => got.dodges++);
    const eye = {
      name: 'eye',
      update() {
        const c = ctx.r.camera;
        c.pos[0] = p.pos[0] + Math.sin(p.yaw) * 6;
        c.pos[1] = p.pos[1] + 2;
        c.pos[2] = p.pos[2] + Math.cos(p.yaw) * 6;
      },
    };
    return [W, T, M, eye, tiles(ctx)];
  });
  const { ctx } = S,
    p = ctx.player,
    { parts } = T;
  ctx.mode = 'drive';
  if (o.empty) {
    parts.transit.update = parts.transit.fill = () => {};
    parts.habits.show = () => true;
  }
  let n = 0;
  const trace = () => {
    if (n++ % Math.round(num('trace', 0) * 60)) return;
    console.log(`  ${f2(ctx.time)} he: ${f2(p.pos[0])} ${f2(p.pos[2])} at ${f2(p.speed)}`);
    for (const v of parts.sim.vs) if (v.kept) console.log('  ' + tell(parts.sim, v));
  };
  return {
    ...S,
    T,
    W,
    got,
    crowd,
    p,
    M: ctx.missions,
    parts,
    net: parts.net,
    sim: parts.sim,
    cut(pos, yaw, v = 0) {
      p.teleport([...pos], yaw, v);
      ctx.bus.emit('teleport', { pos, yaw });
    },
    /** seconds */
    go: (s, each) =>
      S.run(
        Math.round(s * 60),
        num('trace', 0)
          ? f => {
              trace();
              return each?.(f);
            }
          : each,
      ),
  };
}

/** a vehicle that the population leaves alone, front bumper s metres along a lane */
const put = (S, kind, lane, s, v = 0, seed = 11) => {
  const u = S.sim.add(kind, seed, lane, s, v);
  u.kept = true;
  u.push = 0.5;
  u.calm = 60;
  return u;
};

/** A cut to a place on a lane, `right` metres beside its middle, and from then on the car runs along it at a speed that
 *  may depend on the seconds since then. It ignores everything. */
async function rail(S, lane, s, speed, right = 0, back = false) {
  const { net, p } = S,
    R = { s, t: 0, speed: 0, right },
    now = f => (typeof f === 'function' ? f(R.t) : f),
    at = () => {
      net.locate(lane, R.s);
      const r = now(R.right);
      p.pos = [net.x - net.dz * r, net.y, net.z + net.dx * r];
      p.yaw = Math.atan2(-net.dx, -net.dz) + (back ? Math.PI : 0);
    };
  p.fixed = h => {
    const v = now(R.speed);
    R.t += h;
    R.s += (back ? -v : v) * h;
    at();
    p.speed = v;
    p.vel = [-Math.sin(p.yaw) * v, 0, -Math.cos(p.yaw) * v];
  };
  at();
  S.ctx.bus.emit('teleport', { pos: p.pos, yaw: p.yaw });
  await S.go(0.05);
  R.t = 0;
  R.speed = speed;
  return R;
}

const box = (S, v) => S.parts.react.gap(v, v),
  between = (a, b) =>
    apart(a.pos[0], a.pos[2], a.yaw, a.half[2], a.half[0], b.pos[0], b.pos[2], b.yaw, b.half[2], b.half[0]);

/** long lanes for the staged scenes, longest first */
const lanes = (S, f) =>
  Array.from({ length: S.net.n }, (_, i) => i)
    .filter(i => !S.net.conn[i] && S.net.live[i] && S.net.cls[i] < 5 && f(i))
    .sort((a, b) => S.net.len[b] - S.net.len[a]);

const curb = S => lanes(S, i => S.net.kind[i] === CAR && S.net.right[i] < 0)[0],
  pair = S =>
    lanes(
      S,
      i => S.net.kind[i] === CAR && S.net.right[i] >= 0 && S.net.kind[S.net.right[i]] === CAR && S.net.cls[i] > 1,
    )[0],
  empty = () => town('/city_test', { empty: true });

// ---------------------------------------------------------------- the player among others
test('threading: two cars drift apart in time and come back', async () => {
  const S = await empty(),
    { net, got } = S,
    l = pair(S),
    w = net.width[l],
    need = Math.max(0.2, (4.28 - w) / 2);
  S.W.armed = false;
  await rail(S, l, 6, 20, w / 2);
  const a = put(S, 'sedan', l, 75, 9),
    b = put(S, 'suv', net.right[l], 76, 9);
  a.speedCap = b.speedCap = 9;
  let lo = 0,
    hi = 0,
    gap = 9;
  await S.go(12, () => {
    lo = Math.min(lo, a.off);
    hi = Math.max(hi, b.off);
    gap = Math.min(gap, box(S, a), box(S, b));
  });
  ok(lo < -need * 0.8 && hi > need * 0.8, `drift ${f2(lo)} and ${f2(hi)} in a lane of ${f2(w)} m, wanted ${f2(need)}`);
  ok(gap > 0.15, `gap ${f2(gap)}`);
  ok(
    got.misses.length === 2 &&
      got.misses.some(m => m.side < 0) &&
      got.misses.some(m => m.side > 0) &&
      got.misses.every(m => m.other === 'car' && !m.oncoming && m.gap < 0.9 && m.closing > 6 && m.agent > 0),
    'near misses ' + JSON.stringify(got.misses),
  );
  ok(Math.abs(a.off) < 0.12 && Math.abs(b.off) < 0.12, `not back: ${f2(a.off)} ${f2(b.off)}`);
  return `drift ${f2(lo)} and ${f2(hi)} m, closest ${f2(gap)} m`;
});

test('head on: brakes, honks, never swerves toward him', async () => {
  const S = await empty(),
    l = curb(S);
  S.W.armed = false;
  await rail(S, l, 200, 14, 0, true);
  const v = put(S, 'sedan', l, 50, 13);
  let hard = 0,
    left = 0,
    at = -1;
  await S.go(9, () => {
    hard = Math.min(hard, v.acc);
    left = Math.min(left, v.off);
    if (box(S, v) < 1.5) at = v.v;
    return at >= 0;
  });
  ok(at >= 0 && at < 1.5, `he arrives at ${f2(at)} m/s`);
  ok(hard < -3, `brakes ${f2(hard)}`);
  ok(S.got.honks >= 1, 'silent');
  ok(left > -0.3, `swerved ${f2(left)}`);
  return `brakes ${f2(hard)} m/s2, ${S.got.honks} honks, ${f2(at)} m/s when he is there, ${f2(v.off)} m to the right`;
});

test('emergency stop in front of a follower', async () => {
  const S = await empty(),
    l = curb(S);
  S.W.armed = false;
  await rail(S, l, 52, t => (t < 2 ? 13 : Math.max(0, 13 - (t - 2) * 9.5)));
  const v = put(S, 'suv', l, 32, 13);
  let gap = 99;
  await S.go(8, () => {
    gap = Math.min(gap, box(S, v));
  });
  ok(gap > 0.5, `closest ${f2(gap)}`);
  return `closest ${f2(gap)} m`;
});

test('he cuts in eight metres ahead: no panic', async () => {
  const S = await empty(),
    l = pair(S),
    w = S.net.width[l];
  S.W.armed = false;
  await rail(S, l, 42, 12.5, t => w * Math.max(0, 1 - Math.max(0, t - 1) / 1.6));
  const v = put(S, 'sedan', l, 31, 12);
  let hard = 0,
    gap = 99;
  await S.go(8, () => {
    hard = Math.min(hard, v.acc);
    gap = Math.min(gap, box(S, v));
  });
  ok(hard > -4.5, `brakes ${f2(hard)}`);
  ok(gap > 2 && gap < 40, `gap ${f2(gap)}`);
  return `brakes ${f2(hard)} m/s2, closest ${f2(gap)} m`;
});

test('he runs the red light at 60: crossing traffic sees him coming', async () => {
  const S = await town('/city_test', { density: 0.8 }),
    { net, sim } = S,
    L = lanes(S, i => net.kind[i] === CAR && net.sig[i] >= 0 && net.len[i] > 100 && net.cls[i] < 4);
  S.W.armed = false;
  let runs = 0,
    met = 0;
  const touched = [];
  for (const l of L.filter((_, i) => i % 5 === 0).slice(0, 14)) {
    const s0 = net.len[l] - 95,
      out = [...net.next.subarray(net.nextAt[l], net.nextAt[l + 1])].find(m => net.turn[m] === STRAIGHT),
      R = await rail(S, l, s0, 0);
    if (out === undefined) continue;
    for (let n = 0; n < 90 && sim.world.light(net.sig[l], net.grp[l]) !== 0; n++) await S.go(1);
    await S.go(9);
    for (const v of [...sim.vs]) if (!v.rail && box(S, v) < 6) S.T.clearAround(v.pos, 1);
    R.speed = 16.7;
    const hit = new Set(),
      near = new Set();
    await S.go((95 + net.len[out] + 5) / 16.7, () => {
      for (const v of sim.vs) {
        if (
          v.bike ||
          Math.abs(Math.cos(v.yaw - S.p.yaw)) > 0.7 ||
          Math.abs(v.pos[0] - S.p.pos[0]) + Math.abs(v.pos[2] - S.p.pos[2]) > 40
        )
          continue;
        const g = box(S, v);
        if (g < 6) near.add(v.id);
        if (g < 0.02 && !hit.has(v.id)) {
          hit.add(v.id);
          touched.push(`${v.kind} at ${f2(v.v)} m/s`);
        }
      }
    });
    runs++;
    met += near.size;
  }
  ok(runs > 5, `only ${runs} runs`);
  ok(touched.length <= runs * 0.35, `${touched.length} touched in ${runs} runs: ${touched}`);
  return `${runs} crossings, ${met} crossing vehicles within 6 m, ${touched.length} touched`;
});

test('struck: slides, hazards, drives on; and nothing has happened after a rewind', async () => {
  const S = await empty(),
    { ctx, sim, W } = S,
    l = curb(S);
  await rail(S, l, 30, () => (W.hits ? 0 : 22));
  const v = put(S, 'sedan', l, 90, 6);
  let loose = 0,
    hazard = 0,
    still = 0;
  await S.go(9, () => {
    if (v.mode === 1) loose = 1;
    if (v.hazard > 0) hazard = 1;
    if (loose && v.v < 0.1) still += 1 / 60;
  });
  ok(loose && hazard && W.hits === 1, `loose ${loose}, hazards ${hazard}, hits ${W.hits}`);
  await S.go(12);
  ok(v.mode === 0 && v.v > 3 && !v.bodies[0]?.dynamic, `mode ${v.mode}, ${f2(v.v)} m/s`);
  W.hits = 0;
  const R = await rail(S, l, 30, () => (W.hits ? 0 : 14)),
    u = put(S, 'hatch', l, 60, 0);
  await S.go(4, () => u.mode === 1);
  ok(u.mode === 1, 'not struck the second time');
  await S.go(0.5);
  ctx.bus.emit('rewind', { on: true });
  W.armed = false;
  R.speed = -14;
  await S.go(1.2);
  ctx.bus.emit('rewind', { on: false });
  R.speed = 0;
  await S.go(0.2);
  ok(
    sim.vs.includes(u) && u.mode === 0 && u.hazard === 0 && !u.bodies[0]?.dynamic,
    `after the rewind: mode ${u.mode}, hazards ${u.hazard}`,
  );
  return `stood ${f2(still)} s, then drove on`;
});

test('a parked car becomes a real one, and is back after a rewind', async () => {
  const S = await empty(),
    { net, ctx, sim, parts, W } = S,
    l = lanes(S, i => net.parked[i] > 0 && net.len[i] > 60)[0];
  await rail(S, l, 10, 0);
  await S.go(1.5);
  const n = parts.parked.count;
  ok(n > 60, `${n} parked cars`);
  ok(W.all.size > 5, `${W.all.size} of them solid`);
  // how full the kerb is depends on the street: aim at the first one that stands there
  let s = 1e9,
    right = 0;
  for (const { xf } of parts.parked.rows.values())
    for (let i = 0; i < xf.length; i += 4)
      if (
        net.project(l, xf[i], xf[i + 2]) < 3.5 &&
        net.off > 1.2 &&
        net.s > 22 &&
        net.s < Math.min(s, net.len[l] - 5)
      ) {
        s = net.s;
        right = net.off;
      }
  ok(s < 1e9, 'nobody parks along this lane');
  const R = await rail(S, l, s - 20, 8, right);
  await S.go(6, () => W.hits > 0);
  ok(W.hits > 0, 'nothing there to hit');
  await S.go(0.3);
  R.speed = 0;
  const stray = sim.vs.filter(v => v.empty);
  ok(
    stray.length >= 1 && parts.parked.count === n - stray.length,
    `${stray.length} strays, ${parts.parked.count} of ${n} parked`,
  );
  ok(
    S.T.agents.some(a => a.empty),
    'not an agent',
  );
  ctx.bus.emit('rewind', { on: true });
  W.armed = false;
  R.speed = -8;
  await S.go(1.5);
  ctx.bus.emit('rewind', { on: false });
  R.speed = 0;
  await S.go(0.2);
  ok(
    !sim.vs.some(v => v.empty) && parts.parked.count === n,
    `after the rewind ${sim.vs.filter(v => v.empty).length} strays, ${parts.parked.count} of ${n}`,
  );
  return `${n} parked, ${stray.length} struck`;
});

test('he stands in the lane: they stop, wait, and drive around him', async () => {
  const S = await empty(),
    { net } = S,
    l = lanes(S, i => net.kind[i] === CAR && net.right[i] < 0 && net.left[i] >= 0)[0],
    R = await rail(S, l, 120, t => (t < 1.5 ? 10 : Math.max(0, 10 - (t - 1.5) * 8))),
    a = put(S, 'sedan', l, 108, 10),
    b = put(S, 'suv', l, 92, 10, 5),
    T = [0, 0];
  a.calm = b.calm = 0;
  let gap = 99;
  await S.go(60, () => {
    [a, b].forEach((v, i) => {
      gap = Math.min(gap, box(S, v));
      if (v.track.way[v.k] !== l || v.s - v.track.from[v.k] > R.s + 8) T[i] ||= S.ctx.time;
    });
  });
  ok(gap > 0.25, `gap ${f2(gap)}`);
  ok(
    T[0] && T[1],
    `still behind him: ${[a, b].map(v => `${f2(v.gapA)} m, stuck ${f2(v.stuck)}, side ${v.side}, back ${f2(v.back)}`)}`,
  );
  return `closest ${f2(gap)} m`;
});

// ---------------------------------------------------------------- others among themselves
test('somebody crosses on foot: they wait', async () => {
  const S = await empty(),
    { net } = S,
    l = lanes(S, i => net.kind[i] === CAR && net.right[i] < 0 && net.left[i] >= 0)[0];
  await rail(S, l, 60, 0, 9);
  const v = put(S, 'suv', l, 25, 12);
  net.locate(l, 95);
  const { x, y, z, dx, dz } = net,
    w = { id: 1, pos: [0, y, 0], yaw: 0, half: [0.25, 0.9, 0.25] };
  S.crowd.push(w);
  let t = 0,
    gap = 99,
    still = 0;
  await S.go(22, () => {
    t += 1 / 60;
    const r = 8 - Math.max(0, t - 1.5) * 1.35;
    w.pos[0] = x - dz * r;
    w.pos[2] = z + dx * r;
    gap = Math.min(gap, between(w, v));
    if (v.v < 0.3) still += 1 / 60;
  });
  ok(gap > 1 && gap < 30, `came within ${f2(gap)} m`);
  ok(v.track.way[v.k] !== l || v.s > 100, `still there: ${f2(v.s)}`);
  return `closest ${f2(gap)} m, stood ${f2(still)} s`;
});

test('open doors stop the lane beside, for our streetcars and those of missions', async () => {
  const S = await empty(),
    { net, sim, ctx } = S,
    { stops } = ctx.city,
    good = q => stops[q].kind === 'streetcar' && stops[q].s > 140,
    l = lanes(
      S,
      i => net.kind[i] === MIXED && net.right[i] >= 0 && net.kind[net.right[i]] === CAR && net.stops.get(i)?.some(good),
    )[0];
  ok(l !== undefined, 'no stop in mixed traffic');
  const s = stops[net.stops.get(l).find(good)],
    r = net.right[l];
  await rail(S, r, 5, 0, 9);
  const t = put(S, 'streetcar', l, s.s - 25, 5),
    h = t.halt;
  h.s = t.s + 25;
  h.stop = s.id;
  h.wait = 14;
  const from = s.s - 130,
    v = put(S, 'sedan', r, from, 8);
  let back = 99,
    open = 0,
    passed = 0,
    tail = 0;
  const behind = (a, half, u) => {
    const dx = -Math.sin(a.yaw),
      dz = -Math.cos(a.yaw);
    return (a.pos[0] - dx * half - u.pos[0]) * dx + (a.pos[2] - dz * half - u.pos[2]) * dz - u.half[2];
  };
  await S.go(28, () => {
    tail = behind(t, t.half[2], v);
    if (t.door > 0.5) {
      open += 1 / 60;
      if (v.v < 0.1) back = Math.min(back, tail);
      if (tail < 0) passed = 1;
    }
  });
  ok(open > 5, `doors open ${f2(open)} s`);
  ok(!passed && back > 1.5 && back < 8, `stood ${f2(back)} m behind the doors`);
  ok(v.v > 2, 'never drove on');
  // a mission moves this one by itself
  t.kept = false;
  S.parts.crowd.gone(t, sim.vs.indexOf(t));
  net.locate(l, s.s);
  const { dx, dz } = net,
    a = {
      id: 90001,
      kind: 'streetcar',
      pos: [net.x - dx * 15.1, net.y, net.z - dz * 15.1],
      vel: [0, 0, 0],
      yaw: Math.atan2(-dx, -dz),
      half: [1.27, 1.8, 15.1],
      braking: true,
      doors: true,
    },
    off = S.T.adopt(a),
    u = put(S, 'suv', r, from, 8, 5);
  await S.go(16);
  const d = behind(a, 15.1, u);
  ok(d > 1.5 && d < 9 && u.v < 0.2, `${f2(d)} m behind the mission's streetcar at ${f2(u.v)} m/s`);
  a.doors = false;
  await S.go(9);
  ok(u.v > 2, 'waits for ever');
  off();
  await S.go(0.1);
  ok(!S.T.agents.includes(a), 'not let go');
  return `${f2(back)} m and ${f2(d)} m behind the doors`;
});

test('a van unloads in the right lane: the others get past', async () => {
  const S = await empty(),
    { net, parts } = S,
    l = lanes(
      S,
      i => net.kind[i] === CAR && net.right[i] < 0 && net.cls[i] > 1 && net.cls[i] < 6 && net.roomLeft(i) > 5,
    )[0];
  await rail(S, l, 20, 0, 9);
  const van = put(S, 'van', l, 60, 6);
  van.kept = false;
  ok(parts.habits.pull(van, 30, 60), 'will not pull over');
  await S.go(9);
  ok(van.halt.on && van.hazard > 0 && van.v < 0.05, `van: stands ${van.halt.on}, hazards ${f2(van.hazard)}`);
  const a = put(S, 'sedan', l, 20, 9),
    b = put(S, 'suv', l, 8, 8, 4);
  let gap = 99;
  await S.go(40, () => {
    for (const v of [a, b]) gap = Math.min(gap, between(v, van));
  });
  ok(
    [a, b].every(v => v.track.way[v.k] !== l || v.s > 100),
    `at ${f2(a.s)} and ${f2(b.s)}`,
  );
  ok(gap > 0.2, `gap ${f2(gap)}`);
  return `passed with ${f2(gap)} m to spare`;
});

test('ordered cars find their goal', async () => {
  const S = await town('/city_test', { density: 0.4 }),
    { ctx, T } = S,
    G = S.M.streets,
    from = G.stand('bay-queen', 0, true),
    to = G.spot('dundas-spadina'),
    h = ctx.city.nearestLane(to.pos[0], to.pos[2], to.pos[1], undefined, 40),
    goal = [...h.pos];
  S.cut(from.pos, from.yaw);
  await S.go(1);
  const a = T.spawn('taxi', [from.pos[0], from.pos[1], from.pos[2] - 40], from.yaw, {
    goal,
    speed: 15,
    aggressive: 0.9,
  });
  ok(a.id > 0 && T.agents.includes(a), 'no taxi');
  const far = () => Math.hypot(a.pos[0] - goal[0], a.pos[2] - goal[2]),
    way = [];
  let t = 0;
  await S.go(400, () => {
    t += 1 / 60;
    const l = a.track.way[a.k];
    if (way.at(-1) !== l) way.push(l);
    return far() < 14 && a.v < 0.2;
  });
  ok(
    far() < 14,
    `${f2(far())} m from the goal (lane ${h.lane.id} at ${f2(h.s)}) after ${t.toFixed(0)} s, metres to go by lane: ${way.slice(-12).map(l => `${l}:${Math.round(a.field[l])}`)}`,
  );
  T.despawn(a.id);
  await S.go(0.1);
  ok(T.agents.includes(a) && !a.kept, 'vanished in the open');
  return `${t.toFixed(0)} s, ${f2(far())} m from it`;
});

test('cuts: everybody is there at once, nobody stands in his way', async () => {
  const S = await town(arg('city', 'city_test') === 'city' ? '/city' : '/city_test'),
    { sim, M } = S;
  let least = 999,
    slow = 0;
  const full = [];
  for (const id of ['bay-queen', 'dundas-spadina', 'spadina-queens-quay', 'yonge-king', 'bay-king', 'bay-dundas']) {
    const g = M.streets.stand(id, 0, true);
    S.cut(g.pos, g.yaw);
    const t0 = performance.now();
    await S.go(1 / 60);
    slow = Math.max(slow, performance.now() - t0);
    least = Math.min(least, sim.vs.length);
    full.push(`${id} ${sim.vs.length}`);
    const close = sim.vs.filter(v => box(S, v) < 3);
    ok(!close.length, `${close.map(v => `${v.kind} ${f2(box(S, v))} m`)} away at ${id}`);
    const A = new Audit(sim);
    A.sample(0.25);
    ok(A.report().overlaps === 0, `overlaps at ${id}: ${JSON.stringify(A.notes)}`);
    await S.go(4);
    ok(!S.W.hits, `run over at ${id}`);
  }
  ok(least > 20, `vehicles: ${full.join(', ')}`);
  return `${full.join(', ')} vehicles, longest cut ${slow.toFixed(0)} ms`;
});

// ---------------------------------------------------------------- the long run
/** footprints of all buildings: which one is this point in? */
function walls(ctx) {
  const b = ctx.city.map.buildings,
    C = 64,
    cells = new Map();
  for (let i = 0; i + 1 < b.at.length; i++) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let k = b.at[i]; k < b.at[i + 1]; k++) {
      const x = b.xz[k * 2] * b.unit,
        z = b.xz[k * 2 + 1] * b.unit;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    for (let x = Math.floor(x0 / C); x <= Math.floor(x1 / C); x++)
      for (let z = Math.floor(z0 / C); z <= Math.floor(z1 / C); z++) {
        const c = x * 4096 + z;
        cells.has(c) ? cells.get(c).push(i) : cells.set(c, [i]);
      }
  }
  return (X, Z) => {
    for (const i of cells.get(Math.floor(X / C) * 4096 + Math.floor(Z / C)) ?? []) {
      let odd = false;
      for (let k = b.at[i], e = b.at[i + 1], q = e - 1; k < e; q = k++) {
        const za = b.xz[k * 2 + 1] * b.unit,
          zb = b.xz[q * 2 + 1] * b.unit;
        if (
          za > Z !== zb > Z &&
          X < b.xz[k * 2] * b.unit + ((Z - za) / (zb - za)) * (b.xz[q * 2] - b.xz[k * 2]) * b.unit
        )
          odd = !odd;
      }
      if (odd) return i;
    }
    return -1;
  };
}

test('streets', async () => {
  const base = '/' + arg('city', 'city_test'),
    minutes = num('minutes', 6),
    kmh = num('tour', 0),
    S = await town(base, { hour: num('hour', 13) }),
    { sim, net, ctx, T, M, p, parts } = S,
    A = new Audit(sim),
    inside = walls(ctx),
    housed = new Map(),
    tight = new Map(),
    near = (x, z) =>
      [0, 1, 2, 3, 4, 5, 6, 7].some(q => inside(x + 1.3 * Math.cos(q * 0.785), z + 1.3 * Math.sin(q * 0.785)) >= 0),
    G = M.streets,
    seen = {
      doors: 0,
      passed: 0,
      stops: 0,
      halts: 0,
      rounds: 0,
      trams: 0,
      buses: 0,
      n: 0,
      wrecks: 0,
      under: new Set(),
    },
    was = new Map(),
    side = new Map(),
    tour = ['bay-queen', 'dundas-spadina', 'spadina-queens-quay', 'yonge-king', 'bay-king', 'bay-dundas'];
  const pilot = new Autopilot(ctx),
    locked = [];
  let at = 0,
    backed = 0;
  const next = () => {
    const to = tour[++at % tour.length],
      a = G.where(tour[(at - 1) % tour.length]),
      b = G.where(to),
      g = G.stand(to, Math.atan2(a[0] - b[0], a[2] - b[2]), false),
      pl = G.plan(p.pos, p.yaw, g);
    pilot.follow(G.lanePath(pl, { side: 0.5 }), { cap: kmh / 3.6, reds: true, through: true });
  };
  const g = G.stand(tour[0], 0, true);
  S.cut(g.pos, g.yaw);
  await S.go(0.1);
  if (kmh) {
    engage(ctx, pilot);
    next();
  }
  let me = null,
    far = 0;
  if (argv.includes('--ride')) {
    me = sim.vs
      .filter(v => v.kind === 'suv' && net.cls[v.track.way[v.k]] < 5)
      .sort(
        (a, b) =>
          Math.hypot(a.pos[0] - p.pos[0], a.pos[2] - p.pos[2]) - Math.hypot(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]),
      )[0];
    me.kept = true;
    p.dims.width = 0;
    S.W.armed = false;
    p.fixed = h => {
      p.pos = [...me.pos];
      p.vel = [...me.vel];
      p.yaw = me.yaw;
      p.speed = me.v;
      far += me.v * h;
    };
  }
  const c0 = process.cpuUsage(),
    t0 = performance.now(),
    rec = new Recorder(sim);
  let what = arg('catch', ''),
    frames = 0,
    spent = 0;
  const slow = [],
    update = T.update;
  T.update = (a, b) => {
    const t = process.cpuUsage();
    update.call(T, a, b);
    const d = process.cpuUsage(t),
      ms = (d.user + d.system) / 1000;
    spent += ms;
    if (frames++ > 600 && ms > 2) slow.push([f2(ms), f2(ctx.time)]);
  };
  await S.go(minutes * 60, () => {
    if (what) {
      rec.sample();
      if (
        caught(
          A,
          rec,
          ctx.city.map.buildings,
          what,
          num('nth', 1),
          arg('shot', '.cache/shots/traffic/catch.png'),
          me ? null : p,
        )
      ) {
        if (!argv.includes('--on')) process.exit();
        what = '';
      }
    }
    A.watch();
    if (kmh && pilot.done) next();
    if (kmh && Math.floor(sim.idle / 8) > Math.floor((sim.idle - 1 / 60) / 8) && sim.idle > 4) {
      backed++;
      pilot.retreat();
    } // nose to nose with somebody: a driver backs up a little
    if (frames % 15) return;
    A.sample(0.25);
    seen.n++;
    for (const v of sim.vs) {
      if (
        v.stuck > 40 &&
        locked.length < num('who', 2) &&
        !locked.some(q => Math.hypot(q[0] - v.pos[0], q[1] - v.pos[2]) < 60)
      ) {
        locked.push([v.pos[0], v.pos[2]]);
        console.log(`stands for 40 s at ${f2(ctx.time)} s: ${tell(sim, v)}`);
        waits(sim, v);
      }
      const o = was.get(v.id) ?? {};
      if (v.doors && !o.doors) seen.doors++;
      if (v.halt.on && !o.on) v.halt.stop >= 0 ? seen.stops++ : seen.halts++;
      if (v.s < v.round.b && !o.round) seen.rounds++;
      if (v.mode === 2 && o.mode !== 2) seen.wrecks++;
      was.set(v.id, { doors: v.doors, on: v.halt.on, round: v.s < v.round.b, mode: v.mode });
      if (v.rail) seen.trams++;
      if (v.kind === 'bus') seen.buses++;
      // under a bridge between two buildings, or in the underpass of a station, the lane itself lies inside the
      // footprint, elsewhere it runs less than half a car beside the wall: that is how the city is built
      if (!v.rail && v.mode === 0)
        for (const e of [-0.8, 0.8]) {
          const X = v.pos[0] - Math.sin(v.yaw) * v.half[2] * e,
            Z = v.pos[2] - Math.cos(v.yaw) * v.half[2] * e,
            i = inside(X, Z);
          if (i < 0) continue;
          const l = v.track.way[v.k];
          v.track.at(v.s - v.L / 2 + v.half[2] * e);
          const { x, z } = v.track;
          if (inside(x, z) >= 0) seen.under.add(l);
          else (near(x, z) ? tight : housed).set(l, [i, Math.round(X), Math.round(Z)]);
        }
    }
    // nobody passes an open door on the right: they are so many metres from the rear end
    for (const t of sim.open) {
      const o = (t.mods - 1) * 5,
        dx = -Math.sin(t.box[o + 3]),
        dz = -Math.cos(t.box[o + 3]),
        X = t.box[o] - dx * t.box[o + 4],
        Z = t.box[o + 2] - dz * t.box[o + 4];
      for (const v of sim.vs) {
        if (v.rail || t.door < 0.6 || -Math.sin(v.yaw) * dx - Math.cos(v.yaw) * dz < 0.85) continue;
        const x = v.pos[0] - X,
          z = v.pos[2] - Z,
          lon = x * dx + z * dz + v.L / 2,
          lat = z * dx - x * dz,
          k = `${t.id} ${v.id} ${t.halt.stop}`,
          was = side.get(k);
        if (lat > 1.5 && lat < 7) {
          if ([6.6, 13.6, 20.5, 27.5].some(d => was < d - 0.4 && lon > d + 0.4)) {
            seen.passed++;
            A.notes.push({
              t: f2(sim.time),
              what: 'passed open doors',
              x: f2(v.pos[0]),
              z: f2(v.pos[2]),
              ids: [v.id, t.id],
            });
          }
          side.set(k, lon);
        }
      }
    }
  });
  const cpu = process.cpuUsage(c0),
    R = A.report();
  T.update = update;
  const out = {
    ...R,
    inBuildings: housed.size,
    underBuildings: seen.under.size,
    passedDoors: seen.passed,
    stops: seen.stops,
    doors: seen.doors,
    halts: seen.halts,
    rounds: seen.rounds,
    wrecks: seen.wrecks,
    trams: f2(seen.trams / seen.n),
    buses: f2(seen.buses / seen.n),
    nearMisses: S.got.misses.length,
    honks: S.got.honks,
    hits: S.W.hits,
    parked: parts.parked.count,
    backed,
    driven: Math.round(me ? far : p.odometer),
  };
  console.log(JSON.stringify(out));
  console.log(
    `CPU per frame: traffic ${(spent / frames).toFixed(3)} ms, over 2 ms in ${slow.length} of ${frames} frames (worst: ${slow
      .sort((a, b) => b[0] - a[0])
      .slice(0, 5)
      .map(q => `${q[0]} ms at ${q[1]} s`)
      .join(
        ', ',
      )}); everything ${((cpu.user + cpu.system) / 1000 / frames).toFixed(3)} ms; ${minutes} min in ${((performance.now() - t0) / 1000).toFixed(0)} s`,
  );
  console.log('lines:', parts.transit.runs.map(r => `${r.ref} ${Math.round(r.len)} m`).join(', '));
  for (const [say, m] of [
    ['in buildings', housed],
    ['lanes along a wall', tight],
  ])
    if (m.size) console.log(`${say} (lane: building, x, z):`, JSON.stringify([...m].slice(0, 12)));
  const rank = n => ['stuck', 'overlap', 'passed', 'red', 'off', 'hard'].findIndex(w => n.what.startsWith(w));
  for (const n of A.notes.sort((a, b) => rank(a) - rank(b)).slice(0, num('notes', 12))) console.log(JSON.stringify(n));
  for (const h of S.W.log.slice(0, 12)) console.log('hit', h);
  ok(R.stuck === 0, `${R.stuck} stuck`);
  ok(R.red <= Math.max(1, minutes / 10), `${R.red} ran a red light`);
  ok(R.overlaps <= Math.max(2, minutes / 3), `${R.overlaps} overlaps`);
  ok(seen.passed <= 1, `${seen.passed} passed open doors`);
  ok(!housed.size, `${housed.size} lanes lead through buildings`);
  return `${R.vehicles} vehicles, ${R.meanSpeed} m/s`;
});

/** People on the sidewalks around the car, as src/people/index.ts keeps them, only without clothes: they walk, wait at
 *  lights and cross. Call step() every frame. */
async function folk(S, count) {
  const { Sim } = await src('people/sim.ts'),
    { Walks } = await src('people/graph.ts'),
    { rng } = await src('core/rng.ts'),
    { ctx, p } = S,
    P = new Sim(ctx),
    u = rng(num('seed', 7)),
    W = (P.walks = new Walks(ctx.city)),
    at = { x: 0, y: 0, z: 0, dx: 0, dz: 0, half: 0, k: 0 };
  let id = 1,
    n = 0;
  const come = first => {
    const list = [];
    W.around(p.pos[0], p.pos[2], 80, q => list.push(q));
    if (!list.length) return;
    const q = list[Math.floor(u() * list.length)],
      c = W.chains[W.pc[q]],
      s = W.p0[q] + (W.p1[q] - W.p0[q]) * u();
    W.at(c, s, at);
    if (
      (!first && Math.hypot(at.x - p.pos[0], at.z - p.pos[2]) < 35) ||
      c.spans.some(o => s > o.s0 - 1 && s < o.s1 + 1)
    )
      return;
    const i = P.all.findIndex(o => !o.on),
      o = P.all[i];
    Object.assign(o, {
      on: true,
      id: id++,
      seed: Math.floor(u() * 4e9),
      look: { body: 0, kid: false, right: null, tall: 1.75, size: [1, 1, 1], umbrella: false, pockets: false },
      x: at.x,
      y: ctx.city.ground(at.x, at.z, at.y).y,
      z: at.z,
      yaw: 0,
      v: 1.2,
      pace: 1.1 + 0.5 * u(),
      hurry: 1,
      slow: 1,
      lead: null,
      mode: 0,
      t: 0,
      calm: 0,
      last: 0,
      before: -1,
      px: 0,
      pz: 0,
      touch: 0,
      way: [],
    });
    P.place(o, c, s, u() < 0.5 ? 1 : -1);
    P.top = Math.max(P.top, i + 1);
    P.stale = true;
    n++;
  };
  ctx.people.near = (q, r) => {
    const out = [];
    for (const o of P.all)
      if (o.on && Math.hypot(o.x - q[0], o.z - q[2]) < r) out.push({ pos: [o.x, o.y, o.z], id: o.id });
    return out;
  };
  for (let k = 0; k < count * 6 && n < count; k++) come(true);
  return {
    sim: P,
    step() {
      for (const o of P.all)
        if (o.on && Math.hypot(o.x - p.pos[0], o.z - p.pos[2]) > 100) {
          o.on = false;
          n--;
        }
      for (let k = 0; k < 4 && n < count; k++) come(false);
      P.update(1 / 60);
    },
  };
}

/** whom a car lets pass at the junction ahead of it, with a note on where the two ways meet */
function whom(sim, v) {
  const { net, head, regV, regNext } = sim,
    t = v.track,
    i = sim.vs.indexOf(v),
    out = new Map();
  for (let k = v.k; k < t.n && t.from[k] - v.s < 40; k++) {
    if (!net.meet[t.way[k]]) continue;
    const inside = net.stop[t.way[k]] < 0 && v.s > t.from[k] + 0.5;
    for (const z of net.clashes(t.way[k])) {
      if (!sim.junctions.contested(v, i, k, z, inside)) continue;
      const h = head[z.lane]; // one after the other: which of them is it?
      for (let e = h; e >= 0; e = regNext[e]) {
        if (regV[e] === i) continue;
        const n = regNext[e];
        head[z.lane] = e;
        regNext[e] = -1;
        if (sim.junctions.contested(v, i, k, z, inside))
          out.set(
            sim.who(e),
            `way ${t.way[k]} ${f2(z.a0)}-${f2(z.a1)} (is at ${f2(v.s - t.from[k])}) meets ${z.lane} ${f2(z.b0)}-${f2(z.b1)}${z.merge ? ' merge' : ''} near ${f2(z.near)}`,
          );
        regNext[e] = n;
      }
      head[z.lane] = h;
    }
  }
  return out;
}

/** who waits for whom, a few steps along the queue */
function waits(sim, v, pad = '      ', seen = new Set()) {
  if (seen.has(v) || seen.size > 14) return;
  seen.add(v);
  const list = v.why === 3 ? whom(sim, v) : new Map();
  if (v.v < 0.3 && v.ahead >= 0 && v.gapA < 4) list.set(sim.vs[v.ahead], 'stands in front');
  for (const [u, why] of list) {
    console.log(
      `${pad}waits for ${tell(sim, u)} mode ${u.mode} still ${f2(u.still)}; ${why}${seen.has(u) ? ' (see above)' : ''}`,
    );
    waits(sim, u, pad + '  ', seen);
  }
}

/** A whole mission with streets full of cars and people, driven by the game's own pilot: does it get there, and does it
 *  ever stand for good? --id M01 --city city --people 160 --style careful|quick --minutes 14 */
test('mission-run', async () => {
  const id = arg('id', 'M01'),
    S = await town('/' + arg('city', 'city'), { hour: num('hour', 7.7) }),
    { ctx, M, p, sim } = S,
    { MissionPilot, engageMission } = await src('game/autopilot.ts'),
    F = await folk(S, num('people', 160)),
    { start } = M.prepare(M.def(id));
  S.cut(start.curb, start.yaw);
  await S.go(2, () => {
    F.step();
  });
  engageMission(ctx, new MissionPilot(ctx, arg('style', 'careful')));
  void M.start(id);
  let still = 0,
    worst = 0,
    where = '',
    told = 0,
    left = 0,
    last = null,
    every = 0;
  const t0 = ctx.time;
  await S.go(num('minutes', 14) * 60, () => {
    F.step();
    const r = M.run;
    if (r) {
      left = r.left;
      if (r.result) last = r.result;
    }
    if (ctx.time > every) {
      every = ctx.time + num('every', 30);
      console.log(
        `  ${f2(ctx.time - t0)} s at ${f2(p.pos[0])},${f2(p.pos[2])}, ${f2(p.speed * 3.6)} km/h, ${Math.round(left)} m left`,
      );
    }
    if (Math.abs(p.speed) < 0.3 && r && !r.result && M.hold === 'none') {
      still += 1 / 60;
      if (still > worst) {
        worst = still;
        where = `${f2(p.pos[0])},${f2(p.pos[2])}`;
      }
      if (still > told + 20) {
        told = still;
        const fx = -Math.sin(p.yaw),
          fz = -Math.cos(p.yaw);
        console.log(`  stands ${still.toFixed(0)} s at ${f2(p.pos[0])},${f2(p.pos[2])}; ahead:`);
        for (const v of sim.vs.filter(v => {
          const x = v.pos[0] - p.pos[0],
            z = v.pos[2] - p.pos[2],
            a = x * fx + z * fz;
          return a > 0 && a < 30 && Math.abs(z * fx - x * fz) < 4;
        })) {
          console.log('    ' + tell(sim, v));
          waits(sim, v);
        }
        const by = F.sim.all.filter(
          o =>
            o.on &&
            Math.hypot(o.x - p.pos[0] - fx * 5, o.z - p.pos[2] - fz * 5) < 9 &&
            ctx.city.nearestRoad(o.x, o.z, o.y, 16)?.dist < 6,
        );
        console.log(`    on the road beside it: ${by.length} people, ${by.filter(o => o.v < 0.3).length} standing`);
      }
    } else still = told = 0;
    return !M.active && ctx.time > t0 + 6;
  });
  ok(last, `${id} not finished: ${Math.round(left)} m left at ${f2(p.pos[0])},${f2(p.pos[2])}`);
  ok(worst < 95, `stood ${worst.toFixed(0)} s at ${where}`);
  return `${id} ${last.medal ?? 'no medal'} after ${(ctx.time - t0).toFixed(0)} s, longest stop ${worst.toFixed(0)} s at ${where}, ${S.W.hits} hits`;
});

let bad = 0;

for (const [name, f] of tests) {
  if (names.length ? !names.some(n => name.includes(n)) : name === 'streets' || name === 'mission-run') continue;
  const t0 = performance.now();
  try {
    const say = await f();
    console.log(`ok    ${name}: ${say ?? ''}  (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    bad++;
    console.log(
      `FAIL  ${name}: ${e.message}${e.message.length > 20 && names.length === 0 ? '' : '\n' + (e.stack ?? '').split('\n').slice(1, 5).join('\n')}`,
    );
  }
}

console.log(`${checks} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
