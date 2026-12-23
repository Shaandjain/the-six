/** Speed, gear and revs on one canvas. The rev line has the shape of Line 1 on the subway map: down one branch, round
 *  Union, up the other. A station every 1000 rpm, the gear is the line bullet. The whole line turns white at 8700 rpm
 *  (change up now) and flashes at the limiter. */
import type { Ctx } from '../game/api';
import { h, motion, unit } from './dom';

const W = 24.4,
  H = 18.6,
  X0 = 2.1,
  X1 = W - 2.1,
  Y0 = 1.7,
  RAD = 7,
  YB = 15.4; // rem; the line runs X0,Y0 down, round, up to X1,Y0

const V = YB - RAD - Y0,
  B = X1 - X0 - 2 * RAD,
  Q = (Math.PI / 2) * RAD,
  LEN = 2 * V + 2 * Q + B;

function trace(g: Path2D) {
  g.moveTo(X0, Y0);
  g.lineTo(X0, YB - RAD);
  g.arc(X0 + RAD, YB - RAD, RAD, Math.PI, Math.PI / 2, true);
  g.lineTo(X1 - RAD, YB);
  g.arc(X1 - RAD, YB - RAD, RAD, Math.PI / 2, 0, true);
  g.lineTo(X1, Y0);
}

/** point on the line at arc length s */
function at(s: number): [number, number] {
  if (s <= V) return [X0, Y0 + s];
  s -= V;
  if (s <= Q) {
    const a = s / RAD;
    return [X0 + RAD - Math.cos(a) * RAD, YB - RAD + Math.sin(a) * RAD];
  }
  s -= Q;
  if (s <= B) return [X0 + RAD + s, YB];
  s -= B;
  if (s <= Q) {
    const a = s / RAD;
    return [X1 - RAD + Math.sin(a) * RAD, YB - RAD + Math.cos(a) * RAD];
  }
  return [X1, YB - RAD - (s - Q)];
}

export class Gauge {
  readonly el = h('canvas.gauge', { aria: { hidden: 'true' } });
  private g = this.el.getContext('2d')!;
  private base = h('canvas');
  private k = 1;
  private line = new Path2D();
  private alpha = 0.76;
  private rpm = 0;
  private gear = '';
  private pop = 0;
  private key = '';
  private cut = 0;
  private clock = 0;

  constructor(private ctx: Ctx) {
    trace(this.line);
    this.resize(1);
    ctx.bus.on('rev-limit', () => {
      this.cut = 0.25;
    });
  }

  resize(hudScale: number) {
    this.k = unit.px * hudScale * (devicePixelRatio || 1);
    for (const c of [this.el, this.base]) {
      c.width = Math.round(W * this.k);
      c.height = Math.round(H * this.k);
    }
    this.paint();
  }

  set plate(a: number) {
    if (a !== this.alpha) {
      this.alpha = a;
      this.paint();
    }
  }

  /** everything that never changes: enamel plate, empty line, red end, stations */
  private paint() {
    const g = this.base.getContext('2d')!,
      k = this.k,
      top = this.ctx.player.redline || 9000,
      n = Math.round(top / 1000);
    this.key = '';
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, YB - RAD);
    g.arc(X0 + RAD, YB - RAD, RAD + X0, Math.PI, Math.PI / 2, true);
    g.lineTo(X1 - RAD, YB + X0);
    g.arc(X1 - RAD, YB - RAD, RAD + X0, Math.PI / 2, 0, true);
    g.lineTo(W, 0);
    g.closePath();
    g.fillStyle = `rgba(10,11,12,${this.alpha})`;
    g.fill();
    g.lineWidth = 1.05;
    g.strokeStyle = '#5a5b60';
    g.stroke(this.line);
    const red = LEN * (1 - 500 / top);
    g.setLineDash([LEN - red, LEN * 2]);
    g.lineDashOffset = -red;
    g.strokeStyle = '#da251d';
    g.stroke(this.line);
    g.setLineDash([]);
    g.lineDashOffset = 0;
    for (let i = 0; i <= n; i++) if (i * 2 !== n) this.stop(g, (i / n) * LEN, false);
  }

  private stop(g: CanvasRenderingContext2D, s: number, lit: boolean) {
    const [x, y] = at(s);
    g.beginPath();
    g.arc(x, y, 0.52, 0, 7);
    g.fillStyle = lit ? '#fff' : '#a5a6aa';
    g.fill();
    g.beginPath();
    g.arc(x, y, 0.29, 0, 7);
    g.fillStyle = '#0d0d0e';
    g.fill();
  }

  draw(real: number) {
    const p = this.ctx.player,
      mph = this.ctx.settings.units === 'mph',
      top = p.redline || 9000,
      v = Math.round(Math.abs(p.speed) * (mph ? 2.23694 : 3.6)),
      gear = p.reversing || p.gear < 0 ? 'R' : p.gear === 0 ? 'N' : String(p.gear),
      k = this.k,
      g = this.g;
    this.rpm += (p.rpm - this.rpm) * Math.min(1, real * 28);
    if (gear !== this.gear) {
      if (this.gear) this.pop = 1;
      this.gear = gear;
    }
    this.pop = Math.max(0, this.pop - real * 6);
    this.cut = Math.max(0, this.cut - real);
    this.clock += real;
    const f = Math.max(0, Math.min(1, this.rpm / top)),
      white = this.cut > 0 || (this.rpm > top - 300 && p.gear > 0 && p.gear < p.maxGear),
      off = this.cut > 0 && !motion.reduced && this.clock % 0.125 > 0.0625;
    const key = `${v}|${gear}|${(f * LEN * k) | 0}|${(this.pop * 16) | 0}|${off}|${white}|${mph}`;
    if (key === this.key) return;
    this.key = key;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    g.drawImage(this.base, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);
    const s = f * LEN,
      n = Math.round(top / 1000),
      red = LEN * (1 - 500 / top),
      seg = (a: number, b: number, c: string) => {
        g.setLineDash([b - a, LEN * 2]);
        g.lineDashOffset = -a;
        g.strokeStyle = c;
        g.stroke(this.line);
      };
    g.lineWidth = 1.05;
    if (!off) {
      if (white) seg(0, LEN, '#fff');
      else {
        seg(0, Math.min(s, red), '#f8c300');
        if (s > red) seg(red, s, '#da251d');
      }
    }
    g.setLineDash([]);
    g.lineDashOffset = 0;
    for (let i = 0; i <= n; i++) if (i * 2 !== n && (i / n) * LEN <= s) this.stop(g, (i / n) * LEN, true);
    if (f > 0.015) {
      const [x, y] = at(s);
      g.beginPath();
      g.arc(x, y, 1.08, 0, 7);
      g.fillStyle = '#fff';
      g.fill();
      g.beginPath();
      g.arc(x, y, 0.62, 0, 7);
      g.fillStyle = '#0d0d0e';
      g.fill();
    }
    g.fillStyle = '#f6f4ec';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = "9.2px 'Six Station'";
    g.fillText(String(v), W / 2, 9.05, 17.4);
    g.font = "400 1.7px 'Six Text'";
    g.fillText(mph ? 'mph' : 'km/h', W / 2, 11.25);
    // gear: the line bullet at Union
    const r = 2.4 * (1 + 0.2 * Math.sin(this.pop * Math.PI));
    g.beginPath();
    g.arc(W / 2, YB, r + 0.34, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.arc(W / 2, YB, r, 0, 7);
    g.fillStyle = '#f8c300';
    g.fill();
    g.fillStyle = '#0d0d0e';
    g.font = `${4.1 * (r / 2.4)}px 'Six Station'`;
    g.fillText(gear, W / 2, YB + 1.43 * (r / 2.4));
  }
}
