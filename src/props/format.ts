/** Shared by the offline model builder (tools/props, Node) and the runtime. No imports, so both can load it. */
type V3 = [number, number, number];

/** material word: finish 0..7 | kind 8..11 | param 12..23 | variant group 24..31 (0x80 | axis<<4 | mask, see
 *  variantOn) */
export const KIND = {
  PLAIN: 0,
  PAL: 1,
  ART: 2,
  ARTV: 3,
  TEXT: 4,
  LAMP: 5,
  SIGNAL: 6,
  PED: 7,
  LIT: 8,
  LITV: 9,
  CLOTH: 10,
  FLASH: 11,
  GLOW: 12,
  SCREEN: 13,
  WATER: 14,
  FUR: 15,
} as const;

/** a variation axis is two bits of the instance seed: axis a = (seed >> 2a) & 3 */
export const variantOn = (group: number, seed: number) =>
  group < 0x80 || ((group >> ((seed >>> (2 * ((group >> 4) & 7))) & 3)) & 1) === 1;

export interface PropLight {
  pos: V3;
  /** direction of the axis; missing = point light */
  dir?: V3;
  /** luminous intensity on the axis, cd */
  cd: number;
  /** kelvin, or rgb, or the light source of the street */
  k?: number;
  rgb?: V3;
  src?: boolean;
  radius: number;
  inner?: number;
  outer?: number;
  size?: number;
  /** tube half length */
  tube?: number;
  /** road optics: two more beams aimed 60 degrees off the axis along +side and -side, each `wing` times as strong as
   *  the axis */
  wing?: number;
  side?: V3;
  /** dimmer: street = lamp circuit, sign = shop and ad lighting, always */
  on: 'street' | 'sign' | 'always';
  g: number;
}

/** where wires can be fixed. prim/neut/sec/tel: hydro poles, matched by order; span: streetcar span wire; drop: service
 *  drop */
export interface Attach {
  p: V3;
  kind: 'prim' | 'neut' | 'sec' | 'tel' | 'span' | 'drop' | 'guy';
  r: number;
  g: number;
}

export interface FarLine {
  a: V3;
  b: V3;
  r0: number;
  r1: number;
  fin: number;
  g: number;
}

/** far light points. code = GLINT value */
export interface Glint {
  p: V3;
  d: V3;
  code: number;
  cd: number;
  g: number;
}

export const GLINT = {
  LED: 0,
  WARM: 1,
  RED: 2,
  YELLOW: 3,
  GREEN: 4,
  AD: 5,
  AMBER_FLASH: 6,
  /** red obstruction light of a crane */
  BEACON: 7,
  /** 8..11 = the light source of the street, set where the lamp is placed */
  STREET: 8,
  /** lit panel on the lamp circuit: shelters, city information, work lamps */
  CASE: 12,
} as const;

/** Light source of a street lamp, axis 6 of its seed, chosen by districts.ts. Colours as a camera balanced for the
 *  night sees them (3500 K, checked against docs/research/streetscape.md 8.3): sodium amber, metal halide greenish
 *  white. Repeated in prop.surface.wgsl and far.wgsl */
export const SOURCE = { SODIUM: 0, HALIDE: 1, LED3: 2, LED4: 3 } as const;

export const SOURCE_AXIS = 6,
  SOURCE_RGB: V3[] = [
    [1, 0.445, 0.07],
    [0.92, 1, 0.7],
    [1, 0.7, 0.42],
    [1, 0.88, 0.74],
  ],
  SOURCE_GAIN = [1.25, 1.1, 1, 1];

/** a signal head: which way it faces decides which signal group it shows. left = the arrow section, tram = the black
 *  streetcar column */
export interface Head {
  id: number;
  kind: 'car' | 'left' | 'tram' | 'ped';
  d: V3;
  g: number;
}

/** how KIND.TEXT panels are laid out. BORDER = white rim, INSET = thin line set in from the edge, ROUTES = route
 *  numbers of a transit stop */
export const TEXT_STYLE = { PLAIN: 0, BORDER: 1, INSET: 2, ROUTES: 3 } as const;
/** animals: KIND.FUR param = species * 8 + bone; pivots are in prop.surface.wgsl (BONES). Birds use the hind-leg slots
 *  for wings */
export const SPECIES = { RACCOON: 0, SQUIRREL: 1, PIGEON: 2, GULL: 3 } as const;
export const BONE = { BODY: 0, HEAD: 1, TAIL: 2, FL: 3, FR: 4, BL: 5, BR: 6, WL: 5, WR: 6 } as const;

export interface Post {
  x: number;
  z: number;
  r: number;
  h: number;
  g: number;
}

export interface MeshRec {
  first: number;
  count: number;
  base: number;
  verts: number;
}

export interface VariantRec {
  /** 0 = only where src/props/districts.ts asks for its tag */
  weight: number;
  tag?: string;
  /** opaque and glass meshes per level */
  solid: (MeshRec | null)[];
  glass: (MeshRec | null)[];
  lights: PropLight[];
  attach: Attach[];
  lines: FarLine[];
  glints: Glint[];
  posts: Post[];
  heads: Head[];
  /** lettering style, see src/props/text.ts */
  label: 'street' | 'cast' | 'stop' | 'gantry';
}

export interface ModelRec {
  name: string;
  /** switch distances in metres: level 0 until lod[0], level 1 until lod[1], level 2 until lod[2] */
  lod: [number, number, number];
  shadow: number;
  variants: VariantRec[];
}

export interface RegionRec {
  name: string;
  layer: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** variants that follow this one */
  n: number;
  retro: number;
}

export interface Glyph {
  x: number;
  y: number;
  w: number;
  h: number;
  /** in em */
  adv: number;
  ox: number;
  oy: number;
}

/** glyph sheet: sizes in sheet pixels, range = distance (px) at the ends of the 8-bit scale, cap = capital height in
 *  em */
export interface Font {
  glyphs: Record<string, Glyph>;
  em: number;
  range: number;
  w: number;
  h: number;
  cap: number;
  kern: Record<string, number>;
}

export interface PropsMeta {
  models: ModelRec[];
  regions: RegionRec[];
  artSize: number;
  artLayers: number;
  font: Font;
}
