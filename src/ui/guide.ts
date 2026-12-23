/** Route guidance: keeps a route to the current target, knows how far along it the car is and which turn comes next. */
import type { Ctx, Route } from '../game/api';
import type { Vec3 } from '../core/math';

export interface NextTurn {
  dir: 'left' | 'right' | 'straight' | 'uturn';
  road: string;
  dist: number;
}

export class Guide {
  route: Route | null = null;
  along = 0;
  /** metres to the target along the route, or straight when there is none */
  left = 0;
  target: Vec3 | null = null;
  private s = new Float32Array(0);
  private i = 0;
  private off = 0;
  private wait = 0;
  private want = false;
  constructor(private ctx: Ctx) {}

  /** cheap: looks a few points ahead on the known route; a new route is computed at most every two seconds */
  update(real: number) {
    const M = this.ctx.missions,
      w = M.waypoint,
      t = this.target,
      p = this.ctx.player.pos;
    this.wait -= real;
    if (M.route || M.noLine) {
      this.target = w;
      this.route = M.noLine ? null : M.route;
      this.along = M.along;
      this.left = this.route ? this.route.length - M.along : w ? Math.hypot(w[0] - p[0], w[2] - p[2]) : 0;
      this.want = !!w;
      return;
    } // a mission draws its own line
    if (!w) {
      this.target = this.route = null;
      return;
    }
    if (!t || Math.hypot(t[0] - w[0], t[2] - w[2]) > 4) {
      this.target = [w[0], w[1], w[2]];
      this.want = true;
    }
    if (this.want && this.wait <= 0) {
      this.want = false;
      this.wait = 2;
      this.off = 0;
      const r = this.ctx.city.route(p, this.target!);
      this.route =
        r && r.pts.length > 5 ? { pts: r.pts.slice(), length: r.length, turns: r.turns.map(x => ({ ...x })) } : null;
      this.i = 0;
      this.along = 0;
      if (this.route) {
        const P = this.route.pts;
        this.s = new Float32Array(P.length / 3);
        for (let k = 1; k < this.s.length; k++)
          this.s[k] = this.s[k - 1] + Math.hypot(P[k * 3] - P[k * 3 - 3], P[k * 3 + 2] - P[k * 3 - 1]);
      }
    }
    if (!this.route) {
      this.left = Math.hypot(this.target![0] - p[0], this.target![2] - p[2]);
      return;
    }
    const P = this.route.pts,
      n = this.s.length;
    let bd = 1e9,
      bi = this.i,
      bs = this.along;
    for (let k = Math.max(0, this.i - 4); k < Math.min(n - 1, this.i + 24); k++) {
      const x = P[k * 3],
        z = P[k * 3 + 2],
        dx = P[k * 3 + 3] - x,
        dz = P[k * 3 + 5] - z,
        L = dx * dx + dz * dz || 1e-6,
        u = Math.max(0, Math.min(1, ((p[0] - x) * dx + (p[2] - z) * dz) / L)),
        d = Math.hypot(p[0] - x - dx * u, p[2] - z - dz * u);
      if (d < bd - 0.01) {
        bd = d;
        bi = k;
        bs = this.s[k] + Math.sqrt(L) * u;
      }
    }
    this.i = bi;
    this.along = bs;
    this.left = this.s[n - 1] - bs;
    this.off = bd > 38 ? this.off + real : 0;
    if (this.off > 1.6) this.want = true;
  }

  next(): NextTurn | null {
    if (!this.route) return null;
    for (const t of this.route.turns)
      if (t.s > this.along - 6 && t.dir !== 'straight')
        return { dir: t.dir, road: t.road, dist: Math.max(0, t.s - this.along) };
    return null;
  }
}
