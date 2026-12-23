/** Traffic without a picture: loads a city, lets the simulation run as fast as it can and reports what went wrong.
 *  node tools/test/traffic/run.mjs [--city city_test|city] [--at x,z] [--minutes 30] [--fps 30] [--hour 13] [--density 0.6] [--drive km/h] [--seed 1]
 *      [--shot file.png --half 90 [--every s]] [--notes 20]
 *  --drive: the observer drives along random lanes instead of standing still, so that traffic appears and disappears
 *  around him --trace id,id [--from t]: three lines a second about these vehicles
 *  --catch stuck|overlap|hard|off|red [--nth 1]: stops at the nth such event, draws it and prints everybody within 45 m
 */
import { src } from './env.mjs';
import { caught, picture, Recorder, tell } from './record.mjs';

const arg = (k, d) => {
    const e = process.argv.find(a => a.startsWith(`--${k}=`));
    if (e) return e.slice(k.length + 3);
    const i = process.argv.indexOf('--' + k);
    return i < 0 ? d : process.argv[i + 1];
  },
  num = (k, d) => Number(arg(k, d));

const { loadCity } = await src('city/data.ts'),
  { signalState } = await src('city/signals.ts'),
  { Net } = await src('traffic/net.ts'),
  { Sim } = await src('traffic/sim.ts'),
  { Audit } = await src('traffic/audit.ts'),
  { Crowd } = await src('traffic/crowd.ts'),
  { Sight } = await src('traffic/sight.ts'),
  { Veh } = await src('traffic/veh.ts');

const base = '/' + arg('city', 'city_test'),
  D = await loadCity(base),
  net = new Net(D),
  fps = num('fps', 30),
  minutes = num('minutes', 30),
  f1 = x => +x.toFixed(1);

const [cx, cz] = arg('at', base === '/city' ? '-28,432' : '-23,358')
    .split(',')
    .map(Number),
  drive = num('drive', 0) / 3.6;

const player = { pos: [cx, 0, cz], vel: [0, 0, 0], yaw: 0, half: [0, 0, 0], speed: 0 },
  world = { light: (s, g) => signalState(D.signals, s, g, sim.time), player },
  sim = new Sim(net, world),
  audit = new Audit(sim),
  sight = new Sight(D.map.buildings, D.index.bounds);

for (let i = 0; i < num('seed', 1); i++) sim.rand();

const crowd = new Crowd(sim, D, sight, () => ({ hour: num('hour', 13), doy: num('doy', 170), bikes: 1 })),
  eye = { pos: player.pos, vel: player.vel, cam: [cx, 2, cz], fwd: [0, 0, -1] };

crowd.density = num('density', 0.6);
// the observer's own way through the city
const me = new Veh();
me.make('sedan', 5);
me.routeWay = null;

{
  let best = 1e9,
    at = 0;
  for (let i = 0; i < net.n; i++)
    if (net.kind[i] < 2 && !net.conn[i] && net.live[i]) {
      const d = net.project(i, cx, cz);
      if (d < best) {
        best = d;
        at = i;
      }
    }
  me.track.begin(net, at);
  net.project(at, cx, cz);
  me.s = net.s;
  player.pos[1] = net.y;
}

function observe(dt) {
  if (!drive) return;
  me.s += drive * dt;
  const t = me.track;
  sim.extend(me, me.s + 30);
  t.at(me.s);
  player.pos[0] = eye.cam[0] = t.x;
  player.pos[1] = t.y;
  eye.cam[1] = t.y + 2;
  player.pos[2] = eye.cam[2] = t.z;
  player.vel[0] = t.dx * drive;
  player.vel[2] = t.dz * drive;
  eye.fwd[0] = t.dx;
  eye.fwd[2] = t.dz;
}

const trace = arg('trace', '').split(',').filter(Boolean).map(Number),
  what = arg('catch', ''),
  rec = new Recorder(sim),
  shoot = file =>
    console.log(picture(file, sim, D.map.buildings, player.pos[0], player.pos[2], num('half', 90), player));

const pop = (what, p) => {
  pops++;
  if (process.argv.includes('--pops'))
    console.log(
      f1(sim.time),
      what,
      'at',
      f1(Math.hypot(p[0] - eye.pos[0], p[2] - eye.pos[2])),
      'm, ahead',
      f1((p[0] - eye.cam[0]) * eye.fwd[0] + (p[2] - eye.cam[2]) * eye.fwd[2]),
    );
};

crowd.fill(eye, 30);

const dt = 1 / fps,
  steps = Math.round(minutes * 60 * fps),
  every = Math.round(num('every', 0) * fps),
  part = Math.max(1, Math.round(fps / 4));

let cost = 0,
  worst = 0,
  shots = 0,
  pops = 0;

const t0 = performance.now(),
  slow = [],
  known = new Set(sim.vs.map(v => v.id));

let was = new Map();

for (let k = 0; k < steps; k++) {
  sim.time += dt;
  observe(dt);
  const a = performance.now();
  crowd.update(dt, eye);
  sim.step(dt);
  const c = performance.now() - a;
  cost += c;
  if (k > 300) {
    worst = Math.max(worst, c);
    if (c > 2) slow.push(c);
  }
  // nobody may appear or vanish where the observer looks
  if (k % 3 === 0) {
    const now = new Map();
    for (const v of sim.vs) {
      now.set(v.id, [v.pos[0], v.pos[1], v.pos[2]]);
      if (!known.has(v.id)) {
        known.add(v.id);
        if (v.age < 0.3 && crowd.seen(eye, ...v.pos)) pop('appears', v.pos);
      }
    }
    for (const [id, p] of was) if (!now.has(id) && crowd.seen(eye, ...p)) pop('vanishes', p);
    was = now;
  }
  if (k % part === 0) audit.sample(part / fps);
  if (trace.length && sim.time > num('from', 0) && k % Math.round(fps / 3) === 0)
    for (const v of sim.vs) if (trace.includes(v.id)) console.log(f1(sim.time), tell(sim, v));
  if (what) {
    rec.sample();
    if (caught(audit, rec, D.map.buildings, what, num('nth', 1), arg('shot', '.cache/shots/traffic/catch.png'), player))
      process.exit();
  }
  if (every && k % every === every - 1)
    shoot(arg('shot', '.cache/shots/traffic/run.png').replace('.png', `_${++shots}.png`));
}

if (process.argv.includes('--shot') && !every) shoot(arg('shot'));
console.log(JSON.stringify({ ...audit.report(), pops, range: Math.round(crowd.range), want: Math.round(crowd.want) }));

console.log(
  `${minutes} min in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${(cost / steps).toFixed(3)} ms per frame of 1/${fps} s, worst ${worst.toFixed(2)} ms, over 2 ms: ${slow.length} of ${steps}`,
);

for (const n of audit.notes.slice(0, num('notes', 0))) console.log(JSON.stringify(n));
