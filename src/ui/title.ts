/** Title: the live city above, one platform wall below. The trim band says where and when: the street the film is
 *  driving along, and the clock. */
import type { Ctx } from '../game/api';
import { LineMenu, type Stop } from './linemenu';
import { SCHEMES, wall, type Wall } from './wall';

export class Title {
  readonly wall: Wall;
  readonly menu = new LineMenu('h', 'Main menu');
  private rest = 0;
  private road = '';
  private next = '';

  get el() {
    return this.wall.el;
  }

  constructor(
    private ctx: Ctx,
    stops: Stop[],
  ) {
    this.wall = wall('title', SCHEMES.six, 'The Six', '', {}, this.menu.el);
    this.menu.set(stops, 1.5);
  }

  /** Looked up twice a second; a street counts once it was there two times running, so that crossing one does not name
   *  it. */
  frame(real: number) {
    if ((this.rest -= real) > 0) return;
    this.rest = 0.5;
    const [x, , z] = this.ctx.player.pos,
      name = this.ctx.city.nearestRoad(x, z, undefined, 40)?.edge.name ?? '';
    if (name && name === this.next && name !== this.road) this.wall.rename('The Six', '', (this.road = name));
    this.next = name;
  }
}
