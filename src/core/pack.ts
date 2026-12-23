/** T6PK container: 'T6PK' | u32 headerBytes | JSON header | binary blobs (8-byte aligned).
 *  header = { meta: any, arrays: { [name]: { type, shape, offset, bytes } } }   offsets are from the start of the blob section.
 *  Writer lives in tools/pack.py (numpy) and packWrite() below (node/browser). */
export type PackArray =
  Float32Array | Uint32Array | Int32Array | Uint16Array | Int16Array | Uint8Array | Int8Array | Float64Array;

const CT = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
  f64: Float64Array,
} as const;

export interface Pack {
  meta: any;
  arrays: Record<string, PackArray>;
  shapes: Record<string, number[]>;
}

export function packRead(buf: ArrayBuffer): Pack {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x4b503654) throw new Error('not a T6PK file');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const base = (8 + n + 7) & ~7;
  const arrays: Pack['arrays'] = {},
    shapes: Pack['shapes'] = {};
  for (const [k, a] of Object.entries<any>(head.arrays)) {
    const C = CT[a.type as keyof typeof CT];
    arrays[k] = new C(buf, base + a.offset, a.bytes / C.BYTES_PER_ELEMENT) as PackArray;
    shapes[k] = a.shape;
  }
  return { meta: head.meta, arrays, shapes };
}

export async function packLoad(url: string): Promise<Pack> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b, 0, 2);
  if (u[0] === 0x1f && u[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return packRead(b);
}

export function packWrite(meta: any, arrays: Record<string, PackArray>): Uint8Array {
  const names = new Map<Function, string>(Object.entries(CT).map(([k, v]) => [v as Function, k]));
  const head: any = { meta, arrays: {} };
  let off = 0;
  for (const [k, a] of Object.entries(arrays)) {
    head.arrays[k] = { type: names.get(a.constructor)!, shape: [a.length], offset: off, bytes: a.byteLength };
    off = (off + a.byteLength + 7) & ~7;
  }
  const h = new TextEncoder().encode(JSON.stringify(head));
  const base = (8 + h.length + 7) & ~7;
  const out = new Uint8Array(base + off);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b503654, true);
  dv.setUint32(4, h.length, true);
  out.set(h, 8);
  for (const [k, a] of Object.entries(arrays))
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), base + head.arrays[k].offset);
  return out;
}
