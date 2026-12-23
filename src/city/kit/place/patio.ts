/** Tables in front of restaurants, bars and cafés, where the building stands far enough back from the walkway (about
 *  two in five do). Patios in the curb lane belong to the props. Fences, tables, bulbs: docs/research/street-kit.md
 *  section 11, facades.md section 7. */
import { hash2, rng } from '../../../core/rng';
import { TRADE, type ShopPlace } from '../../facades/shops';
import type { Site } from '../site';
import {
  C,
  clamp,
  Frame,
  hex,
  hoursOf,
  ink,
  opts,
  pick,
  rail,
  shade,
  sideRail,
  weighted,
  type Kit,
  type RGB,
} from './common';

const CANVAS: RGB[] = [0x8d2f2a, 0x2c4a3a, 0x1d1e20, 0xcfc8b8, 0x2b3f5c, 0xb8642c].map(hex),
  CHAIR: RGB[] = [0x232425, 0x232425, 0x7a4e2c, 0x9a2f28, 0xc9c6bc, 0x3f6b57].map(hex);

const LEVEL = 0.22,
  DEEP = 4.4;

/** awning = how far one hangs out over the front, 0 = none */
export function patio(s: Site, k: Kit, p: ShopPlace, n: number, awning: number) {
  if ((p.trade !== TRADE.restaurant && p.trade !== TRADE.bar && p.trade !== TRADE.cafe) || p.w < 3.4) return;
  const r = rng(hash2(s.seed, n * 7 + 5)),
    pen = k.pen,
    f = new Frame(pen, p.pos[0], p.pos[2], p.dir[0], p.dir[1]),
    y0 = p.pos[1],
    door = p.design.door;
  if (r() < 0.3) return;
  // free depth: level paving from the wall to the edge of the walkway
  let dep = DEEP;
  for (const u of [0.25, p.w / 2, p.w - 0.25])
    for (let d = 0.6; d <= dep; d += 0.4) {
      const x = f.px(u, d),
        z = f.pz(u, d),
        g = k.ground(x, z, y0 + 0.5);
      if (!g || !/concrete|cobble/.test(g.tag) || Math.abs(g.y - y0) > LEVEL || k.walks(x, z) < 0.2) {
        dep = d - 0.4;
        break;
      }
    }
  if (dep < 1.7) return;
  const Y = (u: number, d: number) => k.ground(f.px(u, d), f.pz(u, d), y0 + 0.5)?.y ?? y0;
  const hours = hoursOf(p),
    kind = weighted(r, [
      ['slat', 4],
      ['steel', 3],
      ['iron', 2],
    ] as const),
    cedar = r() < 0.6,
    tone: RGB = kind === 'slat' ? shade(cedar ? hex(0x9a7048) : hex(0x6b5642), r) : C.black,
    h = kind === 'slat' ? 1.08 : 0.95,
    bulbs = r() < (p.trade === TRADE.bar ? 0.75 : 0.5),
    planted = r() < 0.35;
  const wire = bulbs
      ? k.signs.add(k.tile, {
          text: '',
          font: 0,
          w: 1,
          h: 1,
          layout: 0,
          ground: C.black,
          light: 0,
          ink: [1, 0.6, 0.28],
          glow: 0,
          building: s.b,
          hours,
        }) & 0x3ffff
      : 0,
    canvas = pick(r, CANVAS),
    seat = pick(r, CHAIR),
    way = door.half + 0.35,
    shades = r() < 0.55,
    left = r() < 0.4;
  // the way to the door stays open: one patio on each side of it, if there is room
  for (const [a, b, side] of [
    [0.12, door.u - way, 1],
    [door.u + way, p.w - 0.12, -1],
  ] as const) {
    if (b - a < 1.7) continue;
    const low = Y((a + b) / 2, dep / 2),
      gate = 1.05,
      fence = () => rail(f, a, b, Y(a, dep), Y(b, dep), dep, h, kind, tone, s.b);
    if (planted) {
      pen.only('cold', fence);
      pen.only('warm', () => {
        const m = Math.max(1, Math.round((b - a) / 1.25)),
          L = (b - a) / m;
        for (let i = 0; i < m; i++)
          f.put(
            'flowers',
            a + i * L + 0.05,
            Y(a + (i + 0.5) * L, dep) - 0.01,
            dep - 0.42,
            L - 0.1,
            1,
            0.38,
            ink(tone),
            s.b | opts('flowers', 'trough'),
          );
      });
    } else fence();
    for (const u of [a, b]) {
      const from = (u === b) === side > 0 ? gate : 0.1;
      if (dep - from > 0.4) sideRail(f, u, from, dep, Y(u, from), Y(u, dep), h, kind, tone, s.b);
    }
    if (wire) {
      const H = 2.45;
      for (const u of [a, b])
        f.put('post', u, Y(u, dep), dep - 0.05, 1, H + 0.04, 1, ink(C.black), s.b | opts('post', 'pole'));
      rail(f, a, b, Y(a, dep), Y(b, dep), dep - 0.05, H, 'lights', C.black, wire);
      for (const u of [a, b])
        sideRail(f, u, Math.max(0.03, awning * 0.9), dep - 0.05, low, Y(u, dep), H, 'lights', C.black, wire);
      f.lamp((a + b) / 2, low + 2.2, dep / 2, [1, 0.62, 0.32], 60, 6.5, hours);
    }
    // rows of tables for two. In winter most of them are inside, and umbrellas that stay are folded
    const rows = dep > 3.1 ? 2 : 1,
      cols = Math.max(1, Math.floor((b - a - 0.2) / 1.75)),
      step = (b - a) / cols;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const q = r();
        if (q < 0.1) continue;
        const u = a + (i + 0.5) * step + (r() - 0.5) * 0.16,
          d = rows === 2 ? (j ? dep - 0.85 : 0.8) : dep * 0.52,
          y = Y(u, d),
          put = (o: 'chair' | 'table', du: number, dd: number, face: number, tint: RGB) => {
            const e = f.rx * Math.cos(face) - f.rz * Math.sin(face),
              g = f.rx * Math.sin(face) + f.rz * Math.cos(face);
            pen.put(
              'stuff',
              f.px(u + du, d + dd),
              y,
              f.pz(u + du, d + dd),
              e,
              g,
              1,
              1,
              1,
              ink(tint),
              s.b | opts('stuff', o),
            );
          };
        pen.only(q < 0.28 ? 'always' : 'warm', () => {
          put('table', 0, 0, 0, C.black);
          for (const e of [-1, 1])
            if (r() < 0.93)
              put('chair', e * (0.52 + 0.14 * r()), (r() - 0.5) * 0.12, e * (Math.PI / 2) + (r() - 0.5) * 0.5, seat);
        });
        // an umbrella may hang over the fence, but not where the posts of the bulbs stand
        const w = Math.min(
            2.6,
            step * 1.5,
            wire ? 2 * Math.min(dep - 0.15 - d, u - a - 0.1, b - u - 0.1) : 2 * (dep + 0.4 - d),
          ),
          up = r() < 0.85;
        if (!shades || w < 1.75 || i & 1 || j < rows - 1 || d - w / 2 < awning - 0.2) continue;
        const cover = ink(shade(canvas, r, 0.08)),
          umbrella = (o: 'square' | 'folded') =>
            f.put('umbrella', u, y, d, w, 2.7, w, cover, s.b | opts('umbrella', o));
        pen.only('warm', () => umbrella(up ? 'square' : 'folded'));
        if (left) pen.only('cold', () => umbrella('folded'));
      }
  }
}
