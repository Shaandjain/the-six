/** Traffic lights: which group each head shows, written as lens bits into the live words. */
import type { Ctx, Signal } from '../game/api';
import type { Vec3 } from '../core/math';
import type { Renderer } from '../render/renderer';
import type { Head } from './format';
import type { Tables } from './tables';

type GroupKind = Signal['groups'][number]['kind'];

/** stands in where no signal is near, as in the lab: a plain two-phase crossing, streets along z first */
const PLAIN: Signal = {
  id: -1,
  pos: [0, 0, 0],
  cycle: 64,
  offset: 0,
  groups: [
    { kind: 'car', yaw: 0, green: [0, 27], yellow: 3.3 },
    { kind: 'car', yaw: Math.PI / 2, green: [32, 55], yellow: 3.3 },
    { kind: 'left', yaw: 0, green: [60, 65], yellow: 2.5 },
    { kind: 'walk', yaw: 0, green: [0, 12], yellow: 14 },
    { kind: 'walk', yaw: Math.PI / 2, green: [32, 44], yellow: 14 },
  ],
};

interface Entry {
  rec: number;
  heads: Head[];
  p: Vec3;
  /** placement seed: index of the signal and its groups, -1 = none */
  raw: number;
  sig: Signal | null;
  /** signal group of every head, -1 = stays dark */
  of: number[];
}

/** the lenses are looked at this often, times a second */
const RATE = 12;
const mod = (a: number, n: number) => ((a % n) + n) % n;

export function createSignals(r: Renderer, T: Tables, ctx?: Ctx) {
  const all = new Map<number, Entry>();
  let last = -1,
    fresh = false;
  /** heads face the traffic they stop, so they serve the group that travels against (or, for opposite approaches,
   *  along) their facing */
  const best = (s: Signal, kind: GroupKind, d: Vec3) => {
    let b = -1,
      q = 0.6;
    s.groups.forEach((g, i) => {
      const c = Math.abs(Math.sin(g.yaw) * d[0] + Math.cos(g.yaw) * d[2]);
      if (g.kind === kind && c > q) {
        q = c;
        b = i;
      }
    });
    return b;
  };
  const nearest = (p: Vec3) => {
    let s: Signal | undefined,
      m = 60;
    for (const q of ctx?.city.signals ?? []) {
      const d = Math.hypot(q.pos[0] - p[0], q.pos[2] - p[2]);
      if (d < m) {
        m = d;
        s = q;
      }
    }
    return s;
  };
  const bind = (e: Entry) => {
    const s = (e.raw >= 0 ? ctx?.city.signals[e.raw & 0xffff] : undefined) ?? nearest(e.p),
      S = (e.sig = s ?? PLAIN);
    const car = (e.raw >>> 16) & 15,
      walk = (e.raw >>> 20) & 15,
      known = (i: number) => e.raw >= 0 && i < 15 && !!s?.groups[i];
    e.of = e.heads.map(h => {
      if (h.kind === 'left') return best(S, 'left', h.d);
      if (h.kind === 'ped') {
        const b = best(S, 'walk', h.d);
        return b < 0 && known(walk) ? walk : b;
      }
      const tram = h.kind === 'tram' ? best(S, 'streetcar', h.d) : -1;
      return tram >= 0 ? tram : h.id === 0 && known(car) ? car : best(S, 'car', h.d);
    });
  };
  /** 2 green, 1 yellow or flashing hand, 0 red, and the seconds until that changes */
  const state = (s: Signal, g: number, t: number): [0 | 1 | 2, number] => {
    const {
        green: [a, b],
        yellow,
      } = s.groups[g],
      c = s.cycle,
      len = mod(b - a, c) || c,
      u = mod(t - s.offset - a, c);
    return u < len ? [2, len - u] : u < len + yellow ? [1, len + yellow - u] : [0, c - u];
  };
  const write = (rec: number, lens: number, ped: number) => {
    if (T.words[rec] === lens >>> 0 && T.words[rec + 1] === ped >>> 0) return;
    T.words[rec] = lens;
    T.words[rec + 1] = ped;
    T.touch(rec);
  };
  // the signals of the city arrive once, maybe after the first tiles
  ctx?.bus?.on('city', () => {
    for (const e of all.values()) e.sig = null;
    fresh = true;
  });
  return {
    add(rec: number, heads: Head[], p: Vec3, raw: number) {
      if (rec) {
        all.set(rec, { rec, heads, p, raw, sig: null, of: [] });
        fresh = true;
      }
    },
    /** does this junction have a left-turn phase for traffic that sees a head facing d? */
    hasLeft(index: number, d: Vec3) {
      const s = ctx?.city.signals[index];
      return !!s && best(s, 'left', d) >= 0;
    },
    /** switches the heads of a record off for good */
    drop(rec: number) {
      if (all.delete(rec)) write(rec, 0, 0);
    },
    update() {
      const t = ctx?.city.signals.length ? ctx.time : r.env.seconds,
        step = Math.floor(t * RATE);
      if (step === last && !fresh) return;
      last = step;
      fresh = false;
      for (const e of all.values()) {
        if (!e.sig) bind(e);
        let lens = 0,
          ped = 0;
        e.heads.forEach((h, i) => {
          const [k, left] = e.of[i] < 0 ? [0, 0] : state(e.sig!, e.of[i], t);
          if (h.kind === 'ped') {
            const n = k === 1 ? Math.min(99, Math.ceil(left)) : 0;
            ped |= ([2, 3, 1][k] | (n << 2) | (n ? 0x200 : 0)) << (h.id * 16);
          } else if (k || h.kind !== 'left') lens |= 1 << (k + h.id * 3); // a left arrow has no red
        });
        write(e.rec, lens, ped);
      }
    },
  };
}
