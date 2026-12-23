import { StructLayout } from '../gpu/layout';
import { registerInclude } from '../gpu/shader';
import list from '../../data/materials.json';

/** Single source of truth for surface materials: data/materials.json (also read by the Python city compiler). Each
 *  entry: { name, layer: texture-array layer name, scale: repeats per metre, tint: [r,g,b] multiplier (linear), normal:
 *  strength, rough: [mul, add], ao: 0..1, metal: 0..1, porous: 0..1 (how much rain darkens it), surface: physics
 *  surface tag } */
export interface MaterialDef {
  name: string;
  layer: string;
  scale: number;
  tint?: number[];
  normal?: number;
  rough?: [number, number];
  ao?: number;
  metal?: number;
  porous?: number;
  surface?: string;
}

export const MATERIALS = (list as { materials: MaterialDef[]; layers: string[] }).materials;
export const LAYERS = (list as { layers: string[] }).layers;
export const MAT: Record<string, number> = Object.fromEntries(MATERIALS.map((m, i) => [m.name, i]));

export const MaterialLayout = new StructLayout('Material', {
  tint: 'vec4f',
  scale: 'vec4f',
  rough: 'vec4f',
  ids: 'vec4u',
});

// scale.x repeats/m, scale.y normal strength, scale.z metal, scale.w porosity | rough.x mul, rough.y add, rough.z ao
// strength | ids.x texture layer, ids.y surface tag
registerInclude('gen/material', MaterialLayout.wgsl);

export const SURFACE_TAGS = [
  'asphalt',
  'concrete',
  'rail',
  'paint',
  'grass',
  'dirt',
  'gravel',
  'cobble',
  'metal',
  'water',
  'wood',
  'snow',
] as const;

export type SurfaceTag = (typeof SURFACE_TAGS)[number];

export function buildMaterialBuffer(d: GPUDevice): GPUBuffer {
  const n = MATERIALS.length,
    f = new Float32Array(n * 16),
    u = new Uint32Array(f.buffer);
  MATERIALS.forEach((m, i) => {
    const o = i * 16,
      t = m.tint ?? [1, 1, 1];
    f.set(
      [
        t[0],
        t[1],
        t[2],
        1,
        m.scale,
        m.normal ?? 1,
        m.metal ?? 0,
        m.porous ?? 0.5,
        m.rough?.[0] ?? 1,
        m.rough?.[1] ?? 0,
        m.ao ?? 1,
        0,
      ],
      o,
    );
    const L = LAYERS.indexOf(m.layer);
    if (L < 0) throw new Error(`material ${m.name}: unknown layer ${m.layer}`);
    u[o + 12] = L;
    u[o + 13] = Math.max(0, SURFACE_TAGS.indexOf((m.surface ?? 'asphalt') as SurfaceTag));
  });
  const b = d.createBuffer({
    label: 'materials',
    size: f.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  d.queue.writeBuffer(b, 0, f);
  return b;
}
