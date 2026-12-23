/** The real game loop, input, physics, player and camera running in Node without a page or a GPU. Import `game` and
 *  drive. const g = await game({ kmh: 60, ground: flat() }); g.run(3, { gas: true, left: true }); g.kmh */
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/utils';

// the sources are written for Vite: imports without extensions, TypeScript that Node alone cannot strip
registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec))
      for (const e of ['.ts', '/index.ts']) {
        const u = new URL(spec + e, ctx.parentURL);
        if (fs.existsSync(fileURLToPath(u))) return { url: u.href, shortCircuit: true };
      }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (/\.json$/.test(url))
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export default ' + fs.readFileSync(fileURLToPath(url), 'utf8'),
      };
    if (!url.startsWith('file:') || !/\.ts$/.test(url)) return next(url, ctx);
    const f = fileURLToPath(url),
      o = transformSync(
        f,
        fs
          .readFileSync(f, 'utf8')
          .replace(/import\.meta\.glob(<[^>]*>)?\([^)]*\)/g, '({})')
          .replace(/import\.meta\.env/g, '({})'),
        { sourcemap: true },
      );
    return {
      format: 'module',
      shortCircuit: true,
      source: `${o.code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(typeof o.map === 'string' ? o.map : JSON.stringify(o.map)).toString('base64')}`,
    };
  },
});

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => null, setItem() {}, removeItem() {} },
});

const src = p => import(new URL('../../../src/' + p, import.meta.url)),
  { stepFrame, FIXED_H } = await src('game/context.ts'),
  { createBus } = await src('game/bus.ts'),
  { DEFAULTS } = await src('game/settings.ts'),
  { createInput } = await src('game/input.ts'),
  { createPhysics, createPlayer } = await src('physics/index.ts'),
  { createCamera } = await src('camera/index.ts');

export const { quat, mat4, v3, wrapPi } = await src('core/math.ts'),
  { SPEC } = await src('physics/spec.ts'),
  { KeyPilot, rounded } = await src('lab/keypilot.ts'),
  { FEEL } = await src('physics/driver.ts'),
  { outline } = await src('physics/shapes.ts');

export const H = FIXED_H,
  DEG = Math.PI / 180;

const CODES = { left: 'KeyA', right: 'KeyD', gas: 'KeyW', stop: 'KeyS', hand: 'Space' };

/** keys: {left,right,gas,stop,hand}. stick: {steer,throttle,brake,handbrake} written straight into the input values, as
 *  an autopilot or a gamepad with perfect hands would. Both together: the stick wins where it has a value. */
export async function game(o = {}) {
  const events = [],
    bus = createBus(),
    emit = bus.emit;
  bus.emit = (k, e) => {
    events.push([k, e]);
    emit.call(bus, k, e);
  };
  const frame = {},
    camera = {
      pos: [0, 2, 8],
      target: [0, 1, 0],
      up: [0, 1, 0],
      fovY: 0.9,
      near: 0.1,
      cut: false,
      get fwd() {
        return v3.norm(v3.sub(this.target, this.pos));
      },
    };
  const ctx = {
    canvas: { width: 1512, height: 982, addEventListener() {} },
    ui: null,
    bus,
    settings: { ...DEFAULTS, shake: 0, ...o.settings },
    mode: 'drive',
    time: 0,
    alpha: 1,
    timeScale: 1,
    slowMo() {},
    travel: async () => {},
    r: {
      render() {
        camera.cut = false;
      },
      camera,
      env: { weather: { wetness: 0, puddles: 0, snow: 0, ...o.weather } },
      frame: {
        set: (k, ...v) => {
          frame[k] = v;
        },
      },
    },
    player: { pos: [...(o.pos ?? [0, 0, 0])], yaw: o.yaw ?? 0 },
    hud: { fade: async () => {} },
    missions: { active: null },
    traffic: { near: () => [], clearAround() {}, agents: [], ...o.traffic },
    city: {
      ground: (x, z) => ({ y: 0, n: [0, 1, 0], tag: 'asphalt', deck: false }),
      nearestLane: () => null,
      nearestRoad: () => null,
      ...o.city,
    },
  };
  const input = (ctx.input = createInput(ctx)),
    phys = (ctx.physics = createPhysics(ctx));
  await phys.init();
  (o.ground ?? flat())(phys, ctx);
  const player = (ctx.player = createPlayer(ctx));
  player.init();
  const cam = (ctx.camera = createCamera(ctx));
  cam.init();
  if (o.view) cam.mode = o.view;
  let probe = null,
    stick = null;
  const st = { acc: 0 },
    hands = {
      name: 'hands',
      fixed() {
        if (stick)
          for (const k of ['steer', 'throttle', 'brake', 'handbrake'])
            if (stick[k] !== undefined || !input.active) input[k] = stick[k] ?? 0;
      },
    },
    mods = [
      input,
      hands,
      phys,
      player,
      {
        name: 'probe',
        fixed(h) {
          probe?.(h);
        },
      },
      cam,
    ];
  if (o.kmh) player.teleport(o.pos ?? [0, 0, 0], o.yaw ?? 0, o.kmh / 3.6);
  const g = {
    ctx,
    input,
    phys,
    player,
    cam,
    car: player.car,
    events,
    frameData: frame,
    mods,
    fps: o.fps ?? 60,
    keys(k = {}) {
      stick = k.stick ?? null;
      for (const n in CODES) k[n] ? input.down.has(CODES[n]) || input.press(CODES[n]) : input.release(CODES[n]);
    },
    /** a tap of any key by its code */
    tap(code) {
      input.press(code);
      input.release(code);
    },
    frame() {
      stepFrame(ctx, mods, st, 1 / this.fps);
    },
    /** seconds of driving. what: keys, or a function (seconds since start, g) called before every frame that returns
     *  keys, { stick } or nothing (= as before). log(g, h) runs after every physics step. */
    run(seconds, what = {}, log = null) {
      const t0 = ctx.time,
        f = typeof what === 'function' ? what : () => what;
      probe = log && (h => log(g, h));
      while (ctx.time - t0 < seconds - 1e-6) {
        const k = f(ctx.time - t0, g);
        if (k) this.keys(k);
        this.frame();
      }
      probe = null;
      return g;
    },
    get t() {
      return ctx.time;
    },
    get kmh() {
      return this.car.forwardSpeed * 3.6;
    },
    get beta() {
      return Math.atan2(this.car.leftSpeed, Math.abs(this.car.forwardSpeed));
    },
    axis(k) {
      const a = this.car.meanAcc,
        R = this.car.R;
      return (a[0] * R[k] + a[1] * R[k + 1] + a[2] * R[k + 2]) / 9.81;
    },
    /** g, + left */
    get lat() {
      return -this.axis(0);
    },
    /** g, + forward */
    get lon() {
      return -this.axis(6);
    },
    get heading() {
      const R = this.car.R;
      return Math.atan2(R[6], R[8]);
    },
    get roll() {
      return Math.asin(this.car.R[1]);
    },
    get pitch() {
      return Math.asin(-this.car.R[7]);
    },
    heard(k) {
      return events.filter(e => e[0] === k).map(e => e[1]);
    },
    /** what a driver sees, for KeyPilot */
    view() {
      const p = player;
      return {
        x: p.pos[0],
        z: p.pos[2],
        yaw: Math.hypot(p.vel[0], p.vel[2]) > 3 ? Math.atan2(-p.vel[0], -p.vel[2]) : p.yaw,
        speed: Math.abs(p.speed),
        steerFor: k => p.steerFor(k),
      };
    },
    /** pixel position of a world point in the present picture */
    see(p) {
      const c = camera,
        m = mat4.mul(mat4.perspective(c.fovY, 1512 / 982, c.near), mat4.lookAt(c.pos, c.target, c.up)),
        w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [
        (((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) * 0.5 + 0.5) * 1512,
        (0.5 - ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) * 0.5) * 982,
      ];
    },
    /** steady pedal for a speed */
    cruise(kmh) {
      const e = kmh - this.kmh;
      this.I = Math.max(0, Math.min(1, (this.I ?? 0.2) + e * 0.0015));
      return { throttle: Math.max(0, Math.min(1, this.I + e * 0.15)), brake: e < -4 ? 0.25 : 0 };
    },
  };
  return g;
}

/** Grid of triangles; `height` may shape it. */
export const flat =
  (o = {}) =>
  phys => {
    const {
        x0 = -400,
        x1 = 400,
        z0 = -3000,
        z1 = 200,
        cell = 40,
        tag = 'asphalt',
        key = 'ground',
        height = () => 0,
      } = o,
      nx = Math.ceil((x1 - x0) / cell),
      nz = Math.ceil((z1 - z0) / cell),
      v = [],
      i = [];
    for (let a = 0; a <= nz; a++)
      for (let b = 0; b <= nx; b++) {
        const x = x0 + ((x1 - x0) * b) / nx,
          z = z0 + ((z1 - z0) * a) / nz;
        v.push(x, height(x, z), z);
      }
    for (let a = 0; a < nz; a++)
      for (let b = 0; b < nx; b++) {
        const p = a * (nx + 1) + b,
          q = p + nx + 1;
        i.push(p, q, p + 1, p + 1, q, q + 1);
      }
    phys.addStatic(key, new Float32Array(v), new Uint32Array(i), tag, 'ground');
  };

/** Box from corner a to corner b. Kerbs are boxes of kind 'ground'. */
export const block =
  (key, a, b, kind = 'building', tag = 'concrete') =>
  phys => {
    const [x0, y0, z0] = a,
      [x1, y1, z1] = b,
      v = [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1],
      i = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
    phys.addStatic(key, new Float32Array(v), new Uint32Array(i), tag, kind);
  };

export const all =
  (...f) =>
  (phys, ctx) => {
    for (const x of f) x(phys, ctx);
  };

/** A street edge as the city builds it, all in one mesh with a surface per triangle: asphalt, a kerb with a 3 cm
 *  chamfer, pavement (tagged cobble) on the right. It runs along -Z; `skew` = metres it moves to the left per metre. */
export const kerbside =
  ({ x = 1.2, h = 0.12, skew = 0, z0 = -400, z1 = 60 } = {}) =>
  phys => {
    const row = [
        [-30, 0],
        [0, 0],
        [0, h - 0.03],
        [0.03, h],
        [0.15, h],
        [8, h],
      ],
      tag = [0, 1, 1, 1, 7],
      v = [],
      i = [],
      t = [],
      n = 24;
    for (let a = 0; a <= n; a++) {
      const z = z1 + ((z0 - z1) * a) / n;
      for (const [dx, y] of row) v.push(x + dx + skew * z, y, z);
    }
    for (let a = 0; a < n; a++)
      for (let b = 0; b + 1 < row.length; b++) {
        const p = a * row.length + b,
          q = p + row.length;
        i.push(p, p + 1, q, p + 1, q + 1, q);
        t.push(tag[b], tag[b]);
      }
    phys.addStatic('street', new Float32Array(v), new Uint32Array(i), new Uint8Array(t), 'ground');
  };
