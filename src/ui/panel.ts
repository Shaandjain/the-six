/** Sub-screens: a platform wall eight tiles wide on the left, the live picture stays visible on the right. One entry is
 *  one row of tiles; the grout separates them. Every row is a single focusable control: up and down walk through the
 *  rows, left and right change the value, Enter or a click uses it. */
import { add, h, put, svg, type Kid } from './dom';
import { SYMBOLS } from './icons';
import type { Nav, Scope } from './nav';
import { wall, type Scheme, type Wall, type WallName } from './wall';

// ---------------------------------------------------------------- key prompts
const PAD: Record<string, string> = {
  Esc: 'B',
  Enter: 'A',
  Q: 'LB',
  E: 'RB',
  'left-right': 'dpad-h',
  'up-down': 'dpad-v',
  arrows: 'dpad',
  Tab: 'X',
  Space: 'A',
};

/** One key cap. Names of drawings (left-right, arrows, dpad, mouse) become pictures, single pad letters a round
 *  button. */
export function keycap(name: string): HTMLElement {
  if (KEYS[name]) return h('span.key', { aria: { label: name } }, svg(`<path d="${KEYS[name]}"/>`, '0 0 24 24', 'sym'));
  const m = /^([ABXY])( button)?$/.exec(name),
    letter = !!m && / button$/.test(name);
  return h(`span.key${letter ? '.round' : ''}` as 'span', null, letter ? m![1] : name);
}

const KEYS: Record<string, string> = {
  'left-right': 'M9 6 3 12l6 6M15 6l6 6-6 6',
  'up-down': 'M6 9l6-6 6 6M6 15l6 6 6-6',
  arrows: 'M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
  dpad: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z',
  'dpad-h': 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7zM5 12h.1M19 12h.1',
  'dpad-v': 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7zM12 5v.1M12 19v.1',
  mouse: 'M6 9a6 6 0 0 1 12 0v6a6 6 0 0 1-12 0zM12 3v6',
  drag: 'M4 12h16M12 4v16M4 12l3-3M4 12l3 3M20 12l-3-3M20 12l-3 3',
  stick: 'M12 14a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM12 14v4M5 21h14M7 18h10',
};

export interface Prompt {
  /** keyboard name; the pad button follows from it */
  key: string;
  text: string;
  run?(): void;
  /** pad name when it differs */
  pad?: string;
}

export function prompts(nav: Nav, list: Prompt[]): HTMLElement {
  const el = h('div.prompts'),
    draw = () =>
      put(
        el,
        list.map(p => {
          const name = nav.device === 'gamepad' ? (p.pad ?? PAD[p.key] ?? p.key) : p.key,
            cap = keycap(/^[ABXY]$/.test(name) && nav.device === 'gamepad' ? name + ' button' : name);
          return h(
            `span.prompt${p.run ? '.live' : ''}${p.text ? '' : '.tight'}` as 'span',
            { onclick: p.run, data: { k: p.key } },
            cap,
            p.text,
          );
        }),
      );
  draw();
  nav.watch(draw);
  return el;
}

// ---------------------------------------------------------------- rows
export interface Row {
  el: HTMLElement;
  /** read the value again */
  sync(): void;
}

interface Base {
  label: string;
  help?: string;
}

export interface SliderDef extends Base {
  get(): number;
  set(v: number): void;
  min: number;
  max: number;
  step: number;
  show(v: number): string;
  /** values that get a tick, e.g. the default */
  mark?: number | number[];
}

export interface ChoiceDef<T = any> extends Base {
  get(): T;
  set(v: T): void;
  options: [T, string][];
}

export interface RunDef extends Base {
  run(row: HTMLElement): void;
  value?(): string;
}

const shell = (cls: string, tag: 'div' | 'button', d: Base, ...ctl: Kid[]) => {
  const el = h(
    `${tag}.row.${cls}` as 'div',
    { tabIndex: 0, data: { help: d.help ?? '' } },
    h('span.lab', null, d.label),
    ...ctl,
  );
  if (tag === 'button') (el as any).type = 'button';
  return el;
};

const arrows = (el: HTMLElement, f: (d: number) => void) =>
  el.addEventListener('nav', e => {
    const d = (e as CustomEvent).detail;
    if (d === 'left' || d === 'right') {
      e.preventDefault();
      f(d === 'left' ? -1 : 1);
    }
  });

/** A line with a station standing at the value. */
export function slider(d: SliderDef): Row {
  const fill = h('i.fill'),
    knob = h('i.knob'),
    line = h(
      'span.line',
      null,
      [d.mark ?? []].flat().map(m => h('i.tick', { style: { left: ((m - d.min) / (d.max - d.min)) * 100 + '%' } })),
      fill,
      knob,
    ),
    val = h('span.val'),
    el = shell('slider', 'div', d, line, val);
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', d.label);
  el.setAttribute('aria-valuemin', String(d.min));
  el.setAttribute('aria-valuemax', String(d.max));
  const sync = () => {
    const v = d.get(),
      u = Math.max(0, Math.min(1, (v - d.min) / (d.max - d.min))) * 100;
    fill.style.width = u + '%';
    knob.style.left = u + '%';
    val.textContent = d.show(v);
    el.setAttribute('aria-valuenow', String(v));
    el.setAttribute('aria-valuetext', d.show(v));
  };
  const put = (v: number) => {
    const n = Math.round(Math.max(d.min, Math.min(d.max, v)) / d.step) * d.step,
      x = +Math.max(d.min, Math.min(d.max, n)).toFixed(4);
    if (x !== d.get()) {
      d.set(x);
      sync();
    }
  };
  arrows(el, s => put(d.get() + s * d.step));
  const at = (e: PointerEvent) => {
    const b = line.getBoundingClientRect();
    put(d.min + ((e.clientX - b.left) / b.width) * (d.max - d.min));
  };
  line.addEventListener('pointerdown', e => {
    line.setPointerCapture(e.pointerId);
    at(e);
  });
  line.addEventListener('pointermove', e => {
    if (line.hasPointerCapture(e.pointerId)) at(e);
  });
  sync();
  return { el, sync };
}

/** Two to five words side by side, the chosen one is screwed on as an enamel plate. Longer lists show one value between
 *  arrows. */
export function choice<T>(d: ChoiceDef<T>): Row {
  const wide = d.options.reduce((a, o) => a + o[1].length + 2.4, 0) > 38,
    opts = wide
      ? []
      : d.options.map(([v, t]) =>
          h(
            'span.opt',
            {
              role: 'radio',
              onclick: (e: Event) => {
                e.stopPropagation();
                d.set(v);
                sync();
              },
            },
            t,
          ),
        ),
    one = h('span.one'),
    el = shell(
      'choice',
      'div',
      d,
      wide
        ? h(
            'span.pick',
            null,
            h('i.prev', {
              onclick: (e: Event) => {
                e.stopPropagation();
                go(-1);
              },
            }),
            one,
            h('i.next', {
              onclick: (e: Event) => {
                e.stopPropagation();
                go(1);
              },
            }),
          )
        : h('span.opts', { role: 'radiogroup' }, opts),
    );
  const at = () => d.options.findIndex(o => o[0] === d.get()),
    sync = () => {
      const k = at();
      opts.forEach((o, i) => {
        o.classList.toggle('on', i === k);
        o.setAttribute('aria-checked', String(i === k));
      });
      one.textContent = d.options[k]?.[1] ?? 'Your own mix';
      el.setAttribute('aria-label', `${d.label}: ${d.options[k]?.[1] ?? 'custom'}`);
    };
  const go = (s: number, wrap = false) => {
    const n = d.options.length,
      k = at(),
      i = wrap ? (k + s + n) % n : Math.max(0, Math.min(n - 1, k + s));
    if (i !== k) {
      d.set(d.options[i][0]);
      sync();
    }
  };
  arrows(el, s => go(s));
  el.addEventListener('click', () => go(1, true));
  sync();
  return { el, sync };
}

export const toggle = (d: Base & { get(): boolean; set(v: boolean): void }): Row =>
  choice<boolean>({
    ...d,
    options: [
      [false, 'Off'],
      [true, 'On'],
    ],
  });

export function run(d: RunDef): Row {
  const val = h('span.val'),
    el = shell('run', 'button', d, val),
    sync = () => {
      val.textContent = d.value?.() ?? '';
    };
  el.addEventListener('click', () => {
    d.run(el);
    sync();
  });
  sync();
  return { el, sync };
}

export const heading = (text: string): Row => ({ el: h('div.row.head', null, h('span.lab', null, text)), sync() {} });
/** running text on the wall, two lines to a tile */
export const prose = (text: string): Row => ({ el: h('div.row.text', null, text), sync() {} });

// ---------------------------------------------------------------- the panel
export interface PanelOptions {
  id: string;
  name: string;
  under?: string;
  scheme: Scheme;
  /** width in tiles, default 8 */
  tiles?: number;
  cap?: WallName;
  tabs?: [id: string, label: string][];
  onTab?(id: string): void;
  keys?: Prompt[];
  back(): void;
}

export class Panel {
  readonly wall: Wall;
  readonly list = h('div.rows');
  readonly scope: Scope;
  private more = h('span.more');
  private help = h('p.help', { aria: { live: 'polite' } });
  private tabs: HTMLElement[] = [];
  private rows: Row[] = [];
  tab = '';
  /** what the foot says while the focused row has nothing to say */
  rest = '';

  get el() {
    return this.wall.el;
  }

  constructor(
    private nav: Nav,
    private o: PanelOptions,
  ) {
    // left and right change a value, Enter uses a button: the foot names the key that the chosen row listens to
    const tiles = o.tiles ?? 8,
      keys = o.keys ?? [],
      both = keys.some(k => k.key === 'left-right'),
      bar =
        o.tabs &&
        h(
          'nav.tabs',
          { style: { '--n': o.tabs.length } },
          h('i.rail'),
          o.tabs.map(([id, label]) => {
            const b = h(
              'span.tab',
              { data: { id }, onclick: () => this.show(id) },
              h('i.dot'),
              h('span.txt', null, label),
            );
            this.tabs.push(b);
            return b;
          }),
        );
    this.wall = wall(
      `panel.${o.id}`,
      o.scheme,
      o.name,
      o.under ?? '',
      { rows: 1.3, fit: tiles - 1.2, ...o.cap },
      bar,
      this.list,
      h(
        'div.foot',
        null,
        this.help,
        this.more,
        prompts(nav, [
          ...keys,
          ...(both ? [{ key: 'Enter', text: 'Choose' }] : []),
          ...(o.tabs
            ? [
                { key: 'Q', text: '', pad: 'LB' },
                { key: 'E', text: 'Next page', pad: 'RB' },
              ]
            : []),
          { key: 'Esc', text: 'Back', run: o.back },
        ]),
      ),
    );
    this.el.style.setProperty('--tiles', String(tiles));
    if (bar) this.el.classList.add('tabbed');
    if (both) this.el.classList.add('both');
    this.el.addEventListener('focusin', e => {
      const t = (e.target as HTMLElement).closest('[data-help]') as HTMLElement | null;
      this.say(t?.dataset.help || this.rest);
      this.el.classList.toggle('press', !!t?.matches('button'));
    });
    this.list.addEventListener('scroll', () => this.count(), { passive: true });
    this.scope = {
      el: this.el,
      back: o.back,
      tab: o.tabs
        ? d => {
            const i = o.tabs!.findIndex(t => t[0] === this.tab),
              n = o.tabs!.length;
            this.show(o.tabs![(i + d + n) % n][0]);
            this.nav.onMove?.();
          }
        : undefined,
    };
  }

  private count() {
    const l = this.list,
      row = l.firstElementChild?.clientHeight || 48,
      n = Math.round((l.scrollHeight - l.clientHeight - l.scrollTop) / row);
    this.more.textContent = n > 0 ? `${n} more below` : '';
  }

  say(t: string) {
    this.help.textContent = t;
  }

  show(id: string) {
    this.tab = id;
    for (const t of this.tabs) t.classList.toggle('on', t.dataset.id === id);
    this.o.onTab?.(id);
    this.list.scrollTop = 0;
    if (this.nav.scope === this.scope) this.nav.focusFirst();
  }

  /** replace the rows */
  fill(rows: Row[]) {
    this.rows = rows;
    this.list.textContent = '';
    add(
      this.list,
      rows.map(r => r.el),
    );
    requestAnimationFrame(() => this.count());
  }

  sync() {
    for (const r of this.rows) r.sync();
  }
}

export const icon = (name: string, cls = 'sym') => svg(`<path d="${SYMBOLS[name] ?? SYMBOLS.pin}"/>`, '0 0 24 24', cls);
