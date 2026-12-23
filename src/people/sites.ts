/** Places where people stay: streetcar and bus stops (they board and get off), benches, and the line in front of a food
 *  truck or a hot dog cart. */
import { clamp } from '../core/math';
import { hash01 } from '../core/rng';
import type { Ctx, TrafficAgent, TransitStop } from '../game/api';
import type { Now, Places } from './place';
import { GOTO, STAY, WALK, type Person, type Sim } from './sim';

type Kind = 'stop' | 'bench' | 'line';

export interface Site {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** tile it came with, '' = always there */
  key: string;
  stop: TransitStop | null;
  on: boolean;
  /** how many should be here, and until when that holds */
  want: number;
  until: number;
  next: number;
  folk: Person[];
  ride: TrafficAgent | null;
}

/** Makes a person at a place, or null when the house is full. `show` = may appear in plain sight */
export type Make = (
  x: number,
  y: number,
  z: number,
  yaw: number,
  o: { style?: Person['style']; old?: boolean; empty?: boolean },
) => Person | null;

const NEAR = 165,
  FAR = 195;

/** a point in the frame of a prop or vehicle: right and ahead */
const local = (o: { x: number; z: number; yaw: number }, right: number, ahead: number): [number, number] => {
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  return [o.x + c * right - s * ahead, o.z - s * right - c * ahead];
};

export class Sites {
  readonly list = new Map<number, Site>();
  private serial = 0;
  private clock = 0;

  constructor(
    private ctx: Ctx,
    private sim: Sim,
    private places: () => Places | null,
    private make: Make,
  ) {}

  private add(kind: Kind, x: number, y: number, z: number, yaw: number, key: string, stop: TransitStop | null = null) {
    const id = ++this.serial;
    this.list.set(id, {
      id,
      kind,
      x,
      y,
      z,
      yaw,
      key,
      stop,
      on: false,
      want: 0,
      until: 0,
      next: 0,
      folk: [],
      ride: null,
    });
  }

  city() {
    for (const s of this.ctx.city.stops)
      if (s.kind === 'streetcar' || s.kind === 'bus') this.add('stop', s.pos[0], s.pos[1], s.pos[2], s.yaw, '', s);
  }

  prop(type: string, x: number, y: number, z: number, yaw: number, key: string) {
    if (type === 'bench') this.add('bench', x, y, z, yaw, key);
    else if (type === 'food_truck') {
      const [a, b] = local({ x, z, yaw }, -0.8, 1.95);
      this.add('line', a, y, b, yaw, key);
    } else if (type === 'hotdog_cart') {
      const [a, b] = local({ x, z, yaw }, 0, 1.05);
      this.add('line', a, y, b, yaw, key);
    }
  }

  drop(key: string) {
    for (const s of this.list.values())
      if (s.key === key) {
        for (const p of s.folk) {
          p.site = -1;
          if (p.on && !p.fixed) this.sim.join(p);
        }
        this.list.delete(s.id);
      }
  }

  reset() {
    for (const s of this.list.values()) {
      s.on = false;
      s.folk.length = 0;
      s.ride = null;
    }
  }

  private wanted(s: Site, n: Now, hour: number): number {
    const P = this.places();
    if (!P) return 0;
    const r = hash01(s.id * 77, hour),
      lv = P.level(P.hood(s.x, s.z), n) * P.mood(n),
      day = n.hour > 6 && n.hour < 23,
      dry = n.rain < 0.1 && n.snow < 0.1,
      k = this.ctx.people.density / 0.6;
    if (s.kind === 'stop')
      return Math.round(k * clamp((0.8 + lv * (s.stop!.kind === 'bus' ? 0.14 : 0.34)) * (0.35 + 1.5 * r), 0, 11));
    if (s.kind === 'bench')
      return day && dry && n.temp > 5 && r < k * clamp(0.15 + lv * 0.045 + (n.temp - 10) * 0.02, 0, 0.7)
        ? (r * 1000) % 1 < 0.45
          ? 2
          : 1
        : 0;
    return n.hour > 10.8 && n.hour < 21 && n.rain < 0.4
      ? Math.round(k * clamp((0.5 + lv * 0.3 * (n.hour < 14.5 ? 1.3 : 0.7)) * (0.5 + r), 0, 8))
      : 0;
  }

  /** where number i stands and looks */
  private seat(s: Site, i: number, p: Person) {
    if (s.kind === 'bench') {
      const [x, z] = local(s, i % 2 ? -0.42 : 0.42, 0.02);
      p.gx = x;
      p.gz = z;
      p.gyaw = s.yaw + (i % 2 ? -0.16 : 0.14);
      p.seat = 1;
      p.stance = 'sit';
      return;
    }
    if (s.kind === 'line') {
      const [x, z] = local(s, i * -0.74 - (i ? 0.15 : 0), hash01(p.seed, 4) * 0.22);
      p.gx = x;
      p.gz = z;
      p.gyaw = i ? s.yaw - Math.PI / 2 + (hash01(p.seed, 6) - 0.5) * 0.7 : s.yaw + Math.PI;
      return;
    }
    for (let k = 0; k < 14; k++) {
      const a = (hash01(p.seed, k) - 0.5) * (3 + s.want * 0.8),
        [x, z] = local(s, a, -0.35 - 1.3 * hash01(p.seed, k + 40));
      if (!this.sim.free(x, z, 0.55, p) && k < 13) continue;
      p.gx = x;
      p.gz = z;
      p.gyaw = s.yaw + (hash01(p.seed, 8) - 0.5) * 1.1;
      return;
    }
  }

  private settle(s: Site, p: Person) {
    p.site = s.id;
    p.mode = STAY;
    p.t = 0;
    p.chain = null;
    p.lead = null;
    s.folk.push(p);
    this.seat(s, s.folk.length - 1, p);
  }

  private leave(s: Site, p: Person) {
    const i = s.folk.indexOf(p);
    if (i >= 0) s.folk.splice(i, 1);
    p.site = -1;
    p.seat = 0;
  }

  update(dt: number, n: Now, eye: [number, number, number], hidden: (x: number, z: number) => boolean) {
    this.clock += dt;
    if (this.clock < 0.25) return;
    const step = this.clock,
      time = this.ctx.time;
    this.clock = 0;
    for (const s of this.list.values()) {
      const d = Math.hypot(s.x - eye[0], s.z - eye[2]);
      if (d > FAR) {
        if (s.on) {
          s.on = false;
          s.folk.length = 0;
          s.ride = null;
        }
        continue;
      }
      if (!s.on && d > NEAR) continue;
      const first = !s.on;
      s.on = true;
      for (let i = s.folk.length - 1; i >= 0; i--) if (!s.folk[i].on || s.folk[i].site !== s.id) s.folk.splice(i, 1);
      if (first || time > s.until) {
        s.want = this.wanted(s, n, Math.floor(n.hour * 3));
        s.until = time + 120;
      }
      for (let k = first ? s.want : 1; k > 0 && s.folk.length < s.want && (first || d > 120 || hidden(s.x, s.z)); k--) {
        const p = this.make(s.x, s.y, s.z, s.yaw, {
          empty: s.kind === 'line',
          old: s.kind === 'bench' && hash01(s.id, 3) < 0.4 ? true : undefined,
        });
        if (!p) break;
        this.settle(s, p);
        p.x = p.gx;
        p.z = p.gz;
        p.yaw = p.gyaw;
      }
      if (s.kind === 'line' && s.folk.length && (s.next -= step) < 0) {
        s.next = 12 + 16 * hash01(s.id, Math.floor(time));
        const p = s.folk[0];
        if (p.mode === STAY && time > 20) {
          this.leave(s, p);
          this.sim.join(p);
          s.folk.forEach((q, i) => {
            this.seat(s, i, q);
            if (q.mode === STAY) q.mode = GOTO;
          });
        }
      }
      if (s.kind === 'stop') this.transit(s);
    }
    // now and then somebody walking past joins
    for (let i = 0; i < this.sim.top; i++) {
      const p = this.sim.all[i];
      if (
        !p.on ||
        p.mode !== WALK ||
        p.site >= 0 ||
        p.lead ||
        p.mates ||
        p.cross ||
        p.arms ||
        p.style === 'run' ||
        (p.seed + Math.floor(time * 4)) % 37
      )
        continue;
      for (const s of this.list.values())
        if (
          s.on &&
          !s.ride &&
          s.kind !== 'bench' &&
          s.folk.length < s.want &&
          Math.abs(s.x - p.x) + Math.abs(s.z - p.z) < 14
        ) {
          this.settle(s, p);
          p.mode = GOTO;
          break;
        }
    }
  }

  /** doors open: everybody in, some out; doors shut: whoever was late goes back */
  private transit(s: Site) {
    const stop = s.stop!,
      here = s.ride && s.ride.doors && Math.abs(s.ride.pos[0] - s.x) + Math.abs(s.ride.pos[2] - s.z) < 60;
    if (s.ride && !here) {
      s.ride = null;
      for (const p of s.folk)
        if (p.gone) {
          p.gone = false;
          this.seat(s, 0, p);
          p.mode = GOTO;
        }
    }
    if (s.ride) return;
    const a = this.ctx.traffic.agents.find(
      a =>
        a.doors &&
        (a.kind === 'streetcar') === (stop.kind === 'streetcar') &&
        Math.hypot(a.pos[0] - s.x, a.pos[2] - s.z) < a.half[2] + 9,
    );
    if (!a) return;
    s.ride = a;
    const v = { x: a.pos[0], z: a.pos[2], yaw: a.yaw },
      right = Math.cos(a.yaw) * (s.x - v.x) - Math.sin(a.yaw) * (s.z - v.z) > 0 ? 1 : -1,
      doors = a.kind === 'streetcar' ? [0.82, 0.36, -0.1, -0.56] : [0.78, -0.1],
      at = (k: number, out: number) => local(v, right * (a.half[0] + out), doors[k] * a.half[2]);
    const nearest = (p: Person) => {
      let b = 0,
        bd = 1e9;
      doors.forEach((_, k) => {
        const [x, z] = at(k, 0.3),
          d = Math.hypot(x - p.x, z - p.z);
        if (d < bd) {
          bd = d;
          b = k;
        }
      });
      return b;
    };
    for (const p of s.folk) {
      const [x, z] = at(nearest(p), -0.25);
      p.gx = x + (hash01(p.seed, 2) - 0.5) * 0.5;
      p.gz = z;
      p.mode = GOTO;
      p.t = -0.3 - 2.5 * hash01(p.seed, 1);
      p.gone = true;
      p.hurry = 1.15;
    }
    const off = Math.floor(s.want * 0.7 * hash01(s.id, Math.floor(this.ctx.time)) + 0.6);
    for (let i = 0; i < off; i++) {
      const k = i % doors.length,
        [x, z] = at(k, -0.2),
        p = this.make(x, s.y, z, s.yaw + Math.PI, {});
      if (!p) break;
      p.x = x;
      p.z = z;
      const [gx, gz] = local(s, (hash01(p.seed, 5) - 0.5) * 6, -0.8 - i * 0.2);
      p.gx = gx;
      p.gz = gz;
      p.gyaw = s.yaw + Math.PI;
      p.mode = GOTO;
      p.t = -1.2 * i;
      p.then = q => this.sim.join(q);
    }
  }
}
