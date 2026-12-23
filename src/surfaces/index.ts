import type { Renderer } from '../render/renderer';

/** General-purpose surfaces every module can use straight away. */
export function registerBasicSurfaces(r: Renderer) {
  if (!r.surfaces.all.has('world_basic'))
    r.surfaces.register({
      name: 'world_basic',
      code: '/src/surfaces/world_basic.surface.wgsl',
      vertex: 'world',
      passes: ['gbuffer', 'shadow', 'hf', 'cube'],
    });
  if (!r.surfaces.all.has('mesh_basic'))
    r.surfaces.register({
      name: 'mesh_basic',
      code: '/src/surfaces/mesh_basic.surface.wgsl',
      vertex: 'mesh',
      instanced: true,
      passes: ['gbuffer', 'shadow', 'cube'],
    });
  if (!r.surfaces.all.has('decal_basic'))
    r.surfaces.register({
      name: 'decal_basic',
      code: '/src/surfaces/decal_basic.surface.wgsl',
      vertex: 'world',
      passes: ['decal'],
    });
  if (!r.surfaces.all.has('glass_basic'))
    r.surfaces.register({
      name: 'glass_basic',
      code: '/src/surfaces/glass_basic.surface.wgsl',
      vertex: 'mesh',
      instanced: true,
      passes: ['forward'],
    });
}
