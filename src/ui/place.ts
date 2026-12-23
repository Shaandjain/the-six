/** Where am I? A strip of platform wall in the colours of the nearest subway station carries the neighbourhood, the
 *  blue street plate below it the street. Entering another neighbourhood pulls the strip up into a small station wall
 *  with the name in full size, then it folds back. */
import type { Ctx } from '../game/api';
import { abbr, animate, h } from './dom';
import { nameWidth, nearestStation, paintWall, SCHEMES } from './wall';
import { HOODS } from './words';

/** Two texts in a clipped window: the new one pushes the old one out, like a roll sign being cranked. */
export class Roll {
  readonly el: HTMLElement;
  private now: HTMLElement | null = null;
  text = '';

  constructor(cls: string) {
    this.el = h(`div.rollwin.${cls}` as 'div');
  }

  set(t: string) {
    if (t === this.text) return;
    this.text = t;
    const old = this.now,
      el = (this.now = h('div.rolltx', null, t));
    this.el.append(el);
    if (!old) return;
    const E = 'cubic-bezier(.4,0,.2,1)',
      gone = () => old.remove();
    old.classList.add('old');
    animate(old, [{ transform: 'none' }, { transform: 'translateY(-104%)' }], 220, E).finished.then(gone, gone);
    animate(el, [{ transform: 'translateY(104%)' }, { transform: 'none' }], 220, E);
  }
}

/** neighbourhoods without a station of their own borrow the wall of the one people walk to */
const BORROW: [RegExp, string][] = [
  [/kensington|chinatown|alexandra/i, 'spadina'],
  [/distillery|corktown|lawrence|canary/i, 'king'],
  [/liberty|queen west|ossington|portugal|bellwoods|niagara/i, 'ossington'],
  [/harbour|fort york|cityplace|south core|bayfront|lands|island|minising/i, 'union'],
  [/regent|riverside|lower don|east china|riverdale|danforth/i, 'broadview'],
  [/annex|italy|harbord|mirvish|korea|seaton/i, 'bathurst'],
  [/yorkville/i, 'bay'],
  [/exhibition|ontario place|parkdale|brockton/i, 'dufferin'],
  [/grange|baldwin|hospital/i, 'st-patrick'],
  [/garden|moss|downtown yonge/i, 'tmu'],
];

const WIDE = 25 * 0.88,
  AGAIN = 240;

export class Place {
  private road = new Roll('road');
  private big = h('b.big');
  private tag = h('span.tag');
  private small = h('b.small');
  private wall = h('div.hoodwall', null, h('i.band'), this.big, this.tag, this.small, h('i.joints'));
  readonly el = h('div.place', null, this.wall, h('div.plate', null, this.road.el));
  private hood = '';
  private seen = new Map<string, number>();
  private open = 0;
  private clock = 0;
  private tick = 0;
  private cand = { hood: '', t: 0, x: 0, z: 0, road: '', rt: 0 };
  constructor(private ctx: Ctx) {}

  private enter(name: string) {
    const { ctx } = this,
      p = ctx.player.pos,
      own = BORROW.find(([r]) => r.test(name))?.[1],
      last = this.seen.get(name) ?? -1e9,
      first = !this.hood;
    this.hood = name;
    this.seen.set(name, this.clock);
    paintWall(this.wall, own ? SCHEMES[own] : (nearestStation(ctx, p[0], p[2])?.scheme ?? SCHEMES.osgoode));
    const w = nameWidth(name, 0.08);
    this.big.textContent = this.small.textContent = name;
    this.tag.textContent = HOODS[name] ?? '';
    this.big.style.fontSize = `${Math.min(5.2, WIDE / w).toFixed(2)}rem`;
    this.small.style.fontSize = `${Math.min(2.1, WIDE / w).toFixed(2)}rem`;
    if (this.clock - last > AGAIN && !(first && this.clock < 1)) {
      this.open = 3.6;
      this.wall.classList.add('open');
    }
  }

  /** Name of the street the car is really on: at a crossing the one that runs our way, and only after we stayed on it
   *  for a moment. */
  update(real: number) {
    this.clock += real;
    if (this.open > 0 && (this.open -= real) <= 0) this.wall.classList.remove('open');
    if ((this.tick -= real) > 0) return;
    const step = 0.2 - this.tick;
    this.tick = 0.2;
    const { ctx, cand } = this,
      p = ctx.player,
      [x, y, z] = p.pos,
      hit = ctx.city.nearestRoad(x, z, y, 24),
      name = hit?.edge.name ?? '',
      along = hit ? Math.abs(Math.cos(p.yaw - hit.yaw)) : 0;
    if (name && name !== this.road.text && (along > 0.72 || !this.road.text)) {
      cand.rt = cand.road === name ? cand.rt + step : 0;
      cand.road = name;
      if (cand.rt > 0.5 || !this.road.text) this.road.set(abbr(name));
    } else if (name) cand.rt = 0;
    const hood = ctx.city.hoodAt(x, z);
    if (!hood || hood === this.hood) {
      cand.hood = '';
      return;
    }
    if (hood !== cand.hood) Object.assign(cand, { hood, t: 0, x, z });
    else cand.t += step;
    if (!this.hood || (cand.t > 3 && Math.hypot(x - cand.x, z - cand.z) > 120)) {
      cand.hood = '';
      this.enter(hood);
    }
  }

  /** after a jump across town the new place is introduced at once */
  arrive() {
    this.hood = this.road.text = '';
    this.seen.clear();
    this.tick = 0;
  }
}
