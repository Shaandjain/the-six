#!/usr/bin/env node
/** Takes pictures inside the real game: the car stands or rolls where you want it, the camera, lens, hour and weather
 *  are free. The pictures in the README come from here.
 *  npm start                                          (or: node tools/start.mjs --as-is --no-open)
 *  node tools/photo.mjs docs/images/shots.json --out docs/images --jpg 88 [--only hero,wheel] [--draft]
 *  --draft: 1280 x 720 with few frames, for looking for a view. Otherwise 2560 x 1440 at full resolution. --jpg: JPEG
 *  of this quality instead of PNG. --url: where the game is served. --pois: prints the named places and ends.
 *
 *  The file is an object, one entry per picture. Metres, seconds, hours; x = east along the street grid, z = south, y =
 *  up, yaw 0 = north, + = left turn (west is 1.57).
 *      at      [x, z, yaw, y?]     where the car goes. On the nearest lane unless "free" is true. y picks the deck when roads cross
 *      kmh     0                   speed at which it is caught; the wheels turn, and `shutter` streaks the street
 *      cam     [right, up, ahead]  camera in metres from the middle of the car, and `look` the point it looks at, in the same way
 *      camW    [x, y, z]           the same in world coordinates, with `lookW`. y is the height above the ground there when "above" is true
 *      mm      35                  focal length on full frame, f = aperture (16 and more: everything is sharp), focus = metres (0 = the middle of the car, "far" = everything far away), roll in degrees
 *      shutter 0                   exposure time of the panning shot, for example 0.0167
 *      hour, doy, weather          clock, day of the year, one of clear cloudy overcast rain wet fog snow; `sky` overwrites single values of the weather, see src/render/env.ts
 *      ev, grain, vignette         exposure in stops, film grain and dark corners 0 to 1
 *      paint, wheels, caliper      ids from src/game/garage.ts
 *      lights, drs, steer          0 off, 1 low, 2 high beam; 0 to 1; angle of the front wheels in degrees
 *      traffic, people             densities 0 to 1. clear = metres around the camera without cars
 *      cars    [{ kind, at: [x, z, yaw], kmh }]   extra vehicles, kinds as in TrafficApi.spawn
 *      hud     true                shows the instruments and lets the game run on; `keys` are held down for `drive` seconds before the picture
 *      crop    [0, 0.1, 1, 0.8]    the part of the frame that is kept: left, top, width and height as shares of it
 *      day     [16, 21, 0.05]      a time-lapse instead of one picture: from, to and step in hours. Writes a folder with numbered pictures, `each` = frames between two of them (12)
 *      settle  2.5                 seconds of city life before the picture. split = both halves of the global illumination switch. js = a last word in the page (c = the game)
 */
import fs from 'node:fs';
import path from 'node:path';
import { gpuBrowser, guard } from './gpu.mjs';

const a = process.argv.slice(2),
  opt = {},
  files = [];

for (let i = 0; i < a.length; i++)
  if (!a[i].startsWith('--')) files.push(a[i]);
  else if (['--draft', '--pois', '--log'].includes(a[i])) opt[a[i].slice(2)] = true;
  else opt[a[i].slice(2)] = a[++i];

if (!files.length && !opt.pois) {
  console.error(
    'usage: node tools/photo.mjs <shots.json> [--out dir] [--only a,b] [--jpg 88] [--draft] [--url http://localhost:5200]',
  );
  process.exit(2);
}

const all = Object.assign({}, ...files.map(f => JSON.parse(fs.readFileSync(f, 'utf8')))),
  only = opt.only?.split(','),
  shots = Object.entries(all).filter(([n]) => !only || only.includes(n)),
  out = path.resolve(opt.out ?? '.cache/shots/photo'),
  url = opt.url ?? 'http://localhost:5200';

const [W, H, D] = opt.draft ? [1280, 720, 1] : [1600, 900, 1.6],
  t0 = Date.now(),
  sec = () => ((Date.now() - t0) / 1000).toFixed(1);

/** runs in the page: everything up to the moment at which the city stands still */
async function arrange(s) {
  const c = window.__ctx,
    { r, city, player } = c,
    E = r.env,
    S = c.settings,
    spin = f =>
      new Promise(ok => {
        const go = n => (n ? requestAnimationFrame(() => go(n - 1)) : ok());
        go(f);
      });
  for (const id of window.__extras ?? []) c.traffic.despawn(id);
  window.__extras = [];
  document.getElementById('ui').style.visibility = s.hud ? '' : 'hidden';
  c.mode = 'drive';
  c.camera.mode = s.view ?? 'chase';
  r.modules.post.dof.on = false;
  r.modules.post.pan.shutter = 0;
  r.exposure.comp = 0;
  for (const [k, v] of [
    ['paint', s.paint ?? 'shark-blue'],
    ['wheelFinish', s.wheels ?? 'satin-black'],
    ['caliper', s.caliper ?? 'yellow'],
    ['motionBlur', 0.7],
  ])
    if (S[k] !== v) S[k] = v;
  c.traffic.density = s.traffic ?? 0.6;
  c.people.density = s.people ?? 0.6;
  c.weather.dayRate = 0;
  E.doy = s.doy ?? 280;
  c.weather.setHour(s.hour ?? 17);
  c.weather.set(s.weather ?? 'clear', 0.01);
  let [x, z, yaw = 0, y] = s.at ?? [player.pos[0], player.pos[2], player.yaw];
  await city.prefetch([x, y ?? 5, z]);
  if (!s.free) {
    const l = city.nearestLane(x, z, y, yaw, 40) ?? city.nearestLane(x, z, y, undefined, 60);
    if (l) {
      [x, y, z] = l.pos;
      yaw = l.yaw;
    }
  }
  y = city.ground(x, z, y === undefined ? undefined : y + 0.5).y;
  const v = (s.kmh ?? 0) / 3.6,
    f = [-Math.sin(yaw), 0, -Math.cos(yaw)],
    place = (d, speed) => {
      const p = [x + f[0] * d, 0, z + f[2] * d];
      p[1] = city.ground(p[0], p[2], y + 0.5).y;
      player.teleport(p, yaw, speed);
      r.camera.cut = true;
      c.bus.emit('teleport', { pos: p, yaw });
    };
  place(0, 0);
  player.lights = s.lights ?? (E.sunElevation < 6 ? 1 : 0);
  if (s.camW) await city.prefetch([s.camW[0], s.camW[1], s.camW[2]]);
  await new Promise(ok => setTimeout(ok, (s.settle ?? 2.5) * 1000));
  if (s.sky) {
    Object.assign(E.weather, s.sky);
  }
  for (const e of s.cars ?? []) {
    const [ex, ez, eyaw = yaw] = e.at,
      g = city.ground(ex, ez, y + 0.5).y;
    window.__extras.push(
      c.traffic.spawn(e.kind, [ex, g, ez], eyaw, { speed: (e.kmh ?? 0) / 3.6, color: e.color, goal: e.goal }).id,
    );
  }
  if (v > 0) {
    place(-v * 0.35, v);
    await new Promise(ok => {
      const t = c.time,
        go = () => (c.time - t < 0.35 ? requestAnimationFrame(go) : ok());
      go();
    });
  } else await spin(12);
  if (s.drs !== undefined) player.drs = s.drs;
  return {
    place: [x, z, yaw, y].map(n => +n.toFixed(2)),
    street: city.nearestRoad(x, z, y, 40)?.edge.name ?? '',
    hood: city.hoodAt(x, z),
  };
}

/** runs in the page: puts the camera up. Everything stands still from here on */
async function expose([s, frames]) {
  const c = window.__ctx,
    { r, city, player } = c,
    post = r.modules.post,
    P = c.camera.photo,
    p = player.pos,
    sy = Math.sin(player.yaw),
    cy = Math.cos(player.yaw),
    world = ([a, u, b]) => [p[0] + a * cy - b * sy, p[1] + u, p[2] - a * sy - b * cy];
  c.mode = 'photo';
  c.camera.mode = 'photo';
  if (s.steer !== undefined) for (const i of [0, 1]) player.wheels[i].steer = (s.steer * Math.PI) / 180;
  const lift = q => (s.above ? [q[0], q[1] + city.ground(q[0], q[2]).y, q[2]] : q),
    cam = s.camW ? lift(s.camW) : world(s.cam ?? [2.6, 0.9, 5.4]),
    to = s.lookW ? lift(s.lookW) : world(s.look ?? [0, 0.55, 0]),
    d = to.map((n, i) => n - cam[i]),
    len = Math.hypot(...d);
  Object.assign(P, {
    pos: cam,
    yaw: Math.atan2(-d[0], -d[2]),
    pitch: Math.asin(d[1] / len),
    roll: ((s.roll ?? 0) * Math.PI) / 180,
    fov: (2 * Math.atan(12 / (s.mm ?? 35)) * 180) / Math.PI,
  });
  if (s.clear) c.traffic.clearAround(cam, s.clear);
  const mid = world([0, 0.6, 0]),
    far = Math.hypot(...mid.map((n, i) => n - cam[i]));
  Object.assign(post.dof, {
    on: (s.f ?? 16) < 16,
    fstop: s.f ?? 16,
    focus: s.focus === 'far' ? 3000 : s.focus || Math.max(0.3, far),
    at: [0.5, 0.5],
  });
  post.pan.shutter = s.kmh ? (s.shutter ?? 0) : 0;
  post.pan.velocity = [...player.vel];
  Object.assign(post.look, { grain: s.grain ?? 0.15, vignette: s.vignette ?? 0.5 });
  r.exposure.comp = s.ev ?? 0;
  if (((r.toggles & window.__split) !== 0) !== !!s.split) r.toggles ^= window.__split;
  if (s.js) await new Function('c', `return (async () => { ${s.js} })()`)(c);
  r.camera.cut = true;
  await new Promise(ok => {
    let n = 0;
    const go = () => (++n >= frames && (!r.loading || n > frames * 4) ? ok() : requestAnimationFrame(go));
    requestAnimationFrame(go);
  });
  await r.gpu.queue.onSubmittedWorkDone();
  return {
    cam: cam.map(n => +n.toFixed(2)),
    look: to.map(n => +n.toFixed(2)),
    ground: +city.ground(cam[0], cam[2]).y.toFixed(2),
    sun: +r.env.sunElevation.toFixed(1),
    ev: +r.exposure.ev?.toFixed(1),
    size: [r.targets.w, r.targets.h],
    kmh: Math.round(player.speed * 3.6),
  };
}

/** runs in the page: the next hour of a time-lapse. The world stands still, the light and the clouds do not */
async function advance([hour, frames]) {
  const { r, weather } = window.__ctx;
  weather.setHour(hour);
  await new Promise(ok => {
    let n = 0;
    const go = () => (++n >= frames ? ok() : requestAnimationFrame(go));
    requestAnimationFrame(go);
  });
  await r.gpu.queue.onSubmittedWorkDone();
}

const b = await gpuBrowser({ size: [W, H], dpr: D, origin: url });
let bad = 0;

try {
  const page = await b.page(),
    g = await guard(page),
    seen = new Set();
  fs.mkdirSync(out, { recursive: true });
  page.on('console', m => {
    const t = m.text();
    if ((!opt.log && !['error', 'warning'].includes(m.type())) || /404 \(Not Found\)/.test(t) || seen.has(t)) return;
    seen.add(t);
    if (seen.size < 30) console.log(`  ${m.type()}: ${t.slice(0, 700)}`);
  });
  page.on('pageerror', e => {
    bad = 1;
    console.log('  pageerror: ' + (e.stack ?? e.message).slice(0, 900));
  });
  const s0 = shots[0]?.[1] ?? {};
  await page.goto(
    `${url}/?drive=1&q=ultra&at=${(s0.at ?? [-12, 415, 0]).slice(0, 3).join(',')}&hour=${s0.hour ?? 17}&weather=${s0.weather ?? 'clear'}`,
    { waitUntil: 'domcontentloaded' },
  );
  await page.waitForFunction(() => window.__ready || window.__fail, null, { timeout: 180000, polling: 200 });
  const fail = await page.evaluate(() => window.__fail);
  if (fail) throw new Error(fail);
  if (opt.pois)
    console.log(
      await page.evaluate(() =>
        window.__ctx.city.pois
          .map(p => `${p.id}\t${p.pos.map(v => Math.round(v)).join(',')}\t${p.yaw.toFixed(2)}\t${p.kind}\t${p.name}`)
          .join('\n'),
      ),
    );
  await page.evaluate(() => {
    const r = window.__ctx.r;
    window.__split = 512;
    r.resize(Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio), 1);
  });
  console.log(`${sec()} s: the game is ready`);
  for (const [name, s] of shots) {
    try {
      const w = await g.ask(page.evaluate(arrange, s), 60000);
      let i = {};
      if (s.hud) {
        for (const k of s.keys ?? []) await page.keyboard.down(k);
        await page.waitForTimeout((s.drive ?? 0) * 1000);
      } else i = await g.ask(page.evaluate(expose, [s, s.frames ?? (opt.draft ? 26 : 90)]), 180000);
      const [cx, cy, cw, ch] = s.crop ?? [0, 0, 1, 1],
        take = file =>
          page.screenshot({
            path: path.join(out, file + (opt.jpg ? '.jpg' : '.png')),
            clip: { x: cx * W, y: cy * H, width: cw * W, height: ch * H },
            ...(opt.jpg ? { type: 'jpeg', quality: Number(opt.jpg) } : {}),
          });
      if (s.day) {
        const [from, to, step] = s.day,
          count = Math.round((to - from) / step) + 1;
        fs.mkdirSync(path.join(out, name), { recursive: true });
        for (let k = 0; k < count; k++) {
          await g.ask(page.evaluate(advance, [from + k * step, s.each ?? 12]), 60000);
          await take(`${name}/${String(k).padStart(3, '0')}`);
        }
      } else await take(name);
      for (const k of s.hud ? (s.keys ?? []) : []) await page.keyboard.up(k);
      console.log(
        `${sec()} s ${name}: ${w.street}, ${w.hood}; at ${w.place.join(',')}${i.cam ? `; camera ${i.cam.join(',')} (ground ${i.ground}) to ${i.look.join(',')}; sun ${i.sun}°, ev ${i.ev}, ${i.kmh} km/h, ${i.size.join(' x ')}` : ''}`,
      );
    } catch (e) {
      bad = 1;
      console.log(`${sec()} s ${name} FAILED: ${String(e.message).slice(0, 600)}`);
    }
  }
} catch (e) {
  bad = 1;
  console.log('FAILED ' + (e.stack ?? e).slice(0, 1200));
} finally {
  await b.close();
}

process.exit(bad);
