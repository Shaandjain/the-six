/** Settings: every entry of ctx.settings, the interface switches and the key bindings, in seven pages. Changes are
 *  live, the picture beside the wall shows them. */
import type { Ctx, Settings } from '../game/api';
import type { Bind, PlayerInput } from '../game/input';
import { DEFAULTS } from '../game/settings';
import { TOGGLE } from '../render/frame';
import { h, prefs, put, type Prefs } from './dom';
import type { Nav } from './nav';
import { choice, heading, keycap, Panel, run, slider, toggle, type Row } from './panel';
import { DAY } from './sky';
import { SCHEMES } from './wall';

type Page = 'picture' | 'lens' | 'driving' | 'controls' | 'sound' | 'game' | 'screen';

const PAGES: [Page, string][] = [
  ['picture', 'Picture'],
  ['lens', 'Light'],
  ['driving', 'Driving'],
  ['controls', 'Controls'],
  ['sound', 'Sound'],
  ['game', 'City'],
  ['screen', 'Screen'],
];

const BINDS: [Bind, string][] = [
  ['throttle', 'Accelerate'],
  ['brake', 'Brake, reverse'],
  ['steerLeft', 'Steer left'],
  ['steerRight', 'Steer right'],
  ['handbrake', 'Handbrake'],
  ['shiftUp', 'Gear up'],
  ['shiftDown', 'Gear down'],
  ['drs', 'Flatten the wing'],
  ['rewind', 'Rewind'],
  ['reset', 'Back on the road'],
  ['camera', 'Change camera'],
  ['lookBack', 'Look back'],
  ['horn', 'Horn'],
  ['lights', 'Lights'],
  ['indicatorLeft', 'Signal left'],
  ['indicatorRight', 'Signal right'],
  ['interact', 'Start a mission'],
  ['map', 'Map'],
  ['photo', 'Photo'],
  ['radio', 'Next radio station'],
  ['timeForward', 'Move the sun'],
  ['weatherNext', 'Next weather'],
  ['toggleGI', 'Bounced light'],
  ['splitGI', 'Compare bounced light'],
  ['pause', 'Pause'],
];

/** docs/research/game-feel.md 13.3 */
const STYLES: Record<string, Partial<Settings>> = {
  sunday: {
    gearbox: 'auto',
    tc: 3,
    abs: true,
    stability: 2,
    steeringAssist: 0.8,
    brakeAssist: 0.5,
    line: true,
    damage: false,
  },
  commuter: {
    gearbox: 'auto',
    tc: 1,
    abs: true,
    stability: 1,
    steeringAssist: 0.6,
    brakeAssist: 0,
    line: false,
    damage: true,
  },
  night: {
    gearbox: 'manual',
    tc: 1,
    abs: true,
    stability: 1,
    steeringAssist: 0.35,
    brakeAssist: 0,
    line: false,
    damage: true,
  },
  track: {
    gearbox: 'manual',
    tc: 0,
    abs: false,
    stability: 0,
    steeringAssist: 0,
    brakeAssist: 0,
    line: false,
    damage: true,
  },
};

const pct = (v: number) => Math.round(v * 100) + ' %',
  SCALES = [0.42, 0.5, 0.56, 0.62, 0.7, 0.8, 1];

export class SettingsScreen {
  readonly panel: Panel;

  constructor(
    private ctx: Ctx,
    private nav: Nav,
    back: () => void,
    private confirm: (row: HTMLElement, f: () => void) => void,
  ) {
    this.panel = new Panel(nav, {
      id: 'settings',
      name: 'Settings',
      scheme: SCHEMES['st-patrick'],
      tabs: PAGES,
      onTab: id => this.panel.fill(this.page(id as Page)),
      keys: [{ key: 'left-right', text: 'Change' }],
      back,
    });
    this.panel.rest = 'Every change works at once and is kept.';
  }

  open(page: Page = 'picture') {
    this.panel.show(this.panel.tab || page);
  }

  sync() {
    this.panel.sync();
  }

  // ---- short forms for "a row that edits settings.x"
  private num<K extends keyof Settings>(
    k: K,
    label: string,
    help: string,
    min: number,
    max: number,
    step: number,
    show: (v: number) => string = pct,
  ): Row {
    const s = this.ctx.settings as any;
    return slider({
      label,
      help,
      min,
      max,
      step,
      show,
      mark: DEFAULTS[k] as number,
      get: () => s[k],
      set: v => {
        s[k] = v;
      },
    });
  }

  private flag<K extends keyof Settings>(k: K, label: string, help: string): Row {
    const s = this.ctx.settings as any;
    return toggle({
      label,
      help,
      get: () => s[k],
      set: v => {
        s[k] = v;
      },
    });
  }

  private pick<K extends keyof Settings>(k: K, label: string, help: string, options: [Settings[K], string][]): Row {
    const s = this.ctx.settings;
    return choice<Settings[K]>({
      label,
      help,
      options,
      get: () => s[k],
      set: v => {
        s[k] = v;
      },
    });
  }

  private part(k: keyof Prefs, label: string, help: string): Row {
    return toggle({
      label,
      help,
      get: () => !!prefs[k],
      set: v => {
        (prefs as any)[k] = v;
      },
    });
  }

  private reset(keys: (keyof Settings)[], more?: () => void): Row {
    return run({
      label: 'Reset this page',
      help: 'Puts everything on this page back the way it came.',
      run: () => {
        const s = this.ctx.settings as any;
        for (const k of keys) s[k] = DEFAULTS[k];
        more?.();
        this.panel.sync();
      },
    });
  }

  private page(p: Page): Row[] {
    const { ctx } = this,
      s = ctx.settings,
      r = ctx.r;
    if (p === 'picture')
      return [
        this.pick(
          'quality',
          'Quality',
          'Shadows, reflections, bounced light and how far detail reaches. High is made for a recent laptop.',
          [
            ['low', 'Low'],
            ['medium', 'Medium'],
            ['high', 'High'],
            ['ultra', 'Ultra'],
          ],
        ),
        slider({
          label: 'Drawn at',
          help: 'Share of the window that is really computed; the rest is reconstructed from the frames before. Lower is faster.',
          min: 0,
          max: SCALES.length - 1,
          step: 1,
          mark: 2.7,
          show: v => pct(SCALES[Math.round(v)]),
          get: () => {
            let b = 0;
            SCALES.forEach((x, i) => {
              if (Math.abs(x - s.renderScale) < Math.abs(SCALES[b] - s.renderScale)) b = i;
            });
            return b;
          },
          set: v => {
            s.renderScale = SCALES[Math.round(v)];
          },
        }),
        this.flag(
          'dynamicRes',
          'Hold the frame rate',
          'Draws a little coarser for a moment instead of stuttering when a street gets busy.',
        ),
        this.pick('dpr', 'Sharpness', 'Pixels per point of a high-density display.', [
          [1, 'Standard'],
          [1.5, 'Fine'],
          [2, 'Finest'],
        ]),
        this.pick('fps', 'Frames per second', '120 needs a 120 Hz display and a lower quality.', [
          [60, '60'],
          [120, '120'],
        ]),
        this.pick(
          'hdr',
          'HDR',
          'Real brightness for sun, lamps and neon on a display that can show it. Auto asks the display.',
          [
            ['off', 'Off'],
            ['auto', 'Auto'],
            ['on', 'On'],
          ],
        ),
        this.num(
          'hdrBrightness',
          'HDR paper white',
          'How bright a sheet of white paper looks. Only in HDR.',
          0.5,
          2,
          0.05,
        ),
        this.reset(['quality', 'renderScale', 'dynamicRes', 'dpr', 'fps', 'hdr', 'hdrBrightness']),
      ];
    if (p === 'lens')
      return [
        this.flag(
          'gi',
          'Bounced light',
          'Light that comes off walls, streets and shop windows. Switch it off to see how much of the city it carries.',
        ),
        toggle({
          label: 'Split screen compare',
          help: 'Draws one half with and one half without bounced light. Close the menu and drive with it.',
          get: () => !!(r.toggles & TOGGLE.SPLIT_GI),
          set: v => {
            r.toggles = v ? r.toggles | TOGGLE.SPLIT_GI : r.toggles & ~TOGGLE.SPLIT_GI;
          },
        }),
        this.flag('reflections', 'Reflections', 'Wet asphalt, glass towers and paint mirror what is really there.'),
        this.num('fov', 'Field of view', 'Of the chase camera at rest. Speed widens it.', 45, 65, 1, v => v + '°'),
        this.num('motionBlur', 'Motion blur', '100 % is a shutter of 8 thousandths of a second.', 0, 1, 0.05),
        this.num('bloom', 'Glow of lights', 'How much bright lamps spill into the lens.', 0, 2, 0.05),
        this.num('shake', 'Camera shake', 'Road, rails, gear changes and knocks.', 0, 1, 0.05),
        this.reset(['gi', 'reflections', 'fov', 'motionBlur', 'bloom', 'shake'], () => {
          r.toggles &= ~TOGGLE.SPLIT_GI;
        }),
      ];
    if (p === 'driving')
      return [
        choice<string>({
          label: 'Driving style',
          help: 'Sets everything below in one go.',
          options: [
            ['sunday', 'Sunday driver'],
            ['commuter', 'Commuter'],
            ['night', 'Night shift'],
            ['track', 'Track day'],
          ],
          get: () =>
            Object.keys(STYLES).find(k => Object.entries(STYLES[k]).every(([a, b]) => (s as any)[a] === b)) ?? 'own',
          set: v => {
            Object.assign(s, STYLES[v]);
            queueMicrotask(() => this.panel.sync());
          },
        }),
        this.pick(
          'gearbox',
          'Gears',
          'Manual changes on the gear keys. The line turns white at 8,700 rpm: change up then.',
          [
            ['auto', 'Automatic'],
            ['manual', 'Manual'],
          ],
        ),
        this.pick('tc', 'Traction control', 'Keeps the rear tyres from spinning. Three is for rain and snow.', [
          [0, 'Off'],
          [1, '1'],
          [2, '2'],
          [3, '3'],
        ]),
        this.flag('abs', 'ABS', 'Lets you steer while braking hard.'),
        this.pick('stability', 'Stability', 'Catches slides. Two hardly lets the tail move.', [
          [0, 'Off'],
          [1, '1'],
          [2, '2'],
        ]),
        this.num('steeringAssist', 'Steering help', 'Matches the steering angle to the grip there is.', 0, 1, 0.05),
        this.num('brakeAssist', 'Braking help', 'Slows the car for corners ahead.', 0, 1, 0.05),
        this.flag(
          'line',
          'Driving line',
          'Painted chevrons show where to brake. Their shape changes with their colour.',
        ),
        this.flag('damage', 'Damage', 'Scratches and broken lamps. A ride on the subway fixes them.'),
        this.reset(['gearbox', 'tc', 'abs', 'stability', 'steeringAssist', 'brakeAssist', 'line', 'damage']),
      ];
    if (p === 'controls')
      return [
        ...BINDS.map(([b, l]) => this.bind(b, l)),
        heading('Gamepad'),
        this.num('rumble', 'Rumble', 'Strength of the motors.', 0, 1, 0.05),
        run({
          label: 'Try the rumble',
          help: 'Half a second at the strength above.',
          run: el => {
            const pad = navigator.getGamepads?.().some(g => g);
            if (pad) ctx.input.rumble(0.8, 0.5, 500);
            queueMicrotask(() => this.done(el, !pad ? 'No gamepad' : s.rumble ? 'Now' : 'Switched off'));
          },
        }),
        this.num('deadZone', 'Stick dead zone', 'Raise it when the car wanders by itself.', 0, 0.3, 0.01),
        this.reset(['rumble', 'deadZone'], () => {
          (ctx.input as PlayerInput).resetBindings?.();
          this.panel.fill(this.page('controls'));
        }),
      ];
    if (p === 'sound')
      return [
        this.num('master', 'Everything', '', 0, 1, 0.05),
        this.num('engine', 'Engine', '', 0, 1, 0.05),
        this.num('ambience', 'City', 'Traffic, streetcars, crowds, weather.', 0, 1, 0.05),
        this.num('radio', 'Radio', '', 0, 1, 0.05),
        this.num('music', 'Menu music', '', 0, 1, 0.05),
        this.reset(['master', 'engine', 'ambience', 'radio', 'music']),
      ];
    if (p === 'game')
      return [
        this.num('trafficDensity', 'Traffic', 'Cars, buses and cyclists on the road.', 0, 1, 0.05),
        this.num('peopleDensity', 'People', 'On sidewalks and at stops.', 0, 1, 0.05),
        choice<number>({
          label: 'A day lasts',
          help: 'How long the sun takes to go round once.',
          options: DAY,
          get: () => ctx.weather.dayRate,
          set: v => {
            ctx.weather.dayRate = v;
            prefs.dayRate = v;
          },
        }),
        this.num(
          'gameSpeed',
          'Speed of missions',
          'Slows time during missions and races for whoever needs it. Medals stay the same.',
          0.7,
          1,
          0.05,
        ),
        heading('Your save'),
        run({
          label: 'Copy to the clipboard',
          help: 'Your whole progress as text. Keep it somewhere safe or take it to another computer.',
          run: el =>
            void navigator.clipboard.writeText(ctx.missions.exportSave()).then(
              () => this.done(el, 'Copied'),
              () => this.done(el, 'Not allowed'),
            ),
        }),
        run({
          label: 'Load from the clipboard',
          help: 'Replaces your progress with a save you copied before.',
          run: el =>
            this.confirm(
              el,
              () =>
                void navigator.clipboard.readText().then(
                  t => this.done(el, ctx.missions.importSave(t) ? 'Loaded' : 'Not a save'),
                  () => this.done(el, 'Not allowed'),
                ),
            ),
        }),
        run({
          label: 'Start over',
          help: 'Erases medals, stations and finds. Settings stay.',
          run: el =>
            this.confirm(el, () => {
              ctx.missions.resetSave();
              prefs.stations = [];
              prefs.learned = [];
              this.done(el, 'Erased');
            }),
        }),
        this.reset(['trafficDensity', 'peopleDensity', 'gameSpeed'], () => {
          ctx.weather.dayRate = prefs.dayRate = 0.5;
        }),
      ];
    return [
      this.num('hudScale', 'Size', 'Of everything on the driving display.', 0.8, 1.4, 0.05),
      this.flag('quietHud', 'Speed only', 'Hides everything but the gauge.'),
      this.pick('units', 'Units', '', [
        ['kmh', 'km/h'],
        ['mph', 'mph'],
      ]),
      this.flag('minimapNorthUp', 'North up', 'Keeps the small map still and turns the arrow instead.'),
      this.flag('subtitles', 'Subtitles', 'What people say on the phone, with their name.'),
      this.pick('subtitleSize', 'Subtitle size', '', [
        [20, 'Normal'],
        [24, 'Large'],
        [30, 'Largest'],
      ]),
      this.flag('reduceMotion', 'Less motion', 'Walls fade instead of riding past, and the camera stays calmer.'),
      heading('On the display'),
      this.part('map', 'Small map', ''),
      this.part('gauge', 'Speed and revs', ''),
      this.part('signs', 'Next turn', ''),
      this.part('skills', 'Skill line', 'And the result of a jump, a drift or a speed trap in large figures.'),
      this.part('notices', 'Notices', ''),
      this.part('hints', 'Control hints', 'Each one disappears for good once you have used the control.'),
      this.part('gMeter', 'G meter', 'How hard the tyres are working.'),
      this.reset(
        ['hudScale', 'quietHud', 'units', 'minimapNorthUp', 'subtitles', 'subtitleSize', 'reduceMotion'],
        () => {
          prefs.map = prefs.gauge = prefs.signs = prefs.skills = prefs.notices = prefs.hints = true;
          prefs.gMeter = false;
        },
      ),
    ];
  }

  private done(el: HTMLElement, t: string) {
    const v = el.querySelector('.val')!;
    v.textContent = t;
    setTimeout(() => {
      if (v.textContent === t) v.textContent = '';
    }, 2500);
  }

  // ---------------------------------------------------------------- key bindings
  private bind(b: Bind, label: string): Row {
    const input = this.ctx.input as PlayerInput,
      caps = h('span.caps'),
      el = h(
        'button.row.bind',
        {
          type: 'button',
          data: { help: 'Choose it, then press the new key or gamepad button. Esc leaves it as it is.' },
        },
        h('span.lab', null, label),
        caps,
      );
    const names = () => {
      const d = input.device,
        pad = input.keys?.[b]?.some(c => c.startsWith('Pad')),
        get = (k: 'keyboard' | 'gamepad') => {
          input.device = k;
          const t = input.label(b as any);
          input.device = d;
          return t;
        };
      return [get('keyboard'), pad || b === 'reset' ? get('gamepad') : b.startsWith('steer') ? 'Left stick' : ''];
    };
    const sync = () => {
      const [k, p] = names();
      put(caps, keycap(k), p ? keycap(p) : h('span.key', { style: { visibility: 'hidden' } }));
    };
    el.addEventListener('click', async () => {
      if (!input.capture || this.nav.frozen) return;
      this.nav.frozen = true;
      el.classList.add('wait');
      put(caps, h('span.key.now', null, 'Press a key'));
      const quit = () => dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
      addEventListener('pointerdown', quit, { once: true });
      const code = await input.capture();
      removeEventListener('pointerdown', quit); // a click anywhere cancels
      if (code) {
        input.bind(b, code);
        const twin = BINDS.filter(([o]) => o !== b && input.keys[o].includes(code)).map(x => x[1]);
        this.panel.say(twin.length ? `The same key also does this: ${twin.join(', ')}.` : 'Done.');
      }
      el.classList.remove('wait');
      sync();
      setTimeout(() => {
        this.nav.frozen = false;
      }, 60);
    });
    sync();
    return { el, sync };
  }
}
