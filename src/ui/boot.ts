/** Loading screen: a line the shape of Line 1 with one station per part of the city. A station lights up when its part
 *  is really loaded; the name appears when loading of it starts. */
import type { Events } from '../game/api';
import { h, put, svg, unit } from './dom';
import { FACTS } from './words';
import { SCHEMES, wall, type Wall } from './wall';

export class Boot {
  readonly wall: Wall;

  get el() {
    return this.wall.el;
  }

  private u = h('div');
  private say = h('div.say', { aria: { live: 'polite' } });
  private names: string[] = [];
  private stops: HTMLElement[] = [];
  private done = 0;
  private total = 0;
  private fill: SVGPathElement | null = null;
  private len: number[] = [];
  private fact = FACTS[Math.floor(Math.random() * FACTS.length)];

  constructor() {
    this.wall = wall(
      'boot',
      { ...SCHEMES.six, tile: '#0f0f10', ink: '#f6f4ec' },
      'The Six',
      '',
      { rows: 1.3 },
      this.u,
      this.say,
    );
    this.el.style.setProperty('--row', '7');
    this.layout();
  }

  step(e: Events['boot']) {
    if (e.total !== this.total) {
      this.total = e.total;
      this.layout();
    }
    const i = Math.min(e.done, this.total);
    if (e.step === 'warm' || e.step === 'done') {
      this.done = this.total;
    } else {
      this.names[i] = e.label;
      this.done = i;
    }
    put(
      this.say,
      h(
        'b',
        null,
        e.step === 'done'
          ? 'Ready'
          : e.step === 'warm'
            ? `${e.label}, nearly there`
            : `Loading ${i + 1} of ${this.total}`,
      ),
      this.fact,
    );
    this.paint();
  }

  /** between "everything is loaded" and the first picture */
  note(t: string) {
    put(this.say, h('b', null, t), this.fact);
  }

  /** Stations: n split over left branch (down), the bend, right branch (up). The wall overhangs the window by the same
   *  bit on both sides, so that a grout line runs through the middle and the U, the name and the words share one axis.
   */
  layout() {
    const over = Math.ceil(unit.tw - ((innerWidth / 2) % unit.tw)),
      n = this.total;
    this.el.style.left = this.el.style.right = -over + 'px';
    if (!n) return;
    const T = unit.th,
      bend = n % 2 ? 3 : 2,
      side = (n - bend) / 2,
      row = Math.min(1, (innerHeight / T - 4) / (side + 1)) * T,
      W = unit.tw * 6,
      R = row * 1.5,
      top = Math.round((innerHeight - (side * row + R)) / 2 / T) * T + T / 2,
      H = (side - 1) * row + row * 0.6;
    const x0 = innerWidth / 2 + over - W / 2,
      len = H * 2 + Math.PI * R + (W - 2 * R),
      at = (s: number): [number, number] => {
        if (s <= H) return [0, s];
        s -= H;
        const q = (Math.PI / 2) * R;
        if (s <= q) {
          const a = s / R;
          return [R - Math.cos(a) * R, H + Math.sin(a) * R];
        }
        s -= q;
        if (s <= W - 2 * R) return [R + s, H + R];
        s -= W - 2 * R;
        if (s <= q) {
          const a = s / R;
          return [W - R + Math.sin(a) * R, H + Math.cos(a) * R];
        }
        return [W, H - (s - q)];
      };
    this.len = Array.from({ length: n }, (_, i) =>
      i < side
        ? i * row
        : i >= n - side
          ? len - (n - 1 - i) * row
          : len / 2 + (i - (n - 1) / 2) * (bend === 2 ? W * 0.4 : W * 0.3),
    );
    const d = `M0 0V${H}A${R} ${R} 0 0 0 ${R} ${H + R}H${W - R}A${R} ${R} 0 0 0 ${W} ${H}V0`,
      s = svg(
        `<path class="todo" d="${d}"/><path class="done" d="${d}" stroke-dasharray="${len} ${len}"/>`,
        `0 0 ${W} ${H + R}`,
      );
    s.style.width = W + 'px';
    s.style.height = H + R + 'px';
    this.u.className = 'u';
    this.u.style.cssText = `left:${x0}px;top:${top}px;width:${W}px;height:${H + R}px`;
    this.u.textContent = '';
    this.u.append(s);
    this.fill = s.querySelector('.done') as SVGPathElement;
    for (const p of s.querySelectorAll('path')) (p as SVGPathElement).style.strokeWidth = 1.2 * unit.px + 'px';
    this.stops = this.len.map((l, i) => {
      const [x, y] = at(l),
        e = h(
          `div.s.${i < side ? 'l' : i >= n - side ? 'r' : 'd'}` as 'div',
          { style: { left: x + 'px', top: y + 'px' } },
          h('span'),
        );
      this.u.append(e);
      return e;
    });
    const base = Math.round((top + H * 0.42) / T);
    this.wall.el.style.setProperty('--row', String(base));
    this.say.style.top = (base + 1) * T + 'px';
    this.paint();
  }

  private paint() {
    this.stops.forEach((e, i) => {
      e.classList.toggle('lit', i < this.done);
      e.classList.toggle('now', i === this.done);
      const t = this.names[i] ?? '';
      if (e.firstChild!.textContent !== t) e.firstChild!.textContent = t;
    });
    if (this.fill) {
      const L = parseFloat(this.fill.getAttribute('stroke-dasharray')!),
        to = this.done >= this.total ? L : (this.len[this.done] ?? 0);
      this.fill.style.strokeDashoffset = String(L - to);
    }
  }
}
