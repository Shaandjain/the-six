/** Photo mode. The city stands still, the camera is free. One strip of black tiles at the bottom carries a dial per
 *  tile: left and right choose, up and down turn. The picture is taken at full resolution behind the closed shutter,
 *  always in the ordinary colour range, cropped to the chosen frame. */
import type { Ctx, WeatherName } from '../game/api';
import type { GameCamera } from '../camera';
import type { PlayerInput } from '../game/input';
import type { PostApi } from '../post';
import { configureCanvas } from '../gpu/device';
import { clamp, DEG } from '../core/math';
import { abbr, animate, clock, h, pad2, prefs, put, slug, svg, Text, wait } from './dom';
import type { Nav, Scope } from './nav';
import { prompts } from './panel';
import type { Screen } from './shell';
import { dateName, WEATHERS } from './sky';
import { paintWall } from './wall';

type Key =
  'mm' | 'f' | 'focus' | 'shutter' | 'ev' | 'roll' | 'hour' | 'doy' | 'sky' | 'grain' | 'vignette' | 'frame' | 'grid';

interface Dial {
  id: Key;
  label: string;
  /** next value in a direction */
  turn(v: number, d: 1 | -1): number;
  show(v: number): string;
  help: string;
}

const near = (l: number[], v: number) => l.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(l[b] - v) ? i : b), 0);
const ring = (l: number[]) => (v: number, d: number) => l[clamp(near(l, v) + d, 0, l.length - 1)];

const steps =
  (a: number, b: number, s: number, round = false) =>
  (v: number, d: number) => {
    const n = Math.round((v + d * s) / s) * s;
    return round ? (n < a ? n + b - a : n >= b ? n - b + a : n) : clamp(+n.toFixed(4), a, b);
  };

const FAR = [0.3, 0.4, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 30, 45, 65, 100, 200, 500],
  FRAMES: [string, number][] = [
    ['Full', 0],
    ['16:9', 16 / 9],
    ['3:2', 1.5],
    ['1:1', 1],
    ['4:5', 0.8],
    ['2.39', 2.39],
  ];

const far = (m: number) => (m < 10 ? m.toFixed(1) : String(Math.round(m))) + ' m',
  pct = (v: number) => Math.round(v * 100) + ' %';

const DIALS: (Dial | null)[] = [
  {
    id: 'mm',
    label: 'Lens',
    turn: ring([14, 16, 18, 21, 24, 28, 35, 40, 50, 65, 85, 105, 135, 200]),
    show: v => `${v} mm`,
    help: 'Long lenses pull the towers together',
  },
  {
    id: 'f',
    label: 'Aperture',
    turn: ring([1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16]),
    show: v => `f/${v}`,
    help: 'Small numbers blur whatever is not in focus',
  },
  {
    id: 'focus',
    label: 'Focus',
    turn: ring(FAR),
    show: v => (v ? far(v) : 'Auto'),
    help: 'Click something to focus on it',
  },
  {
    id: 'shutter',
    label: 'Shutter',
    turn: ring([2000, 1000, 500, 250, 125, 60, 30, 15]),
    show: v => `1/${v}`,
    help: 'Slow shutters streak the street behind a moving car',
  },
  {
    id: 'ev',
    label: 'Exposure',
    turn: steps(-3, 3, 1 / 3),
    show: v => (Math.abs(v) < 0.05 ? '0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1)),
    help: 'In stops, against what the camera would choose',
  },
  { id: 'roll', label: 'Tilt', turn: steps(-45, 45, 1), show: v => `${Math.round(v)}°`, help: 'Leans the camera' },
  null,
  {
    id: 'hour',
    label: 'Hour',
    turn: steps(0, 24, 1 / 6, true),
    show: clock,
    help: 'The sun stands where it really would',
  },
  {
    id: 'doy',
    label: 'Date',
    turn: steps(1, 366, 5, true),
    show: v => dateName(v).replace(/^(\d+ \w{3})\w*$/, '$1'),
    help: 'Moves the path of the sun',
  },
  {
    id: 'sky',
    label: 'Weather',
    turn: (v, d) => (v + d + WEATHERS.length) % WEATHERS.length,
    show: v => WEATHERS[v]?.[1] ?? '',
    help: 'The ground follows more slowly than the sky',
  },
  null,
  { id: 'grain', label: 'Grain', turn: steps(0, 1, 0.1), show: pct, help: 'Film grain' },
  { id: 'vignette', label: 'Corners', turn: steps(0, 1, 0.1), show: pct, help: 'How much the corners darken' },
  {
    id: 'frame',
    label: 'Frame',
    turn: (v, d) => (v + d + FRAMES.length) % FRAMES.length,
    show: v => FRAMES[v][0],
    help: 'What the saved picture shows',
  },
  {
    id: 'grid',
    label: 'Thirds',
    turn: v => 1 - v,
    show: v => (v ? 'On' : 'Off'),
    help: 'Lines at a third, never in the saved picture',
  },
];

const START = { mm: 35, f: 2.8, focus: 0, shutter: 125, ev: 0, roll: 0, grain: 0.5, vignette: 0.5, frame: 0, grid: 0 },
  ARROWS: Record<string, 'up' | 'down' | 'left' | 'right'> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  };

/** frames the renderer gets at full resolution before the picture is read back */
const SETTLE = 28;

export class Photo implements Screen {
  readonly mode = 'photo' as const;
  readonly fades = true;
  readonly scope: Scope;
  readonly el: HTMLElement;
  private v: Record<Key, number> = { ...START, hour: 12, doy: 200, sky: 0 };
  private tiles = new Map<Key, { el: HTMLElement; val: Text }>();
  private place = new Text(h('span.where'));
  private say = new Text(h('span.tell'));
  private bars = [0, 1].map(() => h('i.bar'));
  private inner = h('div.thirds', null, h('i'), h('i'), h('i'), h('i'));

  private mark = h(
    'div.focus',
    null,
    svg(
      '<path d="M-30-16V-30H-16M16-30H30V-16M30 16V30H16M-16 30H-30V16"/><path d="M-30-16V-30H-16M16-30H30V-16M30 16V30H16M-16 30H-30V16"/>',
      '-32 -32 64 64',
    ),
  );

  private dist = new Text(h('span'));
  private blinds = [h('i.blind.a'), h('i.blind.b')];
  private print = h('div.print.gone');

  private was: {
    view: GameCamera['mode'];
    comp: number;
    grain: number;
    vignette: number;
    hour: number;
    doy: number;
    sky: WeatherName;
  } | null = null;

  private lens = 38;
  private at: [number, number] = [0.5, 0.5];
  private down: { x: number; y: number } | null = null;

  private shot: {
    n: number;
    pose: GameCamera['photo'];
    scale: number;
    hdr: boolean;
    done(c: HTMLCanvasElement | null): void;
  } | null = null;

  private bare = false;
  private markT = 0;

  private get post() {
    return this.ctx.r.modules.post as PostApi | undefined;
  }

  private get cam() {
    return this.ctx.camera as GameCamera;
  }

  constructor(
    private ctx: Ctx,
    private nav: Nav,
    private back: () => void,
  ) {
    const I = ctx.input as PlayerInput,
      keys = () => ['throttle', 'steerLeft', 'brake', 'steerRight'].map(b => I.label(b as never)),
      wasd = keys().every(k => k.length === 1) ? keys().join('') : 'Drive keys';
    const strip = h(
      'div.wall.strip',
      null,
      h('div.grout'),
      h(
        'div.dials',
        null,
        DIALS.map(d => (d ? this.dial(d) : h('i.blank'))),
      ),
      h(
        'div.photobar',
        null,
        this.place.el,
        this.say.el,
        prompts(nav, [
          { key: 'Enter', text: 'Take the picture', run: () => void this.take() },
          { key: wasd, pad: 'stick', text: 'Move' },
          { key: 'drag', pad: 'RS', text: 'Look' },
          { key: 'L', pad: 'RB', text: 'Last look', run: () => this.recall() },
          { key: 'H', pad: 'Y', text: 'Hide', run: () => this.hide(true) },
          { key: 'Esc', text: 'Leave', run: back },
        ]),
      ),
    );
    paintWall(strip, { tile: '#17171a', trim: '#0d0d0e', ink: '#f6f4ec', accent: '#c8202a' });
    this.mark.append(this.dist.el);
    this.el = h('div.photo', null, this.bars, this.inner, this.mark, this.blinds, strip, this.print);
    this.scope = {
      el: this.el,
      back: () => (this.bare ? this.hide(false) : back()),
      free: true,
      hands: true,
      pad: p => {
        if (p.hit.size && this.bare && !p.hit.has(1)) {
          this.hide(false);
          return;
        }
        if (p.hit.has(0)) void this.take();
        if (p.hit.has(3)) this.hide(true);
        if (p.hit.has(2)) this.focusOn(0.5, 0.5);
        if (p.hit.has(5)) this.recall();
      },
    };
  }

  private dial(d: Dial) {
    const val = new Text(h('b')),
      el = h(
        'div.ptile',
        { tabIndex: 0, role: 'spinbutton', aria: { label: d.label }, onfocus: () => this.say.set(d.help) },
        h('i.up'),
        val.el,
        h('span', null, d.label),
        h('i.dn'),
      );
    this.tiles.set(d.id, { el, val });
    el.addEventListener('nav', e => {
      const k = (e as CustomEvent).detail;
      if (k === 'up' || k === 'down') {
        e.preventDefault();
        this.turn(d, k === 'up' ? 1 : -1);
      }
    });
    el.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        if (Math.abs(e.deltaY) > 3) this.turn(d, e.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    el.addEventListener('click', e => {
      const b = el.getBoundingClientRect();
      this.turn(d, e.clientY < b.y + b.height / 2 ? 1 : -1);
    });
    return el;
  }

  // ---------------------------------------------------------------- in and out
  enter() {
    const { ctx, cam } = this,
      e = ctx.r.env,
      L = this.post?.look;
    this.was = {
      view: cam.mode,
      comp: ctx.r.exposure.comp,
      grain: L?.grain ?? 0.5,
      vignette: L?.vignette ?? 0.5,
      hour: e.hour,
      doy: e.doy,
      sky: ctx.weather.name,
    };
    Object.assign(this.v, START, {
      hour: e.hour,
      doy: e.doy,
      sky: Math.max(
        0,
        WEATHERS.findIndex(w => w[0] === ctx.weather.name),
      ),
      grain: this.was.grain,
      vignette: this.was.vignette,
    });
    this.at = [0.5, 0.5];
    this.hide(false);
    this.print.classList.add('gone');
    cam.mode = 'photo';
    this.lens = cam.photo ? cam.photo.fov : 38;
    if (cam.photo) cam.photo.speed = 6;
    const [x, , z] = ctx.player.pos,
      road = ctx.city.nearestRoad(x, z, undefined, 60)?.edge.name;
    this.place.set([road && abbr(road), ctx.city.hoodAt(x, z)].filter(Boolean).join(', '));
    this.apply();
    addEventListener('keydown', this.key, true);
    addEventListener('pointerdown', this.press);
    addEventListener('pointerup', this.lift);
    addEventListener('wheel', this.zoom, { passive: false });
  }

  leave() {
    const { ctx, cam, was, post } = this;
    removeEventListener('keydown', this.key, true);
    removeEventListener('pointerdown', this.press);
    removeEventListener('pointerup', this.lift);
    removeEventListener('wheel', this.zoom);
    if (!was) return;
    this.finish(null);
    if (cam.photo) cam.photo.roll = 0;
    cam.mode = was.view;
    ctx.r.exposure.comp = was.comp;
    if (post) {
      Object.assign(post.look, { grain: was.grain, vignette: was.vignette });
      post.dof.on = false;
      post.pan.shutter = 0;
    }
    if (Math.abs(ctx.r.env.hour - was.hour) > 0.01) ctx.weather.setHour(was.hour);
    ctx.r.env.doy = was.doy;
    if (ctx.weather.name !== was.sky) ctx.weather.set(was.sky, 0.01);
    this.was = null;
  }

  private turn(d: Dial, dir: 1 | -1) {
    let v = this.v[d.id];
    if (d.id === 'focus' && !v) v = this.post?.exposure.distance ?? 8;
    const n = d.turn(v, dir);
    if (n === this.v[d.id]) return;
    this.v[d.id] = n;
    this.ctx.audio.play('tick');
    this.markT = 1.5;
    this.apply(d.id);
  }

  /** writes the dials into the camera, the sky and the film */
  private apply(only?: Key) {
    const { ctx, v, post, cam } = this,
      all = !only,
      on = (k: Key) => all || only === k;
    ctx.r.exposure.comp = v.ev;
    if (cam.photo) cam.photo.roll = v.roll * DEG;
    if (post) {
      post.dof.on = v.f < 16;
      post.dof.fstop = v.f;
      post.dof.focus = v.focus;
      post.dof.at = this.at;
      const p = ctx.player.vel;
      post.pan.shutter = Math.hypot(...p) > 0.5 ? 1 / v.shutter : 0;
      post.pan.velocity = [p[0], p[1], p[2]];
      post.look.grain = v.grain;
      post.look.vignette = v.vignette;
    }
    if (only === 'hour') ctx.weather.setHour(v.hour);
    if (only === 'doy') ctx.r.env.doy = v.doy;
    if (only === 'sky') ctx.weather.set(WEATHERS[v.sky][0], 1.2);
    if (on('frame') || on('grid')) this.crop();
    for (const d of DIALS)
      if (d) {
        const t = this.tiles.get(d.id)!;
        t.val.set(d.show(v[d.id]));
        t.el.setAttribute('aria-valuetext', d.show(v[d.id]));
        t.el.setAttribute('aria-valuenow', String(v[d.id]));
      }
  }

  /** the part of the window that is saved */
  private box() {
    const W = innerWidth,
      H = innerHeight,
      a = FRAMES[this.v.frame][1] || W / H,
      w = Math.min(W, H * a),
      ht = Math.min(H, W / a);
    return { x: (W - w) / 2, y: (H - ht) / 2, w, h: ht };
  }

  private crop() {
    const b = this.box(),
      side = b.x > 0.5;
    this.bars.forEach((e, i) => {
      Object.assign(
        e.style,
        side
          ? {
              top: '0',
              bottom: '0',
              width: b.x + 'px',
              height: '',
              [i ? 'right' : 'left']: '0',
              [i ? 'left' : 'right']: '',
            }
          : {
              left: '0',
              right: '0',
              width: '',
              height: b.y + 'px',
              [i ? 'bottom' : 'top']: '0',
              [i ? 'top' : 'bottom']: '',
            },
      );
    });
    this.inner.classList.toggle('gone', !this.v.grid);
    Object.assign(this.inner.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  }

  private hide(on: boolean) {
    if (on === this.bare) return;
    this.bare = on;
    this.el.classList.toggle('bare', on);
  }

  private recall() {
    const l = prefs.photo;
    if (l.mm === undefined) {
      this.say.set('Take a picture first, its look is kept for next time.');
      return;
    }
    Object.assign(this.v, l, { focus: 0 });
    this.ctx.weather.setHour(this.v.hour);
    this.ctx.r.env.doy = this.v.doy;
    this.ctx.weather.set(WEATHERS[this.v.sky][0], 1.2);
    this.apply();
    this.say.set('The look of your last picture');
    this.ctx.audio.play('confirm');
  }

  // ---------------------------------------------------------------- hands
  /** Arrow keys also steer the car, and with it the free camera: they have to be caught before the game sees them. */
  private key = (e: KeyboardEvent) => {
    if (this.nav.scope !== this.scope || e.metaKey || e.ctrlKey || e.altKey) return;
    const c = e.code,
      mine = () => {
        e.preventDefault();
        e.stopPropagation();
        this.nav.use('keyboard');
      },
      photo = (this.ctx.input as PlayerInput).keys?.photo?.includes(c),
      dir = ARROWS[c];
    if (this.bare && !/^(Key[WASDQE]|Space|Shift|Enter)/.test(c)) {
      mine();
      this.hide(false);
      return;
    }
    if (dir) {
      mine();
      this.nav.move(dir);
    } else if (c === 'Enter') {
      mine();
      if (!e.repeat) void this.take();
    } else if (c === 'KeyH') {
      mine();
      this.hide(true);
    } else if (c === 'KeyL') {
      mine();
      this.recall();
    } else if (photo) {
      mine();
      if (!e.repeat) {
        this.nav.onBack?.();
        this.back();
      }
    } else if (c === 'Backspace') {
      mine();
      const k = [...this.tiles].find(t => t[1].el === document.activeElement)?.[0];
      if (k && this.was) {
        const o = { ...START, ...this.was, sky: WEATHERS.findIndex(w => w[0] === this.was!.sky) } as unknown as Record<
          Key,
          number
        >;
        this.v[k] = o[k];
        this.apply(k);
      }
    }
  };

  private free = (t: EventTarget | null) => !(t instanceof Element && t.closest('.strip'));

  private press = (e: PointerEvent) => {
    this.down = this.free(e.target) ? { x: e.clientX, y: e.clientY } : null;
  };

  private lift = (e: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    if (this.bare) this.hide(false);
    else this.focusOn(e.clientX / innerWidth, e.clientY / innerHeight);
  };

  private zoom = (e: WheelEvent) => {
    if (!this.free(e.target)) return;
    e.preventDefault();
    if (Math.abs(e.deltaY) > 3) this.turn(DIALS[0]!, e.deltaY < 0 ? 1 : -1);
  };

  private focusOn(x: number, y: number) {
    this.at = [x, y];
    this.v.focus = 0;
    this.markT = 2;
    this.apply('focus');
    this.ctx.audio.play('tick');
  }

  // ---------------------------------------------------------------- per frame, right after the city was drawn
  frame(real: number) {
    const { cam, v, post, shot } = this,
      P = cam.photo,
      want = (2 * Math.atan(12 / v.mm)) / DEG;
    if (P) {
      this.lens += (want - this.lens) * (1 - Math.exp(-real * 11));
      if (Math.abs(this.lens - want) < 0.02) this.lens = want;
      P.fov = this.lens;
    }
    this.markT = Math.max(0, this.markT - real);
    const auto = !v.focus,
      m = this.mark;
    m.classList.toggle('dim', this.markT <= 0);
    m.style.transform = `translate(${Math.round((auto ? this.at[0] : 0.5) * innerWidth)}px, ${Math.round((auto ? this.at[1] : 0.5) * innerHeight)}px)`;
    this.dist.set(this.markT > 0 ? far(auto ? (post?.exposure.distance ?? 10) : v.focus) : '');
    if (!shot) return;
    if (P) Object.assign(P, shot.pose, { pos: [...shot.pose.pos] });
    (this.ctx.input as PlayerInput).takeDrag?.(); // nothing moves while the shutter is open
    const r = this.ctx.r,
      gpu = this.ctx.gpu;
    shot.n++;
    if (shot.n === SETTLE - 6 && shot.hdr) configureCanvas(gpu, false);
    if (shot.n < SETTLE || (r.loading && shot.n < 240)) return;
    this.finish(this.grab());
  }

  /** Must run in the same task as the drawing: a moment later the canvas is empty. */
  private grab(): HTMLCanvasElement | null {
    const s = this.ctx.canvas;
    if (!s?.width || !s.height) return null;
    const b = this.box(),
      k = s.width / innerWidth,
      c = document.createElement('canvas');
    c.width = Math.round(b.w * k);
    c.height = Math.round(b.h * k);
    c.getContext('2d', { colorSpace: 'srgb' })!.drawImage(
      s,
      Math.round(b.x * k),
      Math.round(b.y * k),
      c.width,
      c.height,
      0,
      0,
      c.width,
      c.height,
    );
    return c;
  }

  private finish(c: HTMLCanvasElement | null) {
    const s = this.shot;
    if (!s) return;
    this.shot = null;
    const r = this.ctx.r;
    if (s.hdr) configureCanvas(this.ctx.gpu, true);
    if (r.outW) r.resize(r.outW, r.outH, s.scale);
    s.done(c);
  }

  /** queen-st-w-2143: street and minute, so a folder of pictures reads like a walk */
  private name() {
    const { ctx } = this,
      [x, y, z] = ctx.r.camera.pos,
      road = ctx.city.nearestRoad(x, z, y, 80)?.edge.name || ctx.city.hoodAt(x, z) || 'toronto',
      t = Math.floor(ctx.r.env.hour * 60 + 1e-6);
    return `the-six-${slug(abbr(road))}-${pad2(Math.floor(t / 60) % 24)}${pad2(t % 60)}.png`;
  }

  async take() {
    if (this.shot) return;
    const { ctx, cam } = this,
      r = ctx.r,
      name = this.name();
    ctx.audio.play('photo-shutter');
    const shut = this.blinds.map(b =>
      animate(b, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], 70, 'ease-in'),
    );
    await Promise.all(shut.map(a => a.finished));
    if (!this.was) return;
    const pose = cam.photo
        ? { ...cam.photo, pos: [...cam.photo.pos] as [number, number, number] }
        : { pos: [0, 0, 0] as [number, number, number], yaw: 0, pitch: 0, roll: 0, fov: 38, speed: 6 },
      got = new Promise<HTMLCanvasElement | null>(done => {
        this.shot = { n: 0, pose, scale: r.renderScale, hdr: r.gpu?.output === 'hdr', done };
      });
    if (r.outW) r.resize(r.outW, r.outH, 1);
    const c = await got;
    this.blinds.forEach(b => animate(b, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], 90, 'ease-out'));
    if (!c) return;
    const blob = await new Promise<Blob | null>(f => c.toBlob(f, 'image/png'));
    if (!blob) {
      this.say.set('The picture could not be saved.');
      return;
    }
    const url = URL.createObjectURL(blob),
      a = h('a', { href: url, download: name });
    a.click();
    prefs.photo = { ...this.v };
    this.show(url, name);
  }

  /** a paper print of what was saved */
  private async show(url: string, name: string) {
    const img = h('img', { src: url, alt: '' });
    await img.decode().catch(() => {});
    put(this.print, img, h('span', null, name));
    this.print.classList.remove('gone');
    const mine = this.print.firstChild;
    animate(this.print, [{ transform: 'translateY(-110%)' }, { transform: 'none' }], 260);
    await wait(5000);
    if (this.print.firstChild === mine) {
      await animate(
        this.print,
        [{ transform: 'none' }, { transform: 'translateY(-110%)' }],
        180,
        'ease-in',
      ).finished.catch(() => {});
      if (this.print.firstChild === mine) this.print.classList.add('gone');
    }
    URL.revokeObjectURL(url);
  }
}
