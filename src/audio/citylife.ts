/** Decides what the city sounds like around the listener: traffic, streetcars, crossings, patios, building sites,
 *  birds, bells, weather. Works from the same data the rest of the game uses (agents, signals, props, map shapes,
 *  clock, season), so what you hear is what is there. */
import type { Vec3 } from '../core/math';
import type { CityTile, Ctx, Events, TrafficAgent } from '../game/api';
import { Rand, clamp, lerp, smooth } from './dsp/util';
import type { Sources } from './sources';

/** real places, from latitude and longitude with the projection of tools/city/proj.py */
const place = (lat: number, lon: number, y: number): Vec3 => {
  const n = (lat - 43.6524) * 111132,
    e = (lon + 79.3816) * 80560,
    g = (16.45 * Math.PI) / 180,
    c = Math.cos(g),
    s = Math.sin(g);
  return [e * c + n * s, y, e * s - n * c];
};

const TOWER = place(43.6524, -79.3816, 78),
  BALLPARK = place(43.6414, -79.3894, 40),
  ARENA = place(43.6435, -79.3791, 12),
  RAIL = [
    place(43.6385, -79.4125, 4),
    place(43.6408, -79.3985, 4),
    place(43.6446, -79.3805, 6),
    place(43.6462, -79.3715, 6),
    place(43.6497, -79.3575, 5),
  ];

/** voice parameter for each vehicle kind: engine type of CarVoice */
const ENGINE: Partial<Record<TrafficAgent['kind'], number>> = {
  sedan: 0,
  hatch: 0,
  suv: 1,
  van: 1,
  taxi: 0,
  police: 1,
  pickup: 2,
};

/** tall enough to be heard going by */
const TALL =
  /^(lamp_|hydro_pole|catenary_pole|signal_(mast|pole)|sign_|flag_pole|gantry|billboard|shelter|statue|crossover|pylon|info_pillar|poster_column)/;

/** what street furniture is made of, first match wins */
const MADE: [RegExp, string][] = [
    [/cone|barrel|bin_res|delineator|_flex|umbrella|toilet|boat/, 'plastic'],
    [/jersey|planter|statue|fountain/, 'wall'],
    [/hydro_pole|bench|wood|table|chair|hoarding|patio|sandwich|fruit/, 'wood'],
    [/bags|hedge|tree_|raccoon|squirrel|pigeon|gull/, 'soft'],
    [/shelter/, 'glass'],
    [/cabinet|box|bin|cart|truck|booth|vent|hydrant|station|pillar|column|pylon|guardrail|construction|plate/, 'metal'],
    [/./, 'pole'],
  ],
  madeOf = (type: string) => MADE.find(q => q[0].test(type))?.[1],
  BARRIER = /barrier|guardrail|fence|hoarding|rolloff/,
  /** their middle can be metres from the blow */
  LONG = /shelter|truck|bikeshare|patio|barrier|guardrail|fence|hoarding|rolloff/;

/** props that make a noise of their own: number = kind in `places` */
const LIVELY: [RegExp, number][] = [
  [/^patio$/, 0],
  [/^fountain$/, 1],
  [/^raccoon$/, 2],
  [/^(hoarding|fence_construction|crane)$/, 3],
  [/^boat$/, 4],
  [/^pigeons$/, 5],
  [/^gull$/, 6],
  [/^food_truck$/, 7],
];

/** A streetcar is thirty metres of sound, not a point: we hear the part of it that is level with us, and that part has
 *  no Doppler shift, like a wall going by. A bus sounds along its rear half, where the engine is (from, to = -1, 0), a
 *  truck along the front half. Returns place and velocity. */
function along(a: TrafficAgent, ear: Vec3, by: Vec3, from: number, to: number): [Vec3, Vec3] {
  const h = a.half[2] - 1.5;
  if (h < 2.5) return [a.pos, a.vel];
  const fx = -Math.sin(a.yaw),
    fz = -Math.cos(a.yaw),
    s = (ear[0] - a.pos[0]) * fx + (ear[2] - a.pos[2]) * fz,
    q = clamp(s, from * h, to * h),
    u = by[0] * fx + by[2] * fz;
  return [[a.pos[0] + fx * q, a.pos[1], a.pos[2] + fz * q], q === s ? [fx * u, 0, fz * u] : a.vel];
}

interface Memo {
  v: number;
  a: number;
  yaw: number;
  curve: number;
  moved: number;
  gong: number;
  stuck: number;
  near: number;
  electric: boolean;
  stopped: number;
  track: number;
  seen: number;
  open: boolean;
}

type Spot = [x: number, y: number, z: number, kind: number];
const CELL = 64;

export class CityLife {
  private r = new Rand(2027);
  private memo = new Map<number, Memo>();
  private tiles = new Map<string, { t: CityTile; tall: Float32Array; spots: Spot[] }>();
  private switches: Vec3[] = [];
  private slow = 0;
  private t = 0;
  private green = new Float32Array(0);
  private water = new Float32Array(0);
  private gw = 0;
  private gh = 0;
  private gx = 0;
  private gz = 0;
  private next: Record<string, number> = {};
  private hour = -1;
  private flash = 0;
  private storms: { at: number; km: number }[] = [];
  private siren: { p: Vec3; v: Vec3; until: number } | null = null;
  private honking = 0;
  private hush = 0;
  private crashes = 0;
  private broke = -1;
  private blink = 0;
  private lit = false;
  private jets: { p: Vec3; until: number }[] = [];
  /** no horns from us before this moment: the traffic module has just blown one itself */
  mute = 0;
  /** 0..1 how loud the far city is, read by the director */
  hum = 0.5;
  /** something is about to pass close by: where, gap in metres, length in seconds; if it moves itself also speed,
   *  velocity and seconds until its front is level with us */
  onPass: (at: Vec3, d: number, len: number, v?: number, vel?: Vec3, lead?: number) => void = () => {};

  constructor(
    private ctx: Ctx,
    private src: Sources,
  ) {
    const { bus } = ctx;
    bus.on('tile', e => this.tile(e.key, e.live, e.tile));
    bus.on('city', () => this.city());
    if (ctx.city.signals.length) this.city();
    bus.on('prop-hit', e => this.prop(e));
    bus.on('collision', e => this.crash(e));
    bus.on('near-miss', e => {
      if (e.other !== 'person' && this.src.now > this.mute && this.r.uni() < (e.oncoming ? 0.5 : 0.3))
        this.src.play('honk', e.pos, { p: [this.r.int(3), 1 + this.r.int(3)] });
    });
  }

  private every(key: string, mean: number, dt: number) {
    const n = (this.next[key] ??= mean * this.r.uni());
    this.next[key] = n - dt;
    if (n > 0) return false;
    this.next[key] = mean * (0.5 + this.r.uni());
    return true;
  }

  // ------------------------------------------------------------------ what is where
  private tile(key: string, live: boolean, t: CityTile) {
    if (!live) {
      this.tiles.delete(key);
      return;
    }
    const tall: number[] = [],
      spots: Spot[] = [];
    let site = 0;
    for (let i = 0; i < t.propTypes.length; i++) {
      const n = t.propTypes[i],
        x = t.props[i * 4],
        y = t.props[i * 4 + 1],
        z = t.props[i * 4 + 2];
      if (TALL.test(n)) tall.push(x, y, z);
      const k = LIVELY.find(q => q[0].test(n))?.[1] ?? -1;
      if (k < 0 || (k === 3 && site++ % 14)) continue;
      spots.push([x, y, z, k]);
    }
    this.tiles.set(key, { t, tall: Float32Array.from(tall), spots });
  }

  /** material of the street furniture nearest to a blow */
  private near(p: Vec3, only?: RegExp): string | undefined {
    let best = 3.5,
      type = '';
    for (const { t } of this.tiles.values()) {
      if (Math.max(Math.abs(p[0] - (t.ix + 0.5) * 256), Math.abs(p[2] - (t.iz + 0.5) * 256)) > 132) continue;
      for (let i = 0; i < t.propTypes.length; i++) {
        const n = t.propTypes[i],
          d = Math.hypot(t.props[i * 4] - p[0], t.props[i * 4 + 2] - p[2]) - (LONG.test(n) ? 1.8 : 0);
        if (d < best && (!only || only.test(n))) {
          best = d;
          type = n;
        }
      }
    }
    return madeOf(type);
  }

  private city() {
    const { city } = this.ctx,
      turns = new Map<string, Vec3>();
    for (const l of city.lanes)
      if (l.kind === 'streetcar' && l.edge < 0 && l.turn !== 'S') {
        const m = Math.floor(l.pts.length / 6) * 3,
          p: Vec3 = [l.pts[m], l.pts[m + 1], l.pts[m + 2]];
        turns.set(`${Math.round(p[0] / 25)},${Math.round(p[2] / 25)}`, p);
      }
    this.switches = [...turns.values()];
    // coarse maps of parks and open water from the minimap shapes
    const { min, max } = city.bounds,
      m = city.map.areas;
    this.gx = min[0];
    this.gz = min[1];
    this.gw = Math.ceil((max[0] - min[0]) / CELL);
    this.gh = Math.ceil((max[1] - min[1]) / CELL);
    this.green = new Float32Array(this.gw * this.gh);
    this.water = new Float32Array(this.gw * this.gh);
    for (let s = 0; s + 1 < m.at.length; s++) {
      const kind = m.kind[s] & 127,
        hole = m.kind[s] & 128;
      if (kind > 1) continue;
      const g = kind ? this.green : this.water,
        a = m.at[s],
        b = m.at[s + 1],
        u = m.unit;
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (let i = a; i < b; i++) {
        const x = m.xz[i * 2] * u,
          z = m.xz[i * 2 + 1] * u;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      for (
        let j = Math.max(0, Math.floor((z0 - this.gz) / CELL));
        j <= Math.min(this.gh - 1, Math.floor((z1 - this.gz) / CELL));
        j++
      )
        for (
          let i = Math.max(0, Math.floor((x0 - this.gx) / CELL));
          i <= Math.min(this.gw - 1, Math.floor((x1 - this.gx) / CELL));
          i++
        ) {
          const x = this.gx + (i + 0.5) * CELL,
            z = this.gz + (j + 0.5) * CELL;
          let c = false;
          for (let p = a, q = b - 1; p < b; q = p++) {
            const px = m.xz[p * 2] * u,
              pz = m.xz[p * 2 + 1] * u,
              qx = m.xz[q * 2] * u,
              qz = m.xz[q * 2 + 1] * u;
            if (pz > z !== qz > z && x < ((qx - px) * (z - pz)) / (qz - pz) + px) c = !c;
          }
          if (c) g[j * this.gw + i] = hole ? 0 : 1;
        }
    }
  }

  /** share of cells within `n` cells that are set, and the direction towards them */
  private around(g: Float32Array, x: number, z: number, n: number): [number, number, number] {
    const i0 = Math.floor((x - this.gx) / CELL),
      j0 = Math.floor((z - this.gz) / CELL);
    let s = 0,
      c = 0,
      dx = 0,
      dz = 0;
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const a = i0 + i,
          b = j0 + j;
        c++;
        if (a < 0 || b < 0 || a >= this.gw || b >= this.gh || !g[b * this.gw + a]) continue;
        const w = 1 / (1 + i * i + j * j);
        s += w;
        dx += i * w;
        dz += j * w;
      }
    const l = Math.hypot(dx, dz) || 1;
    return [clamp(s / 3), dx / l, dz / l];
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number, ear: Vec3, player: { pos: Vec3; fwd: Vec3; speed: number; vel: Vec3 }) {
    if (dt <= 0) dt = 0;
    this.t += dt;
    if (dt > 0 && Math.abs(player.speed) > 11) this.passes(dt, player.pos, player.vel, player.fwd);
    const { r, src } = this,
      env = this.ctx.r.env,
      h = env.hour,
      w = env.weather;
    this.traffic(dt, ear, player);
    this.weather(dt);
    if (this.siren) {
      const s = this.siren;
      for (let k = 0; k < 3; k++) s.p[k] += s.v[k] * dt;
      src.keep('siren', 'siren', s.p, { vel: s.v, gain: 0.8 * smooth(0, 5, s.until - this.t) });
      if (this.t > s.until) this.siren = null;
    }
    if ((this.slow -= dt) > 0) return;
    this.slow = 0.25;
    const day = 1 - env.night,
      warm = smooth(118, 160, env.doy) * (1 - smooth(262, 300, env.doy)),
      leaf = smooth(125, 150, env.doy) * (1 - smooth(290, 318, env.doy)),
      dry = 1 - smooth(0.05, 0.3, w.rain),
      busy = clamp(0.25 + 0.75 * smooth(5.5, 8, h) * (1 - 0.75 * smooth(21, 25, h < 4 ? h + 24 : h))),
      [x, y, z] = ear;
    this.hum = lerp(0.42, 1, busy) * (1 - 0.35 * w.snow);
    this.crossings(ear, h);
    this.places(ear, h, warm, dry, busy, day);
    // ---- nature
    const [green, gx, gz] = this.around(this.green, x, z, 2),
      [lake, lx, lz] = this.around(this.water, x, z, 6),
      near = (a: number, b: number, up: number): Vec3 => {
        const q = r.uni() * 6.283,
          d = r.range(a, b);
        return [x + Math.cos(q) * d, y + up, z + Math.sin(q) * d];
      },
      wind = env.wind.speed * (1 + 0.6 * env.wind.gust);
    if (wind > 1.2)
      for (let k = 0; k < 2; k++)
        src.keep('leaves' + k, 'leaves', [x + (k ? 14 : -13) + gx * 8, y + 6, z + (k ? -9 : 11) + gz * 8], {
          ttl: 0.6,
          gain: 0.35 + 0.9 * green,
          p: [wind, leaf],
        });
    if (lake > 0.04) {
      src.keep(
        'waves',
        'waves',
        [x + lx * lerp(70, 14, clamp(lake * 1.6)), y - 1.5, z + lz * lerp(70, 14, clamp(lake * 1.6))],
        { ttl: 0.6, gain: 0.5 + 0.12 * wind },
      );
      if (day > 0.4 && this.every('gull', lerp(26, 6, clamp(lake * 2)), 0.25))
        src.play('gull', near(18, 90, 14), { vel: [r.next() * 6, 0, r.next() * 6], gain: 0.9 });
    } else if (day > 0.5 && this.every('gull', 90, 0.25)) src.play('gull', near(40, 120, 28), { gain: 0.6 });
    if (env.doy > 186 && env.doy < 252 && h > 9.5 && h < 19.6 && dry > 0.5 && w.overcast < 0.7)
      for (let k = 0; k < 3; k++)
        if (green > 0.12 * k)
          src.keep('cicada' + k, 'cicada', this.hold('cicada' + k, ear, 12, 45, 7), {
            ttl: 0.6,
            gain: 0.35 + 0.65 * clamp(green * 1.5),
          });
    if (env.doy > 200 && env.doy < 285 && env.night > 0.6 && dry > 0.5)
      for (let k = 0; k < 2; k++)
        if (green > 0.1 * k)
          src.keep('cricket' + k, 'cricket', this.hold('cricket' + k, ear, 6, 22, -1), {
            ttl: 0.6,
            gain: 0.3 + 0.9 * green,
            p: [warm],
          });
    const dawn = smooth(4.2, 5.2, h) * (1 - 0.75 * smooth(8, 10, h));
    if (day > 0.12 && day * dry > 0.1 && this.every('bird', lerp(28, 3.5, clamp(dawn * 0.7 + green * 0.5)), 0.25))
      src.play('bird', near(8, 45, 5), { p: [warm > 0.3 && r.uni() < 0.45 + green ? 0 : 1], gain: 0.7 });
    if ((h > 21.5 || h < 5) && Math.abs(player.speed) < 6 && this.every('raccoon', 150, 0.25))
      src.play('raccoon', near(9, 24, -0.8));
    // ---- things far away that carry over the roofs
    if (this.every('honk', lerp(80, 17, busy), 0.25))
      src.play('honk', near(55, 170, 0), { p: [r.uni() < 0.06 ? 3 : r.int(3), 1 + r.int(3)], gain: 0.75 });
    if (!this.siren && this.every('siren', 230, 0.25)) {
      const a = r.uni() * 6.283,
        off = r.range(140, 480),
        v = r.range(13, 20),
        L = r.range(22, 34) * v;
      this.siren = {
        p: [x + Math.cos(a) * L + Math.sin(a) * off, y + 1, z + Math.sin(a) * L - Math.cos(a) * off],
        v: [-Math.cos(a) * v, 0, -Math.sin(a) * v],
        until: this.t + (2 * L) / v,
      };
    }
    const union = Math.hypot(x - RAIL[2][0], z - RAIL[2][2]);
    if (union < 1900 && (h > 5.5 || h < 1) && this.every('train', 130, 0.25)) {
      const i = r.int(RAIL.length - 1),
        u = r.uni(),
        a = RAIL[i],
        b = RAIL[i + 1];
      src.play('train-horn', [lerp(a[0], b[0], u), 5, lerp(a[2], b[2], u)], {
        p: [r.uni() < 0.8 ? 0 : 1],
        vel: [r.next() * 9, 0, 0],
      });
    }
    if (
      Math.hypot(x - BALLPARK[0], z - BALLPARK[2]) < 1100 &&
      env.doy > 88 &&
      env.doy < 273 &&
      (env.doy * 7) % 13 < 7 &&
      h > 18.9 &&
      h < 22.2
    )
      src.keep('ballpark', 'stadium', BALLPARK, { ttl: 0.6, p: [smooth(19, 21.5, h)] });
    if (
      Math.hypot(x - ARENA[0], z - ARENA[2]) < 420 &&
      (env.doy > 278 || env.doy < 110) &&
      (env.doy * 5) % 11 < 5 &&
      h > 18.9 &&
      h < 22
    )
      src.keep('arena', 'stadium', ARENA, { ttl: 0.6, gain: 0.3, p: [0.4] });
    // ---- the clock tower: hours on the big bell, quarters on two smaller ones, but only while the clock of the game
    // is slow enough to leave a minute between them
    const q0 = Math.floor(this.hour * 4),
      q1 = Math.floor(h * 4);
    if (this.hour >= 0 && q1 !== q0 && (q1 - q0 === 1 || q0 - q1 > 90) && Math.hypot(x, z) < 1700) {
      if (q1 % 4 === 0) src.play('bell', TOWER, { p: [0, ((q1 / 4 + 11) % 12) + 1, 3.6] });
      else if (env.timeScale < 0.25 / 60)
        for (const [b, d] of [
          [2, 0],
          [1, 1],
        ])
          this.later(d * 0.9, () => src.play('bell', TOWER, { p: [b, q1 % 4, 1.9], gain: 0.55 }));
    }
    this.hour = h;
  }

  private queue: { at: number; f: () => void }[] = [];

  private later(s: number, f: () => void) {
    this.queue.push({ at: this.t + s, f });
  }

  private fixed = new Map<string, Vec3>();

  /** a random spot that stays put until the listener has left it well behind */
  private hold(key: string, ear: Vec3, a: number, b: number, up: number): Vec3 {
    let p = this.fixed.get(key);
    if (!p || Math.hypot(p[0] - ear[0], p[2] - ear[2]) > b * 1.5) {
      const q = this.r.uni() * 6.283,
        d = this.r.range(a, b);
      p = [ear[0] + Math.cos(q) * d, ear[1] + up, ear[2] + Math.sin(q) * d];
      this.fixed.set(key, p);
    }
    return p;
  }

  private traffic(dt: number, ear: Vec3, player: { pos: Vec3; fwd: Vec3; speed: number; vel: Vec3 }) {
    const { ctx, src, r } = this,
      wet = ctx.r.env.weather.wetness,
      list: [number, TrafficAgent][] = [];
    for (const a of ctx.traffic.agents) {
      const d = Math.hypot(a.pos[0] - ear[0], a.pos[1] - ear[1], a.pos[2] - ear[2]);
      if (d < (a.kind === 'streetcar' ? 170 : a.kind === 'bus' || a.kind === 'truck' ? 125 : 90)) list.push([d, a]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, a] of list.slice(0, 26)) {
      const v = Math.hypot(a.vel[0], a.vel[2]);
      let m = this.memo.get(a.id);
      if (!m)
        this.memo.set(
          a.id,
          (m = {
            v,
            a: 0,
            yaw: a.yaw,
            curve: 0,
            moved: v > 0.3 ? 1 : 0,
            gong: 0,
            stuck: 0,
            near: 0,
            electric: (Math.imul(a.id + 7, 2654435761) >>> 8) % 100 < 14,
            stopped: 0,
            track: 0,
            seen: 0,
            open: !!a.doors,
          }),
        );
      m.seen = this.t;
      const id = 'v' + a.id;
      if (dt > 0) {
        const acc = (v - m.v) / dt;
        m.v = v;
        m.a += (clamp(acc / 2.2, -1, 1) - m.a) * Math.min(1, dt * 5);
        let dy = a.yaw - m.yaw;
        dy -= Math.round(dy / 6.2832) * 6.2832;
        m.yaw = a.yaw;
        if (v > 0.8) m.curve += (clamp(Math.abs(dy) / dt / v) - m.curve) * Math.min(1, dt * 3);
        else m.curve *= 0.95;
        if (v > 0.5) {
          m.moved = 1;
          m.stopped = 0;
        } else m.stopped += dt;
      }
      if (a.kind === 'cyclist' || a.kind === 'courier') {
        if (d < 14 && v > 2 && (m.gong -= dt) <= 0) {
          m.gong = r.range(8, 40);
          if (r.uni() < 0.3) src.play('bike-bell', a.pos);
        }
        if (a.kind === 'courier' && d < 25) src.keep(id, 'car', a.pos, { vel: a.vel, gain: 0.5, p: [v, m.a, 3, wet] });
        continue;
      }
      // about to be alongside: the rush of air between two bodies
      const px = a.pos[0] - player.pos[0],
        pz = a.pos[2] - player.pos[2],
        wx = a.vel[0] - player.vel[0],
        wz = a.vel[2] - player.vel[2],
        w2 = wx * wx + wz * wz;
      if (w2 > 121 && d < 40) {
        const u = -(px * wx + pz * wz) / w2,
          gap = Math.hypot(px + wx * u, pz + wz * u) - a.half[0] - 0.95,
          w = Math.sqrt(w2),
          front = u - a.half[2] / w;
        if (front > 0 && front < clamp((1.8 * Math.max(0.4, gap)) / w, 0.08, 0.35) && gap < 4 && this.t > m.near) {
          m.near = this.t + 1.5;
          this.onPass(along(a, ear, player.vel, -1, 1)[0], Math.max(0.4, gap), (2 * a.half[2]) / w, w, a.vel, front);
        }
      }
      // parked cars that never moved stay silent; everyone else idles at the lights
      if (!m.moved || (m.stopped > 90 && a.kind !== 'streetcar')) continue;
      const shuts = m.open && !a.doors,
        opens = !m.open && !!a.doors;
      m.open = !!a.doors;
      if (a.kind === 'streetcar') {
        const [at, vel] = along(a, ear, player.vel, -1, 1);
        if (shuts) src.play('horn-chime', at, { gain: 0.2 });
        src.keep(id, 'streetcar', at, { vel, p: [v, m.a, smooth(1 / 55, 1 / 16, m.curve), 0] });
        if (dt > 0 && v > 1) {
          m.track -= dt;
          if (m.track <= 0)
            for (const q of this.switches)
              if (Math.abs(q[0] - a.pos[0]) < 15 && Math.abs(q[2] - a.pos[2]) < 15) {
                m.track = 14;
                src.poke(id, 3, 1);
                break;
              }
        }
        // the gong: pulling away from a stop now and then, always when somebody is standing on the rails in front
        m.gong -= dt;
        const fx = -Math.sin(a.yaw),
          fz = -Math.cos(a.yaw),
          dx = player.pos[0] - a.pos[0],
          dz = player.pos[2] - a.pos[2],
          ahead = dx * fx + dz * fz,
          side = Math.abs(dx * fz - dz * fx),
          block = ahead > 4 && ahead < 38 && side < 1.9 && Math.abs(player.speed) < Math.max(2, v - 1.5);
        if (m.gong <= 0 && (block || (v > 0.4 && v < 1.4 && m.a > 0.25 && r.uni() < 0.35))) {
          m.gong = block ? 2.6 : 20;
          src.play('gong', [a.pos[0] + fx * a.half[2], a.pos[1] + 0.4, a.pos[2] + fz * a.half[2]], {
            p: [block ? 3 : 2],
          });
        } else if (m.gong <= 0 && v > 0.4 && v < 1.4) m.gong = 6;
      } else if (a.kind === 'bus' || a.kind === 'truck') {
        const [at, vel] = a.kind === 'bus' ? along(a, ear, player.vel, -1, 0) : along(a, ear, player.vel, 0, 1);
        src.keep(id, a.kind, at, { vel, p: [v, m.a, a.kind === 'truck' ? 1 : 0, 0] });
        if (a.kind === 'bus' && (opens || shuts || (a.doors === undefined && m.stopped > 1.6 && m.stopped - dt <= 1.6)))
          src.poke(id, 3, 1);
      } else src.keep(id, 'car', a.pos, { vel: a.vel, p: [v, m.a, m.electric ? 3 : (ENGINE[a.kind] ?? 0), wet] });
      // somebody stands in the way of this driver: patience, a tap, then the long one
      if (dt > 0 && a.kind !== 'police') {
        const fx = -Math.sin(a.yaw),
          fz = -Math.cos(a.yaw),
          dx = player.pos[0] - a.pos[0],
          dz = player.pos[2] - a.pos[2],
          ahead = dx * fx + dz * fz - a.half[2],
          side = Math.abs(dx * fz - dz * fx);
        m.stuck = v < 0.6 && ahead > 0 && ahead < 9 && side < 1.7 && Math.abs(player.speed) < 0.6 ? m.stuck + dt : 0;
        if (m.stuck > 6 && this.honking < this.t && src.now > this.mute) {
          this.honking = this.t + r.range(3.5, 9);
          src.play('honk', a.pos, { p: [a.kind === 'truck' ? 3 : a.id % 3, m.stuck > 14 ? 3 : 1 + r.int(2)] });
        }
      }
    }
    if (this.memo.size > 300) for (const [k, m] of this.memo) if (this.t - m.seen > 20) this.memo.delete(k);
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].at <= this.t) this.queue.splice(i, 1)[0].f();
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      if (this.t > j.until) this.jets.splice(i, 1);
      else src.keep('jet' + i, 'hydrant', j.p);
    }
  }

  /** cuckoo for people walking north and south, chirp for east and west; only on some cycles, since somebody has to
   *  press the button */
  private crossings(ear: Vec3, h: number) {
    const { city } = this.ctx;
    for (const s of city.signals) {
      const d = Math.hypot(s.pos[0] - ear[0], s.pos[2] - ear[2]);
      if (d > 72) continue;
      s.groups.forEach((g, i) => {
        if (g.kind !== 'walk') return;
        const ns = Math.abs(Math.cos(g.yaw)) > 0.7,
          on = city.signalState(s.id, i) === 2,
          pressed = (Math.imul(s.id * 31 + i, 2654435761) + Math.floor(this.t / Math.max(20, s.cycle)) * 40503) >>> 0,
          asked = (pressed >>> 7) % 100 < (h > 7 && h < 22 ? 42 : 10),
          off = ns ? 9 : 0,
          p: Vec3 = [
            s.pos[0] + (ns ? off : ear[0] > s.pos[0] ? 9 : -9),
            s.pos[1] + 2.4,
            s.pos[2] + (ns ? (ear[2] > s.pos[2] ? 9 : -9) : 9),
          ];
        if (on && asked) this.src.keep(`aps${s.id}.${i}`, 'aps', p, { ttl: 0.5, p: [ns ? 0 : 1] });
        else if (d < 22 && !this.src.has(`aps${s.id}.${i}`))
          this.src.keep(`loc${s.id}`, 'aps', p, { ttl: 0.6, gain: 0.3, p: [2] });
      });
    }
  }

  private places(ear: Vec3, h: number, warm: number, dry: number, busy: number, day: number) {
    const { src, ctx } = this,
      open = (h > 11.2 || h < 1.5) && dry > 0.5 && (warm > 0.2 || h < 21),
      work = h > 7 && h < 18.5,
      { wind } = ctx.r.env,
      breeze = wind.speed * (1 + 0.6 * wind.gust),
      masts: Vec3[] = [],
      sites: [number, string, Vec3][] = [];
    let patios = 0;
    const build = (key: string, [x, y, z]: Vec3, gain: number) => {
      src.keep(key, 'site', [x, y, z], { ttl: 0.6, gain, p: [busy] });
      if (Math.floor(this.t / 47 + x) % 3 === 0 && (this.t + x) % 47 < 13)
        src.keep(key + 'b', 'beeper', [x + 6, y - 0.2, z + 4], { ttl: 0.6, gain });
    };
    for (const t of this.tiles.values())
      for (const [x, y, z, k] of t.spots) {
        const d = Math.hypot(x - ear[0], z - ear[2]);
        if (d > (k === 3 ? 240 : 85)) continue;
        const key = `s${Math.round(x * 2)}.${Math.round(z * 2)}`,
          at: Vec3 = [x, y + 1.2, z],
          o = { ttl: 0.6 };
        if (k === 0 && open && patios++ < 5)
          src.keep(key, 'patio', at, {
            ...o,
            gain: 0.35 + 0.65 * smooth(11, 13, h) * (0.5 + 0.5 * smooth(16, 20, h)) * (0.4 + 0.6 * warm),
            p: [lerp(0.3, 1, smooth(17, 20.5, h < 4 ? 24 : h))],
          });
        else if (k === 1 && warm > 0.1) src.keep(key, 'fountain', at, o);
        else if (k === 2 && d < 26 && this.every('coon' + key, 45, 0.25)) src.play('raccoon', at);
        else if (k === 3 && work) sites.push([d, key, at]);
        else if (k === 5 && day > 0.4 && d < 20 && this.every('coo' + key, 30, 0.25))
          src.play('bird', at, { p: [1], rate: 0.8 });
        else if (k === 4 && d < 60) masts.push([x, y + 4, z]);
        else if (k === 6 && day > 0.4 && this.every('gull' + key, 16, 0.25)) src.play('gull', at);
        // the generator of a chip truck: a small diesel that never changes its mind
        else if (k === 7 && d < 40 && h > 10 && h < 21)
          src.keep(key, 'truck', at, { ...o, gain: 0.25, rate: 1.7, p: [0, 0, 1, 0] });
      }
    // in the marinas halyards slap against the masts
    if (masts.length && breeze > 2 && this.every('mast', 3.5 / breeze, 0.25))
      src.play('mast', masts[this.r.int(masts.length)], {
        p: [NaN, clamp(breeze / 14, 0.15, 0.8)],
        rate: this.r.range(0.8, 1.25),
      });
    // downtown is never without a building site: when none is near, one works round the corner
    for (const [, key, at] of sites.sort((a, b) => a[0] - b[0]).slice(0, 2)) build(key, at, 1);
    if (work && !sites.length && Math.abs(ear[0]) < 1500 && ear[2] > -1600 && ear[2] < 1300)
      build('site', this.hold('site', ear, 110, 190, 5), 0.8);
    const folk = ctx.people.near(ear, 16);
    if (folk.length > 5) {
      let x = 0,
        y = 0,
        z = 0;
      for (const f of folk) {
        x += f.pos[0];
        y += f.pos[1];
        z += f.pos[2];
      }
      const n = folk.length;
      src.keep('folk', 'crowd', [x / n, y / n + 1.5, z / n], {
        ttl: 0.6,
        gain: 0.25 + 0.5 * clamp(n / 30),
        p: [clamp(n / 30)],
      });
    }
  }

  private weather(dt: number) {
    const { src, r } = this,
      w = this.ctx.r.env.weather,
      p = this.ctx.player;
    if (w.lightning > 0.35 && this.flash <= 0.35) {
      const km = lerp(6, 0.7, clamp(w.lightning)) * r.range(0.8, 1.3);
      this.storms.push({ at: this.t + km * 2.9, km });
    }
    this.flash = w.lightning;
    for (let i = this.storms.length - 1; i >= 0; i--)
      if (this.t > this.storms[i].at) {
        const s = this.storms.splice(i, 1)[0];
        src.play('thunder', null, { p: [s.km], gain: lerp(1.15, 0.5, clamp(s.km / 7)) });
      }
    // relays of the car itself, only inside
    if (p.indicators !== 0 && this.ctx.camera.mode === 'cockpit') {
      this.blink += dt;
      const on = this.blink % 0.72 < 0.36;
      if (on !== this.lit) {
        this.lit = on;
        src.play(on ? 'indicator' : 'indicator-off', null, { gain: 0.8 });
      }
    } else {
      this.blink = 0;
      this.lit = false;
    }
  }

  // ------------------------------------------------------------------ hits
  private prop(e: Events['prop-hit']) {
    const a = clamp(e.speed / 22, 0.12, 1.1);
    this.broke = this.t;
    this.src.play(madeOf(e.type)!, e.pos, { p: [NaN, a], gain: 0.5 + 0.6 * a, rate: 0.92 + 0.16 * this.r.uni() });
    if (/hydrant/.test(e.type)) this.jets.push({ p: [...e.pos], until: this.t + 40 });
    if (/booth|hotdog|patio|pylon/.test(e.type)) this.src.play('glass', e.pos, { p: [NaN, a * 0.7], gain: 0.6 });
  }

  private crash(e: Events['collision']) {
    const P = this.ctx.player,
      v = P.vel,
      n = e.normal,
      vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2],
      slide = Math.hypot(v[0] - vn * n[0], v[2] - vn * n[2]),
      hard = clamp(e.speed / 16);
    if (e.other === 'ground') {
      if (hard > 0.1 && this.t > this.hush) {
        this.hush = this.t + 0.15;
        this.src.play('thud', e.pos, { p: [NaN, hard] });
      }
      return;
    }
    // something light has just been knocked over and has made its own noise: what is left is the blow to our bodywork
    const loose = this.broke === this.t && (e.other === 'prop' || e.other === 'pole'),
      a = loose ? Math.min(hard, e.impulse / (P.mass || 1450) / 5) : hard;
    // long contact at speed is grinding, not a drum roll of little crashes
    if (slide > 2.5) this.src.keep('scrape', 'scrape', e.pos, { ttl: 0.22, p: [slide, clamp(0.35 + e.speed / 6), 0] });
    if (this.t < this.hush && a < this.crashes * 1.4) return;
    if (a < 0.05) return;
    this.hush = this.t + 0.18;
    this.crashes = a;
    const car = e.other === 'car' || e.other === 'streetcar',
      id =
        e.other === 'person'
          ? 'thud'
          : car
            ? 'crash'
            : e.other === 'building'
              ? 'wall'
              : e.other === 'pole'
                ? (this.near(e.pos, /pole|mast|crossover/) ?? 'pole')
                : e.other === 'prop'
                  ? (this.near(e.pos) ?? 'metal')
                  : e.tag === 'metal'
                    ? (this.near(e.pos, BARRIER) ?? 'metal')
                    : 'wall';
    if (!loose) this.src.play(id, e.pos, { p: [NaN, a], gain: 0.45 + 0.75 * a, rate: car ? 0.86 : 1 });
    if (e.other !== 'person') this.src.play('crash', e.pos, { p: [NaN, a], gain: 0.3 + 0.7 * a });
    if (a > 0.45 && (car || a > 0.7)) this.later(0.03, () => this.src.play('glass', e.pos, { p: [NaN, a], gain: 0.6 }));
    if (e.other === 'car' && this.r.uni() < 0.6)
      this.later(this.r.range(0.5, 1.4), () => this.src.play('honk', e.pos, { p: [this.r.int(3), 3] }));
  }

  /** poles, signs and shelters that the car will be level with in 80 ms */
  private passes(dt: number, p: Vec3, vel: Vec3, fwd: Vec3) {
    const ax = p[0] + vel[0] * 0.08,
      az = p[2] + vel[2] * 0.08,
      L = Math.hypot(vel[0], vel[2]) * dt;
    if (L < 0.05 || L > 12) return;
    for (const t of this.tiles.values()) {
      const q = t.tall;
      if (q.length && Math.abs(q[0] - ax) > 420) continue;
      for (let i = 0; i < q.length; i += 3) {
        const x = q[i] - ax,
          z = q[i + 2] - az,
          s = x * fwd[0] + z * fwd[2];
        if (s < 0 || s >= L) continue;
        const side = Math.abs(-x * fwd[2] + z * fwd[0]) - 1;
        if (side < 3.2 && Math.abs(q[i + 1] - p[1]) < 4)
          this.onPass([q[i], q[i + 1] + 1.2, q[i + 2]], Math.max(0.5, side), 0.01);
      }
    }
  }

  reset() {
    this.memo.clear();
    this.src.clear();
    this.siren = null;
    this.fixed.clear();
    this.storms.length = 0;
    this.jets.length = 0;
    this.hour = -1;
  }
}
