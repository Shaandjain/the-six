/** Deterministic hashing shared (same constants) with src/shaders/common/hash.wgsl. */
export function hashU32(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export const hash2 = (a: number, b: number) => hashU32((hashU32(a) ^ Math.imul(b | 0, 0x9e3779b1)) | 0);
export const hash01 = (a: number, b = 0) => hash2(a, b) / 4294967296;

/** Small fast PRNG: const r = rng(seed); r() in [0,1). */
export function rng(seed: number) {
  let s = hashU32(seed | 0) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(r: () => number, arr: readonly T[]): T =>
  arr[Math.min(arr.length - 1, Math.floor(r() * arr.length))];

export function weighted<T>(r: () => number, items: readonly (readonly [T, number])[]): T {
  let s = 0;
  for (const i of items) s += i[1];
  let x = r() * s;
  for (const i of items) {
    x -= i[1];
    if (x <= 0) return i[0];
  }
  return items[items.length - 1][0];
}
