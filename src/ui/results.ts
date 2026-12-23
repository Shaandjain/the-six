/** Results: a platform wall beside the car. Token, what counted, what cost time, and two ways on. */
import type { Ctx, HudApi, Medal, Settings } from '../game/api';
import { animate, h, motion, put } from './dom';
import { token } from './icons';
import { LineMenu } from './linemenu';
import type { Scope } from './nav';
import type { Screen } from './shell';
import { nearestStation, SCHEMES, wall } from './wall';

type Card = Parameters<HudApi['results']>[0];
type Answer = 'retry' | 'continue';

const NAMES: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' },
  EASIER: [string, Partial<Settings>][] = [
    [
      'Sunday driver',
      { gearbox: 'auto', tc: 3, abs: true, stability: 2, steeringAssist: 0.8, brakeAssist: 0.5, line: true },
    ],
  ];

export class Results implements Screen {
  private menu = new LineMenu('v', 'Results');
  private body = h('div.sum');
  private wall = wall('results', SCHEMES.osgoode, 'Results', '', { rows: 1.3, fit: 5.9 }, this.body, this.menu.el);
  readonly scope: Scope;
  private answer: ((a: Answer) => void) | null = null;
  private fails = new Map<string, number>();
  private offered = new Set<string>();

  get el() {
    return this.wall.el;
  }

  constructor(
    private ctx: Ctx,
    private shut: () => void,
  ) {
    this.scope = { el: this.el, back: () => this.reply('continue') };
    ctx.bus.on('mission', e => {
      if (e.phase === 'fail') this.fails.set(e.id, (this.fails.get(e.id) ?? 0) + 1);
      if (e.phase === 'complete' || e.phase === 'quit') this.fails.delete(e.id);
    });
  }

  private reply(a: Answer) {
    const f = this.answer;
    if (!f) return;
    this.answer = null;
    this.shut();
    f(a);
  }

  /** fill the wall; resolves when the player has chosen */
  ask(o: Card): Promise<Answer> {
    const { ctx } = this,
      p = ctx.player.pos,
      near = nearestStation(ctx, p[0], p[2]),
      m = ctx.missions.active,
      medal = (o.medal && o.medal in NAMES ? o.medal : null) as Medal | null,
      failed = !medal && !o.lines.some(l => l[0] === 'Experience');
    this.wall.scheme(near?.scheme ?? SCHEMES.osgoode);
    this.wall.rename(o.title, m && m.title !== o.title ? m.title : '');
    const cost = o.lines.filter(l => /^\d+ s$/.test(l[1])),
      rest = o.lines.filter(l => !cost.includes(l)),
      row = ([a, b]: [string, string]) => h('div.sumrow', null, h('span', null, a), h('b', null, b)),
      rows = [
        ...rest.map(row),
        ...(cost.length ? [h('div.sumrow.head', null, 'What cost you time'), ...cost.map(row)] : []),
      ];
    const coin = token(medal);
    put(
      this.body,
      h(
        'div.medal',
        null,
        coin,
        h('b.st', null, medal ? NAMES[medal] : failed ? 'Sorry for the delay' : 'No medal yet'),
      ),
      rows,
    );
    rows.forEach((e, i) =>
      animate(e, [{ opacity: 0 }, { opacity: 1 }], 160, 'linear', { delay: motion.reduced ? 0 : 420 + i * 90 }),
    );
    if (medal && !motion.reduced)
      animate(
        coin,
        [
          { transform: 'scaleX(0)' },
          { transform: 'scaleX(1)' },
          { transform: 'scaleX(0)' },
          { transform: 'scaleX(1)' },
        ],
        640,
        'cubic-bezier(.2,.6,.3,1)',
        { delay: 200 },
      );
    this.el.style.setProperty('--n', String(rows.length));
    const id = m?.id ?? '',
      easy = failed && (this.fails.get(id) ?? 0) >= 2 && !this.offered.has(id) && !ctx.settings.line;
    const again = { id: 'retry', label: 'Try again', run: () => this.reply('retry') },
      on = { id: 'continue', label: failed ? 'Leave it' : 'Continue', run: () => this.reply('continue') };
    this.el.style.setProperty('--m', easy ? '3' : '2');
    this.menu.set(
      [
        ...(failed ? [again, on] : [on, again]),
        ...(easy
          ? [
              {
                id: 'easy',
                label: `Try as ${EASIER[0][0]}`,
                run: () => {
                  this.offered.add(id);
                  Object.assign(ctx.settings, EASIER[0][1]);
                  this.reply('retry');
                },
              },
            ]
          : []),
      ],
      1,
    );
    return new Promise(f => {
      this.answer = f;
    });
  }

  enter() {
    this.menu.relayout();
  }
}
