/** Cars at the kerb and in the lots. They come and go with the city's tiles as still instances, are solid near the
 *  player, and the one he hits becomes a real vehicle. */
import type { Vec3 } from '../core/math';
import { hashU32 } from '../core/rng';
import type { CityTile, Ctx, VehicleBody } from '../game/api';
import type { VehicleModels } from './models';
import { type Net, PARK } from './net';
import { street } from './streets';

const TILE = 256,
  SLOT = 6.2,
  /** metres around the player with bodies */
  SOLID = 48,
  SOFT = 60;

/** share of the models in the row, in the order of `parkedKinds`: compact and mid sedan, compact and large SUV, hatch,
 *  pickup, minivan, cargo van, taxi, box truck (too long for a slot) */
const KINDS = [15, 13, 31, 15, 8, 7, 5, 5, 0.5, 0],
  SUM = KINDS.reduce((a, b) => a + b, 0);

interface Row {
  kinds: Uint8Array;
  /** x y z yaw per car */
  xf: Float32Array;
  seeds: Uint32Array;
}

interface Car {
  key: string;
  kind: number;
  seed: number;
  at: [number, number, number, number];
}

export class Parked {
  /** cars standing in the loaded tiles */
  count = 0;
  /** by tile */
  readonly rows = new Map<string, Row>();
  private slots = new Map<string, number[]>();
  private solids: (Car & { body: VehicleBody })[] = [];
  private wait = 0;
  /** cars he hit, in case he rewinds */
  private moved: (Car & { t: number })[] = [];
  /** the player drove into this one: the caller makes a vehicle of it, with the body it already has */
  onHit: ((model: string, seed: number, pos: Vec3, yaw: number, body: VehicleBody) => void) | null = null;

  constructor(
    private ctx: Ctx,
    private models: VehicleModels,
    net: Net,
  ) {
    // one place every 6.2 m of parking lane, sorted by tile: x y z yaw, and how full a main street is by day, -1 in
    // side streets
    for (let l = 0; l < net.n; l++) {
      if (net.kind[l] !== PARK) continue;
      const full = net.cls[l] < 5 ? street(net.city.edges[net.edge[l]]?.name).kerb : -1,
        n = Math.floor(net.len[l] / SLOT),
        rest = (net.len[l] - n * SLOT) / 2;
      for (let k = 0; k < n; k++) {
        net.locate(l, rest + (k + 0.5) * SLOT);
        const key = `${Math.floor(net.x / TILE)},${Math.floor(net.z / TILE)}`;
        let a = this.slots.get(key);
        if (!a) this.slots.set(key, (a = []));
        a.push(net.x, net.y, net.z, Math.atan2(-net.dx, -net.dz), full);
      }
    }
  }

  /** How full the kerb is: homes at night, shops by day, and no parking on main streets in the rush hours. */
  private share(full: number): number {
    const h = this.ctx.r.env.hour,
      rush = (h > 7.5 && h < 9.5) || (h > 15.5 && h < 18.5);
    return full < 0 ? (h > 19 || h < 8 ? 0.94 : 0.8) : full * (rush ? 0.15 : h > 9 && h < 21 ? 1 : 0.7);
  }

  show(tile: CityTile) {
    const { models, ctx } = this,
      kinds: number[] = [],
      xf: number[] = [],
      seeds: number[] = [];
    this.hide(tile.key);
    // everything about a car follows from its place, so the same one stands there when the player comes back
    const put = (x: number, y: number, z: number, yaw: number, share: number, slack: number) => {
      const h = hashU32((Math.round(x * 8) * 73856093) ^ (Math.round(z * 8) * 19349663)),
        u = (n: number) => (hashU32(h + n * 7919) >>> 8) / 16777216;
      if (u(1) > share) return;
      let w = u(2) * SUM,
        k = 0;
      while (k < KINDS.length - 1 && (w -= KINDS[k]) > 0) k++;
      const free = Math.max(0, SLOT / 2 - models.specs[models.parkedKinds[k]].half[2] - 0.3) * slack,
        a = (u(3) * 2 - 1) * free,
        b = (u(4) - 0.5) * 0.26,
        dx = -Math.sin(yaw),
        dz = -Math.cos(yaw),
        X = x + dx * a - dz * b,
        Z = z + dz * a + dx * b,
        g = ctx.city.ground(X, Z, y + 0.4).y;
      kinds.push(k);
      xf.push(X, Math.abs(g - y) < 0.6 ? g : y, Z, yaw + (u(5) - 0.5) * 0.045);
      seeds.push(h);
    };
    const S = this.slots.get(`${tile.ix},${tile.iz}`) ?? [];
    for (let i = 0; i < S.length; i += 5) put(S[i], S[i + 1], S[i + 2], S[i + 3], this.share(S[i + 4]), 1);
    // two in five back into their stall
    const h = ctx.r.env.hour,
      lot = h > 8 && h < 18 ? 0.72 : 0.36,
      P = tile.stalls;
    for (let i = 0; i < P.length; i += 4)
      put(P[i], P[i + 1], P[i + 2], P[i + 3] + ((i >> 2) % 5 < 2 ? Math.PI : 0), lot, 0.4);
    if (kinds.length)
      this.set(tile.key, { kinds: Uint8Array.from(kinds), xf: Float32Array.from(xf), seeds: Uint32Array.from(seeds) });
  }

  private set(key: string, r: Row) {
    this.count += r.kinds.length - (this.rows.get(key)?.kinds.length ?? 0);
    this.rows.set(key, r);
    this.models.parked(key, r.kinds, r.xf, r.seeds);
  }

  hide(key: string) {
    const r = this.rows.get(key);
    if (!r) return;
    this.count -= r.kinds.length;
    this.rows.delete(key);
    this.models.removeParked(key);
    this.solids = this.solids.filter(s => s.key !== key || (s.body.remove(), false));
  }

  /** Boxes for the cars around the player, a few times a second; every frame a look at whether he hit one. */
  update(dt: number) {
    const p = this.ctx.player.pos,
      { solids, models } = this;
    for (let i = solids.length - 1; i >= 0; i--) {
      const s = solids[i];
      if (s.body.get().dynamic) {
        solids.splice(i, 1);
        this.hit(s);
      } else if (Math.abs(s.at[0] - p[0]) > SOFT || Math.abs(s.at[2] - p[2]) > SOFT) {
        s.body.remove();
        solids.splice(i, 1);
      }
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.15;
    for (const [key, r] of this.rows)
      for (let i = 0; i < r.kinds.length; i++) {
        const x = r.xf[i * 4],
          z = r.xf[i * 4 + 2];
        if (Math.abs(x - p[0]) > SOLID || Math.abs(z - p[2]) > SOLID || this.solid(key, r.seeds[i])) continue;
        const spec = models.specs[models.parkedKinds[r.kinds[i]]],
          s = {
            key,
            kind: r.kinds[i],
            seed: r.seeds[i],
            at: [x, r.xf[i * 4 + 1], z, r.xf[i * 4 + 3]] as Car['at'],
            body: this.ctx.physics.addVehicleBody(spec.half, spec.mass),
          };
        this.stand(s);
        solids.push(s);
      }
  }

  private solid(key: string, seed: number) {
    for (const s of this.solids) if (s.seed === seed && s.key === key) return true;
    return false;
  }

  private stand({ at: [x, y, z, yaw], kind, body }: Car & { body: VehicleBody }) {
    body.set(
      [x, y + this.models.specs[this.models.parkedKinds[kind]].half[1], z],
      [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
      [0, 0, 0],
    );
  }

  /** takes the car out of its row and hands it over */
  private hit(s: Car & { body: VehicleBody }) {
    const r = this.rows.get(s.key),
      i = r ? r.seeds.indexOf(s.seed) : -1;
    if (!r || i < 0) {
      s.body.remove();
      return;
    }
    const keep = (_: number, k: number) => k !== i;
    this.set(s.key, {
      kinds: r.kinds.filter(keep),
      xf: r.xf.filter((_, k) => k >> 2 !== i),
      seeds: r.seeds.filter(keep),
    });
    this.moved.push({ key: s.key, kind: s.kind, seed: s.seed, at: s.at, t: this.ctx.time });
    if (this.moved.length > 20) this.moved.shift();
    this.onHit?.(this.models.parkedKinds[s.kind], s.seed, [s.at[0], s.at[1], s.at[2]], s.at[3], s.body);
  }

  /** The player rewound past the moment `since`: what he hit after that stands in its place again. */
  undo(since: number) {
    for (const s of this.solids)
      if (s.body.get().dynamic) {
        s.body.setDynamic(false);
        this.stand(s);
      }
    for (const m of this.moved) {
      const r = this.rows.get(m.key);
      if (m.t >= since && r && !r.seeds.includes(m.seed))
        this.set(m.key, {
          kinds: Uint8Array.from([...r.kinds, m.kind]),
          xf: Float32Array.from([...r.xf, ...m.at]),
          seeds: Uint32Array.from([...r.seeds, m.seed]),
        });
    }
    this.moved = this.moved.filter(m => m.t < since);
  }

  dispose() {
    for (const key of [...this.rows.keys()]) this.hide(key);
  }
}
