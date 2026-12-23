/** Names and records shared by the style library, the layout maths and the shaders. Everything here is also emitted as
 *  WGSL (`#include <gen/facades>`). */
import { StructLayout } from '../../gpu/layout';
import { registerInclude } from '../../gpu/shader';

/** One shader file per family: src/city/facades/family/<name>.wgsl */
export const FAMILY = {
  curtain: 0,
  office: 1,
  condo: 2,
  retail: 3,
  warehouse: 4,
  house: 5,
  civic: 6,
  utility: 7,
} as const;

export type Family = keyof typeof FAMILY;
/** Wall kinds as written by the buildings compiler (docs/ARCHITECTURE.md, City data). */
export const KIND = { plain: 0, street: 1, flank: 2, party: 3, roof: 4, parapet: 5, plant: 6, soffit: 7 } as const;

/** What the wall is made of. The shader draws true-scale courses, joints and boards; the material table only adds
 *  surface grain. */
export const SKIN = {
  brick: 0,
  brickPainted: 1,
  ashlar: 2,
  stonePanel: 3,
  precast: 4,
  stucco: 5,
  concrete: 6,
  corrugated: 7,
  metalPanel: 8,
  clapboard: 9,
  block: 10,
  tile: 11,
  rubble: 12,
  trim: 13,
  rock: 14,
  plain: 15,
  shingle: 16,
} as const;

export type Skin = keyof typeof SKIN;
/** What the shared tail of the shader does with the rest of the wall after a family has drawn its own features. */
export const JOB = { none: 0, bay: 1, panel: 2, lobby: 3 } as const;
/** Kind of an opening in the layout grid. */
export const OPEN = { none: 0, window: 1, door: 2, balcony: 3, garage: 4, lobby: 5 } as const;
export const SASH = { fixed: 0, hung: 1, casement: 2, grid: 3, slider: 4, transom: 5 } as const;

export const ROOF = {
  gravel: 0,
  membrane: 1,
  tar: 2,
  shingle: 3,
  slate: 4,
  metal: 5,
  copper: 6,
  green: 7,
  glass: 8,
} as const;

export const GUARD = { glass: 0, frosted: 1, picket: 2, solid: 3 } as const;
export const INSIDE = { office: 0, home: 1, lobby: 2, loft: 3, hall: 4, dark: 5, shop: 6 } as const;

/** Style switches, FacadeX.ids.x */
export const FLAG = {
  archUpper: 1,
  archTop: 2,
  pointed: 4,
  hood: 8,
  keystone: 16,
  bands: 32,
  piers: 64,
  corbel: 128,
  bracket: 256,
  quoins: 512,
  contrastArch: 1024,
  fins: 2048,
  ribbon: 4096,
  crown: 8192,
  bayWindow: 16384,
  gableTrim: 32768,
  windowWall: 65536,
  longBalcony: 1 << 17,
  louvre: 1 << 18,
  archGround: 1 << 19,
  stainedGlass: 1 << 20,
  graffiti: 1 << 21,
  frameGrid: 1 << 22,
  roughLintel: 1 << 23,
  open: 1 << 24,
  shops: 1 << 25,
  modernBrick: 1 << 26,
  oldGlass: 1 << 27,
  kitBalcony: 1 << 28,
  kitCornice: 1 << 29,
} as const; // the last two: real geometry stands there now, see near() in index.ts

/** Looks of one building that only the full shader needs. The tracers read the smaller `Building` struct. One entry per
 *  building, same index. */
export const FacadeXLayout = new StructLayout('FacadeX', {
  frame: 'vec4f', // window frame or mullion colour rgb, w = face width m
  accent: 'vec4f', // second wall colour rgb (spandrels, arches, balcony fronts), w = its roughness
  side: 'vec4f', // flank and rear walls rgb, w = their SKIN
  dress: 'vec4f', // sills, lintels, belts rgb, w = SKIN (cut or split face)
  roof: 'vec4f', // roof colour rgb, w = ROOF type
  shape: 'vec4f', // x trim projection m, y cornice projection m, z pier or mullion depth m, w pier width m
  arch: 'vec4f', // x arch rise as a share of half width, y sill height m, z lintel height m, w overhang of both m
  sash: 'vec4f', // x panes across, y panes up, z bar width m, w SASH type
  // x pane tilt rad (one sigma), y slope at the pane's edge rad, z waviness rad (below 0: roller ripple of tempered
  // glass), w dirt 0..1
  pane: 'vec4f',
  // x INSIDE type, y share of windows with blinds or curtains, z radiance of a white wall in a lit room, w room depth m
  inside: 'vec4f',
  balcony: 'vec4f', // x depth m (0 none), y GUARD type, z pattern, w slab thickness m
  // x ground floor above the pavement m, y bays between piers (0 none), z bays of one balcony stack, w podium height m
  // (0 none)
  grid: 'vec4f',
  ids: 'vec4u', // x FLAG bits, y SKIN of the wall, z SKIN of the base storey, w class index
});

/** One shop: everything its front, sign and interior need. Built on the CPU (shops.ts), so awnings and blade signs of
 *  the kit can match it. Slot 0 is a generic shop. */
export const SIGN = { spots: 0, box: 1, letters: 2, halo: 3, neon: 4, unlit: 5 } as const;

export const SHOPBIT = {
  shutter: 1,
  papered: 2,
  transom: 4,
  neonOpen: 8,
  pierBrick: 16,
  tiled: 32,
  modern: 64,
  closed: 128,
  people: 256,
} as const; // people: somebody sits or stands in the window while it is open

export const ShopLayout = new StructLayout('Shop', {
  band: 'vec4f', // sign band rgb, w = SIGN type
  ink: 'vec4f', // lettering rgb, w = its radiance at night (scene units)
  wood: 'vec4f', // frames and bulkhead rgb, w = pavement above the building base m
  text: 'vec4f', // strip in the sign atlas: x, y, width, height as parts of the layer
  size: 'vec4f', // x height m, y width m, z centre u m, w centre v m of the lettering
  // heights above the building base m: x top of the bulkhead, y top of the glass, z bottom and w top of the sign band
  // (0 = empty record)
  front: 'vec4f',
  door: 'vec4f', // x centre u m, y half width m, z depth of the recess m (0 = flush), w width of the end pilasters m
  // x lamp colour K, y radiance of a white wall inside while it is open, z row of render/hours.ts that opens it, w its
  // own random number on that clock
  room: 'vec4f',
  // x layer of the strip (0xffff none), y storefront class | strips of the stage << 8 in the window, << 16 inside, <<
  // 24 along the walls (255 none), z seed, w SHOPBIT bits
  ids: 'vec4u',
});

const consts = (p: string, o: Record<string, number>) =>
  Object.entries(o)
    .map(([k, v]) => `const ${p}_${k.replace(/[A-Z]/g, c => '_' + c).toUpperCase()} = ${v}u;`)
    .join('\n');

registerInclude(
  'gen/facades',
  [
    consts('FAM', FAMILY),
    consts('KIND', KIND),
    consts('SKIN', SKIN),
    consts('OPEN', OPEN),
    consts('SASH', SASH),
    consts('ROOF', ROOF),
    consts('GUARD', GUARD),
    consts('INSIDE', INSIDE),
    consts('FLAG', FLAG),
    consts('JOB', JOB),
    consts('SIGN', SIGN),
    consts('SHOPBIT', SHOPBIT),
    FacadeXLayout.wgsl,
    ShopLayout.wgsl,
  ].join('\n'),
);
