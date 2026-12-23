/** Menu navigation. Every control is a real focusable element, so mouse, keyboard, gamepad and screen readers share one
 *  path: arrows, stick and d-pad move DOM focus to the nearest control in that direction, Enter / A clicks it, Esc / B
 *  goes back. */
import { unit } from './dom';

export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Scope {
  el: HTMLElement;
  /** Esc, B button */
  back?(): void;
  /** Q / E, shoulder buttons */
  tab?(d: -1 | 1): void;
  /** raw sticks and triggers for map and photo mode */
  pad?(p: PadState, real: number): void;
  /** where focus starts */
  first?: string;
  /** arrows are not for focus here */
  free?: boolean;
  /** the movement keys and the A button belong to the screen itself (photo mode) */
  hands?: boolean;
}

export interface PadState {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
  /** buttons that went down this frame */
  hit: Set<number>;
  held: (i: number) => boolean;
}

const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),[tabindex="0"]',
  dead = (v: number) => {
    const a = Math.abs(v);
    return a < 0.16 ? 0 : Math.sign(v) * ((a - 0.16) / 0.84) ** 1.4;
  };

export class Nav {
  /** last thing the player touched: decides which prompts are shown and whether the focus ring is */
  device: 'keyboard' | 'mouse' | 'gamepad' = 'keyboard';
  /** true while a key is being chosen for a control: the menu must not react */
  frozen = false;
  onMove?: () => void;
  onConfirm?: () => void;
  onBack?: () => void;
  private stack: Scope[] = [];
  private down: boolean[] = [];
  private rep = { d: null as Dir | null, t: 0 };
  private memory = new WeakMap<HTMLElement, HTMLElement>();
  private watchers: (() => void)[] = [];

  constructor(private root: HTMLElement) {
    addEventListener('keydown', e => this.key(e));
    addEventListener(
      'pointermove',
      e => {
        if (e.movementX || e.movementY) this.use('mouse');
      },
      { passive: true },
    );
    addEventListener('pointerdown', () => this.use('mouse'), { passive: true });
    addEventListener('keyup', e => {
      if (this.scope && e.code === 'Space' && !(document.activeElement as HTMLElement | null)?.dataset?.typing)
        e.preventDefault();
    }); // some browsers click a button again when Space is released
    // hover focuses, so the highlighted item is always the one a click, Enter or A would run
    root.addEventListener('pointerover', e => {
      const t = (e.target as Element).closest?.(FOCUSABLE) as HTMLElement | null;
      if (
        t &&
        this.scope?.el.contains(t) &&
        t.dataset.hover !== 'no' &&
        document.activeElement !== t &&
        !(document.activeElement as any)?.dataset?.typing
      )
        t.focus({ preventScroll: true });
    });
  }

  get scope(): Scope | undefined {
    return this.stack[this.stack.length - 1];
  }

  push(s: Scope) {
    const prev = this.scope;
    if (prev && prev.el.contains(document.activeElement))
      this.memory.set(prev.el, document.activeElement as HTMLElement);
    this.stack = this.stack.filter(x => x !== s);
    this.stack.push(s);
    this.focusFirst();
  }

  pop(s: Scope) {
    this.stack = this.stack.filter(x => x !== s);
    const t = this.scope;
    if (t) {
      const m = this.memory.get(t.el);
      m?.isConnected ? m.focus({ preventScroll: true }) : this.focusFirst();
    } else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  focusFirst() {
    const s = this.scope;
    if (!s) return;
    const el =
      (s.first && s.el.querySelector<HTMLElement>(s.first)) ||
      s.el.querySelector<HTMLElement>('[data-first]') ||
      s.el.querySelector<HTMLElement>(FOCUSABLE);
    el?.focus({ preventScroll: true });
  }

  use(d: Nav['device']) {
    if (d === this.device) return;
    this.device = d;
    this.root.dataset.device = d;
    for (const f of this.watchers) f();
  }

  /** redraw key prompts when the player changes from keyboard to gamepad */
  watch(f: () => void) {
    this.watchers.push(f);
  }

  private key(e: KeyboardEvent) {
    const s = this.scope,
      el = document.activeElement as HTMLElement | null;
    if (this.frozen) return;
    this.use('keyboard');
    if (!s || e.metaKey || e.ctrlKey || e.altKey) return;
    if (el?.dataset.typing) {
      if (e.code === 'Escape' || e.code === 'Enter') {
        el.blur();
        this.move('down', el);
      }
      e.stopPropagation();
      return;
    }
    const d = (
      {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
        KeyW: 'up',
        KeyS: 'down',
        KeyA: 'left',
        KeyD: 'right',
      } as Record<string, Dir>
    )[e.code];
    if (d && !s.free) {
      this.move(d);
      e.preventDefault();
    } else if (e.code === 'Escape' || e.code === 'Backspace') {
      if (!e.repeat) {
        this.onBack?.();
        s.back?.();
      }
      e.preventDefault();
    } else if ((e.code === 'KeyQ' || e.code === 'KeyE') && s.tab && !e.repeat) {
      s.tab(e.code === 'KeyQ' ? -1 : 1);
      e.preventDefault();
    } else if ((e.code === 'Enter' || e.code === 'Space') && !s.hands && el && s.el.contains(el)) {
      if (!e.repeat) {
        this.onConfirm?.();
        el.click();
      }
      e.preventDefault();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      const l = this.list();
      const i = l.indexOf(el!);
      l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length]?.focus();
    }
  }

  private list() {
    return this.scope
      ? [...this.scope.el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
          e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed',
        )
      : [];
  }

  /** Nearest control in a direction. A control may keep the key for itself (sliders, pickers) by cancelling the 'nav'
   *  event. */
  move(d: Dir, from = document.activeElement as HTMLElement | null) {
    const list = this.list();
    if (!list.length) {
      if (d === 'up' || d === 'down')
        this.scope?.el.querySelector('.rows')?.scrollBy({ top: unit.th * (d === 'up' ? -2 : 2), behavior: 'smooth' });
      return;
    }
    if (!from || !list.includes(from)) {
      this.focusFirst();
      return;
    }
    if (!from.dispatchEvent(new CustomEvent('nav', { detail: d, cancelable: true, bubbles: true }))) return;
    const a = from.getBoundingClientRect(),
      v = d === 'up' || d === 'down',
      sgn = d === 'down' || d === 'right' ? 1 : -1;
    let best: HTMLElement | null = null,
      bs = Infinity;
    for (const el of list) {
      if (el === from) continue;
      const b = el.getBoundingClientRect(),
        dx = b.x + b.width / 2 - a.x - a.width / 2,
        dy = b.y + b.height / 2 - a.y - a.height / 2,
        along = (v ? dy : dx) * sgn;
      if (along < 4) continue;
      const gap = v ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom),
        off = Math.abs(v ? dx : dy),
        sc = along + gap * 4 + off * 0.35;
      if (sc < bs) {
        bs = sc;
        best = el;
      }
    }
    if (best) {
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      this.onMove?.();
    }
  }

  /** once per frame: gamepads have no events */
  update(real: number) {
    const p = navigator.getGamepads?.().find(x => x && x.connected && x.mapping === 'standard');
    if (!p) return;
    const hit = new Set<number>();
    p.buttons.forEach((b, i) => {
      const on = b.pressed || b.value > 0.5;
      if (on && !this.down[i]) hit.add(i);
      this.down[i] = on;
    });
    const st: PadState = {
      lx: dead(p.axes[0]),
      ly: dead(p.axes[1]),
      rx: dead(p.axes[2]),
      ry: dead(p.axes[3]),
      lt: p.buttons[6]?.value ?? 0,
      rt: p.buttons[7]?.value ?? 0,
      hit,
      held: i => !!this.down[i],
    };
    if (hit.size || Math.abs(st.lx) + Math.abs(st.ly) + Math.abs(st.rx) + Math.abs(st.ry) > 0.25) this.use('gamepad');
    const s = this.scope;
    if (!s || this.frozen) return;
    const d: Dir | null =
      this.down[12] || (!s.free && st.ly < -0.5)
        ? 'up'
        : this.down[13] || (!s.free && st.ly > 0.5)
          ? 'down'
          : this.down[14] || (!s.free && st.lx < -0.5)
            ? 'left'
            : this.down[15] || (!s.free && st.lx > 0.5)
              ? 'right'
              : null;
    if (d !== this.rep.d) {
      this.rep = { d, t: 0.36 };
      if (d) this.move(d);
    } else if (d && (this.rep.t -= real) < 0) {
      this.rep.t = 0.09;
      this.move(d);
    }
    if (hit.has(0) && !s.hands) {
      const el = document.activeElement as HTMLElement | null;
      if (el && s.el.contains(el)) {
        this.onConfirm?.();
        el.click();
      }
    }
    if (hit.has(1)) {
      this.onBack?.();
      s.back?.();
    }
    if (hit.has(4)) s.tab?.(-1);
    if (hit.has(5)) s.tab?.(1);
    s.pad?.(st, real);
  }
}
