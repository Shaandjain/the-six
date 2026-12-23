/** One key prompt at a time beside the small map: what the mission asks for, else a control the player has not used
 *  yet, at the moment when it would help. A control that was used once never comes up again. Also here because it
 *  watches the same drive: finding subway stations, and arriving at a point set on the map. */
import type { Ctx, Poi } from '../game/api';
import type { Bind, PlayerInput } from '../game/input';
import type { NextTurn } from './guide';
import { animate, h, prefs, put } from './dom';
import { keycap } from './panel';
import { height } from './sky';

interface Now {
  /** m/s */
  v: number;
  /** seconds of driving since the game was opened */
  t: number;
  /** seconds at a standstill */
  still: number;
  /** seconds with the pedal down and nothing happening */
  stuck: number;
  turn: NextTurn | null;
  busy: boolean;
  sun: number;
}

type Name = Bind | 'steer';

interface Hint {
  id: Name;
  text: string;
  when(n: Now, c: Ctx): boolean;
}

/** order = importance */
const HINTS: Hint[] = [
  { id: 'reset', text: 'Back on the road', when: n => n.stuck > 3 },
  { id: 'throttle', text: 'Accelerate', when: n => n.t < 60 && (n.still > 0.8 || (n.t > 1.6 && n.v < 16)) },
  { id: 'steer', text: 'Steer', when: n => n.v > 5 },
  { id: 'brake', text: 'Brake', when: n => n.v > 13 && !!n.turn && n.turn.dist < n.v * 3 },
  { id: 'shiftUp', text: 'Gear up', when: (n, c) => c.settings.gearbox === 'manual' && c.player.rpm > 8500 },
  {
    id: 'handbrake',
    text: 'Handbrake',
    when: n => n.v > 8 && n.v < 20 && !!n.turn && n.turn.dist < 30 && prefs.learned.includes('brake'),
  },
  { id: 'lookBack', text: 'Look back', when: (n, c) => c.player.speed < -1.2 },
  { id: 'horn', text: 'Horn', when: (n, c) => n.still > 4 && n.still < 20 && ahead(c) < 9 },
  { id: 'lights', text: 'Lights', when: (n, c) => n.sun < -4 && c.player.lights === 0 && n.v > 3 },
  { id: 'drs', text: 'Flatten the wing', when: n => n.v > 58 },
  { id: 'camera', text: 'Change the view', when: n => n.t > 45 && n.v > 6 && n.v < 40 },
  { id: 'radio', text: 'Next radio station', when: n => n.t > 80 && n.v > 6 && !n.busy },
  { id: 'map', text: 'Map', when: (n, c) => n.t > 110 && !n.busy && !c.missions.waypoint },
  { id: 'photo', text: 'Take a picture', when: n => n.t > 130 && n.still > 2.5 && !n.busy },
  { id: 'timeForward', text: 'Hold to move the sun', when: n => n.t > 180 && n.v > 5 && !n.busy },
  { id: 'weatherNext', text: 'Change the weather', when: n => n.t > 260 && n.v > 5 && !n.busy },
];

/** metres to whoever stands in front */
function ahead(c: Ctx) {
  const p = c.player,
    fx = -Math.sin(p.yaw),
    fz = -Math.cos(p.yaw);
  let d = 99;
  for (const a of c.traffic.near(p.pos, 14)) {
    const x = a.pos[0] - p.pos[0],
      z = a.pos[2] - p.pos[2],
      f = x * fx + z * fz;
    if (f > 0 && Math.abs(x * fz - z * fx) < 1.6) d = Math.min(d, f - a.half[2]);
  }
  return d;
}

const LONG = 7,
  FOUND = 60,
  THERE = 25;

export class Hints {
  private n: Now = { v: 0, t: 0, still: 0, stuck: 0, turn: null, busy: false, sun: 10 };
  private slow = 0;
  private shown = '';
  private own: Hint | null = null;
  private left = 0;
  private pause = 1.5;
  private seen = new Map<Name, { n: number; again: number }>();
  private crash = 0;
  private stations: Poi[] | null = null;

  constructor(
    private ctx: Ctx,
    private el: HTMLElement,
    private next: () => NextTurn | null,
    private notice: (title: string, body: string, seconds: number, icon: string) => void,
  ) {
    ctx.bus.on('collision', e => {
      // what the autopilot runs into behind the title is not the player's business
      if (
        ctx.mode === 'drive' &&
        e.other !== 'ground' &&
        e.other !== 'prop' &&
        e.impulse / ctx.player.mass > (prefs.learned.includes('rewind') ? 11 : 6)
      )
        this.crash = 2.5;
    });
    ctx.bus.on('rewind', e => {
      if (e.on) {
        this.crash = 0;
        this.learn('rewind');
      }
    });
    ctx.bus.on('city', () => {
      this.stations = null;
    });
  }

  private learn(b: Name) {
    if (!prefs.learned.includes(b)) prefs.learned = [...prefs.learned, b];
  }

  /** Did the player use it just now? Behind the title the autopilot moves the same pedals, that does not count: `idle`
   *  only knows human hands. */
  private touched(id: Name): boolean {
    const I = this.ctx.input as PlayerInput,
      own = (I.idle ?? 0) < 0.1,
      rolls = own && this.ctx.player.speed > 4;
    if (id === 'throttle') return own && I.throttle > 0.5;
    if (id === 'steer') return rolls && Math.abs(I.steer) > 0.3;
    if (id === 'brake') return rolls && I.brake > 0.5;
    return id === 'handbrake' ? rolls && I.handbrake > 0.5 : I.pressed(id as 'map');
  }

  update(real: number) {
    const { ctx, n } = this,
      I = ctx.input as PlayerInput,
      p = ctx.player,
      M = ctx.missions;
    this.crash = Math.max(0, this.crash - real);
    // every control the player touches is crossed off, whether we asked for it or not
    for (const x of HINTS)
      if (!prefs.learned.includes(x.id) && this.touched(x.id)) {
        this.learn(x.id);
        if (this.own === x) this.used();
      }
    n.v = Math.abs(p.speed);
    n.t += real;
    n.still = n.v < 0.6 ? n.still + real : 0;
    n.stuck = n.v < 0.6 && I.throttle > 0.6 ? n.stuck + real : 0;
    this.pause -= real;
    if (this.own && (this.left -= real) <= 0) this.drop();
    if ((this.slow -= real) <= 0) {
      this.slow = 0.2;
      n.turn = this.next();
      n.busy = !!M.active;
      n.sun = height(ctx.r.env.hour, ctx.r.env.doy);
      this.places();
    }
    // the mission speaks first, then the tape after a crash, then whatever is still unknown
    const m = M.hint,
      free = !m && !M.offer && M.countdown === null && ctx.camera.mode !== 'scripted';
    if (m) {
      if (this.own) this.drop();
      this.show(m.action as Name | null, m.text);
      return;
    }
    if (!free) {
      if (this.own) this.drop();
      this.show(null, '');
      return;
    }
    if (this.crash > 0) {
      this.show('rewind', 'Hold to rewind');
      return;
    }
    if (!this.own && this.pause <= 0)
      for (const x of HINTS) {
        const s = this.seen.get(x.id);
        if (prefs.learned.includes(x.id) || (s && (s.n > 2 || s.again > n.t)) || !x.when(n, ctx)) continue;
        this.own = x;
        this.left = LONG;
        this.seen.set(x.id, { n: (s?.n ?? 0) + 1, again: n.t + 60 });
        break;
      }
    this.show(this.own?.id ?? null, this.own?.text ?? '');
  }

  private drop() {
    this.own = null;
    this.pause = 6;
  }

  /** the cap fills, a moment to see that it worked, gone */
  private used() {
    const cap = this.el.querySelector('.key');
    cap?.classList.add('did');
    this.left = Math.min(this.left, 0.6);
  }

  private show(id: Name | null, text: string) {
    const key = text ? id + text + this.ctx.input.device : '';
    if (key === this.shown) return;
    const was = this.shown;
    this.shown = key;
    this.el.classList.toggle('gone', !text);
    if (!text) return;
    put(this.el, id ? this.caps(id).map(keycap) : null, h('span', null, text));
    if (!was)
      animate(
        this.el,
        [
          { transform: 'translateX(-1.2rem)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        180,
        'ease-out',
      );
  }

  private caps(id: Name): string[] {
    const I = this.ctx.input as PlayerInput;
    return id === 'steer'
      ? I.device === 'gamepad'
        ? ['Left stick']
        : [I.label('steerLeft'), I.label('steerRight')]
      : [I.label(id)];
  }

  /** driving past a station puts it on the subway map for good; reaching the point set on the map clears it */
  private places() {
    const { ctx } = this,
      [x, , z] = ctx.player.pos;
    this.stations ??= ctx.city.pois.filter(p => p.kind === 'station');
    for (const s of this.stations)
      if (Math.hypot(s.pos[0] - x, s.pos[2] - z) < FOUND && !prefs.stations.includes(s.id)) {
        prefs.stations = [...prefs.stations, s.id];
        const k = prefs.stations.length;
        ctx.audio.play('pickup');
        this.notice(
          s.name,
          k === 1 ? 'Your first station. You can ride here from the map.' : `${k} of ${this.stations.length} stations`,
          k === 1 ? 6 : 4,
          'subway',
        );
      }
    const w = ctx.missions.waypoint;
    if (w && !ctx.missions.active && Math.hypot(w[0] - x, w[2] - z) < THERE) {
      ctx.missions.setWaypoint(null);
      ctx.audio.play('checkpoint');
    }
  }
}
