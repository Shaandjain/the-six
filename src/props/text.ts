/** Lettering for signs. Names are set from the glyph sheet into panels of one two-channel atlas: r = distance to the
 *  outline (sharp close up), g = coverage (right average far away). Panels are reference counted, a few are set per
 *  frame, the oldest unused one is recycled. */
import type { Renderer } from '../render/renderer';
import { hoodInk } from './districts';
import type { Font } from './format';
import type { Tables } from './tables';

export type LabelKind = 'street' | 'cast' | 'gantry' | 'stop' | 'hood';

export interface Label {
  kind: LabelKind;
  x: number;
  y: number;
  w: number;
  h: number;
  key: string;
  refs: number;
  used: number;
  ready: boolean;
  /** hood: colour of the letters; stop: which rows are night routes, a bit each */
  ink: number;
  /** stop: number of rows; gantry: height of the amber strip in 1/15 of the panel */
  strip: number;
}

/** distance in pixels at the ends of the 8-bit scale */
const RANGE = 6,
  MIPS = 5;

const SIZE: Record<LabelKind, [number, number]> = {
  street: [448, 96],
  cast: [448, 96],
  gantry: [512, 240],
  stop: [128, 192],
  hood: [256, 48],
};

const TYPE: Record<string, string> = {
  Street: 'St',
  Avenue: 'Ave',
  Road: 'Rd',
  Boulevard: 'Blvd',
  Crescent: 'Cres',
  Drive: 'Dr',
  Place: 'Pl',
  Square: 'Sq',
  Court: 'Ct',
  Terrace: 'Terr',
  Gardens: 'Gdns',
  Parkway: 'Pkwy',
  Circle: 'Cir',
  Lane: 'Lane',
  Expressway: 'Expy',
  Circuit: 'Circt',
  Trail: 'Tr',
  Way: 'Way',
};

const DIR: Record<string, string> = { West: 'W', East: 'E', North: 'N', South: 'S' };

/** "Queen Street West" -> ["Queen", "St", "W"] the way the city sets it: name and direction large, type small and
 *  raised */
export function splitStreet(name: string): [name: string, type: string, dir: string] {
  const w = name.trim().split(/\s+/),
    last = (of: Record<string, string>) => (w.length > 1 && of[w[w.length - 1]] ? of[w.pop()!] : '');
  const dir = last(DIR),
    type = last(TYPE);
  return [w.join(' '), type, dir];
}

/** amber exit strip at the foot of a gantry panel, in 1/15 of its height */
const EXIT = 4,
  isExit = (foot?: string) => !!foot && /^exit/i.test(foot.trim());

/** route numbers of a transit stop, at most three */
const routes = (s: string) =>
  s
    .split('|')[0]
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 3);

const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x)));

/** distance field of a panel while it is being set */
interface Panel {
  d: Float32Array;
  w: number;
  h: number;
}

export function createText(r: Renderer, T: Tables, font: Font, sheet: Uint8Array) {
  const slots: Label[] = [],
    byKey = new Map<string, Label>(),
    wait: Label[] = [];
  let tick = 0;
  const grid = (kind: LabelKind, x0: number, y0: number, nx: number, ny: number) => {
    const [w, h] = SIZE[kind];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        slots.push({
          kind,
          x: x0 + i * w,
          y: y0 + j * h,
          w,
          h,
          key: '',
          refs: 0,
          used: 0,
          ready: false,
          ink: 0,
          strip: 0,
        });
  };
  grid('street', 0, 0, 4, 11);
  grid('hood', 0, 1056, 7, 2);
  grid('cast', 0, 1152, 4, 4);
  grid('stop', 1792, 0, 2, 8);
  grid('gantry', 0, 1536, 4, 2);

  const advance = (s: string, i: number) => (font.glyphs[s[i]]?.adv ?? 0.3) + (font.kern[s[i] + s[i + 1]] ?? 0);
  const width = (s: string) => {
    let w = 0;
    for (let i = 0; i < s.length; i++) w += advance(s, i);
    return w;
  };
  /** sets one run of text: x, y = left end of the baseline in panel pixels, em = size, sx = horizontal squeeze. Returns
   *  where it ends */
  const run = ({ d, w, h }: Panel, s: string, x: number, y: number, em: number, sx = 1) => {
    const k = em / font.em,
      kx = k * sx,
      range = font.range * k * (sx < 1 ? (1 + sx) / 2 : 1);
    for (let i = 0; i < s.length; i++) {
      const g = font.glyphs[s[i]];
      if (!g) continue;
      const at = (a: number, b: number) =>
        a < 0 || b < 0 || a >= g.w || b >= g.h ? 0 : sheet[(g.y + b) * font.w + g.x + a];
      const x0 = x + g.ox * em * sx,
        y0 = y + g.oy * em,
        x1 = Math.min(w, x0 + g.w * kx),
        y1 = Math.min(h, y0 + g.h * k);
      for (let py = Math.max(0, Math.floor(y0)); py < y1; py++)
        for (let px = Math.max(0, Math.floor(x0)); px < x1; px++) {
          const u = (px + 0.5 - x0) / kx - 0.5,
            v = (py + 0.5 - y0) / k - 0.5,
            a = Math.floor(u),
            b = Math.floor(v),
            fu = u - a,
            fv = v - b;
          const q =
            (at(a, b) * (1 - fu) + at(a + 1, b) * fu) * (1 - fv) +
            (at(a, b + 1) * (1 - fu) + at(a + 1, b + 1) * fu) * fv;
          d[py * w + px] = Math.max(d[py * w + px], (q / 127.5 - 1) * range);
        }
      x += advance(s, i) * em * sx;
    }
    return x;
  };
  /** size that makes capitals a given share of the panel height; squeeze that keeps a width; below `least` the letters
   *  get smaller instead of narrower */
  const caps = (share: number, h: number) => (share * h) / font.cap;
  const squeeze = (sx: number, least: number) => {
    const k = sx < least ? sx / least : 1;
    return { k, f: sx / k };
  };

  const LAY: Record<LabelKind, (p: Panel, s: string) => void> = {
    street(p, s) {
      const [name, type, dir] = splitStreet(s),
        em = caps(0.58, p.h);
      /** text, size, gap before it */
      const parts: [string, number, number][] = [[name, em, 0]];
      if (type) parts.push([type, em * 0.62, em * 0.12]);
      if (dir) parts.push([dir, em, em * 0.17]);
      const w = parts.reduce((a, [q, e, g]) => a + width(q) * e + g, 0),
        sx = Math.min(1, (p.w * 0.86) / w),
        k = Math.max(0.7, squeeze(sx, 0.72).k),
        f = Math.min(1, sx / k);
      const base = p.h * 0.5 + (font.cap * em * k) / 2;
      let x = (p.w - w * k * f) / 2;
      for (const [q, e, g] of parts) x = run(p, q, x + g * k * f, base - font.cap * (em - e) * k, e * k, f);
    },
    cast(p, s) {
      const [name, type, dir] = splitStreet(s),
        t = [name, type && type + '.', dir && dir + '.'].filter(Boolean).join('  ').toUpperCase(),
        em = caps(0.6, p.h),
        gap = 0.05;
      const w = (width(t) + gap * t.length) * em,
        sx = Math.min(1.15, (p.w * 0.92) / w),
        { k, f } = squeeze(sx, 0.62);
      let x = (p.w - w * sx) / 2;
      for (const ch of t) {
        run(p, ch, x, p.h * 0.5 + (font.cap * em * k) / 2, em * k, f);
        x += ((font.glyphs[ch]?.adv ?? 0.3) + gap) * em * sx;
      }
    },
    gantry(p, s) {
      const [top, foot] = s.split('|'),
        exit = isExit(foot),
        rows = top
          .split(',')
          .map(q => q.trim())
          .slice(0, 3),
        area = exit ? p.h * (1 - EXIT / 15) : p.h;
      const n = rows.length + (foot && !exit ? 0.8 : 0),
        em = Math.min(0.3 * p.h, (area * 0.86) / (n * 1.18));
      let y = (area - n * em * 1.18) / 2 + em * 0.94;
      for (const l of rows) {
        run(p, l, p.w * 0.06, y, em, Math.min(1, (p.w * 0.88) / (width(l) * em)));
        y += em * 1.18;
      }
      if (!foot) return;
      const e = exit ? ((p.h * EXIT) / 15) * 0.72 : em * 0.8,
        w = Math.min(p.w * 0.88, width(foot) * e);
      run(
        p,
        foot,
        exit ? (p.w - w) / 2 : p.w * 0.94 - w,
        exit ? p.h * (1 - EXIT / 30) + (font.cap * e) / 2 : y - em * 0.12,
        e,
        w / (width(foot) * e),
      );
    },
    stop(p, s) {
      routes(s).forEach((l, i) => {
        const em = caps(0.2, p.h),
          sx = Math.min(1, (p.w * 0.68) / (width(l) * em));
        run(p, l, (p.w - width(l) * em * sx) / 2, ((i + 0.5) * p.h) / 3 + (font.cap * em) / 2, em, sx);
      });
    },
    hood(p, s) {
      const em = caps(0.6, p.h),
        sx = Math.min(1, (p.w * 0.94) / (width(s) * em)),
        { k, f } = squeeze(sx, 0.7);
      run(p, s, (p.w - width(s) * em * sx) / 2, p.h / 2 + (font.cap * em * k) / 2, em * k, f);
    },
  };
  /** letters to pixels, with its own mip chain, because panels of one atlas come and go */
  const set = (l: Label) => {
    const p: Panel = { d: new Float32Array(l.w * l.h).fill(-99), w: l.w, h: l.h };
    LAY[l.kind](p, l.key.slice(l.key.indexOf(':') + 1));
    let a = new Uint8Array(l.w * l.h * 2),
      { w, h } = l;
    p.d.forEach((d, i) => {
      a[i * 2] = byte((d / RANGE + 1) * 127.5);
      a[i * 2 + 1] = byte((d + 0.5) * 255);
    });
    for (let m = 0; m < MIPS; m++) {
      r.gpu.queue.writeTexture(
        { texture: T.textTex, mipLevel: m, origin: [l.x >> m, l.y >> m] },
        a,
        { bytesPerRow: w * 2 },
        [w, h],
      );
      const nw = w >> 1,
        nh = h >> 1,
        b = new Uint8Array(nw * nh * 2);
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++)
          for (const c of [0, 1]) {
            const o = (y * 2 * w + x * 2) * 2 + c;
            b[(y * nw + x) * 2 + c] = (a[o] + a[o + 2] + a[o + w * 2] + a[o + w * 2 + 2] + 2) >> 2;
          }
      a = b;
      w = nw;
      h = nh;
    }
    l.ready = true;
  };
  return {
    request(kind: LabelKind, s: string): Label | null {
      const key = kind + ':' + s,
        hit = byKey.get(key);
      if (hit) {
        hit.refs++;
        return hit;
      }
      let best: Label | null = null;
      for (const q of slots) if (q.kind === kind && !q.refs && (!best || q.used < best.used)) best = q;
      if (!best) return null;
      if (best.key) byKey.delete(best.key);
      best.ink =
        kind === 'hood'
          ? hoodInk(s)
          : kind === 'stop'
            ? routes(s).reduce((a, q, i) => a | (/^3\d\d/.test(q) ? 1 << i : 0), 0)
            : 0;
      best.strip = kind === 'stop' ? routes(s).length : kind === 'gantry' && isExit(s.split('|')[1]) ? EXIT : 0;
      best.key = key;
      best.refs = 1;
      best.ready = false;
      byKey.set(key, best);
      wait.push(best);
      return best;
    },
    release(l: Label) {
      l.refs--;
      l.used = ++tick;
    },
    /** sets up to n waiting labels; true when something became ready */
    pump(n: number) {
      let any = false;
      while (n-- > 0 && wait.length) {
        const l = wait.shift()!;
        if (!l.ready && l.refs) {
          set(l);
          any = true;
        }
      }
      return any;
    },
    get waiting() {
      return wait.length;
    },
  };
}
