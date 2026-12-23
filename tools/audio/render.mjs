/** Everything the game can sound like, rendered to WAV without a browser and checked: loudness, peaks, limiter, voices,
 *  cost.
 *  node tools/audio/render.mjs <group|clip> ... [--out .cache/audio/clips]      groups: engine road air space city hits ui moods
 *  node tools/audio/render.mjs levels                                           measures the constants K in src/audio/dsp/mixer.ts
 *  node tools/audio/render.mjs voices [id ...] [--write]                        loudest 400 ms of every sound at its reference distance against the wanted level
 *  node tools/audio/render.mjs balance [chase|cockpit|...]                      loudness of every part in typical driving situations
 *  Look at the result with .cache/venv/bin/python tools/audio/analyse.py spec|stats|orders ... */
import fs from 'node:fs';
import { K, LOUD, RATIO, SOUNDS, SR, Stage, gears } from './stage.mjs';
import { Loud } from './loud.mjs';
import { writeWav } from './wav.mjs';

const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i < 0 ? d : args.splice(i, 2)[1];
  },
  out = opt('out', '.cache/audio/clips'),
  write = args.includes('--write') && !!args.splice(args.indexOf('--write'), 1),
  L0 = -14.5;

{
  const { renderTalk } = await import('../../src/audio/dsp/babble.ts'),
    { BANK } = await import('../../src/audio/dsp/nature.ts');
  BANK.talk = renderTalk();
}

const rpmAt = (v, g) => (v / 0.363) * RATIO[g] * 4.27 * 9.549,
  mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)),
  db = x => 20 * Math.log10(x + 1e-9);

const ROOMS = {
  shore: [0.5, 2600, 0.035, null],
  side: [0.6, 2900, 0.17, [9, 11]],
  canyon: [1.2, 3400, 0.34, [10, 14]],
  gardiner: [1.1, 3800, 0.5, null],
  underpass: [1.8, 4400, 0.9, [5, 14]],
  garage: [2.4, 4000, 1, [6, 9]],
};

const room = (s, r) => {
  [s.rt, s.damp, s.wetness, s.walls] = ROOMS[r];
};

/** steady running at a speed (m/s), throttle and gear */
const hold = (s, v, thr, g) => {
  s.v = v;
  s.thr = s.torque = thr;
  s.gear = g;
  s.rpm = Math.max(850, rpmAt(v, g));
};

/** one sound from the catalogue: from, to and seconds of a straight line, voice parameters */
const single =
  (id, sec, o = {}) =>
  () => {
    const S = new Stage('fixed');
    S.m.solo = id;
    S.s.hum = 0;
    room(S.s, o.room ?? 'side');
    S.s.walls = null;
    S.s.on = 0;
    S.run(0.6);
    const a = o.from ?? [-7, 1.5, -6],
      b = o.to ?? a,
      T = o.move ?? sec,
      vel = a.map((v, i) => (b[i] - v) / T);
    let h = -1;
    const r = S.run(sec, (t, s, st) => {
      const k = Math.min(1, t / T),
        pos = a.map((v, i) => v + (b[i] - v) * k),
        q = { vel: k < 1 ? vel : [0, 0, 0], ...o, p: typeof o.p === 'function' ? o.p(t) : o.p };
      if (h < 0) h = st.start(id, SOUNDS[id].max === 1 ? null : pos, { loop: o.loop ?? true, ...q });
      else if (o.loop !== false && t < (o.stop ?? sec - 0.4)) st.set(h, pos, q);
      else if (o.loop !== false && h > 0) {
        st.stop(h);
        h = 0;
      }
    });
    return [r, S];
  };

const drive =
  (view, sec, f, solo = '', o = {}) =>
  () => {
    const S = new Stage(view),
      log = [];
    S.m.solo = solo;
    Object.assign(S.s, o);
    const r = S.run(sec, (t, s, st) => {
      f(t, s, st);
      log.push([t, s.rpm]);
    });
    return [r, S, log];
  };

const sweep = (t, s) => {
  s.rpm = 1000 + 8000 * mix(0, 1, (t - 1) / 6);
  s.thr = s.torque = 1;
  s.redline = 9600;
  s.v = 20;
};

const surf = (tag, extra) => (t, s) => {
  hold(s, mix(3, 45, t / 6), 0.05, 5);
  s.tag = tag;
  extra?.(s);
};

/** all wheels slip: s = slip against the slip of peak grip, vs = sliding speed */
const slide = (s, q, v, vs, load = 3600, spin = 0) => {
  s.v = v;
  s.wheels = [0, 1, 2, 3].map(i => ({
    s: i > 1 ? q : q * 0.6,
    vs: i > 1 ? vs : vs * 0.4,
    load,
    spin: i > 1 ? spin : 0,
  }));
};

/** potholes, rails and puddles, two seconds of each, from light to hard */
const knocks = (t, s, S) => {
  hold(s, 15, 0.1, 3);
  if (Math.floor(t * 2) !== Math.floor((t - 1 / 60) * 2))
    S.m.cmd({ t: ['hit', 'clack', 'water'][Math.min(2, Math.floor(t / 2))], a: 0.3 + 0.23 * (Math.floor(t * 2) % 4) });
};

const G = {
  engine: {
    sweep_chase: drive('chase', 8, sweep, 'engine'),
    sweep_cockpit: drive('cockpit', 8, sweep, 'engine'),
    sweep_hood: drive('hood', 8, sweep, 'engine'),
    gears_chase: () => {
      const S = new Stage('chase');
      room(S.s, 'side');
      const f = gears({ lift: 11 }),
        r = S.run(16, f);
      return [r, S, f.log];
    },
    gears_cockpit: () => {
      const S = new Stage('cockpit');
      room(S.s, 'side');
      const f = gears({ lift: 11 }),
        r = S.run(16, f);
      return [r, S, f.log];
    },
    start: drive(
      'chase',
      8,
      (t, s, S) => {
        s.rpm = 850;
        s.on = t < 6 ? 1 : 0;
        if (t === 0) S.m.cmd({ t: 'start', cold: 1 });
      },
      'engine',
    ),
    idle: drive(
      'chase',
      4,
      (t, s) => {
        s.rpm = 850;
      },
      'engine',
    ),
    blips: drive(
      'chase',
      6,
      (t, s) => {
        const k = t % 1.5;
        s.thr = s.torque = k < 0.22 ? 1 : 0;
        s.rpm = 900 + 5600 * (k < 0.25 ? Math.sin((k / 0.25) * 1.57) : Math.exp(-(k - 0.25) * 2.6));
      },
      'engine',
    ),
    limiter: drive(
      'chase',
      4,
      (t, s, S) => {
        s.thr = s.torque = t < 3 ? 1 : 0;
        s.rpm =
          t < 0.8 ? mix(6000, 9000, t / 0.8) : t < 3 ? 8960 + 40 * Math.sin(t * 88) : 9000 * Math.exp(-(t - 3) * 0.5);
        if (t > 0.8 && t < 3 && (t * 9.1) % 1 < 0.15) S.m.cmd({ t: 'limit' });
      },
      'engine',
    ),
    flyby: () => {
      const S = new Stage('fixed');
      room(S.s, 'shore');
      Object.assign(S.s, {
        ear: [9, 1.6, 0],
        look: [-1, 0, 0],
        z: 190,
        v: 55.6,
        thr: 1,
        torque: 1,
        gear: 4,
        rpm: 7600,
      });
      const r = S.run(7, (t, s) => {
        s.z = 190 - 55.6 * t;
      });
      return [r, S];
    },
  },
  road: {
    ...Object.fromEntries(
      [
        ['asphalt', 0],
        ['concrete', 1],
        ['rail', 2],
        ['paint', 3],
        ['grass', 4],
        ['dirt', 5],
        ['gravel', 6],
        ['cobble', 7],
        ['metal', 8],
        ['wood', 10],
        ['snow', 11],
      ].map(([n, k]) => [n, drive('chase', 7, surf(k), 'road')]),
    ),
    slabs: drive(
      'chase',
      7,
      surf(1, s => {
        s.deck = 1;
      }),
      'road',
    ),
    wet: drive(
      'chase',
      7,
      surf(0, s => {
        s.wet = 1;
      }),
      'road',
    ),
    squeal: drive(
      'chase',
      8,
      (t, s) => slide(s, mix(0.4, 3, t / 5), 18, mix(0.3, 9, t / 5), t < 6 ? 3600 : 6500),
      'slip',
    ),
    burnout: drive(
      'chase',
      4,
      (t, s) => {
        slide(s, 6, 1, 14, 5200, 6);
        s.thr = s.torque = 1;
        s.rpm = 6000;
      },
      'slip',
    ),
    brakes: drive(
      'chase',
      16,
      (t, s) => {
        const u = t % 4;
        s.v = mix(9, 0, u / 3.4);
        s.brake = u < 3.6 ? 0.35 : 0;
      },
      'slip',
    ),
    knocks: drive('chase', 6, knocks, 'road'),
    knocks_cabin: drive('cockpit', 6, knocks, 'road'),
  },
  air: {
    wind: drive(
      'chase',
      8,
      (t, s) => {
        s.v = mix(5, 83, t / 7);
      },
      'wind',
    ),
    wind_yaw: drive(
      'cockpit',
      6,
      (t, s) => {
        s.v = 45;
        s.airYaw = 0.35 * Math.sin(t * 1.4);
      },
      'wind',
    ),
    draft: drive(
      'chase',
      8,
      (t, s) => {
        s.v = 33;
        s.draft = mix(0, 1, (t - 2) / 1.5) * mix(1, 0, (t - 6) / 0.8);
      },
      'wind',
    ),
    wing: drive(
      'chase',
      6,
      (t, s) => {
        s.v = 55;
        s.drs = Math.floor(t / 1.5) % 2;
      },
      'wind',
    ),
    poles: drive('chase', 6, (t, s, S) => {
      hold(s, 27.8, 0.2, 5);
      s.z = -27.8 * t;
      const k = Math.floor((27.8 * (t + 0.08)) / 30);
      if (k !== S.k) {
        S.k = k;
        if (k) S.start('whoosh', [3, 2, -30 * k], { p: [27.8, 1.9, 0.01] });
      }
    }),
    parked: drive('chase', 6, (t, s, S) => {
      hold(s, 27.8, 0.2, 5);
      s.z = -27.8 * t;
      const k = Math.floor((27.8 * (t + 0.08)) / 6.5);
      if (k !== S.k) {
        S.k = k;
        if (k) S.start('whoosh', [2.4, 1, -6.5 * k], { p: [27.8, 0.9, 0.16] });
      }
    }),
  },
  space: Object.fromEntries(
    Object.keys(ROOMS).map(k => [
      'room_' + k,
      () => {
        const S = new Stage('chase');
        room(S.s, k);
        S.m.solo = 'exhaust echo';
        const r = S.run(4, (t, s) => {
          const on = t % 2 < 0.35;
          s.v = 14;
          s.thr = s.torque = on ? 1 : 0;
          s.rpm = on ? 6500 : 3000;
          s.mix = { exhaust: on ? 1 : 0, echo: on ? 1 : 0 };
        });
        return [r, S];
      },
    ]),
  ),
  city: {
    car: single('car', 6, { from: [-4, 1, -45], to: [-4, 1, 45], p: [15, 0.2, 1, 0] }),
    car_wet: single('car', 6, { from: [-4, 1, -45], to: [-4, 1, 45], p: [15, 0, 0, 1] }),
    pickup: single('car', 6, { p: t => [Math.max(0, (t - 1.5) * 2.5), t > 1.5 ? 0.9 : 0, 2, 0], from: [-4, 1, -6] }),
    bus: single('bus', 9, {
      p: t => [t < 5 ? Math.max(0, 9 - t * 2.4) : (t - 6.5) * 1.6 > 0 ? (t - 6.5) * 1.6 : 0, t > 6.4 ? 1 : -0.4, 0, 0],
      from: [-5, 1.5, -5],
    }),
    truck: single('truck', 6, { from: [-5, 1.5, -50], to: [-5, 1.5, 50], p: [16, 0.4, 1, 0] }),
    streetcar: single('streetcar', 14, {
      p: t => [
        t < 1.5 ? 0 : t < 9 ? (t - 1.5) * 1.35 : Math.max(0, 10.1 - (t - 9) * 2),
        t < 1.5 ? 0 : t < 9 ? 0.9 : -0.8,
        0,
        Math.abs(t - 5) < 0.01 ? 1 : 0,
      ],
      from: [-5, 1.5, -6],
    }),
    curve: single('streetcar', 7, { p: [4, 0.1, 0.9, 0], from: [-8, 1.5, -5] }),
    gong: single('gong', 3, { loop: false, p: [2] }),
    honks: () => {
      const S = new Stage('fixed');
      S.m.solo = 'honk';
      S.s.on = 0;
      S.run(0.6);
      let k = 0;
      const r = S.run(9, (t, s, st) => {
        if (t > k * 1.5) st.start('honk', [-8, 1.2, -9], { p: [[0, 1, 1, 2, 3, 0][k], [1, 2, 3, 2, 3, 3][k++]] });
      });
      return [r, S];
    },
    horn: single('horn', 3, { stop: 1.4 }),
    horn_arena: single('horn-arena', 3, { stop: 2 }),
    horn_chime: single('horn-chime', 4, { loop: false }),
    bell: single('bike-bell', 2.5, { loop: false }),
    siren: single('siren', 16, { from: [-150, 1, -130], to: [-150, 1, 170] }),
    cuckoo: single('aps', 5, { p: [0] }),
    chirp: single('aps', 5, { p: [1] }),
    locator: single('aps', 3, { p: [2] }),
    beeper: single('beeper', 4),
    site: single('site', 20, { p: [1], from: [-14, 1, -10] }),
    gull: single('gull', 4, { loop: false, from: [-10, 12, -10] }),
    raccoon: single('raccoon', 4, { loop: false }),
    cicada: single('cicada', 12),
    cricket: single('cricket', 5),
    robin: single('bird', 4, { loop: false, p: [0] }),
    sparrow: single('bird', 4, { loop: false, p: [1] }),
    leaves: single('leaves', 8, { p: [6, 1] }),
    bare: single('leaves', 6, { p: [8, 0] }),
    waves: single('waves', 9),
    fountain: single('fountain', 4),
    hydrant: single('hydrant', 4),
    thunder_near: single('thunder', 9, { loop: false, p: [0.8] }),
    thunder_far: single('thunder', 12, { loop: false, p: [5] }),
    train_horn: single('train-horn', 8, { loop: false, from: [-300, 5, -200], p: [0] }),
    ship_horn: single('ship-horn', 5, { loop: false, from: [-80, 6, -60], room: 'shore' }),
    bell_hour: single('bell', 14, { loop: false, from: [-120, 78, -100], p: [0, 3, 3.6] }),
    stadium: single('stadium', 12, { from: [-200, 40, -150], p: [0.8] }),
    patio: single('patio', 8, { p: [0.9] }),
    crowd: single('crowd', 6, { p: [0.9] }),
    shouts: () => {
      const S = new Stage('fixed');
      S.m.solo = 'shout';
      S.s.on = 0;
      S.run(0.6);
      let k = 0;
      const r = S.run(8, (t, s, st) => {
        if (t > k) {
          k++;
          st.start('shout', [-3, 1.6, -3]);
        }
      });
      return [r, S];
    },
    firework: single('firework', 6, { loop: false, from: [-150, 90, -200], p: [1] }),
    rain: drive(
      'fixed',
      6,
      (t, s) => {
        s.on = 0;
        s.rain = mix(0, 1, t / 4);
        s.hum = 0.4;
      },
      'beds',
    ),
    rain_cabin: drive(
      'cockpit',
      6,
      (t, s) => {
        s.on = 0;
        s.rain = mix(0, 1, t / 4);
        s.hum = 0.4;
      },
      'beds',
    ),
    hum: drive(
      'fixed',
      6,
      (t, s) => {
        s.on = 0;
        s.hum = 1;
      },
      'beds',
    ),
  },
  hits: {
    hits: () => {
      const S = new Stage('chase');
      S.s.on = 0;
      S.run(0.6);
      const ids = ['crash', 'wall', 'pole', 'glass', 'plastic', 'wood', 'metal', 'soft', 'splash', 'thud'];
      let k = 0;
      const r = S.run(ids.length * 1.4, (t, s, st) => {
        if (t >= k * 1.4) {
          st.start(ids[k++], [0.5, 0.6, -2], { p: [NaN, 0.8].map((v, i) => (i ? v : SOUNDS[ids[k - 1]].p[0])) });
        }
      });
      return [r, S];
    },
    scrape: single('scrape', 4, { p: [12, 0.8, 0], from: [1, 0.5, -3] }),
    door: single('door', 1.6, { loop: false, from: [-2.5, 1, -3] }),
  },
  ui: {
    ui: () => {
      const S = new Stage('chase');
      S.s.on = 0;
      S.run(0.6);
      const ids = Object.keys(SOUNDS).filter(k => SOUNDS[k].bus === 'ui'),
        at = [];
      let k = 0;
      const r = S.run(ids.length * 1.5 + 2, (t, s, st) => {
        if (k < ids.length && t >= k * 1.5) {
          at.push(`${ids[k]} ${(k * 1.5).toFixed(1)} s`);
          st.start(ids[k++]);
        }
      });
      console.log('   ' + at.join(', '));
      return [r, S];
    },
  },
  moods: {
    slowmo: () => {
      const S = new Stage('chase');
      room(S.s, 'side');
      const r = S.run(5, (t, s) => {
        hold(s, 45, 1, 3);
        const ts =
          t > 1.5 && t < 3.5
            ? 0.35 + 0.65 * Math.exp(-(t - 1.5) * 9)
            : t >= 3.5
              ? 1 - 0.65 * Math.exp(-(t - 3.5) * 9)
              : 1;
        s.warp = ts ** 0.65;
        s.door = 20000 * ts ** 1.7;
      });
      return [r, S];
    },
    rewind: () => {
      const S = new Stage('chase');
      room(S.s, 'side');
      const r = S.run(5, (t, s) => {
        hold(s, 30, 0.6, 3);
        const on = t > 1.5 && t < 3.5;
        s.door = on ? 800 : 20000;
        s.behind = on ? 0.4 : 1;
      });
      return [r, S];
    },
    menu: () => {
      const S = new Stage('chase');
      room(S.s, 'side');
      const r = S.run(5, (t, s) => {
        hold(s, 30, 0.6, 3);
        const on = t > 2;
        s.door = on ? 480 : 20000;
        s.behind = on ? 0.28 : 1;
        s.mix = on ? { exhaust: 0, intake: 0, gears: 0, roll: 0, wind: 0, echo: 0 } : {};
      });
      return [r, S];
    },
  },
};

const REF = {
  exhaust: s => {
    hold(s, 40, 1, 3);
    s.rpm = 8900;
  },
  intake: s => {
    hold(s, 40, 1, 3);
    s.rpm = 7500;
  },
  roll: s => hold(s, 27.78, 0, 5),
  slip: s => slide(s, 2.6, 14, 7, 4000),
  wind: s => {
    s.v = 55.56;
  },
  echo: s => {
    hold(s, 20, 1, 2);
    s.rpm = 8900;
    room(s, 'side');
    s.walls = [10, 10];
  },
};

REF.gears = REF.exhaust;

const measure = (S, set, sec, skip) => {
  set(S.s);
  S.s.redline = 9600;
  const fix = { ...S.s },
    [L, R] = S.run(sec, (t, s) => Object.assign(s, fix)),
    o = Math.floor(skip * SR),
    l = new Loud();
  l.push(L.subarray(o), R.subarray(o));
  return l;
};

if (args[0] === 'levels') {
  for (const p of ['exhaust', 'intake', 'gears', 'roll', 'slip', 'wind', 'echo'])
    console.log(
      p.padEnd(8),
      ['chase', 'cockpit']
        .map((view, i) => {
          const S = new Stage(view);
          S.m.solo = p;
          S.s.flat = true;
          const l = measure(S, REF[p], 2.4, 0.8);
          return `${view} ${l.lufs.toFixed(1)} LUFS, peak ${db(l.peak).toFixed(1)} dB, K = ${(K[p][i] * 10 ** ((L0 - l.lufs) / 20)).toFixed(3)}`;
        })
        .join('    '),
    );
} else if (args[0] === 'voices') {
  const LOOP =
      'car bus truck streetcar siren aps beeper site cicada cricket leaves waves fountain stadium patio crowd horn horn-arena hydrant scrape'.split(
        ' ',
      ),
    P = {
      car: [11, 0.3, 0, 0],
      bus: [6, 0.5, 0, 0],
      truck: [6, 0.5, 1, 0],
      streetcar: [8, 0.6, 0, 0],
      scrape: [12, 0.8, 0],
      whoosh: [27.8, 1.5, 0.02],
    };
  for (const id of Object.keys(SOUNDS)) {
    if (args.length > 1 && !args.includes(id)) continue;
    const d = SOUNDS[id],
      S = new Stage('fixed'),
      loop = LOOP.includes(id),
      sec = ['site', 'cicada', 'stadium', 'siren'].includes(id)
        ? 16
        : loop
          ? 5
          : id === 'bell' || id === 'firework' || id === 'thunder'
            ? 7
            : 3;
    S.m.solo = id;
    S.s.on = 0;
    S.s.x = 900;
    let on = false;
    const [L, R] = S.run(sec + 0.6, (t, s, st) => {
        if (t > 0.6 && !on) {
          on = true;
          st.start(id, d.max === 1 ? null : [0, 1.7, -d.ref], { loop, p: P[id] });
        }
      }),
      l = new Loud();
    l.push(L, R);
    const w = LOUD[id] ?? -26,
      f = 10 ** ((w - l.max) / 20);
    if (write) {
      const file = 'src/audio/catalogue.ts',
        s = fs.readFileSync(file, 'utf8'),
        g = (d.g * f).toPrecision(3),
        key = `(?:'${id}'|(?<![\\w-'])${id}): `,
        t =
          d.v === 'ui' && d.bus === 'ui'
            ? s.replace(new RegExp(`(const UI[^}]*?${key})[\\d.]+`), `$1${+g}`)
            : s.replace(
                new RegExp(
                  `(\\n.*?${key}(?:city\\(\\s*'\\w+',\\s*|hit\\(\\d+, |\\{\\s*v: '\\w+',\\s*p: \\[[^\\]]*\\],\\s*g: ))[\\d.]+`,
                ),
                `$1${+g}`,
              );
      if (t === s) console.log('   not written:', id);
      fs.writeFileSync(file, t);
    }
    console.log(
      id.padEnd(14),
      'loudest',
      l.max.toFixed(1).padStart(6),
      'wanted',
      String(w).padStart(6),
      ' peak before limiter',
      db(S.hot).toFixed(1).padStart(6),
      ' gain',
      d.g.toFixed(3),
      '->',
      (d.g * f).toFixed(3),
      Math.abs(l.max - w) > 1.5 ? '  <--' : '',
    );
  }
} else if (args[0] === 'balance') {
  const view = args[1] ?? 'chase',
    parts = ['exhaust', 'intake', 'gears', 'roll', 'wind', 'echo'],
    SC = {
      idle: [0, 0, 1],
      'cruise 50': [13.9, 0.12, 4],
      'cruise 100': [27.8, 0.2, 6],
      'cruise 160': [44.4, 0.35, 7],
      'full 100': [27.8, 1, 2],
      'full 200': [55.6, 1, 4],
      'full 300': [83.3, 1, 7],
      'lift 100': [27.8, 0, 3],
    };
  console.log(`${view.padEnd(11)}  LUFS  peak limiter ear |` + parts.map(p => p.padStart(9)).join(''));
  for (const [n, [v, thr, g]] of Object.entries(SC)) {
    const go = solo => {
        const S = new Stage(view);
        S.m.solo = solo;
        const l = measure(
          S,
          s => {
            hold(s, v, thr, g);
            room(s, 'side');
          },
          solo ? 1.8 : 4.5,
          solo ? 0.7 : 2.5,
        );
        return [l, S];
      },
      [l, S] = go('');
    console.log(
      n.padEnd(11),
      l.lufs.toFixed(1).padStart(6),
      db(l.peak).toFixed(1).padStart(5),
      S.m.lim.gain.toFixed(2).padStart(6),
      S.m.lift.toFixed(2).padStart(5),
      ' |' + parts.map(p => go(p)[0].lufs.toFixed(1).padStart(9)).join(''),
    );
  }
} else {
  fs.mkdirSync(out, { recursive: true });
  console.log('clip              sec   LUFS  max M  peak  limiter voices  x real time');
  let bad = 0;
  for (const [g, list] of Object.entries(G))
    for (const [n, f] of Object.entries(list)) {
      if (!args.includes('all') && !args.includes(g) && !args.includes(n)) continue;
      const t = performance.now(),
        [[L, R], S, log] = f(),
        ms = performance.now() - t,
        l = new Loud();
      l.push(L, R);
      let nan = 0;
      for (const v of L) if (!(Math.abs(v) < 2)) nan++;
      bad += nan;
      writeWav(`${out}/${n}.wav`, [L, R]);
      if (log) fs.writeFileSync(`${out}/${n}.json`, JSON.stringify(log.map(q => [q[0], q[1]])));
      console.log(
        n.padEnd(15),
        (L.length / SR).toFixed(1).padStart(5),
        l.lufs.toFixed(1).padStart(6),
        l.max.toFixed(1).padStart(6),
        db(l.peak).toFixed(1).padStart(6),
        (S.low ?? 1).toFixed(2).padStart(6),
        String(S.most ?? 0).padStart(6),
        ((L.length / SR / ms) * 1000).toFixed(0).padStart(9),
        nan ? 'BROKEN SAMPLES ' + nan : '',
      );
    }
  if (bad) process.exitCode = 1;
}
