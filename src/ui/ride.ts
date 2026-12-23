/** "Take the subway": while the new neighbourhood loads behind the black, a train runs along the line from the old
 *  station to the new one. */
import type { Ctx, Poi } from '../game/api';
import { animate, h, motion, put, wait } from './dom';
import { nameWidth, wallName } from './wall';

export class Ride {
  readonly el = h('div.ride.gone', { aria: { live: 'polite' } });
  /** resolves when the train has arrived; the picture stays black until then */
  done: Promise<void> | null = null;
  constructor(private ctx: Ctx) {}

  go(from: Poi | null, to: Poi): Promise<void> {
    const far = from ? Math.hypot(from.pos[0] - to.pos[0], from.pos[2] - to.pos[2]) : 2000,
      between = Math.max(0, Math.min(9, Math.round(far / 620) - 1)),
      line = this.lineOf(to),
      n = between + 2,
      train = h('i.train', { style: { '--c': line } }, h('i'), h('i'), h('i'), h('i')),
      rail = h(
        'div.rail',
        { style: { background: line } },
        Array.from({ length: n }, (_, i) =>
          h(`i.dot${i === 0 || i === n - 1 ? '.end' : ''}` as 'i', { style: { left: `${(i / (n - 1)) * 100}%` } }),
        ),
        train,
      ),
      ms = 1500 + between * 130;
    put(
      this.el,
      h('p.next', null, 'Next stop'),
      h(
        'h2.st',
        { style: { fontSize: `${Math.min(9.6, 116 / nameWidth(wallName(to), 0.08)).toFixed(1)}rem` } },
        wallName(to),
      ),
      h('div.track', null, rail, h('span.a', null, from ? wallName(from) : ''), h('span.b', null, wallName(to))),
    );
    this.el.classList.remove('gone');
    this.ctx.audio.play('chime');
    if (motion.reduced) train.style.left = '100%';
    else animate(train, [{ left: '0%' }, { left: '100%' }], ms, 'cubic-bezier(.45,0,.25,1)', { delay: 250 });
    return (this.done = wait(ms + 450).then(() => {
      this.done = null;
    }));
  }

  hide() {
    this.el.classList.add('gone');
  }

  /** colour of the subway line the station lies on */
  private lineOf(p: Poi) {
    let c = '#f8c300',
      d = 1e9;
    for (const l of this.ctx.city.lines)
      if (l.kind === 'subway')
        for (const q of l.parts)
          for (let i = 0; i < q.length; i += 3) {
            const e = Math.hypot(q[i] - p.pos[0], q[i + 2] - p.pos[2]);
            if (e < d) {
              d = e;
              c = l.color;
            }
          }
    return c;
  }
}
