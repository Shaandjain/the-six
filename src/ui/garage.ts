/** Garage: paint, wheels, brakes and plate as things on the wall, behind them the shelf with the souvenirs, the car
 *  itself beside it. The car stays where it was parked; a long lens circles it. */
import type { Ctx } from '../game/api';
import type { GameCamera } from '../camera';
import { clamp, DEG, v3, type Vec3 } from '../core/math';
import { CALIPERS, PAINTS, pick, WHEELS } from '../game/garage';
import { h, svg } from './dom';
import type { Nav } from './nav';
import { heading, Panel, run, type Row } from './panel';
import { shelf as boards, things } from './shelf';
import type { Screen } from './shell';
import { SCHEMES } from './wall';

const css = (c: Vec3) =>
  `rgb(${c.map(v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).join(' ')})`;

/** plates to flip through with a gamepad */
const IDEAS = [
  'THE SIX',
  'QUEEN ST',
  'SORRY',
  'NOT 504',
  'MIND GAP',
  'RACCOON',
  'SNOW DAY',
  'EH',
  'LAKE ONT',
  'GTA 992',
];

const rim = (c: string) =>
  svg(
    `<circle cx="20" cy="20" r="18.500" fill="#0d0d0e"/><circle cx="20" cy="20" r="14.600" fill="${c}"/><circle cx="20" cy="20" r="12.400" fill="#0d0d0e"/>${Array.from({ length: 10 }, (_, i) => `<path d="M18.900 20 18.200 7h3.600l-.7 13z" fill="${c}" transform="rotate(${i * 36} 20 20)"/>`).join('')}<circle cx="20" cy="20" r="3.900" fill="${c}"/><circle cx="20" cy="20" r="1.500" fill="#0d0d0e"/>`,
    '0 0 40 40',
  );

const brake = (c: string) =>
  svg(
    `<circle cx="20" cy="20" r="18.500" fill="#8d9094"/><circle cx="20" cy="20" r="9.500" fill="#0d0d0e"/>${Array.from({ length: 12 }, (_, i) => `<circle cx="20" cy="6.200" r=".9" fill="#0d0d0e" transform="rotate(${i * 30} 20 20)"/><circle cx="20" cy="8.900" r=".8" fill="#0d0d0e" transform="rotate(${i * 30 + 15} 20 20)"/>`).join('')}<path d="M27.500 4.200A17.400 17.400 0 0 1 36.800 24.600l-6-1.800A11.200 11.200 0 0 0 24.800 9.900z" fill="${c}" stroke="#0d0d0e" stroke-width="1.200"/>`,
    '0 0 40 40',
  );

export class Garage implements Screen {
  readonly panel: Panel;
  readonly mode = 'pause' as const;
  private yaw = 0.6;
  private pitch = 0.12;
  private wrote = [0, 0];
  private before: GameCamera['mode'] = 'chase';
  private rest = 9;
  private room = 9;
  private car: Row[];
  private shelf: Row;
  /** the shelf is on the wall */
  private open = false;

  get el() {
    return this.panel.el;
  }

  get scope() {
    return this.panel.scope;
  }

  constructor(
    private ctx: Ctx,
    private nav: Nav,
    back: () => void,
  ) {
    this.panel = new Panel(nav, {
      id: 'garage',
      name: 'Garage',
      tiles: 7,
      scheme: SCHEMES.union,
      back: () => (this.open ? this.turn(false) : back()),
      keys: [{ key: 'drag', text: 'Walk around', pad: 'R' }],
    });
    const s = ctx.settings,
      set = <T extends { id: string; name: string }>(
        label: string,
        list: readonly T[],
        key: 'paint' | 'wheelFinish' | 'caliper',
        cls: string,
        draw: (t: T) => Node | null,
        colour?: (t: T) => string,
      ): Row[] => {
        const head = heading(label),
          name = h('span.val');
        head.el.append(name);
        const chips = list.map(t =>
          h(
            'button.chip',
            {
              type: 'button',
              role: 'radio',
              aria: { label: `${label}: ${t.name}` },
              style: colour ? { background: colour(t) } : undefined,
              onfocus: () => {
                name.textContent = t.name;
              },
              onblur: () => sync(),
              onclick: () => {
                s[key] = t.id;
                sync();
              },
            },
            draw(t),
          ),
        );
        const sync = () => {
          const now = pick(list, s[key]);
          name.textContent = now.name;
          list.forEach((t, i) => {
            chips[i].classList.toggle('on', t === now);
            chips[i].setAttribute('aria-checked', String(t === now));
          });
        };
        return [head, { el: h(`div.chips.${cls}` as 'div', { role: 'radiogroup', aria: { label } }, chips), sync }];
      };
    // metallic paint gets a lighter diagonal, as on a colour card
    const field = h('input.platein', {
      type: 'text',
      maxLength: 8,
      spellcheck: false,
      autocomplete: 'off',
      data: { typing: '1' },
      aria: { label: 'Plate, up to eight letters and digits' },
      oninput: () => {
        field.value = field.value.toUpperCase().replace(/[^A-Z0-9 -]/g, '');
        s.plate = field.value;
      },
    });
    const plate: Row = {
      el: h(
        'div.row.platerow',
        {
          tabIndex: 0,
          data: {
            help: 'Up to eight letters and digits. Press Enter to type, or left and right to flip through a few.',
          },
          onclick: () => {
            field.focus();
            field.select();
          },
        },
        h('span.lab', null, 'Plate'),
        h('span.numplate', null, field),
      ),
      sync: () => {
        field.value = s.plate;
      },
    };
    plate.el.addEventListener('nav', e => {
      const d = (e as CustomEvent).detail;
      if (d !== 'left' && d !== 'right') return;
      e.preventDefault();
      const i = IDEAS.indexOf(s.plate),
        n = IDEAS.length;
      s.plate = IDEAS[(i + (d === 'left' ? -1 : 1) + n) % n];
      field.value = s.plate;
    });
    this.shelf = run({
      label: 'The shelf',
      help: 'What people gave you for the ride.',
      value: () => {
        const n = things(ctx);
        return n ? `${n} thing${n > 1 ? 's' : ''}` : 'Nothing yet';
      },
      run: () => this.turn(true),
    });
    this.car = [
      ...set(
        'Paint',
        PAINTS,
        'paint',
        'paint',
        p => (p.flake > 0.3 ? svg('<path d="M0 40 40 0H22L0 22z" fill="#fff" opacity=".22"/>', '0 0 40 40') : null),
        p => css(p.color),
      ),
      ...set('Wheels', WHEELS, 'wheelFinish', 'round', w => rim(css(w.color))),
      ...set('Brakes', CALIPERS, 'caliper', 'round', c => brake(css(c.color))),
      plate,
      this.shelf,
    ];
  }

  /** the same wall shows either the choices for the car or the shelf */
  private turn(shelf: boolean) {
    const p = this.panel,
      was = this.open;
    this.open = shelf;
    p.wall.rename(shelf ? 'The shelf' : 'Garage');
    p.el.classList.toggle('shelf', shelf);
    p.rest = shelf
      ? 'What people gave you for the ride.'
      : 'All of this changes how the car looks, not how it drives. Dents and scratches are gone as soon as you come in.';
    p.fill(shelf ? boards(this.ctx) : this.car);
    p.sync();
    p.list.scrollTop = 0;
    if (shelf) this.nav.focusFirst();
    else if (was) this.shelf.el.focus();
  }

  enter(again: boolean) {
    if (again) return;
    this.turn(false);
    this.ctx.player.damage = 0;
    const c = this.ctx.camera as GameCamera;
    this.before = c.mode === 'photo' ? 'chase' : c.mode;
    this.yaw = this.ctx.player.yaw + 2.5;
    this.pitch = 0.12;
    this.rest = 0;
    this.room = 9;
    this.panel.sync();
    if (!c.photo) return;
    c.mode = 'photo';
    c.photo.speed = 0;
    this.place(true);
  }

  leave() {
    const c = this.ctx.camera as GameCamera;
    if (c.photo) {
      c.photo.speed = 6;
      c.photo.roll = 0;
    }
    c.mode = this.before;
  }

  frame(real: number) {
    const c = this.ctx.camera as GameCamera,
      P = c.photo;
    if (!P) return;
    // the free camera has already turned itself by whatever the mouse or the right stick asked for: use that to walk
    // round the car instead
    const dy = P.yaw - this.wrote[0],
      dp = P.pitch - this.wrote[1];
    if (Math.abs(dy) + Math.abs(dp) > 1e-5) this.rest = 0;
    else this.rest += real;
    this.yaw += dy * 2.2 + (this.rest > 2.5 && !this.ctx.settings.reduceMotion ? real * 0.1 : 0);
    this.pitch = clamp(this.pitch - dp * 1.6, 0.03, 0.75);
    this.place(false, real);
  }

  /** Circle round the car. The wall covers the left part of the window, so the lens points past the car until it stands
   *  in the middle of the rest. */
  private place(now: boolean, real = 0) {
    const { ctx } = this,
      P = (ctx.camera as GameCamera).photo,
      w = innerWidth,
      wall = Math.min(0.7, this.el.offsetWidth / w),
      fov = 36,
      side = Math.tan((fov / 2) * DEG) * (w / innerHeight),
      at = v3.add(ctx.player.pos, [0, 0.62, 0]),
      cy = Math.cos(this.pitch),
      out: Vec3 = [Math.sin(this.yaw) * cy, Math.sin(this.pitch), Math.cos(this.yaw) * cy];
    const want = clamp(2.75 / ((1 - wall) * side), 5.4, 13),
      hit = ctx.physics.ray(v3.mad(at, out, 2.6), out, want, ['building', 'ground']),
      free = hit ? Math.max(4.2, 2.6 + hit.dist - 0.35) : want,
      d = Math.min(want, free);
    this.room = now ? d : this.room + (d - this.room) * Math.min(1, real * 6);
    P.pos = v3.mad(at, out, this.room);
    P.yaw = this.yaw + Math.atan(wall * side);
    P.pitch = -this.pitch;
    P.fov = fov;
    P.roll = 0;
    this.wrote = [P.yaw, P.pitch];
  }
}
