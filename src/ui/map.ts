/** The big map. Printed like the maps on a platform: flat land, white streets, line colours. Drag, wheel, keys or
 *  sticks move it; a click or Enter puts the waypoint there. The ground is rasterised in square tiles per zoom step (a
 *  few milliseconds per frame), everything with words or meaning is drawn live on top. */
import type { Ctx, MissionMark, Poi, Route } from '../game/api';
import type { PlayerInput } from '../game/input';
import { clamp, type Vec3 } from '../core/math';
import { cased, clock, h, metres, motion, prefs, put, unit } from './dom';
import { mark, markFor, path, symbol, token } from './icons';
import { MapData, type MapStyle } from './mapdata';
import { along, joinStreets, placeNames, Taken, textWidth, type Label, type Street } from './maplabels';
import { where } from './missions';
import type { Nav, Scope } from './nav';
import { prompts } from './panel';
import type { Screen } from './shell';
import { height } from './sky';
import { nameWidth, schemeOf, wallName } from './wall';

interface Theme {
  style: MapStyle;
  ink: string;
  halo: string;
  hood: string;
  soft: string;
}

const DAY: Theme = {
  ink: '#1c1c1e',
  halo: '#fffdf6',
  hood: '#8d2a31',
  soft: '#5d594f',
  style: {
    land: '#ebe5d6',
    building: '#d9d1c0',
    water: '#9ec5dc',
    park: '#bfd8ab',
    rail: '#d5cebf',
    square: '#f4efe3',
    beach: '#ead9ac',
    transit: 0,
    roads: {
      lane: ['#fffdf6', 4.5],
      local: ['#fffdf6', 9, '#c6bdaa'],
      tertiary: ['#fffdf6', 12, '#b8ae99'],
      main: ['#fffdf6', 17, '#978b73'],
      highway: ['#f3a94f', 19, '#8a5416'],
    },
  },
};

const NIGHT: Theme = {
  ink: '#f6f4ec',
  halo: '#151618',
  hood: '#f0b54a',
  soft: '#b9b6ac',
  style: {
    land: '#1b1c1f',
    building: '#292b2f',
    water: '#143f61',
    park: '#1f3d2a',
    rail: '#232427',
    square: '#33353a',
    beach: '#4e4735',
    transit: 0,
    roads: {
      lane: ['#3f4146', 4.5],
      local: ['#5c5e64', 9, '#141518'],
      tertiary: ['#777980', 12, '#141518'],
      main: ['#a3a29c', 16, '#101113'],
      highway: ['#c47c2c', 19, '#101113'],
    },
  },
};

const FILTERS: [id: string, label: string, (m: Item) => boolean][] = [
  ['all', 'Everything', () => true],
  ['missions', 'Missions', m => m.t !== 'mark' || m.m.kind === 'mission'],
  ['play', 'Races and challenges', m => m.t !== 'mark' || m.m.kind !== 'mission'],
  ['stations', 'Subway stations', m => m.t === 'station'],
  ['places', 'Places', m => m.t === 'place'],
];

type Item =
  | { t: 'station'; p: Poi; x: number; z: number; name: string }
  | { t: 'place'; p: Poi; x: number; z: number; name: string }
  | { t: 'mark'; m: MissionMark; x: number; z: number; name: string };

const TILE = 512,
  ZMAX = 5;

const KIND: Record<MissionMark['kind'], [icon: string, disc: string, name: string]> = {
  mission: ['star', '#f8c300', 'Mission'],
  race: ['flag', '#c8202a', 'Race'],
  trial: ['clock', '#c8202a', 'Time trial'],
  showcase: ['star', '#0b4a94', 'Showcase'],
  errand: ['pin', '#f6f4ec', 'Errand'],
  trap: ['radar', '#0d0d0e', 'Speed trap'],
  zone: ['radar', '#0d0d0e', 'Speed zone'],
  drift: ['drift', '#0d0d0e', 'Drift zone'],
  jump: ['jump', '#0d0d0e', 'Jump'],
  find: ['star', '#00853c', 'Find'],
};

/** who keeps its place when two icons collide */
const RANK = { station: 0, mark: 1, place: 2 },
  BIG = /mission|race|trial|showcase/;

export interface MapActions {
  back(): void;
  ride(p: Poi): void;
  start(id: string): void;
}

export class BigMap implements Screen {
  readonly el: HTMLElement;
  readonly scope: Scope;
  readonly mode = 'map' as const;
  readonly fades = true;

  private cv = h('canvas.sheet', {
    tabIndex: 0,
    data: { first: '1' },
    aria: { label: 'Map of the city. Arrow keys move it, E and Q zoom, Enter sets the waypoint at the cross.' },
  });

  private g = this.cv.getContext('2d', { alpha: false })!;
  private sign = h('div.mapsign', { aria: { live: 'polite' } });
  private filter = h('b');
  private scale = h('span.scale', null, h('i'), h('b'));
  private data: MapData | null = null;
  private streets: Street[] = [];
  private items: Item[] = [];
  private theme = DAY;
  private tiles = new Map<string, { c: HTMLCanvasElement; n: number }>();
  private spare: HTMLCanvasElement[] = [];
  private n = 0;
  /** centre in metres, zoom in css px per metre; the shown values follow the wanted ones */
  private x = 0;
  private z = 0;
  private k = 0.5;
  private wx = 0;
  private wz = 0;
  private wk = 0.5;
  private vx = 0;
  private vz = 0;
  private names: Label[] = [];
  private namesFor = { d: 0, box: [0, 0, 0, 0] as [number, number, number, number], theme: DAY, filter: '' };
  private dirty = true;
  private mouse: [number, number] | null = null;
  private drag: { x: number; y: number; moved: number } | null = null;
  private hover: Item | null = null;
  private signKey = '';
  /** what the sign hides, css px */
  private cover: DOMRect | null = null;
  private route: Route | null = null;
  private routeFor = '';
  private hoods: { name: string; x: number; z: number; r: number }[] = [];
  /** icons that would cover each other step aside: offset in metres */
  private aside = new Map<Item, [number, number]>();
  /** where the name of a thing stands: right, left, below, above */
  private side = new Map<Item, number>();
  private towns: { lines: string[]; x: number; z: number }[] = [];
  private refs: { t: string; c: string; x: number; z: number }[] = [];

  constructor(
    private ctx: Ctx,
    nav: Nav,
    private o: MapActions,
  ) {
    const cycle = (d: number) => {
      const i = FILTERS.findIndex(f => f[0] === this.show());
      prefs.mapHide = [FILTERS[(i + d + FILTERS.length) % FILTERS.length][0]];
      this.filter.textContent = FILTERS.find(f => f[0] === this.show())![1];
      this.dirty = true;
      this.signKey = '';
    };
    this.el = h(
      'div.bigmap',
      null,
      this.cv,
      this.sign,
      h(
        'div.mapbar',
        null,
        h('span.show', null, 'Showing ', this.filter),
        this.scale,
        prompts(nav, [
          { key: 'Tab', text: 'Show other things', pad: 'RB', run: () => cycle(1) },
          { key: 'arrows', text: 'Move', pad: 'stick' },
          { key: 'Q', text: '', pad: 'LT' },
          { key: 'E', text: 'Zoom', pad: 'RT' },
          { key: 'C', text: 'Find the car', pad: 'Y', run: () => this.home() },
          { key: 'Enter', text: 'Set waypoint', pad: 'A' },
          { key: 'Esc', text: 'Back', run: () => o.back() },
        ]),
      ),
    );
    this.filter.textContent = FILTERS.find(f => f[0] === this.show())![1];
    new ResizeObserver(() => {
      this.cover = this.sign.getBoundingClientRect();
      this.dirty = true;
    }).observe(this.sign);
    this.scope = {
      el: this.el,
      free: true,
      back: () => o.back(),
      pad: p => {
        if (p.hit.has(3)) this.home();
        if (p.hit.has(5)) cycle(1);
        if (p.hit.has(4)) cycle(-1);
        if (p.hit.has(2)) this.second();
        if (p.held(12)) this.zoom(1.03);
        if (p.held(13)) this.zoom(1 / 1.03);
      },
    };
    const cv = this.cv,
      at = (e: PointerEvent | WheelEvent): [number, number] => [e.offsetX, e.offsetY];
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      this.vx = this.vz = 0;
      this.mouse = at(e);
    });
    cv.addEventListener('pointermove', e => {
      this.mouse = at(e);
      this.dirty = true;
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      d.moved += Math.hypot(dx, dy);
      d.x = e.clientX;
      d.y = e.clientY;
      if (d.moved < 5) return;
      this.x = this.wx -= dx / this.k;
      this.z = this.wz -= dy / this.k;
      this.vx = -dx / this.k;
      this.vz = -dy / this.k;
    });
    cv.addEventListener('pointerup', e => {
      const d = this.drag;
      this.drag = null;
      if (d && d.moved < 5) this.choose(...this.world(...at(e)), this.pick(...at(e)));
    });
    cv.addEventListener('pointerleave', () => {
      this.mouse = null;
      this.dirty = true;
    });
    cv.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        this.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0028)), ...at(e));
      },
      { passive: false },
    );
    cv.addEventListener('click', e => {
      if (e.detail === 0) {
        const c = this.centre();
        this.choose(...this.world(...c), this.pick(...c, 26));
      }
    });
    addEventListener(
      'keydown',
      e => {
        if (nav.scope !== this.scope || e.repeat) return;
        if (e.code === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
          cycle(e.shiftKey ? -1 : 1);
        } else if (e.code === 'KeyC') this.home();
        else if (e.code === 'KeyF') this.second();
        else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoom(1.5);
        else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoom(1 / 1.5);
      },
      true,
    );
  }

  private show() {
    return FILTERS.some(f => f[0] === prefs.mapHide[0]) ? prefs.mapHide[0] : 'all';
  }

  setData(d: MapData) {
    this.data = d;
    this.streets = [];
    this.tiles.clear();
    this.namesFor.d = 0;
    this.hoods = d.city.hoods
      .map(q => {
        let x = 0,
          z = 0,
          a = 0;
        const p = q.poly,
          n = p.length;
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n,
            c = p[i] * p[j + 1] - p[j] * p[i + 1];
          a += c;
          x += (p[i] + p[j]) * c;
          z += (p[i + 1] + p[j + 1]) * c;
        }
        return { name: q.name, x: a ? x / (3 * a) : p[0], z: a ? z / (3 * a) : p[1], r: Math.sqrt(Math.abs(a / 2)) };
      })
      .sort((a, b) => b.r - a.r)
      // some come in two pieces: the larger one is named
      .filter((q, i, all) => all.findIndex(o => o.name === q.name) === i);
  }

  private collect() {
    const { city, missions: M } = this.ctx;
    this.items = [
      ...city.pois
        .filter(p => p.kind === 'station')
        .map(p => {
          const [x, z] = this.data?.onLine(p.pos[0], p.pos[2]) ?? [p.pos[0], p.pos[2]];
          return { t: 'station' as const, p, x, z, name: p.name };
        }),
      ...city.pois
        .filter(p => p.name && !/station|mission|hood|view/.test(p.kind))
        .map(p => ({ t: 'place' as const, p, x: p.pos[0], z: p.pos[2], name: p.name })),
      ...M.marks
        .filter(m => m.kind !== 'find' || m.done)
        .map(m => ({ t: 'mark' as const, m, x: m.pos[0], z: m.pos[2], name: cased(m.title) })),
    ];
  }

  // ---------------------------------------------------------------- opening, moving
  enter() {
    const p = this.ctx.player.pos,
      night = height(this.ctx.r.env.hour, this.ctx.r.env.doy) < -3 ? NIGHT : DAY;
    if (night !== this.theme) {
      this.theme = night;
      this.tiles.clear();
    }
    this.el.classList.toggle('night', night === NIGHT);
    if (this.data && !this.streets.length) this.streets = joinStreets(this.data.city);
    this.collect();
    this.size();
    this.x = this.wx = p[0];
    this.z = this.wz = p[2];
    this.wk = clamp(this.wk, Math.max(0.24, this.far), 1.2);
    this.k = motion.reduced ? this.wk : this.wk * 1.35;
    this.namesFor.d = 0;
    this.dirty = true;
    this.signKey = '';
    this.hover = null;
    this.findRoute();
  }

  private size() {
    const d = Math.min(2, devicePixelRatio || 1),
      w = Math.round(innerWidth * d),
      t = Math.round(innerHeight * d);
    if (this.cv.width !== w || this.cv.height !== t) {
      this.cv.width = w;
      this.cv.height = t;
      this.dirty = true;
      this.namesFor.d = 0;
    }
  }

  home() {
    const p = this.ctx.player.pos;
    this.wx = p[0];
    this.wz = p[2];
    this.wk = Math.max(this.wk, 0.45);
    this.vx = this.vz = 0;
    this.dirty = true;
  }

  private centre(): [number, number] {
    return [innerWidth / 2, innerHeight / 2];
  }

  private world(sx: number, sy: number): [number, number] {
    return [this.x + (sx - innerWidth / 2) / this.k, this.z + (sy - innerHeight / 2) / this.k];
  }

  private at(x: number, z: number): [number, number] {
    return [(x - this.x) * this.k + innerWidth / 2, (z - this.z) * this.k + innerHeight / 2];
  }

  /** never further out than the city fills the window */
  private get far() {
    const B = this.ctx.city.bounds;
    return Math.max(innerWidth / (B.max[0] - B.min[0]), innerHeight / (B.max[1] - B.min[1]), 0.06);
  }

  private zoom(f: number, sx = innerWidth / 2, sy = innerHeight / 2) {
    const n = clamp(this.wk * f, this.far, ZMAX),
      g = this.wk / n,
      ox = (sx - innerWidth / 2) / this.wk,
      oz = (sy - innerHeight / 2) / this.wk;
    this.wx += ox * (1 - g);
    this.wz += oz * (1 - g);
    this.wk = n;
    this.dirty = true;
  }

  private pick(sx: number, sy: number, r = 18): Item | null {
    let best: Item | null = null,
      bd = r * unit.k;
    for (const i of this.visible()) {
      const [x, y] = this.spot(i),
        d = Math.hypot(x - sx, y - sy) - (i.t === 'mark' ? 3 : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** zoom step, two of them to a doubling: what is shown and where it stands is decided for its lowest zoom and holds
   *  for all of it */
  private get step() {
    return 2 ** (Math.floor(Math.log2(this.k) * 2 + 0.05) / 2);
  }

  private visible() {
    const id = this.show(),
      f = FILTERS.find(q => q[0] === id)![2],
      d = this.step;
    return this.items.filter(
      i => f(i) && (id !== 'all' || (i.t === 'place' ? d > 0.3 : i.t !== 'mark' || BIG.test(i.m.kind) || d > 0.2)),
    );
  }

  private radius(i: Item) {
    return (i.t === 'station' ? 9.5 : i.t === 'place' ? 13 : BIG.test(i.m.kind) ? 15.6 : 12) * unit.k;
  }

  private spot(i: Item): [number, number] {
    const o = this.aside.get(i);
    return o ? this.at(i.x + o[0], i.z + o[1]) : this.at(i.x, i.z);
  }

  private settle(seen: Item[], d: number) {
    const done: { x: number; y: number; r: number }[] = [],
      kerb = Math.max(24 * d, 17 * unit.k);
    this.aside.clear();
    for (const i of seen) {
      const x0 = i.x * d,
        y0 = i.z * d,
        r = this.radius(i);
      let x = x0,
        y = y0;
      if (i.t === 'place') {
        x += Math.cos(i.p.yaw) * kerb;
        y -= Math.sin(i.p.yaw) * kerb;
      } // the point is the lane one drives up to, the place lies to its right
      for (let pass = 0; pass < 2; pass++)
        for (const o of done) {
          const dx = x - o.x,
            dy = y - o.y,
            l = Math.hypot(dx, dy),
            w = r + o.r + 1;
          if (l < w) {
            const [a, b] = l > 0.5 ? [dx / l, dy / l] : [0.8, -0.6];
            x = o.x + a * w;
            y = o.y + b * w;
          }
        }
      done.push({ x, y, r });
      if (x !== x0 || y !== y0) this.aside.set(i, [(x - x0) / d, (y - y0) / d]);
    }
  }

  // ---------------------------------------------------------------- waypoint, subway, start
  private choose(x: number, z: number, it: Item | null) {
    const { missions: M, city, audio } = this.ctx,
      w = M.waypoint,
      near = w && Math.hypot(w[0] - (it?.x ?? x), w[2] - (it?.z ?? z)) * this.k < 22;
    if (near) {
      M.setWaypoint(null);
      audio.play('back');
    } else {
      const hit = it ? null : city.nearestRoad(x, z, undefined, Math.max(60, 40 / this.k)),
        p: Vec3 = it ? (it.t === 'mark' ? [it.x, 0, it.z] : [...it.p.pos]) : hit ? [...hit.pos] : [x, 0, z];
      M.setWaypoint(p);
      audio.play('waypoint');
    }
    this.findRoute();
    this.dirty = true;
    this.signKey = '';
    this.namesFor.d = 0;
  }

  private findRoute() {
    const { missions: M, city, player } = this.ctx,
      w = M.waypoint,
      key = w ? w.join() : '';
    if (key === this.routeFor) return;
    this.routeFor = key;
    const r = w ? (M.route ?? city.route(player.pos, w)) : null;
    this.route = r && { pts: r.pts.slice(), length: r.length, turns: [] };
  }

  private open(p: Poi) {
    return prefs.stations.includes(p.id);
  }

  /** the second thing one can do with a place: ride there or begin there */
  private second() {
    const i = this.hover;
    if (i?.t === 'station' && this.open(i.p)) this.o.ride(i.p);
    else if (i?.t === 'mark' && !i.m.locked && /mission|race|trial|showcase|errand/.test(i.m.kind))
      this.o.start(i.m.id);
    else this.ctx.audio.play('error');
  }

  // ---------------------------------------------------------------- frame
  frame(real: number) {
    this.size();
    const I = this.ctx.input as PlayerInput,
      m = I.stroll?.() ?? { x: 0, y: 0, z: 0, fast: false };
    if (m.x || m.z || m.y) {
      const v = (760 * (m.fast ? 2.2 : 1) * real) / this.k;
      this.wx += m.x * v;
      this.wz -= m.z * v;
      this.vx = this.vz = 0;
      if (m.y) this.zoom(Math.exp(m.y * 2.1 * real));
      this.mouse = null;
      this.dirty = true;
    }
    if (!this.drag && Math.hypot(this.vx, this.vz) * this.k > 0.4 && !motion.reduced) {
      this.wx += this.vx;
      this.wz += this.vz;
      const f = Math.exp(-real * 7);
      this.vx *= f;
      this.vz *= f;
      this.dirty = true;
    }
    const B = this.ctx.city.bounds,
      hx = Math.min(innerWidth / 2 / this.wk, (B.max[0] - B.min[0]) / 2),
      hz = Math.min(innerHeight / 2 / this.wk, (B.max[1] - B.min[1]) / 2);
    this.wx = clamp(this.wx, B.min[0] + hx, B.max[0] - hx);
    this.wz = clamp(this.wz, B.min[1] + hz, B.max[1] - hz);
    const e = motion.reduced ? 1 : 1 - Math.exp(-real * 14);
    if (Math.abs(this.wk / this.k - 1) > 1e-3 || Math.hypot(this.wx - this.x, this.wz - this.z) * this.k > 0.05) {
      this.k *= (this.wk / this.k) ** e;
      this.x += (this.wx - this.x) * e;
      this.z += (this.wz - this.z) * e;
      this.dirty = true;
    } else {
      this.k = this.wk;
      this.x = this.wx;
      this.z = this.wz;
    }
    if (!this.data || !this.dirty) return;
    this.dirty = false;
    this.draw();
    this.point();
  }

  private draw() {
    const { g, data, theme: T, k } = this,
      D = this.cv.width / innerWidth,
      W = innerWidth,
      H = innerHeight,
      u = unit.k,
      [x0, z0] = this.world(0, 0),
      [x1, z1] = this.world(W, H);
    this.n++;
    // ground: tiles of the zoom step at or above the present scale
    const L = Math.ceil(Math.log2((k * D) / 0.125) - 0.05),
      den = 0.125 * 2 ** L,
      span = TILE / den,
      t0 = performance.now();
    g.setTransform(D, 0, 0, D, 0, 0);
    g.fillStyle = T.style.land;
    g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high';
    for (let j = Math.floor(z0 / span); j <= Math.floor(z1 / span); j++)
      for (let i = Math.floor(x0 / span); i <= Math.floor(x1 / span); i++) {
        let c = this.tiles.get(`${L}:${i}:${j}`)?.c;
        if (!c && performance.now() - t0 < 9) c = this.raster(L, i, j, den, span);
        const [sx, sy] = this.at(i * span, j * span);
        if (c) {
          this.tiles.get(`${L}:${i}:${j}`)!.n = this.n;
          g.drawImage(c, sx, sy, span * k + 0.4, span * k + 0.4);
        } else {
          this.dirty = true;
          this.coarse(g, L, i, j, sx, sy, span * k);
        }
      }
    const world = () => g.setTransform(D * k, 0, 0, D * k, D * (W / 2 - this.x * k), D * (H / 2 - this.z * k)),
      screen = () => g.setTransform(D, 0, 0, D, 0, 0);
    g.lineJoin = g.lineCap = 'round';
    // transit: streetcars thin, subway thick with a casing
    world();
    const near = k > 0.9;
    for (const kind of ['streetcar', 'subway'] as const)
      for (const pass of kind === 'subway' ? [0, 1] : [1])
        for (const t of data!.transit)
          if (t.line.kind === kind) {
            const w = (kind === 'subway' ? (near ? 7 : clamp(k * 14, 4.6, 6.4)) : clamp(k * 5, 1.4, 3)) * u,
              dash = kind === 'subway' && near;
            if (dash && !pass) continue;
            g.lineCap = dash ? 'butt' : 'round';
            g.setLineDash(dash ? [(17 * u) / k, (9 * u) / k] : []);
            g.lineWidth = (pass ? w : w + 3.2 * u) / k;
            g.strokeStyle = pass ? t.line.color : T.halo;
            g.stroke(t.path);
          }
    g.setLineDash([]);
    g.lineCap = 'round';
    if (this.route) {
      const P = this.route.pts;
      for (const [w, c] of [
        [9, '#0d0d0e'],
        [5.4, '#f8c300'],
      ] as const) {
        g.lineWidth = (w * u) / k;
        g.strokeStyle = c;
        g.beginPath();
        for (let i = 0; i < P.length; i += 3) i ? g.lineTo(P[i], P[i + 2]) : g.moveTo(P[i], P[i + 2]);
        g.stroke();
      }
    }
    screen();
    const seen = this.visible().sort((a, b) => RANK[a.t] - RANK[b.t]);
    this.label([x0, z0, x1, z1], seen);
    this.streetNames();
    this.hoodNames();
    this.lineRefs();
    for (const i of seen) if (i !== this.hover) this.item(i, false);
    if (this.hover) this.item(this.hover, true);
    const w = this.ctx.missions.waypoint;
    if (w) this.pin(...this.at(w[0], w[2]));
    this.car();
    if (!this.mouse && Math.hypot(this.x - this.ctx.player.pos[0], this.z - this.ctx.player.pos[2]) * k > 14 * u)
      this.cross();
    this.ruler();
    if (this.tiles.size > 140)
      for (const [key, t] of [...this.tiles].sort((a, b) => a[1].n - b[1].n).slice(0, 50))
        if (t.n !== this.n) {
          this.spare.push(t.c);
          this.tiles.delete(key);
        }
  }

  private raster(L: number, i: number, j: number, den: number, span: number) {
    const c = this.spare.pop() ?? h('canvas');
    c.width = c.height = TILE;
    const g = c.getContext('2d', { alpha: false })!,
      S = this.theme.style,
      m = 24 / den;
    g.setTransform(den, 0, 0, den, -i * span * den, -j * span * den);
    const far = den < 0.45,
      mid = den < 0.9;
    this.data!.draw(
      g,
      {
        ...S,
        roads: far
          ? { tertiary: S.roads.tertiary, main: S.roads.main, highway: S.roads.highway }
          : mid
            ? { ...S.roads, lane: undefined }
            : S.roads,
      },
      [i * span - m, j * span - m, (i + 1) * span + m, (j + 1) * span + m],
      den,
      den > 0.3,
    );
    this.tiles.set(`${L}:${i}:${j}`, { c, n: this.n });
    return c;
  }

  /** until a tile is ready its place shows the coarser one */
  private coarse(g: CanvasRenderingContext2D, L: number, i: number, j: number, sx: number, sy: number, s: number) {
    for (let up = 1; up < 5; up++) {
      const f = 2 ** up,
        a = Math.floor(i / f),
        b = Math.floor(j / f),
        t = this.tiles.get(`${L - up}:${a}:${b}`);
      if (t) {
        t.n = this.n;
        const q = TILE / f;
        g.drawImage(t.c, (i - a * f) * q, (j - b * f) * q, q, q, sx, sy, s, s);
        return;
      }
    }
  }

  // ---------------------------------------------------------------- words
  /** names are chosen for a zoom step and an area larger than the window, and kept until the view leaves either */
  private label(b: [number, number, number, number], seen: Item[]) {
    const d = this.step,
      u = unit.k,
      N = this.namesFor,
      filter = this.show();
    if (
      N.d === d &&
      N.theme === this.theme &&
      N.filter === filter &&
      b[0] >= N.box[0] &&
      b[1] >= N.box[1] &&
      b[2] <= N.box[2] &&
      b[3] <= N.box[3]
    )
      return;
    this.settle(seen, d);
    const mx = (b[2] - b[0]) * 0.5,
      mz = (b[3] - b[1]) * 0.5,
      box = [b[0] - mx, b[1] - mz, b[2] + mx, b[3] + mz] as [number, number, number, number],
      T = new Taken(d),
      near = seen.filter(i => i.x > box[0] && i.x < box[2] && i.z > box[1] && i.z < box[3]);
    const car = this.ctx.player.pos,
      w = this.ctx.missions.waypoint;
    T.box(car[0], car[2], -58 * u, -17 * u, 58 * u, 44 * u, true); // the car and its "You are here"
    if (w) T.box(w[0], w[2], -13 * u, -41 * u, 13 * u, 0, true);
    this.side.clear();
    this.towns = [];
    this.refs = [];
    this.names = [];
    this.namesFor = { d, box, theme: this.theme, filter };
    for (const i of near) {
      const o = this.aside.get(i) ?? [0, 0],
        r = this.radius(i);
      T.box(i.x + o[0], i.z + o[1], -r, -r, r, r, true);
    }
    // neighbourhoods in their middle or a little beside it, narrow ones on two lines
    if (d < 1.2)
      for (const q of this.hoods) {
        if (q.r * d < 34 * u || q.x < box[0] || q.x > box[2] || q.z < box[1] || q.z > box[3]) continue;
        const size = this.hoodSize(d),
          width = (t: string) =>
            (textWidth(t.toUpperCase(), "10px 'Six Station'") * size) / 10 + 0.08 * size * t.length,
          cut = q.name.lastIndexOf(' '),
          lines = cut > 0 && width(q.name) > q.r * d * 1.7 ? [q.name.slice(0, cut), q.name.slice(cut + 1)] : [q.name],
          hw = Math.max(...lines.map(width)) / 2,
          hh = size * 0.62 * lines.length;
        for (const [ox, oy] of [
          [0, 0],
          [0, 26],
          [0, -26],
          [34, 0],
          [-34, 0],
          [0, 52],
          [0, -52],
          [60, 30],
          [-60, 30],
          [60, -30],
          [-60, -30],
          [0, 80],
          [0, -80],
        ]) {
          const x = q.x + (ox * u) / d,
            z = q.z + (oy * u) / d;
          if (T.box(x, z, -hw, -hh, hw, hh)) {
            this.towns.push({ lines, x, z });
            break;
          }
        }
      }
    // the streets everybody steers by, then stations and places, route numbers, and at last whatever small street still
    // finds room
    placeNames(
      this.streets.filter(s => s.cls < 4),
      d,
      u,
      box,
      T,
      this.names,
    );
    const said = this.towns.map(t => ({ n: t.lines.join(' '), x: t.x, z: t.z }));
    for (const i of near) {
      if (!this.named(i, d) || said.some(s => s.n === i.name && Math.hypot(s.x - i.x, s.z - i.z) * d < 200)) continue;
      const w = textWidth(i.name) * 1.4 * u,
        r = this.radius(i) + 9.5,
        h = 8 * u,
        o = this.aside.get(i) ?? [0, 0],
        x = i.x + o[0],
        z = i.z + o[1];
      const at = [
        [r, -h, r + w, h],
        [-r - w, -h, -r, h],
        [-w / 2, r, w / 2, r + 2 * h],
        [-w / 2, -r - 2 * h, w / 2, -r],
      ].findIndex(q => T.box(x, z, q[0], q[1], q[2], q[3]));
      if (at >= 0) {
        this.side.set(i, at);
        said.push({ n: i.name, x: i.x, z: i.z });
      }
    }
    if (d > 0.1)
      for (const t of this.data!.transit)
        if (t.line.kind === 'streetcar') {
          const w = 7 + 9 * t.line.ref.length,
            part = [...t.line.parts].sort((p, q) => q.length - p.length)[0];
          if (!part || t.line.ref.length > 4) continue;
          let run = 220;
          for (let i = 3; i < part.length; i += 3) {
            run += Math.hypot(part[i] - part[i - 3], part[i + 2] - part[i - 1]) * d;
            const x = part[i],
              z = part[i + 2];
            if (
              run > 420 * u &&
              x > box[0] &&
              x < box[2] &&
              z > box[1] &&
              z < box[3] &&
              T.box(x, z, (-w / 2) * u, -9 * u, (w / 2) * u, 9 * u)
            ) {
              run = 0;
              this.refs.push({ t: t.line.ref, c: t.line.color, x, z });
            }
          }
        }
    placeNames(
      this.streets.filter(s => s.cls > 3),
      d,
      u,
      box,
      T,
      this.names,
    );
  }

  private streetNames() {
    const { g, theme: T, k } = this,
      D = this.cv.width / innerWidth;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    g.fillStyle = T.ink;
    g.strokeStyle = T.halo;
    for (const l of this.names) {
      const [x, y] = this.at(l.x, l.z);
      if (x < -200 || y < -200 || x > innerWidth + 200 || y > innerHeight + 200) continue;
      g.font = `700 ${l.size}px 'Six Text'`;
      g.lineWidth = l.size * 0.45; // wide enough to interrupt a streetcar line behind the name
      if (!l.bent) {
        const c = Math.cos(l.a) * D,
          s = Math.sin(l.a) * D;
        g.setTransform(c, s, -s, c, x * D, y * D);
        g.strokeText(l.st.text, 0, l.size * 0.33);
        g.fillText(l.st.text, 0, l.size * 0.33);
        continue;
      }
      // round a bend every letter stands on its own bit of street
      const [, , dir] = along(l.st, l.at),
        back = Math.abs(Math.atan2(Math.sin(dir - l.a), Math.cos(dir - l.a))) > Math.PI / 2 ? -1 : 1,
        w = (textWidth(l.st.text) * l.size) / 10;
      for (const pass of [0, 1]) {
        let at = -w / 2;
        for (const ch of l.st.text) {
          const cw = (textWidth(ch) * l.size) / 10,
            m = l.at + (back * (at + cw / 2)) / k,
            [p0, p1] = along(l.st, m - 6 / k),
            [q0, q1] = along(l.st, m + 6 / k),
            a = Math.atan2(q1 - p1, q0 - p0) + (back < 0 ? Math.PI : 0),
            [cx, cy] = this.at((p0 + q0) / 2, (p1 + q1) / 2),
            c = Math.cos(a) * D,
            s = Math.sin(a) * D;
          g.setTransform(c, s, -s, c, cx * D, cy * D);
          pass ? g.fillText(ch, 0, l.size * 0.33) : g.strokeText(ch, 0, l.size * 0.33);
          at += cw;
        }
      }
    }
    g.setTransform(D, 0, 0, D, 0, 0);
  }

  private hoodSize(d: number) {
    return (d < 0.24 ? 17 : d < 0.49 ? 21 : 26) * unit.k;
  }

  private hoodNames() {
    const { g, theme: T } = this,
      size = this.hoodSize(this.namesFor.d);
    g.font = `${size}px 'Six Station'`;
    g.letterSpacing = '.08em';
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.26;
    g.strokeStyle = T.halo;
    const s = this.cover;
    for (const q of this.towns) {
      const [x, y] = this.at(q.x, q.z);
      if (x < -200 || y < -50 || x > innerWidth + 200 || y > innerHeight + 50) continue;
      if (s && x - s.right < 190 * unit.k && y - s.bottom < 40 * unit.k) {
        // half a word beside the sign is worse than none
        const hw = Math.max(...q.lines.map(t => g.measureText(t.toUpperCase()).width)) / 2 + 4;
        if (x - hw < s.right && x + hw > s.left && y - size * 0.7 * q.lines.length < s.bottom) continue;
      }
      q.lines.forEach((t, i) => {
        const yy = y + size * (0.35 + (i - (q.lines.length - 1) / 2) * 1.16),
          up = t.toUpperCase(),
          wide = (n: number) => g.measureText(up.slice(0, n)).width;
        g.fillStyle = T.halo; // a streetcar line showing between two words would read as a hyphen
        for (let s = up.indexOf(' '); s > 0; s = up.indexOf(' ', s + 1))
          g.fillRect(x - wide(up.length) / 2 + wide(s), yy - size * 0.74, wide(s + 1) - wide(s), size * 0.78);
        g.strokeText(up, x, yy);
        g.fillStyle = T.hood;
        g.fillText(up, x, yy);
      });
    }
    g.letterSpacing = '0px';
  }

  private lineRefs() {
    const g = this.g,
      u = unit.k;
    g.textAlign = 'center';
    g.font = `700 ${13 * u}px 'Six Text'`;
    for (const q of this.refs) {
      const [x, y] = this.at(q.x, q.z),
        w = (6 + 8.4 * q.t.length) * u;
      if (x < -40 || y < -20 || x > innerWidth + 40 || y > innerHeight + 20) continue;
      g.fillStyle = '#fff';
      g.fillRect(x - w / 2 - 1.5 * u, y - 9.5 * u, w + 3 * u, 19 * u);
      g.fillStyle = q.c;
      g.fillRect(x - w / 2, y - 8 * u, w, 16 * u);
      g.fillStyle = '#fff';
      g.fillText(q.t, x, y + 4.6 * u);
    }
  }

  // ---------------------------------------------------------------- things on the map
  private named(i: Item, d: number) {
    return i.t === 'station' ? d > 0.2 : i.t === 'place' ? d > 0.45 : i.m.kind === 'mission' ? d > 0.45 : d > 0.9;
  }

  private item(i: Item, on: boolean) {
    const [x, y] = this.spot(i),
      { g, theme: T } = this,
      u = unit.k * (on ? 1.25 : 1);
    if (x < -40 || y < -40 || x > innerWidth + 40 || y > innerHeight + 40) return;
    let r = 12 * u;
    if (i.t === 'station') {
      r = 9.5 * u;
      const open = this.open(i.p);
      this.disc(x, y, r, '#0d0d0e');
      this.disc(x, y, r * 0.66, '#fff');
      if (open) this.disc(x, y, r * 0.32, '#0d0d0e');
    } else if (i.t === 'place') this.icon(markFor(i.p), x, y, 0.8 * u);
    else {
      const m = i.m,
        [ico, disc] = KIND[m.kind],
        big = m.kind === 'mission' || /race|trial|showcase/.test(m.kind);
      r = (big ? 13 : 9.5) * u;
      const fill = m.locked
          ? '#a7a59d'
          : m.done && m.medal
            ? { gold: '#e8b93c', silver: '#c9cdd0', bronze: '#c17f4a' }[m.medal]
            : disc,
        dark = /^#(f|e|c9|c1|a7)/.test(fill);
      this.disc(x, y, r + 2.6 * u, '#0d0d0e');
      this.disc(x, y, r + 1 * u, '#f6f4ec');
      this.disc(x, y, r - 0.8 * u, fill);
      if (m.done && m.medal) this.glyph('6', x, y, r * 1.25, '#0d0d0e');
      else this.sym(m.locked ? 'lock' : ico, x, y, r * 1.12, dark ? '#0d0d0e' : '#fff');
    }
    const at = on ? (this.side.get(i) ?? 0) : this.side.get(i);
    if (at === undefined) return;
    const s = 14 * unit.k * (on ? 1.1 : 1),
      gap = r + 5 * unit.k;
    g.font = `700 ${s}px 'Six Text'`;
    g.textAlign = (['left', 'right', 'center', 'center'] as const)[at];
    const tx = x + [gap, -gap, 0, 0][at],
      ty = y + s * 0.34 + [0, 0, gap + s * 0.5, -gap - s * 0.5][at];
    g.lineWidth = s * 0.3;
    g.strokeStyle = T.halo;
    g.strokeText(i.name, tx, ty);
    g.fillStyle = T.ink;
    g.fillText(i.name, tx, ty);
  }

  private disc(x: number, y: number, r: number, c: string) {
    const g = this.g;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = c;
    g.fill();
  }

  private glyph(t: string, x: number, y: number, s: number, c: string) {
    const g = this.g;
    g.font = `${s}px 'Six Station'`;
    g.textAlign = 'center';
    g.fillStyle = c;
    g.fillText(t, x, y + s * 0.35);
  }

  private sym(name: string, x: number, y: number, s: number, c: string) {
    const g = this.g,
      f = s / 24;
    g.save();
    g.translate(x - s / 2, y - s / 2);
    g.scale(f, f);
    g.lineWidth = 2.6;
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = c;
    g.stroke(path(name));
    g.restore();
  }

  private icon(name: string, x: number, y: number, s: number) {
    const g = this.g,
      p = path(name),
      T = this.theme;
    g.save();
    g.translate(x - 16 * s, y - 17 * s);
    g.scale(s, s);
    g.lineJoin = g.lineCap = 'round';
    g.lineWidth = 7.5;
    g.strokeStyle = T.halo;
    g.stroke(p);
    g.lineWidth = 2.1;
    g.strokeStyle = T.ink;
    g.stroke(p);
    g.restore();
  }

  private pin(x: number, y: number) {
    const g = this.g,
      u = unit.k;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x - 4 * u, y - 11 * u, x - 13 * u, y - 17 * u, x - 13 * u, y - 27 * u);
    g.arc(x, y - 27 * u, 13 * u, Math.PI, 0);
    g.bezierCurveTo(x + 13 * u, y - 17 * u, x + 4 * u, y - 11 * u, x, y);
    g.closePath();
    g.lineWidth = 5 * u;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#c8202a';
    g.fill();
    this.disc(x, y - 27 * u, 5 * u, '#fff');
  }

  private car() {
    const g = this.g,
      p = this.ctx.player,
      [x, y] = this.at(p.pos[0], p.pos[2]),
      u = unit.k * 10;
    g.save();
    g.translate(x, y);
    g.save();
    g.rotate(-p.yaw);
    g.beginPath();
    g.moveTo(0, -1.6 * u);
    g.lineTo(1.2 * u, 1.3 * u);
    g.lineTo(0, 0.7 * u);
    g.lineTo(-1.2 * u, 1.3 * u);
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = 0.95 * u;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#c8202a';
    g.fill();
    g.restore();
    const t = 'You are here',
      s = 1.4 * u;
    g.font = `700 ${s}px 'Six Text'`;
    const w = g.measureText(t).width;
    g.fillStyle = '#c8202a';
    g.fillRect(-w / 2 - 0.7 * u, 2.1 * u, w + 1.4 * u, 2.2 * u);
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText(t, 0, 3.7 * u);
    g.restore();
  }

  private cross() {
    const g = this.g,
      [x, y] = this.centre(),
      u = unit.k;
    for (const [w, c] of [
      [5, '#fff'],
      [2.4, '#0d0d0e'],
    ] as const) {
      g.lineWidth = w * u;
      g.strokeStyle = c;
      g.lineCap = 'butt';
      g.beginPath();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        g.moveTo(x + dx * 8 * u, y + dy * 8 * u);
        g.lineTo(x + dx * 22 * u, y + dy * 22 * u);
      }
      g.stroke();
    }
  }

  private ruler() {
    const want = (150 * unit.k) / this.k,
      p = 10 ** Math.floor(Math.log10(want)),
      m = [5, 2, 1].map(f => f * p).find(v => v <= want) ?? p,
      [bar, txt] = this.scale.children as unknown as HTMLElement[];
    bar.style.width = m * this.k + 'px';
    const t = metres(m, this.ctx.settings.units);
    if (txt.textContent !== t) txt.textContent = t;
  }

  // ---------------------------------------------------------------- the sign: what is under the pointer or the cross
  private point() {
    const c = this.mouse ?? this.centre(),
      it = this.drag && this.drag.moved > 5 ? this.hover : this.pick(...c, this.mouse ? 18 : 26);
    if (it !== this.hover) {
      this.hover = it;
      this.dirty = true;
      if (it) this.ctx.audio.play('hover');
    }
    this.cv.style.cursor = this.drag && this.drag.moved > 5 ? 'grabbing' : it ? 'pointer' : 'crosshair';
    const [x, z] = it ? [it.x, it.z] : this.world(...c),
      w = this.ctx.missions.waypoint,
      road = it ? '' : where(this.ctx, [x, 0, z]) || 'The lake',
      key = (it ? it.t + it.name : road) + this.routeFor + this.theme.ink;
    if (key === this.signKey) return;
    this.signKey = key;
    const { ctx } = this,
      u = ctx.settings.units;
    const way =
      w && this.route
        ? h(
            'p.way',
            null,
            h('b', null, metres(this.route.length, u)),
            ` to the waypoint, about ${Math.max(1, Math.round((this.route.length / 1000) * 1.6))} min`,
          )
        : w
          ? h('p.way', null, 'No road leads to the waypoint.')
          : null;
    if (!it) {
      const [a, b] = road.split(', ');
      put(this.sign, h('div.what', null, h('h2', null, a), b ? h('p', null, b) : null), way);
      return;
    }
    if (it.t === 'station') {
      const s = schemeOf(it.p),
        open = this.open(it.p),
        rail = it.x !== it.p.pos[0]; // the ferry dock and Exhibition lie on no subway line
      const name = wallName(it.p),
        size = Math.min(4.4, 36 / nameWidth(name, 0.08));
      put(
        this.sign,
        h(
          'div.stname',
          { style: { background: s.tile, color: s.ink, '--trim': s.trim } },
          h('i.band'),
          h('b.st', { style: { fontSize: `${size.toFixed(2)}rem` } }, name),
        ),
        h(
          'div.what',
          null,
          h(
            'p',
            null,
            rail
              ? open
                ? 'Open. The subway takes you here.'
                : 'Drive past once and the subway will take you here from anywhere.'
              : open
                ? 'Open. You can ride here from anywhere.'
                : 'Drive past once and you can ride here from anywhere.',
          ),
          open ? this.act(rail ? 'Take the subway' : 'Ride there', 'F', 'X', () => this.o.ride(it.p)) : null,
        ),
        way,
      );
      return;
    }
    if (it.t === 'place') {
      put(
        this.sign,
        h(
          'div.what.big',
          null,
          mark(markFor(it.p)),
          h('div', null, h('h2', null, it.name), h('p', null, where(ctx, it.p.pos))),
        ),
        way,
      );
      return;
    }
    const m = it.m,
      d = ctx.missions.list.find(q => q.id === m.id);
    put(
      this.sign,
      h(
        'div.what.big',
        null,
        m.medal || m.kind === 'mission' ? token(m.medal ?? null) : symbol(KIND[m.kind][0]),
        h(
          'div',
          null,
          h('h2', null, it.name),
          h(
            'p',
            null,
            `${KIND[m.kind][2]}${m.stars !== undefined ? `, ${m.stars} of 3 stars` : ''}${m.locked ? ', not open yet' : d?.hour !== undefined ? `, ${clock(d.hour)}` : ''}`,
          ),
          d ? h('p', null, d.blurb) : null,
          !m.locked && /mission|race|trial|showcase|errand/.test(m.kind)
            ? this.act('Start now', 'F', 'X', () => this.o.start(m.id))
            : null,
        ),
      ),
      way,
    );
  }

  private act(text: string, key: string, pad: string, run: () => void) {
    const g = (this.ctx.input as PlayerInput).device === 'gamepad';
    return h('button.do', { type: 'button', tabIndex: -1, onclick: run }, text, h('span.key', null, g ? pad : key));
  }
}
