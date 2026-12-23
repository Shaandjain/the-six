/** The mission book: a line with one stop per mission on the left, a paper transfer with the details of the chosen one
 *  on the right. The hour it is valid from is punched out at the edge. */
import type { Ctx, MissionDef, MissionMark } from '../game/api';
import { abbr, cased, clock, h, put, unit } from './dom';
import { symbol, token } from './icons';
import type { MapData, MapStyle } from './mapdata';
import type { Nav } from './nav';
import { Panel, type Row } from './panel';
import type { Screen } from './shell';
import { SCHEMES } from './wall';
import { WEATHERS } from './sky';

/** a result in the mission's own words */
export function score(d: Pick<MissionDef, 'metric' | 'unit'>, v: number): string {
  const n = (x: number) => x.toLocaleString('en-CA', { maximumFractionDigits: 1 }),
    u = d.unit ?? '';
  if (d.metric === 'time') {
    const s = Math.round(v * 10) / 10,
      m = Math.floor(s / 60),
      whole = s % 1 < 0.05;
    return `${m}:${(s - m * 60).toFixed(whole ? 0 : 1).padStart(whole ? 2 : 4, '0')}`;
  }
  return u === '$' ? '$' + n(Math.round(v)) : u.startsWith('%') ? `${n(v)} ${u}` : u ? `${n(v)} ${u}` : n(v);
}

const RANKS = ['gold', 'silver', 'bronze'] as const,
  NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

export const where = (ctx: Ctx, p: [number, number, number]) => {
  const road = ctx.city.nearestRoad(p[0], p[2], undefined, 90)?.edge.name,
    hood = ctx.city.hoodAt(p[0], p[2]);
  return [road && abbr(road), hood].filter(Boolean).join(', ');
};

const KINDS: Record<MissionMark['kind'], [name: string, about: string]> = {
  mission: ['Mission', ''],
  race: ['Race', 'Three to six locals who know the way. First one there wins.'],
  trial: ['Time trial', 'You, the clock, and a ghost of your best run.'],
  showcase: ['Showcase', 'One car against something that is not a car.'],
  errand: ['Errand', 'Small, paid, and done within two minutes.'],
  trap: ['Speed trap', 'Gord writes down how fast you pass. Three stars for a number he underlines.'],
  zone: ['Speed zone', 'Average speed from sign to sign.'],
  drift: ['Drift zone', 'Points for going sideways, until the second sign.'],
  jump: ['Jump', 'All four wheels off the ground. The longer, the better.'],
  find: ['Find', 'Something small that most people drive past.'],
};

const PAGES: [string, string, MissionMark['kind'][]][] = [
  ['mission', 'Missions', ['mission']],
  ['race', 'Races', ['race', 'trial', 'showcase']],
  ['street', 'On the street', ['trap', 'zone', 'drift', 'jump']],
  ['find', 'Finds', ['find']],
];

/** the little map on the transfer: two inks on cream paper */
const INK: MapStyle = {
  land: '#f1e9d3',
  building: '#e3d9bf',
  water: '#a8bcc0',
  park: '#d9dab6',
  rail: '#e6dec7',
  square: '#f1e9d3',
  beach: '#e8dcb8',
  transit: 0,
  roads: {
    local: ['#a59c84', 3.4],
    tertiary: ['#6f6857', 5.5],
    main: ['#16130d', 8],
    highway: ['#f1e9d3', 9, '#16130d'],
  },
};

export class Book implements Screen {
  readonly panel: Panel;
  readonly mode = 'pause' as const;
  private slip = h('div.slip');
  private act = h('div.slipact');
  private plan = h('canvas.slipmap', { aria: { hidden: 'true' } });
  private later = 0;
  private shown = '';

  private stars = (n: number) =>
    h(
      'span.stars',
      { aria: { label: `${n} of 3 stars` } },
      [0, 1, 2].map(i => {
        const s = symbol('star');
        s.classList.toggle('on', i < n);
        return s;
      }),
    );

  get el() {
    return this.panel.el;
  }

  get scope() {
    return this.panel.scope;
  }

  constructor(
    private ctx: Ctx,
    nav: Nav,
    back: () => void,
    private go: (id: string) => void,
    private route: (p: MissionMark['pos']) => void,
    private data: () => MapData | null,
  ) {
    this.panel = new Panel(nav, {
      id: 'book',
      name: 'Missions',
      scheme: SCHEMES.king,
      back,
      cap: { fit: 7 },
      tabs: PAGES.map(([a, b]) => [a, b]),
      onTab: id => this.page(id),
      keys: [{ key: 'Enter', text: 'Choose' }],
    });
    this.panel.wall.on.append(h('div.slipwrap', null, this.slip, this.act));
  }

  enter(again: boolean) {
    if (!again) this.panel.show(this.panel.tab || 'mission');
  }

  private page(id: string) {
    const { missions: M } = this.ctx,
      kinds = PAGES.find(p => p[0] === id)![2],
      marks = M.marks.filter(m => kinds.includes(m.kind));
    if (id === 'mission')
      for (const d of M.list)
        if (!marks.some(m => m.id === d.id))
          marks.push({
            id: d.id,
            kind: 'mission',
            title: d.title,
            pos: this.ctx.city.poi(d.start)?.pos ?? [0, 0, 0],
            done: !!M.progress[d.id]?.medal,
            medal: M.progress[d.id]?.medal,
            locked: this.missing(d).length > 0,
          });
    const done = marks.filter(m => m.done).length;
    this.shown = '';
    const rows: Row[] = marks.map((m, i) => {
      const d = M.list.find(x => x.id === m.id),
        best = M.progress[m.id]?.best;
      const el = h(
        `button.row.stoprow${m.locked ? '.locked' : ''}${m.done ? '.done' : ''}${i === 0 ? '.head1' : i === marks.length - 1 ? '.tail1' : ''}` as 'button',
        {
          type: 'button',
          onfocus: () => this.show(m),
          onclick: () => {
            this.show(m);
            this.act.querySelector('button')?.focus({ preventScroll: true });
          },
        },
        h('i.dot'),
        h('span.lab', null, cased(m.title)),
        h('span.res', null, d && best !== undefined ? score(d, best) : ''),
        m.stars !== undefined
          ? this.stars(m.stars)
          : m.locked
            ? symbol('lock')
            : m.kind === 'mission' || m.medal
              ? token(m.medal ?? null)
              : m.done
                ? symbol('check')
                : null,
      );
      return { el, sync() {} };
    });
    this.panel.rest = marks.length ? `${done} of ${marks.length} done.` : '';
    this.panel.fill(
      rows.length
        ? rows
        : [
            {
              el: h('div.row.head', null, h('span.lab', null, 'Nothing here yet. Drive around, it will turn up.')),
              sync() {},
            },
          ],
    );
    if (marks[0]) this.show(marks[0]);
    else {
      // nothing takes the focus on an empty page, so the foot keeps the words of the page before
      this.panel.say('');
      put(this.slip);
      put(this.act);
    }
  }

  private missing(d: MissionDef): string[] {
    const M = this.ctx.missions;
    return (d.unlockAfter ?? [])
      .filter(i => !M.progress[i]?.medal)
      .map(i => cased(M.list.find(x => x.id === i)?.title ?? i));
  }

  private show(m: MissionMark) {
    if (this.shown === m.id) return;
    this.shown = m.id;
    const { ctx } = this,
      M = ctx.missions,
      d = M.list.find(x => x.id === m.id),
      [kind, about] = KINDS[m.kind],
      hour = d?.hour,
      rows: [string, string][] = [[d ? 'From' : 'Where', where(ctx, m.pos) || 'The city']],
      best = M.progress[m.id]?.best,
      open = M.list.filter(x => M.progress[x.id]).length;
    if (hour !== undefined || d?.weather)
      rows.push([
        'Valid',
        [
          hour !== undefined ? clock(hour) : '',
          d?.weather ? WEATHERS.find(w => w[0] === d.weather)?.[1].toLowerCase() : '',
        ]
          .filter(Boolean)
          .join(', '),
      ]);
    if (best !== undefined && d)
      rows.push(['Your best', score(d, best) + (m.medal ? `, ${NAMES[m.medal].toLowerCase()}` : '')]);
    if (m.locked && d) {
      const need = this.missing(d),
        n = Math.max(1, (d.unlockAt ?? 1) - open);
      rows.push(['Opens', need.length ? `after ${need.join(' and ')}` : `after ${n} more mission${n > 1 ? 's' : ''}`]);
    }
    const punched = hour === undefined ? -1 : Math.floor(hour) % 12 || 12;
    put(
      this.slip,
      h(
        'div.hours',
        { aria: { hidden: 'true' } },
        Array.from({ length: 12 }, (_, i) =>
          h(`span${12 - i === punched ? '.hole' : ''}` as 'span', null, String(12 - i)),
        ),
      ),
      h(
        'div.body',
        null,
        h('h2.st', null, m.title),
        h('p.by', null, d?.giver ? `for ${d.giver}` : kind),
        h('p.blurb', null, d?.blurb || about),
        h(
          'dl',
          null,
          rows.map(([a, b]) => [h('dt', null, a), h('dd', null, b)]),
        ),
        d
          ? h(
              'div.targets',
              null,
              RANKS.map(r => h('span', null, token(r), h('b', null, NAMES[r]), score(d, d.medals[r]))),
            )
          : null,
      ),
      this.data() ? this.plan : null,
    );
    this.draw(m.pos);
    const start = d || /race|trial|showcase|errand/.test(m.kind);
    put(
      this.act,
      !m.locked && start
        ? h(
            'button.do',
            { type: 'button', data: { help: 'Takes you to the start and begins.' }, onclick: () => this.go(m.id) },
            'Start now',
          )
        : null,
      m.locked
        ? null
        : h(
            'button.do',
            {
              type: 'button',
              data: {
                help: start
                  ? 'Draws the line on your map. It begins when you get there.'
                  : 'Draws the line on your map.',
              },
              onclick: () => this.route(m.pos),
            },
            'Show me the way',
          ),
    ); // where nothing starts yet, nobody is sent
  }

  /** the blocks round the start, drawn a moment later so that flying through the list stays quick */
  private draw([x, , z]: MissionMark['pos']) {
    // on a low window only a sliver of the map would be left under the words: then the paper ends there. Looked at
    // twice, because the first page is filled before it is on the screen
    const c = this.plan,
      s = this.slip.classList,
      fit = () => {
        s.remove('short');
        s.toggle('short', c.clientWidth > 0 && c.clientHeight < 1.8 * unit.th);
      };
    fit();
    clearTimeout(this.later);
    this.later = window.setTimeout(
      () => {
        fit();
        const data = this.data(),
          d = Math.min(2, devicePixelRatio || 1),
          w = Math.round(c.clientWidth * d),
          ht = Math.round(c.clientHeight * d);
        if (!data || !w) return;
        c.width = w;
        c.height = ht;
        const g = c.getContext('2d', { alpha: false })!,
          k = 0.42 * d * unit.k,
          u = unit.k * d;
        g.setTransform(k, 0, 0, k, w / 2 - x * k, ht * 0.58 - z * k);
        data.draw(g, INK, [x - w / 2 / k, z - (ht * 0.58) / k, x + w / 2 / k, z + (ht * 0.42) / k], k);
        g.setTransform(u, 0, 0, u, w / 2, ht * 0.58);
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(-4, -11, -13, -17, -13, -27);
        g.arc(0, -27, 13, Math.PI, 0);
        g.bezierCurveTo(13, -17, 4, -11, 0, 0);
        g.lineWidth = 5;
        g.strokeStyle = INK.land;
        g.stroke();
        g.fillStyle = '#b3121d';
        g.fill();
        g.beginPath();
        g.arc(0, -27, 5, 0, 7);
        g.fillStyle = INK.land;
        g.fill();
      },
      this.plan.width > 300 ? 90 : 30,
    );
  }
}
