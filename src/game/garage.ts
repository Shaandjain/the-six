/** Car look options shared by the garage UI and the car module. Colours are linear Rec.709 base albedo under the clear
 *  coat. */
import type { Vec3 } from '../core/math';

export interface Paint {
  id: string;
  name: string;
  color: Vec3;
  /** metallic flake amount 0..1 */
  flake: number;
  /** second tint seen at grazing angles for pearls */
  edge?: Vec3;
}

const hex = (h: string): Vec3 =>
  [1, 3, 5].map(i => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Vec3;

export const PAINTS: Paint[] = [
  { id: 'shark-blue', name: 'Shark Blue', color: hex('#0a62b8'), flake: 0 },
  { id: 'guards-red', name: 'Guards Red', color: hex('#c20d12'), flake: 0 },
  { id: 'white', name: 'White', color: hex('#e4e5e3'), flake: 0 },
  { id: 'arctic-grey', name: 'Arctic Grey', color: hex('#a3a9ab'), flake: 0 },
  { id: 'python-green', name: 'Python Green', color: hex('#3fa41e'), flake: 0 },
  { id: 'racing-yellow', name: 'Racing Yellow', color: hex('#f0b400'), flake: 0 },
  { id: 'ruby-star-neo', name: 'Ruby Star Neo', color: hex('#a80f4b'), flake: 0 },
  { id: 'gt-silver', name: 'GT Silver Metallic', color: hex('#a9abab'), flake: 0.75 },
  { id: 'gentian-blue', name: 'Gentian Blue Metallic', color: hex('#0d2450'), flake: 0.8, edge: hex('#1c4a95') },
  { id: 'oak-green', name: 'Oak Green Metallic Neo', color: hex('#1a3325'), flake: 0.7, edge: hex('#3f6b4c') },
  { id: 'black', name: 'Black', color: hex('#0b0b0c'), flake: 0 },
  { id: 'streetcar-red', name: 'Streetcar Red', color: hex('#b3121d'), flake: 0.15 },
];

export const WHEELS = [
  { id: 'satin-black', name: 'Satin black', color: hex('#17181a'), metal: 0.2, rough: 0.42 },
  { id: 'silver', name: 'Brilliant silver', color: hex('#b9bbbd'), metal: 1, rough: 0.3 },
  { id: 'neodyme', name: 'Satin neodyme', color: hex('#8a7458'), metal: 1, rough: 0.38 },
  { id: 'indigo', name: 'Indigo blue', color: hex('#122a6e'), metal: 0.6, rough: 0.35 },
  { id: 'white', name: 'White', color: hex('#dcdcd8'), metal: 0, rough: 0.35 },
];

export const CALIPERS = [
  { id: 'yellow', name: 'Yellow (ceramic)', color: hex('#d9a400') },
  { id: 'red', name: 'Red', color: hex('#b00d12') },
  { id: 'black', name: 'Black', color: hex('#101113') },
];

export const pick = <T extends { id: string }>(l: readonly T[], id: string) => l.find(x => x.id === id) ?? l[0];
