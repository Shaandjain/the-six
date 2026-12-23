/** Outlines of street furniture at bumper height: x0, x1, z0, z1 in the prop's own frame, metres. What is not listed is
 *  a round post with the radius of data/props.json. Measured on the models, loose bits beside them left out: `node
 *  tools/test/vehicle/shapes.mjs` compares both. */
import type { SurfaceTag } from '../materials/table';

export type Outline = readonly [x0: number, x1: number, z0: number, z1: number];
const bar = (length: number, depth: number): Outline => [-length / 2, length / 2, -depth / 2, depth / 2];

const OUTLINES: Record<string, Outline | null> = {
  // rows along streets and highways
  barrier_jersey: bar(2.98, 0.52),
  guardrail: [-2.02, 2.02, -0.2, 0.14],
  crowd_barrier: bar(2.32, 0.28),
  barrier_wood: bar(2.4, 0.6),
  fence_construction: bar(3.06, 0.08),
  fence_iron: bar(3.04, 0.08),
  fence_wood: [-1.54, 1.54, -0.01, 0.09],
  hoarding: bar(4.9, 0.12),
  hedge: bar(2.14, 0.73),
  // on the sidewalk
  shelter: [-1.64, 1.7, -0.68, 0.68],
  bench: bar(1.8, 0.6),
  bin: [-0.5, 0.6, -0.32, 0.32],
  bin_res: [-0.55, 0.4, -0.35, 0.4],
  bags: [-0.8, 0.65, -0.43, 0.36],
  bike_ring: bar(0.48, 0.1),
  bike_parked: [-0.86, 0.8, -0.2, 0.3],
  bikeshare_station: [-3.4, 3.3, -1.5, 0.29],
  mailbox: bar(0.9, 0.58),
  news_box: bar(1, 0.46),
  signal_cabinet: [-0.42, 0.42, -0.29, 0.25],
  planter: bar(1.4, 0.8),
  sandwich_board: bar(0.62, 0.4),
  info_pillar: bar(1.42, 0.34),
  pylon_to360: bar(0.46, 0.12),
  picnic_table: bar(1.9, 1.66),
  umbrella_beach: bar(0.06, 0.06),
  billboard: [-0.3, 0.3, 0, 0.6],
  // large things
  patio: [-3.64, 3.61, -0.9, 1.06],
  food_truck: [-3.65, 3.6, -1.23, 1.2],
  hotdog_cart: [-1.45, 1, -0.55, 0.5],
  fruit_stand: [-1.35, 1.35, -0.74, 0.49],
  rolloff_bin: bar(6.6, 2.54),
  playground: [-2.2, 2.1, -0.7, 0.75],
  crane: bar(5, 5),
  boat: [-1.44, 1.57, -4.2, 4.3],
  ferry: bar(9.28, 35.4),
  /** spans the road; its legs stand behind the barriers */
  gantry: null,
};

/** null: nothing to hit */
export const outline = (type: string, radius: number): Outline | null =>
  type in OUTLINES ? OUTLINES[type] : [-radius, radius, -radius, radius];

export const isPost = (type: string) => !(type in OUTLINES);

/** what flies when it is hit: sparks, splinters or dust */
export const matter = (type: string): SurfaceTag =>
  /^tree|wood|hoarding|bench|picnic|fruit|hedge|sandwich/.test(type)
    ? 'wood'
    : /jersey|planter|statue|fountain|boulder/.test(type)
      ? 'concrete'
      : 'metal';
