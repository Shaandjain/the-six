/** How people move: along the sidewalks, around each other, across the road when the walk sign is on, and out of the
 *  way of any car. Everything is plain numbers on `Person`; nothing here allocates per frame. Who exists and why is
 *  decided in index.ts and sites.ts. */
import { clamp, damp, wrapPi, type Vec3 } from '../core/math';
import { hash01 } from '../core/rng';
import type { Ctx } from '../game/api';
import { spot, timeLeft, type Chain, type Span, type Walks } from './graph';
import { MAXP } from './gpu';
import type { Look, Style } from './looks';

/** walk along a chain, wait at a curb, stay at a place, go straight to a place, keep up with somebody, get out of the
 *  way, moved by somebody else, cross the road where there is no crossing, around a car that stands there */
export const WALK = 0,
  WAIT = 1,
  STAY = 2,
  GOTO = 3,
  FOLLOW = 4,
  FLEE = 5,
  HELD = 6,
  JAY = 7,
  ROUND = 8;

export class Person {
  on = false;
  id = 0;
  seed = 0;
  look!: Look;
  style: Style = 'home';
  temp = 0;
  /** set by missions: never streamed away */
  fixed = false;
  crowd = 0;
  wave = false;
  site = -1;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  v = 0;
  nx = 0;
  nz = 0;
  mode = WALK;
  t = 0;
  /** seconds a mode still lasts */
  left = 0;
  // on the network: chain, direction, metres, lateral place (+ = right), where it comes back to, the crossing under the
  // feet
  chain: Chain | null = null;
  dir: 1 | -1 = 1;
  s = 0;
  at = spot();
  lane = 0;
  keep = 0;
  cross: Span | null = null;
  next: Chain | null = null;
  nextDir: 1 | -1 = 1;
  last = -1;
  before = -1;
  /** where on this chain they mean to cross the road, -1 not here */
  jay = -1;
  ox = 0;
  oz = 0;
  pace = 1.3;
  hurry = 1;
  slow = 1;
  bold = false;
  delay = 0;
  think = 0;
  /** sidestep while somebody is too close, m/s */
  px = 0;
  pz = 0;
  lead: Person | null = null;
  leadId = 0;
  side = 0;
  mates = 0;
  gx = 0;
  gz = 0;
  gyaw = 0;
  seat = 0;
  gone = false; /* leaves the world on arrival */
  then: ((p: Person) => void) | null = null;
  // getting clear: velocity, what was going on before, seconds until the next scare; closest approach of the player's
  // car
  fx = 0;
  fz = 0;
  dive = false;
  flip = 0;
  back = WALK;
  calm = 0;
  gap = 9;
  noted = false;
  /** around a standing car: corners still ahead (x, z), what was going on before, seconds pressed against it */
  way: number[] = [];
  was = WALK;
  touch = 0;
  // body language: the clip while standing, one-shot clip, weight of standing over walking, arms, head
  stance = 'idle';
  act = '';
  /** arm pose that overrides what the look carries: 'o_push', 'o_leash' */
  arms = '';
  /** with a pushchair in front */
  push = false;
  open = false;
  umbrellaIn = 0;
  lookX = 0;
  lookY = 0;
  wantX = 0;
  wantY = 0;
  glance = 0;
}

/** Something that must not touch anybody: the player's car, traffic */
interface Body {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  yaw: number;
  w: number;
  l: number;
  turn: number;
  mine: boolean;
}

const CELL = 2.5,
  HASH = 1024,
  cell = (x: number, z: number) =>
    (Math.imul(Math.floor(x / CELL), 73856093) ^ Math.imul(Math.floor(z / CELL), 19349663)) & (HASH - 1);

const dog = (p: Person) => p.look.body === 2;

export class Sim {
  readonly all: Person[] = Array.from({ length: MAXP }, () => new Person());
  /** one past the last person in use */
  top = 0;
  walks: Walks | null = null;
  private head = new Int16Array(HASH).fill(-1);
  private link = new Int16Array(MAXP);
  /** things on the sidewalk: x, z, radius by 4 m cell */
  private things = new Map<number, number[]>();
  private S = spot();
  private T = spot();
  /** somebody had to jump; somebody was passed closely */
  onDodge: (p: Person) => void = () => {};
  onPass: (p: Person, gap: number, speed: number, side: -1 | 1) => void = () => {};
  /** choice of a street: how attractive a chain is */
  pull: (c: Chain) => number = () => 1;
  /** share of the people on a chain who cross it wherever they like */
  loose: (c: Chain) => number = () => 0;
  constructor(private ctx: Ctx) {}

  // ---------------------------------------------------------------- the neighbourhood of a person
  private key(x: number, z: number) {
    return (Math.floor(x / 4) + 8192) * 16384 + Math.floor(z / 4) + 8192;
  }

  addThing(x: number, z: number, r: number) {
    const k = this.key(x, z),
      l = this.things.get(k);
    if (l) l.push(x, z, r);
    else this.things.set(k, [x, z, r]);
  }

  dropThings(x0: number, z0: number, size: number) {
    for (let x = x0 + 2; x < x0 + size; x += 4)
      for (let z = z0 + 2; z < z0 + size; z += 4) this.things.delete(this.key(x, z));
  }

  /** set after putting somebody somewhere: the next look around sees them */
  stale = false;

  private hash() {
    this.stale = false;
    this.head.fill(-1);
    for (let i = 0; i < this.top; i++) {
      const p = this.all[i];
      if (!p.on) continue;
      const c = cell(p.x, p.z);
      this.link[i] = this.head[c];
      this.head[c] = i;
    }
  }

  /** is a place free of other people and things? */
  free(x: number, z: number, r: number, not: Person | null = null): boolean {
    if (this.stale) this.hash();
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = this.head[cell(x + i * CELL, z + j * CELL)]; k >= 0; k = this.link[k]) {
          const q = this.all[k];
          if (q !== not && q.on) {
            const w = q.mode === WAIT || q.mode === GOTO,
              dx = (w ? q.gx : q.x) - x,
              dz = (w ? q.gz : q.z) - z;
            if (dx * dx + dz * dz < r * r) return false;
          }
        }
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = this.things.get(this.key(x + i * 4, z + j * 4));
        if (l)
          for (let k = 0; k < l.length; k += 3) if (Math.hypot(l[k] - x, l[k + 1] - z) < l[k + 2] + 0.25) return false;
      }
    return true;
  }

  /** Look ahead: who or what is on a collision course? Moves the lane, or slows down where there is no room. */
  private avoid(p: Person) {
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw),
      rx = -fz,
      rz = fx,
      v = Math.max(p.v, 0.4);
    let soon = 2.8,
      shift = 0,
      ahead = 9,
      meet = false,
      px = 0,
      pz = 0;
    const see = (dx: number, dz: number, vf: number, vr: number, r: number, walks: boolean) => {
      const a = dx * fx + dz * fz - (p.push ? 1 : 0);
      if (a < -0.2 || a > 6) return;
      const c = v - vf;
      if (c < 0.12) return;
      const t = Math.max(0, a - r) / c;
      if (t > soon) return;
      const m = dx * rx + dz * rz + vr * t,
        w = r + 0.3;
      if (Math.abs(m) > w) return;
      soon = t;
      ahead = a - r;
      meet = walks && vf < -0.3;
      const right = meet && Math.abs(m) < 0.22 ? true : m <= 0;
      shift = right ? w - -m : -(w - m);
    };
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (let k = this.head[cell(p.x + i * CELL, p.z + j * CELL)]; k >= 0; k = this.link[k]) {
          const q = this.all[k];
          if (q === p || !q.on) continue;
          const dx = q.x - p.x,
            dz = q.z - p.z,
            d = Math.sqrt(dx * dx + dz * dz);
          if (d > 6) continue;
          if (d < 0.52 && q.look.body < 2) {
            const f = ((0.52 - d) * 2.4) / (d + 0.02);
            px -= dx * f;
            pz -= dz * f;
          }
          if (q.lead === p || p.lead === q || (p.lead && q.lead === p.lead)) continue;
          const ux = -Math.sin(q.yaw),
            uz = -Math.cos(q.yaw),
            vf = (ux * fx + uz * fz) * q.v,
            vr = (ux * rx + uz * rz) * q.v;
          see(dx, dz, vf, vr, 0.27, true);
          if (q.push) see(dx + ux * 0.9, dz + uz * 0.9, vf, vr, 0.42, true);
        }
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = this.things.get(this.key(p.x + fx * 2.5 + i * 4, p.z + fz * 2.5 + j * 4));
        if (l) for (let k = 0; k < l.length; k += 3) see(l[k] - p.x, l[k + 1] - p.z, 0, 0, l[k + 2], false);
      }
    const P = this.ctx.player,
      cx = P.pos[0] - p.x,
      cz = P.pos[2] - p.z;
    if (Math.abs(P.speed) < 2 && Math.abs(cx) + Math.abs(cz) < 10)
      // a car that stands on their way
      for (let k = -1.4; k < 2; k += 1.4) see(cx - Math.sin(P.yaw) * k, cz - Math.cos(P.yaw) * k, 0, 0, 1.1, false);
    p.px = px;
    p.pz = pz;
    if (shift === 0) {
      p.lane += clamp(p.keep - p.lane, -0.09, 0.09);
      p.slow = Math.min(1, p.slow + 0.2);
      return;
    }
    const room = Math.max(0, p.at.half - 0.15) + 0.35,
      want = clamp(p.lane + clamp(shift, -0.35, 0.35), -room, room),
      got = Math.abs(want - p.lane);
    p.lane = want;
    p.slow = got < 0.02 && soon < 1.4 && !meet ? clamp((ahead - 0.45) / 1.3, 0.15, 1) : Math.max(p.slow, 0.8);
  }

  // ---------------------------------------------------------------- the network
  /** which way at a junction: straight on is likely, turning back is not, lively streets pull */
  private turn(p: Person) {
    const W = this.walks!,
      c = p.chain!,
      node = p.dir > 0 ? c.b : c.a,
      l = W.ends.get(node);
    p.next = c;
    p.nextDir = p.dir > 0 ? -1 : 1;
    if (!l) return;
    this.T.k = p.at.k;
    W.at(c, p.dir > 0 ? Math.max(0, c.len - 5) : Math.min(c.len, 5), this.T);
    const fx = this.T.x,
      fz = this.T.z;
    W.at(c, p.dir > 0 ? c.len : 0, this.T);
    const ix = this.T.x - fx,
      iz = this.T.z - fz,
      il = Math.hypot(ix, iz) || 1;
    let sum = 0;
    const u = hash01(p.seed, (p.last = p.last + 1) * 31 + node);
    for (let pass = 0, x = 0; pass < 2; pass++)
      for (const e of l) {
        const q = W.chains[e >> 1];
        if (q === c || (q.stub && q.len < 14)) continue;
        const d = e & 1 ? -1 : 1;
        W.at(q, d > 0 ? Math.min(6, q.len) : Math.max(0, q.len - 6), this.S);
        const ox = this.S.x - this.T.x,
          oz = this.S.z - this.T.z,
          cos = (ox * ix + oz * iz) / ((Math.hypot(ox, oz) || 1) * il);
        let w = (0.06 + Math.max(0, cos + 0.25) ** 2) * (0.1 + this.pull(q));
        if (q.id === p.before) w *= 0.02;
        if (q.spans.length) {
          const h = q.spans[0];
          w *= h.signal >= 0 && this.ctx.city.signalState(h.signal, h.group) === 2 ? 1.1 : 0.55;
        }
        if (pass === 0) sum += w;
        else if ((x += w) >= u * sum) {
          p.next = q;
          p.nextDir = d as 1 | -1;
          return;
        }
      }
  }

  /** may somebody step off the curb now? */
  private may(p: Person, q: Span): boolean {
    const need = (q.s1 - q.s0) / (p.pace * 1.15);
    if (q.signal < 0) return this.gapInTraffic(p.chain!, q, need);
    const s = this.ctx.city.signalState(q.signal, q.group);
    if (s === 2) return true;
    if (s === 1)
      return (
        timeLeft(this.ctx.city.signals, q.signal, q.group, this.ctx.time) > need * (0.95 + 0.4 * hash01(p.seed, 5))
      );
    return p.bold && this.gapInTraffic(p.chain!, q, need + 1.5);
  }

  gapInTraffic(c: Chain, q: Span, need: number): boolean {
    const m = this.walks!.at(c, (q.s0 + q.s1) / 2, this.S);
    return this.quiet(m.x, m.z, m.dx, m.dz, (q.s1 - q.s0) / 2 + 1.5, need);
  }

  /** nothing arrives at the line through (x, z) along (dx, dz) within `need` seconds */
  quiet(x: number, z: number, dx: number, dz: number, half: number, need: number): boolean {
    const P = this.ctx.player,
      hit = (px: number, pz: number, vx: number, vz: number) => {
        const ax = x - px,
          az = z - pz,
          v = Math.hypot(vx, vz);
        if (v < 1.2) return false;
        const along = Math.abs(ax * dz - az * dx),
          closing = (ax * -dz + az * dx) * (vx * -dz + vz * dx) > 0 ? Math.abs(vx * -dz + vz * dx) : 0,
          t = along / Math.max(closing, 0.1);
        return closing > 1 && t < need + 1 && Math.abs((px + vx * t - x) * dx + (pz + vz * t - z) * dz) < half;
      };
    if (hit(P.pos[0], P.pos[2], P.vel[0], P.vel[2])) return false;
    for (const a of this.ctx.traffic.agents)
      if (Math.abs(a.pos[0] - x) + Math.abs(a.pos[2] - z) < 90 && hit(a.pos[0], a.pos[2], a.vel[0], a.vel[2]))
        return false;
    return true;
  }

  /** a free place behind the curb, side by side first, then a second row */
  private queueUp(p: Person, q: Span) {
    const W = this.walks!,
      c = p.chain!,
      d = p.dir,
      s0 = d > 0 ? q.s0 : q.s1,
      C = W.at(c, s0, this.S),
      cx = C.x,
      cy = C.y,
      cz = C.z;
    W.at(c, (q.s0 + q.s1) / 2, this.S);
    let dx = this.S.x - cx,
      dz = this.S.z - cz;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    p.gyaw = Math.atan2(-dx, -dz);
    p.gx = p.x;
    p.gz = p.z;
    for (let row = 0; row < 5; row++)
      for (let k = 0; k < 7; k++) {
        const side = (k + 1) >> 1,
          col = k & 1 ? side : -side,
          a = 0.45 + (p.push ? 1 : 0) + row * 0.68 + 0.25 * hash01(p.seed, k),
          b = col * 0.62 + (hash01(p.seed, k + 9) - 0.5) * 0.3 + (row & 1 ? 0.3 : 0),
          x = cx - dx * a - dz * b,
          z = cz - dz * a + dx * b;
        if (!this.free(x, z, 0.5, p)) continue;
        const g = this.ctx.city.ground(x, z, cy);
        if (Math.abs(g.y - cy) > 0.5 || (g.tag === 'asphalt' && g.y < cy - 0.05)) continue;
        p.gx = x;
        p.gz = z;
        return;
      }
  }

  /** put somebody on a chain */
  place(p: Person, c: Chain, s: number, dir: 1 | -1) {
    p.chain = c;
    p.s = s;
    p.dir = dir;
    p.next = null;
    p.cross = null;
    p.mode = WALK;
    p.at.k = c.at;
    for (const q of c.spans) if (s > q.s0 && s < q.s1) p.cross = q;
    this.walks!.at(c, s, p.at);
    const r = Math.max(0, p.at.half - 0.25);
    p.keep = clamp((0.15 + 0.7 * hash01(p.seed, 3)) * Math.min(r, 1.6), -r, r);
    p.lane = p.keep;
    this.plan(p);
  }

  /** will this one run across the road somewhere along here? */
  private plan(p: Person) {
    const c = p.chain!,
      r = hash01(p.seed, c.id + 77),
      k = this.loose(c);
    p.jay = !p.lead && c.len > 50 && r < k ? 16 + (c.len - 32) * (r / k) : -1;
    if (p.jay >= 0 && (p.jay - p.s) * p.dir < 3) p.jay = -1;
  }

  /** onto the closest sidewalk from wherever */
  join(p: Person) {
    const n = this.walks?.nearest(p.x, p.z, 40);
    if (!n) {
      p.mode = STAY;
      p.gx = p.x;
      p.gz = p.z;
      p.gyaw = p.yaw;
      p.site = -1;
      return;
    }
    const w = this.walks!.at(n.c, n.s, this.S),
      f = -Math.sin(p.yaw) * w.dx - Math.cos(p.yaw) * w.dz;
    this.place(p, n.c, n.s, f >= 0 ? 1 : -1);
  }

  // ---------------------------------------------------------------- one step
  update(dt: number) {
    this.hash();
    for (let i = 0; i < this.top; i++) {
      const p = this.all[i];
      if (!p.on) continue;
      p.t += dt;
      p.calm -= dt;
      if (p.left > 0) p.left -= dt;
      if (p.touch > 0) p.touch -= dt * 0.5;
      if ((p.think -= dt) < 0) {
        p.think += 0.12;
        if (!dog(p) && (p.mode === WALK || p.mode === FOLLOW || p.mode === GOTO || p.mode === JAY || p.mode === ROUND))
          this.avoid(p);
      }
      if (dog(p) && p.mode !== FLEE) this.heel(p, dt);
      else if (p.mode === WALK) this.walk(p, dt);
      else if (p.mode === WAIT) this.wait(p, dt);
      else if (p.mode === FOLLOW) this.follow(p, dt);
      else if (p.mode === FLEE) this.flee(p, dt);
      else if (p.mode === JAY) this.jaywalk(p, dt);
      else if (p.mode === ROUND) this.around(p, dt);
      else if (p.mode !== HELD) this.go(p, dt);
      if (p.mode === WALK || p.mode === FOLLOW || p.mode === GOTO || p.mode === JAY || p.mode === ROUND) {
        p.x += p.px * dt;
        p.z += p.pz * dt;
      }
    }
    this.cars(dt);
  }

  /** turn towards a direction and walk; nobody walks sideways */
  private steer(p: Person, ax: number, az: number, want: number, dt: number, push = 1.7) {
    const l = ax * ax + az * az,
      e = l > 0.01 ? wrapPi(Math.atan2(-ax, -az) - p.yaw) : 0,
      w = clamp(e * 4.5, -3.4, 3.4);
    p.yaw = wrapPi(p.yaw + clamp(w * dt, -Math.abs(e), Math.abs(e)));
    const v = want * Math.max(0.12, Math.cos(clamp(e, -1.45, 1.45)));
    p.v += clamp(v - p.v, -2.6 * dt, push * dt);
    p.x -= Math.sin(p.yaw) * p.v * dt;
    p.z -= Math.cos(p.yaw) * p.v * dt;
  }

  private rest(p: Person, yaw: number, dt: number) {
    p.v = Math.max(0, p.v - 3 * dt);
    p.x -= Math.sin(p.yaw) * p.v * dt;
    p.z -= Math.cos(p.yaw) * p.v * dt;
    const e = wrapPi(yaw - p.yaw);
    if (Math.abs(e) > 0.02) p.yaw = wrapPi(p.yaw + clamp(e * 3, -2.4, 2.4) * dt);
  }

  private walk(p: Person, dt: number) {
    const W = this.walks;
    if (!W || !p.chain) {
      this.rest(p, p.yaw, dt);
      return;
    }
    let c = p.chain,
      S = W.at(c, p.s, p.at);
    const d0 = p.dir;
    p.s = clamp(p.s + clamp((p.x - S.x) * S.dx + (p.z - S.z) * S.dz, -0.8, 0.8), 0, c.len);
    let left = d0 > 0 ? c.len - p.s : p.s;
    if (left < 3 && !p.next) this.turn(p);
    if (left < 0.4 && p.next) {
      p.before = c.id;
      const over = p.next === c;
      p.chain = c = p.next;
      p.dir = p.nextDir;
      p.s = p.dir > 0 ? 0 : c.len;
      p.next = null;
      p.at.k = c.at;
      this.plan(p);
      if (over) p.s = p.dir > 0 ? 0.5 : c.len - 0.5;
      S = W.at(c, p.s, p.at);
      left = c.len;
      if (left < 3) this.turn(p);
    }
    const d = p.dir;
    let crossing: Span | null = null;
    if (p.jay >= 0 && (p.s - p.jay) * d > 0) {
      p.jay = -1;
      if (this.across(p)) return;
    }
    for (const q of c.spans) {
      const a = ((d > 0 ? q.s0 : q.s1) - p.s) * d,
        b = ((d > 0 ? q.s1 : q.s0) - p.s) * d;
      if (b < 0) continue;
      if (p.cross === q || a < -0.7) {
        crossing = q;
        const t = q.signal >= 0 ? timeLeft(this.ctx.city.signals, q.signal, q.group, this.ctx.time) : 99,
          need = b / p.pace;
        p.hurry = t < need ? clamp(need / Math.max(t, 0.5), 1.15, 1.6) : 1.08;
        break;
      }
      if (a < 0.45 + p.v * 0.3) {
        if (this.may(p, q)) {
          crossing = q;
          break;
        }
        p.mode = WAIT;
        p.t = 0;
        p.hurry = 1;
        p.delay = 0;
        this.queueUp(p, q);
        return;
      }
    }
    if (p.cross && !crossing) p.hurry = 1;
    p.cross = crossing;
    const la = 1 + p.v * 0.9;
    this.T.k = p.at.k;
    let T: typeof this.T;
    if (la > left && p.next) {
      const n = p.next;
      this.T.k = n.at;
      T = W.at(n, p.nextDir > 0 ? la - left : n.len - la + left, this.T);
      const r = Math.max(0, T.half - 0.2),
        o = clamp(p.lane, -r, r) * p.nextDir;
      this.steer(p, T.x - T.dz * o - p.x, T.z + T.dx * o - p.z, p.pace * p.hurry * p.slow, dt);
    } else {
      T = W.at(c, p.s + d * la, this.T);
      const r = Math.max(0, T.half - 0.15) + 0.1,
        o = clamp(p.lane, -r, r) * d;
      this.steer(p, T.x - T.dz * o - p.x, T.z + T.dx * o - p.z, p.pace * p.hurry * p.slow, dt);
    }
  }

  private wait(p: Person, dt: number) {
    const c = p.chain!,
      q = c.spans.find(q => Math.abs((p.dir > 0 ? q.s0 : q.s1) - p.s) < 2.5) ?? c.spans[0],
      dx = p.gx - p.x,
      dz = p.gz - p.z,
      l = Math.hypot(dx, dz);
    if (l > 0.22 && p.t < 6) this.steer(p, dx, dz, Math.min(p.pace, 0.35 + l), dt);
    else this.rest(p, p.gyaw, dt);
    if (!q) {
      p.mode = WALK;
      return;
    }
    if (this.may(p, q)) {
      if (p.delay <= 0) p.delay = 0.15 + (p.stance === 'phone' ? 1.8 : 1) * hash01(p.seed, Math.floor(this.ctx.time));
      p.delay -= dt;
      if (p.delay <= 0) {
        p.mode = WALK;
        p.cross = q;
        p.t = 0;
      }
    } else p.delay = 0;
  }

  /** plans the way to the sidewalk opposite: first to the curb, then over */
  private across(p: Person): boolean {
    const r = this.ctx.city.nearestRoad(p.x, p.z, p.y, 25);
    if (!r) return false;
    const cx = r.pos[0],
      cz = r.pos[2],
      l = Math.hypot(cx - p.x, cz - p.z) || 1,
      dx = (cx - p.x) / l,
      dz = (cz - p.z) / l,
      n = this.walks!.nearest(cx + dx * l, cz + dz * l, 7, p.chain!.id);
    if (!n || n.c.spans.length) return false;
    const q = this.walks!.at(n.c, n.s, this.S),
      h = r.edge.width / 2 + 0.45;
    if ((q.x - cx) * dx + (q.z - cz) * dz < h - 0.4) return false;
    p.ox = q.x;
    p.oz = q.z;
    p.gx = cx - dx * h;
    p.gz = cz - dz * h;
    p.gyaw = Math.atan2(-dx, -dz);
    p.mode = JAY;
    p.t = 0;
    p.delay = 0;
    p.cross = null;
    return true;
  }

  private jaywalk(p: Person, dt: number) {
    if (!p.delay) {
      const dx = p.gx - p.x,
        dz = p.gz - p.z,
        l = Math.hypot(dx, dz),
        ox = p.ox - p.gx,
        oz = p.oz - p.gz,
        L = Math.hypot(ox, oz) || 1;
      if (l > 0.3) this.steer(p, dx, dz, Math.min(p.pace * p.slow, 0.4 + l), dt);
      else this.rest(p, p.gyaw, dt);
      if (l < 0.5 && this.quiet(p.gx + ox / 2, p.gz + oz / 2, ox / L, oz / L, L / 2 + 1, L / (p.pace * 1.2) + 0.8))
        p.delay = 1;
      else if (p.t > 25) this.join(p);
      return;
    }
    const dx = p.ox - p.x,
      dz = p.oz - p.z;
    if (Math.hypot(dx, dz) < 0.5 || p.t > 60) {
      this.join(p);
      return;
    }
    this.steer(p, dx, dz, p.pace * 1.25 * p.slow, dt);
  }

  /** straight to a place, then stay there */
  private go(p: Person, dt: number) {
    const dx = p.gx - p.x,
      dz = p.gz - p.z,
      l = Math.hypot(dx, dz);
    if (p.mode === GOTO) {
      if (l > 0.18) {
        this.steer(p, dx, dz, Math.min(p.pace * p.hurry * p.slow, 0.3 + l * 1.4), dt);
        if (p.t < 40) return;
      }
      p.mode = STAY;
      p.t = 0;
      const f = p.then;
      p.then = null;
      f?.(p);
      return;
    }
    if (l > 0.6 && !p.seat) {
      p.mode = GOTO;
      p.t = 0;
      return;
    }
    if (p.seat) {
      p.x = damp(p.x, p.gx, 6, dt);
      p.z = damp(p.z, p.gz, 6, dt);
    }
    this.rest(p, p.gyaw, dt);
  }

  private follow(p: Person, dt: number) {
    const L = p.lead;
    if (!L || !L.on || L.id !== p.leadId) {
      p.lead = null;
      this.join(p);
      return;
    }
    if (L.mode === FLEE) {
      this.rest(p, Math.atan2(-(L.x - p.x), -(L.z - p.z)), dt);
      return;
    }
    // beside each other where the sidewalk is wide enough, otherwise one behind the other
    const fx = -Math.sin(L.yaw),
      fz = -Math.cos(L.yaw),
      room = L.chain && L.mode === WALK && !L.cross ? Math.max(0, L.at.half - 0.2) : 9,
      side = L.lane + p.side + p.lane * 0.3,
      fit = clamp(side, -room, room),
      s = fit - L.lane,
      back = 0.06 + clamp(Math.abs(side - fit) / 0.3) * 0.8 * Math.ceil(Math.abs(p.side) / 0.65),
      x = L.x - fz * s - fx * back,
      z = L.z + fx * s - fz * back,
      dx = x - p.x,
      dz = z - p.z,
      l = Math.hypot(dx, dz);
    p.cross = L.cross;
    p.chain = L.chain;
    p.s = L.s;
    p.dir = L.dir;
    if (L.v < 0.25) {
      if (l > 0.45) this.steer(p, dx, dz, Math.min(1.4, 0.3 + l), dt);
      else
        this.rest(
          p,
          L.mode === STAY ? Math.atan2(-(L.x - p.x), -(L.z - p.z)) : L.yaw + clamp(-p.side * 0.5, -0.5, 0.5),
          dt,
        );
      return;
    }
    const late = dx * fx + dz * fz;
    this.steer(
      p,
      dx + fx * (1.2 + L.v),
      dz + fz * (1.2 + L.v),
      clamp(L.v + late * 1.1, 0, Math.max(2.6, L.v * 1.6)),
      dt,
    );
  }

  /** a dog on its leash: beside the owner and a little ahead, now and then dawdling; sits or sniffs around while they
   *  stand */
  private heel(p: Person, dt: number) {
    const L = p.lead;
    if (!L?.on || L.id !== p.leadId) {
      p.gone = true;
      this.rest(p, p.yaw, dt);
      return;
    }
    const k = Math.floor(this.ctx.time / 7 + hash01(p.seed) * 7),
      u = hash01(p.seed, k),
      fx = -Math.sin(L.yaw),
      fz = -Math.cos(L.yaw),
      a = 0.2 + 0.7 * u,
      x = L.x - fz * p.side + fx * a,
      z = L.z + fx * p.side + fz * a,
      dx = x - p.x,
      dz = z - p.z,
      far = Math.hypot(L.x - p.x, L.z - p.z);
    p.cross = L.cross;
    if (L.v < 0.25 && L.mode !== FLEE) {
      p.stance = u < 0.45 ? 'dog_sit' : u < 0.7 ? 'dog_sniff' : 'dog_stand';
      if (far > 1.35 || far < 0.4) this.steer(p, dx, dz, 1.1, dt, 5);
      else this.rest(p, p.yaw, dt);
      return;
    }
    p.stance = 'dog_stand';
    const late = dx * fx + dz * fz;
    this.steer(
      p,
      dx + fx * (0.9 + L.v),
      dz + fz * (0.9 + L.v),
      clamp(L.v + late * 1.4 + Math.max(0, far - 1.3) * 3, 0, 5),
      dt,
      6,
    );
  }

  // ---------------------------------------------------------------- cars. Nobody is ever touched.
  private flee(p: Person, dt: number) {
    const k = p.dive ? (p.t < 0.5 ? 1 : Math.exp(-(p.t - 0.5) * 6)) : p.t < 0.4 ? 1 : Math.exp(-(p.t - 0.4) * 5);
    p.x += p.fx * k * dt;
    p.z += p.fz * k * dt;
    p.v = dog(p) || p.push ? Math.hypot(p.fx, p.fz) * k : 0;
    const e = wrapPi(p.gyaw - p.yaw);
    if (p.t < 0.5) p.yaw = wrapPi(p.yaw + clamp(e, -11 * dt, 11 * dt));
    if (p.t > (p.dive ? 1.15 : 0.9)) {
      const P = this.ctx.player;
      this.rest(p, Math.atan2(-(P.pos[0] - p.x), -(P.pos[2] - p.z)), dt);
    }
    if (p.t < (p.dive ? 2.6 : 1.5) + hash01(p.seed, 7)) return;
    p.act = '';
    p.t = 0;
    if (p.back === WALK || p.back === WAIT || p.back === JAY) {
      p.lead = null;
      this.join(p);
    } else {
      p.mode = p.back === STAY ? GOTO : p.back;
      p.then = null;
    }
  }

  private body: Body = { x: 0, z: 0, y: 0, vx: 0, vz: 0, yaw: 0, w: 0, l: 0, turn: 0, mine: false };

  private cars(dt: number) {
    const P = this.ctx.player,
      b = this.body,
      set = (p: Vec3, v: Vec3, yaw: number, w: number, l: number, turn: number, mine: boolean) => {
        b.x = p[0];
        b.y = p[1];
        b.z = p[2];
        b.vx = v[0];
        b.vz = v[2];
        b.yaw = yaw;
        b.w = w;
        b.l = l;
        b.turn = turn;
        b.mine = mine;
        this.clear(b, dt);
      };
    set(P.pos, P.vel, P.yaw, P.dims.width / 2, P.dims.length / 2, P.angVel[1], true);
    for (const a of this.ctx.traffic.agents)
      if (
        !a.doors /* people are getting in and out */ &&
        Math.abs(a.pos[0] - P.pos[0]) + Math.abs(a.pos[2] - P.pos[2]) < 160
      )
        set(a.pos, a.vel, a.yaw, a.half[0], a.half[2], 0, false);
  }

  /** Everybody whose place the car will need moves out of its path in time; whoever is still in it is put beside it. */
  private clear(b: Body, dt: number) {
    const v = Math.hypot(b.vx, b.vz),
      cy = Math.cos(b.yaw),
      sy = Math.sin(b.yaw),
      ux = v > 0.6 ? b.vx / v : -sy,
      uz = v > 0.6 ? b.vz / v : -cy,
      slip = ux * -sy + uz * -cy,
      cross = Math.abs(ux * cy - uz * sy),
      W = b.w * Math.abs(slip) + b.l * cross,
      L = b.l * Math.abs(slip) + b.w * cross,
      reach = L + 2 + v * 2.2,
      m = b.mine ? 0.45 + Math.min(0.35, v * 0.014) : 0.22;
    for (let i = 0; i < this.top; i++) {
      const p = this.all[i];
      if (!p.on) continue;
      const front = p.push ? 0.5 : 0,
        r = p.push ? 0.85 : 0.26,
        dx = p.x - Math.sin(p.yaw) * front - b.x,
        dz = p.z - Math.cos(p.yaw) * front - b.z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || Math.abs(p.y - b.y) > 2.2) {
        if (b.mine) {
          p.gap = 9;
          p.noted = false;
        }
        continue;
      }
      const lon = dx * ux + dz * uz,
        side = dx * -uz + dz * ux,
        ahead = lon - L,
        t = Math.max(0, ahead) / Math.max(v, 0.3),
        drift = -0.5 * v * b.turn * t * t,
        off = side - drift,
        gap = Math.abs(off) - W - r + 0.26;
      if (
        v > 0.5 &&
        lon > -L &&
        t < (b.mine ? (p.push ? 2.6 : 1.7) : 1.1) &&
        gap < m &&
        p.calm <= 0 &&
        !(p.mode === FLEE && p.t < 0.3)
      )
        this.scare(
          p,
          b,
          ux,
          uz,
          off,
          (m - gap + 0.12) / clamp(t - 0.12, 0.08, 0.55) /* a leap covers what it does in half a second */,
          t,
        );
      else if (!b.mine && p.cross && p.mode === WALK && v > 1 && lon > -L && t < 2.2 && gap < 0.9)
        p.slow = gap < 0.4 && ahead > 1 ? 0.1 : p.slow; // let the car pass
      // the car's own box: out through the nearer side, whatever happened before
      const lx = dx * cy - dz * sy,
        lz = dx * sy + dz * cy,
        px = b.w + r - Math.abs(lx),
        pz = b.l + r - Math.abs(lz);
      if (px > 0 && pz > 0) {
        if (px < pz + (v > 0.6 ? 1.2 : 0)) {
          const s = lx >= 0 ? px : -px;
          p.x += cy * s;
          p.z -= sy * s;
        } else {
          const s = lz >= 0 ? pz : -pz;
          p.x += sy * s;
          p.z += cy * s;
        }
        if (
          v < 0.6 &&
          (p.mode === WALK || p.mode === FOLLOW || p.mode === JAY || p.mode === GOTO) &&
          !dog(p) &&
          (p.touch += dt) > 0.15
        )
          this.detour(p, b);
      }
      if (!b.mine || dog(p)) continue;
      const g = Math.hypot(Math.max(0, Math.abs(lx) - b.w), Math.max(0, Math.abs(lz) - b.l));
      if (g < p.gap) p.gap = g;
      else if (!p.noted && p.gap < 1.3 && v > 6 && g > p.gap + 0.15) {
        p.noted = true;
        this.onPass(p, p.gap, v, lx < 0 ? -1 : 1);
      } else if (g > 5 && p.noted && v < 2) {
        p.noted = false;
        p.gap = 9;
      }
    }
  }

  // A car that stands where they want to walk: they go around its end. Without that a crosswalk fills up on both sides
  // of the car, and the driver waits for the people for ever.
  /** does the straight line between two places lead through the body? In its own frame: x to its right, z to its
   *  rear */
  private cuts(b: Body, x0: number, z0: number, x1: number, z1: number): boolean {
    const w = b.w + 0.15,
      l = b.l + 0.15,
      dx = x1 - x0 || 1e-6,
      dz = z1 - z0 || 1e-6,
      a = (-w - x0) / dx,
      c = (w - x0) / dx,
      e = (-l - z0) / dz,
      f = (l - z0) / dz;
    return Math.max(0, Math.min(a, c), Math.min(e, f)) < Math.min(1, Math.max(a, c), Math.max(e, f));
  }

  /** is there another vehicle at this corner? */
  private taken(b: Body, x: number, z: number): boolean {
    const at = (p: Vec3, yaw: number, w: number, l: number) => {
      if (Math.abs(p[0] - b.x) + Math.abs(p[2] - b.z) < 0.05) return false;
      const dx = x - p[0],
        dz = z - p[2],
        c = Math.cos(yaw),
        s = Math.sin(yaw);
      return Math.abs(dx * c - dz * s) < w + 0.3 && Math.abs(dx * s + dz * c) < l + 0.3;
    };
    const P = this.ctx.player;
    if (at(P.pos, P.yaw, P.dims.width / 2, P.dims.length / 2)) return true;
    for (const a of this.ctx.traffic.agents)
      if (Math.abs(a.pos[0] - x) + Math.abs(a.pos[2] - z) < 24 && at(a.pos, a.yaw, a.half[0], a.half[2])) return true;
    return false;
  }

  private detour(p: Person, b: Body) {
    const cy = Math.cos(b.yaw),
      sy = Math.sin(b.yaw),
      X = (x: number, z: number) => (x - b.x) * cy - (z - b.z) * sy,
      Z = (x: number, z: number) => (x - b.x) * sy + (z - b.z) * cy,
      x0 = X(p.x, p.z),
      z0 = Z(p.x, p.z);
    let gx = 0,
      gz = 0,
      far = false;
    // where they are heading, beyond the car
    const goal = (x: number, z: number) => {
      gx = X(x, z);
      gz = Z(x, z);
      far = (Math.abs(gx) > b.w + 0.6 || Math.abs(gz) > b.l + 0.6) && this.cuts(b, x0, z0, gx, gz);
    };
    if (p.mode === JAY) goal(p.ox, p.oz);
    else if (p.mode === GOTO) goal(p.gx, p.gz);
    else if (p.chain)
      for (let k = 1.5, c = p.chain; k < 14 && !far; k += 0.5) {
        const s = p.s + p.dir * k;
        this.T.k = c.at;
        const w = this.walks!.at(c, clamp(s, 0, c.len), this.T);
        goal(w.x - w.dz * p.lane * p.dir, w.z + w.dx * p.lane * p.dir);
        if (s < 0 || s > c.len) break;
      }
    if (!far) return;
    const side = Math.abs(x0) - b.w > Math.abs(z0) - b.l ? (x0 > 0 ? 0 : 2) : z0 > 0 ? 1 : 3;
    let best = 1e9,
      way: number[] = [];
    // sides 0 right, 1 rear, 2 left, 3 front; corner k lies between side k and the next. Both ways round, first with
    // some room to spare, then close to the bumper
    for (const room of [0.15 + 0.5 * hash01(p.seed, 44), 0.12]) {
      if (best < 12) break;
      const m = (p.push ? 0.9 : 0.27) + room;
      for (const d of [1, -1]) {
        const pts: number[] = [];
        let s = side,
          x = x0,
          z = z0,
          len = 0;
        for (let n = 0; n < 3 && this.cuts(b, x, z, gx, gz); n++) {
          const k = d > 0 ? s : (s + 3) & 3,
            u = (b.w + m) * (k === 0 || k === 3 ? 1 : -1),
            q = (b.l + m) * (k < 2 ? 1 : -1),
            wx = b.x + cy * u + sy * q,
            wz = b.z - sy * u + cy * q;
          len += Math.hypot(u - x, q - z) + (this.taken(b, wx, wz) ? 12 : 0);
          pts.push(wx, wz);
          x = u;
          z = q;
          s = (s + d + 4) & 3;
        }
        if ((len += Math.hypot(gx - x, gz - z)) < best) {
          best = len;
          way = pts;
        }
      }
    }
    p.touch = 0;
    if (!way.length) return;
    if (best > 24 && p.mode === WALK) {
      p.dir = -p.dir as 1 | -1;
      p.next = null;
      return;
    } // bumper to bumper on both sides: back to the curb
    p.way = way;
    p.was = p.mode;
    p.mode = ROUND;
    p.t = 0;
  }

  private around(p: Person, dt: number) {
    const w = p.way,
      dx = w[0] - p.x,
      dz = w[1] - p.z;
    this.steer(p, dx, dz, p.pace * 1.1, dt);
    if (Math.hypot(dx, dz) < 0.35) {
      w.splice(0, 2);
      if (w.length) return;
    } else if (p.t < 9) return;
    p.mode = p.was;
    p.t = 0;
    p.touch = 0;
  }

  private blocked(p: Person, x: number, z: number, d: number) {
    return !!this.ctx.physics.ray([p.x, p.y + 1, p.z], [x, 0, z], d, ['building']);
  }

  private scare(p: Person, b: Body, ux: number, uz: number, off: number, speed: number, t: number) {
    let s = off >= 0 ? 1 : -1;
    const nx = -uz,
      nz = ux,
      d = 0.7 + speed * Math.max(t, 0.2);
    if (this.blocked(p, nx * s, nz * s, d) && !this.blocked(p, -nx * s, -nz * s, d + Math.abs(off) * 2)) {
      s = -s;
      speed += (2 * Math.abs(off)) / Math.max(0.15, t);
    }
    const runs = dog(p) || p.push,
      dive = speed > 2.9 && b.mine && !runs,
      was = p.mode === FLEE ? p.back : p.mode === ROUND ? p.was : p.mode;
    speed = clamp(speed * 1.1, runs ? 2 : 1.1, dive || runs ? 9 : 3);
    p.back = was;
    p.mode = FLEE;
    p.t = 0;
    p.calm = 0.35;
    p.cross = null;
    p.seat = 0;
    const jumped = p.dive && p.act === 'leap';
    p.dive = dive;
    p.fx = nx * s * speed - ux * 0.25;
    p.fz = nz * s * speed - uz * 0.25;
    // the leap goes to the figure's right (mirrored: left) with the eyes on the car, the startle goes backwards
    if (runs) {
      p.act = '';
      p.gyaw = Math.atan2(-p.fx, -p.fz);
    } else if (dive) {
      p.act = 'leap';
      p.flip = s > 0 ? 1 : 0;
      p.gyaw = Math.atan2(ux, uz);
      if (!jumped) this.onDodge(p);
    } else {
      p.act = 'startle';
      p.flip = p.seed & 1;
      p.gyaw = wrapPi(p.yaw + clamp(wrapPi(Math.atan2(p.fx, p.fz) - p.yaw), -1.2, 1.2));
    }
  }
}
