/** Line drawings. One path string each, used as SVG in the menus and as Path2D on the maps. Landmarks live in a 32 box
 *  standing on y = 29, everything else in a 24 box. */
import { svg } from './dom';
import type { WeatherName } from '../game/api';

/** Landmarks and places, recognisable at 26 px: silhouette first, one or two inner lines, nothing else. */
export const MARKS: Record<string, string> = {
  tower: 'M16 1.5V9M14.6 9h2.8v2.6M14.6 9v2.6M11 11.6h10l-1.7 3.6h-6.6zM14.7 15.2 13 29M17.3 15.2 19 29M10 29h12',
  dome: 'M3 29V21C3.6 13 9 9 16 9s12.4 4 13 12v8zM3 21.5h26M10 21.5c0-6.4 2.4-10.6 6-12.5M22 21.5c0-6.4-2.4-10.6-6-12.5',
  cityhall:
    'M7 29V6.5C9.6 4.6 12 4.8 13.6 6V29M25 29V11c-2.4-1.9-4.6-1.7-6.2-.6V29M11 24.6c3-2.6 7.6-2.6 10.2 0M4 29h24',
  clocktower:
    'M12.6 29V11h6.8v18M12.6 11 16 3.4 19.4 11M12.6 18H5l-1.4 3V29h25V21l-1.4-3h-7.8M14.4 14.6a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M8 29v-5M24 29v-5',
  columns:
    'M3 29h26M4 25.6h24M4 12.6h24M5.6 9h20.8v3.6M5.6 9v3.6M7 12.6v13M11.5 12.6v13M16 12.6v13M20.5 12.6v13M25 12.6v13',
  castle:
    'M4.5 29V14.4L7.7 7l3.2 7.4V29M4.5 14.4h6.4M21 29V8.6h6.6V29M21 8.6V6.4h1.6v2.2M26 8.6V6.4h1.6v2.2M10.9 19H21M10.9 19l2.4-3.6h5.2L21 19M14.4 29v-4.6a1.6 1.6 0 0 1 3.2 0V29M3 29h26',
  crystal: 'M3 29 8.4 15.6 13 19.4 18.6 5l5.6 11.4L29 29zM8.4 15.6 12 29M13 19.4 21 29M18.6 5l2.4 24M13 19.4l11.2-3',
  gallery: 'M3 27.6h26M4 27.6C4 17 8 12.4 16 12.4S28 17 28 27.6M4.6 21h22.8M7.6 16h16.8M12 12.9v14.7M20 12.9v14.7',
  tabletop:
    'M4.6 6.4h22.8v7.4H4.6zM8 13.8 5.4 29M11.4 13.8 14 29M20.6 13.8 18 29M24 13.8 26.6 29M9 9.2h2.4M14.6 11h2.4M20.6 9.2H23',
  parliament:
    'M4 29V17.4h24V29zM11.6 17.4V10L16 4l4.4 6v7.4M4 17.4l2.6-4.6h5M28 17.4l-2.6-4.6h-5M14 29v-5.4a2 2 0 0 1 4 0V29M8 21.4V25M24 21.4V25',
  flatiron:
    'M9.6 29V14.4h12.8V29M9.6 14.4 16 4.6l6.4 9.8M16 14.4V29M12.6 18v2M19.4 18v2M12.6 23.4v2M19.4 23.4v2M7.6 29h16.8',
  market: 'M4 29V16.4L16 8l12 8.4V29zM12 29v-6a4 4 0 0 1 8 0v6M8 19.6v3M24 19.6v3M16 8V4.6h3.4',
  stack: 'M21.4 29 22.2 4.6h3.2L26.2 29M3.6 29V16.6l8.2-5 8.2 5V29zM7.6 29v-4.6h4V29M7.6 19.4h2M14 19.4h2M3 29h26',
  awning:
    'M5.6 16.4V29h20.8V16.4M4 13.4 6.6 6.6h18.8L28 13.4zM4 13.4c0 4 6 4 6 0 0 4 6 4 6 0 0 4 6 4 6 0 0 4 6 4 6 0M9.6 29v-7h5v7M18.4 21.8h4.6v4h-4.6z',
  lantern:
    'M16 3v4.4M11.4 7.4h9.2M11.4 7.4C7 10.6 7 18.4 11.4 21.6h9.2c4.4-3.2 4.4-11 0-14.2M16 7.4v14.2M13.4 21.6v3h5.2v-3M16 24.6V29',
  ferry:
    'M3.6 20h24.8l-3.4 6H7zM8 20v-5.6h16V20M12.6 14.4v-4h6.8v4M16 10.4V5h4M3 29c2.2-1.6 4.4-1.6 6.6 0 2.2-1.6 4.4-1.6 6.6 0 2.2-1.6 4.4-1.6 6.6 0 2-1.4 4-1.6 6.2-.2',
  arena:
    'M7 4.6l8.6 18.8h9.8v3.4H13.6L4 6M7 4.6 4 6M20.4 29.4h7.2M20.4 17.6c0-1.6 7.6-1.6 7.6 0v2.6c0 1.6-7.6 1.6-7.6 0z',
  gates:
    'M4 29V17.6h7V29M21 29V17.6h7V29M11 17.6V29M21 29V15.6h-10V29M13 29v-6.4a3 3 0 0 1 6 0V29M16 15.6V9M16 9l-5-4.4M16 9l5-4.4M16 9V4M3 29h26',
  sphere:
    'M6 15a10 10 0 1 0 20 0a10 10 0 1 0-20 0M7 11.4h18M7 18.6h18M16 5v20M11.4 11.4 16 5l4.6 6.4L16 18.6zM11.4 11.4 16 18.6 8.6 21.6M20.6 11.4 16 18.6l7.4 3M10.4 23.4 8 29M21.6 23.4 24 29',
  billboards: 'M5 29V5h9.6v24M17.4 29V10.6H27V29M7.4 8h4.8v6H7.4zM7.4 17h4.8v3.6H7.4zM19.8 13.6h4.8v7.4h-4.8zM3 29h26',
  hall: 'M4.6 29V13.6h22.8V29zM4.6 13.6 16 6l11.4 7.6M12.4 29v-6.4h7.2V29M16 22.6V29M8.6 17v3.6M23.4 17v3.6M13 17.4h6',
  viaduct:
    'M2 10h28M2 13.4h28M5 13.4V29M12 13.4V29M20 13.4V29M27 13.4V29M5 21c1.6-7 5.4-7 7 0M12 21c1.8-8 6.2-8 8 0M20 21c1.6-7 5.4-7 7 0',
  fort: 'M7 29V18.6h18V29zM4 18.6h24L22.6 10H9.4zM10.4 22v2.4M21.6 22v2.4M14 29v-5.6h4V29M16 10V3.6h5v3.2h-5',
  silo: 'M4 29V12.6h7V29M11 29V8.6h7.4V29M18.4 29V17H28v12M4 12.6c1.6-2.4 5.4-2.4 7 0M11 8.6c1.8-2.8 5.6-2.8 7.4 0M18.4 21.6H28M3 29h26',
  stadium:
    'M3 15c0-3.6 5.8-6.4 13-6.4S29 11.4 29 15v8c0 3.6-5.8 6.4-13 6.4S3 26.6 3 23zM8 15.4c0-1.8 3.6-3.2 8-3.2s8 1.4 8 3.2-3.6 3.2-8 3.2-8-1.4-8-3.2zM3 15c0 .8.3 1.6.900 2.4M16 18.6v10.8M9.4 18v10M22.6 18v10',
  bridge:
    'M2 22h28M8 29V8M24 29V8M8 8C6.4 15 4.4 19 2 21M8 8c3 9 13 9 16 0M24 8c1.6 7 3.6 11 6 13M12.6 14.4V22M16 14.8V22M19.4 14.4V22',
  skyline: 'M3 29V17h5.4v12M8.4 29V10h5.2v19M13.6 29V14.6h5V29M18.6 29V6.6L23.4 9v20M23.4 19H29v10M3 29h26',
  tree: 'M16 29V15M16 21.6l4-3.6M16 19l-3.4-2.8M16 4.4c-5 0-8.4 3.4-8.4 7.2 0 1-.2 1.6-.8 2.4-2.4 3.4.4 8 4.8 8h8.8c4.4 0 7.2-4.6 4.8-8-.6-.8-.8-1.4-.8-2.4 0-3.8-3.4-7.2-8.4-7.2zM11 29h10',
  streetcar:
    'M8 25V8.6C8 7 9.2 6 10.6 6h10.8C22.8 6 24 7 24 8.6V25zM8 17h16M11 9.4h10v4.8H11zM11.4 21h1M19.6 21h1M12.6 6l3.4-3.4L19.4 6M9 29l2-4M23 29l-2-4',
};

/** POI id or name -> drawing, otherwise by kind */
const RULES: [RegExp, string][] = [
  [/cn-?tower/, 'tower'],
  [/rogers|dome\b/, 'dome'],
  [/old-city-hall/, 'clocktower'],
  [/city-hall|nathan-phillips/, 'cityhall'],
  [/union/, 'columns'],
  [/casa-loma/, 'castle'],
  [/^rom$|ontario-museum/, 'crystal'],
  [/^ago$|art-gallery/, 'gallery'],
  [/ocad/, 'tabletop'],
  [/queens?-park$|legislat/, 'parliament'],
  [/flatiron|gooderham/, 'flatiron'],
  [/st-lawrence|market-hall/, 'market'],
  [/distillery|brick/, 'stack'],
  [/kensington/, 'awning'],
  [/chinatown|spadina-and-dundas/, 'lantern'],
  [/ferry|island|harbour/, 'ferry'],
  [/arena|puck|maple-leaf/, 'arena'],
  [/princes(-|$)/, 'gates'],
  [/cinesphere|ontario-place/, 'sphere'],
  [/sankofa|dundas-sq/, 'billboards'],
  [/viaduct/, 'viaduct'],
  [/fort-york/, 'fort'],
  [/redpath|refinery|silo/, 'silo'],
  [/massey|roy-thomson|koerner|theatre|hall|princess|cathedral|church|jail|roundhouse|college/, 'hall'],
  [/stadium|exhibition|coliseum/, 'stadium'],
  [/bridge|strachan/, 'bridge'],
  [/view|lookout|steps|pier/, 'skyline'],
  [/bellwoods|pits|park|garden|farm|beach/, 'tree'],
];

const KIND: Record<string, string> = {
  station: 'streetcar',
  park: 'tree',
  food: 'awning',
  culture: 'hall',
  sport: 'stadium',
  view: 'skyline',
  landmark: 'skyline',
  hood: 'skyline',
  mission: 'arena',
};

export const markFor = (p: { id: string; name: string; kind: string }) => {
  const k = p.id.toLowerCase();
  if (p.kind !== 'station') for (const [r, m] of RULES) if (r.test(k)) return m;
  return KIND[p.kind] ?? 'skyline';
};

export const WEATHER_ICON: Record<WeatherName, string> = {
  clear:
    'M12 7.4a4.6 4.6 0 1 0 0 9.2a4.6 4.6 0 1 0 0-9.2M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M4.9 4.9l1.9 1.9M17.2 17.2l1.9 1.9M4.9 19.1l1.9-1.9M17.2 6.8l1.9-1.9',
  cloudy:
    'M8.2 9.8a4 4 0 1 1 7-3.2M8.6 2v1.2M3 7.6h1.2M4.6 3.6l.9.9M7.4 20h9.4a3.8 3.8 0 0 0 .5-7.56A5.2 5.2 0 0 0 7.5 11.7 4.2 4.2 0 0 0 7.4 20z',
  overcast: 'M6.8 18.6h10.6a4.3 4.3 0 0 0 .5-8.57A5.9 5.9 0 0 0 6.9 9.2a4.7 4.7 0 0 0-.1 9.4z',
  rain: 'M6.8 14.2h10.6a3.9 3.9 0 0 0 .5-7.77A5.6 5.6 0 0 0 7.1 5.5a4.4 4.4 0 0 0-.3 8.7zM8 17l-1.4 4M12.6 17l-1.4 4M17.2 17l-1.4 4',
  wet: 'M12 2.8c3 3.9 4.5 6.3 4.5 8.3a4.5 4.5 0 1 1-9 0c0-2 1.5-4.4 4.5-8.3zM3.5 19.2c2.8-1.3 5.7-1.3 8.5 0s5.7 1.3 8.5 0M6.5 22c1.8-.7 3.7-.7 5.5 0s3.7.7 5.5 0',
  fog: 'M6.8 11.4h10.6a3.6 3.6 0 0 0 .5-7.17A5.3 5.3 0 0 0 7.2 3.7a3.9 3.9 0 0 0-.4 7.7zM4 14.8h16M6 18.2h12M4 21.6h16',
  snow: 'M12 2.4v19.2M3.7 7.2l16.6 9.6M20.3 7.2 3.7 16.8M9.4 4.2 12 6.6l2.6-2.4M9.4 19.8 12 17.4l2.6 2.4M4.3 10.6l3.5-1-.8-3.5M19.7 13.4l-3.5 1 .8 3.5M4.3 13.4l3.5 1-.8 3.5M19.7 10.6l-3.5-1 .8-3.5',
};

/** Wayfinding arrows: one thick stroke, square ends, sharp corners, drawn with stroke-width 3.4 */
export const ARROWS = {
  straight: 'M12 22V5M4.8 11.8 12 4.6l7.2 7.2',
  left: 'M18.5 22v-9.5H5.5M11.7 5.3 4.5 12.5l7.2 7.2',
  right: 'M5.5 22v-9.5h13M12.3 5.3l7.2 7.2-7.2 7.2',
  uturn: 'M18.5 22V8.5a5 5 0 0 0-5-5h-1a5 5 0 0 0-5 5V18M1.9 12.4l5.6 5.6 5.6-5.6',
};

/** Small symbols for toasts and rows, 24 box, stroke 1.8 */
export const SYMBOLS: Record<string, string> = {
  radio: 'M4 9.5h16v10H4zM7 9.5 17 4M7 14.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M14.5 13h3M14.5 16h3',
  camera: 'M3 8h4.5L9 5.5h6L16.5 8H21v11H3zM8.3 13.2a3.7 3.7 0 1 0 7.4 0a3.7 3.7 0 1 0-7.4 0',
  flag: 'M6 22V3M6 4h12l-3 4.5 3 4.5H6',
  radar: 'M5 21h14M12 21v-6M8 4.5h8v10.5H8zM10.2 8.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0',
  glove:
    'M8 21v-6.5l-3-3.8 1.6-1.4 2.6 2.5V4.5a1.3 1.3 0 0 1 2.6 0V10M11.8 10V3.5a1.3 1.3 0 0 1 2.6 0V10M14.4 10V5a1.3 1.3 0 0 1 2.6 0v9.5l-1.2 3V21zM8 18.5h7.8',
  map: 'M3 6l6-2.5 6 2.5 6-2.5V18l-6 2.5L9 18l-6 2.5zM9 3.5V18M15 6v14.5',
  pin: 'M12 22c4.5-5.5 6.8-9.2 6.8-12a6.8 6.8 0 1 0-13.6 0c0 2.8 2.3 6.5 6.8 12zM9.6 10a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0',
  drift:
    'M9 20.500c-3-1.600-4.600-4.600-4-8M19.500 19c-1.600 1.600-3.600 2.400-5.600 2.200M8 3.500l8-1.500 2.400 11.500-8 1.600zM9.200 7.200l7.400-1.400',
  jump: 'M3 19.500h6l4-5M6 12.500l12.500-5.500 2 4.500-12.500 5.500zM15 20.500h6',
  lock: 'M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 8 0V11M12 15v2.5',
  train:
    'M6 19.5v-14C6 4.2 7 3 8.5 3h7C17 3 18 4.2 18 5.5v14zM6 12h12M9 6h6M8.8 15.8h1M14.2 15.8h1M7 22l1.5-2.5M17 22l-1.5-2.5',
  clock: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 6.5V12l4 2.5',
  warn: 'M12 3.5 22 20.5H2zM12 10v5M12 17.2v.8',
  star: 'M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  cross: 'M5 5l14 14M19 5 5 19',
  sun: '',
  key: 'M3 6h18v12H3zM6 9.5h1M9.5 9.5h1M13 9.5h1M16.5 9.5h1M6 14.5h12',
};

SYMBOLS.sun = WEATHER_ICON.clear;

export const mark = (name: string, cls = 'mark') =>
  svg(`<path d="${MARKS[name] ?? MARKS.skyline}"/>`, '0 0 32 32', cls);

export const symbol = (name: string, cls = 'sym') =>
  svg(`<path d="${SYMBOLS[name] ?? SYMBOLS.pin}"/>`, '0 0 24 24', cls);

export const weatherIcon = (w: WeatherName, cls = 'sym') => svg(`<path d="${WEATHER_ICON[w]}"/>`, '0 0 24 24', cls);
export const arrow = (d: keyof typeof ARROWS, cls = 'arrow') => svg(`<path d="${ARROWS[d]}"/>`, '0 0 24 24', cls);

export type Medal = 'gold' | 'silver' | 'bronze';

/** Medals are transit tokens. Rank is readable without colour: gold has three notches in the rim, silver two, bronze
 *  one. */
export function token(m: Medal | null, cls = 'token') {
  const n = m === 'gold' ? 3 : m === 'silver' ? 2 : m === 'bronze' ? 1 : 0,
    cuts = Array.from(
      { length: n },
      (_, i) => `<rect x="-2.2" y="-20.5" width="4.4" height="5.2" transform="rotate(${(i - (n - 1) / 2) * 34})"/>`,
    ).join('');
  return svg(
    `<g transform="translate(20 20)"><circle r="19" class="rim"/><g class="cut">${cuts}</g><circle r="13.6" class="ring"/><text y="6.7" text-anchor="middle">6</text></g>`,
    '0 0 40 40',
    `${cls} ${m ?? 'none'}`,
  );
}

const cache = new Map<string, Path2D>();

export const path = (name: string) => {
  let p = cache.get(name);
  if (!p) cache.set(name, (p = new Path2D(MARKS[name] ?? SYMBOLS[name] ?? MARKS.skyline)));
  return p;
};
