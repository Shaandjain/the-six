/** The skill chain as a subway line: it starts at the bullet and grows one station per skill; the stretch ahead of the
 *  last station is the time left. The bullet number is the whole part of the multiplier and the line takes the colour
 *  of that line on the transit map. When the chain is banked a train runs to the end of the line. */
import type { Events } from '../game/api';
import { clamp, damp } from '../core/math';
import { h, motion, unit } from './dom';

/** line colour, numeral colour (dark where white would fall under 4.5:1) */
const LINES: [string, string][] = [
  ['#f8c300', '#0d0d0e'],
  ['#00853c', '#fff'],
  ['#0079b8', '#fff'],
  ['#a21a68', '#fff'],
  ['#eb8738', '#0d0d0e'],
  ['#969594', '#0d0d0e'],
  ['#8bca98', '#0d0d0e'],
];

/** combinations of skills (game-feel.md 12.2) are places where one changes lines */
const COMBOS = new Set(['The commute', 'Queen Street special', 'Lower Simcoe', 'Polite and quick']);

const W = 36,
  H = 11.4,
  X0 = 3.1,
  X1 = W - 1.8,
  Y = 6.7,
  STEP = 5.4,
  TRAIN = 0.9;

type State = Events['chain']['state'];

export class Chain {
  readonly el = h('canvas.chain.gone', { aria: { hidden: 'true' } });
  /** plate opacity, raised over snow */
  plate = 0.76;
  /** the radio plays a rush-hour song: the chain may grow to 7, and until it ends the bullet wears the mint of line
   *  7 */
  rush = false;
  /** the train has reached the end of the line with this many points */
  onBank?: (total: number) => void;
  private g = this.el.getContext('2d')!;
  private k = 1;
  private state: State | 'off' = 'off';
  private base = 0;
  private mult = 1;
  private left = 0;
  private max = 5;
  private count = 0;
  private label = '';
  private shown = 0;
  private scroll = 0;
  private t = 0;
  private grow = 0;
  private shake = 0;
  private links = new Set<number>();
  private combo = false;

  resize(hudScale: number) {
    this.k = unit.px * hudScale * (devicePixelRatio || 1);
    this.el.width = Math.round(W * this.k);
    this.el.height = Math.round(H * this.k);
  }

  skill(e: Events['skill']) {
    this.label = `${e.label} +${e.points.toLocaleString('en-CA')}`;
    this.combo = COMBOS.has(e.label);
  }

  event(e: Events['chain']) {
    if (this.state !== 'run' && this.state !== 'graze' && (e.state === 'run' || e.state === 'graze')) {
      this.shown = this.count = this.scroll = 0;
      this.links.clear();
      this.el.classList.remove('gone');
    }
    if (e.count > this.count) {
      this.grow = 0;
      if (this.combo) this.links.add(e.count);
    }
    this.combo = false;
    if (e.state === 'graze' && this.state !== 'graze') this.shake = 1;
    if ((e.state === 'bank' || e.state === 'lost') && this.state !== e.state) this.t = 0;
    this.state = e.state;
    this.base = e.base;
    this.mult = e.mult;
    this.left = e.left;
    this.max = e.max || 5;
    this.count = e.count;
    if (e.last && !this.label.startsWith(e.last)) this.label = e.last;
  }

  clear() {
    this.state = 'off';
    this.el.classList.add('gone');
  }

  update(real: number) {
    if (this.state === 'off') return;
    const run = this.state === 'run' || this.state === 'graze',
      before = this.t;
    this.t += real;
    if (this.state === 'bank' && before < TRAIN && this.t >= TRAIN) this.onBank?.(Math.round(this.base * this.mult));
    if (!run && this.t > (this.state === 'bank' ? 1.5 : 1.3)) return this.clear();
    if (run) this.left = Math.max(0, this.left - real); // events come ten times a second, the line moves every frame
    this.grow = Math.min(1, this.grow + real * 6);
    this.shake = Math.max(0, this.shake - real * 3);
    const total = this.base * this.mult,
      d = total - this.shown;
    this.shown = Math.abs(d) < 1 || motion.reduced ? total : this.shown + d * (1 - Math.exp(-real * 12));
    const vis = Math.floor((X1 - X0 - 3) / STEP);
    this.scroll = damp(this.scroll, Math.max(0, this.count - vis), 10, real);
    this.draw();
  }

  private draw() {
    const { g, k } = this,
      lost = this.state === 'lost',
      bank = this.state === 'bank',
      n = clamp(Math.floor(this.mult + 1e-6), 1, 7),
      [line, ink] = lost ? ['#77787c', '#fff'] : LINES[n - 1],
      [disc, digit] = this.rush && !lost ? LINES[6] : [line, ink];
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = `rgba(10,11,12,${this.plate})`;
    g.fillRect(0, 0, W, H);
    if (this.shake > 0 && !motion.reduced) g.translate(Math.sin(this.shake * 30) * 0.25 * this.shake, 0);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#f6f4ec';
    g.textAlign = 'center';
    g.font = "4px 'Six Station'";
    g.fillText(Math.round(this.shown).toLocaleString('en-CA'), W / 2, 4.05);
    g.textAlign = 'right';
    g.font = "700 1.9px 'Six Text'";
    g.fillText('x' + this.mult.toFixed(1), W - 1.6, 3.9);
    const at = (i: number) => X0 + 2 + (i - this.scroll) * STEP - STEP * 0.18,
      last = at(this.count) - STEP * (1 - this.grow) * (this.count > 1 ? 1 : 0),
      end = lost ? last : bank ? X1 : last + (X1 - last) * clamp(this.left / this.max);
    const rail = (x0: number, x1: number, c: string, w: number) => {
      if (x1 <= x0) return;
      g.beginPath();
      g.moveTo(x0, Y);
      g.lineTo(x1, Y);
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke();
    };
    g.save();
    g.beginPath();
    g.rect(X0, 0, W - X0, H);
    g.clip();
    rail(X0, X1, '#46474b', 0.62);
    rail(X0, end + 0.15, '#fff', 0.94);
    rail(X0, end, line, 0.62);
    for (let i = Math.max(1, Math.floor(this.scroll)); i <= this.count; i++) {
      const x = i === this.count ? last : at(i),
        two = this.links.has(i) ? 0.86 : 0;
      if (x > X1 + 0.5) break;
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(x - 0.8, Y - 0.8 - two, 1.6, 1.6 + 2 * two, 0.8);
      g.fill();
      g.fillStyle = '#0d0d0e';
      for (const y of two ? [Y - two, Y + two] : [Y]) {
        g.beginPath();
        g.arc(x, y, 0.45, 0, 7);
        g.fill();
      }
      if (two) g.fillRect(x - 0.13, Y - two, 0.26, 2 * two);
    }
    if (bank) {
      const u = clamp(this.t / TRAIN),
        x = X0 + (X1 - X0 + 3) * u * u * (3 - 2 * u);
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(x - 3.6, Y - 0.75, 3.6, 1.5, 0.5);
      g.fill();
      g.fillStyle = line;
      g.fillRect(x - 3.4, Y + 0.05, 3.2, 0.42);
      g.fillStyle = '#0d0d0e';
      for (let i = 0; i < 3; i++) g.fillRect(x - 3.2 + i * 1.02, Y - 0.48, 0.74, 0.42);
    }
    g.restore();
    g.beginPath();
    g.arc(X0, Y, 2.05, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.arc(X0, Y, 1.76, 0, 7);
    g.fillStyle = disc;
    g.fill();
    g.fillStyle = digit;
    g.textAlign = 'center';
    g.font = "2.7px 'Six Station'";
    g.fillText(String(n), X0, Y + 0.95);
    if (lost) {
      g.beginPath();
      g.arc(X0 + 1.5, Y - 1.5, 0.95, 0, 7);
      g.fillStyle = '#c8202a';
      g.fill();
      g.lineWidth = 0.2;
      g.strokeStyle = '#fff';
      g.stroke();
      g.lineWidth = 0.3;
      g.beginPath();
      g.moveTo(X0 + 1.15, Y - 1.85);
      g.lineTo(X0 + 1.85, Y - 1.15);
      g.moveTo(X0 + 1.85, Y - 1.85);
      g.lineTo(X0 + 1.15, Y - 1.15);
      g.stroke();
    }
    g.fillStyle = '#f6f4ec';
    g.font = "700 1.9px 'Six Text'";
    g.fillText(lost ? 'Line closed' : bank ? 'Banked' : this.label, W / 2, H - 1.35, W - 2.4);
  }
}
