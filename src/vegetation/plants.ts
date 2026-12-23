import { packLoad } from '../core/pack';
import type { Renderer } from '../render/renderer';
import { packSpecies, SPECIES, type AtlasEntry } from './species';

/** One grown model from public/veg/plants.pack (tools/vegetation/grow.ts). */
export interface PlantType {
  species: number;
  /** number of the grown model: impostor layer; species that look like another one share it */
  model: number;
  name: string;
  variant: number;
  dbh: number;
  H: number;
  R: number;
  base: number;
  rTrunk: number;
  center: [number, number, number];
  radius: number;
  cards: number;
  cardSets: [number, number][];
  woodSets: [number, number][];
}

/** index range inside the shared index buffer */
export interface Pattern {
  first: number;
  count: number;
}

/** Everything on the GPU that never changes: models, species table, and the index patterns that turn a vertex number
 *  into a card corner or a tube vertex. */
export class Plants {
  readonly types: PlantType[];
  readonly models: number;
  readonly bySpecies: PlantType[][];
  readonly buf: Record<'cards' | 'cclu' | 'nodes' | 'segs' | 'wclu' | 'types' | 'species', GPUBuffer>;
  readonly index: GPUBuffer;
  readonly fan: Pattern;
  readonly quad: Pattern;
  readonly tube: Pattern[];
  readonly billboard: Pattern;
  bytes = 0;

  private constructor(r: Renderer, meta: any, arrays: Record<string, Uint32Array>, atlas: Record<string, AtlasEntry>) {
    const d = r.gpu.device,
      mk = (label: string, data: Uint32Array | Float32Array, usage = GPUBufferUsage.STORAGE) => {
        const b = d.createBuffer({
          label: 'veg-' + label,
          size: Math.max(32, data.byteLength),
          usage: usage | GPUBufferUsage.COPY_DST,
        });
        d.queue.writeBuffer(b, 0, data as Uint32Array<ArrayBuffer>);
        this.bytes += b.size;
        return b;
      };
    const grown: PlantType[] = meta.types.map((t: PlantType, model: number) => ({ ...t, model }));
    this.models = grown.length;
    this.types = [
      ...grown,
      ...SPECIES.flatMap((s, species) =>
        s.like ? grown.filter(t => t.name === s.like).map(t => ({ ...t, name: s.name, species })) : [],
      ),
    ];
    this.bySpecies = SPECIES.map((_, i) => this.types.filter(t => t.species === i));
    const T = new Float32Array(24 * this.types.length),
      U = new Uint32Array(T.buffer),
      F = new Float32Array(arrays.cards.buffer, arrays.cards.byteOffset, arrays.cards.length),
      C = arrays.cards,
      Q = arrays.cclu;
    // pictures of far plants are cut to the size of the crown: its reach to the side as a share of the bounding sphere,
    // its lowest leaf as a share of the height
    const fit = grown.map(t => {
      let far = 0,
        low = t.H;
      for (let k = t.cardSets[0][0], n = k + t.cardSets[0][1]; k < n; k++)
        for (let c = Q[k * 8 + 4] * 8, e = c + Q[k * 8 + 5] * 8; c < e; c += 8) {
          const len = ((C[c + 6] & 255) / 255) * 1.27;
          if (len) {
            far = Math.max(far, Math.hypot(F[c] - t.center[0], F[c + 2] - t.center[2]) + len * 0.8);
            low = Math.min(low, F[c + 1] - len * 0.7);
          }
        }
      return (
        (Math.min(255, Math.ceil((far / t.radius) * 255)) << 8) | (Math.max(0, Math.floor((low / t.H) * 255)) << 16)
      );
    });
    this.types.forEach((t, i) => {
      const o = i * 24;
      T.set([...t.center, t.radius, t.H, t.R, t.base, t.rTrunk], o);
      t.cardSets.forEach((s, k) => U.set(s, o + 8 + k * 2));
      t.woodSets.forEach((s, k) => U.set(s, o + 16 + k * 2));
      U[o + 22] = t.species;
      U[o + 23] = t.model | fit[t.model];
    });
    this.buf = {
      cards: mk('cards', arrays.cards),
      cclu: mk('cclu', arrays.cclu),
      nodes: mk('nodes', arrays.nodes),
      segs: mk('segs', arrays.segs),
      wclu: mk('wclu', arrays.wclu),
      types: mk('types', T),
      species: mk('species', packSpecies(atlas)),
    };
    // index patterns: 64 cards as octagon fans, 64 cards as quads, 32 tube segments with 18, 8, 4 or 3 sides
    const I: number[] = [],
      pat = (f: () => void): Pattern => {
        const first = I.length;
        f();
        return { first, count: I.length - first };
      };
    this.fan = pat(() => {
      for (let c = 0; c < meta.cluster; c++)
        for (let k = 0; k < 8; k++) I.push((c << 4) | 8, (c << 4) | k, (c << 4) | ((k + 1) & 7));
    });
    this.quad = pat(() => {
      for (let c = 0; c < meta.cluster; c++) for (const k of [9, 10, 11, 9, 11, 12]) I.push((c << 4) | k);
    });
    this.tube = [18, 8, 4, 3].map(S =>
      pat(() => {
        for (let s = 0; s < meta.wcluster; s++)
          for (let j = 0; j < S; j++) {
            const a = s * 2 * (S + 1) + j,
              b = a + S + 1;
            I.push(a, a + 1, b + 1, a, b + 1, b);
          }
      }),
    );
    this.billboard = pat(() => {
      I.push(0, 1, 2, 2, 1, 3);
    });
    const u = new Uint16Array(I.length + (I.length & 1));
    u.set(I);
    this.index = d.createBuffer({
      label: 'veg-index',
      size: u.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(this.index, 0, u);
  }

  static async load(r: Renderer, atlas: Record<string, AtlasEntry>) {
    const p = await packLoad('/veg/plants.pack');
    return new Plants(r, p.meta, p.arrays as Record<string, Uint32Array>, atlas);
  }

  /** The grown model that fits a plant of this height best, varied a little by the seed so that neighbours differ. */
  pick(species: number, height: number, seed: number): number {
    const L = this.bySpecies[species];
    if (!L?.length) return -1;
    let best = 0,
      bd = Infinity;
    L.forEach((t, k) => {
      const e = Math.abs(Math.log(height / t.H)) + (((seed >>> (k * 5)) & 31) / 31) * 0.22;
      if (e < bd) {
        bd = e;
        best = k;
      }
    });
    return this.types.indexOf(L[best]);
  }
}
