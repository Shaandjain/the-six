/** What the baked meshes (tools/kit), the placement rules and kit.surface.wgsl agree on.
 *
 *  A piece is one mesh that fits every size. Its frame is the wall's: origin at a corner, x to the right seen from the
 *  street, y up, z out of the wall. Every vertex is `share * size + metres`: the share is scaled by the instance, the
 *  metres are not. A porch roof can be 1.8 m or 7 m wide and its boards keep their true thickness. Parts that repeat
 *  (balusters, steps, brackets) carry a number k; an instance shows the first N of them, evenly spread.
 *
 *  Vertex (32 bytes, engine format `mesh`): share xyz f32 (in the last LOD x + 64 for every 10 m of its range and y +
 *  64 * LEAVE) | normal oct | metres x y as snorm16 * REACH | metres z, aux as halves | colour rgba8 (a = occlusion) |
 *  word word:  0-5 material | 6-8 colour SLOT | 9-10 texture axis (0 x, 1 y, 2 z, 3 none) | 11 grain turned by 90
 *  degrees | 12 flat (normal from derivatives)
 *           13-15 repeat along x y z | 16-21 number k | 22-25 option group (0 always, 1-14) | 26-30 FX | 31 moves in the wind
 *  Instance: scale = size in metres | tint = paint rgb + N (bits 24-29) + 2 bits of variation | seed = building or sign
 *  (bits 0-17) + options (bit 17 + group) */
export const REACH = 4;
export const SLOT = { fixed: 0, paint: 1, trim: 2, wall: 3, accent: 4, sign: 5 } as const;

export const FX = {
  none: 0,
  lamp: 1,
  sign: 2,
  cloth: 3,
  valance: 4,
  glass: 5,
  lattice: 6,
  grate: 7,
  pickets: 8,
  leaf: 9,
  fan: 10,
  louvre: 11,
  screen: 12,
  stripes: 13,
  iron: 14,
  flowers: 15,
  guard: 16,
  brick: 17,
  fabric: 18,
  /** one painted or bare board, aux = its number */
  grain: 19,
  timber: 20,
  /** holiday light in the paint colour, black paint = every one another colour */
  bulb: 21,
  /** underside of a balcony, aux 2 = the lamp on it */
  soffit: 22,
  /** inside of hedges and shrubs: drawn leaves */
  bush: 23,
} as const;

export type Slot = keyof typeof SLOT;
export type Fx = keyof typeof FX;
export type Axis = 0 | 1 | 2 | 3;

export const word = (w: {
  mat: number;
  slot: number;
  axis: Axis;
  turn?: boolean;
  flat?: boolean;
  rep?: number;
  k?: number;
  group?: number;
  fx?: number;
  sway?: boolean;
}) =>
  (w.mat |
    (w.slot << 6) |
    (w.axis << 9) |
    (w.turn ? 1 << 11 : 0) |
    (w.flat ? 1 << 12 : 0) |
    ((w.rep ?? 0) << 13) |
    ((w.k ?? 0) << 16) |
    ((w.group ?? 0) << 22) |
    ((w.fx ?? 0) << 26) |
    (w.sway ? 0x80000000 : 0)) >>>
  0;

/** Option groups of every piece: `group(name, option)` in the meshes, `opts(name, ...)` in the rules. The order is the
 *  group number (1..14). */
export const OPTIONS = {
  post: ['square', 'turned', 'tuscan', 'pier', 'lace', 'pole', 'taper'],
  rail: ['picket', 'turned', 'iron', 'board', 'spear', 'steel', 'glass', 'slat', 'lights', 'string', 'icicle', 'strip'],
  steps: ['wood', 'stone', 'skirt'],
  deck: ['wood', 'lattice', 'brick', 'stone'],
  porch: ['flat', 'hip', 'gable', 'alu', 'frieze', 'dentil', 'shed'],
  gable: ['plain', 'scallop', 'truss', 'sunburst', 'finial', 'rosette'],
  dormer: ['front', 'gable', 'hip', 'console'],
  cornice: ['bracket', 'corbel', 'mould', 'box', 'dentil', 'stone'],
  front: ['mould', 'console', 'lamps', 'plain'],
  crown: ['step', 'arch', 'pediment', 'pier', 'ball'],
  awning: ['shed', 'open', 'dome', 'arms', 'scallop'],
  sign: ['box', 'round', 'arm', 'flat', 'neon', 'tall', 'hang'],
  escape: ['deck', 'flight', 'drop', 'top'],
  wall: ['ac', 'ac2', 'dish', 'lamp', 'hood', 'meter', 'camera', 'box', 'wreath', 'wash'],
  pipe: ['down', 'gutter', 'duct', 'conduit'],
  bits: ['vent', 'stack', 'hatch', 'turbine', 'gooseneck', 'skylight', 'dish', 'aerial'],
  plant: ['unit', 'condenser', 'tower', 'fan', 'duct', 'screen'],
  chimney: ['stack', 'cap', 'pot1', 'pot2', 'pot3', 'flue'],
  tank: ['barrel'],
  mast: ['lattice', 'whip', 'cell', 'flag', 'light'],
  board: ['frame', 'post', 'lamps'],
  scaffold: ['bay', 'deck', 'net', 'roof', 'hoard'],
  canopy: ['slab', 'glass', 'rods', 'posts', 'vault', 'lamps'],
  dock: ['frame', 'bumper', 'shelter', 'bollard', 'steps'],
  balcony: ['glass', 'frosted', 'picket', 'solid', 'left', 'right', 'screen', 'lamp'],
  stuff: ['chair', 'table', 'plant', 'bike', 'bbq', 'box', 'bin', 'towel'],
  hedge: ['hedge', 'ball', 'flowers', 'spire'],
  walk: ['slab', 'curb', 'step'],
  oriel: ['body', 'hip', 'crown', 'base'],
  flowers: ['box', 'trough', 'bloom'],
  umbrella: ['square', 'folded'],
} as const satisfies Record<string, readonly string[]>;

export type Piece = keyof typeof OPTIONS;

/** Bits 18-31 of the instance seed. */
export const opts = <P extends Piece>(p: P, ...o: (typeof OPTIONS)[P][number][]): number => {
  let m = 0;
  for (const x of o) m |= 1 << (18 + (OPTIONS[p] as readonly string[]).indexOf(x));
  return m >>> 0;
};

const ALL = 0xfffc0000;

/** Options by which a piece is split into instance types, one for every set of them that occurs. The vertex shader
 *  hides what an instance does not show, but it has to work through those triangles first, and they were four fifths of
 *  the load. Options that are missing here stay with every type of the piece. */
export const APART: Partial<Record<Piece, number>> = {
  rail: ALL,
  plant: ALL,
  bits: ALL,
  wall: ALL,
  post: ALL,
  stuff: ALL,
  mast: ALL,
  hedge: ALL,
  chimney: ALL,
  sign: ALL,
  cornice: ALL,
  front: ALL,
  awning: ALL,
  scaffold: ALL,
  pipe: ALL,
  balcony: opts('balcony', 'glass', 'frosted', 'picket', 'solid'),
  porch: opts('porch', 'flat', 'hip', 'gable', 'alu', 'shed'),
  crown: opts('crown', 'step', 'arch', 'pediment'),
  dormer: opts('dormer', 'gable', 'hip', 'console'),
};

/** How a piece goes at the end of its range, so that nothing pops up in the street: over the last eighth it sinks into
 *  the ground (0) or into its wall (1), slides into the wall sideways (2) or rolls up (3). Two are missing: balconies
 *  and cornices hand over to the ones that the facade shader paints. */
export const LEAVE: Partial<Record<Piece, 0 | 1 | 2 | 3>> = {
  post: 0,
  rail: 0,
  steps: 0,
  crown: 0,
  bits: 0,
  plant: 0,
  chimney: 0,
  tank: 0,
  mast: 0,
  board: 0,
  stuff: 0,
  hedge: 0,
  walk: 0,
  flowers: 0,
  umbrella: 0,
  deck: 1,
  porch: 1,
  gable: 1,
  dormer: 1,
  front: 1,
  escape: 1,
  wall: 1,
  pipe: 1,
  oriel: 1,
  canopy: 1,
  dock: 1,
  scaffold: 1,
  sign: 2,
  awning: 3,
};

/** Pieces that a car knocks over when they stand on the ground (solid.ts). */
export const LIGHT: ReadonlySet<Piece> = new Set<Piece>(['rail', 'stuff', 'hedge', 'umbrella', 'flowers']);

export interface LodRec {
  v0: number;
  nv: number;
  i0: number;
  ni: number;
  far: number;
}

export interface PartRec {
  surface: 'kit' | 'kit_cut';
  lods: LodRec[];
  shadow: number;
}

export interface TypeRec {
  name: Piece;
  center: [number, number, number];
  radius: number;
  parts: PartRec[];
}

export interface KitMeta {
  version: number;
  types: TypeRec[];
}
