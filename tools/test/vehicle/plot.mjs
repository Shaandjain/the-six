/** Draws what the test track measures: node tools/test/vehicle/plot.mjs [straight corner limits camera] ->
 *  .cache/shots/vehicle/plots/<name>.png Every curve comes from the real game loop running in Node (runs.mjs), nothing
 *  is smoothed or invented. */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import * as T from './runs.mjs';

// ---------------------------------------------------------------- a small chart kit
const INK = '#191919',
  SOFT = '#666666',
  GRID = '#e6e6e6',
  C = ['#257de0', '#f47230', '#00b894', '#f2a600'],
  W = 512,
  H = 336,
  M = { l: 50, r: 16, t: 62, b: 42 };

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  text = (x, y, s, o = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${o}>${esc(s)}</text>`;

const steps = (a, b, n = 6) => {
  const raw = (b - a) / n,
    m = 10 ** Math.floor(Math.log10(raw)),
    s = [1, 2, 2.5, 5, 10].find(k => k * m >= raw) * m,
    out = [];
  for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(+v.toFixed(6));
  return out;
};

/** lines: { name, pts: [[x, y]], c: colour slot, end: label at the end }. refs: { y or x, name } dashed. dots: { x, y,
 *  name, dx, dy }. equal: same scale on both axes (maps). */
function panel({ title, sub = '', x, y, lines = [], refs = [], dots = [], marks = '', equal = false }) {
  let [x0, x1] = x.range,
    [y0, y1] = y.range;
  const w = W - M.l - M.r,
    h = H - M.t - M.b,
    X = v => M.l + ((v - x0) / (x1 - x0)) * w,
    Y = v => M.t + h - ((v - y0) / (y1 - y0)) * h;
  if (equal) {
    const s = Math.max((x1 - x0) / w, (y1 - y0) / h),
      cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    x0 = cx - (s * w) / 2;
    x1 = cx + (s * w) / 2;
    y0 = cy - (s * h) / 2;
    y1 = cy + (s * h) / 2;
  }
  let s =
    text(0, 16, title, `font-size="16" font-weight="600" fill="${INK}"`) +
    text(0, 34, sub, `font-size="12" fill="${SOFT}"`);
  if (lines.filter(l => l.name).length > 1) {
    let k = 0;
    for (const l of lines)
      if (l.name) {
        s +=
          `<rect x="${k}" y="43" width="14" height="3" rx="1.5" fill="${C[l.c ?? 0]}"/>` +
          text(k + 19, 48.5, l.name, `font-size="12" fill="${INK}"`);
        k += 38 + l.name.length * 6.1;
      }
  }
  for (const v of y.ticks ?? steps(y0, y1, 5))
    s +=
      `<path d="M${M.l} ${Y(v)}H${W - M.r}" stroke="${GRID}"/>` +
      text(M.l - 7, Y(v) + 4, (y.f ?? String)(v), `font-size="11.5" fill="${SOFT}" text-anchor="end"`);
  for (const v of x.ticks ?? steps(x0, x1, 6))
    s +=
      text(X(v), H - M.b + 17, (x.f ?? String)(v), `font-size="11.5" fill="${SOFT}" text-anchor="middle"`) +
      (equal ? '' : `<path d="M${X(v)} ${H - M.b}v4" stroke="#bbb"/>`);
  s +=
    `<path d="M${M.l} ${Y(Math.max(y0, Math.min(y1, 0)))}H${W - M.r}" stroke="#bbb"/>` +
    text(W - M.r, H - 8, x.label, `font-size="12" fill="${SOFT}" text-anchor="end"`) +
    text(M.l - 40, M.t - 4 + 0, y.label, `font-size="0" fill="${SOFT}"`);
  s += marks && marks(X, Y, (x1 - x0) / w);
  const clip = `c${(panel.n = (panel.n ?? 0) + 1)}`;
  s += `<clipPath id="${clip}"><rect x="${M.l}" y="${M.t - 3}" width="${w + 1}" height="${h + 6}"/></clipPath>`;
  for (const r of refs)
    s +=
      r.y !== undefined
        ? `<path d="M${M.l} ${Y(r.y)}H${W - M.r}" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="6 4"/>` +
          text(
            r.left ? M.l + 6 : W - M.r - 2,
            Y(r.y) + (r.under ? 15 : -6),
            r.name,
            `font-size="11.5" fill="${SOFT}" text-anchor="${r.left ? 'start' : 'end'}"`,
          )
        : `<path d="M${X(r.x)} ${M.t}V${H - M.b}" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="6 4"/>` +
          text(
            X(r.x) + (r.left ? -6 : 6),
            M.t + (r.dy ?? 11),
            r.name,
            `font-size="11.5" fill="${SOFT}" text-anchor="${r.left ? 'end' : 'start'}"`,
          );
  for (const l of lines) {
    s += `<path clip-path="url(#${clip})" d="${l.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="${C[l.c ?? 0]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (l.dots)
      for (const p of l.pts)
        s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4.5" fill="${C[l.c ?? 0]}" stroke="#fff" stroke-width="2"/>`;
  }
  for (const d of dots)
    s +=
      `<circle cx="${X(d.x)}" cy="${Y(d.y)}" r="5" fill="${C[d.c ?? 0]}" stroke="#fff" stroke-width="2"/>` +
      text(
        X(d.x) + (d.dx ?? 9),
        Y(d.y) + (d.dy ?? 4),
        d.name,
        `font-size="12" fill="${INK}" text-anchor="${(d.dx ?? 9) < 0 ? 'end' : 'start'}"`,
      );
  return `<g>${s}</g>`;
}

const plate = (title, note, panels, cols = 3) => {
  const rows = Math.ceil(panels.length / cols),
    w = 40 + cols * (W + 28),
    h = 96 + rows * (H + 26);
  return {
    w,
    h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="-apple-system, Helvetica, Arial, sans-serif" font-variant-numeric="tabular-nums"><rect width="100%" height="100%" fill="#fff"/>${text(28, 38, title, `font-size="24" font-weight="650" fill="${INK}"`)}${text(28, 62, note, `font-size="13.5" fill="${SOFT}"`)}${panels.map((p, i) => `<g transform="translate(${28 + (i % cols) * (W + 28)} ${88 + Math.floor(i / cols) * (H + 26)})">${p}</g>`).join('')}</svg>`,
  };
};

const RAIN = { wetness: 1 },
  SNOW = { snow: 1 },
  pick = (rows, a, b, every = 4) => rows.filter((_, i) => i % every === 0).map(r => [r[a], r[b]]),
  f = (x, n = 1) => x.toFixed(n);

// ---------------------------------------------------------------- the plates
const PLATES = {
  async straight() {
    const key = await T.launch({ seconds: 20 }),
      lc = await T.launch({ control: true, seconds: 20 }),
      dry = await T.stop(100),
      fast = await T.stop(200),
      wet = await T.stop(100, { weather: RAIN }),
      snow = await T.stop(100, { weather: SNOW });
    const at = (r, v) => r.at[v],
      t = { label: 'seconds', range: [0, 20] },
      box = {};
    for (const r of key.trace) box[r[4]] ??= r[0];
    return plate(
      'Straight line',
      'Keyboard only: throttle key pressed, or both pedals first and then off the brake (launch control). Automatic gearbox, traction control 1.',
      [
        panel({
          title: 'Speed',
          sub: 'km/h over seconds from the first movement of the pedal',
          x: t,
          y: { range: [0, 260], ticks: [0, 50, 100, 150, 200, 250] },
          lines: [
            {
              name: `launch control: 100 in ${f(at(lc, 100), 2)} s, 200 in ${f(at(lc, 200))} s`,
              pts: pick(lc.trace, 0, 1),
            },
            { name: `key: ${f(at(key, 100), 2)} s, ${f(at(key, 200))} s`, pts: pick(key.trace, 0, 1), c: 1 },
          ],
          dots: [
            { x: 3.2, y: 100, name: 'target 100 in 3.2 s', dy: 18, c: 2 },
            { x: 10.6, y: 200, name: 'target 200 in 10.6 s', dy: 18, c: 2 },
          ],
        }),
        panel({
          title: 'Push from the engine',
          sub: 'longitudinal g with the key: gear changes are short dips, not holes',
          x: { label: 'seconds', range: [0, 12] },
          y: { range: [0, 1.2], ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], f: v => f(v) },
          lines: [{ pts: pick(key.trace, 0, 2, 1) }],
        }),
        panel({
          title: 'Engine speed',
          sub: 'rpm with the key; the box changes at the top of the power, 9000 is the limiter',
          x: { label: 'seconds', range: [0, 20] },
          y: { range: [0, 9500], ticks: [0, 3000, 6000, 9000] },
          lines: [{ pts: pick(key.trace, 0, 3, 1) }],
          dots: Object.entries(box)
            .filter(([g]) => +g > 1)
            .map(([g, x]) => ({ x, y: 1200, name: g, dx: 7, c: 0 })),
        }),
        panel({
          title: 'Braking',
          sub: 'km/h over metres from the moment the key goes down',
          x: { label: 'metres', range: [0, 120] },
          y: { range: [0, 210] },
          lines: [
            { name: `dry 200: ${f(fast.metres)} m`, pts: pick(fast.trace, 3, 1) },
            { name: `dry 100: ${f(dry.metres)} m`, pts: pick(dry.trace, 3, 1), c: 1 },
            { name: `wet: ${f(wet.metres)} m`, pts: pick(wet.trace, 3, 1), c: 2 },
            { name: `snow: ${f(snow.metres)} m`, pts: pick(snow.trace, 3, 1), c: 3 },
          ],
        }),
        panel({
          title: 'Braking force',
          sub: 'g over seconds: the wings help while the car is fast',
          x: { label: 'seconds', range: [0, 4.5] },
          y: { range: [0, 2], f: v => f(v) },
          lines: [
            { name: 'from 200', pts: pick(fast.trace, 0, 2, 2) },
            { name: 'from 100', pts: pick(dry.trace, 0, 2, 2), c: 1 },
            { name: 'from 100, wet', pts: pick(wet.trace, 0, 2, 2), c: 2 },
          ],
        }),
      ],
    );
  },
  async corner() {
    const V = [40, 60, 80, 100, 130, 160, 200, 250],
      dry = [],
      wet = [],
      snow = [];
    for (const v of V) {
      dry.push([v, (await T.skidpad(v)).g]);
      if (v <= 160) {
        wet.push([v, (await T.skidpad(v, { weather: RAIN })).g]);
        snow.push([v, (await T.skidpad(v, { weather: SNOW })).g]);
      }
    }
    const S = await Promise.all([60, 130, 260].map(v => T.step(v))),
      pad = await T.step(130, { pad: 0.5 }),
      sl = await T.slalom(60),
      lc = await T.laneChange(130),
      town = await T.town({});
    const cone = [...Array(10)].map((_, k) => 60 + sl.gap / 2 + sl.gap * k),
      box = (X, Y, s, list) =>
        list
          .map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${Math.max(3, 0.17 / s)}" fill="#dc3c3d"/>`)
          .join('');
    return plate(
      'Cornering',
      'A steering key asks for a share of the grip that is there at this speed. The driver in the lower row is a program that can only press keys and sees the road 0.1 s late.',
      [
        panel({
          title: 'Grip on a circle',
          sub: 'lateral g with the key held, over km/h: the wings add grip with speed',
          x: { label: 'km/h', range: [30, 260] },
          y: { range: [0, 1.8], f: v => f(v) },
          refs: [{ y: 1.3, name: 'target at 100 km/h: 1.3 g', under: true }],
          lines: [
            { name: 'dry', pts: dry, dots: true },
            { name: 'rain', pts: wet, dots: true, c: 1 },
            { name: 'snow', pts: snow, dots: true, c: 2 },
          ],
        }),
        panel({
          title: 'Steering key pressed for 1.6 s',
          sub: `lateral g; 90 % of it is there after ${S.map(s => f(s.ninety, 2)).join(', ')} s`,
          x: { label: 'seconds', range: [-0.2, 3] },
          y: { range: [-0.5, 2], f: v => f(v) },
          lines: S.map((s, i) => ({ name: `${[60, 130, 260][i]} km/h`, pts: pick(s.trace, 0, 1, 2), c: i })),
        }),
        panel({
          title: 'Body in the corner',
          sub: 'degrees at 130 km/h, key held for 1.6 s',
          x: { label: 'seconds', range: [-0.2, 3] },
          y: { range: [-3, 5] },
          lines: [
            { name: 'tail out', pts: pick(S[1].trace, 0, 3, 2) },
            { name: 'roll', pts: S[1].trace.filter((_, i) => i % 2 === 0).map(r => [r[0], Math.abs(r[5])]), c: 1 },
          ],
        }),
        panel({
          title: 'Slalom, cones 18 m apart',
          sub: `60 km/h, ${sl.taps} key presses, ${f(sl.room, 2)} m between car and nearest cone (metres, y stretched)`,
          x: { label: 'metres', range: [50, 250] },
          y: { range: [-3, 3] },
          lines: [{ pts: sl.trace.map(r => [-r[2], r[1]]) }],
          marks: (X, Y, s) =>
            box(
              X,
              Y,
              s,
              cone.map(z => [z, 0]),
            ),
        }),
        panel({
          title: 'Lane change at 130 km/h',
          sub: `3.4 m to the side in 1.6 s, at most ${f(lc.worst, 2)} m off the line`,
          x: { label: 'metres', range: [80, 330] },
          y: { range: [-1, 5] },
          lines: [
            {
              name: 'line',
              pts: [
                [80, 0],
                [130, 0],
                [130 * 1.45, 3.4],
                [330, 3.4],
              ],
              c: 1,
            },
            { name: 'driven', pts: lc.trace.map(r => [-r[2], r[1]]) },
          ],
        }),
        panel({
          title: 'Four town corners, radius 12 m',
          sub: `42 km/h in the corners, at most ${f(town.worst, 2)} m off the line; dot = every second`,
          equal: true,
          x: { label: 'metres', range: [-10, 100] },
          y: { range: [0, 290] },
          lines: [{ pts: town.trace.map(r => [r[1], -r[2]]) }],
          marks: (X, Y) =>
            town.trace
              .filter((_, i) => i % 30 === 0)
              .map(
                r => `<circle cx="${X(r[1])}" cy="${Y(-r[2])}" r="4" fill="${C[0]}" stroke="#fff" stroke-width="2"/>`,
              )
              .join(''),
        }),
      ],
    );
  },
  async limits() {
    const a = await T.powerSlide(),
      b = await T.powerSlide({ weather: RAIN }),
      hb = await T.handbrakeTurn({ kmh: 50 }),
      k = [await T.kerb(30), await T.kerb(60), await T.kerb(120)],
      A = [4, 8, 12, 15, 20, 25, 30, 38, 45],
      w80 = [],
      w140 = [];
    for (const d of A) {
      w80.push([d, (await T.wall(80, d)).kept * 100]);
      if (d <= 30) w140.push([d, (await T.wall(140, d)).kept * 100]);
    }
    const over = k.map(r => r.trace.find(p => p[2] > 0.9)?.[0] ?? 0),
      still = await T.parked({}),
      P = [
        ['cone', { type: 'cone', mass: 3, radius: 0.18, height: 0.7, breakSpeed: 0.3 }],
        ['bin', { type: 'bin', mass: 60 }],
        ['hydrant', { type: 'hydrant', mass: 90, breakSpeed: 5, radius: 0.18, height: 0.8 }],
        ['lamp post', { type: 'lamp', mass: 220, breakSpeed: 9, radius: 0.12, height: 8 }],
      ],
      lost = [];
    for (const [n, p] of P) lost.push([n, (await T.prop(80, p)).lost * 100]);
    return plate(
      'Slides, kerbs and walls',
      `Standing still for a minute the car moves ${f(still.mm, 2)} mm. What a hit at 80 km/h costs: ${lost.map(([n, v]) => `${n} ${f(v)} %`).join(', ')}.`,
      [
        panel({
          title: 'Power slide',
          sub: 'throttle and steering key held for 3.5 s from 45 km/h, then hands off: degrees of slip',
          x: { label: 'seconds', range: [0, 6] },
          y: { range: [-10, 50] },
          refs: [{ x: 3.5, name: 'let go' }],
          lines: [
            { name: `dry, settles at ${f(a.angle, 0)} deg`, pts: pick(a.trace, 0, 1) },
            { name: `rain, ${f(b.angle, 0)} deg`, pts: pick(b.trace, 0, 1), c: 1 },
          ],
        }),
        panel({
          title: 'Handbrake turn',
          sub: 'handbrake for 0.45 s at 50 km/h with the key held, then throttle: degrees',
          x: { label: 'seconds', range: [0, 4] },
          y: { range: [-20, 80] },
          lines: [
            { name: 'heading', pts: pick(hb.trace, 0, 1) },
            { name: 'slip', pts: pick(hb.trace, 0, 2), c: 1 },
          ],
        }),
        panel({
          title: 'Walls: speed that is left',
          sub: '% of the speed, over the angle in degrees; below 25 the car is turned along the wall',
          x: { label: 'degrees', range: [0, 48] },
          y: { range: [0, 100] },
          refs: [{ y: 88, name: 'below 25 deg at least 88 %', under: true, left: true }],
          lines: [
            { name: 'at 80 km/h', pts: w80, dots: true },
            { name: 'at 140 km/h', pts: w140, dots: true, c: 1 },
          ],
        }),
        panel({
          title: 'Kerb of 15 cm, straight on: height of the body',
          sub: 'cm above the road, seconds from the first wheel',
          x: { label: 'seconds', range: [-0.1, 1.4] },
          y: { range: [-2, 30] },
          lines: k.map((r, i) => ({
            name: `${[30, 60, 120][i]} km/h`,
            c: i,
            pts: r.trace.filter((_, j) => j % 2 === 0).map(p => [p[0] - over[i], p[1] * 100]),
          })),
        }),
        panel({
          title: 'Kerb: what the seat does',
          sub: 'vertical g on top of gravity: -1 is free fall',
          x: { label: 'seconds', range: [-0.1, 1.4] },
          y: { range: [-1.5, 3] },
          lines: k.map((r, i) => ({
            name: `${[30, 60, 120][i]} km/h`,
            c: i,
            pts: r.trace.map(p => [p[0] - over[i], p[2]]),
          })),
        }),
        panel({
          title: 'Kerb: nose up and down',
          sub: 'pitch in degrees',
          x: { label: 'seconds', range: [-0.1, 1.4] },
          y: { range: [-4, 8] },
          lines: k.map((r, i) => ({
            name: `${[30, 60, 120][i]} km/h`,
            c: i,
            pts: r.trace.filter((_, j) => j % 2 === 0).map(p => [p[0] - over[i], p[4]]),
          })),
        }),
      ],
    );
  },
  async camera() {
    const want = [
        [0, 503, 53.2, 3.85],
        [60, 494, 54.1, 3.85],
        [100, 472, 55.2, 3.93],
        [150, 433, 57.2, 4.1],
        [200, 403, 59.7, 4.18],
        [250, 362, 62.6, 4.39],
        [300, 334, 66, 4.45],
      ],
      got = [];
    for (const v of [0, 30, 60, 100, 150, 200, 250, 290]) {
      const r = await T.framing(v);
      got.push([v, r.car, r.fov, r.behind, r.horizon, r.roof, r.bumper]);
    }
    const turn = [await T.follows(30, 10, 90), await T.follows(45, 14, 90), await T.follows(200, 230, 60)],
      X = { label: 'km/h', range: [0, 310], ticks: [0, 50, 100, 150, 200, 250, 300] };
    return plate(
      'Chase camera',
      'Window 1512 x 982, lens setting 50 degrees. Upper row against the reference table in docs/research/game-feel.md 10.1: the two lines should lie on each other.',
      [
        panel({
          title: 'Width of the car in the picture',
          sub: 'pixels of 1512: speed is a wider lens, not a camera that falls back',
          x: X,
          y: { range: [300, 540] },
          lines: [
            { name: 'game', pts: got.map(r => [r[0], r[1]]) },
            { name: 'reference', pts: want.map(r => [r[0], r[1]]), c: 1, dots: true },
          ],
        }),
        panel({
          title: 'Lens',
          sub: 'vertical degrees',
          x: X,
          y: { range: [50, 68] },
          lines: [
            { name: 'game', pts: got.map(r => [r[0], r[2]]) },
            { name: 'reference', pts: want.map(r => [r[0], r[2]]), c: 1, dots: true },
          ],
        }),
        panel({
          title: 'Where things are in the picture',
          sub: '% of the height from the top',
          x: X,
          y: { range: [100, 25], ticks: [30, 50, 70, 90] },
          lines: [
            { name: 'horizon', pts: got.map(r => [r[0], r[4]]) },
            { name: 'roof', pts: got.map(r => [r[0], r[5]]), c: 1 },
            { name: 'bumper', pts: got.map(r => [r[0], r[6]]), c: 2 },
          ],
        }),
        panel({
          title: 'Into a corner and out again',
          sub: 'angle between car and camera in degrees: the car turns in first, then the view follows',
          x: { label: 'seconds from turning in', range: [-0.3, 5] },
          y: { range: [-4, 12] },
          lines: turn.map((r, i) => ({
            name: ['30 km/h, 10 m', '45 km/h, 14 m', '200 km/h, 230 m'][i],
            pts: r.trace,
            c: i,
          })),
        }),
      ],
      2,
    );
  },
};

const names = process.argv.slice(2).filter(n => PLATES[n]),
  dir = '.cache/shots/vehicle/plots',
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });

mkdirSync(dir, { recursive: true });

try {
  for (const n of names.length ? names : Object.keys(PLATES)) {
    const p = await PLATES[n](),
      page = await browser.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 1.5 });
    await page.setContent(`<body style="margin:0">${p.svg}</body>`);
    await page.screenshot({ path: `${dir}/${n}.png` });
    await page.close();
    console.log(`${dir}/${n}.png`);
  }
} finally {
  await browser.close();
}

process.exit(0);
