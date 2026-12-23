/** Material slots of the car model in the order of MATS in tools/car/common.py. The number goes into the vertex word;
 *  car_common.wgsl has the same list. */
export const SLOTS = [
  'paint',
  'paint_black',
  'carbon',
  'glass',
  'glass_dark',
  'chrome',
  'rubber',
  'rubber_wall',
  'plastic_black',
  'mesh_black',
  'metal_dark',
  'metal_bright',
  'wheel',
  'disc',
  'caliper',
  'shutline',
  'underbody',
  'decal',
  'lamp_lens',
  'lamp_body',
  'lamp_drl',
  'lamp_low',
  'lamp_tail',
  'lamp_brake',
  'lamp_turn',
  'lamp_reverse',
  'reflector',
  'interior_black',
  'interior_suede',
  'interior_fabric',
  'interior_carbon',
  'interior_metal',
  'interior_cage',
  'interior_screen',
  'interior_belt',
] as const;

export type Slot = (typeof SLOTS)[number];
export const slotId = (name: string) => SLOTS.indexOf(name as Slot);
/** drawn after lighting, one sees through them */
export const CLEAR: ReadonlySet<string> = new Set(['glass', 'lamp_lens']);

/** made by the runtime, never in the file */
export const SPOKE = 40,
  RING = 41,
  PLATE = 42;

/** faces that show something live, and their numbers */
export const DISPLAYS = { rev_counter: 43, cluster_left: 44, cluster_right: 45, centre: 46, stopwatch: 47 } as const;
export type Display = keyof typeof DISPLAYS;
