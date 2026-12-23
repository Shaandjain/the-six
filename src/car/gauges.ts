/** Paints the faces of the instruments, the screens, the number plate and the lettering of the tyres into one atlas.
 *  What moves fast (pointer, digits, shift lights, bars) is drawn by car_gauge.wgsl; the map and the small texts are
 *  repainted a few times a second, and only while the camera can read them. */
import { TU, genMips } from '../gpu/textures';
import type { Ctx } from '../game/api';

type Box = [number, number, number, number];

const W = 2048,
  H = 1024,
  REV: Box = [0, 0, 512, 512],
  LEFT: Box = [512, 0, 480, 312],
  RIGHT: Box = [992, 0, 480, 312],
  PLATE: Box = [1472, 0, 512, 256],
  WATCH: Box = [1472, 256, 256, 256],
  DIGITS: Box = [512, 320, 832, 96],
  TYRE: Box = [1024, 576, 1024, 192],
  CENTRE: Box = [0, 576, 1024, 384]; // same numbers as in car_gauge.wgsl

const YELLOW = '#f2c21a',
  RED = '#d8202a',
  PALE = '#e9ebee',
  DIM = '#7d838b',
  FONT = 'car-strong',
  TEXT = 'car-text';

/** the dial's scale, degrees clockwise from the top: 0 at the lower left, 10 past three o'clock */
const at = (n: number) => ((-124 + 23.7 * n) * Math.PI) / 180;

export class Gauges {
  readonly tex: GPUTexture;
  readonly view: GPUTextureView;
  private c = new OffscreenCanvas(W, H);
  private g = this.c.getContext('2d', { alpha: false })!;
  private wait = 0;
  private box?: Float32Array;
  private boxOf?: unknown;
  private last = '';

  constructor(private d: GPUDevice) {
    this.tex = d.createTexture({
      label: 'car-gauges',
      size: [W, H],
      format: 'rgba8unorm-srgb',
      mipLevelCount: 6,
      usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
    });
    this.view = this.tex.createView();
  }

  async init() {
    await Promise.all(
      [
        [FONT, 'jost-strong'],
        [TEXT, 'jost-text'],
      ].map(async ([n, f]) => {
        try {
          document.fonts.add(await new FontFace(n, `url(/fonts/${f}.woff2)`).load());
        } catch {
          /* the system's sans serif will do */
        }
      }),
    );
    this.g.fillStyle = '#000';
    this.g.fillRect(0, 0, W, H);
    this.dial();
    this.watch();
    this.digits();
    this.tyre();
    this.sides('0:00', '0.0', '20');
    this.idle();
    this.send([0, 0, W, H]);
  }

  private send(r: Box) {
    this.d.queue.copyExternalImageToTexture(
      { source: this.c, origin: [r[0], r[1]] },
      { texture: this.tex, origin: [r[0], r[1]] },
      [r[2], r[3]],
    );
    genMips(this.d, this.tex);
  }

  private text(
    s: string,
    x: number,
    y: number,
    px: number,
    color = PALE,
    align: CanvasTextAlign = 'center',
    font = FONT,
    squeeze = 1,
  ) {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.scale(squeeze, 1);
    g.font = `${px}px ${font}, "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  }

  private ticks(
    cx: number,
    cy: number,
    n: number,
    ang: (i: number) => number,
    len: (i: number) => [number, number, number],
    color: (i: number) => string,
  ) {
    const g = this.g;
    g.lineCap = 'butt';
    for (let i = 0; i < n; i++) {
      const a = ang(i),
        [r0, r1, w] = len(i);
      g.strokeStyle = color(i);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      g.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
      g.stroke();
    }
  }

  /** rev counter: 104 mm across, 4.9 pixels per millimetre */
  private dial() {
    const g = this.g,
      k = 512 / 104,
      c = 256,
      arc = (r: number, w: number, a: number, b: number, col: string) => {
        g.strokeStyle = col;
        g.lineWidth = w * k;
        g.lineCap = 'butt';
        g.beginPath();
        g.arc(c, c, r * k, a - Math.PI / 2, b - Math.PI / 2);
        g.stroke();
      };
    const sh = g.createRadialGradient(c, c, 20, c, c, c);
    sh.addColorStop(0, '#0d0e10');
    sh.addColorStop(0.75, '#070809');
    sh.addColorStop(1, '#17181b');
    g.fillStyle = sh;
    g.beginPath();
    g.arc(c, c, c, 0, 7);
    g.fill();
    arc(48.6, 4.6, at(9), at(10), RED);
    this.ticks(
      c,
      c,
      51,
      i => at(i / 5),
      i => (i % 5 ? [50.8 * k, 46.6 * k, 0.5 * k] : [50.8 * k, 44 * k, 1.1 * k]),
      () => PALE,
    );
    for (let i = 0; i <= 10; i++)
      this.text(
        String(i),
        c + Math.sin(at(i)) * 38 * k,
        c - Math.cos(at(i)) * 38 * k + 2,
        44,
        i >= 9 ? '#ff4038' : PALE,
      );
    this.text('1/min x 1000', c, c - 13 * k, 15, DIM, 'center', TEXT);
    this.text('GT3 RS', c, c - 21 * k, 26, PALE);
    this.text('km/h', c + 15.5 * k, c + 21.5 * k, 15, DIM, 'left', TEXT);
  }

  /** round clock on top of the dashboard, 62 mm across: yellow with black figures */
  private watch() {
    const g = this.g,
      [x, y, w] = WATCH,
      c = [x + w / 2, y + w / 2];
    g.fillStyle = '#e3b50f';
    g.beginPath();
    g.arc(c[0], c[1], w / 2, 0, 7);
    g.fill();
    this.ticks(
      c[0],
      c[1],
      60,
      i => (i / 30) * Math.PI,
      i => [122, i % 5 ? 113 : 106, i % 5 ? 1.6 : 3.6],
      () => '#111',
    );
    for (let i = 1; i <= 12; i++) {
      const a = (i / 6) * Math.PI;
      this.text(String(i * 5), c[0] + Math.sin(a) * 90, c[1] - Math.cos(a) * 90 + 1, 22, '#111');
    }
    g.fillStyle = '#15130a';
    g.beginPath();
    g.roundRect(c[0] - 34, c[1] + 26, 68, 26, 5);
    g.fill();
    this.text('0:00.0', c[0], c[1] + 40, 21, YELLOW);
  }

  private digits() {
    [...'0123456789NRPD-']
      .slice(0, 13)
      .forEach((c, i) => this.text(c, DIGITS[0] + i * 64 + 32, DIGITS[1] + 52, 100, '#fff'));
  }

  /** what is moulded into the side walls, one row each of 64 pixels: size, load and speed of the front tyre, of the
   *  rear one, the name. The surface raises what is white */
  private tyre() {
    const [x, y, w] = TYRE;
    ['275/35 ZR20 (102Y) XL', '335/30 ZR21 (109Y) XL', 'SPORT CUP'].forEach((s, i) =>
      this.text(s, x + w / 2, y + 64 * i + 34, 58, '#fff', 'center', FONT, i > 1 ? 1.35 : 1),
    );
  }

  /** screens beside the dial: 120 x 78 mm, 4 pixels per millimetre */
  private sides(clock: string, trip: string, temp: string) {
    const g = this.g;
    for (const [x, y, w, h] of [LEFT, RIGHT]) {
      g.fillStyle = '#000';
      g.fillRect(x, y, w, h);
    }
    const [x, y, w] = LEFT,
      X = RIGHT[0];
    this.text(clock, x + 34, y + 34, 30, PALE, 'left');
    this.text(`${temp} °C`, x + w - 66, y + 34, 26, DIM, 'right', TEXT);
    g.fillStyle = '#2a2d31';
    g.fillRect(x + 30, y + 58, w - 100, 2);
    g.fillRect(X + 70, y + 58, w - 100, 2);
    this.text('Tyres  bar', x + 34, y + 84, 20, DIM, 'left', TEXT);
    g.strokeStyle = '#8a9097';
    g.lineWidth = 2.5;
    g.beginPath();
    g.roundRect(x + 186, y + 104, 54, 128, 22);
    g.moveTo(x + 192, y + 144);
    g.quadraticCurveTo(x + 213, y + 134, x + 234, y + 144);
    g.moveTo(x + 194, y + 196);
    g.lineTo(x + 232, y + 196);
    g.stroke();
    for (const [i, v] of ['2.0', '2.0', '2.1', '2.1'].entries()) {
      const sx = i & 1 ? 1 : -1;
      this.text(v, x + 213 + sx * 82, y + (i < 2 ? 130 : 210), 36, PALE);
      g.fillStyle = '#58b368';
      g.fillRect(x + 213 + sx * 34 - 4, y + (i < 2 ? 112 : 192), 8, 30);
    }
    this.text(`Trip  ${trip} km`, x + 34, y + 276, 24, PALE, 'left', TEXT);
    this.text('Coolant', X + 76, y + 92, 22, DIM, 'left', TEXT);
    this.text('Oil', X + 76, y + 162, 22, DIM, 'left', TEXT);
    this.text('Fuel', X + 76, y + 232, 22, DIM, 'left', TEXT);
    this.text('NORMAL', X + w - 34, y + 34, 22, YELLOW, 'right');
  }

  /** blue characters on white, the province above, its slogan below */
  plate(text: string) {
    const g = this.g,
      [x, y, w, h] = PLATE,
      blue = '#1b3f8f',
      s = (text || 'THE SIX').toUpperCase().slice(0, 8);
    g.save();
    g.fillStyle = '#9ea1a3';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#e9ebea';
    g.beginPath();
    g.roundRect(x + 3, y + 3, w - 6, h - 6, 18);
    g.fill();
    this.text('ONTARIO', x + w / 2, y + 34, 38, blue, 'center', FONT, 1.1);
    this.text('YOURS TO DISCOVER', x + w / 2, y + h - 24, 22, blue, 'center', FONT, 1.05);
    g.fillStyle = '#6d7072';
    for (const [a, b] of [
      [62, 22],
      [450, 22],
      [62, 234],
      [450, 234],
    ]) {
      g.beginPath();
      g.roundRect(x + a - 14, y + b - 5, 28, 10, 5);
      g.fill();
    }
    g.font = `150px ${FONT}, "Helvetica Neue", Arial, sans-serif`;
    const wide = Math.max(1, g.measureText(s).width);
    this.text(s, x + w / 2, y + 138, 150, blue, 'center', FONT, Math.min(0.86, (w - 44) / wide));
    g.restore();
    this.send(PLATE);
  }

  private idle() {
    const g = this.g,
      [x, y, w, h] = CENTRE;
    g.fillStyle = '#0c0e11';
    g.fillRect(x, y, w, h);
    this.text('THE SIX', x + w / 2, y + h / 2, 64, '#30343a');
  }

  /** map, clock and trip, four times a second */
  live(ctx: Ctx, real: number) {
    this.wait -= real;
    if (this.wait > 0) return;
    this.wait = 0.25;
    const p = ctx.player,
      e = ctx.r.env,
      h = e.hour,
      clock = `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`,
      trip = (p.odometer / 1000).toFixed(1);
    const mean = 9 - 13.5 * Math.cos(((e.doy - 20) / 365) * 2 * Math.PI) - 4 * Math.cos(((h - 3.5) / 24) * 2 * Math.PI),
      temp = String(
        Math.round(
          e.weather.snowfall > 0.05 ? Math.min(mean, -1) : e.weather.rain > 0.05 ? Math.max(mean - 3, 2) : mean,
        ),
      ); // the city's usual temperature on that day and hour
    const key = [clock, trip, temp].join();
    if (key !== this.last) {
      this.last = key;
      this.sides(clock, trip, temp);
      this.send([LEFT[0], LEFT[1], LEFT[2] * 2, LEFT[3]]);
    }
    if (this.map(ctx)) this.send(CENTRE);
  }

  private map(ctx: Ctx) {
    const g = this.g,
      [x, y, w, h] = CENTRE,
      E = ctx.city?.edges ?? [],
      p = ctx.player,
      S = 0.62;
    if (!E.length) return false;
    if (this.boxOf !== E) {
      this.boxOf = E;
      const B = (this.box = new Float32Array(E.length * 4));
      E.forEach((e, i) => {
        let a = 1e9,
          b = 1e9,
          c = -1e9,
          d = -1e9;
        for (let k = 0; k < e.pts.length; k += 3) {
          a = Math.min(a, e.pts[k]);
          c = Math.max(c, e.pts[k]);
          b = Math.min(b, e.pts[k + 2]);
          d = Math.max(d, e.pts[k + 2]);
        }
        B.set([a, b, c, d], i * 4);
      });
    }
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = '#11151a';
    g.fillRect(x, y, w, h);
    g.translate(x + w * 0.5, y + h * 0.68);
    g.rotate(p.yaw);
    g.scale(1 / S, 1 / S);
    g.translate(-p.pos[0], -p.pos[2]);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const R = Math.hypot(w, h) * 0.55 * S,
      B = this.box!,
      near: number[] = [];
    for (let i = 0; i < E.length; i++)
      if (
        B[i * 4] < p.pos[0] + R &&
        B[i * 4 + 2] > p.pos[0] - R &&
        B[i * 4 + 1] < p.pos[2] + R &&
        B[i * 4 + 3] > p.pos[2] - R
      )
        near.push(i);
    for (const pass of [0, 1])
      for (const i of near) {
        const e = E[i];
        g.strokeStyle = pass ? (e.cls <= 2 ? '#8b93a0' : '#5b636f') : '#22272f';
        g.lineWidth = Math.max(5, e.width) + (pass ? 0 : 3);
        g.beginPath();
        for (let k = 0; k < e.pts.length; k += 3)
          k ? g.lineTo(e.pts[k], e.pts[k + 2]) : g.moveTo(e.pts[k], e.pts[k + 2]);
        g.stroke();
      }
    const route = ctx.missions?.route?.pts;
    if (route) {
      g.strokeStyle = YELLOW;
      g.lineWidth = 7;
      g.beginPath();
      for (let k = 0; k < route.length; k += 3) k ? g.lineTo(route[k], route[k + 2]) : g.moveTo(route[k], route[k + 2]);
      g.stroke();
    }
    g.restore();
    const cx = x + w / 2,
      cy = y + h * 0.68;
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(cx, cy - 20);
    g.lineTo(cx + 14, cy + 16);
    g.lineTo(cx, cy + 8);
    g.lineTo(cx - 14, cy + 16);
    g.fill();
    const road = ctx.city.nearestRoad?.(p.pos[0], p.pos[2], p.pos[1], 25)?.edge.name;
    if (road) {
      g.fillStyle = 'rgba(8,10,13,.82)';
      g.fillRect(x, y + h - 56, w, 56);
      this.text(road, cx, y + h - 27, 34, PALE, 'center', TEXT);
    }
    return true;
  }
}
