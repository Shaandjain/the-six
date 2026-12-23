/** Pause: the platform wall of the nearest real subway station, with the street it lies on underneath, and the menu as
 *  a line down the wall. */
import type { Ctx } from '../game/api';
import { abbr, clock, h, put } from './dom';
import { LineMenu, type Stop } from './linemenu';
import type { Nav, Scope } from './nav';
import type { Screen } from './shell';
import { nearestStation, SCHEMES, wall, wallName } from './wall';

export class Pause implements Screen {
  private menu = new LineMenu('v', 'Pause');
  private info = h('p.now');
  private wall = wall('pause', SCHEMES.osgoode, 'Osgoode', '', { rows: 1.3, fit: 4.1 }, this.menu.el, this.info);
  readonly scope: Scope;
  readonly mode = 'pause' as const;

  get el() {
    return this.wall.el;
  }

  constructor(
    private ctx: Ctx,
    _nav: Nav,
    private stops: () => Stop[],
    back: () => void,
  ) {
    this.scope = { el: this.el, back };
  }

  enter(again: boolean) {
    const { ctx } = this,
      [x, , z] = ctx.player.pos,
      near = nearestStation(ctx, x, z),
      m = ctx.missions;
    if (again) this.menu.relayout();
    else {
      if (near) {
        this.wall.scheme(near.scheme);
        this.wall.rename(wallName(near.poi), near.poi.road ?? '');
      }
      this.menu.set(this.stops(), 1);
    }
    const road = ctx.city.nearestRoad(x, z, undefined, 60)?.edge.name,
      w = ctx.weather.name;
    put(
      this.info,
      `${clock(ctx.r.env.hour)}, ${w}. ${road ? `On ${abbr(road)}, ` : ''}${ctx.city.hoodAt(x, z)}.`,
      h('br'),
      `${m.rank.name}${m.rank.next ? `, ${(m.rank.next - m.xp).toLocaleString('en-CA')} points to the next rank` : ''}`,
    );
  }
}
