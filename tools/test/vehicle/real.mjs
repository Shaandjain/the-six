#!/usr/bin/env node
/** The real game driven by real key presses. Keys are timed in game seconds inside the page, so a busy machine does not
 *  change the drive.
 *  node tools/test/vehicle/real.mjs <name> "at=-12,415,0&hour=17" "3 w; 0.7 w+d !; 2 w; 1 s !" [more triples: name, address, keys] [--q high] [--every 0.5] [--size 1512x982]
 *  Keys, either a list of steps: seconds, then the keys held meanwhile (w a s d, _ = Space, any other letter, or a code
 *  such as ArrowUp); ! takes a picture at the end of the step. "> x,z,yaw,kmh" puts the car there at that speed. Or
 *  "road x,z x,z @55 !3 ~40": somebody with nothing but keys and a reaction time of 0.1 s drives there at up to 55
 *  km/h, a picture every 3 s, for at most 40 s. "road ^x,z,y x,z,y ..." starts on the nearest lane there; the height y
 *  tells a deck from the street below. The yaw of at= is in radians. Pictures (without the HUD) and tel.json go to
 *  .cache/shots/vehicle/<name>/, a line of telemetry every --every seconds and all events to the terminal. */
import { gpuBrowser, guard } from '../../gpu.mjs';
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2),
  opt = {},
  q = [];

for (let i = 0; i < a.length; i++)
  if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i];
  else q.push(a[i]);

if (!q.length || q.length % 3) {
  console.error('usage: real.mjs <name> <address parameters> <keys> [more triples]');
  process.exit(2);
}

const [W, H] = (opt.size ?? '1512x982').split('x').map(Number),
  code = k => (k === '_' ? 'Space' : k.length === 1 ? 'Key' + k.toUpperCase() : k);

function parse(plan) {
  if (plan.startsWith('road')) {
    const w = plan.split(/\s+/).slice(1),
      num = (c, d) => Number(w.find(x => x[0] === c)?.slice(1) ?? d);
    const at = x => x.split(',').map(Number);
    return {
      start: w.filter(x => x[0] === '^').map(x => at(x.slice(1)))[0],
      way: w.filter(x => /^-?[\d.]+,/.test(x)).map(at),
      kmh: num('@', 50),
      every: num('!', 3),
      total: num('~', 60),
    };
  }
  const steps = plan.split(';').map(s => {
    const [sec, ...rest] = s.trim().split(/\s+/);
    if (sec === '>') return { sec: 0, keys: [], go: rest[0].split(',').map(Number) };
    const keys = rest.filter(x => x !== '!').join('+');
    return { sec: Number(sec), keys: keys ? keys.split('+').map(code) : [], shot: rest.includes('!') };
  });
  return { steps, total: steps.reduce((s, x) => s + x.sec, 0) };
}

/** runs inside the page */
async function drive(plan) {
  let t0 = 0;
  const c = window.__ctx,
    p = c.player,
    R = (window.__run = { tel: [], ev: [], pics: [], t: 0, done: false, note: '' }),
    late = c.camera.late?.bind(c.camera),
    press = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })),
    snap = () => {
      const o = new OffscreenCanvas(c.canvas.width, c.canvas.height);
      o.getContext('2d').drawImage(c.canvas, 0, 0);
      R.pics.push(o);
    };
  let down = [],
    k = 0,
    end = plan.steps?.[0].sec,
    hands = null,
    next = plan.every;
  if (plan.way) {
    const [{ Autopilot }, { KeyPilot }] = await Promise.all([
        import('/src/game/autopilot.ts'),
        import('/src/lab/keypilot.ts'),
      ]),
      line = [];
    let from = [...p.pos];
    if (plan.start) {
      const [x, z, y] = plan.start,
        [X, Z] = plan.way[0],
        L = c.city.nearestLane(x, z, y, Math.atan2(x - X, z - Z), 40);
      if (!L) {
        R.done = true;
        R.note = `no lane near ${x},${z}`;
        return;
      }
      const yaw = L.yaw;
      from = [...L.pos];
      await c.city.prefetch(from);
      p.teleport(from, yaw);
      c.r.camera.cut = true;
    }
    for (const [x, z, y] of plan.way) {
      const r = c.city.route(from, [x, y ?? c.city.ground(x, z).y, z]);
      if (!r) {
        R.done = true;
        R.note = `no route to ${x},${z}`;
        return;
      }
      line.push(...r.pts);
      from = [...line.slice(-3)];
    }
    const road = new Autopilot(c);
    road.follow(line, { cap: plan.kmh / 3.6, lateral: 6.5, braking: 6 });
    const { s, v } = road;
    let i = 0;
    const pilot = new KeyPilot(
      road.pts.map(q => [q[0], q[2]]),
      d => {
        while (i < s.length - 2 && s[i + 1] < d) i++;
        return v[i];
      },
    );
    hands = dt => {
      const h = pilot.step(
        {
          x: p.pos[0],
          z: p.pos[2],
          yaw: Math.hypot(p.vel[0], p.vel[2]) > 3 ? Math.atan2(-p.vel[0], -p.vel[2]) : p.yaw,
          speed: Math.abs(p.speed),
          steerFor: q => p.steerFor(q),
        },
        dt,
      );
      R.note = `${pilot.taps} key presses, worst ${pilot.worst.toFixed(2)} m off the line`;
      if (pilot.done) R.done = true;
      return [h.left && 'KeyA', h.right && 'KeyD', h.gas && 'KeyW', h.stop && 'KeyS'].filter(Boolean);
    };
  }
  let last = performance.now(),
    was = (t0 = c.time);
  for (const n of ['collision', 'gear', 'surface', 'prop-hit', 'reset', 'rewind'])
    c.bus.on(n, e => {
      if (R.ev.length < 900)
        R.ev.push([
          +(c.time - t0).toFixed(2),
          n,
          n === 'collision'
            ? `${e.other} ${e.speed.toFixed(1)}`
            : n === 'prop-hit'
              ? e.type
              : n === 'gear'
                ? `${e.from}>${e.to}`
                : n === 'surface'
                  ? `${e.wheel}:${e.to}`
                  : '',
        ]);
    });
  c.camera.late = (dt, real) => {
    late?.(dt, real);
    const t = (R.t = c.time - t0),
      now = performance.now(),
      cam = c.r.camera,
      step = c.time - was;
    was = c.time;
    let want = [];
    if (hands) {
      if (t >= next) {
        next += plan.every;
        snap();
      }
      want = step > 0 && !R.done ? hands(step) : down;
    } else {
      while (k < plan.steps.length && t >= end) {
        const { shot, go } = plan.steps[k];
        if (shot) snap();
        if (go) p.teleport([go[0], c.city.ground(go[0], go[1]).y, go[1]], go[2], go[3] / 3.6);
        k++;
        end += plan.steps[k]?.sec ?? 0;
      }
      want = plan.steps[k]?.keys ?? [];
    }
    for (const x of want) if (!down.includes(x)) press('keydown', x);
    for (const x of down) if (!want.includes(x)) press('keyup', x);
    down = want;
    R.tel.push([
      t,
      ...p.pos,
      p.yaw * 57.3,
      p.speed * 3.6,
      p.driftAngle * 57.3,
      p.gear,
      p.rpm,
      ...cam.pos,
      cam.fovY * 57.3,
      now - last,
      c.physics.stats.stepMs,
      p.accel[1] / 9.81,
    ]);
    last = now;
  };
}

let bad = false;

const b = await gpuBrowser({ size: [W, H] }).catch(e => {
  console.error(e.message);
  process.exit(3);
});

try {
  for (let i = 0; i < q.length; i += 3) {
    const [name, at, keys] = q.slice(i, i + 3),
      plan = parse(keys),
      out = path.resolve('.cache/shots/vehicle', name);
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    console.log(`== ${name}: ${at}  "${keys}"`);
    const page = await b.page(),
      seen = new Set(),
      say = (kind, t) => {
        if (!seen.has(t) && seen.size < 20) {
          seen.add(t);
          console.log(`  ${kind}: ${t.slice(0, 700)}`);
        }
      };
    page.on('console', m => {
      if (m.type() === 'error') say('error', m.text());
    });
    page.on('pageerror', e => {
      bad = true;
      say('pageerror', e.stack ?? e.message);
    });
    const g = await guard(page);
    await page.goto(`http://localhost:5199/index.html?drive=1&${at}&q=${opt.q ?? 'high'}`, {
      waitUntil: 'domcontentloaded',
    });
    try {
      await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 180000, polling: 200 });
    } catch {
      bad = true;
      console.log('  the page never became ready');
      await page.close();
      continue;
    }
    const fail = await page.evaluate(() => window.__fail);
    if (fail) {
      bad = true;
      console.log('  FAIL ' + fail);
      await page.close();
      continue;
    }
    await page.evaluate(drive, plan);
    for (let quiet = 0, was = -1; ;) {
      const { t, done } = await g.ask(page.evaluate(() => ({ t: window.__run.t, done: window.__run.done })));
      if (done || t > plan.total) break;
      quiet = t === was ? quiet + 1 : 0;
      was = t;
      if (quiet > 100) {
        bad = true;
        console.log(`  the game stands still at ${t.toFixed(1)} s`);
        break;
      }
      await page.waitForTimeout(100);
    }
    const { tel, ev, n, note } = await page.evaluate(() => {
      const { tel, ev, pics, note } = window.__run;
      return { tel, ev, note, n: pics.length };
    });
    fs.writeFileSync(path.join(out, 'tel.json'), JSON.stringify(tel));
    for (let k = 0; k < n; k++)
      fs.writeFileSync(
        path.join(out, `s${String(k + 1).padStart(2, '0')}.jpg`),
        Buffer.from(
          await page.evaluate(async k => {
            const f = new FileReader(),
              blob = await window.__run.pics[k].convertToBlob({ type: 'image/jpeg', quality: 0.93 });
            return new Promise(r => {
              f.onload = () => r(f.result.split(',')[1]);
              f.readAsDataURL(blob);
            });
          }, k),
          'base64',
        ),
      );
    const ms = tel
        .slice(20)
        .map(r => r[13])
        .sort((x, y) => x - y),
      pc = p => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]?.toFixed(1);
    console.log(
      `  ${tel.length} frames, ms p50 ${pc(0.5)} p95 ${pc(0.95)} p99 ${pc(0.99)} max ${pc(1)}; physics ${tel.at(-1)?.[14].toFixed(3)} ms per step; ${n} pictures${note && '; ' + note}`,
    );
    let next = 0;
    for (const r of tel)
      if (r[0] >= next) {
        next += Number(opt.every ?? 0.5);
        console.log(
          `  t ${r[0].toFixed(2)}  at ${r
            .slice(1, 4)
            .map(x => x.toFixed(1))
            .join(
              ' ',
            )}  yaw ${r[4].toFixed(0)}  ${r[5].toFixed(0)} km/h  slip ${r[6].toFixed(0)}  gear ${r[7]} ${r[8].toFixed(0)} rpm  fov ${r[12].toFixed(1)}  up ${r[15].toFixed(2)} g`,
        );
      }
    const by = {};
    for (const [t, kind, what] of ev) (by[kind] ??= []).push(`${t} ${what}`.trim());
    for (const [kind, l] of Object.entries(by)) console.log(`  ${kind} x${l.length}: ${l.slice(0, 24).join(' | ')}`);
    await page.close();
  }
} finally {
  await b.close();
}

process.exit(bad ? 1 : 0);
