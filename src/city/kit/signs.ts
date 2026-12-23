/** Lettering on kit pieces: one record per sign, awning or billboard. The text itself comes from the facades' atlas. */
import { clamp } from '../../core/math';
import { hashU32 } from '../../core/rng';
import { USES } from '../../render/hours';
import type { SignAtlas, Strip } from '../facades/signs';
import type { RGB } from './pen';

export const SIGN_BYTES = 112,
  SIGN_CAP = 16384;

/** When a sign or lamp burns: with its share of all signs in the city, or longer, as long as its shop is open. seed
 *  draws its number; use = row of render/hours.ts for the shop, 0 none; open = how soon that shop closes, 0 last .. 1
 *  first */
export interface Hours {
  seed: number;
  use: number;
  open: number;
}

const SIGNS = USES.indexOf('sign');

/** the same decision as burning() in kit.surface.wgsl */
export const burns = (h: Hours, lit: ArrayLike<number>) =>
  hashU32(h.seed) / 4294967296 < lit[SIGNS] || (h.use > 0 && h.open < lit[h.use]);

export interface SignSpec {
  /** a line break makes two lines (only with layout 0) */
  text: string;
  /** index into the FONTS of the atlas */
  font: number;
  /** face w x h m */
  w: number;
  h: number;
  /** 0 lines across, 1 the line turned upright, 2 letters under each other (only for scripts with square letters) */
  layout: 0 | 1 | 2;
  ground: RGB;
  /** radiance of the lit face at night, scene units */
  light: number;
  ink: RGB;
  glow: number;
  /** frame line on signs, stripes on awnings: colour and width m */
  second?: RGB;
  line?: number;
  /** share of the face the text may fill */
  fill?: number;
  /** centre of the text as shares of the face */
  cx?: number;
  cy?: number;
  /** awnings: height of the lettering on the front flap, 0 = none */
  flap?: number;
  building: number;
  hours: Hours;
}

const LINE = 0,
  STACK = 2,
  /** from line to line, in heights of a line (the shader has half of it) */
  PITCH = 0.9;

export class SignBook {
  readonly buffer: GPUBuffer;
  private free: number[] = [];
  private made = 1;
  private tiles = new Map<string, { at: number; lines: string[]; font: number }[]>();
  private f = new Float32Array(SIGN_BYTES / 4);
  private u = new Uint32Array(this.f.buffer);
  private warned = false;

  constructor(
    private d: GPUDevice,
    private atlas: SignAtlas | undefined,
  ) {
    this.buffer = d.createBuffer({
      label: 'kitSigns',
      size: SIGN_BYTES * SIGN_CAP,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  }

  get used() {
    return this.made - 1 - this.free.length;
  }

  /** Index of the record: goes into the low bits of the piece's seed. 0 = the blank record when there is no room. */
  add(tile: string, s: SignSpec): number {
    const at = this.free.pop() ?? (this.made < SIGN_CAP ? this.made++ : 0);
    if (!at) {
      if (!this.warned) console.warn('[kit] no room for more signs');
      this.warned = true;
      return 0;
    }
    const list = this.tiles.get(tile) ?? [];
    if (!list.length) this.tiles.set(tile, list);
    const lines = s.text ? s.text.split('\n').slice(0, 2) : [],
      strips: Strip[] = [];
    list.push({ at, lines, font: s.font });
    this.write(at, s, []);
    lines.forEach((l, i) =>
      this.atlas?.get(l, s.font, t => {
        strips[i] = t;
        if (this.tiles.get(tile) === list && lines.every((_, k) => strips[k])) this.write(at, s, strips);
      }),
    );
    return at;
  }

  remove(tile: string) {
    const l = this.tiles.get(tile);
    if (!l) return;
    this.tiles.delete(tile);
    for (const e of l) {
      this.free.push(e.at);
      for (const t of e.lines) this.atlas?.release(t, e.font);
    }
  }

  private write(at: number, s: SignSpec, [t, t2]: Strip[]) {
    const { f, u } = this,
      k = s.fill ?? 0.84,
      W = s.w * k,
      H = s.h * k,
      n = [...s.text].length,
      q = s.hours;
    f.fill(0);
    let h = 0,
      h2 = t ? Math.min(s.flap ?? 0, (s.w * 0.88) / t.aspect) : 0;
    if (t && t2) {
      // both lines as wide as the face allows, the short one at most half as tall again as the other; a single mark
      // over a name may be much taller
      const mark = [...s.text.split('\n')[0]].length === 1;
      h = Math.min(H, W / t.aspect);
      h2 = Math.min(h * 1.5, W / t2.aspect);
      h = Math.min(h, h2 * (mark ? 3.2 : 1.5));
      const fit = Math.min(1, H / ((h + h2) * PITCH));
      h *= fit;
      h2 *= fit;
    } else if (t)
      h =
        s.layout === LINE
          ? Math.min(H * 0.8, W / t.aspect)
          : s.layout === STACK
            ? Math.min(W, H / n)
            : Math.min(W * 0.86, H / t.aspect);
    if (t) f.set([t.x, t.y, t.w, t.h], 0);
    if (t2) f.set([t2.x, t2.y, t2.w, t2.h], 24);
    f.set([...s.ground, s.light], 4);
    f.set([...s.ink, s.glow], 8);
    f.set([...(s.second ?? s.ink), s.line ?? 0], 12);
    f.set([h, s.cx ?? 0.5, s.cy ?? 0.5, h2], 16);
    u.set(
      [
        (t?.layer ?? 0) | ((t2?.layer ?? 0) << 16),
        s.layout | (clamp(n, 1, 4095) << 4) | (q.use << 16) | (Math.round(clamp(q.open, 0, 1) * 4095) << 20),
        s.building,
        q.seed,
      ],
      20,
    );
    this.d.queue.writeBuffer(this.buffer, at * SIGN_BYTES, f);
  }
}
