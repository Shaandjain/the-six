/** Time and weather. A 24-hour dial with noon at the top: the sun is dragged along the ring, the band shows day, low
 *  sun, blue hour and night of the chosen date. The city beside the wall follows at once. Real dates matter here: twice
 *  a year the sun sets exactly down the east-west streets. */
import type { Ctx, WeatherName } from '../game/api';
import { DEG } from '../core/math';
import { sunPosition } from '../render/env';
import { clock, h, prefs, svg, Text } from './dom';
import { weatherIcon } from './icons';
import type { Nav } from './nav';
import { choice, Panel, run, slider, type Row } from './panel';
import type { Screen } from './shell';
import { SCHEMES } from './wall';

export const WEATHERS: [WeatherName, string][] = [
  ['clear', 'Clear'],
  ['cloudy', 'Cloudy'],
  ['overcast', 'Overcast'],
  ['rain', 'Rain'],
  ['wet', 'After rain'],
  ['fog', 'Fog'],
  ['snow', 'Snow'],
];

const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const dateName = (doy: number) => {
  let d = Math.max(1, Math.min(365, Math.round(doy))),
    m = 0;
  while (d > DAYS[m]) d -= DAYS[m++];
  return `${d} ${MONTHS[m]}`;
};

/** height of the sun in degrees */
export const height = (hour: number, doy: number) =>
  Math.asin(Math.max(-1, Math.min(1, sunPosition(hour, doy)[1]))) / DEG;

/** what a person would call this light */
export function light(hour: number, doy: number) {
  const e = height(hour, doy);
  return e < -8
    ? 'Night'
    : e < -0.8
      ? hour < 12
        ? 'Dawn'
        : 'Blue hour'
      : e < 8
        ? 'Golden hour'
        : hour < 11
          ? 'Morning'
          : hour < 14.2
            ? 'Midday'
            : 'Afternoon';
}

/** sunrise and sunset in local time; `off` = degrees between the setting sun and the line of the streets */
export function sunTimes(doy: number) {
  const find = (a: number, b: number) => {
      for (let i = 0; i < 22; i++) {
        const m = (a + b) / 2;
        height(m, doy) > -0.83 === height(b, doy) > -0.83 ? (b = m) : (a = m);
      }
      return (a + b) / 2;
    },
    set = find(13.3, 23),
    s = sunPosition(set, doy);
  return { rise: find(13.3, 3), set, off: Math.atan2(s[2], -s[0]) / DEG };
}

const BAND: [below: number, colour: string][] = [
  [-8, '#1b1d24'],
  [-0.8, '#3f5f92'],
  [8, '#e8862f'],
  [91, '#cfe3ee'],
];

const R1 = 100,
  R0 = 78,
  P = (hour: number, r: number) => {
    const a = ((hour - 12) / 24) * 2 * Math.PI;
    return `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
  };

export class Sky implements Screen {
  readonly panel: Panel;
  readonly mode = 'pause' as const;
  private band = svg('', '-112 -112 224 224', 'ring');
  private hand: SVGGElement;
  private dial: HTMLElement;
  private time = new Text(h('b.st'));
  private name = new Text(h('strong'));
  private facts = new Text(h('p'));
  private tiles: HTMLElement[] = [];
  private drawn = -1;
  private grabbed = false;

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
  ) {
    const { ctx: c } = this,
      env = c.r.env;
    this.dial = h(
      'div.dial',
      {
        tabIndex: 0,
        role: 'slider',
        data: { first: '1', help: 'Left and right move the sun by ten minutes, or drag it round.' },
        aria: { label: 'Time of day', valuemin: 0, valuemax: 24 },
      },
      this.band,
    );
    this.hand = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    this.panel = new Panel(nav, {
      id: 'sky',
      name: 'Time',
      under: 'and weather',
      scheme: SCHEMES.christie,
      back,
      cap: { fit: 3 },
      keys: [{ key: 'left-right', text: 'Change' }],
    });
    this.panel.wall.on.append(h('div.sunset', null, this.time.el, this.name.el, this.facts.el), this.dial);
    this.dial.addEventListener('nav', e => {
      const d = (e as CustomEvent).detail;
      if (d === 'left' || d === 'right') {
        e.preventDefault();
        this.turn(env.hour + (d === 'left' ? -1 : 1) / 6);
      }
    });
    const at = (e: PointerEvent) => {
      const b = this.dial.getBoundingClientRect();
      this.turn(
        12 + (Math.atan2(e.clientX - b.x - b.width / 2, b.y + b.height / 2 - e.clientY) / Math.PI) * 12,
        1 / 60,
      );
    };
    this.dial.addEventListener('pointerdown', e => {
      this.dial.setPointerCapture(e.pointerId);
      this.grabbed = true;
      at(e);
    });
    this.dial.addEventListener('pointermove', e => {
      if (this.grabbed) at(e);
    });
    for (const k of ['pointerup', 'pointercancel'])
      this.dial.addEventListener(k, () => {
        this.grabbed = false;
      });
    this.panel.scope.pad = p => {
      if (Math.hypot(p.rx, p.ry) > 0.75) this.turn(12 + (Math.atan2(p.rx, -p.ry) / Math.PI) * 12, 1 / 60);
    }; // the right stick points at the sun
    const sky: Row = {
      el: h(
        'div.tiles',
        { role: 'radiogroup', aria: { label: 'Weather' } },
        WEATHERS.map(([id, label]) => {
          const b = h(
            'button.tilebtn',
            {
              type: 'button',
              role: 'radio',
              data: {
                help: 'The ground follows more slowly than the sky: streets need time to dry, snow needs time to lie.',
              },
              onclick: () => {
                c.weather.set(id, 2.5);
                this.sync();
              },
            },
            weatherIcon(id),
            h('span', null, label),
          );
          this.tiles.push(b);
          return b;
        }),
      ),
      sync: () =>
        WEATHERS.forEach(([id], i) => {
          this.tiles[i].classList.toggle('on', id === c.weather.name);
          this.tiles[i].setAttribute('aria-checked', String(id === c.weather.name));
        }),
    };
    this.panel.fill([
      slider({
        label: 'Date',
        help: 'Moves sunrise and sunset. The two marks are the days when the sun sets straight down the streets.',
        min: 1,
        max: 365,
        step: 1,
        mark: [47, 298],
        show: dateName,
        get: () => env.doy,
        set: v => {
          env.doy = v;
          this.sync();
        },
      }),
      run({
        label: 'Put the sun at the end of Queen Street',
        help: 'Around 16 February and 25 October it sets exactly in line with the streets. Look west.',
        run: () => {
          const d = Math.abs(env.doy - 47) < Math.abs(env.doy - 298) ? 47 : 298;
          env.doy = d;
          this.turn(sunTimes(d).set - 0.32, 1 / 60);
          this.panel.sync();
        },
      }),
      sky,
      choice<number>({
        label: 'A day lasts',
        help: 'How long the sun takes to go round once while you drive.',
        options: DAY,
        get: () => c.weather.dayRate,
        set: v => {
          c.weather.dayRate = v;
          prefs.dayRate = v;
        },
      }),
    ]);
  }

  enter() {
    this.sync();
  }

  frame() {
    this.show();
  }

  private turn(hour: number, grid = 1 / 6) {
    const x = Math.round(hour / grid) * grid;
    this.ctx.weather.setHour(x);
    this.show();
  }

  private sync() {
    this.panel.sync();
    this.show();
  }

  /** redraws the ring when the date changed, otherwise only turns the hand */
  private show() {
    const { hour, doy } = this.ctx.r.env;
    if (this.drawn !== doy) {
      this.drawn = doy;
      this.paint(doy);
    }
    const e = height(hour, doy),
      day = e > -0.8,
      name = light(hour, doy);
    this.time.set(clock(hour));
    this.name.set(name);
    this.hand.setAttribute('transform', `rotate(${(((hour - 12) / 24) * 360).toFixed(2)})`);
    this.hand.setAttribute('class', day ? 'sun' : 'moon');
    this.dial.setAttribute('aria-valuenow', hour.toFixed(2));
    this.dial.setAttribute('aria-valuetext', `${clock(hour)}, ${name}`);
  }

  private paint(doy: number) {
    const cls = (h: number) => BAND.findIndex(b => height(h, doy) < b[0]),
      STEP = 1 / 12;
    let out = '',
      from = 0,
      k = cls(STEP / 2);
    for (let i = 1; i <= 288; i++) {
      const n = i < 288 ? cls((i + 0.5) * STEP) : -1;
      if (n === k) continue;
      const a = from * STEP,
        b = i * STEP;
      out += `<path fill="${BAND[k][1]}" d="M${P(a, R1)}A${R1} ${R1} 0 ${b - a > 12 ? 1 : 0} 1 ${P(b, R1)}L${P(b, R0)}A${R0} ${R0} 0 ${b - a > 12 ? 1 : 0} 0 ${P(a, R0)}z"/>`;
      from = i;
      k = n;
    }
    for (let i = 0; i < 24; i++)
      out += `<path class="${i % 3 ? 'm' : 'h'}" d="M${P(i, R0 - 1)}L${P(i, R0 - (i % 3 ? 4.5 : 7))}"/>`;
    for (let i = 0; i < 24; i += 3) {
      const [x, y] = P(i, R0 - 17)
        .split(' ')
        .map(Number);
      out += `<text x="${x}" y="${y + 3.9}">${i}</text>`;
    }
    this.band.innerHTML = `<circle class="face" r="${R1 + 3}"/>${out}`;
    this.hand.innerHTML = `<path d="M0 0V-46"/><circle r="6"/><circle class="disc" cy="${-(R0 + R1) / 2}" r="13"/><circle class="bite" cx="4.500" cy="${-(R0 + R1) / 2 - 2.5}" r="8.500"/>`;
    this.band.append(this.hand);
    const t = sunTimes(doy),
      a = Math.round(Math.abs(t.off));
    this.facts.set(`Sunrise ${clock(t.rise)}\nSunset ${clock(t.set)}${a < 2 ? '\nstraight down Queen Street' : ''}`);
  }
}

export const DAY: [number, string][] = [
  [0, 'Stands still'],
  [0.1, '4 hours'],
  [0.25, '96 min'],
  [0.5, '48 min'],
  [1, '24 min'],
  [2, '12 min'],
];
