/** Keyboard and gamepad become the same smooth analogue controls. Keys are read in the fixed step, so a press reaches
 *  the wheels within one frame, and the smoothing is solved exactly, so it feels the same at 30 and at 120 frames per
 *  second. No DOM access while importing: the tests load this file in Node. */
import { clamp, damp, lerp } from '../core/math';
import type { Action, Ctx, InputApi } from './api';

/** Turns on/off keys into the movement of a hand on a wheel: critically damped, so a tap gives a nudge, a hold goes to
 *  the stop and nothing overshoots. */
export class KeyAxis {
  x = 0;
  v = 0;

  step(target: number, omega: number, dt: number) {
    const e = this.x - target,
      c = this.v + omega * e,
      k = Math.exp(-omega * dt);
    this.x = target + (e + c * dt) * k;
    this.v = (this.v - omega * c * dt) * k;
    return this.x;
  }
}

/** How quickly the steering hand moves: brisk in town, calmer at speed, quickest when the player reverses or lets go.
 *  Half way after 1.7 / omega seconds, 90 % after 3.9 / omega. */
export const steerOmega = (raw: number, x: number, speed: number) => {
  const fast = clamp((speed - 14) / 42);
  return raw === 0 ? lerp(17, 13, fast) : raw * x < -0.02 ? lerp(20, 14, fast) : lerp(16, 12.5, fast);
};

/** Pedal feet, 1/s: throttle on/off, brake on/off */
export const FEET = { gas: [19, 32], stop: [23, 40] } as const;

export type Bind = Action | 'steerLeft' | 'steerRight' | 'throttle' | 'brake' | 'handbrake';
const STORE = 'the-six.keys.v2';

/** Keyboard codes (KeyboardEvent.code) and gamepad buttons: Pad0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9
 *  Menu, 10 and 11 stick clicks, 12 to 15 pad up, down, left, right */
export const defaultKeys = (mac: boolean): Record<Bind, string[]> => ({
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  throttle: ['KeyW', 'ArrowUp', 'Pad7'],
  brake: ['KeyS', 'ArrowDown', 'Pad6'],
  handbrake: ['Space', 'Pad0'],
  // Ctrl + W closes the tab everywhere except on a Mac, so the Ctrl gear key only exists there
  shiftUp: ['KeyE', 'ShiftLeft', 'Pad1'],
  shiftDown: mac ? ['KeyQ', 'ControlLeft', 'Pad2'] : ['KeyQ', 'Pad2'],
  camera: ['KeyC', 'Pad5'],
  lookBack: ['KeyX', 'Pad4'],
  horn: ['KeyH', 'Pad10'],
  lights: ['KeyL', 'Pad13'],
  drs: ['KeyF', 'Pad11'],
  reset: ['KeyT'],
  rewind: ['KeyR', 'Pad3'],
  map: ['KeyM', 'Pad8'],
  pause: ['Escape', 'Pad9'],
  photo: ['KeyP', 'Pad12'],
  radio: ['KeyK', 'Pad15'],
  interact: ['KeyE', 'Enter', 'Pad2'],
  toggleGI: ['KeyG'],
  splitGI: ['KeyB'],
  debug: ['F3', 'Backquote'],
  timeForward: ['KeyN'],
  weatherNext: ['KeyV'],
  indicatorLeft: ['Comma', 'Pad14'],
  indicatorRight: ['Period'],
  confirm: ['Enter', 'Space', 'Pad0'],
  back: ['Escape', 'Backspace', 'Pad1'],
  up: ['ArrowUp', 'KeyW', 'Pad12'],
  down: ['ArrowDown', 'KeyS', 'Pad13'],
  left: ['ArrowLeft', 'KeyA', 'Pad14'],
  right: ['ArrowRight', 'KeyD', 'Pad15'],
});

const XBOX = [
    'A button',
    'B button',
    'X button',
    'Y button',
    'LB',
    'RB',
    'LT',
    'RT',
    'View',
    'Menu',
    'Left stick',
    'Right stick',
    'D-pad up',
    'D-pad down',
    'D-pad left',
    'D-pad right',
  ],
  SONY = [
    'Cross',
    'Circle',
    'Square',
    'Triangle',
    'L1',
    'R1',
    'L2',
    'R2',
    'Create',
    'Options',
    'L3',
    'R3',
    'D-pad up',
    'D-pad down',
    'D-pad left',
    'D-pad right',
  ];

const NAMES: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Right shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Right ctrl',
  AltLeft: 'Alt',
  AltRight: 'Right alt',
  Escape: 'Esc',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Tab: 'Tab',
  ArrowUp: 'Up arrow',
  ArrowDown: 'Down arrow',
  ArrowLeft: 'Left arrow',
  ArrowRight: 'Right arrow',
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
};

const isPad = (c: string) => c.startsWith('Pad'),
  LIGHTS = 13,
  LEFT = 14,
  HOLD = 0.6;

interface Pulse {
  strong: number;
  weak: number;
  left: number;
  right: number;
  until: number;
}

export class PlayerInput implements InputApi {
  name = 'input';
  steer = 0;
  throttle = 0;
  brake = 0;
  handbrake = 0;
  look = { x: 0, y: 0 };
  device: 'keyboard' | 'gamepad' = 'keyboard';
  /** raw look movement since the last frame in radians (mouse drag, right stick), for free cameras */
  drag = { x: 0, y: 0 };
  /** seconds since the player last touched anything */
  idle = 0;
  keys: Record<Bind, string[]>;
  private ctx: Ctx;
  private down = new Set<string>();
  private queue = new Set<Action>();
  private now = new Set<Action>();
  private s = new KeyAxis();
  private t = new KeyAxis();
  private b = new KeyAxis();
  private hand = 0;
  private active = false;
  private pad: Gamepad | null = null;
  private polled = -1;
  private stick = 0;
  private navT = 0;
  private held13 = 0;
  private layout: { get(code: string): string | undefined } | null = null;
  private off: (() => void)[] = [];
  private mouse = { x: 0, y: 0, down: false, idle: 9 };
  private pulses: Pulse[] = [];
  private sent = 0;
  private fresh = false;
  private waiting: ((code: string | null) => void) | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.keys = defaultKeys(typeof navigator === 'undefined' || /Mac/.test(navigator.platform));
    try {
      Object.assign(this.keys, JSON.parse(localStorage.getItem(STORE) ?? '{}'));
    } catch {
      /* tests, private windows: defaults */
    }
  }

  init() {
    const on = <K extends keyof WindowEventMap>(
      k: K,
      f: (e: WindowEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      addEventListener(k, f, o);
      this.off.push(() => removeEventListener(k, f, o));
    };
    on('keydown', e => {
      if (this.waiting) {
        e.preventDefault();
        this.taken(e.code === 'Escape' ? null : e.code);
        return;
      }
      if (e.metaKey || e.altKey || (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)))
        return;
      const hit = this.press(e.code, e.repeat);
      if (hit && this.ctx.mode === 'drive') e.preventDefault();
    });
    on('keyup', e => {
      if (e.code.startsWith('Meta')) this.down.clear();
      else this.release(e.code);
    }); // macOS swallows key-ups while Cmd is held
    on('blur', () => {
      this.down.clear();
      this.mouse.down = false;
    });
    on('gamepaddisconnected', () => {
      this.device = 'keyboard';
      this.pad = null;
      for (const c of [...this.down]) if (isPad(c)) this.down.delete(c);
    });
    this.ctx.canvas.addEventListener('pointerdown', () => {
      this.mouse.down = true;
      this.idle = 0;
    });
    on('pointerup', () => {
      this.mouse.down = false;
    });
    on('pointermove', e => {
      if (!this.mouse.down && !document.pointerLockElement) return;
      const k = 0.0026;
      this.drag.x -= e.movementX * k;
      this.drag.y -= e.movementY * k;
      this.mouse.x = clamp(this.mouse.x - e.movementX * k, -3.1, 3.1);
      this.mouse.y = clamp(this.mouse.y - e.movementY * k, -0.5, 0.5);
      this.mouse.idle = this.idle = 0;
    });
    void (navigator as any).keyboard
      ?.getLayoutMap?.()
      .then((m: any) => {
        this.layout = m;
      })
      .catch(() => {});
  }

  dispose() {
    for (const f of this.off.splice(0)) f();
  }

  /** A key or button went down. True when the game uses it. */
  press(code: string, repeat = false): boolean {
    let used = false;
    for (const k in this.keys)
      if (this.keys[k as Bind].includes(code)) {
        used = true;
        if (!repeat) this.queue.add(k as Action);
      }
    if (used && !repeat) {
      this.down.add(code);
      this.device = isPad(code) ? 'gamepad' : 'keyboard';
      this.idle = 0;
    }
    return used;
  }

  release(code: string) {
    this.down.delete(code);
  }

  // ---- remapping, used by the settings screen
  private taken(code: string | null) {
    const w = this.waiting;
    this.waiting = null;
    w?.(code);
  }

  /** resolves with the next key or gamepad button pressed, null for Esc */
  capture(): Promise<string | null> {
    return new Promise(f => {
      this.waiting = f;
    });
  }

  /** Replace the bindings of one device, the other keeps its own. */
  bind(b: Bind, code: string) {
    this.keys[b] = [code, ...this.keys[b].filter(c => isPad(c) !== isPad(code))];
    try {
      localStorage.setItem(STORE, JSON.stringify(this.keys));
    } catch {
      /* not persisted */
    }
  }

  resetBindings() {
    try {
      localStorage.removeItem(STORE);
    } catch {
      /* nothing stored */
    }
    this.keys = defaultKeys(/Mac/.test(navigator.platform));
  }

  // ---- queries
  private is(b: Bind) {
    for (const c of this.keys[b]) if (this.down.has(c)) return true;
    return false;
  }

  pressed(a: Action) {
    return this.now.has(a);
  }

  held(a: Action) {
    return this.is(a);
  }

  label(a: Action | Bind): string {
    const pad = this.device === 'gamepad',
      c = this.keys[a].find(k => isPad(k) === pad) ?? this.keys[a][0];
    if (pad && a === 'reset') return 'Hold D-pad down';
    if (!c) return '';
    if (isPad(c))
      return (/054c|dualsense|dualshock|wireless controller/i.test(this.pad?.id ?? '') ? SONY : XBOX)[+c.slice(3)] ?? c;
    const l = /^(Key|Bracket|Semi|Quote|Comma|Period|Slash|Back[qs])/.test(c) ? this.layout?.get(c) : undefined;
    return l ? l.toUpperCase() : (NAMES[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Numpad '));
  }

  // ---- sampling
  private button(b: Bind) {
    let v = 0;
    for (const c of this.keys[b]) if (isPad(c)) v = Math.max(v, this.pad?.buttons[+c.slice(3)]?.value ?? 0);
    return clamp((v - 0.04) / 0.94);
  }

  private poll() {
    const t = performance.now(),
      gone = Math.min(0.1, (t - this.polled) / 1000);
    if (gone < 0.003 || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    this.polled = t;
    let p: Gamepad | null = null;
    for (const g of navigator.getGamepads())
      if (g?.connected && g.mapping === 'standard') {
        p = g;
        break;
      }
    this.pad = p;
    if (!p) return;
    for (let i = 0; i < p.buttons.length && i < 16; i++) {
      const c = 'Pad' + i,
        on = p.buttons[i].value > 0.35;
      if (on === this.down.has(c)) {
        if (on && i === LIGHTS && this.ctx.mode === 'drive' && this.held13 >= 0 && (this.held13 += gone) > HOLD) {
          this.queue.add('reset');
          this.held13 = -1;
        }
        continue;
      }
      if (!on) {
        this.release(c);
        if (i === LIGHTS && this.held13 > 0 && this.ctx.mode === 'drive') this.queue.add('lights');
        continue;
      }
      this.down.add(c);
      if (this.waiting) {
        this.taken(c);
        continue;
      }
      this.press(c);
      // two jobs on one button: tap for lights and hold for reset; left, right, off for the indicators
      if (this.ctx.mode === 'drive') {
        if (i === LIGHTS) {
          this.held13 = 1e-6;
          this.queue.delete('lights');
        }
        if (i === LEFT && this.ctx.player.indicators) {
          this.queue.delete('indicatorLeft');
          this.queue.add('indicatorRight');
        }
      }
    }
    if (Math.abs(p.axes[0]) > 0.3 || Math.abs(p.axes[2]) > 0.4 || Math.abs(p.axes[3]) > 0.4) {
      this.device = 'gamepad';
      this.idle = 0;
    }
  }

  /** Move the hands and feet one step. */
  private sample(h: number) {
    const v = Math.abs(this.ctx.player?.speed ?? 0),
      p = this.pad,
      on = this.ctx.mode === 'drive';
    if (this.device === 'gamepad' && p) {
      const x = p.axes[0],
        dead = clamp(this.ctx.settings.deadZone ?? 0.12, 0.02, 0.4),
        raw = on ? -Math.sign(x) * clamp((Math.abs(x) - dead) / (0.97 - dead)) : 0;
      this.stick = damp(this.stick, raw, lerp(24, 13, clamp(v / 60)), h);
      this.s.x = this.stick;
      this.s.v = 0;
      this.t.x = on ? this.button('throttle') : 0;
      this.b.x = on ? this.button('brake') : 0;
      this.t.v = this.b.v = 0;
    } else {
      const raw = on ? (this.is('steerLeft') ? 1 : 0) - (this.is('steerRight') ? 1 : 0) : 0,
        gas = on && this.is('throttle') ? 1 : 0,
        stop = on && this.is('brake') ? 1 : 0;
      this.stick = this.s.step(raw, steerOmega(raw, this.s.x, v), h);
      this.t.step(gas, FEET.gas[gas ? 0 : 1], h);
      this.b.step(stop, FEET.stop[stop ? 0 : 1], h);
    }
    this.hand = on && this.is('handbrake') ? 1 : 0;
    const rest = Math.abs(this.s.x) + this.t.x + this.b.x + this.hand;
    this.active = rest > 2e-3;
    if (this.active) this.idle = 0;
    else this.s.x = this.s.v = this.t.x = this.t.v = this.b.x = this.b.v = 0;
  }

  private write() {
    this.steer = clamp(this.s.x, -1, 1);
    this.throttle = clamp(this.t.x);
    this.brake = clamp(this.b.x);
    this.handbrake = this.hand;
  }

  /** Only a player who is touching the controls overrides what an autopilot wrote after the last update(). */
  fixed(h: number) {
    this.poll();
    const before = this.active;
    this.sample(h);
    if (this.active || before) this.write();
  }

  update(dt: number, real: number) {
    this.poll();
    this.idle += real;
    this.menuStick(real);
    this.now.clear();
    for (const a of this.queue) this.now.add(a);
    this.queue.clear();
    if (dt <= 0) this.sample(real);
    this.write();
    // looking around: the stick springs back by itself, the mouse a moment after it was let go and only once the car
    // rolls
    const p = this.device === 'gamepad' ? this.pad : null,
      ax = (i: number) => {
        const v = p?.axes[i] ?? 0;
        return Math.sign(v) * clamp((Math.abs(v) - 0.14) / 0.84) ** 1.6;
      },
      m = this.mouse,
      rx = ax(2),
      ry = ax(3);
    if (m.down) m.idle = 0;
    else if ((m.idle += real) > 1.2 && Math.abs(this.ctx.player?.speed ?? 0) > 2.8) {
      m.x = damp(m.x, 0, 5, real);
      m.y = damp(m.y, 0, 5, real);
    }
    const x = m.x - rx * 2.1,
      y = m.y - ry * 0.52,
      k = Math.abs(rx) + Math.abs(ry) > 0.02 || m.down ? 10 : 6;
    this.look.x = damp(this.look.x, x, k, real);
    this.look.y = damp(this.look.y, y, k, real);
    this.drag.x -= rx * real * 2.2;
    this.drag.y -= ry * real * 1.6;
    this.shake(real);
  }

  /** Called by free cameras: takes the look movement gathered since the last call. */
  takeDrag() {
    const d = { x: this.drag.x, y: this.drag.y };
    this.drag.x = this.drag.y = 0;
    return d;
  }

  /** Movement for free cameras: x right, y up, z forward, each -1..1 */
  stroll() {
    const p = this.device === 'gamepad' ? this.pad : null,
      a = (i: number) => {
        const v = p?.axes[i] ?? 0;
        return Math.abs(v) < 0.14 ? 0 : v;
      },
      k = (b: Bind) => (this.is(b) ? 1 : 0);
    return p
      ? { x: a(0), z: -a(1), y: this.button('throttle') - this.button('brake'), fast: this.down.has('Pad4') }
      : {
          x: k('steerRight') - k('steerLeft'),
          z: k('throttle') - k('brake'),
          y: k('shiftUp') - k('shiftDown'),
          fast: k('handbrake') > 0,
        };
  }

  /** The left stick moves through menus with key repeat. */
  private menuStick(real: number) {
    if (this.ctx.mode === 'drive' || !this.pad) {
      this.navT = 0;
      return;
    }
    const [x, y] = this.pad.axes,
      a: Action | null =
        Math.max(Math.abs(x), Math.abs(y)) < 0.55
          ? null
          : Math.abs(x) > Math.abs(y)
            ? x > 0
              ? 'right'
              : 'left'
            : y > 0
              ? 'down'
              : 'up';
    if (!a) {
      this.navT = 0;
      return;
    }
    if (this.navT <= 0) {
      this.queue.add(a);
      this.navT = this.navT === 0 ? 0.38 : 0.13;
    }
    this.navT -= real;
    if (this.navT <= 0) this.navT = -1e-6;
  }

  // ---- haptics
  /** Everything that wants to shake the hands adds up; strong is the slow heavy motor, weak the fast one. */
  rumble(strong: number, weak: number, ms: number, triggers?: { left?: number; right?: number }) {
    if (this.device !== 'gamepad' || this.pulses.length > 11) return;
    this.pulses.push({ strong, weak, left: triggers?.left ?? 0, right: triggers?.right ?? 0, until: ms / 1000 });
    if (ms < 90) this.fresh = true;
  }

  private shake(real: number) {
    this.sent += real;
    if (!this.pulses.length || (!this.fresh && this.sent < 0.1)) {
      for (const p of this.pulses) p.until -= real;
      this.pulses = this.pulses.filter(p => p.until > 0);
      return;
    }
    const k = this.ctx.settings.rumble ?? 0.7,
      o = { strong: 0, weak: 0, left: 0, right: 0, until: 0 };
    for (const p of this.pulses) {
      o.strong += p.strong;
      o.weak += p.weak;
      o.left += p.left;
      o.right += p.right;
      o.until = Math.max(o.until, p.until);
    }
    const act = (this.pad as any)?.vibrationActuator,
      trig = act?.effects?.includes?.('trigger-rumble') && o.left + o.right > 0;
    if (k > 0 && act?.playEffect && this.ctx.mode === 'drive')
      void act
        .playEffect(trig ? 'trigger-rumble' : 'dual-rumble', {
          duration: Math.min(260, o.until * 1000),
          strongMagnitude: clamp(o.strong * k),
          weakMagnitude: clamp(o.weak * k),
          ...(trig ? { leftTrigger: clamp(o.left * k), rightTrigger: clamp(o.right * k) } : {}),
        })
        .catch(() => {});
    this.sent = 0;
    this.fresh = false;
    for (const p of this.pulses) p.until -= real;
    this.pulses = this.pulses.filter(p => p.until > 0);
  }
}

export const createInput = (ctx: Ctx) => new PlayerInput(ctx);
