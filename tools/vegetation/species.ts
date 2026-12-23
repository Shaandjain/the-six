/** Growth habit of every plant species. Order must match data/trees.json. All lengths in metres, angles in degrees from
 *  straight up. */
import list from '../../data/trees.json' with { type: 'json' };

export interface Habit {
  /** decurrent: trunk dissolves into limbs. excurrent: one leader to the top. whorl: conifer with tiers. shell: leaves
   *  on a closed surface (cedar, shrubs, hedges). wall: ivy */
  form: 'decurrent' | 'excurrent' | 'whorl' | 'shell' | 'wall';
  /** trunk diameters (cm) of the four variants, youngest first */
  dbh: [number, number, number, number];
  /** height of the lowest limb as a fraction of tree height, young .. old, and its cap in metres (street trees are
   *  pruned for clearance) */
  base: [number, number, number];
  /** crown radius (0..1) against height inside the crown, bottom to top */
  profile: number[];
  /** scaffold limbs: count, start angle, how strongly they turn up (+) or droop (-) per metre, share of the crown
   *  radius they reach */
  limbs: { n: [number, number]; angle: [number, number]; rise: number; reach: number; fork: number };
  /** bias of thin twigs: + up, - weeping */
  droop: number;
  /** 0 smooth ball .. 1 broken into separate foliage masses with sky between */
  clump: number;
  /** uneven outline */
  ragged: number;
  /** space colonisation step, kill radius, and attractors per cubic metre */
  step: number;
  kill: number;
  density: number;
  /** leaf cards: length, width (m) as painted in the atlas; lai = leaf area per area under the crown (trees), of crown
   *  surface (shells) or of wall (ivy); flat = how flat they lie (1 = facing the sky); spread = angle to the twig */
  card: { len: number; wid: number; lai: number; flat: number; spread: number };
  /** smallest twig radius (m) */
  twig: number;
  stems?: number;
}

const H = (h: Habit) => h;
const round = [0.45, 0.78, 0.94, 1, 0.98, 0.92, 0.8, 0.62, 0.36];

export const HABITS: Record<string, Habit> = {
  norway_maple: H({
    form: 'decurrent',
    dbh: [9, 24, 42, 60],
    base: [0.36, 0.26, 3.4],
    profile: [0.5, 0.84, 0.97, 1, 0.97, 0.9, 0.78, 0.6, 0.34],
    limbs: { n: [5, 8], angle: [34, 58], rise: 0.1, reach: 0.72, fork: 0.42 },
    droop: 0.04,
    clump: 0.45,
    ragged: 0.13,
    step: 0.26,
    kill: 0.55,
    density: 3.4,
    card: { len: 0.66, wid: 0.62, lai: 6.6, flat: 0.62, spread: 50 },
    twig: 0.0035,
  }),
  honey_locust: H({
    form: 'decurrent',
    dbh: [8, 20, 38, 55],
    base: [0.4, 0.3, 3.8],
    profile: [0.3, 0.55, 0.76, 0.9, 1, 1, 0.92, 0.74, 0.42],
    limbs: { n: [4, 6], angle: [28, 52], rise: 0.05, reach: 0.8, fork: 0.36 },
    droop: -0.1,
    clump: 0.75,
    ragged: 0.24,
    step: 0.28,
    kill: 0.6,
    density: 2.8,
    card: { len: 0.72, wid: 0.62, lai: 4.4, flat: 0.85, spread: 55 },
    twig: 0.003,
  }),
  silver_maple: H({
    form: 'decurrent',
    dbh: [11, 32, 62, 90],
    base: [0.32, 0.22, 4.2],
    profile: [0.42, 0.7, 0.88, 0.98, 1, 0.95, 0.82, 0.62, 0.34],
    limbs: { n: [4, 6], angle: [22, 46], rise: 0.03, reach: 0.78, fork: 0.3 },
    droop: -0.2,
    clump: 0.7,
    ragged: 0.2,
    step: 0.32,
    kill: 0.66,
    density: 2.5,
    card: { len: 0.74, wid: 0.62, lai: 5.2, flat: 0.5, spread: 48 },
    twig: 0.0035,
  }),
  little_leaf_linden: H({
    form: 'excurrent',
    dbh: [8, 22, 42, 60],
    base: [0.3, 0.2, 3.2],
    profile: [0.62, 0.9, 1, 0.97, 0.88, 0.75, 0.6, 0.42, 0.2],
    limbs: { n: [14, 20], angle: [48, 72], rise: 0.07, reach: 0.72, fork: 0.86 },
    droop: -0.08,
    clump: 0.35,
    ragged: 0.1,
    step: 0.25,
    kill: 0.5,
    density: 4,
    card: { len: 0.6, wid: 0.54, lai: 6.2, flat: 0.55, spread: 52 },
    twig: 0.003,
  }),
  red_maple: H({
    form: 'decurrent',
    dbh: [8, 18, 32, 46],
    base: [0.32, 0.24, 3],
    profile: [0.5, 0.82, 0.97, 1, 0.94, 0.82, 0.66, 0.47, 0.24],
    limbs: { n: [6, 9], angle: [28, 48], rise: 0.09, reach: 0.72, fork: 0.5 },
    droop: 0.05,
    clump: 0.5,
    ragged: 0.14,
    step: 0.25,
    kill: 0.52,
    density: 3.6,
    card: { len: 0.62, wid: 0.56, lai: 5.8, flat: 0.55, spread: 48 },
    twig: 0.003,
  }),
  ginkgo: H({
    form: 'excurrent',
    dbh: [7, 16, 28, 45],
    base: [0.3, 0.22, 2.8],
    profile: [0.5, 0.82, 1, 0.94, 0.84, 0.7, 0.54, 0.36, 0.14],
    limbs: { n: [12, 18], angle: [38, 56], rise: 0.03, reach: 0.96, fork: 0.92 },
    droop: 0.08,
    clump: 0.8,
    ragged: 0.34,
    step: 0.22,
    kill: 0.5,
    density: 2.6,
    card: { len: 0.6, wid: 0.34, lai: 4.6, flat: 0.4, spread: 28 },
    twig: 0.004,
  }),
  elm: H({
    form: 'decurrent',
    dbh: [9, 26, 50, 78],
    base: [0.36, 0.28, 4.6],
    profile: [0.2, 0.38, 0.58, 0.77, 0.92, 1, 0.97, 0.8, 0.46],
    limbs: { n: [4, 6], angle: [16, 34], rise: -0.05, reach: 0.82, fork: 0.32 },
    droop: -0.24,
    clump: 0.6,
    ragged: 0.17,
    step: 0.3,
    kill: 0.6,
    density: 2.8,
    card: { len: 0.66, wid: 0.5, lai: 5, flat: 0.62, spread: 46 },
    twig: 0.0028,
  }),
  oak: H({
    form: 'decurrent',
    dbh: [8, 24, 46, 70],
    base: [0.32, 0.22, 3.6],
    profile: [0.52, 0.82, 0.96, 1, 1, 0.94, 0.82, 0.63, 0.36],
    limbs: { n: [6, 9], angle: [44, 74], rise: 0.07, reach: 0.78, fork: 0.55 },
    droop: 0.03,
    clump: 0.62,
    ragged: 0.18,
    step: 0.28,
    kill: 0.6,
    density: 3,
    card: { len: 0.66, wid: 0.62, lai: 5.4, flat: 0.6, spread: 55 },
    twig: 0.004,
  }),
  ivory_silk_lilac: H({
    form: 'decurrent',
    dbh: [5, 9, 14, 20],
    base: [0.26, 0.24, 1.7],
    profile: [0.5, 0.85, 1, 1, 0.94, 0.84, 0.68, 0.48, 0.24],
    limbs: { n: [6, 9], angle: [22, 42], rise: 0.08, reach: 0.72, fork: 0.42 },
    droop: 0.06,
    clump: 0.4,
    ragged: 0.14,
    step: 0.17,
    kill: 0.36,
    density: 9,
    card: { len: 0.46, wid: 0.42, lai: 6, flat: 0.5, spread: 46 },
    twig: 0.003,
  }),
  spruce: H({
    form: 'whorl',
    dbh: [9, 18, 30, 42],
    base: [0.04, 0.06, 1.2],
    profile: [0.94, 1, 0.92, 0.8, 0.67, 0.53, 0.38, 0.22, 0.05],
    limbs: { n: [5, 7], angle: [78, 104], rise: 0.05, reach: 1, fork: 1 },
    droop: -0.12,
    clump: 0.25,
    ragged: 0.12,
    step: 0.3,
    kill: 0.4,
    density: 0,
    card: { len: 0.62, wid: 0.46, lai: 10, flat: 0.86, spread: 42 },
    twig: 0.004,
  }),
  white_pine: H({
    form: 'whorl',
    dbh: [9, 24, 40, 58],
    base: [0.16, 0.24, 4.5],
    profile: [0.72, 0.96, 1, 0.92, 0.86, 0.74, 0.6, 0.42, 0.16],
    limbs: { n: [3, 5], angle: [66, 88], rise: 0.05, reach: 1, fork: 1 },
    droop: 0.12,
    clump: 0.8,
    ragged: 0.32,
    step: 0.3,
    kill: 0.4,
    density: 0,
    card: { len: 0.42, wid: 0.42, lai: 4.6, flat: 0.45, spread: 50 },
    twig: 0.005,
  }),
  crabapple: H({
    form: 'decurrent',
    dbh: [6, 13, 20, 30],
    base: [0.3, 0.26, 1.6],
    profile: [0.5, 0.84, 1, 1, 0.95, 0.86, 0.72, 0.52, 0.28],
    limbs: { n: [5, 8], angle: [38, 62], rise: 0.06, reach: 0.72, fork: 0.4 },
    droop: -0.04,
    clump: 0.5,
    ragged: 0.2,
    step: 0.17,
    kill: 0.34,
    density: 9,
    card: { len: 0.44, wid: 0.38, lai: 5, flat: 0.5, spread: 50 },
    twig: 0.003,
  }),
  cherry: H({
    form: 'decurrent',
    dbh: [6, 14, 24, 36],
    base: [0.3, 0.24, 1.8],
    profile: [0.3, 0.6, 0.84, 0.98, 1, 0.94, 0.8, 0.58, 0.3],
    limbs: { n: [4, 6], angle: [36, 60], rise: 0.02, reach: 0.8, fork: 0.34 },
    droop: -0.12,
    clump: 0.6,
    ragged: 0.2,
    step: 0.19,
    kill: 0.38,
    density: 7,
    card: { len: 0.5, wid: 0.42, lai: 5, flat: 0.55, spread: 48 },
    twig: 0.003,
  }),
  white_cedar: H({
    form: 'shell',
    dbh: [5, 9, 15, 24],
    base: [0.02, 0.02, 0.3],
    profile: [0.84, 0.98, 1, 0.96, 0.88, 0.76, 0.6, 0.4, 0.14],
    limbs: { n: [10, 16], angle: [30, 50], rise: 0.12, reach: 0.8, fork: 1 },
    droop: 0.1,
    clump: 0.25,
    ragged: 0.08,
    step: 0.2,
    kill: 0.3,
    density: 0,
    card: { len: 0.4, wid: 0.32, lai: 2.4, flat: 0.1, spread: 30 },
    twig: 0.003,
  }),
  birch: H({
    form: 'excurrent',
    dbh: [6, 14, 22, 32],
    base: [0.28, 0.24, 3],
    profile: [0.5, 0.82, 1, 0.98, 0.88, 0.75, 0.58, 0.4, 0.18],
    limbs: { n: [12, 18], angle: [30, 52], rise: -0.04, reach: 0.76, fork: 0.9 },
    droop: -0.3,
    clump: 0.7,
    ragged: 0.2,
    step: 0.22,
    kill: 0.48,
    density: 3.6,
    card: { len: 0.56, wid: 0.42, lai: 3.6, flat: 0.45, spread: 40 },
    twig: 0.0024,
    stems: 2,
  }),
  shrub: H({
    form: 'shell',
    dbh: [2, 2.5, 3, 3.5],
    base: [0, 0, 0.05],
    profile: [0.7, 0.9, 1, 1, 0.96, 0.88, 0.76, 0.58, 0.32],
    limbs: { n: [9, 14], angle: [12, 48], rise: -0.1, reach: 0.9, fork: 1 },
    droop: 0,
    clump: 0.5,
    ragged: 0.24,
    step: 0.12,
    kill: 0.2,
    density: 0,
    card: { len: 0.36, wid: 0.32, lai: 2.4, flat: 0.5, spread: 45 },
    twig: 0.0025,
  }),
  boxwood: H({
    form: 'shell',
    dbh: [2, 2.2, 2.4, 2.6],
    base: [0, 0, 0.02],
    profile: [0.82, 0.96, 1, 1, 0.98, 0.93, 0.84, 0.67, 0.4],
    limbs: { n: [8, 12], angle: [15, 60], rise: 0, reach: 0.8, fork: 1 },
    droop: 0,
    clump: 0.1,
    ragged: 0.08,
    step: 0.1,
    kill: 0.15,
    density: 0,
    card: { len: 0.2, wid: 0.18, lai: 2.6, flat: 0.4, spread: 40 },
    twig: 0.0025,
  }),
  hydrangea: H({
    form: 'shell',
    dbh: [2, 2.2, 2.4, 2.6],
    base: [0, 0, 0.05],
    profile: [0.72, 0.92, 1, 1, 0.97, 0.9, 0.78, 0.6, 0.34],
    limbs: { n: [10, 14], angle: [10, 46], rise: -0.12, reach: 0.9, fork: 1 },
    droop: 0,
    clump: 0.3,
    ragged: 0.16,
    step: 0.12,
    kill: 0.2,
    density: 0,
    card: { len: 0.34, wid: 0.34, lai: 2.4, flat: 0.75, spread: 40 },
    twig: 0.003,
  }),
  hedge: H({
    form: 'shell',
    dbh: [2, 2.2, 2.4, 2.6],
    base: [0, 0, 0.02],
    profile: [1, 1, 1, 1, 1, 1, 1, 0.98, 0.93],
    limbs: { n: [6, 10], angle: [10, 40], rise: 0, reach: 0.8, fork: 1 },
    droop: 0,
    clump: 0.08,
    ragged: 0.05,
    step: 0.1,
    kill: 0.15,
    density: 0,
    card: { len: 0.26, wid: 0.24, lai: 2.6, flat: 0.2, spread: 40 },
    twig: 0.003,
  }),
  flowers: H({
    form: 'shell',
    dbh: [1, 1, 1, 1],
    base: [0, 0, 0],
    profile: [0.6, 0.85, 1, 1, 0.95, 0.85, 0.7, 0.5, 0.3],
    limbs: { n: [6, 9], angle: [10, 50], rise: 0, reach: 0.8, fork: 1 },
    droop: 0,
    clump: 0.3,
    ragged: 0.2,
    step: 0.08,
    kill: 0.12,
    density: 0,
    card: { len: 0.24, wid: 0.24, lai: 2.4, flat: 0.75, spread: 40 },
    twig: 0.002,
  }),
  ivy: H({
    form: 'wall',
    dbh: [2, 2.4, 3, 3.5],
    base: [0, 0, 0],
    profile: [1, 1, 1, 0.98, 0.94, 0.88, 0.76, 0.58, 0.3],
    limbs: { n: [5, 8], angle: [5, 40], rise: 0, reach: 0.9, fork: 1 },
    droop: -0.2,
    clump: 0.6,
    ragged: 0.35,
    step: 0.15,
    kill: 0.25,
    density: 0,
    card: { len: 0.42, wid: 0.4, lai: 2.2, flat: 0, spread: 60 },
    twig: 0.003,
  }),
};

export interface Species {
  name: string;
  like?: string;
  kind?: string;
  h: number;
  crown: number;
  allo: number[];
}

export const SPECIES = (list as unknown as { species: Species[] }).species;

/** tree height and crown radius for a trunk diameter in cm (same formulas as src/vegetation/species.ts and
 *  tools/vegetation/species.py) */
export const heightOf = (s: Species, dbh: number) =>
  s.kind ? s.h : 1.3 + s.allo[0] * (1 - Math.exp(-s.allo[1] * dbh));

export const radiusOf = (s: Species, dbh: number) => (s.kind ? s.crown / 2 : (s.allo[2] * dbh ** s.allo[3]) / 2);
