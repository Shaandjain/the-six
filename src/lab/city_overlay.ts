/** Lines and dots of the city graph drawn over the picture: ?show=lanes,walks,signals,props,stops,pois,roads,tiles, and
 *  the way of ?route= or ?run= */
import type { Vec3 } from '../core/math';
import type { Ctx, Lane } from '../game/api';
import type { City } from '../city/index';

const LANE: Record<Lane['kind'], string> = {
    car: '#39d2ff',
    mixed: '#ff9f43',
    streetcar: '#ff4d4d',
    bike: '#4ade80',
    parking: '#b6a4ff',
  },
  STATE = ['#ff3b30', '#ffcc00', '#34c759'],
  REACH = 160;

export function overlay(ctx: Ctx, city: City, show: Set<string>) {
  const cv = document.createElement('canvas'),
    g = cv.getContext('2d')!,
    r = ctx.r;
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:3';
  document.body.append(cv);
  let route: Float32Array | null = null;
  const v = [0, 0, 0],
    m = () => r.camera.viewProjNJ,
    near = (x: number, z: number, d = REACH) => Math.abs(x - r.camera.pos[0]) < d && Math.abs(z - r.camera.pos[2]) < d;
  /** world -> canvas pixels; false behind the camera */
  const at = (x: number, y: number, z: number) => {
    const M = m(),
      w = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (w < 0.1) return false;
    v[0] = (((M[0] * x + M[4] * y + M[8] * z + M[12]) / w) * 0.5 + 0.5) * cv.width;
    v[1] = (0.5 - ((M[1] * x + M[5] * y + M[9] * z + M[13]) / w) * 0.5) * cv.height;
    v[2] = w;
    return true;
  };
  const line = (p: ArrayLike<number>, color: string, width = 1.5, lift = 0.06, arrow = false) => {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = width;
    g.beginPath();
    let on = false;
    for (let i = 0; i < p.length; i += 3)
      if (at(p[i], p[i + 1] + lift, p[i + 2])) {
        if (on) g.lineTo(v[0], v[1]);
        else g.moveTo(v[0], v[1]);
        on = true;
      } else on = false;
    g.stroke();
    if (!arrow || p.length < 6) return;
    const k = Math.floor(p.length / 6) * 3,
      j = Math.max(0, k - 3),
      dx = p[k] - p[j],
      dz = p[k + 2] - p[j + 2],
      L = Math.hypot(dx, dz) || 1,
      tip: Vec3 = [p[k], p[k + 1] + lift, p[k + 2]],
      c = [-0.9, 0, 0.9].map(s => [
        tip[0] - (dx / L) * 1.6 - (dz / L) * s * 0.7,
        tip[1],
        tip[2] - (dz / L) * 1.6 + (dx / L) * s * 0.7,
      ]);
    if (!at(...tip) || v[2] > 90) return;
    g.beginPath();
    g.moveTo(v[0], v[1]);
    for (const q of [c[0], c[2]]) if (at(q[0], q[1], q[2])) g.lineTo(v[0], v[1]);
    g.fill();
  };
  const dot = (x: number, y: number, z: number, color: string, size: number, text = '') => {
    if (!at(x, y, z)) return;
    g.fillStyle = color;
    g.beginPath();
    g.arc(v[0], v[1], Math.max(1.5, (size * cv.height) / v[2]), 0, 7);
    g.fill();
    if (text && v[2] < 60) {
      g.font = `${cv.height / 75}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(text, v[0] + 5, v[1] - 4);
    }
  };
  const map = () => {
    // state of every tile around the camera
    const s = 7,
      n = 27,
      [cx, , cz] = r.camera.pos,
      x0 = Math.floor(cx / 256) - 13,
      z0 = Math.floor(cz / 256) - 13,
      ox = cv.width - n * s - 12,
      oy = 12,
      C = { idle: '#0000', asked: '#777', loading: '#ffcc00', live: '', broken: '#f0f' };
    g.fillStyle = '#0009';
    g.fillRect(ox, oy, n * s, n * s);
    for (const t of city.stream.tiles) {
      const i = t.row.ix - x0,
        j = t.row.iz - z0;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      g.fillStyle =
        t.near.state !== 'idle'
          ? C[t.near.state] || '#34c759'
          : t.lod.state !== 'idle'
            ? C[t.lod.state] || '#2f6df6'
            : '#333';
      g.fillRect(ox + i * s, oy + j * s, s - 1, s - 1);
    }
    g.fillStyle = '#fff';
    g.fillRect(ox + (cx / 256 - x0) * s - 1, oy + (cz / 256 - z0) * s - 1, 3, 3);
  };
  return {
    set route(p: Float32Array | null) {
      route = p;
    },
    draw() {
      const w = innerWidth,
        h = innerHeight;
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      g.clearRect(0, 0, w, h);
      if (show.has('roads'))
        for (const e of city.edges) {
          const k = Math.floor(e.pts.length / 6) * 3;
          if (near(e.pts[k], e.pts[k + 2], 400)) line(e.pts, '#ffffff90', 1);
        }
      if (show.has('lanes'))
        for (const l of city.lanes) {
          const k = l.pts.length - 3;
          if (near(l.pts[0], l.pts[2]) || near(l.pts[k], l.pts[k + 2]))
            line(l.pts, l.edge < 0 ? LANE[l.kind] + '88' : LANE[l.kind], l.edge < 0 ? 1 : 2, 0.06, true);
        }
      if (show.has('walks'))
        for (const e of city.walkEdges) {
          const a = city.walkNodes[e.a].pos,
            b = city.walkNodes[e.b].pos;
          if (near(a[0], a[2]))
            line(
              [...a, ...b],
              e.kind === 'crosswalk' ? (e.signal < 0 ? '#fff' : STATE[city.signalState(e.signal, e.group)]) : '#f5a3ff',
              2,
            );
        }
      if (show.has('signals'))
        for (const l of city.lanes)
          if (l.signal >= 0) {
            const k = l.pts.length - 3;
            if (near(l.pts[k], l.pts[k + 2]))
              dot(l.pts[k], l.pts[k + 1] + 0.3, l.pts[k + 2], STATE[city.signalState(l.signal, l.group)], 0.35);
          }
      if (show.has('props'))
        for (const t of city.stream.tiles)
          for (const q of [t.near.props, t.lod.props])
            if (q && t.d < REACH)
              for (let i = 0; i < q.types.length; i++) {
                const o = i * 4;
                if (near(q.pos[o], q.pos[o + 2], 60)) {
                  const a = q.pos[o + 3];
                  line(
                    [
                      q.pos[o],
                      q.pos[o + 1],
                      q.pos[o + 2],
                      q.pos[o] - Math.sin(a),
                      q.pos[o + 1],
                      q.pos[o + 2] - Math.cos(a),
                    ],
                    '#ffe100',
                    1.5,
                  );
                  dot(q.pos[o], q.pos[o + 1], q.pos[o + 2], '#ffe100', 0.08, city.data.index.propTypes[q.types[i]]);
                }
              }
      if (show.has('stops'))
        for (const s of city.stops) if (near(s.pos[0], s.pos[2])) dot(...s.pos, '#ff4d4d', 0.4, `${s.name} ${s.refs}`);
      if (show.has('pois'))
        for (const p of city.pois)
          if (near(p.pos[0], p.pos[2], 900)) dot(p.pos[0], p.pos[1] + 1, p.pos[2], '#fff', 0.4, p.id);
      if (route) line(route, '#ff2d87', 4, 0.12);
      if (show.has('tiles')) map();
    },
  };
}
