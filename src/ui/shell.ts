/** The stack of screens and the only place in the interface that changes ctx.mode. Screens are walls: going deeper
 *  couples the next wall on at the right and pulls the train left, going back pushes it right again. */
import type { Ctx } from '../game/api';
import { h, wait } from './dom';
import type { Nav, Scope } from './nav';
import { ride } from './wall';

export type Mode = Ctx['mode'];

export interface Screen {
  el: HTMLElement;
  scope: Scope;
  /** what the world does while this screen is on top; default: as before */
  mode?: Mode;
  /** called before it becomes visible, `again` when a deeper screen was closed */
  enter?(again: boolean): void;
  leave?(): void;
  frame?(real: number): void;
  /** full-screen pages fade instead of riding */
  fades?: boolean;
  /** ms this wall takes to pull out into the open */
  slow?: number;
}

export class Shell {
  private stack: { s: Screen; mode: Mode }[] = [];
  private since = 1;
  readonly black = h('div.black', { aria: { hidden: 'true' } });
  /** true while the shell itself changes the mode */
  own = false;

  constructor(
    private ctx: Ctx,
    readonly root: HTMLElement,
    private nav: Nav,
  ) {
    root.append(this.black);
  }

  get top(): Screen | undefined {
    return this.stack[this.stack.length - 1]?.s;
  }

  has(s: Screen) {
    return this.stack.some(x => x.s === s);
  }

  /** a moment after a change the key that caused it is still "just pressed": ignore it */
  get settled() {
    return this.since > 0.2;
  }

  frame(real: number) {
    this.since += real;
    this.top?.frame?.(real);
  }

  go(to: Mode) {
    const from = this.ctx.mode;
    this.since = 0;
    if (from === to) return;
    this.own = true;
    this.ctx.mode = to;
    this.ctx.bus.emit('mode', { from, to });
    this.own = false;
  }

  open(s: Screen) {
    if (this.has(s)) return;
    const old = this.top;
    this.stack.push({ s, mode: s.mode ?? this.ctx.mode });
    s.enter?.(false);
    if (!s.el.isConnected) this.root.insertBefore(s.el, this.black);
    s.el.classList.remove('gone');
    this.go(s.mode ?? this.ctx.mode);
    this.nav.push(s.scope);
    this.swap(old, s, 1);
  }

  close() {
    const x = this.stack.pop();
    if (!x) return;
    const below = this.stack[this.stack.length - 1];
    x.s.leave?.();
    below?.s.el.classList.remove('gone'); /* first: a hidden wall takes no focus */
    below?.s.enter?.(true);
    this.go(below?.mode ?? 'drive');
    this.nav.pop(x.s.scope);
    this.swap(x.s, below?.s, -1);
  }

  /** the game changed its mode by itself (boot straight into driving, a mission started from outside): whatever is open
   *  goes away without ceremony */
  drop() {
    for (const x of this.stack.splice(0).reverse()) {
      x.s.leave?.();
      this.nav.pop(x.s.scope);
      x.s.el.classList.add('gone');
    }
    this.since = 0;
  }

  /** back to driving from however deep */
  closeAll() {
    while (this.stack.length > 1) {
      const x = this.stack.splice(this.stack.length - 2, 1)[0];
      x.s.leave?.();
      this.nav.pop(x.s.scope);
      x.s.el.classList.add('gone');
    }
    this.close();
  }

  private swap(a: Screen | undefined, b: Screen | undefined, dir: 1 | -1) {
    const full = innerWidth,
      wa = a?.el.offsetWidth ?? 0,
      wb = b?.el.offsetWidth ?? 0,
      soft = a?.fades || b?.fades,
      gone = (s: Screen) => {
        if (this.top !== s) s.el.classList.add('gone');
      };
    if (a) {
      const el = a.el;
      if (soft && a.fades)
        void el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(
          x => {
            gone(a);
            x.cancel();
          },
          () => {},
        );
      else
        void ride(el, 0, (b && dir < 0 && !soft ? Math.max(wb, wa) : -wa) * 1.02, b ? 460 : (a.slow ?? 260)).then(
          () => {
            gone(a);
            for (const x of el.getAnimations()) x.cancel();
          },
        );
    }
    if (b) {
      if (soft && b.fades) void b.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      else void ride(b.el, a && !soft && dir > 0 ? (wa > full * 0.9 ? full : wa) : -wb, 0, a ? 460 : 260);
    }
  }

  // ---------------------------------------------------------------- cuts to black
  async fade(to: number, seconds: number) {
    const b = this.black;
    b.style.transition = `opacity ${seconds}s linear`;
    void b.offsetWidth;
    b.style.opacity = String(to);
    b.style.pointerEvents = to > 0.5 ? 'auto' : 'none';
    await wait(seconds * 1000 + 20);
  }
}
