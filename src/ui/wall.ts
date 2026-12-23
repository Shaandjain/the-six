/** Station walls. Every full-screen page is a tiled platform wall: a trim band with the name repeated small, big
 *  sandblasted letters that the grout runs across, and things mounted on top. Colours of real stations were measured
 *  from photographs of the platforms (docs/research/game-feel.md). */
import type { Ctx, Poi } from '../game/api';
import { h, motion, type Kid } from './dom';

export interface Scheme {
  /** field tile */
  tile: string;
  trim: string;
  /** wall lettering */
  ink: string;
  /** a second tile colour seen in the same station */
  accent: string;
  /** lettering on the trim band */
  on?: string;
}

export const SCHEMES: Record<string, Scheme> = {
  six: { tile: '#E9E7E1', trim: '#0F0F10', ink: '#0F0F10', accent: '#C8202A' },
  union: { tile: '#E9E7E4', trim: '#3C3D43', ink: '#1F2024', accent: '#15205E' },
  king: { tile: '#D3AA4F', trim: '#6B3F31', ink: '#571B26', accent: '#E0BD6A' },
  queen: { tile: '#E9E5DC', trim: '#224557', ink: '#1C2C63', accent: '#B4471F' },
  tmu: { tile: '#D2BB04', trim: '#2A2827', ink: '#17170F', accent: '#D6D3E6' },
  college: { tile: '#CBB48C', trim: '#23263A', ink: '#2A1E16', accent: '#7D5A2C' },
  wellesley: { tile: '#8DA092', trim: '#33483B', ink: '#15130F', accent: '#C9CFC6' },
  'bloor-yonge': { tile: '#DFD3BF', trim: '#1E4A41', ink: '#0B2A28', accent: '#8A8A8C' },
  'st-andrew': { tile: '#E4E4E3', trim: '#17332D', ink: '#0B3325', accent: '#31432F' },
  osgoode: { tile: '#E2E0DF', trim: '#11131A', ink: '#0B0C0D', accent: '#E1CE87' },
  'st-patrick': { tile: '#B9E0C3', trim: '#24593D', ink: '#0F4A35', accent: '#A6D8B8' },
  'queens-park': { tile: '#DDD5CC', trim: '#4A5263', ink: '#3A4152', accent: '#5C6480' },
  museum: { tile: '#63402F', trim: '#3B261D', ink: '#E8B04A', accent: '#B8A89A', on: '#E8B04A' },
  'st-george': { tile: '#B4D0B6', trim: '#2F5A4B', ink: '#101C14', accent: '#D6A21C' },
  spadina: { tile: '#EADDBB', trim: '#1B1714', ink: '#1B1714', accent: '#FFFFFF' },
  bay: { tile: '#E6E4DC', trim: '#2E6350', ink: '#2C4A35', accent: '#8FB09C' },
  bathurst: { tile: '#E6E6E2', trim: '#4C5E70', ink: '#35495A', accent: '#C7CED4' },
  sherbourne: { tile: '#E9E3D6', trim: '#41594A', ink: '#1A160A', accent: '#D8A02B' },
  'castle-frank': { tile: '#E6C596', trim: '#6B3426', ink: '#5A2C20', accent: '#F2D9B4' },
  broadview: { tile: '#E6E7E3', trim: '#23312C', ink: '#141418', accent: '#A02222' },
  ossington: { tile: '#E4E4E3', trim: '#3E1712', ink: '#331512', accent: '#8E1F1C' },
  dufferin: { tile: '#E0D8DE', trim: '#2A211C', ink: '#32241A', accent: '#8DB56A' },
  dupont: { tile: '#D98A3D', trim: '#5B4A45', ink: '#3A2420', accent: '#F0C27A' },
  christie: { tile: '#E8C39A', trim: '#1F3F36', ink: '#0B2F26', accent: '#F3DDBF' },
  rosedale: { tile: '#5E5742', trim: '#3A3629', ink: '#E6CF63', accent: '#8E7A5A', on: '#E6CF63' },
};

const tiled = (p: Poi) => SCHEMES[p.id.replace(/-station$/, '')];

/** nearest subway platform to a point: names the wall you see when you pause. The ferry dock and Exhibition have no
 *  tiles */
export function nearestStation(ctx: Ctx, x: number, z: number): { poi: Poi; dist: number; scheme: Scheme } | null {
  let best: Poi | null = null,
    d = Infinity;
  for (const p of ctx.city.pois)
    if (p.kind === 'station' && tiled(p)) {
      const q = Math.hypot(p.pos[0] - x, p.pos[2] - z);
      if (q < d) {
        d = q;
        best = p;
      }
    }
  return best && { poi: best, dist: d, scheme: schemeOf(best) };
}

export const schemeOf = (p: Poi) => tiled(p) ?? SCHEMES.osgoode;
/** in tiles a station is called "Queen", not "Queen Station" */
export const wallName = (p: Poi) => p.name.replace(/ Station$/, '');

const lum = (c: string) =>
  [1, 3, 5].reduce((a, i, k) => a + (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2 * [0.21, 0.72, 0.07][k], 0);

const grain = new Map<boolean, string>();

/** Glass tiles were never exactly one colour: a pixel per tile, a percent lighter or darker. */
function shades(dark: boolean) {
  const had = grain.get(dark);
  if (had) return had;
  const c = document.createElement('canvas');
  c.width = 13;
  c.height = 11;
  const g = c.getContext('2d')!,
    d = g.createImageData(13, 11);
  let s = 7;
  for (let i = 0; i < 143; i++) {
    s = (s * 16807) % 2147483647;
    const v = (s / 2147483647) * 2 - 1;
    d.data.set(v > 0 ? [255, 255, 255, v * (dark ? 6 : 15)] : [0, 0, 0, -v * (dark ? 40 : 7)], i * 4);
  }
  g.putImageData(d, 0, 0);
  const u = `url(${c.toDataURL()})`;
  grain.set(dark, u);
  return u;
}

export function paintWall(el: HTMLElement, s: Scheme) {
  for (const [k, v] of Object.entries({
    '--tile': s.tile,
    '--trim': s.trim,
    '--ink': s.ink,
    '--accent': s.accent,
    '--on-trim': s.on ?? '#F6F4EC',
    '--shades': shades(lum(s.tile) < 0.1),
  }))
    el.style.setProperty(k, v);
}

const probe = document.createElement('canvas').getContext('2d')!;

/** Width of station lettering in em, tracking included. */
export const nameWidth = (t: string, track = 0.1) => {
  probe.font = "100px 'Six Station'";
  return probe.measureText(t.toUpperCase()).width / 100 + track * t.length;
};

export interface WallName {
  /** cap height in tile rows */
  rows?: number;
  /** available width in tiles */
  fit?: number;
}

export interface Wall {
  el: HTMLElement;
  /** right end of the trim band: clock, place */
  side: HTMLElement;
  /** mounted things go here */
  on: HTMLElement;
  /** `band`: words on the trim, default the name again */
  rename(name: string, under?: string, band?: string): void;
  scheme(s: Scheme): void;
}

/** A wall. Lettering stands on a grout line and is cap 1.3 rows high as on the real platforms, smaller only when a long
 *  name would not fit. */
export function wall(cls: string, s: Scheme, name: string, under = '', o: WallName = {}, ...kids: Kid[]): Wall {
  const big = h('h1.name'),
    small = h('div.under'),
    side = h('span.side'),
    band = h('div.trim', null),
    on = h('div.on', null, ...kids),
    el = h(`div.wall.${cls}` as 'div', null, band, big, small, h('div.grout'), on);
  const rename = (n: string, u = '', b = n) => {
    big.textContent = n;
    small.textContent = u;
    const k = Math.min(1, ((o.fit ?? 7) * 2) / ((nameWidth(n) * 1.857 * (o.rows ?? 1.3)) / 1.3));
    big.style.setProperty('--cap', String((o.rows ?? 1.3) * k));
    small.style.setProperty('--cap', String(0.52 * Math.min(1, k * 1.15)));
    // the words on the band leave room for the clock: a long name is set smaller, one that is far too long is left out,
    // it stands underneath anyway
    const f = Math.min(1, ((o.fit ?? 7) * 2 - 3) / (nameWidth(b) * 0.62));
    band.replaceChildren(h('span', { style: { fontSize: `${f.toFixed(3)}em` } }, f < 0.7 ? '' : b), side);
  };
  const w: Wall = { el, side, on, rename, scheme: x => paintWall(el, x) };
  rename(name, under);
  paintWall(el, s);
  return w;
}

/** Moves a wall by whole wall widths, like a train at a platform: `from` and `to` in px. Arriving walls brake,
 *  departing ones pull away. With reduced motion they fade. */
export function ride(el: HTMLElement, from: number, to: number, ms: number): Promise<unknown> {
  const fade = motion.reduced,
    out = to !== 0,
    a = fade
      ? el.animate([{ opacity: out ? 1 : 0 }, { opacity: out ? 0 : 1 }], { duration: 150, fill: 'both' })
      : el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
          duration: ms,
          easing: 'cubic-bezier(.2,.7,.15,1)',
          fill: 'both',
        });
  return a.finished.then(
    () => {
      if (!out) a.cancel();
    },
    () => {},
  );
}
