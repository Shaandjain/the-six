/** Adapters: hands the contents of a tile to the modules that draw them, if they are installed (src/main.ts puts their
 *  apis into r.modules). Each adapter only uses what the module documents, so a missing or half-finished one never
 *  stops the streets from loading. */
import type { Ctx } from '../game/api';
import type { CityData } from './data';
import type { LodOut, NearOut, PropsOut } from './tile.worker';

type Step = () => boolean | void;

export interface Layers {
  /** items a..b of a tile's props */
  props(key: string, o: PropsOut, a: number, b: number): void;
  /** gives the storefronts of a tile their slots in the facade module, before the walls are uploaded */
  shops(tile: string, o: NearOut): void;
  near(tile: string, o: NearOut): Step[];
  lod(tile: string, o: LodOut): Step[];
  remove(key: string): void;
  /** everything that is stored under the tile itself */
  gone(tile: string, kind: 'near' | 'lod'): void;
}

export function createLayers(ctx: Ctx, D: CityData): Layers {
  const M = ctx.r.modules,
    types = D.index.propTypes,
    str = D.strings,
    bstr = D.buildingNames;
  return {
    props(key, o, a, b) {
      if (!M.props) return;
      const names = Array.from(o.names.subarray(a, b), n => (n ? ([str[n & 65535], str[n >>> 16]] as const) : null));
      M.props.place(
        key,
        Array.from(o.types.subarray(a, b), i => types[i]),
        o.pos.subarray(a * 4, b * 4),
        o.seeds.subarray(a, b),
        names,
      );
    },
    shops(tile, o) {
      if (!o.shops) return;
      const F = M.facades,
        { sb, sp, sn } = o.shops,
        first: number | undefined = F?.addShops?.(
          tile,
          sb,
          sp,
          Array.from(sn, i => bstr[i]),
        ),
        v = o.mesh.v;
      for (const i of o.shops.at) {
        const w = v[i],
          slot = w >>> 18;
        v[i] = ((w & 0x3ffff) | ((first === undefined || !slot ? 0 : slot + first) << 18)) >>> 0;
      }
    },
    near(tile, o) {
      const K = M.kit;
      return K?.place && o.walls
        ? [
            function kit() {
              return K.place(tile, { words: o.walls, shops: o.shops });
            },
          ]
        : [];
    },
    lod(tile, o) {
      const s: Step[] = [],
        { trees, wires } = o;
      if (trees) ctx.physics.addTrees?.(tile, trees.tp);
      if (trees && M.vegetation)
        s.push(function trees_() {
          M.vegetation.place(tile, trees.species, trees.tp);
          /* their shade and green light */ M.gi?.trees?.place(tile, trees.tp);
        });
      if (wires && M.props?.wires)
        s.push(function wires_() {
          M.props.wires('wires:' + tile, wires.wl, wires.wk);
        });
      return s;
    },
    remove(key) {
      M.props?.remove(key);
    },
    gone(tile, kind) {
      if (kind === 'near') {
        M.facades?.removeShops?.(tile);
        M.kit?.remove?.(tile);
      } else {
        ctx.physics.removeTrees?.(tile);
        M.vegetation?.remove(tile);
        M.gi?.trees?.remove(tile);
        M.props?.remove('wires:' + tile);
      }
    },
  };
}
