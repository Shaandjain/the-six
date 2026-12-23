/** Heading-up minimap on one canvas. The ground plan is rasterised once per 256 m cell (at most one cell per frame) and
 *  only rotated afterwards. */
import type { Ctx, Poi, Route } from '../game/api';
import { clamp, lerp, type Vec3 } from '../core/math';
import { h, unit } from './dom';
import { markFor, path } from './icons';
import { CELL, MapData, type MapStyle } from './mapdata';

const STYLE: MapStyle = {
  land: '#1c1d1f',
  building: '#2f3135',
  water: '#164a72',
  park: '#23462f',
  rail: '#26272a',
  square: '#38393c',
  beach: '#655b43',
  transit: 2.4,
  roads: {
    lane: ['#4b4c50', 3.4],
    local: ['#77787a', 7],
    tertiary: ['#93938f', 9.5],
    main: ['#b9b7ae', 13, '#141416'],
    highway: ['#b9b7ae', 8, '#0c0c0d'],
  },
};

const W = 25,
  H = 19.8; // rem

export class Minimap {
  readonly el = h('canvas.plan', { aria: { label: 'Minimap', hidden: 'true' } });
  private g = this.el.getContext('2d', { alpha: false })!;
  private data: MapData | null = null;
  private tiles = new Map<number, { c: HTMLCanvasElement; n: number }>();
  private spare: HTMLCanvasElement[] = [];
  private n = 0;
  private k = 1;
  private S = 1;
  private z = 1;
  private marks: { x: number; z: number; name: string }[] = [];
  private tower: Poi | null = null;
  route: Route | null = null;
  /** metres along the route, set by the guide */
  along = 0;
  target: Vec3 | null = null;

  constructor(private ctx: Ctx) {
    this.resize(1);
  }

  setData(d: MapData) {
    this.data = d;
    this.tiles.clear();
    // the point of a place is the lane one drives up to; the place itself lies to the right of it
    this.marks = d.city.pois
      .filter(p => !/mission|station|hood/.test(p.kind))
      .map(p => ({ x: p.pos[0] + 22 * Math.cos(p.yaw), z: p.pos[2] - 22 * Math.sin(p.yaw), name: markFor(p) }));
    this.tower = d.city.pois.find(p => /cn-?tower/.test(p.id)) ?? null;
  }

  resize(hudScale: number) {
    this.k = unit.px * hudScale * (devicePixelRatio || 1);
    this.el.width = Math.round(W * this.k);
    this.el.height = Math.round(H * this.k);
    this.S = Math.min(2, 0.1 * this.k);
    this.tiles.clear();
    this.spare = [];
  }

  private tile(i: number, j: number, may: boolean): HTMLCanvasElement | null {
    const d = this.data!,
      key = d.key(i, j),
      had = this.tiles.get(key);
    if (had) {
      had.n = this.n;
      return had.c;
    }
    if (!may || !d.cells.has(key)) return null;
    const px = Math.round(CELL * this.S);
    if (this.tiles.size > 34) {
      let old = -1,
        on = Infinity;
      for (const [q, t] of this.tiles)
        if (t.n < on) {
          on = t.n;
          old = q;
        }
      this.spare.push(this.tiles.get(old)!.c);
      this.tiles.delete(old);
    }
    const c = this.spare.pop() ?? h('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d', { alpha: false })!,
      s = px / CELL;
    g.setTransform(s, 0, 0, s, -i * CELL * s, -j * CELL * s);
    d.draw(g, STYLE, [i * CELL - 2, j * CELL - 2, (i + 1) * CELL + 2, (j + 1) * CELL + 2], s);
    this.tiles.set(key, { c, n: this.n });
    return c;
  }

  draw(real: number) {
    const { g, k, ctx, data } = this,
      w = this.el.width,
      ht = this.el.height,
      p = ctx.player,
      north = ctx.settings.minimapNorthUp,
      v = Math.abs(p.speed);
    this.n++;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!data) {
      g.fillStyle = STYLE.land;
      g.fillRect(0, 0, w, ht);
      return;
    }
    const want = lerp(0.125, 0.056, clamp((v - 6) / 50)) * k;
    this.z = this.n < 3 ? want : this.z + (want - this.z) * Math.min(1, real * 1.6);
    const z = this.z,
      cx = w / 2,
      cy = ht * (north ? 0.5 : 0.7),
      yaw = north ? 0 : p.yaw,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      px = p.pos[0],
      pz = p.pos[2];
    // world -> canvas: q = R(yaw) * (world - car) * z + centre
    g.setTransform(z * c, z * s, -z * s, z * c, cx - (px * c - pz * s) * z, cy - (px * s + pz * c) * z);
    const R = Math.hypot(Math.max(cx, w - cx), Math.max(cy, ht - cy)) / z,
      i0 = Math.floor((px - R) / CELL),
      i1 = Math.floor((px + R) / CELL),
      j0 = Math.floor((pz - R) / CELL),
      j1 = Math.floor((pz + R) / CELL);
    let may = this.n > 2 ? 1 : 99;
    g.fillStyle = STYLE.land;
    g.fillRect(px - R, pz - R, 2 * R, 2 * R);
    const ci = Math.floor(px / CELL),
      cj = Math.floor(pz / CELL);
    if (!this.tiles.has(data.key(ci, cj))) {
      this.tile(ci, cj, true);
      may--;
    }
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const had = this.tiles.size,
          t = this.tile(i, j, may > 0);
        if (this.tiles.size !== had) may--;
        if (t) g.drawImage(t, i * CELL, j * CELL, CELL, CELL);
      }
    if (this.route) this.drawRoute(g, k / z);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const at = (x: number, y: number): [number, number] => {
      const dx = (x - px) * z,
        dz = (y - pz) * z;
      return [cx + dx * c - dz * s, cy + dx * s + dz * c];
    };
    for (const a of ctx.traffic.agents)
      if (a.kind === 'streetcar' && Math.abs(a.pos[0] - px) < R && Math.abs(a.pos[2] - pz) < R)
        this.tram(...at(a.pos[0], a.pos[2]), yaw - a.yaw, k, !!a.doors);
    const m = 1.5 * k;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const q of this.marks) {
      if (Math.abs(q.x - px) > R || Math.abs(q.z - pz) > R) continue;
      const [x, y] = at(q.x, q.z);
      if (x > m && x < w - m && y > m && y < ht - m) this.icon(q.name, x, y, 0.075 * k);
    }
    // along the edge: where the tower stands, where north is, where to go. The more important one lies on top.
    const [nx, ny] = north ? [-1e4, 0] : this.clampTo(cx + s * 1e4, cy - c * 1e4, cx, cy, 1.35 * k, w, ht);
    if (this.tower) {
      const [x, y] = at(this.tower.pos[0], this.tower.pos[2]);
      if (x < m || x > w - m || y < m || y > ht - m) {
        let [a, b] = this.clampTo(x, y, cx, cy, 1.7 * k, w, ht);
        const room = 2.9 * k;
        if (Math.hypot(a - nx, b - ny) < room) {
          if (Math.min(b, ht - b) < 1.8 * k) a = nx + (nx > cx ? -room : room);
          else b = ny + (ny > cy ? -room : room);
        }
        this.disc(a, b, 1.45 * k);
        this.icon('tower', a, b, 0.07 * k);
      }
    }
    if (!north) {
      this.disc(nx, ny, 1.02 * k);
      g.font = `${1.5 * k}px 'Six Station'`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#f6f4ec';
      g.fillText('N', nx, ny + 0.52 * k);
    }
    if (this.target) {
      const [x, y] = at(this.target[0], this.target[2]),
        inside = x > m && x < w - m && y > m && y < ht - m,
        [tx, ty] = inside ? [x, y] : this.clampTo(x, y, cx, cy, 1.4 * k, w, ht);
      this.pin(tx, ty, k);
    }
    this.arrow(cx, cy, north ? -p.yaw : 0, k);
  }

  private disc(x: number, y: number, r: number) {
    const g = this.g;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = '#0d0d0e';
    g.fill();
  }

  private clampTo(x: number, y: number, cx: number, cy: number, m: number, w: number, ht: number): [number, number] {
    const dx = x - cx,
      dy = y - cy,
      t = Math.min(
        dx > 0 ? (w - m - cx) / dx : dx < 0 ? (m - cx) / dx : 1e9,
        dy > 0 ? (ht - m - cy) / dy : dy < 0 ? (m - cy) / dy : 1e9,
      );
    return [cx + dx * t, cy + dy * t];
  }

  private icon(name: string, x: number, y: number, s: number) {
    const g = this.g,
      p = path(name);
    g.setTransform(s, 0, 0, s, x - 16 * s, y - 18 * s);
    g.strokeStyle = '#0d0d0e';
    g.lineWidth = 5.6;
    g.stroke(p);
    g.strokeStyle = '#f6f4ec';
    g.lineWidth = 2;
    g.stroke(p);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** streetcars: a red car with a cream nose; open doors get a white frame, the sign to stop behind them */
  private tram(x: number, y: number, a: number, k: number, doors: boolean) {
    const g = this.g,
      c = Math.cos(a) * k,
      s = Math.sin(a) * k;
    g.setTransform(c, s, -s, c, x, y);
    if (doors) {
      g.fillStyle = '#fff';
      g.fillRect(-0.62, -1.22, 1.24, 2.44);
    }
    g.fillStyle = '#0d0d0e';
    g.fillRect(-0.44, -1.04, 0.88, 2.08);
    g.fillStyle = '#e0303a';
    g.fillRect(-0.3, -0.9, 0.6, 1.8);
    g.fillStyle = '#f6f4ec';
    g.fillRect(-0.3, -0.9, 0.6, 0.34);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private pin(x: number, y: number, k: number) {
    const g = this.g,
      r = 0.85 * k;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = '#c8202a';
    g.fill();
    g.lineWidth = 0.32 * k;
    g.strokeStyle = '#f6f4ec';
    g.stroke();
    g.beginPath();
    g.arc(x, y, r * 0.3, 0, 7);
    g.fillStyle = '#f6f4ec';
    g.fill();
  }

  private arrow(x: number, y: number, a: number, k: number) {
    const g = this.g,
      c = Math.cos(a) * k,
      s = Math.sin(a) * k;
    g.setTransform(c, s, -s, c, x, y);
    g.beginPath();
    g.moveTo(0, -1.25);
    g.lineTo(0.95, 1.05);
    g.lineTo(0, 0.55);
    g.lineTo(-0.95, 1.05);
    g.closePath();
    g.lineWidth = 0.5;
    g.lineJoin = 'round';
    g.strokeStyle = '#0d0d0e';
    g.stroke();
    g.fillStyle = '#f6f4ec';
    g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** remaining route; `rem` = metres per rem on screen, so the line keeps its width at every zoom */
  private drawRoute(g: CanvasRenderingContext2D, rem: number) {
    const P = this.route!.pts,
      p = this.ctx.player.pos;
    let s = 0,
      i = 3;
    for (; i < P.length; i += 3) {
      s += Math.hypot(P[i] - P[i - 3], P[i + 2] - P[i - 1]);
      if (s > this.along + 1) break;
    }
    if (i >= P.length) return;
    g.beginPath();
    g.moveTo(p[0], p[2]);
    for (let n = 0; i < P.length && n < 900; i += 3) {
      g.lineTo(P[i], P[i + 2]);
      n += Math.hypot(P[i] - P[i - 3], P[i + 2] - P[i - 1]);
    }
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.lineWidth = 1.05 * rem;
    g.strokeStyle = '#0d0d0e';
    g.stroke();
    g.lineWidth = 0.66 * rem;
    g.strokeStyle = '#f8c300';
    g.stroke();
  }
}
