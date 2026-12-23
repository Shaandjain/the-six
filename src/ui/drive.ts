/** The driving display. Four things stay: minimap with place names, gauge, objective, next turn. Everything else
 *  appears for a reason and leaves. DOM writes happen only when a value changes. */
import type { Ctx, WeatherName } from '../game/api';
import type { PlayerInput } from '../game/input';
import { Chain } from './chain';
import { abbr, animate, cased, Flag, h, hug, metres, prefs, put, Text, unit } from './dom';
import { Card, Lamps, Score } from './events';
import { Gauge } from './gauge';
import { Guide } from './guide';
import { arrow, symbol, SYMBOLS, token, weatherIcon } from './icons';
import type { MapData } from './mapdata';
import { Minimap } from './minimap';
import { Place, Roll } from './place';
import { thingFor } from './shelf';

interface Note {
  title: string;
  body?: string;
  seconds: number;
  icon?: string;
}

interface Meter {
  el: HTMLElement;
  fill: HTMLElement;
  label: Text;
  read: Text;
  wide: Flag;
  warn: Flag;
  v: number;
}

const LAMPS = ['TC', 'ABS', 'DRS'] as const;

export class Drive {
  readonly map: Minimap;
  readonly gauge: Gauge;
  readonly guide: Guide;
  readonly chain = new Chain();
  readonly place: Place;
  readonly hints = h('div.hint.gone');
  readonly card: Card;
  readonly lampsBox: Lamps;
  readonly score = new Score();
  readonly el: HTMLElement;
  private dest = h('div.dest');
  private goal = new Roll('goal');
  private far = new Text(h('div.far'));
  private rollsign = h('div.rollsign.gone', null, this.dest, this.goal.el, this.far.el);
  private meters = h('div.meters');
  private rows = new Map<string, Meter>();
  private clock = new Text(h('div.clock.st.gone'));
  private clockWarn = new Flag(this.clock.el, 'warn');
  private turn = h('div.turn.gone');
  private turnRoad = new Text(h('b'));
  private turnDist = new Text(h('span'));
  private turnKey = '';
  private turnArrow = h('i');
  private rank = h('div.rank.gone');
  private notices = h('div.notices', { aria: { live: 'polite' } });
  private queue: Note[] = [];
  private note: HTMLElement | null = null;
  private noteT = 0;
  private sub = h('div.subtitle.gone', { aria: { live: 'polite' } });
  private subT = 0;
  private lamps = LAMPS.map(n => ({ f: new Flag(h(`i.${n.toLowerCase()}` as 'i', null, n), 'on'), t: 0 }));
  private gm = h('canvas.gmeter');
  private tape = h('div.tape.gone', null, h('b', null, 'Rewinding'), h('div.rail', null, h('i.tram')));
  private tapeMax = 1;
  private slow = 0;
  private shown: Record<string, Flag> = {};
  private snow = false;
  /** a wall stands over the left half (results): only the subtitle stays, in the free part */
  covered = false;

  constructor(private ctx: Ctx) {
    this.map = new Minimap(ctx);
    this.gauge = new Gauge(ctx);
    this.guide = new Guide(ctx);
    this.place = new Place(ctx);
    this.card = new Card(ctx);
    this.lampsBox = new Lamps(ctx);
    put(this.turn, this.turnArrow, h('div', null, this.turnRoad.el, this.turnDist.el));
    const lamps = h(
        'div.lamps',
        null,
        this.lamps.map(l => l.f.el),
      ),
      sw = h('div.sw', null, this.place.el, h('div.frame', null, this.map.el)),
      se = h('div.se', null, lamps, this.gm, this.gauge.el);
    const nw = h('div.nw', null, this.rollsign, this.clock.el, this.meters),
      n = h('div.n', null, this.turn, this.chain.el, this.score.el, this.lampsBox.el, this.card.el),
      ne = h('div.ne', null, this.notices, this.rank);
    this.el = h(
      'div.hud',
      null,
      nw,
      n,
      ne,
      sw,
      se,
      h('div.w', null, this.hints),
      h('div.s', null, this.tape, this.sub),
    );
    for (const [k, e, c] of [
      ['nw', nw, 'off'],
      ['n', n, 'off'],
      ['ne', ne, 'off'],
      ['sw', sw, 'off'],
      ['se', se, 'off'],
      ['turn', this.turn, 'off'],
      ['chain', this.chain.el, 'off'],
      ['gm', this.gm, 'off'],
      ['dim', this.el, 'dim'],
      ['snow', this.el, 'snow'],
      ['over', this.el, 'over'],
      ['hint', this.hints, 'off'],
    ] as const)
      this.shown[k] = new Flag(e, c);
    const on = ctx.bus.on;
    on('skill', e => this.chain.skill(e));
    on('chain', e => this.chain.event(e));
    on('rush-hour', e => {
      this.chain.rush = e.on;
    });
    this.chain.onBank = n => {
      if (n >= 1000)
        this.notice(
          n.toLocaleString('en-CA'),
          `Banked, +${Math.min(400, Math.round(n / 100))} experience`,
          2.2,
          'train',
        );
    };
    on('toast', e => {
      const s = prefs.skills && Score.read(e.title);
      if (s) this.score.show(s[0], s[1], e.body, Math.min(5, e.seconds ?? 4));
      else this.notice(e.title, e.body, e.seconds, e.icon);
    });
    on('teleport', () => {
      this.place.arrive();
      this.chain.clear();
    });
    on('rewind', ({ on }) => {
      this.tape.classList.toggle('gone', !on);
      this.tapeMax = Math.max(1, (ctx.player as any).rewinding ?? 1);
    });
  }

  setData(d: MapData) {
    this.map.setData(d);
  }

  /** the first seconds behind the wheel: speed first, then the map, so that neither is lost among the rest
   *  (game-feel.md 16) */
  arrive() {
    for (const [cls, x, late] of [
      ['se', 112, 500],
      ['sw', -112, 1500],
    ] as const)
      animate(
        this.el.querySelector('.' + cls)!,
        [
          { transform: `translateX(${x}%)`, opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { transform: 'none', opacity: 1 },
        ],
        320,
        'cubic-bezier(.2,.7,.15,1)',
        { delay: late, fill: 'backwards' },
      );
  }

  /** At a large scale the corners come close to the middle: tell them how many rem they have (beside the middle column,
   *  and between map and gauge) instead of letting them overlap. */
  resize() {
    const s = this.ctx.settings.hudScale,
      w = Math.min(innerWidth, 2 * innerHeight) / s / unit.px,
      side = w / 2 - 23.1;
    this.el.style.setProperty('zoom', String(s));
    this.el.style.setProperty('--side', side.toFixed(1) + 'rem');
    this.el.style.setProperty('--low', (w - 60.8).toFixed(1) + 'rem');
    this.el.classList.toggle('tight', side < 48);
    this.map.resize(s);
    this.gauge.resize(s);
    this.chain.resize(s);
    this.gm.width = this.gm.height = Math.round(11 * unit.px * s * (devicePixelRatio || 1));
  }

  // ---------------------------------------------------------------- mission strip
  objective(t: string | null) {
    this.rollsign.classList.toggle('gone', !t);
    if (!t) {
      this.far.set('');
      return;
    }
    const m = this.ctx.missions.active?.title ?? '';
    if (this.dest.textContent !== m) this.dest.textContent = m;
    this.dest.classList.toggle('gone', !m);
    this.goal.set(t);
  }

  timer(t: string | null, warn = false) {
    this.clock.el.classList.toggle('gone', t === null);
    if (t !== null) this.clock.set(t);
    this.clockWarn.set(warn);
  }

  position(n: number | null, of?: number) {
    this.rank.classList.toggle('gone', n === null);
    if (n !== null) put(this.rank, h('b.st', null, String(n)), h('span.st', null, of ? '/' + of : ''));
  }

  meter(id: string, label: string | null, value = 0, warn = false) {
    let r = this.rows.get(id);
    if (label === null) {
      r?.el.remove();
      this.rows.delete(id);
      return;
    }
    if (!r) {
      const fill = h('i'),
        lab = new Text(h('span')),
        read = new Text(h('b')),
        el = h('div.meter', { role: 'meter' }, lab.el, read.el, h('div.track', null, fill), symbol('warn'));
      r = { el, fill, label: lab, read, wide: new Flag(el, 'wide'), warn: new Flag(el, 'warn'), v: -1 };
      this.rows.set(id, r);
      this.meters.append(el);
    }
    // "GARDINER, ELEVATED  87 km/h on average": name and reading above the bar
    const [name, read = ''] = label.split(/ {2,}/);
    r.wide.set(!!read);
    r.label.set(read ? cased(name) : name);
    r.read.set(read);
    r.warn.set(warn);
    const v = Math.round(Math.max(0, Math.min(1, value)) * 200) / 200;
    if (v !== r.v) {
      r.v = v;
      r.fill.style.transform = `scaleX(${v})`;
    }
  }

  // ---------------------------------------------------------------- notices one at a time, subtitles
  notice(title: string, body?: string, seconds = 3, icon?: string) {
    this.queue.push({ title, body, seconds, icon });
    if (this.queue.length > 3) this.queue.shift();
    this.noteT = Math.min(this.noteT, 1.2);
  }

  /** Whoever sends a notice may name a drawing. For the rest the words say what it is about. */
  private picture({ icon, title, body = '' }: Note): Node {
    if (icon && SYMBOLS[icon]) return symbol(icon);
    const medal = /^(Gold|Silver|Bronze)$/.exec(title)?.[1].toLowerCase() as 'gold' | 'silver' | 'bronze' | undefined;
    if (medal) return token(medal);
    if (body === 'Weather') return weatherIcon(title.toLowerCase() as WeatherName);
    return (
      thingFor(this.ctx, title) ??
      symbol(
        body === 'New rank'
          ? 'star'
          : /^[+\u2212-]\s?\d/.test(body)
            ? 'warn'
            : /new on the map/.test(`${title} ${body}`)
              ? 'map'
              : this.ctx.missions.active
                ? 'flag'
                : 'pin',
      )
    );
  }

  private nextNote(real: number) {
    if (this.note) {
      if ((this.noteT -= real) > 0) return;
      const e = this.note,
        gone = () => e.remove();
      this.note = null;
      this.noteT = 0.14;
      e.classList.add('old');
      animate(e, [{ transform: 'none' }, { transform: 'translateX(112%)' }], 120, 'ease-in').finished.then(gone, gone);
      return;
    }
    if ((this.noteT -= real) > 0) return;
    const n = this.queue.shift();
    if (!n) {
      this.noteT = 0;
      return;
    }
    const say = (t: string) => this.ctx.missions.list.reduce((a, d) => a.replace(d.title, cased(d.title)), t),
      words = h(
        'div',
        null,
        h('b', null, say(n.title)),
        n.body?.split(' · ').map(t => h('span', null, say(t))),
      );
    this.note = h('div.notice', null, h('div.pict', null, this.picture(n)), words);
    this.noteT = n.seconds;
    this.notices.append(this.note);
    hug(words, 2.4, this.ctx.settings.hudScale);
    animate(this.note, [{ transform: 'translateX(112%)' }, { transform: 'none' }], 180, 'ease-out');
  }

  subtitle(who: string, line: string, seconds: number) {
    const s = this.ctx.settings;
    if (!s.subtitles) return;
    put(this.sub, who ? h('b', null, who) : null, line);
    this.sub.style.fontSize = s.subtitleSize / 10 + 'rem';
    this.sub.classList.remove('gone');
    this.subT = seconds;
    hug(this.sub, 2.9, s.hudScale);
  }

  // ---------------------------------------------------------------- per frame
  update(real: number) {
    const c = this.ctx,
      G = this.guide,
      p = c.player,
      quiet = c.settings.quietHud;
    G.update(real);
    this.place.update(real);
    if (!quiet && prefs.map) {
      this.map.route = G.route;
      this.map.along = G.along;
      this.map.target = G.target;
      this.map.draw(real);
    }
    this.gauge.draw(real);
    this.chain.update(real);
    this.score.update(real);
    this.card.update();
    this.lampsBox.update();
    this.nextNote(real);
    if (this.subT > 0 && (this.subT -= real) <= 0) this.sub.classList.add('gone');
    if (prefs.gMeter && !quiet) this.drawG();
    const tape = (p as any).rewinding ?? 0;
    if (tape > 0)
      (this.tape.lastChild!.firstChild as HTMLElement).style.left = ((tape / this.tapeMax) * 100).toFixed(2) + '%';
    if ((this.slow -= real) > 0) return;
    this.slow = 0.1; // things nobody can follow at 60 Hz
    const u = c.settings.units,
      v = Math.abs(p.speed),
      w = p.wheels,
      tc = c.settings.tc > 0 && p.throttle > 0.4 && Math.max(w[2].slipRatio, w[3].slipRatio) > 0.075 && v > 1,
      abs = c.settings.abs && p.brake > 0.4 && v > 3 && Math.min(w[0].slipRatio, w[1].slipRatio) < -0.075;
    for (const [i, on] of [tc, abs, p.drs > 0.5].entries()) {
      const l = this.lamps[i];
      l.t = on ? 0.3 : l.t - 0.1;
      l.f.set(l.t > 0);
    }
    const t = G.next(),
      show = t && t.dist < Math.max(500, 6 * v) ? t : null,
      key = show ? show.dir + show.road : '';
    this.far.set(G.target && this.goal.text ? metres(G.left, u) : '');
    if (key !== this.turnKey) {
      this.turnKey = key;
      this.turn.classList.toggle('gone', !show);
      if (show) {
        put(this.turnArrow, arrow(show.dir));
        this.turn.classList.toggle('right', show.dir === 'right');
        this.turnRoad.set(abbr(show.road) || 'Side street');
      }
    }
    if (show) this.turnDist.set(show.dist < 25 ? 'Now' : 'in ' + metres(show.dist, u));
    // who is allowed on screen
    const S = this.shown,
      busy = !!c.missions.active,
      film = c.camera.mode === 'cinematic',
      shot = c.camera.mode === 'scripted',
      idle = !busy && !c.missions.offer && v < 8.3 && ((c.input as PlayerInput).idle ?? 0) > 20,
      calm = quiet || film || shot || idle,
      snow = c.r.env.weather.snow > 0.25;
    const over = this.covered;
    if (S.over.set(over)) hug(this.sub, 2.9, c.settings.hudScale);
    S.nw.set(film || quiet || over);
    S.n.set(over || (calm && !c.missions.offer && c.missions.countdown === null));
    S.ne.set(film || quiet || over || !prefs.notices);
    S.sw.set(quiet || film || shot || over || !prefs.map);
    S.se.set(film || shot || over || !prefs.gauge);
    S.turn.set(!prefs.signs);
    S.chain.set(!prefs.skills);
    S.gm.set(!prefs.gMeter || calm);
    S.hint.set(quiet || film || shot || over || !prefs.hints);
    S.dim.set(idle);
    S.snow.set(snow);
    if (snow !== this.snow) {
      this.snow = snow;
      this.gauge.plate = this.chain.plate = snow ? 0.93 : 0.76;
    }
  }

  private drawG() {
    const g = this.gm.getContext('2d')!,
      k = this.gm.width / 11,
      a = this.ctx.player.accel,
      y = this.ctx.player.yaw,
      f = (-Math.sin(y) * a[0] - Math.cos(y) * a[2]) / 9.81,
      l = (Math.cos(y) * a[0] - Math.sin(y) * a[2]) / 9.81;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, 11, 11);
    g.beginPath();
    g.arc(5.5, 5.5, 5.5, 0, 7);
    g.fillStyle = `rgba(10,11,12,${this.snow ? 0.93 : 0.76})`;
    g.fill();
    g.strokeStyle = '#a5a6aa';
    g.lineWidth = 0.14;
    for (const r of [1.6, 3.2, 4.8]) {
      g.beginPath();
      g.arc(5.5, 5.5, r, 0, 7);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0.7, 5.5);
    g.lineTo(10.3, 5.5);
    g.moveTo(5.5, 0.7);
    g.lineTo(5.5, 10.3);
    g.stroke();
    const m = Math.min(1.5, Math.hypot(f, l)),
      q = Math.hypot(f, l) || 1,
      x = 5.5 - (l / q) * m * 3.2,
      z = 5.5 + (f / q) * m * 3.2;
    g.beginPath();
    g.arc(x, z, 0.85, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.arc(x, z, 0.55, 0, 7);
    g.fillStyle = '#f8c300';
    g.fill();
  }

  /** nothing left over from the last mission */
  clear() {
    this.objective(null);
    this.goal.set('');
    this.timer(null);
    this.position(null);
    for (const k of [...this.rows.keys()]) this.meter(k, null);
  }
}
