/** How many vehicles there are, which, and where they appear and disappear. Streets are cut into pieces of up to 60 m;
 *  every piece wants so many vehicles per kilometre, by road class, hour and neighbourhood. What the player can see or
 *  will see soon counts first, so 90 vehicles fill the street in view instead of blocks nobody looks at. Nobody appears
 *  or vanishes in sight within 120 m, nor in front of the camera closer than FAR. */
import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import type { CityApi } from '../game/api';
import { weekday } from '../render/hours';
import { BIKE, CAR, RAIL } from './net';
import type { Sight } from './sight';
import type { Sim } from './sim';
import { street } from './streets';
import { DRIVE, END, type Veh } from './veh';

const FAR = 380,
  NEAR = 120,
  HIDDEN = 42,
  REACH = 640,
  CELL = 128,
  LEN = 60,
  BINS = 80;

/** vehicles per kilometre and lane at noon with trafficDensity 0.6: motorway, ramp, primary, secondary, tertiary,
 *  local; nobody in back lanes and yards (docs/research/game-feel.md 13.1) */
const PER_KM = [10, 8, 18, 18, 13, 3.2],
  BIKES = 4.5;

/** share of the noon value by hour of the day */
const MAIN = [
  0.42, 0.32, 0.26, 0.22, 0.22, 0.34, 0.62, 0.95, 1.12, 1.05, 0.95, 0.97, 1, 1, 1.02, 1.08, 1.2, 1.28, 1.2, 1, 0.85,
  0.75, 0.66, 0.54,
];

const MOTORWAY = [
  0.4, 0.35, 0.3, 0.3, 0.4, 0.8, 1.6, 2.2, 2.4, 1.7, 1.2, 1.1, 1.1, 1.2, 1.5, 2.1, 2.5, 2.5, 2.1, 1.4, 1, 0.8, 0.6, 0.5,
];

const curve = (c: number[], h: number) => {
  const i = Math.floor(h) % 24,
    f = h - Math.floor(h);
  return c[i] * (1 - f) + c[(i + 1) % 24] * f;
};

/** offices empty in the evening, bars fill up */
function mood(name: string, h: number, day: number): number {
  const night = h > 19 || h < 3,
    week = day > 0 && day < 6;
  if (/Financial|South Core|Hospital|Queen's Park/.test(name)) return week ? (night ? 0.7 : 1.15) : 0.65;
  if (/Entertainment|King West|Queen West|Ossington|Church/.test(name))
    return night ? (day === 5 || day === 6 ? 1.9 : 1.4) : 1;
  if (/Kensington|Baldwin|Graffiti|Grange/.test(name)) return 0.8;
  if (/Rosedale|Cabbagetown|Annex|Riverdale|Summerhill|Distillery|Wychwood|Hillcrest/.test(name)) return 0.75;
  if (/Port Lands|Lower Don|Ookwemin/.test(name)) return 0.6;
  return 1;
}

type Mix = readonly (readonly [string, number])[];

const CARS: Mix = [
    ['suv', 43],
    ['sedan', 26],
    ['hatch', 7],
    ['pickup', 7.5],
    ['van', 9],
    ['taxi', 2.6],
    ['truck', 3.2],
    ['police', 0.7],
    ['ambulance', 0.35],
    ['garbage', 0.5],
  ],
  MOTOR: Mix = [
    ['suv', 40],
    ['sedan', 28],
    ['hatch', 6],
    ['pickup', 10],
    ['van', 8],
    ['taxi', 1.5],
    ['truck', 6.5],
  ],
  SMALL: Mix = [
    ['suv', 42],
    ['sedan', 28],
    ['hatch', 9],
    ['pickup', 8],
    ['van', 9],
    ['taxi', 1.5],
    ['garbage', 1.2],
  ];

/** one in so many at the kerb of a main street without a bike lane pedals */
const PEDAL = 0.11;

export interface Eye {
  /** the player */
  pos: Vec3;
  vel: Vec3;
  /** the camera */
  cam: Vec3;
  fwd: Vec3;
}

export class Crowd {
  /** most moving vehicles at once, bikes and streetcars not counted */
  cap = 90;
  /** the player's setting, 0.6 is normal */
  density = 0.6;
  /** what the last look around found: wanted number, wanted bikes, reach in metres of felt distance */
  want = 0;
  bikes = 0;
  range = 200;
  private pedal = 0;
  private lane: Int32Array;
  private a: Float32Array;
  private b: Float32Array;
  private x: Float32Array;
  private z: Float32Array;
  private y: Float32Array;
  private cells = new Map<number, number[]>();
  private first: Int32Array;
  private felt: Float32Array;
  private need: Float32Array;
  private have: Uint8Array;
  private list: Int32Array;
  private listN = 0;
  private work: number[] = [];
  private at = 0;
  private pass = 0;
  private bins = new Float64Array(BINS);
  private open: number[] = [];
  private seed = 1;
  private wait = 0;
  private levels = new Float32Array(256);
  private hour = -1;
  /** by lane, see streets.ts */
  private busy: Float32Array;
  private cabs: Float32Array;
  /** 1 = kerb of a main street without a bike lane */
  private shared: Uint8Array;

  constructor(
    readonly sim: Sim,
    readonly city: Pick<CityApi, 'hoods' | 'edges'>,
    readonly sight: Sight,
    readonly now: () => { hour: number; doy: number; bikes: number },
  ) {
    const { net } = sim,
      lane: number[] = [],
      a: number[] = [],
      b: number[] = [];
    this.first = new Int32Array(net.n).fill(-1);
    this.busy = new Float32Array(net.n).fill(1);
    this.cabs = new Float32Array(net.n).fill(1);
    this.shared = new Uint8Array(net.n);
    const cycle = new Set<number>();
    for (let i = 0; i < net.n; i++) if (net.kind[i] === BIKE) cycle.add(net.edge[i]);
    for (let i = 0; i < net.n; i++) {
      if (net.conn[i]) continue;
      const s = street(city.edges[net.edge[i]]?.name),
        c = net.cls[i];
      if (c < 5) this.busy[i] = s.busy;
      this.cabs[i] = s.cabs;
      this.shared[i] = c > 1 && c < 5 && net.right[i] < 0 && net.kind[i] === CAR && !cycle.has(net.edge[i]) ? 1 : 0;
    }
    for (let i = 0; i < net.n; i++) {
      if (
        net.conn[i] ||
        net.kind[i] > BIKE ||
        net.kind[i] === RAIL ||
        net.cls[i] > 7 ||
        (net.kind[i] !== BIKE && !net.live[i])
      )
        continue;
      const n = Math.max(1, Math.round(net.len[i] / LEN));
      this.first[i] = lane.length;
      for (let k = 0; k < n; k++) {
        lane.push(i);
        a.push((net.len[i] * k) / n);
        b.push((net.len[i] * (k + 1)) / n);
      }
    }
    const n = lane.length;
    this.lane = Int32Array.from(lane);
    this.a = Float32Array.from(a);
    this.b = Float32Array.from(b);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.felt = new Float32Array(n).fill(1e9);
    this.need = new Float32Array(n);
    this.have = new Uint8Array(n);
    this.list = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      net.locate(lane[i], (a[i] + b[i]) / 2);
      this.x[i] = net.x;
      this.y[i] = net.y;
      this.z[i] = net.z;
      const c = this.cell(net.x, net.z),
        l = this.cells.get(c);
      l ? l.push(i) : this.cells.set(c, [i]);
    }
  }

  private cell(x: number, z: number) {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  /** piece of a lane at metre s */
  private piece(lane: number, s: number) {
    const f = this.first[lane];
    if (f < 0) return -1;
    let i = f;
    while (i + 1 < this.lane.length && this.lane[i + 1] === lane && this.a[i + 1] <= s) i++;
    return i;
  }

  /** vehicles per metre of lane right now */
  private level(lane: number): number {
    const { net } = this.sim,
      c = net.cls[lane];
    const h = this.hour;
    if (net.kind[lane] === BIKE) return (BIKES / 1000) * this.now().bikes * curve(MAIN, h);
    return (
      (PER_KM[c] / 1000) *
      (c < 2 ? curve(MOTORWAY, h) : c > 4 ? Math.min(1, curve(MAIN, h)) : curve(MAIN, h)) *
      this.levels[net.hood[lane]] *
      this.busy[lane]
    );
  }

  private mood() {
    const n = this.now();
    if (Math.abs(n.hour - this.hour) < 0.05) return;
    this.hour = n.hour;
    this.levels.fill(1);
    const d = weekday(n.doy);
    this.city.hoods.forEach((q, i) => {
      if (i < 255) this.levels[i] = mood(q.name, n.hour, d);
    });
  }

  /** Could the player notice something at this place? With `pad` metres of caution, and then also from where he will be
   *  in a moment. */
  seen(e: Eye, x: number, y: number, z: number, pad = 0): boolean {
    return this.looks(e, 0, x, y, z, pad) || (pad > 0 && this.looks(e, 1.5, x, y, z, pad));
  }

  private looks(e: Eye, t: number, x: number, y: number, z: number, pad: number): boolean {
    const cx = e.cam[0] + e.vel[0] * t,
      cz = e.cam[2] + e.vel[2] * t,
      ex = e.pos[0] + e.vel[0] * t,
      ez = e.pos[2] + e.vel[2] * t,
      dx = x - cx,
      dz = z - cz,
      d = Math.sqrt(dx * dx + dz * dz);
    if (d > FAR + pad) return false;
    const px = x - ex,
      pz = z - ez,
      p = Math.sqrt(px * px + pz * pz);
    if (Math.min(d, p) < HIDDEN + pad) return true;
    const ahead = dx * e.fwd[0] + dz * e.fwd[2] > d * (pad > 0 ? 0.1 : 0.5);
    if (!ahead && Math.min(d, p) > NEAR + pad) return false;
    if (e.cam[1] - y > 25) return true;
    return this.sight.clear(cx, cz, x, z) || (p < NEAR + pad && this.sight.clear(ex, ez, x, z));
  }

  /** either end of any part of the vehicle */
  private shows(e: Eye, v: Veh): boolean {
    const b = v.box;
    for (let o = 0; o < v.mods * 5; o += 5)
      for (let q = -1; q <= 1; q += 2)
        if (
          this.seen(
            e,
            b[o] - Math.sin(b[o + 3]) * b[o + 4] * q,
            b[o + 1],
            b[o + 2] - Math.cos(b[o + 3]) * b[o + 4] * q,
            6,
          )
        )
          return true;
    return false;
  }

  /** Looks at a share of the surrounding pieces per frame. When all are done the reach is set so that the wanted
   *  numbers add up to the cap. */
  private survey(e: Eye, share: number) {
    if (this.at >= this.work.length) {
      // a round is complete: how far do 90 vehicles go?
      if (this.pass) {
        let sum = 0,
          r = 0;
        while (r < BINS && sum < this.cap) sum += this.bins[r++];
        this.range = clamp(r * (REACH / BINS), 150, REACH);
        this.want = Math.min(this.cap, sum);
        this.bikes = this.pedal + 3;
        this.pedal = this.open.length = 0;
        for (let q = 0; q < this.listN; q++) {
          const i = this.list[q];
          if (this.felt[i] < this.range && this.need[i] > 0 && this.have[i] < this.need[i]) this.open.push(i);
        }
      }
      this.pass++;
      this.work.length = 0;
      this.at = 0;
      this.listN = 0;
      this.bins.fill(0);
      this.mood();
      const r = Math.ceil(REACH / CELL),
        cx = Math.floor(e.pos[0] / CELL),
        cz = Math.floor(e.pos[2] / CELL);
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          const c = (cx + i + 4096) * 8192 + cz + j + 4096;
          if (this.cells.has(c)) this.work.push(c);
        }
      this.have.fill(0);
      for (const v of this.sim.vs) {
        if (v.rail || v.mode !== DRIVE) continue;
        const l = v.track.way[v.k],
          p = this.piece(l, v.s - v.track.from[v.k]);
        if (p >= 0) this.have[p]++;
      }
    }
    const speed = Math.hypot(e.vel[0], e.vel[2]),
      k = speed > 3 ? Math.min(150, speed * 5) / speed : 0,
      ax = e.pos[0] + e.vel[0] * k,
      az = e.pos[2] + e.vel[2] * k,
      scale = this.density / 0.6,
      stop = Math.min(this.work.length, this.at + Math.ceil(this.work.length * share)),
      dirX = speed > 3 ? e.vel[0] / speed : e.fwd[0],
      dirZ = speed > 3 ? e.vel[2] / speed : e.fwd[2];
    for (; this.at < stop; this.at++)
      for (const i of this.cells.get(this.work[this.at])!) {
        const dx = this.x[i] - e.pos[0],
          dz = this.z[i] - e.pos[2],
          d = Math.sqrt(dx * dx + dz * dz);
        if (d > REACH) {
          this.felt[i] = 1e9;
          continue;
        }
        const vis =
            d < 60 ||
            this.sight.clear(e.pos[0], e.pos[2], this.x[i], this.z[i]) ||
            (k > 0 && this.sight.clear(ax, az, this.x[i], this.z[i])),
          f = d * (vis ? 1 : 2.4) * (dx * dirX + dz * dirZ < -30 ? 1.45 : 1);
        this.felt[i] = f;
        const l = this.lane[i],
          n = this.level(l) * (this.b[i] - this.a[i]) * scale;
        this.list[this.listN++] = i;
        // the same piece keeps its luck for a while, so that a street has gaps and clusters
        this.need[i] = Math.floor(n + luck(i, this.pass >> 5));
        if (this.sim.net.kind[l] === BIKE) {
          if (f < this.range) this.pedal += n;
        } else if (f < REACH) this.bins[Math.min(BINS - 1, Math.floor((f / REACH) * BINS))] += n;
      }
  }

  private kind(lane: number): string {
    const c = this.sim.net.cls[lane],
      r = this.sim.rand,
      h = this.hour,
      bikes = this.now().bikes,
      food = (h > 11 && h < 14) || h > 17 ? 0.5 : 0.3;
    if (this.sim.net.kind[lane] === BIKE || (this.shared[lane] && r() < PEDAL * Math.max(0.5, bikes)))
      return r() < food / Math.max(0.6, bikes) ? 'courier' : 'cyclist';
    const mix = c < 2 ? MOTOR : c > 4 ? SMALL : CARS,
      night = h < 6 || h > 21;
    let sum = 0;
    const w = (k: string, x: number) =>
      night && (k === 'truck' || k === 'garbage')
        ? x * 0.3
        : k === 'taxi' && c > 1
          ? x * this.cabs[lane] * (night ? 2.2 : 1)
          : x;
    for (const [k, x] of mix) sum += w(k, x);
    let t = r() * sum;
    for (const [k, x] of mix) {
      t -= w(k, x);
      if (t <= 0) return k;
    }
    return 'sedan';
  }

  /** room for a new vehicle at this place? */
  free(x: number, y: number, z: number, r: number, e: Eye) {
    if (Math.hypot(x - e.pos[0], z - e.pos[2]) < r + 4 && Math.abs(y - e.pos[1]) < 3) return false;
    for (const v of this.sim.vs)
      if (Math.abs(v.pos[0] - x) < r + v.L / 2 && Math.abs(v.pos[2] - z) < r + v.L / 2 && Math.abs(v.pos[1] - y) < 3)
        return false;
    return true;
  }

  private place(i: number, e: Eye, any: boolean): Veh | null {
    const { sim } = this,
      { net } = sim,
      l = this.lane[i],
      s = this.a[i] + (0.15 + 0.7 * sim.rand()) * (this.b[i] - this.a[i]);
    if (net.meet[l] === 1 && net.len[l] - s < 40) return null;
    net.locate(l, s);
    const x = net.x,
      y = net.y,
      z = net.z;
    if (
      (!any && (this.seen(e, x, y, z, 14) || this.seen(e, x - net.dx * 7, y, z - net.dz * 7, 14))) ||
      !this.free(x, y, z, any ? 7 : 5, e)
    )
      return null;
    const v = sim.add(this.kind(l), (this.seed = (this.seed * 48271 + 11) % 2147483647), l, s, net.lim[l] * 0.75);
    if (!v) return null;
    // slow enough to stop at the next line, and nobody has to brake for the newcomer
    sim.extend(v, v.s + 50);
    const t = v.track;
    for (let k = 0; k < t.n; k++) {
      const d = t.from[k] + net.stop[t.way[k]] - v.s;
      if (net.stop[t.way[k]] >= 0 && d > 0) {
        v.v = Math.min(v.v, Math.sqrt(3 * Math.max(0, d - 1)));
        break;
      }
    }
    if (!any && !sim.beside.fair(v)) {
      sim.recycle(sim.remove(sim.vs.length - 1));
      return null;
    }
    this.have[i]++;
    this.onNew?.(v, any);
    return v;
  }

  /** somebody new is on the street; at a cut nobody looks yet */
  onNew: ((v: Veh, cut: boolean) => void) | null = null;

  /** once per frame */
  update(dt: number, e: Eye) {
    this.survey(e, 0.12);
    const { sim } = this,
      { vs } = sim;
    let moving = 0,
      pedal = 0;
    for (const v of vs)
      if (v.bike) pedal++;
      else if (!v.rail && !v.kept) moving++;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      const far = this.range * 1.25 + 60;
      for (let i = vs.length - 1; i >= 0; i--) {
        const v = vs[i];
        if (v.kept) continue;
        const dx = v.pos[0] - e.pos[0],
          dz = v.pos[2] - e.pos[2],
          d = Math.sqrt(dx * dx + dz * dz),
          l = v.track.way[v.k],
          p = v.mode === DRIVE ? this.piece(l, v.s - v.track.from[v.k]) : -1,
          f = p >= 0 && this.felt[p] < 1e8 ? this.felt[p] : d * 1.6,
          tired = v.stuck > 45 || v.mode !== DRIVE || (v.why === END && v.auth - v.s < 3),
          extra = moving > this.want + 6 && !v.bike && !v.rail;
        if (
          !(
            d > REACH + 60 ||
            (d > (v.rail ? 420 : 90) && f > far) ||
            (tired && d > 60) ||
            (extra && f > this.range * 0.7)
          ) ||
          this.shows(e, v)
        )
          continue;
        if (!v.rail && !v.bike) moving--;
        this.gone(v, i);
      }
    }
    // one newcomer per frame: the next one has to see it first
    for (let g = 0; g < 3 && this.open.length; g++) {
      const q = Math.floor(sim.rand() * this.open.length),
        i = this.open[q],
        bike = sim.net.kind[this.lane[i]] === BIKE;
      this.open[q] = this.open[this.open.length - 1];
      this.open.pop();
      if (bike ? pedal >= this.bikes : moving >= this.want) continue;
      if (this.place(i, e, false)) break;
    }
  }

  /** pictures and bodies go first */
  onGone: ((v: Veh) => void) | null = null;

  gone(v: Veh, i: number) {
    this.sim.remove(i);
    this.onGone?.(v);
    this.sim.recycle(v);
  }

  clear() {
    for (let i = this.sim.vs.length - 1; i >= 0; i--) if (!this.sim.vs[i].kept) this.gone(this.sim.vs[i], i);
  }

  /** After a cut (start, teleport): fills the streets at once and lets everybody drive for a while, so that queues
   *  stand at the lights and nobody has just appeared. `more` puts streetcars and buses there first. */
  fill(e: Eye, seconds: number, more?: () => void) {
    this.clear();
    this.pass = 0;
    this.work.length = this.at = 0;
    this.hour = -1;
    this.survey(e, 1);
    while (this.at < this.work.length) this.survey(e, 1);
    this.survey(e, 0);
    const { sim } = this,
      end = sim.time,
      order = this.open.slice().sort((p, q) => this.felt[p] - this.felt[q]);
    let n = 0;
    more?.();
    for (const i of order)
      for (let k = 0; k < this.need[i]; k++) {
        const bike = sim.net.kind[this.lane[i]] === BIKE;
        if (!bike && n >= this.want) continue;
        if (this.place(i, e, true) && !bike) n++;
      }
    sim.time = end - seconds;
    while (sim.time < end - 1e-6) {
      const h = Math.min(0.1, end - sim.time);
      sim.time += h;
      sim.step(h);
    }
    this.open.length = 0;
  }
}

const luck = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 4.1414) * 43758.5453;
  return x - Math.floor(x);
};
