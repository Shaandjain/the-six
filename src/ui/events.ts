/** What appears over the road for a moment: the card at a mission's ring, the station wall with its name while the
 *  first shot plays, the three door lamps, the result of a stunt. */
import type { Ctx, MissionDef } from '../game/api';
import type { PlayerInput } from '../game/input';
import { animate, Flag, h, motion, put, Text } from './dom';
import { symbol, token } from './icons';
import { score } from './missions';
import { keycap } from './panel';
import { nearestStation, ride, SCHEMES, wall } from './wall';

const NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

export class Card {
  readonly el = h('div.card.gone', { aria: { live: 'polite' } });
  private off = new Flag(this.el, 'gone');
  private id = '';
  private fill = h('i.fill');
  private v = -1;
  private near = new Text(h('span'));
  constructor(private ctx: Ctx) {}

  update() {
    const o = this.ctx.missions.offer,
      key = o ? o.def.id + this.ctx.input.device : '';
    this.off.set(!o);
    if (!o) {
      this.id = '';
      return;
    }
    if (key !== this.id) {
      this.id = key;
      const d = o.def,
        got = this.ctx.missions.progress[d.id],
        cap = keycap((this.ctx.input as PlayerInput).label('interact'));
      cap.classList.add('holdkey');
      cap.append(this.fill);
      put(
        this.el,
        token(got?.medal ?? null),
        h(
          'div',
          null,
          h('b.st', null, d.title),
          h('p', null, d.blurb),
          h(
            'div.go',
            null,
            h('strong', null, cap, 'Hold to start'),
            got?.best !== undefined
              ? h('span', null, `Best ${score(d, got.best)}${got.medal ? `, ${NAMES[got.medal].toLowerCase()}` : ''}`)
              : this.near.el,
          ),
        ),
      );
    }
    this.near.set(o.dist > 14 ? `Stop at the ring, ${Math.round(o.dist)} m` : '');
    const v = Math.round(Math.min(1, o.hold) * 40) / 40;
    if (v !== this.v) {
      this.v = v;
      this.fill.style.transform = `scaleY(${v})`;
    }
  }
}

/** What a stunt was worth (game-feel.md 12.3): the number large enough to read at full speed, then the stars one after
 *  the other, and the word of whoever was watching. */
export class Score {
  readonly el = h('div.score.gone', { aria: { live: 'polite' } });
  private t = 0;

  /** "124 km/h  ★★☆" as the game writes it: the text and the number of stars, or null for any other notice */
  static read(title: string): [string, number] | null {
    const m = /^(.*?)\s*([★☆]{3})$/.exec(title);
    return m && [m[1], m[2].split('★').length - 1];
  }

  show(text: string, stars: number, note = '', seconds = 4) {
    const [, n = text, unit = ''] = /^([\d.,]+)\s*(.*)$/.exec(text) ?? [];
    this.t = seconds;
    this.el.classList.remove('gone');
    const row = [0, 1, 2].map(i => h('i', { data: { on: i < stars ? '1' : '0' } }, symbol('star')));
    put(
      this.el,
      h(
        `div.num${/^\d/.test(n) ? '' : '.words'}` as 'div',
        null,
        h('b.st', null, n),
        unit && h('span', null, unit),
        h('div.earned', { role: 'img', aria: { label: `${stars} of three stars` } }, row),
      ),
      note && h('p', null, note),
    );
    animate(
      this.el,
      [
        { transform: 'translateY(-1.6rem)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      180,
      'ease-out',
    );
    row.forEach((s, i) =>
      animate(
        s.firstElementChild!,
        [{ transform: 'translateY(110%)' }, { transform: 'none' }],
        220,
        'cubic-bezier(.4,0,.2,1)',
        { delay: motion.reduced ? 0 : 400 + i * 180 },
      ),
    );
  }

  update(real: number) {
    if (this.t > 0 && (this.t -= real) <= 0) this.el.classList.add('gone');
  }
}

/** The mission as a station: its name on the wall of the nearest platform, who asks, what for, and what counts. */
export class Banner {
  private w = wall('banner.gone', SCHEMES.osgoode, '', '', { rows: 1.3, fit: 7.6 });
  private t = 0;
  private on = false;
  readonly el = this.w.el;

  constructor(private ctx: Ctx) {
    ctx.bus.on('mission', e => {
      if (e.phase === 'start') {
        const d = ctx.missions.active;
        if (d) this.show(d);
      } else if (e.phase === 'quit') this.hide();
    });
  }

  show(d: MissionDef) {
    const p = this.ctx.player.pos,
      near = nearestStation(this.ctx, p[0], p[2]);
    this.w.scheme(near?.scheme ?? SCHEMES.osgoode);
    this.w.rename(d.title, d.giver ? `for ${d.giver}` : '');
    put(
      this.w.on,
      h('p.brief', null, d.blurb),
      h(
        'div.targets',
        null,
        (['gold', 'silver', 'bronze'] as const).map(r =>
          h('span', null, token(r), h('b', null, NAMES[r]), score(d, d.medals[r])),
        ),
      ),
    );
    this.el.classList.remove('gone');
    this.on = true;
    this.t = 0;
    void ride(this.el, innerWidth, 0, 520);
  }

  hide() {
    if (!this.on) return;
    this.on = false;
    const e = this.el;
    void ride(e, 0, -innerWidth, 380).then(() => {
      if (!this.on) e.classList.add('gone');
      for (const a of e.getAnimations()) a.cancel();
    });
  }

  /** stays while the opening shot runs, never longer than six seconds */
  update(real: number) {
    if (!this.on) return;
    this.t += real;
    const shot = this.ctx.camera.mode === 'scripted';
    if ((this.t > 1.6 && !shot) || this.t > 6 || this.ctx.missions.countdown !== null) this.hide();
  }
}

/** Three door lamps come on one after the other, then the whole sign turns green. The number and the word say the same
 *  without colour. */
export class Lamps {
  private lamps = [0, 1, 2].map(i => h('i', null, h('b.st', null, String(3 - i))));
  private word = h('b.st.goword', null, 'Go');
  readonly el = h('div.doorlamps.gone', { aria: { live: 'assertive' } }, this.lamps, this.word);
  private last: number | null = null;
  constructor(private ctx: Ctx) {}

  update() {
    const c = this.ctx.missions.countdown;
    if (c === this.last) return;
    this.last = c;
    this.el.classList.toggle('gone', c === null);
    this.el.classList.toggle('go', c === 0);
    if (c !== null) this.lamps.forEach((l, i) => l.classList.toggle('on', c === 0 || i < 4 - c));
  }
}
