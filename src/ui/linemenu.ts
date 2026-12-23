/** A menu drawn as a transit line: every choice is a stop, a streetcar stands at the chosen one. */
import { h, svg, unit } from './dom';

export interface Stop {
  id: string;
  label: string;
  run(): void;
  off?: boolean;
}

/** Side view of a red and white low-floor streetcar, 112 x 34: slanted nose, dark window band, bellows between the
 *  sections */
export const tramSvg = () =>
  svg(
    `<path d="M50 6 58 1l8 5M46 6h24" fill="none" stroke="#0d0d0e" stroke-width="1.6"/><path d="M7 7h98q2.4 0 3.2 2.4L111 20v9.4H1V20L3.8 9.4Q4.600 7 7 7z" fill="#c8202a"/><path d="M6.400 9.400h99.200l2.200 8.800H4.200z" fill="#0d0d0e"/><path d="M1 24.200h110v5.200H1z" fill="#f6f4ec"/><g fill="#8fa3ad"><path d="M7.600 10.800h7v6H6.100z"/><path d="M17 10.800h9.500v6H17zM42 10.800h9.500v6H42zM60.500 10.800H70v6h-9.500zM85.500 10.800H95v6h-9.500z"/><path d="M97.400 10.800h7l1.500 6h-8.500z"/></g><path d="M29 9.400h9.600v18.400H29zM73.400 9.400H83v18.400h-9.600z" fill="#0d0d0e"/><path d="M33.800 9.400v18.400M78.200 9.400v18.400" stroke="#c8202a" stroke-width="1" fill="none"/><path d="M55 7h2.400v22.400H55z" fill="#47474c"/><path d="M12 29.400h16v3H12zM84 29.400h16v3H84z" fill="#0d0d0e"/>`,
    '0 0 112 34',
  );

/** Front view, 26 x 34, for lines that run down a wall */
const frontSvg = () =>
  svg(
    `<path d="M7 4 13 .8 19 4" fill="none" stroke="#0d0d0e" stroke-width="1.6"/><path d="M4 4h18q2.400 0 2.600 2.400L25.400 20v11H.6V20L1.400 6.400Q1.600 4 4 4z" fill="#c8202a"/><path d="M4.200 6.200h17.600l1 12.600H3.200z" fill="#0d0d0e"/><path d="M6.600 7.200h12.800v2.700H6.600z" fill="#f8c300"/><path d="M.6 25h24.800v3.200H.6z" fill="#f6f4ec"/><g fill="#f6f4ec"><circle cx="5" cy="21.800" r="1.700"/><circle cx="21" cy="21.800" r="1.700"/></g><path d="M4 31h5v2.400H4zM17 31h5v2.400h-5z" fill="#0d0d0e"/>`,
    '0 0 26 34',
  );

export class LineMenu {
  readonly el: HTMLElement;
  private tram: HTMLElement;
  private items: { s: Stop; b: HTMLButtonElement }[] = [];

  constructor(
    readonly dir: 'h' | 'v',
    private label: string,
  ) {
    this.tram = h('div.tram', null, dir === 'h' ? tramSvg() : frontSvg());
    this.el = h(`nav.lines.${dir}` as 'nav', { aria: { label } });
  }

  /** pitch: tiles between stops (h) or rows (v) */
  set(stops: Stop[], pitch = 1) {
    this.el.textContent = '';
    this.items = [];
    const rail = h('div.rail');
    this.el.append(rail);
    stops.forEach((s, i) => {
      const b = h(
        'button.stop',
        {
          type: 'button',
          disabled: !!s.off,
          data: { id: s.id, ...(i ? {} : { first: '1' }) },
          onclick: () => s.run(),
          onfocus: () => this.stand(i),
        },
        h('i.dot'),
        h('span.txt', null, s.label),
      );
      if (this.dir === 'h') {
        b.style.setProperty('--pitch', `calc(var(--tw) * ${pitch})`);
        b.style.left = `calc(var(--tw) * ${pitch * i})`;
      } else b.style.top = `calc(var(--th) * ${pitch * i})`;
      this.items.push({ s, b });
      this.el.append(b);
    });
    if (this.dir === 'h') rail.style.left = `calc(var(--tw) * ${pitch / 2})`;
    else {
      rail.style.top = 'calc(var(--th) * .5)';
      rail.style.height = `calc(var(--th) * ${pitch * (stops.length - 1)})`;
    }
    this.el.append(this.tram);
    this.pitch = pitch;
    this.stand(0, true);
  }

  private pitch = 1;
  private at = 0;

  private stand(i: number, now = false) {
    this.at = i;
    const th = this.el.isConnected
      ? parseFloat(getComputedStyle(this.el).getPropertyValue('--th')) || unit.th
      : unit.th;
    if (now) this.tram.style.transition = 'none';
    this.tram.style.transform =
      this.dir === 'h'
        ? `translate(${(i + 0.5) * this.pitch * th * 2 - 6.6 * unit.px}px, ${-3.86 * unit.px}px)`
        : `translate(${0.8 * unit.px}px, ${(i * this.pitch + 0.5) * th - 1.9 * unit.px}px)`;
    if (now) {
      void this.tram.offsetWidth;
      this.tram.style.transition = '';
    }
  }

  relayout() {
    this.stand(this.at, true);
  }
}
