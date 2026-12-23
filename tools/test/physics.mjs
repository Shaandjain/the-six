/** Numeric tests of the car, the collision world, the input filters and the cameras. They run the real game loop in
 *  Node, no page and no GPU.
 *  node --test tools/test/physics.mjs            one to three minutes; every test prints what it measured
 *  node tools/test/vehicle/plot.mjs              the same manoeuvres as pictures */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vehicle/runs.mjs';

const { game, flat, block, all, kerbside, DEG } = T;

/** value inside [a, b], with a readable complaint */
const within = (name, x, a, b, unit = '') =>
  assert.ok(x >= a && x <= b, `${name} is ${typeof x === 'number' ? x.toFixed(3) : x} ${unit}, wanted ${a} to ${b}`);

const say = (t, s) => t.diagnostic(s),
  f = (x, n = 2) => x.toFixed(n);

test('acceleration', async t => {
  const k = await T.launch(),
    c = await T.launch({ control: true }),
    top = await T.topSpeed();
  say(
    t,
    `throttle key: 0-100 ${f(k.at[100])} s, 0-160 ${f(k.at[160])}, 0-200 ${f(k.at[200])}, 0-250 ${f(k.at[250])}; launch control: 0-100 ${f(c.at[100])}, 0-200 ${f(c.at[200])}, 400 m in ${f(c.quarter.t)} s at ${f(c.quarter.kmh, 0)} km/h; top speed ${f(top, 0)}`,
  );
  within('0-100 with launch control', c.at[100], 3.0, 3.35, 's');
  within('0-100 with the key alone', k.at[100], 3.1, 3.7, 's');
  within('0-200', c.at[200], 10.2, 11.0, 's');
  within('quarter mile', c.quarter.t, 10.9, 11.5, 's');
  within('top speed', top, 292, 300, 'km/h');
});

test('braking', async t => {
  const a = await T.stop(100),
    b = await T.stop(200),
    n = await T.stop(100, { abs: false });
  say(
    t,
    `100-0 in ${f(a.metres, 1)} m, ${f(a.seconds)} s; 200-0 in ${f(b.metres, 1)} m; without ABS ${f(n.metres, 1)} m`,
  );
  within('100-0', a.metres, 28, 32.5, 'm');
  within('200-0', b.metres, 90, 108, 'm');
  within('100-0 with locked wheels', n.metres, a.metres, 42, 'm');
  within('yaw while braking', a.yaw / DEG, 0, 1, 'deg');
});

test('skidpad: grip rises with speed', async t => {
  const V = [40, 60, 80, 100, 130, 160, 200, 250],
    g = [];
  for (const v of V) g.push(await T.skidpad(v));
  say(t, V.map((v, i) => `${v}: ${f(g[i].g)} g`).join(', '));
  within('100 km/h', g[3].g, 1.29, 1.42, 'g');
  within('200 km/h', g[6].g, 1.45, 1.72, 'g');
  assert.ok(g[7].g > g[3].g + 0.2, 'downforce is felt');
  for (const r of g) {
    within('body slip', Math.abs(r.slip), 0, 4, 'deg');
    within('wobble in a steady corner', r.wobble, 0, 0.16, 'g');
  }
});

test('grip on other surfaces', async t => {
  const o = [];
  const run = async (n, w, a, b) => {
    const r = await T.stop(100, { weather: w }),
      s = await T.skidpad(60, { weather: w });
    o.push(`${n}: 100-0 ${f(r.metres, 0)} m, ${f(s.g)} g`);
    within(n + ' 100-0', r.metres, a, b, 'm');
  };
  await run('wet', { wetness: 1 }, 36, 48);
  await run('snow', { snow: 1 }, 50, 75);
  say(t, o.join('; '));
});

test('steering step: quick, damped, never diverges', async t => {
  for (const v of [60, 80, 130, 200, 260]) {
    const k = await T.step(v),
      p = await T.step(v, { pad: 1 });
    say(
      t,
      `${v} km/h: key ${f(k.g)} g, half after ${f(k.half)} s, 90 % after ${f(k.ninety)} s, settled ${f(k.settle)} s after release; stick 90 % after ${f(p.ninety)} s, yaw overshoot ${f(p.over * 100, 0)} %`,
    );
    within('key, 90 % of the cornering force', k.ninety, 0.25, 0.48, 's');
    within('stick, 90 %', p.ninety, 0.2, 0.36, 's');
    within('settling after release', k.settle, 0, 0.5, 's');
    within('yaw overshoot', p.over, 0, 0.25);
    within('swing to the other side', p.back, 0, 0.25);
    within('body slip', Math.max(k.slip, p.slip), 0, 6, 'deg');
  }
});

test('a person with keys only can place the car', async t => {
  for (const v of [60, 130, 220]) {
    const r = await T.laneChange(v);
    say(t, `lane change at ${v}: worst ${f(r.worst)} m off, ${r.taps} taps`);
    assert.ok(r.done);
    within('lane change error', r.worst, 0, 0.5, 'm');
  }
  const s = await T.slalom(60);
  say(t, `18 m slalom at 60 km/h: ${f(s.room)} m between car and cones, ${f(s.g)} g`);
  within('room at the cones', s.room, 0.1, 1, 'm');
  for (const [n, o] of [
    ['dry, 42 km/h', {}],
    ['wet, 34 km/h', { corner: 34, weather: { wetness: 1 } }],
    ['snow, 26 km/h', { corner: 26, between: 40, weather: { snow: 1 } }],
  ]) {
    const r = await T.town(o);
    say(t, `four town corners of 12 m radius, ${n}: worst ${f(r.worst)} m, rms ${f(r.rms)} m`);
    assert.ok(r.done);
    within('town error', r.worst, 0, 0.8, 'm');
  }
});

test('power slide: holds an angle, straightens by itself', async t => {
  for (const [n, w] of [
    ['dry', {}],
    ['wet', { wetness: 1 }],
  ]) {
    const r = await T.powerSlide({ weather: w });
    say(t, `${n}: ${f(r.angle, 0)} deg at ${f(r.kmh, 0)} km/h, straight ${f(r.straight)} s after letting go`);
    within('angle', r.angle, 20, 45, 'deg');
    within('largest angle', r.max, 20, 48, 'deg');
    within('wobble', r.wobble, 0, 5, 'deg');
    within('time to straighten', r.straight, 0.2, 1.3, 's');
    within('snap to the other side', r.counter, 0, 6, 'deg');
  }
  const h = await T.handbrakeTurn();
  say(t, `handbrake 0.45 s at 50 km/h turns the car ${f(h.turned, 0)} deg`);
  within('handbrake turn', h.turned, 50, 110, 'deg');
  const tight = await T.powerSlide({ settings: { tc: 2, stability: 2 } });
  within('slip with the strong assists', tight.max, 0, 14, 'deg');
});

test('kerbs', async t => {
  for (const v of [30, 60, 120]) {
    const r = await T.kerb(v);
    say(
      t,
      `15 cm kerb square at ${v}: ${f(r.up)} g peak, body ${f(r.rise * 100, 0)} cm above ride height, ${f(v - r.slowest, 1)} km/h lost`,
    );
    within('peak', r.up, 1.2, 5, 'g');
    within('hop', r.rise, -0.01, 0.2, 'm');
    within('speed', r.slowest, v * 0.93, v);
    within('yaw', r.yaw, 0, 3, 'deg');
    assert.equal(r.hits, 0, 'the body does not touch the kerb');
  }
  for (const v of [60, 120]) {
    const r = await T.kerb(v, { angle: 8 });
    say(t, `at 8 degrees, ${v} km/h: ${f(r.yaw, 1)} deg off course`);
    within('course', r.yaw, 0, 6, 'deg');
  }
});

test('kerbs, rails and seams as the city builds them', async t => {
  for (const v of [30, 60, 100])
    for (const skew of [0.02, 0.15]) {
      const r = await T.alongKerb(v, skew);
      say(
        t,
        `12 cm kerb with a chamfer, ${v} km/h, closing in ${f(skew * 100, 0)} cm per metre: ${f(r.up)} g up, ${f(r.push)} g forward, leans ${f(r.lean, 1)} deg`,
      );
      within('vertical', r.up, 0, 1.3, 'g');
      within('shove forward', r.push, -1, 0.4, 'g');
      within('lean', r.lean, 0, 8, 'deg');
      assert.equal(r.hits, 0, 'the body does not touch');
    }
  const g = await game({ kmh: 30, ground: kerbside({ x: 0.2, h: 0.02 }) });
  g.run(0.5, {});
  assert.deepEqual(
    g.player.wheels.map(w => w.tag),
    ['asphalt', 'cobble', 'asphalt', 'cobble'],
    'every wheel knows its own surface in a mesh with several',
  );
  for (const v of [15, 60, 200]) {
    const r = await T.rails(v);
    assert.deepEqual(r.wheels, [0, 1, 2, 3], `one tick per wheel over a rail at ${v}`);
    within('rail', r.up, 0, 0.6, 'g');
  }
  const ride = await T.rails(60, { along: true, weather: { wetness: 1 } }),
    road = await T.rails(60, { weather: { wetness: 1 } });
  assert.deepEqual(ride.wheels, [1, 3], 'riding along a rail is quiet');
  say(t, `two wheels along a wet rail keep ${f((ride.grip / road.grip) * 100, 0)} % of the grip`);
  within('grip along a wet rail', ride.grip / road.grip, 0.9, 0.99);
  block('late', [45, 0, -5], [55, 3, 5], 'ground', 'wood')(g.phys);
  g.phys.flush([50, 0, 0], 40);
  const h = g.phys.ray([50, 10, 0], [0, -1, 0], 20, ['ground']);
  within('ground that has just been added', h?.pos[1], 2.99, 3.01, 'm');
  assert.equal(h.tag, 'wood');
});

test('jumps land level and stay down', async t => {
  for (const [v, x, h] of [
    [70, 0, 0.9],
    [100, 0, 0.9],
    [100, 7, 0.9],
    [140, 0, 0.9],
    [130, 0, 1.4],
  ]) {
    const r = await T.jump(v, { x, h });
    say(
      t,
      `ramp of ${h} m at ${v} km/h: ${f(r.air)} s in the air, leans ${f(r.lean, 1)} deg, ${f(r.hop)} s of hopping afterwards`,
    );
    within('time in the air', r.air, 0.3, 1.5, 's');
    within('lean', r.lean, 0, 2, 'deg');
    within('hop', r.hop, 0, 0.25, 's');
    within('off course', r.yaw, 0, 2, 'deg');
    within('speed', r.kmh, v * 0.95, v * 1.05, 'km/h');
  }
});

test('standing still means standing still', async t => {
  for (const [n, o] of [
    ['flat', {}],
    ['8 % hill', { slope: 0.08 }],
    ['across an 8 % hill', { slope: 0.08, yaw: Math.PI / 2 }],
  ]) {
    const r = await T.parked(o);
    say(t, `${n}: ${f(r.mm, 3)} mm in 60 s`);
    within('drift', r.mm, 0, 10, 'mm');
    within('turning', r.turn, 0, 0.05, 'deg');
    within('shaking', r.shake, 0, 0.002, 'rad/s');
  }
});

test('same drive at 30, 60 and 120 frames per second', async t => {
  const a = await T.sameKeys(60);
  for (const n of [30, 120]) {
    const b = await T.sameKeys(n),
      d = Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]);
    say(t, `${n} fps ends ${f(d * 1000, 1)} mm from 60 fps after ten seconds of hard driving`);
    within('distance', d, 0, 0.25, 'm');
    within('speed', Math.abs(a.kmh - b.kmh), 0, 0.5, 'km/h');
  }
});

test('walls turn the car, they do not stop it', async t => {
  for (const [v, a, keep] of [
    [80, 8, 0.95],
    [80, 15, 0.9],
    [80, 24, 0.88],
    [140, 15, 0.9],
    [200, 10, 0.92],
  ]) {
    const r = await T.wall(v, a);
    say(t, `${v} km/h at ${a} deg keeps ${f(r.kept * 100, 0)} %, heading ${f(r.heading, 0)} deg`);
    within('speed kept', r.kept, keep, 1);
    within('parallel to the wall', Math.abs(r.heading), 0, 4, 'deg');
    assert.ok(r.events > 0, 'the crash is announced');
    within('upright', r.up, 0.99, 1);
    within('stays on this side', r.x, 0, 4.75, 'm');
  }
  const h = await T.wall(100, 90);
  say(t, `head on at 100: ${h.first.other}, dv ${f(h.first.impulse / 1450, 0)} m/s, damage ${f(h.damage)}`);
  assert.equal(h.first.other, 'building');
  within('damage', h.damage, 0.2, 0.5);
  within('upright', h.up, 0.97, 1);
  assert.equal(
    (await T.wall(100, 90, { settings: { damage: false } })).damage > 0,
    true,
    'the value is still counted for missions',
  );
});

test('damage bends the steering, repair and rewind undo it', async t => {
  const g = await game({
      kmh: 90,
      yaw: -40 * DEG,
      pos: [-16, 0, 0],
      ground: all(flat(), block('w', [5.5, 0, -900], [9, 5, 60])),
    }),
    p = g.player;
  g.run(1.5, {});
  say(t, `into a wall at 40 deg: damage ${f(p.damage)}, steering bent by ${f(Math.abs(p.pull) / DEG)} deg`);
  assert.ok(p.damage > 0.02 && p.pull !== 0);
  g.input.press('KeyR');
  g.run(1.2, {});
  g.input.release('KeyR');
  g.run(0.1, {});
  assert.deepEqual([p.damage, p.pull], [0, 0], 'before the crash nothing was broken');
  g.run(1.5, {});
  assert.ok(p.damage > 0.02 && p.pull !== 0, 'the same crash again');
  p.damage = 0;
  g.run(0.1, {});
  assert.equal(p.pull, 0, 'writing damage = 0 repairs everything');
});

test('street furniture', async t => {
  for (const [type, o, v, a, b] of [
    ['cone', { mass: 4, breakSpeed: 1, radius: 0.2, height: 0.75 }, 60, 0, 0.01],
    ['bin', { mass: 90, breakSpeed: 5 }, 60, 0.005, 0.05],
    ['hydrant', { mass: 120, breakSpeed: 9, radius: 0.2, height: 0.8 }, 60, 0.02, 0.08],
    ['lamp_cobra', { mass: 220, breakSpeed: 9, radius: 0.12, height: 9.2 }, 70, 0.2, 0.36],
    ['signal_mast', { mass: 450, breakSpeed: -1, radius: 0.13, height: 6.4 }, 70, 0.2, 0.36],
  ]) {
    const r = await T.prop(v, { type, ...o });
    say(t, `${type} at ${v} km/h costs ${f(r.lost * 100, 1)} %`);
    assert.equal(r.broken, 1, type + ' gives way');
    within(type, r.lost, a, b);
    assert.ok(r.pose, 'it flies');
  }
  const m = await T.prop(40, { type: 'signal_mast', mass: 450, breakSpeed: -1, radius: 0.13, height: 6.4 });
  assert.equal(m.broken, 0, 'a mast stands at 40 km/h');
  within('speed after a mast', m.kmh, -8, 3, 'km/h');
  const g = await game({ kmh: 80 });
  for (let i = 0; i < 6000; i++)
    g.phys.addProp({
      type: 'bin',
      pos: [((i * 37) % 700) - 350 + ((i * 37) % 700 > 340 && (i * 37) % 700 < 360 ? 30 : 0), 0, -((i * 91) % 2900)],
      yaw: 0,
      radius: 0.35,
      height: 1.1,
      mass: 90,
      breakSpeed: 5,
    });
  let near = 0;
  g.run(
    3,
    () => ({ stick: g.cruise(80) }),
    g => {
      near = Math.max(near, g.phys.stats.activeProps);
    },
  );
  say(t, `6000 props on the map, at most ${near} with a collider`);
  within('props with a collider', near, 1, 150);
});

test('barriers in a row are one wall, and nothing is hit that is not there', async t => {
  for (const [type, v, a, untidy] of [
    ['barrier_jersey', 60, 6, 0],
    ['barrier_jersey', 100, 12, 0],
    ['guardrail', 160, 3, 0],
    ['barrier_jersey', 200, 6, 0],
    ['barrier_jersey', 100, 4, 0.02],
  ]) {
    const r = await T.row(type, v, a, { untidy });
    say(
      t,
      `${type}${untidy ? `, pieces ${f(untidy * 100, 0)} cm out of line` : ''}, ${v} km/h at ${a} deg: keeps ${f(r.kept * 100, 0)} %, at most ${f(r.drop)} km/h lost in one step, turns ${f(r.turn, 1)} deg`,
    );
    within('speed kept', r.kept, 0.94, 1);
    within('jolt at the joints', r.drop, -1, untidy ? 1 : 0.3, 'km/h');
    within('turned by the joints', r.turn, 0, untidy ? 4 : 1.5, 'deg');
    within('lift', r.lift, -0.05, 0.05, 'm');
    assert.equal(r.events[0].other, 'barrier');
  }
  for (const type of [
    'fence_construction',
    'patio',
    'rolloff_bin',
    'shelter',
    'guardrail',
    'barrier_jersey',
    'crowd_barrier',
    'food_truck',
    'bench',
    'bin',
    'hotdog_cart',
    'signal_mast',
  ])
    assert.equal(await T.past(type, 0.12), 0, `12 cm beside ${type} nothing happens`);
  assert.equal(await T.past('gantry', 0, { x: 0, v: 100 }), 0, 'the lane under a sign bridge is free');
  assert.ok((await T.past('fence_construction', -0.3)) > 0, 'a fence that stands in the way is hit');
  const bin = await T.push('bin_res'),
    mast = await T.push('signal_mast');
  say(
    t,
    `nose against a bin and foot down: ${f(bin.metres, 1)} m further after 3 s; against a mast ${f(mast.metres, 1)} m`,
  );
  assert.deepEqual([bin.broken, mast.broken], [1, 0]);
  within('past the bin', bin.metres, 2, 6, 'm');
  within('at the mast', mast.metres, 0.5, 1.2, 'm');
  const w = await T.trees(50);
  say(t, `a street tree at 50 km/h: dv ${f(w.events[0].impulse / 1450, 0)} m/s`);
  assert.deepEqual([w.events[0].other, w.events[0].tag, w.solid, w.left], ['pole', 'wood', 1, 0]);
  within('stopped by the trunk', w.z, -43.5, -41, 'm');
  for (const [v, off, keep, turn] of [
    [50, 0.8, 0.85, 8],
    [100, 0.7, 0.78, 12],
    [160, 0.9, 0.88, 12],
  ]) {
    const r = await T.trees(v, off);
    say(
      t,
      `clipping it at ${v} km/h with ${f((0.95 + 0.135 - off) * 100, 0)} cm of the corner: keeps ${f(r.kept * 100, 0)} %, turns ${f(r.turn, 0)} deg`,
    );
    within('speed kept', r.kept, keep, 1);
    within('turned', r.turn, 0, turn, 'deg');
    assert.equal(r.events.length, 1);
  }
  const o = await T.trees(100, 0.45);
  say(t, `hitting it with one headlight at 100 km/h: turns ${f(o.turn, 0)} deg round it`);
  within('turned round the trunk', o.turn, 10, 60, 'deg');
  within('speed left', o.kept, -0.08, 0.1);
});

test('nothing lighter than a truck stops the car dead', async t => {
  for (const [v, a, keep] of [
    [60, 6, 0.75],
    [100, 3, 0.9],
    [140, 6, 0.75],
    [100, 12, 0.4],
  ]) {
    const r = await T.row('barrier_jersey', v, a, { gap: 3.12 });
    say(
      t,
      `curbs of a cycle track, ${v} km/h at ${a} deg: slowest ${f(r.slowest * 100, 0)} %, ${r.broken} pushed aside, turns ${f(r.turn, 0)} deg`,
    );
    within('speed kept', r.slowest, keep, 1);
    within('turned', r.turn, 0, 25, 'deg');
    within('upright', r.up, 0.99, 1);
    within('pushed aside', r.broken, 1, 4);
  }
  for (const [type, v, n, off] of [
    ['barrier_jersey', 100, 1, 0],
    ['barrier_jersey', 100, 1, 1.1],
    ['barrier_jersey', 200, 6, 0.2],
    ['guardrail', 100, 1, 0.8],
    ['shelter', 80, 1, 0],
    ['planter', 60, 1, 0.3],
    ['bikeshare_station', 80, 1, 0.5],
  ]) {
    const r = await T.headOn(type, v, n, off);
    say(
      t,
      `${n > 1 ? `${n} times ` : ''}${type} at ${v} km/h, ${f(off, 1)} m off its middle: ${f(r.dv * 3.6, 0)} km/h lost at once, ${r.broken} pushed aside, turns ${f(r.turn, 0)} deg`,
    );
    within('hardest blow', r.dv * 3.6, 1, v * 0.32, 'km/h');
    assert.equal(r.broken, n);
    within('turned', r.turn, 0, 12, 'deg');
    within('upright', r.up, 0.99, 1);
  }
  const slow = await T.headOn('barrier_jersey', 28, 1),
    truck = await T.headOn('food_truck', 80, 1);
  assert.deepEqual([slow.broken, truck.broken], [0, 0], 'below 30 km/h it stands, and so does a truck at any speed');
});

test('other vehicles', async t => {
  const r = await T.vehicle({ kmh: 80, at: [0.2, 0, -30] }),
    h = await T.vehicle({ kmh: 60, at: [0.4, 0, -40], byaw: Math.PI, vel: [0, 0, 14] }),
    s = await T.vehicle({ kmh: 60, at: [0, 0, -30], byaw: Math.PI / 2, half: [1.27, 1.9, 15], mass: 48000 }),
    g = await T.vehicle({
      kmh: 50,
      yaw: -8 * DEG,
      pos: [-0.8, 0, 0],
      at: [3, 0, -16],
      half: [1.27, 1.9, 15],
      mass: 48000,
      seconds: 2.2,
    });
  say(
    t,
    `parked car at 80: ${f(r.before, 0)} -> ${f(r.low, 0)} km/h; head on 60 against 50: ${f(h.low, 0)}; streetcar side on: ${f(s.low, 0)}; grazing a streetcar: ${f(g.low, 0)} of ${f(g.before, 0)}`,
  );
  assert.ok(r.theirs.dynamic && h.theirs.dynamic, 'a struck car moves');
  within('after the parked car', r.low, 35, 62, 'km/h');
  assert.equal(s.theirs.dynamic, false, 'a streetcar does not move');
  within('after the streetcar', Math.abs(s.low), 0, 10, 'km/h');
  within('after the graze', g.low, g.before * 0.93, g.before);
  assert.equal(s.events[0].other, 'streetcar');
  assert.equal(r.events[0].other, 'car');
  for (const x of [r, h, s, g]) {
    within('own roof up', x.up, 0.97, 1);
    within('their roof up', x.theirs.up, 0.9, 1);
  }
});

test('auto brake, lane help, slipstream', async t => {
  for (const v of [50, 130]) {
    const g = await game({
      kmh: v,
      settings: { brakeAssist: 1 },
      ground: all(flat(), block('w', [-20, 0, -121], [20, 6, -120])),
    });
    g.run(9, () => ({ stick: g.cruise(v) }));
    const hit = Math.max(0, ...g.heard('collision').map(e => e.speed));
    say(t, `towards a wall at ${v} with the foot down: touches it at ${f(hit, 1)} m/s`);
    within('touch', hit, 0, 1.6, 'm/s');
  }
  const help = async on => {
    const g = await game({
      kmh: 100,
      yaw: 2 * DEG,
      settings: { steeringAssist: on },
      city: { nearestLane: () => ({ yaw: 0 }) },
    });
    g.run(5, () => ({ gas: g.kmh < 100 }));
    return Math.abs(g.heading / DEG);
  };
  within('heading with lane help', await help(0.6), 0, 0.3, 'deg');
  within('heading without', await help(0), 1.5, 2.5, 'deg');
  const tow = async on => {
      const a = {
          id: 1,
          kind: 'truck',
          pos: [0, 1.6, -20],
          vel: [0, 0, -60],
          yaw: 0,
          half: [1.25, 1.6, 4],
          braking: false,
        },
        g = await game({ kmh: 250, traffic: { near: () => (on ? [a] : []) } });
      g.mods.push({
        name: 'truck',
        fixed() {
          a.pos[2] = g.player.pos[2] - 16;
          a.vel[2] = -Math.abs(g.player.speed);
        },
      });
      g.run(5, { gas: true });
      return g.kmh;
    },
    a = await tow(false),
    b = await tow(true);
  say(t, `five seconds behind a truck at 250: ${f(b, 0)} instead of ${f(a, 0)} km/h`);
  within('gain', b - a, 4, 14, 'km/h');
});

test('rewind runs back over the driven line', async t => {
  const g = await game({}),
    line = [];
  g.run(
    6,
    t => ({ gas: true, left: t > 3 && t < 4 }),
    g => line.push([...g.player.pos]),
  );
  const far = p => {
    let m = 1e9;
    for (let i = 1; i < line.length; i++) {
      const [a, , b] = line[i - 1],
        dx = line[i][0] - a,
        dz = line[i][2] - b,
        k = Math.max(0, Math.min(1, ((p[0] - a) * dx + (p[2] - b) * dz) / (dx * dx + dz * dz || 1)));
      m = Math.min(m, Math.hypot(p[0] - a - dx * k, p[2] - b - dz * k));
    }
    return m;
  };
  g.keys({});
  g.input.press('KeyR');
  let off = 0,
    jump = 0,
    last = null,
    n = 0;
  for (let i = 0; i < 90; i++) {
    g.frame();
    const p = g.player.pos;
    if (!n) line.push([...p]); /* it rolls on for a frame or two */
    if (last) jump = Math.max(jump, Math.hypot(p[0] - last[0], p[2] - last[2]));
    last = [...p];
    if (g.player.rewinding > 0) {
      n++;
      off = Math.max(off, far(p));
      within('the dial while the film runs back', g.player.speed, 0, 45, 'm/s');
    }
  }
  g.input.release('KeyR');
  g.run(1.2, {});
  const e = g.heard('rewind');
  say(
    t,
    `${f(n / 60)} s of rewinding, at most ${f(off * 100, 1)} cm beside the driven line, largest step ${f(jump)} m per frame`,
  );
  assert.deepEqual(
    e.map(x => x.on),
    [true, false],
  );
  within('beside the line', off, 0, 0.12, 'm');
  within('step per frame', jump, 0, 2.6, 'm');
  assert.equal(g.heard('collision').length, 0);
  assert.ok(g.kmh > 5, 'the car drives on');
});

test('reset, roof, lake', async t => {
  const lane = { lane: {}, s: 0, off: 0, pos: [20, 0, -50], yaw: 1, dist: 3 },
    g = await game({ city: { nearestLane: () => lane } });
  g.run(1, { gas: true });
  g.tap('KeyT');
  g.run(0.5, {});
  within('x', g.player.pos[0], 19.8, 20.2, 'm');
  within('yaw', g.player.yaw, 0.98, 1.02);
  assert.equal(g.heard('reset').length, 1);
  g.car.q.set([0, 0, 1, 0]);
  g.car.p[1] = 1.2;
  g.car.axes();
  g.run(5, {});
  say(t, `on the roof: ${g.heard('reset').length - 1} reset, own up ${f(g.car.R[4])}`);
  assert.equal(g.heard('reset').length, 2);
  within('upright again', g.car.R[4], 0.99, 1);
  const w = await game({
    city: {
      nearestLane: () => lane,
      ground: x => ({ y: x < 10 ? 0 : 0, n: [0, 1, 0], tag: x < 10 ? 'water' : 'asphalt', deck: false }),
    },
  });
  w.run(3, {});
  assert.equal(w.heard('reset').length, 1, 'out of the lake');
});

test('gears', async t => {
  const g = await game({ settings: { gearbox: 'manual' } });
  g.run(4, { gas: true });
  assert.equal(g.player.gear, 1, 'manual stays in first');
  assert.ok(g.heard('rev-limit').length > 5);
  g.tap('KeyE');
  g.run(0.3, { gas: true });
  assert.equal(g.player.gear, 2);
  g.tap('KeyQ');
  g.run(0.3, { gas: true });
  assert.equal(g.player.gear, 2, 'no downshift into the red');
  const a = await game({});
  a.run(8, { gas: true });
  within('gear after 8 s', a.player.gear, 3, 5);
  a.run(6, { stop: true });
  assert.equal(a.player.gear, -1, 'brake held at rest selects reverse');
  a.run(1.5, { gas: true });
  assert.ok(a.kmh > -40 && a.player.gear >= -1);
  const e = a.heard('gear');
  assert.ok(e.length > 4, 'every change of gear is announced');
  assert.equal(e[0].from, 1);
  for (let i = 1; i < e.length; i++) assert.equal(e[i].from, e[i - 1].to);
  for (const v of [60, 110, 170]) {
    const r = await T.coast(v);
    say(t, `lifting at ${v} km/h: ${r.shifts} shifts up, at most ${f(r.push)} g forward`);
    assert.ok(r.shifts > 0);
    within('shove from an upshift off the throttle', r.push, -1, 0.25, 'g');
  }
});

test('horn, lights, indicators, exhaust', async t => {
  const g = await game({ kmh: 50 }),
    p = g.player;
  g.input.press('KeyH');
  g.run(0.3, {});
  g.input.release('KeyH');
  g.run(0.1, {});
  assert.deepEqual(
    g.heard('horn').map(e => e.on),
    [true, false],
  );
  g.input.press('KeyH');
  g.run(0.1, {});
  g.ctx.mode = 'pause';
  g.frame();
  assert.equal(g.heard('horn').at(-1).on, false, 'a menu silences the horn');
  g.ctx.mode = 'drive';
  g.input.release('KeyH');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    g.tap('KeyL');
    g.frame();
    seen.push(p.lights);
  }
  assert.deepEqual(seen, [2, 0, 1], 'high beam, off, low beam');
  g.tap('Comma');
  g.frame();
  assert.equal(p.indicators, 1, 'left');
  g.run(3.5, t => ({ stick: g.cruise(40), left: t < 2 }));
  assert.equal(p.indicators, 0, 'goes out by itself after the turn');
  const a = await game({ kmh: 130 }),
    back = [];
  a.ctx.bus.on('backfire', e => back.push(e.pos[2] - a.car.p[2]));
  a.run(1.6, { gas: true });
  a.run(2, {});
  say(t, `${back.length} pops after lifting off at high revs`);
  assert.ok(back.length > 1);
  for (const z of back) within('exhaust behind the centre of gravity', z, 1.8, 2.6, 'm');
});

test('input: taps, holds, remapping, gamepad', async t => {
  const g = await game({ kmh: 60 });
  let pk = 0;
  g.run(0.05, { left: true });
  g.run(0.4, {}, g => {
    pk = Math.max(pk, g.input.steer);
  });
  within('a 50 ms tap', pk, 0.08, 0.5);
  g.run(0.6, { left: true });
  within('a hold', g.input.steer, 0.97, 1);
  g.run(0.5, {});
  within('let go', Math.abs(g.input.steer), 0, 0.03);
  assert.equal(g.input.label('interact'), 'E');
  g.input.bind('horn', 'KeyJ');
  assert.equal(g.input.label('horn'), 'J');
  g.tap('KeyJ');
  g.frame();
  assert.ok(g.input.pressed('horn'));
  g.frame();
  assert.ok(!g.input.pressed('horn'), 'pressed lasts one frame');
  const pad = {
      connected: true,
      mapping: 'standard',
      id: 'Xbox',
      axes: [-0.55, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    },
    plug = v =>
      Object.defineProperty(globalThis.navigator, 'getGamepads', { configurable: true, value: () => (v ? [v] : []) });
  plug(pad);
  try {
    const wait = ms => {
        const t = performance.now();
        while (performance.now() - t < ms);
      },
      p = await game({ kmh: 60 });
    pad.buttons[7].value = 0.5;
    for (let i = 0; i < 40; i++) {
      wait(4);
      p.frame();
    }
    assert.equal(p.input.device, 'gamepad');
    within('stick 0.55', p.input.steer, 0.4, 0.62);
    within('trigger half', p.input.throttle, 0.4, 0.55);
    assert.equal(p.input.label('horn'), 'Left stick');
    pad.axes[0] = 0.08;
    for (let i = 0; i < 30; i++) {
      wait(4);
      p.frame();
    }
    within('dead zone', Math.abs(p.input.steer), 0, 1e-3);
  } finally {
    plug(null);
  }
});

test('chase camera shows what the reference shows', async t => {
  // game-feel.md 10.1 at 1512 x 982, fov 50: km/h, vertical angle, metres behind the rear axle, pitch, width of the car
  // in px, then horizon, roof and lower edge of the bumper in % of the height
  for (const [v, fov, behind, pitch, car, horizon, roof, bumper] of [
    [0, 53.2, 3.85, 7.9, 503, 36, 49, 91],
    [60, 54.1, 3.85, 7.2, 494, 38, 51, 91],
    [100, 55.2, 3.93, 6.4, 472, 39, 52, 91],
    [150, 57.2, 4.1, 5.4, 433, 41, 53, 88],
    [200, 59.7, 4.18, 4.8, 403, 43, 53, 86],
    [250, 62.6, 4.39, 4.6, 362, 43, 53, 82],
    [295, 65.6, 4.45, 4.5, 336, 44, 53, 79],
  ]) {
    const r = await T.framing(v);
    say(
      t,
      `${v} km/h: ${f(r.fov, 1)} deg, ${f(r.behind)} m, pitch ${f(r.pitch, 1)}, car ${f(r.car, 0)} px wide, horizon ${f(r.horizon, 0)} %, roof ${f(r.roof, 0)} %, bumper ${f(r.bumper, 0)} %`,
    );
    within('lens', r.fov, fov - 0.6, fov + 0.6, 'deg');
    within('distance', r.behind, behind - 0.1, behind + 0.1, 'm');
    within('pitch', r.pitch, pitch - 0.8, pitch + 0.8, 'deg');
    within('width', r.car, car * 0.97, car * 1.03, 'px');
    within('horizon', r.horizon, horizon - 2, horizon + 2, '%');
    within('roof', r.roof, roof - 2, roof + 2, '%');
    within('bumper', r.bumper, bumper - 3, bumper + 3, '%');
  }
  for (const [v, R, a, lead] of [
    [30, 10, 90, 10],
    [45, 14, 90, 10],
    [114, 130, 60, 7],
    [200, 230, 60, 7],
  ]) {
    const r = await T.follows(v, R, a);
    say(
      t,
      `corner of ${R} m at ${v}: the car leads by ${f(r.lead, 1)} deg, camera swings ${f(r.past, 1)} deg past, rests after ${f(r.settled)} s`,
    );
    within('lead', r.lead, 2, lead, 'deg');
    within('past', r.past, 0, 2.5, 'deg');
    within('rest', r.settled, 0, 1.3, 's');
  }
});

test('cameras stay out of walls and do not jar', async t => {
  for (const view of ['chase', 'chaseFar']) {
    const r = await T.tightSpots(view);
    say(
      t,
      `${view} through a 4 m laneway: ${r.frames} frames, ${r.blocked} with something in between, ${r.inside} inside a wall, own movement at most ${f(r.jump * 100, 0)} cm per frame`,
    );
    assert.ok(r.done);
    assert.equal(r.blocked, 0);
    assert.equal(r.inside, 0);
    within('jump', r.jump, 0, 0.12, 'm');
  }
  for (const type of ['hoarding', 'food_truck', 'shelter'])
    assert.equal(await T.screened(type), 0, `frames in which a ${type} hides the car`);
  for (const [view, back] of [['hood'], ['cockpit'], ['bumper'], ['chase', true]])
    assert.equal(
      await T.against(view, back),
      0,
      `${view}${back ? ' looking back' : ''} with the nose at a wall: frames that touch it`,
    );
  for (const v of [70, 200]) {
    const s = await T.switching(v);
    say(t, `views at ${v} km/h: ${s.seen.join(' ')}; ${s.cuts} cuts, largest step without a cut ${f(s.most)} m`);
    assert.equal(new Set(s.seen).size, 5);
    within('step', s.most, 0, 0.6, 'm');
  }
});

test('photo camera and camera paths', async t => {
  const p = await T.photo();
  say(t, `photo camera flies along the road to ${f(p.z + 30)} m from the wall, lowest ${f(p.low)} m`);
  within('distance to the wall', p.z + 30, 0.1, 0.4, 'm');
  within('height', p.low, 0.13, 0.4, 'm');
  assert.equal(p.touches, 0);
  const s = await T.cameraPath();
  say(t, `path of three keys and back: largest step ${f(s.most * 100, 0)} cm per frame`);
  assert.deepEqual([s.ended, s.mode, s.cuts], [1, 'chase', 1]);
  within('step', s.most, 0, 0.13, 'm');
});

test('twenty minutes of random keys', async t => {
  const r = await T.soak(20);
  say(
    t,
    `${r.crashes} crashes, ${r.resets} resets, ${r.rewinds} rewinds, up to ${f(r.fast, 0)} km/h, ${f(r.msPerStep, 3)} ms per 120 Hz step`,
  );
  assert.equal(r.bad, '');
  within('minutes', r.minutes, 19.9, 20.2);
  within('spin', r.spin, 0, 14, 'rad/s');
});
