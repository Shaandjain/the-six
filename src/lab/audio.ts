/** Listening room: the real director and mixer on a made-up street, no graphics. Click "Sound on", then drive with the
 *  sliders, start a scripted drive, or press single sounds. URL: run=gears|cruise|pass|slide|idle
 *  view=chase|chaseFar|cockpit|hood|bumper|fixed  station=0..5 (5 = off)  mode=title  width=20 height=14 (street in
 *  metres, width 0 = open)  traffic=1  cost=1 (measure the audio thread)  auto=1 (start without a click, for tools) */
import { createContext } from '../game/context';
import { Env } from '../render/env';
import type { Ctx, TrafficAgent } from '../game/api';
import type { Vec3 } from '../core/math';
import { createAudio } from '../audio/index';
import { Director } from '../audio/director';
import workletUrl from '../audio/worklet.ts?worker&url';
import type { ToAudio } from '../audio/dsp/protocol';
import { SOUNDS, SOUND_IDS } from '../audio/catalogue';
import { SCORE_IDS } from '../audio/dsp/ui';
import { DIAL } from '../audio/radio/names';

const Q = new URLSearchParams(location.search),
  $ = <K extends keyof HTMLElementTagNameMap>(k: K, css = '', text = '', to?: HTMLElement) => {
    const e = document.createElement(k);
    e.style.cssText = css;
    if (text) e.textContent = text;
    to?.append(e);
    return e;
  };

document.body.style.cssText =
  'margin:0;background:#121315;color:#d8dadd;font:13px/1.45 -apple-system,system-ui,sans-serif';

const style = $('style');

style.textContent =
  'button{background:#23262b;color:#e6e8ea;border:1px solid #3a3e45;border-radius:4px;padding:4px 9px;margin:2px;font:inherit;cursor:pointer}button:hover{background:#2e3238}button.on{background:#c8102e;border-color:#c8102e;color:#fff}input[type=range]{width:100%;accent-color:#c8102e}h2{font-size:12px;font-weight:600;color:#9aa0a8;margin:14px 0 4px}label{display:grid;grid-template-columns:92px 1fr 52px;gap:8px;align-items:center;height:22px}select{background:#23262b;color:#e6e8ea;border:1px solid #3a3e45;border-radius:4px;font:inherit;padding:2px}';

document.head.append(style);

// ---- a street without a renderer
const env = new Env(),
  camera = {
    pos: [0, 1.75, 6.6] as Vec3,
    target: [0, 1, 0] as Vec3,
    up: [0, 1, 0] as Vec3,
    cut: false,
    get fwd(): Vec3 {
      const d = [0, 1, 2].map(k => this.target[k] - this.pos[k]),
        l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    },
  };

const ctx = createContext(null as never, { env, camera } as never, null as never, document.body) as Ctx,
  P = ctx.player;

ctx.settings = { ...ctx.settings }; /* a copy: the faders on this page must not change what the player has saved */
env.wind.speed = 2;
env.hour = 15;
env.doy = 200;

const S: Record<string, number> = {
    rpm: 900,
    throttle: 0,
    speed: 0,
    gear: 1,
    slip: 0,
    spin: 0,
    load: 3600,
    brake: 0,
    wet: 0,
    snow: 0,
    rain: 0,
    wind: 2,
    width: Number(Q.get('width') ?? 22),
    height: Number(Q.get('height') ?? 14),
    covered: 0,
    deck: 0,
    distance: 12,
    angle: 40,
    hour: 15,
    doy: 200,
    surface: 0,
  },
  TAGS = [
    'asphalt',
    'concrete',
    'rail',
    'paint',
    'grass',
    'dirt',
    'gravel',
    'cobble',
    'metal',
    'water',
    'wood',
    'snow',
  ] as const;

let view = Q.get('view') ?? 'chase',
  run = Q.get('run') ?? 'manual',
  T = 0;

ctx.physics.ray = (o, d, max) => {
  const w = S.width / 2;
  if (w <= 0 || Math.abs(d[0]) < 1e-3) return null;
  const x = d[0] > 0 ? w : -w,
    t = (x - o[0]) / d[0],
    z = o[2] + d[2] * t;
  if (t < 0 || t > max || o[1] + d[1] * t > S.height || (((z % 90) + 90) % 90 < 12 && o[1] > 2)) return null;
  return {
    dist: t,
    pos: [x, o[1] + d[1] * t, z],
    normal: [-Math.sign(d[0]), 0, 0],
    tag: 'concrete',
    kind: 'building',
    id: 0,
  };
};

ctx.city.covered = () => S.covered > 0.5;
ctx.city.ground = () => ({ y: 0, n: [0, 1, 0], tag: TAGS[S.surface], deck: S.deck > 0.5 });
/** made-up traffic: two lanes each way that wrap around the listener */
const agents: TrafficAgent[] = [];
ctx.traffic = { ...ctx.traffic, agents, near: () => agents };

const KINDS = [
  ['sedan', 13],
  ['streetcar', 8],
  ['suv', 14],
  ['bus', 9],
  ['taxi', 15],
  ['truck', 11],
  ['hatch', 12],
  ['pickup', 14],
  ['sedan', 16],
  ['van', 12],
] as const;

function busy(on: boolean) {
  agents.length = 0;
  if (on)
    KINDS.forEach(([kind, v], i) => {
      const back = i % 2 ? 1 : -1,
        big = kind === 'bus' || kind === 'truck' || kind === 'streetcar';
      agents.push({
        id: 100 + i,
        kind,
        pos: [back * (i % 4 > 1 ? 6.6 : 3.4), 0, -90 + i * 21],
        vel: [0, 0, back * v],
        yaw: back > 0 ? Math.PI : 0,
        half: big ? [1.3, 1.6, kind === 'streetcar' ? 15 : 6] : [0.95, 0.8, 2.3],
        braking: false,
      });
    });
}

function flow(dt: number) {
  for (const a of agents) {
    a.pos[2] += a.vel[2] * dt;
    const d = a.pos[2] - P.pos[2];
    if (d > 110) a.pos[2] -= 220;
    else if (d < -110) a.pos[2] += 220;
  }
}

const audio = (ctx.audio = createAudio(ctx));
void audio.init?.();
(window as any).__audio = audio;
(window as any).__ctx = ctx;

// ---- controls
const top = $(
    'div',
    'position:sticky;top:0;background:#121315;padding:12px 16px 6px;border-bottom:1px solid #2a2d32;z-index:1',
    '',
    document.body,
  ),
  bar = $('div', 'display:flex;gap:6px;align-items:center;flex-wrap:wrap', '', top),
  go = $('button', 'font-weight:600', 'Sound on', bar),
  info = $('span', 'color:#9aa0a8;margin-left:8px;font-variant-numeric:tabular-nums', '', bar);

const spec = $('canvas', 'width:100%;height:210px;display:block;margin-top:8px;background:#000', '', top);
spec.width = 1200;
spec.height = 210;

const grid = $(
    'div',
    'display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:4px 26px;padding:4px 16px 40px',
    '',
    document.body,
  ),
  box = (t: string) => {
    const d = $('div', '', '', grid);
    $('h2', '', t, d);
    return d;
  };

const outs: Record<string, [HTMLInputElement, HTMLElement]> = {},
  slider = (to: HTMLElement, k: string, a: number, b: number, step = 0.01, name = k) => {
    const l = $('label', '', '', to);
    $('span', '', name, l);
    const i = $('input', '', '', l);
    i.type = 'range';
    i.min = String(a);
    i.max = String(b);
    i.step = String(step);
    i.value = String(S[k]);
    const o = $('span', 'text-align:right;font-variant-numeric:tabular-nums', '', l);
    i.oninput = () => {
      S[k] = Number(i.value);
    };
    outs[k] = [i, o];
  };

const pick = (to: HTMLElement, names: string[], get: () => string, set: (s: string) => void) => {
  const bs = names.map(n => {
      const b = $('button', '', n, to);
      b.onclick = () => {
        set(n);
        mark();
      };
      return b;
    }),
    mark = () => bs.forEach((b, i) => b.classList.toggle('on', names[i] === get()));
  mark();
  return mark;
};

const car = box('Car');

pick(
  car,
  ['chase', 'chaseFar', 'cockpit', 'hood', 'bumper', 'fixed'],
  () => view,
  s => (view = s),
);

$('br', '', '', car);

const markRun = pick(
  car,
  ['manual', 'idle', 'gears', 'cruise', 'pass', 'slide'],
  () => run,
  s => {
    run = s;
    T = 0;
    sim.v = 0;
    sim.g = 1;
    P.pos[2] = 0;
  },
);

for (const [k, a, b, s] of [
  ['rpm', 800, 9100, 10],
  ['throttle', 0, 1, 0.01],
  ['speed', 0, 300, 1],
  ['gear', 1, 7, 1],
  ['brake', 0, 1, 0.01],
  ['slip', 0, 3, 0.01],
  ['spin', -1, 2, 0.01],
  ['load', 500, 9000, 50],
] as const)
  slider(car, k, a, b, s, k === 'speed' ? 'speed km/h' : k === 'load' ? 'wheel load N' : k);

const one = $('div', '', '', car);

for (const [n, f] of [
  [
    'start',
    () => {
      P.engineOn = false;
      setTimeout(() => (P.engineOn = true), 400);
    },
  ],
  ['shift up', () => ctx.bus.emit('gear', { from: 2, to: 3 })],
  ['shift down', () => ctx.bus.emit('gear', { from: 3, to: 2 })],
  ['bang', () => ctx.bus.emit('backfire', { pos: [0, 0, 0] })],
  ['limiter', () => ctx.bus.emit('rev-limit', {})],
  [
    'crash',
    () =>
      ctx.bus.emit('collision', {
        pos: [0, 0.5, P.pos[2] - 2],
        normal: [0, 0, 1],
        impulse: 9000,
        speed: 12,
        other: 'car',
      }),
  ],
] as const)
  $('button', '', n, one).onclick = f;

const road = box('Road and place'),
  sel = $('select', '', '', road);

TAGS.forEach((t, i) => {
  const o = $('option', '', t, sel);
  o.value = String(i);
});

sel.onchange = () => (S.surface = Number(sel.value));

for (const [k, a, b, s, n] of [
  ['deck', 0, 1, 1, 'on a deck'],
  ['wet', 0, 1, 0.01, 'wet road'],
  ['snow', 0, 1, 0.01, 'snow'],
  ['width', 0, 80, 1, 'street m'],
  ['height', 3, 120, 1, 'walls m'],
  ['covered', 0, 1, 1, 'roof above'],
  ['rain', 0, 1, 0.01, 'rain'],
  ['wind', 0, 16, 0.1, 'wind m/s'],
  ['hour', 0, 24, 0.05, 'hour'],
  ['doy', 1, 365, 1, 'day of year'],
] as const)
  slider(road, k, a, b, s, n);

const city = box('Single sounds, placed by distance and angle');
slider(city, 'distance', 1, 400, 1, 'distance m');
slider(city, 'angle', -180, 180, 1, 'angle');

const at = (): Vec3 => {
  const e = camera.pos,
    a = (S.angle * Math.PI) / 180;
  return [e[0] + Math.sin(a) * S.distance, 1.2, e[2] - Math.cos(a) * S.distance];
};

const loops = new Map<string, ReturnType<typeof audio.loop>>(),
  LOOPING = new Set([
    'car',
    'bus',
    'truck',
    'streetcar',
    'siren',
    'aps',
    'beeper',
    'site',
    'cicada',
    'cricket',
    'leaves',
    'waves',
    'fountain',
    'stadium',
    'patio',
    'crowd',
    'horn',
    'horn-arena',
    'hydrant',
    'scrape',
  ]);

for (const id of SOUND_IDS) {
  if (SCORE_IDS.includes(id)) continue;
  const b = $('button', '', id, city);
  b.onclick = () => {
    if (!LOOPING.has(id)) {
      audio.play(id, { pos: SOUNDS[id].max === 1 ? undefined : at() });
      return;
    }
    const l = loops.get(id);
    if (l) {
      l.stop();
      loops.delete(id);
    } else loops.set(id, audio.loop(id, { pos: at() }));
    b.classList.toggle('on', !l);
  };
}

const moods = box('What the game does to the sound');
$('span', 'color:#9aa0a8', 'time ', moods);

pick(
  moods,
  ['1', '0.6', '0.35'],
  () => String(ctx.timeScale),
  s => {
    ctx.timeScale = Number(s);
  },
);

$('br', '', '', moods);
$('span', 'color:#9aa0a8', 'mode ', moods);

pick(
  moods,
  ['drive', 'pause', 'photo', 'title'],
  () => ctx.mode,
  s => {
    ctx.mode = s as never;
  },
);

$('br', '', '', moods);
let tape = false;
const rw = $('button', '', 'rewind', moods);

rw.onclick = () => {
  tape = !tape;
  rw.classList.toggle('on', tape);
  ctx.bus.emit('rewind', { on: tape });
};

$('button', '', 'line of dialogue, 4 s', moods).onclick = () => audio.duck(4, 0.35);
$('br', '', '', moods);
$('span', 'color:#9aa0a8', 'traffic ', moods);

pick(
  moods,
  ['none', 'busy'],
  () => (agents.length ? 'busy' : 'none'),
  s => busy(s === 'busy'),
);

$('br', '', '', moods);
$('span', 'color:#9aa0a8', 'horn ', moods);

pick(
  moods,
  ['horn', 'horn-chime', 'horn-arena'],
  () => audio.horn,
  s => {
    audio.horn = s;
  },
);

const hoot = $('button', '', 'hold to blow', moods);
hoot.onpointerdown = () => ctx.bus.emit('horn', { on: true });
hoot.onpointerup = hoot.onpointerleave = () => ctx.bus.emit('horn', { on: false });
const uis = box('Interface');
for (const id of SCORE_IDS) $('button', '', id, uis).onclick = () => audio.play(id);

const radio = box('Radio'),
  now = $('div', 'color:#9aa0a8;height:20px', '', radio);

for (const [i, d] of [...DIAL.map(x => x.name), 'off'].entries())
  $('button', '', d, radio).onclick = () => {
    ctx.mode = 'drive';
    audio.radio.tune(i);
  };

$('button', '', 'title music', radio).onclick = () => {
  ctx.mode = 'title';
};

$('button', '', 'rush-hour song', radio).onclick = () => audio.radio.startRush();
ctx.bus.on('toast', e => (now.textContent = `${e.title}: ${e.body ?? ''}`));
const mix = box('Levels');

for (const k of ['master', 'engine', 'ambience', 'music', 'radio'] as const) {
  S['mix_' + k] = ctx.settings[k];
  slider(mix, 'mix_' + k, 0, 1, 0.01, k);
  outs['mix_' + k][0].addEventListener('input', () => {
    ctx.settings[k] = S['mix_' + k];
  });
}

// ---- a small car
/** right, up and back from the middle of the car, and how far it looks down, as in src/camera/index.ts */
const EYES: Record<string, number[]> = {
  chase: [0, 1.9, 5.35, 0.1],
  chaseFar: [0, 2.2, 6.9, 0.1],
  hood: [0, 1.16, -0.62, 0],
  cockpit: [-0.36, 1.08, 0.08, 0],
  bumper: [0, 0.48, -2.27, 0],
};

const RATIO = [0, 3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
  sim = { v: 0, g: 1, cut: 0 };

function drive(dt: number) {
  T += dt;
  let thr = S.throttle,
    brake = S.brake,
    slip = S.slip;
  if (run === 'idle') {
    P.rpm = 860;
    P.throttle = 0;
    P.speed = 0;
    P.gear = 1;
    return void place(dt, 0, 0);
  }
  if (run === 'manual') {
    P.rpm = S.rpm;
    P.throttle = thr;
    P.gear = S.gear;
    P.brake = brake;
    return void place(dt, S.speed / 3.6, slip);
  }
  const c = T % 22,
    target = run === 'cruise' ? 14 : run === 'slide' ? 21 : 99;
  if (run === 'gears') {
    thr = c < 12 ? 1 : 0;
    brake = c > 14 && c < 19 ? 0.55 : 0;
  } else {
    thr = Math.max(0, Math.min(1, (target - sim.v) * 0.35 + 0.12));
    brake = 0;
  }
  if (run === 'pass') thr = 1;
  if (run === 'slide') slip = c > 4 && c < 12 ? 0.5 + 1.3 * Math.sin(((c - 4) / 8) * Math.PI) : 0;
  sim.cut -= dt;
  const r = RATIO[sim.g] * 4.27,
    rpm = Math.max(860, (sim.v / 0.363) * r * 9.549),
    drv = sim.cut > 0 ? 0 : thr * Math.min(13800, (390000 * Math.min(1, rpm / 8200)) / Math.max(4, sim.v)),
    up = run === 'gears' || run === 'pass' ? 8850 : 4600,
    shift = (g: number) => {
      ctx.bus.emit('gear', { from: sim.g, to: g });
      sim.g = g;
      sim.cut = 0.06;
    };
  sim.v = Math.max(
    0,
    sim.v +
      ((drv - (thr < 0.05 ? 500 + rpm * 0.2 : 0) - 0.74 * sim.v * sim.v - (sim.v > 0.2 ? 180 : 0)) / 1450 -
        brake * 11) *
        dt,
  );
  if (rpm > up && sim.g < 7 && sim.cut < -0.1) shift(sim.g + 1);
  else if (rpm < (thr < 0.1 ? 3600 : 1900) && sim.g > 1 && sim.cut < -0.45) shift(sim.g - 1);
  P.rpm += (rpm - P.rpm) * Math.min(1, dt / 0.03);
  P.throttle = thr;
  P.brake = brake;
  P.gear = sim.g;
  if (run === 'gears' && c < dt * 1.5) {
    sim.v = 1;
    sim.g = 1;
  }
  if (run === 'pass' && P.pos[2] < -260) {
    P.pos[2] = 230;
    sim.v = 24;
    sim.g = 3;
    ctx.bus.emit('teleport', { pos: P.pos, yaw: 0 });
  }
  place(dt, sim.v, slip);
}

function place(dt: number, v: number, slip: number) {
  P.speed = v;
  P.vel = [0, 0, -v];
  P.pos[0] = 0;
  P.pos[1] = 0;
  P.pos[2] -= v * dt;
  P.redline = 9000;
  for (const [i, w] of P.wheels.entries()) {
    const k = i & 1 ? 1.25 : 0.75;
    w.load = S.load * (slip > 0.3 ? k : 1);
    w.slipRatio = S.spin * 0.4;
    w.slipAngle = Math.atan(slip * (i < 2 ? 0.128 : 0.118));
    w.omega = (v / (i < 2 ? 0.35 : 0.367)) * (1 + S.spin * 0.4);
    w.tag = TAGS[S.surface];
  }
  const z = P.pos[2],
    mode = view === 'fixed' ? 'cinematic' : view;
  ctx.camera.mode = mode as never;
  const eye = EYES[view];
  if (eye) {
    camera.pos = [eye[0], eye[1], z + eye[2]];
    camera.target = [eye[0], eye[1] - eye[3] * 10, z + eye[2] - 10];
  } else {
    camera.pos = [5.5, 1.7, 0];
    camera.target = [0, 1, Math.max(-60, Math.min(60, z))];
  }
}

// ---- picture of the sound
let an: AnalyserNode | null = null,
  bins = new Float32Array(0),
  wave = new Float32Array(2048);

const g = spec.getContext('2d')!,
  img = g.createImageData(1, 210),
  pal = (t: number): [number, number, number] => {
    const s = [
        [0, 0, 4],
        [79, 18, 123],
        [181, 54, 122],
        [251, 135, 97],
        [252, 253, 191],
      ],
      x = Math.max(0, Math.min(3.999, t * 4)),
      i = x | 0,
      f = x - i;
    return [0, 1, 2].map(k => s[i][k] + (s[i + 1][k] - s[i][k]) * f) as [number, number, number];
  };

function draw() {
  const ac = audio.host.ac,
    node = audio.host.node;
  if (!ac || !node) return;
  if (!an) {
    an = ac.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0;
    node.connect(an);
    bins = new Float32Array(an.frequencyBinCount);
  }
  an.getFloatFrequencyData(bins);
  an.getFloatTimeDomainData(wave);
  g.drawImage(spec, -1, 0);
  for (let y = 0; y < 210; y++) {
    const f = 30 * Math.pow(16000 / 30, 1 - y / 209),
      b = f / (48000 / 4096),
      i = Math.min(bins.length - 2, b | 0),
      v = bins[i] + (bins[i + 1] - bins[i]) * (b - i),
      c = pal((v + 105) / 80);
    img.data.set([...c, 255], y * 4);
  }
  g.putImageData(img, 1199, 0);
}

go.onclick = () => {
  void audio.resume();
};

if (Q.has('auto')) void audio.resume();
if (Q.has('mode')) ctx.mode = Q.get('mode') as never;

if (Q.has('station')) {
  const n = Number(Q.get('station'));
  const t = setInterval(() => {
    if (audio.host.running) {
      clearInterval(t);
      audio.radio.tune(n);
    }
  }, 100);
}

/** everything the game would tell the audio thread during a full-throttle run through busy traffic */
function record(sec: number) {
  const score: { t: number; m: ToAudio }[] = [],
    keep = [run, ctx.mode, agents.length > 0] as const;
  let now = 0;
  run = 'gears';
  ctx.mode = 'drive';
  T = 0;
  sim.v = 0;
  sim.g = 1;
  P.pos[2] = 0;
  busy(true);
  const d = new Director(ctx, m => score.push({ t: now, m }));
  d.wake();
  for (let i = 0; i < sec * 60; i++) {
    now = i / 60;
    drive(1 / 60);
    flow(1 / 60);
    env.update(0);
    d.update(1 / 60, 1 / 60);
  }
  run = keep[0];
  ctx.mode = keep[1];
  busy(keep[2]);
  return score;
}

/** What the audio thread costs: that run, rendered by the real worklet as fast as it can go, a few times over. Other
 *  programs can only make a second slower, so of every second its fastest run counts. The first ten seconds are left
 *  out: every run starts with cold code, and the compiler takes that long to finish with it. */
async function cost(sec = 32, runs = 6) {
  const score = record(sec),
    best = new Array<number>(sec).fill(Infinity);
  let most = 0,
    power = 0;
  for (let r = 0; r < runs; r++) {
    const oc = new OfflineAudioContext(2, 48000 * sec, 48000);
    await oc.audioWorklet.addModule(workletUrl);
    const node = new AudioWorkletNode(oc, 'six-mixer', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { score },
    });
    node.port.onmessage = e => {
      most = Math.max(most, e.data.voices);
    };
    node.connect(oc.destination);
    let t0 = 0;
    const lap = (k: number) => {
      const t = performance.now();
      if (k) best[k - 1] = Math.min(best[k - 1], t - t0);
      t0 = performance.now();
    };
    for (let k = 0; k < sec; k++)
      void oc.suspend(k).then(() => {
        lap(k);
        return oc.resume();
      });
    const b = await oc.startRendering();
    lap(sec);
    power = 0;
    for (const v of b.getChannelData(0)) power += (v * v) / b.length;
  }
  const warm = best.slice(10);
  return `${(warm.reduce((a, x) => a + x, 0) / warm.length / 10).toFixed(2)} % of one core on average, ${(Math.max(...warm) / 10).toFixed(2)} % in the slowest second, up to ${most} voices, mean level ${(10 * Math.log10(power + 1e-12)).toFixed(1)} dB (${sec} s of full throttle in busy traffic, best of ${runs} runs)`;
}

Object.assign(window, { __record: record, __measure: cost });

const meterBtn = $('button', '', 'Measure the audio thread', mix),
  price = $('div', 'color:#9aa0a8;min-height:20px', '', mix);

const measure = async () => {
  price.textContent = 'measuring ...';
  price.textContent = (window as any).__cost = await cost();
};

meterBtn.onclick = () => void measure();
if (Q.has('traffic')) busy(true);
if (Q.has('cost')) void measure();

let last = performance.now(),
  n = 0;

const loop = () => {
  const t = performance.now(),
    real = Math.min(0.1, (t - last) / 1000),
    dt = ctx.mode === 'pause' || ctx.mode === 'photo' ? 0 : real * ctx.timeScale;
  last = t;
  if (dt > 0) {
    drive(dt);
    flow(dt);
  }
  const w = env.weather;
  w.wetness = S.wet;
  w.snow = S.snow;
  w.rain = S.rain;
  env.wind.speed = S.wind;
  env.hour = S.hour;
  env.doy = S.doy;
  env.update(0);
  for (const [id, l] of loops) l.set({ pos: at() });
  audio.update?.(dt, real);
  draw();
  if (++n % 6 === 0) {
    const m = audio.host.meter;
    let pk = 0,
      e = 0;
    for (const v of wave) {
      pk = Math.max(pk, Math.abs(v));
      e += v * v;
    }
    info.textContent = `${audio.host.running ? 'running' : audio.host.problem || 'click to start'}   ${Math.round(P.rpm)} rpm  ${Math.round(P.speed * 3.6)} km/h  gear ${P.gear}   level ${(10 * Math.log10(e / wave.length + 1e-9)).toFixed(0)} dB  peak ${(20 * Math.log10(pk + 1e-5)).toFixed(0)} dB   voices ${m?.voices ?? 0}  limiter ${(20 * Math.log10(m?.limiter ?? 1)).toFixed(1)} dB`;
    if (run !== 'manual') {
      S.rpm = P.rpm;
      S.speed = P.speed * 3.6;
      S.gear = P.gear;
      S.throttle = P.throttle;
      S.brake = P.brake;
    }
    for (const k in outs) {
      outs[k][1].textContent = String(Math.round(S[k] * 100) / 100);
      if (document.activeElement !== outs[k][0]) outs[k][0].value = String(S[k]);
    }
  }
  if (
    n > 40 &&
    (audio.host.running || !Q.has('auto')) &&
    n > Number(Q.get('frames') ?? 60) &&
    (!Q.has('cost') || (window as any).__cost)
  )
    window.__ready = true;
  requestAnimationFrame(loop);
};

loop();
void markRun;
