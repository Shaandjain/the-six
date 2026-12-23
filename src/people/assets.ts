/** public/people/people.pack (written by tools/people/ship.py): clothes, heads, hair and carried things as modules with
 *  three LODs, BC7 textures and the motion clips. */
import { packLoad } from '../core/pack';

export const LODS = 3,
  JOINTS = 28;

export interface Mod {
  id: number;
  name: string;
  /** first index, index count, base vertex per LOD */
  lod: [number, number, number][];
  /** layer | x << 8 | y << 10 | size << 12, in steps of 128 texels */
  tex: number;
  /** lowest and highest point in the rest pose, sleeves apart */
  y: [number, number];
  /** lowest point of the sleeves */
  cuff: number;
  /** part name -> part number in the vertex word */
  parts: Record<string, number>;
  skin: boolean;
}

/** stride: metres per cycle of a figure of the standard height; 0 = on the spot */
export interface Clip {
  first: number;
  n: number;
  sec: number;
  loop: boolean;
  stride: number;
}

export interface Assets {
  mods: Record<string, Mod>;
  list: Mod[];
  clips: Record<string, Clip>;
  /** clip rows of the man, and of the woman; the dog's follow */
  frames: number;
  /** standard height of the man and the woman */
  height: number[];
  vb: GPUBuffer;
  ib: GPUBuffer;
  quats: GPUBuffer;
  hips: GPUBuffer;
  /** rest position and parent of every joint, body after body */
  rest: Float32Array;
  nrm: GPUTextureView;
  msk: GPUTextureView;
}

export async function loadAssets(d: GPUDevice, url = '/people/people.pack'): Promise<Assets> {
  const p = await packLoad(url),
    A = p.arrays as Record<string, any>,
    m = p.meta,
    B = GPUBufferUsage;
  const buf = (label: string, a: ArrayBufferView, usage: number) => {
    const b = d.createBuffer({ label: 'people-' + label, size: a.byteLength, usage: usage | B.COPY_DST });
    d.queue.writeBuffer(b, 0, a as unknown as GPUAllowSharedBufferSource);
    return b;
  };
  const tex = (n: string) => {
    const t = d.createTexture({
      label: 'people-' + n,
      size: [m.size, m.size, m.layers],
      format: 'bc7-rgba-unorm',
      mipLevelCount: m.mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    for (let i = 0; i < m.mips; i++) {
      const s = m.size >> i;
      d.queue.writeTexture({ texture: t, mipLevel: i }, A[n + i], { bytesPerRow: s * 4, rowsPerImage: s / 4 }, [
        s,
        s,
        m.layers,
      ]);
    }
    return t.createView({ dimension: '2d-array' });
  };
  const list: Mod[] = Object.entries<any>(m.modules).map(([name, o], id) => ({
    id,
    name,
    lod: o.lod,
    tex: o.tex[0] | (o.tex[1] << 8) | (o.tex[2] << 10) | (o.tex[3] << 12),
    y: o.y,
    cuff: o.cuff ?? 0,
    parts: o.parts,
    skin: !!o.skin,
  }));
  const bodies = A.rest.length / (JOINTS * 3) /* man, woman, dog */,
    rest = new Float32Array(bodies * JOINTS * 4);
  for (let i = 0; i < bodies * JOINTS; i++) {
    rest.set(A.rest.subarray(i * 3, i * 3 + 3), i * 4);
    rest[i * 4 + 3] = m.parents[i % JOINTS];
  }
  return {
    mods: Object.fromEntries(list.map(o => [o.name, o])),
    list,
    clips: m.clips,
    frames: m.frames,
    height: m.height,
    rest,
    vb: buf('vertices', A.vtx, B.VERTEX),
    ib: buf('indices', A.idx, B.INDEX),
    quats: buf('clips', A.quat, B.STORAGE),
    hips: buf('hips', A.hip, B.STORAGE),
    nrm: tex('nrm'),
    msk: tex('msk'),
  };
}
