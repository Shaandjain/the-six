/** The test track: every manoeuvre as a function that drives the real game loop in Node and returns numbers and curves.
 *  physics.mjs checks the numbers, plot.mjs draws the curves. */
import fs from 'node:fs';
import { game, flat, block, all, kerbside, DEG, quat, v3, wrapPi, KeyPilot, rounded, outline } from './headless.mjs';

export { game, flat, block, all, kerbside, DEG, quat, wrapPi, KeyPilot, rounded };

const LONG = flat({ x0: -300, x1: 300, z0: -9000, z1: 200, cell: 100 }),
  WIDE = flat({ x0: -900, x1: 900, z0: -2500, z1: 300, cell: 50 });

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

/** Full throttle from rest. control: both pedals first, then off the brake. */
export async function launch({ control = false, seconds = 20, weather, settings } = {}) {
  const g = await game({ ground: LONG, weather, settings }),
    at = {},
    trace = [],
    T = control ? 1.5 : 0.25;
  let quarter = null,
    t0 = 0,
    z0 = 0,
    hum = 0;
  g.run(
    T + seconds,
    t => (t < T ? { gas: control, stop: control } : { gas: true }),
    g => {
      if (!t0) {
        hum = Math.max(hum, g.player.rpm);
        if (g.t < T) return;
        t0 = g.t;
        z0 = g.player.pos[2];
      }
      const t = g.t - t0,
        v = g.kmh,
        d = z0 - g.player.pos[2];
      for (const k of [60, 100, 160, 200, 250]) if (!at[k] && v >= k) at[k] = t;
      if (!quarter && d >= 402.3) quarter = { t, kmh: v };
      trace.push([t, v, g.lon, g.player.rpm, g.player.gear]);
    },
  );
  return { at, quarter, trace, hum };
}

export async function topSpeed(settings) {
  const g = await game({ ground: LONG, kmh: 285, settings });
  g.run(45, { gas: true });
  return g.kmh;
}

/** Brake key pressed at v. */
export async function stop(v, { weather, settings, abs = true } = {}) {
  const g = await game({ ground: LONG, kmh: v, weather, settings: { ...settings, abs } }),
    trace = [];
  g.run(0.5, () => ({ stick: g.cruise(v) }));
  const z = g.player.pos[2],
    t0 = g.t;
  let d = 0,
    time = 0,
    yaw = 0;
  g.run(
    30,
    () => (d ? {} : { stop: true }),
    g => {
      if (d) return;
      const m = z - g.player.pos[2];
      trace.push([g.t - t0, g.kmh, -g.lon, m]);
      yaw = Math.max(yaw, Math.abs(g.heading));
      if (g.kmh < 0.5) {
        d = m;
        time = g.t - t0;
      }
    },
  );
  return { metres: d, seconds: time, yaw, peak: Math.max(...trace.map(r => r[2])), trace };
}

/** Stick held against the stop at constant speed: steady lateral g. */
export async function skidpad(v, { weather, steer = 1, settings } = {}) {
  const g = await game({ ground: WIDE, kmh: v, weather, settings }),
    a = [],
    s = [],
    y = [];
  g.run(
    6,
    () => ({ stick: { ...g.cruise(v), steer } }),
    g => {
      if (g.t > 3) {
        a.push(g.lat);
        s.push(g.beta);
        y.push(g.car.yawRate);
      }
    },
  );
  return {
    g: mean(a),
    slip: mean(s) / DEG,
    wobble: Math.max(...a) - Math.min(...a),
    kmh: g.kmh,
    radius: g.kmh / 3.6 / mean(y),
  };
}

/** A steering key pressed out of straight running, held, let go; or the gamepad stick pushed to `pad` by a thumb that
 *  needs 70 ms. The right foot stays steady. */
export async function step(v, { pad = 0, hold = 1.6, weather } = {}) {
  const T = 0.5,
    g = await game({ kmh: v, ground: WIDE, weather }),
    L = [],
    hand = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) };
  if (pad) Object.assign(g.input, { device: 'gamepad', pad: hand, poll() {} });
  g.run(
    T + hold + 2,
    t => {
      const on = t > T && t < T + hold,
        { throttle, brake } = g.cruise(v);
      if (!pad) return { stick: { throttle, brake }, left: on };
      hand.axes[0] = -pad * (t < T ? 0 : on ? Math.min(1, (t - T) / 0.07) : Math.max(0, 1 - (t - T - hold) / 0.07));
      return { stick: { throttle, brake } };
    },
    g => L.push([g.t - T, g.lat, g.car.yawRate, g.beta / DEG, g.kmh, g.roll / DEG]),
  );
  const on = L.filter(r => r[0] > 0 && r[0] <= hold),
    late = on.filter(r => r[0] > hold - 0.5),
    ss = mean(late.map(r => r[1])),
    sy = mean(late.map(r => r[2])),
    off = L.filter(r => r[0] > hold),
    first = q => on.find(r => r[1] > q * ss)[0];
  return {
    g: ss,
    half: first(0.5),
    ninety: first(0.9),
    over: Math.max(...on.map(r => r[2])) / sy - 1,
    slip: Math.max(...L.map(r => Math.abs(r[3]))),
    settle: off.findLast(r => Math.abs(r[2]) > 0.08 * sy)[0] - hold,
    back: -Math.min(...off.map(r => r[2])) / sy,
    trace: L,
  };
}

/** Someone with nothing but keys follows a path. cap: metres along the path -> km/h */
export async function follow(
  path,
  cap,
  { kmh, weather, settings, ground = flat({ x0: -900, x1: 900, z0: -900, z1: 900 }), look, reaction } = {},
) {
  const [a, b] = path,
    g = await game({ pos: [a[0], 0, a[1]], yaw: Math.atan2(a[0] - b[0], a[1] - b[1]), kmh, weather, settings, ground }),
    P = new KeyPilot(path, s => cap(s) / 3.6, reaction, look),
    trace = [];
  let slip = 0,
    lat = 0,
    sq = 0,
    n = 0;
  g.run(
    120,
    () => (P.done ? {} : P.step(g.view(), 1 / g.fps)),
    g => {
      if (P.done) return;
      slip = Math.max(slip, Math.abs(g.beta) / DEG);
      lat = Math.max(lat, Math.abs(g.lat));
      sq += P.error ** 2;
      if (n++ % 4 === 0) trace.push([g.t, g.player.pos[0], g.player.pos[2], g.kmh, P.error]);
    },
  );
  return { done: P.done, worst: P.worst, rms: Math.sqrt(sq / n), taps: P.taps, slip, g: lat, seconds: n / 120, trace };
}

export const laneChange = (v, o) =>
  follow(
    [
      [0, 0],
      [0, -v],
      [3.4, -v * 1.45],
      [3.4, -v * 4],
    ],
    () => v,
    { kmh: v, ground: LONG, ...o },
  );

export const slalomPath = (gap = 18, wide = 1.7, n = 10) => {
  const p = [],
    z0 = 60,
    z1 = z0 + gap * n;
  for (let z = 0; z <= z1 + 80; z += 2) {
    const k = Math.max(0, Math.min(1, (z - z0 + gap / 2) / gap, (z1 + gap / 2 - z) / gap));
    p.push([wide * k * Math.sin(((z - z0) / gap) * Math.PI), -z]);
  }
  return p;
};

/** Cones every `gap` metres. room: metres between the car's flank and the nearest cone, negative = cone hit or passed
 *  on the wrong side */
export async function slalom(v, { gap = 18, wide = 1.6, ...o } = {}) {
  const r = await follow(slalomPath(gap, wide), () => v, { kmh: v, ground: LONG, ...o }),
    at = z => r.trace.find(p => -p[2] >= z)?.[1] ?? 0;
  let room = 9;
  for (let k = 0; k < 10; k++) room = Math.min(room, (k & 1 ? -1 : 1) * at(60 + gap / 2 + gap * k) - 0.95 - 0.17);
  return { ...r, room, gap };
}

/** Four right-angle corners of a town block; brakes for them, 60 between. */
export function town({ r = 12, corner = 42, between = 60, ...o } = {}) {
  const path = rounded(
      [
        [0, 0],
        [0, -90],
        [90, -90],
        [90, -180],
        [0, -180],
        [0, -290],
      ],
      r,
    ),
    P = [];
  let s = 0;
  path.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    P.push(s);
  });
  const bends = [0, 1, 2, 3].map(k => [P[1 + k * 9], P[1 + k * 9 + 8]]); /* rounded() puts nine points on every arc */
  return follow(
    path,
    s => {
      let v = between;
      for (const [a, b] of bends) {
        const d = Math.max(0, a - s, s - b - 6);
        if (s < b) v = Math.min(v, Math.sqrt((corner / 3.6) ** 2 + 2 * 6.5 * d) * 3.6);
      }
      return v;
    },
    { kmh: 50, ...o },
  );
}

/** Throttle on the floor and a key held until the tail comes round, then hands off. */
export async function powerSlide({ kmh = 45, hold = 3.5, weather, settings } = {}) {
  const g = await game({ kmh, ground: WIDE, weather, settings }),
    trace = [];
  g.run(
    0.3 + hold + 2.5,
    t => ({ gas: true, left: t > 0.3 && t < 0.3 + hold }),
    g => trace.push([g.t - 0.3, -g.beta / DEG, g.kmh, g.car.yawRate, g.lat]),
  );
  const held = trace.filter(r => r[0] > hold - 1 && r[0] < hold),
    off = trace.filter(r => r[0] > hold);
  return {
    angle: mean(held.map(r => r[1])),
    wobble: Math.max(...held.map(r => r[1])) - Math.min(...held.map(r => r[1])),
    max: Math.max(...trace.map(r => r[1])),
    kmh: mean(held.map(r => r[2])),
    straight: off.findLast(r => Math.abs(r[1]) > 3)?.[0] - hold,
    counter: -Math.min(...off.map(r => r[1])),
    trace,
  };
}

/** Handbrake for `pull` seconds with the steering key, then throttle. */
export async function handbrakeTurn({ kmh = 50, pull = 0.45, weather } = {}) {
  const g = await game({ kmh, ground: WIDE, weather }),
    trace = [];
  g.run(
    4,
    t => ({ left: t > 0.2 && t < 0.4 + pull, hand: t > 0.4 && t < 0.4 + pull, gas: t > 0.4 + pull }),
    g => trace.push([g.t, g.heading / DEG, -g.beta / DEG, g.kmh]),
  );
  return { turned: g.heading / DEG, slip: Math.max(...trace.map(r => r[2])), kmh: g.kmh, trace };
}

/** Straight over the edge of an island, or along it at an angle. */
export async function kerb(v, { height = 0.15, angle = 0, long = 60 } = {}) {
  const g = await game({
      kmh: v,
      yaw: -angle * DEG,
      pos: [-Math.tan(angle * DEG) * 30, 0, 0],
      ground: all(
        LONG,
        angle
          ? block('k', [0, 0, -400], [30, height, 60], 'ground')
          : block('k', [-40, 0, -30 - long], [40, height, -30], 'ground'),
      ),
    }),
    trace = [];
  g.run(
    108 / v + 2.5,
    t => ({ stick: g.cruise(v) }),
    g => trace.push([g.t, g.player.pos[1], g.axis(3), g.kmh, g.pitch / DEG, g.heading / DEG]),
  );
  const y = trace.map(r => r[1]);
  return {
    up: Math.max(...trace.map(r => r[2])),
    rise: Math.max(...y) - height,
    slowest: Math.min(...trace.map(r => r[3])),
    yaw: Math.max(...trace.map(r => Math.abs(r[5] + angle))),
    hits: g.heard('collision').length,
    end: g.kmh,
    trace,
  };
}

/** Steady foot, hands off, onto a kerb as the city builds them: upright face, 3 cm chamfer, pavement, all one mesh.
 *  skew = metres it comes closer per metre. */
export async function alongKerb(v, skew) {
  const g = await game({ kmh: v, ground: kerbside({ x: 1.6, skew }) });
  let up = 0,
    push = -9,
    lean = 0;
  g.run(0.8, () => ({ stick: g.cruise(v) }));
  g.run(
    Math.min(9, 216 / v),
    () => ({ stick: g.cruise(v) }),
    g => {
      up = Math.max(up, Math.abs(g.axis(3)));
      push = Math.max(push, g.lon);
      lean = Math.max(lean, Math.abs(g.roll) / DEG);
    },
  );
  return { up, push, lean, hits: g.heard('collision').length };
}

/** Over a ramp with a steady foot and hands off, down on flat road. x = metres from a seam of the ground mesh: on a
 *  seam the solver holds the floor of the car by one corner. */
export async function jump(v, { x = 0, h = 0.9 } = {}) {
  const r = [
      [x - 4, 0, -40],
      [x + 4, 0, -40],
      [x + 4, h, -52],
      [x - 4, h, -52],
    ].flat(),
    g = await game({
      kmh: v,
      pos: [x, 0, 0],
      ground: all(LONG, phys =>
        phys.addStatic('ramp', new Float32Array(r), new Uint32Array([0, 1, 2, 0, 2, 3]), 'concrete', 'ground'),
      ),
    });
  let air = 0,
    hop = 0,
    lean = 0,
    down = false;
  g.run(
    200 / v + 4,
    () => ({ stick: g.cruise(v) }),
    g => {
      const t = g.car.airTime;
      if (g.player.pos[2] > -52) return;
      if (!t && air > 0.1) down = true;
      if (down) hop = Math.max(hop, t);
      else air = Math.max(air, t);
      lean = Math.max(lean, Math.abs(g.roll) / DEG);
    },
  );
  return { air, hop, lean, yaw: Math.abs(g.heading) / DEG, kmh: g.kmh };
}

/** Streetcar track as the city reports it, in the height query only: a rail across the road and, with `along`, one
 *  under the left wheels all the way. */
export async function rails(v, { along = false, weather } = {}) {
  const g = await game({
    kmh: v,
    weather,
    city: {
      ground: (x, z) => ({
        y: 0,
        n: [0, 1, 0],
        tag: Math.abs(z + 40) < 0.055 || (along && Math.abs(x + 0.8) < 0.055) ? 'rail' : 'asphalt',
        deck: false,
      }),
    },
  });
  let up = 0;
  g.run(
    216 / v,
    () => ({ stick: g.cruise(v) }),
    g => {
      up = Math.max(up, Math.abs(g.axis(3)));
    },
  );
  return {
    wheels: g
      .heard('surface')
      .filter(e => e.to === 'rail')
      .map(e => e.wheel)
      .sort(),
    up,
    grip: g.car.roadGrip,
  };
}

/** Foot off the pedal: the gearbox goes up on its own. push = strongest shove forward in g. */
export async function coast(v) {
  const g = await game({ kmh: v });
  let push = -9;
  g.run(7, {}, g => {
    push = Math.max(push, g.lon);
  });
  return { push, shifts: g.heard('gear').filter(e => e.to > e.from).length };
}

/** Left alone for a minute, on the flat or across and along a hill. */
export async function parked({ slope = 0, yaw = 0, seconds = 60 } = {}) {
  const g = await game({
    yaw,
    ground: flat({ x0: -60, x1: 60, z0: -60, z1: 60, cell: 20, height: (x, z) => -z * slope }),
    city: { ground: (x, z) => ({ y: -z * slope, n: [0, 1, 0], tag: 'asphalt', deck: false }) },
  });
  g.run(2, {});
  const p = [...g.player.pos],
    h = g.heading;
  let far = 0,
    shake = 0;
  g.run(seconds, {}, g => {
    far = Math.max(far, Math.hypot(g.player.pos[0] - p[0], g.player.pos[1] - p[1], g.player.pos[2] - p[2]));
    shake = Math.max(shake, Math.abs(g.car.w[0]), Math.abs(g.car.w[1]), Math.abs(g.car.w[2]));
  });
  return { mm: far * 1000, turn: Math.abs(g.heading - h) / DEG, shake };
}

/** The same key presses at another frame rate. */
export async function sameKeys(fps) {
  const g = await game({ fps, ground: WIDE }),
    plan = [
      [3, { gas: true }],
      [0.8, { gas: true, left: true }],
      [0.6, { right: true }],
      [1, { gas: true }],
      [0.4, { stop: true, left: true }],
      [0.6, { left: true, hand: true }],
      [2, { gas: true }],
      [1.2, { stop: true }],
    ],
    path = [];
  g.run(
    9.6,
    t => {
      for (const [d, k] of plan) {
        if (t < d - 1e-6) return k;
        t -= d;
      }
      return {};
    },
    g => path.push([g.player.pos[0], g.player.pos[2]]),
  );
  return { pos: [...g.player.pos], kmh: g.kmh, yaw: g.heading, path };
}

/** Steered into a wall on the right at an angle, throttle on. */
export async function wall(v, angle, { settings, seconds = 2 } = {}) {
  const g = await game({
      kmh: v,
      yaw: -angle * DEG,
      pos: [4.4 - Math.sin(angle * DEG) * 28, 0, 0],
      settings,
      ground: all(LONG, block('w', [5.5, 0, -900], [9, 5, 60])),
    }),
    trace = [];
  let hit = 0,
    before = v;
  g.run(
    3 + seconds,
    () => ({ gas: g.kmh < v }),
    g => {
      if (!hit && g.heard('collision').length) hit = g.t;
      if (!hit) before = g.kmh;
      trace.push([g.t - hit, g.kmh, g.heading / DEG, g.player.pos[0]]);
    },
  );
  const e = g.heard('collision'),
    after = trace.filter(r => r[0] > 0 && r[0] < 0.4);
  return {
    before,
    kept: Math.min(...after.map(r => r[1])) / before,
    heading: g.heading / DEG,
    events: e.length,
    first: e[0],
    damage: g.player.damage,
    up: g.car.R[4],
    x: Math.max(...trace.map(r => r[3])),
    trace,
  };
}

/** Something from the street in the way. */
export async function prop(v, p) {
  const g = await game({ kmh: v });
  g.phys.addProp({
    type: 'bin',
    pos: [0.4, 0, -25],
    yaw: 0,
    radius: 0.35,
    height: 1.1,
    mass: 60,
    breakSpeed: 1.5,
    ...p,
  });
  let low = 1e9;
  g.run(
    1 + 110 / v,
    () => ({ stick: g.cruise(v) }),
    g => {
      if (g.player.pos[2] < -22 && g.player.pos[2] > -34) low = Math.min(low, g.kmh);
    },
  );
  return {
    lost: 1 - low / v,
    broken: g.heard('prop-hit').length,
    event: g.heard('collision')[0],
    pose: g.phys.propPose(1),
    damage: g.player.damage,
    kmh: g.kmh,
  };
}

const REG = new Map(
    JSON.parse(fs.readFileSync(new URL('../../../data/props.json', import.meta.url), 'utf8')).props.map(p => [
      p.name,
      p,
    ]),
  ),
  ALONG = Math.PI / 2;

/** Stands a prop with its real numbers from data/props.json at x, z; yaw ALONG = its long side runs along the road, its
 *  front faces the car on the left. */
export const stand = (g, type, x, z, yaw = 0) => {
  const { radius, height, mass, breakSpeed } = REG.get(type);
  return g.phys.addProp({ type, pos: [x, 0, z], yaw, radius, height, mass, breakSpeed });
};

/** The face of a row of barriers 5.5 m to the right, met at an angle with the foot down, like wall(). untidy = metres
 *  every piece may stand out of line, gap = metres between two pieces. */
export async function row(type, v, angle, { untidy = 0, gap = 0 } = {}) {
  const g = await game({ kmh: v, yaw: -angle * DEG, pos: [4.4 - Math.sin(angle * DEG) * 28, 0, 0], ground: LONG }),
    O = outline(type, 0);
  for (let k = 0, z = 30; z > -500; k++, z -= O[1] - O[0] + gap)
    stand(g, type, 5.5 - O[2] + untidy * Math.sin(k * 2.4), z, ALONG);
  let hit = 0,
    before = v,
    low = 1e9,
    drop = 0,
    last = 0,
    turn = 0,
    lift = 0,
    slow = 1e9;
  g.run(
    7,
    () => ({ gas: g.kmh < v }),
    g => {
      if (!hit && g.heard('collision').length) hit = g.t;
      if (!hit) before = g.kmh;
      else {
        slow = Math.min(slow, g.kmh);
        if (g.t < hit + 0.4) low = Math.min(low, g.kmh);
        else {
          drop = Math.max(drop, last - g.kmh);
          turn = Math.max(turn, Math.abs(g.heading) / DEG);
          lift = Math.max(lift, g.player.pos[1]);
        }
      }
      last = g.kmh;
    },
  );
  return {
    kept: low / before,
    slowest: slow / before,
    drop,
    turn,
    lift,
    up: g.car.R[4],
    x: g.player.pos[0],
    events: g.heard('collision'),
    broken: g.heard('prop-hit').length,
  };
}

/** Straight onto the end of a row of n pieces that points at the car, `off` metres beside its middle. */
export async function headOn(type, v, n, off = 0) {
  const g = await game({ kmh: v, ground: LONG }),
    O = outline(type, REG.get(type).radius);
  for (let k = 0; k < n; k++) stand(g, type, off, -30 - k * (O[1] - O[0]), ALONG);
  let turn = 0;
  g.run(
    108 / v + 3,
    () => ({}),
    g => {
      turn = Math.max(turn, Math.abs(g.heading) / DEG);
    },
  );
  const e = g.heard('collision');
  return {
    dv: Math.max(0, ...e.map(x => x.impulse / 1450)),
    broken: g.heard('prop-hit').length,
    z: g.player.pos[2],
    kmh: g.kmh,
    turn,
    up: g.car.R[4],
    events: e,
  };
}

/** Straight past a prop that stands beside the lane, `gap` metres between flank and outline. Counts what was
 *  touched. */
export async function past(type, gap, { v = 50, x = 0.95 + gap - outline(type, REG.get(type).radius)[2] } = {}) {
  const g = await game({ kmh: v });
  stand(g, type, x, -25, ALONG);
  g.run(180 / v, () => ({ stick: g.cruise(v) }));
  return g.heard('collision').length + g.heard('prop-hit').length;
}

/** From rest, a metre in front of something, foot down for three seconds. */
export async function push(type) {
  const g = await game({}),
    d = outline(type, REG.get(type).radius)[3];
  stand(g, type, 0.2, -2.27 - 1 - d);
  g.run(3, () => ({ stick: { throttle: g.kmh < 5 ? 0.5 : 0 } }));
  return { metres: -g.player.pos[2], broken: g.heard('prop-hit').length };
}

/** Through a shrub and into a street tree ten metres tall that stands `off` metres beside the middle of the car. */
export async function trees(v, off = 0.2) {
  const g = await game({ kmh: v });
  g.phys.addTrees('t', new Float32Array([0.1, 0, -20, 1.5, 0.6, off, 0, -45, 10, 3]));
  let hit = 0,
    low = 1e9,
    turn = 0;
  g.run(
    5,
    () => ({ stick: g.t < 3 ? g.cruise(v) : {} }),
    g => {
      if (!hit && g.heard('collision').length) hit = g.t;
      if (hit) {
        turn = Math.max(turn, Math.abs(g.heading) / DEG);
        if (g.t < hit + 0.3) low = Math.min(low, g.kmh);
      }
    },
  );
  const { trunks } = g.phys.stats;
  g.phys.removeTrees('t');
  return {
    z: g.player.pos[2],
    events: g.heard('collision'),
    kept: low / v,
    turn,
    solid: trunks,
    left: g.phys.stats.trunks,
  };
}

/** Another vehicle at `at`, facing `byaw`, driving at `vel` until somebody hits it. */
export async function vehicle(o) {
  const half = o.half ?? [0.92, 0.72, 2.3],
    g = await game({ kmh: o.kmh, pos: o.pos, yaw: o.yaw }),
    b = g.phys.addVehicleBody(half, o.mass ?? 1600),
    q = quat.fromYaw(o.byaw ?? 0),
    vel = o.vel ?? [0, 0, 0];
  let p = [o.at[0], half[1], o.at[2]],
    before = o.kmh,
    hit = 0,
    low = 1e9,
    up = 1;
  b.set(p, q, vel);
  g.mods.splice(2, 0, {
    name: 'other',
    fixed(h) {
      if (b.get().dynamic) return;
      p = [p[0] + vel[0] * h, p[1], p[2] + vel[2] * h];
      b.set(p, q, vel);
    },
  });
  g.run(
    o.seconds ?? 4,
    t => o.keys?.(t, g) ?? { stick: g.cruise(o.kmh) },
    g => {
      if (!hit && g.heard('collision').length) hit = g.t;
      if (!hit) before = g.kmh;
      else if (g.t < hit + 0.5) low = Math.min(low, g.kmh);
      up = Math.min(up, g.car.R[4]);
    },
  );
  const s = b.get();
  return {
    before,
    low,
    kmh: g.kmh,
    up,
    theirs: { dynamic: s.dynamic, kmh: Math.hypot(...s.vel) * 3.6, up: 1 - 2 * (s.q[0] ** 2 + s.q[2] ** 2) },
    events: g.heard('collision'),
    damage: g.player.damage,
    heading: g.heading / DEG,
    pos: g.player.pos,
  };
}

/** Twenty minutes of somebody's little brother: random keys in a yard with walls, islands, a ramp, posts and parked
 *  cars. */
export async function soak(minutes, seed = 1) {
  let s = seed * 48271;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647,
    R = 90,
    yard = all(
      flat({ x0: -R, x1: R, z0: -R, z1: R, cell: 15 }),
      ...[
        [-R, -R, R, -R + 2],
        [-R, R - 2, R, R],
        [-R, -R, -R + 2, R],
        [R - 2, -R, R, R],
      ].map((w, i) => block('w' + i, [w[0], 0, w[1]], [w[2], 6, w[3]])),
      ...[0, 1, 2, 3].map(i =>
        block('k' + i, [-50 + i * 28, 0, -30 + (i & 1) * 40], [-38 + i * 28, 0.15, -14 + (i & 1) * 40], 'ground'),
      ),
      phys => {
        const r = [
          [-6, 0, 60],
          [6, 0, 60],
          [6, 1.2, 50],
          [-6, 1.2, 50],
        ].flat();
        phys.addStatic('ramp', new Float32Array(r), new Uint32Array([0, 1, 2, 0, 2, 3]), 'concrete', 'ground');
      },
    );
  const lane = { lane: {}, s: 0, off: 0, pos: [0, 0, 0], yaw: 0, dist: 0 },
    g = await game({ ground: yard, settings: { tc: 0, stability: 0 }, city: { nearestLane: () => lane } });
  for (let i = 0; i < 40; i++)
    g.phys.addProp({
      type: ['bin', 'lamp', 'bollard', 'signal_mast'][i & 3],
      pos: [rnd() * 150 - 75, 0, rnd() * 150 - 75],
      yaw: 0,
      radius: 0.12 + 0.2 * (i % 4 === 0),
      height: [1.1, 8, 1, 6.4][i & 3],
      mass: [60, 220, 80, 450][i & 3],
      breakSpeed: [1.5, 9, 8, -1][i & 3],
    });
  for (let i = 0; i < 8; i++) {
    const b = g.phys.addVehicleBody([0.92, 0.72, 2.3], 1600);
    b.set([rnd() * 140 - 70, 0.72, rnd() * 140 - 70], quat.fromYaw(rnd() * 6), [0, 0, 0]);
  }
  let next = 0,
    keys = {},
    bad = '',
    fast = 0,
    low = 0,
    worst = 0,
    n = 0;
  const t0 = performance.now();
  g.run(
    minutes * 60,
    t => {
      if (t >= next) {
        next = t + 0.2 + rnd() * 1.6;
        const steer = rnd();
        keys = { gas: rnd() < 0.72, stop: rnd() < 0.2, left: steer < 0.35, right: steer > 0.65, hand: rnd() < 0.12 };
        if (rnd() < 0.02) g.tap('KeyT');
        if (rnd() < 0.03) g.tap('KeyR');
      }
      return keys;
    },
    g => {
      n++;
      const { p, v, w } = g.car;
      if (bad) return;
      if (![...p, ...v, ...w, g.player.rpm, ...g.car.wheels.map(x => x.omega)].every(Number.isFinite))
        bad = `not a number after ${g.t.toFixed(1)} s`;
      else if (p[1] < -0.5 || Math.abs(p[0]) > R + 3 || Math.abs(p[2]) > R + 3)
        bad = `left the yard after ${g.t.toFixed(1)} s at ${p}`;
      fast = Math.max(fast, Math.hypot(...v));
      worst = Math.max(worst, Math.hypot(...w));
      low = Math.min(low, p[1]);
    },
  );
  return {
    bad,
    minutes: g.t / 60,
    fast: fast * 3.6,
    spin: worst,
    crashes: g.heard('collision').length,
    resets: g.heard('reset').length,
    rewinds: g.heard('rewind').length / 2,
    msPerStep: (performance.now() - t0) / n,
  };
}

// ---------------------------------------------------------------- cameras
const heading = c => Math.atan2(-(c.target[0] - c.pos[0]), -(c.target[2] - c.pos[2]));

/** What the chase camera shows at constant speed in a 1512 x 982 window, measured at the points of the car that the
 *  table in docs/research/game-feel.md 10.1 uses. */
export async function framing(v, { view = 'chase', fov = 50 } = {}) {
  const g = await game({ kmh: v, ground: LONG, view, settings: { fov } });
  g.run(4, () => (v ? { stick: g.cruise(v) } : {}));
  const c = g.ctx.r.camera,
    p = g.player.pos,
    axle = 1.2285,
    at = (x, y, back) => g.see([p[0] + x, p[1] + y, p[2] + axle + back]);
  return {
    fov: c.fovY / DEG,
    behind: c.pos[2] - p[2] - axle,
    height: c.pos[1] - p[1],
    pitch: -Math.asin((c.target[1] - c.pos[1]) / 10) / DEG,
    car: (1.9 * 491) / Math.tan(c.fovY / 2) / (c.pos[2] - p[2] - axle - 0.15),
    /* the table measures the depth along the ground */ horizon: (g.see([p[0], c.pos[1], p[2] - 1e5])[1] / 982) * 100,
    roof: (at(0, 1.322, -0.9)[1] / 982) * 100,
    bumper: (at(0, 0.33, 1.05)[1] / 982) * 100,
  };
}

/** How the chase camera follows a corner: the car turns into the picture first, the camera comes after and does not
 *  swing past. */
export async function follows(v, radius, turn) {
  const g = await game({ kmh: v, ground: WIDE });
  g.run(0.5, () => ({ stick: g.cruise(v) }));
  let steer = 0,
    lead = 0,
    past = 0,
    end = 0,
    settled = 0;
  const trace = [];
  g.run((turn * DEG * radius) / (v / 3.6) + 4, () => {
    if (!end && g.heading >= turn * DEG) end = g.t;
    steer += (g.player.steerFor(end ? 0 : 1 / radius) - steer) * 0.23;
    const d = wrapPi(g.player.yaw - heading(g.ctx.r.camera)) / DEG;
    trace.push([g.t - 0.5, d]);
    if (!end) lead = Math.max(lead, d);
    else {
      past = Math.max(past, -d);
      if (Math.abs(d) > 1) settled = g.t - end;
    }
    return { stick: { ...g.cruise(v), steer } };
  });
  return { lead, past, settled, trace };
}

/** Through a laneway with a bend, backwards to a wall, beside a truck: is anything ever between the lens and the car,
 *  is the lens ever inside something? jump = metres the camera moves against the car in one frame beyond what the car
 *  itself does. */
export async function tightSpots(view = 'chase') {
  const walls = all(
    flat({ x0: -80, x1: 120, z0: -140, z1: 60 }),
    block('a', [-2.4, 0, -60], [-1.9, 9, 40]),
    block('b', [2.1, 0, -52.5], [2.6, 9, 40]),
    block('c', [-2.4, 0, -61], [80, 9, -60.5]),
    block('d', [2.1, 0, -53], [80, 9, -52.5]),
    block('e', [-2.4, 0, 9], [2.6, 9, 9.5]),
  );
  const g = await game({ ground: walls, view, settings: { shake: 0 } }),
    truck = g.phys.addVehicleBody([1.25, 1.7, 4.5], 9000);
  truck.set([40, 1.7, -54.5], quat.fromYaw(Math.PI / 2), [0, 0, 0]);
  let blocked = 0,
    inside = 0,
    jump = 0,
    near = 9,
    last = null,
    n = 0;
  const look = () => {
    const c = g.ctx.r.camera,
      p = g.player.pos,
      o = [p[0], p[1] + 1.1, p[2]],
      d = [0, 1, 2].map(i => c.pos[i] - o[i]),
      l = Math.hypot(...d),
      u = d.map(x => x / l),
      rel = [c.pos[0] - p[0], c.pos[1] - p[1], c.pos[2] - p[2]];
    n++;
    if (g.phys.ray(o, u, l, ['building', 'car', 'ground'])) blocked++;
    if (g.phys.sweepBall(c.pos, u, 0.01, 0.1, true) < 0.005) inside++;
    near = Math.min(near, l);
    if (last)
      jump = Math.max(
        jump,
        Math.hypot(rel[0] - last[0], rel[1] - last[1], rel[2] - last[2]) -
          (Math.hypot(...g.player.vel) * g.ctx.timeScale) / g.fps,
      );
    last = rel;
  };
  g.run(0.5, {});
  const P = new KeyPilot(
    rounded(
      [
        [0, 0],
        [0, -56.5],
        [75, -56.5],
      ],
      5,
    ),
    s => (s > 34 && s < 62 ? 5 : 8.5),
  );
  g.run(3, t => {
    look();
    return t < 2 ? { stop: true } : {};
  });
  g.run(24, () => {
    look();
    return P.done ? { stop: g.kmh > 1 } : P.step(g.view());
  });
  return { blocked, inside, jump, near, frames: n, done: P.done, hits: g.heard('collision').length };
}

/** Counts the pictures marked as a cut and the largest move of the lens against the car between two that are not. */
const steps = g => {
  const c = g.ctx.r.camera,
    s = { most: 0, cuts: 0 },
    render = g.ctx.r.render;
  let last = null,
    cut = false;
  Object.defineProperty(c, 'cut', {
    get: () => cut,
    set: v => {
      cut = v;
    },
  });
  g.ctx.r.render = () => {
    const rel = [0, 1, 2].map(i => c.pos[i] - g.player.pos[i]);
    if (cut) s.cuts++;
    else if (last) s.most = Math.max(s.most, Math.hypot(...rel.map((x, i) => x - last[i])));
    last = rel;
    render();
  };
  return s;
};

/** Every view after the other while cornering. */
export async function switching(v = 70) {
  const g = await game({ kmh: v, ground: WIDE }),
    seen = [],
    s = steps(g);
  g.run(7, t => {
    if (t % 1 < 1 / 60) {
      g.tap('KeyC');
      seen.push(g.cam.mode);
    }
    return { stick: { ...g.cruise(v), steer: 0.3 } };
  });
  return { seen, ...s };
}

/** Does a ball as large as the near plane touch anything solid? */
const touching = g => {
  const c = g.ctx.r.camera,
    r = c.near * Math.hypot(1, Math.tan(c.fovY / 2) * Math.hypot(1, 1512 / 982));
  return [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ].some(d => g.phys.sweepBall(c.pos, d, 0.002, r, true) < 0.0019);
};

/** Nose pressed against a wall with the foot down: frames in which the lens touches it. */
export async function against(view, back = false) {
  const g = await game({ kmh: 40, view, ground: all(flat(), block('w', [-20, 0, -31], [20, 6, -30])) });
  let n = 0;
  if (back) g.input.press('KeyX');
  g.run(5, () => {
    if (g.t > 0.05 && touching(g)) n++;
    return { gas: true };
  });
  return n;
}

/** Parked a metre in front of something, then away from it: frames in which it stands between the lens and the car. */
export async function screened(type) {
  const g = await game({}),
    look = () => {
      const c = g.ctx.r.camera.pos,
        p = g.player.pos,
        o = [p[0], p[1] + 1.1, p[2]],
        d = v3.sub(c, o),
        l = v3.len(d);
      if (g.t > 0.05 && g.phys.ray(o, v3.scale(d, 1 / l), l, ['prop'])) n++;
    };
  let n = 0;
  stand(g, type, 0, 3.3 - outline(type, 0)[2]);
  g.run(4, t => {
    look();
    return { gas: t > 1.5 };
  });
  return n;
}

/** The photo camera flown forward for 8 s while it looks down a little: along the road and up to the wall 30 m ahead,
 *  not into the asphalt. */
export async function photo() {
  const g = await game({ ground: all(flat(), block('w', [-20, 0, -31], [20, 6, -30])) }),
    c = g.ctx.r.camera;
  g.run(1, {});
  g.ctx.mode = g.cam.mode = 'photo';
  g.input.press('KeyW');
  let n = 0,
    low = 9;
  for (let i = 0; i < 480; i++) {
    g.frame();
    n += touching(g);
    low = Math.min(low, c.pos[1]);
  }
  return { z: c.pos[2], touches: n, low };
}

/** A camera path of three keys around the moving car and the flight back to the chase view. */
export async function cameraPath(v = 50) {
  const g = await game({ kmh: v, ground: WIDE });
  g.run(1, () => ({ stick: g.cruise(v) }));
  let ended = 0;
  const s = steps(g),
    key = (t, x, y, z) => ({ t, pos: [x, y, z], target: [0, 0.7, 0], local: true });
  g.cam.script([key(0, 5, 1, -7), key(2, 6, 1.6, 3), key(4, 0, 1.9, 6)], () => ended++);
  g.run(6, () => ({ stick: g.cruise(v) }));
  return { ended, mode: g.cam.mode, ...s };
}
