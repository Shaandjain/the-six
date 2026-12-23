/** A stage without a browser: builds control frames for the mixer from a simple scripted drive and collects the
 *  sound. */
import './hook.mjs';

const { Mixer, K } = await import('../../src/audio/dsp/mixer.ts'),
  { PARTS, VIEWS, viewOf, dB } = await import('../../src/audio/views.ts'),
  { F, FRAME, WHEEL, OP_SIZE } = await import('../../src/audio/dsp/protocol.ts'),
  { soundIndex, LOUD, SOUNDS, SOUND_IDS } = await import('../../src/audio/catalogue.ts');

export { F, FRAME, K, LOUD, PARTS, SOUNDS, SOUND_IDS, VIEWS, dB, soundIndex };

export const SR = 48000,
  B = 128,
  RATIO = [0, 3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84];

/** Where the ear is in each camera, metres in the frame of the car (right, up, back from the middle of the wheelbase),
 *  and how far it looks down. From src/camera/index.ts. */
const EYES = {
  chase: [0, 1.9, 5.35, 0.1],
  chaseFar: [0, 2.2, 6.9, 0.1],
  hood: [0, 1.16, -0.62, 0],
  cockpit: [-0.36, 1.08, 0.08, 0],
  bumper: [0, 0.48, -2.27, 0],
};

/** `drive(t, s)` changes the state, `ops` and `cmd` go straight through. `s.mix` multiplies single parts of the
 *  camera's row in views.ts; `s.flat` sets them all to 1. */
export class Stage {
  constructor(view = 'chase') {
    this.m = new Mixer();
    /** lowest gain of the limiter, most voices at once, highest peak in front of the limiter */
    this.low = 1;
    this.most = 0;
    this.hot = 0;
    this.h = 1;
    this.ops = [];
    this.s = {
      x: 0,
      z: 0,
      yaw: 0,
      v: 0,
      rpm: 850,
      thr: 0,
      brake: 0,
      gear: 1,
      on: 1,
      redline: 9000,
      flap: -1,
      torque: 0,
      tag: 0,
      wet: 0,
      snow: 0,
      deck: 0,
      wheels: null,
      view,
      ear: null,
      flat: false,
      mix: {},
      master: 1,
      ui: 1,
      door: 20000,
      behind: 1,
      dial: 20000,
      warp: 1,
      rain: 0,
      open: 1,
      hum: 0,
      rt: 0.6,
      damp: 2900,
      wetness: 0.17,
      walls: null,
      draft: 0,
      drs: 0,
      airYaw: 0,
      airV: null,
      cut: 0,
    };
  }

  frame() {
    const s = this.s,
      f = new Float32Array(FRAME),
      put = (o, a) =>
        a.forEach((v, i) => {
          f[o + i] = v;
        }),
      fx = -Math.sin(s.yaw),
      fz = -Math.cos(s.yaw),
      rx = -fz,
      rz = fx,
      at = (r, y, b) => [s.x + rx * r - fx * b, y, s.z + rz * r - fz * b],
      vel = [fx * s.v, 0, fz * s.v],
      V = viewOf(s.view);
    const eye = EYES[s.view],
      ear = eye ? at(eye[0], eye[1], eye[2]) : (s.ear ?? [0, 1.7, 0]),
      d = eye ? [fx, -eye[3], fz] : (s.look ?? [0, 0, -1]),
      dl = Math.hypot(...d),
      F3 = d.map(v => v / dl),
      R3 = [-F3[2] / Math.hypot(F3[0], F3[2]), 0, F3[0] / Math.hypot(F3[0], F3[2])],
      U3 = [R3[1] * F3[2] - R3[2] * F3[1], R3[2] * F3[0] - R3[0] * F3[2], R3[0] * F3[1] - R3[1] * F3[0]];
    for (const k of PARTS) f[F[k]] = (s.flat ? 1 : V[k]) * (s.mix[k] ?? 1);
    for (const k of [
      'master',
      'ui',
      'door',
      'behind',
      'dial',
      'warp',
      'cut',
      'redline',
      'torque',
      'gear',
      'on',
      'flap',
      'v',
      'wet',
      'snow',
      'deck',
      'brake',
      'draft',
      'drs',
      'airYaw',
      'rt',
      'damp',
      'wetness',
      'rain',
      'open',
      'hum',
      'rpm',
    ])
      f[F[k]] = s[k];
    f[F.throttle] = s.thr;
    f[F.inside] = s.view === 'cockpit' ? 1 : 0;
    f[F.airV] = s.airV ?? s.v;
    put(F.ear, ear);
    put(F.earV, eye ? vel : (s.earV ?? [0, 0, 0]));
    put(F.right, R3);
    put(F.up, U3);
    put(F.fwd, F3);
    put(F.tail, at(0, 0.35, 2.28));
    put(F.intakeAt, at(0, 1.05, 1.83));
    put(F.hub, at(0, 0.2, 0));
    put(F.carV, vel);
    put(F.carF, [fx, 0, fz]);
    for (let w = 0; w < 4; w++) {
      const o = F.wheels + w * WHEEL.n,
        q = s.wheels?.[w] ?? {};
      put(o, [q.tag ?? s.tag, q.load ?? 3600, q.s ?? 0, q.vs ?? 0, q.spin ?? 0, 1, q.temp ?? 60]);
    }
    // walls: metres to the facade on the left and on the right, with the echo between the two of them
    const tail = at(0, 0.35, 2.28),
      echo = (k, side, lat, g, hz) => {
        const img = [tail[0] + rx * side * 2 * lat, 0, tail[2] + rz * side * 2 * lat],
          p = Math.hypot(img[0] - ear[0], img[2] - ear[2]);
        put(F.echoes + k * 4, [
          p / 343,
          (g * 6) / Math.max(5, p),
          ((img[0] - ear[0]) * R3[0] + (img[2] - ear[2]) * R3[2]) / p,
          hz / (1 + p / 90),
        ]);
      };
    if (s.walls) {
      const [l, r] = s.walls;
      if (l) echo(0, -1, l, 0.95, 4200);
      if (r) echo(1, 1, r, 0.95, 4200);
      if (l && r) {
        echo(4, -1, 2 * l + r, 0.6, 2600);
        echo(5, 1, 2 * r + l, 0.6, 2600);
      }
    }
    this.m.frame(f);
  }

  start(id, pos = null, o = {}) {
    const h = this.h++;
    const k = soundIndex(id);
    if (k < 0) throw new Error('no sound ' + id);
    const p = [...(o.p ?? SOUNDS[SOUND_IDS[k]].p ?? []), 0, 0, 0, 0].slice(0, 4);
    this.ops.push([
      1,
      h,
      k,
      (o.loop ? 1 : 0) | (pos ? 2 : 0),
      ...(pos ?? [0, 0, 0]),
      ...(o.vel ?? [0, 0, 0]),
      o.gain ?? 1,
      o.rate ?? 1,
      ...p,
      o.occ ?? 0,
      0,
    ]);
    return h;
  }

  set(h, pos, o = {}) {
    const p = [...(o.p ?? []), NaN, NaN, NaN, NaN].slice(0, 4);
    this.ops.push([2, h, 0, 0, ...pos, ...(o.vel ?? [0, 0, 0]), o.gain ?? 1, o.rate ?? 1, ...p, o.occ ?? 0, 0]);
  }

  stop(h) {
    this.ops.push([3, h, ...Array(OP_SIZE - 2).fill(0)]);
  }

  /** run for `sec`, calling drive(t, state, stage) sixty times a second */
  run(sec, drive = () => {}) {
    const N = Math.round((sec * SR) / B),
      L = new Float32Array(N * B),
      R = new Float32Array(N * B);
    let next = 0;
    for (let i = 0; i < N; i++) {
      const t = (i * B) / SR;
      if (t >= next) {
        next += 1 / 60;
        drive(t, this.s, this);
        this.frame();
        if (this.ops.length) {
          this.m.ops(Float32Array.from(this.ops.flat()));
          this.ops = [];
        }
      }
      this.m.process(L.subarray(i * B, i * B + B), R.subarray(i * B, i * B + B), B);
      if (this.m.lim.gain < this.low) this.low = this.m.lim.gain;
      if (i % 40 === 0) {
        const q = this.m.meter();
        this.most = Math.max(this.most, q.voices);
        this.hot = Math.max(this.hot, q.peak);
      }
    }
    return [L, R];
  }
}

/** Full-throttle run through the gears with real ratios, then lift. Returns a drive function and logs rpm for the
 *  analyser. */
export function gears(o = {}) {
  const st = { v: o.v ?? 2, g: o.gear ?? 1, cut: 0, last: 0 },
    log = [];
  const f = (t, s, stage) => {
    const dt = t - st.last;
    st.last = t;
    const thr = typeof o.thr === 'function' ? o.thr(t) : t < (o.lift ?? 1e9) ? 1 : 0,
      r = RATIO[st.g] * 4.27,
      kmh = st.v * 3.6;
    let rpm = (st.v / 0.363) * r * 9.549;
    st.cut -= dt;
    const F0 =
      thr > 0 && st.cut <= 0
        ? thr * Math.min(13800, (390000 * Math.min(1, rpm / 8200)) / Math.max(4, st.v))
        : -500 - (rpm / 9000) * 1900 * (RATIO[st.g] / 1.7);
    st.v = Math.max(
      0.5,
      st.v +
        ((F0 - 0.62 * 1.2 * st.v * st.v - 180) / 1450 - (typeof o.brake === 'function' ? o.brake(t) : 0) * 11) * dt,
    );
    if (rpm > (o.shift ?? 8800) && st.g < 7 && thr > 0.5) {
      stage.m.cmd({ t: 'shift', from: st.g, to: st.g + 1, load: thr });
      st.g++;
      st.cut = 0.05;
    }
    if (thr < 0.1 && rpm < (o.down ?? 4300) && st.g > 1 && st.cut < -0.5) {
      stage.m.cmd({ t: 'shift', from: st.g, to: st.g - 1, load: 0 });
      st.g--;
      st.cut = 0.1;
    }
    rpm = Math.max(870, (st.v / 0.363) * RATIO[st.g] * 4.27 * 9.549);
    s.v = st.v;
    s.z -= st.v * dt;
    s.gear = st.g;
    s.thr = st.cut > 0 && thr > 0.5 ? 0.9 : thr;
    s.torque = st.cut > 0 ? 0 : thr > 0.05 ? thr : -0.3;
    s.rpm = f.rpm = f.rpm === undefined ? rpm : f.rpm + (rpm - f.rpm) * Math.min(1, dt / 0.03);
    s.brake = typeof o.brake === 'function' ? o.brake(t) : 0;
    log.push([t, s.rpm, kmh, st.g]);
    o.more?.(t, s, stage);
  };
  f.log = log;
  return f;
}
