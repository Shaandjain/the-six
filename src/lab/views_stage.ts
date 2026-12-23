/** Stands the engine's camera exactly where a photo was taken (data/views.json) and holds the city still for a picture.
 *  Works on every page that has window.__ctx (the game, lab/city.html, lab/views.html) or window.__lab (lab/town.html),
 *  without any change to that page: it goes in front of Renderer.render, after the game has moved its own camera and
 *  clock. tools/views/compare.mjs imports this file from the dev server. */
import type { Vec3 } from '../core/math';
import type { Ctx, WeatherName } from '../game/api';
import { PRESETS } from '../game/weather';
import type { People } from '../people';
import type { Weather } from '../render/env';
import type { Renderer } from '../render/renderer';

/** One entry of data/views.json. Angles in radians, w and h in pixels of the photo, eye = metres of the lens above the
 *  ground. */
export interface View {
  id: string;
  title: string;
  file: string;
  credit: string;
  licence: string;
  w: number;
  h: number;
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  fovY: number;
  eye: number;
  hour: number;
  doy: number;
  weather: WeatherName;
  wet: number;
  /** corrections to the weather preset, e.g. snow on the ground under a clear sky */
  env?: Partial<Weather>;
  note?: string;
  tags: string[];
  /** label map, see tools/views/masks.py */
  masks?: string;
  taken?: string;
  source?: string;
  /** x, y, w, h: the part of `file` that shows something. Photos straightened by their author have the optical centre
   *  far from the middle, the rest of the frame is black */
  frame?: [number, number, number, number];
  /** false: a driving lane to look from (tools/views/viewpoints.json). `file` was taken nearby and is not the same
   *  picture, the height comes from the game's own road */
  exact?: boolean;
  /** it is on a bridge or an elevated road */
  deck?: boolean;
  /** what must be visible there: name, degrees right of the view direction, height of its top in degrees */
  marks?: [string, number, number?][];
  /** more photos from nearby */
  photos?: string[];
}

export interface Shown {
  /** metres between the photographer's ground and the game's ground under the lens */
  ground: number;
  note: string;
}

/** columns of the camera's rotation that the engine needs: Ry(yaw) Rx(pitch) Rz(roll) */
export function axes({ yaw, pitch, roll }: Pick<View, 'yaw' | 'pitch' | 'roll'>): { fwd: Vec3; up: Vec3 } {
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw),
    sp = Math.sin(pitch),
    cp = Math.cos(pitch),
    sr = Math.sin(roll),
    cr = Math.cos(roll);
  return { fwd: [-sy * cp, sp, -cy * cp], up: [-sr * cy + cr * sp * sy, cr * cp, sr * sy + cr * sp * cy] };
}

export function createStage({ flat = false } = {}) {
  const w = window as unknown as { __ctx?: Ctx; __lab?: { r: Renderer } },
    ctx = w.__ctx ?? null,
    r = (ctx?.r ?? w.__lab?.r)!,
    proto = Object.getPrototypeOf(r) as Renderer,
    draw = proto.render,
    sleep = (ms: number) => new Promise(f => setTimeout(f, ms));
  let view: View | null = null,
    frame = 0;
  proto.render = function (this: Renderer, dt: number) {
    if (view && this === r) {
      const c = r.camera,
        { fwd, up } = axes(view),
        p = view.pos;
      c.pos = [p[0], flat ? view.eye : p[1], p[2]];
      c.target = [c.pos[0] + fwd[0] * 10, c.pos[1] + fwd[1] * 10, c.pos[2] + fwd[2] * 10];
      c.up = up;
      c.fovY = view.fovY;
      const sky = PRESETS[view.weather];
      r.env.hour = view.hour;
      r.env.doy = view.doy;
      r.env.timeScale = 0;
      Object.assign(r.env.weather, sky, { wetness: Math.max(sky.wetness, view.wet) }, view.env);
    }
    draw.call(this, dt);
    frame++;
  };
  /** n frames with everything loaded; gives up after `limit` seconds */
  const settle = async (n: number, limit = 60) => {
    const t0 = performance.now();
    let from = frame;
    while (frame - from < n) {
      await sleep(30);
      if (performance.now() - t0 > limit * 1000) return false;
      if (r.loading || (ctx && !ctx.city.ready)) from = frame;
    }
    return true;
  };
  return {
    get view() {
      return view;
    },
    settle,
    /** Go there. run = seconds the city lives before it is frozen (traffic and people need a moment to spread), 0 =
     *  freeze at once. */
    async show(v: View, { still = 90, run = 0, scale = 0, freeze = true } = {}): Promise<Shown> {
      let ground = 0,
        note = '';
      const x = v.pos[0],
        z = v.pos[2];
      if (scale && ctx) {
        ctx.settings.renderScale = scale;
        ctx.bus.emit('settings', { key: 'renderScale' });
      }
      if (scale) r.resize(innerWidth, innerHeight, scale);
      view = v;
      r.exposure.comp = 0;
      if (ctx) {
        ctx.mode = 'drive';
        ctx.weather.dayRate = 0;
        ctx.weather.set(v.weather, 0.01);
        ctx.weather.setHour(v.hour);
        await ctx.city.prefetch([x, v.pos[1] - v.eye, z]);
        if (v.exact === false)
          view = v = { ...v, pos: [x, ctx.city.ground(x, z, v.deck ? 99 : undefined).y + v.eye, z] };
        // the player's car waits out of sight on the road behind the lens: tiles, people and traffic gather around it
        const { fwd } = axes(v),
          back: Vec3 = [x - fwd[0] * 25, v.pos[1], z - fwd[2] * 25],
          lane = ctx.city.nearestLane(back[0], back[2], back[1], undefined, 60),
          at: Vec3 = lane ? [...lane.pos] : [x, v.pos[1] - v.eye, z];
        at[1] = ctx.city.ground(at[0], at[2], at[1]).y;
        ctx.player.control = 0;
        ctx.player.teleport(at, lane?.yaw ?? v.yaw);
        ctx.bus.emit('teleport', { pos: at, yaw: lane?.yaw ?? v.yaw });
        ground = v.pos[1] - v.eye - ctx.city.ground(x, z, v.pos[1] - v.eye).y;
        if (Math.abs(ground) > 0.4)
          note = `the game's ground is ${Math.abs(ground).toFixed(1)} m too ${ground > 0 ? 'low' : 'high'} under the camera`;
      }
      r.camera.cut = true;
      if (!(await settle(3))) note += `${note ? ', ' : ''}still loading after a minute`;
      if (run) await sleep(run * 1000);
      if (ctx) {
        // nobody takes a picture with a stranger's back or a parked van an arm's length from the lens
        ctx.traffic.clearAround(v.pos, 7);
        const crowd = ctx.people as Partial<People>;
        for (const p of crowd.sim?.all ?? []) if (p.on && Math.hypot(p.x - x, p.z - z) < 5) crowd.remove?.(p);
        if (freeze) ctx.mode = 'photo';
      }
      r.camera.cut = true;
      await settle(still, 30);
      return { ground: +ground.toFixed(2), note };
    },
    async expose(stops: number, still = 45) {
      r.exposure.comp = stops;
      r.camera.cut = true;
      await settle(still, 30);
    },
    /** Stops by which `shot` (jpeg, base64) must be brightened to look like the photo: median over the picture, both
     *  reduced to 160 pixels, clipped pixels left out. */
    async meter(shot: string, photo: string) {
      const W = 160,
        read = async (url: string) => {
          const b = await createImageBitmap(await (await fetch(url)).blob()),
            H = Math.round((W * b.height) / b.width),
            c = new OffscreenCanvas(W, H).getContext('2d')!;
          c.imageSmoothingQuality = 'high';
          c.drawImage(b, 0, 0, W, H);
          return c.getImageData(0, 0, W, H).data;
        };
      const lin = (v: number) => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4),
        A = await read(photo),
        B = await read('data:image/jpeg;base64,' + shot),
        d: number[] = [],
        n = Math.min(A.length, B.length);
      for (let i = 0; i < n; i += 4) {
        const p = Math.max(A[i], A[i + 1], A[i + 2]),
          q = Math.max(B[i], B[i + 1], B[i + 2]);
        if (p > 250 || p < 6 || q > 250) continue;
        const Y = (C: Uint8ClampedArray) => 0.2126 * lin(C[i]) + 0.7152 * lin(C[i + 1]) + 0.0722 * lin(C[i + 2]);
        d.push(Math.log2((Y(A) + 1e-4) / (Y(B) + 1e-4)));
      }
      return d.length > 200 ? d.sort((a, b) => a - b)[d.length >> 1] : 0;
    },
  };
}

export type Stage = ReturnType<typeof createStage>;
