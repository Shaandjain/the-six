/** Facades: every building wall, roof and shop front in the city. installFacades(r) registers the surface `facade`; the
 *  city streamer feeds it. */
import type { Renderer } from '../../render/renderer';
import { FLAG } from './model';
import { bakeNoise } from './noise';
import { SignAtlas } from './signs';
import { ShopBook, type ShopPlace } from './shops';
import { bakeStage } from './stage';
import { StyleTable, tableFromPack } from './styles';
import { decodeWalls, prepareWalls } from './layout';

export interface FacadesApi {
  /** looks of every building of the loaded city: styles[], plans[] (window grid), also for the kit module */
  readonly table: StyleTable;
  /** the arrays of buildings.pack, before the first tile is shown */
  setBuildings(arrays: Record<string, ArrayLike<number>>): void;
  /** Storefronts of a tile: records as in its pack and one name each ('' = none). Returns `first` for prepareWalls
   *  (undefined when there is no room). */
  addShops(
    tile: string,
    sb: ArrayLike<number>,
    sp: ArrayLike<number>,
    names: readonly (string | undefined)[],
  ): number | undefined;
  removeShops(tile: string): void;
  /** what stands in the street: design, position and lettering of every storefront of a tile */
  shopsOf(tile: string): readonly ShopPlace[];
  /** Real balconies or cornices of a building have appeared (kit module) or gone again: the drawn ones make room.
   *  Without `what` both. */
  near(building: number, on: boolean, what?: 'balcony' | 'cornice'): void;
  /** lettering for other modules, see signs.ts */
  readonly signs: SignAtlas;
  /** painted strips of goods, furniture and people behind the windows, see stage.ts */
  readonly stage: GPUTextureView;
  /** must run on raw bv / cv words before they are uploaded (pure, also callable from a worker: layout.ts) */
  prepareWalls: typeof prepareWalls;
  /** every wall of a tile with position, size, front door and shop slot */
  decodeWalls: typeof decodeWalls;
}

export function installFacades(r: Renderer): FacadesApi {
  const d = r.gpu.device,
    S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    F = GPUShaderStage.FRAGMENT,
    noise = bakeNoise(d),
    ro = (binding: number): GPUBindGroupLayoutEntry => ({
      binding,
      visibility: F,
      buffer: { type: 'read-only-storage' },
    });
  const layout = d.createBindGroupLayout({
      label: 'facades',
      entries: [
        ro(0),
        { binding: 1, visibility: F, texture: {} },
        ro(2),
        { binding: 3, visibility: F, texture: { viewDimension: '2d-array' } },
      ],
    }),
    signs = new SignAtlas(d, p => r.track(p));
  r.globals.set('signAtlas', signs.view());
  const stage = bakeStage(r, signs);
  let table = new StyleTable(1),
    xbuf: GPUBuffer | null = null,
    group!: GPUBindGroup;
  const shops = new ShopBook(d, signs, () => table);
  const setTable = (t: StyleTable) => {
    table = t;
    const b = d.createBuffer({ label: 'buildings', size: t.b.byteLength, usage: S }),
      x = d.createBuffer({ label: 'facadeX', size: t.x.byteLength, usage: S }),
      old = r.buildingBuf,
      oldX = xbuf;
    d.queue.writeBuffer(b, 0, t.b);
    d.queue.writeBuffer(x, 0, t.x);
    r.setBuildings(b);
    xbuf = x;
    group = d.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: x } },
        { binding: 1, resource: noise },
        { binding: 2, resource: { buffer: shops.buffer } },
        { binding: 3, resource: stage },
      ],
    });
    old.destroy();
    oldX?.destroy();
  };
  setTable(table);
  const near: FacadesApi['near'] = (b, on, what) => {
    const w = table.flag(
      b,
      what === 'balcony' ? FLAG.kitBalcony : what === 'cornice' ? FLAG.kitCornice : FLAG.kitBalcony | FLAG.kitCornice,
      on,
    );
    if (w) d.queue.writeBuffer(xbuf!, w.at, w.words);
  };
  r.surfaces.register({
    name: 'facade',
    code: '/src/city/facades/facade.surface.wgsl',
    vertex: 'world',
    hfFn: true,
    passes: ['gbuffer', 'shadow', 'hf', 'cube'],
    group3: { layout, group: () => group },
  });
  return {
    get table() {
      return table;
    },
    setBuildings: a => setTable(tableFromPack(a)),
    addShops: (t, sb, sp, n) => shops.add(t, sb, sp, n),
    removeShops: t => shops.remove(t),
    shopsOf: t => shops.tiles.get(t) ?? [],
    near,
    signs,
    stage,
    prepareWalls,
    decodeWalls,
  };
}
